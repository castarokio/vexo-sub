'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.join(require('node:os').tmpdir(),require('node:crypto').randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');
const {tvr,tvrMoney,tvrQuote,tvrPayload,tvrResult,lookupTvr,normalizeTvr,action,screen}=app;
screen('browser','lang:en');
test.after(()=>fs.rmSync(file,{force:true}));

test('tvrMoney and tvrQuote handle USDT numbers, sub-cent ceiling and bulk prices',()=>{
  assert.equal(tvrMoney(0),0);
  assert.equal(tvrMoney(0.42),42);
  assert.equal(tvrMoney(3.8),380);
  assert.equal(tvrMoney(3.6575),366);
  assert.throws(()=>tvrMoney(-2));
  assert.throws(()=>tvrMoney('bad'));

  const p={id:'p30',currency:'USDT',price:'3.80',stock:72,in_stock:true,min_qty:1,max_qty:100,
    bulk_prices:[{min_qty:5,unit_price:3.6575},{min_qty:11,unit_price:3.5625}],input_required:false};
  assert.equal(tvrQuote(p,1),380);
  assert.equal(tvrQuote(p,5),1830);
  assert.throws(()=>tvrQuote(p,101));
  assert.throws(()=>tvrQuote({...p,currency:'USD'},1));

  const req=tvrPayload(p,2,'order-tvr-1001');
  assert.deepEqual(req,{path:'/v1/orders',headers:{'Idempotency-Key':'order-tvr-1001'},body:{product_id:'p30',quantity:2}});
  const reqF=tvrPayload({...p,input_required:true},1,'order-tvr-1002',{Email:'x@y.z'});
  assert.deepEqual(reqF.body.fields,{Email:'x@y.z'});
});

test('tvrResult and lookupTvr strip delivery items, notes and handle errors',async()=>{
  const raw={ok:true,order:{code:'TVR-8F3K2M',status:'delivered',product_id:'p12',quantity:2,total:0.84,
    items:['secret-link-1','secret-link-2'],note:'secret supplier note',created_at:'2026-10-15T10:21:04Z'}};
  const r=await lookupTvr('TVR-8F3K2M',p=>{assert.equal(p,'orders/TVR-8F3K2M');return raw});
  assert.equal(r.state,'Delivered');
  assert.equal(r.total,'0.84');
  assert.doesNotMatch(JSON.stringify(r),/secret/);
  await assert.rejects(lookupTvr('../balance',()=>raw),/Invalid/);
  await assert.rejects(lookupTvr('TVR-WRONG',()=>raw),/mismatch/);

  assert.equal(tvrResult({ok:true,order:{code:'TVR-1',status:'processing'}},{code:'TVR-1'}).state,'Pending');
  assert.equal(tvrResult({ok:true,order:{code:'TVR-1',status:'refunded'}},{code:'TVR-1'}).state,'Supplier refunded');
  assert.equal(tvrResult({ok:false,error:{code:'rate_limited'}},{}).state,'Rate limited');
  assert.equal(tvrResult({ok:false,error:{code:'idempotency_conflict'}},{}).state,'Look up original key');
  assert.equal(tvrResult({ok:false,error:{code:'insufficient_balance'}},{}).state,'Rejected');
});

test('normalizeTvr maps string IDs, required_fields, bulk_prices and strips supplier names',()=>{
  const raw=[
    {id:'p30',name:'$500 Claude API Credits | 30 Days Toolverio',category:'',description:'Via https://api.toolverio.com @ToolverioBot',
      unit_price:3.8,currency:'USDT',stock:72,min_qty:1,max_qty:100,delivery:'instant',required_fields:[],
      bulk_prices:[{min_qty:5,unit_price:3.6575}],in_stock:true},
    {id:'p31',name:'Canva Pro Invite',category:'Canva Pro',description:'Manual activation',
      unit_price:1.5,currency:'USDT',stock:5,min_qty:1,max_qty:10,delivery:'instant',required_fields:['Email'],
      bulk_prices:[],in_stock:true}
  ];
  const norm=normalizeTvr(raw);
  assert.equal(norm.length,2);
  assert.equal(norm.find(x=>x.id==='p31').input_required,true);
  assert.equal(norm.find(x=>x.id==='p31').delivery,'manual');
  assert.equal(norm.find(x=>x.id==='p30').bulk_prices.length,1);

  Object.assign(tvr,{catalog:norm,balance:'0.00',currency:'USDT',updated:Date.now()});
  assert.throws(()=>action({op:'tvr',id:'p31',priceUsd:'3.00'}),/Check listing/);
  const g=app.catalog().find(x=>x.offers.some(o=>o.source==='tvr'&&o.id==='p30'));
  assert.ok(g);
  assert.equal(g.brand,'brand1');
  assert.equal(g.lowBalance,true);
  action({op:'tvr',id:'p30',priceUsd:'5.50'});
  const view=screen('privacy','item:'+g.id);
  assert.doesNotMatch(JSON.stringify(view),/toolverio|api\.toolverio/i);
});
