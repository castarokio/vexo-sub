'use strict';
// Strictly GET-only Bybit V5 verification client for internal USDT transfers (off-chain UID transfers).
// Allowed paths: /v5/market/time, /v5/user/query-api, /v5/asset/deposit/query-internal-record.
// Never signs trades, transfers, or withdrawals; never logs or returns credentials or sender PII.
const {createHmac}=require('node:crypto');
const {parseRetryAfterMs}=require('./shared.cjs');

const ALLOWED_PATHS=new Set([
  '/v5/market/time',
  '/v5/user/query-api',
  '/v5/asset/deposit/query-internal-record'
]);
const MIN_TOPUP_CENTS=10; // $0.10 USDT minimum
const DEFAULT_LOOKBACK_MS=7*86400000; // 7 days

function parsePositiveUsdtCents(val){
  const s=String(val??'').trim();
  if(!/^\d{1,8}(?:\.\d{1,8})?$/.test(s))return null;
  const [w,f='']=s.split('.');
  const cents=Number(w)*100+Number(f.padEnd(2,'0').slice(0,2));
  return Number.isSafeInteger(cents)&&cents>0?cents:null;
}

function validateInternalRef(ref){
  const s=String(ref??'').trim();
  return /^[a-z0-9_:-]{6,96}$/i.test(s)?s:null;
}

function createBybitClient(env=process.env,fetchImpl=globalThis.fetch){
  const state={
    status:'Not configured',
    readOnlyVerified:false,
    unsafePermissions:false,
    clockOffsetMs:0,
    clockSyncedAt:0,
    until:0,
    lastCheckAt:0,
    latencyMs:0,
    lastError:''
  };

  function baseUrl(){
    const raw=String(env.BYBIT_BASE_URL||'https://api.bybit.com').trim().replace(/\/+$/,'');
    if(!/^https:\/\/[a-z0-9.-]+$/i.test(raw))return 'https://api.bybit.com';
    return raw;
  }

  function hasCredentials(){
    return Boolean(env.BYBIT_API_KEY&&env.BYBIT_API_SECRET);
  }

  function receivingConfig(){
    const uid=String(env.BYBIT_UID||'').trim();
    return {
      uid:/^\d{5,16}$/.test(uid)?uid:''
    };
  }

  async function syncClock(){
    const r=await fetchImpl(baseUrl()+'/v5/market/time',{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('Could not reach Bybit time endpoint');
    const data=await r.json().catch(()=>null);
    const serverMs=Number(data?.time||(data?.result?.timeSecond?Number(data.result.timeSecond)*1000:0));
    if(!Number.isFinite(serverMs)||serverMs<=0)throw Error('Invalid server time');
    state.clockOffsetMs=Math.round(serverMs-Date.now());
    state.clockSyncedAt=Date.now();
    return state.clockOffsetMs;
  }

  async function signedGet(path,params={},retried=false){
    if(!ALLOWED_PATHS.has(path)||path==='/v5/market/time')throw Error('Endpoint not allowed');
    if(!hasCredentials())throw Error('Bybit API key not configured');
    if(Date.now()<state.until)throw Error('Rate limited');
    if(!state.clockSyncedAt||Date.now()-state.clockSyncedAt>600000){
      await syncClock();
    }
    const qs=new URLSearchParams(params).toString();
    const ts=String(Date.now()+state.clockOffsetMs);
    const recv='10000';
    const sig=createHmac('sha256',env.BYBIT_API_SECRET).update(ts+env.BYBIT_API_KEY+recv+qs).digest('hex');
    const r=await fetchImpl(baseUrl()+path+(qs?'?'+qs:''),{
      method:'GET',
      headers:{
        'X-BAPI-API-KEY':env.BYBIT_API_KEY,
        'X-BAPI-SIGN':sig,
        'X-BAPI-TIMESTAMP':ts,
        'X-BAPI-RECV-WINDOW':recv
      },
      redirect:'error',
      signal:AbortSignal.timeout(10000)
    });
    if(r.status===429||r.status===418){
      state.until=Date.now()+parseRetryAfterMs(r.headers.get('retry-after'),60000,300000);
      throw Error('Rate limited');
    }
    const body=await r.json().catch(()=>null);
    if(body?.retCode===10002&&!retried){
      await syncClock();
      return signedGet(path,params,true);
    }
    if(body?.retCode===10006){
      state.until=Date.now()+parseRetryAfterMs(r.headers.get('retry-after'),30000,300000);
      throw Error('Rate limited');
    }
    if(!r.ok||!body||body.retCode!==0)throw Error('Bybit request failed');
    return body;
  }

  async function checkHealth(){
    if(!hasCredentials()){
      state.status='Not configured';
      state.readOnlyVerified=false;
      state.unsafePermissions=false;
      return status();
    }
    const t0=Date.now();
    try{
      const info=await signedGet('/v5/user/query-api');
      const r=info.result||{};
      const isReadOnly=Number(r.readOnly)===1;
      state.readOnlyVerified=isReadOnly;
      state.unsafePermissions=!isReadOnly;
      state.lastCheckAt=Date.now();
      state.latencyMs=Date.now()-t0;
      state.lastError='';
      state.status=isReadOnly?'Read-only verified':'Warning: switch API key to Read-Only';
    }catch(e){
      state.readOnlyVerified=false;
      state.lastCheckAt=Date.now();
      state.latencyMs=Date.now()-t0;
      state.lastError=e.message==='Rate limited'?'Rate limited':'Connection failed';
      state.status=state.lastError;
    }
    return status();
  }

  async function listRecentInternal(limit=50,startTime=Date.now()-DEFAULT_LOOKBACK_MS){
    const raw=await signedGet('/v5/asset/deposit/query-internal-record',{
      coin:'USDT',
      limit:String(Math.min(50,Math.max(1,limit))),
      startTime:String(Math.max(0,Math.floor(startTime)))
    });
    const rows=Array.isArray(raw?.result?.rows)?raw.result.rows:[];
    return rows.filter(tx=>tx&&String(tx.coin||'').toUpperCase()==='USDT').map(tx=>{
      const tRaw=Number(tx.createdTime);
      return {
        id:typeof tx.id==='string'?tx.id:String(tx.id||''),
        txId:typeof tx.txID==='string'?tx.txID.trim():'',
        coin:'USDT',
        status:Number(tx.status), // 1=Processing, 2=Success, 3=Failed
        amountCents:parsePositiveUsdtCents(tx.amount),
        txTime:Number.isFinite(tRaw)&&tRaw>0?tRaw:0
      };
    }).filter(tx=>tx.amountCents&&tx.amountCents>=MIN_TOPUP_CENTS&&(tx.txId||tx.id));
  }

  async function verifyInternalTransfer(ref,{minTimeMs=Date.now()-DEFAULT_LOOKBACK_MS}={}){
    const cleanRef=validateInternalRef(ref);
    if(!cleanRef)return {ok:false,reason:'invalid_ref'};
    if(!receivingConfig().uid)return {ok:false,reason:'method_not_configured'};
    const list=await listRecentInternal(50,minTimeMs);
    const matches=list.filter(tx=>(tx.txId&&tx.txId===cleanRef)||(tx.id&&tx.id===cleanRef));
    if(!matches.length)return {ok:false,reason:'not_found'};
    const hit=matches.find(tx=>tx.status===2)||matches.find(tx=>tx.status===1)||matches[0];
    if(hit.status===1)return {ok:false,pending:true,reason:'confirming'};
    if(hit.status!==2)return {ok:false,reason:'not_confirmed'};
    if(!hit.txTime||hit.txTime<minTimeMs)return {ok:false,reason:hit.txTime?'too_old':'missing_timestamp'};
    const claimKeys=[];
    if(hit.txId)claimKeys.push('bybit:tx:'+hit.txId);
    if(hit.id)claimKeys.push('bybit:id:'+hit.id);
    return {
      ok:true,
      method:'bybit',
      network:'BYBIT',
      amountCents:hit.amountCents,
      refId:hit.txId||hit.id,
      binanceTxId:hit.id||hit.txId,
      txTime:hit.txTime,
      claimKeys
    };
  }

  function status(){
    const cfg=receivingConfig();
    return {
      configured:hasCredentials(),
      status:state.status,
      readOnlyVerified:state.readOnlyVerified,
      unsafePermissions:state.unsafePermissions,
      clockOffsetMs:state.clockOffsetMs,
      lastCheckAt:state.lastCheckAt,
      latencyMs:state.latencyMs,
      until:state.until,
      uid:cfg.uid,
      methodsReady:{
        bybit:hasCredentials()&&Boolean(cfg.uid)
      }
    };
  }

  return {
    state,hasCredentials,receivingConfig,syncClock,checkHealth,
    listRecentInternal,verifyInternalTransfer,status
  };
}

module.exports={createBybitClient,parsePositiveUsdtCents,validateInternalRef,MIN_TOPUP_CENTS};
