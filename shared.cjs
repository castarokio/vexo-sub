'use strict';
// Shared security, sanitization, key-validation and rate-limit helpers for VEXO SUB.
// Zero dependencies.

const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);

function isSafeKey(key){
  return typeof key==='string'&&key.length>0&&!FORBIDDEN_KEYS.has(key);
}

function safeOwn(obj,key){
  return Boolean(obj&&typeof obj==='object'&&isSafeKey(key)&&Object.hasOwn(obj,key));
}

function parseRetryAfterMs(headerVal,fallbackMs=60000,maxMs=300000){
  const minMs=1000;
  const s=String(headerVal??'').trim();
  if(!s)return Math.min(maxMs,Math.max(minMs,fallbackMs));
  if(/^\d+$/.test(s))return Math.min(maxMs,Math.max(minMs,Number(s)*1000));
  const at=Date.parse(s);
  if(Number.isFinite(at)){
    const delta=Math.ceil(at-Date.now());
    if(delta>0)return Math.min(maxMs,Math.max(minMs,delta));
  }
  return Math.min(maxMs,Math.max(minMs,fallbackMs));
}

const SUPPLIER_BLOCKLIST_RE=/\b(?:h[\s._-]*m[\s._-]*k(?:[\s._-]*(?:store|digital))?|(?:store[\s._-]*bat|vente[\s._-]*bot)(?:\.sarl)?|(?:api\.)?assm(?:[\s._-]*official)?(?:\.store)?|gani[\s._-]*bot|ai[\s._-]*busters|(?:bot\.)?digit[\s._-]*spot(?:bot)?(?:\.com)?|zzgram\.com|(?:api\.)?toolverio(?:bot)?(?:\.com)?|qxr(?:[\s._-]*(?:store|bot|api))?|tiger[\s._-]*(?:store|bot|global|api|support)(?:global[\s._-]*bot)?|bot-production-36e9d811\.up\.railway\.app)\b/ig;
const BARE_DOMAIN_RE=/\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|ai|app|dev|site|store|sarl|digital|online|xyz|sbs|top|live|pro|me|ru|ph|link|gg|tv|shop|biz|info|vip|cc|ly|tk|uk|fr|cn|in|dz|su|club|to|ws|click|icu)\b(?:[/?#]\S*)?/gi;
const EMOJI_RE=/[0-9#*]\ufe0f?\u20e3|[\p{Extended_Pictographic}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3]/gu;

function stripSupplierNoise(val){
  return String(val??'').normalize('NFKC')
    .replace(/(?:https?:\/\/|www\.|t\.me\/|@)\S+/gi,'')
    .replace(BARE_DOMAIN_RE,'')
    .replace(SUPPLIER_BLOCKLIST_RE,'')
    .replace(EMOJI_RE,'');
}

function cleanTitle(value,maxLen=90){
  return stripSupplierNoise(value).replace(/\s+/g,' ').trim().slice(0,maxLen);
}

function cleanMultiline(value,maxLen=500){
  return String(value??'').split(/\r?\n/)
    .map(line=>stripSupplierNoise(line).replace(/\s+/g,' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0,maxLen);
}

function sanitizeHeaderToken(value){
  return String(value??'').replace(/[\r\n"\0]/g,'').trim();
}

const SYNTHETIC_OWNERS=new Set(['sample','browser','dbg']);
function isRealCustomerId(id){
  return isSafeKey(id)&&!SYNTHETIC_OWNERS.has(id);
}

function createRateLimiter({max=6,windowMs=60000,maxKeys=1000}={}){
  const buckets=new Map();
  return {
    allow(key,now=Date.now()){
      const k=String(key||'');
      if(!k)return false;
      const arr=(buckets.get(k)||[]).filter(t=>now-t<windowMs);
      if(arr.length>=max){buckets.set(k,arr);return false}
      arr.push(now);
      buckets.delete(k);
      buckets.set(k,arr);
      while(buckets.size>maxKeys){
        const oldest=buckets.keys().next().value;
        if(oldest===undefined)break;
        buckets.delete(oldest);
      }
      return true;
    },
    size(){return buckets.size}
  };
}

module.exports={
  FORBIDDEN_KEYS,isSafeKey,safeOwn,parseRetryAfterMs,
  SUPPLIER_BLOCKLIST_RE,BARE_DOMAIN_RE,EMOJI_RE,
  stripSupplierNoise,cleanTitle,cleanMultiline,sanitizeHeaderToken,
  SYNTHETIC_OWNERS,isRealCustomerId,createRateLimiter
};
