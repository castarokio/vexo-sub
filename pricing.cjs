'use strict';
// VEXO SUB Custom Tiered USDT Pricing Engine.
// Deterministic integer-cent calculation, configurable rounding, per-product price lock,
// and strict separation between retail price DROPS (eligible for announcements) and cost INCREASES (Admin-only).

const MAX_PRICE_CENTS=1000000; // $10,000.00 USDT

const DEFAULT_TIERS=[
  {maxCostCents:25,mode:'max_of_both',percent:50,fixedProfitCents:10,minProfitCents:8},
  {maxCostCents:150,mode:'max_of_both',percent:35,fixedProfitCents:35,minProfitCents:35},
  {maxCostCents:500,mode:'max_of_both',percent:30,fixedProfitCents:60,minProfitCents:60},
  {maxCostCents:1500,mode:'max_of_both',percent:20,fixedProfitCents:150,minProfitCents:150},
  {maxCostCents:null,mode:'max_of_both',percent:15,fixedProfitCents:250,minProfitCents:250}
];

function sanitizeTiers(raw){
  if(!Array.isArray(raw)||!raw.length)return DEFAULT_TIERS.map(t=>({...t}));
  const cleaned=[];
  for(const item of raw.slice(0,12)){
    if(!item||typeof item!=='object')continue;
    const maxCostCents=item.maxCostCents===null||item.maxCostCents===''||item.maxCostCents===undefined
      ?null
      :(Number.isSafeInteger(item.maxCostCents)&&item.maxCostCents>=1&&item.maxCostCents<=MAX_PRICE_CENTS?item.maxCostCents:null);
    const mode=['fixed','percent','max_of_both'].includes(item.mode)?item.mode:'max_of_both';
    const percent=Number.isSafeInteger(item.percent)&&item.percent>=0&&item.percent<=500?item.percent:25;
    const fixedProfitCents=Number.isSafeInteger(item.fixedProfitCents)&&item.fixedProfitCents>=0&&item.fixedProfitCents<=100000?item.fixedProfitCents:0;
    const minProfitCents=Number.isSafeInteger(item.minProfitCents)&&item.minProfitCents>=0&&item.minProfitCents<=100000?item.minProfitCents:0;
    cleaned.push({maxCostCents,mode,percent,fixedProfitCents,minProfitCents});
  }
  if(!cleaned.length)return DEFAULT_TIERS.map(t=>({...t}));
  cleaned.sort((a,b)=>(a.maxCostCents??Infinity)-(b.maxCostCents??Infinity));
  // Keep at most one catch-all tier (maxCostCents === null) at the end
  const capped=cleaned.filter(t=>t.maxCostCents!==null);
  const catchAll=cleaned.find(t=>t.maxCostCents===null);
  if(catchAll)capped.push(catchAll);
  else{
    const last=capped.pop();
    if(last)capped.push({...last,maxCostCents:null});
  }
  return capped;
}

function roundRetail(rawCents,costCents,step=5){
  const minSafe=costCents+1;
  let val=Math.max(minSafe,Math.ceil(rawCents));
  if(step===99){
    // Charm pricing: snap up to nearest .49 or .99 (for prices >= $1.00; otherwise nearest $0.05)
    if(val>=100){
      const whole=Math.floor(val/100);
      const rem=val%100;
      if(rem<=49)val=whole*100+49;
      else val=whole*100+99;
    }else{
      val=Math.ceil(val/5)*5;
    }
  }else if([1,5,10,25].includes(step)&&step>1){
    val=Math.ceil(val/step)*step;
  }
  return Math.min(MAX_PRICE_CENTS,Math.max(minSafe,val));
}

function pickTier(costCents,tiers){
  const list=sanitizeTiers(tiers);
  return list.find(t=>t.maxCostCents===null||costCents<=t.maxCostCents)||list[list.length-1];
}

function calculateRetailCents(costCents,{tiers=DEFAULT_TIERS,roundStepCents=5}={}){
  if(!Number.isSafeInteger(costCents)||costCents<=0)return null;
  const tier=pickTier(costCents,tiers);
  let target;
  if(tier.mode==='fixed'){
    target=costCents+Math.max(tier.fixedProfitCents,tier.minProfitCents);
  }else if(tier.mode==='percent'){
    const pctProfit=Math.ceil((costCents*tier.percent)/100);
    target=costCents+Math.max(pctProfit,tier.minProfitCents);
  }else{
    const pctProfit=Math.ceil((costCents*tier.percent)/100);
    target=costCents+Math.max(pctProfit,tier.fixedProfitCents,tier.minProfitCents);
  }
  return roundRetail(target,costCents,roundStepCents);
}

// Evaluates how a live supplier cost change affects an existing published routed product.
// - Never auto-raises retail price (safety rule: cost increases pause checkout & alert Admin only).
// - When supplier cost drops:
//   * 'keep_profit' (default): preserves exact dollar profit (newPrice = newCost + (oldPrice - oldCost))
//     so retail drops by the exact same dollar amount as cost!
//   * 'tier_formula': recalculates retail using configured pricing tiers.
// - Respects product.priceLocked and settings.priceDropApproval ('auto' default vs 'queue').
function evaluatePriceChange({product,newCostCents,settings}){
  if(!product||!Number.isSafeInteger(newCostCents)||newCostCents<=0)return {action:'unchanged'};
  const oldCost=Number.isSafeInteger(product.cost)?product.cost:null;
  const oldPrice=Number.isSafeInteger(product.price)?product.price:null;
  if(oldCost!==null&&newCostCents>oldCost){
    return {
      action:'increase',
      oldCost,newCost:newCostCents,
      oldPrice,newPrice:oldPrice,
      aboveCeiling:true
    };
  }
  const dropMode=settings?.priceDropMode==='tier_formula'?'tier_formula':'keep_profit';
  if(oldCost!==null&&oldPrice!==null&&newCostCents<oldCost&&dropMode==='keep_profit'){
    const keptProfit=Math.max(1,oldPrice-oldCost);
    const newRetail=Math.min(MAX_PRICE_CENTS,Math.max(newCostCents+1,newCostCents+keptProfit));
    if(newRetail<oldPrice){
      const dropCents=oldPrice-newRetail;
      const dropPct=Math.round((dropCents/oldPrice)*100);
      if(product.priceLocked){
        return {action:'locked',oldCost,newCost:newCostCents,oldPrice,newPrice:newRetail,keptProfitCents:keptProfit,dropPct};
      }
      if(settings?.priceDropApproval==='queue'||settings?.autoApplyPriceDrops===false){
        return {action:'suggest_drop',oldCost,newCost:newCostCents,oldPrice,newPrice:newRetail,keptProfitCents:keptProfit,dropPct};
      }
      return {action:'drop',oldCost,newCost:newCostCents,oldPrice,newPrice:newRetail,keptProfitCents:keptProfit,dropPct};
    }
    return {action:'unchanged',oldCost,newCost:newCostCents,oldPrice,newPrice:oldPrice};
  }
  const newRetail=calculateRetailCents(newCostCents,{
    tiers:settings?.pricingTiers||DEFAULT_TIERS,
    roundStepCents:settings?.roundStepCents??5
  });
  if(oldPrice&&newRetail&&newRetail<oldPrice&&(oldCost===null||newCostCents<oldCost)){
    const dropCents=oldPrice-newRetail;
    const dropPct=Math.round((dropCents/oldPrice)*100);
    if(product.priceLocked){
      return {action:'locked',oldCost,newCost:newCostCents,oldPrice,newPrice:newRetail,dropPct};
    }
    const minDropRaw=settings?.watcher?.minDropPct;
    const minDropPct=Number.isSafeInteger(minDropRaw)&&minDropRaw>=1&&minDropRaw<=90?minDropRaw:5;
    if(settings?.priceDropApproval==='auto'||(settings?.priceDropApproval!=='queue'&&settings?.autoApplyPriceDrops!==false&&dropPct>=minDropPct)){
      return {action:'drop',oldCost,newCost:newCostCents,oldPrice,newPrice:newRetail,dropPct};
    }
    return {action:'suggest_drop',oldCost,newCost:newCostCents,oldPrice,newPrice:newRetail,dropPct};
  }
  return {action:'unchanged',oldCost,newCost:newCostCents,oldPrice,newPrice:oldPrice};
}

module.exports={DEFAULT_TIERS,sanitizeTiers,pickTier,calculateRetailCents,evaluatePriceChange,roundRetail};
