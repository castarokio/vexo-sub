'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {openStore,validatePayoutDestination,SCHEMA_VERSION}=require('./db.cjs');
const {parseTelegramCommand}=require('./telegram.cjs');

const EMOJI_RE=/\p{Extended_Pictographic}/u;
function assertNoUnicodeEmoji(view,ctx){
  assert.ok(!EMOJI_RE.test(view.text||''),'Unicode emoji in text: '+ctx+' -> '+view.text);
  for(const row of (view.buttons||[])){
    for(const b of row){
      assert.ok(!EMOJI_RE.test(b.label||''),'Unicode emoji in button: '+ctx+' -> '+b.label);
    }
  }
}
function tmpFile(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vexo-wd-'));
  return path.join(dir,'state.json');
}
function cleanup(f){
  try{fs.rmSync(path.dirname(f),{recursive:true,force:true})}catch{}
}

test('validatePayoutDestination enforces strict format for all 5 payout methods',()=>{
  assert.equal(validatePayoutDestination('binance_pay',' 123456789 '),'123456789');
  assert.equal(validatePayoutDestination('binance_pay','12345'),null);
  assert.equal(validatePayoutDestination('binance_pay','abc12345'),null);

  assert.equal(validatePayoutDestination('bybit','123456789'),'123456789');
  assert.equal(validatePayoutDestination('bybit','1234'),null);

  const bep='0x'+'1a2b3c4d'.repeat(5);
  assert.equal(validatePayoutDestination('usdt_bep20',bep),bep);
  assert.equal(validatePayoutDestination('usdt_bep20','0x1234'),null);

  const apt='0x'+'a1b2c3d4'.repeat(8);
  assert.equal(validatePayoutDestination('usdt_aptos',apt),apt);
  assert.equal(validatePayoutDestination('usdt_aptos',bep),null);

  const trc='TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL';
  assert.equal(validatePayoutDestination('usdt_trc20',trc),trc);
  assert.equal(validatePayoutDestination('usdt_trc20',bep),null);

  assert.equal(validatePayoutDestination('wire','123456789'),null);
});

test('Schema v8 optional editable/removable payouts, unsaved one-time withdrawal, escrow & refund',()=>{
  const f=tmpFile();
  try{
    const s=openStore(f);
    assert.equal(s.data.version,SCHEMA_VERSION);
    assert.equal(SCHEMA_VERSION,10);
    assert.equal(s.data.settings.withdrawalsEnabled,false);
    assert.equal(s.data.settings.forceJoinEnabled,false);
    assert.equal(s.data.settings.minWithdrawCents,100);

    s.touchCustomer('tg:100001',{id:100001,first_name:'Amir'});
    s.adjustCustomerBalance({owner:'tg:100001',deltaCents:1000,note:'Seed'});

    // Unlinked rejected
    assert.equal(s.requestWithdrawal({owner:'tg:100001',method:'binance_pay',amountCents:200}).reason,'not_linked');

    // Invalid format rejected
    assert.equal(s.linkPayoutMethod({owner:'tg:100001',method:'binance_pay',destination:'bad'}).reason,'invalid_format');

    // Save succeeds & user can update/change anytime
    const l1=s.linkPayoutMethod({owner:'tg:100001',method:'binance_pay',destination:'987654321'});
    assert.equal(l1.ok,true);
    const l2=s.linkPayoutMethod({owner:'tg:100001',method:'binance_pay',destination:'111222333'});
    assert.equal(l2.ok,true);
    assert.equal(l2.updated,true);

    // Optional removal works & unsaved one-time withdrawal works without saving
    s.clearPayoutMethod({owner:'tg:100001',method:'binance_pay',actor:'tg:100001'});
    assert.equal(s.data.customers['tg:100001'].payoutMethods.binance_pay,undefined);
    const oneTime=s.requestWithdrawal({owner:'tg:100001',method:'bybit',amountCents:100,destination:'99887766'});
    assert.equal(oneTime.ok,true);
    assert.equal(oneTime.withdrawal.destination,'99887766');
    assert.equal(s.data.customers['tg:100001'].payoutMethods.bybit,undefined);
    s.resolveWithdrawal({id:oneTime.withdrawal.id,approve:false,actor:'admin'});

    // Save again for saved-method withdrawal tests
    assert.equal(s.linkPayoutMethod({owner:'tg:100001',method:'binance_pay',destination:'111222333'}).ok,true);

    // Below min & insufficient balance
    assert.equal(s.requestWithdrawal({owner:'tg:100001',method:'binance_pay',amountCents:50}).reason,'below_min');
    assert.equal(s.requestWithdrawal({owner:'tg:100001',method:'binance_pay',amountCents:5000}).reason,'insufficient_balance');

    // Valid internal withdrawal (0% fee)
    const r1=s.requestWithdrawal({owner:'tg:100001',method:'binance_pay',amountCents:300});
    assert.equal(r1.ok,true);
    assert.equal(r1.withdrawal.feeMode,'internal_zero_fee');
    assert.equal(r1.balanceCents,700);
    assert.equal(s.stats().pendingWithdrawals,1);

    // On-chain withdrawal marks fee on user
    const bep='0x'+'1a2b3c4d'.repeat(5);
    assert.equal(s.linkPayoutMethod({owner:'tg:100001',method:'usdt_bep20',destination:bep}).ok,true);
    const r2=s.requestWithdrawal({owner:'tg:100001',method:'usdt_bep20',amountCents:400});
    assert.equal(r2.ok,true);
    assert.equal(r2.withdrawal.feeMode,'network_fee_on_user');
    assert.equal(r2.balanceCents,300);

    // Mark first Paid — debit stays, double-resolve throws
    const paid=s.resolveWithdrawal({id:r1.withdrawal.id,approve:true,txRef:'TX-9988',actor:'admin'});
    assert.equal(paid.status,'Paid');
    assert.equal(paid.txRef,'TX-9988');
    assert.equal(s.walletBalance('tg:100001'),300);
    assert.throws(()=>s.resolveWithdrawal({id:r1.withdrawal.id,approve:false}),/already resolved/);

    // Reject & refund second — balance atomically restored once
    const rej=s.resolveWithdrawal({id:r2.withdrawal.id,approve:false,note:'Bad network',actor:'admin'});
    assert.equal(rej.status,'Rejected');
    assert.equal(s.walletBalance('tg:100001'),700);
    assert.throws(()=>s.resolveWithdrawal({id:r2.withdrawal.id,approve:true}),/already resolved/);
    assert.equal(s.stats().pendingWithdrawals,0);

    // Blocked customer rejected
    s.data.customers['tg:100001'].blocked=true;
    assert.equal(s.requestWithdrawal({owner:'tg:100001',method:'binance_pay',amountCents:100}).reason,'blocked');
    assert.equal(s.linkPayoutMethod({owner:'tg:100001',method:'bybit',destination:'123456789'}).reason,'blocked');
  }finally{cleanup(f)}
});

test('parseTelegramCommand handles /withdraw and withdrawPending link/amount modes',()=>{
  const wp=new Map([['u1',{mode:'link',method:'usdt_bep20',at:Date.now()}]]);
  const dummyBep='0x'+'1a2b3c4d'.repeat(5);
  assert.equal(parseTelegramCommand('/withdraw','u1'),'withdraw');
  assert.equal(parseTelegramCommand('/start withdraw','u1'),'withdraw');
  assert.equal(parseTelegramCommand(dummyBep,'u1',{withdrawPending:wp}),'linkSubmit:usdt_bep20:'+dummyBep);
  wp.set('u1',{mode:'once',method:'bybit',at:Date.now()});
  assert.equal(parseTelegramCommand('55544433','u1',{withdrawPending:wp}),'wdOnceDest:bybit:55544433');
  wp.set('u1',{mode:'amount',method:'bybit',dest:'55544433',at:Date.now()});
  assert.equal(parseTelegramCommand('3.00','u1',{withdrawPending:wp}),'wdOnceSubmit:bybit:55544433:3.00');
  wp.set('u1',{mode:'amount',method:'binance_pay',at:Date.now()});
  assert.equal(parseTelegramCommand('12.50','u1',{withdrawPending:wp}),'wdSubmit:binance_pay:12.50');
  wp.set('u1',{mode:'amount',method:'binance_pay',at:Date.now()-400000});
  assert.equal(parseTelegramCommand('12.50','u1',{withdrawPending:wp}),'home');
});

test('takila withdrawals screens (AR/EN/FR, zero Unicode emoji), force-join gate, and Console API ops',async()=>{
  const f=tmpFile();
  const prevFile=process.env.TAKILA_PREVIEW_FILE;
  const prevTok=process.env.TELEGRAM_BOT_TOKEN;
  const prevPub=process.env.PUBLIC_CHANNEL_ID;
  const prevUpd=process.env.UPDATES_CHAT_ID;
  const prevAdm=process.env.ADMIN_ID;
  const prevFetch=globalThis.fetch;
  let memberStatus='left';
  let shouldFail=false;
  let tgCalls=0;
  globalThis.fetch=async(url,opts)=>{
    if(String(url).includes('api.telegram.org')&&String(url).includes('getChatMember')){
      tgCalls++;
      if(shouldFail)return {ok:false,status:500,json:async()=>({ok:false,error_code:500,description:'boom'})};
      return {ok:true,status:200,json:async()=>({ok:true,result:{status:memberStatus}})};
    }
    return prevFetch(url,opts);
  };
  process.env.TAKILA_PREVIEW_FILE=f;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.PUBLIC_CHANNEL_ID;
  delete process.env.UPDATES_CHAT_ID;
  delete process.env.ADMIN_ID;
  delete require.cache[require.resolve('./takila.cjs')];
  const app=require('./takila.cjs');
  let srv;
  try{
    // Disabled by default -> button routes to soon:withdraw
    const homeOff=app.screen('u_wd','home');
    assert.ok(homeOff.buttons.flat().some(b=>b.data==='soon:withdraw'));

    const {server,nonce}=app.createServer({host:'127.0.0.1',port:0});
    srv=server;
    await new Promise(r=>srv.listen(0,'127.0.0.1',r));
    const port=srv.address().port;
    const base='http://127.0.0.1:'+port;
    const call=async body=>{
      const r=await fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json','Origin':base,'X-Studio':nonce},body:JSON.stringify(body)});
      return {status:r.status,json:await r.json()};
    };

    // Enable withdrawals & update min
    assert.equal((await call({op:'toggleWithdrawals'})).status,200);
    assert.equal((await call({op:'updateWithdrawSettings',minWithdrawUsd:'2.00'})).status,200);
    assert.equal((await call({op:'summary'})).json.withdrawSettings.minWithdrawCents,200);

    // Enabled -> /start routes to withdraw
    const homeOn=app.screen('u_wd','home');
    assert.ok(homeOn.buttons.flat().some(b=>b.data==='withdraw'));

    app.store.touchCustomer('u_wd',{id:222333,first_name:'Nadia'});
    app.store.adjustCustomerBalance({owner:'u_wd',deltaCents:1000,note:'Test credit'});

    // Verify AR, EN, FR have zero Unicode emojis
    for(const lang of ['ar','en','fr']){
      app.screen('u_wd','lang:'+lang);
      const vHome=app.renderMessage(app.screen('u_wd','withdraw'),false);
      assertNoUnicodeEmoji(vHome,'withdraw:'+lang);
      assertNoUnicodeEmoji(app.renderMessage(app.screen('u_wd','wd:binance_pay'),false),'wd_link:'+lang);
      assertNoUnicodeEmoji(app.renderMessage(app.screen('u_wd','wdhistory'),false),'wdhistory:'+lang);
    }
    app.screen('u_wd','lang:en');
    const linked=app.renderMessage(await app.customerScreen('u_wd','linkSubmit:binance_pay:555666777'),false);
    assertNoUnicodeEmoji(linked,'linkSubmit');
    assert.match(linked.text,/555666777/);
    const relink=app.renderMessage(await app.customerScreen('u_wd','linkSubmit:binance_pay:999888777'),false);
    assert.match(relink.text,/updated/i);
    assert.match(relink.text,/999888777/);

    // Customer can also withdraw once without saving
    const oncePrompt=await app.customerScreen('u_wd','wdOnceDest:bybit:44455566');
    assertNoUnicodeEmoji(app.renderMessage(oncePrompt,false),'wdOnceDest');
    assert.equal(oncePrompt.withdrawPrompt.dest,'44455566');
    const onceSub=await app.customerScreen('u_wd','wdOnceSubmit:bybit:44455566:2.00');
    assertNoUnicodeEmoji(app.renderMessage(onceSub,false),'wdOnceSubmit');
    assert.equal(app.db.customers.u_wd.payoutMethods.bybit,undefined);
    assert.equal(app.store.walletBalance('u_wd'),800);
    // Refund the 2.00 one-time request so subsequent assertions match
    const onceId=(await call({op:'summary'})).json.withdrawals[0].id;
    await call({op:'resolveWithdrawal',id:onceId,approve:false});

    // Customer self-remove works via wdclear
    app.screen('u_wd','wdclear:binance_pay');
    assert.equal(app.db.customers.u_wd.payoutMethods.binance_pay,undefined);
    // Re-save for saved withdrawal test
    await app.customerScreen('u_wd','linkSubmit:binance_pay:999888777');

    const sub=app.renderMessage(await app.customerScreen('u_wd','wdSubmit:binance_pay:3.50'),false);
    assertNoUnicodeEmoji(sub,'wdSubmit');
    assert.equal(app.store.walletBalance('u_wd'),650);
    const s1=(await call({op:'summary'})).json;
    assert.equal(s1.pendingWithdrawals,1);
    const wdId=s1.withdrawals[0].id;

    // Resolve reject via API -> refunded
    const resRej=await call({op:'resolveWithdrawal',id:wdId,approve:false,note:'Check ID'});
    assert.equal(resRej.status,200);
    assert.equal(resRej.json.withdrawal.status,'Rejected');
    assert.equal(app.store.walletBalance('u_wd'),1000);

    // Clear linked payout via API
    assert.equal((await call({op:'clearCustomerPayout',id:'u_wd',method:'binance_pay'})).status,200);
    assert.equal(app.db.customers.u_wd.payoutMethods.binance_pay,undefined);

    // Force-to-join gate: view renders cleanly with URL buttons + check button
    for(const lang of ['ar','en','fr']){
      app.screen('u_wd','lang:'+lang);
      const jv=app.joinRequiredView('u_wd',[{role:'channel',id:'-1001',username:'vexosub',title:'VEXO SUB',url:'https://t.me/vexosub'}]);
      assertNoUnicodeEmoji(app.renderMessage(jv,false),'join:'+lang);
      assert.equal(jv.buttons[0][0].url,'https://t.me/vexosub');
      assert.equal(jv.buttons[0][0].style,'primary');
      assert.equal(jv.buttons[1][0].data,'join:check');
      assert.equal(jv.buttons[1][0].style,'success');
    }

    // Check membership: non-member -> member (cached) -> fail-open on error
    process.env.TELEGRAM_BOT_TOKEN='12345:TEST_TOKEN_NOT_REAL';
    process.env.PUBLIC_CHANNEL_ID='@vexosub';
    process.env.UPDATES_CHAT_ID='@vexosubupdates';
    await call({op:'toggleForceJoin'});
    memberStatus='left';
    shouldFail=false;
    tgCalls=0;
    const rLeft=await app.checkUserJoined('333444555',{bypassCache:true});
    assert.equal(rLeft.ok,false);
    assert.equal(rLeft.missing.length,2);
    memberStatus='member';
    const rJoined=await app.checkUserJoined('333444555',{bypassCache:false});
    assert.equal(rJoined.ok,true);
    const prevCalls=tgCalls;
    const rCached=await app.checkUserJoined('333444555',{bypassCache:false});
    assert.equal(rCached.ok,true);
    assert.equal(tgCalls,prevCalls); // cached for 60s
    await app.checkUserJoined('333444555',{bypassCache:true});
    assert.equal(tgCalls,prevCalls+2);
    shouldFail=true;
    const rFailOpen=await app.checkUserJoined('666777888',{bypassCache:true});
    assert.equal(rFailOpen.ok,true);
  }finally{
    globalThis.fetch=prevFetch;
    if(srv)await new Promise(r=>srv.close(r));
    delete require.cache[require.resolve('./takila.cjs')];
    if(prevFile===undefined)delete process.env.TAKILA_PREVIEW_FILE;else process.env.TAKILA_PREVIEW_FILE=prevFile;
    if(prevTok===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=prevTok;
    if(prevPub===undefined)delete process.env.PUBLIC_CHANNEL_ID;else process.env.PUBLIC_CHANNEL_ID=prevPub;
    if(prevUpd===undefined)delete process.env.UPDATES_CHAT_ID;else process.env.UPDATES_CHAT_ID=prevUpd;
    if(prevAdm===undefined)delete process.env.ADMIN_ID;else process.env.ADMIN_ID=prevAdm;
    cleanup(f);
  }
});
