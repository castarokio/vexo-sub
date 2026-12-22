'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createBinanceClient,parsePositiveUsdtCents}=require('./binance.cjs');

const fakeEnv={
  BINANCE_API_KEY:'test_key_only',
  BINANCE_API_SECRET:'test_secret_only',
  BINANCE_PAY_ID:'1234567890',
  BINANCE_USDT_TRC20:'TTestAddress1111111111111111111111',
  BINANCE_USDT_BEP20:'0x1111111111111111111111111111111111111111',
  BINANCE_USDT_APTOS:'0x'+'a'.repeat(64)
};

function mockFetch(routes){
  return async(url,opts)=>{
    assert.equal(opts.method,'GET','Binance client must stay strictly GET-only');
    const u=new URL(url);
    const handler=routes[u.pathname];
    if(!handler)return {ok:false,status:404,headers:new Headers(),json:async()=>({code:-1,msg:'not found'})};
    return handler(u,opts);
  };
}

test('positive USDT cent parser rejects negatives and floors sub-cent dust',()=>{
  assert.equal(parsePositiveUsdtCents('5.00999999'),500);
  assert.equal(parsePositiveUsdtCents('0.10'),10);
  assert.equal(parsePositiveUsdtCents('-5.00'),null);
  assert.equal(parsePositiveUsdtCents('0.00'),null);
  assert.equal(parsePositiveUsdtCents('abc'),null);
});

test('clock sync, -1021 auto-retry, and read-only permission enforcement',async()=>{
  let calls=0;
  const client=createBinanceClient(fakeEnv,mockFetch({
    '/api/v3/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({serverTime:Date.now()-5000})}),
    '/sapi/v1/account/apiRestrictions':async()=>{
      calls++;
      if(calls===1)return {ok:false,status:400,headers:new Headers(),json:async()=>({code:-1021,msg:'Timestamp ahead'})};
      return {ok:true,status:200,headers:new Headers(),json:async()=>({enableReading:true,enableSpotAndMarginTrading:false,enableWithdrawals:false})};
    }
  }));
  const st=await client.checkHealth();
  assert.equal(calls,2);
  assert.equal(st.readOnlyVerified,true);
  assert.equal(st.unsafePermissions,false);
  assert.ok(st.clockOffsetMs<=-4000);
  assert.doesNotMatch(JSON.stringify(st),/test_secret_only|test_key_only/);

  // Flags unsafe trading/withdrawal permissions immediately
  const unsafeClient=createBinanceClient(fakeEnv,mockFetch({
    '/api/v3/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({serverTime:Date.now()})}),
    '/sapi/v1/account/apiRestrictions':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({enableReading:true,enableWithdrawals:true})})
  }));
  const badSt=await unsafeClient.checkHealth();
  assert.equal(badSt.readOnlyVerified,false);
  assert.equal(badSt.unsafePermissions,true);
});

test('verifies Binance Pay incoming USDT and rejects outgoing or non-USDT',async()=>{
  const now=Date.now();
  const client=createBinanceClient(fakeEnv,mockFetch({
    '/api/v3/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({serverTime:now})}),
    '/sapi/v1/pay/transactions':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({data:[
      {orderId:'PAY-OUT-1',transactionId:'TX-OUT-1',currency:'USDT',amount:'-12.50000000',transactionTime:now-1000,payerInfo:{name:'secret'}},
      {orderId:'PAY-BTC-1',transactionId:'TX-BTC-1',currency:'BTC',amount:'0.01',transactionTime:now-1000},
      {orderId:'PAY-OK-100',transactionId:'TX-OK-999',currency:'USDT',amount:'4.95990000',transactionTime:now-2000,payerInfo:{name:'private-payer'}}
    ]})})
  }));
  assert.equal((await client.verifyPayTransfer('PAY-OUT-1')).ok,false);
  assert.equal((await client.verifyPayTransfer('PAY-BTC-1')).ok,false);
  assert.equal((await client.verifyPayTransfer('bad')).reason,'invalid_ref');
  const ok1=await client.verifyPayTransfer('PAY-OK-100');
  assert.equal(ok1.ok,true);
  assert.equal(ok1.amountCents,495);
  assert.deepEqual(ok1.claimKeys,['pay:tx:TX-OK-999','pay:order:PAY-OK-100']);
  assert.doesNotMatch(JSON.stringify(ok1),/private-payer/);
  const ok2=await client.verifyPayTransfer('TX-OK-999');
  assert.equal(ok2.ok,true);
  assert.deepEqual(ok2.claimKeys,ok1.claimKeys);
});

test('verifies TRC20, BEP20, and Aptos USDT deposits and handles pending confirmations',async()=>{
  const now=Date.now();
  const txHashTrc='a'.repeat(64);
  const txHashBsc='0x'+'b'.repeat(64);
  const txHashApt='0x'+'c'.repeat(64);
  const client=createBinanceClient(fakeEnv,mockFetch({
    '/api/v3/time':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>({serverTime:now})}),
    '/sapi/v1/capital/deposit/hisrec':async()=>({ok:true,status:200,headers:new Headers(),json:async()=>[
      {id:'D1',coin:'USDT',network:'TRX',status:1,amount:'10.00000000',address:fakeEnv.BINANCE_USDT_TRC20,txId:txHashTrc,insertTime:now-3000,completeTime:now-1000},
      {id:'D2',coin:'USDT',network:'BSC',status:0,amount:'5.00000000',address:fakeEnv.BINANCE_USDT_BEP20.toUpperCase(),txId:txHashBsc,insertTime:now-2000},
      {id:'D3',coin:'USDT',network:'APT',status:1,amount:'7.25000000',address:fakeEnv.BINANCE_USDT_APTOS,txId:txHashApt,insertTime:now-2000,completeTime:now-500}
    ]})
  }));
  const trc=await client.verifyChainDeposit(txHashTrc,'usdt_trc20');
  assert.equal(trc.ok,true);
  assert.equal(trc.amountCents,1000);
  assert.equal(trc.network,'TRX');

  const wrongNet=await client.verifyChainDeposit(txHashTrc,'usdt_bep20');
  assert.equal(wrongNet.ok,false);
  assert.equal(wrongNet.reason,'wrong_network');

  const pending=await client.verifyChainDeposit(txHashBsc,'usdt_bep20');
  assert.equal(pending.ok,false);
  assert.equal(pending.pending,true);
  assert.equal(pending.reason,'confirming');

  // Accepts tx hash with or without 0x prefix
  const apt=await client.verifyChainDeposit('c'.repeat(64),'usdt_aptos');
  assert.equal(apt.ok,true);
  assert.equal(apt.amountCents,725);
  assert.equal(apt.network,'APT');
});

test('double-spend protection blocks claiming same Binance Pay or chain tx twice across users',()=>{
  const file=path.join(os.tmpdir(),'takila-binance-db-'+crypto.randomUUID()+'.json');
  const prevEnv={...process.env};
  Object.assign(process.env,fakeEnv,{TAKILA_PREVIEW_FILE:file});
  try{
    delete require.cache[require.resolve('./takila.cjs')];
    const app=require('./takila.cjs');
    app.action({op:'toggleBinanceTopups'});
    assert.equal(app.topupsEnabled(),true);

    // Wallet screen exposes active Binance Pay & USDT buttons with zero Unicode emojis
    const w=app.screen('u1','wallet');
    assert.ok(w.buttons.flat().some(b=>b.data==='topup:binance_pay'&&b.style==='primary'));
    assert.ok(w.buttons.flat().some(b=>b.data==='topup:usdt'&&b.style==='primary'));
    for(const route of ['topup:binance_pay','topup:usdt','topup:usdt_trc20','topup:usdt_bep20','topup:usdt_aptos','verify:binance_pay']){
      const v=app.screen('u1',route);
      assert.doesNotMatch(app.renderMessage(v,false).text,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);
      assert.doesNotMatch(JSON.stringify(v),/test_secret_only|test_key_only/);
    }
    const payPage=app.screen('u1','topup:binance_pay');
    assert.ok(payPage.entities.some(e=>e.type==='code'&&payPage.text.slice(e.offset,e.offset+e.length)===fakeEnv.BINANCE_PAY_ID));

    // Claiming once credits balance; claiming again via orderId OR transactionId throws
    app.store.claimTopup({
      owner:'u1',method:'binance_pay',network:'PAY',amountCents:500,
      refId:'PAY-ORD-1',binanceTxId:'PAY-TX-1',txTime:Date.now(),
      claimKeys:['pay:tx:PAY-TX-1','pay:order:PAY-ORD-1']
    });
    assert.equal(app.store.walletBalance('u1'),500);
    assert.throws(()=>app.store.claimTopup({
      owner:'u2',method:'binance_pay',network:'PAY',amountCents:500,
      refId:'PAY-TX-1',binanceTxId:'PAY-TX-1',txTime:Date.now(),
      claimKeys:['pay:tx:PAY-TX-1']
    }),/already claimed/);
    assert.equal(app.store.walletBalance('u2'),0);

    // Profile displays live USDT wallet balance
    const prof=app.screen('u1','profile');
    assert.match(prof.text,/\$5\.00 USDT/);
  }finally{
    for(const k of Object.keys(fakeEnv))delete process.env[k];
    delete process.env.TAKILA_PREVIEW_FILE;
    Object.assign(process.env,prevEnv);
    for(const p of [file,file+'.bak',file+'.tmp'])fs.rmSync(p,{force:true});
  }
});
