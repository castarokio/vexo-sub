'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const file=path.join(os.tmpdir(),'takila-hmk-'+crypto.randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
test.after(()=>{for(const p of [file,file+'.bak',file+'.tmp'])fs.rmSync(p,{force:true})});
const {lookupHmk,hmkResult}=require('./takila.cjs');
const order={id:'ORD-7F2A1C',status:'delivered',product_id:279,quantity:3,delivered_quantity:3,
  unit_price:'0.95',total:'2.85',refunded:'0.00',currency:'USD',idempotency_key:'order-10442',
  items:['secret1','secret2','secret3'],content:'secret',customer_input:'secret',instructions:'secret'};
test('lookup verifies reference and strips fulfillment fields',async()=>{
  for(const [kind,ref,url] of [['id',order.id,'orders/ORD-7F2A1C'],['key',order.idempotency_key,'orders/by-key/order-10442']]){
    const r=await lookupHmk(kind,ref,path=>{assert.equal(path,url);return order});
    assert.equal(r.state,'Delivered');
    assert.doesNotMatch(JSON.stringify(r),/secret/);
  }
  await assert.rejects(lookupHmk('id','../me',()=>order),/Invalid/);
  await assert.rejects(lookupHmk('key','order-10443',()=>order),/mismatch/);
});
test('manual and restocking statuses with deadline',async()=>{
  for(const wait of [true,false]){
    const r=await lookupHmk('id',order.id,()=>({...order,delivered_quantity:0,status:'pending',items:[],
      waiting_for_stock:wait,deliver_by:wait?'2026-12-21T13:40:00+00:00':null}));
    assert.equal(r.state,wait?'Awaiting stock':'Pending');
    assert.equal(r.pending,true);
    assert.equal(r.deadline,wait?'2026-12-21T13:40:00.000Z':null);
  }
});
test('partial fulfillment, full refund and inconsistent amounts',()=>{
  const state=fields=>hmkResult({...order,...fields},order).state;
  const partial={delivered_quantity:2,items:['a','b'],refunded:'0.95'};
  assert.equal(state(partial),'Partial refund');
  assert.equal(state({...partial,refunded:'0.94'}),'Review');
  assert.equal(state({status:'failed',delivered_quantity:0,items:[],refunded:'2.85'}),'Supplier refunded');
  assert.equal(state({total:'oops'}),'Review');
  assert.equal(state({items:['a','b','']}),'Review');
  assert.equal(state({error:{charged:null,code:'internal_error'}}),'Look up original key');
});
