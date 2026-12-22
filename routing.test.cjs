const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const file=path.join(os.tmpdir(),'takila-routing-'+crypto.randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
test.after(()=>{for(const p of [file,file+'.bak',file+'.tmp'])fs.rmSync(p,{force:true})});
const {groupOffers,quoteCost}=require('./routing.cjs');
const a={source:'hmk',id:15,name:'Example Pro 1 Year (FW)',delivery:'instant',cost:500,in_stock:true,warranty_days:300};
const b={source:'bat',id:20,name:'Example Pro 12M FW',delivery:'stock',cost:400,in_stock:true,warranty_days:300};
test('same listing survives repricing and stock changes',()=>{
 const g=groupOffers([a,b]);
 assert.equal(g.length,1);assert.equal(g[0].best.source,'bat');
 for(const change of [{cost:700},{in_stock:false},{cost:null}]){
  const [next]=groupOffers([{...b,...change},a]);
  assert.equal(next.id,g[0].id);assert.equal(next.best.source,'hmk');
 }
});
test('different terms remain separate',()=>{
 for(const change of [{name:'Example Pro 3M FW'},{warranty_days:1},{input_required:true},{delivery:'manual'}])
   assert.equal(groupOffers([a,{...b,...change}]).length,2);
});
test('only matching in-stock one-unit quotes qualify',()=>{
 const q={quantity:1,product_id:20,unit_price:3.99,total:3.99,stock:3,delivery_type:'stock'};
 assert.equal(quoteCost(q,20),399);
 for(const bad of [{stock:0},{product_id:18},{total:4},{quantity:2}])assert.equal(quoteCost({...q,...bad},20),null);
});
test('customer screens contain no supplier names, raw references or links',()=>{
 const app=require('./takila.cjs');
 Object.assign(app.hmk,{updated:Date.now(),catalog:[{...a,name:'HMK Store Example @seller',description:'https://example.com'}]});
 for(const cmd of ['home','shop','guide','brand:more','plan:'+app.catalog()[0].id]){
  const view=app.screen('privacy',cmd);
  assert.doesNotMatch(JSON.stringify(view),/hmk|storebat|supplier|@seller|https:|plan:15/i);
  for(const row of view.buttons)for(const button of row)assert.ok(Buffer.byteLength(button.data)<=64);
 }
});
