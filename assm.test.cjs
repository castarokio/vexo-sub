'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.join(require('node:os').tmpdir(),require('node:crypto').randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');
const {assm,assmMoney,assmQuote,assmPayload,assmResult,lookupAssm,normalizeAssm,action,screen,keyboard}=app;
screen('browser','lang:en');
test.after(()=>fs.rmSync(file,{force:true}));

test('money parsing preserves precision without rounding balance up',()=>{
  assert.equal(assmMoney('16.83999999','floor'),1683);
  assert.equal(assmMoney('0.00000000','floor'),0);
  assert.equal(assmMoney('3.20','exact'),320);
  assert.equal(assmMoney('1.991','ceil'),200);
  assert.throws(()=>assmMoney('1.991','exact'));
  assert.throws(()=>assmMoney('-1.00','floor'));
  assert.throws(()=>assmMoney('oops','ceil'));
});

test('quote tiers and pure order payload validation',()=>{
  const p={id:57,name:'Figma PRO EDU',price:'3.50',available:true,stock:10,max_quantity:5,type:'instant',
    quantity_discounts:[{min_quantity:3,discount_percent:'10',unit_price:'3.15'}]};
  assert.equal(assmQuote(p,1),350);
  assert.equal(assmQuote(p,3),945);
  assert.throws(()=>assmQuote(p,6));
  assert.throws(()=>assmQuote({...p,available:false},1));
  const req=assmPayload(p,2,'order-assm-1001',{link_format:'short'});
  assert.deepEqual(req,{path:'/v1/orders',headers:{'Idempotency-Key':'order-assm-1001'},
    body:{product_id:57,quantity:2,link_format:'short'}});
  assert.throws(()=>assmPayload(p,1,'bad'));
  assert.throws(()=>assmPayload(p,1,'order-assm-1002',{link_format:'other'}));
  const boost={...p,id:119,type:'dropship',max_quantity:24,input_required:true};
  assert.throws(()=>assmPayload(boost,2,'order-assm-1003'),/discord invite/);
  assert.equal(assmPayload(boost,2,'order-assm-1003',{discord_invite:'https://discord.gg/demo'}).body.discord_plan,'1m');
});

test('order lookup validates integer ID and strips delivery item',async()=>{
  const order={order_id:8842,product_id:57,status:'completed',item:'secret-email|secret-pass|2fa',
    price:'3.50',created_at:'2026-12-21T18:00:00+00:00'};
  const r=await lookupAssm('8842',p=>{assert.equal(p,'orders/8842');return order});
  assert.equal(r.state,'Delivered');
  assert.equal(r.price,'3.50');
  assert.equal(r.pending,false);
  assert.equal(r.createdAt,'2026-12-21T18:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(r),/secret/);
  await assert.rejects(lookupAssm('../balance',()=>order),/Invalid/);
  await assert.rejects(lookupAssm('0',()=>order),/Invalid/);
  await assert.rejects(lookupAssm('8843',()=>order),/mismatch/);
});

test('order status and create response reconciliation',()=>{
  const status={order_id:10,product_id:57,status:'completed',item:'cred',price:'3.50',created_at:'2026-12-21T18:00:00Z'};
  assert.equal(assmResult(status,{order_id:10,product_id:57}).state,'Delivered');
  assert.equal(assmResult({...status,item:''},{order_id:10}).state,'Review');
  assert.equal(assmResult({...status,status:'pending',item:null},{order_id:10}).state,'Pending');
  assert.equal(assmResult({...status,status:'pending',item:'leak'},{order_id:10}).state,'Review');
  assert.equal(assmResult({...status,status:'refunded',item:null},{order_id:10}).state,'Supplier refunded');
  const create={product_id:57,quantity:2,status:'completed',delivered_count:2,charged:'7.00',error:null,
    orders:[{order_id:1,status:'completed',item:'a'},{order_id:2,status:'completed',item:'b'}]};
  assert.equal(assmResult(create,{product_id:57,quantity:2}).state,'Delivered');
  assert.equal(assmResult({...create,status:'partial',delivered_count:1,charged:'3.50',
    orders:[{order_id:1,status:'completed',item:'a'},{order_id:2,status:'failed',item:null}]},{product_id:57,quantity:2}).state,'Partial');
  assert.equal(assmResult({...create,status:'pending',delivered_count:0,charged:'7.00',
    orders:[{order_id:1,status:'pending',item:null}]},{product_id:57,quantity:2}).state,'Pending');
  assert.equal(assmResult({...create,status:'failed',delivered_count:0,charged:'0.00',orders:[]},{product_id:57,quantity:2}).state,'Failed');
  assert.equal(assmResult({...create,status:'failed',delivered_count:0,charged:'3.50',orders:[]},{product_id:57,quantity:2}).state,'Review');
  assert.equal(assmResult({error:{code:'rate_limited',message:'slow'}},{product_id:57}).state,'Rate limited');
  assert.equal(assmResult({error:{code:'idempotency_conflict',message:'dup'}},{product_id:57}).state,'Look up original order');
  assert.equal(assmResult({error:{code:'insufficient_balance',message:'low'}},{product_id:57}).state,'Rejected');
});

test('ASSM catalog respects balance, cost ceiling, privacy and custom emojis',()=>{
  const raw=[
    {id:57,name:'📝 Notion Business · 3 Months GaniBot @ne_gan1 https://api.assmofficial.store',
      description:'<b>Notion Business for 3 months</b>\n• 300 Notion credits per month.\n• A payment method is required for activation.\nNo warranty after activation.\nContact @ne_gan1',price:'3.50',stock:12,available:true,max_quantity:null,type:'dropship',quantity_discounts:[]},
    {id:161,name:'🇲🇽 Spotify MX 3M',description:'Spotify Mexico 3 months. Full warranty.',price:'0.80',stock:0,available:false,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:162,name:'Telegram Premium · 6 Months',description:'Official 6-month gift link. After purchase, message @ne_gan1 — delivery is handled manually.',
      price:'15.00',stock:8,available:true,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:124,name:'✉️ Emails Outlook/hotmail',description:'Hotmail / Outlook account. Login warranty.',price:'0.02',stock:4,available:true,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:119,name:'Discord Boost · 1 month',description:'A valid invite is required in the discord_invite field.',
      price:'0.17',stock:10,available:true,max_quantity:24,type:'dropship',quantity_discounts:[]}
  ];
  Object.assign(assm,{catalog:normalizeAssm(raw),balance:'0.00000000',currency:'USDT',updated:Date.now()});
  const boost=assm.catalog.find(x=>x.id===119);
  assert.equal(boost.input_required,true);
  assert.equal(assm.catalog.find(x=>x.id===162).delivery,'manual');
  // Out-of-stock and input-required items cannot be published
  assert.throws(()=>action({op:'assm',id:161,priceUsd:'1.50'}),/Check listing/);
  assert.throws(()=>action({op:'assm',id:119,priceUsd:'1.00'}),/Check listing/);

  // In-stock offer CAN be published for preview even while supplier wallet is $0, with lowBalance flagged for admin
  const notionBefore=app.catalog().find(g=>g.offers.some(o=>o.source==='assm'&&o.id===57));
  assert.equal(notionBefore.lowBalance,true);
  action({op:'assm',id:57,priceUsd:'5.00'});
  const notionGroup=app.catalog().find(g=>g.offers.some(o=>o.source==='assm'&&o.id===57));
  assert.equal(notionGroup.brand,'brand16');
  assert.equal(notionGroup.name,'Notion Business · 3 Months');
  const spotifyGroup=app.catalog().find(g=>g.offers.some(o=>o.source==='assm'&&o.id===161));
  assert.equal(spotifyGroup.brand,'brand12');
  assert.equal(spotifyGroup.name,'Spotify MX 3M');
  // Hidden from both brand listings and stale plan callbacks.
  assert.ok(!screen('browser','brand:brand12').buttons.flat().some(b=>b.data.startsWith('plan:')));
  assert.deepEqual(screen('browser','plan:'+spotifyGroup.id).buttons,screen('browser','shop').buttons);

  const cmd=screen('browser','item:'+notionGroup.id).buttons[0][0].data;
  assert.match(cmd,/^buy:p:|^buy:p/);
  assm.catalog.find(x=>x.id===57).price='4.00';
  assert.match(screen('browser',cmd).text,/Offer changed/);

  for(const viewCmd of ['shop','brand:brand16','brand:brand12','brand:brand19','brand:brand24','brand:brand25','brand:all','plan:'+notionGroup.id]){
    const v=screen('privacy',viewCmd);
    assert.doesNotMatch(JSON.stringify(v),/assm|ganibot|ne_gan1|https:\/\/api|plan:57|📝|🇲🇽|✉️/i);
  }
  action({op:'assm',id:124,priceUsd:'1.00'});
  action({op:'assm',id:162,priceUsd:'20.00'});
  const outlookBtn=keyboard(screen('privacy','brand:brand24'),true).inline_keyboard.flat().find(b=>b.callback_data.startsWith('plan:'));
  const tgBtn=keyboard(screen('privacy','brand:brand19'),true).inline_keyboard.flat().find(b=>/Telegram Premium/i.test(b.text));
  const discBtn=keyboard(screen('privacy','brand:brand25'),true).inline_keyboard.flat().find(b=>b.callback_data.startsWith('plan:'));
  assert.equal(tgBtn,undefined,'Telegram Premium stays hidden after publishing');
  assert.equal(discBtn,undefined,'Input-only products are hidden');
  assert.equal(outlookBtn.style,'success');
  assert.match(outlookBtn.icon_custom_emoji_id,/^\d{15,21}$/);
  const plainButtons=keyboard(screen('privacy','brand:all'),false).inline_keyboard.flat().filter(b=>b.callback_data.startsWith('plan:'));
  assert.ok(plainButtons.length>0);
  assert.ok(plainButtons.every(b=>!/^\s/.test(b.text)&&!/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(b.text)));
});
