const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.join(require('node:os').tmpdir(),require('node:crypto').randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');
test.after(()=>fs.rmSync(file,{force:true}));
const view=cmd=>app.screen('private',cmd);
test('Arabic greeting, account details and premium entity ranges',()=>{
 app.visitors.set('private',{first_name:'تجربة 💎',id:123456,username:'sampleuser'});
 const v=view('home');
 assert.match(v.text,/أهلًا بك في VEXO SUB/);
 assert.match(v.text,/123456/);
 assert.match(v.text,/تجربة 💎/);
 assert.deepEqual(v.buttons.map(r=>r.length),[1,2,1,2,2]);
 const entities=app.messageEntities(v,true);
 assert.equal(entities.find(e=>e.type==='text_link').url,'https://t.me/sampleuser');
 for(const e of entities)assert.ok(e.offset+e.length<=v.text.length&&e.length>0);
 assert.ok(entities.some(e=>e.type==='blockquote'));
 assert.ok(!app.messageEntities(v,false).some(e=>e.type==='custom_emoji'));
});
test('menu routes are private, deferred features are labeled',()=>{
 for(const cmd of ['home','profile','help','wallet','settings','shop']){
  const v=view(cmd);assert.doesNotMatch(JSON.stringify(v),/hmk|storebat|supplier|https:\/\/store/i);
  for(const b of v.buttons.flat()){
   assert.ok(Buffer.byteLength(b.data)<=64);
   if(b.data.startsWith('soon:')){
    assert.match(b.label,/قريبًا/);assert.match(view(b.data).text,/قريبًا/);
   }
  }
 }
});
test('language selection and product search',async()=>{
 assert.match(view('lang:en').text,/Welcome/);
 assert.match(view('settings').text,/Language/);
 assert.match(view('lang:fr').text,/Bienvenue/);
 assert.match(view('lang:ar').text,/أهلًا/);
 Object.assign(app.hmk,{updated:Date.now(),catalog:[
  {name:'Example Pro',id:72,delivery:'instant',price:'1.00',currency:'USD',min_quantity:1,max_quantity:5,stock:3,in_stock:true},
  {name:'Example Out',id:73,delivery:'instant',price:'1.00',currency:'USD',min_quantity:1,max_quantity:5,stock:0,in_stock:false}
 ]});
 const r=await app.customerScreen('private','query:example');
 const labels=r.buttons.flat().map(b=>b.label);
 assert.ok(!labels.some(t=>/Example Pro/.test(t)));
 assert.ok(!labels.some(t=>/Example Out/.test(t)));
});
test('blue groups precede direct green plans and sold-out items stay hidden',()=>{
 const emptyShop=app.keyboard(view('shop'),true).inline_keyboard.flat();
 assert.equal(emptyShop.filter(b=>b.callback_data.startsWith('brand:brand')).length,0,'Zero phantom empty brands when catalog is empty');

 const items=[
  {name:'Spotify Premium 1M',id:11,delivery:'instant',price:'4.00',currency:'USD',min_quantity:1,max_quantity:5,stock:5,in_stock:true},
  {name:'Spotify Family 1M',id:12,delivery:'manual',delivery_hours:2,price:'5.00',currency:'USD',min_quantity:1,max_quantity:5,stock:3,in_stock:true},
  {name:'Canva Pro 1Y',id:13,delivery:'instant',price:'2.00',currency:'USD',min_quantity:1,max_quantity:5,stock:10,in_stock:true},
  {name:'Canva Edu 1Y',id:14,delivery:'instant',price:'1.50',currency:'USD',min_quantity:1,max_quantity:5,stock:4,in_stock:true},
  {name:'iLovePDF Pro',id:91,delivery:'instant',price:'1.00',currency:'USD',min_quantity:1,max_quantity:5,stock:5,in_stock:true},
  {name:'Picsart Pro',id:1,delivery:'instant',price:'1.00',currency:'USD',min_quantity:1,max_quantity:5,stock:5,in_stock:true},
  {name:'Zoom',id:3,delivery:'manual',delivery_hours:2,price:'3.00',currency:'USD',min_quantity:1,max_quantity:5,stock:5,in_stock:true},
  {name:'Replit Core',id:4,delivery:'instant',price:'4.00',currency:'USD',min_quantity:1,max_quantity:5,stock:0,in_stock:false},
  {name:'Unknown Mystery Pack',id:5,delivery:'instant',price:'5.00',currency:'USD',min_quantity:1,max_quantity:5,stock:5,in_stock:true}
 ];
 Object.assign(app.hmk,{updated:Date.now(),catalog:items});
 app.action({op:'publishBatch',items:app.catalog().filter(g=>g.inStock).map(g=>({id:g.id,priceUsd:'9.00'}))});

 const shopView=view('shop');
 const shopKb=app.keyboard(shopView,true).inline_keyboard;
 const flat=shopKb.flat();
 const brandBtns=flat.filter(b=>b.callback_data.startsWith('brand:'));
 assert.equal(brandBtns.length,2);
 assert.ok(brandBtns.every(b=>b.style==='primary'&&/^\d{15,21}$/.test(b.icon_custom_emoji_id)));
 for(const cmd of ['shop','brand:all','brand:instock','shop:2']){
  const buttons=view(cmd).buttons.flat();
  assert.deepEqual(buttons.slice(0,5).map(b=>b.style),['primary','primary','success','success','success']);
  assert.equal(buttons.filter(b=>b.data.startsWith('plan:')).length,3);
  assert.ok(!buttons.some(b=>/Picsart|Replit/.test(b.label)||b.key==='next'));
 }
 const direct=flat.filter(b=>b.callback_data.startsWith('plan:'));
 assert.ok(direct.every(b=>b.callback_data.endsWith(':shop')));
 assert.ok(direct.some(b=>/ilovepdf/i.test(b.text)));
 const plans=brandBtns.flatMap(b=>view(b.callback_data).buttons.flat().filter(x=>x.data.startsWith('plan:')));
 assert.equal(plans.length,4);
 items[1].stock=0; items[1].in_stock=false;
 assert.equal(view('brand:brand12').buttons.flat().filter(b=>b.data.startsWith('plan:')).length,1);
 assert.ok(view('shop').buttons.flat().some(b=>b.style==='success'&&/Spotify/.test(b.label)));
});
test('byte-aware /shop and brand:* pagination stays safely below Telegram 10 KB reply_markup limit',()=>{
 const big=Array.from({length:120},(_,i)=>({
  name:`Brand${i} Subscription Special Offer Plan Pro Max ${i} 12 Months`,
  id:5000+i,delivery:i%2===0?'instant':'manual',delivery_hours:i%2?2:undefined,
  price:'2.50',currency:'USD',min_quantity:1,max_quantity:5,stock:10,in_stock:true
 }));
 Object.assign(app.hmk,{updated:Date.now(),catalog:big});
 app.action({op:'publishBatch',items:app.catalog().filter(g=>g.inStock).map(g=>({id:g.id,priceUsd:'9.00'}))});
 for(const cmd of ['shop','brand:all','brand:instock']){
  const v=view(cmd);
  const kb=app.keyboard(v,true);
  const bytes=Buffer.byteLength(JSON.stringify(kb),'utf8');
  assert.ok(bytes<=8800,`${cmd} exceeded safe byte limit: ${bytes}`);
 }
 const seen=new Set();
 const groups=view('brand:more').buttons.flat().filter(b=>b.data.endsWith(':range'));
 for(const group of groups){
  const kb=app.keyboard(view(group.data),true);
  assert.ok(Buffer.byteLength(JSON.stringify(kb),'utf8')<=8800);
  for(const b of kb.inline_keyboard.flat()){
   if(b.callback_data.startsWith('plan:'))seen.add(b.callback_data.split(':')[1]);
  }
 }
 assert.equal(seen.size,big.length);
});

test('39 singles fit one menu without arrows',()=>{
 const saved=app.db.products;
 try{
  app.db.products=app.summary().brands.filter(b=>app.selectedForShop({brand:b.key})).slice(0,39).map((b,i)=>({id:'custom'+i,name:b.name,brand:b.key,active:true,price:100}));
  Object.assign(app.hmk,{updated:Date.now(),catalog:[]});
  const buttons=view('shop').buttons.flat();
  assert.equal(buttons.filter(b=>b.data.startsWith('plan:')).length,39);
  assert.ok(!buttons.some(b=>b.key==='next'||b.key==='back'));
  assert.ok(Buffer.byteLength(JSON.stringify(app.keyboard(view('shop'),true)))<=8800);
 }finally{app.db.products=saved}
});

test('removed products stay hidden across restocks and old brand buttons',()=>{
 for(const name of ['PLOY 12M FW','Shahid VIP','Zzgram Pro','Essentials 1Y','Resend Pro 12m',
  '[ USA ] .EDU Email','APIFY - Ready-Account','HBO Premium','Headspace Premium',
  'Leonardo Seedance 2.5','Skillshare','OpenRouter $100 in credits']){
  assert.equal(app.selectedForShop({name,brand:'more',inStock:true}),false,name);
 }
 assert.equal(app.selectedForShop({brand:'brand72',name:'iLovePDF'}),true);
 assert.equal(app.selectedForShop({brand:'brand77',name:'Waking Up'}),false);
 assert.deepEqual(view('brand:brand77').buttons,view('shop').buttons);
});
