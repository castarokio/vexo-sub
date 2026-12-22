'use strict';
const {createHash}=require('node:crypto');
const {brandFor}=require('./brands.cjs');
const {stripSupplierNoise}=require('./shared.cjs');
function clean(value){
  return stripSupplierNoise(value).replace(/\s+/g,' ').trim().slice(0,90);
}
function canonical(value){
  return clean(value).toLowerCase().replace(/[\u2013\u2014(),•]/g,' ').replace(/\s+-\s+/g,' ')
    .replace(/\b(\d+)\s*(?:years?|yrs?|y)\b/g,(_,n)=>12*Number(n)+'m')
    .replace(/\b(\d+)\s*(?:months?|mo|m)\b/g,'$1m')
    .replace(/\b(\d+)\s*(?:days?|d)\b/g,'$1d')
    .replace(/\bfull warranty\b/g,'fw').replace(/\b(\d+)d warranty\b/g,'$1dw')
    .replace(/\s+/g,' ').trim();
}
function cents(price){
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(String(price)))return null;
  const n=Math.round(Number(price)*100);
  return n>0?n:null;
}
function identity(p){
  const deliveryKey=p.delivery==='manual'?'manual:'+(p.delivery_hours??''):p.delivery==='stock'?'instant':p.delivery;
  const term=[canonical(p.name),p.warranty_days??null,p.input_required===true,deliveryKey];
  if(p.input_required||p.warranty_days==null||!term[3])term.push(p.source,p.id);
  return 'p'+createHash('sha256').update(JSON.stringify(term)).digest('hex').slice(0,18);
}
function groupOffers(offers){
  const groups=new Map();
  for(const offer of offers){
    const name=clean(offer.name);
    if(!name||offer.sandbox||offer.api_test)continue;
    const id=identity(offer);
    if(!groups.has(id))groups.set(id,{id,name,brand:brandFor({...offer,name})?.key||'more',
      warranty:offer.warranty_days,manual:offer.delivery==='manual',wait:!!offer.may_wait,
      input:!!offer.input_required,spec:offer.spec||null,offers:[]});
    const g=groups.get(id);
    if(!g.spec&&offer.spec)g.spec=offer.spec;
    g.offers.push(offer);
  }
  for(const g of groups.values()){
    g.offers.sort((a,b)=>(a.cost??Infinity)-(b.cost??Infinity)||String(a.id).localeCompare(String(b.id)));
    g.bestFunded=g.offers.find(x=>Number.isSafeInteger(x.cost)&&x.cost>0&&x.in_stock===true&&x.funded!==false);
    g.bestInStock=g.offers.find(x=>Number.isSafeInteger(x.cost)&&x.cost>0&&x.in_stock===true);
    g.best=g.bestFunded||g.bestInStock;
    g.lowBalance=Boolean(!g.bestFunded&&g.bestInStock);
    g.inStock=Boolean(g.bestInStock);
    g.wait=!!g.best?.may_wait;
  }
  return [...groups.values()];
}
function quoteCost(q,id){
  return q?.product_id===id&&q.quantity===1&&q.delivery_type==='stock'&&Number.isInteger(q.stock)&&q.stock>=1&&
    cents(q.unit_price)===cents(q.total)?cents(q.total):null;
}
module.exports={groupOffers,quoteCost,clean,cents,identity};
