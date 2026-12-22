'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.join(require('node:os').tmpdir(),require('node:crypto').randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');
const {buildOrderRequest,extractDeliveryText,classifyOutcome}=require('./fulfill.cjs');
const {tiger,TIGER_ALLOWED_IDS,tigerMoney,tigerQuote,tigerPayload,tigerResult,lookupTiger,normalizeTiger,action,screen}=app;
screen('browser','lang:en');
test.after(()=>fs.rmSync(file,{force:true}));

test('tigerMoney, tigerQuote and tigerPayload enforce exact USD cents and valid refs',()=>{
  assert.equal(tigerMoney(0),0);
  assert.equal(tigerMoney(299),299);
  assert.throws(()=>tigerMoney(-1));
  assert.throws(()=>tigerMoney(2.99));
  assert.throws(()=>tigerMoney('299'));

  const p={id:'p_0c4b0da6216599ac0bcb8c8a',currency:'USD',price:'2.99',stock:50,in_stock:true,min_qty:1,max_qty:100};
  assert.equal(tigerQuote(p,1),299);
  assert.equal(tigerQuote(p,3),897);
  assert.throws(()=>tigerQuote(p,101));
  assert.throws(()=>tigerQuote({...p,currency:'USDT'},1));
  assert.throws(()=>tigerQuote({...p,in_stock:false},1));

  const req=tigerPayload(p,2,'order-tiger-1001');
  assert.deepEqual(req,{path:'/orders',headers:{'Idempotency-Key':'order-tiger-1001'},body:{product_id:'p_0c4b0da6216599ac0bcb8c8a',quantity:2}});
  assert.throws(()=>tigerPayload({...p,id:'../balance'},1,'order-tiger-1002'));
});

test('tigerResult and lookupTiger strip delivery credentials and handle errors safely',async()=>{
  const raw={id:'7d1c0c1e-2a54-4d0f-9a0e-4f1d2a8f7b11',product_id:'p_0c4b0da6216599ac0bcb8c8a',
    status:'delivered',quantity:1,total_cents:299,currency:'USD',
    delivery:['secret-code-xyz'],created_at:'2026-12-22T18:00:00.000Z'};
  const r=await lookupTiger(raw.id,p=>{assert.equal(p,'orders/'+raw.id);return raw});
  assert.equal(r.state,'Delivered');
  assert.equal(r.total,'2.99');
  assert.doesNotMatch(JSON.stringify(r),/secret-code-xyz/);
  await assert.rejects(lookupTiger('../balance',()=>raw),/Invalid/);
  await assert.rejects(lookupTiger('other-order-id',()=>raw),/mismatch/);

  assert.equal(tigerResult({id:'ord-1',status:'processing'},{id:'ord-1'}).state,'Pending');
  assert.equal(tigerResult({error:'rate_limited'},{}).state,'Rate limited');
  assert.equal(tigerResult({error:'idempotency_conflict'},{}).state,'Look up original key');
  assert.equal(tigerResult({error:'insufficient_balance'},{}).state,'Rejected');
  assert.equal(tigerResult({error:'quote_unavailable_or_changed'},{}).state,'Rejected');
  assert.equal(tigerResult({error:'request_failed'},{}).state,'Review');
});

test('normalizeTiger enforces curated allowlist and strips supplier branding',()=>{
  assert.equal(TIGER_ALLOWED_IDS.size,21);
  const raw=[
    {id:'p_0c4b0da6216599ac0bcb8c8a',name:'Gemini Plus 12 Months (Link) @TigerStoreGlobal_bot',family:'Gemini',
      description:'Via https://bot-production-36e9d811.up.railway.app support @Tiger_store_support',
      warranty:'1-Hour Activation Warranty Hold',warranty_seconds:null,price_cents:299,currency:'USD',stock:619,available:true},
    {id:'p_f4cd52de1091f5dc670b9123',name:'Muse AI 4B Token',family:'Muse AI',
      description:'Format: Email | Password',warranty:'No Warranty',warranty_seconds:0,price_cents:44,currency:'USD',stock:1538,available:true},
    {id:'p_ee8fc8d28af4f1ce39a9409b',name:'Link Gemini Plus 12M (Need Card)',family:'Gemini',
      description:'Need card to activate',warranty:'- Holding warranty: 24 hours',warranty_seconds:86400,price_cents:445,currency:'USD',stock:54,available:true},
    {id:'p_blocked_random_junk_id',name:'Bidetfinder 30 Days',family:'Misc',
      description:'Should be filtered out',warranty:'',warranty_seconds:0,price_cents:99,currency:'USD',stock:100,available:true},
    {id:'p_1619d0cfca29d6f376a36876',name:'Muse AI 2B Token (NW)',family:'Muse AI',
      description:'Actually 1B mismatch — excluded',warranty:'NW',warranty_seconds:0,price_cents:16,currency:'USD',stock:389,available:true}
  ];
  const norm=normalizeTiger(raw);
  assert.equal(norm.length,3);
  assert.equal(norm.find(x=>x.id==='p_0c4b0da6216599ac0bcb8c8a').warranty_days,null);
  assert.equal(norm.find(x=>x.id==='p_f4cd52de1091f5dc670b9123').warranty_days,0);
  assert.equal(norm.find(x=>x.id==='p_ee8fc8d28af4f1ce39a9409b').warranty_days,1);

  Object.assign(tiger,{catalog:norm,balance:'0.00',currency:'USD',updated:Date.now()});
  const g=app.catalog().find(x=>x.offers.some(o=>o.source==='tiger'&&o.id==='p_0c4b0da6216599ac0bcb8c8a'));
  assert.ok(g);
  assert.equal(g.lowBalance,true);
  action({op:'tiger',id:'p_0c4b0da6216599ac0bcb8c8a',priceUsd:'4.99'});
  const view=screen('privacy','item:'+g.id);
  assert.doesNotMatch(JSON.stringify(view),/tiger|railway\.app/i);
});

test('fulfill.cjs builds and classifies Tiger live order contract safely',()=>{
  const req=buildOrderRequest('tiger',{source:'tiger',id:'p_0c4b0da6216599ac0bcb8c8a'},'vexo-order-1234',{TIGER_KEY:'tgr_test'});
  assert.equal(req.url,'https://bot-production-36e9d811.up.railway.app/api/v1/orders');
  assert.equal(req.headers.Authorization,'Bearer tgr_test');
  assert.equal(req.headers['Idempotency-Key'],'vexo-order-1234');
  assert.deepEqual(req.body,{product_id:'p_0c4b0da6216599ac0bcb8c8a',quantity:1});

  assert.equal(extractDeliveryText('tiger',{delivery:['line1','line2']}),'line1\nline2');
  assert.deepEqual(
    classifyOutcome('tiger',201,{id:'ord-9',status:'delivered',delivery:['ACC:PASS']}),
    {outcome:'delivered',supplierOrderId:'ord-9',code:'ACC:PASS'}
  );
  assert.deepEqual(classifyOutcome('tiger',202,{id:'ord-9',status:'processing'}),{outcome:'pending',supplierOrderId:'ord-9'});
  assert.deepEqual(classifyOutcome('tiger',200,{id:'ord-9',status:'delivered',delivery:[]}),{outcome:'review',reason:'missing_content',supplierOrderId:'ord-9'});
  assert.deepEqual(classifyOutcome('tiger',409,{error:'insufficient_balance'}),{outcome:'refund',reason:'insufficient_balance'});
  assert.deepEqual(classifyOutcome('tiger',409,{error:'quote_unavailable_or_changed'}),{outcome:'refund',reason:'quote_unavailable_or_changed'});
  assert.deepEqual(classifyOutcome('tiger',409,{error:'idempotency_conflict'}),{outcome:'review',reason:'idempotency_conflict'});
});
