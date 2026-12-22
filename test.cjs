'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.join(require('node:os').tmpdir(),require('node:crypto').randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');
const {action,summary,screen}=app;
screen('browser','lang:en');
test.after(()=>fs.rmSync(file,{force:true}));
const buy=()=>screen('browser','item:art').buttons[0][0].data;
test('one code per order, isolated receipt, survives reload',()=>{
  const cmd=buy(),receipt='receipt:'+cmd.split(':')[3];
  const first=screen('browser',cmd).text;
  assert.match(first,/DEMO-/);
  assert.equal(screen('browser',cmd).text,first);
  assert.doesNotMatch(screen('admin',receipt).text,/DEMO-/);
  delete require.cache[require.resolve('./takila.cjs')];
  assert.equal(require('./takila.cjs').screen('browser',receipt).text,first);
});
test('pending delivery and timeout resolution',()=>{
  const cmd=buy();
  assert.match(screen('browser',cmd,'delay').text,/Pending/);
  app.settle(Date.now()+9000);
  assert.match(screen('browser',cmd).text,/DEMO-/);
  for(const delivered of [true,false]){
    const key=buy(),id=key.split(':')[3];
    assert.match(screen('browser',key,true).text,/Review/);
    action({op:'resolve',id,delivered});
    assert.throws(()=>action({op:'resolve',id,delivered}));
    assert.match(screen('browser',key).text,delivered?/DEMO-/:/Cancelled/);
  }
});
test('stale checkout and paused shop',()=>{
  const cmd=buy();
  action({op:'pause'});
  assert.match(screen('browser',cmd).text,/Offer changed/);
  action({op:'pause'});
  action({op:'price',id:'art',price:123});
  assert.match(screen('browser',cmd).text,/Offer changed/);
});
test('HMK listing closes on cost increase',()=>{
  const p={id:42,name:'Example',min_quantity:1,max_quantity:5,currency:'USD',price:'1.00',stock:1,in_stock:true};
  Object.assign(app.hmk,{catalog:[p],updated:Date.now()});
  action({op:'hmk',id:42,price:200});
  const cmd=screen('browser','item:'+app.catalog()[0].id).buttons[0][0].data;
  assert.match(cmd,/^buy:p/);
  p.price='2.00';
  assert.match(screen('browser',cmd).text,/Offer changed/);
});
test('StoreBat quote shape and browser script',()=>{
  assert.deepEqual(app.batRequest('quote',42),['/quote',{product_id:42,quantity:1}]);
  assert.throws(()=>app.batRequest('quote',-1));
  new Function(app.html.split(/<script[^>]*>/)[1].split('</script>')[0]);
});
