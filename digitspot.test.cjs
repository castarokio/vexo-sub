'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.join(require('node:os').tmpdir(),require('node:crypto').randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');
const {ds,dsMoney,dsQuote,dsPayload,dsResult,lookupDs,normalizeDs,action,screen}=app;
screen('browser','lang:en');
test.after(()=>fs.rmSync(file,{force:true}));

test('dsMoney and dsQuote handle numeric/string USD prices and stock checks',()=>{
  assert.equal(dsMoney(0),0);
  assert.equal(dsMoney(0.2),20);
  assert.equal(dsMoney(5),500);
  assert.equal(dsMoney('8.50'),850);
  assert.throws(()=>dsMoney(-1));
  assert.throws(()=>dsMoney('bad'));

  const p={id:171,currency:'USD',price:'8.00',stock:3,in_stock:true,input_required:false};
  assert.equal(dsQuote(p,1),800);
  assert.equal(dsQuote(p,3),2400);
  assert.throws(()=>dsQuote(p,4));
  assert.throws(()=>dsQuote({...p,in_stock:false},1));
  assert.throws(()=>dsQuote({...p,currency:'EUR'},1));

  const req=dsPayload(p,2,'order-ds-1001');
  assert.deepEqual(req,{path:'/v1/orders',headers:{'Idempotency-Key':'order-ds-1001'},body:{product_id:171,quantity:2}});
  const act={...p,id:165,input_required:true};
  assert.deepEqual(dsPayload(act,1,'order-ds-1002',{email:'a@b.c'}).body.arguments,{email:'a@b.c'});
});

test('dsResult and lookupDs strip delivery items, credentials and validate refs',async()=>{
  const raw={order_id:'ORD-3F9981F6',product_id:165,quantity:1,total_paid:3,fulfillment_status:'completed',
    items:['secret-code-123'],arguments:{email:'cust@example.com',password:'secret-pass'},created_at:'2026-12-06T02:10:37Z'};
  const r=await lookupDs('ORD-3F9981F6',p=>{assert.equal(p,'orders/ORD-3F9981F6');return raw});
  assert.equal(r.state,'Delivered');
  assert.equal(r.totalPaid,'3');
  assert.doesNotMatch(JSON.stringify(r),/secret|cust@example/);
  await assert.rejects(lookupDs('../me',()=>raw),/Invalid/);
  await assert.rejects(lookupDs('ORD-OTHER',()=>raw),/mismatch/);

  assert.equal(dsResult({order_id:'ORD-1',product_id:1,fulfillment_status:'pending'},{order_id:'ORD-1'}).state,'Pending');
  assert.equal(dsResult({order_id:'ORD-1',product_id:1,fulfillment_status:'wrong_password'},{order_id:'ORD-1'}).state,'Action needed');
  assert.equal(dsResult({detail:{error:'rate_limit_exceeded'}},{}).state,'Rate limited');
  assert.equal(dsResult({detail:{error:'insufficient_balance'}},{}).state,'Rejected');
});

test('normalizeDs filters API-TEST sandbox, prepends category brand, marks activation input_required and strips supplier refs',()=>{
  const raw=[
    {id:173,title:'API-TEST',category:null,description:'Test product',price:0.01,currency:'USD',stock:999,in_stock:true,product_type:'Credentials',delivery_type:'Automatic',requires_arguments:false},
    {id:175,title:'Basic 720p HD -- 1-Month Activation',category:'Netflix - Subscriptions',description:'Order via @DigitSpotBot https://bot.digit-spot.com',price:4.5,currency:'USD',stock:null,in_stock:true,product_type:'Activation',delivery_type:'Automatic',requires_arguments:true},
    {id:113,title:'APPLE MUSIC 6-Months Premium-Link',category:'APPLE MUSIC -Subscriptions',description:'6 months warranty. @DigitSpotBot',price:3,currency:'USD',stock:3,in_stock:true,product_type:'Coupon / Link',delivery_type:'Automatic',requires_arguments:false},
    {id:157,title:'Apple Music Account – 6 Month',category:'APPLE MUSIC -Subscriptions',description:'No warranty',price:2,currency:'USD',stock:0,in_stock:false,product_type:'Credentials',delivery_type:'Automatic',requires_arguments:false}
  ];
  const norm=normalizeDs(raw);
  assert.equal(norm.length,3,'API-TEST must be filtered out');
  assert.match(norm.find(x=>x.id===175).name,/^Netflix\b/);
  assert.equal(norm.find(x=>x.id===175).input_required,true);
  assert.equal(norm.find(x=>x.id===175).delivery,'manual');
  assert.equal(norm.find(x=>x.id===113).delivery,'instant');
  assert.equal(norm.find(x=>x.id===113).in_stock,true);

  Object.assign(ds,{catalog:norm,balance:'0.00',currency:'USD',updated:Date.now()});
  const nf=app.catalog().find(g=>g.offers.some(o=>o.source==='ds'&&o.id===175));
  assert.equal(nf.brand,'brand20','Netflix matched via category fallback');
  assert.throws(()=>action({op:'ds',id:175,priceUsd:'6.00'}),/Check listing/);
  assert.throws(()=>action({op:'ds',id:157,priceUsd:'4.00'}),/Check listing/);

  const am=app.catalog().find(g=>g.offers.some(o=>o.source==='ds'&&o.id===113));
  assert.equal(am.brand,'brand90','Apple Music mapped to dedicated brand');
  assert.equal(am.lowBalance,true);
  action({op:'ds',id:113,priceUsd:'4.50'});
  const view=screen('privacy','item:'+am.id);
  assert.doesNotMatch(JSON.stringify(view),/digit[\s_-]*spot|zzgram\.com|https:\/\/bot\./i);
});
