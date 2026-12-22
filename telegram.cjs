'use strict';
// VEXO SUB Telegram Bot API transport & command parser.
// - Raw UTF-8 multipart/form-data builder preserves `\n` verbatim (zero FormData CRLF offset shifts).
// - Preserves structured error codes (403 -> 'blocked', 429 -> 'rate_limited' with retryAfter, 400 -> 'invalid').
// - Caches welcome banner `file_id` with automatic mtime invalidation.
const {randomUUID}=require('node:crypto');
const {sanitizeHeaderToken}=require('./shared.cjs');

function parseRetryAfterSeconds(val){
  const s=String(val??'').trim();
  if(/^\d+$/.test(s))return Math.max(1,Math.min(60,Number(s)));
  const n=Number(val);
  if(Number.isFinite(n)&&n>0)return Math.max(1,Math.min(60,Math.ceil(n)));
  return 5;
}

function buildMultipartPhoto(fields,fileField,filename,fileBuf,mime='image/jpeg'){
  const boundary='----VexoSub'+randomUUID().replaceAll('-','');
  const parts=[];
  for(const [k,v] of Object.entries(fields)){
    if(v===undefined||v===null)continue;
    parts.push(Buffer.from(
      '--'+boundary+'\r\nContent-Disposition: form-data; name="'+sanitizeHeaderToken(k)+'"\r\n\r\n'+String(v)+'\r\n',
      'utf8'
    ));
  }
  parts.push(Buffer.from(
    '--'+boundary+'\r\nContent-Disposition: form-data; name="'+sanitizeHeaderToken(fileField)+'"; filename="'+sanitizeHeaderToken(filename)+'"\r\nContent-Type: '+sanitizeHeaderToken(mime)+'\r\n\r\n',
    'utf8'
  ));
  parts.push(fileBuf);
  parts.push(Buffer.from('\r\n--'+boundary+'--\r\n','utf8'));
  return {body:Buffer.concat(parts),contentType:'multipart/form-data; boundary='+boundary};
}

function parseTelegramCommand(text,owner,{searchPending,verifyPending,redeemPending,withdrawPending,baridiPending}={}){
  const raw=String(text||'').trim();
  const pendingAt=searchPending?.get(owner)||0;
  const isWaiting=pendingAt>0&&Date.now()-pendingAt<300000;
  const vPend=verifyPending?.get(owner);
  const isVerifying=Boolean(vPend&&Date.now()-vPend.at<300000);
  const rPend=redeemPending?.get(owner)||0;
  const isRedeeming=rPend>0&&Date.now()-rPend<300000;
  const wPend=withdrawPending?.get(owner);
  const isWithdrawing=Boolean(wPend&&Date.now()-wPend.at<300000);
  const bPend=baridiPending?.get(owner)||0;
  const isBaridi=bPend>0&&Date.now()-bPend<300000;
  if(!raw)return 'home';
  const normalized=raw.replace(/^(\/[a-z0-9_]+)@[a-z0-9_]+/i,'$1');
  const directSearch=normalized.match(/^\/search\s+(.+)/i);
  if(directSearch)return 'query:'+directSearch[1].slice(0,80);
  const directLang=normalized.match(/^\/lang\s+(ar|en|fr)\b/i);
  if(directLang)return 'lang:'+directLang[1].toLowerCase();
  const deepItem=normalized.match(/^\/start\s+item_([a-z0-9_-]{1,64})\b/i);
  if(deepItem)return 'item:'+deepItem[1];
  const deepPlan=normalized.match(/^\/start\s+plan_([a-z0-9_-]{1,64})\b/i);
  if(deepPlan)return 'plan:'+deepPlan[1];
  const deepWatch=normalized.match(/^\/start\s+watch_([a-z0-9_-]{1,64})\b/i);
  if(deepWatch)return 'watchadd:'+deepWatch[1];
  if(/^\/start\s+alerts_on\b/i.test(normalized))return 'alerts:on';
  if(/^\/start\s+alerts\b/i.test(normalized))return 'settings';
  if(/^\/start\s+wallet\b/i.test(normalized))return 'wallet';
  if(/^\/start\s+shop\b/i.test(normalized))return 'shop';
  if(/^\/start\s+redeem\b/i.test(normalized))return 'redeem:start';
  if(/^\/start\s+withdraw\b/i.test(normalized))return 'withdraw';
  if(/^\/start\b/i.test(normalized))return 'home';
  const map={'/wallet':'wallet','/withdraw':'withdraw','/settings':'settings','/search':'search','/shop':'shop','/help':'guide','/profile':'profile','/orders':'orders','/redeem':'redeem:start','/support':'help','/paysupport':'help','/terms':'terms'};
  if(Object.hasOwn(map,normalized.toLowerCase()))return map[normalized.toLowerCase()];
  if(!normalized.startsWith('/')&&isWithdrawing){
    if(wPend.mode==='link')return 'linkSubmit:'+wPend.method+':'+raw.slice(0,120);
    if(wPend.mode==='once')return 'wdOnceDest:'+wPend.method+':'+raw.slice(0,120);
    if(wPend.dest)return 'wdOnceSubmit:'+wPend.method+':'+wPend.dest+':'+raw.slice(0,24);
    return 'wdSubmit:'+wPend.method+':'+raw.slice(0,24);
  }
  if(!normalized.startsWith('/')&&isBaridi)return 'baridiSubmit:'+raw.slice(0,120);
  if(!normalized.startsWith('/')&&isRedeeming)return 'redeemSubmit:'+raw.slice(0,40);
  if(!normalized.startsWith('/')&&isVerifying)return 'verifySubmit:'+vPend.method+':'+raw.slice(0,140);
  if(!normalized.startsWith('/')&&isWaiting)return 'query:'+raw.slice(0,80);
  return 'home';
}

function createTelegramError(method,data,logger=console){
  const code=data?.error_code;
  const desc=String(data?.description||'');
  const msg=code===403?'blocked':code===429?'rate_limited':code===400?'invalid':'telegram';
  const err=Error(msg);
  err.code=code;
  err.description=desc;
  if(code===429)err.retryAfter=parseRetryAfterSeconds(data?.parameters?.retry_after);
  if(logger?.error)logger.error('[tg]',method,code||'',desc.slice(0,120));
  return err;
}

function createTelegramClient({env,fs,bannerPath,fetchImpl=globalThis.fetch,logger=console}){
  let bannerFileId=null;
  let bannerMtimeMs=0;

  function resetBannerCache(){
    bannerFileId=null;
    bannerMtimeMs=0;
  }

  async function tg(method,payload){
    const r=await fetchImpl('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
      redirect:'error',signal:AbortSignal.timeout(35000)
    });
    const data=await r.json().catch(()=>null);
    if(!data||!data.ok){
      if(data?.description?.includes('message is not modified'))return;
      const err=createTelegramError(method,data||{error_code:r.status,description:'non_json_response'},logger);
      // Caller decides backoff/requeue for 429 instead of blocking inside tg().
      throw err;
    }
    return data.result;
  }

  async function tgPhoto(chatId,msg,kb){
    const stat=fs.statSync(bannerPath);
    if(stat.mtimeMs!==bannerMtimeMs){
      bannerFileId=null;
      bannerMtimeMs=stat.mtimeMs;
    }
    if(bannerFileId){
      try{
        return await tg('sendPhoto',{
          chat_id:chatId,photo:bannerFileId,
          caption:msg.text,caption_entities:msg.entities,reply_markup:kb
        });
      }catch(e){
        if(e.message==='invalid'&&/file|photo|wrong/i.test(e.description||''))bannerFileId=null;
        else throw e;
      }
    }
    const fileBuf=fs.readFileSync(bannerPath);
    const {body,contentType}=buildMultipartPhoto({
      chat_id:String(chatId),
      caption:msg.text,
      caption_entities:JSON.stringify(msg.entities||[]),
      reply_markup:kb?JSON.stringify(kb):undefined
    },'photo','welcome-banner.jpg',fileBuf,'image/jpeg');
    const r=await fetchImpl('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendPhoto',{
      method:'POST',headers:{'Content-Type':contentType},body,redirect:'error',signal:AbortSignal.timeout(35000)
    });
    const data=await r.json().catch(()=>null);
    if(!data||!data.ok){
      throw createTelegramError('sendPhoto',data||{error_code:r.status,description:'non_json_response'},logger);
    }
    const sizes=data.result?.photo;
    if(Array.isArray(sizes)&&sizes.length)bannerFileId=sizes[sizes.length-1].file_id;
    return data.result;
  }

  return {tg,tgPhoto,resetBannerCache,getBannerFileId:()=>bannerFileId};
}

module.exports={buildMultipartPhoto,parseTelegramCommand,createTelegramClient,parseRetryAfterSeconds};
