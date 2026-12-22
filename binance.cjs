'use strict';
// Read-only Binance verification client for Takila Store USDT top-ups.
// Strictly GET-only: /api/v3/time, /sapi/v1/account/apiRestrictions,
// /sapi/v1/pay/transactions, and /sapi/v1/capital/deposit/hisrec.
// Never signs trades, transfers, or withdrawals; never logs or returns credentials.
const {createHmac}=require('node:crypto');
const {parseRetryAfterMs}=require('./shared.cjs');

const ALLOWED_PATHS=new Set([
  '/api/v3/time',
  '/sapi/v1/account/apiRestrictions',
  '/sapi/v1/pay/transactions',
  '/sapi/v1/capital/deposit/hisrec'
]);

const NETWORK_MAP={
  usdt_trc20:{code:'TRX',label:'USDT (TRC20)',envKey:'BINANCE_USDT_TRC20',caseSensitive:true},
  usdt_bep20:{code:'BSC',label:'USDT (BEP20)',envKey:'BINANCE_USDT_BEP20',caseSensitive:false},
  usdt_aptos:{code:'APT',label:'USDT (Aptos)',envKey:'BINANCE_USDT_APTOS',caseSensitive:false}
};

const MIN_TOPUP_CENTS=10; // $0.10 USDT minimum
const DEFAULT_LOOKBACK_MS=7*86400000; // 7 days

function parsePositiveUsdtCents(val){
  const s=String(val??'').trim();
  if(!/^\d{1,8}(?:\.\d{1,8})?$/.test(s))return null;
  const [w,f='']=s.split('.');
  const cents=Number(w)*100+Number(f.padEnd(2,'0').slice(0,2));
  return Number.isSafeInteger(cents)&&cents>0?cents:null;
}

function normalizeHexTx(txId){
  return String(txId??'').trim().replace(/^0x/i,'').toLowerCase();
}

function validatePayRef(ref){
  const s=String(ref??'').trim();
  return /^[a-z0-9_-]{6,64}$/i.test(s)?s:null;
}

function validateChainTx(txId){
  const s=String(txId??'').trim();
  return /^(?:0x)?[a-f0-9]{32,128}$/i.test(s)?s:null;
}

function maskAddress(addr){
  const s=String(addr??'').trim();
  if(s.length<=12)return s;
  return s.slice(0,6)+'…'+s.slice(-6);
}

function createBinanceClient(env=process.env,fetchImpl=globalThis.fetch){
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
    const raw=String(env.BINANCE_BASE_URL||'https://api.binance.com').trim().replace(/\/+$/,'');
    if(!/^https:\/\/[a-z0-9.-]+$/i.test(raw))return 'https://api.binance.com';
    return raw;
  }

  function hasCredentials(){
    return Boolean(env.BINANCE_API_KEY&&env.BINANCE_API_SECRET);
  }

  function receivingConfig(){
    const payId=String(env.BINANCE_PAY_ID||'').trim();
    const trc20=String(env.BINANCE_USDT_TRC20||'').trim();
    const bep20=String(env.BINANCE_USDT_BEP20||'').trim();
    const aptos=String(env.BINANCE_USDT_APTOS||'').trim();
    return {
      payId:/^\d{6,16}$/.test(payId)?payId:'',
      usdt_trc20:/^T[1-9A-HJ-NP-Za-km-z]{25,40}$/.test(trc20)?trc20:'',
      usdt_bep20:/^0x[a-fA-F0-9]{40}$/.test(bep20)?bep20:'',
      usdt_aptos:/^0x[a-fA-F0-9]{64}$/.test(aptos)?aptos:''
    };
  }

  async function syncClock(){
    const r=await fetchImpl(baseUrl()+'/api/v3/time',{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('Could not reach Binance time endpoint');
    const data=await r.json();
    if(!Number.isFinite(data?.serverTime)||data.serverTime<=0)throw Error('Invalid server time');
    state.clockOffsetMs=Math.round(data.serverTime-Date.now());
    state.clockSyncedAt=Date.now();
    return state.clockOffsetMs;
  }

  async function signedGet(path,params={},retried=false){
    if(!ALLOWED_PATHS.has(path)||path==='/api/v3/time')throw Error('Endpoint not allowed');
    if(!hasCredentials())throw Error('Binance API key not configured');
    if(Date.now()<state.until)throw Error('Rate limited');
    if(!state.clockSyncedAt||Date.now()-state.clockSyncedAt>600000){
      await syncClock();
    }
    const qs=new URLSearchParams({
      ...params,
      timestamp:String(Date.now()+state.clockOffsetMs),
      recvWindow:'10000'
    }).toString();
    const sig=createHmac('sha256',env.BINANCE_API_SECRET).update(qs).digest('hex');
    const r=await fetchImpl(baseUrl()+path+'?'+qs+'&signature='+sig,{
      method:'GET',
      headers:{'X-MBX-APIKEY':env.BINANCE_API_KEY},
      redirect:'error',
      signal:AbortSignal.timeout(10000)
    });
    if(r.status===429||r.status===418){
      state.until=Date.now()+parseRetryAfterMs(r.headers.get('retry-after'),60000,300000);
      throw Error('Rate limited');
    }
    const body=await r.json().catch(()=>null);
    if(body?.code===-1003){
      state.until=Date.now()+parseRetryAfterMs(r.headers.get('retry-after'),60000,300000);
      throw Error('Rate limited');
    }
    if(r.status===400&&body?.code===-1021&&!retried){
      await syncClock();
      return signedGet(path,params,true);
    }
    if(!r.ok||!body)throw Error('Binance request failed');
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
      const info=await signedGet('/sapi/v1/account/apiRestrictions');
      const canRead=info.enableReading===true;
      const unsafe=Boolean(
        info.enableSpotAndMarginTrading||info.enableWithdrawals||
        info.enableInternalTransfer||info.enableFutures||info.enableMargin||
        info.enableVanillaOptions||info.permitsUniversalTransfer||
        info.enablePortfolioMarginTrading||info.enableFixApiTrade
      );
      state.readOnlyVerified=canRead&&!unsafe;
      state.unsafePermissions=unsafe;
      state.lastCheckAt=Date.now();
      state.latencyMs=Date.now()-t0;
      state.lastError='';
      state.status=unsafe?'Warning: disable trading/withdrawals on key':(canRead?'Read-only verified':'Reading permission disabled');
    }catch(e){
      state.readOnlyVerified=false;
      state.lastCheckAt=Date.now();
      state.latencyMs=Date.now()-t0;
      state.lastError=e.message==='Rate limited'?'Rate limited':'Connection failed';
      state.status=state.lastError;
    }
    return status();
  }

  async function listRecentPay(limit=50,startTime=Date.now()-DEFAULT_LOOKBACK_MS){
    const raw=await signedGet('/sapi/v1/pay/transactions',{
      limit:String(Math.min(100,Math.max(1,limit))),
      startTime:String(Math.max(0,Math.floor(startTime)))
    });
    const list=Array.isArray(raw?.data)?raw.data:(Array.isArray(raw)?raw:[]);
    return list.filter(tx=>tx&&tx.currency==='USDT'&&!String(tx.amount||'').trim().startsWith('-')&&(!tx.orderType||!/refund|withdraw|convert|rebate/i.test(String(tx.orderType)))).map(tx=>{
      const amountCents=parsePositiveUsdtCents(tx.amount);
      const txTimeRaw=Number(tx.transactionTime);
      return {
        orderId:typeof tx.orderId==='string'?tx.orderId:'',
        transactionId:typeof tx.transactionId==='string'?tx.transactionId:'',
        orderType:typeof tx.orderType==='string'?tx.orderType:'',
        currency:'USDT',
        amountCents,
        txTime:Number.isFinite(txTimeRaw)&&txTimeRaw>0?txTimeRaw:0
      };
    }).filter(tx=>tx.amountCents&&tx.amountCents>=MIN_TOPUP_CENTS&&(tx.transactionId||tx.orderId));
  }

  async function listRecentDeposits(limit=50,startTime=Date.now()-DEFAULT_LOOKBACK_MS){
    const raw=await signedGet('/sapi/v1/capital/deposit/hisrec',{
      coin:'USDT',
      limit:String(Math.min(100,Math.max(1,limit))),
      startTime:String(Math.max(0,Math.floor(startTime)))
    });
    const list=Array.isArray(raw)?raw:[];
    return list.filter(tx=>tx&&tx.coin==='USDT').map(tx=>{
      const cRaw=Number(tx.completeTime),iRaw=Number(tx.insertTime);
      return {
        id:typeof tx.id==='string'?tx.id:String(tx.id||''),
        coin:'USDT',
        network:String(tx.network||'').toUpperCase(),
        status:Number(tx.status),
        amountCents:parsePositiveUsdtCents(tx.amount),
        address:typeof tx.address==='string'?tx.address.trim():'',
        txId:typeof tx.txId==='string'?tx.txId.trim():'',
        txTime:Number.isFinite(cRaw)&&cRaw>0?cRaw:(Number.isFinite(iRaw)&&iRaw>0?iRaw:0)
      };
    }).filter(tx=>tx.amountCents&&tx.amountCents>=MIN_TOPUP_CENTS&&tx.txId);
  }

  async function verifyPayTransfer(ref,{minTimeMs=Date.now()-DEFAULT_LOOKBACK_MS}={}){
    const cleanRef=validatePayRef(ref);
    if(!cleanRef)return {ok:false,reason:'invalid_ref'};
    const list=await listRecentPay(100,minTimeMs);
    const hit=list.find(tx=>(tx.orderId&&tx.orderId===cleanRef)||(tx.transactionId&&tx.transactionId===cleanRef));
    if(!hit)return {ok:false,reason:'not_found'};
    if(!hit.txTime||hit.txTime<minTimeMs)return {ok:false,reason:hit.txTime?'too_old':'missing_timestamp'};
    const claimKeys=[];
    if(hit.transactionId)claimKeys.push('pay:tx:'+hit.transactionId);
    if(hit.orderId)claimKeys.push('pay:order:'+hit.orderId);
    return {
      ok:true,
      method:'binance_pay',
      network:'PAY',
      amountCents:hit.amountCents,
      refId:hit.orderId||hit.transactionId,
      binanceTxId:hit.transactionId||hit.orderId,
      txTime:hit.txTime,
      claimKeys
    };
  }

  async function verifyChainDeposit(txHash,method,{minTimeMs=Date.now()-DEFAULT_LOOKBACK_MS}={}){
    const cleanTx=validateChainTx(txHash);
    if(!cleanTx)return {ok:false,reason:'invalid_ref'};
    if(!method||typeof method!=='string'||!Object.hasOwn(NETWORK_MAP,method))return {ok:false,reason:'invalid_network'};
    const netMeta=NETWORK_MAP[method];
    const cfg=receivingConfig();
    if(!cfg[method])return {ok:false,reason:'method_not_configured'};
    const list=await listRecentDeposits(100,minTimeMs);
    const normInput=normalizeHexTx(cleanTx);
    const matchesAll=list.filter(tx=>normalizeHexTx(tx.txId)===normInput);
    if(!matchesAll.length)return {ok:false,reason:'not_found'};
    const hit=matchesAll.find(tx=>tx.network===netMeta.code&&tx.status===1)
      ||matchesAll.find(tx=>tx.network===netMeta.code)
      ||matchesAll[0];
    if(hit.network!==netMeta.code)return {ok:false,reason:'wrong_network',actualNetwork:hit.network};
    const expected=cfg[method];
    const matches=netMeta.caseSensitive?hit.address===expected:hit.address.toLowerCase()===expected.toLowerCase();
    if(!matches)return {ok:false,reason:'wrong_address'};
    if(hit.status===0)return {ok:false,pending:true,reason:'confirming'};
    if(hit.status!==1)return {ok:false,reason:'not_confirmed'};
    if(!hit.txTime||hit.txTime<minTimeMs)return {ok:false,reason:hit.txTime?'too_old':'missing_timestamp'};
    const resolvedMethod=method;
    const claimKeys=['chain:tx:'+normalizeHexTx(hit.txId)];
    if(hit.id)claimKeys.push('chain:id:'+hit.id);
    return {
      ok:true,
      method:resolvedMethod,
      network:hit.network,
      amountCents:hit.amountCents,
      refId:hit.txId,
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
      receiving:{
        payId:cfg.payId,
        usdt_trc20:cfg.usdt_trc20?maskAddress(cfg.usdt_trc20):'',
        usdt_bep20:cfg.usdt_bep20?maskAddress(cfg.usdt_bep20):'',
        usdt_aptos:cfg.usdt_aptos?maskAddress(cfg.usdt_aptos):''
      },
      methodsReady:{
        binance_pay:hasCredentials()&&Boolean(cfg.payId),
        usdt_trc20:hasCredentials()&&Boolean(cfg.usdt_trc20),
        usdt_bep20:hasCredentials()&&Boolean(cfg.usdt_bep20),
        usdt_aptos:hasCredentials()&&Boolean(cfg.usdt_aptos)
      }
    };
  }

  return {
    state,hasCredentials,receivingConfig,syncClock,checkHealth,
    listRecentPay,listRecentDeposits,verifyPayTransfer,verifyChainDeposit,status
  };
}

module.exports={
  createBinanceClient,parsePositiveUsdtCents,validatePayRef,validateChainTx,
  normalizeHexTx,maskAddress,NETWORK_MAP,MIN_TOPUP_CENTS
};
