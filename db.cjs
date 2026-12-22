'use strict';
// Schema-versioned local state store for VEXO SUB (USDT integer cents, Schema v9).
// Zero dependencies, Windows-safe atomic writes, rolling backup recovery, and audit log.
const fs=require('node:fs'), path=require('node:path');
const {randomUUID}=require('node:crypto');
const {clean}=require('./routing.cjs');
const {DEFAULT_TIERS,sanitizeTiers}=require('./pricing.cjs');
const {isSafeKey,safeOwn,cleanMultiline,isRealCustomerId}=require('./shared.cjs');

const SCHEMA_VERSION=10;
const MAX_PENDING_PRODUCTS=300;
const MAX_PENDING_DROPS=300;
const MAX_WATCHLIST=30;
const MAX_TOPUP_INTENTS=2000;
const INTENT_TTL_MS=1800000; // 30 minutes
const DAY=86400000;
const MAX_AUDIT=500;
const MAX_NOTIFS=200;
const MAX_TOPUPS=2000;
const MAX_WITHDRAWALS=2000;
const MAX_REDEEM_CODES=1000;
const PAYOUT_METHODS=new Set(['binance_pay','bybit','usdt_bep20','usdt_aptos','usdt_trc20']);
function validatePayoutDestination(method,raw){
  const s=String(raw??'').trim();
  if(method==='binance_pay')return /^\d{6,16}$/.test(s)?s:null;
  if(method==='bybit')return /^\d{5,16}$/.test(s)?s:null;
  if(method==='usdt_bep20')return /^0x[a-fA-F0-9]{40}$/.test(s)?s:null;
  if(method==='usdt_aptos')return /^0x[a-fA-F0-9]{64}$/.test(s)?s:null;
  if(method==='usdt_trc20')return /^T[1-9A-HJ-NP-Za-km-z]{25,40}$/.test(s)?s:null;
  return null;
}
const MAX_DAILY_STATS=90;
const MAX_COST_HISTORY=12;
const MAX_EVENTS=30;
const MAX_PRICE_CENTS=1000000; // $10,000.00 USDT
const MAX_BALANCE_CENTS=100000000; // $1,000,000.00 USDT
const LANGS=new Set(['ar','en','fr']);
const STAT_KEYS=['newUsers','clicks','commands','ordersCreated','ordersDelivered','revenueCents','profitCents','topupsCount','topupsCents','blockedByUsers','bannedCount','broadcastsSent','redeemClaims'];
const dayKey=ts=>new Date(Number.isFinite(ts)?ts:Date.now()).toISOString().slice(0,10);
// Old global counters include admin and demo sessions. Only assign historical
// activity to a date when the entire customer history falls on that UTC day.
function activityHistory(c){
  const rows={};
  if(c.activityDaily && typeof c.activityDaily==='object'){
    const keys=Object.keys(c.activityDaily).filter(k=>/^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-MAX_DAILY_STATS);
    for(const k of keys){
      const v=c.activityDaily[k];
      if(Number.isSafeInteger(v?.clicks)&&v.clicks>=0&&Number.isSafeInteger(v.commands)&&v.commands>=0)
        rows[k]={clicks:v.clicks,commands:v.commands};
    }
  }else if(Number.isFinite(c.firstSeen)&&Number.isFinite(c.lastSeen)&&dayKey(c.firstSeen)===dayKey(c.lastSeen)){
    rows[dayKey(c.firstSeen)]={clicks:Number.isSafeInteger(c.clicks)&&c.clicks>0?c.clicks:0,commands:Number.isSafeInteger(c.commands)&&c.commands>0?c.commands:0};
  }
  return rows;
}
function emptyDailyBucket(){
  return Object.fromEntries(STAT_KEYS.map(k=>[k,0]));
}
function normalizeCode(raw){
  return String(raw??'').toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,40);
}

function parseUsdtCents(val){
  if(typeof val==='string'){
    const s=val.trim();
    if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(s))return null;
    const [w,f='']=s.split('.');
    const n=Number(w)*100+Number(f.padEnd(2,'0'));
    return Number.isSafeInteger(n)&&n>=1&&n<=MAX_PRICE_CENTS?n:null;
  }
  if(typeof val==='number'&&Number.isSafeInteger(val)&&val>=1&&val<=MAX_PRICE_CENTS)return val;
  return null;
}

function fmtUsdt(cents,withUnit=true){
  const n=Number.isSafeInteger(cents)?cents:0;
  return '$'+(n/100).toFixed(2)+(withUnit?' USDT':'');
}

function defaultWatcher(){
  return {
    pollIntervalMs:3000,
    announceCooldownMs:300000,     // 5 min coalesced window (updates / deals / DM)
    productCooldownMs:1800000,     // 30 min per-product cooldown (deals / DM)
    stockAnnounceCooldownMs:600000,// 10 min coalesced digest window for @vexosubstock
    stockProductCooldownMs:3600000,// 60 min per-product cooldown for @vexosubstock
    maxStockPostsPerHour:6,        // hard anti-spam ceiling for @vexosubstock
    bigRestockMinQty:20,           // big restock when already in stock (+20 units)
    bigRestockMinPct:50,           // big restock % gain when already in stock (+50%)
    restockFromZeroMinQty:10,      // min units when coming back 0 -> N
    soldOutMinPrevStock:5,         // skip noisy 1->0 sold-out flickers
    channelMinDropPct:15,          // flagship drop threshold for @vexosub
    announceMode:'bulk',
    adminAlertsEnabled:false,      // Removed noisy Catalog Update DMs to admin
    channelBroadcastEnabled:false,
    stockChannelBroadcastEnabled:false,
    updatesChatEnabled:false,
    dmBroadcastEnabled:false,
    channelEvents:{new_product:false,price_drop:true},
    stockEvents:{new_product:true,restock:true,sold_out:true,price_drop:false},
    updatesEvents:{price_drop:true,sold_out:false},
    minDropPct:5
  };
}

function defaultSettings(){
  return {
    defaultLang:'ar',
    currency:'USDT',
    defaultMarginPct:30,
    minProfitCents:50,
    pricingTiers:DEFAULT_TIERS.map(t=>({...t})),
    roundStepCents:5,
    autoApplyPriceDrops:true,
    hideOutOfStockOnShop:true,
    watcher:defaultWatcher(),
    supportHandle:'',
    maintenanceNote:'',
    binanceTopupsEnabled:false,
    bybitTopupsEnabled:false,
    withdrawalsEnabled:false,
    minWithdrawCents:100,
    forceJoinEnabled:false,
    publicModeEnabled:false,
    checkoutMode:'preview',
    invoiceStrictMode:false,
    newProductApproval:true,
    priceDropMode:'keep_profit',
    priceDropApproval:'auto'
  };
}

function initial(){
  const now=Date.now();
  const products=[
    {id:'art',name:'Studio • Brush collection',nameAr:'مجموعة فرش التصميم الرقمي',nameFr:'Studio • Collection de pinceaux',
      price:180,active:true,desc:'24 illustration brushes for a new sketchbook.',descAr:'24 فرشاة رقمية احترافية للرسم والتصميم.',descFr:'24 pinceaux numériques pour vos illustrations.',
      createdAt:now,updatedAt:now},
    {id:'music',name:'Loop • Audio pack',nameAr:'حزمة مقاطع صوتية احترافية',nameFr:'Loop • Pack audio',
      price:120,active:true,desc:'A set of 12 original instrumental loops.',descAr:'مجموعة من 12 مقطعًا صوتيًا أصليًا للمونتاج.',descFr:'Un ensemble de 12 boucles instrumentales originales.',
      createdAt:now,updatedAt:now},
    {id:'learn',name:'Focus • Study planner',nameAr:'مخطط الدراسة والتنظيم الشهري',nameFr:'Focus • Planificateur d’études',
      price:85,active:true,desc:'A printable planner for your next 30 days.',descAr:'مخطط رقمي جاهز لتنظيم دراستك لمدة 30 يومًا.',descFr:'Un planificateur imprimable pour vos 30 prochains jours.',
      createdAt:now,updatedAt:now}
  ];
  const orders=[];
  [2,4,3,6,4,7,5].forEach((n,i)=>{
    for(let j=0;j<n;j++){
      const p=products[(i+j)%3];
      const at=now-(6-i)*DAY;
      orders.push({
        id:'S'+(100+orders.length),at,owner:'sample',name:p.name,price:p.price,
        product:p.id,state:'Delivered',deliveredAt:at,
        events:[{at,state:'Delivered',by:'sample',note:'Sample preview order'}]
      });
    }
  });
  return {
    version:SCHEMA_VERSION,
    products,
    orders,
    paused:false,
    lang:{},
    storeLanguage:{},
    offset:0,
    overrides:{},
    customers:{},
    topups:[],
    topupIntents:[],
    withdrawals:[],
    redeemCodes:[],
    pendingProducts:[],
    pendingPriceDrops:[],
    claimedRefs:{},
    statsDaily:{},
    audit:[],
    notificationsLog:[],
    settings:defaultSettings(),
    updatedAt:now
  };
}

function sanitizeOverrideMap(raw){
  const out={};
  if(!raw||typeof raw!=='object')return out;
  for(const [k,v] of Object.entries(raw)){
    if(isSafeKey(k)&&/^[a-z0-9_]{1,40}$/i.test(k)&&typeof v==='string'&&/^\d{15,21}$/.test(v))out[k]=v;
  }
  return out;
}

function sanitizeText(val,max=160){
  return String(val??'').replace(/[\r\n\t]+/g,' ').trim().slice(0,max);
}

function sanitizeMultiline(val,max=500){
  return cleanMultiline(val,max);
}

function sanitizeWatcher(raw){
  const base=defaultWatcher();
  if(!raw||typeof raw!=='object')return base;
  const poll=Number.isSafeInteger(raw.pollIntervalMs)&&raw.pollIntervalMs>=2000&&raw.pollIntervalMs<=60000?raw.pollIntervalMs:base.pollIntervalMs;
  const annCd=Number.isSafeInteger(raw.announceCooldownMs)&&raw.announceCooldownMs>=0&&raw.announceCooldownMs<=3600000?raw.announceCooldownMs:base.announceCooldownMs;
  const prodCd=Number.isSafeInteger(raw.productCooldownMs)&&raw.productCooldownMs>=0&&raw.productCooldownMs<=86400000?raw.productCooldownMs:base.productCooldownMs;
  const stockAnnCd=Number.isSafeInteger(raw.stockAnnounceCooldownMs)&&raw.stockAnnounceCooldownMs>=0&&raw.stockAnnounceCooldownMs<=3600000?raw.stockAnnounceCooldownMs:base.stockAnnounceCooldownMs;
  const stockProdCd=Number.isSafeInteger(raw.stockProductCooldownMs)&&raw.stockProductCooldownMs>=0&&raw.stockProductCooldownMs<=86400000?raw.stockProductCooldownMs:base.stockProductCooldownMs;
  const maxHr=Number.isSafeInteger(raw.maxStockPostsPerHour)&&raw.maxStockPostsPerHour>=1&&raw.maxStockPostsPerHour<=60?raw.maxStockPostsPerHour:base.maxStockPostsPerHour;
  const bigQty=Number.isSafeInteger(raw.bigRestockMinQty)&&raw.bigRestockMinQty>=1&&raw.bigRestockMinQty<=10000?raw.bigRestockMinQty:base.bigRestockMinQty;
  const bigPct=Number.isSafeInteger(raw.bigRestockMinPct)&&raw.bigRestockMinPct>=1&&raw.bigRestockMinPct<=1000?raw.bigRestockMinPct:base.bigRestockMinPct;
  const zeroQty=Number.isSafeInteger(raw.restockFromZeroMinQty)&&raw.restockFromZeroMinQty>=1&&raw.restockFromZeroMinQty<=10000?raw.restockFromZeroMinQty:base.restockFromZeroMinQty;
  const soldMin=Number.isSafeInteger(raw.soldOutMinPrevStock)&&raw.soldOutMinPrevStock>=1&&raw.soldOutMinPrevStock<=10000?raw.soldOutMinPrevStock:base.soldOutMinPrevStock;
  const chDrop=Number.isSafeInteger(raw.channelMinDropPct)&&raw.channelMinDropPct>=1&&raw.channelMinDropPct<=90?raw.channelMinDropPct:base.channelMinDropPct;
  const mode=raw.announceMode==='separate'?'separate':'bulk';
  const minDrop=Number.isSafeInteger(raw.minDropPct)&&raw.minDropPct>=1&&raw.minDropPct<=90?raw.minDropPct:base.minDropPct;
  const pickEv=(obj,def)=>{
    const out={...def};
    if(obj&&typeof obj==='object'){
      for(const k of Object.keys(def))if(obj[k]!==undefined)out[k]=Boolean(obj[k]);
    }
    return out;
  };
  return {
    pollIntervalMs:poll,
    announceCooldownMs:annCd,
    productCooldownMs:prodCd,
    stockAnnounceCooldownMs:stockAnnCd,
    stockProductCooldownMs:stockProdCd,
    maxStockPostsPerHour:maxHr,
    bigRestockMinQty:bigQty,
    bigRestockMinPct:bigPct,
    restockFromZeroMinQty:zeroQty,
    soldOutMinPrevStock:soldMin,
    channelMinDropPct:chDrop,
    announceMode:mode,
    adminAlertsEnabled:raw.adminAlertsEnabled===true,
    channelBroadcastEnabled:Boolean(raw.channelBroadcastEnabled),
    stockChannelBroadcastEnabled:Boolean(raw.stockChannelBroadcastEnabled),
    updatesChatEnabled:Boolean(raw.updatesChatEnabled),
    dmBroadcastEnabled:Boolean(raw.dmBroadcastEnabled),
    channelEvents:pickEv(raw.channelEvents,base.channelEvents),
    stockEvents:pickEv(raw.stockEvents,base.stockEvents),
    updatesEvents:pickEv(raw.updatesEvents,base.updatesEvents),
    minDropPct:minDrop
  };
}

function migrate(raw){
  if(!raw||typeof raw!=='object')return initial();
  const base=initial();
  const demoMap=new Map(base.products.map(p=>[p.id,p]));
  const now=Date.now();
  const data={
    version:SCHEMA_VERSION,
    products:Array.isArray(raw.products)?raw.products.filter(p=>p&&typeof p.id==='string'&&p.id).map(p=>{
      const demo=demoMap.get(p.id);
      return {
        ...p,
        id:String(p.id).slice(0,40),
        name:String(p.name||'').slice(0,120),
        nameAr:typeof p.nameAr==='string'&&p.nameAr?p.nameAr:(demo?.nameAr||''),
        nameFr:typeof p.nameFr==='string'&&p.nameFr?p.nameFr:(demo?.nameFr||''),
        price:Number.isSafeInteger(p.price)&&p.price>0&&p.price<=MAX_PRICE_CENTS?p.price:100,
        active:Number.isSafeInteger(p.price)&&p.price>0&&p.price<=MAX_PRICE_CENTS?p.active!==false:false,
        priceLocked:Boolean(p.priceLocked),
        lastPriceCents:Number.isSafeInteger(p.lastPriceCents)&&p.lastPriceCents>0&&p.lastPriceCents<=MAX_PRICE_CENTS?p.lastPriceCents:null,
        lastPriceDropAt:Number.isFinite(p.lastPriceDropAt)?p.lastPriceDropAt:null,
        desc:typeof p.desc==='string'?p.desc.slice(0,500):'',
        descAr:typeof p.descAr==='string'&&p.descAr?p.descAr:(demo?.descAr||''),
        descFr:typeof p.descFr==='string'&&p.descFr?p.descFr:(demo?.descFr||''),
        customName:typeof p.customName==='string'?clean(p.customName).slice(0,90):'',
        customDesc:typeof p.customDesc==='string'?sanitizeMultiline(p.customDesc,500):'',
        customDescAr:typeof p.customDescAr==='string'?sanitizeMultiline(p.customDescAr,500):'',
        customDescEn:typeof p.customDescEn==='string'?sanitizeMultiline(p.customDescEn,500):'',
        customDescFr:typeof p.customDescFr==='string'?sanitizeMultiline(p.customDescFr,500):'',
        brand:typeof p.brand==='string'&&/^(brand\d{1,3}|more|)$/.test(p.brand)?p.brand:'',
        featured:Boolean(p.featured),
        notes:typeof p.notes==='string'?sanitizeText(p.notes,300):'',
        createdAt:Number.isFinite(p.createdAt)?p.createdAt:now,
        updatedAt:Number.isFinite(p.updatedAt)?p.updatedAt:now,
        costHistory:Array.isArray(p.costHistory)?p.costHistory.filter(c=>c&&Number.isSafeInteger(c.cost)&&c.cost>0).slice(-MAX_COST_HISTORY).map(c=>({at:Number.isFinite(c.at)?c.at:now,cost:c.cost,source:sanitizeText(c.source||'unknown',24)})):[]
      };
    }):base.products,
    orders:Array.isArray(raw.orders)?raw.orders.filter(o=>o&&typeof o.id==='string'&&o.id).map(o=>({
      ...o,
      id:String(o.id).slice(0,64),
      at:Number.isFinite(o.at)?o.at:now,
      owner:String(o.owner||'sample').slice(0,40),
      name:String(o.name||'').slice(0,120),
      price:Number.isSafeInteger(o.price)&&o.price>=0&&o.price<=MAX_PRICE_CENTS?o.price:0,
      state:['Pending','Fulfilling','Review','Delivered','Cancelled'].includes(o.state)?o.state:'Review',
      debitedCents:Number.isSafeInteger(o.debitedCents)&&o.debitedCents>=0&&o.debitedCents<=MAX_PRICE_CENTS?o.debitedCents:0,
      refundedCents:Number.isSafeInteger(o.refundedCents)&&o.refundedCents>=0&&o.refundedCents<=MAX_PRICE_CENTS?o.refundedCents:0,
      idempotencyKey:typeof o.idempotencyKey==='string'?sanitizeText(o.idempotencyKey,64):'',
      supplierOrderId:typeof o.supplierOrderId==='string'?sanitizeText(o.supplierOrderId,80):'',
      fulfillmentMode:['preview','manual','live'].includes(o.fulfillmentMode)?o.fulfillmentMode:'preview',
      note:typeof o.note==='string'?sanitizeText(o.note,300):'',
      events:Array.isArray(o.events)&&o.events.length
        ?o.events.filter(e=>e&&typeof e==='object').slice(-MAX_EVENTS).map(e=>({at:Number.isFinite(e.at)?e.at:now,state:sanitizeText(e.state||'Pending',24),by:sanitizeText(e.by||'system',32),note:sanitizeText(e.note||'',160)}))
        :[{at:Number.isFinite(o.at)?o.at:now,state:o.state||'Pending',by:'system',note:'Migrated record'}]
    })):base.orders,
    paused:Boolean(raw.paused),
    lang:{},
    storeLanguage:{},
    offset:Number.isSafeInteger(raw.offset)&&raw.offset>=0?raw.offset:0,
    overrides:sanitizeOverrideMap(raw.overrides),
    customers:{},
    topups:Array.isArray(raw.topups)?raw.topups.filter(t=>t&&typeof t.id==='string'&&t.id).slice(-MAX_TOPUPS).map(t=>({
      id:String(t.id).slice(0,40),
      owner:String(t.owner||'').slice(0,40),
      method:String(t.method||'binance_pay').slice(0,32),
      network:String(t.network||'PAY').slice(0,16),
      amountCents:Number.isSafeInteger(t.amountCents)?t.amountCents:0,
      refId:sanitizeText(t.refId||'',140),
      binanceTxId:sanitizeText(t.binanceTxId||'',140),
      status:['Credited','Adjusted','Rejected','Pending'].includes(t.status)?t.status:'Credited',
      createdAt:Number.isFinite(t.createdAt)?t.createdAt:now,
      creditedAt:Number.isFinite(t.creditedAt)?t.creditedAt:null,
      txTime:Number.isFinite(t.txTime)?t.txTime:null,
      note:sanitizeText(t.note||'',240)
    })):[],
    topupIntents:Array.isArray(raw.topupIntents)?raw.topupIntents.filter(i=>i&&typeof i.id==='string'&&i.id&&now-(i.createdAt||0)<DAY).slice(-MAX_TOPUP_INTENTS).map(i=>({
      id:String(i.id).slice(0,40),
      owner:String(i.owner||'').slice(0,40),
      method:sanitizeText(i.method||'binance_pay',32),
      expectedAmountCents:Number.isSafeInteger(i.expectedAmountCents)&&i.expectedAmountCents>0?i.expectedAmountCents:null,
      status:['Pending','Claimed','Expired'].includes(i.status)?i.status:'Pending',
      createdAt:Number.isFinite(i.createdAt)?i.createdAt:now,
      expiresAt:Number.isFinite(i.expiresAt)?i.expiresAt:now+INTENT_TTL_MS
    })):[],
    withdrawals:Array.isArray(raw.withdrawals)?raw.withdrawals.filter(w=>w&&typeof w.id==='string'&&w.id&&PAYOUT_METHODS.has(w.method)).slice(-MAX_WITHDRAWALS).map(w=>({
      id:String(w.id).slice(0,40),
      owner:String(w.owner||'').slice(0,40),
      method:String(w.method),
      destination:sanitizeText(w.destination||'',128),
      amountCents:Number.isSafeInteger(w.amountCents)&&w.amountCents>0&&w.amountCents<=MAX_PRICE_CENTS?w.amountCents:0,
      feeMode:w.feeMode==='internal_zero_fee'?'internal_zero_fee':'network_fee_on_user',
      status:['Pending','Paid','Rejected'].includes(w.status)?w.status:'Pending',
      createdAt:Number.isFinite(w.createdAt)?w.createdAt:now,
      resolvedAt:Number.isFinite(w.resolvedAt)?w.resolvedAt:null,
      resolvedBy:sanitizeText(w.resolvedBy||'',32),
      txRef:sanitizeText(w.txRef||'',140),
      note:sanitizeText(w.note||'',240)
    })).filter(w=>w.amountCents>0&&w.destination):[],
    redeemCodes:Array.isArray(raw.redeemCodes)?raw.redeemCodes.filter(r=>r&&typeof r.code==='string'&&normalizeCode(r.code)).slice(-MAX_REDEEM_CODES).map(r=>{
      const validAmt=Number.isSafeInteger(r.amountCents)&&r.amountCents>0&&r.amountCents<=MAX_PRICE_CENTS;
      const usedBy=Array.isArray(r.usedBy)?r.usedBy.filter(u=>u&&isSafeKey(u.owner)).slice(-1000).map(u=>({owner:String(u.owner).slice(0,40),at:Number.isFinite(u.at)?u.at:now})):[];
      const maxUses=Number.isSafeInteger(r.maxUses)&&r.maxUses>=1&&r.maxUses<=1000?r.maxUses:1;
      const usedCount=Number.isSafeInteger(r.usedCount)&&r.usedCount>=0?Math.max(r.usedCount,usedBy.length):usedBy.length;
      return {
        id:String(r.id||('RC-'+randomUUID().slice(0,8).toUpperCase())).slice(0,40),
        code:normalizeCode(r.code),
        amountCents:validAmt?r.amountCents:100,
        maxUses,
        usedCount,
        usedBy,
        expiresAt:Number.isFinite(r.expiresAt)&&r.expiresAt>0?r.expiresAt:null,
        note:sanitizeText(r.note||'',200),
        active:validAmt&&r.active!==false,
        createdAt:Number.isFinite(r.createdAt)?r.createdAt:now,
        createdBy:sanitizeText(r.createdBy||'admin',32)
      };
    }):[],
    pendingProducts:Array.isArray(raw.pendingProducts)?raw.pendingProducts.filter(x=>x&&typeof x.id==='string'&&x.id).slice(-MAX_PENDING_PRODUCTS).map(x=>({
      id:String(x.id).slice(0,48),
      name:sanitizeText(x.name||'',120),
      brand:typeof x.brand==='string'&&/^(brand\d{1,3}|more|)$/.test(x.brand)?x.brand:'',
      source:sanitizeText(x.source||'',16),
      stock:Number.isSafeInteger(x.stock)&&x.stock>=0?x.stock:null,
      inStock:Boolean(x.inStock),
      costCents:Number.isSafeInteger(x.costCents)&&x.costCents>0?x.costCents:null,
      suggestedPriceCents:Number.isSafeInteger(x.suggestedPriceCents)&&x.suggestedPriceCents>0?x.suggestedPriceCents:null,
      manual:Boolean(x.manual),
      rawDesc:sanitizeMultiline(x.rawDesc||'',1200),
      detectedAt:Number.isFinite(x.detectedAt)?x.detectedAt:now,
      status:['pending','dismissed','approved'].includes(x.status)?x.status:'pending'
    })):[],
    pendingPriceDrops:Array.isArray(raw.pendingPriceDrops)?raw.pendingPriceDrops.filter(x=>x&&typeof x.productId==='string'&&x.productId).slice(-MAX_PENDING_DROPS).map(x=>({
      id:String(x.id||('PD-'+x.productId)).slice(0,64),
      productId:String(x.productId).slice(0,48),
      name:sanitizeText(x.name||'',120),
      oldCost:Number.isSafeInteger(x.oldCost)&&x.oldCost>0?x.oldCost:null,
      newCost:Number.isSafeInteger(x.newCost)&&x.newCost>0?x.newCost:null,
      oldPrice:Number.isSafeInteger(x.oldPrice)&&x.oldPrice>0?x.oldPrice:null,
      newPrice:Number.isSafeInteger(x.newPrice)&&x.newPrice>0?x.newPrice:null,
      keptProfitCents:Number.isSafeInteger(x.keptProfitCents)?x.keptProfitCents:null,
      dropPct:Number.isFinite(x.dropPct)?Math.max(0,Math.min(99,Math.round(x.dropPct))):0,
      source:sanitizeText(x.source||'',16),
      detectedAt:Number.isFinite(x.detectedAt)?x.detectedAt:now,
      status:['pending','applied','dismissed'].includes(x.status)?x.status:'pending'
    })):[],
    claimedRefs:{},
    statsDaily:{},
    audit:Array.isArray(raw.audit)?raw.audit.filter(e=>e&&typeof e==='object').slice(-MAX_AUDIT):[],
    notificationsLog:Array.isArray(raw.notificationsLog)?raw.notificationsLog.filter(e=>e&&typeof e==='object').slice(-MAX_NOTIFS):[],
    settings:{...defaultSettings(),...(raw.settings&&typeof raw.settings==='object'?raw.settings:{})},
    updatedAt:Number.isFinite(raw.updatedAt)?raw.updatedAt:now
  };
  if(raw.storeLanguage&&typeof raw.storeLanguage==='object'){
    for(const [k,v] of Object.entries(raw.storeLanguage)){
      if(isSafeKey(k)&&k.length<=40&&LANGS.has(v))data.storeLanguage[k]=v;
    }
  }
  if(raw.claimedRefs&&typeof raw.claimedRefs==='object'){
    for(const [k,v] of Object.entries(raw.claimedRefs)){
      if(isSafeKey(k)&&k.length<=160&&typeof v==='string'&&v.length<=40)data.claimedRefs[k]=v;
    }
  }
  if(raw.statsDaily&&typeof raw.statsDaily==='object'){
    const keys=Object.keys(raw.statsDaily).filter(k=>/^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-MAX_DAILY_STATS);
    for(const k of keys){
      const src=raw.statsDaily[k];
      if(!src||typeof src!=='object')continue;
      const bucket=emptyDailyBucket();
      for(const sk of STAT_KEYS){
        if(Number.isSafeInteger(src[sk])&&src[sk]>=0)bucket[sk]=src[sk];
      }
      data.statsDaily[k]=bucket;
    }
  }
  data.settings.currency='USDT';
  delete data.settings.starsPerUsd;
  data.settings.binanceTopupsEnabled=Boolean(data.settings.binanceTopupsEnabled);
  data.settings.bybitTopupsEnabled=Boolean(data.settings.bybitTopupsEnabled);
  data.settings.withdrawalsEnabled=Boolean(data.settings.withdrawalsEnabled);
  data.settings.minWithdrawCents=Number.isSafeInteger(data.settings.minWithdrawCents)&&data.settings.minWithdrawCents>=10&&data.settings.minWithdrawCents<=100000?data.settings.minWithdrawCents:100;
  data.settings.forceJoinEnabled=Boolean(data.settings.forceJoinEnabled);
  data.settings.publicModeEnabled=Boolean(data.settings.publicModeEnabled);
  data.settings.checkoutMode=['preview','manual','live'].includes(data.settings.checkoutMode)?data.settings.checkoutMode:'preview';
  data.settings.invoiceStrictMode=Boolean(data.settings.invoiceStrictMode);
  data.settings.newProductApproval=data.settings.newProductApproval!==false;
  data.settings.priceDropMode=data.settings.priceDropMode==='tier_formula'?'tier_formula':'keep_profit';
  data.settings.priceDropApproval=data.settings.priceDropApproval==='queue'?'queue':'auto';
  data.settings.pricingTiers=sanitizeTiers(data.settings.pricingTiers);
  data.settings.roundStepCents=[1,5,10,25,99].includes(data.settings.roundStepCents)?data.settings.roundStepCents:5;
  data.settings.autoApplyPriceDrops=data.settings.autoApplyPriceDrops!==false;
  data.settings.hideOutOfStockOnShop=data.settings.hideOutOfStockOnShop!==false;
  data.settings.watcher=sanitizeWatcher(data.settings.watcher);
  if(!LANGS.has(data.settings.defaultLang))data.settings.defaultLang='ar';
  if(!Number.isSafeInteger(data.settings.defaultMarginPct)||data.settings.defaultMarginPct<0||data.settings.defaultMarginPct>500)
    data.settings.defaultMarginPct=30;
  if(!Number.isSafeInteger(data.settings.minProfitCents)||data.settings.minProfitCents<0||data.settings.minProfitCents>100000)
    data.settings.minProfitCents=50;
  const rawHandle=sanitizeText(data.settings.supportHandle,64);
  data.settings.supportHandle=/^@[a-z0-9_]{3,32}$/i.test(rawHandle)?rawHandle:'';
  data.settings.maintenanceNote=clean(data.settings.maintenanceNote||'').slice(0,180);

  if(raw.customers&&typeof raw.customers==='object'){
    for(const [key,c] of Object.entries(raw.customers)){
      if(!c||typeof c!=='object'||!isSafeKey(key))continue;
      const id=String(key).slice(0,40);
      if(!isSafeKey(id))continue;
      const chatId=/^[1-9]\d{4,15}$/.test(String(c.telegramChatId||''))?String(c.telegramChatId):'';
      data.customers[id]={
        id,
        telegramChatId:chatId,
        firstName:sanitizeText(c.firstName||c.first_name||'',80),
        lastName:sanitizeText(c.lastName||c.last_name||'',80),
        username:/^[a-z0-9_]{1,32}$/i.test(c.username||'')?c.username:'',
        lang:LANGS.has(c.lang)?c.lang:(safeOwn(data.storeLanguage,id)&&LANGS.has(data.storeLanguage[id])?data.storeLanguage[id]:data.settings.defaultLang),
        notifications:c.notifications!==false,
        firstSeen:Number.isFinite(c.firstSeen)?c.firstSeen:now,
        lastSeen:Number.isFinite(c.lastSeen)?c.lastSeen:now,
        visits:Number.isSafeInteger(c.visits)&&c.visits>=0?c.visits:1,
        clicks:Number.isSafeInteger(c.clicks)&&c.clicks>=0?c.clicks:0,
        commands:Number.isSafeInteger(c.commands)&&c.commands>=0?c.commands:0,
        activityDaily:activityHistory(c),
        lastAction:sanitizeText(c.lastAction||'',40),
        balanceCents:Number.isSafeInteger(c.balanceCents)&&c.balanceCents>=0&&c.balanceCents<=MAX_BALANCE_CENTS?c.balanceCents:0,
        blocked:Boolean(c.blocked),
        banReason:sanitizeText(c.banReason||'',200),
        bannedAt:Number.isFinite(c.bannedAt)?c.bannedAt:null,
        bannedBy:sanitizeText(c.bannedBy||'',32),
        blockedBot:Boolean(c.blockedBot),
        blockedBotAt:Number.isFinite(c.blockedBotAt)?c.blockedBotAt:null,
        payoutMethods:(()=>{
          const pm={};
          if(c.payoutMethods&&typeof c.payoutMethods==='object'){
            for(const [mk,mv] of Object.entries(c.payoutMethods)){
              if(!isSafeKey(mk)||!PAYOUT_METHODS.has(mk))continue;
              const ok=validatePayoutDestination(mk,mv);
              if(ok)pm[mk]=ok;
            }
          }
          return pm;
        })(),
        watchlist:Array.isArray(c.watchlist)?[...new Set(c.watchlist.filter(x=>typeof x==='string'&&/^[a-z0-9_-]{1,64}$/i.test(x)))].slice(-MAX_WATCHLIST):[],
        note:sanitizeText(c.note||'',240)
      };
    }
  }
  for(const [owner,l] of Object.entries(data.storeLanguage)){
    if(!isSafeKey(owner)||!LANGS.has(l))delete data.storeLanguage[owner];
    else if(safeOwn(data.customers,owner))data.customers[owner].lang=l;
  }
  return data;
}

function readJsonSafe(filePath){
  try{
    if(!fs.existsSync(filePath))return null;
    const text=fs.readFileSync(filePath,'utf8');
    if(!text.trim())return null;
    return JSON.parse(text);
  }catch{return null}
}

const sleepBuf=new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms){
  try{Atomics.wait(sleepBuf,0,0,ms)}catch{}
}
function renameWithBackoff(src,dst){
  const delays=[15,40,80,150,250];
  let lastErr=null;
  for(let attempt=0;attempt<=delays.length;attempt++){
    try{fs.renameSync(src,dst);return}
    catch(e){
      lastErr=e;
      if(!['EPERM','EACCES','EBUSY'].includes(e?.code)||attempt===delays.length)throw e;
      sleepSync(delays[attempt]);
    }
  }
  throw lastErr||Error('Rename failed');
}
function writeAtomic(filePath,payload,prevGoodPayload=null){
  const dir=path.dirname(filePath);
  if(!fs.existsSync(dir))fs.mkdirSync(dir,{recursive:true});
  const tag=process.pid+'.'+Math.random().toString(36).slice(2,8);
  const tmp=filePath+'.tmp.'+tag;
  const bak=filePath+'.bak';
  const bakTmp=bak+'.tmp.'+tag;
  fs.writeFileSync(tmp,payload,{mode:0o600});
  try{
    // Rotate backup atomically from cached last-known-good JSON (avoids re-reading/parsing 200KB+ on every save).
    if(typeof prevGoodPayload==='string'&&prevGoodPayload.length>2){
      try{fs.writeFileSync(bakTmp,prevGoodPayload,{mode:0o600});renameWithBackoff(bakTmp,bak)}
      catch{try{fs.rmSync(bakTmp,{force:true})}catch{}}
    }else if(fs.existsSync(filePath)&&readJsonSafe(filePath)){
      try{fs.copyFileSync(filePath,bakTmp);renameWithBackoff(bakTmp,bak)}catch{try{fs.rmSync(bakTmp,{force:true})}catch{}}
    }
    renameWithBackoff(tmp,filePath);
  }catch(err){
    try{fs.rmSync(tmp,{force:true})}catch{}
    throw err;
  }
}

function csvCell(v){
  let s=String(v??'').replace(/[\r\n]+/g,' ');
  if(/^\s*[=+\-@\t|]/.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}

function openStore(filePath){
  let recoveredFromBackup=false;
  let parsed=readJsonSafe(filePath);
  if(!parsed&&fs.existsSync(filePath)){
    parsed=readJsonSafe(filePath+'.bak');
    if(parsed){
      recoveredFromBackup=true;
      console.warn('[db] Recovered store from backup after unreadable primary:',path.basename(filePath));
    }
  }
  const data=migrate(parsed);
  let lastSavedAt=parsed?data.updatedAt:0;
  let lastGoodJson=parsed?JSON.stringify(data):null;

  function save(){
    data.version=SCHEMA_VERSION;
    data.updatedAt=Date.now();
    const payload=JSON.stringify(data);
    writeAtomic(filePath,payload,lastGoodJson);
    lastGoodJson=payload;
    lastSavedAt=data.updatedAt;
  }
  if(recoveredFromBackup){
    try{save()}catch(err){console.error('[db] Failed to heal primary after recovery:',err?.message)}
  }

  function recordAudit(actor,action,target,summary){
    const entry={
      id:randomUUID().slice(0,12),
      at:Date.now(),
      actor:sanitizeText(actor||'admin',32),
      action:sanitizeText(action||'change',40),
      target:sanitizeText(target||'',64),
      summary:sanitizeText(summary||'',200)
    };
    data.audit.push(entry);
    if(data.audit.length>MAX_AUDIT)data.audit.splice(0,data.audit.length-MAX_AUDIT);
    return entry;
  }

  function recordNotification(channel,kind,summary,count=1){
    const entry={
      id:randomUUID().slice(0,12),
      at:Date.now(),
      channel:sanitizeText(channel||'admin',24),
      kind:sanitizeText(kind||'info',32),
      summary:sanitizeText(summary||'',220),
      count:Number.isSafeInteger(count)&&count>=0?count:1
    };
    data.notificationsLog.push(entry);
    if(data.notificationsLog.length>MAX_NOTIFS)data.notificationsLog.splice(0,data.notificationsLog.length-MAX_NOTIFS);
    return entry;
  }

  function addOrderEvent(order,state,by='system',note=''){
    if(!Array.isArray(order.events))order.events=[];
    order.events.push({at:Date.now(),state:String(state),by:sanitizeText(by,32),note:sanitizeText(note,160)});
    if(order.events.length>MAX_EVENTS)order.events.splice(0,order.events.length-MAX_EVENTS);
  }

  function recordCostHistory(product,cost,source){
    if(!Number.isSafeInteger(cost)||cost<=0)return;
    if(!Array.isArray(product.costHistory))product.costHistory=[];
    const last=product.costHistory[product.costHistory.length-1];
    if(!last||last.cost!==cost||last.source!==source){
      product.costHistory.push({at:Date.now(),cost,source:String(source||'unknown')});
      if(product.costHistory.length>MAX_COST_HISTORY)product.costHistory.splice(0,product.costHistory.length-MAX_COST_HISTORY);
    }
  }

  function ensureBucket(ts=Date.now()){
    const k=dayKey(ts);
    if(!data.statsDaily[k]){
      data.statsDaily[k]=emptyDailyBucket();
      const keys=Object.keys(data.statsDaily).sort();
      while(keys.length>MAX_DAILY_STATS){
        delete data.statsDaily[keys.shift()];
      }
    }
    return data.statsDaily[k];
  }

  function recordStat(metric,delta=1,ts=Date.now()){
    if(!STAT_KEYS.includes(metric)||!Number.isSafeInteger(delta)||delta<=0)return;
    const b=ensureBucket(ts);
    b[metric]=(b[metric]||0)+delta;
  }

  function recordUserActivity(owner,{kind='click',action=''}={}){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return;
    const c=safeOwn(data.customers,id)?data.customers[id]:null;
    if(c){
      const daily=c.activityDaily??={};
      const key=dayKey(Date.now());
      if(!daily[key]){
        daily[key]={clicks:0,commands:0};
        const dates=Object.keys(daily).sort();
        if(dates.length>MAX_DAILY_STATS)delete daily[dates[0]];
      }
      daily[key][kind==='command'?'commands':'clicks']++;
      if(kind==='command')c.commands=(c.commands||0)+1;
      else c.clicks=(c.clicks||0)+1;
      if(action)c.lastAction=sanitizeText(action,40);
      if(c.blockedBot){c.blockedBot=false;c.blockedBotAt=null}
    }
    if(isRealCustomerId(id))recordStat(kind==='command'?'commands':'clicks',1);
  }

  function ensureCustomer(owner){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return null;
    if(safeOwn(data.customers,id))return data.customers[id];
    const now=Date.now();
    const lang=safeOwn(data.storeLanguage,id)&&LANGS.has(data.storeLanguage[id])?data.storeLanguage[id]:data.settings.defaultLang;
    const created={
      id,telegramChatId:'',firstName:'',lastName:'',username:'',lang,notifications:true,
      firstSeen:now,lastSeen:now,visits:0,clicks:0,commands:0,lastAction:'',
      balanceCents:0,blocked:false,banReason:'',bannedAt:null,bannedBy:'',
      blockedBot:false,blockedBotAt:null,payoutMethods:{},watchlist:[],note:''
    };
    data.customers[id]=created;
    return created;
  }

  function markBotBlocked(owner,blocked=true){
    const id=String(owner||'').slice(0,40);
    const c=ensureCustomer(id);
    if(!c)return false;
    const next=Boolean(blocked);
    if(next&&!c.blockedBot){
      c.blockedBot=true;
      c.blockedBotAt=Date.now();
      c.notifications=false;
      if(isRealCustomerId(id))recordStat('blockedByUsers',1);
      recordAudit('telegram','customer.bot_blocked',id,'User blocked the bot (403)');
    }else if(!next&&c.blockedBot){
      c.blockedBot=false;
      c.blockedBotAt=null;
    }
    save();
    return c.blockedBot;
  }

  function touchCustomer(owner,profile){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return null;
    const now=Date.now();
    const existing=safeOwn(data.customers,id)?data.customers[id]:null;
    const lang=safeOwn(data.storeLanguage,id)&&LANGS.has(data.storeLanguage[id])?data.storeLanguage[id]:(existing?.lang||data.settings.defaultLang);
    const chatId=profile?.id&&/^[1-9]\d{4,15}$/.test(String(profile.id))?String(profile.id):(existing?.telegramChatId||'');
    const next={
      id,
      telegramChatId:chatId,
      firstName:profile?.first_name!=null?sanitizeText(profile.first_name,80):(existing?.firstName||''),
      lastName:profile?.last_name!=null?sanitizeText(profile.last_name,80):(existing?.lastName||''),
      username:profile?.username!=null&&/^[a-z0-9_]{1,32}$/i.test(profile.username)?profile.username:(existing?.username||''),
      lang,
      notifications:existing?existing.notifications!==false:true,
      firstSeen:existing?.firstSeen||now,
      lastSeen:now,
      visits:(existing?.visits||0)+1,
      clicks:existing?.clicks||0,
      commands:existing?.commands||0,
      activityDaily:existing?.activityDaily||{},
      lastAction:existing?.lastAction||'',
      balanceCents:Number.isSafeInteger(existing?.balanceCents)&&existing.balanceCents>=0?existing.balanceCents:0,
      blocked:Boolean(existing?.blocked),
      banReason:existing?.banReason||'',
      bannedAt:existing?.bannedAt||null,
      bannedBy:existing?.bannedBy||'',
      blockedBot:Boolean(existing?.blockedBot),
      blockedBotAt:existing?.blockedBotAt||null,
      payoutMethods:existing?.payoutMethods&&typeof existing.payoutMethods==='object'?existing.payoutMethods:{},
      watchlist:Array.isArray(existing?.watchlist)?existing.watchlist:[],
      note:existing?.note||''
    };
    const isNew=!existing;
    if(isNew&&isRealCustomerId(id))recordStat('newUsers',1,now);
    const changed=isNew||existing.firstName!==next.firstName||existing.lastName!==next.lastName||
      existing.username!==next.username||existing.lang!==next.lang||existing.telegramChatId!==next.telegramChatId||
      now-(existing.lastSeen||0)>60000;
    data.customers[id]=next;
    return {customer:next,changed,isNew};
  }

  function setCustomerNotifications(owner,enabled){
    const id=String(owner||'').slice(0,40);
    const c=ensureCustomer(id);
    if(!c)return false;
    c.notifications=Boolean(enabled);
    save();
    return c.notifications;
  }

  function toggleWatchItem(owner,productId,{addOnly=false}={}){
    const id=String(owner||'').slice(0,40);
    const pid=String(productId||'').trim();
    if(!isSafeKey(id)||!/^[a-z0-9_-]{1,64}$/i.test(pid))return {ok:false,reason:'invalid'};
    if(isBlocked(id))return {ok:false,reason:'blocked'};
    const c=ensureCustomer(id);
    if(!Array.isArray(c.watchlist))c.watchlist=[];
    const idx=c.watchlist.indexOf(pid);
    let watching=false;
    if(idx>=0&&!addOnly){
      c.watchlist.splice(idx,1);
      watching=false;
    }else if(idx>=0){
      watching=true;
    }else{
      if(c.watchlist.length>=MAX_WATCHLIST)c.watchlist.shift();
      c.watchlist.push(pid);
      watching=true;
    }
    save();
    return {ok:true,watching,count:c.watchlist.length};
  }

  function getWatchersForProduct(productId){
    const pid=String(productId||'').trim();
    if(!/^[a-z0-9_-]{1,64}$/i.test(pid))return [];
    return Object.values(data.customers).filter(c=>
      c&&!c.blocked&&!c.blockedBot&&c.telegramChatId&&Array.isArray(c.watchlist)&&c.watchlist.includes(pid)
    );
  }

  function clearWatchItemForOwners(productId,owners){
    const pid=String(productId||'').trim();
    if(!pid||!owners?.length)return 0;
    let changed=0;
    for(const owner of owners){
      const c=safeOwn(data.customers,owner)?data.customers[owner]:null;
      if(!c||!Array.isArray(c.watchlist))continue;
      const idx=c.watchlist.indexOf(pid);
      if(idx>=0){c.watchlist.splice(idx,1);changed++}
    }
    if(changed)save();
    return changed;
  }

  function isBlocked(owner){
    const id=String(owner||'');
    return safeOwn(data.customers,id)?Boolean(data.customers[id]?.blocked):false;
  }

  function walletBalance(owner){
    const id=String(owner||'');
    if(!safeOwn(data.customers,id))return 0;
    const c=data.customers[id];
    return Number.isSafeInteger(c?.balanceCents)&&c.balanceCents>=0?c.balanceCents:0;
  }

  function isRefClaimed(claimKeys){
    if(!Array.isArray(claimKeys)||!claimKeys.length)return false;
    return claimKeys.some(k=>isSafeKey(k)&&Object.hasOwn(data.claimedRefs,k));
  }

  function claimTopup({owner,method,network,amountCents,refId,binanceTxId,txTime,claimKeys,note=''}){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id)||!Number.isSafeInteger(amountCents)||amountCents<=0)throw Error('Invalid top-up amount');
    if(!Array.isArray(claimKeys)||!claimKeys.length||claimKeys.some(k=>!isSafeKey(String(k))))throw Error('Missing claim keys');
    if(isRefClaimed(claimKeys))throw Error('Transaction already claimed');
    ensureCustomer(id);
    const cur=walletBalance(id);
    if(cur+amountCents>MAX_BALANCE_CENTS)throw Error('Wallet balance limit exceeded');
    const now=Date.now();
    const topup={
      id:'TP-'+randomUUID().slice(0,8).toUpperCase(),
      owner:id,
      method:sanitizeText(method||'binance_pay',32),
      network:sanitizeText(network||'PAY',16),
      amountCents,
      refId:sanitizeText(refId||'',140),
      binanceTxId:sanitizeText(binanceTxId||'',140),
      status:'Credited',
      createdAt:now,
      creditedAt:now,
      txTime:Number.isFinite(txTime)?txTime:now,
      note:sanitizeText(note,240)
    };
    data.customers[id].balanceCents=cur+amountCents;
    for(const k of claimKeys)data.claimedRefs[String(k).slice(0,160)]=topup.id;
    data.topups.push(topup);
    if(data.topups.length>MAX_TOPUPS)data.topups.splice(0,data.topups.length-MAX_TOPUPS);
    const auditActor=topup.method==='bybit'?'bybit':'binance';
    recordAudit(auditActor,'wallet.topup',topup.id,'Credited '+fmtUsdt(amountCents)+' to '+id+' ('+topup.network+')');
    recordStat('topupsCount',1,now);
    recordStat('topupsCents',amountCents,now);
    save();
    return topup;
  }

  function createRedeemCode({code,amountCents,maxUses=1,expiresAt=null,note='',createdBy='admin'}){
    const cleanCode=normalizeCode(code);
    if(!cleanCode||cleanCode.length<4||cleanCode.length>40)throw Error('Code must be 4–40 letters/digits');
    if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>MAX_PRICE_CENTS)throw Error('Invalid USDT amount');
    const uses=Number.isSafeInteger(maxUses)&&maxUses>=1&&maxUses<=1000?maxUses:1;
    if(data.redeemCodes.some(r=>r.code===cleanCode))throw Error('Code already exists');
    if(data.redeemCodes.length>=MAX_REDEEM_CODES)throw Error('Redeem code limit reached');
    const entry={
      id:'RC-'+randomUUID().slice(0,8).toUpperCase(),
      code:cleanCode,
      amountCents,
      maxUses:uses,
      usedCount:0,
      usedBy:[],
      expiresAt:Number.isFinite(expiresAt)&&expiresAt>Date.now()?expiresAt:null,
      note:sanitizeText(note,200),
      active:true,
      createdAt:Date.now(),
      createdBy:sanitizeText(createdBy,32)
    };
    data.redeemCodes.push(entry);
    recordAudit(createdBy,'redeem.create',entry.id,'Created code '+cleanCode+' ('+fmtUsdt(amountCents)+' x'+uses+')');
    save();
    return entry;
  }

  function setRedeemActive(id,active){
    const entry=data.redeemCodes.find(r=>r.id===id||r.code===normalizeCode(id));
    if(!entry)throw Error('Redeem code not found');
    entry.active=Boolean(active);
    recordAudit('admin',entry.active?'redeem.enable':'redeem.disable',entry.id,(entry.active?'Enabled ':'Disabled ')+entry.code);
    save();
    return entry;
  }

  function deleteRedeemCode(id){
    const idx=data.redeemCodes.findIndex(r=>r.id===id);
    if(idx===-1)throw Error('Redeem code not found');
    const [removed]=data.redeemCodes.splice(idx,1);
    recordAudit('admin','redeem.delete',removed.id,'Deleted code '+removed.code);
    save();
    return removed;
  }

  function claimRedeemCode({owner,code}){
    const id=String(owner||'').slice(0,40);
    const cleanCode=normalizeCode(code);
    if(!isSafeKey(id)||!cleanCode||cleanCode.length<4)return {ok:false,reason:'invalid'};
    if(isBlocked(id))return {ok:false,reason:'blocked'};
    const entry=data.redeemCodes.find(r=>r.code===cleanCode);
    if(!entry)return {ok:false,reason:'not_found'};
    if(!entry.active)return {ok:false,reason:'inactive'};
    if(entry.expiresAt&&Date.now()>entry.expiresAt)return {ok:false,reason:'expired'};
    if(entry.usedBy.some(u=>u.owner===id))return {ok:false,reason:'already_claimed'};
    if(entry.usedCount>=entry.maxUses)return {ok:false,reason:'exhausted'};
    ensureCustomer(id);
    const cur=walletBalance(id);
    if(cur+entry.amountCents>MAX_BALANCE_CENTS)return {ok:false,reason:'limit'};
    const now=Date.now();
    entry.usedCount+=1;
    entry.usedBy.push({owner:id,at:now});
    data.customers[id].balanceCents=cur+entry.amountCents;
    const topup={
      id:'TP-'+randomUUID().slice(0,8).toUpperCase(),
      owner:id,method:'redeem_code',network:'CODE',amountCents:entry.amountCents,
      refId:entry.code,binanceTxId:'',status:'Credited',createdAt:now,creditedAt:now,txTime:now,
      note:'Redeem code '+entry.code
    };
    data.topups.push(topup);
    if(data.topups.length>MAX_TOPUPS)data.topups.splice(0,data.topups.length-MAX_TOPUPS);
    recordStat('redeemClaims',1,now);
    recordStat('topupsCount',1,now);
    recordStat('topupsCents',entry.amountCents,now);
    recordAudit(id,'redeem.claim',entry.id,'Redeemed '+entry.code+' for '+fmtUsdt(entry.amountCents));
    save();
    return {ok:true,topup,code:entry.code,balanceCents:data.customers[id].balanceCents};
  }

  function buildStatsSeries(daysCount=30,report=null){
    const n=Math.max(7,Math.min(MAX_DAILY_STATS,Number(daysCount)||30));
    const keys=Array.from({length:n},(_,i)=>dayKey(Date.now()-(n-1-i)*DAY));
    const map=new Map(keys.map(k=>[k,{date:k,label:k.slice(5),...emptyDailyBucket()}]));
    for(const [k,v] of Object.entries(data.statsDaily||{})){
      const row=map.get(k);
      if(!row||!v)continue;
      for(const sk of STAT_KEYS)row[sk]=Number.isSafeInteger(v[sk])&&v[sk]>=0?v[sk]:0;
    }
    // Dashboard counts come from individual records, never mixed preview counters.
    if(report){
      for(const row of map.values()){
        const {broadcastsSent}=row;
        Object.assign(row,emptyDailyBucket(),{broadcastsSent});
      }
      for(const o of report.orders){
        const created=map.get(dayKey(o.at));
        if(created)created.ordersCreated++;
        if(o.state!=='Delivered')continue;
        const row=map.get(dayKey(o.deliveredAt||o.at));
        if(!row)continue;
        row.ordersDelivered++;
        row.revenueCents+=o.price;
        if(Number.isSafeInteger(o.route?.cost))row.profitCents+=o.price-o.route.cost;
      }
      for(const t of report.credits){
        const row=map.get(dayKey(t.creditedAt||t.createdAt));
        if(!row)continue;
        if(t.method==='redeem_code'){row.redeemClaims++;continue}
        row.topupsCount++;
        row.topupsCents+=t.amountCents;
      }
      for(const c of report.customers){
        for(const [field,key] of [['firstSeen','newUsers'],['bannedAt','bannedCount'],['blockedBotAt','blockedByUsers']]){
          const row=c[field]&&map.get(dayKey(c[field]));
          if(row)row[key]++;
        }
        for(const [date,v] of Object.entries(c.activityDaily||{})){
          const row=map.get(date);
          if(row){row.clicks+=v.clicks;row.commands+=v.commands}
        }
      }
      return [...map.values()];
    }
    // Merge historical records using Math.max so pre-v6 orders/topups/customers display real curves immediately.
    const histOrd=new Map(),histRev=new Map(),histProf=new Map(),histNew=new Map(),histTopN=new Map(),histTopC=new Map(),histBan=new Map(),histBlk=new Map();
    for(const o of data.orders){
      const k=dayKey(o.at);
      if(!map.has(k))continue;
      if(o.state==='Delivered'){
        histOrd.set(k,(histOrd.get(k)||0)+1);
        histRev.set(k,(histRev.get(k)||0)+(o.price||0));
        if(Number.isSafeInteger(o.route?.cost)&&o.price>o.route.cost)histProf.set(k,(histProf.get(k)||0)+(o.price-o.route.cost));
      }
    }
    for(const t of data.topups){
      if(t.status!=='Credited')continue;
      const k=dayKey(t.createdAt);
      if(!map.has(k))continue;
      histTopN.set(k,(histTopN.get(k)||0)+1);
      histTopC.set(k,(histTopC.get(k)||0)+Math.max(0,t.amountCents||0));
    }
    for(const c of Object.values(data.customers)){
      if(!isRealCustomerId(c.id))continue;
      const k=dayKey(c.firstSeen);
      if(map.has(k))histNew.set(k,(histNew.get(k)||0)+1);
      if(c.bannedAt){const bk=dayKey(c.bannedAt);if(map.has(bk))histBan.set(bk,(histBan.get(bk)||0)+1)}
      if(c.blockedBotAt){const kk=dayKey(c.blockedBotAt);if(map.has(kk))histBlk.set(kk,(histBlk.get(kk)||0)+1)}
    }
    for(const [k,row] of map){
      row.ordersDelivered=Math.max(row.ordersDelivered,histOrd.get(k)||0);
      row.revenueCents=Math.max(row.revenueCents,histRev.get(k)||0);
      row.profitCents=Math.max(row.profitCents,histProf.get(k)||0);
      row.newUsers=Math.max(row.newUsers,histNew.get(k)||0);
      row.topupsCount=Math.max(row.topupsCount,histTopN.get(k)||0);
      row.topupsCents=Math.max(row.topupsCents,histTopC.get(k)||0);
      row.bannedCount=Math.max(row.bannedCount,histBan.get(k)||0);
      row.blockedByUsers=Math.max(row.blockedByUsers,histBlk.get(k)||0);
    }
    return [...map.values()];
  }

  function adjustCustomerBalance({owner,deltaCents,note='',actor='admin'}){
    const id=String(owner||'').slice(0,40);
    if(!safeOwn(data.customers,id))throw Error('Customer not found');
    if(!Number.isSafeInteger(deltaCents)||deltaCents===0||Math.abs(deltaCents)>MAX_PRICE_CENTS)throw Error('Invalid USDT adjustment');
    const cur=walletBalance(id);
    const next=cur+deltaCents;
    if(next<0)throw Error('Balance cannot be negative');
    if(next>MAX_BALANCE_CENTS)throw Error('Wallet balance limit exceeded');
    const now=Date.now();
    data.customers[id].balanceCents=next;
    const entry={
      id:'ADJ-'+randomUUID().slice(0,8).toUpperCase(),
      owner:id,method:'manual_admin',network:'ADMIN',amountCents:deltaCents,
      refId:'',binanceTxId:'',status:'Adjusted',createdAt:now,creditedAt:now,txTime:now,
      note:sanitizeText(note||'Admin adjustment',240)
    };
    data.topups.push(entry);
    if(data.topups.length>MAX_TOPUPS)data.topups.splice(0,data.topups.length-MAX_TOPUPS);
    recordAudit(actor,'wallet.adjust',id,(deltaCents>0?'+':'-')+fmtUsdt(Math.abs(deltaCents))+' ('+entry.note+')');
    save();
    return entry;
  }

  function linkPayoutMethod({owner,method,destination,allowOverwrite=true}){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return {ok:false,reason:'invalid'};
    if(isBlocked(id))return {ok:false,reason:'blocked'};
    if(!PAYOUT_METHODS.has(method))return {ok:false,reason:'invalid_method'};
    const cleanDest=validatePayoutDestination(method,destination);
    if(!cleanDest)return {ok:false,reason:'invalid_format'};
    const c=ensureCustomer(id);
    if(!c.payoutMethods||typeof c.payoutMethods!=='object')c.payoutMethods={};
    const existing=safeOwn(c.payoutMethods,method)?c.payoutMethods[method]:'';
    if(existing&&!allowOverwrite)return {ok:false,reason:'already_linked',existing};
    c.payoutMethods[method]=cleanDest;
    recordAudit(id,'payout.save',id,(existing?'Updated ':'Saved ')+method+' payout destination');
    save();
    return {ok:true,method,destination:cleanDest,updated:Boolean(existing)};
  }

  function clearPayoutMethod({owner,method,actor='admin'}){
    const id=String(owner||'').slice(0,40);
    if(!safeOwn(data.customers,id))throw Error('Customer not found');
    if(!PAYOUT_METHODS.has(method))throw Error('Invalid payout method');
    const c=data.customers[id];
    if(c.payoutMethods&&safeOwn(c.payoutMethods,method)){
      delete c.payoutMethods[method];
      recordAudit(actor,'payout.remove',id,'Removed saved '+method+' payout destination');
      save();
    }
    return {ok:true};
  }

  function requestWithdrawal({owner,method,amountCents,destination=''}){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return {ok:false,reason:'invalid'};
    if(isBlocked(id))return {ok:false,reason:'blocked'};
    if(!PAYOUT_METHODS.has(method))return {ok:false,reason:'invalid_method'};
    const c=ensureCustomer(id);
    const hasOverride=typeof destination==='string'&&destination.trim().length>0;
    const rawDest=hasOverride?destination.trim():(c.payoutMethods&&safeOwn(c.payoutMethods,method)?c.payoutMethods[method]:'');
    if(!rawDest)return {ok:false,reason:'not_linked'};
    const dest=validatePayoutDestination(method,rawDest);
    if(!dest)return {ok:false,reason:'invalid_format'};
    const minCents=Number.isSafeInteger(data.settings.minWithdrawCents)?data.settings.minWithdrawCents:100;
    if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>MAX_PRICE_CENTS)return {ok:false,reason:'invalid_amount'};
    if(amountCents<minCents)return {ok:false,reason:'below_min',minCents};
    const cur=walletBalance(id);
    if(amountCents>cur)return {ok:false,reason:'insufficient_balance',balanceCents:cur};
    const now=Date.now();
    c.balanceCents=cur-amountCents;
    const wd={
      id:'WD-'+randomUUID().slice(0,8).toUpperCase(),
      owner:id,
      method,
      destination:dest,
      amountCents,
      feeMode:['binance_pay','bybit'].includes(method)?'internal_zero_fee':'network_fee_on_user',
      status:'Pending',
      createdAt:now,
      resolvedAt:null,
      resolvedBy:'',
      txRef:'',
      note:''
    };
    if(!Array.isArray(data.withdrawals))data.withdrawals=[];
    data.withdrawals.push(wd);
    if(data.withdrawals.length>MAX_WITHDRAWALS)data.withdrawals.splice(0,data.withdrawals.length-MAX_WITHDRAWALS);
    recordAudit(id,'withdraw.request',wd.id,'Requested '+fmtUsdt(amountCents)+' via '+method);
    save();
    return {ok:true,withdrawal:wd,balanceCents:c.balanceCents};
  }

  function resolveWithdrawal({id,approve,txRef='',note='',actor='admin'}){
    const wd=(data.withdrawals||[]).find(x=>x.id===id);
    if(!wd)throw Error('Withdrawal not found');
    if(wd.status!=='Pending')throw Error('Withdrawal already resolved');
    const now=Date.now();
    wd.resolvedAt=now;
    wd.resolvedBy=sanitizeText(actor,32);
    wd.txRef=sanitizeText(txRef||'',140);
    wd.note=sanitizeText(note||'',240);
    if(approve===true){
      wd.status='Paid';
      recordAudit(actor,'withdraw.paid',wd.id,'Marked paid '+fmtUsdt(wd.amountCents)+' ('+wd.method+')');
    }else{
      wd.status='Rejected';
      const c=ensureCustomer(wd.owner);
      const cur=walletBalance(wd.owner);
      if(cur+wd.amountCents<=MAX_BALANCE_CENTS)c.balanceCents=cur+wd.amountCents;
      recordAudit(actor,'withdraw.reject_refund',wd.id,'Rejected & refunded '+fmtUsdt(wd.amountCents)+' to '+wd.owner);
    }
    save();
    return wd;
  }

  function createTopupIntent({owner,method,expectedAmountCents=null}){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return {ok:false,reason:'invalid'};
    if(isBlocked(id))return {ok:false,reason:'blocked'};
    const m=sanitizeText(method||'binance_pay',32);
    if(!['binance_pay','bybit','usdt_trc20','usdt_bep20','usdt_aptos'].includes(m))return {ok:false,reason:'invalid_method'};
    const exp=(expectedAmountCents!==null&&expectedAmountCents!==undefined&&Number.isSafeInteger(expectedAmountCents)&&expectedAmountCents>0&&expectedAmountCents<=MAX_PRICE_CENTS)?expectedAmountCents:null;
    const now=Date.now();
    if(!Array.isArray(data.topupIntents))data.topupIntents=[];
    // Prune expired entries older than 24h to keep file compact
    data.topupIntents=data.topupIntents.filter(x=>x&&(x.status==='Pending'&&x.expiresAt>now||now-(x.createdAt||0)<DAY)).slice(-(MAX_TOPUP_INTENTS-1));
    // Reuse latest active pending intent for same owner+method+amount
    const existing=data.topupIntents.find(x=>x.owner===id&&x.method===m&&x.status==='Pending'&&x.expiresAt>now&&(exp===null||x.expectedAmountCents===exp));
    if(existing&&exp===null)return {ok:true,intent:existing,reused:true};
    const intent={
      id:'INV-'+randomUUID().slice(0,8).toUpperCase(),
      owner:id,method:m,expectedAmountCents:exp,
      status:'Pending',createdAt:now,expiresAt:now+INTENT_TTL_MS
    };
    data.topupIntents.push(intent);
    recordAudit(id,'invoice.create',intent.id,'Created '+m+' deposit invoice'+(exp?' '+fmtUsdt(exp):''));
    save();
    return {ok:true,intent,reused:false};
  }

  function matchTopupIntent({owner,method,actualAmountCents,txTime,strict=false}){
    const id=String(owner||'').slice(0,40);
    const now=Date.now();
    const list=(data.topupIntents||[]).filter(x=>x&&x.owner===id&&x.method===method&&x.status==='Pending'&&x.expiresAt>now);
    if(!list.length){
      return strict?{ok:false,reason:'no_invoice'}:{ok:true,intent:null};
    }
    const ts=Number.isFinite(txTime)?txTime:0;
    const valid=list.slice().reverse().find(inv=>{
      if(ts&&ts<inv.createdAt-120000)return false;
      if(inv.expectedAmountCents!==null&&actualAmountCents<inv.expectedAmountCents)return false;
      return true;
    });
    if(!valid)return {ok:false,reason:'invoice_mismatch'};
    return {ok:true,intent:valid};
  }

  function consumeTopupIntent(intentId){
    const hit=(data.topupIntents||[]).find(x=>x&&x.id===intentId);
    if(!hit)return false;
    hit.status='Claimed';
    save();
    return true;
  }

  function createBaridiRequest({owner,amountDzd,refId,note=''}){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return {ok:false,reason:'invalid'};
    if(isBlocked(id))return {ok:false,reason:'blocked'};
    const cleanRef=sanitizeText(String(refId||'').replace(/\s+/g,''),80);
    if(cleanRef.length<4)return {ok:false,reason:'invalid_ref'};
    const claimKey='baridi:'+cleanRef.toLowerCase();
    if(Object.hasOwn(data.claimedRefs,claimKey)||data.topups.some(t=>t.method==='baridimob'&&t.refId.toLowerCase()===cleanRef.toLowerCase()&&t.status==='Pending')){
      return {ok:false,reason:'duplicate'};
    }
    const dzd=Number.isSafeInteger(amountDzd)&&amountDzd>=100&&amountDzd<=10000000?amountDzd:0;
    const now=Date.now();
    const entry={
      id:'BD-'+randomUUID().slice(0,8).toUpperCase(),
      owner:id,method:'baridimob',network:'DZD',amountCents:0,
      refId:cleanRef,binanceTxId:'',status:'Pending',
      createdAt:now,creditedAt:null,txTime:now,
      note:sanitizeText((dzd?dzd+' DZD':'DZD transfer')+(note?' · '+note:''),240)
    };
    data.topups.push(entry);
    if(data.topups.length>MAX_TOPUPS)data.topups.splice(0,data.topups.length-MAX_TOPUPS);
    recordAudit(id,'baridi.request',entry.id,'Submitted BaridiMob request ('+entry.note+')');
    save();
    return {ok:true,topup:entry};
  }

  function resolveBaridiRequest({id,approve,amountCents=0,note='',actor='admin'}){
    const entry=data.topups.find(t=>t.id===id&&t.method==='baridimob');
    if(!entry)throw Error('BaridiMob request not found');
    if(entry.status!=='Pending')throw Error('BaridiMob request already resolved');
    const now=Date.now();
    if(approve===true){
      if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>MAX_PRICE_CENTS)throw Error('Enter valid USDT amount to credit');
      const claimKey='baridi:'+entry.refId.toLowerCase();
      if(Object.hasOwn(data.claimedRefs,claimKey))throw Error('Reference already credited');
      const c=ensureCustomer(entry.owner);
      const cur=walletBalance(entry.owner);
      if(cur+amountCents>MAX_BALANCE_CENTS)throw Error('Wallet balance limit exceeded');
      c.balanceCents=cur+amountCents;
      entry.amountCents=amountCents;
      entry.status='Credited';
      entry.creditedAt=now;
      if(note)entry.note=sanitizeText(entry.note+' | '+note,240);
      data.claimedRefs[claimKey]=entry.id;
      recordStat('topupsCount',1,now);
      recordStat('topupsCents',amountCents,now);
      recordAudit(actor,'baridi.approve',entry.id,'Approved '+fmtUsdt(amountCents)+' for '+entry.owner);
    }else{
      entry.status='Rejected';
      if(note)entry.note=sanitizeText(entry.note+' | '+note,240);
      recordAudit(actor,'baridi.reject',entry.id,'Rejected BaridiMob request for '+entry.owner);
    }
    save();
    return entry;
  }

  function reserveOrderWithDebit({owner,orderId,productId,productName,priceCents,route=null,idempotencyKey='',mode='manual'}){
    const id=String(owner||'').slice(0,40);
    if(!isSafeKey(id))return {ok:false,reason:'invalid'};
    if(isBlocked(id))return {ok:false,reason:'blocked'};
    if(data.paused)return {ok:false,reason:'paused'};
    const oid=String(orderId||'').slice(0,64);
    if(!oid)return {ok:false,reason:'invalid'};
    const existing=data.orders.find(o=>o.id===oid);
    if(existing){
      return existing.owner===id&&existing.product===productId
        ?{ok:true,order:existing,replayed:true,balanceCents:walletBalance(id)}
        :{ok:false,reason:'conflict'};
    }
    if(!Number.isSafeInteger(priceCents)||priceCents<=0||priceCents>MAX_PRICE_CENTS)return {ok:false,reason:'invalid_price'};
    const cur=walletBalance(id);
    if(cur<priceCents)return {ok:false,reason:'insufficient_balance',balanceCents:cur,requiredCents:priceCents};
    const c=ensureCustomer(id);
    const now=Date.now();
    c.balanceCents=cur-priceCents;
    const initState=mode==='live'?'Fulfilling':'Review';
    const order={
      id:oid,at:now,owner:id,name:sanitizeText(productName||'VEXO SUB Product',120),
      price:priceCents,product:String(productId||'').slice(0,40),
      state:initState,debitedCents:priceCents,refundedCents:0,
      idempotencyKey:sanitizeText(idempotencyKey||oid,64),
      supplierOrderId:'',fulfillmentMode:mode==='live'?'live':'manual',
      note:'',events:[{at:now,state:initState,by:id,note:'Debited '+fmtUsdt(priceCents)+' into escrow ('+mode+')'}]
    };
    if(route&&route.source)order.route={source:sanitizeText(route.source,16),id:route.id,cost:route.cost};
    data.orders.push(order);
    recordStat('ordersCreated',1,now);
    recordAudit(id,'order.debit',oid,'Escrowed '+fmtUsdt(priceCents)+' for '+order.name+' ('+mode+')');
    save();
    return {ok:true,order,replayed:false,balanceCents:c.balanceCents};
  }

  function finalizeOrderDelivery({orderId,deliveryCode='',supplierOrderId='',actor='system',note='Order delivered'}){
    const o=data.orders.find(x=>x.id===orderId);
    if(!o)throw Error('Order not found');
    if(o.state==='Delivered')return o;
    if(o.state==='Cancelled')throw Error('Order already cancelled');
    const now=Date.now();
    if(deliveryCode)o.code=String(deliveryCode).slice(0,4000);
    if(supplierOrderId)o.supplierOrderId=sanitizeText(supplierOrderId,80);
    o.state='Delivered';
    o.deliveredAt=now;
    delete o.due;
    addOrderEvent(o,'Delivered',actor,note);
    recordStat('ordersDelivered',1,now);
    recordStat('revenueCents',o.price||0,now);
    if(Number.isSafeInteger(o.route?.cost)&&o.price>o.route.cost)recordStat('profitCents',o.price-o.route.cost,now);
    o.notify=true;
    recordAudit(actor,'order.deliver',o.id,'Delivered '+o.name);
    save();
    return o;
  }

  function refundFailedOrder({orderId,reason='Order failed',refundCents=null,actor='system'}){
    const o=data.orders.find(x=>x.id===orderId);
    if(!o)throw Error('Order not found');
    const debited=Number.isSafeInteger(o.debitedCents)?o.debitedCents:0;
    const already=Number.isSafeInteger(o.refundedCents)?o.refundedCents:0;
    const maxRefund=Math.max(0,debited-already);
    const amt=refundCents===null?maxRefund:Math.max(0,Math.min(maxRefund,Math.round(refundCents)));
    const now=Date.now();
    if(amt>0){
      const c=ensureCustomer(o.owner);
      const cur=walletBalance(o.owner);
      if(cur+amt<=MAX_BALANCE_CENTS)c.balanceCents=cur+amt;
      o.refundedCents=already+amt;
      recordAudit(actor,'order.refund',o.id,'Refunded '+fmtUsdt(amt)+' to '+o.owner+' ('+sanitizeText(reason,80)+')');
    }
    if(refundCents===null||o.refundedCents>=debited){
      o.state='Cancelled';
      o.note=sanitizeText(reason,240);
      addOrderEvent(o,'Cancelled',actor,reason);
    }else{
      addOrderEvent(o,'Review',actor,'Partial refund '+fmtUsdt(amt)+': '+reason);
    }
    save();
    return {order:o,refundedCents:amt,balanceCents:walletBalance(o.owner)};
  }

  function upsertPendingProduct(entry){
    if(!entry||typeof entry.id!=='string'||!entry.id)return null;
    if(!Array.isArray(data.pendingProducts))data.pendingProducts=[];
    const id=entry.id.slice(0,48);
    // Do not re-queue if already dismissed or already published in products[]
    if(data.products.some(p=>p.id===id))return null;
    const existing=data.pendingProducts.find(x=>x.id===id);
    if(existing){
      if(existing.status==='dismissed'||existing.status==='approved')return null;
      existing.name=sanitizeText(entry.name||existing.name,120);
      existing.brand=typeof entry.brand==='string'&&/^(brand\d{1,3}|more|)$/.test(entry.brand)?entry.brand:existing.brand;
      existing.source=sanitizeText(entry.source||existing.source,16);
      existing.stock=Number.isSafeInteger(entry.stock)&&entry.stock>=0?entry.stock:existing.stock;
      existing.inStock=Boolean(entry.inStock);
      existing.costCents=Number.isSafeInteger(entry.costCents)&&entry.costCents>0?entry.costCents:existing.costCents;
      existing.suggestedPriceCents=Number.isSafeInteger(entry.suggestedPriceCents)&&entry.suggestedPriceCents>0?entry.suggestedPriceCents:existing.suggestedPriceCents;
      existing.manual=Boolean(entry.manual);
      if(entry.rawDesc)existing.rawDesc=sanitizeMultiline(entry.rawDesc,1200);
      return {item:existing,created:false};
    }
    const item={
      id,
      name:sanitizeText(entry.name||'New Product',120),
      brand:typeof entry.brand==='string'&&/^(brand\d{1,3}|more|)$/.test(entry.brand)?entry.brand:'',
      source:sanitizeText(entry.source||'',16),
      stock:Number.isSafeInteger(entry.stock)&&entry.stock>=0?entry.stock:null,
      inStock:Boolean(entry.inStock),
      costCents:Number.isSafeInteger(entry.costCents)&&entry.costCents>0?entry.costCents:null,
      suggestedPriceCents:Number.isSafeInteger(entry.suggestedPriceCents)&&entry.suggestedPriceCents>0?entry.suggestedPriceCents:null,
      manual:Boolean(entry.manual),
      rawDesc:sanitizeMultiline(entry.rawDesc||'',1200),
      detectedAt:Date.now(),
      status:'pending'
    };
    data.pendingProducts.push(item);
    if(data.pendingProducts.length>MAX_PENDING_PRODUCTS)data.pendingProducts=data.pendingProducts.slice(-MAX_PENDING_PRODUCTS);
    return {item,created:true};
  }
  function setPendingProductStatus(id,status){
    if(!Array.isArray(data.pendingProducts))return null;
    const hit=data.pendingProducts.find(x=>x.id===id);
    if(!hit)return null;
    if(['pending','dismissed','approved'].includes(status))hit.status=status;
    return hit;
  }
  function upsertPendingPriceDrop(entry){
    if(!entry||typeof entry.productId!=='string'||!entry.productId)return null;
    if(!Array.isArray(data.pendingPriceDrops))data.pendingPriceDrops=[];
    const pid=entry.productId.slice(0,48);
    const existing=data.pendingPriceDrops.find(x=>x.productId===pid&&x.status==='pending');
    if(existing){
      existing.newCost=Number.isSafeInteger(entry.newCost)?entry.newCost:existing.newCost;
      existing.newPrice=Number.isSafeInteger(entry.newPrice)?entry.newPrice:existing.newPrice;
      existing.keptProfitCents=Number.isSafeInteger(entry.keptProfitCents)?entry.keptProfitCents:existing.keptProfitCents;
      existing.dropPct=Number.isFinite(entry.dropPct)?Math.max(0,Math.min(99,Math.round(entry.dropPct))):existing.dropPct;
      existing.source=sanitizeText(entry.source||existing.source,16);
      existing.detectedAt=Date.now();
      return {item:existing,created:false};
    }
    const item={
      id:'PD-'+pid.slice(0,24)+'-'+randomUUID().slice(0,4).toUpperCase(),
      productId:pid,
      name:sanitizeText(entry.name||pid,120),
      oldCost:Number.isSafeInteger(entry.oldCost)?entry.oldCost:null,
      newCost:Number.isSafeInteger(entry.newCost)?entry.newCost:null,
      oldPrice:Number.isSafeInteger(entry.oldPrice)?entry.oldPrice:null,
      newPrice:Number.isSafeInteger(entry.newPrice)?entry.newPrice:null,
      keptProfitCents:Number.isSafeInteger(entry.keptProfitCents)?entry.keptProfitCents:null,
      dropPct:Number.isFinite(entry.dropPct)?Math.max(0,Math.min(99,Math.round(entry.dropPct))):0,
      source:sanitizeText(entry.source||'',16),
      detectedAt:Date.now(),
      status:'pending'
    };
    data.pendingPriceDrops.push(item);
    if(data.pendingPriceDrops.length>MAX_PENDING_DROPS)data.pendingPriceDrops=data.pendingPriceDrops.slice(-MAX_PENDING_DROPS);
    return {item,created:true};
  }
  function setPendingDropStatus(id,status){
    if(!Array.isArray(data.pendingPriceDrops))return null;
    const hit=data.pendingPriceDrops.find(x=>x.id===id||x.productId===id&&x.status==='pending');
    if(!hit)return null;
    if(['pending','applied','dismissed'].includes(status))hit.status=status;
    return hit;
  }

  function exportBackup(){
    return {
      schema:SCHEMA_VERSION,
      currency:'USDT',
      exportedAt:new Date().toISOString(),
      note:'Admin-only backup. API keys and order delivery codes are excluded; customer profiles and active redeem codes are included.',
      settings:data.settings,
      paused:data.paused,
      overrides:data.overrides,
      products:data.products,
      orders:data.orders.map(({code,...rest})=>rest),
      customers:data.customers,
      topups:data.topups,
      topupIntents:data.topupIntents||[],
      withdrawals:data.withdrawals||[],
      redeemCodes:data.redeemCodes,
      pendingProducts:data.pendingProducts||[],
      pendingPriceDrops:data.pendingPriceDrops||[],
      claimedRefs:data.claimedRefs,
      statsDaily:data.statsDaily,
      audit:data.audit,
      notificationsLog:data.notificationsLog
    };
  }

  function exportOrdersCsv(orders=data.orders){
    const header=['id','date_utc','owner','product','price_usdt','state','supplier_source','supplier_cost_usdt','profit_usdt','note'];
    const lines=[header.join(',')];
    for(const o of orders.slice().reverse()){
      const hasCost=Number.isSafeInteger(o.route?.cost);
      lines.push([
        o.id,
        new Date(o.at).toISOString(),
        o.owner,
        o.name,
        (o.price/100).toFixed(2),
        o.state,
        o.route?.source||'',
        hasCost?(o.route.cost/100).toFixed(2):'',
        hasCost?((o.price-o.route.cost)/100).toFixed(2):'',
        o.note||''
      ].map(csvCell).join(','));
    }
    return '\uFEFF'+lines.join('\r\n');
  }

  function stats(){
    return {
      version:SCHEMA_VERSION,
      currency:'USDT',
      file:path.basename(filePath),
      recoveredFromBackup,
      lastSavedAt,
      products:data.products.length,
      orders:data.orders.length,
      customers:Object.keys(data.customers).length,
      topups:data.topups.length,
      pendingBaridi:data.topups.filter(t=>t.method==='baridimob'&&t.status==='Pending').length,
      activeIntents:(data.topupIntents||[]).filter(i=>i.status==='Pending'&&i.expiresAt>Date.now()).length,
      withdrawals:(data.withdrawals||[]).length,
      pendingWithdrawals:(data.withdrawals||[]).filter(w=>w.status==='Pending').length,
      redeemCodes:data.redeemCodes.length,
      pendingProducts:(data.pendingProducts||[]).filter(x=>x.status==='pending').length,
      pendingPriceDrops:(data.pendingPriceDrops||[]).filter(x=>x.status==='pending').length,
      claimedRefs:Object.keys(data.claimedRefs).length,
      audit:data.audit.length,
      notifications:data.notificationsLog.length,
      overrides:Object.keys(data.overrides).length
    };
  }

  return {
    data,filePath,save,recordAudit,recordNotification,addOrderEvent,recordCostHistory,
    recordStat,recordUserActivity,markBotBlocked,buildStatsSeries,ensureCustomer,
    touchCustomer,setCustomerNotifications,toggleWatchItem,getWatchersForProduct,clearWatchItemForOwners,isBlocked,walletBalance,isRefClaimed,claimTopup,
    createTopupIntent,matchTopupIntent,consumeTopupIntent,createBaridiRequest,resolveBaridiRequest,
    reserveOrderWithDebit,finalizeOrderDelivery,refundFailedOrder,
    upsertPendingProduct,setPendingProductStatus,upsertPendingPriceDrop,setPendingDropStatus,
    adjustCustomerBalance,createRedeemCode,setRedeemActive,deleteRedeemCode,claimRedeemCode,
    linkPayoutMethod,clearPayoutMethod,requestWithdrawal,resolveWithdrawal,
    exportBackup,exportOrdersCsv,stats
  };
}

module.exports={
  openStore,initial,migrate,defaultSettings,defaultWatcher,
  parseUsdtCents,fmtUsdt,sanitizeMultiline,normalizeCode,validatePayoutDestination,PAYOUT_METHODS,SCHEMA_VERSION,DAY
};
