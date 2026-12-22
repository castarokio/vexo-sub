'use strict';
// VEXO SUB Catalog Intelligence Engine:
// - Clean brand-first normalization (strips raw supplier jargon like NW/FW/UPI/CDK/typos)
// - One folder per visible brand, including brands with a single product.
const {brands,brandByKey,brandFor,unSmallCaps}=require('./brands.cjs');
const {clean}=require('./routing.cjs');

// Strip supplier internal shorthand, payment rails and cryptic tags from customer-facing titles
const JARGON_PATTERNS=[
  /\((?:nw|fw|w\d{1,3}[dhm]|\d{1,3}[dm]w|upi|vcc|pix|gopay|apple\s*pay|no\s*card|fast|slow|middle)\)/gi,
  /\b(?:nw|fw|w\d{1,3}[dhm]|\d{1,3}[dm]w)\b/gi,
  /\s*[·•|-]\s*(?:otp\s*mail|email\s*:\s*pass|ip\s*mix|on\s*mail)\b/gi,
  /\(\s*(?:email\s*:\s*pass|old)\s*\)/gi
];

const TYPO_FIXES=[
  [/\bdoulingo\b/gi,'Duolingo'],
  [/\bmuse\s+ai\b/gi,'Muse AI'],
  [/\bcapcut\b/gi,'CapCut'],
  [/\beleven\s+labs\b/gi,'ElevenLabs'],
  [/\bclaude\s+api\b/gi,'Claude API'],
  [/\bcodex\s+api\b/gi,'Codex API'],
  [/\bapi\s+claude\b/gi,'Claude API'],
  [/\bapi\s+codex\b/gi,'Codex API'],
  [/\bcrunchyroll\b/gi,'Crunchyroll'],
  [/\bchatgpt\b/gi,'ChatGPT'],
  [/\byoutube\b/gi,'YouTube'],
  [/\blinkedin\b/gi,'LinkedIn'],
  [/\bposthog\b/gi,'PostHog'],
  [/\bn8n\b/gi,'n8n'],
  [/\bilovepdf\b/gi,'iLovePDF'],
  [/\bpdf2go\b/gi,'PDF2GO'],
  [/\bms\s+office\b/gi,'Microsoft Office'],
  [/\bhotmail\s*\/\s*outlook\b|\boutlook\s*\/\s*hotmail\b/gi,'Outlook / Hotmail']
];

function smartCase(str){
  // Convert ALL CAPS titles like "CAPCUT PRO 1600 CREDITS" or "LINKEDIN CAREER 3M" cleanly
  const letters=str.replace(/[^a-zA-Z]/g,'');
  if(letters.length>=6&&letters===letters.toUpperCase()){
    return str.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase())
      .replace(/\b(pro|api|cdk|vpn|uhd|4k|edu|ai|sms|pdf|365)\b/gi,m=>m.toUpperCase());
  }
  return str;
}

function normalizeProductTitle(rawName,spec,lang='en'){
  let s=clean(unSmallCaps(rawName||''));
  if(!s)return '';
  s=smartCase(s);
  for(const re of JARGON_PATTERNS)s=s.replace(re,'');
  for(const [re,rep] of TYPO_FIXES)s=s.replace(re,rep);
  // Normalize compact duration tokens like "1M", "3m", "12M", "1Y", "3Y", "7D" into readable labels
  // Guard "M" when it represents Million (e.g. "10M Token", "50M Credits", "100M API")
  s=s
    .replace(/\b(\d{1,3})\s*(day|month|year)s?\b/gi,(_,n,u)=>Number(n)===1?'1 '+u[0].toUpperCase()+u.slice(1).toLowerCase():n+' '+u[0].toUpperCase()+u.slice(1).toLowerCase()+'s')
    .replace(/\b(\d{1,2})\s*y\b/gi,(_,n)=>Number(n)===1?'1 Year':n+' Years')
    .replace(/\b(\d{1,2})\s*m\b(?!\s*(?:tokens?|credits?|requests?|chars?|views?|followers?|subs?|users?|api|msg|messages?|context|words?|calls?)\b)/gi,(match,n)=>{
      if(Number(n)>36)return match;
      return Number(n)===1?'1 Month':n+' Months';
    })
    .replace(/\b(\d{1,4})\s*m\s*(tokens?|credits?)\b/gi,(_,n,k)=>n+'M '+k[0].toUpperCase()+k.slice(1).toLowerCase())
    .replace(/\b(\d{1,3})\s*d\b/gi,(_,n)=>Number(n)===1?'1 Day':n+' Days')
    .replace(/\b(\d{1,2})\s+(year|month|day)(s?)\b/gi,(_,n,u)=>Number(n)===1?'1 '+u[0].toUpperCase()+u.slice(1).toLowerCase():n+' '+u[0].toUpperCase()+u.slice(1).toLowerCase()+'s')
    .replace(/\b(\d{1,2})\s*[–-]\s*(\d{1,2})\s*m\b(?!\s*(?:tokens?|credits?)\b)/gi,'$1–$2 Months')
    .replace(/\bemails?\s+outlook\s*\/\s*hotmail\b/i,'Outlook / Hotmail Account')
    .replace(/\bzoom\s*-\s*zoom\b/i,'Zoom')
    .replace(/\s*:::\s*/g,' · ')
    .replace(/\s*--\s*/g,' · ')
    .replace(/\s*[·•]\s*[·•]\s*/g,' · ')
    .replace(/\s+-\s+/g,' · ')
    .replace(/\(\s*\)/g,'')
    .replace(/^[\s·•\-–—|]+|[\s·•\-–—|]+$/g,'')
    .replace(/\s{2,}/g,' ')
    .trim();

  // Keep clean English brand/tier names crisp while adding Arabic/French warranty/duration clarity when helpful
  if(lang==='ar'){
    s=s
      .replace(/\b1 Year\b/g,'سنة واحدة').replace(/\b(\d+) Years\b/g,'$1 سنوات')
      .replace(/\b1 Month\b/g,'شهر واحد').replace(/\b2 Months\b/g,'شهران').replace(/\b(\d+) Months\b/g,'$1 أشهر')
      .replace(/\b1 Day\b/g,'يوم واحد').replace(/\b(\d+) Days\b/g,'$1 أيام')
      .replace(/\bReady Account\b/gi,'حساب جاهز')
      .replace(/\bAccount\b/gi,'حساب')
      .replace(/\bCoupon\b/gi,'قسيمة')
      .replace(/\bLink\b/gi,'رابط تفعيل')
      .replace(/\bIndividual\b/gi,'فردي')
      .replace(/\bFamily\b/gi,'عائلي');
  }else if(lang==='fr'){
    s=s
      .replace(/\b1 Year\b/g,'1 an').replace(/\b(\d+) Years\b/g,'$1 ans')
      .replace(/\b(\d+) Months?\b/g,'$1 mois')
      .replace(/\b1 Day\b/g,'1 jour').replace(/\b(\d+) Days\b/g,'$1 jours')
      .replace(/\bReady Account\b/gi,'Compte prêt')
      .replace(/\bIndividual\b/gi,'Individuel')
      .replace(/\bFamily\b/gi,'Famille');
  }

  // Append short warranty hint for full-warranty variants without duplicating English + localized labels
  if(spec?.warranty?.kind==='full'){
    const tag=lang==='ar'?'ضمان كامل':lang==='fr'?'Garantie complète':'Full Warranty';
    if(lang!=='en'){
      s=s.replace(/\s*[·•|-]?\s*\bfull\s+warranty\b/gi,'').replace(/[\s·•\-–—|]+$/,'').trim();
    }
    if(!s.toLowerCase().includes(tag.toLowerCase())&&s.length+tag.length+3<=62)s+=' · '+tag;
  }
  return s.slice(0,72);
}

// Use the same key for the directory, product list and back navigation.
function shopBrand(item){
  if(brandByKey.has(item.brand))return item.brand;
  return brandFor({name:item.name,category:item.category})?.key||'more';
}
function partitionShop(items,{hideOutOfStock=false,inStockOf=x=>Boolean(x.inStock&&!x.input)}={}){
  const visible=hideOutOfStock?items.filter(inStockOf):items;
  const groups=new Map();
  for(const item of visible){
    const key=shopBrand(item);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  const folders=[...brands,{key:'more'}].filter(b=>groups.has(b.key))
    .map(({key,name})=>({key,name,items:groups.get(key)}));
  return {visible,folders,availTotal:items.filter(inStockOf).length,catalogTotal:items.length};
}

function trimTitle(str,maxLen=48){
  const s=String(str||'').trim();
  if(s.length<=maxLen)return s;
  const cut=s.slice(0,maxLen);
  const lastSpace=cut.lastIndexOf(' ');
  const trimmed=lastSpace>=Math.floor(maxLen*0.55)?cut.slice(0,lastSpace):cut;
  return trimmed.replace(/[\s·•\-–—,|]+$/,'').trim();
}

module.exports={normalizeProductTitle,shopBrand,partitionShop,smartCase,trimTitle};
