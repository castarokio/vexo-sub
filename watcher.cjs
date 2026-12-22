'use strict';
// VEXO SUB Real-Time Catalog Watcher & Coalesced Alert Dispatcher.
// - Polls suppliers rapidly (default 3s) with baseline priming (zero startup alert storms).
// - Stock channel & opt-in Customer DMs receive ONLY New Products, Restocks, and Price DROPS
//   (strictly VEXO SUB-only, zero supplier data, zero price-rise messages).
// - Catalog Update admin DMs are disabled by default (opt-in only via Studio).
// - Coalesces announcements over `announceCooldownMs` (default 5m) with per-product cooldown (default 30m).

const {fmtUsdt}=require('./db.cjs');
const {evaluatePriceChange,calculateRetailCents,DEFAULT_TIERS}=require('./pricing.cjs');
const {normalizeProductTitle,trimTitle}=require('./catalog-engine.cjs');
const {formatWarranty}=require('./descriptions.cjs');
const {productRole}=require('./product-icons.cjs');
const {clean}=require('./routing.cjs');
const {createDoc,isoLtr}=require('./storefront.cjs');
const {cleanTitle,cleanMultiline}=require('./shared.cjs');

function extractBulkTiers(g,settings){
  const best=g?.best;
  if(!best)return [];
  const rawTiers=Array.isArray(best.tiers)&&best.tiers.length
    ?best.tiers
    :(Array.isArray(best.bulk_prices)&&best.bulk_prices.length
      ?best.bulk_prices
      :(Array.isArray(best.quantity_discounts)?best.quantity_discounts:[]));
  if(!rawTiers.length)return [];
  const opts={tiers:settings?.pricingTiers||DEFAULT_TIERS,roundStepCents:settings?.roundStepCents??5};
  const out=[];
  for(const t of rawTiers.slice(0,3)){
    const minQty=Number(t?.min_quantity??t?.min_qty);
    const rawUnit=t?.price??t?.unit_price;
    if(!Number.isSafeInteger(minQty)||minQty<2)continue;
    const s=String(rawUnit??'').trim();
    if(!/^\d{1,8}(?:\.\d{1,4})?$/.test(s))continue;
    const costCents=Math.ceil(Number(s)*100-1e-9);
    if(!Number.isSafeInteger(costCents)||costCents<=0)continue;
    const retailCents=calculateRetailCents(costCents,opts);
    if(retailCents)out.push({minQty,priceCents:retailCents});
  }
  return out;
}

function snapshotEntry(g){
  const stockNum=Number.isSafeInteger(g.best?.stock)?g.best.stock:(g.inStock?null:0);
  return {
    id:g.id,
    name:g.name,
    brand:g.brand,
    iconKey:productRole(g),
    inStock:Boolean(g.inStock&&!g.input),
    stock:stockNum,
    cost:g.best?.cost??null,
    source:g.best?.source||null,
    manual:Boolean(g.manual),
    warranty:g.spec?.warranty||(Number.isSafeInteger(g.warranty)&&g.warranty>0?{kind:'days',n:g.warranty}:null)
  };
}

function isBigRestock(ev,cfg={}){
  if(!ev||ev.kind!=='restock')return false;
  if(ev.fromZero===true){
    if(ev.stock===null||ev.stock===undefined)return true;
    const minZero=Number.isSafeInteger(cfg.restockFromZeroMinQty)?cfg.restockFromZeroMinQty:10;
    const qty=Number.isSafeInteger(ev.added)&&ev.added>0?ev.added:(Number.isSafeInteger(ev.stock)?ev.stock:0);
    return qty>=minZero;
  }
  const minQty=Number.isSafeInteger(cfg.bigRestockMinQty)?cfg.bigRestockMinQty:20;
  const minPct=Number.isSafeInteger(cfg.bigRestockMinPct)?cfg.bigRestockMinPct:50;
  const added=Number.isSafeInteger(ev.added)?ev.added:0;
  const prev=Number.isSafeInteger(ev.prevStock)?ev.prevStock:0;
  return added>=minQty&&prev>0&&(added/prev)*100>=minPct;
}

function diffCatalog({prevMap,nextGroups,products,settings,onAutoDrop,staleSources}){
  const nextMap=new Map();
  const events=[];
  const listingById=new Map((products||[]).filter(p=>p.routed).map(p=>[p.id,p]));
  const stale=staleSources instanceof Set?staleSources:new Set();
  if(prevMap&&stale.size){
    for(const [id,prev] of prevMap){
      if(prev?.source&&stale.has(prev.source))nextMap.set(id,prev);
    }
  }

  for(const g of nextGroups){
    const cur=snapshotEntry(g);
    nextMap.set(cur.id,cur);
    if(!prevMap)continue; // baseline priming: never alert on first sync

    const prev=prevMap.get(cur.id);
    const listing=listingById.get(cur.id)||null;
    const displayName=listing?.customName||normalizeProductTitle(g.name,g.spec,'en')||cleanTitle(g.name)||'VEXO SUB Product';
    const displayNameAr=listing?.customName||normalizeProductTitle(g.name,g.spec,'ar')||displayName;
    const displayNameFr=listing?.customName||normalizeProductTitle(g.name,g.spec,'fr')||displayName;
    const bulkTiers=extractBulkTiers(g,settings);

    if(!prev){
      const requireApproval=settings?.newProductApproval!==false;
      events.push({
        kind:'new_product',id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
        iconKey:cur.iconKey,inStock:cur.inStock,stock:cur.stock,cost:cur.cost,source:cur.source,
        brand:cur.brand||'',manual:cur.manual,rawDesc:typeof g.best?.description==='string'?g.best.description:(typeof g.description==='string'?g.description:''),
        warranty:cur.warranty,bulkTiers,price:listing?.price||null,
        needsApproval:!listing&&requireApproval,
        publicEligible:Boolean(listing&&listing.active&&listing.price&&cur.inStock&&cur.cost<=listing.cost)
      });
      continue;
    }

    const prevStockNum=Number.isSafeInteger(prev.stock)?prev.stock:0;
    const curStockNum=Number.isSafeInteger(cur.stock)?cur.stock:0;
    const addedQty=curStockNum>prevStockNum?curStockNum-prevStockNum:0;

    if(!prev.inStock&&cur.inStock){
      events.push({
        kind:'restock',id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
        iconKey:cur.iconKey,added:addedQty>0?addedQty:(curStockNum>0?curStockNum:null),
        prevStock:prevStockNum,fromZero:true,
        stock:cur.stock,cost:cur.cost,source:cur.source,manual:cur.manual,
        warranty:cur.warranty,bulkTiers,price:listing?.price||null,
        publicEligible:Boolean(listing&&listing.active&&listing.price&&cur.cost<=listing.cost)
      });
    }else if(prev.inStock&&cur.inStock&&addedQty>=10&&prevStockNum>0&&addedQty/prevStockNum>=0.25){
      // Significant refill while already in stock (+10 units and >=25% increase — further gated by bigRestock thresholds for @vexosubstock)
      events.push({
        kind:'restock',id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
        iconKey:cur.iconKey,added:addedQty,prevStock:prevStockNum,fromZero:false,
        stock:cur.stock,cost:cur.cost,source:cur.source,
        manual:cur.manual,warranty:cur.warranty,bulkTiers,price:listing?.price||null,
        publicEligible:Boolean(listing&&listing.active&&listing.price&&cur.cost<=listing.cost)
      });
    }else if(prev.inStock&&!cur.inStock){
      events.push({
        kind:'sold_out',id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
        iconKey:cur.iconKey,prevStock:prev.stock,cost:prev.cost,source:prev.source,
        price:listing?.price||null,publicEligible:false,
        soldOutEligible:Boolean(listing&&listing.active)
      });
    }

    if(cur.inStock&&Number.isSafeInteger(cur.cost)&&cur.cost>0&&prev.cost!==cur.cost){
      if(listing&&listing.active){
        const res=evaluatePriceChange({product:listing,newCostCents:cur.cost,settings});
        if(res.action==='drop'){
          if(typeof onAutoDrop==='function')onAutoDrop(listing,res,cur);
          events.push({
            kind:'price_drop',id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
            iconKey:cur.iconKey,oldCost:res.oldCost,newCost:res.newCost,source:cur.source,
            stock:cur.stock,manual:cur.manual,warranty:cur.warranty,bulkTiers,
            oldPrice:res.oldPrice,newPrice:res.newPrice,dropPct:res.dropPct,
            publicEligible:true
          });
        }else if(res.action==='increase'){
          events.push({
            kind:'price_increase',id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
            iconKey:cur.iconKey,oldCost:res.oldCost,newCost:res.newCost,source:cur.source,
            oldPrice:res.oldPrice,aboveCeiling:true,publicEligible:false
          });
        }else if(res.action==='suggest_drop'||res.action==='locked'){
          events.push({
            kind:'cost_drop',id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
            iconKey:cur.iconKey,oldCost:res.oldCost,newCost:res.newCost,source:cur.source,
            oldPrice:res.oldPrice,suggestedPrice:res.newPrice,dropPct:res.dropPct,locked:res.action==='locked',
            publicEligible:false
          });
        }
      }else if(Number.isSafeInteger(prev.cost)){
        events.push({
          kind:cur.cost<prev.cost?'cost_drop':'price_increase',
          id:cur.id,name:displayName,nameAr:displayNameAr,nameFr:displayNameFr,
          iconKey:cur.iconKey,oldCost:prev.cost,newCost:cur.cost,source:cur.source,publicEligible:false
        });
      }
    }
  }
  return {nextMap,events};
}

function maskRef(raw){
  const s=String(raw||'').trim().replace(/\s+/g,'');
  if(!s)return '—';
  if(s.length<=4)return s[0]+'***'+s[s.length-1];
  if(s.length<=8)return s.slice(0,2)+'***'+s.slice(-2);
  return s.slice(0,6)+'***'+s.slice(-2);
}

function buildAdminAlertView(events){
  const shown=(events||[]).filter(e=>e&&e.kind!=='price_increase');
  if(!shown.length)return null;
  const d=createDoc(false);
  d.title('bell','VEXO SUB · Store Log ('+shown.length+')');
  const groups={
    restock:shown.filter(e=>e.kind==='restock'),
    price_drop:shown.filter(e=>e.kind==='price_drop'),
    cost_drop:shown.filter(e=>e.kind==='cost_drop'),
    sold_out:shown.filter(e=>e.kind==='sold_out'),
    new_product:shown.filter(e=>e.kind==='new_product')
  };
  if(groups.restock.length){
    d.nl(2).block(b=>{
      b.icon('restock').bold('RESTOCKED ('+groups.restock.length+')');
      for(const ev of groups.restock.slice(0,6)){
        const addTxt=Number.isInteger(ev.added)&&ev.added>0?'  +'+ev.added:'';
        b.nl().icon(ev.iconKey||'box').bold(ev.name).add(addTxt+(Number.isInteger(ev.stock)?'  (stock '+ev.stock+')':'')+(ev.price?' · '+fmtUsdt(ev.price):'')+(ev.cost?' · import '+fmtUsdt(ev.cost,false):''));
      }
      if(groups.restock.length>6)b.nl().italic('... +'+(groups.restock.length-6)+' more in Studio');
    });
  }
  if(groups.price_drop.length||groups.cost_drop.length){
    const drops=[...groups.price_drop,...groups.cost_drop];
    d.nl(2).block(b=>{
      b.icon('price_drop').bold('PRICE / COST DROPS ('+drops.length+')');
      for(const ev of drops.slice(0,6)){
        if(ev.kind==='price_drop'){
          b.nl().icon(ev.iconKey||'tag').bold(ev.name).add('  -'+ev.dropPct+'%  '+fmtUsdt(ev.oldPrice,false)+' -> '+fmtUsdt(ev.newPrice)+' (import '+fmtUsdt(ev.newCost,false)+')');
        }else{
          b.nl().icon(ev.iconKey||'tag').bold(ev.name).add((ev.locked?' [LOCKED]':'')+'  import '+fmtUsdt(ev.oldCost,false)+' -> '+fmtUsdt(ev.newCost,false));
        }
      }
      if(drops.length>6)b.nl().italic('... +'+(drops.length-6)+' more in Studio');
    });
  }
  if(groups.sold_out.length){
    d.nl(2).block(b=>{
      b.icon('dot_red').bold('OUT OF STOCK ('+groups.sold_out.length+')');
      for(const ev of groups.sold_out.slice(0,6)){
        const prevTxt=Number.isInteger(ev.prevStock)&&ev.prevStock>0?'  (was '+ev.prevStock+' -> 0)':'  (stock 0)';
        b.nl().icon(ev.iconKey||'soon').bold(ev.name).add(prevTxt);
      }
      if(groups.sold_out.length>6)b.nl().italic('... +'+(groups.sold_out.length-6)+' more in Studio');
    });
  }
  if(groups.new_product.length){
    d.nl(2).block(b=>{
      b.icon('sparkle').bold('NEW OFFERS ('+groups.new_product.length+')');
      for(const ev of groups.new_product.slice(0,5)){
        b.nl().icon(ev.iconKey||'sparkle').bold(ev.name).add((ev.cost?'  import '+fmtUsdt(ev.cost,false):'')+(ev.inStock?(Number.isInteger(ev.stock)?' · x'+ev.stock:' · avail'):' · out'));
      }
      if(groups.new_product.length>5)b.nl().italic('... +'+(groups.new_product.length-5)+' more in Studio');
    });
  }
  return d.build([]);
}

function itemNameFor(ev,lang){
  const raw=lang==='ar'?(ev.nameAr||ev.name):lang==='fr'?(ev.nameFr||ev.name):ev.name;
  return String(raw||'');
}
function formatTitleBidi(title,lang){
  if(lang!=='ar')return title;
  // Isolate leading English brand/plan tokens before '·' so Telegram keeps Arabic RTL order intact
  const parts=String(title||'').split(' · ');
  if(parts.length>=2){
    return parts.map(p=>/[A-Za-z0-9]/.test(p)&&!/[\u0600-\u06FF]/.test(p)?'\u2066'+p+'\u2069':p).join(' · ');
  }
  return /[A-Za-z]/.test(title)&&!/[\u0600-\u06FF]/.test(title)?'\u2066'+title+'\u2069':title;
}
function itemButton(ev,lang,botUsername){
  const priceCents=ev.kind==='price_drop'?ev.newPrice:ev.price;
  const rawName=trimTitle(itemNameFor(ev,lang),38);
  const prodName=lang==='ar'?'\u200F'+formatTitleBidi(rawName,lang):rawName;
  const priceStr=priceCents?(lang==='ar'?' — \u2066'+fmtUsdt(priceCents)+'\u2069':' — '+fmtUsdt(priceCents)):'';
  const label=prodName+priceStr;
  const btnKey=ev.iconKey||'buy';
  return botUsername
    ?{key:btnKey,label,url:'https://t.me/'+botUsername+'?start=item_'+ev.id,style:'success'}
    :{key:btnKey,label,data:'item:'+ev.id,style:'success'};
}

// Compact VEXO SUB-only NEW product card for the stock channel.
function buildNewProductView(ev,{botUsername='',lang='en'}={}){
  if(!ev?.id||!ev?.price)return null;
  const rtl=lang==='ar';
  const ltr=s=>isoLtr(s,lang);
  const d=createDoc(rtl);
  const prodName=formatTitleBidi(itemNameFor(ev,lang),lang);
  const heading=lang==='ar'
    ?'جديد — '+prodName
    :lang==='fr'
      ?'NOUVEAU — '+prodName
      :'NEW — '+prodName;
  d.title('fire',heading);
  d.nl(2).kv('price',lang==='ar'?'السعر':lang==='fr'?'Prix':'Price',ltr(fmtUsdt(ev.price,false)));
  const buyText=lang==='ar'
    ?'اشترِ — '+ltr(fmtUsdt(ev.price,false))
    :lang==='fr'
      ?'Acheter — '+fmtUsdt(ev.price,false)
      :'Buy — '+fmtUsdt(ev.price,false);
  const btn=botUsername
    ?{key:'buy',label:buyText,url:'https://t.me/'+botUsername+'?start=item_'+ev.id,style:'success'}
    :{key:'buy',label:buyText,data:'item:'+ev.id,style:'success'};
  return d.build([[btn]]);
}

// VEXO SUB-only ORDER COMPLETED card for the private updates group (masked ref, zero PII/supplier data).
function buildOrderCompletedView(order,{lang='en'}={}){
  const rtl=lang==='ar';
  const ltr=s=>isoLtr(s,lang);
  const d=createDoc(rtl);
  const refTxt=maskRef(order?.ref||order?.id||'');
  const qty=Number.isSafeInteger(order?.quantity)&&order.quantity>0?order.quantity:1;
  const prod=formatTitleBidi(cleanTitle(order?.name||'VEXO SUB Product')||'VEXO SUB Product',lang);
  d.title('verified',lang==='ar'
    ?'تم إتمام طلب جديد · '+ltr('VEXO SUB')
    :lang==='fr'
      ?'COMMANDE TERMINÉE · VEXO SUB'
      :'ORDER COMPLETED · VEXO SUB');
  d.nl(2).block(b=>{
    b.kv('identity',lang==='ar'?'المرجع':lang==='fr'?'Réf.':'Ref',ltr(refTxt));
    b.nl().kv('box',lang==='ar'?'المنتج':lang==='fr'?'Produit':'Product',prod);
    b.nl().kv('chart',lang==='ar'?'الكمية':lang==='fr'?'Quantité':'Quantity',ltr(String(qty)));
    b.nl().kv('balance',lang==='ar'?'المدفوع':lang==='fr'?'Payé':'Paid',ltr(fmtUsdt(order?.price||0,false)));
  });
  return d.build([]);
}

// VEXO SUB-only DEPOSIT SUCCESSFUL card for the private updates group (masked ref, zero PII/RIP).
function buildDepositSuccessfulView(topup,{botUsername='',lang='en'}={}){
  const rtl=lang==='ar';
  const ltr=s=>isoLtr(s,lang);
  const d=createDoc(rtl);
  const methodKey=String(topup?.method||'binance_pay').toLowerCase();
  const methodIcon=methodKey==='baridimob'?'baridi':methodKey==='bybit'?'bybit':methodKey==='redeem_code'?'confetti':methodKey==='usdt_trc20'?'trc20':methodKey==='usdt_bep20'?'bep20':methodKey==='usdt_aptos'?'aptos':'binance';
  const methodLabel=methodKey==='baridimob'?'BaridiMob'
    :methodKey==='bybit'?'Bybit'
    :methodKey==='redeem_code'?'Redeem Code'
    :methodKey==='usdt_trc20'?'USDT · TRC20'
    :methodKey==='usdt_bep20'?'USDT · BEP20'
    :methodKey==='usdt_aptos'?'USDT · Aptos'
    :'Binance Pay';
  // Never expose even a masked prefix/suffix of a redeem code in public/group cards.
  const refTxt=maskRef(methodKey==='redeem_code'?(topup?.id||'CODE'):(topup?.refId||topup?.id||''));
  d.title('balance',lang==='ar'
    ?'تم إيداع رصيد بنجاح'
    :lang==='fr'
      ?'DÉPÔT RÉUSSI'
      :'DEPOSIT SUCCESSFUL');
  d.nl(2).add(rtl?'\u200F':'').icon(methodIcon).bold(ltr(methodLabel));
  d.nl().add(rtl?'\u200F':'').icon('balance').bold((lang==='ar'?'المبلغ':lang==='fr'?'Montant':'Amount')+': ').icon('hidden_amount',lang==='ar'?'مخفي':lang==='fr'?'Masqué':'Hidden',true);
  d.nl().add(rtl?'\u200F':'').icon('identity').bold((lang==='ar'?'المرجع':lang==='fr'?'Réf.':'Ref')+': ').code(ltr(refTxt));
  d.nl().add(rtl?'\u200F':'').icon('bolt').add(lang==='ar'?'تمت الإضافة فورًا':lang==='fr'?'Crédité instantanément':'Credited instantly');
  d.nl(2).add(rtl?'\u200F':'').icon('card').italic(lang==='ar'
    ?'اشحن محفظتك في ثوانٍ وابدأ التسوق!'
    :lang==='fr'
      ?'Recharge ton portefeuille en quelques secondes et commence !'
      :'Top up your wallet in seconds and start shopping!');
  const cta=lang==='ar'?'اشحن الآن':lang==='fr'?'Recharger maintenant':'Top up now';
  const btn=botUsername
    ?{key:'wallet',label:cta,url:'https://t.me/'+botUsername+'?start=wallet',style:'success'}
    :{key:'wallet',label:cta,data:'wallet',style:'success'};
  return d.build([[btn]]);
}

// Custom VEXO SUB-only broadcast card (strictly strips Unicode emojis & supplier names per Rules 1 & 2).
function buildCustomBroadcastView({title,body,iconKey='channel',ctaLabel='',ctaUrl='',lang='en'}={}){
  const rtl=lang==='ar';
  const safeTitle=cleanTitle(title||'',100)||'VEXO SUB';
  const safeLines=cleanMultiline(body??'',900).split('\n').filter(Boolean).slice(0,12);
  const safeIcon=['channel','fire','restock','price_drop','sparkle','bell','shop','wallet','verified'].includes(iconKey)?iconKey:'channel';
  const d=createDoc(rtl);
  d.title(safeIcon,formatTitleBidi(safeTitle,lang));
  if(safeLines.length){
    d.nl(2).block(b=>{
      safeLines.forEach((line,i)=>{
        if(i>0)b.nl();
        b.add(rtl?'\u200F':'').add(line);
      });
    });
  }
  const rows=[];
  const safeUrl=typeof ctaUrl==='string'&&/^https:\/\/t\.me\/[a-z0-9_]{3,32}(?:\?start=[a-z0-9_-]{1,64})?$/i.test(ctaUrl)?ctaUrl:'';
  const label=clean(ctaLabel||'').slice(0,48);
  if(safeUrl&&label){
    rows.push([{key:safeUrl.includes('wallet')?'wallet':'shop',label:lang==='ar'?'\u200F'+formatTitleBidi(label,lang):label,url:safeUrl,style:'success'}]);
  }
  return d.build(rows);
}

function buildSoldOutView(evOrList,{botUsername='',lang='en'}={}){
  const list=(Array.isArray(evOrList)?evOrList:[evOrList]).filter(e=>e&&e.id&&e.kind==='sold_out').slice(0,6);
  if(!list.length)return null;
  const rtl=lang==='ar';
  const ltr=s=>isoLtr(s,lang);
  const d=createDoc(rtl);
  if(list.length===1){
    const ev=list[0];
    const prodName=formatTitleBidi(itemNameFor(ev,lang),lang);
    d.title('cross',prodName);
    if(Number.isSafeInteger(ev.price)&&ev.price>0){
      d.nl(2).add(rtl?'\u200F':'').icon('dollar').add(ltr(fmtUsdt(ev.price,false)),'strikethrough');
      d.nl();
    }else{
      d.nl(2);
    }
    d.add(rtl?'\u200F':'').italic(
      lang==='ar'?'نفد المخزون. اضغط «نبّهني» في البوت ليصلك إشعار فور توفره.':lang==='fr'?'Rupture de stock. Clique sur « Me notifier » pour être alerté du retour.':'Sold out. Tap "Notify me" in the bot to get pinged when it\'s back.'
    );
  }else{
    d.title('cross',lang==='ar'?'نفد المخزون · '+ltr('('+list.length+')'):lang==='fr'?'Ruptures de stock ('+list.length+')':'SOLD OUT ('+list.length+')');
    d.nl();
    list.forEach((ev,idx)=>{
      d.nl();
      const prodName=formatTitleBidi(itemNameFor(ev,lang),lang);
      d.add(rtl?'\u200F':'').icon('cross').bold(prodName);
      if(Number.isSafeInteger(ev.price)&&ev.price>0){
        d.add('  ').add(ltr(fmtUsdt(ev.price,false)),'strikethrough');
      }
    });
    d.nl(2).add(rtl?'\u200F':'').italic(
      lang==='ar'?'اضغط «نبّهني» بالأسفل ليصلك إشعار فور توفر أي منتج.':lang==='fr'?'Clique sur « Me notifier » ci-dessous pour être alerté du retour.':'Tap "Notify me" below to get pinged when any item is back.'
    );
  }
  const rows=list.map(ev=>{
    const label=list.length===1
      ?(lang==='ar'?'نبّهني':lang==='fr'?'Me notifier':'Notify me')
      :(lang==='ar'?'نبّهني · ':'Notify me · ')+(lang==='ar'?'\u200F'+formatTitleBidi(trimTitle(itemNameFor(ev,lang),26),lang):trimTitle(itemNameFor(ev,lang),26));
    return [botUsername
      ?{key:'bell',label,url:'https://t.me/'+botUsername+'?start=watch_'+ev.id,style:'primary'}
      :{key:'bell',label,data:'watchadd:'+ev.id,style:'primary'}];
  });
  return d.build(rows);
}

// Single-product VEXO SUB-only New / Restock / Price-Drop card (zero supplier names/costs; no bulk pricing).
function buildPublicAnnouncementView(ev,{botUsername='',lang='en',includeMute=false,includeNotifyBtn=false}={}){
  if(ev?.kind==='new_product')return buildNewProductView(ev,{botUsername,lang});
  if(!['restock','price_drop'].includes(ev?.kind))return null;
  const rtl=lang==='ar';
  const ltr=s=>isoLtr(s,lang);
  const d=createDoc(rtl);
  const prodName=formatTitleBidi(itemNameFor(ev,lang),lang);
  const isDrop=ev.kind==='price_drop';
  const brandIcon=ev.iconKey||(isDrop?'price_drop':'plus');
  const wText=ev.warranty?formatWarranty(ev.warranty,lang):'';
  const priceForBtn=isDrop?ev.newPrice:ev.price;

  if(isDrop){
    d.title('bolt',lang==='ar'?'تخفيض جديد في السعر':lang==='fr'?'BAISSE DE PRIX':'PRICE DROP');
  }else{
    d.title('plus',lang==='ar'?'تم تجديد المخزون':lang==='fr'?'RÉASSORT DISPONIBLE':'JUST RESTOCKED');
  }
  d.nl(2).add(rtl?'\u200F':'').icon(brandIcon).bold(prodName);
  if(isDrop){
    d.nl().add(rtl?'\u200F':'').icon('dollar').bold(lang==='ar'?'الآن: ':lang==='fr'?'Maintenant : ':'Now: ')
      .bold(ltr(fmtUsdt(ev.newPrice,false)))
      .add('  ')
      .add(ltr(fmtUsdt(ev.oldPrice,false)),'strikethrough')
      .add('  '+ltr('-'+ev.dropPct+'%'));
    if(Number.isInteger(ev.stock)&&ev.stock>0){
      d.nl().kv('stock_bars',lang==='ar'?'المخزون الحالي':lang==='fr'?'Stock actuel':'Current stock',ltr(String(ev.stock)));
    }
    if(typeof ev.endsLabel==='string'&&ev.endsLabel.trim()){
      d.nl().kv('hourglass',lang==='ar'?'ينتهي':lang==='fr'?'Fin':'Ends',cleanTitle(ev.endsLabel,40),false);
    }
  }else{
    if(Number.isInteger(ev.added)&&ev.added>0){
      d.nl().kv('plus',lang==='ar'?'الكمية المضافة':lang==='fr'?'Ajouté':'Added',ltr(String(ev.added)));
    }
    if(Number.isInteger(ev.stock)&&ev.stock>0){
      d.nl().kv('stock_bars',lang==='ar'?'المخزون الحالي':lang==='fr'?'Stock actuel':'Current stock',ltr(String(ev.stock)));
    }
    if(ev.price){
      d.nl().kv('dollar',lang==='ar'?'السعر':lang==='fr'?'Prix':'Price',ltr(fmtUsdt(ev.price,false)));
    }
    if(wText){
      d.nl().kv('shield',lang==='ar'?'الضمان':lang==='fr'?'Garantie':'Warranty',wText);
    }
  }
  d.nl(2).add(rtl?'\u200F':'').icon('discount').add(
    lang==='ar'?'استخدم '+ltr('/shop')+' لعرض كل المنتجات، أو اضغط الزر بالأسفل للشراء الآن!':lang==='fr'?'Utilise /shop pour tout voir, ou clique ci-dessous pour acheter !':'Use /shop to see all products, or tap the button below to buy now!'
  );
  if(includeMute){
    d.nl().add(rtl?'\u200F':'').icon('settings').italic(
      lang==='ar'?'لإدارة التنبيهات أو إيقافها افتح '+ltr('/settings')+'.':lang==='fr'?'Gère tes alertes dans /settings.':'Manage or mute alerts anytime in /settings.'
    );
  }

  const buyLabel=(lang==='ar'?'شراء الآن — ':lang==='fr'?'Acheter — ':'Buy Now — ')+(priceForBtn?ltr(fmtUsdt(priceForBtn,false)):'');
  const cleanLabel=priceForBtn?buyLabel:(lang==='ar'?'عرض المنتج':lang==='fr'?'Voir':'Buy Now');
  const buyBtn=botUsername
    ?{key:'shop',label:cleanLabel,url:'https://t.me/'+botUsername+'?start=item_'+ev.id,style:'success'}
    :{key:'shop',label:cleanLabel,data:'item:'+ev.id,style:'success'};
  const rows=[[buyBtn]];
  if(includeNotifyBtn&&botUsername){
    rows.push([{key:'bell',label:lang==='ar'?'تفعيل تنبيهات الخاص':lang==='fr'?'Activer les alertes':'Enable DM Alerts',url:'https://t.me/'+botUsername+'?start=alerts_on',style:'primary'}]);
  }
  return d.build(rows);
}

// Grouped VEXO SUB-only Digest for 2+ new/restock/price-drop events in one window (up to 6 per message; no bulk pricing).
function buildBulkAnnouncementView(events,{botUsername='',lang='en',includeMute=false,includeNotifyBtn=false}={}){
  const list=(events||[]).filter(e=>['new_product','restock','price_drop'].includes(e?.kind)).slice(0,6);
  if(!list.length)return null;
  if(list.length===1)return buildPublicAnnouncementView(list[0],{botUsername,lang,includeMute,includeNotifyBtn});
  const rtl=lang==='ar';
  const ltr=s=>isoLtr(s,lang);
  const allDrops=list.every(e=>e.kind==='price_drop');
  const allNew=list.every(e=>e.kind==='new_product');
  const d=createDoc(rtl);
  if(allDrops){
    d.title('bolt',lang==='ar'?'تخفيضات الأسعار '+ltr('('+list.length+')'):lang==='fr'?'BAISSES DE PRIX ('+list.length+')':'PRICE DROPS ('+list.length+')');
  }else if(allNew){
    d.title('fire',lang==='ar'?'منتجات جديدة '+ltr('('+list.length+')'):lang==='fr'?'NOUVEAUX PRODUITS ('+list.length+')':'New Products ('+list.length+')');
  }else{
    d.title('plus',lang==='ar'?'تم تجديد المخزون '+ltr('('+list.length+')'):lang==='fr'?'RÉASSORT DISPONIBLE ('+list.length+')':'JUST RESTOCKED ('+list.length+')');
  }
  list.forEach((ev)=>{
    const prodName=formatTitleBidi(itemNameFor(ev,lang),lang);
    const isDrop=ev.kind==='price_drop';
    const isNew=ev.kind==='new_product';
    const wText=ev.warranty?formatWarranty(ev.warranty,lang):'';
    d.nl(2).add(rtl?'\u200F':'').icon(ev.iconKey||(isDrop?'bolt':isNew?'fire':'plus')).bold(prodName);
    if(isDrop){
      d.nl().add(rtl?'\u200F':'').icon('dollar').bold(lang==='ar'?'الآن: ':lang==='fr'?'Maintenant : ':'Now: ')
        .bold(ltr(fmtUsdt(ev.newPrice,false))).add(' ').add(ltr(fmtUsdt(ev.oldPrice,false)),'strikethrough').add(' '+ltr('-'+ev.dropPct+'%'));
      if(Number.isInteger(ev.stock)&&ev.stock>0){
        d.nl().kv('stock_bars',lang==='ar'?'المخزون الحالي':lang==='fr'?'Stock actuel':'Current stock',ltr(String(ev.stock)));
      }
    }else{
      if(!isNew&&Number.isInteger(ev.added)&&ev.added>0){
        d.nl().kv('plus',lang==='ar'?'الكمية المضافة':lang==='fr'?'Ajouté':'Added',ltr(String(ev.added)));
      }
      if(Number.isInteger(ev.stock)&&ev.stock>0){
        d.nl().kv('stock_bars',lang==='ar'?'المخزون الحالي':lang==='fr'?'Stock actuel':'Current stock',ltr(String(ev.stock)));
      }
      if(ev.price){
        d.nl().kv('dollar',lang==='ar'?'السعر':lang==='fr'?'Prix':'Price',ltr(fmtUsdt(ev.price,false)));
      }
      if(wText){
        d.nl().kv('shield',lang==='ar'?'الضمان':lang==='fr'?'Garantie':'Warranty',wText);
      }
    }
  });
  d.nl(2).add(rtl?'\u200F':'').icon('discount').add(
    lang==='ar'?'استخدم '+ltr('/shop')+' لعرض كل المنتجات، أو اختر منتجًا بالأسفل:':lang==='fr'?'Utilise /shop ou choisis un produit ci-dessous :':'Use /shop to see all products, or tap a button below to buy now!'
  );
  if(includeMute){
    d.nl().add(rtl?'\u200F':'').icon('settings').italic(
      lang==='ar'?'لإدارة التنبيهات أو إيقافها افتح '+ltr('/settings')+'.':lang==='fr'?'Gère tes alertes dans /settings.':'Manage or mute alerts anytime in /settings.'
    );
  }
  const rows=list.map(ev=>[itemButton(ev,lang,botUsername)]);
  if(includeNotifyBtn&&botUsername){
    rows.push([{key:'bell',label:lang==='ar'?'تفعيل تنبيهات الخاص':lang==='fr'?'Activer les alertes':'Enable DM Alerts',url:'https://t.me/'+botUsername+'?start=alerts_on',style:'primary'}]);
  }
  return d.build(rows);
}

function createWatcher({
  pollFn,getCatalog,getRawCatalog,store,sendToChat,renderMessage,keyboard,
  getAdminId,getPublicChannelId,getStockChannelId,getUpdatesChatId,getBotUsername,
  getChatType=()=>'',allowChannelCustomEmoji=()=>false,getStaleSources=null,
  onNewPending=null,onSuggestedDrop=null,now=()=>Date.now()
}){
  let timer=null,flushTimer=null,stockFlushTimer=null,adminFlushTimer=null,running=false,inFlight=false,flushing=false,stockFlushing=false,prevMap=null;
  let lastPollAt=0,lastCycleMs=0,lastAnnounceAt=0,lastStockAnnounceAt=0,lastAdminAlertAt=0,totalPolls=0,totalEvents=0,backoffCount=0;
  const recentEvents=[];
  const dmQueue=[];
  const pendingAdmin=[];
  const pendingStock=new Map();
  const pendingStockSoldOut=new Map();
  const pendingUpdates=new Map();
  const pendingUpdatesSoldOut=new Map();
  const pendingChannel=new Map();
  const pendingDm=new Map();
  const stockSentTimes=[];
  const productLastSent=new Map();
  const stockProductLastSent=new Map();
  const warnLastAt=new Map();
  let dmDraining=false,dmSleepTimer=null,dmSleepDone=null,stopRequested=false;

  function interruptDmSleep(){
    if(dmSleepTimer){clearTimeout(dmSleepTimer);dmSleepTimer=null}
    if(dmSleepDone){const fn=dmSleepDone;dmSleepDone=null;fn()}
  }
  function sleepDm(ms){
    return new Promise(resolve=>{
      if(stopRequested){resolve();return}
      dmSleepDone=resolve;
      dmSleepTimer=setTimeout(()=>{dmSleepTimer=null;dmSleepDone=null;resolve()},ms);
      if(dmSleepTimer.unref)dmSleepTimer.unref();
    });
  }
  function warnOnce(key,msg){
    const t=now();
    if(t-(warnLastAt.get(key)||0)<600000)return;
    warnLastAt.delete(key);
    warnLastAt.set(key,t);
    while(warnLastAt.size>200){const k=warnLastAt.keys().next().value;if(k===undefined)break;warnLastAt.delete(k)}
    console.warn('[watcher]',msg);
  }
  function pruneCooldownMap(map,t){
    while(map.size>2000){
      const k=map.keys().next().value;
      if(k===undefined)break;
      map.delete(k);
    }
    for(const [k,at] of map){
      if(t-at>86400000)map.delete(k);
      else break;
    }
  }
  function pruneCooldowns(t){
    pruneCooldownMap(productLastSent,t);
    pruneCooldownMap(stockProductLastSent,t);
    while(stockSentTimes.length&&t-stockSentTimes[0]>3600000)stockSentTimes.shift();
  }
  function enqueueDmJobs(jobs){
    for(const job of jobs){
      if(dmQueue.length>=5000){warnOnce('dm_cap','DM queue cap (5000) reached');break}
      dmQueue.push(job);
    }
    if(dmQueue.length)drainDmQueue().catch(err=>warnOnce('dm_drain','DM drain error: '+(err?.message||'error')));
  }

  async function sendView(chatId,view){
    if(!chatId||!view||typeof sendToChat!=='function')return {ok:false};
    const buildKb=prem=>({
      inline_keyboard:(view.buttons||[]).map(row=>row.map(b=>{
        const built=keyboard({buttons:[[b]]},prem).inline_keyboard[0][0];
        if(built.url){
          const {callback_data,...rest}=built;
          return rest;
        }
        return built;
      }))
    });
    const send=prem=>{
      const msg=renderMessage(view,prem);
      return sendToChat(chatId,{
        text:msg.text,entities:msg.entities,
        link_preview_options:{is_disabled:true},
        reply_markup:buildKb(prem)
      });
    };
    // Telegram Bot API 9.4 keeps bot custom_emoji + icon_custom_emoji_id in private chats, groups,
    // and supergroups (using owner's Premium), but silently strips them in broadcast channels.
    // Fail safe: for -100... / @channel targets, require confirmed group/supergroup type before enabling custom_emoji.
    const strId=String(chatId||'');
    const knownType=typeof getChatType==='function'?String(getChatType(strId)||''):'';
    const isGroupOrPrivate=knownType==='supergroup'||knownType==='group'||knownType==='private'||/^[1-9]\d{4,15}$/.test(strId);
    const looksPublicOrChat=/^(?:-100\d{6,16}|@[a-z0-9_]{4,32})$/i.test(strId);
    const allowCh=typeof allowChannelCustomEmoji==='function'&&allowChannelCustomEmoji();
    const usePremium=isGroupOrPrivate||(!looksPublicOrChat)||allowCh;
    try{await send(usePremium);return {ok:true}}
    catch(e){
      if(e?.code===403||e?.message==='blocked')return {ok:false,blocked:true};
      if(e?.code===429||e?.message==='rate_limited'){
        return {ok:false,error:'rate_limited',retryAfter:Math.max(1,Math.min(60,Number(e?.retryAfter)||5))};
      }
      if(e?.message==='invalid'){
        const desc=String(e?.description||'');
        if(/chat not found|not enough rights|can't send|kicked|forbidden|deactivated/i.test(desc)){
          warnOnce(String(chatId),'Send skipped for '+chatId+': '+desc.slice(0,90));
          return {ok:false,error:'chat_unavailable'};
        }
        if(!usePremium)return {ok:false,error:'send_failed'};
        try{await send(false);return {ok:true}}
        catch(e2){
          if(e2?.code===429||e2?.message==='rate_limited'){
            return {ok:false,error:'rate_limited',retryAfter:Math.max(1,Math.min(60,Number(e2?.retryAfter)||5))};
          }
          return {ok:false,blocked:e2?.code===403||e2?.message==='blocked',error:e2?.message||'send_failed'};
        }
      }
      return {ok:false,error:e?.message||'send_failed'};
    }
  }

  async function drainDmQueue(){
    if(dmDraining)return;
    dmDraining=true;
    try{
      while(dmQueue.length&&!stopRequested){
        const job=dmQueue.shift();
        const res=await sendView(job.chatId,job.view);
        if(res.blocked&&job.owner){
          if(store?.recordNotification)store.recordNotification('dm','auto_mute','User blocked bot (403) '+job.owner,1);
          if(store?.markBotBlocked)store.markBotBlocked(job.owner,true);
          else{
            if(store?.setCustomerNotifications)store.setCustomerNotifications(job.owner,false);
            else if(store?.save)store.save();
          }
        }else if(res.error==='rate_limited'){
          backoffCount++;
          const retries=(job.retries||0)+1;
          if(retries<=3){
            job.retries=retries;
            dmQueue.unshift(job);
            await sleepDm((res.retryAfter||5)*1000);
            continue;
          }
          warnOnce('dm_drop','Dropped DM after 3 rate-limit retries for '+job.owner);
        }
        // Flood-safe pacing: ~6-7 msgs/sec well below Telegram's 30 msgs/sec ceiling
        if(dmQueue.length)await sleepDm(150);
      }
    }finally{dmDraining=false}
  }

  function filterLiveBatch(rawBatch,allowSoldOut=false){
    const liveGroups=typeof getCatalog==='function'?getCatalog():[];
    const liveById=new Map(liveGroups.map(g=>[g.id,g]));
    const listingById=new Map((store.data.products||[]).filter(p=>p.routed).map(p=>[p.id,p]));
    return rawBatch.filter(ev=>{
      const listing=listingById.get(ev.id);
      const g=liveById.get(ev.id);
      if(!listing||!listing.active)return false;
      if(ev.kind==='sold_out'){
        if(!allowSoldOut)return false;
        return !g||!g.inStock;
      }
      if(!g||!g.inStock||g.input)return false;
      if(Number.isSafeInteger(g.best?.cost)&&Number.isSafeInteger(listing.cost)&&g.best.cost>listing.cost)return false;
      return true;
    });
  }

  async function flushStockQueue(){
    if(stockFlushTimer){clearTimeout(stockFlushTimer);stockFlushTimer=null}
    if(stockFlushing||(!pendingStock.size&&!pendingStockSoldOut.size))return {channelSent:0};
    stockFlushing=true;
    try{
      const cfg=store.data.settings.watcher||{};
      const stockChannelId=typeof getStockChannelId==='function'?getStockChannelId():'';
      if(!cfg.stockChannelBroadcastEnabled||!stockChannelId){
        pendingStock.clear();pendingStockSoldOut.clear();return {channelSent:0};
      }
      const stamp=now();
      pruneCooldowns(stamp);
      const maxPerHr=Number.isSafeInteger(cfg.maxStockPostsPerHour)&&cfg.maxStockPostsPerHour>=1?cfg.maxStockPostsPerHour:6;
      if(stockSentTimes.length>=maxPerHr)return {channelSent:0,capped:true};
      const botUsername=typeof getBotUsername==='function'?getBotUsername():'';
      const batch=filterLiveBatch([...pendingStock.values()],false);
      const soldBatch=filterLiveBatch([...pendingStockSoldOut.values()],true);
      pendingStock.clear();pendingStockSoldOut.clear();
      let channelSent=0;
      const mode=cfg.announceMode==='separate'?'separate':'bulk';
      const sendChunks=async(items,builder,kindTag)=>{
        const chunks=[];
        if(mode==='bulk'){for(let i=0;i<items.length;i+=6)chunks.push(items.slice(i,i+6))}
        else{for(const ev of items)chunks.push([ev])}
        for(const group of chunks){
          pruneCooldowns(now());
          if(stockSentTimes.length>=maxPerHr)break;
          const view=builder(group);
          if(!view)continue;
          const r=await sendView(stockChannelId,view);
          if(r.ok){
            channelSent++;
            stockSentTimes.push(now());
            const label=group.length===1?group[0].name:group.length+' items';
            store.recordNotification('stock',group.length===1?group[0].kind:kindTag,label,group.length);
            if(store?.recordStat)store.recordStat('broadcastsSent',1);
            for(const ev of group){stockProductLastSent.delete(ev.id);stockProductLastSent.set(ev.id,now())}
          }
        }
      };
      if(batch.length)await sendChunks(batch,g=>buildBulkAnnouncementView(g,{botUsername,lang:'en',includeMute:false,includeNotifyBtn:true}),'bulk_stock');
      if(soldBatch.length)await sendChunks(soldBatch,g=>buildSoldOutView(g,{botUsername,lang:'en'}),'sold_out_digest');
      if(channelSent){lastStockAnnounceAt=now();store.save()}
      return {channelSent};
    }finally{stockFlushing=false}
  }

  async function flushPublicQueue(){
    if(flushTimer){clearTimeout(flushTimer);flushTimer=null}
    if(flushing||(!pendingUpdates.size&&!pendingUpdatesSoldOut.size&&!pendingChannel.size&&!pendingDm.size))return {channelSent:0,dmQueued:0};
    flushing=true;
    try{
      const cfg=store.data.settings.watcher||{};
      const botUsername=typeof getBotUsername==='function'?getBotUsername():'';
      const adminId=typeof getAdminId==='function'?getAdminId():'';
      const channelId=typeof getPublicChannelId==='function'?getPublicChannelId():'';
      const updatesId=typeof getUpdatesChatId==='function'?getUpdatesChatId():'';
      const mode=cfg.announceMode==='separate'?'separate':'bulk';
      const stamp=now();
      lastAnnounceAt=stamp;

      const updBatch=filterLiveBatch([...pendingUpdates.values()],false);
      const updSold=filterLiveBatch([...pendingUpdatesSoldOut.values()],true);
      const chBatch=filterLiveBatch([...pendingChannel.values()],false);
      const dmBatch=filterLiveBatch([...pendingDm.values()],false);
      pendingUpdates.clear();pendingUpdatesSoldOut.clear();pendingChannel.clear();pendingDm.clear();

      let channelSent=0,dmQueued=0;
      const deliveredIds=new Set();
      const makeChunks=arr=>{
        const c=[];
        if(mode==='bulk'){for(let i=0;i<arr.length;i+=6)c.push(arr.slice(i,i+6))}
        else{for(const x of arr)c.push([x])}
        return c;
      };
      if(cfg.updatesChatEnabled&&updatesId){
        for(const group of makeChunks(updBatch)){
          const v=buildBulkAnnouncementView(group,{botUsername,lang:'en',includeMute:false,includeNotifyBtn:true});
          const r=await sendView(updatesId,v);
          if(r.ok){
            channelSent++;
            store.recordNotification('updates',group.length===1?group[0].kind:'bulk_deals',group.length===1?group[0].name:group.length+' items',group.length);
            if(store?.recordStat)store.recordStat('broadcastsSent',1);
            for(const ev of group)deliveredIds.add(ev.id);
          }
        }
        for(const group of makeChunks(updSold)){
          const v=buildSoldOutView(group,{botUsername,lang:'en'});
          const r=await sendView(updatesId,v);
          if(r.ok){
            channelSent++;
            store.recordNotification('updates','sold_out_digest',group.length===1?group[0].name:group.length+' items',group.length);
            if(store?.recordStat)store.recordStat('broadcastsSent',1);
          }
        }
      }
      if(cfg.channelBroadcastEnabled&&channelId){
        for(const group of makeChunks(chBatch)){
          const v=buildBulkAnnouncementView(group,{botUsername,lang:'en',includeMute:false,includeNotifyBtn:false});
          const r=await sendView(channelId,v);
          if(r.ok){
            channelSent++;
            store.recordNotification('channel',group.length===1?group[0].kind:'bulk_update',group.length===1?group[0].name:group.length+' items',group.length);
            if(store?.recordStat)store.recordStat('broadcastsSent',1);
            for(const ev of group)deliveredIds.add(ev.id);
          }
        }
      }
      if(cfg.dmBroadcastEnabled&&dmBatch.length){
        const customers=Object.values(store.data.customers||{});
        for(const group of makeChunks(dmBatch)){
          const jobs=[];
          for(const c of customers){
            if(c.blocked||c.blockedBot||c.notifications===false||!c.telegramChatId)continue;
            if(adminId&&c.telegramChatId===String(adminId))continue;
            const dmView=buildBulkAnnouncementView(group,{botUsername,lang:c.lang||'ar',includeMute:true});
            if(dmView){jobs.push({owner:c.id,chatId:c.telegramChatId,view:dmView});dmQueued++}
          }
          if(jobs.length){
            store.recordNotification('dm',group.length===1?group[0].kind:'bulk_update','Queued '+group.length+' item(s) to '+jobs.length+' user(s)',jobs.length);
            enqueueDmJobs(jobs);
            for(const ev of group)deliveredIds.add(ev.id);
          }
        }
      }
      for(const id of deliveredIds){productLastSent.delete(id);productLastSent.set(id,stamp)}
      pruneCooldowns(stamp);
      if(channelSent||dmQueued)store.save();
      return {channelSent,dmQueued};
    }finally{flushing=false}
  }

  async function dispatchEvents(events){
    if(!events.length)return {adminSent:0,channelSent:0,dmQueued:0,pendingPublic:0};
    const cfg=store.data.settings.watcher||{};
    const stamp=now();

    for(const ev of events){
      recentEvents.unshift({...ev,at:stamp});
      if(recentEvents.length>60)recentEvents.pop();
    }
    totalEvents+=events.length;

    // 1. Optional Store Log DMs (disabled by default — Catalog Update DMs removed; never mentions price rises)
    let adminSent=0;
    const adminId=typeof getAdminId==='function'?getAdminId():'';
    const logEvents=events.filter(e=>e.kind!=='price_increase');
    if(cfg.adminAlertsEnabled===true&&adminId&&logEvents.length){
      for(const ev of logEvents)pendingAdmin.push(ev);
      if(pendingAdmin.length>60)pendingAdmin.splice(0,pendingAdmin.length-60);
      const adminWaitMs=lastAdminAlertAt===0?0:Math.max(0,30000-(stamp-lastAdminAlertAt));
      if(adminWaitMs===0){
        const batch=pendingAdmin.splice(0,pendingAdmin.length);
        lastAdminAlertAt=stamp;
        const adminView=buildAdminAlertView(batch);
        const r=await sendView(adminId,adminView);
        if(r.ok){
          adminSent=1;
          store.recordNotification('admin','catalog_diff',batch.slice(0,3).map(e=>e.kind+':'+e.name).join(', '),batch.length);
        }
      }else if(!adminFlushTimer){
        adminFlushTimer=setTimeout(async()=>{
          adminFlushTimer=null;
          try{
            const aid=typeof getAdminId==='function'?getAdminId():'';
            if(!aid||!pendingAdmin.length)return;
            const batch=pendingAdmin.splice(0,pendingAdmin.length);
            lastAdminAlertAt=now();
            const r=await sendView(aid,buildAdminAlertView(batch));
            if(r.ok){
              store.recordNotification('admin','catalog_diff',batch.slice(0,3).map(e=>e.kind+':'+e.name).join(', '),batch.length);
              store.save();
            }
          }catch(err){warnOnce('admin_flush','Admin flush failed: '+(err?.message||'error'))}
        },adminWaitMs);
        if(adminFlushTimer.unref)adminFlushTimer.unref();
      }
    }

    // 2. One-shot Watchlist back-in-stock DMs (always active for users who tapped "Notify me")
    let dmQueued=0;
    const botUsername=typeof getBotUsername==='function'?getBotUsername():'';
    if(typeof store?.getWatchersForProduct==='function'){
      for(const ev of events){
        if(ev.kind!=='restock'||!ev.fromZero||!ev.publicEligible)continue;
        const watchers=store.getWatchersForProduct(ev.id);
        if(!watchers.length)continue;
        const jobs=[],owners=[];
        for(const c of watchers){
          const v=buildPublicAnnouncementView(ev,{botUsername,lang:c.lang||'ar',includeMute:false});
          if(v){jobs.push({owner:c.id,chatId:c.telegramChatId,view:v});owners.push(c.id);dmQueued++}
        }
        if(jobs.length){
          enqueueDmJobs(jobs);
          store.clearWatchItemForOwners(ev.id,owners);
          store.recordNotification('dm','watchlist_restock',ev.name+' ('+owners.length+')',owners.length);
        }
      }
    }

    // 3. Route events into separated zero-duplicate queues with anti-spam thresholds & cooldowns
    const prodCd=Number.isSafeInteger(cfg.productCooldownMs)?cfg.productCooldownMs:1800000;
    const annCd=Number.isSafeInteger(cfg.announceCooldownMs)?cfg.announceCooldownMs:300000;
    const stockProdCd=Number.isSafeInteger(cfg.stockProductCooldownMs)?cfg.stockProductCooldownMs:3600000;
    const stockAnnCd=Number.isSafeInteger(cfg.stockAnnounceCooldownMs)?cfg.stockAnnounceCooldownMs:600000;
    const soldMinPrev=Number.isSafeInteger(cfg.soldOutMinPrevStock)?cfg.soldOutMinPrevStock:5;
    const minDrop=Number.isSafeInteger(cfg.minDropPct)?cfg.minDropPct:5;
    const chMinDrop=Number.isSafeInteger(cfg.channelMinDropPct)?cfg.channelMinDropPct:15;
    const stockEv=cfg.stockEvents||{new_product:true,restock:true,sold_out:true,price_drop:false};
    const updEv=cfg.updatesEvents||{price_drop:true,sold_out:false};
    const chEv=cfg.channelEvents||{new_product:false,price_drop:true};

    for(const ev of events){
      const okStockCd=stockProdCd<=0||stamp-(stockProductLastSent.get(ev.id)||0)>=stockProdCd;
      const okGenCd=prodCd<=0||stamp-(productLastSent.get(ev.id)||0)>=prodCd;
      if(okStockCd){
        if(ev.kind==='new_product'&&ev.publicEligible&&stockEv.new_product)pendingStock.set(ev.id,ev);
        else if(ev.kind==='restock'&&ev.publicEligible&&stockEv.restock&&isBigRestock(ev,cfg))pendingStock.set(ev.id,ev);
        else if(ev.kind==='price_drop'&&ev.publicEligible&&stockEv.price_drop&&(ev.dropPct||0)>=minDrop)pendingStock.set(ev.id,ev);
        else if(ev.kind==='sold_out'&&ev.soldOutEligible&&stockEv.sold_out&&(ev.prevStock===null||ev.prevStock>=soldMinPrev))pendingStockSoldOut.set(ev.id,ev);
      }
      if(okGenCd){
        if(ev.kind==='price_drop'&&ev.publicEligible&&updEv.price_drop&&(ev.dropPct||0)>=minDrop)pendingUpdates.set(ev.id,ev);
        if(ev.kind==='sold_out'&&ev.soldOutEligible&&updEv.sold_out&&(ev.prevStock===null||ev.prevStock>=soldMinPrev))pendingUpdatesSoldOut.set(ev.id,ev);
        if(ev.kind==='new_product'&&ev.publicEligible&&chEv.new_product)pendingChannel.set(ev.id,ev);
        if(ev.kind==='price_drop'&&ev.publicEligible&&chEv.price_drop&&(ev.dropPct||0)>=chMinDrop)pendingChannel.set(ev.id,ev);
        if(ev.publicEligible&&['new_product','restock','price_drop'].includes(ev.kind)){
          if(ev.kind==='price_drop'&&(ev.dropPct||0)<minDrop)continue;
          const existing=pendingDm.get(ev.id);
          if(!existing||ev.kind==='price_drop')pendingDm.set(ev.id,ev);
        }
      }
    }

    let channelSent=0;
    if((pendingStock.size||pendingStockSoldOut.size)&&cfg.stockChannelBroadcastEnabled){
      const waitStock=stockAnnCd<=0?0:Math.max(0,stockAnnCd-(stamp-lastStockAnnounceAt));
      if(waitStock===0){
        const r=await flushStockQueue();
        channelSent+=r.channelSent||0;
      }else if(!stockFlushTimer){
        stockFlushTimer=setTimeout(()=>{flushStockQueue().catch(()=>{})},waitStock);
        if(stockFlushTimer.unref)stockFlushTimer.unref();
      }
    }
    const wantPublic=Boolean(
      ((pendingUpdates.size||pendingUpdatesSoldOut.size)&&cfg.updatesChatEnabled)||
      (pendingChannel.size&&cfg.channelBroadcastEnabled)||
      (pendingDm.size&&cfg.dmBroadcastEnabled)
    );
    if(wantPublic){
      const waitMs=annCd<=0?0:Math.max(0,annCd-(stamp-lastAnnounceAt));
      if(waitMs===0){
        const flushed=await flushPublicQueue();
        channelSent+=flushed.channelSent||0;
        dmQueued+=flushed.dmQueued||0;
      }else if(!flushTimer){
        flushTimer=setTimeout(()=>{flushPublicQueue().catch(()=>{})},waitMs);
        if(flushTimer.unref)flushTimer.unref();
      }
    }else if(adminSent){
      store.save();
    }
    return {adminSent,channelSent,dmQueued,pendingPublic:pendingStock.size+pendingStockSoldOut.size+pendingUpdates.size+pendingUpdatesSoldOut.size+pendingChannel.size};
  }

  async function tick(){
    if(inFlight)return {skipped:true};
    inFlight=true;
    const t0=now();
    try{
      const pollRes=typeof pollFn==='function'?await pollFn():{ok:true};
      if(pollRes?.rateLimited)backoffCount++;
      const groups=typeof getRawCatalog==='function'?getRawCatalog():(typeof getCatalog==='function'?getCatalog():[]);
      if(!pollRes?.allFailed&&groups.length){
        let mutated=false;
        const {nextMap,events}=diffCatalog({
          prevMap,
          nextGroups:groups,
          products:store.data.products,
          settings:store.data.settings,
          staleSources:typeof getStaleSources==='function'?getStaleSources():null,
          onAutoDrop:(listing,res,cur)=>{
            listing.lastPriceCents=listing.price;
            listing.price=res.newPrice;
            listing.lastPriceDropAt=now();
            listing.cost=cur.cost;
            listing.updatedAt=now();
            store.recordCostHistory(listing,cur.cost,cur.source);
            store.recordAudit('watcher','price.auto_drop',listing.id,listing.name+': '+fmtUsdt(res.oldPrice)+' -> '+fmtUsdt(res.newPrice)+' (-'+res.dropPct+'%, kept profit)');
            mutated=true;
          }
        });
        prevMap=nextMap;
        // Queue newly discovered unapproved offers into Pending Approval (hidden from /shop until approved)
        const queuedNew=[];
        for(const ev of events){
          if(ev.kind==='new_product'&&ev.needsApproval&&typeof store.upsertPendingProduct==='function'){
            const r=store.upsertPendingProduct({
              id:ev.id,name:ev.name,brand:ev.brand,source:ev.source,
              stock:ev.stock,inStock:ev.inStock,costCents:ev.cost,
              manual:ev.manual,rawDesc:ev.rawDesc
            });
            if(r?.created){queuedNew.push(r.item);mutated=true}
          }else if(ev.kind==='cost_drop'&&!ev.locked&&typeof store.upsertPendingPriceDrop==='function'){
            const r=store.upsertPendingPriceDrop({
              productId:ev.id,name:ev.name,oldCost:ev.oldCost,newCost:ev.newCost,
              oldPrice:ev.oldPrice,newPrice:ev.suggestedPrice,
              keptProfitCents:Number.isSafeInteger(ev.oldPrice)&&Number.isSafeInteger(ev.oldCost)?ev.oldPrice-ev.oldCost:null,
              dropPct:ev.dropPct,source:ev.source
            });
            if(r?.created){mutated=true;if(typeof onSuggestedDrop==='function')onSuggestedDrop(r.item)}
          }
        }
        if(queuedNew.length&&typeof onNewPending==='function'){
          try{await onNewPending(queuedNew)}catch{}
        }
        if(mutated)store.save();
        if(events.length)await dispatchEvents(events);
        lastPollAt=now();lastCycleMs=lastPollAt-t0;totalPolls++;
        return {ok:true,events};
      }
      lastPollAt=now();lastCycleMs=lastPollAt-t0;totalPolls++;
      return {ok:true,events:[]};
    }finally{
      inFlight=false;
    }
  }

  function scheduleNext(){
    if(!running)return;
    const ms=Math.max(2000,Math.min(60000,Number(store.data.settings.watcher?.pollIntervalMs)||3000));
    timer=setTimeout(async()=>{
      await tick().catch(()=>{});
      scheduleNext();
    },ms);
    if(timer.unref)timer.unref();
  }

  function start(){
    if(running)return;
    stopRequested=false;
    running=true;
    tick().then(()=>scheduleNext()).catch(()=>scheduleNext());
  }
  function stop(){
    running=false;
    stopRequested=true;
    if(timer){clearTimeout(timer);timer=null}
    if(flushTimer){clearTimeout(flushTimer);flushTimer=null}
    if(stockFlushTimer){clearTimeout(stockFlushTimer);stockFlushTimer=null}
    if(adminFlushTimer){clearTimeout(adminFlushTimer);adminFlushTimer=null}
    interruptDmSleep();
  }
  function status(){
    const cfg=store.data.settings.watcher||{};
    pruneCooldowns(now());
    return {
      running,
      primed:prevMap!==null,
      trackedOffers:prevMap?prevMap.size:0,
      pollIntervalMs:cfg.pollIntervalMs||3000,
      announceCooldownMs:cfg.announceCooldownMs??300000,
      productCooldownMs:cfg.productCooldownMs??1800000,
      stockAnnounceCooldownMs:cfg.stockAnnounceCooldownMs??600000,
      stockProductCooldownMs:cfg.stockProductCooldownMs??3600000,
      maxStockPostsPerHour:cfg.maxStockPostsPerHour??6,
      stockPostsLastHour:stockSentTimes.length,
      announceMode:cfg.announceMode==='separate'?'separate':'bulk',
      pendingAnnouncements:pendingStock.size+pendingStockSoldOut.size+pendingUpdates.size+pendingUpdatesSoldOut.size+pendingChannel.size,
      lastPollAt,
      lastAnnounceAt,
      lastCycleMs,
      totalPolls,
      totalEvents,
      backoffCount,
      dmQueueSize:dmQueue.length,
      publicChannelConfigured:Boolean(typeof getPublicChannelId==='function'&&getPublicChannelId()),
      stockChannelConfigured:Boolean(typeof getStockChannelId==='function'&&getStockChannelId()),
      updatesChatConfigured:Boolean(typeof getUpdatesChatId==='function'&&getUpdatesChatId()),
      recentEvents:recentEvents.slice(0,25)
    };
  }

  return {start,stop,tick,dispatchEvents,flushPublicQueue,flushStockQueue,sendView,enqueueDmJobs,status};
}

module.exports={
  maskRef,isBigRestock,diffCatalog,buildAdminAlertView,buildPublicAnnouncementView,buildBulkAnnouncementView,
  buildNewProductView,buildSoldOutView,buildOrderCompletedView,buildDepositSuccessfulView,buildCustomBroadcastView,createWatcher
};