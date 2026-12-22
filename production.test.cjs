'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {openStore,SCHEMA_VERSION}=require('./db.cjs');
const {buildOrderRequest,executeLiveOrder}=require('./fulfill.cjs');
const {parseTelegramCommand}=require('./telegram.cjs');
const {runBackup}=require('./backup.cjs');

const EMOJI_RE=/\p{Extended_Pictographic}/u;
function tmpDir(){return fs.mkdtempSync(path.join(os.tmpdir(),'vexo-prod-'))}
function rm(d){try{fs.rmSync(d,{recursive:true,force:true})}catch{}}

test('Schema v9 atomic order escrow, delivery code secrecy, and idempotent refund',()=>{
  const dir=tmpDir(), f=path.join(dir,'state.json');
  try{
    const s=openStore(f);
    assert.equal(SCHEMA_VERSION,10);
    s.touchCustomer('tg:100100',{id:100100,first_name:'Omar'});
    s.adjustCustomerBalance({owner:'tg:100100',deltaCents:1000,note:'Seed'});

    // Insufficient balance rejected
    const bad=s.reserveOrderWithDebit({owner:'tg:100100',orderId:'ord-bad-1',productId:'p1',productName:'Pro',priceCents:2000,mode:'manual'});
    assert.equal(bad.reason,'insufficient_balance');
    assert.equal(s.walletBalance('tg:100100'),1000);

    // Valid escrow debit + replay idempotency
    const r1=s.reserveOrderWithDebit({owner:'tg:100100',orderId:'ord-live-1',productId:'p1',productName:'Pro Plan',priceCents:400,route:{source:'hmk',id:10,cost:250},mode:'live'});
    assert.equal(r1.ok,true);
    assert.equal(r1.order.state,'Fulfilling');
    assert.equal(s.walletBalance('tg:100100'),600);
    const replay=s.reserveOrderWithDebit({owner:'tg:100100',orderId:'ord-live-1',productId:'p1',productName:'Pro Plan',priceCents:400,mode:'live'});
    assert.equal(replay.replayed,true);
    assert.equal(s.walletBalance('tg:100100'),600);

    // Finalize delivery: code saved on order, stripped from backup!
    s.finalizeOrderDelivery({orderId:'ord-live-1',deliveryCode:'SECRET-KEY-9999',supplierOrderId:'ORD-HMK-1',actor:'supplier'});
    assert.equal(s.data.orders.find(o=>o.id==='ord-live-1').code,'SECRET-KEY-9999');
    assert.doesNotMatch(JSON.stringify(s.exportBackup()),/SECRET-KEY-9999/);

    // Second order -> atomic refund cannot double-refund
    s.reserveOrderWithDebit({owner:'tg:100100',orderId:'ord-fail-1',productId:'p2',productName:'Item 2',priceCents:300,mode:'live'});
    assert.equal(s.walletBalance('tg:100100'),300);
    const rf1=s.refundFailedOrder({orderId:'ord-fail-1',reason:'out_of_stock',actor:'supplier'});
    assert.equal(rf1.refundedCents,300);
    assert.equal(s.walletBalance('tg:100100'),600);
    const rf2=s.refundFailedOrder({orderId:'ord-fail-1',reason:'duplicate_retry',actor:'supplier'});
    assert.equal(rf2.refundedCents,0);
    assert.equal(s.walletBalance('tg:100100'),600);

    // Backup CLI produces valid SHA-256 snapshot excluding delivery codes
    const prevFile=process.env.TAKILA_PREVIEW_FILE;
    process.env.TAKILA_PREVIEW_FILE=f;
    try{
      const bkp=runBackup(path.join(dir,'bkp'));
      assert.equal(bkp.schema,10);
      assert.match(bkp.sha256,/^[a-f0-9]{64}$/);
      assert.doesNotMatch(fs.readFileSync(bkp.filePath,'utf8'),/SECRET-KEY-9999/);
    }finally{
      if(prevFile===undefined)delete process.env.TAKILA_PREVIEW_FILE;else process.env.TAKILA_PREVIEW_FILE=prevFile;
    }
  }finally{rm(dir)}
});

test('fulfill.cjs builds exact 5-supplier payloads and enforces fail-safe refund vs review',async()=>{
  const env={HMK_KEY:'h',ASSM_KEY:'a',DIGITSPOT_KEY:'d',TOOLVERIO_KEY:'t',STOREBAT_KEY:'b'};
  for(const [src,id,host] of [['hmk',279,'api.hmk.digital'],['assm',12,'api.assmofficial.store'],['ds',5,'bot.digit-spot.com'],['tvr','sku1','api.toolverio.com'],['bat',9,'storebat.sarl']]){
    const r=buildOrderRequest(src,{source:src,id},'idem-key-123456',env);
    assert.ok(r&&r.url.includes(host),src+' host');
  }

  // Disabled gate never calls fetch
  let called=false;
  const off=await executeLiveOrder({route:{source:'hmk',id:1},idempotencyKey:'idem-key-123456',env,liveEnabled:false,fetchImpl:async()=>{called=true;throw Error('nope')}});
  assert.equal(called,false);
  assert.equal(off.outcome,'review');

  // Delivered
  const ok=await executeLiveOrder({route:{source:'hmk',id:1},idempotencyKey:'idem-key-123456',env,liveEnabled:true,fetchImpl:async()=>({status:201,json:async()=>({id:'ORD-1',status:'delivered',content:'CODE-ABC'})})});
  assert.equal(ok.outcome,'delivered');
  assert.equal(ok.code,'CODE-ABC');

  // Deterministic rejection -> refund
  const rej=await executeLiveOrder({route:{source:'hmk',id:1},idempotencyKey:'idem-key-123456',env,liveEnabled:true,fetchImpl:async()=>({status:402,json:async()=>({error:{code:'insufficient_balance',charged:false}})})});
  assert.equal(rej.outcome,'refund');

  // Network timeout -> NEVER auto-refund (review!)
  const net=await executeLiveOrder({route:{source:'hmk',id:1},idempotencyKey:'idem-key-123456',env,liveEnabled:true,fetchImpl:async()=>{throw Error('timeout')}});
  assert.equal(net.outcome,'review');
  assert.equal(net.reason,'network_uncertain');

  // 500 internal error -> review (uncertain charge)
  const s500=await executeLiveOrder({route:{source:'assm',id:1},idempotencyKey:'idem-key-123456',env,liveEnabled:true,fetchImpl:async()=>({status:500,json:async()=>({error:{code:'server_error'}})})});
  assert.equal(s500.outcome,'review');

  // Pending / waiting_for_stock
  const pend=await executeLiveOrder({route:{source:'hmk',id:1},idempotencyKey:'idem-key-123456',env,liveEnabled:true,fetchImpl:async()=>({status:202,json:async()=>({id:'ORD-2',status:'pending',waiting_for_stock:true})})});
  assert.equal(pend.outcome,'pending');
});

test('Schema v9 invoice-bound top-ups, BaridiMob semi-auto queue, and /terms AR/EN/FR',()=>{
  const dir=tmpDir(), f=path.join(dir,'state.json');
  try{
    const s=openStore(f);
    s.touchCustomer('tg:200200',{id:200200,first_name:'Karim'});

    // Strict mode blocks unclaimed/no-invoice deposits
    assert.equal(s.matchTopupIntent({owner:'tg:200200',method:'binance_pay',actualAmountCents:500,txTime:Date.now(),strict:true}).reason,'no_invoice');
    const inv=s.createTopupIntent({owner:'tg:200200',method:'binance_pay',expectedAmountCents:500});
    assert.equal(inv.ok,true);
    // Rejects underpayment & pre-invoice old tx
    assert.equal(s.matchTopupIntent({owner:'tg:200200',method:'binance_pay',actualAmountCents:400,txTime:Date.now(),strict:true}).reason,'invoice_mismatch');
    assert.equal(s.matchTopupIntent({owner:'tg:200200',method:'binance_pay',actualAmountCents:500,txTime:Date.now()-600000,strict:true}).reason,'invoice_mismatch');
    // Accepts matching fresh tx & consumes
    const ok=s.matchTopupIntent({owner:'tg:200200',method:'binance_pay',actualAmountCents:500,txTime:Date.now(),strict:true});
    assert.equal(ok.ok,true);
    assert.equal(s.consumeTopupIntent(ok.intent.id),true);
    assert.equal(s.matchTopupIntent({owner:'tg:200200',method:'binance_pay',actualAmountCents:500,txTime:Date.now(),strict:true}).reason,'no_invoice');

    // BaridiMob semi-auto queue
    assert.equal(parseTelegramCommand('/terms','u1'),'terms');
    const bp=new Map([['u1',Date.now()]]);
    assert.equal(parseTelegramCommand('2500 98451234','u1',{baridiPending:bp}),'baridiSubmit:2500 98451234');
    const bd=s.createBaridiRequest({owner:'tg:200200',amountDzd:2500,refId:'98451234'});
    assert.equal(bd.ok,true);
    assert.equal(s.createBaridiRequest({owner:'tg:200200',amountDzd:2500,refId:'98451234'}).reason,'duplicate');
    assert.equal(s.stats().pendingBaridi,1);
    s.resolveBaridiRequest({id:bd.topup.id,approve:true,amountCents:1000,actor:'admin'});
    assert.equal(s.walletBalance('tg:200200'),1000);
    assert.equal(s.stats().pendingBaridi,0);
    assert.throws(()=>s.resolveBaridiRequest({id:bd.topup.id,approve:true,amountCents:1000}),/already resolved/);
  }finally{rm(dir)}

  // /terms renders cleanly in AR/EN/FR with zero Unicode emojis
  const isoFile=path.join(dir,'iso.json');
  const prevFile=process.env.TAKILA_PREVIEW_FILE;
  process.env.TAKILA_PREVIEW_FILE=isoFile;
  delete require.cache[require.resolve('./takila.cjs')];
  try{
    const app=require('./takila.cjs');
    for(const lang of ['ar','en','fr']){
      app.screen('u_t','lang:'+lang);
      const tv=app.renderMessage(app.screen('u_t','terms'),false);
      assert.doesNotMatch(tv.text,EMOJI_RE);
      assert.ok(tv.text.length>120);
    }
  }finally{
    delete require.cache[require.resolve('./takila.cjs')];
    if(prevFile===undefined)delete process.env.TAKILA_PREVIEW_FILE;else process.env.TAKILA_PREVIEW_FILE=prevFile;
    rm(dir);
  }
});

test('ADMIN_LIVE_CHECKOUT=1 routes admin and Telegram preview accounts through real-money escrow while keeping browser in preview',async()=>{
  const dir=tmpDir(),isoFile=path.join(dir,'admin-live.json');
  const prevFile=process.env.TAKILA_PREVIEW_FILE;
  const prevLive=process.env.ADMIN_LIVE_CHECKOUT;
  const prevFul=process.env.LIVE_FULFILLMENT_ENABLED;
  process.env.TAKILA_PREVIEW_FILE=isoFile;
  process.env.ADMIN_LIVE_CHECKOUT='1';
  process.env.LIVE_FULFILLMENT_ENABLED='1';
  delete require.cache[require.resolve('./takila.cjs')];
  try{
    const app=require('./takila.cjs');
    app.db.settings.checkoutMode='live';
    const item=app.db.products.find(p=>p.active&&!p.routed);
    assert.ok(item);
    app.screen('admin','lang:en');
    const adminCard=app.screen('admin','item:'+item.id);
    assert.match(adminCard.buttons[0][0].label,/Buy now/);
    assert.match(adminCard.text,/Instant wallet escrow/);
    const buyCmd=adminCard.buttons[0][0].data;
    const buyRes=await app.customerScreen('admin',buyCmd);
    assert.match(buyRes.text,/Insufficient balance/,'Zero-balance admin must hit real wallet escrow, not DEMO order');
    assert.doesNotMatch(buyRes.text,/DEMO-/);
    // Browser console preview drawer stays safely in preview mode
    app.screen('browser','lang:en');
    const browserCard=app.screen('browser','item:'+item.id);
    assert.match(browserCard.buttons[0][0].label,/Simulate order/);
  }finally{
    delete require.cache[require.resolve('./takila.cjs')];
    if(prevFile===undefined)delete process.env.TAKILA_PREVIEW_FILE;else process.env.TAKILA_PREVIEW_FILE=prevFile;
    if(prevLive===undefined)delete process.env.ADMIN_LIVE_CHECKOUT;else process.env.ADMIN_LIVE_CHECKOUT=prevLive;
    if(prevFul===undefined)delete process.env.LIVE_FULFILLMENT_ENABLED;else process.env.LIVE_FULFILLMENT_ENABLED=prevFul;
    rm(dir);
  }
});
