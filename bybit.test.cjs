'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createBybitClient,parsePositiveUsdtCents,validateInternalRef}=require('./bybit.cjs');

const fakeBybitEnv={
  BYBIT_API_KEY:'bybit_test_key_only',
  BYBIT_API_SECRET:'bybit_test_secret_only',
  BYBIT_UID:'987654321'
};

const fakeBinanceEnv={
  BINANCE_API_KEY:'bin_test_key_only',
  BINANCE_API_SECRET:'bin_test_secret_only',
  BINANCE_PAY_ID:'1234567890',
  BINANCE_USDT_TRC20:'TTestAddress1111111111111111111111',
  BINANCE_USDT_BEP20:'0x1111111111111111111111111111111111111111',
  BINANCE_USDT_APTOS:'0x'+'a'.repeat(64),
  BARIDIMOB_RIP:'00799999000000000001'
};

function mockFetch(routes){
  return async(url,opts)=>{
    assert.equal(opts.method,'GET','Bybit client must stay strictly GET-only');
    assert.equal(opts.redirect,'error','Bybit client must disallow redirects');
    const u=new URL(url);
    const handler=routes[u.pathname];
    if(!handler)return {ok:false,status:404,headers:new Headers(),json:async()=>({retCode:-1,retMsg:'not found'})};
    return handler(u,opts);
  };
}

test('Bybit USDT cent parser and internal reference validator reject invalid values',()=>{
  assert.equal(parsePositiveUsdtCents('12.50999999'),1250);
  assert.equal(parsePositiveUsdtCents('0.10'),10);
  assert.equal(parsePositiveUsdtCents('-1.00'),null);
  assert.equal(parsePositiveUsdtCents('0.00'),null);
  assert.equal(parsePositiveUsdtCents('abc'),null);
  assert.equal(parsePositiveUsdtCents('1e5'),null);
  assert.equal(validateInternalRef('TX_123456-ab:cd'),'TX_123456-ab:cd');
  assert.equal(validateInternalRef('short'),null);
  assert.equal(validateInternalRef('bad ref with spaces'),null);
  assert.equal(validateInternalRef('../etc/passwd'),null);
});

test('Bybit clock sync, 10002 auto-retry, 10006 backoff, and read-only enforcement',async()=>{
  let calls=0;
  const client=createBybitClient(fakeBybitEnv,mockFetch({
    '/v5/market/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,time:Date.now()-6000})}),
    '/v5/user/query-api':async(_u,opts)=>{
      calls++;
      assert.equal(opts.headers['X-BAPI-API-KEY'],fakeBybitEnv.BYBIT_API_KEY);
      assert.match(opts.headers['X-BAPI-SIGN'],/^[a-f0-9]{64}$/);
      if(calls===1)return {ok:true,status:200,headers:new Headers(),json:async()=>({retCode:10002,retMsg:'timestamp expired'})};
      return {ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,result:{readOnly:1,isMaster:true}})};
    }
  }));
  const st=await client.checkHealth();
  assert.equal(calls,2);
  assert.equal(st.readOnlyVerified,true);
  assert.equal(st.unsafePermissions,false);
  assert.ok(st.clockOffsetMs<=-5000);
  assert.doesNotMatch(JSON.stringify(st),/bybit_test_key_only|bybit_test_secret_only/);

  // Non-read-only key is flagged unsafe immediately
  const unsafe=createBybitClient(fakeBybitEnv,mockFetch({
    '/v5/market/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,result:{timeSecond:String(Math.floor(Date.now()/1000))}})}),
    '/v5/user/query-api':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,result:{readOnly:0}})})
  }));
  const bad=await unsafe.checkHealth();
  assert.equal(bad.readOnlyVerified,false);
  assert.equal(bad.unsafePermissions,true);

  // Rate-limit 10006 clamps Retry-After to <= 300s
  const rl=createBybitClient(fakeBybitEnv,mockFetch({
    '/v5/market/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,time:Date.now()})}),
    '/v5/asset/deposit/query-internal-record':async()=>({ok:true,status:200,headers:new Headers({'retry-after':'99999'}),json:async()=>({retCode:10006,retMsg:'too many requests'})})
  }));
  await assert.rejects(()=>rl.listRecentInternal(10),/Rate limited/);
  const waitMs=rl.state.until-Date.now();
  assert.ok(waitMs>60000&&waitMs<=301000,`Expected clamped backoff, got ${waitMs}ms`);
});

test('Bybit verifies internal USDT transfers, strips sender PII, and fails closed',async()=>{
  const now=Date.now();
  const client=createBybitClient(fakeBybitEnv,mockFetch({
    '/v5/market/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,time:now})}),
    '/v5/asset/deposit/query-internal-record':async u=>{
      assert.equal(u.searchParams.get('coin'),'USDT');
      return {ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,result:{rows:[
        {id:'ID-OK-100',txID:'TX-OK-900',coin:'USDT',status:2,amount:'6.75990000',createdTime:String(now-2000),address:'sender-pii@example.com'},
        {id:'ID-PEND-2',txID:'TX-PEND-2',coin:'USDT',status:1,amount:'3.00',createdTime:String(now-1000),address:'sender2@example.com'},
        {id:'ID-FAIL-3',txID:'TX-FAIL-3',coin:'USDT',status:3,amount:'2.00',createdTime:String(now-1000)},
        {id:'ID-NOTS-4',txID:'TX-NOTS-4',coin:'USDT',status:2,amount:'4.00'},
        {id:'ID-OLD-5',txID:'TX-OLD-5',coin:'USDT',status:2,amount:'5.00',createdTime:String(now-14*86400000)},
        {id:'ID-BTC-6',txID:'TX-BTC-6',coin:'BTC',status:2,amount:'0.10',createdTime:String(now-1000)}
      ]}})};
    }
  }));

  const recent=await client.listRecentInternal(20);
  assert.doesNotMatch(JSON.stringify(recent),/sender-pii@example\.com|sender2@example\.com/);
  assert.ok(!recent.some(r=>r.coin!=='USDT'));

  const ok1=await client.verifyInternalTransfer('TX-OK-900');
  assert.equal(ok1.ok,true);
  assert.equal(ok1.method,'bybit');
  assert.equal(ok1.network,'BYBIT');
  assert.equal(ok1.amountCents,675);
  assert.deepEqual(ok1.claimKeys,['bybit:tx:TX-OK-900','bybit:id:ID-OK-100']);
  assert.doesNotMatch(JSON.stringify(ok1),/sender-pii@example\.com/);

  const okById=await client.verifyInternalTransfer('ID-OK-100');
  assert.equal(okById.ok,true);
  assert.deepEqual(okById.claimKeys,ok1.claimKeys);

  const pending=await client.verifyInternalTransfer('TX-PEND-2');
  assert.equal(pending.ok,false);
  assert.equal(pending.pending,true);
  assert.equal(pending.reason,'confirming');

  assert.equal((await client.verifyInternalTransfer('TX-FAIL-3')).reason,'not_confirmed');
  assert.equal((await client.verifyInternalTransfer('TX-NOTS-4')).reason,'missing_timestamp');
  assert.equal((await client.verifyInternalTransfer('TX-OLD-5')).reason,'too_old');
  assert.equal((await client.verifyInternalTransfer('TX-BTC-6')).reason,'not_found');
  assert.equal((await client.verifyInternalTransfer('x')).reason,'invalid_ref');

  const noUid=createBybitClient({BYBIT_API_KEY:'k',BYBIT_API_SECRET:'s'},mockFetch({}));
  assert.equal((await noUid.verifyInternalTransfer('TX-OK-900')).reason,'method_not_configured');
});

test('Bybit wallet flow, green copy_text buttons on ALL deposit screens, and double-spend guard',()=>{
  const file=path.join(os.tmpdir(),'takila-bybit-db-'+crypto.randomUUID()+'.json');
  const prevEnv={...process.env};
  Object.assign(process.env,fakeBybitEnv,fakeBinanceEnv,{TAKILA_PREVIEW_FILE:file});
  try{
    delete require.cache[require.resolve('./takila.cjs')];
    const app=require('./takila.cjs');
    assert.equal(app.bybitTopupsEnabled(),false);
    assert.equal(app.topupsEnabled(),false);

    app.action({op:'toggleBybitTopups'});
    app.action({op:'toggleBinanceTopups'});
    assert.equal(app.bybitTopupsEnabled(),true);
    assert.equal(app.topupsEnabled(),true);

    // Unsafe permission immediately disables Bybit top-ups
    app.bybit.state.unsafePermissions=true;
    assert.equal(app.bybitTopupsEnabled(),false);
    app.bybit.state.unsafePermissions=false;
    assert.equal(app.bybitTopupsEnabled(),true);

    // Wallet shows active Bybit Internal button
    const w=app.screen('u1','wallet');
    assert.ok(w.buttons.flat().some(b=>b.data==='topup:bybit'&&b.style==='primary'&&/Bybit/.test(b.label)));

    // Every deposit screen has a green copy_text button matching its exact deposit value, zero Unicode emojis, zero API secrets
    const expectedCopies=[
      ['topup:baridimob',fakeBinanceEnv.BARIDIMOB_RIP],
      ['topup:bybit',fakeBybitEnv.BYBIT_UID],
      ['topup:binance_pay',fakeBinanceEnv.BINANCE_PAY_ID],
      ['topup:usdt_trc20',fakeBinanceEnv.BINANCE_USDT_TRC20],
      ['topup:usdt_bep20',fakeBinanceEnv.BINANCE_USDT_BEP20],
      ['topup:usdt_aptos',fakeBinanceEnv.BINANCE_USDT_APTOS]
    ];
    for(const [route,expectedVal] of expectedCopies){
      const v=app.screen('u1',route);
      assert.doesNotMatch(app.renderMessage(v,false).text,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u,route+' must not contain Unicode emoji');
      assert.doesNotMatch(JSON.stringify(v),/bybit_test_key_only|bybit_test_secret_only|bin_test_key_only|bin_test_secret_only/);
      const copyBtn=v.buttons.flat().find(b=>b.copyText===expectedVal&&b.style==='success');
      assert.ok(copyBtn,route+' must have green copy button for '+expectedVal);
      const kb=app.keyboard(v,false);
      const tgBtn=kb.inline_keyboard.flat().find(b=>b.copy_text?.text===expectedVal&&b.style==='success');
      assert.ok(tgBtn,route+' Telegram keyboard must emit copy_text without callback_data');
      assert.equal(tgBtn.callback_data,undefined);
      assert.equal(tgBtn.url,undefined);
    }

    // Verify prompt for Bybit across ar/en/fr has zero Unicode emoji
    for(const lang of ['ar','en','fr']){
      app.db.storeLanguage.u1=lang;
      const pv=app.screen('u1','verify:bybit');
      assert.doesNotMatch(app.renderMessage(pv,false).text,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);
      const bv=app.screen('u1','topup:bybit');
      assert.doesNotMatch(app.renderMessage(bv,false).text,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);
      assert.ok(bv.buttons.flat().some(b=>b.copyText===fakeBybitEnv.BYBIT_UID&&b.style==='success'));
    }

    // Double-spend guard across txID and internal id
    app.store.claimTopup({
      owner:'u1',method:'bybit',network:'BYBIT',amountCents:450,
      refId:'TX-BYB-1',binanceTxId:'ID-BYB-1',txTime:Date.now(),
      claimKeys:['bybit:tx:TX-BYB-1','bybit:id:ID-BYB-1']
    });
    assert.equal(app.store.walletBalance('u1'),450);
    assert.throws(()=>app.store.claimTopup({
      owner:'u2',method:'bybit',network:'BYBIT',amountCents:450,
      refId:'ID-BYB-1',binanceTxId:'ID-BYB-1',txTime:Date.now(),
      claimKeys:['bybit:id:ID-BYB-1']
    }),/already claimed/);
    assert.equal(app.store.walletBalance('u2'),0);
  }finally{
    for(const k of [...Object.keys(fakeBybitEnv),...Object.keys(fakeBinanceEnv)])delete process.env[k];
    delete process.env.TAKILA_PREVIEW_FILE;
    Object.assign(process.env,prevEnv);
    for(const p of [file,file+'.bak',file+'.tmp'])fs.rmSync(p,{force:true});
  }
});
