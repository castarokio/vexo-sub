'use strict';
// VEXO SUB v1.3 (USDT pricing, Rule-of-2 catalog, tiered pricing, 3s watcher). No real charges or supplier purchases in preview.
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const {randomUUID,randomBytes,timingSafeEqual,createHash}=require('node:crypto'), env=process.env;
const {openStore,parseUsdtCents,fmtUsdt,sanitizeMultiline,normalizeCode,validatePayoutDestination,PAYOUT_METHODS,DAY}=require('./db.cjs');
const {brands,brandByKey,navigation,brandFor}=require('./brands.cjs');
const ui=require('./storefront.cjs');
const {configure,productRole}=require('./product-icons.cjs');
const {groupOffers,quoteCost,clean,cents}=require('./routing.cjs');
const {extractSpec,describeFields,generateNativeDescription,formatTakilaCard,sanitizeStructuredDesc,rephraseToStructuredDraft}=require('./descriptions.cjs');
const {normalizeProductTitle,shopBrand,partitionShop,trimTitle}=require('./catalog-engine.cjs');
const {DEFAULT_TIERS,sanitizeTiers,calculateRetailCents}=require('./pricing.cjs');
const {createWatcher,buildPublicAnnouncementView,buildBulkAnnouncementView,buildNewProductView,buildSoldOutView,buildOrderCompletedView,buildDepositSuccessfulView,buildCustomBroadcastView}=require('./watcher.cjs');
const {createBinanceClient,NETWORK_MAP}=require('./binance.cjs');
const {createBybitClient}=require('./bybit.cjs');
const {executeLiveOrder}=require('./fulfill.cjs');
const {parseTelegramCommand:parseTgCmd,createTelegramClient}=require('./telegram.cjs');
const {isSafeKey,safeOwn,parseRetryAfterMs:sharedRetryAfterMs,createRateLimiter}=require('./shared.cjs');
const {html}=require('./dashboard.cjs');
const binance=createBinanceClient(env);
const bybit=createBybitClient(env);
const VALID_PAY_METHODS=new Set(['binance_pay','bybit','usdt_trc20','usdt_bep20','usdt_aptos']);
const PAYOUT_ORDER=['binance_pay','bybit','usdt_bep20','usdt_aptos','usdt_trc20'];
const PAYOUT_META={
  binance_pay:{icon:'binance',label:'Binance Pay ID',short:'Binance Pay',internal:true,example:'123456789',fmt:'6–16 digits'},
  bybit:{icon:'bybit',label:'Bybit UID',short:'Bybit UID',internal:true,example:'123456789',fmt:'5–16 digits'},
  usdt_bep20:{icon:'bep20',label:'USDT · BEP20 (BSC)',short:'BEP20',internal:false,example:'0x... (42 chars)',fmt:'0x + 40 hex'},
  usdt_aptos:{icon:'aptos',label:'USDT · Aptos',short:'Aptos',internal:false,example:'0x... (66 chars)',fmt:'0x + 64 hex'},
  usdt_trc20:{icon:'trc20',label:'USDT · TRC20 (Tron)',short:'TRC20',internal:false,example:'T... (34 chars)',fmt:'T + 25–40 chars'}
};
const redeemLimiter=createRateLimiter({max:6,windowMs:60000});
const verifyLimiter=createRateLimiter({max:8,windowMs:60000});
const withdrawLimiter=createRateLimiter({max:5,windowMs:60000});
const baridiLimiter=createRateLimiter({max:5,windowMs:60000});
const generalLimiter=createRateLimiter({max:25,windowMs:60000});

// Role keys only — no standard Unicode emoji fallbacks in customer-facing UI.
const icons={shop:'',orders:'',profile:'',help:'',home:'',star:'',language:'',buy:'',back:'',music:'',art:'',learn:'',more:'',next:'',welcome:'',info:''};
const bundledEmoji=path.join(__dirname,'premium imgoes');
const emojiDir=env.EMOJI_DIR||(fs.existsSync(path.join(bundledEmoji,'telegram_emojis.json'))
  ?bundledEmoji:path.join(__dirname,'..','premium imgoes'));

const candidates=new Map();
const emojiCatalog=[];
const emojiCacheDir=path.join(__dirname,'emoji-cache');
const cachedEmojiIds=new Set();
try{
  if(fs.existsSync(emojiCacheDir)){
    for(const f of fs.readdirSync(emojiCacheDir)){
      const m=/^(\d{15,21})\.webp$/.exec(f);
      if(m)cachedEmojiIds.add(m[1]);
    }
  }
}catch{}
function loadEmojiCatalog(dir){
  try{
    const dbPath=path.join(dir,'telegram_emojis.json');
    if(!fs.existsSync(dbPath))return;
    const raw=JSON.parse(fs.readFileSync(dbPath,'utf8'));
    if(!raw||typeof raw!=='object')return;
    for(const [category,list] of Object.entries(raw)){
      if(!Array.isArray(list))continue;
      const catLabel=clean(category)||'Catalog';
      for(const item of list){
        if(!item||typeof item.id!=='string'||!/^\d{15,21}$/.test(item.id))continue;
        const name=String(item.name||'').trim().slice(0,90);
        const style=String(item.style||'').trim().slice(0,80);
        emojiCatalog.push({id:item.id,name,category:catLabel,style,cached:cachedEmojiIds.has(item.id)});
        if(!candidates.has(item.id))candidates.set(item.id,name||item.id);
      }
    }
  }catch{}
}
loadEmojiCatalog(emojiDir);

// 100% animated 3D defaults (verified IDs from the owner's approved emoji database).
const selected={
  shop:'5278702045883292456',orders:'5197269100878907942',profile:'6093583734232061379',
  help:'6095865895169560113',home:'5416041192905265756',star:'5278362086336908780',
  language:'5224450179368767019',buy:'5312361253610475399',back:'5332348837405145999',
  music:'5278712667337409114',art:'6093386410549581063',learn:'5197503331215361533'
};
const baridiRip=()=>/^\d{16,24}$/.test(String(env.BARIDIMOB_RIP||'').trim())?String(env.BARIDIMOB_RIP).trim():'';
const primaryAdminId=()=>/^[1-9]\d{4,15}$/.test(String(env.ADMIN_ID||'').trim())?String(env.ADMIN_ID).trim():'';
const previewUserIds=()=>new Set(
  String(env.PREVIEW_USER_IDS||'').split(/[,\s]+/).map(s=>s.trim()).filter(s=>/^[1-9]\d{4,15}$/.test(s))
);
function resolveTelegramOwner(senderId){
  const id=String(senderId??'').trim();
  if(!/^[1-9]\d{4,15}$/.test(id))return null;
  const admin=primaryAdminId();
  if(admin&&id===admin)return {owner:'admin',isAdmin:true};
  if(previewUserIds().has(id))return {owner:'tg:'+id,isAdmin:false};
  if(publicModeEnabled())return {owner:'tg:'+id,isAdmin:false,isPublic:true};
  return null;
}
const getPublicChannelId=()=>{
  const raw=String(env.PUBLIC_CHANNEL_ID||'').trim();
  return /^(@[a-z0-9_]{4,32}|-100\d{6,16})$/i.test(raw)?raw:'';
};
const getStockChannelId=()=>{
  const raw=String(env.STOCK_CHANNEL_ID||'').trim();
  return /^(@[a-z0-9_]{4,32}|-100\d{6,16})$/i.test(raw)?raw:'';
};
const getUpdatesChatId=()=>{
  const raw=String(env.UPDATES_CHAT_ID||'').trim();
  return /^(@[a-z0-9_]{4,32}|-\d{6,16})$/i.test(raw)?raw:'';
};
let botUsername='vexosubbot';
const bannerPath=path.join(__dirname,'assets','welcome-banner.jpg');
const tgClient=createTelegramClient({env,fs,bannerPath});
const tg=tgClient.tg;
const tgPhoto=tgClient.tgPhoto;
const defaultCustom={};
for(const [key,id] of Object.entries(selected)){
  if(!candidates.size||candidates.has(id))defaultCustom[key]=id;
}
Object.assign(defaultCustom,navigation);
for(const b of brands){icons[b.key]='';defaultCustom[b.key]=b.emoji}
Object.assign(icons,ui.icons);
Object.assign(defaultCustom,ui.premium);
configure(emojiDir,icons,defaultCustom);

const file=env.TAKILA_PREVIEW_FILE||path.join(__dirname,'takila-preview.json');
const store=openStore(file);
const db=store.data;
const custom={...defaultCustom,...db.overrides};
const save=()=>store.save();

const day=t=>new Date(t).toISOString().slice(0,10);
const visitors=new Map(), queries=new Map(), searchPending=new Map(), verifyPending=new Map(), redeemPending=new Map(), withdrawPending=new Map(), baridiPending=new Map();
const memberCache=new Map();
let lastMemberWarnAt=0;
function withdrawalsEnabled(){
  const envOn=env.ENABLE_WITHDRAWALS==='1'||env.ENABLE_WITHDRAWALS==='true';
  return Boolean(db.settings.withdrawalsEnabled||envOn);
}
function forceJoinEnabled(){
  const envOn=env.FORCE_JOIN_ENABLED==='1'||env.FORCE_JOIN_ENABLED==='true';
  return Boolean(db.settings.forceJoinEnabled||envOn);
}
function publicModeEnabled(){
  const envOn=env.PUBLIC_MODE==='1'||env.PUBLIC_MODE==='true';
  return Boolean(db.settings.publicModeEnabled||envOn);
}
function liveFulfillmentEnabled(){
  return env.LIVE_FULFILLMENT_ENABLED==='1'||env.LIVE_FULFILLMENT_ENABLED==='true';
}
function checkoutMode(){
  if(db.settings.checkoutMode==='live')return liveFulfillmentEnabled()?'live':'manual';
  return db.settings.checkoutMode==='manual'?'manual':'preview';
}
function isPublicCustomer(owner){
  const s=String(owner||'');
  if(!s.startsWith('tg:'))return false;
  return !previewUserIds().has(s.slice(3));
}
function adminLiveCheckout(){
  return env.ADMIN_LIVE_CHECKOUT==='1'||env.ADMIN_LIVE_CHECKOUT==='true'||Boolean(db.settings.adminLiveCheckout);
}
function usesLiveCheckout(owner){
  if(isPublicCustomer(owner))return true;
  if(adminLiveCheckout()&&(owner==='admin'||/^tg:[1-9]\d{4,15}$/.test(String(owner||''))))return true;
  return false;
}
function requiredJoinChats(){
  const seen=new Set(),out=[];
  const defs=[
    {role:'channel',id:getPublicChannelId(),urlEnv:env.PUBLIC_CHANNEL_URL,fallbackTitle:'VEXO SUB Channel'},
    {role:'updates',id:getUpdatesChatId(),urlEnv:env.UPDATES_CHAT_URL,fallbackTitle:'VEXO SUB Updates'}
  ];
  for(const item of defs){
    if(!item.id||seen.has(item.id))continue;
    seen.add(item.id);
    const meta=chatMetaCache.get(String(item.id))||{};
    const envUrl=typeof item.urlEnv==='string'&&/^https:\/\/t\.me\/[a-z0-9_]{3,32}$/i.test(item.urlEnv.trim())?item.urlEnv.trim():'';
    const url=meta.username&&/^[a-z0-9_]{3,32}$/i.test(meta.username)?'https://t.me/'+meta.username:envUrl||(item.id.startsWith('@')?'https://t.me/'+item.id.slice(1):'');
    out.push({role:item.role,id:item.id,type:meta.type||chatTypeCache.get(String(item.id))||'',username:meta.username||'',title:meta.title||item.fallbackTitle,url});
  }
  return out;
}
function joinRequiredView(owner,missing){
  const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
  const rtl=lang==='ar',ltr=s=>ui.isoLtr(s,lang);
  const d=ui.createDoc(rtl);
  d.title(
    'shield',
    l('Join required to continue','Rejoins nos canaux pour continuer','اشترك للمتابعة في VEXO SUB'),
    l('Subscribe to our official channel and updates group, then tap Verify.','Abonne-toi à notre canal officiel et au groupe d’actus, puis clique sur Vérifier.','انضم إلى القناة الرسمية ومجموعة التحديثات ثم اضغط «تحقق من الاشتراك».')
  );
  d.nl(2).block(b=>{
    for(let i=0;i<missing.length;i++){
      const ch=missing[i];
      if(i>0)b.nl();
      b.icon('channel').bold(ch.username?ltr('@'+ch.username):ch.title);
      b.add(' · ').add(ch.role==='channel'?l('Official Channel','Canal officiel','القناة الرسمية'):l('Updates Group','Groupe d’actus','مجموعة التحديثات'));
    }
  });
  d.nl(2).icon('info').italic(l('After joining both chats, tap the green button below.','Après avoir rejoint les deux, clique sur le bouton vert ci-dessous.','بعد الانضمام اضغط على الزر الأخضر بالأسفل للتحقق الفوري.'));
  const rows=missing.filter(ch=>ch.url).map(ch=>[{key:'channel',label:l('Join ','Rejoindre ','انضم إلى ')+(ch.username?'@'+ch.username:ch.title),url:ch.url,style:'primary'}]);
  rows.push([{key:'check',label:l('Verify membership','Vérifier l’adhésion','تحقق من الاشتراك'),data:'join:check',style:'success'}]);
  return d.build(rows);
}
async function checkUserJoined(tgUserId,{bypassCache=false}={}){
  const uid=String(tgUserId??'').trim();
  if(!forceJoinEnabled()||!env.TELEGRAM_BOT_TOKEN||!/^[1-9]\d{4,15}$/.test(uid))return {ok:true,missing:[],skipped:true};
  const targets=requiredJoinChats();
  if(!targets.length)return {ok:true,missing:[],skipped:true};
  const now=Date.now(),missing=[];
  for(const t of targets){
    const ck=t.id+':'+uid;
    const hit=!bypassCache?memberCache.get(ck):null;
    if(hit&&hit.joined&&now-hit.at<60000)continue;
    try{
      const m=await tg('getChatMember',{chat_id:t.id,user_id:Number(uid)});
      const joined=Boolean(m&&(['creator','administrator','member'].includes(m.status)||(m.status==='restricted'&&m.is_member===true)));
      if(joined){
        memberCache.set(ck,{joined:true,at:now});
        capMap(memberCache,ck);
      }else{
        memberCache.delete(ck);
        missing.push(t);
      }
    }catch(err){
      if(now-lastMemberWarnAt>30000){
        lastMemberWarnAt=now;
        console.warn('[join] getChatMember failed open:',err?.code||'',err?.message||'error');
      }
    }
  }
  return {ok:missing.length===0,missing,skipped:false};
}
function payoutMetaLabel(method,l){
  if(method==='binance_pay')return l('Binance Pay ID','Binance Pay ID','معرّف Binance Pay');
  if(method==='bybit')return l('Bybit UID','UID Bybit','معرّف Bybit UID');
  if(method==='usdt_bep20')return 'USDT · BEP20 (BSC)';
  if(method==='usdt_aptos')return 'USDT · Aptos';
  return 'USDT · TRC20 (Tron)';
}
function payoutFeeLine(method,l){
  return ['binance_pay','bybit'].includes(method)
    ?l('0% fee (internal transfer)','0 % de frais (transfert interne)','رسوم 0% (تحويل داخلي مجاني)')
    :l('Network fee paid by receiver','Frais réseau à la charge du destinataire','رسوم الشبكة على المستلم');
}
function clearPendingInputs(owner){
  searchPending.delete(owner);
  verifyPending.delete(owner);
  redeemPending.delete(owner);
  withdrawPending.delete(owner);
  baridiPending.delete(owner);
}
function topupsEnabled(){
  const envOn=env.ENABLE_BINANCE_TOPUPS==='1'||env.ENABLE_BINANCE_TOPUPS==='true';
  if(!binance.hasCredentials())return false;
  if(binance.state.unsafePermissions)return false;
  if(binance.state.lastCheckAt>0&&!binance.state.readOnlyVerified)return false;
  return Boolean(db.settings.binanceTopupsEnabled||envOn);
}
function bybitTopupsEnabled(){
  const envOn=env.ENABLE_BYBIT_TOPUPS==='1'||env.ENABLE_BYBIT_TOPUPS==='true';
  if(!bybit.hasCredentials())return false;
  if(bybit.state.unsafePermissions)return false;
  if(bybit.state.lastCheckAt>0&&!bybit.state.readOnlyVerified)return false;
  return Boolean(db.settings.bybitTopupsEnabled||envOn);
}
const MAX_CACHED_USERS=500;
function capMap(map,key){
  if(key!==undefined&&map.has(key)){const val=map.get(key);map.delete(key);map.set(key,val)}
  while(map.size>MAX_CACHED_USERS){
    const first=map.keys().next().value;
    if(first!==undefined)map.delete(first);
    else break;
  }
}
function prunePendingMap(map,ttlMs=300000){
  const now=Date.now();
  for(const [k,v] of map){
    const at=typeof v==='number'?v:(v?.at||0);
    if(now-at>=ttlMs)map.delete(k);
  }
  capMap(map);
}

function renderMessage(v,premium){
  const text=String(v.text||'');
  const baseEntities=(v.entities||[]).map(e=>({...e}));
  const decs=(v.decorations||[]).slice().sort((a,b)=>a.offset-b.offset);
  const edits=[];
  const keptDecs=[];
  for(const d of decs){
    const id=premium&&custom[d.key]&&/^\d{15,21}$/.test(custom[d.key])?custom[d.key]:null;
    if(id){
      keptDecs.push({type:'custom_emoji',offset:d.offset,length:d.length,custom_emoji_id:id});
    }else{
      const end=d.offset+d.length+(text[d.offset+d.length]===' '&&!d.fallback?1:0);
      edits.push([d.offset,Math.min(text.length,end),typeof d.fallback==='string'?d.fallback:'']);
    }
  }
  if(!edits.length){
    return {
      text,
      entities:[...baseEntities,...keptDecs].sort((a,b)=>a.offset-b.offset||b.length-a.length)
    };
  }
  let out='',cursor=0;
  for(const [start,end,rep] of edits){
    if(start>cursor)out+=text.slice(cursor,start);
    if(rep)out+=rep;
    if(end>cursor)cursor=end;
  }
  if(cursor<text.length)out+=text.slice(cursor);
  const mapPos=pos=>{
    let delta=0;
    for(const [start,end,rep] of edits){
      if(pos>=end)delta+=rep.length-(end-start);
      else if(pos>start)delta+=rep.length-(pos-start);
    }
    return pos+delta;
  };
  const shifted=[];
  for(const e of [...baseEntities,...keptDecs]){
    const start=mapPos(e.offset),end=mapPos(e.offset+e.length);
    if(end>start)shifted.push({...e,offset:start,length:end-start});
  }
  shifted.sort((a,b)=>a.offset-b.offset||b.length-a.length);
  return {text:out,entities:shifted};
}
function messageEntities(v,premium){
  return renderMessage(v,premium).entities;
}
const MAX_REPLY_MARKUP_BYTES=8800;
function serializeButton(b,premium){
  const icon=premium&&custom[b.key]&&/^\d{15,21}$/.test(custom[b.key])?custom[b.key]:null;
  const isUrl=typeof b.url==='string'&&/^https:\/\/t\.me\/[a-z0-9_]{3,32}(?:\?start=[a-z0-9_-]{1,64})?$/i.test(b.url);
  const isCopy=typeof b.copyText==='string'&&b.copyText.length>=1&&b.copyText.length<=256;
  return {
    text:b.label,
    ...(isCopy?{copy_text:{text:b.copyText}}:(isUrl?{url:b.url}:{callback_data:b.data})),
    ...(b.style?{style:b.style}:{}),
    ...(icon?{icon_custom_emoji_id:icon}:{})
  };
}
function keyboard(view,premium){
  return {inline_keyboard:view.buttons.map(row=>row.map(b=>serializeButton(b,premium)))};
}
function keyboardBytes(rows,premium=true){
  return Buffer.byteLength(JSON.stringify({inline_keyboard:rows.map(row=>row.map(b=>serializeButton(b,premium)))}),'utf8');
}
function packBytePages(rows,footerRows=[],maxBytes=MAX_REPLY_MARKUP_BYTES,maxRows=90){
  if(!rows.length)return [{offset:0,rows:[]}];
  const pages=[];
  let offset=0;
  while(offset<rows.length){
    const page=[];
    while(offset+page.length<rows.length&&page.length<maxRows){
      const next=rows[offset+page.length];
      if(page.length>0&&keyboardBytes([...page,next,...footerRows],true)>maxBytes)break;
      page.push(next);
    }
    pages.push({offset,rows:page});
    offset+=page.length;
  }
  return pages;
}

function customNameFor(p,lang){
  if(!p)return '';
  const byLang=lang==='ar'?p.customNameAr:lang==='fr'?p.customNameFr:p.customNameEn;
  if(byLang)return clean(byLang);
  if(p.customName)return clean(p.customName);
  return '';
}
function isManualDisplay(p,liveManual){
  if(p?.deliveryMode==='manual')return true;
  if(p?.deliveryMode==='auto')return false;
  return Boolean(liveManual);
}
function localizedProductName(p,lang){
  if(!p)return 'VEXO SUB Product';
  const customN=customNameFor(p,lang);
  if(customN)return customN||'VEXO SUB Product';
  if(lang==='ar'&&p.nameAr)return p.nameAr;
  if(lang==='fr'&&p.nameFr)return p.nameFr;
  return clean(p.name)||'VEXO SUB Product';
}
function customDescFor(listing,lang){
  if(!listing)return '';
  const byLang=lang==='ar'?listing.customDescAr:lang==='fr'?listing.customDescFr:listing.customDescEn;
  if(byLang)return byLang;
  if(listing.customDesc)return listing.customDesc;
  if(!listing.routed){
    if(lang==='ar'&&listing.descAr)return listing.descAr;
    if(lang==='fr'&&listing.descFr)return listing.descFr;
    return clean(listing.desc||'');
  }
  return '';
}
function productDescription(group,listing,lang){
  const override=customDescFor(listing,lang);
  if(override)return override;
  if(group){
    return formatTakilaCard({
      spec:group.spec,manual:group.manual,wait:group.wait,input:group.input,
      warranty:group.warranty,lang
    });
  }
  return clean(listing?.desc||'');
}
function resolvePriceCents(a){
  if(a.priceUsd!==undefined&&a.priceUsd!=='')return parseUsdtCents(String(a.priceUsd));
  return parseUsdtCents(a.price);
}

// Wallet debits distinguish real manual/live orders from simulated checkouts.
function isPaidOrder(o){
  return o.debitedCents>0 && (o.fulfillmentMode==='manual'||o.fulfillmentMode==='live');
}
function summary(){
  const excluded=previewUserIds();
  excluded.add(primaryAdminId());
  const publicOwner=id=>/^tg:[1-9]\d{4,15}$/.test(id)&&!excluded.has(id.slice(3));
  const orders=db.orders.filter(isPaidOrder);
  const done=orders.filter(o=>o.state==='Delivered');
  const days=Array.from({length:7},(_,i)=>day(Date.now()-(6-i)*DAY));
  const series=days.map(d=>{
    const rows=done.filter(o=>day(o.deliveredAt||o.at)===d);
    return {date:d.slice(5),n:rows.length,total:rows.reduce((a,o)=>a+o.price,0)};
  });
  const liveCatalog=catalog();
  const groupById=new Map(liveCatalog.map(g=>[g.id,g]));
  let costAlerts=0;
  const prodTierOpts={tiers:db.settings.pricingTiers||DEFAULT_TIERS,roundStepCents:db.settings.roundStepCents??5};
  const products=db.products.map(p=>{
    const g=p.routed?groupById.get(p.id):null;
    const liveCost=g?.best?.cost??null;
    const costAlert=Boolean(p.routed&&p.active&&Number.isSafeInteger(liveCost)&&Number.isSafeInteger(p.cost)&&liveCost>p.cost);
    if(costAlert)costAlerts++;
    const baseCost=Number.isSafeInteger(liveCost)&&liveCost>0?liveCost:p.cost;
    const suggestedCents=p.routed&&Number.isSafeInteger(baseCost)&&baseCost>0?calculateRetailCents(baseCost,prodTierOpts):null;
    const liveManual=g?Boolean(g.manual):Boolean(p.delayed);
    return {
      ...p,liveCost,liveSource:g?.best?.source||null,costAlert,
      stock:p.routed?(Number.isInteger(g?.best?.stock)?g.best.stock:null):null,
      suggestedCents,liveManual,
      availableSources:g?(g.offers||[]).map(o=>o.source).filter((v,i,a)=>v&&a.indexOf(v)===i):[],
      supplierPin:typeof p.supplierPin==='string'?p.supplierPin:'',
      blockedSources:Array.isArray(p.blockedSources)?p.blockedSources:[],
      descStructured:p.descStructured||null,
      sortOrder:Number.isFinite(p.sortOrder)?Math.trunc(p.sortOrder):0,
      deliveryMode:p.deliveryMode==='auto'||p.deliveryMode==='manual'?p.deliveryMode:'',
      previewCmd:p.routed?'plan:'+p.id:'item:'+p.id,
      lowBalance:Boolean(g?.lowBalance),inStock:p.routed?Boolean(g?.inStock):p.active,
      previewDescAr:productDescription(g,p,'ar'),
      previewDescEn:productDescription(g,p,'en'),
      previewDescFr:productDescription(g,p,'fr')
    };
  });
  const estProfitCents=done.reduce((acc,o)=>{
    if(!Number.isSafeInteger(o.route?.cost))return acc;
    return acc+(o.price-o.route.cost);
  },0);
  const custOrders=new Map(),custSpent=new Map(),custRedeems=new Map();
  for(const o of orders){
    custOrders.set(o.owner,(custOrders.get(o.owner)||0)+1);
    if(o.state==='Delivered')custSpent.set(o.owner,(custSpent.get(o.owner)||0)+o.price);
  }
  for(const t of db.topups){
    if(t.method==='redeem_code'&&t.status==='Credited')custRedeems.set(t.owner,(custRedeems.get(t.owner)||0)+1);
  }
  const customers=Object.values(db.customers).map(({activityDaily,...c})=>({
    ...c,isPreview:!publicOwner(c.id),canReceiveReceipt:Boolean(receiptChatId(c)),orders:custOrders.get(c.id)||0,spent:custSpent.get(c.id)||0,redeemCount:custRedeems.get(c.id)||0,balanceCents:store.walletBalance(c.id)
  })).sort((a,b)=>(b.lastSeen||0)-(a.lastSeen||0));
  const realCustomers=customers.filter(c=>!c.isPreview);
  const credits=db.topups.filter(t=>t.status==='Credited'&&publicOwner(t.owner));
  const statsSeries=store.buildStatsSeries(30,{orders,credits,customers:realCustomers.map(c=>db.customers[c.id])});
  const sumRange=(slice,key)=>slice.reduce((acc,r)=>acc+(r[key]||0),0);
  const s7=statsSeries.slice(-7),s1=statsSeries.slice(-1);
  const nowMs=Date.now();
  const analytics={
    today:{
      newUsers:sumRange(s1,'newUsers'),clicks:sumRange(s1,'clicks'),commands:sumRange(s1,'commands'),
      ordersDelivered:sumRange(s1,'ordersDelivered'),revenueCents:sumRange(s1,'revenueCents'),
      profitCents:sumRange(s1,'profitCents'),topupsCents:sumRange(s1,'topupsCents'),
      blockedByUsers:sumRange(s1,'blockedByUsers'),bannedCount:sumRange(s1,'bannedCount'),
      broadcastsSent:sumRange(s1,'broadcastsSent'),redeemClaims:sumRange(s1,'redeemClaims')
    },
    d7:{
      newUsers:sumRange(s7,'newUsers'),clicks:sumRange(s7,'clicks'),commands:sumRange(s7,'commands'),
      ordersDelivered:sumRange(s7,'ordersDelivered'),revenueCents:sumRange(s7,'revenueCents'),
      profitCents:sumRange(s7,'profitCents'),topupsCents:sumRange(s7,'topupsCents'),
      blockedByUsers:sumRange(s7,'blockedByUsers'),bannedCount:sumRange(s7,'bannedCount'),
      broadcastsSent:sumRange(s7,'broadcastsSent'),redeemClaims:sumRange(s7,'redeemClaims')
    },
    d30:{
      newUsers:sumRange(statsSeries,'newUsers'),clicks:sumRange(statsSeries,'clicks'),commands:sumRange(statsSeries,'commands'),
      ordersDelivered:sumRange(statsSeries,'ordersDelivered'),revenueCents:sumRange(statsSeries,'revenueCents'),
      profitCents:sumRange(statsSeries,'profitCents'),topupsCents:sumRange(statsSeries,'topupsCents'),
      blockedByUsers:sumRange(statsSeries,'blockedByUsers'),bannedCount:sumRange(statsSeries,'bannedCount'),
      broadcastsSent:sumRange(statsSeries,'broadcastsSent'),redeemClaims:sumRange(statsSeries,'redeemClaims')
    },
    totalUsers:realCustomers.length,
    totalUsersAll:customers.length,
    previewUsers:customers.length-realCustomers.length,
    active7d:realCustomers.filter(c=>nowMs-(c.lastSeen||0)<=7*DAY).length,
    totalClicks:realCustomers.reduce((a,c)=>a+(c.clicks||0),0),
    totalCommands:realCustomers.reduce((a,c)=>a+(c.commands||0),0),
    bannedUsers:realCustomers.filter(c=>c.blocked).length,
    blockedByUsers:realCustomers.filter(c=>c.blockedBot).length,
    alertsMuted:realCustomers.filter(c=>c.notifications===false).length,
    totalWalletCents:realCustomers.reduce((a,c)=>a+(c.balanceCents||0),0)
  };
  const supplierKeys=['hmk','assm','bat','ds','tvr','tiger','bunny'];
  const supplierStats=Object.fromEntries(supplierKeys.map(k=>[k,{routed:0,inStock:0,lowWallet:0,offers:0}]));
  for(const g of liveCatalog){
    for(const o of g.offers){if(supplierStats[o.source])supplierStats[o.source].offers++}
    const win=g.best?.source;
    if(win&&supplierStats[win]){
      if(g.inStock)supplierStats[win].inStock++;
      if(g.lowBalance)supplierStats[win].lowWallet++;
    }
    const listed=groupById.has(g.id)&&db.products.some(p=>p.routed&&p.id===g.id&&p.active);
    if(listed&&win&&supplierStats[win])supplierStats[win].routed++;
  }
  const chatTargets=[
    {role:'updates',label:'Updates & Stock Supergroup',envKey:'UPDATES_CHAT_ID',configured:Boolean(getUpdatesChatId()),chatType:chatTypeCache.get(getUpdatesChatId())||'',enabled:Boolean(db.settings.watcher?.updatesChatEnabled)},
    {role:'stock',label:'Stock Feed Target',envKey:'STOCK_CHANNEL_ID',configured:Boolean(getStockChannelId()),chatType:chatTypeCache.get(getStockChannelId())||'',enabled:Boolean(db.settings.watcher?.stockChannelBroadcastEnabled)},
    {role:'channel',label:'Public Channel',envKey:'PUBLIC_CHANNEL_ID',configured:Boolean(getPublicChannelId()),chatType:chatTypeCache.get(getPublicChannelId())||'',enabled:Boolean(db.settings.watcher?.channelBroadcastEnabled)}
  ];
  const connectedSuppliers=[Boolean(env.HMK_KEY),Boolean(env.ASSM_KEY),Boolean(env.STOREBAT_KEY),Boolean(env.DIGITSPOT_KEY),Boolean(env.TOOLVERIO_KEY),Boolean(env.TIGER_KEY),Boolean(env.BUNNY_KEY)].filter(Boolean).length;
  const creditedTopups=credits.filter(t=>t.method!=='redeem_code');
  const tierOpts={tiers:db.settings.pricingTiers||DEFAULT_TIERS,roundStepCents:db.settings.roundStepCents??5};
  return {
    routes:liveCatalog.map(g=>({
      id:g.id,name:g.name,
      displayNameEn:normalizeProductTitle(g.name,g.spec,'en')||clean(g.name)||'VEXO SUB Product',
      displayNameAr:normalizeProductTitle(g.name,g.spec,'ar')||clean(g.name)||'VEXO SUB Product',
      brand:g.brand,warranty:g.warranty,manual:g.manual,wait:g.wait,input:g.input,
      selected:g.best?.source,cost:g.best?.cost,stock:g.best?.stock??null,
      suggestedCents:g.best?.cost?calculateRetailCents(g.best.cost,tierOpts):null,
      inStock:g.inStock,lowBalance:g.lowBalance,
      descAr:formatTakilaCard({spec:g.spec,manual:g.manual,wait:g.wait,input:g.input,warranty:g.warranty,lang:'ar'}),
      descEn:formatTakilaCard({spec:g.spec,manual:g.manual,wait:g.wait,input:g.input,warranty:g.warranty,lang:'en'}),
      descFr:formatTakilaCard({spec:g.spec,manual:g.manual,wait:g.wait,input:g.input,warranty:g.warranty,lang:'fr'}),
      prices:g.offers.map(x=>[x.source,x.id,x.cost,x.funded,x.stock??null])
    })),
    series,
    statsSeries,
    analytics,
    supplierStats,
    chatTargets,
    redeemCodes:(db.redeemCodes||[]).slice().reverse(),
    pendingSources:{qxrConfigured:Boolean(env.QXR_KEY)},
    totals:{
      revenue:done.reduce((a,o)=>a+o.price,0),
      delivered:done.length,
      pending:orders.filter(o=>o.state==='Pending').length,
      review:orders.filter(o=>o.state==='Review').length,
      cancelled:orders.filter(o=>o.state==='Cancelled').length,
      activeListings:db.products.filter(p=>p.active).length,
      routedListings:db.products.filter(p=>p.routed).length,
      costAlerts,
      totalOffers:liveCatalog.length,
      eligibleOffers:liveCatalog.filter(g=>g.best).length,
      inStockOffers:liveCatalog.filter(g=>g.inStock).length,
      estProfitCents,
      connectedSuppliers,
      creditedTopupsCount:creditedTopups.length,
      creditedTopupsCents:creditedTopups.reduce((a,t)=>a+t.amountCents,0)
    },
    products,
    paused:db.paused,
    settings:db.settings,
    botUsername,
    watcher:watcher.status(),
    notificationsLog:(db.notificationsLog||[]).slice().reverse().slice(0,60),
    binance:{...binance.status(),enabled:topupsEnabled(),dbEnabled:Boolean(db.settings.binanceTopupsEnabled),envTopupsForced:env.ENABLE_BINANCE_TOPUPS==='1'||env.ENABLE_BINANCE_TOPUPS==='true',baridiReady:Boolean(baridiRip()),baridiMasked:baridiRip()?baridiRip().slice(0,6)+'…'+baridiRip().slice(-4):''},
    bybit:{...bybit.status(),enabled:bybitTopupsEnabled(),dbEnabled:Boolean(db.settings.bybitTopupsEnabled),envTopupsForced:env.ENABLE_BYBIT_TOPUPS==='1'||env.ENABLE_BYBIT_TOPUPS==='true'},
    withdrawals:(db.withdrawals||[]).slice().reverse().slice(0,150),
    pendingWithdrawals:(db.withdrawals||[]).filter(w=>w.status==='Pending').length,
    withdrawSettings:{
      enabled:withdrawalsEnabled(),
      dbEnabled:Boolean(db.settings.withdrawalsEnabled),
      envForced:env.ENABLE_WITHDRAWALS==='1'||env.ENABLE_WITHDRAWALS==='true',
      minWithdrawCents:Number.isSafeInteger(db.settings.minWithdrawCents)?db.settings.minWithdrawCents:100
    },
    forceJoin:{
      enabled:forceJoinEnabled(),
      dbEnabled:Boolean(db.settings.forceJoinEnabled),
      envForced:env.FORCE_JOIN_ENABLED==='1'||env.FORCE_JOIN_ENABLED==='true',
      targets:requiredJoinChats().map(({role,type,username,title,url})=>({role,type,username,title,url}))
    },
    access:{
      publicModeEnabled:publicModeEnabled(),
      dbPublicMode:Boolean(db.settings.publicModeEnabled),
      envPublicForced:env.PUBLIC_MODE==='1'||env.PUBLIC_MODE==='true',
      checkoutMode:checkoutMode(),
      dbCheckoutMode:db.settings.checkoutMode||'preview',
      liveFulfillmentEnv:liveFulfillmentEnabled(),
      invoiceStrictMode:Boolean(db.settings.invoiceStrictMode)
    },
    pendingBaridi:db.topups.filter(t=>t.method==='baridimob'&&t.status==='Pending').length,
    pendingProducts:(db.pendingProducts||[]).filter(x=>x.status==='pending').map(x=>{
      const sug=x.suggestedPriceCents||(x.costCents?calculateRetailCents(x.costCents,prodTierOpts):null);
      return {...x,suggestedPriceCents:sug};
    }),
    pendingPriceDrops:(db.pendingPriceDrops||[]).filter(x=>x.status==='pending'),
    duplicateGroups:(()=>{
      const map=new Map();
      for(const p of products){
        if(!p.active||!p.brand)continue;
        const norm=String(p.customNameEn||p.customName||p.name||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(' ').slice(0,3).join(' ');
        if(!norm)continue;
        const k=p.brand+'|'+norm;
        if(!map.has(k))map.set(k,[]);
        map.get(k).push({id:p.id,name:p.customNameAr||p.customName||p.name,brand:p.brand,price:p.price,liveCost:p.liveCost,inStock:p.inStock,source:p.liveSource});
      }
      return [...map.entries()].filter(([,arr])=>arr.length>1).map(([key,items])=>({key,items}));
    })(),
    pricingPolicy:{
      newProductApproval:db.settings.newProductApproval!==false,
      priceDropMode:db.settings.priceDropMode==='tier_formula'?'tier_formula':'keep_profit',
      priceDropApproval:db.settings.priceDropApproval==='queue'?'queue':'auto'
    },
    topups:db.topups.slice().reverse().slice(0,150),
    orders:db.orders.slice().reverse().map(o=>{
      const {id,at,owner,name,price,product,state,deliveredAt,route,note,events,debitedCents}=o;
      return {id,at,owner,name,price,product,state,deliveredAt,route,note:note||'',events:events||[],debitedCents,isPreview:!isPaidOrder(o)};
    }),
    review:orders.filter(o=>o.state==='Review').length,
    customers,
    audit:db.audit.slice().reverse().slice(0,150),
    dbStats:store.stats(),
    brands:brands.map(b=>({key:b.key,name:b.name})),
    emoji:custom,
    defaultEmoji:defaultCustom,
    overrides:db.overrides,
    emojiCatalog,
    candidates:[...candidates],
    icons,
    suppliers:{
      hmk:{status:hmk.status,connected:Boolean(env.HMK_KEY),balance:hmk.balance,currency:'USD',count:hmk.catalog.length,updated:hmk.updated,until:hmk.until,latencyMs:hmk.latencyMs,errCount:hmk.errCount,rateLimitRemaining:hmk.rateLimitRemaining},
      assm:{status:assm.status,connected:Boolean(env.ASSM_KEY),balance:assm.balance,currency:assm.currency,count:assm.catalog.length,updated:assm.updated,until:assm.until,latencyMs:assm.latencyMs,errCount:assm.errCount},
      bat:{status:batStatus,connected:Boolean(env.STOREBAT_KEY),balance:null,currency:'USD',count:batCatalog.length,updated:batUpdated,until:blockedUntil,latencyMs:batLatencyMs,errCount:batErrCount},
      ds:{status:ds.status,connected:Boolean(env.DIGITSPOT_KEY),balance:ds.balance,currency:ds.currency,count:ds.catalog.length,updated:ds.updated,until:ds.until,latencyMs:ds.latencyMs,errCount:ds.errCount},
      tvr:{status:tvr.status,connected:Boolean(env.TOOLVERIO_KEY),balance:tvr.balance,currency:tvr.currency,count:tvr.catalog.length,updated:tvr.updated,until:tvr.until,latencyMs:tvr.latencyMs,errCount:tvr.errCount,rateLimitRemaining:tvr.rateLimitRemaining},
      tiger:{status:tiger.status,connected:Boolean(env.TIGER_KEY),balance:tiger.balance,currency:tiger.currency,count:tiger.catalog.length,updated:tiger.updated,until:tiger.until,latencyMs:tiger.latencyMs,errCount:tiger.errCount,keyExpiresAt:tiger.keyExpiresAt,discountPct:tiger.discountPct},
      bunny:{status:bunny.status,connected:Boolean(env.BUNNY_KEY),balance:bunny.balance,currency:bunny.currency,count:bunny.catalog.length,updated:bunny.updated,until:bunny.until,latencyMs:bunny.latencyMs,errCount:bunny.errCount},
      telegram:{status:tgStatus,connected:Boolean(env.TELEGRAM_BOT_TOKEN&&primaryAdminId())}
    },
    telegram:tgStatus,bat:batStatus,
    batCatalog:batCatalog.map(({id,name,stock,delivery})=>({id,name,stock,delivery})),
    ds:ds.status,dsBalance:ds.balance,dsCurrency:ds.currency,
    dsCatalog:ds.catalog.map(p=>({id:p.id,name:clean(p.name)||String(p.name).slice(0,90),price:p.price,stock:p.in_stock?p.stock??'Available':0,
      eligible:usableDs(p),delivery:p.delivery,wait:p.may_wait,input:p.input_required})),
    tvr:tvr.status,tvrBalance:tvr.balance,tvrCurrency:tvr.currency,
    tvrCatalog:tvr.catalog.map(p=>({id:p.id,name:clean(p.name)||String(p.name).slice(0,90),price:p.price,stock:p.in_stock?p.stock??'Available':0,
      eligible:usableTvr(p),delivery:p.delivery,wait:p.may_wait,input:p.input_required})),
    tiger:tiger.status,tigerBalance:tiger.balance,tigerCurrency:tiger.currency,
    tigerCatalog:tiger.catalog.map(p=>({id:p.id,name:clean(p.name)||String(p.name).slice(0,90),price:p.price,stock:p.in_stock?p.stock??'Available':0,
      eligible:usableTiger(p),delivery:p.delivery,wait:p.may_wait,input:p.input_required})),
    bunny:bunny.status,bunnyBalance:bunny.balance,bunnyCurrency:bunny.currency,
    bunnyCatalog:bunny.catalog.map(p=>({id:p.id,name:clean(p.name)||String(p.name).slice(0,90),price:p.price,stock:p.in_stock?p.stock??'Available':0,
      eligible:usableBunny(p),delivery:p.delivery,wait:p.may_wait,input:p.input_required})),
    hmk:hmk.status,balance:hmk.balance,
    assm:assm.status,assmBalance:assm.balance,assmCurrency:assm.currency,
    assmCatalog:assm.catalog.map(p=>({id:p.id,name:clean(p.name)||String(p.name).slice(0,90),price:p.price,stock:p.in_stock?p.stock??'Available':0,
      eligible:usableAssm(p),delivery:p.delivery,wait:p.may_wait,input:p.input_required})),
    catalog:hmk.catalog.map(p=>({id:p.id,name:clean(p.name)||String(p.name).slice(0,90),price:p.price,stock:p.in_stock?p.stock??'Available':0,
      eligible:usable(p),delivery:p.delivery,wait:p.may_wait,input:p.input_required}))
  };
}

function action(a){
  if(!a||typeof a!=='object')throw Error('Invalid change');
  const p=db.products.find(x=>x.id===a.id);
  if(a.op==='publish')return publish(a.id,resolvePriceCents(a));
  if(a.op==='publishBatch')return publishBatch(a.items);
  if(a.op==='hmk')return addHmk(a.id,resolvePriceCents(a));
  if(a.op==='assm')return addAssm(a.id,resolvePriceCents(a));
  if(a.op==='ds')return addDs(a.id,resolvePriceCents(a));
  if(a.op==='tvr')return addTvr(a.id,resolvePriceCents(a));
  if(a.op==='tiger')return addTiger(a.id,resolvePriceCents(a));
  if(a.op==='bunny')return addBunny(a.id,resolvePriceCents(a));
  if(a.op==='pause'){
    db.paused=!db.paused;
    store.recordAudit('admin',db.paused?'shop.pause':'shop.resume','shop',db.paused?'Paused storefront':'Resumed storefront');
  }else if(a.op==='toggle'&&p){
    p.active=!p.active;p.updatedAt=Date.now();
    store.recordAudit('admin','product.toggle',p.id,(p.active?'Shown ':'Hidden ')+(p.customName||p.name));
  }else if(a.op==='price'&&p){
    const nextPrice=resolvePriceCents(a);
    if(!nextPrice)throw Error('Invalid USDT price');
    const prev=p.price;p.price=nextPrice;p.updatedAt=Date.now();
    store.recordAudit('admin','product.price',p.id,(p.customName||p.name)+': '+fmtUsdt(prev)+' -> '+fmtUsdt(nextPrice));
  }else if(a.op==='createProduct'){
    const name=clean(a.name||'');
    const desc=sanitizeMultiline(a.desc||'',500);
    const priceCents=resolvePriceCents(a);
    if(!name||!priceCents)throw Error('Check listing name and USDT price');
    if(db.products.length>=400)throw Error('Listing limit reached');
    const brand=typeof a.brand==='string'&&/^(brand\d{1,3}|more|)$/.test(a.brand)?a.brand:'';
    const now=Date.now();
    const entry={
      id:'c'+randomUUID().replaceAll('-','').slice(0,11),
      name,nameAr:'',nameFr:'',customName:'',customDesc:'',
      customDescAr:sanitizeMultiline(a.descAr||'',500),
      customDescEn:desc,
      customDescFr:sanitizeMultiline(a.descFr||'',500),
      brand,featured:false,priceLocked:false,notes:'',
      price:priceCents,active:true,delayed:Boolean(a.delayed),
      desc:desc||(a.delayed?'Manual delivery':'Instant auto delivery'),
      createdAt:now,updatedAt:now,costHistory:[]
    };
    db.products.push(entry);
    store.recordAudit('admin','product.create',entry.id,'Created '+name+' ('+fmtUsdt(priceCents)+')');
  }else if(a.op==='updateProduct'&&p){
    if(a.resetCustom===true){
      p.customName='';p.customNameAr='';p.customNameEn='';p.customNameFr='';
      p.customDesc='';p.customDescAr='';p.customDescEn='';p.customDescFr='';
      p.deliveryMode='';p.sortOrder=0;
      if(p.routed)p.brand='';
      p.updatedAt=Date.now();
      store.recordAudit('admin','product.reset',p.id,'Reset custom display fields for '+p.name);
      return;
    }
    if(a.price!==undefined||a.priceUsd!==undefined){
      const nextPrice=resolvePriceCents(a);
      if(!nextPrice)throw Error('Invalid USDT price');
      p.price=nextPrice;
    }
    if(a.active!==undefined)p.active=Boolean(a.active);
    if(a.customName!==undefined)p.customName=clean(a.customName||'').slice(0,90);
    if(a.customNameAr!==undefined)p.customNameAr=clean(a.customNameAr||'').slice(0,90);
    if(a.customNameEn!==undefined)p.customNameEn=clean(a.customNameEn||'').slice(0,90);
    if(a.customNameFr!==undefined)p.customNameFr=clean(a.customNameFr||'').slice(0,90);
    if(a.customDesc!==undefined)p.customDesc=sanitizeMultiline(a.customDesc||'',500);
    if(a.customDescAr!==undefined)p.customDescAr=sanitizeMultiline(a.customDescAr||'',500);
    if(a.customDescEn!==undefined)p.customDescEn=sanitizeMultiline(a.customDescEn||'',500);
    if(a.customDescFr!==undefined)p.customDescFr=sanitizeMultiline(a.customDescFr||'',500);
    if(a.brand!==undefined){
      if(typeof a.brand!=='string'||!/^(brand\d{1,3}|more|)$/.test(a.brand))throw Error('Invalid brand');
      p.brand=a.brand;
    }
    if(a.descStructured!==undefined){
      p.descStructured=a.descStructured===null?null:sanitizeStructuredDesc(a.descStructured);
    }
    if(a.supplierPin!==undefined){
      const pin=String(a.supplierPin||'');
      if(!['','hmk','assm','bat','ds','tvr','tiger','bunny'].includes(pin))throw Error('Invalid supplier pin');
      p.supplierPin=pin;
    }
    if(a.blockedSources!==undefined){
      const validSrc=new Set(['hmk','assm','bat','ds','tvr','tiger','bunny']);
      p.blockedSources=Array.isArray(a.blockedSources)?[...new Set(a.blockedSources.map(String).filter(x=>validSrc.has(x)))]:[];
    }
    if(a.deliveryMode!==undefined){
      if(!['','auto','manual'].includes(String(a.deliveryMode)))throw Error('Invalid delivery mode');
      p.deliveryMode=String(a.deliveryMode);
      if(!p.routed&&p.deliveryMode)p.delayed=p.deliveryMode==='manual';
    }
    if(a.delayed!==undefined&&!p.routed)p.delayed=Boolean(a.delayed);
    if(a.sortOrder!==undefined){
      const so=Number(a.sortOrder);
      if(!Number.isFinite(so))throw Error('Invalid sort order');
      p.sortOrder=Math.max(-999,Math.min(999,Math.trunc(so)));
    }
    if(a.featured!==undefined)p.featured=Boolean(a.featured);
    if(a.priceLocked!==undefined)p.priceLocked=Boolean(a.priceLocked);
    if(a.notes!==undefined)p.notes=String(a.notes||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,300);
    if(a.approveCost===true&&p.routed){
      const g=catalog().find(x=>x.id===p.id);
      if(!g?.best||g.input)throw Error('No eligible supplier offer to approve');
      p.cost=g.best.cost;
      store.recordCostHistory(p,g.best.cost,g.best.source);
    }
    p.updatedAt=Date.now();
    store.recordAudit('admin','product.update',p.id,'Updated '+(p.customName||p.name));
  }else if(a.op==='deleteProduct'&&p){
    db.products=db.products.filter(x=>x.id!==p.id);
    store.recordAudit('admin','product.delete',p.id,'Deleted '+(p.customName||p.name));
  }else if(a.op==='resolve'){
    const o=db.orders.find(x=>x.id===a.id&&(x.state==='Review'||x.state==='Fulfilling'||(x.state==='Pending'&&x.debitedCents>0)));
    if(!o)throw Error('No pending review');
    if(typeof a.note==='string'&&a.note.trim())o.note=a.note.replace(/[\r\n\t]+/g,' ').trim().slice(0,300);
    if(a.delivered===true){
      if(o.debitedCents>0||a.deliveryCode){
        store.finalizeOrderDelivery({orderId:o.id,deliveryCode:typeof a.deliveryCode==='string'?a.deliveryCode.trim():'',actor:'admin',note:o.note||'Delivered manually'});
        if(o.debitedCents>0)sendOpsEvent(buildOrderCompletedView({id:o.id,name:o.name,quantity:1,price:o.price},{lang:'en'}),'order_completed',o.name);
      }else{
        deliver(o,'admin','Resolved as delivered');
        store.recordAudit('admin','order.deliver',o.id,'Delivered order #'+o.id.slice(0,8));
      }
    }else{
      if(o.debitedCents>0){
        store.refundFailedOrder({orderId:o.id,reason:o.note||'Cancelled & refunded by admin',actor:'admin'});
      }else{
        o.state='Cancelled';
        store.addOrderEvent(o,'Cancelled','admin','Resolved as cancelled');
        store.recordAudit('admin','order.cancel',o.id,'Cancelled order #'+o.id.slice(0,8));
      }
    }
  }else if(a.op==='orderNote'){
    const o=db.orders.find(x=>x.id===a.id);
    if(!o)throw Error('Order not found');
    o.note=String(a.note||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,300);
    store.recordAudit('admin','order.note',o.id,'Updated note on #'+o.id.slice(0,8));
  }else if(a.op==='customer'){
    const id=String(a.id||'').slice(0,40);
    if(!safeOwn(db.customers,id))throw Error('Customer not found');
    const c=db.customers[id];
    if(a.blocked!==undefined){
      const nextBan=Boolean(a.blocked);
      if(nextBan&&!c.blocked){
        c.blocked=true;
        c.bannedAt=Date.now();
        c.bannedBy='admin';
        c.banReason=String(a.banReason||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,200);
        store.recordStat('bannedCount',1);
      }else if(!nextBan&&c.blocked){
        c.blocked=false;
        c.bannedAt=null;
        c.bannedBy='';
        c.banReason='';
      }
    }
    if(a.notifications!==undefined)c.notifications=Boolean(a.notifications);
    if(a.note!==undefined)c.note=String(a.note||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,240);
    store.recordAudit('admin',a.blocked?'customer.block':a.blocked===false?'customer.unblock':a.notifications!==undefined?'customer.alerts':'customer.note',id,'Updated customer '+id+(a.banReason?' ('+String(a.banReason).slice(0,60)+')':''));
  }else if(a.op==='bulkProducts'){
    if(!Array.isArray(a.ids)||!a.ids.length||a.ids.length>250)throw Error('Select 1–250 products');
    const mode=String(a.mode||'');
    if(!['show','hide','lock','unlock','feature','unfeature','brand','reprice','delete'].includes(mode))throw Error('Invalid bulk action');
    let count=0;
    const idSet=new Set(a.ids.map(x=>String(x)));
    if(mode==='delete'){
      const before=db.products.length;
      db.products=db.products.filter(item=>!idSet.has(item.id));
      count=before-db.products.length;
      store.recordAudit('admin','product.bulk_delete','products','Deleted '+count+' product(s)');
      return;
    }
    const targetBrand=mode==='brand'?String(a.brand??''):'';
    if(mode==='brand'&&!/^(brand\d{1,3}|more|)$/.test(targetBrand))throw Error('Invalid brand');
    const liveById=mode==='reprice'?new Map(catalog().map(g=>[g.id,g])):null;
    const tierOpts=mode==='reprice'?{tiers:db.settings.pricingTiers||DEFAULT_TIERS,roundStepCents:db.settings.roundStepCents??5}:null;
    const now=Date.now();
    for(const item of db.products){
      if(!idSet.has(item.id))continue;
      if(mode==='show')item.active=true;
      if(mode==='hide')item.active=false;
      if(mode==='lock')item.priceLocked=true;
      if(mode==='unlock')item.priceLocked=false;
      if(mode==='feature')item.featured=true;
      if(mode==='unfeature')item.featured=false;
      if(mode==='brand')item.brand=targetBrand;
      if(mode==='reprice'){
        if(!item.routed||item.priceLocked)continue;
        const liveCost=liveById.get(item.id)?.best?.cost??null;
        const baseCost=Number.isSafeInteger(liveCost)&&liveCost>0&&liveCost<=item.cost?liveCost:item.cost;
        const nextPrice=Number.isSafeInteger(baseCost)&&baseCost>0?calculateRetailCents(baseCost,tierOpts):null;
        if(!nextPrice||nextPrice===item.price)continue;
        if(nextPrice<item.price){item.lastPriceCents=item.price;item.lastPriceDropAt=now;}
        item.price=nextPrice;
      }
      item.updatedAt=now;
      count++;
    }
    store.recordAudit('admin','product.bulk_'+mode,'products','Applied '+mode+' to '+count+' product(s)');
  }else if(a.op==='createRedeemCode'){
    const amountCents=parseUsdtCents(String(a.amountUsd??''));
    if(!amountCents)throw Error('Invalid USDT amount');
    const maxUses=a.maxUses===undefined?1:Number(a.maxUses);
    if(!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>1000)throw Error('Max uses must be 1–1000');
    const count=a.count===undefined?1:Number(a.count);
    if(!Number.isSafeInteger(count)||count<1||count>50)throw Error('Batch count must be 1–50');
    const expiresDays=a.expiresDays===undefined?0:Number(a.expiresDays);
    if(!Number.isSafeInteger(expiresDays)||expiresDays<0||expiresDays>3650)throw Error('Expiry days must be 0–3650');
    if(db.redeemCodes.length+count>1000)throw Error('Redeem code limit reached');
    const expiresAt=expiresDays>0?Date.now()+expiresDays*DAY:null;
    const created=[];
    for(let i=0;i<count;i++){
      const code=(count===1&&a.code&&String(a.code).trim())
        ?normalizeCode(a.code)
        :'VEXO-'+randomBytes(4).toString('hex').toUpperCase()+'-'+randomBytes(4).toString('hex').toUpperCase();
      created.push(store.createRedeemCode({code,amountCents,maxUses,expiresAt,note:a.note||'',createdBy:'admin'}));
    }
    return {ok:true,created};
  }else if(a.op==='toggleRedeemCode'){
    store.setRedeemActive(String(a.id||''),Boolean(a.active));
    return {ok:true};
  }else if(a.op==='deleteRedeemCode'){
    store.deleteRedeemCode(String(a.id||''));
    return {ok:true};
  }else if(a.op==='adjustBalance'){
    const id=String(a.id||'').slice(0,40);
    if(!isSafeKey(id))throw Error('Customer not found');
    const raw=String(a.deltaUsd??'').trim();
    const neg=raw.startsWith('-');
    const absCents=parseUsdtCents(raw.replace(/^[+-]/,''));
    if(!absCents)throw Error('Invalid USDT amount');
    return store.adjustCustomerBalance({owner:id,deltaCents:neg?-absCents:absCents,note:a.note||'Admin adjustment',actor:'admin'});
  }else if(a.op==='toggleBinanceTopups'){
    db.settings.binanceTopupsEnabled=!db.settings.binanceTopupsEnabled;
    store.recordAudit('admin','binance.toggle','payments',(db.settings.binanceTopupsEnabled?'Enabled':'Disabled')+' Binance USDT top-ups');
  }else if(a.op==='toggleBybitTopups'){
    db.settings.bybitTopupsEnabled=!db.settings.bybitTopupsEnabled;
    store.recordAudit('admin','bybit.toggle','payments',(db.settings.bybitTopupsEnabled?'Enabled':'Disabled')+' Bybit internal USDT top-ups');
  }else if(a.op==='toggleWithdrawals'){
    db.settings.withdrawalsEnabled=!db.settings.withdrawalsEnabled;
    store.recordAudit('admin','withdrawals.toggle','payments',(db.settings.withdrawalsEnabled?'Enabled':'Disabled')+' manual withdrawals');
  }else if(a.op==='toggleForceJoin'){
    db.settings.forceJoinEnabled=!db.settings.forceJoinEnabled;
    memberCache.clear();
    store.recordAudit('admin','forcejoin.toggle','settings',(db.settings.forceJoinEnabled?'Enabled':'Disabled')+' force-to-join gate');
  }else if(a.op==='togglePublicMode'){
    db.settings.publicModeEnabled=!db.settings.publicModeEnabled;
    store.recordAudit('admin','access.public_mode','settings',(db.settings.publicModeEnabled?'Enabled':'Disabled')+' public bot mode');
  }else if(a.op==='setCheckoutMode'){
    if(!['preview','manual','live'].includes(a.mode))throw Error('Invalid checkout mode');
    if(a.mode==='live'&&!liveFulfillmentEnabled())throw Error('Set LIVE_FULFILLMENT_ENABLED=1 in .env before enabling live supplier purchases');
    db.settings.checkoutMode=a.mode;
    store.recordAudit('admin','access.checkout_mode','settings','Set checkout mode to '+a.mode);
  }else if(a.op==='toggleInvoiceStrict'){
    db.settings.invoiceStrictMode=!db.settings.invoiceStrictMode;
    store.recordAudit('admin','payments.invoice_strict','payments',(db.settings.invoiceStrictMode?'Enabled':'Disabled')+' strict invoice-bound top-ups');
  }else if(a.op==='updateWithdrawSettings'){
    const rawMin=a.minWithdrawUsd!==undefined?String(a.minWithdrawUsd).trim():a.minWithdrawCents;
    const minCents=parseUsdtCents(rawMin);
    if(!minCents||minCents<10||minCents>100000)throw Error('Minimum withdrawal must be $0.10–$1,000.00 USDT');
    db.settings.minWithdrawCents=minCents;
    store.recordAudit('admin','withdrawals.settings','payments','Updated min withdrawal to '+fmtUsdt(minCents));
  }else if(a.op==='clearCustomerPayout'){
    const id=String(a.id||'').slice(0,40);
    const method=String(a.method||'');
    if(!isSafeKey(id)||!PAYOUT_METHODS.has(method))throw Error('Invalid payout reset request');
    store.clearPayoutMethod({owner:id,method,actor:'admin'});
    return {ok:true};
  }else if(a.op==='emoji'&&isSafeKey(a.id)&&Object.hasOwn(icons,a.id)&&/^\d{15,21}$/.test(String(a.value||''))){
    db.overrides[a.id]=custom[a.id]=String(a.value);
    store.recordAudit('admin','emoji.assign',a.id,'Set '+a.id+' -> '+a.value);
  }else if(a.op==='resetEmoji'&&isSafeKey(a.id)&&Object.hasOwn(icons,a.id)){
    delete db.overrides[a.id];
    if(defaultCustom[a.id])custom[a.id]=defaultCustom[a.id];
    else delete custom[a.id];
    store.recordAudit('admin','emoji.reset',a.id,'Reset emoji role '+a.id);
  }else if(a.op==='settings'){
    if(a.defaultLang!==undefined){
      if(!['ar','en','fr'].includes(a.defaultLang))throw Error('Invalid language');
      db.settings.defaultLang=a.defaultLang;
    }
    if(a.defaultMarginPct!==undefined){
      if(!Number.isSafeInteger(a.defaultMarginPct)||a.defaultMarginPct<0||a.defaultMarginPct>500)throw Error('Invalid margin %');
      db.settings.defaultMarginPct=a.defaultMarginPct;
    }
    if(a.minProfitUsd!==undefined||a.minProfitCents!==undefined){
      const rawMin=a.minProfitUsd!==undefined?String(a.minProfitUsd).trim():a.minProfitCents;
      const minCents=rawMin==='0'||rawMin==='0.00'||rawMin===0?0:parseUsdtCents(rawMin);
      if(minCents===null||minCents>100000)throw Error('Invalid minimum profit USDT');
      db.settings.minProfitCents=minCents;
    }
    if(a.supportHandle!==undefined){
      const h=String(a.supportHandle||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,64);
      if(h&&!/^@[a-z0-9_]{3,32}$/i.test(h))throw Error('Support handle must be @username');
      db.settings.supportHandle=h;
    }
    if(a.maintenanceNote!==undefined){
      db.settings.maintenanceNote=clean(a.maintenanceNote||'').slice(0,180);
    }
    store.recordAudit('admin','settings.update','settings','Updated store settings');
  }else if(a.op==='updatePricingTiers'){
    if(a.tiers!==undefined){
      if(!Array.isArray(a.tiers)||!a.tiers.length||a.tiers.length>12)throw Error('Invalid pricing tiers');
      db.settings.pricingTiers=sanitizeTiers(a.tiers);
    }
    if(a.roundStepCents!==undefined){
      const step=Number(a.roundStepCents);
      if(![1,5,10,25,99].includes(step))throw Error('Invalid rounding step');
      db.settings.roundStepCents=step;
    }
    if(a.autoApplyPriceDrops!==undefined){
      db.settings.autoApplyPriceDrops=Boolean(a.autoApplyPriceDrops);
    }
    store.recordAudit('admin','pricing.tiers','settings','Updated tiered USDT pricing rules ('+db.settings.pricingTiers.length+' tiers)');
  }else if(a.op==='recalculatePrices'){
    const liveById=new Map(catalog().map(g=>[g.id,g]));
    const opts={tiers:db.settings.pricingTiers||DEFAULT_TIERS,roundStepCents:db.settings.roundStepCents??5};
    const now=Date.now();
    let updated=0;
    for(const item of db.products){
      if(!item.routed||item.priceLocked)continue;
      const live=liveById.get(item.id);
      const liveCost=live?.best?.cost??null;
      const cost=Number.isSafeInteger(liveCost)&&liveCost>0&&(liveCost<=item.cost||a.approveHigher===true)?liveCost:item.cost;
      if(!Number.isSafeInteger(cost)||cost<=0)continue;
      const nextPrice=calculateRetailCents(cost,opts);
      if(!nextPrice)continue;
      if(nextPrice!==item.price||(a.approveHigher===true&&liveCost&&liveCost!==item.cost)){
        if(nextPrice<item.price){
          item.lastPriceCents=item.price;
          item.lastPriceDropAt=now;
        }
        item.price=nextPrice;
        if(Number.isSafeInteger(liveCost)&&liveCost>0&&(liveCost<=item.cost||a.approveHigher===true)){
          item.cost=liveCost;
        }
        item.updatedAt=now;
        updated++;
      }
    }
    store.recordAudit('admin','pricing.recalculate','products','Recalculated '+updated+' unlocked product(s) with tiered USDT rules');
    save();
    return {ok:true,updated};
  }else if(a.op==='updateWatcher'){
    db.settings.watcher??={pollIntervalMs:3000,announceCooldownMs:300000,productCooldownMs:1800000,stockAnnounceCooldownMs:600000,stockProductCooldownMs:3600000,maxStockPostsPerHour:6,bigRestockMinQty:20,bigRestockMinPct:50,restockFromZeroMinQty:10,soldOutMinPrevStock:5,channelMinDropPct:15,announceMode:'bulk',adminAlertsEnabled:false,channelBroadcastEnabled:false,stockChannelBroadcastEnabled:false,updatesChatEnabled:false,dmBroadcastEnabled:false,channelEvents:{new_product:false,price_drop:true},stockEvents:{new_product:true,restock:true,sold_out:true,price_drop:false},updatesEvents:{price_drop:true,sold_out:false},minDropPct:5};
    const w=db.settings.watcher;
    const setInt=(key,lo,hi,lbl)=>{
      if(a[key]===undefined)return;
      const n=Number(a[key]);
      if(!Number.isSafeInteger(n)||n<lo||n>hi)throw Error(lbl+' must be '+lo+'–'+hi);
      w[key]=n;
    };
    setInt('pollIntervalMs',2000,60000,'Poll interval');
    setInt('announceCooldownMs',0,3600000,'Announce cooldown');
    setInt('productCooldownMs',0,86400000,'Product cooldown');
    setInt('stockAnnounceCooldownMs',0,3600000,'Stock digest window');
    setInt('stockProductCooldownMs',0,86400000,'Stock product cooldown');
    setInt('maxStockPostsPerHour',1,60,'Max stock posts/hour');
    setInt('bigRestockMinQty',1,10000,'Big restock min qty');
    setInt('bigRestockMinPct',1,1000,'Big restock min %');
    setInt('restockFromZeroMinQty',1,10000,'From-zero min qty');
    setInt('soldOutMinPrevStock',1,10000,'Sold-out min prev stock');
    setInt('channelMinDropPct',1,90,'Channel min drop %');
    setInt('minDropPct',1,90,'Min price drop %');
    if(a.announceMode!==undefined){
      if(!['bulk','separate'].includes(a.announceMode))throw Error('Invalid announce mode');
      w.announceMode=a.announceMode;
    }
    if(a.adminAlertsEnabled!==undefined)w.adminAlertsEnabled=Boolean(a.adminAlertsEnabled);
    if(a.channelBroadcastEnabled!==undefined)w.channelBroadcastEnabled=Boolean(a.channelBroadcastEnabled);
    if(a.stockChannelBroadcastEnabled!==undefined)w.stockChannelBroadcastEnabled=Boolean(a.stockChannelBroadcastEnabled);
    if(a.updatesChatEnabled!==undefined)w.updatesChatEnabled=Boolean(a.updatesChatEnabled);
    if(a.dmBroadcastEnabled!==undefined)w.dmBroadcastEnabled=Boolean(a.dmBroadcastEnabled);
    const applyEv=(field,allowed)=>{
      if(!a[field]||typeof a[field]!=='object')return;
      w[field]??={};
      for(const k of allowed)if(a[field][k]!==undefined)w[field][k]=Boolean(a[field][k]);
    };
    applyEv('channelEvents',['new_product','price_drop']);
    applyEv('stockEvents',['new_product','restock','sold_out','price_drop']);
    applyEv('updatesEvents',['price_drop','sold_out']);
    if(a.hideOutOfStockOnShop!==undefined)db.settings.hideOutOfStockOnShop=Boolean(a.hideOutOfStockOnShop);
    if(a.autoApplyPriceDrops!==undefined)db.settings.autoApplyPriceDrops=Boolean(a.autoApplyPriceDrops);
    store.recordAudit('admin','watcher.settings','watcher','Updated watcher & channel anti-spam rules');
  }else if(a.op==='updatePricingPolicy'){
    if(a.newProductApproval!==undefined)db.settings.newProductApproval=Boolean(a.newProductApproval);
    if(a.priceDropMode!==undefined){
      if(!['keep_profit','tier_formula'].includes(String(a.priceDropMode)))throw Error('Invalid price drop mode');
      db.settings.priceDropMode=String(a.priceDropMode);
    }
    if(a.priceDropApproval!==undefined){
      if(!['auto','queue'].includes(String(a.priceDropApproval)))throw Error('Invalid drop approval mode');
      db.settings.priceDropApproval=String(a.priceDropApproval);
    }
    store.recordAudit('admin','pricing.policy','settings','Updated approval/drop policy: '+db.settings.priceDropMode+' / '+db.settings.priceDropApproval+' / newApproval='+db.settings.newProductApproval);
  }else if(a.op==='dismissPendingProduct'){
    const hit=store.setPendingProductStatus(String(a.id||''),'dismissed');
    if(!hit)throw Error('Pending product not found');
    store.recordAudit('admin','product.pending_dismiss',hit.id,'Dismissed pending '+hit.name);
  }else if(a.op==='dismissPendingDrop'){
    const hit=store.setPendingDropStatus(String(a.id||''),'dismissed');
    if(!hit)throw Error('Pending drop not found');
    store.recordAudit('admin','price.drop_dismiss',hit.productId,'Dismissed drop '+hit.name);
  }else if(a.op==='applyPendingDrop'){
    const hit=(db.pendingPriceDrops||[]).find(x=>(x.id===a.id||x.productId===a.id)&&x.status==='pending');
    if(!hit)throw Error('Pending drop not found');
    const prod=db.products.find(x=>x.id===hit.productId);
    if(!prod)throw Error('Product not found');
    if(Number.isSafeInteger(hit.newPrice)&&hit.newPrice>0){
      prod.lastPriceCents=prod.price;
      prod.price=hit.newPrice;
      prod.lastPriceDropAt=Date.now();
    }
    if(Number.isSafeInteger(hit.newCost)&&hit.newCost>0)prod.cost=hit.newCost;
    prod.updatedAt=Date.now();
    hit.status='applied';
    store.recordAudit('admin','price.drop_apply',prod.id,prod.name+': '+fmtUsdt(hit.oldPrice)+' -> '+fmtUsdt(hit.newPrice)+' (kept profit)');
  }else if(a.op==='applyAllPendingDrops'){
    let count=0;const now=Date.now();
    for(const hit of (db.pendingPriceDrops||[])){
      if(hit.status!=='pending')continue;
      const prod=db.products.find(x=>x.id===hit.productId);
      if(!prod||prod.priceLocked)continue;
      if(Number.isSafeInteger(hit.newPrice)&&hit.newPrice>0){prod.lastPriceCents=prod.price;prod.price=hit.newPrice;prod.lastPriceDropAt=now;}
      if(Number.isSafeInteger(hit.newCost)&&hit.newCost>0)prod.cost=hit.newCost;
      prod.updatedAt=now;hit.status='applied';count++;
    }
    store.recordAudit('admin','price.drop_apply_all','products','Applied '+count+' pending price drop(s)');
  }else if(a.op==='importRephrase'){
    const targetId=String(a.id||'');
    const pend=(db.pendingProducts||[]).find(x=>x.id===targetId);
    const live=catalog().find(g=>g.id===targetId);
    const prod=db.products.find(x=>x.id===targetId);
    if(!pend&&!live&&!prod)throw Error('Product not found');
    let rawDesc=pend?.rawDesc||'';
    let bestName=pend?.name||prod?.name||live?.name||'VEXO SUB Product';
    let warrantyDays=live?.best?.warranty_days||null;
    if(live?.best){
      const src=live.best.source,rid=live.best.id;
      const arr=src==='hmk'?hmk.catalog:src==='assm'?assm.catalog:src==='ds'?ds.catalog:src==='tvr'?tvr.catalog:src==='tiger'?tiger.catalog:src==='bunny'?bunny.catalog:src==='bat'?batCatalog:[];
      const rawItem=arr.find(x=>String(x.id)===String(rid));
      if(rawItem?.description)rawDesc=String(rawItem.description);
      if(rawItem?.warranty_days)warrantyDays=rawItem.warranty_days;
    }
    if(!rawDesc&&prod?.desc)rawDesc=String(prod.desc);
    const draft=rephraseToStructuredDraft({name:bestName,description:rawDesc,warrantyDays,manual:Boolean(live?.manual??pend?.manual??prod?.delayed),wait:Boolean(live?.wait),input:Boolean(live?.input)});
    return {ok:true,draft};
  }else if(a.op==='toggleHideOutOfStock'){
    db.settings.hideOutOfStockOnShop=!(db.settings.hideOutOfStockOnShop!==false);
    store.recordAudit('admin','shop.hide_oos','settings',(db.settings.hideOutOfStockOnShop?'Hid':'Shown')+' out-of-stock items on /shop');
  }else throw Error('Invalid change');
  save();
}

function walletAdjustmentView(delta,balance,lang){
  const l=ui.translate(lang),amount=n=>ui.isoLtr(fmtUsdt(n),lang);
  const doc=ui.createDoc(lang==='ar');
  doc.title('wallet',delta>0?l('Wallet credited','Portefeuille crédité','تمت إضافة رصيد'):l('Wallet debited','Portefeuille débité','تم خصم رصيد'));
  doc.nl(2).block(b=>{
    b.kv('balance',delta>0?l('Added','Montant ajouté','المبلغ المضاف'):l('Deducted','Montant débité','المبلغ المخصوم'),amount(Math.abs(delta)));
    b.nl().kv('wallet',l('New balance','Nouveau solde','الرصيد الجديد'),amount(balance));
  });
  return doc.build([[{key:'wallet',label:l('Open wallet','Voir mon portefeuille','فتح المحفظة'),data:'wallet',style:'primary'}]]);
}

// Only send to the Telegram account that owns the adjusted wallet.
function receiptChatId(c){
  if(!env.TELEGRAM_BOT_TOKEN||!c||c.blockedBot||c.blocked)return '';
  const chat=c.telegramChatId;
  if(!/^[1-9]\d{4,15}$/.test(chat))return '';
  // Admin checkouts are previews, but their wallet still has a private Telegram owner.
  if(c.id==='admin')return chat===primaryAdminId()?chat:'';
  return c.id==='tg:'+chat&&isPublicCustomer(c.id)&&chat!==primaryAdminId()?chat:'';
}
async function notifyAdjustment(entry){
  const c=db.customers[entry.owner];
  const chatId=receiptChatId(c);
  if(!chatId||c.id!==entry.owner)return 'unavailable';
  const view=walletAdjustmentView(entry.amountCents,c.balanceCents,c.lang||db.settings.defaultLang);
  const sent=await watcher.sendView(chatId,view);
  return sent?.ok?'sent':'failed';
}

function sendOpsEvent(view,kind,summary){
  const dest=getUpdatesChatId();
  if(!dest||!db.settings.watcher?.updatesChatEnabled||!env.TELEGRAM_BOT_TOKEN)return;
  watcher.sendView(dest,view).then(r=>{
    if(r?.ok){store.recordNotification('updates',kind,summary,1);save()}
  }).catch(()=>{});
}
function deliver(o,by='system',note='Simulated demo delivery'){
  if(!['Pending','Review'].includes(o.state))return;
  o.code='DEMO-'+o.id.replaceAll('-','').toUpperCase();
  o.state='Delivered';
  o.deliveredAt=Date.now();
  delete o.due;
  store.addOrderEvent(o,'Delivered',by,note);
  store.recordStat('ordersDelivered',1,o.deliveredAt);
  store.recordStat('revenueCents',o.price||0,o.deliveredAt);
  if(Number.isSafeInteger(o.route?.cost)&&o.price>o.route.cost){
    store.recordStat('profitCents',o.price-o.route.cost,o.deliveredAt);
  }
  if(o.owner==='admin'||/^tg:[1-9]\d{4,15}$/.test(o.owner)){
    o.notify=true;
    sendOpsEvent(buildOrderCompletedView({id:o.id,name:o.name,quantity:1,price:o.price},{lang:'en'}),'order_completed',o.name);
  }
}
function settle(now=Date.now()){
  const ready=db.orders.filter(o=>o.state==='Pending'&&o.due<=now);
  for(const o of ready)deliver(o,'timer','Delayed demo delivery completed');
  if(ready.length){
    save();
    if(polling&&env.TELEGRAM_BOT_TOKEN)notifyAdmin().catch(()=>{});
  }
}
function checkout(owner,key,p,price,review=false,verified){
  if(store.isBlocked(owner))return null;
  const existing=db.orders.find(o=>o.id===key);
  if(existing)return existing.owner===owner&&existing.product===p?.id&&existing.price===price?existing:null;
  const liveGroup=p?.routed?(verified||catalog().find(g=>g.id===p.id)):null;
  if(!available(p,liveGroup)||db.paused||price!==p.price)return null;
  const now=Date.now();
  const displayName=clean(p.customName||p.name)||'VEXO SUB Product';
  const order={
    owner,id:key,name:displayName,at:now,price,product:p.id,
    state:review===true?'Review':'Pending',
    note:'',events:[{at:now,state:review===true?'Review':'Pending',by:owner,note:'Checkout initiated (simulated)'}]
  };
  if(p.routed&&liveGroup?.best){
    order.route={source:liveGroup.best.source,id:liveGroup.best.id,cost:liveGroup.best.cost};
  }
  if(order.state==='Pending'){
    if(review==='delay'||(p.routed?liveGroup?.best?.may_wait||p.delayed&&p.desc.startsWith('Manual'):p.delayed)){
      order.due=now+8000;
    }else{
      deliver(order,'system','Instant simulated delivery');
      delete order.notify;
    }
  }
  db.orders.push(order);
  store.recordStat('ordersCreated',1,now);
  save();return order;
}

function screen(owner,cmd,review=false,verified){
  settle();
  db.storeLanguage??={};
  const visitor=visitors.get(owner);
  const touched=store.touchCustomer(owner,visitor);
  if(/^lang:(ar|en|fr)$/.test(cmd)&&isSafeKey(owner)){
    db.storeLanguage[owner]=cmd.slice(5);
    if(safeOwn(db.customers,owner))db.customers[owner].lang=db.storeLanguage[owner];
    save();
  }else if(touched?.changed){
    save();
  }
  const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
  const ltr=s=>ui.isoLtr(s,lang);
  const soon=l('Coming soon','Bientôt');
  const outOfStock=l('Out of stock','Rupture de stock');
  const rows=db.orders.filter(o=>o.owner===owner);
  const spent=rows.filter(o=>o.state==='Delivered').reduce((a,o)=>a+o.price,0);
  const btn=(key,label,data,style)=>({key,label,data,style});
  const home=[btn('home',l('Home','Accueil'),'home','danger')];
  const shop=[btn('shop',l('All brands','Toutes les marques'),'shop','primary')];
  const page=(title,body,buttons)=>({text:title+'\n\n'+body,buttons,rtl:lang==='ar',entities:[{type:'bold',offset:0,length:title.length}]});
  const [route,id,amount,key,filter]=String(cmd||'home').split(':');
  const support=db.settings.supportHandle||env.SUPPORT_HANDLE||'';
  const blocked=store.isBlocked(owner);
  const p=db.products.find(x=>x.id===id);
  const balCents=store.walletBalance(owner);
  const bEnabled=topupsEnabled();
  const bStatus=binance.status();
  const byEnabled=bybitTopupsEnabled();
  const byStatus=bybit.status();
  const bRip=baridiRip();
  const notifEnabled=safeOwn(db.customers,owner)?db.customers[owner]?.notifications!==false:true;
  const menu=ui.menu({route,id,user:visitor,lang,l,btn,home,page,rows,spent,balanceCents:balCents,topupsEnabled:bEnabled,binanceMethods:bStatus.methodsReady,bybitEnabled:byEnabled,bybitMethods:byStatus.methodsReady,baridiReady:Boolean(bRip),withdrawalsEnabled:withdrawalsEnabled(),paused:db.paused,support,maintenanceNote:db.settings.maintenanceNote,blocked,notifEnabled});
  if(menu)return menu;
  const rtl=lang==='ar';
  const doc=()=>ui.createDoc(rtl);
  if(blocked){
    const d=doc();
    d.title('alert',l('Access restricted','Accès restreint'));
    d.nl(2).block(b=>b.icon('info').add(support?ltr(support):l('Contact support for assistance.','Contacte l’assistance pour obtenir de l’aide.')));
    return d.build([]);
  }
  if(route==='notif'){
    if(id==='toggle'){
      store.setCustomerNotifications(owner,!notifEnabled);
      save();
      return screen(owner,'settings');
    }
    if(id==='off'){
      store.setCustomerNotifications(owner,false);
      save();
      const d=doc();
      d.title('bell_off',l('Alerts muted','Alertes désactivées','تم إيقاف إشعارات الخاص'));
      d.nl(2).block(b=>{
        b.icon('info').add(l(
          'You will no longer receive private restock or price-drop alerts. You can turn them back on anytime in Settings.',
          'Tu ne recevras plus d’alertes privées de réassort ou de baisse de prix. Tu peux les réactiver dans Paramètres.',
          'لن تصلك إشعارات التجديد أو تخفيض الأسعار على الخاص بعد الآن. يمكنك إعادة تفعيلها في أي وقت من الإعدادات.'
        ));
      });
      return d.build([
        [btn('bell',l('Turn Alerts Back ON','Réactiver les alertes','إعادة تفعيل الإشعارات'),'notif:toggle','success')],
        [btn('settings',l('Settings','Paramètres','الإعدادات'),'settings','primary')],
        home
      ]);
    }
  }

  if(route==='topup'&&id==='baridimob'&&bRip){
    const hasHandle=/^@[a-z0-9_]{3,32}$/i.test(support);
    const d=doc();
    d.title(
      'baridi',
      l('BaridiMob · DZD Top-Up','BaridiMob · Recharge DZD','الشحن عبر BaridiMob (DZD)'),
      l('Local Algerian Dinar transfer verified directly by VEXO SUB support.','Virement en dinars vérifié directement par le support VEXO SUB.','تحويل مباشر بالدينار الجزائري عبر فريق VEXO SUB.')
    );
    d.nl(2).block(b=>{
      b.icon('deposit').bold(l('BaridiMob RIP (tap to copy):','RIP BaridiMob (cliquer pour copier) :','رقم الـ RIP (اضغط للنسخ):'));
      b.nl().code(bRip);
      b.nl().kv('bank',l('Service','Service','الخدمة'),'Algérie Poste · BaridiMob',false);
    });
    d.nl(2).block(b=>{
      b.icon('guide').bold(l('How to complete your top-up','Étapes pour recharger','طريقة الشحن في 3 خطوات'));
      b.nl().add(rtl?'\u200F':'').bold('1. ').add(l('Copy the RIP above or message support with your desired amount in DZD.','Copie le RIP ci-dessus ou envoie ton montant en DZD au support.','انسخ رقم الـ RIP أو أرسل المبلغ المطلوب للدعم.'));
      b.nl().add(rtl?'\u200F':'').bold('2. ').add(l('Transfer via BaridiMob and save your receipt screenshot.','Effectue le virement BaridiMob et garde la capture du reçu.','حوّل المبلغ من تطبيق BaridiMob واحفظ صورة الإيصال.'));
      b.nl().add(rtl?'\u200F':'').bold('3. ').add(l('Send the receipt + your Telegram ID to credit your USDT balance.','Envoie le reçu + ton ID Telegram pour créditer ton solde.','أرسل الإيصال مع معرّف حسابك ليُضاف الرصيد إلى محفظتك.'));
    });
    if(support){
      d.nl(2).icon('shield').italic(l('Top-ups are handled exclusively via ','Recharges gérées uniquement par ','تتم مراجعة الشحن حصريًا عبر '));
      if(hasHandle){
        if(rtl)d.add('\u2066');
        d.link(support,'https://t.me/'+support.slice(1));
        if(rtl)d.add('\u2069');
      }else d.bold(ltr(support));
    }
    const supportBtn=hasHandle
      ?{key:'help',label:l('Message Support','Contacter le support','أرسل المبلغ للدعم'),url:'https://t.me/'+support.slice(1),style:'success'}
      :btn('help',l('Guide & Support','Guide & Aide','الدليل والدعم'),'help','success');
    return d.build([
      [{key:'baridi',label:l('Copy RIP','Copier le RIP','نسخ رقم RIP'),copyText:bRip,style:'success'}],
      [btn('receipt',l('Submit transfer ref','Envoyer la réf. DZD','إرسال رقم التحويل'),'baridisubmit:start','primary')],
      [supportBtn],
      [btn('confetti',l('Have a Code','J’ai un code','عندي كود شحن'),'redeem:start','primary'),btn('back',l('Back','Retour','رجوع'),'wallet','danger')],
      home
    ]);
  }
  if(route==='baridisubmit'){
    const d=doc();
    d.title('baridi',l('Submit BaridiMob transfer','Soumettre un virement BaridiMob','إرسال تأكيد تحويل BaridiMob'));
    d.nl(2).block(b=>{
      b.icon('info').bold(l('Send amount (DZD) and receipt reference','Envoie montant (DZD) et référence','أرسل المبلغ بالدينار ورقم الإيصال'));
      b.nl().add(l('Example: ','Exemple : ','مثال: ')).code('2500 98451234');
      b.nl().icon('clock').add(l('Reviewed manually — USDT is credited once confirmed.','Vérifié manuellement — crédit USDT dès confirmation.','تُراجع يدويًا ويُضاف رصيد USDT فور التأكيد.'));
    });
    return d.build([[btn('back',l('Back','Retour','رجوع'),'topup:baridimob','primary')],home],{baridiPrompt:true});
  }
  if(route==='terms'){
    const d=doc();
    d.title('shield',l('Terms & Refund Policy','Conditions & Remboursements','الشروط وسياسة الاسترداد'));
    d.nl(2).block(b=>{
      b.icon('verified').bold(l('1. Digital Goods & Warranty','1. Produits numériques & Garantie','1. المنتجات الرقمية والضمان'));
      b.nl().add(l('Every listing displays its warranty and delivery type before checkout. Valid warranty replacements are handled through support.','Chaque produit affiche sa garantie avant commande. Les remplacements passent par le support.','كل منتج يوضح مدة الضمان ونوع التسليم قبل الطلب.'));
      b.nl().nl().icon('coin').bold(l('2. Deposits & Networks','2. Dépôts & Réseaux','2. الإيداعات والشبكات'));
      b.nl().add(l('Always verify the exact blockchain network (TRC20 / BEP20 / Aptos). Transfers sent on a wrong network cannot be credited or refunded automatically.','Vérifie toujours le réseau exact. Un mauvais réseau ne peut pas être crédité automatiquement.','تحقق دائمًا من الشبكة بدقة. التحويلات على شبكة خاطئة لا تُعتمد تلقائيًا.'));
      b.nl().nl().icon('withdraw').bold(l('3. Withdrawals & Fees','3. Retraits & Frais','3. السحب والرسوم'));
      b.nl().add(l('Minimum withdrawal is $1.00 USDT. Internal Binance Pay / Bybit transfers are 0% fee; on-chain network fees are paid by the receiver.','Retrait minimum : 1.00 $ USDT. Interne Binance/Bybit : 0 % ; frais réseau à la charge du destinataire.','الحد الأدنى للسحب 1.00 USDT. التحويل الداخلي مجاني 0% ورسوم الشبكات على المستلم.'));
      b.nl().nl().icon('alert').bold(l('4. Abuse & Security','4. Abus & Sécurité','4. الأمان وسوء الاستخدام'));
      b.nl().add(l('Fraudulent claims, chargebacks, or bot abuse result in account suspension.','Les fraudes ou abus entraînent une suspension.','أي محاولة احتيال أو إساءة استخدام تؤدي إلى إيقاف الحساب.'));
    });
    return d.build([[btn('help',l('Guide & Support','Guide & Aide','الدليل والدعم'),'help','primary')],home]);
  }

  if(route==='redeem'){
    const d=doc();
    d.title('confetti',l('Redeem code','Code cadeau','استرداد كود شحن'),l('Enter your VEXO SUB code to credit your wallet balance instantly.','Entre ton code VEXO SUB pour créditer ton solde instantanément.','أدخل كود VEXO SUB لإضافة الرصيد إلى محفظتك فورًا.'));
    d.nl(2).block(b=>{
      b.icon('info').bold(l('Send your code in the next message','Envoie ton code dans le prochain message','أرسل كود الشحن في رسالتك القادمة'));
      b.nl().icon('shield').add(l('Each code is validated once per account. Format example: VEXO-AB12-CD34','Chaque code est utilisable une fois par compte. Exemple : VEXO-AB12-CD34','يُستخدم كل كود مرة واحدة لكل حساب. مثال: VEXO-AB12-CD34'));
    });
    return d.build([[btn('back',l('Back','Retour','رجوع'),'wallet','primary')],home],{redeemPrompt:true});
  }

  if(['withdraw','wd','wdlink','wdonce','wdclear','wdamt','wdhistory'].includes(route)){
    if(!withdrawalsEnabled())return screen(owner,'soon:withdraw');
    const cust=safeOwn(db.customers,owner)?db.customers[owner]:null;
    const linkedMap=cust?.payoutMethods&&typeof cust.payoutMethods==='object'?cust.payoutMethods:{};
    const minCents=Number.isSafeInteger(db.settings.minWithdrawCents)?db.settings.minWithdrawCents:100;
    const backWithdraw=[btn('back',l('Back','Retour','رجوع'),'withdraw','primary')];
    if(route==='wdhistory'){
      const mine=(db.withdrawals||[]).filter(w=>w.owner===owner).slice().reverse().slice(0,10);
      const d=doc();
      d.title('receipt',l('Withdrawal history','Historique des retraits','سجل السحوبات'));
      if(!mine.length){
        d.nl(2).block(b=>b.icon('info').add(l('No withdrawal requests yet.','Aucune demande de retrait pour le moment.','لا توجد طلبات سحب حتى الآن.')));
      }else{
        d.nl(2).block(b=>{
          mine.forEach((w,idx)=>{
            if(idx>0)b.nl().nl();
            const stIcon=w.status==='Paid'?'check':w.status==='Rejected'?'alert':'clock';
            const stLabel=w.status==='Paid'?l('Paid','Payé','مدفوع'):w.status==='Rejected'?l('Rejected & Refunded','Refusé et remboursé','مرفوض ومسترد'):l('Pending','En attente','قيد المراجعة');
            b.icon(stIcon).bold(stLabel).add(' · ').code(w.id);
            b.nl().add(payoutMetaLabel(w.method,l)+' · '+ltr('\u200E'+fmtUsdt(w.amountCents)+'\u200E'));
            if(w.txRef)b.nl().add(l('Ref: ','Réf : ','المرجع: ')).code(w.txRef);
          });
        });
      }
      return d.build([backWithdraw,home]);
    }
    if(route==='withdraw'){
      const d=doc();
      d.title(
        'withdraw',
        l('Withdraw assets','Retirer des actifs','سحب أموالي'),
        l('Manual USDT payouts processed by VEXO SUB. Save an ID/address optionally — change or skip anytime.','Retraits USDT manuels traités par VEXO SUB. Enregistre une adresse (optionnel) — modifiable à tout moment.','سحب يدوي بعملة USDT عبر فريق VEXO SUB. يمكنك حفظ معرّفك وتغييره في أي وقت أو السحب دون حفظ.')
      );
      d.nl(2).block(b=>{
        b.kv('balance',l('Available Balance','Solde disponible','الرصيد المتاح'),ltr('\u200E'+fmtUsdt(balCents)+'\u200E'));
        b.nl().kv('coin',l('Minimum Withdrawal','Retrait minimum','الحد الأدنى للسحب'),ltr('\u200E'+fmtUsdt(minCents)+'\u200E'),false);
        b.nl().icon('shield').add(l(
          'Internal Binance Pay / Bybit: 0% fee · On-chain BEP20 / Aptos / TRC20: network fee paid by receiver.',
          'Binance Pay / Bybit interne : 0 % · BEP20 / Aptos / TRC20 : frais réseau à la charge du destinataire.',
          'التحويل الداخلي Binance Pay / Bybit: رسوم 0% · الشبكات BEP20 / Aptos / TRC20: رسوم الشبكة على المستلم.'
        ));
      });
      d.nl(2).icon('info').add(l('Select a payout method:','Choisis une méthode de retrait :','اختر طريقة السحب:'));
      const savedTag=l('Saved','Enregistré','محفوظ');
      const mRows=PAYOUT_ORDER.map(m=>{
        const meta=PAYOUT_META[m];
        const isSaved=Boolean(safeOwn(linkedMap,m)&&linkedMap[m]);
        const feeTag=meta.internal?'0%':l('fee on you','frais réseau','الرسوم عليك');
        const txt=payoutMetaLabel(m,l)+' · '+(isSaved?savedTag:feeTag);
        return [btn(meta.icon,txt,'wd:'+m,isSaved?'success':'primary')];
      });
      return d.build([...mRows,[btn('receipt',l('Withdrawal history','Historique','سجل السحوبات'),'wdhistory','primary')],home]);
    }
    if(!PAYOUT_METHODS.has(id))return screen(owner,'withdraw');
    const meta=PAYOUT_META[id];
    const existing=safeOwn(linkedMap,id)?linkedMap[id]:'';
    if(route==='wdclear'){
      if(safeOwn(db.customers,owner)&&db.customers[owner]?.payoutMethods){
        store.clearPayoutMethod({owner,method:id,actor:owner});
      }
      const d=doc();
      d.title('check',l('Saved destination removed','Destination supprimée','تم حذف العنوان المحفوظ'));
      d.nl(2).block(b=>b.icon('info').add(l(
        'You can save a new one anytime, or withdraw once without saving.',
        'Tu peux en enregistrer une nouvelle à tout moment, ou retirer sans enregistrer.',
        'يمكنك حفظ معرّف جديد في أي وقت أو السحب مباشرة دون حفظ.'
      )));
      return d.build([[btn(meta.icon,l('Continue','Continuer','متابعة'),'wd:'+id,'primary')],backWithdraw,home]);
    }
    if(route==='wdlink'){
      const d=doc();
      d.title(meta.icon,(existing?l('Change ','Modifier ','تغيير '):l('Save ','Enregistrer ','حفظ '))+payoutMetaLabel(id,l),payoutFeeLine(id,l));
      d.nl(2).block(b=>{
        b.icon('info').bold(l('Optional saved destination (editable anytime)','Destination enregistrée (modifiable à tout moment)','حفظ اختياري (يمكنك تغييره أو حذفه في أي وقت)'));
        if(existing)b.nl().add(l('Current: ','Actuelle : ','الحالي: ')).code(existing);
        b.nl().kv('identity',l('Required format','Format requis','الصيغة المطلوبة'),ltr(meta.fmt),false);
      });
      d.nl(2).icon('info').bold(l('Paste your '+meta.short+' destination in your next message.','Envoie ton adresse '+meta.short+' dans ton prochain message.','أرسل '+payoutMetaLabel(id,l)+' في رسالتك القادمة.'));
      return d.build([[btn('back',l('Back','Retour','رجوع'),'wd:'+id,'primary')],home],{withdrawPrompt:{mode:'link',method:id}});
    }
    if(route==='wdonce'){
      const d=doc();
      d.title(meta.icon,l('One-time withdrawal','Retrait sans enregistrer','سحب مباشر بدون حفظ'),payoutMetaLabel(id,l));
      d.nl(2).block(b=>{
        b.icon('info').add(l('Enter the destination for this withdrawal only — it will not be saved.','Entre la destination pour ce retrait uniquement — non enregistrée.','أدخل وجهة هذا السحب فقط — لن يتم حفظها في حسابك.'));
        b.nl().kv('identity',l('Required format','Format requis','الصيغة المطلوبة'),ltr(meta.fmt),false);
      });
      d.nl(2).icon('info').bold(l('Paste your '+meta.short+' destination in your next message.','Envoie ton adresse '+meta.short+' dans ton prochain message.','أرسل '+payoutMetaLabel(id,l)+' في رسالتك القادمة.'));
      return d.build([[btn('back',l('Back','Retour','رجوع'),'wd:'+id,'primary')],home],{withdrawPrompt:{mode:'once',method:id}});
    }
    if(route==='wdamt'){
      if(!existing)return screen(owner,'wdonce:'+id);
      const d=doc();
      d.title(meta.icon,l('Request withdrawal','Demander un retrait','طلب سحب جديد'),payoutMetaLabel(id,l));
      d.nl(2).block(b=>{
        b.kv('balance',l('Available','Disponible','المتاح'),ltr('\u200E'+fmtUsdt(balCents)+'\u200E'));
        b.nl().kv('coin',l('Minimum','Minimum','الحد الأدنى'),ltr('\u200E'+fmtUsdt(minCents)+'\u200E'),false);
        b.nl().kv('shield',l('Fee','Frais','الرسوم'),payoutFeeLine(id,l),false);
        b.nl().icon('identity').bold(l('Destination: ','Destination : ','الوجهة: ')).code(existing);
      });
      d.nl(2).icon('info').bold(l('Send the USDT amount to withdraw (example: 5.00).','Envoie le montant en USDT à retirer (exemple : 5.00).','أرسل مبلغ السحب بعملة USDT (مثال: 5.00).'));
      return d.build([[btn('back',l('Back','Retour','رجوع'),'wd:'+id,'primary')],home],{withdrawPrompt:{mode:'amount',method:id}});
    }
    const d=doc();
    d.title(meta.icon,payoutMetaLabel(id,l),payoutFeeLine(id,l));
    if(existing){
      d.nl(2).block(b=>{
        b.icon('check').bold(l('Saved destination (editable anytime)','Destination enregistrée (modifiable)','وجهة محفوظة (يمكنك تغييرها في أي وقت)'));
        b.nl().code(existing);
        b.nl().kv('balance',l('Available Balance','Solde disponible','الرصيد المتاح'),ltr('\u200E'+fmtUsdt(balCents)+'\u200E'));
        b.nl().kv('coin',l('Minimum','Minimum','الحد الأدنى'),ltr('\u200E'+fmtUsdt(minCents)+'\u200E'),false);
      });
      return d.build([
        [btn('withdraw',l('Request withdrawal','Demander un retrait','طلب سحب الآن'),'wdamt:'+id,'success')],
        [btn('identity',l('Change saved','Modifier','تغيير المحفوظ'),'wdlink:'+id,'primary'),btn('alert',l('Remove','Supprimer','حذف'),'wdclear:'+id,'danger')],
        [btn('withdraw',l('Use another once','Autre adresse (1x)','سحب لعنوان آخر دون حفظ'),'wdonce:'+id,'primary')],
        backWithdraw,
        home
      ]);
    }
    d.nl(2).block(b=>{
      b.icon('info').bold(l('No saved destination (optional)','Aucune destination enregistrée (optionnel)','لا يوجد معرّف محفوظ (اختياري)'));
      b.nl().add(l(
        'Withdraw directly without saving, or save your ID/address for faster requests and edit it anytime.',
        'Retire directement sans enregistrer, ou enregistre ton adresse (modifiable à tout moment).',
        'يمكنك السحب مباشرة بدون حفظ، أو حفظ المعرّف/العنوان لتسريع الطلبات وتغييره متى شئت.'
      ));
      b.nl().kv('balance',l('Available Balance','Solde disponible','الرصيد المتاح'),ltr('\u200E'+fmtUsdt(balCents)+'\u200E'));
      b.nl().kv('coin',l('Minimum','Minimum','الحد الأدنى'),ltr('\u200E'+fmtUsdt(minCents)+'\u200E'),false);
      b.nl().kv('identity',l('Format','Format','الصيغة'),ltr(meta.fmt),false);
    });
    return d.build([
      [btn('withdraw',l('Withdraw without saving','Retirer sans enregistrer','سحب بدون حفظ'),'wdonce:'+id,'success')],
      [btn('identity',l('Save ID / Address','Enregistrer','حفظ المعرّف / العنوان'),'wdlink:'+id,'primary')],
      backWithdraw,
      home
    ]);
  }

  if(route==='topup'&&id==='bybit'&&byEnabled){
    const byCfg=bybit.receivingConfig();
    if(byCfg.uid){
      const d=doc();
      d.title(
        'bybit',
        'Bybit · Internal Transfer (USDT)',
        l('Zero-fee internal UID transfer with automatic read-only verification.','Transfert interne par UID sans frais (0 %).','تحويل داخلي مجاني عبر UID مع تحقق تلقائي.')
      );
      d.nl(2).block(b=>{
        b.icon('deposit').bold(l('Bybit UID (tap to copy):','UID Bybit (cliquer pour copier) :','معرّف Bybit UID (اضغط للنسخ):'));
        b.nl().code(byCfg.uid);
        b.nl().kv('coin',l('Method','Méthode','الطريقة'),'Internal Transfer · USDT · '+l('Min. ','Min. ','الحد الأدنى ')+ltr('\u200E$0.10 USDT\u200E'),false);
      });
      d.nl(2).block(b=>{
        b.icon('guide').bold(l('How to top up in 4 steps','Comment recharger en 4 étapes','خطوات الشحن في 4 خطوات'));
        b.nl().add(rtl?'\u200F':'').bold('1. ').add(l('Open Bybit → Assets → Withdraw → Internal Transfer.','Ouvre Bybit → Actifs → Retrait → Transfert interne.','افتح تطبيق Bybit ثم سحب (Withdraw) ← تحويل داخلي (Internal Transfer).'));
        b.nl().add(rtl?'\u200F':'').bold('2. ').add(l('Choose USDT, select UID, and paste the UID above.','Choisis USDT, sélectionne UID et colle l’UID ci-dessus.','اختر عملة USDT وحدد UID والصق الرقم أعلاه.'));
        b.nl().add(rtl?'\u200F':'').bold('3. ').add(l('Send your amount and copy the internal Transfer / Tx ID.','Envoie le montant puis copie le Transfer / Tx ID.','أرسل المبلغ وانسخ رقم العملية (Transfer / Tx ID).'));
        b.nl().add(rtl?'\u200F':'').bold('4. ').add(l('Tap Verify transfer below and send that ID.','Clique sur Vérifier ci-dessous et envoie cet ID.','اضغط «تأكيد التحويل» بالأسفل وأرسل رقم العملية.'));
      });
      return d.build([
        [{key:'bybit',label:l('Copy Bybit UID','Copier l’UID Bybit','نسخ Bybit UID'),copyText:byCfg.uid,style:'success'}],
        [btn('check',l('Verify transfer','Vérifier le transfert','تأكيد التحويل'),'verify:bybit','success')],
        [btn('back',l('Back','Retour'),'wallet','primary')],
        home
      ]);
    }
  }
  if(route==='topup'&&bEnabled){
    const cfg=binance.receivingConfig();
    const backWallet=[btn('back',l('Back','Retour'),'wallet','primary')];
    if(id==='binance_pay'&&cfg.payId){
      const d=doc();
      d.title(
        'binance',
        'Binance Pay · USDT',
        l('Zero-fee instant transfer with automatic balance credit.','Transfert sans frais (0 %) avec crédit automatique.','تحويل مباشر بدون رسوم (0%) وإضافة فورية للرصيد.')
      );
      d.nl(2).block(b=>{
        b.icon('deposit').bold(l('Binance Pay ID (tap to copy):','Identifiant Binance Pay (cliquer pour copier) :','معرّف Binance Pay (اضغط للنسخ):'));
        b.nl().code(cfg.payId);
        b.nl().kv('coin',l('Currency','Devise','العملة'),'USDT · '+l('Min. ','Min. ','الحد الأدنى ')+ltr('\u200E$0.10 USDT\u200E'),false);
      });
      d.nl(2).block(b=>{
        b.icon('guide').bold(l('How to top up in 4 steps','Comment recharger en 4 étapes','خطوات الشحن في 4 خطوات'));
        b.nl().add(rtl?'\u200F':'').bold('1. ').add(l('Open Binance and go to Pay → Send.','Ouvre Binance puis va dans Pay → Envoyer.','افتح تطبيق Binance وانتقل إلى Pay ثم إرسال (Send).'));
        b.nl().add(rtl?'\u200F':'').bold('2. ').add(l('Paste the Pay ID above and select USDT.','Colle l’identifiant ci-dessus et choisis USDT.','الصق معرّف الدفع أعلاه واختر عملة USDT.'));
        b.nl().add(rtl?'\u200F':'').bold('3. ').add(l('Send your amount and copy the Order ID from the receipt.','Envoie le montant puis copie l’Order ID du reçu.','أرسل المبلغ المطلوب ثم انسخ رقم الطلب (Order ID) من الإيصال.'));
        b.nl().add(rtl?'\u200F':'').bold('4. ').add(l('Tap Verify payment below and paste your Order ID.','Clique sur Vérifier le paiement ci-dessous et colle ton Order ID.','اضغط «تأكيد الدفع» بالأسفل وأرسل رقم الطلب لإضافة الرصيد فورًا.'));
      });
      return d.build([
        [{key:'binance',label:l('Copy Pay ID','Copier le Pay ID','نسخ Pay ID'),copyText:cfg.payId,style:'success'}],
        [btn('check',l('Verify payment','Vérifier le paiement'),'verify:binance_pay','success')],
        backWallet,
        home
      ]);
    }
    if(id==='usdt'){
      const netBtns=[];
      if(cfg.usdt_trc20)netBtns.push([btn('trc20','USDT · TRC20 (Tron)','topup:usdt_trc20','primary')]);
      if(cfg.usdt_bep20)netBtns.push([btn('bep20','USDT · BEP20 (BSC)','topup:usdt_bep20','primary')]);
      if(cfg.usdt_aptos)netBtns.push([btn('aptos','USDT · Aptos (APT)','topup:usdt_aptos','primary')]);
      if(!netBtns.length)return screen(owner,'soon:coin');
      const d=doc();
      d.title(
        'coin',
        l('USDT Network Deposit','Dépôt USDT par réseau','شحن USDT عبر الشبكات'),
        l('Select the exact blockchain network you will send from.','Sélectionne exactement le réseau blockchain d’envoi.','اختر الشبكة التي ستقوم بالإرسال عبرها بدقة.')
      );
      d.nl(2).block(b=>{
        if(cfg.usdt_trc20)b.icon('trc20').bold('TRC20 (Tron): ').add(l('Widely supported, fast confirmation.','Très répandu, confirmation rapide.','شبكة شائعة وسريعة التأكيد.')).nl();
        if(cfg.usdt_bep20)b.icon('bep20').bold('BEP20 (BSC): ').add(l('Low network fees and quick settlement.','Frais réseau réduits et rapide.','رسوم منخفضة وسرعة عالية.')).nl();
        if(cfg.usdt_aptos)b.icon('aptos').bold('Aptos (APT): ').add(l('Ultra-fast confirmation with minimal fees.','Ultra-rapide avec frais minimes.','تأكيد فائق السرعة برسوم رمزية.')).nl();
        b.icon('alert').bold(l('Important: ','Important : ','تنبيه مهم: ')).add(l('Sending on a mismatched network cannot be credited automatically.','Un mauvais réseau ne peut pas être crédité automatiquement.','الإرسال عبر شبكة مختلفة لا يمكن اعتماده تلقائيًا.'));
      });
      d.nl(2).icon('info').add(l('Choose USDT network','Choisis le réseau USDT')+' ↓');
      return d.build([...netBtns,backWallet,home]);
    }
    if(Object.hasOwn(NETWORK_MAP,id)&&cfg[id]){
      const meta=NETWORK_MAP[id];
      const addr=cfg[id];
      const netName=meta.label.replace('USDT ','');
      const netIcon=id==='usdt_trc20'?'trc20':id==='usdt_bep20'?'bep20':'aptos';
      const d=doc();
      d.title(
        netIcon,
        meta.label,
        l('On-chain USDT deposit verified automatically via TxID.','Dépôt USDT vérifié automatiquement par TxID.','إيداع USDT على الشبكة مع تحقق تلقائي عبر TxID.')
      );
      d.nl(2).block(b=>{
        b.icon('deposit').bold(l('Deposit address (tap to copy):','Adresse de dépôt (cliquer pour copier) :','عنوان الإيداع (اضغط للنسخ):'));
        b.nl().code(addr);
        b.nl().kv('coin',l('Network & Asset','Réseau & Actif','الشبكة والعملة'),'USDT · '+netName+' · '+l('Min. ','Min. ','الحد الأدنى ')+ltr('\u200E$0.10 USDT\u200E'),false);
      });
      d.nl(2).block(b=>{
        b.icon('guide').bold(l('Deposit instructions','Instructions de dépôt','خطوات الإيداع والتحقق'));
        b.nl().add(rtl?'\u200F':'').bold('1. ').add(l('Copy the address above and send ONLY USDT via '+netName+'.','Copie l’adresse et envoie UNIQUEMENT des USDT sur '+netName+'.','انسخ العنوان أعلاه وأرسل عملة USDT فقط عبر شبكة '+netName+'.'));
        b.nl().add(rtl?'\u200F':'').bold('2. ').add(l('Wait for network confirmation, then copy your Transaction Hash (TxID).','Attends la confirmation puis copie ton hash de transaction (TxID).','انتظر اكتمال التأكيد على الشبكة ثم انسخ معرّف المعاملة (TxID).'));
        b.nl().add(rtl?'\u200F':'').bold('3. ').add(l('Tap Verify deposit below and send the TxID to credit your wallet.','Clique sur Vérifier le dépôt ci-dessous et envoie le TxID.','اضغط «تأكيد الإيداع» بالأسفل وأرسل TxID لإضافة الرصيد فورًا.'));
        b.nl().icon('alert').bold(l('Warning: ','Attention : ','تحذير: ')).add(l('Wrong network transfers cannot be credited automatically.','Les transferts sur un mauvais réseau ne peuvent pas être crédités automatiquement.','التحويل عبر شبكة خاطئة لا يمكن اعتماده تلقائيًا.'));
      });
      return d.build([
        [{key:netIcon,label:l('Copy Address','Copier l’adresse','نسخ العنوان'),copyText:addr,style:'success'}],
        [btn('check',l('Verify deposit','Vérifier le dépôt'),'verify:'+id,'success')],
        [btn('back',l('Back','Retour'),'topup:usdt','primary')],
        home
      ]);
    }
    return screen(owner,'wallet');
  }
  if(route==='verify'&&((id==='bybit'&&byEnabled)||(id!=='bybit'&&bEnabled&&['binance_pay','usdt_trc20','usdt_bep20','usdt_aptos'].includes(id)))){
    const isPay=id==='binance_pay';
    const isBybit=id==='bybit';
    const invRes=store.createTopupIntent({owner,method:id});
    const inv=invRes?.ok?invRes.intent:null;
    const title=isPay?l('Verify payment','Vérifier le paiement'):isBybit?l('Verify transfer','Vérifier le transfert','تأكيد التحويل'):l('Verify deposit','Vérifier le dépôt');
    const d=doc();
    d.title('check',title,isBybit?l('Automatic read-only verification against Bybit.','Vérification automatique Bybit en lecture seule.','تحقق تلقائي وآمن للتحويل الداخلي.'):l('Automatic read-only verification against Binance.','Vérification automatique en lecture seule.','تحقق تلقائي وآمن للعملية.'));
    d.nl(2).block(b=>{
      if(inv)b.icon('receipt').bold(l('Invoice: ','Facture : ','الفاتورة: ')).code(inv.id).nl();
      b.icon('info').bold(isPay
        ?l('Send your Binance Pay Order ID (or Transaction ID) now.','Envoie maintenant ton Order ID (ou Transaction ID) Binance Pay.','أرسل الآن رقم الطلب (Order ID) أو معرّف العملية من Binance Pay.')
        :isBybit
          ?l('Send your Bybit Internal Transfer ID (or TxID) now.','Envoie maintenant ton ID de transfert interne Bybit.','أرسل الآن معرّف التحويل الداخلي (TxID) من Bybit.')
          :l('Send your blockchain Transaction Hash (TxID) now.','Envoie maintenant le hash de transaction (TxID).','أرسل الآن معرّف المعاملة على الشبكة (TxID).'));
      b.nl().icon('shield').add(l(
        'Paste only the ID in your next message. Each payment is verified once and credited instantly.',
        'Colle uniquement l’identifiant dans ton prochain message. Chaque paiement est crédité une seule fois.',
        'أرسل المعرّف فقط في رسالتك القادمة. يُعتمد كل إيداع مرة واحدة ويُضاف لرصيدك فورًا.'
      ));
    });
    return d.build([[btn('back',l('Back','Retour'),'topup:'+id,'primary')],home],{verifyMethod:id});
  }


  const products=()=>{
    const routed=catalog().filter(visibleShopGroup).map(g=>{
      const listing=listingFor(g);
      const customN=customNameFor(listing,lang);
      const disp=customN||(normalizeProductTitle(g.name,g.spec,lang)||clean(g.name)||'VEXO SUB Product');
      return {
        ...g,
        manual:isManualDisplay(listing,g.manual),
        brand:listing?.brand||g.brand,
        name:customN||g.name,
        displayName:disp
      };
    });
    const customShop=db.products.filter(x=>!x.routed&&!x.hmkId&&available(x)&&x.brand).map(x=>({
      id:x.id,name:localizedProductName(x,lang),displayName:localizedProductName(x,lang),brand:x.brand,
      warranty:null,manual:isManualDisplay(x,x.delayed),wait:false,input:false,inStock:true,custom:true,offers:[]
    }));
    return [...routed,...customShop].filter(g=>db.settings.hideOutOfStockOnShop===false||inStockOf(g));
  };
  const listingOf=g=>g.custom?db.products.find(x=>x.id===g.id):listingFor(g);
  const inStockOf=g=>g.custom?available(listingOf(g)):Boolean(g.inStock&&!g.input);
  const ready=g=>g.custom?available(listingOf(g)):available(listingFor(g),g);
  const featured=g=>Boolean(listingOf(g)?.featured);
  const sortOrderOf=g=>{const n=Number(listingOf(g)?.sortOrder);return Number.isFinite(n)?Math.trunc(n):0};
  const sortOffers=(a,b)=>Number(featured(b))-Number(featured(a))||sortOrderOf(b)-sortOrderOf(a)||Number(ready(b))-Number(ready(a))||Number(inStockOf(b))-Number(inStockOf(a))||(a.displayName||a.name).localeCompare(b.displayName||b.name);
  const rowStyle=x=>{
    if(!inStockOf(x))return 'danger';
    return x.manual?'primary':'success';
  };
  const planButton=(x,offset=0,origin='')=>{
    const ok=ready(x),stockOk=inStockOf(x),count=x.best?.stock,listing=listingOf(x);
    let status;
    if(!stockOk)status=x.input?soon:outOfStock;
    else if(ok)status=ltr(fmtUsdt(listing.price))+(Number.isInteger(count)?' · x'+count:'');
    else status=soon;
    return [btn(productRole(x),trimTitle(x.displayName||x.name,48)+' · '+status,'plan:'+x.id+':'+offset+':'+origin,rowStyle(x))];
  };
  const renderProductDoc=({titleIcon,displayName,priceCents,stockCount,isAvailable,isManual,isInput,group,listing})=>{
    const d=doc();
    const override=customDescFor(listing,lang);
    const gen=group
      ?generateNativeDescription({spec:group.spec,cleanTitle:displayName,manual:group.manual,wait:group.wait,input:group.input,warranty:group.warranty,lang})
      :null;
    const info=gen
      ?gen.info
      :{fields:[],typeText:'',durationText:'',deliveryText:isManual?l('Manual delivery','Livraison manuelle'):l('Instant delivery','Livraison instantanée'),warrantyText:'',regionText:'',cardText:'',highlights:[],nativeBullets:[]};
    const typeLabel=info.typeText||l('Digital subscription','Abonnement numérique','اشتراك / منتج رقمي');
    const delivLabel=isManual?l('Manual','Manuel','يدوي عبر الفريق'):l('Automatic','Automatique','تلقائي فوري');
    const wLabel=info.warrantyText||l('Standard','Standard','حسب الباقة');
    const stockStr=!isAvailable
      ?(isInput?soon:outOfStock)
      :Number.isInteger(stockCount)?String(stockCount):l('Available','Disponible');

    const renderStructuredCard=(b,card,showBrandIcon,cLang)=>{
      const lrm=cLang==='en'?'\u200E':'';
      if(card.summary){b.add(lrm).icon(showBrandIcon).bold(card.summary)}
      if(card.accessLine){b.nl().add(lrm).icon('link').add(card.accessLine)}
      for(const feat of (card.features||[]))b.nl().add(lrm).icon('check').add(feat);
      for(const excl of (card.exclusions||[]))b.nl().add(lrm).icon('cross').add(excl);
      for(const warn of (card.warnings||[]))b.nl().add(lrm).icon('alert').add(warn);
      if(Array.isArray(card.requirements)&&card.requirements.length){
        b.nl().add(lrm).icon('info').bold(cLang==='ar'?'للتفعيل تحتاج:':cLang==='fr'?'Pour activer :':'To activate:');
        for(const req of card.requirements){
          b.nl().add(lrm).icon(req.icon||'info').add(req.text);
        }
      }
      if(card.warrantyLine){b.nl().add(lrm).icon('shield').add(card.warrantyLine)}
    };
    const structured=listing?.descStructured&&typeof listing.descStructured==='object'?listing.descStructured:null;
    const sPrimary=structured?(structured[lang]||structured.en||structured.ar||structured.fr):null;
    const sEn=lang==='ar'&&structured?.en?structured.en:null;
    const accessShort=sPrimary?.accessLine
      ||info.typeText
      ||l('Digital subscription','Abonnement numérique','رابط أو كود تفعيل / حساب رقمي');
    const stockUnit=!isAvailable
      ?stockStr
      :Number.isInteger(stockCount)?(lang==='ar'?stockCount+' قطعة':stockCount+(lang==='fr'?' dispo':' pcs')):stockStr;

    d.title(titleIcon,displayName,
      !isAvailable&&!isInput
        ?l('Temporarily out of stock','Rupture temporaire','نفد المخزون مؤقتًا')
        :(!isAvailable&&isInput?soon:undefined));
    d.nl(2);
    if(priceCents&&Number.isSafeInteger(listing?.lastPriceCents)&&listing.lastPriceCents>priceCents){
      d.add(rtl?'\u200F':'').icon('dollar').bold(l('Price','Prix','السعر')+': ')
        .bold(ltr(fmtUsdt(priceCents))).add('  ')
        .add(ltr(fmtUsdt(listing.lastPriceCents,false)),'strikethrough');
    }else{
      d.kv('dollar',l('Price','Prix','السعر'),priceCents?ltr(fmtUsdt(priceCents)):(!isAvailable&&!isInput?outOfStock:soon));
    }
    d.nl().kv(!isAvailable&&!isInput?'dot_red':'box',l('Stock','Stock','المخزون'),stockUnit);
    if(sPrimary){
      d.nl().kv('link',l('Delivery','Livraison','توصلك'),accessShort,false);
      d.nl().kv('shield',l('Warranty','Garantie','الضمان'),sPrimary.warrantyLine?sPrimary.warrantyLine.replace(/^(?:الضمان|Warranty|Garantie)\s*:\s*/i,''):wLabel,false);
    }else{
      d.nl().kv('shield',l('Warranty','Garantie','الضمان'),wLabel,false);
      d.nl().kv('tag',l('Product Type','Type de produit','نوع المنتج'),typeLabel,false);
      d.nl().kv(isManual?'clock':'bolt',l('Delivery Type','Livraison','نوع التسليم'),delivLabel,false);
    }

    if(sPrimary){
      d.nl(2).add(rtl?'\u200F':'').icon('doc').bold(l('Description','Description','الوصف'));
      d.nl().block(b=>{
        renderStructuredCard(b,sPrimary,titleIcon,lang);
      });
      if(sEn){
        d.nl().block(b=>{
          b.icon('lang_en').bold('English — اضغط للعرض');
          b.nl();
          renderStructuredCard(b,sEn,titleIcon,'en');
        },true);
      }
    }else{
      d.nl(2).add(rtl?'\u200F':'').icon('doc').bold(l('Description','Description','الوصف'));
      d.nl().block(b=>{
        if(override){
          b.icon('diamond').bold(override);
        }else{
          const intro=gen?.intro||(lang==='ar'
            ?'احصل على '+displayName+' بتفاصيل كاملة وتسليم موثوق عبر '+ltr('VEXO SUB')+'.'
            :lang==='fr'
              ?'Obtiens '+displayName+' avec accès complet et livraison fiable via VEXO SUB.'
              :'Get '+displayName+' with complete details and reliable delivery via VEXO SUB.');
          b.icon('diamond').add(intro);
          const bullets=gen?(lang==='en'?info.highlights:gen.bullets):[];
          if(!bullets.length){
            const fallback=clean(listing?.desc||'');
            if(fallback)bullets.push(fallback);
            bullets.push(isManual
              ?l('Manual activation handled by our team','Activation manuelle gérée par notre équipe','تفعيل يدوي سريع عبر فريق VEXO SUB')
              :l('Instant automatic delivery right after order','Livraison automatique instantanée après commande','تسليم تلقائي فوري فور تأكيد الطلب'));
          }
          for(const item of bullets.slice(0,6)){
            b.nl().icon('sparkle').add(item);
          }
        }
      });
    }

    if(!isAvailable&&!isInput){
      d.nl(2).block(b=>{
        b.icon('soon').bold(l('Restock Notice','Alerte réassort','تنبيه تجديد المخزون'));
        b.nl().icon('bell').add(l(
          'Ordering is temporarily paused until stock returns. Enable or manage alerts in ',
          'Commande en pause jusqu’au réassort. Gère tes alertes dans ',
          'تم إيقاف الطلب مؤقتًا حتى يتجدد المخزون. لإدارة التنبيهات افتح '
        )).add(ltr('/settings')+'.');
      });
    }else if(isInput){
      d.nl(2).block(b=>{
        b.icon('soon').bold(soon);
        b.nl().icon('info').add(l(
          'This offer requires activation details and is being prepared before opening.',
          'Cette offre nécessite des informations d’activation et est en préparation.',
          'هذا العرض يتطلب بيانات تفعيل إضافية وهو قيد التجهيز وسيُفتح قريبًا.'
        ));
      });
    }else{
      d.nl(2).add(rtl?'\u200F':'').icon('dot_green').add(l(
        'You will receive your order details and receipt immediately under Orders after purchase.',
        'Tu recevras les détails et ton reçu immédiatement dans Commandes après achat.',
        'ستستلم تفاصيل الطلب والإيصال فورًا في قسم «طلباتي» بعد تأكيد الطلب.'
      ));
    }
    if(info.cardText)d.nl().add(rtl?'\u200F':'').icon('wallet').italic(info.cardText);
    const liveBuyer=usesLiveCheckout(owner)&&checkoutMode()!=='preview';
    d.nl().add(rtl?'\u200F':'').icon(isAvailable?'rocket':'shop').italic(isAvailable
      ?(liveBuyer
        ?l('Instant wallet escrow · Auto-refund if unavailable.','Paiement sécurisé via portefeuille · Remboursement auto si indisponible.','خصم آمن من المحفظة · استرداد تلقائي إذا تعذر التنفيذ.')
        :l('Preview mode · No real charge is made on simulated orders.','Mode aperçu · Aucun débit réel sur les commandes simulées.','استمتع بمنتجك فورًا · وضع المعاينة بدون أي خصم حقيقي.'))
      :l('Open '+ltr('/shop')+' to browse all available in-stock offers.','Ouvre /shop pour voir toutes les offres disponibles.','افتح '+ltr('/shop')+' لمشاهدة كل العروض المتوفرة فورًا.'));
    return d;
  };

  if(route==='shop'||(route==='brand'&&(id==='instock'||id==='all'))){
    if(db.paused){
      const d=doc();
      d.title('alert','VEXO SUB');
      d.nl(2).block(b=>b.icon('info').add(db.settings.maintenanceNote||l('Shop paused','Boutique en pause')));
      return d.build([home]);
    }
    const {folders,availTotal}=partitionShop(products(),{hideOutOfStock:id==='instock'||amount==='instock',inStockOf});
    const groups=folders.filter(b=>b.items.length>1);
    const singles=folders.filter(b=>b.items.length===1).map(b=>b.items[0]);
    const grid=[];
    for(let i=0;i<groups.length;i+=2){
      grid.push(groups.slice(i,i+2).map(b=>btn(b.key,b.name||l('Other products','Autres produits','منتجات أخرى'),'brand:'+b.key,'primary')));
    }
    for(const x of singles){
      const [button]=planButton(x,0,'shop');
      if(inStockOf(x))button.style='success';
      grid.push([button]);
    }
    grid.push([btn('search',l('Search','Rechercher'),'search','success')],home);
    // Keep a single directory even if long translated product labels fill the keyboard.
    if(keyboardBytes(grid)>MAX_REPLY_MARKUP_BYTES){
      singles.forEach((x,i)=>{
        const button=grid[Math.ceil(groups.length/2)+i][0];
        button.label=(brandByKey.get(shopBrand(x))?.name||trimTitle(x.displayName,20))+' · '+ltr(fmtUsdt(listingOf(x)?.price||0));
      });
    }
    const totalActiveCount=folders.reduce((s,f)=>s+f.items.length,0);
    const d=doc();
    d.title('box',l('All Products','Tous les produits','كل المنتجات'));
    d.nl(2).block(b=>{
      b.kv('check',l('Available','Disponibles','متوفّر'),ltr(String(availTotal)));
      b.nl().kv('box',l('Total','Total','المجموع'),ltr(String(totalActiveCount)));
      b.nl().icon('bolt').add(l('Instant automatic delivery','Livraison automatique instantanée','التسليم فوري وتلقائي'));
    });
    if(folders.length){
      d.nl(2).add(rtl?'\u200F':'').bold(l('Choose a product','Choisis un produit','اختر منتجًا')).add(' ').icon('arrow_down','',true);
    }else{
      d.nl(2).add(rtl?'\u200F':'').italic(l('No products available right now.','Aucun produit disponible pour le moment.','لا توجد منتجات متاحة حاليًا.'));
    }
    return d.build(grid);
  }
  if(route==='search'&&!db.paused){
    const d=doc();
    d.title('search',l('Search','Rechercher'),l('Find any subscription or tool instantly.','Trouve rapidement un abonnement ou un outil.','ابحث بسرعة عن أي اشتراك أو أداة رقمية.'));
    d.nl(2).block(b=>{
      b.icon('info').bold(l('Type a product name','Saisis le nom du produit'));
      b.nl().icon('sparkle').add(l('Examples: ChatGPT, Spotify, CapCut, Figma, Telegram, Notion','Exemples : ChatGPT, Spotify, CapCut, Figma, Telegram, Notion','أمثلة للبحث: ChatGPT أو Spotify أو CapCut أو Figma أو Telegram أو Notion'));
    });
    return d.build([shop,home],{search:true});
  }
  if(route==='brand'&&!db.paused){
    const brand=brandByKey.get(id);
    if(!brand&&id!=='more'&&id!=='results')return screen(owner,'home');
    const search=id==='results',term=queries.get(owner)||'';
    if(!search&&hiddenShopBrands.has(brand?.name))return screen(owner,'shop');
    const title=brand?.name||(search?l('Search','Rechercher'):l('Other products','Autres produits','منتجات أخرى'));
    const titleIcon=brand?brand.key:(search?'search':'more');
    const stockOnly=key==='stock';
    const all=products();
    const options=all.filter(g=>
      search?term&&((g.name+' '+(g.displayName||'')).toLowerCase().includes(term))
      :shopBrand(g)===id&&(!stockOnly||inStockOf(g))
    ).sort(sortOffers);
    if(id==='brand0')options.sort((a,b)=>(chatGPTPlans.get(a.id)??99)-(chatGPTPlans.get(b.id)??99));
    if(!options.length){
      const d=doc();
      d.title(titleIcon,title);
      d.nl(2).block(b=>{
        b.icon(search?'info':'soon').bold(search?l('No results','Aucun résultat'):soon);
        b.nl().add(search
          ?l('Try a shorter keyword such as ChatGPT, Spotify or CapCut.','Essaie un mot-clé plus court comme ChatGPT, Spotify ou CapCut.','جرّب كلمة بحث أقصر مثل ChatGPT أو Spotify أو CapCut.')
          :l('No live offers for this brand right now — check Available Now for active stock.','Aucune offre en stock pour cette marque — consulte Disponibles maintenant.','لا توجد عروض متوفرة حاليًا لهذه العلامة — اضغط «المتوفر الآن» لمشاهدة العروض الجاهزة.'));
      });
      return d.build([[btn('fire',l('Available Now','Disponibles maintenant','المتوفر الآن'),'brand:instock','success')],[btn('search',l('Search','Rechercher'),'search','primary')],shop,home]);
    }
    const origin=id+(stockOnly?':stock':'');
    const rowsForOptions=options.map(x=>planButton(x,0,origin));
    const d=doc();
    d.title(titleIcon,title);
    d.nl(2).block(b=>{
      b.kv('check',l('Available','Disponibles','متوفّر'),ltr(String(options.filter(inStockOf).length)));
      b.nl().kv('box',l('Total','Total','المجموع'),ltr(String(options.length)));
      b.nl().icon('bolt').add(l('Instant automatic delivery','Livraison automatique instantanée','التسليم فوري وتلقائي'));
    });
    d.nl(2).add(rtl?'\u200F':'').bold(l('Choose a product','Choisis un produit','اختر منتجًا')).add(' ').icon('arrow_down','',true);
    const navRow=[btn('search',l('Search','Rechercher','بحث'),'search','primary'),btn('back',l('Back','Retour','رجوع'),'shop','primary')];
    // Oversized future result sets use direct range choices, never a Next/Previous chain.
    const chunks=packBytePages(rowsForOptions,[navRow,home],MAX_REPLY_MARKUP_BYTES,90);
    const chosen=key==='range'&&chunks.find(c=>c.offset===Number(amount));
    const pageRows=chunks.length===1?rowsForOptions:chosen?chosen.rows:chunks.map(c=>[
      btn(titleIcon,ui.plansHeading(options.length,lang)+' · '+(c.offset+1)+'–'+(c.offset+c.rows.length),'brand:'+id+':'+c.offset+':range','primary')
    ]);
    return d.build([...pageRows,navRow,home]);
  }
  if(route==='alerts'&&id==='on'){
    store.setCustomerNotifications(owner,true);
    save();
    const d=doc();
    d.title('bell',l('Alerts enabled','Alertes activées','تم تفعيل التنبيهات'));
    d.nl(2).block(b=>b.icon('info').add(l(
      'You will now receive private restock and price-drop alerts. You can mute anytime in Settings.',
      'Tu recevras désormais les alertes de réassort et promos. Modifiable dans Paramètres.',
      'ستصلك إشعارات التجديد والخصومات على الخاص ويمكنك إيقافها في أي وقت من الإعدادات.'
    )));
    return d.build([
      [btn('shop',l('Store','Boutique','المتجر'),'shop','primary')],
      [btn('settings',l('Settings','Paramètres','الإعدادات'),'settings','primary')],
      home
    ]);
  }
  if((route==='watch'||route==='watchadd')&&id&&/^[a-z0-9_-]{1,64}$/i.test(id)){
    const gMatch=catalog().find(g=>g.id===id);
    if((gMatch&&!visibleShopGroup(gMatch))||(!gMatch&&p&&excludedFromShop(p)))return screen(owner,'shop');
    const res=store.toggleWatchItem(owner,id,{addOnly:route==='watchadd'});
    const d=doc();
    if(!res.ok){
      d.title('alert',l('Could not update alert','Erreur d’alerte','تعذّر تحديث التنبيه'));
      return d.build([shop,home]);
    }
    const pMatch=db.products.find(x=>x.id===id);
    const dispName=pMatch?.customName?clean(pMatch.customName):(gMatch?(normalizeProductTitle(gMatch.name,gMatch.spec,lang)||'VEXO SUB Product'):localizedProductName(pMatch,lang));
    if(res.watching){
      d.title('bell',l('Back-in-stock alert saved','Alerte stock activée','تم تفعيل تنبيه التوفر'));
      d.nl(2).block(b=>{
        b.icon('box').bold(dispName);
        b.nl().icon('info').add(l(
          'You will receive one instant DM the moment this product returns in stock.',
          'Tu recevras un message instantané dès que ce produit sera de retour.',
          'سيصلك إشعار فوري مرة واحدة على الخاص فور توفر هذا المنتج.'
        ));
      });
      return d.build([
        [btn('bell_off',l('Remove alert','Retirer l’alerte','إلغاء التنبيه'),'watch:'+id,'danger')],
        [btn('back',l('Product page','Fiche produit','صفحة المنتج'),'plan:'+id,'primary')],
        home
      ]);
    }
    d.title('bell_off',l('Alert removed','Alerte retirée','تم إلغاء التنبيه'));
    d.nl(2).block(b=>b.icon('info').add(dispName));
    return d.build([
      [btn('bell',l('Notify me again','Me notifier encore','تفعيل التنبيه مجددًا'),'watch:'+id,'primary')],
      [btn('back',l('Product page','Fiche produit','صفحة المنتج'),'plan:'+id,'primary')],
      home
    ]);
  }
  if(route==='plan'&&!db.paused){
    const x=catalog().find(g=>g.id===id)||((p&&!p.routed&&!p.hmkId&&p.active&&p.brand)?{id:p.id,name:localizedProductName(p,lang),brand:p.brand,manual:Boolean(p.delayed),inStock:true,custom:true}:null);
    if(x&&!(x.custom?available(p):visibleShopGroup(x)&&(x.inStock||db.settings.hideOutOfStockOnShop===false)))return screen(owner,'shop');
    if(!x){
      const d=doc();
      d.title('soon','VEXO SUB');
      d.nl(2).block(b=>b.icon('info').bold(soon));
      return d.build([shop,home]);
    }
    const listing=x.custom?p:listingFor(x);
    const targetBrand=listing?.brand||shopBrand(x);
    const originKey=brandByKey.has(key)||['results','instock','all','more'].includes(key)?key:targetBrand;
    const back=[btn('back',l('Back','Retour'),key==='shop'?'shop':'brand:'+originKey+':'+(/^\d{1,4}$/.test(amount)?amount:0)+(filter==='stock'?':stock':''),'primary')];
    if(x.custom?available(listing):available(listing,x)){
      const view=screen(owner,'item:'+listing.id);
      if(view.buttons[1])view.buttons.splice(1,1,back);
      return view;
    }
    const dispName=customNameFor(listing,lang)||(x.custom?localizedProductName(listing,lang):(normalizeProductTitle(x.name,x.spec,lang)||x.name));
    const d=renderProductDoc({
      titleIcon:productRole(x),
      displayName:dispName,
      priceCents:listing?.price||null,
      stockCount:0,
      isAvailable:false,
      isManual:isManualDisplay(listing,x.manual),
      isInput:Boolean(x.input),
      group:x.custom?null:x,
      listing
    });
    const watchTargetId=listing?.id||x.id;
    const isWatching=Boolean(safeOwn(db.customers,owner)&&Array.isArray(db.customers[owner]?.watchlist)&&db.customers[owner].watchlist.includes(watchTargetId));
    const watchBtn=[btn(isWatching?'bell_off':'bell',isWatching?l('Watching (tap to remove)','Alerte active (retirer)','التنبيه مفعّل (إلغاء)'):l('Notify me when in stock','Me notifier du retour','نبّهني فور التوفر'),'watch:'+watchTargetId,isWatching?'danger':'success')];
    return d.build([watchBtn,back,shop,home]);
  }
  if(route==='demo'){
    const list=db.paused?[]:db.products.filter(x=>!x.routed&&!x.hmkId&&available(x))
      .sort((a,b)=>Number(Boolean(b.featured))-Number(Boolean(a.featured)));
    const d=doc();
    d.title('shop',l('The collection','La sélection'));
    d.nl(2).block(b=>b.icon('info').add(list.length?l('Choose a pack for details.','Sélectionne un produit.'):l('Shop paused or empty.','Boutique en pause ou vide.')));
    return d.build([...list.map(x=>[btn(Object.hasOwn(icons,x.id)?x.id:x.brand||'star',localizedProductName(x,lang)+' · '+ltr(fmtUsdt(x.price)),'item:'+x.id,x.delayed?'primary':'success')]),home]);
  }
  if(route==='item'&&!db.paused){
    if(available(p)){
      const ref=randomUUID().slice(0,18);
      const live=p.routed?catalog().find(g=>g.id===p.id):null;
      const isManual=isManualDisplay(p,live?live.manual:p.delayed);
      const count=live?.best?.stock;
      const titleIcon=live?productRole(live):(Object.hasOwn(icons,p.id)?p.id:p.brand||'star');
      const dispName=customNameFor(p,lang)||(live?(normalizeProductTitle(live.name,live.spec,lang)||live.name):localizedProductName(p,lang));
      const d=renderProductDoc({
        titleIcon,
        displayName:dispName,
        priceCents:p.price,
        stockCount:count,
        isAvailable:true,
        isManual,
        isInput:false,
        group:live,
        listing:p
      });
      if(usesLiveCheckout(owner)){
        const cm=checkoutMode();
        if(cm==='manual'||cm==='live'){
          const buyLbl=(cm==='live'?l('Buy now','Acheter','اشترِ الآن'):l('Order (manual)','Commander (manuel)','اطلب (تنفيذ يدوي)'))+' · '+ltr(fmtUsdt(p.price));
          return d.build([
            [btn('buy',buyLbl,'buy:'+id+':'+p.price+':'+ref,cm==='live'&&!isManual?'success':'primary')],
            shop,
            home
          ]);
        }
        return d.build([
          [btn('soon',l('Checkout · Coming soon','Achat · Bientôt','الشراء · قريبًا'),'soon:checkout','primary')],
          shop,
          home
        ]);
      }
      return d.build([[btn('buy',l('Simulate order','Simuler la commande')+' · '+ltr(fmtUsdt(p.price)),'buy:'+id+':'+p.price+':'+ref,isManual?'primary':'success')],shop,home]);
    }
    // Deep-link fallback: if item is temporarily out of stock or unpriced, still open its product card
    if(catalog().some(g=>g.id===id))return screen(owner,'plan:'+id);
  }
  if(route==='manualreq'&&p&&available(p)&&!db.paused){
    const d=doc();
    const hasHandle=/^@[a-z0-9_]{3,32}$/i.test(support);
    d.title('ticket',l('Manual order request','Demande de commande manuelle','طلب تنفيذ يدوي'));
    d.nl(2).block(b=>{
      b.kv('shop',l('Product','Produit','المنتج'),clean(p.customName||p.name));
      b.nl().kv('price',l('Price','Prix','السعر'),ltr('\u200E'+fmtUsdt(p.price)+'\u200E'));
      b.nl().icon('info').add(l(
        'Live automatic checkout is opening soon. Contact support to confirm this order manually.',
        'Le paiement automatique arrive bientôt. Contacte le support pour confirmer manuellement.',
        'الدفع التلقائي قيد الإطلاق قريبًا. تواصل مع الدعم لتأكيد الطلب يدويًا.'
      ));
    });
    const rows=hasHandle?[[{key:'help',label:l('Message Support','Contacter le support','تواصل مع الدعم'),url:'https://t.me/'+support.slice(1),style:'success'}]]:[];
    return d.build([...rows,shop,home]);
  }
  const receipt=o=>{
    const stIcon=o.state==='Delivered'?'check':o.state==='Pending'?'clock':'alert';
    const d=doc();
    d.title('receipt',l('Order ','Commande ')+ltr(o.id.slice(0,8)));
    d.nl(2).block(b=>{
      b.kv('shop',l('Product','Produit','المنتج'),clean(o.name));
      b.nl().kv(stIcon,l('Status','Statut'),l(o.state));
      b.nl().kv('price',l('Price','Prix'),ltr(fmtUsdt(o.price)));
    });
    d.nl(2).block(b=>{
      if(o.code){
        const isDemo=String(o.code).startsWith('DEMO-');
        b.icon('verified').bold(isDemo?l('Demo code (tap to copy):','Code démo (cliquer pour copier) :','رمز التسليم التجريبي (اضغط للنسخ):'):l('Delivery (tap to copy):','Livraison (cliquer pour copier) :','التسليم (اضغط للنسخ):'));
        b.nl().code(o.code);
        if(isDemo)b.nl().italic(l('Simulated preview receipt · No real charge.','Reçu d’aperçu simulé · Aucun débit réel.','إيصال تجريبي · لم يتم خصم أي مبلغ حقيقي.'));
      }else if(o.state==='Pending'||o.state==='Fulfilling'){
        b.icon('clock').bold(l('Delivery in progress…','Livraison en cours…','جارٍ تجهيز التسليم…'));
        b.nl().add(l('This receipt updates automatically as soon as your delivery completes.','Ce reçu se met à jour automatiquement dès la fin de la livraison.','سيتحدّث هذا الإيصال تلقائيًا فور اكتمال التسليم.'));
      }else if(o.state==='Review'){
        b.icon('alert').bold(l('Order under verification.','Commande en cours de vérification.'));
        b.nl().add(l('Our team is checking this order before finalizing delivery.','Notre équipe vérifie cette commande avant validation.','يقوم الفريق بمراجعة هذا الطلب قبل إتمام التسليم.'));
      }else if(o.state==='Cancelled'){
        b.icon('alert').bold(l('Order cancelled','Commande annulée','تم إلغاء الطلب'));
        b.nl().add(o.refundedCents>0?l('Refunded: ','Remboursé : ','تم استرداد: ')+ltr('\u200E'+fmtUsdt(o.refundedCents)+'\u200E'):l('No real charge was made.','Aucun débit réel effectué.'));
      }
    });
    return d.build([[btn('orders',l('Orders','Commandes'),'orders','success')],shop,home],{pending:o.state==='Pending'});
  };
  if(route==='receipt'){
    const order=rows.find(o=>o.id===id);
    if(order)return receipt(order);
  }
  if(route==='buy'&&/^[a-f0-9-]{18}$/.test(key||'')){
    if(usesLiveCheckout(owner))return screen(owner,'soon:checkout');
    const o=checkout(owner,key,p,Number(amount),review,verified);
    if(o)return receipt(o);
    const d=doc();
    d.title('alert',l('Offer changed','Offre modifiée'));
    d.nl(2).block(b=>b.icon('info').add(l('Check price and availability.','Vérifie le prix et la disponibilité.')));
    return d.build([shop,home]);
  }
  if(route==='orders'){
    const rawOffset=Number.isSafeInteger(+id)&&+id>0?+id:0;
    const rev=rows.slice().reverse();
    const maxOffset=rev.length?Math.floor((rev.length-1)/8)*8:0;
    const offset=Math.min(rawOffset,maxOffset);
    const list=rev.slice(offset,offset+8);
    const buttons=list.map(o=>[btn('receipt',ltr(o.id.slice(0,8))+' · '+clean(o.name)+' · '+l(o.state),'receipt:'+o.id,o.state==='Delivered'?'success':o.state==='Cancelled'?'danger':'primary')]);
    if(rev.length>offset+8)buttons.push([btn('back',l('Older','Précédentes'),'orders:'+(offset+8),'primary')]);
    if(offset)buttons.push([btn('next',l('Newer','Récentes'),'orders:'+Math.max(0,offset-8),'primary')]);
    const d=doc();
    d.title('orders',l('Your orders','Tes commandes'),l('All receipts and delivery statuses saved to your account.','Tous tes reçus et statuts de livraison enregistrés.','جميع إيصالات الطلبات وحالات التسليم محفوظة في حسابك.'));
    d.nl(2).block(b=>{
      b.icon('receipt').bold(l('Total orders','Total commandes','إجمالي الطلبات')+'  ').add(String(rows.length))
        .add('  │  ').bold(l('Total','Total','الإجمالي')+'  ').add(ltr(fmtUsdt(spent)));
      b.nl().icon('info').add(list.length
        ?(usesLiveCheckout(owner)&&checkoutMode()!=='preview'
          ?l('Open a receipt to view your delivery details.','Ouvre un reçu pour voir tes détails de livraison.','افتح أي طلب لعرض الإيصال وتفاصيل التسليم.')
          :l('Open a receipt to view your demo code.','Ouvre un reçu pour voir ton code démo.'))
        :l('No orders yet.','Aucune commande.'));
    });
    return d.build([...buttons,shop,home]);
  }
  return screen(owner,'home');
}

const hmk={status:'Not connected',catalog:[],balance:null,until:0,updated:0,latencyMs:0,errCount:0,balAt:0,rateLimitRemaining:null};
function dollars(s){
  if(typeof s!=='string'||!/^\d{1,10}\.\d{2}$/.test(s))throw Error('Invalid USD amount');
  return Number(s.replace('.',''));
}
function hmkQuote(p,q){
  if(!Number.isSafeInteger(q)||q<1||q<p.min_quantity||q>p.max_quantity||p.currency!=='USD'||p.in_stock!==true||
    (p.stock!==null&&(!Number.isSafeInteger(p.stock)||p.stock<q)))throw Error('Unavailable');
  const centsVal=Math.min(dollars(p.price),...(p.tiers||[]).filter(t=>q>=t.min_quantity).map(t=>dollars(t.price)));
  if(!Number.isSafeInteger(q*centsVal))throw Error('Invalid price');
  return q*centsVal;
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
  let refunded,total,unit;
  try{
    refunded=dollars(raw.refunded);total=dollars(raw.total);unit=dollars(raw.unit_price);
  }catch{return {state:'Review'}}
  if(!Number.isSafeInteger(raw.quantity)||raw.quantity<1||!Number.isSafeInteger(raw.product_id)||raw.product_id<1||
    total!==unit*raw.quantity||refunded>total||!Number.isSafeInteger(raw.delivered_quantity)||
    raw.delivered_quantity<0||raw.delivered_quantity>raw.quantity)return {state:'Review'};
  if(raw.status==='pending'&&(refunded||raw.delivered_quantity))return {state:'Review'};
  if(raw.status==='pending')return {state:raw.waiting_for_stock?'Awaiting stock':'Pending',deadline:raw.deliver_by,nextCheck:Date.now()+90000};
  if(raw.status==='failed')return {state:refunded===total&&!raw.delivered_quantity?'Supplier refunded':'Review'};
  if(raw.status!=='delivered'||!Array.isArray(raw.items)||raw.delivered_quantity!==raw.items.length||
    !raw.items.every(x=>typeof x==='string'&&x.trim())||!raw.delivered_quantity||refunded!==unit*(raw.quantity-raw.delivered_quantity))return {state:'Review'};
  const full=raw.delivered_quantity===req.quantity;
  return {state:full&&refunded===0?'Delivered':!full&&refunded>0?'Partial refund':'Review',netCents:total-refunded};
}
async function lookupHmk(kind,ref,read=hmkRead){
  if(typeof ref!=='string'||!(kind==='key'?/^[a-z0-9._:-]{8,64}$/i.test(ref):
    kind==='id'&&/^[a-z0-9_-]{1,64}$/i.test(ref)))throw Error('Invalid order reference');
  const raw=await read('orders/'+(kind==='key'?'by-key/':'')+ref);
  if(!raw||typeof raw.id!=='string'||!/^[a-z0-9_-]{1,64}$/i.test(raw.id)||
     typeof raw.idempotency_key!=='string'||!/^[a-z0-9._:-]{8,64}$/i.test(raw.idempotency_key)||
     (kind==='key'?raw.idempotency_key:raw.id)!==ref)throw Error('Order mismatch');
  const result=hmkResult(raw,{product_id:raw.product_id,quantity:raw.quantity,idempotency_key:raw.idempotency_key});
  // Never expose supplier codes, customer input or delivery instructions to the dashboard.
  if(result.state==='Review')return {id:raw.id,state:'Review'};
  return {id:raw.id,state:result.state,quantity:raw.quantity,delivered:raw.delivered_quantity,
    total:raw.total,refunded:raw.refunded,pending:raw.status==='pending',
    deadline:result.deadline&&Number.isFinite(Date.parse(result.deadline))?new Date(result.deadline).toISOString():null};
}
async function hmkRead(resource){
  if(!env.HMK_KEY||!/^(me|products|orders\/(?:by-key\/)?[a-z0-9._:-]{1,64})$/i.test(resource)||resource.endsWith('/..')||resource.endsWith('/.'))throw Error('Invalid lookup');
  if(Date.now()<hmk.until)throw Error('Rate limited');
  const r=await fetch('https://api.hmk.digital/api/v1/'+resource,{
    method:'GET',headers:{'X-API-Key':env.HMK_KEY},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  const rem=Number(r.headers.get('x-ratelimit-remaining'));
  const rst=Number(r.headers.get('x-ratelimit-reset'));
  if(Number.isFinite(rem)){
    hmk.rateLimitRemaining=rem;
    if(rem<=10){
      hmk.until=Math.max(hmk.until,Date.now()+1000*Math.min(60,Math.max(5,Number.isFinite(rst)&&rst>0?rst:15)));
    }
  }
  if(r.status===429){
    hmk.until=applyRetryHeader(r.headers);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Check HMK connection');
  return r.json();
}
function usable(p){
  if(p==null||p.sandbox||p.input_required||!Number.isSafeInteger(p.id)||p.id<=0||typeof p.name!=='string')return false;
  try{return hmkQuote(p,1)>0}catch{return false}
}
// Storefront selection only. Keep the full catalog available for operator review.
const chatGPTPlans=new Map([
  ['pc1f001e8164d229c63',0], // Plus, 1 month, 20-day warranty
  ['p7c9dd386cc055582bf',1], // Codex API, $50, 30 days
  ['pd9d75b86244d3f78b8',2], // Codex API, $100, 30 days
  ['p4b0be41282828dee46',3], // ChatGPT Go, 3 months, 1-day warranty
  ['p5af76ee7e9be578830',4], // ChatGPT Plus 1M (W1D)
  ['p59455c138ca3af5a1b',5], // ChatGPT Business Shared 1M (25DW)
  ['paf362d2c64a65569e4',6]  // ChatGPT Plus w/ private email 1M (25DW)
]);
const hiddenShopBrands=new Set([
  'Framer','Readwise','Fin AI','Picsart','Photoroom','Mobbin',
  'Driver Booster','DAZN','HMA VPN','Telegram Premium','Waking Up',
  'Wordwall','Jam','Supercut','TextExpander','Stripe','Mercury','PDF2GO','Granola','JetBrains',
  'Wispr Flow','Pangram','LangSmith','Magic Patterns','Sentry','PostHog'
]);
const hiddenShopTitles=/^(?:ploy|shahid\s+vip|zzgram|essentials|resend\s+pro|apify|hbo\s+(?:max|premium)|headspace|leonardo\s+seedance|skillshare|airtable|arize\s+pro|bidetfinder)\b|\busa\W+edu\s+email\b|\bopenrouter\s+\$100\s+in\s+credits\b/i;
function excludedFromShop(group){
  return hiddenShopBrands.has(brandByKey.get(group.brand)?.name)||hiddenShopTitles.test(clean(group.name||'').trim());
}
function selectedForShop(group){
  if(excludedFromShop(group)||group.input)return false;
  return group.brand!=='brand0'||chatGPTPlans.has(group.id);
}
function visibleShopGroup(group){
  if(!selectedForShop(group))return false;
  const listing=listingFor(group);
  if(listing?.active===false||(listing&&excludedFromShop(listing)))return false;
  // Preserve sold-out plans for alerts. In-stock plans need a usable listing.
  return !group.inStock||available(listing,group);
}
function available(p,g){
  if(!p?.active||p.hmkId||excludedFromShop(p))return false;
  if(!p.routed)return true;
  const group=g||catalog().find(x=>x.id===p.id);
  return group?.id===p.id&&selectedForShop(group)&&!!group.best&&!group.input&&group.best.cost<=p.cost;
}
function publishOne(id,priceCents,silent=false){
  const g=catalog().find(x=>x.id===id);
  if(!g?.best||g.input||!Number.isSafeInteger(priceCents)||priceCents<1||priceCents>1000000){
    if(silent)return false;
    throw Error('Check listing and USDT price');
  }
  const now=Date.now();
  const old=listingFor(g);
  const entry={
    id,routed:true,price:priceCents,active:true,cost:g.best.cost,name:g.name,delayed:g.manual||g.wait,
    desc:formatTakilaCard({spec:g.spec,manual:g.manual,wait:g.wait,input:g.input,warranty:g.warranty,lang:'en'}),
    updatedAt:now
  };
  if(old){
    Object.assign(old,entry);
    store.recordCostHistory(old,g.best.cost,g.best.source);
  }else{
    if(db.products.length>=400){
      if(silent)return false;
      throw Error('Listing limit reached');
    }
    const created={
      nameAr:'',nameFr:'',customName:'',customDesc:'',customDescAr:'',customDescEn:'',customDescFr:'',
      brand:'',featured:false,notes:'',createdAt:now,costHistory:[],...entry
    };
    store.recordCostHistory(created,g.best.cost,g.best.source);
    db.products.push(created);
  }
  return g;
}
function publish(id,priceCents){
  const g=publishOne(id,priceCents,false);
  store.recordAudit('admin','route.publish',id,'Published '+g.name+' at '+fmtUsdt(priceCents)+' (import ceiling '+fmtUsdt(g.best.cost,false)+')');
  save();
}
function publishBatch(items){
  if(!Array.isArray(items)||!items.length||items.length>200)throw Error('Invalid batch');
  let count=0;
  for(const item of items){
    if(!item||typeof item!=='object')continue;
    const priceCents=resolvePriceCents(item);
    if(publishOne(item.id,priceCents,true))count++;
  }
  if(!count)throw Error('No eligible in-stock offers to publish');
  store.recordAudit('admin','route.publishBatch','routing','Published '+count+' offer(s) in USDT');
  save();
}
function addHmk(id,priceCents){
  const g=catalog().find(g=>g.offers.some(x=>x.source==='hmk'&&x.id===id));
  publish(g?.id,priceCents);
}
async function inspectHmk({productsOnly=false}={}){
  const t0=Date.now();
  try{
    if(!productsOnly||!hmk.balAt||Date.now()-hmk.balAt>=30000){
      const me=await hmkRead('me');
      if(me.currency!=='USD')throw Error('Currency');
      dollars(me.balance);
      hmk.balance=me.balance;
      hmk.balAt=Date.now();
    }
    const reply=await hmkRead('products');
    if(!Array.isArray(reply.data))throw Error('Invalid list');
    hmk.catalog=reply.data.filter(p=>p&&Number.isSafeInteger(p.id)&&p.id>0&&typeof p.name==='string'&&!p.sandbox)
      .map(p=>({...p,spec:extractSpec(p),description:''}));
    hmk.errCount=0;hmk.updated=Date.now();hmk.latencyMs=Date.now()-t0;
    hmk.status='Read only · '+hmk.catalog.length+' products';
    return {ok:true};
  }catch{
    hmk.errCount++;hmk.latencyMs=Date.now()-t0;
    const limited=hmk.until>Date.now();
    if(hmk.errCount>=5&&!limited){hmk.catalog=[];hmk.updated=0;hmk.balance=null}
    hmk.status=limited?'Rate limited (cached)':'Transient retry ('+hmk.errCount+')';
    return {ok:false,rateLimited:limited};
  }
}

// ASSM Reseller API contract. Read-only balance, catalog and order lookup in preview.
const assm={status:'Not connected',catalog:[],balance:null,currency:'USDT',until:0,updated:0,latencyMs:0,errCount:0,balAt:0};
function assmMoney(s,mode='exact'){
  if(typeof s!=='string'||!/^\d{1,10}(?:\.\d{1,8})?$/.test(s))throw Error('Invalid USD amount');
  const [whole,frac='']=s.split('.');
  const tail=frac.padEnd(8,'0');
  const base=Number(whole)*100+Number(tail.slice(0,2));
  const rem=Number(tail.slice(2));
  if(!Number.isSafeInteger(base))throw Error('Invalid USD amount');
  if(mode==='floor')return base;
  if(mode==='ceil')return base+(rem>0?1:0);
  if(rem!==0)throw Error('Invalid USD amount');
  return base;
}
function assmQuote(p,q){
  if(!p||!Number.isSafeInteger(q)||q<1||q>100||p.available!==true||!['instant','dropship'].includes(p.type)||
    (p.stock!==null&&(!Number.isSafeInteger(p.stock)||p.stock<q))||
    (p.max_quantity!==null&&(!Number.isSafeInteger(p.max_quantity)||q>p.max_quantity)))throw Error('Unavailable');
  const unit=Math.min(assmMoney(p.price,'ceil'),...(Array.isArray(p.quantity_discounts)?p.quantity_discounts:[])
    .filter(t=>Number.isSafeInteger(t?.min_quantity)&&q>=t.min_quantity).map(t=>assmMoney(t.unit_price,'ceil')));
  if(!Number.isSafeInteger(q*unit)||q*unit<=0)throw Error('Invalid price');
  return q*unit;
}
// Pure order payload builder. Preview never sends POST /v1/orders.
function assmPayload(p,quantity,ref,opts={}){
  assmQuote(p,quantity);
  if(!/^[a-z0-9._:-]{8,64}$/i.test(ref||'')||!Number.isSafeInteger(p.id)||p.id<=0)throw Error('Invalid reference');
  const body={product_id:p.id,quantity};
  if(p.input_required){
    const invite=typeof opts.discord_invite==='string'?opts.discord_invite.trim():'';
    if(!invite||invite.length>300)throw Error('Missing discord invite');
    body.discord_invite=invite;
    body.discord_plan='1m';
  }
  if(opts.link_format!==undefined){
    if(!['plain','short'].includes(opts.link_format))throw Error('Invalid link format');
    body.link_format=opts.link_format;
  }
  return {path:'/v1/orders',headers:{'Idempotency-Key':ref},body};
}
// Pure response mapper for reconciliation. Does not transmit or store delivery contents.
function assmResult(raw,req){
  if(!raw||typeof raw!=='object')return {state:'Review'};
  if(raw.error&&typeof raw.error==='object'){
    const code=typeof raw.error.code==='string'?raw.error.code:'unknown';
    if(code==='rate_limited')return {state:'Rate limited',reason:code};
    if(code==='idempotency_conflict')return {state:'Look up original order',reason:code};
    if(['insufficient_balance','out_of_stock','validation_error','bad_request','not_found'].includes(code))
      return {state:'Rejected',reason:code};
    return {state:'Review',reason:code};
  }
  const status=typeof raw.status==='string'?raw.status.toLowerCase():'';
  if(Array.isArray(raw.orders)){
    if(!Number.isSafeInteger(raw.product_id)||raw.product_id<1||!Number.isSafeInteger(raw.quantity)||raw.quantity<1||
      (req?.product_id!=null&&raw.product_id!==req.product_id)||(req?.quantity!=null&&raw.quantity!==req.quantity)||
      !Number.isSafeInteger(raw.delivered_count)||raw.delivered_count<0||raw.delivered_count>raw.quantity||
      raw.orders.length>raw.quantity)return {state:'Review'};
    let charged;
    try{charged=assmMoney(raw.charged,'ceil')}catch{return {state:'Review'}}
    const doneUnits=raw.orders.filter(u=>u&&Number.isSafeInteger(u.order_id)&&u.order_id>0&&
      ['completed','delivered'].includes(String(u.status||'').toLowerCase())&&typeof u.item==='string'&&u.item.trim()).length;
    const pendingUnits=raw.orders.filter(u=>u&&Number.isSafeInteger(u.order_id)&&u.order_id>0&&
      ['pending','processing','queued','in_progress'].includes(String(u.status||'').toLowerCase())&&!u.item).length;
    if(['completed','delivered'].includes(status)){
      return raw.delivered_count===raw.quantity&&doneUnits===raw.quantity&&!raw.error
        ?{state:'Delivered',netCents:charged}:{state:'Review'};
    }
    if(['pending','processing','queued','in_progress'].includes(status)){
      return pendingUnits>0&&raw.delivered_count===0?{state:'Pending',pending:true,nextCheck:Date.now()+90000}:{state:'Review'};
    }
    if(status==='partial'){
      return raw.delivered_count>0&&raw.delivered_count<raw.quantity&&doneUnits===raw.delivered_count
        ?{state:'Partial',delivered:raw.delivered_count,netCents:charged}:{state:'Review'};
    }
    if(['failed','cancelled','canceled','refunded'].includes(status)){
      return raw.delivered_count===0&&charged===0?{state:status==='refunded'?'Supplier refunded':'Failed'}:{state:'Review'};
    }
    return {state:'Review'};
  }
  if(!Number.isSafeInteger(raw.order_id)||raw.order_id<1||!Number.isSafeInteger(raw.product_id)||raw.product_id<1||
    (req?.order_id!=null&&raw.order_id!==req.order_id)||(req?.product_id!=null&&raw.product_id!==req.product_id))
    return {state:'Review'};
  let priceCents;
  try{priceCents=assmMoney(raw.price,'ceil')}catch{return {state:'Review'}}
  const hasItem=typeof raw.item==='string'&&raw.item.trim().length>0;
  if(['completed','delivered'].includes(status))return hasItem?{state:'Delivered',priceCents}:{state:'Review'};
  if(['pending','processing','queued','in_progress'].includes(status))return !raw.item?{state:'Pending',pending:true,nextCheck:Date.now()+90000}:{state:'Review'};
  if(['failed','cancelled','canceled','refunded'].includes(status))return !raw.item?{state:status==='refunded'?'Supplier refunded':'Failed'}:{state:'Review'};
  return {state:'Review'};
}
async function lookupAssm(ref,read=assmRead){
  const idStr=typeof ref==='number'&&Number.isSafeInteger(ref)&&ref>0?String(ref):typeof ref==='string'?ref.trim():'';
  if(!/^[1-9]\d{0,15}$/.test(idStr))throw Error('Invalid order reference');
  const id=Number(idStr);
  if(!Number.isSafeInteger(id))throw Error('Invalid order reference');
  const raw=await read('orders/'+idStr);
  if(!raw||raw.order_id!==id)throw Error('Order mismatch');
  const result=assmResult(raw,{order_id:id,product_id:raw.product_id});
  // Never expose supplier delivery item contents to the dashboard.
  if(result.state==='Review')return {id:raw.order_id,state:'Review'};
  return {id:raw.order_id,productId:raw.product_id,state:result.state,price:raw.price,
    pending:!!result.pending,
    createdAt:raw.created_at&&Number.isFinite(Date.parse(raw.created_at))?new Date(raw.created_at).toISOString():null};
}
async function assmRead(resource){
  if(!env.ASSM_KEY||!/^(balance|products\?locale=en|orders\/[1-9]\d{0,15})$/.test(resource))throw Error('Invalid lookup');
  if(Date.now()<assm.until)throw Error('Rate limited');
  const r=await fetch('https://api.assmofficial.store/v1/'+resource,{
    method:'GET',headers:{Authorization:'Bearer '+env.ASSM_KEY},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if(r.status===429){
    assm.until=applyRetryHeader(r.headers);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Check ASSM connection');
  return r.json();
}
function normalizeAssm(list){
  return list.filter(p=>p&&Number.isSafeInteger(p.id)&&p.id>0&&typeof p.name==='string'&&p.name.trim()&&
    ['instant','dropship'].includes(p.type)).map(p=>{
    const desc=typeof p.description==='string'?p.description:'';
    const manual=/delivery is handled manually/i.test(desc);
    const input_required=/\bdiscord_invite\b/i.test(desc);
    const stock=p.stock===null?null:Number.isSafeInteger(p.stock)&&p.stock>=0?p.stock:0;
    const avail=p.available===true;
    const spec=extractSpec({name:p.name,description:desc,warranty_days:null});
    return {
      id:p.id,name:p.name.trim().slice(0,120),price:typeof p.price==='string'?p.price:'',type:p.type,
      quantity_discounts:Array.isArray(p.quantity_discounts)?p.quantity_discounts:[],
      stock,available:avail,max_quantity:p.max_quantity===null?null:Number.isSafeInteger(p.max_quantity)?p.max_quantity:null,
      warranty_days:null,delivery:manual?'manual':p.type,may_wait:p.type==='dropship',
      input_required,in_stock:avail&&(stock===null||stock>0),spec
    };
  });
}
function usableAssm(p){
  if(p==null||p.input_required||!Number.isSafeInteger(p.id)||p.id<=0||typeof p.name!=='string')return false;
  try{return assmQuote(p,1)>0}catch{return false}
}
function addAssm(id,priceCents){
  const g=catalog().find(g=>g.offers.some(x=>x.source==='assm'&&x.id===id));
  publish(g?.id,priceCents);
}
async function inspectAssm({productsOnly=false}={}){
  const t0=Date.now();
  try{
    if(!productsOnly||!assm.balAt||Date.now()-assm.balAt>=30000){
      const bal=await assmRead('balance');
      const currency=bal.currency||'USDT';
      if(!['USDT','USD'].includes(currency))throw Error('Currency');
      assmMoney(bal.balance,'floor');
      assm.balance=bal.balance;assm.currency=currency;assm.balAt=Date.now();
    }
    const reply=await assmRead('products?locale=en');
    if(!Array.isArray(reply))throw Error('Invalid list');
    assm.catalog=normalizeAssm(reply);
    assm.errCount=0;assm.updated=Date.now();assm.latencyMs=Date.now()-t0;
    assm.status='Read only · '+assm.catalog.length+' products';
    return {ok:true};
  }catch{
    assm.errCount++;assm.latencyMs=Date.now()-t0;
    const limited=assm.until>Date.now();
    if(assm.errCount>=5&&!limited){assm.catalog=[];assm.updated=0;assm.balance=null}
    assm.status=limited?'Rate limited (cached)':'Transient retry ('+assm.errCount+')';
    return {ok:false,rateLimited:limited};
  }
}

// DigitSpot Reseller API v1 contract (https://bot.digit-spot.com). Read-only in preview.
// Rate limits: 60 req/min authenticated GET reads, 15 req/min POST /v1/orders.
const ds={status:'Not connected',catalog:[],balance:null,currency:'USD',until:0,updated:0,latencyMs:0,errCount:0,balAt:0,lastPollAt:0};
function dsMoney(val){
  const s=typeof val==='number'&&Number.isFinite(val)&&val>=0?val.toFixed(2):typeof val==='string'?val.trim():'';
  if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(s))throw Error('Invalid USD amount');
  const [whole,frac='']=s.split('.');
  const n=Number(whole)*100+Number(frac.padEnd(2,'0'));
  if(!Number.isSafeInteger(n))throw Error('Invalid USD amount');
  return n;
}
function dsQuote(p,q){
  if(!p||!Number.isSafeInteger(q)||q<1||q>100||p.currency!=='USD'||p.in_stock!==true||
    (p.stock!==null&&(!Number.isSafeInteger(p.stock)||p.stock<q)))throw Error('Unavailable');
  const unit=dsMoney(p.price);
  if(unit<=0||!Number.isSafeInteger(q*unit))throw Error('Invalid price');
  return q*unit;
}
// Pure order payload builder. Preview never sends POST /v1/orders.
function dsPayload(p,quantity,ref,args={}){
  dsQuote(p,quantity);
  if(!/^[a-z0-9._:-]{8,128}$/i.test(ref||'')||!Number.isSafeInteger(p.id)||p.id<=0)throw Error('Invalid reference');
  const body={product_id:p.id,quantity};
  if(p.input_required){
    if(!args||typeof args!=='object')throw Error('Missing activation arguments');
    body.arguments={...args};
  }
  return {path:'/v1/orders',headers:{'Idempotency-Key':ref},body};
}
// Pure response mapper for reconciliation. Never exposes delivered items or credentials.
function dsResult(raw,req){
  if(!raw||typeof raw!=='object')return {state:'Review'};
  if(raw.detail&&typeof raw.detail==='object'){
    const code=typeof raw.detail.error==='string'?raw.detail.error:'unknown';
    if(code==='rate_limit_exceeded')return {state:'Rate limited',reason:code};
    if(['insufficient_balance','insufficient_stock','invalid_arguments','invalid_quantity','product_not_found','order_not_found'].includes(code))
      return {state:'Rejected',reason:code};
    return {state:'Review',reason:code};
  }
  if(typeof raw.order_id!=='string'||!/^[a-z0-9_-]{4,64}$/i.test(raw.order_id)||
    !Number.isSafeInteger(raw.product_id)||raw.product_id<1||
    (req?.order_id!=null&&raw.order_id!==req.order_id)||
    (req?.product_id!=null&&raw.product_id!==req.product_id))return {state:'Review'};
  const st=typeof raw.fulfillment_status==='string'?raw.fulfillment_status.toLowerCase():'';
  if(st==='completed')return {state:'Delivered'};
  if(st==='pending')return {state:'Pending',pending:true,nextCheck:Date.now()+90000};
  if(st==='wrong_password')return {state:'Action needed',reason:'wrong_password'};
  if(['failed','cancelled','canceled','refunded'].includes(st))return {state:st==='refunded'?'Supplier refunded':'Failed'};
  return {state:'Review'};
}
async function lookupDs(ref,read=dsRead){
  const idStr=typeof ref==='string'?ref.trim():'';
  if(!/^[a-z0-9_-]{4,64}$/i.test(idStr))throw Error('Invalid order reference');
  const raw=await read('orders/'+idStr);
  if(!raw||raw.order_id!==idStr)throw Error('Order mismatch');
  const result=dsResult(raw,{order_id:idStr,product_id:raw.product_id});
  // Never expose supplier delivery items or submitted credentials to Studio.
  if(result.state==='Review')return {id:raw.order_id,state:'Review'};
  return {
    id:raw.order_id,productId:raw.product_id,state:result.state,
    quantity:Number.isSafeInteger(raw.quantity)?raw.quantity:1,
    totalPaid:raw.total_paid!=null?String(raw.total_paid):null,
    pending:!!result.pending,
    createdAt:raw.created_at&&Number.isFinite(Date.parse(raw.created_at))?new Date(raw.created_at).toISOString():null
  };
}
async function dsRead(resource){
  if(!env.DIGITSPOT_KEY||!/^(me|products|orders\/[a-z0-9_-]{4,64})$/i.test(resource))throw Error('Invalid lookup');
  if(Date.now()<ds.until)throw Error('Rate limited');
  const r=await fetch('https://bot.digit-spot.com/v1/'+resource,{
    method:'GET',headers:{Authorization:'Bearer '+env.DIGITSPOT_KEY},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if(r.status===429){
    ds.until=applyRetryHeader(r.headers);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Check DigitSpot connection');
  return r.json();
}
function normalizeDs(list){
  return list.filter(p=>p&&Number.isSafeInteger(p.id)&&p.id>0&&typeof p.title==='string'&&p.title.trim()&&
    !p.api_test&&!/\bapi[\s_-]*test\b/i.test(p.title)&&p.currency==='USD').map(p=>{
    const rawTitle=p.title.trim();
    const cat=typeof p.category==='string'?p.category.trim():'';
    const catBrand=cat.split(/\s*-\s*/)[0].replace(/\bsubscriptions?\b/ig,'').trim();
    const title=(catBrand&&catBrand.length>=3&&!rawTitle.toLowerCase().includes(catBrand.toLowerCase()))
      ?(catBrand+' · '+rawTitle):rawTitle;
    const stock=p.stock===null?null:Number.isSafeInteger(p.stock)&&p.stock>=0?p.stock:0;
    const inStock=p.in_stock===true&&(stock===null||stock>0);
    const input_required=Boolean(p.requires_arguments);
    const manual=input_required||String(p.product_type||'').toLowerCase()==='activation';
    const desc=typeof p.description==='string'?p.description:'';
    const spec=extractSpec({name:title,description:desc,warranty_days:null});
    let priceStr='';
    try{priceStr=(dsMoney(p.price)/100).toFixed(2)}catch{priceStr=''}
    return {
      source:'ds',id:p.id,name:title.slice(0,120),category:cat,price:priceStr,currency:'USD',
      stock,in_stock:inStock,warranty_days:null,
      delivery:manual?'manual':'instant',may_wait:false,input_required,spec
    };
  }).filter(p=>p.name&&p.price);
}
function usableDs(p){
  if(p==null||p.input_required||!Number.isSafeInteger(p.id)||p.id<=0||typeof p.name!=='string')return false;
  try{return dsQuote(p,1)>0}catch{return false}
}
function addDs(id,priceCents){
  const g=catalog().find(g=>g.offers.some(x=>x.source==='ds'&&x.id===id));
  publish(g?.id,priceCents);
}
async function inspectDs({productsOnly=false}={}){
  const t0=Date.now();
  ds.lastPollAt=t0;
  try{
    if(!productsOnly||!ds.balAt||Date.now()-ds.balAt>=30000){
      const me=await dsRead('me');
      if(me.currency!=='USD')throw Error('Currency');
      dsMoney(me.balance);
      ds.balance=(dsMoney(me.balance)/100).toFixed(2);
      ds.currency='USD';
      ds.balAt=Date.now();
    }
    const reply=await dsRead('products');
    const list=Array.isArray(reply)?reply:(Array.isArray(reply?.products)?reply.products:null);
    if(!list)throw Error('Invalid list');
    ds.catalog=normalizeDs(list);
    ds.errCount=0;ds.updated=Date.now();ds.latencyMs=Date.now()-t0;
    ds.status='Read only · '+ds.catalog.length+' products';
    return {ok:true};
  }catch{
    ds.errCount++;ds.latencyMs=Date.now()-t0;
    const limited=ds.until>Date.now();
    if(ds.errCount>=5&&!limited){ds.catalog=[];ds.updated=0;ds.balance=null}
    ds.status=limited?'Rate limited (cached)':'Transient retry ('+ds.errCount+')';
    return {ok:false,rateLimited:limited};
  }
}

// Toolverio Reseller API v1.0 contract (https://api.toolverio.com). Read-only in preview.
// Rate limit: 60 req/min per key. 5 wrong keys/min locks IP for 15 min -> halt on 401/403!
const tvr={status:'Not connected',catalog:[],balance:null,currency:'USDT',until:0,updated:0,latencyMs:0,errCount:0,balAt:0,lastPollAt:0,rateLimitRemaining:null};
function tvrMoney(val){
  const s=typeof val==='number'&&Number.isFinite(val)&&val>=0?String(val):typeof val==='string'?val.trim():'';
  if(!/^\d{1,10}(?:\.\d{1,6})?$/.test(s))throw Error('Invalid USDT amount');
  const [whole,frac='']=s.split('.');
  const tail=frac.padEnd(6,'0');
  const base=Number(whole)*100+Number(tail.slice(0,2));
  const rem=Number(tail.slice(2));
  const centsVal=base+(rem>0?1:0);
  if(!Number.isSafeInteger(centsVal))throw Error('Invalid USDT amount');
  return centsVal;
}
function tvrQuote(p,q){
  if(!p||!Number.isSafeInteger(q)||q<1||q<p.min_qty||q>p.max_qty||p.currency!=='USDT'||p.in_stock!==true||
    (p.stock!==null&&(!Number.isSafeInteger(p.stock)||p.stock<q)))throw Error('Unavailable');
  let unit=tvrMoney(p.price);
  if(Array.isArray(p.bulk_prices)){
    for(const t of p.bulk_prices){
      if(Number.isSafeInteger(t?.min_qty)&&q>=t.min_qty)unit=Math.min(unit,tvrMoney(t.unit_price));
    }
  }
  if(unit<=0||!Number.isSafeInteger(q*unit))throw Error('Invalid price');
  return q*unit;
}
// Pure order payload builder. Preview never sends POST /v1/orders.
function tvrPayload(p,quantity,ref,fields={}){
  tvrQuote(p,quantity);
  if(!/^[a-z0-9._:-]{8,64}$/i.test(ref||'')||typeof p.id!=='string'||!/^[a-z0-9_-]{1,64}$/i.test(p.id))throw Error('Invalid reference');
  const body={product_id:p.id,quantity};
  if(p.input_required){
    if(!fields||typeof fields!=='object')throw Error('Missing required fields');
    body.fields={...fields};
  }
  return {path:'/v1/orders',headers:{'Idempotency-Key':ref},body};
}
// Pure response mapper for reconciliation. Never exposes delivered items or notes.
function tvrResult(raw,req){
  if(!raw||typeof raw!=='object')return {state:'Review'};
  if(raw.ok===false&&raw.error&&typeof raw.error==='object'){
    const code=typeof raw.error.code==='string'?raw.error.code:'unknown';
    if(code==='rate_limited')return {state:'Rate limited',reason:code};
    if(code==='idempotency_conflict')return {state:'Look up original key',reason:code};
    if(['invalid_key','key_revoked','account_pending','account_disabled','product_not_found','order_not_found','invalid_request','qty_out_of_range','missing_fields','insufficient_balance','out_of_stock'].includes(code))
      return {state:'Rejected',reason:code};
    return {state:'Review',reason:code};
  }
  const o=raw.order;
  if(!o||typeof o.code!=='string'||!/^[a-z0-9_-]{3,64}$/i.test(o.code)||
    (req?.code!=null&&o.code!==req.code))return {state:'Review'};
  const st=typeof o.status==='string'?o.status.toLowerCase():'';
  if(st==='delivered')return {state:'Delivered'};
  if(st==='processing'||st==='pending')return {state:'Pending',pending:true,nextCheck:Date.now()+(st==='processing'?3000:90000)};
  if(st==='refunded')return {state:'Supplier refunded'};
  return {state:'Review'};
}
async function lookupTvr(ref,read=tvrRead){
  const code=typeof ref==='string'?ref.trim():'';
  if(!/^[a-z0-9_-]{3,64}$/i.test(code))throw Error('Invalid order code');
  const raw=await read('orders/'+code);
  if(!raw||raw.ok!==true||raw.order?.code!==code)throw Error('Order mismatch');
  const result=tvrResult(raw,{code});
  if(result.state==='Review')return {code,state:'Review'};
  const o=raw.order;
  return {
    code:o.code,productId:o.product_id,state:result.state,
    quantity:Number.isSafeInteger(o.quantity)?o.quantity:1,
    total:o.total!=null?String(o.total):null,
    pending:!!result.pending,
    createdAt:o.created_at&&Number.isFinite(Date.parse(o.created_at))?new Date(o.created_at).toISOString():null
  };
}
async function tvrRead(resource){
  if(!env.TOOLVERIO_KEY||!/^(balance|products|orders\/(?:by-idempotency\/)?[a-z0-9._:-]{3,64})$/i.test(resource)||resource.endsWith('/..')||resource.endsWith('/.'))throw Error('Invalid lookup');
  if(Date.now()<tvr.until)throw Error('Rate limited');
  const r=await fetch('https://api.toolverio.com/v1/'+resource,{
    method:'GET',headers:{Authorization:'Bearer '+env.TOOLVERIO_KEY},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  const rem=Number(r.headers.get('x-ratelimit-remaining'));
  if(Number.isFinite(rem)){
    tvr.rateLimitRemaining=rem;
    if(rem<=6)tvr.until=Math.max(tvr.until,Date.now()+15000);
  }
  if(r.status===401||r.status===403){
    // Stop immediately to avoid 5 wrong keys/min IP lockout (15 min)
    tvr.until=Date.now()+900000;
    throw Error('Auth rejected');
  }
  if(r.status===429){
    tvr.until=applyRetryHeader(r.headers);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Check Toolverio connection');
  return r.json();
}
function normalizeTvr(list){
  return list.filter(p=>p&&typeof p.id==='string'&&p.id.trim()&&typeof p.name==='string'&&p.name.trim()&&p.currency==='USDT').map(p=>{
    const name=p.name.trim().slice(0,120);
    const cat=typeof p.category==='string'?p.category.trim():'';
    const stock=p.stock===null?null:Number.isSafeInteger(p.stock)&&p.stock>=0?p.stock:0;
    const inStock=p.in_stock===true&&(stock===null||stock>0);
    const reqFields=Array.isArray(p.required_fields)?p.required_fields.filter(Boolean):[];
    const input_required=reqFields.length>0;
    const manual=input_required||String(p.delivery||'').toLowerCase()==='manual';
    const desc=typeof p.description==='string'?p.description:'';
    const spec=extractSpec({name,description:desc,warranty_days:null});
    let priceStr='';
    try{priceStr=(tvrMoney(p.unit_price)/100).toFixed(2)}catch{priceStr=''}
    return {
      source:'tvr',id:p.id.trim(),name,category:cat,price:priceStr,currency:'USDT',
      stock,in_stock:inStock,
      min_qty:Number.isSafeInteger(p.min_qty)&&p.min_qty>=1?p.min_qty:1,
      max_qty:Number.isSafeInteger(p.max_qty)&&p.max_qty>=1?p.max_qty:100,
      bulk_prices:Array.isArray(p.bulk_prices)?p.bulk_prices:[],
      warranty_days:null,delivery:manual?'manual':'instant',may_wait:false,input_required,spec
    };
  }).filter(p=>p.id&&p.name&&p.price);
}
function usableTvr(p){
  if(p==null||p.input_required||typeof p.id!=='string'||!p.id||typeof p.name!=='string')return false;
  try{return tvrQuote(p,1)>0}catch{return false}
}
function addTvr(id,priceCents){
  const g=catalog().find(g=>g.offers.some(x=>x.source==='tvr'&&x.id===id));
  publish(g?.id,priceCents);
}
async function inspectTvr({productsOnly=false}={}){
  const t0=Date.now();
  tvr.lastPollAt=t0;
  try{
    if(!productsOnly||!tvr.balAt||Date.now()-tvr.balAt>=30000){
      const bal=await tvrRead('balance');
      if(bal.currency!=='USDT')throw Error('Currency');
      tvrMoney(bal.balance);
      tvr.balance=(tvrMoney(bal.balance)/100).toFixed(2);
      tvr.currency='USDT';
      tvr.balAt=Date.now();
    }
    const reply=await tvrRead('products');
    if(!Array.isArray(reply?.products))throw Error('Invalid list');
    tvr.catalog=normalizeTvr(reply.products);
    tvr.errCount=0;tvr.updated=Date.now();tvr.latencyMs=Date.now()-t0;
    tvr.status='Read only · '+tvr.catalog.length+' products';
    return {ok:true};
  }catch{
    tvr.errCount++;tvr.latencyMs=Date.now()-t0;
    const limited=tvr.until>Date.now();
    if(tvr.errCount>=5&&!limited){tvr.catalog=[];tvr.updated=0;tvr.balance=null}
    tvr.status=limited?'Paused / rate limited (cached)':'Transient retry ('+tvr.errCount+')';
    return {ok:false,rateLimited:limited};
  }
}

// Tiger Store Reseller API v1.3 contract (https://bot-production-36e9d811.up.railway.app/api/v1).
// Curated allowlist only: keeps out low-quality, mismatched, sketchy-link, and Vibi-wrapper SKUs.
const TIGER_ALLOWED_IDS=new Set([
  'p_0c4b0da6216599ac0bcb8c8a', // Gemini Plus 12 Months (Link) — 1h hold + India VPN/card note
  'p_ee8fc8d28af4f1ce39a9409b', // Link Gemini Plus 12M (Need Card) — 24h hold
  'p_269a550eeb1be80b25717787', // ChatGPT Plus 1M - UPI - Gmail (W1D)
  'p_8f55c607530c55efbec670b3', // ChatGPT Business shared 1M (25DW)
  'p_12a0a1dabb78e2c0ce2d227b', // ChatGPT Plus w/ email access 1M (25DW)
  'p_a4377cf0e35119c8ccd53d56', // Duolingo Super Family 1 Year Slot (FW, auto link)
  'p_70db7576bf246b6fe4944fb4', // CapCut Team Admin +4 Seats 1600 Credits
  'p_f233fdbc2bc7118a598c111b', // Surfshark VPN 1M (FW)
  'p_887b8fba68227a3016ce4a9e', // Surfshark VPN 2M (FW)
  'p_7a2fb97330ed459f4fd31c5a', // NordVPN 10 Devices 3M (FW)
  'p_f4cd52de1091f5dc670b9123', // Muse AI 4B Token (NW, beats current cost)
  'p_16542cad7e02e2387aea1c18', // Notion Education Plus 12M (beats current cost)
  'p_32b50d90d286c574d19b2569', // Adobe Express 4M (FW, no card)
  'p_eab8a4d8248f94d8d17dbe2d', // Adobe Full App 1M (30DW)
  'p_b47cf5d5896bc23412838234', // Figma Pro Edu 1Y (7DW)
  'p_6f8637cfbae071c62f22f0e1', // Framer Pro 12M (FW)
  'p_f2117734db7fd27c69b54022', // Veo3 45K Credits (W25D, deep failover)
  'p_58be271e79e60c7fcb972404', // Coursera Premium 12M (failover)
  'p_aad916d66e5d1f5f6547294c', // Microsoft Office 365 E3 (failover)
  'p_d674121fd38470e0887f4c17', // iLovePDF Premium 1Yr (failover)
  'p_b0f53d9289985ff3af48cda4'  // ExpressVPN 1M (failover)
]);
const tiger={status:'Not connected',catalog:[],balance:null,currency:'USD',until:0,updated:0,latencyMs:0,errCount:0,balAt:0,lastPollAt:0,keyExpiresAt:null,discountPct:0};
function tigerMoney(val){
  if(!Number.isSafeInteger(val)||val<0)throw Error('Invalid USD cents');
  return val;
}
function tigerQuote(p,q){
  if(!p||!Number.isSafeInteger(q)||q<1||q<p.min_qty||q>p.max_qty||p.currency!=='USD'||p.in_stock!==true||
    (p.stock!==null&&(!Number.isSafeInteger(p.stock)||p.stock<q)))throw Error('Unavailable');
  const unit=dollars(p.price);
  if(unit<=0||!Number.isSafeInteger(q*unit))throw Error('Invalid price');
  return q*unit;
}
// Pure order payload builder. Live POST /api/v1/orders runs strictly through fulfill.cjs when enabled.
function tigerPayload(p,quantity,ref){
  tigerQuote(p,quantity);
  if(!/^[a-z0-9._:-]{8,64}$/i.test(ref||'')||typeof p.id!=='string'||!/^p_[a-z0-9_-]{4,64}$/i.test(p.id))throw Error('Invalid reference');
  return {path:'/orders',headers:{'Idempotency-Key':ref},body:{product_id:p.id,quantity}};
}
// Pure response mapper for reconciliation. Never exposes delivered items or credentials.
function tigerResult(raw,req){
  if(!raw||typeof raw!=='object')return {state:'Review'};
  if(raw.error){
    const code=String(raw.error||'unknown');
    if(code==='rate_limited')return {state:'Rate limited',reason:code};
    if(code==='idempotency_conflict')return {state:'Look up original key',reason:code};
    if(['invalid_request','unauthorized','not_found','insufficient_balance','quote_unavailable_or_changed'].includes(code))
      return {state:'Rejected',reason:code};
    return {state:'Review',reason:code};
  }
  const id=typeof raw.id==='string'?raw.id:'';
  if(!/^[a-z0-9_-]{3,64}$/i.test(id)||(req?.id!=null&&id!==req.id))return {state:'Review'};
  const st=typeof raw.status==='string'?raw.status.toLowerCase():'';
  if(st==='delivered')return {state:'Delivered'};
  if(st==='processing'||st==='pending')return {state:'Pending',pending:true,nextCheck:Date.now()+6000};
  return {state:'Review'};
}
async function lookupTiger(ref,read=tigerRead){
  const id=typeof ref==='string'?ref.trim():'';
  if(!/^[a-z0-9_-]{3,64}$/i.test(id))throw Error('Invalid order ID');
  const raw=await read('orders/'+id);
  if(!raw||raw.id!==id)throw Error('Order mismatch');
  const result=tigerResult(raw,{id});
  if(result.state==='Review')return {id,state:'Review'};
  return {
    id:raw.id,productId:raw.product_id,state:result.state,
    quantity:Number.isSafeInteger(raw.quantity)?raw.quantity:1,
    total:Number.isSafeInteger(raw.total_cents)?(raw.total_cents/100).toFixed(2):null,
    pending:!!result.pending,
    createdAt:raw.created_at&&Number.isFinite(Date.parse(raw.created_at))?new Date(raw.created_at).toISOString():null
  };
}
async function tigerRead(resource,query){
  if(!env.TIGER_KEY||!/^(me|balance|pricing|products|orders\/[a-z0-9_-]{3,64})$/i.test(resource)||resource.endsWith('/..')||resource.endsWith('/.'))throw Error('Invalid lookup');
  if(Date.now()<tiger.until)throw Error('Rate limited');
  let qs='';
  if(resource==='products'&&query&&typeof query==='object'){
    const sp=new URLSearchParams();
    sp.set('limit',String(Math.min(1000,Math.max(1,Number(query.limit)||500))));
    if(typeof query.after==='string'&&query.after.trim())sp.set('after',query.after.trim());
    qs='?'+sp.toString();
  }
  const r=await fetch('https://bot-production-36e9d811.up.railway.app/api/v1/'+resource+qs,{
    method:'GET',headers:{Authorization:'Bearer '+env.TIGER_KEY},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if(r.status===401||r.status===403){
    // Expired/revoked 90-day key: pause 15 min rather than hammering.
    tiger.until=Date.now()+900000;
    throw Error('Auth rejected');
  }
  if(r.status===429){
    tiger.until=applyRetryHeader(r.headers);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Check Tiger connection');
  return r.json();
}
function normalizeTiger(list){
  return list.filter(p=>p&&typeof p.id==='string'&&TIGER_ALLOWED_IDS.has(p.id.trim())&&typeof p.name==='string'&&p.name.trim()&&p.currency==='USD'&&Number.isSafeInteger(p.price_cents)&&p.price_cents>0).map(p=>{
    const id=p.id.trim();
    const name=p.name.trim().slice(0,120);
    const cat=typeof p.family==='string'?p.family.trim():'';
    const stock=p.stock===null?null:Number.isSafeInteger(p.stock)&&p.stock>=0?p.stock:0;
    const inStock=p.available===true&&(stock===null||stock>0);
    const wText=typeof p.warranty==='string'?p.warranty.trim():'';
    const wDays=Number.isSafeInteger(p.warranty_seconds)&&p.warranty_seconds>=86400?Math.floor(p.warranty_seconds/86400)
      :/^no\s+warranty$/i.test(wText)||/^nw$/i.test(wText)?0:null;
    const desc=[wText,typeof p.description==='string'?p.description:''].filter(Boolean).join('\n');
    const spec=extractSpec({name,description:desc,warranty_days:wDays});
    return {
      source:'tiger',id,name,category:cat,price:(tigerMoney(p.price_cents)/100).toFixed(2),currency:'USD',
      stock,in_stock:inStock,min_qty:1,max_qty:100,warranty_days:wDays,
      delivery:'instant',may_wait:false,input_required:false,description:desc,spec
    };
  });
}
function usableTiger(p){
  if(p==null||p.input_required||typeof p.id!=='string'||!p.id||typeof p.name!=='string')return false;
  try{return tigerQuote(p,1)>0}catch{return false}
}
function addTiger(id,priceCents){
  const g=catalog().find(g=>g.offers.some(x=>x.source==='tiger'&&x.id===id));
  publish(g?.id,priceCents);
}
async function inspectTiger({productsOnly=false}={}){
  const t0=Date.now();
  tiger.lastPollAt=t0;
  try{
    if(!productsOnly||!tiger.balAt||Date.now()-tiger.balAt>=30000){
      const me=await tigerRead('me');
      if(me.currency!=='USD')throw Error('Currency');
      tiger.balance=(tigerMoney(me.balance_cents)/100).toFixed(2);
      tiger.currency='USD';
      tiger.keyExpiresAt=typeof me.key_expires_at==='string'?me.key_expires_at:null;
      tiger.balAt=Date.now();
      const pr=await tigerRead('pricing').catch(()=>null);
      if(Number.isSafeInteger(pr?.discount_percent))tiger.discountPct=pr.discount_percent;
    }
    const all=[];let after=null;
    for(let page=0;page<5;page++){
      const reply=await tigerRead('products',after?{limit:500,after}:{limit:500});
      if(!Array.isArray(reply?.products))throw Error('Invalid list');
      all.push(...reply.products);
      if(!reply.has_more||!reply.next_cursor)break;
      after=String(reply.next_cursor);
    }
    tiger.catalog=normalizeTiger(all);
    tiger.errCount=0;tiger.updated=Date.now();tiger.latencyMs=Date.now()-t0;
    tiger.status='Read only · '+tiger.catalog.length+' curated';
    return {ok:true};
  }catch{
    tiger.errCount++;tiger.latencyMs=Date.now()-t0;
    const limited=tiger.until>Date.now();
    if(tiger.errCount>=5&&!limited){tiger.catalog=[];tiger.updated=0;tiger.balance=null}
    tiger.status=limited?'Paused / auth or rate limit (cached)':'Transient retry ('+tiger.errCount+')';
    return {ok:false,rateLimited:limited};
  }
}

// Bunny AI Reseller API v1 contract (https://bunnytoolsbot.tech).
// Curated allowlist only: excludes all SMM fake engagement & proxy SKUs.
// Note: Bunny has no Idempotency-Key or order lookup; fulfill.cjs sends uncertain failures to Review.
const BUNNY_ALLOWED_IDS=new Set([
  2,   // Hotmail Good Quality
  11,  // Spotify Premium 3M Redeem Link
  13,  // Adobe Express 1Y Coupon
  14,  // Surfshark VPN 2M Coupon
  26,  // Microsoft 365 Enterprise Account
  29,  // Outlook Mails Good Quality
  33,  // ElevenLabs 100K Credits 1M FW
  34,  // Eleven Reader Ultra 12M Coupon
  35,  // iLovePDF Premium 1Y Account
  36,  // Apple Music 5M Activation Link
  38,  // Notion Business 3M Coupon
  40,  // LinkedIn Career 3M
  41,  // Amazon Prime Video 6M
  44,  // Figma Pro Edu Account
  45,  // Crunchyroll Premium 1M Link
  52,  // Amazon Prime Video 1M
  53,  // NordVPN 3M Accounts
  56,  // Genuine Windows 10/11 Pro Activation Key
  58,  // JetBrains Edu 12M
  59,  // Coursera Premium 12M (NW)
  62,  // Google Mail Accounts - High Quality
  63,  // Google Veo 3 Ultra 45k Credits 30D
  80,  // Grok Premium 30D Private Account
  81,  // ElevenLabs 500K Credits 1M FW
  82,  // ElevenLabs 1M Credits 1M FW
  91,  // Notion Plus 12M Account
  99,  // Udemy Personal Account 1M Private
  106, // GitHub Student Developer Pack 2Y
  151, // Adobe Express 6M Promo Link
  152, // Picsart Pro 6M
  165, // NordVPN 30D
  184, // Proton VPN 30D
  224, // Spotify Premium 4M Ready Account
  226  // CapCut Pro 1M 4600 AI Credits
]);
const bunny={status:'Not connected',catalog:[],balance:null,currency:'USD',until:0,updated:0,latencyMs:0,errCount:0,balAt:0,lastPollAt:0};
function bunnyQuote(p,q){
  if(!p||!Number.isSafeInteger(q)||q<1||p.currency!=='USD'||p.in_stock!==true||
    (p.stock!==null&&(!Number.isSafeInteger(p.stock)||p.stock<q)))throw Error('Unavailable');
  const unit=dollars(p.price);
  if(unit<=0||!Number.isSafeInteger(q*unit))throw Error('Invalid price');
  return q*unit;
}
async function bunnyRead(resource){
  if(!env.BUNNY_KEY||!/^(profile|products|stock\/\d{1,8})$/i.test(resource))throw Error('Invalid lookup');
  if(Date.now()<bunny.until)throw Error('Rate limited');
  const r=await fetch('https://bunnytoolsbot.tech/api/v1/'+resource,{
    method:'GET',headers:{'X-API-Key':env.BUNNY_KEY},redirect:'error',signal:AbortSignal.timeout(20000)
  });
  if(r.status===401||r.status===403){
    bunny.until=Date.now()+900000;
    throw Error('Auth rejected');
  }
  if(r.status===429){
    bunny.until=applyRetryHeader(r.headers);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Check Bunny connection');
  return r.json();
}
function normalizeBunny(list){
  return list.filter(p=>p&&Number.isSafeInteger(Number(p.product_id))&&BUNNY_ALLOWED_IDS.has(Number(p.product_id))&&
    typeof p.name==='string'&&p.name.trim()&&String(p.category||'').toLowerCase()!=='smm services'&&
    Number.isFinite(Number(p.base_price))&&Number(p.base_price)>0).map(p=>{
    const id=Number(p.product_id);
    const name=p.name.trim().replace(/\s+/g,' ').slice(0,120);
    const cat=typeof p.category==='string'?p.category.trim():'';
    const stock=Number.isSafeInteger(Number(p.stock_count))&&Number(p.stock_count)>=0?Number(p.stock_count):0;
    const rawDesc=typeof p.description==='string'?p.description.replace(/<tg-emoji[^>]*>.*?<\/tg-emoji>/gi,'').replace(/<[^>]+>/g,'').trim():'';
    const wDays=/\b(nw|no warranty)\b/i.test(name+' '+rawDesc)?0:/\bfw\b|\bfull warranty\b/i.test(name+' '+rawDesc)?30:null;
    const spec=extractSpec({name,description:rawDesc,warranty_days:wDays});
    return {
      source:'bunny',id,name,category:cat,price:Number(p.base_price).toFixed(2),currency:'USD',
      stock,in_stock:stock>0,min_qty:1,max_qty:100,warranty_days:wDays,
      delivery:'instant',may_wait:false,input_required:false,description:rawDesc,spec
    };
  });
}
function usableBunny(p){
  if(p==null||p.input_required||!Number.isSafeInteger(p.id)||typeof p.name!=='string')return false;
  try{return bunnyQuote(p,1)>0}catch{return false}
}
function addBunny(id,priceCents){
  const g=catalog().find(g=>g.offers.some(x=>x.source==='bunny'&&x.id===Number(id)));
  publish(g?.id,priceCents);
}
async function inspectBunny({productsOnly=false}={}){
  const t0=Date.now();
  bunny.lastPollAt=t0;
  try{
    if(!productsOnly||!bunny.balAt||Date.now()-bunny.balAt>=60000){
      const prof=await bunnyRead('profile');
      if(prof?.success===true&&Number.isFinite(Number(prof.balance))){
        bunny.balance=Number(prof.balance).toFixed(2);
        bunny.currency='USD';
        bunny.balAt=Date.now();
      }
    }
    const reply=await bunnyRead('products');
    if(!Array.isArray(reply?.products))throw Error('Invalid list');
    bunny.catalog=normalizeBunny(reply.products);
    bunny.errCount=0;bunny.updated=Date.now();bunny.latencyMs=Date.now()-t0;
    bunny.status='Read only · '+bunny.catalog.length+' curated';
    return {ok:true};
  }catch{
    bunny.errCount++;bunny.latencyMs=Date.now()-t0;
    const limited=bunny.until>Date.now();
    if(bunny.errCount>=5&&!limited){bunny.catalog=[];bunny.updated=0;bunny.balance=null}
    bunny.status=limited?'Paused / auth or rate limit (cached)':'Transient retry ('+bunny.errCount+')';
    return {ok:false,rateLimited:limited};
  }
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
let blockedUntil=0,batLatencyMs=0,batErrCount=0;
function applyRetryHeader(headers){
  return Date.now()+sharedRetryAfterMs(headers?.get?.('retry-after'),60000,300000);
}
async function batRead(kind,id){
  if(!env.STOREBAT_KEY||!['products','quote','status'].includes(kind))throw Error('Read only');
  if(Date.now()<blockedUntil)throw Error('Rate limited');
  const [url,data]=batRequest(kind,id);
  const r=await fetch('https://storebat.sarl/api/reseller'+url,{
    method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'X-Reseller-Key':env.STOREBAT_KEY,'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  if(r.status===429){
    blockedUntil=applyRetryHeader(r.headers);
    throw Error('Rate limited');
  }
  if(!r.ok)throw Error('Supplier unavailable');
  return r.json();
}
let batCatalog=[],batUpdated=0;
function listingFor(g){return db.products.find(p=>p.routed&&p.id===g.id)}
function catalog(){
  // Always compute fresh from live supplier arrays so cost increases close checkout immediately (zero stale cache risk).
  const safeParse=(fn,v)=>{try{return v===null?null:fn(v)}catch{return null}};
  const plans=[],now=Date.now();
  if(now-hmk.updated<180000){
    const hmkBal=safeParse(dollars,hmk.balance);
    for(const p of hmk.catalog){
      const cost=usable(p)?hmkQuote(p,1):null;
      const spec=p.spec||extractSpec(p);
      plans.push({...p,spec,description:'',source:'hmk',cost,funded:hmkBal===null||cost===null||cost<=hmkBal});
    }
  }
  if(now-assm.updated<180000){
    const assmBal=safeParse(v=>assmMoney(v,'floor'),assm.balance);
    for(const p of assm.catalog){
      const cost=usableAssm(p)?assmQuote(p,1):null;
      plans.push({...p,source:'assm',cost,funded:assmBal===null||cost===null||cost<=assmBal});
    }
  }
  if(now-ds.updated<180000){
    const dsBal=safeParse(dsMoney,ds.balance);
    for(const p of ds.catalog){
      const cost=usableDs(p)?dsQuote(p,1):null;
      plans.push({...p,source:'ds',cost,funded:dsBal===null||cost===null||cost<=dsBal});
    }
  }
  if(now-tvr.updated<180000){
    const tvrBal=safeParse(tvrMoney,tvr.balance);
    for(const p of tvr.catalog){
      const cost=usableTvr(p)?tvrQuote(p,1):null;
      plans.push({...p,source:'tvr',cost,funded:tvrBal===null||cost===null||cost<=tvrBal});
    }
  }
  if(now-tiger.updated<180000){
    const tigerBal=safeParse(dollars,tiger.balance);
    for(const p of tiger.catalog){
      const cost=usableTiger(p)?tigerQuote(p,1):null;
      plans.push({...p,source:'tiger',cost,funded:tigerBal===null||cost===null||cost<=tigerBal});
    }
  }
  if(now-bunny.updated<180000){
    const bunnyBal=safeParse(dollars,bunny.balance);
    for(const p of bunny.catalog){
      const cost=usableBunny(p)?bunnyQuote(p,1):null;
      plans.push({...p,source:'bunny',cost,funded:bunnyBal===null||cost===null||cost<=bunnyBal});
    }
  }
  if(now-batUpdated<180000)plans.push(...batCatalog);
  const grouped=groupOffers(plans);
  const prodById=new Map(db.products.filter(p=>p.routed).map(p=>[p.id,p]));
  for(const g of grouped){
    const listing=prodById.get(g.id);
    if(!listing)continue;
    const blocked=Array.isArray(listing.blockedSources)&&listing.blockedSources.length?new Set(listing.blockedSources):null;
    const pin=listing.supplierPin||'';
    if(!blocked&&!pin)continue;
    let eligible=(g.offers||[]).filter(o=>(!blocked||!blocked.has(o.source))&&o.in_stock&&Number.isSafeInteger(o.cost)&&o.cost>0&&!o.input_required);
    if(pin){
      const pinned=eligible.filter(o=>o.source===pin);
      if(pinned.length)eligible=pinned;
    }
    if(!eligible.length){
      if(blocked){g.best=null;g.inStock=false;}
      continue;
    }
    eligible.sort((a,b)=>a.cost-b.cost);
    g.best=eligible[0];
    g.inStock=true;
    g.manual=Boolean(g.best.delivery==='manual'||g.best.manual);
  }
  return grouped;
}
function notifyAdminDeposit(topup){
  const adminChat=primaryAdminId();
  if(!env.TELEGRAM_BOT_TOKEN||!adminChat||!topup)return;
  const bals=[];
  if(env.HMK_KEY)bals.push('HMK: '+(hmk.balance??'—'));
  if(env.ASSM_KEY)bals.push('ASSM: '+(assm.balance??'—'));
  if(env.DIGITSPOT_KEY)bals.push('DS: '+(ds.balance??'—'));
  if(env.TOOLVERIO_KEY)bals.push('TVR: '+(tvr.balance??'—'));
  if(env.TIGER_KEY)bals.push('TIGER: '+(tiger.balance??'—'));
  if(env.BUNNY_KEY)bals.push('BUNNY: '+(bunny.balance??'—'));
  if(env.STOREBAT_KEY)bals.push('BAT: quote');
  const ad=ui.createDoc(false);
  ad.title('deposit','New Deposit Credited');
  ad.nl(2).block(b=>{
    b.icon('dollar').bold('Amount: ').bold(fmtUsdt(topup.amountCents));
    b.nl().icon('wallet').bold('Method: ').add(String(topup.network||topup.method||'USDT'));
    b.nl().icon('receipt').bold('ID: ').code(String(topup.id||''));
    if(bals.length)b.nl().icon('chart').bold('Suppliers: ').add(bals.join(' | '));
  });
  ad.nl(2).icon('info').add('Top up your cheapest supplier wallet now if balance is low.');
  const rm=renderMessage(ad.build([]),true);
  tg('sendMessage',{chat_id:adminChat,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
}
async function verifyCustomerTopup(owner,method,ref){
  const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
  const rtl=lang==='ar';
  const ltr=s=>ui.isoLtr(s,lang);
  const btn=(key,label,data,style)=>({key,label,data,style});
  const home=[btn('home',l('Home','Accueil'),'home','primary')];
  const back=[btn('back',l('Back','Retour'),'topup:'+method,'primary')];
  const notice=(iconKey,title,body,buttons)=>{
    const d=ui.createDoc(rtl);
    d.title(iconKey,title);
    d.nl(2).block(b=>b.icon('info').add(body));
    return d.build(buttons);
  };
  if(store.isBlocked(owner))return screen(owner,'home');
  if(!VALID_PAY_METHODS.has(method))return notice('alert',l('Verification failed','Échec de vérification'),l('Invalid payment method.','Méthode invalide.','طريقة الدفع غير صالحة.'),[home]);
  if(method==='bybit'?!bybitTopupsEnabled():!topupsEnabled())return screen(owner,'wallet');
  if(!verifyLimiter.allow(owner)){
    return notice('clock',l('Too many attempts','Trop de tentatives','محاولات كثيرة'),l('Please wait a minute before trying again.','Patiente une minute avant de réessayer.','يُرجى الانتظار دقيقة قبل المحاولة مجددًا.'),[back,home]);
  }
  let res;
  try{
    res=method==='binance_pay'
      ?await binance.verifyPayTransfer(ref)
      :method==='bybit'
        ?await bybit.verifyInternalTransfer(ref)
        :await binance.verifyChainDeposit(ref,method);
  }catch(e){
    const msg=e.message==='Rate limited'
      ?l('Verification busy. Please retry in a minute.','Vérification occupée. Réessaie dans une minute.','الخدمة مشغولة حاليًا، أعد المحاولة بعد دقيقة.')
      :l('Could not check payment right now. Try again shortly.','Impossible de vérifier pour le moment. Réessaie bientôt.','تعذّر التحقق حاليًا، أعد المحاولة بعد قليل.');
    return notice('alert',l('Verification failed','Échec de vérification'),msg,[back,home]);
  }
  if(!res.ok){
    const reasons={
      invalid_ref:l('Invalid reference format. Check your Order ID or TxID and try again.','Format invalide. Vérifie ton Order ID ou TxID.','صيغة المعرّف غير صحيحة، تحقق من رقم الطلب أو TxID وأعد المحاولة.'),
      not_found:l('Payment not found yet. Wait a moment and try again.','Paiement introuvable pour le moment. Patiente puis réessaie.','لم يُعثر على العملية بعد، انتظر قليلًا وأعد المحاولة.'),
      confirming:l('Deposit detected and waiting for network confirmation. Retry in 1–2 minutes.','Dépôt détecté, en attente de confirmation réseau. Réessaie dans 1 à 2 minutes.','تم رصد الإيداع وهو بانتظار التأكيد على الشبكة، أعد المحاولة بعد دقيقة أو دقيقتين.'),
      wrong_network:l('Transaction network does not match your selection.','Le réseau ne correspond pas à ton choix.','شبكة المعاملة لا تطابق الشبكة المختارة.'),
      wrong_address:l('Transaction destination does not match the deposit address.','L’adresse de destination ne correspond pas.','عنوان الاستلام لا يطابق عنوان الإيداع.'),
      method_not_configured:l('This deposit method is temporarily unavailable.','Cette méthode est temporairement indisponible.','طريقة الإيداع هذه غير مفعّلة حاليًا.'),
      missing_timestamp:l('Could not verify transaction timestamp. Contact support.','Horodatage introuvable. Contacte le support.','تعذّر التحقق من وقت العملية، تواصل مع الدعم.'),
      too_old:l('This transaction is too old to be claimed automatically.','Cette transaction est trop ancienne.','هذه العملية قديمة ولا يمكن اعتمادها تلقائيًا.')
    };
    const title=res.pending?l('Deposit pending','Dépôt en cours'):l('Verification failed','Échec de vérification');
    return notice(res.pending?'clock':'alert',title,reasons[res.reason]||reasons.not_found,[[btn('check',l('Try again','Réessayer','أعد المحاولة'),'verify:'+method,'primary')],back,home]);
  }
  if(store.isRefClaimed(res.claimKeys)){
    return notice('alert',l('Verification failed','Échec de vérification'),l('This transaction has already been credited.','Cette transaction a déjà été créditée.','تم اعتماد هذه العملية وشحن رصيدها مسبقًا.'),[[btn('wallet',l('Wallet','Portefeuille','المحفظة'),'wallet')],home]);
  }
  const invCheck=store.matchTopupIntent({owner,method:res.method,actualAmountCents:res.amountCents,txTime:res.txTime,strict:Boolean(db.settings.invoiceStrictMode)});
  if(!invCheck.ok){
    const invMsg=invCheck.reason==='no_invoice'
      ?l('Open the deposit screen first to generate an invoice before verifying.','Ouvre d’abord l’écran de dépôt pour créer une facture.','افتح صفحة الإيداع أولًا لإنشاء فاتورة قبل التحقق.')
      :l('Transfer time or amount does not match your active invoice.','Le montant ou la date ne correspond pas à ta facture active.','المبلغ أو وقت العملية لا يطابق الفاتورة الحالية.');
    return notice('alert',l('Invoice required','Facture requise','يلزم فاتورة مطابقة'),invMsg,[[btn('back',l('Open deposit','Ouvrir le dépôt','فتح الإيداع'),'topup:'+method,'primary')],home]);
  }
  const topup=store.claimTopup({
    owner,method:res.method,network:res.network,amountCents:res.amountCents,
    refId:res.refId,binanceTxId:res.binanceTxId,txTime:res.txTime,claimKeys:res.claimKeys
  });
  if(invCheck.intent?.id)store.consumeTopupIntent(invCheck.intent.id);
  if(owner==='admin'||/^tg:[1-9]\d{4,15}$/.test(owner)){
    sendOpsEvent(buildDepositSuccessfulView(topup,{botUsername,lang:'en'}),'deposit_successful',res.network+' '+fmtUsdt(topup.amountCents));
    notifyAdminDeposit(topup);
  }
  const newBal=store.walletBalance(owner);
  const d=ui.createDoc(rtl);
  d.title('check',l('Top-up credited','Recharge créditée'));
  d.nl(2).block(b=>{
    b.kv('deposit',l('Amount','Montant'),ltr('+'+fmtUsdt(topup.amountCents)));
    b.nl().kv('balance',l('New balance','Nouveau solde'),ltr(fmtUsdt(newBal)));
    b.nl().icon('receipt').add('ID: ').code(topup.id);
  });
  return d.build([[btn('shop',l('Store','Boutique','المتجر'),'shop','primary')],[btn('wallet',l('Wallet','Portefeuille','المحفظة'),'wallet','success')],home]);
}

async function customerScreen(owner,cmd,review){
  const safeCmd=typeof cmd==='string'?cmd.slice(0,220):'home';
  if(store.isBlocked(owner))return screen(owner,'home');
  if(safeCmd.startsWith('linkSubmit:')){
    if(!withdrawalsEnabled())return screen(owner,'soon:withdraw');
    const parts=safeCmd.split(':');
    const method=parts[1]||'';
    const dest=parts.slice(2).join(':').trim().slice(0,120);
    const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
    const rtl=lang==='ar',ltr=s=>ui.isoLtr(s,lang);
    const btn=(key,label,data,style)=>({key,label,data,style});
    const home=[btn('home',l('Home','Accueil'),'home','danger')];
    const res=store.linkPayoutMethod({owner,method,destination:dest,allowOverwrite:true});
    const d=ui.createDoc(rtl);
    if(!res.ok){
      const reasons={
        invalid_method:l('Invalid payout method.','Méthode de retrait invalide.','طريقة سحب غير صالحة.'),
        invalid_format:l('Invalid format. Expected: ','Format invalide. Attendu : ','صيغة غير صحيحة. المطلوب: ')+ltr(PAYOUT_META[method]?.fmt||'valid ID')
      };
      d.title('alert',l('Could not save destination','Échec d’enregistrement','تعذّر حفظ الوجهة'));
      d.nl(2).block(b=>b.icon('info').add(reasons[res.reason]||reasons.invalid_format));
      return d.build([
        [btn('back',l('Try again','Réessayer','أعد المحاولة'),'wdlink:'+method,'primary')],
        home
      ]);
    }
    const meta=PAYOUT_META[method];
    d.title('check',res.updated?l('Destination updated','Destination mise à jour','تم تحديث الوجهة'):l('Destination saved','Destination enregistrée','تم حفظ الوجهة بنجاح'));
    d.nl(2).block(b=>{
      b.icon(meta.icon).bold(payoutMetaLabel(method,l));
      b.nl().code(res.destination);
      b.nl().icon('info').add(l('You can change or remove this saved destination anytime.','Tu peux modifier ou supprimer cette destination à tout moment.','يمكنك تعديلها أو حذفها في أي وقت.'));
    });
    return d.build([
      [btn('withdraw',l('Request withdrawal','Demander un retrait','طلب سحب الآن'),'wdamt:'+method,'success')],
      [btn('identity',l('Change saved','Modifier','تغيير المحفوظ'),'wdlink:'+method,'primary'),btn('alert',l('Remove','Supprimer','حذف'),'wdclear:'+method,'danger')],
      [btn('back',l('Withdraw menu','Menu retrait','قائمة السحب'),'withdraw','primary')],
      home
    ]);
  }
  if(safeCmd.startsWith('wdOnceDest:')){
    if(!withdrawalsEnabled())return screen(owner,'soon:withdraw');
    const parts=safeCmd.split(':');
    const method=parts[1]||'';
    const rawDest=parts.slice(2).join(':').trim().slice(0,120);
    const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
    const rtl=lang==='ar',ltr=s=>ui.isoLtr(s,lang);
    const btn=(key,label,data,style)=>({key,label,data,style});
    const home=[btn('home',l('Home','Accueil'),'home','danger')];
    const cleanDest=PAYOUT_METHODS.has(method)?validatePayoutDestination(method,rawDest):null;
    const d=ui.createDoc(rtl);
    if(!cleanDest){
      d.title('alert',l('Invalid destination','Destination invalide','وجهة غير صالحة'));
      d.nl(2).block(b=>b.icon('info').add(l('Invalid format. Expected: ','Format invalide. Attendu : ','صيغة غير صحيحة. المطلوب: ')+ltr(PAYOUT_META[method]?.fmt||'valid ID')));
      return d.build([[btn('back',l('Try again','Réessayer','أعد المحاولة'),'wdonce:'+method,'primary')],home]);
    }
    const meta=PAYOUT_META[method];
    const balCents=store.walletBalance(owner);
    const minCents=Number.isSafeInteger(db.settings.minWithdrawCents)?db.settings.minWithdrawCents:100;
    d.title(meta.icon,l('Request withdrawal','Demander un retrait','طلب سحب مباشر'),payoutMetaLabel(method,l));
    d.nl(2).block(b=>{
      b.kv('balance',l('Available','Disponible','المتاح'),ltr('\u200E'+fmtUsdt(balCents)+'\u200E'));
      b.nl().kv('coin',l('Minimum','Minimum','الحد الأدنى'),ltr('\u200E'+fmtUsdt(minCents)+'\u200E'),false);
      b.nl().kv('shield',l('Fee','Frais','الرسوم'),payoutFeeLine(method,l),false);
      b.nl().icon('identity').bold(l('One-time destination (not saved): ','Destination unique (non enregistrée) : ','وجهة هذه العملية فقط (غير محفوظة): ')).code(cleanDest);
    });
    d.nl(2).icon('info').bold(l('Send the USDT amount to withdraw (example: 5.00).','Envoie le montant en USDT à retirer (exemple : 5.00).','أرسل مبلغ السحب بعملة USDT (مثال: 5.00).'));
    return d.build([[btn('back',l('Back','Retour','رجوع'),'wd:'+method,'primary')],home],{withdrawPrompt:{mode:'amount',method,dest:cleanDest}});
  }
  if(safeCmd.startsWith('wdSubmit:')||safeCmd.startsWith('wdOnceSubmit:')){
    if(!withdrawalsEnabled())return screen(owner,'soon:withdraw');
    const isOnce=safeCmd.startsWith('wdOnceSubmit:');
    const parts=safeCmd.split(':');
    const method=parts[1]||'';
    const onceDest=isOnce?(parts[2]||''):'';
    const rawAmt=(isOnce?parts.slice(3):parts.slice(2)).join(':').trim().slice(0,24);
    const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
    const rtl=lang==='ar',ltr=s=>ui.isoLtr(s,lang);
    const btn=(key,label,data,style)=>({key,label,data,style});
    const home=[btn('home',l('Home','Accueil'),'home','danger')];
    if(!withdrawLimiter.allow(owner)){
      const lim=ui.createDoc(rtl);
      lim.title('clock',l('Too many requests','Trop de demandes','طلبات كثيرة'));
      lim.nl(2).block(b=>b.icon('info').add(l('Please wait a minute before requesting another withdrawal.','Patiente une minute avant un autre retrait.','يُرجى الانتظار دقيقة قبل إرسال طلب سحب آخر.')));
      return lim.build([[btn('back',l('Back','Retour','رجوع'),'withdraw','primary')],home]);
    }
    const amountCents=parseUsdtCents(rawAmt);
    const res=amountCents?store.requestWithdrawal({owner,method,amountCents,destination:onceDest}):{ok:false,reason:'invalid_amount'};
    const d=ui.createDoc(rtl);
    if(!res.ok){
      const minC=Number.isSafeInteger(res.minCents)?res.minCents:(Number.isSafeInteger(db.settings.minWithdrawCents)?db.settings.minWithdrawCents:100);
      const balC=Number.isSafeInteger(res.balanceCents)?res.balanceCents:store.walletBalance(owner);
      const reasons={
        not_linked:l('Enter or save a payout destination first.','Entre ou enregistre d’abord une destination.','أدخل أو احفظ وجهة السحب أولًا.'),
        invalid_format:l('Invalid format. Expected: ','Format invalide. Attendu : ','صيغة غير صحيحة. المطلوب: ')+ltr(PAYOUT_META[method]?.fmt||'valid ID'),
        invalid_amount:l('Enter a valid USDT amount (e.g. 5.00).','Entre un montant USDT valide (ex. 5.00).','أدخل مبلغ USDT صحيحًا (مثال: 5.00).'),
        below_min:l('Minimum withdrawal is ','Le retrait minimum est ','الحد الأدنى للسحب هو ')+ltr('\u200E'+fmtUsdt(minC)+'\u200E'),
        insufficient_balance:l('Insufficient balance. Available: ','Solde insuffisant. Disponible : ','الرصيد غير كافٍ. المتاح: ')+ltr('\u200E'+fmtUsdt(balC)+'\u200E')
      };
      d.title('alert',l('Withdrawal refused','Retrait refusé','تعذّر إنشاء طلب السحب'));
      d.nl(2).block(b=>b.icon('info').add(reasons[res.reason]||reasons.invalid_amount));
      return d.build([
        [btn('back',l('Try again','Réessayer','أعد المحاولة'),(isOnce?'wdonce:':'wdamt:')+method,'primary')],
        [btn('withdraw',l('Withdraw menu','Menu retrait','قائمة السحب'),'withdraw','primary')],
        home
      ]);
    }
    const wd=res.withdrawal;
    const adminChat=primaryAdminId();
    if(env.TELEGRAM_BOT_TOKEN&&adminChat&&(owner==='admin'||/^tg:[1-9]\d{4,15}$/.test(owner))){
      const ad=ui.createDoc(false);
      ad.title('withdraw','Manual withdrawal request');
      ad.nl(2).block(b=>{
        b.icon('receipt').bold('ID: ').code(wd.id);
        b.nl().add('User: ').code(owner);
        b.nl().add('Method: '+method+' ('+(wd.feeMode==='internal_zero_fee'?'0% internal':'fee on user')+')');
        b.nl().add('Amount: '+fmtUsdt(wd.amountCents));
      });
      ad.nl(2).icon('info').add('Review in Console > Payments > Withdrawals.');
      const rendered=renderMessage(ad.build([]),true);
      tg('sendMessage',{chat_id:adminChat,text:rendered.text,entities:rendered.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
    }
    d.title('clock',l('Withdrawal submitted','Retrait envoyé','تم إرسال طلب السحب'));
    d.nl(2).block(b=>{
      b.icon('receipt').bold(l('Request ID: ','ID : ','رقم الطلب: ')).code(wd.id);
      b.nl().kv('withdraw',l('Amount','Montant','المبلغ'),ltr('\u200E'+fmtUsdt(wd.amountCents)+'\u200E'));
      b.nl().kv('balance',l('New balance','Nouveau solde','الرصيد المتبقي'),ltr('\u200E'+fmtUsdt(res.balanceCents)+'\u200E'));
      b.nl().kv('shield',l('Fee','Frais','الرسوم'),payoutFeeLine(method,l),false);
      b.nl().icon('identity').bold(l('Destination: ','Destination : ','الوجهة: ')).code(wd.destination);
    });
    d.nl(2).icon('info').italic(l('Processed manually by our team. You will be notified once paid or refunded.','Traité manuellement par notre équipe. Tu seras notifié dès le paiement ou remboursement.','تُراجع الطلبات يدويًا وسيصلك إشعار فور التحويل أو الاسترداد.'));
    return d.build([
      [btn('receipt',l('Withdrawal history','Historique','سجل السحوبات'),'wdhistory','primary')],
      home
    ]);
  }
  if(safeCmd.startsWith('baridiSubmit:')){
    const raw=safeCmd.slice(13).trim().slice(0,120);
    const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
    const rtl=lang==='ar',btn=(k,lbl,data,style)=>({key:k,label:lbl,data,style});
    const home=[btn('home',l('Home','Accueil'),'home','danger')];
    if(!baridiLimiter.allow(owner)){
      const lim=ui.createDoc(rtl);
      lim.title('clock',l('Too many requests','Trop de demandes','طلبات كثيرة'));
      lim.nl(2).block(b=>b.icon('info').add(l('Please wait a minute before trying again.','Patiente une minute avant de réessayer.','يُرجى الانتظار دقيقة قبل المحاولة مجددًا.')));
      return lim.build([[btn('wallet',l('Wallet','Portefeuille','المحفظة'),'wallet','success')],home]);
    }
    const mAmt=/^(\d{3,7})\s+(.+)$/.exec(raw);
    const amountDzd=mAmt?Number(mAmt[1]):0;
    const refId=mAmt?mAmt[2].trim():raw;
    const res=store.createBaridiRequest({owner,amountDzd,refId});
    const d=ui.createDoc(rtl);
    if(!res.ok){
      d.title('alert',l('Could not submit request','Échec d’envoi','تعذّر إرسال الطلب'));
      d.nl(2).block(b=>b.icon('info').add(res.reason==='duplicate'?l('This reference was already submitted.','Cette référence a déjà été soumise.','تم إرسال رقم الإيصال هذا مسبقًا.'):l('Send amount in DZD and receipt ref (e.g. 2500 98451234).','Envoie montant DZD et réf. (ex. 2500 98451234).','أرسل المبلغ ورقم الإيصال (مثال: 2500 98451234).')));
      return d.build([[btn('back',l('Try again','Réessayer','أعد المحاولة'),'baridisubmit:start','primary')],home]);
    }
    const adminChat=primaryAdminId();
    if(env.TELEGRAM_BOT_TOKEN&&adminChat){
      const ad=ui.createDoc(false);
      ad.title('baridi','BaridiMob transfer request');
      ad.nl(2).block(b=>{
        b.icon('receipt').bold('ID: ').code(res.topup.id);
        b.nl().add('User: ').code(owner);
        b.nl().add('Note: '+res.topup.note);
        b.nl().add('Ref: ').code(res.topup.refId);
      });
      ad.nl(2).icon('info').add('Approve in Console > Payments.');
      const rm=renderMessage(ad.build([]),true);
      tg('sendMessage',{chat_id:adminChat,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
    }
    d.title('clock',l('Transfer submitted','Virement envoyé','تم إرسال تأكيد التحويل'));
    d.nl(2).block(b=>{
      b.icon('receipt').bold('ID: ').code(res.topup.id);
      b.nl().icon('info').add(l('Our team will verify your BaridiMob receipt and credit USDT shortly.','Notre équipe vérifie ton reçu BaridiMob et créditera les USDT bientôt.','سيقوم الفريق بمراجعة إيصال BaridiMob وإضافة رصيد USDT قريبًا.'));
    });
    return d.build([[btn('wallet',l('Wallet','Portefeuille','المحفظة'),'wallet','success')],home]);
  }
  if(safeCmd.startsWith('redeemSubmit:')){
    const rawCode=safeCmd.slice(13).trim().slice(0,40);
    const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
    const rtl=lang==='ar',ltr=s=>ui.isoLtr(s,lang);
    const btn=(key,label,data,style)=>({key,label,data,style});
    const home=[btn('home',l('Home','Accueil'),'home','danger')];
    if(!redeemLimiter.allow(owner)){
      const lim=ui.createDoc(rtl);
      lim.title('clock',l('Too many attempts','Trop de tentatives','محاولات كثيرة'));
      lim.nl(2).block(b=>b.icon('info').add(l('Please wait a minute before trying another code.','Patiente une minute avant de réessayer.','يُرجى الانتظار دقيقة قبل تجربة كود آخر.')));
      return lim.build([[btn('wallet',l('Wallet','Portefeuille','المحفظة'),'wallet','success')],home]);
    }
    const res=store.claimRedeemCode({owner,code:rawCode});
    const d=ui.createDoc(rtl);
    if(!res.ok){
      const reasons={
        invalid:l('Invalid code format. Check and try again.','Format de code invalide.','صيغة الكود غير صحيحة.'),
        not_found:l('Code not found. Double-check the spelling.','Code introuvable.','الكود غير موجود، تحقق من الأحرف.'),
        inactive:l('This code is currently disabled.','Ce code est désactivé.','هذا الكود معطّل حاليًا.'),
        expired:l('This code has expired.','Ce code a expiré.','انتهت صلاحية هذا الكود.'),
        exhausted:l('This code has already reached its usage limit.','Ce code a atteint sa limite d’utilisation.','تم استنفاد الحد الأقصى لاستخدام هذا الكود.'),
        already_claimed:l('You have already redeemed this code.','Tu as déjà utilisé ce code.','لقد قمت باستخدام هذا الكود مسبقًا.'),
        limit:l('Wallet balance limit exceeded.','Limite de solde atteinte.','تم تجاوز الحد الأقصى للمحفظة.')
      };
      d.title('alert',l('Could not redeem code','Échec du code','تعذّر تفعيل الكود'));
      d.nl(2).block(b=>b.icon('info').add(reasons[res.reason]||reasons.not_found));
      return d.build([[btn('confetti',l('Try again','Réessayer','أعد المحاولة'),'redeem:start','primary')],[btn('wallet',l('Wallet','Portefeuille','المحفظة'),'wallet','success')],home]);
    }
    if(owner==='admin'||/^tg:[1-9]\d{4,15}$/.test(owner)){
      sendOpsEvent(buildDepositSuccessfulView(res.topup,{botUsername,lang:'en'}),'redeem_code','Redeem '+fmtUsdt(res.topup.amountCents));
    }
    d.title('check',l('Code redeemed','Code crédité','تم شحن الكود بنجاح'));
    d.nl(2).block(b=>{
      b.kv('deposit',l('Amount','Montant','المبلغ'),ltr('+'+fmtUsdt(res.topup.amountCents)));
      b.nl().kv('balance',l('New balance','Nouveau solde','الرصيد الجديد'),ltr(fmtUsdt(res.balanceCents)));
      b.nl().icon('receipt').add('ID: ').code(res.topup.id);
    });
    return d.build([[btn('shop',l('Store','Boutique','المتجر'),'shop','primary')],[btn('wallet',l('Wallet','Portefeuille','المحفظة'),'wallet','success')],home]);
  }
  if(safeCmd.startsWith('verifySubmit:')){
    const parts=safeCmd.split(':');
    const method=parts[1]||'';
    const ref=parts.slice(2).join(':').trim().slice(0,140);
    return verifyCustomerTopup(owner,method,ref);
  }
  if(safeCmd.startsWith('query:')){
    queries.set(owner,safeCmd.slice(6,86).trim().toLowerCase());
    capMap(queries,owner);
    cmd='brand:results';
  }else{
    cmd=safeCmd;
  }
  const [act,id,reqAmt,ref]=String(cmd||'home').split(':');
  if(act!=='buy'||!id||!/^[a-f0-9-]{18}$/.test(ref||'')||db.orders.some(o=>o.id===ref)||!db.products.some(p=>p.id===id&&p.active))
    return screen(owner,cmd,review);
  // Real-money escrow checkout path when checkoutMode is 'manual' or 'live'
  if(usesLiveCheckout(owner)){
    const cm=checkoutMode();
    if(cm==='preview')return screen(owner,'soon:checkout');
    const listing=db.products.find(x=>x.id===id&&x.active);
    const liveGroup=listing?.routed?catalog().find(g=>g.id===id):null;
    const lang=(safeOwn(db.storeLanguage,owner)&&db.storeLanguage[owner])||db.settings.defaultLang||'ar',l=ui.translate(lang);
    const ltr=s=>ui.isoLtr(s,lang),btn=(k,lbl,data,style)=>({key:k,label:lbl,data,style});
    const home=[btn('home',l('Home','Accueil'),'home','danger')],shop=[btn('shop',l('All brands','Toutes les marques'),'shop','primary')];
    if(!listing||!available(listing,liveGroup)||Number(reqAmt)!==listing.price){
      const d=ui.createDoc(lang==='ar');d.title('alert',l('Offer changed','Offre modifiée'));
      d.nl(2).block(b=>b.icon('info').add(l('Check price and availability.','Vérifie le prix et la disponibilité.')));
      return d.build([shop,home]);
    }
    const res=store.reserveOrderWithDebit({
      owner,orderId:ref,productId:listing.id,productName:clean(listing.customName||listing.name),
      priceCents:listing.price,route:liveGroup?.best||null,idempotencyKey:ref,mode:cm
    });
    if(!res.ok){
      const d=ui.createDoc(lang==='ar');
      if(res.reason==='insufficient_balance'){
        d.title('alert',l('Insufficient balance','Solde insuffisant','الرصيد غير كافٍ'));
        d.nl(2).block(b=>b.icon('balance').add(l('Required: ','Requis : ','المطلوب: ')+ltr('\u200E'+fmtUsdt(res.requiredCents)+'\u200E')+' · '+l('Available: ','Disponible : ','المتاح: ')+ltr('\u200E'+fmtUsdt(res.balanceCents)+'\u200E')));
        return d.build([[btn('wallet',l('Top up wallet','Recharger','شحن المحفظة'),'wallet','success')],home]);
      }
      d.title('alert',l('Order unavailable','Commande indisponible'));
      return d.build([shop,home]);
    }
    if(cm==='live'&&liveGroup?.best){
      const out=await executeLiveOrder({route:liveGroup.best,idempotencyKey:ref,env,liveEnabled:liveFulfillmentEnabled()});
      const adminChat=primaryAdminId();
      if(out.outcome==='delivered'){
        store.finalizeOrderDelivery({orderId:ref,deliveryCode:out.code,supplierOrderId:out.supplierOrderId,actor:'supplier',note:'Auto-fulfilled live'});
        sendOpsEvent(buildOrderCompletedView({id:ref,name:res.order.name,quantity:1,price:listing.price},{lang:'en'}),'order_completed',res.order.name);
      }else if(out.outcome==='refund'){
        store.refundFailedOrder({orderId:ref,reason:out.reason||'Supplier rejected',actor:'supplier'});
        if(env.TELEGRAM_BOT_TOKEN&&adminChat){
          const ad=ui.createDoc(false);ad.title('alert','Live order auto-refunded');
          ad.nl(2).block(b=>{b.icon('receipt').bold('ID: ').code(ref.slice(0,12));b.nl().add('Item: '+res.order.name);b.nl().add('Refunded: '+fmtUsdt(listing.price));b.nl().add('Reason: '+String(out.reason||'rejected').slice(0,80));});
          const rm=renderMessage(ad.build([]),true);
          tg('sendMessage',{chat_id:adminChat,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
        }
      }else{
        if(out.supplierOrderId)res.order.supplierOrderId=String(out.supplierOrderId).slice(0,80);
        res.order.state=out.outcome==='pending'?'Pending':'Review';
        store.addOrderEvent(res.order,res.order.state,'supplier',out.reason||'Pending manual verification');
        save();
        if(env.TELEGRAM_BOT_TOKEN&&adminChat){
          const ad=ui.createDoc(false);ad.title('orders','Live order awaiting '+res.order.state);
          ad.nl(2).block(b=>{b.icon('receipt').bold('ID: ').code(ref.slice(0,12));b.nl().add('Item: '+res.order.name);b.nl().add('Paid: '+fmtUsdt(listing.price));b.nl().add('Status: '+res.order.state+' ('+String(out.reason||'check').slice(0,60)+')');});
          ad.nl(2).icon('info').add('Deliver or Refund in Console > Orders.');
          const rm=renderMessage(ad.build([]),true);
          tg('sendMessage',{chat_id:adminChat,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
        }
      }
    }else{
      const adminChat=primaryAdminId();
      if(env.TELEGRAM_BOT_TOKEN&&adminChat){
        const ad=ui.createDoc(false);ad.title('orders','Manual order awaiting fulfillment');
        ad.nl(2).block(b=>{b.icon('receipt').bold('ID: ').code(ref.slice(0,12));b.nl().add('Item: '+res.order.name);b.nl().add('Paid: '+fmtUsdt(listing.price));});
        ad.nl(2).icon('info').add('Deliver or Refund in Console > Orders.');
        const rm=renderMessage(ad.build([]),true);
        tg('sendMessage',{chat_id:adminChat,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
      }
    }
    return screen(owner,'receipt:'+ref);
  }
  if(!db.products.some(p=>p.id===id&&p.routed&&p.active))
    return screen(owner,cmd,review);
  const group=catalog().find(g=>g.id===id);
  const quotes=new Map();
  for(const o of group?.offers||[]){
    if(o.source!=='bat'||!o.in_stock)continue;
    try{
      const reply=await batRead('quote',o.id);
      const cost=quoteCost(reply.quote,o.id);
      quotes.set(o.id,reply.success===true&&Number.isSafeInteger(cost)&&cost>0&&Number(reply.wallet_balance)*100+0.0001>=cost?cost:null);
    }catch{quotes.set(o.id,null)}
  }
  const current=catalog().find(g=>g.id===id);
  const [verified]=groupOffers((current?.offers||[]).map(o=>o.source==='bat'?{...o,cost:quotes.get(o.id)??null}:o));
  return screen(owner,cmd,review,verified||{id});
}
function normalizeBat(list){
  return list.filter(p=>p&&!p.api_test).map(p=>{
    const name=String(p.name??p.title??'').trim().slice(0,80);
    const stock=p.stock===null?null:Number.isSafeInteger(p.stock)&&p.stock>=0?p.stock:0;
    const warranty_days=Number.isSafeInteger(p.warranty_days)&&p.warranty_days>=0?p.warranty_days:null;
    const spec=extractSpec({name,description:typeof p.description==='string'?p.description:'',warranty_days});
    return {
      source:'bat',id:Number(p.product_id??p.id),name,
      delivery:String(p.delivery_type||'—'),cost:p.delivery_type==='stock'&&Number.isSafeInteger(stock)&&stock>0?cents(p.price_usd):null,
      warranty_days,stock,
      in_stock:Number.isSafeInteger(stock)?stock>0:null,spec
    };
  }).filter(p=>Number.isSafeInteger(p.id)&&p.id>0&&p.name);
}
let batStatus='Not connected',tgStatus='Local preview';
async function inspectBat(){
  const t0=Date.now();
  try{
    const raw=await batRead('products');
    const list=[raw,raw?.products,raw?.data,raw?.data?.products,raw?.items].find(Array.isArray);
    if(!list)throw Error('Unknown catalog schema');
    batCatalog=normalizeBat(list);batErrCount=0;batUpdated=Date.now();batLatencyMs=Date.now()-t0;
    batStatus=batCatalog.length+' products · read only';
    return {ok:true};
  }catch{
    batErrCount++;batLatencyMs=Date.now()-t0;
    const limited=blockedUntil>Date.now();
    if(batErrCount>=5&&!limited){batCatalog=[];batUpdated=0}
    batStatus=limited?'Rate limited (cached)':'Transient retry ('+batErrCount+')';
    return {ok:false,rateLimited:limited};
  }
}

async function pollAllSuppliers(){
  const tasks=[];
  const now=Date.now();
  if(env.HMK_KEY&&now>=hmk.until)tasks.push(inspectHmk({productsOnly:true}));
  if(env.ASSM_KEY&&now>=assm.until)tasks.push(inspectAssm({productsOnly:true}));
  if(env.STOREBAT_KEY&&now>=blockedUntil)tasks.push(inspectBat());
  // DigitSpot & Toolverio read ceiling is 60 req/min: throttle polls to >= 3.2s (~20 req/min incl. balance every 30s)
  if(env.DIGITSPOT_KEY&&now>=ds.until&&now-ds.lastPollAt>=3200)tasks.push(inspectDs({productsOnly:true}));
  if(env.TOOLVERIO_KEY&&now>=tvr.until&&now-tvr.lastPollAt>=3200)tasks.push(inspectTvr({productsOnly:true}));
  if(env.TIGER_KEY&&now>=tiger.until&&now-tiger.lastPollAt>=3200)tasks.push(inspectTiger({productsOnly:true}));
  if(env.BUNNY_KEY&&now>=bunny.until&&now-bunny.lastPollAt>=8000)tasks.push(inspectBunny({productsOnly:true}));
  if(!tasks.length)return {ok:true,rateLimited:Boolean((env.HMK_KEY&&now<hmk.until)||(env.ASSM_KEY&&now<assm.until)||(env.STOREBAT_KEY&&now<blockedUntil)||(env.DIGITSPOT_KEY&&now<ds.until)||(env.TOOLVERIO_KEY&&now<tvr.until)||(env.TIGER_KEY&&now<tiger.until)||(env.BUNNY_KEY&&now<bunny.until)),allFailed:false};
  const settled=await Promise.allSettled(tasks);
  const vals=settled.map(s=>s.status==='fulfilled'?s.value:{ok:false});
  return {
    ok:vals.some(v=>v.ok),
    rateLimited:vals.some(v=>v.rateLimited),
    allFailed:vals.every(v=>!v.ok)
  };
}

const chatTypeCache=new Map();
const chatMetaCache=new Map();
let lastChatTypeRetryAt=0;
async function cacheConfiguredChatTypes(){
  if(!env.TELEGRAM_BOT_TOKEN)return;
  lastChatTypeRetryAt=Date.now();
  for(const id of [getPublicChannelId(),getStockChannelId(),getUpdatesChatId()]){
    if(!id||chatMetaCache.has(String(id)))continue;
    try{
      const c=await tg('getChat',{chat_id:id});
      if(c?.type)chatTypeCache.set(String(id),c.type);
      if(c)chatMetaCache.set(String(id),{
        type:String(c.type||''),
        username:typeof c.username==='string'?c.username:'',
        title:typeof c.title==='string'?c.title.slice(0,80):''
      });
    }catch{}
  }
}
const watcher=createWatcher({
  pollFn:pollAllSuppliers,
  getCatalog:()=>catalog().filter(visibleShopGroup),
  getRawCatalog:()=>catalog().filter(selectedForShop),
  onNewPending:async items=>{
    const adminChat=primaryAdminId();
    if(!env.TELEGRAM_BOT_TOKEN||!adminChat||!items?.length)return;
    const ad=ui.createDoc(false);
    ad.title('bell','New product(s) awaiting approval ('+items.length+')');
    ad.nl(2).block(b=>{
      for(const it of items.slice(0,6)){
        b.icon('sparkle').bold(clean(it.name)).add(' · '+(it.costCents?fmtUsdt(it.costCents):'quote')).nl();
      }
      if(items.length>6)b.italic('... +'+(items.length-6)+' more');
    });
    ad.nl(2).icon('info').add('Review price, description & approve in Console > Products.');
    const rm=renderMessage(ad.build([]),true);
    tg('sendMessage',{chat_id:adminChat,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
  },
  store,
  sendToChat:(chatId,payload)=>{
    if(!env.TELEGRAM_BOT_TOKEN)return Promise.reject(Error('no_token'));
    return tg('sendMessage',{chat_id:chatId,...payload});
  },
  renderMessage,
  keyboard,
  getAdminId:primaryAdminId,
  getPublicChannelId,
  getStockChannelId,
  getUpdatesChatId,
  getBotUsername:()=>botUsername,
  getChatType:id=>chatTypeCache.get(String(id||''))||'',
  getStaleSources:()=>{
    const s=new Set(),now=Date.now();
    if(hmk.errCount>=5||now<hmk.until||now-hmk.updated>=180000)s.add('hmk');
    if(assm.errCount>=5||now<assm.until||now-assm.updated>=180000)s.add('assm');
    if(ds.errCount>=5||now<ds.until||now-ds.updated>=180000)s.add('ds');
    if(tvr.errCount>=5||now<tvr.until||now-tvr.updated>=180000)s.add('tvr');
    if(tiger.errCount>=5||now<tiger.until||now-tiger.updated>=180000)s.add('tiger');
    if(bunny.errCount>=5||now<bunny.until||now-bunny.updated>=180000)s.add('bunny');
    if(batErrCount>=5||now<blockedUntil||now-batUpdated>=180000)s.add('bat');
    return s;
  },
  allowChannelCustomEmoji:()=>env.CHANNEL_CUSTOM_EMOJI==='1'||env.CHANNEL_CUSTOM_EMOJI==='true'
});

const manualSyncAt={hmk:0,assm:0,bat:0,ds:0,tvr:0,tiger:0,bunny:0};
async function manualRefresh(target){
  const list=target==='all'?['hmk','assm','bat','ds','tvr','tiger','bunny']:[target];
  if(!list.every(k=>['hmk','assm','bat','ds','tvr','tiger','bunny'].includes(k)))throw Error('Unknown supplier');
  const now=Date.now(),ran=[];
  for(const k of list){
    if(k==='hmk'&&env.HMK_KEY&&now-manualSyncAt.hmk>=15000){manualSyncAt.hmk=now;await inspectHmk();ran.push('HMK')}
    if(k==='assm'&&env.ASSM_KEY&&now-manualSyncAt.assm>=15000){manualSyncAt.assm=now;await inspectAssm();ran.push('ASSM')}
    if(k==='bat'&&env.STOREBAT_KEY&&now-manualSyncAt.bat>=15000){manualSyncAt.bat=now;await inspectBat();ran.push('StoreBat')}
    if(k==='ds'&&env.DIGITSPOT_KEY&&now-manualSyncAt.ds>=15000){manualSyncAt.ds=now;await inspectDs();ran.push('DigitSpot')}
    if(k==='tvr'&&env.TOOLVERIO_KEY&&now-manualSyncAt.tvr>=15000){manualSyncAt.tvr=now;await inspectTvr();ran.push('Toolverio')}
    if(k==='tiger'&&env.TIGER_KEY&&now-manualSyncAt.tiger>=15000){manualSyncAt.tiger=now;await inspectTiger();ran.push('Tiger')}
    if(k==='bunny'&&env.BUNNY_KEY&&now-manualSyncAt.bunny>=15000){manualSyncAt.bunny=now;await inspectBunny();ran.push('Bunny')}
  }
  return {ok:true,synced:ran,note:ran.length?'Synced '+ran.join(', '):'No configured supplier due for manual refresh (15s cooldown).'};
}

function parseTelegramCommand(text,owner){
  return parseTgCmd(text,owner,{searchPending,verifyPending,redeemPending,withdrawPending,baridiPending});
}
// Admin-only one-time magic-link tokens (5 min to open) and cloud sessions (15 min lifetime), stored hashed in memory.
const ADMIN_MAGIC_TTL_MS=5*60*1000;
const ADMIN_SESSION_TTL_MS=15*60*1000;
const adminMagicTokens=new Map();
const adminCloudSessions=new Map();
const hashOpaque=s=>createHash('sha256').update(String(s||'')).digest('hex');
function pruneTokenMap(map,now=Date.now()){
  for(const [k,exp] of map){if(exp<=now)map.delete(k)}
}
function issueAdminMagicToken(now=Date.now()){
  pruneTokenMap(adminMagicTokens,now);
  while(adminMagicTokens.size>=20)adminMagicTokens.delete(adminMagicTokens.keys().next().value);
  const raw=randomBytes(32).toString('base64url');
  adminMagicTokens.set(hashOpaque(raw),now+ADMIN_MAGIC_TTL_MS);
  return {token:raw,expiresAt:now+ADMIN_MAGIC_TTL_MS};
}
function consumeAdminMagicToken(raw,now=Date.now()){
  pruneTokenMap(adminMagicTokens,now);
  if(typeof raw!=='string'||raw.length<32||raw.length>128)return null;
  const key=hashOpaque(raw);
  const exp=adminMagicTokens.get(key);
  adminMagicTokens.delete(key); // strictly single-use
  if(!exp||exp<=now)return null;
  pruneTokenMap(adminCloudSessions,now);
  while(adminCloudSessions.size>=10)adminCloudSessions.delete(adminCloudSessions.keys().next().value);
  const sessionToken=randomBytes(32).toString('base64url');
  const expiresAt=now+ADMIN_SESSION_TTL_MS;
  adminCloudSessions.set(hashOpaque(sessionToken),expiresAt);
  return {sessionToken,expiresAt,expiresIn:Math.floor(ADMIN_SESSION_TTL_MS/1000)};
}
function verifyAdminCloudSession(raw,now=Date.now()){
  pruneTokenMap(adminCloudSessions,now);
  if(typeof raw!=='string'||raw.length<32||raw.length>128)return false;
  const exp=adminCloudSessions.get(hashOpaque(raw));
  return Boolean(exp&&exp>now);
}
function revokeAdminCloudSession(raw){
  if(typeof raw!=='string'||!raw)return false;
  return adminCloudSessions.delete(hashOpaque(raw));
}
async function sendAdminPanelLink(chatId){
  const baseUrl=String(env.ADMIN_PANEL_URL||'').replace(/\/+$/,'');
  const lang=(safeOwn(db.storeLanguage,'admin')&&db.storeLanguage.admin)||db.settings.defaultLang||'ar';
  const rtl=lang==='ar';
  const d=ui.createDoc(rtl);
  if(!baseUrl||!/^https:\/\//i.test(baseUrl)){
    d.title('alert',rtl?'رابط لوحة التحكم غير مضبوط':'Admin panel URL is not configured');
    const rm=renderMessage(d.build([]),true);
    return tg('sendMessage',{chat_id:chatId,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true}});
  }
  const {token}=issueAdminMagicToken();
  const url=baseUrl+'/auth/magic?t='+encodeURIComponent(token);
  d.title('shield',rtl?'رابط الدخول إلى لوحة التحكم':'Admin Panel Login Link');
  d.nl(2).block(b=>{
    b.icon('clock').add(rtl?'صالح لمرة واحدة لفتح الجلسة (5 دقائق)':'Single-use link (5 min to open)');
    b.nl().icon('info').add(rtl?'مدة الجلسة: 15 دقيقة من وقت الفتح':'Session expires 15 minutes after opening');
  });
  d.nl(2).icon('alert').add(rtl?'لا تشارك هذا الرابط مع أي شخص.':'Do not share this link with anyone.');
  const view=d.build([]);
  const rm=renderMessage(view,true);
  const btnIcon=custom.link&&/^\d{15,21}$/.test(custom.link)?custom.link:null;
  const replyMarkup={inline_keyboard:[[{text:rtl?'فتح لوحة التحكم':'Open Admin Panel',url,style:'primary',...(btnIcon?{icon_custom_emoji_id:btnIcon}:{}) }]]};
  return tg('sendMessage',{chat_id:chatId,text:rm.text,entities:rm.entities,link_preview_options:{is_disabled:true},reply_markup:replyMarkup});
}

async function handle(u){
  // Auto-delete join/leave service messages in groups, supergroups and channels where the bot is admin.
  const svc=u.message||u.channel_post;
  const isJoinLeave=svc?.chat&&['group','supergroup','channel'].includes(svc.chat.type)&&(
    (Array.isArray(svc.new_chat_members)&&svc.new_chat_members.length)||
    svc.new_chat_member||svc.left_chat_member||svc.group_chat_created||svc.supergroup_chat_created
  );
  if(isJoinLeave){
    await tg('deleteMessage',{chat_id:svc.chat.id,message_id:svc.message_id}).catch(e=>console.warn('[svc] deleteMessage failed',svc.chat.id,svc.message_id,e?.message||e));
    return;
  }
  const q=u.callback_query,m=q?.message||u.message,who=q?.from||m?.from;
  const auth=resolveTelegramOwner(who?.id);
  if(!m||m.chat.type!=='private'||!auth||m.chat.id!==who.id)return;
  const {owner,isAdmin}=auth;
  if(!isAdmin&&!generalLimiter.allow(owner)){
    if(q)await tg('answerCallbackQuery',{callback_query_id:q.id,text:'Slow down — try again in a moment.'}).catch(()=>{});
    return;
  }
  if(q)await tg('answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{});
  const pick=m.text?.match(/^\/icon (\w+) /);
  const entity=m.entities?.find(e=>e.type==='custom_emoji'&&/^\d{15,21}$/.test(e.custom_emoji_id||''));
  if(!q&&isAdmin&&pick&&entity&&Object.hasOwn(icons,pick[1])){
    action({op:'emoji',id:pick[1],value:entity.custom_emoji_id});
  }
  if(!q&&isAdmin&&/^\/(?:panel|admin)(?:@[a-z0-9_]+)?\s*$/i.test(String(m.text||'').trim())){
    await sendAdminPanelLink(m.chat.id);
    return;
  }
  visitors.set(owner,who);capMap(visitors,owner);
  let cmd=q?.data||parseTelegramCommand(m.text,owner);
  let v=null;
  if(forceJoinEnabled()&&!isAdmin&&!store.isBlocked(owner)){
    const joinRes=await checkUserJoined(who.id,{bypassCache:cmd==='join:check'});
    if(!joinRes.ok){
      clearPendingInputs(owner);
      v=joinRequiredView(owner,joinRes.missing);
    }else if(cmd==='join:check'){
      cmd='home';
    }
  }else if(cmd==='join:check'){
    cmd='home';
  }
  const actionTag=String(typeof cmd==='string'?cmd:'home').split(':')[0].slice(0,24);
  if(!v){
    if(cmd==='search'){clearPendingInputs(owner);searchPending.set(owner,Date.now());prunePendingMap(searchPending)}
    else if(cmd==='redeem:start'){clearPendingInputs(owner);redeemPending.set(owner,Date.now());prunePendingMap(redeemPending)}
    else if(typeof cmd==='string'&&cmd.startsWith('verify:')&&VALID_PAY_METHODS.has(cmd.slice(7))){clearPendingInputs(owner);verifyPending.set(owner,{method:cmd.slice(7),at:Date.now()});prunePendingMap(verifyPending)}
    else{clearPendingInputs(owner)}
    v=await customerScreen(owner,typeof cmd==='string'?cmd:'home');
    if(v?.baridiPrompt){baridiPending.set(owner,Date.now());prunePendingMap(baridiPending)}
    if(v?.withdrawPrompt&&PAYOUT_METHODS.has(v.withdrawPrompt.method)){
      withdrawPending.set(owner,{mode:v.withdrawPrompt.mode,method:v.withdrawPrompt.method,dest:v.withdrawPrompt.dest||'',at:Date.now()});
      prunePendingMap(withdrawPending);
    }
  }
  if(!store.isBlocked(owner))store.recordUserActivity(owner,{kind:q?'click':'command',action:actionTag});
  save();
  const hasPhoto=Boolean(m.photo&&m.photo.length);
  const bannerExists=fs.existsSync(bannerPath);
  const wantBanner=Boolean(v.banner&&bannerExists);
  const send=async(premium,asNew=false)=>{
    const msg=renderMessage(v,premium);
    const kb=keyboard(v,premium);
    // Keep the welcome banner strictly on the welcome page; remove it cleanly when navigating elsewhere.
    const keepPhoto=Boolean(wantBanner&&msg.text.length<=1024&&bannerExists);
    if(keepPhoto){
      if(q&&hasPhoto&&!asNew){
        return tg('editMessageCaption',{
          chat_id:m.chat.id,message_id:m.message_id,
          caption:msg.text,caption_entities:msg.entities,reply_markup:kb
        });
      }
      if(q&&!hasPhoto&&!asNew)await tg('deleteMessage',{chat_id:m.chat.id,message_id:m.message_id}).catch(()=>{});
      return tgPhoto(m.chat.id,msg,kb);
    }
    if(q&&hasPhoto&&!asNew)await tg('deleteMessage',{chat_id:m.chat.id,message_id:m.message_id}).catch(()=>{});
    const useEdit=Boolean(q&&!hasPhoto&&!asNew);
    return tg(useEdit?'editMessageText':'sendMessage',{
      chat_id:m.chat.id,...(useEdit?{message_id:m.message_id}:{}),
      text:msg.text,entities:msg.entities,
      link_preview_options:{is_disabled:true},reply_markup:kb
    });
  };
  try{await send(true,false)}
  catch(e){
    if(e.message!=='invalid')throw e;
    try{await send(false,false)}
    catch(e2){if(q&&e2.message==='invalid')await send(false,true);else throw e2}
  }
}
async function notifyAdmin(){
  const pending=db.orders.filter(x=>x.notify&&(x.owner==='admin'||/^tg:[1-9]\d{4,15}$/.test(x.owner)));
  let mutated=false;
  for(const o of pending.slice(0,10)){
    const chatId=o.owner==='admin'?primaryAdminId():(previewUserIds().has(o.owner.slice(3))?o.owner.slice(3):'');
    if(!chatId)continue;
    const v=screen(o.owner,'receipt:'+o.id);
    const send=premium=>{
      const msg=renderMessage(v,premium);
      return tg('sendMessage',{chat_id:chatId,text:msg.text,entities:msg.entities,
        link_preview_options:{is_disabled:true},reply_markup:keyboard(v,premium)});
    };
    try{
      await send(true);
      o.notify=false;delete o.notifyTries;mutated=true;
    }catch(e){
      if(e.message==='invalid'){
        try{await send(false);o.notify=false;delete o.notifyTries;mutated=true;continue}catch{}
      }
      o.notifyTries=(o.notifyTries||0)+1;
      if(o.notifyTries>=3){o.notify=false;delete o.notifyTries;mutated=true}
      tgStatus='Delivery notice failed · see /orders';
    }
  }
  if(mutated)save();
}
let polling=false;
async function poll(){
  polling=true;
  tgStatus='Connecting';
  let errStreak=0;
  while(polling){
    try{
      await notifyAdmin();
      if(Date.now()-lastChatTypeRetryAt>60000){
        const missing=[getPublicChannelId(),getStockChannelId(),getUpdatesChatId()].some(id=>id&&!chatTypeCache.has(String(id)));
        if(missing)cacheConfiguredChatTypes().catch(()=>{});
      }
      const updates=await tg('getUpdates',{offset:db.offset,timeout:22,allowed_updates:['message','channel_post','callback_query']});
      if(!Array.isArray(updates))continue;
      errStreak=0;
      const extra=previewUserIds().size;
      tgStatus=publicModeEnabled()?'Public mode (live)':(extra?'Admin + '+extra+' preview user(s)':'Admin preview');
      for(const u of updates){
        try{await handle(u)}catch(err){
          tgStatus='Preview reply failed';
          console.error('[tg] handle',err?.code||'',err?.message||'error');
        }
        db.offset=u.update_id+1;save();
      }
    }catch(err){
      errStreak=Math.min(errStreak+1,6);
      const waitMs=Math.min(60000,4000*Math.pow(2,errStreak-1));
      tgStatus='Check token or existing webhook';
      console.error('[tg] poll retry in',Math.round(waitMs/1000)+'s',err?.code||'',err?.message||'error');
      await wait(waitMs);
    }
  }
}

function createServer({host='127.0.0.1',port=4781,cloudSecret=''}={}){
  const nonce=randomUUID();
  const cloudMode=Boolean(cloudSecret&&cloudSecret.length>=24);
  const cloudSecretBuf=cloudMode?Buffer.from(cloudSecret,'utf8'):null;
  const isCloudAuthorized=req=>{
    if(!cloudMode)return false;
    const got=String(req.headers['x-cloud-admin-secret']||'');
    const gotBuf=Buffer.from(got,'utf8');
    return gotBuf.length===cloudSecretBuf.length&&timingSafeEqual(gotBuf,cloudSecretBuf);
  };
  const server=http.createServer(async(req,res)=>{
    const addr=server.address();
    const expectedHost=host+':'+(addr&&typeof addr==='object'?addr.port:port);
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy','same-origin');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    const reqPath=String(req.url||'').split('?')[0];
    if(cloudMode){
      if(reqPath==='/health'&&req.method==='GET'){
        res.writeHead(200,{'Content-Type':'application/json'});
        res.end(JSON.stringify({ok:true,service:'vexo-sub',products:db.products.length}));
        return;
      }
      if(!isCloudAuthorized(req)){
        res.writeHead(401,{'Content-Type':'application/json'});
        res.end(JSON.stringify({error:'unauthorized'}));
        return;
      }
      if(reqPath==='/cloud/consume-magic'&&req.method==='POST'){
        try{
          const chunks=[];let total=0;
          for await(const c of req){total+=c.length;if(total>4096)throw Error('too_large');chunks.push(c)}
          const b=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
          const resTok=consumeAdminMagicToken(String(b.token||''));
          if(!resTok){res.writeHead(401,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'invalid_or_expired_link'}));return}
          res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,...resTok}));
        }catch{res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'bad_request'}))}
        return;
      }
      if(reqPath==='/cloud/verify-session'&&req.method==='POST'){
        try{
          const chunks=[];let total=0;
          for await(const c of req){total+=c.length;if(total>4096)throw Error('too_large');chunks.push(c)}
          const b=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
          const valid=verifyAdminCloudSession(String(b.sessionToken||''));
          res.writeHead(valid?200:401,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:valid}));
        }catch{res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:false}))}
        return;
      }
      if(reqPath==='/cloud/revoke-session'&&req.method==='POST'){
        try{
          const chunks=[];let total=0;
          for await(const c of req){total+=c.length;if(total>4096)throw Error('too_large');chunks.push(c)}
          const b=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
          revokeAdminCloudSession(String(b.sessionToken||''));
          res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true}));
        }catch{res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:false}))}
        return;
      }
      if(reqPath==='/cloud/seed'&&req.method==='POST'){
        if(env.ALLOW_CLOUD_SEED!=='1'){
          res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'seed_disabled'}));return;
        }
        if(db.products.length>10){
          res.writeHead(409,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'already_seeded'}));return;
        }
        try{
          const chunks=[];let total=0;
          for await(const chunk of req){
            total+=chunk.length;
            if(total>5*1024*1024)throw Error('Seed too large');
            chunks.push(chunk);
          }
          const raw=Buffer.concat(chunks).toString('utf8');
          const parsed=JSON.parse(raw);
          if(!parsed||typeof parsed!=='object'||!Array.isArray(parsed.products)||!Number.isSafeInteger(parsed.version)){
            throw Error('Invalid seed format');
          }
          fs.mkdirSync(path.dirname(store.filePath),{recursive:true});
          const tmp=store.filePath+'.seed.tmp';
          fs.writeFileSync(tmp,raw,{encoding:'utf8',mode:0o600});
          fs.renameSync(tmp,store.filePath);
          res.writeHead(200,{'Content-Type':'application/json'});
          res.end(JSON.stringify({ok:true,seeded:true,products:parsed.products.length}));
          setTimeout(()=>process.exit(0),250);
        }catch(e){
          res.writeHead(400,{'Content-Type':'application/json'});
          res.end(JSON.stringify({error:e.message||'Invalid seed'}));
        }
        return;
      }
      if(reqPath==='/'&&req.method==='GET'){
        res.writeHead(404,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'not_found'}));return;
      }
    }else if(req.headers.host!==expectedHost){res.writeHead(403);res.end();return}
    if(reqPath==='/assets/welcome-banner.jpg'&&req.method==='GET'){
      fs.readFile(bannerPath,(err,data)=>{
        if(err){res.writeHead(404);res.end();return}
        res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'no-store'});res.end(data);
      });
      return;
    }
    const thumbnail=/^\/emoji\/(\d{15,21}\.webp)$/.exec(reqPath);
    if(thumbnail&&req.method==='GET'){
      fs.readFile(path.join(__dirname,'emoji-cache',thumbnail[1]),(err,data)=>{
        if(err){res.writeHead(404);res.end();return}
        res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private, max-age=86400'});res.end(data);
      });
      return;
    }
    if(!cloudMode&&reqPath==='/'&&req.method==='GET'){
      res.setHeader('Content-Type','text/html; charset=utf-8');
      res.end(html.replaceAll('__NONCE__',nonce));return;
    }
    const cloudSessionHeader=String(req.headers['x-cloud-admin-session']||'');
    if(cloudMode&&reqPath==='/api'&&cloudSessionHeader&&!verifyAdminCloudSession(cloudSessionHeader)){
      res.writeHead(401,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'session_expired'}));return;
    }
    const localOk=req.headers['x-studio']===nonce&&req.headers.origin==='http://'+expectedHost;
    if(req.method!=='POST'||reqPath!=='/api'||!(cloudMode?isCloudAuthorized(req):localOk)){
      res.writeHead(403);res.end();return;
    }
    try{
      const chunks=[];let totalBytes=0;
      for await(const chunk of req){
        totalBytes+=chunk.length;
        if(totalBytes>65536)throw Error('Request too large');
        chunks.push(chunk);
      }
      const a=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(!a||typeof a!=='object'||Array.isArray(a))throw Error('Invalid request');
      let result;
      if(a.op==='lookupHmk'){
        if(!env.HMK_KEY)result={error:'HMK_KEY is not configured. Restart with your reseller key.'};
        else try{result=await lookupHmk(a.kind,a.ref)}
        catch{result={error:hmk.until>Date.now()?'Rate limited. Wait '+Math.ceil((hmk.until-Date.now())/1000)+' seconds.':'Could not verify this order. Check the reference and HMK connection.'}}
      }else if(a.op==='lookupAssm'){
        if(!env.ASSM_KEY)result={error:'ASSM_KEY is not configured. Restart with your reseller key.'};
        else try{result=await lookupAssm(a.id)}
        catch{result={error:assm.until>Date.now()?'Rate limited. Wait '+Math.ceil((assm.until-Date.now())/1000)+' seconds.':'Could not verify this order. Check the order ID and ASSM connection.'}}
      }else if(a.op==='lookupDs'){
        if(!env.DIGITSPOT_KEY)result={error:'DIGITSPOT_KEY is not configured. Restart with your reseller key.'};
        else try{result=await lookupDs(a.ref)}
        catch{result={error:ds.until>Date.now()?'Rate limited. Wait '+Math.ceil((ds.until-Date.now())/1000)+' seconds.':'Could not verify this order. Check the order ID and DigitSpot connection.'}}
      }else if(a.op==='lookupTvr'){
        if(!env.TOOLVERIO_KEY)result={error:'TOOLVERIO_KEY is not configured. Restart with your reseller key.'};
        else try{result=await lookupTvr(a.code)}
        catch{result={error:tvr.until>Date.now()?'Rate limited or paused. Wait '+Math.ceil((tvr.until-Date.now())/1000)+' seconds.':'Could not verify this order. Check the order code and Toolverio connection.'}}
      }else if(a.op==='lookupTiger'){
        if(!env.TIGER_KEY)result={error:'TIGER_KEY is not configured. Restart with your reseller key.'};
        else try{result=await lookupTiger(a.id)}
        catch{result={error:tiger.until>Date.now()?'Rate limited or paused. Wait '+Math.ceil((tiger.until-Date.now())/1000)+' seconds.':'Could not verify this order. Check the order ID and Tiger connection.'}}
      }else if(a.op==='binanceHealth'){
        result=await binance.checkHealth();
      }else if(a.op==='bybitHealth'){
        result=await bybit.checkHealth();
      }else if(a.op==='binanceVerify'){
        const method=String(a.method||'binance_pay');
        if(!VALID_PAY_METHODS.has(method))throw Error('Invalid payment method');
        const ref=String(a.ref||'').trim().slice(0,140);
        if(method==='bybit'){
          if(!bybit.hasCredentials())result={error:'BYBIT_API_KEY and BYBIT_API_SECRET are not configured.'};
          else{
            const check=await bybit.verifyInternalTransfer(ref);
            result={...check,claimed:check.ok?store.isRefClaimed(check.claimKeys):false};
          }
        }else if(!binance.hasCredentials())result={error:'BINANCE_API_KEY and BINANCE_API_SECRET are not configured.'};
        else{
          const check=method==='binance_pay'?await binance.verifyPayTransfer(ref):await binance.verifyChainDeposit(ref,method);
          result={...check,claimed:check.ok?store.isRefClaimed(check.claimKeys):false};
        }
      }else if(a.op==='binanceRecent'){
        if(!binance.hasCredentials()&&!bybit.hasCredentials())result={error:'No Binance or Bybit API credentials configured.'};
        else{
          const [pay,chain,bybitList]=await Promise.all([
            binance.hasCredentials()?binance.listRecentPay(10).catch(()=>[]):[],
            binance.hasCredentials()?binance.listRecentDeposits(10).catch(()=>[]):[],
            bybit.hasCredentials()?bybit.listRecentInternal(10).catch(()=>[]):[]
          ]);
          result={
            pay:pay.map(x=>({...x,claimed:store.isRefClaimed([x.transactionId?'pay:tx:'+x.transactionId:'',x.orderId?'pay:order:'+x.orderId:''].filter(Boolean))})),
            chain:chain.map(x=>({...x,claimed:store.isRefClaimed(['chain:tx:'+String(x.txId||'').replace(/^0x/i,'').toLowerCase(),x.id?'chain:id:'+x.id:''].filter(Boolean))})),
            bybit:bybitList.map(x=>({...x,claimed:store.isRefClaimed([x.txId?'bybit:tx:'+x.txId:'',x.id?'bybit:id:'+x.id:''].filter(Boolean))}))
          };
        }
      }else if(a.op==='refreshSupplier'){
        result=await manualRefresh(a.supplier);
      }else if(a.op==='sendBroadcast'){
        const title=clean(a.title||'').slice(0,100);
        const body=sanitizeMultiline(a.body||'',900);
        if(!title&&!body)throw Error('Enter broadcast title or message');
        const lang=['ar','en','fr'].includes(a.lang)?a.lang:'en';
        const target=String(a.target||'updates');
        if(!['updates','stock','channel','admin','dm','preview'].includes(target))throw Error('Invalid broadcast target');
        let ctaUrl='';
        if(a.ctaType==='shop')ctaUrl='https://t.me/'+botUsername+'?start=shop';
        else if(a.ctaType==='wallet')ctaUrl='https://t.me/'+botUsername+'?start=wallet';
        else if(a.ctaType==='item'&&/^[a-z0-9_-]{1,64}$/i.test(String(a.ctaItem||'')))ctaUrl='https://t.me/'+botUsername+'?start=item_'+a.ctaItem;
        const view=buildCustomBroadcastView({title,body,iconKey:a.iconKey||'channel',ctaLabel:a.ctaLabel||'',ctaUrl,lang});
        const previewText=renderMessage(view,false).text;
        if(target==='preview'){
          result={ok:true,sentTo:'preview_only',sentCount:0,preview:previewText};
        }else if(target==='dm'){
          if(a.confirmDm!==true)throw Error('Confirm DM broadcast checkbox first');
          const recipients=Object.values(db.customers||{}).filter(c=>isPublicCustomer(c.id)&&c.id==='tg:'+c.telegramChatId&&c.telegramChatId!==primaryAdminId()&&!c.blocked&&!c.blockedBot&&c.notifications!==false&&c.telegramChatId);
          if(!env.TELEGRAM_BOT_TOKEN){
            result={ok:true,sentTo:'preview_only',sentCount:recipients.length,preview:previewText};
          }else{
            watcher.enqueueDmJobs(recipients.map(c=>({owner:c.id,chatId:c.telegramChatId,view})));
            store.recordNotification('dm','custom_broadcast',title.slice(0,80)+' (queued '+recipients.length+')',recipients.length);
            if(recipients.length)store.recordStat('broadcastsSent',1);
            store.recordAudit('admin','broadcast.dm','dm','Queued custom DM broadcast to '+recipients.length+' user(s)');
            save();
            result={ok:true,sentTo:'dm',sentCount:recipients.length,queued:true,totalRecipients:recipients.length,preview:previewText};
          }
        }else{
          const dest=target==='channel'?getPublicChannelId():target==='stock'?getStockChannelId():target==='updates'?getUpdatesChatId():primaryAdminId();
          if(!dest||!env.TELEGRAM_BOT_TOKEN){
            result={ok:true,sentTo:'preview_only',sentCount:0,preview:previewText};
          }else{
            const sent=await watcher.sendView(dest,view);
            if(sent.ok){
              store.recordNotification(target,'custom_broadcast',title.slice(0,80)||'Custom broadcast',1);
              store.recordStat('broadcastsSent',1);
              store.recordAudit('admin','broadcast.'+target,dest,'Sent custom broadcast to '+target);
              save();
            }
            result={ok:sent.ok,sentTo:target,sentCount:sent.ok?1:0,preview:previewText,error:sent.ok?undefined:(sent.error||'Send failed')};
          }
        }
      }else if(a.op==='resolveBaridi'){
        const tp=store.resolveBaridiRequest({id:String(a.id||''),approve:a.approve===true,amountCents:a.approve===true?parseUsdtCents(String(a.amountUsd||'')):0,note:a.note||'',actor:'admin'});
        const cust=safeOwn(db.customers,tp.owner)?db.customers[tp.owner]:null;
        if(tp.status==='Credited')sendOpsEvent(buildDepositSuccessfulView(tp,{botUsername,lang:'en'}),'deposit_successful','BaridiMob '+fmtUsdt(tp.amountCents));
        if(env.TELEGRAM_BOT_TOKEN&&cust?.telegramChatId&&!cust.blockedBot){
          const lang=['ar','en','fr'].includes(cust.lang)?cust.lang:db.settings.defaultLang||'ar',l=ui.translate(lang);
          const ltr=s=>ui.isoLtr(s,lang),nd=ui.createDoc(lang==='ar');
          if(tp.status==='Credited'){
            nd.title('check',l('BaridiMob top-up credited','Recharge BaridiMob créditée','تم شحن رصيد BaridiMob'));
            nd.nl(2).block(b=>{b.kv('deposit',l('Amount','Montant','المبلغ'),ltr('+'+fmtUsdt(tp.amountCents)));b.nl().icon('receipt').add('ID: ').code(tp.id)});
          }else{
            nd.title('alert',l('BaridiMob request rejected','Demande BaridiMob refusée','تم رفض طلب BaridiMob'));
            nd.nl(2).block(b=>{b.icon('receipt').add('ID: ').code(tp.id);if(a.note)b.nl().add(String(a.note).slice(0,180))});
          }
          const msg=renderMessage(nd.build([]),true);
          tg('sendMessage',{chat_id:cust.telegramChatId,text:msg.text,entities:msg.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
        }
        result={ok:true,topup:tp};
      }else if(a.op==='adjustBalance'){
        const entry=action(a);
        // The balance has committed. A Telegram failure must never cause a second adjustment.
        const notification=a.notify===true?await notifyAdjustment(entry).catch(()=>'failed'):'off';
        result={ok:true,notification};
      }else if(a.op==='resolveWithdrawal'){
        const wd=store.resolveWithdrawal({id:String(a.id||''),approve:a.approve===true,txRef:a.txRef||'',note:a.note||'',actor:'admin'});
        const cust=safeOwn(db.customers,wd.owner)?db.customers[wd.owner]:null;
        if(env.TELEGRAM_BOT_TOKEN&&cust?.telegramChatId&&!cust.blockedBot){
          const lang=['ar','en','fr'].includes(cust.lang)?cust.lang:db.settings.defaultLang||'ar',l=ui.translate(lang);
          const ltr=s=>ui.isoLtr(s,lang);
          const nd=ui.createDoc(lang==='ar');
          if(wd.status==='Paid'){
            nd.title('check',l('Withdrawal paid','Retrait payé','تم تنفيذ السحب بنجاح'));
            nd.nl(2).block(b=>{
              b.icon('receipt').bold(l('ID: ','ID : ','رقم الطلب: ')).code(wd.id);
              b.nl().kv('withdraw',l('Amount','Montant','المبلغ'),ltr('\u200E'+fmtUsdt(wd.amountCents)+'\u200E'));
              if(wd.txRef)b.nl().icon('identity').bold(l('Tx Ref: ','Réf : ','المرجع: ')).code(wd.txRef);
            });
          }else{
            nd.title('alert',l('Withdrawal rejected & refunded','Retrait refusé et remboursé','تم رفض السحب واسترداد الرصيد'));
            nd.nl(2).block(b=>{
              b.icon('receipt').bold(l('ID: ','ID : ','رقم الطلب: ')).code(wd.id);
              b.nl().kv('balance',l('Refunded','Remboursé','المسترد'),ltr('\u200E'+fmtUsdt(wd.amountCents)+'\u200E'));
              if(wd.note)b.nl().icon('info').add(wd.note);
            });
          }
          const msg=renderMessage(nd.build([]),true);
          tg('sendMessage',{chat_id:cust.telegramChatId,text:msg.text,entities:msg.entities,link_preview_options:{is_disabled:true}}).catch(()=>{});
        }
        result={ok:true,withdrawal:wd};
      }else if(a.op==='approvePendingProduct'){
        const pend=(db.pendingProducts||[]).find(x=>x.id===String(a.id||''));
        if(!pend)throw Error('Pending product not found');
        const priceCents=resolvePriceCents(a)||pend.suggestedPriceCents;
        if(!priceCents||priceCents<1)throw Error('Enter a valid USDT retail price');
        const live=catalog().find(g=>g.id===pend.id);
        const now=Date.now();
        const existing=db.products.find(x=>x.id===pend.id);
        const entry={
          id:pend.id,routed:Boolean(live),price:priceCents,active:true,
          cost:live?.best?.cost??pend.costCents??priceCents,
          name:clean(a.name||pend.name)||pend.name,
          customName:clean(a.customName||'')||'',
          customNameAr:clean(a.customNameAr||'')||'',
          customNameEn:clean(a.customNameEn||'')||'',
          customNameFr:clean(a.customNameFr||'')||'',
          brand:typeof a.brand==='string'&&/^(brand\d{1,3}|more|)$/.test(a.brand)?a.brand:(pend.brand||''),
          delayed:a.deliveryMode==='manual'?true:a.deliveryMode==='auto'?false:Boolean(live?.manual??pend.manual),
          deliveryMode:['auto','manual'].includes(String(a.deliveryMode||''))?String(a.deliveryMode):'',
          descStructured:a.descStructured?sanitizeStructuredDesc(a.descStructured):null,
          approvedAt:now,approvedBy:'admin',updatedAt:now
        };
        if(existing)Object.assign(existing,entry);
        else db.products.push({...entry,featured:false,priceLocked:false,notes:'',desc:'',createdAt:now,costHistory:[]});
        pend.status='approved';
        store.recordAudit('admin','product.pending_approve',entry.id,'Approved & published '+entry.name+' ('+fmtUsdt(priceCents)+')');
        save();
        let announced=false;
        if(a.announce!==false&&getStockChannelId()&&env.TELEGRAM_BOT_TOKEN){
          const view=buildNewProductView({
            id:entry.id,name:entry.customNameEn||entry.customName||entry.name,
            iconKey:live?productRole(live):(entry.brand||'star'),
            price:priceCents,stock:live?.best?.stock??pend.stock,
            manual:entry.delayed,warranty:live?.spec?.warranty||null
          },{botUsername,lang:'en',includeNotifyBtn:true});
          const sent=await watcher.sendView(getStockChannelId(),view);
          announced=Boolean(sent?.ok);
        }
        result={ok:true,id:entry.id,announced};
      }else if(a.op==='importRephrase'||a.op==='updatePricingPolicy'||a.op==='dismissPendingProduct'||a.op==='dismissPendingDrop'||a.op==='applyPendingDrop'||a.op==='applyAllPendingDrops'||a.op==='recalculatePrices'||a.op==='createRedeemCode'||a.op==='toggleRedeemCode'||a.op==='deleteRedeemCode'||a.op==='clearCustomerPayout'){
        result=action(a)||{ok:true,updated:0};
      }else if(a.op==='testAlert'){
        const kind=['restock','bulk_restock','price_drop','new_product','sold_out','order_completed','deposit_successful'].includes(a.kind)?a.kind:'price_drop';
        const sampleProd=db.products.find(p=>p.routed&&p.active)||db.products[0];
        const sampleIcon=sampleProd?.brand||'brand1';
        const lang='en';
        let view;
        if(kind==='new_product'){
          view=buildNewProductView({id:sampleProd?.id||'demo',name:'Super Duolingo 1Y',nameAr:'Super Duolingo · سنة واحدة',iconKey:sampleIcon,price:200},{botUsername,lang});
        }else if(kind==='sold_out'){
          view=buildSoldOutView({kind:'sold_out',id:sampleProd?.id||'demo',name:sampleProd?.customName||sampleProd?.name||'ChatGPT Plus 1 Month',iconKey:sampleIcon,prevStock:18},{botUsername,lang});
        }else if(kind==='order_completed'){
          view=buildOrderCompletedView({id:'ORD-CEE49971',name:sampleProd?.customName||sampleProd?.name||'CapCut Pro 1 Month FW',quantity:1,price:sampleProd?.price||145},{lang:'en'});
        }else if(kind==='deposit_successful'){
          view=buildDepositSuccessfulView({id:'TOP-4725688640',method:'binance_pay',amountCents:500,refId:'47256812348640'},{botUsername,lang:'en'});
        }else if(kind==='bulk_restock'){
          const sampleList=[
            {kind:'restock',id:sampleProd?.id||'demo1',name:'Codex API 100M 3 Days',nameAr:'Codex API 100M · 3 أيام',iconKey:'brand2',added:30,stock:47,price:599,manual:false,warranty:{kind:'days',n:3}},
            {kind:'restock',id:'demo2',name:'Claude API 10M Tokens 1 Day',nameAr:'Claude API 10M Tokens · يوم واحد',iconKey:'brand1',added:88,stock:108,price:150,manual:false,warranty:{kind:'days',n:1}},
            {kind:'restock',id:'demo3',name:'Canva Pro 1 Year',nameAr:'Canva Pro · سنة واحدة',iconKey:'brand8',added:15,stock:25,price:249,manual:false,warranty:{kind:'full'}}
          ];
          view=buildBulkAnnouncementView(sampleList,{botUsername,lang,includeMute:a.target!=='channel'&&a.target!=='stock'});
        }else{
          const sampleEv=kind==='price_drop'
            ?{kind:'price_drop',id:sampleProd?.id||'demo',name:sampleProd?.customName||sampleProd?.name||'VEXO SUB Pro Plan',nameAr:sampleProd?.customName||sampleProd?.name||'باقة VEXO SUB',iconKey:sampleIcon,oldPrice:(sampleProd?.price||500)+150,newPrice:sampleProd?.price||500,dropPct:23,stock:12,manual:false,warranty:{kind:'days',n:30}}
            :{kind:'restock',id:sampleProd?.id||'demo',name:sampleProd?.customName||sampleProd?.name||'Claude API 10M Tokens 1 Day',nameAr:sampleProd?.customName||sampleProd?.name||'Claude API 10M Tokens · يوم واحد',iconKey:sampleIcon,added:88,stock:108,price:sampleProd?.price||150,manual:false,warranty:{kind:'days',n:1}};
          view=buildPublicAnnouncementView(sampleEv,{botUsername,lang,includeMute:a.target!=='channel'&&a.target!=='stock'});
        }
        const safeTarget=['channel','stock','updates','admin'].includes(a.target)?a.target:'admin';
        const dest=safeTarget==='channel'?getPublicChannelId():safeTarget==='stock'?getStockChannelId():safeTarget==='updates'?getUpdatesChatId():primaryAdminId();
        if(dest&&env.TELEGRAM_BOT_TOKEN){
          const sent=await watcher.sendView(dest,view);
          if(sent.ok){
            store.recordNotification(safeTarget,'test_'+kind,'Test '+kind+' alert sent',1);
            save();
          }
          result={ok:sent.ok,sentTo:safeTarget,preview:renderMessage(view,false).text,error:sent.ok?undefined:(sent.error||'Send failed')};
        }else{
          result={ok:true,sentTo:'preview_only',preview:renderMessage(view,false).text};
        }
      }else if(a.op==='quote'&&batCatalog.some(p=>p.id===a.id)){
        const quote=await batRead('quote',a.id);
        const q=quote?.data?.quote??quote?.data??quote?.quote??quote;
        result=Object.fromEntries(['price','total','unit_price','stock','delivery_type','currency','in_stock','available','quantity'].filter(k=>
          ['string','number','boolean'].includes(typeof q?.[k])).map(k=>[k,String(q[k]).slice(0,40)]));
      }else if(a.op==='exportBackup'){
        result=store.exportBackup();
      }else if(a.op==='exportCsv'){
        result={csv:store.exportOrdersCsv(a.paidOnly===true?db.orders.filter(isPaidOrder):db.orders),filename:'vexo-sub-orders-'+day(Date.now())+'.csv'};
      }else if(a.op==='summary'){
        result=summary();
      }else if(a.op==='screen'){
        const safeScreenCmd=typeof a.cmd==='string'?a.cmd.slice(0,220):'home';
        const view=await customerScreen('browser',safeScreenCmd,a.review===true?true:a.delay===true?'delay':false);
        result={...view,rendered:renderMessage(view,true),fallbackText:renderMessage(view,false).text};
      }else{
        action(a);result={ok:true};
      }
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify(result));
    }catch(err){
      res.writeHead(400,{'Content-Type':'application/json'});
      const safeMsg=typeof err?.message==='string'&&err.message.length<120&&!/[\\/]/.test(err.message)?err.message:'Invalid request';
      res.end(JSON.stringify({error:safeMsg}));
    }
  });
  return {server,nonce};
}

const BLOCKED_ENV_KEYS=new Set(['NODE_OPTIONS','NODE_PATH','PATH','LD_PRELOAD','LD_LIBRARY_PATH','DYLD_INSERT_LIBRARIES','COMSPEC','SYSTEMROOT','HOME','USERPROFILE']);
function loadLocalEnv(envPath=path.join(__dirname,'.env')){
  try{
    if(!fs.existsSync(envPath))return;
    const raw=fs.readFileSync(envPath,'utf8');
    for(const line of raw.split(/\r?\n/)){
      let s=line.trim();
      if(!s||s.startsWith('#'))continue;
      if(s.startsWith('export '))s=s.slice(7).trim();
      const eq=s.indexOf('=');
      if(eq<=0)continue;
      const key=s.slice(0,eq).trim();
      if(!/^[A-Z0-9_]{2,64}$/.test(key)||BLOCKED_ENV_KEYS.has(key)||env[key]!==undefined)continue;
      let val=s.slice(eq+1).trim();
      if((val.startsWith('"')&&val.endsWith('"'))||(val.startsWith("'")&&val.endsWith("'")))val=val.slice(1,-1);
      if(val!=='')env[key]=val;
    }
  }catch{}
}

function start(){
  loadLocalEnv();
  const cloudSecret=String(env.CLOUD_ADMIN_SECRET||'');
  const cloudMode=Boolean(env.PORT&&cloudSecret.length>=24);
  const rawPort=/^\d{4,5}$/.test((cloudMode?env.PORT:env.TAKILA_PORT)||'')?Number(cloudMode?env.PORT:env.TAKILA_PORT):4781;
  const port=rawPort>=1024&&rawPort<=65535?rawPort:4781;
  const bindHost=cloudMode?'0.0.0.0':'127.0.0.1';
  const {server}=createServer({host:bindHost,port,cloudSecret:cloudMode?cloudSecret:''});
  const timer=setInterval(()=>settle(),500).unref();
  server.on('error',err=>{
    console.error(err.code==='EADDRINUSE'?'Port '+port+' is already in use. Stop the running VEXO SUB instance first.':'Server error: '+err.message);
    process.exit(1);
  });
  server.listen(port,bindHost,()=>{
    console.log(cloudMode?'VEXO SUB cloud API listening on 0.0.0.0:'+port+' (authenticated)':'VEXO SUB preview at http://127.0.0.1:'+port);
    console.log('Emoji role matches',Object.keys(custom).length,'verified catalog IDs',emojiCatalog.length);
    if(env.STOREBAT_KEY||env.HMK_KEY||env.ASSM_KEY||env.DIGITSPOT_KEY||env.TOOLVERIO_KEY||env.TIGER_KEY||env.BUNNY_KEY)watcher.start();
    if(binance.hasCredentials())binance.checkHealth().catch(()=>{});
    if(bybit.hasCredentials())bybit.checkHealth().catch(()=>{});
    if(env.TELEGRAM_BOT_TOKEN&&(primaryAdminId()||previewUserIds().size)){
      tg('getMe',{}).then(me=>{if(me?.username)botUsername=me.username}).catch(()=>{});
      cacheConfiguredChatTypes().catch(()=>{});
      tg('setMyCommands',{commands:[
        {command:'start',description:'Open VEXO SUB menu'},
        {command:'shop',description:'Browse store & live prices'},
        {command:'wallet',description:'Wallet & top-up methods'},
        {command:'withdraw',description:'Manual USDT withdrawals'},
        {command:'orders',description:'Order history & receipts'},
        {command:'profile',description:'Account summary'},
        {command:'search',description:'Search products'},
        {command:'settings',description:'Language & alert settings'},
        {command:'help',description:'Guide & support'}
      ]}).catch(()=>{});
      poll();
    }
  });
  const shutdown=()=>{polling=false;watcher.stop();clearInterval(timer);server.closeAllConnections?.();server.close(()=>process.exit(0))};
  process.once('SIGINT',shutdown);
  process.once('SIGTERM',shutdown);
  return server;
}

module.exports={
  selectedForShop,walletAdjustmentView,messageEntities,renderMessage,visitors,customerScreen,catalog,normalizeBat,normalizeAssm,
  screen,action,summary,settle,hmk,hmkResult,lookupHmk,assm,assmMoney,assmQuote,assmPayload,
  assmResult,lookupAssm,batRequest,inspectBat,html,keyboard,parseTelegramCommand,createServer,
  start,db,store,emojiCatalog,parseUsdtCents,fmtUsdt,binance,bybit,verifyCustomerTopup,topupsEnabled,bybitTopupsEnabled,
  watcher,calculateRetailCents,resolveTelegramOwner,previewUserIds,publicModeEnabled,checkoutMode,liveFulfillmentEnabled,withdrawalsEnabled,forceJoinEnabled,requiredJoinChats,checkUserJoined,joinRequiredView,validatePayoutDestination,PAYOUT_METHODS,
  ds,dsMoney,dsQuote,dsPayload,dsResult,lookupDs,normalizeDs,
  tvr,tvrMoney,tvrQuote,tvrPayload,tvrResult,lookupTvr,normalizeTvr,
  tiger,TIGER_ALLOWED_IDS,tigerMoney,tigerQuote,tigerPayload,tigerResult,lookupTiger,normalizeTiger,
  bunny,BUNNY_ALLOWED_IDS,bunnyQuote,normalizeBunny,usableBunny,
  issueAdminMagicToken,consumeAdminMagicToken,verifyAdminCloudSession,revokeAdminCloudSession
};
if(require.main===module)start();
