'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const file=path.join(os.tmpdir(),'takila-audit-'+crypto.randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');
const {screen,renderMessage,keyboard,parseTelegramCommand,action,hmk,assm,normalizeAssm}=app;

test.after(()=>{for(const p of [file,file+'.bak',file+'.tmp'])fs.rmSync(p,{force:true})});

const EMOJI_RE=/[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu;

function assertNoUncoveredEmoji(view,label){
  // Fallback (premium=false) MUST have ZERO standard Unicode emojis anywhere in text or buttons.
  const plain=renderMessage(view,false);
  assert.doesNotMatch(plain.text,EMOJI_RE,'Fallback text contains Unicode emoji on '+label+': '+JSON.stringify(plain.text));
  for(const e of plain.entities){
    assert.ok(e.offset>=0&&e.length>0&&e.offset+e.length<=plain.text.length,'Invalid fallback entity bounds on '+label);
    assert.notEqual(e.type,'custom_emoji','Fallback must not include custom_emoji on '+label);
  }
  const plainKb=keyboard(view,false).inline_keyboard.flat();
  for(const b of plainKb){
    assert.doesNotMatch(b.text,EMOJI_RE,'Fallback button contains Unicode emoji on '+label+': '+JSON.stringify(b.text));
    assert.ok(!/^\s/.test(b.text),'Fallback button has leading space on '+label+': '+JSON.stringify(b.text));
    assert.ok(Buffer.byteLength(b.callback_data)<=64,'callback_data > 64 bytes on '+label);
    assert.equal(b.icon_custom_emoji_id,undefined);
  }

  // Premium (premium=true): every Unicode emoji in text MUST be covered by a verified custom_emoji entity,
  // and ZERO buttons may contain Unicode emoji in button.text.
  const prem=renderMessage(view,true);
  const customSpans=prem.entities.filter(e=>e.type==='custom_emoji');
  for(const e of prem.entities){
    assert.ok(e.offset>=0&&e.length>0&&e.offset+e.length<=prem.text.length,'Invalid premium entity bounds on '+label);
    if(e.type==='custom_emoji')assert.match(e.custom_emoji_id,/^\d{15,21}$/,'Invalid custom_emoji_id on '+label);
  }
  for(const m of prem.text.matchAll(EMOJI_RE)){
    const idx=m.index;
    const covered=customSpans.some(e=>idx>=e.offset&&idx<e.offset+e.length);
    assert.ok(covered,'Bare Unicode emoji '+JSON.stringify(m[0])+' at '+idx+' on '+label+': '+JSON.stringify(prem.text));
  }
  const premKb=keyboard(view,true).inline_keyboard.flat();
  for(const b of premKb){
    assert.doesNotMatch(b.text,EMOJI_RE,'Premium button text contains Unicode emoji on '+label+': '+JSON.stringify(b.text));
    if(b.icon_custom_emoji_id)assert.match(b.icon_custom_emoji_id,/^\d{15,21}$/);
  }
}

test('Rule 1 & Rule 3 exhaustive audit across all customer routes and languages (ar, en, fr)',()=>{
  app.visitors.set('audit',{first_name:'Customer',id:987654,username:'takila_tester'});
  Object.assign(hmk,{updated:Date.now(),balance:'50.00',catalog:[
    {id:101,name:'🔥 ChatGPT Plus 1M HMK Store https://hmk.digital @seller',price:'4.50',currency:'USD',min_quantity:1,max_quantity:5,stock:9,in_stock:true,delivery:'instant',warranty_days:30},
    {id:102,name:'🎬 Adobe Creative Cloud 1M',price:'5.00',currency:'USD',min_quantity:1,max_quantity:5,stock:0,in_stock:false,delivery:'manual',delivery_hours:2,warranty_days:7}
  ]});
  Object.assign(assm,{updated:Date.now(),balance:'50.00000000',currency:'USDT',catalog:normalizeAssm([
    {id:201,name:'🇲🇽 Spotify MX 3M GaniBot @ne_gan1',description:'secret @ne_gan1',price:'0.80',stock:15,available:true,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:202,name:'Telegram Premium · 6 Months',description:'delivery is handled manually',price:'15.00',stock:8,available:true,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:203,name:'✉️ Emails Outlook/hotmail',description:'desc',price:'0.02',stock:5,available:true,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:204,name:'Discord Boost · 1 month',description:'discord_invite required',price:'0.17',stock:5,available:true,max_quantity:24,type:'dropship',quantity_discounts:[]}
  ])});
  const firstId=app.catalog().find(g=>g.offers.some(o=>o.id===101)).id;
  action({op:'publish',id:firstId,price:550});
  // Create sample orders in Delivered, Pending, Review, Cancelled states
  const buyInstant=screen('audit','item:art').buttons[0][0].data;
  const ordDelivered=buyInstant.split(':')[3];
  screen('audit',buyInstant);
  const buyDelay=screen('audit','item:art').buttons[0][0].data;
  const ordPending=buyDelay.split(':')[3];
  screen('audit',buyDelay,'delay');
  const buyReview=screen('audit','item:art').buttons[0][0].data;
  const ordReview=buyReview.split(':')[3];
  screen('audit',buyReview,true);
  const buyCancel=screen('audit','item:art').buttons[0][0].data;
  const ordCancel=buyCancel.split(':')[3];
  screen('audit',buyCancel,true);
  action({op:'resolve',id:ordCancel,delivered:false});

  const routes=[
    'home','profile','shop','wallet','settings','help','guide','search','demo',
    'orders','orders:0','orders:999',
    'brand:more','brand:more:999','brand:results','brand:instock','brand:all',
    ...Array.from({length:92},(_,i)=>'brand:brand'+i),
    'soon:wallet','soon:gift','soon:api','soon:ticket','soon:direct','soon:binance','soon:statement',
    'notif:toggle','notif:off','redeem:start',
    'plan:'+firstId,
    'plan:'+app.catalog().find(g=>g.offers.some(o=>o.id===202)).id,
    'item:'+firstId,'item:art',
    'receipt:'+ordDelivered,'receipt:'+ordPending,'receipt:'+ordReview,'receipt:'+ordCancel
  ];

  for(const lang of ['ar','en','fr']){
    screen('audit','lang:'+lang);
    for(const r of routes){
      const v=screen('audit',r);
      assertNoUncoveredEmoji(v,lang+':'+r);
      // Rule 2: Zero supplier leakage across every route
      assert.doesNotMatch(JSON.stringify(v),/hmk|storebat|ventebot|assm|ganibot|ne_gan1|aibusters|digitspot|digit-spot|zzgram\.com|toolverio|https:\/\/hmk|@seller/i,'Supplier leak on '+lang+':'+r);
      assert.equal(v.rtl,lang==='ar','RTL flag mismatch on '+lang+':'+r);
    }
    // Verify language buttons use verified flag custom emoji IDs
    const langBtns=keyboard(screen('audit','settings'),true).inline_keyboard.flat().slice(0,3);
    assert.deepEqual(langBtns.map(b=>b.text),['العربية','English','Français']);
    assert.ok(langBtns.every(b=>/^\d{15,21}$/.test(b.icon_custom_emoji_id)));
  }

  // Verify paused shop screen has zero Unicode emojis
  action({op:'pause'});
  for(const lang of ['ar','en','fr']){
    screen('audit','lang:'+lang);
    assertNoUncoveredEmoji(screen('audit','home'),'paused:'+lang+':home');
    assertNoUncoveredEmoji(screen('audit','shop'),'paused:'+lang+':shop');
  }
  action({op:'pause'});
});

test('Telegram command parser handles @bot suffixes, inline /search, /lang and timed search replies',()=>{
  assert.equal(parseTelegramCommand('/start ref123','u1'),'home');
  assert.equal(parseTelegramCommand('/start item_p123abc','u1'),'item:p123abc');
  assert.equal(parseTelegramCommand('/start plan_p456def','u1'),'plan:p456def');
  assert.equal(parseTelegramCommand('/start wallet','u1'),'wallet');
  assert.equal(parseTelegramCommand('/start shop','u1'),'shop');
  assert.equal(parseTelegramCommand('/shop@TakilaStoreBot','u1'),'shop');
  assert.equal(parseTelegramCommand('/orders@TakilaStoreBot','u1'),'orders');
  assert.equal(parseTelegramCommand('/search Spotify 3M','u1'),'query:Spotify 3M');
  assert.equal(parseTelegramCommand('/lang fr','u1'),'lang:fr');
  assert.equal(parseTelegramCommand('/lang EN','u1'),'lang:en');
  assert.equal(parseTelegramCommand('/help','u1'),'guide');
  assert.equal(parseTelegramCommand('random text','u1'),'home');
});

test('pagination clamps out-of-range offsets instead of returning empty pages',()=>{
  screen('pager','lang:en');
  const first=screen('pager','item:art').buttons[0][0].data;
  screen('pager',first);
  const clampedOrders=screen('pager','orders:9999');
  assert.ok(clampedOrders.buttons.some(r=>r.some(b=>b.data.startsWith('receipt:'))),'orders page should clamp instead of showing empty');

  Object.assign(assm,{updated:Date.now(),balance:'50.00000000',currency:'USDT',catalog:normalizeAssm([
    {id:901,name:'Spotify Premium · 1 Month',description:'',price:'3.00',stock:5,available:true,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:902,name:'Mystery Unbranded Tool · 1 Month',description:'',price:'2.00',stock:5,available:true,max_quantity:null,type:'instant',quantity_discounts:[]}
  ])});
  for(const id of [901,902])action({op:'assm',id,priceUsd:'5.00'});
  const clampedSpotify=screen('pager','brand:brand12:999');
  assert.ok(clampedSpotify.buttons.some(r=>r.some(b=>b.data.startsWith('plan:'))),'brand12 page should clamp instead of showing empty');
  const clampedMore=screen('pager','brand:more:999');
  assert.ok(clampedMore.buttons.some(r=>r.some(b=>b.data.startsWith('plan:'))),'brand:more page should clamp instead of showing empty');
});

test('renderMessage shifts UTF-16 entity offsets accurately when custom emojis are stripped',()=>{
  app.visitors.set('utf16',{first_name:'أحمد',id:42,username:'ahmad_dev'});
  screen('utf16','lang:ar');
  const v=screen('utf16','home');
  const plain=renderMessage(v,false);
  const link=plain.entities.find(e=>e.type==='text_link');
  assert.ok(link);
  assert.equal(plain.text.slice(link.offset,link.offset+link.length),'@ahmad_dev');
  const bq=plain.entities.find(e=>e.type==='blockquote');
  assert.ok(bq);
  const bqText=plain.text.slice(bq.offset,bq.offset+bq.length);
  assert.match(bqText,/42/);
  assert.match(bqText,/أحمد/);
  assert.doesNotMatch(bqText,EMOJI_RE);
  const helpPlain=renderMessage(screen('utf16','help'),false);
  const exp=helpPlain.entities.find(e=>e.type==='expandable_blockquote');
  assert.ok(exp,'help screen should include expandable_blockquote FAQ');
  const expText=helpPlain.text.slice(exp.offset,exp.offset+exp.length);
  assert.match(expText,/أسئلة|الشحن|الضمان/);
  assert.doesNotMatch(expText,EMOJI_RE);
  assert.ok(!v.entities?.some(e=>e.type==='expandable_blockquote'),'home welcome caption stays sleek without expandable guide');
  for(const nonHome of ['shop','wallet','profile','help','settings']){
    assert.ok(!screen('utf16',nonHome).banner,nonHome+' must NOT show welcome banner');
  }
  // Every front button on /start is vividly colored and caption fits Telegram's 1024-char sendPhoto limit
  assert.ok(v.buttons.flat().every(b=>['primary','success','danger'].includes(b.style)),'All home buttons should have color style');
  assert.equal(v.banner,'/assets/welcome-banner.jpg');
  for(const lang of ['ar','en','fr']){
    screen('utf16','lang:'+lang);
    const hv=screen('utf16','home');
    assert.ok(renderMessage(hv,true).text.length<=1024,'Welcome caption > 1024 chars in '+lang);
  }
});

test('resolveTelegramOwner isolates primary admin, allowlisted preview users and blocks strangers',()=>{
  const prevAdmin=process.env.ADMIN_ID,prevAllow=process.env.PREVIEW_USER_IDS;
  try{
    process.env.ADMIN_ID='100001';
    process.env.PREVIEW_USER_IDS='200002, 300003 invalid';
    assert.deepEqual(app.resolveTelegramOwner(100001),{owner:'admin',isAdmin:true});
    assert.deepEqual(app.resolveTelegramOwner('200002'),{owner:'tg:200002',isAdmin:false});
    assert.deepEqual(app.resolveTelegramOwner(300003),{owner:'tg:300003',isAdmin:false});
    assert.equal(app.resolveTelegramOwner(400004),null);
    assert.equal(app.resolveTelegramOwner('bad'),null);
  }finally{
    if(prevAdmin===undefined)delete process.env.ADMIN_ID;else process.env.ADMIN_ID=prevAdmin;
    if(prevAllow===undefined)delete process.env.PREVIEW_USER_IDS;else process.env.PREVIEW_USER_IDS=prevAllow;
  }
});

test('all brand, navigation, premium and describeFields custom emoji IDs are verified in catalog',()=>{
  const {brands,navigation}=require('./brands.cjs');
  const ui=require('./storefront.cjs');
  const {describeFields}=require('./descriptions.cjs');
  const sum=app.summary();
  const validIds=new Set(sum.emojiCatalog.map(x=>x.id));
  const checkId=(role,id)=>{
    assert.match(String(id||''),/^\d{15,21}$/,'Invalid emoji ID for '+role);
    if(validIds.size)assert.ok(validIds.has(id),'Unverified emoji ID for '+role+': '+id);
  };
  for(const b of brands)checkId('brand:'+b.name,b.emoji);
  for(const [k,id] of Object.entries(navigation))checkId('nav:'+k,id);
  for(const [k,id] of Object.entries(ui.premium))checkId('premium:'+k,id);
  const sample=describeFields({
    spec:{accessType:'account',duration:{kind:'m',n:1},warranty:{kind:'days',n:30},region:'global',card:'no_card'},
    manual:false,wait:false,input:false,warranty:30,lang:'ar'
  });
  for(const f of sample.fields)checkId('field:'+f.icon,sum.emoji[f.icon]);
});
