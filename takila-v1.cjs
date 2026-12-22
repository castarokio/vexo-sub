'use strict';
// Takila Store v1. No real charges or supplier purchases in preview.
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const {randomUUID}=require('node:crypto'), env=process.env;
const icons={shop:'🛍️',orders:'🧾',profile:'👤',help:'💬',home:'🏠',star:'⭐',language:'🌐',buy:'✨',back:'↩️',music:'🎧',art:'🎨',learn:'📚'};
const emojiDir=env.EMOJI_DIR||'C:\\Users\\DELL\\OneDrive\\Desktop\\Projets & Dev\\premium imgoes';
function parseEmoji(text,out){
  for(const [key,icon] of Object.entries(icons)){
    const match=text.match(new RegExp('(?:\\b'+key+'\\b|'+icon.replace('\ufe0f','')+')\\uFE0F?[^\\d\\n]{0,35}(\\d{15,21})(?!\\d)','i'));
    if(match)out[key]=match[1];
  }
}
function loadEmoji(dir,depth=0,out={}){
  try{
    for(const file of fs.readdirSync(dir,{withFileTypes:true})){
      const name=path.join(dir,file.name);
      if(file.isDirectory()&&depth<2)loadEmoji(name,depth+1,out);
      if(!file.isFile())continue;
      scan(file.name.replaceAll('_',' '),out);
      if(/\.(txt|json|csv|html?|md|js|py)$/i.test(name)&&fs.statSync(name).size<2000000)
        scan(fs.readFileSync(name,'utf8'),out);
    }
  }catch{}
  return out;
}
const candidates=new Map();
function scan(text,out){
  parseEmoji(text,out);
  for(const line of text.split(/\r?\n/)){
    for(const m of line.matchAll(/(?<!\d)\d{15,21}(?!\d)/g)){
      if(candidates.size>=3000)return;
      const symbol=line.slice(Math.max(0,m.index-50),m.index+55).match(/\p{Extended_Pictographic}/u);
      if(!candidates.has(m[0])||symbol)candidates.set(m[0],symbol?.[0]||'◇');
    }
  }
}
// Read text and filenames in small ZIPs in memory. No files are unpacked.
function scanZip(name,out){
  try{
    if(!fs.existsSync(name)||fs.statSync(name).size>8e6)return;
    const b=fs.readFileSync(name);
    const end=b.lastIndexOf(Buffer.from([80,75,5,6]));
    if(end<0)return;
    let pos=b.readUInt32LE(end+16),budget=12000000;
    for(let i=0;i<Math.min(2000,b.readUInt16LE(end+10));i++){
      if(b.readUInt32LE(pos)!==0x02014b50)break;
      const len=b.readUInt16LE(pos+28),file=b.toString('utf8',pos+46,pos+46+len);
      const off=b.readUInt32LE(pos+42),n=b.readUInt32LE(pos+20),size=b.readUInt32LE(pos+24),method=b.readUInt16LE(pos+10);
      pos+=46+len+b.readUInt16LE(pos+30)+b.readUInt16LE(pos+32);
      scan(file.replaceAll('_',' '),out);
      if(!/\.(txt|csv|html?|json|md|py|js)$/i.test(file)||size>3000000||size>budget||![0,8].includes(method))continue;
      if(b.readUInt32LE(off)!==0x04034b50)continue;
      const start=off+30+b.readUInt16LE(off+26)+b.readUInt16LE(off+28);
      const data=b.subarray(start,start+n);
      budget-=size;
      try{
        const plain=method===8?require('node:zlib').inflateRawSync(data,{maxOutputLength:Math.max(1,size)}):data;
        if(plain.length===size)scan(plain.toString('utf8'),out);
      }catch{}
    }
  }catch{console.log('Could not scan emoji archive')}
}
const custom=loadEmoji(emojiDir);
scanZip(path.join(__dirname,'premium imgoes.zip'),custom);
scanZip(emojiDir+'.zip',custom);

const file=path.join(__dirname,'takila-preview.json');
const DAY=86400000, day=t=>new Date(t).toISOString().slice(0,10);
function initial(){
  const products=[
    {id:'art',name:'Studio • Brush collection',price:180,active:true,desc:'24 illustration brushes for a new sketchbook.'},
    {id:'music',name:'Loop • Audio pack',price:120,active:true,desc:'A set of 12 original instrumental loops.'},
    {id:'learn',name:'Focus • Study planner',price:85,active:true,desc:'A printable planner for your next 30 days.'}
  ];
  const orders=[];
  [2,4,3,6,4,7,5].forEach((n,i)=>{
    for(let j=0;j<n;j++){
      const p=products[(i+j)%3];
      orders.push({id:'S'+(100+orders.length),at:Date.now()-(6-i)*DAY,owner:'sample',name:p.name,price:p.price,state:'Delivered'});
    }
  });
  return {products,orders,paused:false,lang:{},offset:0,overrides:{}};
}
const db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):initial();
Object.assign(custom,db.overrides);
function save(){
  fs.writeFileSync(file+'.tmp',JSON.stringify(db),{mode:0o600});
  fs.renameSync(file+'.tmp',file);
}
function summary(){
  const done=db.orders.filter(o=>o.state==='Delivered');
  const days=Array.from({length:7},(_,i)=>day(Date.now()-(6-i)*DAY));
  const series=days.map(d=>{
    const rows=done.filter(o=>day(o.at)===d);
    return {date:d.slice(5),n:rows.length,total:rows.reduce((a,o)=>a+o.price,0)};
  });
  return {series,products:db.products,paused:db.paused,orders:db.orders.slice().reverse().map(({id,name,state,price})=>({id,name,state,price})),
    review:db.orders.filter(o=>o.state==='Review').length,emoji:custom,candidates:[...candidates],icons,
    telegram:tgStatus,bat:batStatus,hmk:hmk.status,balance:hmk.balance,
    catalog:hmk.catalog.map(p=>({id:p.id,name:String(p.name).slice(0,90),price:p.price,stock:p.in_stock?p.stock??'Available':0,
      eligible:usable(p),delivery:p.delivery,wait:p.may_wait,input:p.input_required}))};
}
function action(a){
  const p=db.products.find(x=>x.id===a.id);
  if(a.op==='hmk')return addHmk(a.id,a.price);
  if(a.op==='pause')db.paused=!db.paused;
  else if(a.op==='toggle'&&p)p.active=!p.active;
  else if(a.op==='price'&&p&&Number.isSafeInteger(a.price)&&a.price>0&&a.price<=100000)p.price=a.price;
  else if(a.op==='resolve'){
    const o=db.orders.find(x=>x.id===a.id&&x.state==='Review');
    if(!o)throw Error('No pending review');
    o.state=a.delivered===true?'Delivered':'Cancelled';
  }else if(a.op==='emoji'&&Object.hasOwn(icons,a.id)&&/^\d{15,21}$/.test(a.value)){
    db.overrides[a.id]=custom[a.id]=String(a.value);
  }else throw Error('Invalid change');
  save();
}
function checkout(owner,key,p,price,review=false){
  const existing=db.orders.find(o=>o.id===key);
  if(existing)return existing.owner===owner?existing:null;
  if(!available(p)||db.paused||price!==p.price)return null;
  const order={owner,id:key,name:p.name,at:Date.now(),price,state:review?'Review':'Delivered'};
  db.orders.push(order);save();return order;
}
function screen(owner,cmd,review=false){
  if(cmd==='lang'){db.lang[owner]=db.lang[owner]==='fr'?'en':'fr';save()}
  const fr=db.lang[owner]==='fr',l=(a,b)=>fr?b:a;
  const rows=db.orders.filter(o=>o.owner===owner);
  const spent=rows.filter(o=>o.state==='Delivered').reduce((a,o)=>a+o.price,0);
  const btn=(key,label,data,style)=>({key,label,data,style});
  const home=[btn('home',l('Home','Accueil'),'home')];
  const shop=[btn('shop',l('Browse collection','Explorer la boutique'),'shop','primary')];
  const page=(title,body,buttons)=>({text:'TAKILA STORE    /    '+l('PREVIEW','DÉMO')+'\n\n'+title+'\n'+body,buttons});
  const [route,id,amount,key]=cmd.split(':');
  const p=db.products.find(x=>x.id===id);
  if(route==='shop'){
    const list=db.paused?[]:db.products.filter(available);
    return page(l('The collection','La sélection'),list.length?l('Choose a pack for details.','Sélectionne un produit.'):l('Shop paused or empty.','Boutique en pause ou vide.'),
      [...list.map(x=>[btn(x.hmkId?"star":x.id,x.name+'   ·   '+x.price+' ★','item:'+x.id)]),home]);
  }
  if(route==='item'&&available(p)&&!db.paused){
    const ref=randomUUID().slice(0,18);
    return page(p.name,p.desc+'\n\n'+p.price+' ★  ·  '+l('No real charge','Aucun débit réel'),
      [[btn('buy',l('Simulate order','Simuler la commande'),'buy:'+id+':'+p.price+':'+ref,'success')],shop,home]);
  }
  if(route==='buy'&&/^[a-f0-9-]{18}$/.test(key||'')){
    const o=checkout(owner,key,p,Number(amount),review);
    return page(o?l('Order ','Commande ')+o.id.slice(0,8):l('Offer changed','Offre modifiée'),
      o?o.name+'\n'+o.state+' · '+o.price+' ★':l('Check the current price and availability.','Vérifie le prix et la disponibilité.'),[shop,home]);
  }
  if(route==='orders')return page(l('Your orders','Tes commandes'),rows.slice(-8).reverse().map(o=>o.id.slice(0,8)+' · '+o.name+' · '+o.state+' · '+o.price+' ★').join('\n')||l('No orders yet.','Aucune commande.'),[shop,home]);
  if(route==='profile')return page(l('Your activity','Ton activité'),rows.length+l(' orders',' commandes')+' · '+spent+' ★ '+l('simulated','simulées'),[shop,home]);
  if(route==='help')return page(l('Support','Assistance'),l('Test shop only. No charges or actual deliveries.','Boutique test. Aucun débit ni livraison réelle.')+'\n'+(env.SUPPORT_HANDLE||l('Support contact pending.','Contact à définir.')),[home]);
  return page(l('What will you create today?','Que vas-tu créer aujourd’hui ?'),spent+' ★ '+l('simulated','simulées')+'    /    '+rows.length+l(' orders',' commandes'),
    [shop,[btn('orders',l('Orders','Commandes'),'orders'),btn('profile',l('Profile','Profil'),'profile')],
     [btn('help',l('Support','Aide'),'help'),btn('language',l('Français','English'),'lang')]]);
}

const hmk={status:'Not connected',catalog:[],balance:null,until:0,updated:0};
function dollars(s){
  if(typeof s!=='string'||!/^\d{1,10}\.\d{2}$/.test(s))throw Error('Invalid USD amount');
  return Number(s.replace('.',''));
}
function hmkQuote(p,q){
  if(!Number.isSafeInteger(q)||q<1||q<p.min_quantity||q>p.max_quantity||p.currency!=='USD'||p.in_stock!==true||
    (p.stock!==null&&(!Number.isSafeInteger(p.stock)||p.stock<q)))throw Error('Unavailable');
  const cents=Math.min(dollars(p.price),...(p.tiers||[]).filter(t=>q>=t.min_quantity).map(t=>dollars(t.price)));
  if(!Number.isSafeInteger(q*cents))throw Error('Invalid price');
  return q*cents;
}
function hmkPayload(p,quantity,ref,input){
  hmkQuote(p,quantity);
  if(!/^[a-z0-9._:-]{8,64}$/i.test(ref||'')||!Number.isSafeInteger(p.id))throw Error('Invalid reference');
  if(p.input_required&&!input?.trim())throw Error('Missing customer input');
  return {product_id:p.id,quantity,idempotency_key:ref,customer_input:p.input_required?input.trim():null};
}
// Pure response mapper for reconciliation. Does not transmit or store delivery contents.
function hmkResult(raw,req){
  if(raw?.error){
    const e=raw.error;
    if(e.code==='delivery_failed')return {state:'Verify refund'};
    if(e.code==='idempotency_conflict'||e.charged!==false)return {state:'Look up original key'};
    return {state:e.code==='rate_limited'?'Rate limited':'Rejected',reason:e.code};
  }
  if(!raw||raw.idempotency_key!==req.idempotency_key||raw.quantity!==req.quantity||
    raw.product_id!==req.product_id||raw.currency!=='USD'||!raw.id)return {state:'Review'};
  const refunded=dollars(raw.refunded),total=dollars(raw.total);
  if(raw.status==='pending')return {state:raw.waiting_for_stock?'Awaiting stock':'Pending',deadline:raw.deliver_by,nextCheck:Date.now()+90000};
  if(raw.status==='failed')return {state:refunded===total?'Supplier refunded':'Review'};
  if(raw.status!=='delivered'||!Array.isArray(raw.items)||raw.delivered_quantity!==raw.items.length||
    raw.delivered_quantity>req.quantity||refunded>total)return {state:'Review'};
  const full=raw.delivered_quantity===req.quantity;
  return {state:full&&refunded===0?'Delivered':!full&&refunded>0?'Partial refund':'Review',netCents:total-refunded};
}
async function hmkRead(resource){
  if(!env.HMK_KEY||! /^(me|products|orders\/(?:by-key\/)?[a-z0-9._:-]{1,64})$/i.test(resource)||resource.endsWith('/..')||resource.endsWith('/.'))throw Error('Invalid lookup');
  if(Date.now()<hmk.until)throw Error('Rate limited');
  const r=await fetch('https://api.hmk.digital/api/v1/'+resource,{
    method:'GET',headers:{'X-API-Key':env.HMK_KEY},redirect:'error',signal:AbortSignal.timeout(10000)
  });
  if(r.status===429){
    hmk.until=Date.now()+1000*Math.max(1,Number(r.headers.get('retry-after'))||60);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Check HMK connection');
  return r.json();
}
function usable(p){
  if(p==null||p.sandbox||p.input_required||!Number.isSafeInteger(p.id)||p.id<=0||typeof p.name!=='string')return false;
  try{return hmkQuote(p,1)>0}catch{return false}
}
function available(p){
  if(!p?.active)return false;
  if(!p.hmkId)return true;
  const current=hmk.catalog.find(x=>x.id===p.hmkId);
  return Date.now()-hmk.updated<125000&&usable(current)&&hmkQuote(current,1)<=p.cost;
}
function addHmk(id,price){
  const raw=hmk.catalog.find(p=>p.id===id);
  if(!usable(raw)||Date.now()-hmk.updated>=125000||!Number.isSafeInteger(price)||price<1||price>100000)
    throw Error('Check listing');
  const entry={id:'h'+id,hmkId:id,price,active:true,cost:hmkQuote(raw,1),name:raw.name.slice(0,55),
    desc:raw.delivery==='manual'?'Manual delivery · '+raw.delivery_hours+' h':raw.may_wait?'May wait for replenishment':'Instant delivery'};
  const old=db.products.find(p=>p.id===entry.id);
  if(old)Object.assign(old,entry);
  else if(db.products.length<25)db.products.push(entry);
  else throw Error('Preview limited to 25 listings');
  save();
}
async function refreshHmk(){
  try{
    const me=await hmkRead('me');
    if(me.currency!=='USD')throw Error('Currency');
    dollars(me.balance);
    const reply=await hmkRead('products');
    if(!Array.isArray(reply.data))throw Error('Invalid list');
    hmk.catalog=reply.data.filter(p=>p&&Number.isSafeInteger(p.id)&&!p.sandbox);
    hmk.balance=me.balance;hmk.updated=Date.now();hmk.status='Read only · '+hmk.catalog.length+' products';
  }catch{
    hmk.catalog=[];hmk.updated=0;hmk.balance=null;
    hmk.status=hmk.until>Date.now()?'Rate limited':'Could not verify HMK';
  }
  setTimeout(refreshHmk,Math.max(90000,hmk.until-Date.now()+250));
}

// StoreBat contract. Only products and quote are connected to the preview.
function batRequest(kind,id,ref){
  if(kind!=='products'&&(!Number.isSafeInteger(id)||id<1))throw Error('Invalid ID');
  if(kind==='products')return ['/products'];
  if(kind==='status')return ['/orders/'+id];
  if(kind==='quote')return ['/quote',{product_id:id,quantity:1}];
  if(kind==='order'&&/^[a-z0-9-]{10,64}$/i.test(ref||''))return ['/orders',{product_id:id,quantity:1,idempotency_key:ref}];
  throw Error('Invalid request');
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let blockedUntil=0;
async function batRead(kind,id){
  if(!env.STOREBAT_KEY||!['products','quote','status'].includes(kind))throw Error('Read only');
  if(Date.now()<blockedUntil)throw Error('Rate limited');
  const [url,data]=batRequest(kind,id);
  const r=await fetch('https://storebat.sarl/api/reseller'+url,{
    method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{'X-Reseller-Key':env.STOREBAT_KEY,'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  if(r.status===429){
    const value=r.headers.get('retry-after')||'60';
    blockedUntil=/^\d+$/.test(value)?Date.now()+Number(value)*1000:(Date.parse(value)||Date.now()+60000);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Supplier unavailable');
  return r.json();
}
let batStatus='Not connected',tgStatus='Local preview';
async function inspectBat(){
  try{
    const raw=await batRead('products');
    const list=[raw,raw?.products,raw?.data,raw?.data?.products,raw?.items].find(Array.isArray);
    if(!list){batStatus='Unknown catalog schema';return}
    batStatus=list.length+' catalog entries · read only';
    if(list.length)console.log('Product field names',Object.keys(list[0]||{}));
    if(env.QUOTE_PRODUCT_ID){
      const quote=await batRead('quote',Number(env.QUOTE_PRODUCT_ID));
      console.log('Quote field names',Object.keys(quote||{}));
    }
  }catch{batStatus=blockedUntil>Date.now()?'Rate limited · wait before restarting':'Could not verify supplier'}
}
function keyboard(view,premium){
  return {inline_keyboard:view.buttons.map(row=>row.map(b=>{
    const icon=premium&&custom[b.key];
    return {text:icon?b.label:icons[b.key]+' '+b.label,callback_data:b.data,
      ...(b.style?{style:b.style}:{}),...(icon?{icon_custom_emoji_id:icon}:{})};
  }))};
}
async function tg(method,payload){
  const r=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
    redirect:'error',signal:AbortSignal.timeout(35000)
  });
  const data=await r.json();
  if(!data.ok){
    if(data.parameters?.retry_after)await wait(1000*data.parameters.retry_after);
    if(data.description?.includes('message is not modified'))return;
    throw Error(data.error_code===400?'invalid':'telegram');
  }
  return data.result;
}
async function handle(u){
  const q=u.callback_query,m=q?.message||u.message,who=q?.from||m?.from;
  if(!m||m.chat.type!=='private'||String(who?.id)!==env.ADMIN_ID||m.chat.id!==who.id)return;
  if(q)await tg('answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{});
  const pick=m.text?.match(/^\/icon (\w+) /);
  const entity=m.entities?.find(e=>e.type==='custom_emoji');
  if(!q&&pick&&entity&&Object.hasOwn(icons,pick[1])){
    action({op:'emoji',id:pick[1],value:entity.custom_emoji_id});
  }
  const cmd=q?.data||({'/shop':'shop','/orders':'orders','/support':'help','/paysupport':'help','/terms':'help'})[m.text]||'home';
  const v=screen('admin',typeof cmd==='string'?cmd:'home');
  const send=premium=>tg(q?'editMessageText':'sendMessage',{
    chat_id:m.chat.id,...(q?{message_id:m.message_id}:{}),text:v.text,reply_markup:keyboard(v,premium)
  });
  try{await send(true)}catch(e){if(e.message==='invalid')await send(false);else throw e}
}
async function poll(){
  tgStatus='Connecting';
  while(true){
    try{
      const updates=await tg('getUpdates',{offset:db.offset,timeout:22,allowed_updates:['message','callback_query']});
      tgStatus='Admin preview';
      for(const u of updates){
        try{await handle(u)}catch{tgStatus='Preview reply failed'}
        db.offset=u.update_id+1;save();
      }
    }catch{tgStatus='Check token or existing webhook';await wait(8000)}
  }
}

const html=`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Takila Store • Studio</title>
<style>
*{box-sizing:border-box}body{background:#101519;color:#f6f8f4;font:15px/1.5 system-ui;margin:0;--mint:#c2f984;--line:#313c42;--muted:#a4b5b9}
main{max-width:1190px;margin:auto;padding:24px}header,.row,.spread,nav{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.spread,header{justify-content:space-between}
strong{font-size:19px;letter-spacing:-.6px}header i{font:900 22px system-ui;color:#142400;background:var(--mint);padding:5px 12px;border-radius:13px 13px 13px 3px}
small,.muted{color:var(--muted)}small{letter-spacing:1.5px;font-weight:600;font-size:11px;text-transform:uppercase}h1{font-size:34px;margin:24px 0 4px;letter-spacing:-1.4px}h2{font-size:17px;margin:0 0 12px}
button,input,select{font:inherit;font-size:14px;color:inherit;padding:9px 13px;border:1px solid var(--line);border-radius:10px;background:#233039;cursor:pointer}button:hover{filter:brightness(1.25)}button.on,.success{background:var(--mint);color:#16280d;font-weight:650}
input{width:90px;cursor:text}nav{margin:21px 0 17px;border-bottom:1px solid var(--line);padding-bottom:13px;gap:6px}nav button{background:none;border:none;color:var(--muted)}
.grid{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(315px,1fr);gap:20px;align-items:start}
section,aside,.tile{background:#192126;border:1px solid var(--line);border-radius:18px;padding:20px;margin-bottom:15px}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.tile b{display:block;font-size:27px;margin-top:6px;letter-spacing:-1px}
.bars{height:178px;display:flex;gap:10px;align-items:end;margin:15px 0 4px;background:repeating-linear-gradient(0deg,#ffffff0c,#ffffff0c 1px,transparent 1px,transparent 34px)}
.bar{flex:1;text-align:center;font-size:12px;color:#b2c2c6}.bar div{width:65%;background:#80ccc3;margin:5px auto;border-radius:6px 6px 1px 1px}.bar:last-child div{background:var(--mint)}
.line{padding:14px 0;border-top:1px solid var(--line);font-size:14px}.tag{font-size:12px;padding:4px 9px;border-radius:8px;color:#c5ef9a;background:#32432e}.warn{color:#ffd599;background:#463627}
aside{background:linear-gradient(150deg,#213733,#15282e 55%,#1b262c)}.bubble{padding:20px;border-radius:16px 16px 16px 2px;background:#101e24;white-space:pre-line;margin:25px 0 9px;line-height:1.65;overflow-wrap:anywhere}
.bubble::first-line{font-size:12px;font-weight:bold;color:var(--mint);letter-spacing:1.7px}.keys{display:flex;gap:6px;margin-bottom:6px}.keys button{flex:1;min-width:0;padding:13px 7px;background:#344b53;border:none}.keys .primary{background:#31877d}.keys .success{background:var(--mint)}
#message{color:#ffd599}label{font-size:13px;color:var(--muted)}label input{width:auto}footer{margin-top:12px;color:var(--muted);font-size:12px}select{max-width:100%}
@media(max-width:840px){.grid{grid-template-columns:1fr}main{padding:14px}.tile{padding:11px}.tile b{font-size:21px}nav button{padding:8px}.bar{font-size:10px}aside{grid-row:1}.bars{gap:2px}}
</style>
<main><header><div class="row"><i>T</i><strong>Takila Store</strong><small>Studio</small></div><div class="row"><span class="tag warn">Preview · simulated orders</span><button id="pause"></button></div></header>
<h1>Store overview</h1><span class="muted">Last 7 days · UTC · Sample data included</span>
<nav id="nav"></nav><div id="message" role="status"></div><div class="grid"><div id="content"></div>
<aside><div class="spread"><strong>Customer view</strong><button id="start">/start</button></div>
<div id="chat"></div><br><label><input type="checkbox" id="timeout"> Simulate a supplier timeout</label>
<footer>Try a purchase here. Changes appear in the dashboard. Premium icons appear in Telegram only.</footer></aside></div>
<footer>Local admin · No real payments or supplier purchases</footer></main>
<script>
const $=id=>document.getElementById(id);
let tab='Overview',metric='total',data;
const esc=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
async function api(body){
  const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Studio':'__NONCE__'},body:JSON.stringify(body)});
  if(!r.ok)throw Error('Action failed. Refresh the dashboard and check your selection.');
  return r.json();
}
window.onunhandledrejection=e=>{$('message').textContent='Could not complete the action. Refresh and try again.'};
async function change(a){
  await api(a);await refresh();
  if(['toggle','pause','price','hmk'].includes(a.op))await chat('home');
}
async function chat(cmd){
  const v=await api({op:'screen',cmd,review:$('timeout').checked});
  $('chat').innerHTML='<div class="bubble">'+esc(v.text)+'</div>';
  for(const row of v.buttons){
    const box=document.createElement('div');box.className='keys';
    for(const b of row){
      const el=document.createElement('button');el.textContent=data.icons[b.key]+' '+b.label;
      el.className=b.style||'';el.onclick=()=>chat(b.data);box.append(el);
    }
    $('chat').append(box);
  }
  if(cmd.startsWith('buy:'))await refresh();
}
function render(){
  const d=data,days=d.series,sum=k=>days.reduce((s,a)=>s+a[k],0),peak=Math.max(...days.map(x=>x[metric]),1);
  $('pause').textContent=d.paused?'Resume shop':'Pause shop';
  $('nav').innerHTML=['Overview','Products','Orders','Suppliers','Emoji'].map(t=>'<button class="'+(tab===t?'on':'')+'" onclick="tab=this.textContent;render()">'+t+'</button>').join('');
  const card=(a,b)=>'<div class="tile"><small>'+a+'</small><b>'+b+'</b></div>';
  const line=(a,b)=>'<div class="line spread"><span>'+a+'</span><div class="row">'+b+'</div></div>';
  const order=o=>line(esc(o.name)+'<br><small>#'+esc(o.id.slice(0,8))+'</small>',o.price+' ★ <span class="tag '+(o.state==='Review'?'warn':'')+'">'+esc(o.state)+'</span>'+(o.state==='Review'?'<button data-ok="'+esc(o.id)+'">Delivered</button><button data-no="'+esc(o.id)+'">Cancel</button>':''));
  let h='';
  if(tab==='Overview'){
    h='<div class="tiles">'+card('Gross sales',sum('total')+' ★')+card('Delivered',sum('n'))+card('Needs review',d.review)+'</div>';
    h+='<section><div class="spread"><strong>'+(metric==='total'?'Sales in Stars':'Delivered orders')+'</strong><button id="metric">Show '+(metric==='total'?'orders':'sales')+'</button></div><div class="bars">'+days.map(x=>'<div class="bar">'+x[metric]+'<div style="height:'+Math.round(x[metric]/peak*125)+'px"></div>'+x.date+'</div>').join('')+'</div></section>';
    h+='<section><h2>Latest activity</h2>'+d.orders.slice(0,4).map(order).join('')+'</section>';
  }
  if(tab==='Orders')h='<section><h2>Order history</h2>'+d.orders.map(order).join('')+'</section>';
  if(tab==='Products')h='<section><h2>Sample offers</h2><p class="muted">Prices in Telegram Stars. Hiding a listing also blocks old checkout buttons.</p>'+d.products.map(p=>line(esc(p.name),'<input type="number" aria-label="Stars" min="1" id="p'+p.id+'" value="'+p.price+'"> ★ <button data-price="'+p.id+'">Save</button><button data-toggle="'+p.id+'">'+(p.active?'Hide':'Show')+'</button>')).join('')+'</section>';
  if(tab==='Suppliers')h='<section><h2>Connections</h2>'+line('StoreBat',esc(d.bat))+line('HMK Store',esc(d.hmk))+(d.balance!==null?line('HMK balance',esc(d.balance)+' USD'):'')+line('Telegram',esc(d.telegram))+'<p class="muted">StoreBat catalog check only. HMK offers are added to the preview one at a time. Set your selling price in Stars. Requires a current quote for one unit with no customer input.</p></section>';
  if(tab==='Suppliers'&&d.catalog.length)h+='<section><h2>HMK catalog · preview only</h2>'+d.catalog.map(p=>line(esc(p.name)+'<br><small>$'+esc(p.price)+' USD · '+esc(p.stock)+' · '+esc(p.delivery)+(p.wait?' · may wait':'')+'</small>',p.eligible?'<input aria-label="Stars" type="number" min="1" placeholder="Stars" id="h'+p.id+'"><button data-add="'+p.id+'">Add / update</button>':p.input?'Input required':'Unavailable for one unit')).join('')+'</section>';
  if(tab==='Emoji')h='<section><h2>Telegram button icons</h2>'+line('Matched roles',Object.keys(d.emoji).length)+line('Possible IDs',d.candidates.length)+'<p class="muted">Choose a role, then pick or paste a verified custom emoji ID. Long numbers from filenames may be unrelated. In Telegram you can also send /icon shop followed by a custom emoji.</p><div class="row"><select id="role">'+Object.keys(d.icons).map(k=>'<option value="'+k+'">'+d.icons[k]+' '+k+'</option>').join('')+'</select><input style="width:220px" list="ids" id="icon" placeholder="Telegram emoji ID"><datalist id="ids">'+d.candidates.map(([id,s])=>'<option value="'+esc(id)+'">'+esc(s)+'</option>').join('')+'</datalist><button id="assign">Assign</button></div>'+Object.keys(d.emoji).map(k=>line(esc(k),esc(d.emoji[k]))).join('')+'</section>';
  $('content').innerHTML=h;
  if($('metric'))$('metric').onclick=()=>{metric=metric==='total'?'n':'total';render()};
  if($('assign'))$('assign').onclick=()=>change({op:'emoji',id:$('role').value,value:$('icon').value.trim()});
  document.querySelectorAll('[data-price]').forEach(b=>b.onclick=()=>change({op:'price',id:b.dataset.price,price:Number($('p'+b.dataset.price).value)}));
  document.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>change({op:'toggle',id:b.dataset.toggle}));
  document.querySelectorAll('[data-ok],[data-no]').forEach(b=>b.onclick=()=>change({op:'resolve',id:b.dataset.ok||b.dataset.no,delivered:!!b.dataset.ok}));
}
async function refresh(){data=await api({op:'summary'});render();$('message').textContent=''}
$('pause').onclick=()=>change({op:'pause'});$('start').onclick=()=>chat('home');
refresh().then(()=>chat('home'));
setInterval(()=>{if(['Overview','Suppliers','Orders'].includes(tab)&&document.activeElement?.tagName!=='INPUT')refresh()},10000);
</script></html>`;

const nonce=randomUUID(),address='127.0.0.1:4781';
function start(){
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    if(req.headers.host!==address){res.writeHead(403);res.end();return}
    if(req.url==='/'&&req.method==='GET'){
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(html.replace('__NONCE__',nonce));return;
    }
    if(req.method!=='POST'||req.url!=='/api'||req.headers['x-studio']!==nonce||req.headers.origin!=='http://'+address){
      res.writeHead(403);res.end();return;
    }
    try{
      let body='';
      for await(const chunk of req){body+=chunk;if(body.length>4096)throw Error('Large request')}
      const a=JSON.parse(body);
      let result;
      if(a.op==='summary')result=summary();
      else if(a.op==='screen')result=screen('browser',a.cmd,a.review===true);
      else {action(a);result={ok:true}}
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify(result));
    }catch{res.writeHead(400);res.end()}
  });
  server.listen(4781,'127.0.0.1',()=>{
    console.log('Takila Store preview at http://'+address);
    console.log('Emoji role matches',Object.keys(custom),'candidate IDs',candidates.size);
    if(env.STOREBAT_KEY)inspectBat();
    if(env.HMK_KEY)refreshHmk();
    if(env.TELEGRAM_BOT_TOKEN&&/^[1-9]\d{4,15}$/.test(env.ADMIN_ID||''))poll();
  });
}
if(require.main===module)start();

