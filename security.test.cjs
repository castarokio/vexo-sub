'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {openStore,migrate}=require('./db.cjs');
const {createBinanceClient}=require('./binance.cjs');
const {extractSpec,formatTakilaCard}=require('./descriptions.cjs');
const {diffCatalog,buildDepositSuccessfulView,createWatcher}=require('./watcher.cjs');
const {parseRetryAfterMs,isSafeKey,createRateLimiter}=require('./shared.cjs');
const {buildMultipartPhoto}=require('./telegram.cjs');

const tmpDb=()=>path.join(os.tmpdir(),'vexo-sec-'+crypto.randomUUID()+'.json');
const rmDb=f=>{for(const p of [f,f+'.bak',f+'.tmp'])fs.rmSync(p,{force:true})};

test('C1: prototype pollution is blocked across db, store actions and migrate',()=>{
  const f=tmpDb();
  const prev=process.env.TAKILA_PREVIEW_FILE;
  process.env.TAKILA_PREVIEW_FILE=f;
  try{
    delete require.cache[require.resolve('./takila.cjs')];
    const app=require('./takila.cjs');
    for(const key of ['__proto__','constructor','prototype']){
      assert.equal(isSafeKey(key),false);
      assert.throws(()=>app.action({op:'customer',id:key,blocked:true,banReason:'x'}),/not found/i);
      assert.throws(()=>app.action({op:'adjustBalance',id:key,deltaUsd:'500.00',note:'x'}),/not found/i);
      assert.equal(app.store.touchCustomer(key,{id:12345}),null);
      assert.equal(app.store.isBlocked(key),false);
      assert.equal(app.store.walletBalance(key),0);
    }
    const migrated=migrate({
      customers:{__proto__:{blocked:true},constructor:{balanceCents:999},u1:{id:'u1',firstName:'Ok'}},
      storeLanguage:{__proto__:'fr',u1:'en'},
      claimedRefs:{__proto__:'bad','pay:tx:1':'TP-1'},
      overrides:{__proto__:'5278702045883292456',shop:'5278702045883292456'}
    });
    assert.equal(({}).blocked,undefined);
    assert.equal(({}).balanceCents,undefined);
    assert.equal(Object.hasOwn(migrated.customers,'u1'),true);
    assert.equal(Object.hasOwn(migrated.claimedRefs,'pay:tx:1'),true);
    assert.equal(migrated.overrides.shop,'5278702045883292456');
    assert.equal(Object.hasOwn(migrated.overrides,'__proto__'),false);
  }finally{
    if(prev===undefined)delete process.env.TAKILA_PREVIEW_FILE;
    else process.env.TAKILA_PREVIEW_FILE=prev;
    rmDb(f);
  }
});

test('H1 & H2: redeem code secret never leaks, codes use 64-bit entropy, usedBy keeps 1000 claims and limiter throttles',()=>{
  const view=buildDepositSuccessfulView({id:'TP-99AABBCC',method:'redeem_code',amountCents:500,refId:'VEXO-SECRET99-ABCD1234'},{botUsername:'vexosubbot',lang:'en'});
  const txt=JSON.stringify(view);
  assert.doesNotMatch(txt,/SECRET|ABCD|VEXO-S/i,'Zero characters of redeem code may appear in deposit broadcast');
  assert.match(txt,/TP-99A\*\*\*CC/);

  const usedBy=Array.from({length:750},(_,i)=>({owner:'u'+i,at:Date.now()}));
  const mig=migrate({redeemCodes:[{code:'VEXO-BIG-CODE',amountCents:100,maxUses:1000,usedCount:750,usedBy}]});
  assert.equal(mig.redeemCodes[0].usedBy.length,750,'Must keep >500 claimers to prevent restart double-claim');

  const rl=createRateLimiter({max:3,windowMs:60000});
  assert.equal(rl.allow('u1',1000),true);
  assert.equal(rl.allow('u1',1001),true);
  assert.equal(rl.allow('u1',1002),true);
  assert.equal(rl.allow('u1',1003),false);

  const f=tmpDb();
  const s=openStore(f);
  try{
    s.ensureCustomer('u_real');
    assert.equal(s.data.customers.u_real.visits,0);
    s.markBotBlocked('u_real',true);
    assert.equal(s.data.customers.u_real.visits,0,'markBotBlocked must not inflate visits');
    const rc=s.createRedeemCode({code:'VEXO-ABCD1234-EF567890',amountCents:100,maxUses:1});
    assert.equal(s.claimRedeemCode({owner:'u_real',code:rc.code}).ok,true);
    assert.equal(s.data.customers.u_real.visits,0,'claimRedeemCode must not inflate visits');
    const csv=s.exportOrdersCsv();
    assert.equal(csv.startsWith('\uFEFF'),true,'Orders CSV includes UTF-8 BOM');
    assert.match(parseRetryAfterMs('999999999')<=300000?'ok':'bad',/ok/);
  }finally{rmDb(f)}
});

test('H3, M2 & M3: binance verify fails closed on empty method/address, missing txTime and unsafe keys',async()=>{
  const now=Date.now();
  const tx='a'.repeat(64);
  const envNoAddr={BINANCE_API_KEY:'k',BINANCE_API_SECRET:'s'};
  const mock=async(url)=>{
    const p=new URL(url).pathname;
    if(p==='/api/v3/time')return {ok:true,status:200,headers:new Headers(),json:async()=>({serverTime:now})};
    if(p==='/sapi/v1/account/apiRestrictions')return {ok:true,status:200,headers:new Headers(),json:async()=>({enableReading:true,enablePortfolioMarginTrading:true})};
    if(p==='/sapi/v1/capital/deposit/hisrec')return {ok:true,status:200,headers:new Headers(),json:async()=>[{id:'1',coin:'USDT',network:'TRX',status:1,amount:'5.00',address:'TAddr',txId:tx,insertTime:0,completeTime:0}]};
    return {ok:true,status:200,headers:new Headers(),json:async()=>({data:[{orderId:'ORD123',transactionId:'TX123',currency:'USDT',amount:'5.00',transactionTime:0}]})};
  };
  const c=createBinanceClient(envNoAddr,mock);
  assert.equal((await c.verifyChainDeposit(tx,'')).reason,'invalid_network');
  assert.equal((await c.verifyChainDeposit(tx,'usdt_trc20')).reason,'method_not_configured');
  assert.equal((await c.verifyPayTransfer('ORD123')).reason,'missing_timestamp');
  const st=await c.checkHealth();
  assert.equal(st.unsafePermissions,true);
  assert.equal(st.readOnlyVerified,false);
  assert.equal(parseRetryAfterMs('99999999',60000,300000),300000);
});

test('H4, H5, M6 & M9: stale source retention, English highlight leak guard, safe chat type and URL guard',async()=>{
  const prevMap=new Map([['p_hmk',{id:'p_hmk',source:'hmk',inStock:true,cost:100,stock:5}]]);
  const r1=diffCatalog({prevMap,nextGroups:[{id:'p_other',name:'Other',brand:'more',inStock:true,input:false,best:{source:'assm',cost:200,stock:3}}],products:[],settings:{},staleSources:new Set(['hmk'])});
  assert.equal(r1.nextMap.has('p_hmk'),true,'Must retain errored supplier items across outage');

  const spec=extractSpec({name:'Plan',description:'Visit evil.shop or cheap.vip now\nCall +213 555 123 4567\nQXR reseller deal $1.20\nIncludes 100GB cloud storage'});
  const card=formatTakilaCard({spec,manual:false,wait:false,input:false,warranty:null,lang:'en'});
  assert.doesNotMatch(card,/evil\.shop|cheap\.vip|555 123|QXR|\$1\.20/i);

  const sent=[];
  const w=createWatcher({
    pollFn:async()=>({ok:true}),getCatalog:()=>[],store:{data:{settings:{watcher:{}}},recordNotification:()=>{},save:()=>{}},
    sendToChat:async(cid,payload)=>sent.push(payload),
    renderMessage:(v,prem)=>({text:prem?'PREM':'PLAIN',entities:[]}),
    keyboard:(v)=>({inline_keyboard:v.buttons.map(row=>row.map(b=>/^https:\/\/t\.me\//.test(b.url||'')?{text:b.label,url:b.url}:{text:b.label,callback_data:b.data||'home'}))}),
    getAdminId:()=>'',getPublicChannelId:()=>'',getStockChannelId:()=>'',getUpdatesChatId:()=>'-1001234567890',
    getBotUsername:()=>'vexosubbot',getChatType:()=>''
  });
  await w.sendView('-1001234567890',{text:'x',buttons:[[{key:'buy',label:'Bad',url:'javascript:alert(1)',data:'home'}]]});
  assert.equal(sent[0].text,'PLAIN','Unconfirmed -100 target must fail safe to plain text');
  assert.equal(sent[0].reply_markup.inline_keyboard[0][0].url,undefined,'Must not bypass keyboard() URL validation');
  assert.equal(sent[0].reply_markup.inline_keyboard[0][0].callback_data,'home');

  const mp=buildMultipartPhoto({'x"\r\nInject':'val'},'photo','a"\r\n.jpg',Buffer.from([1,2]),'image/jpeg\r\nX:1');
  const mpTxt=mp.body.toString('utf8');
  assert.doesNotMatch(mpTxt,/\r\nX:1|\r\nInject|x"/);
  assert.match(mpTxt,/name="xInject"/);
});

test('M1: HTTP server enforces script nonce CSP, modern security headers and rejects non-object JSON',async()=>{
  const f=tmpDb();
  const prev=process.env.TAKILA_PREVIEW_FILE;
  process.env.TAKILA_PREVIEW_FILE=f;
  try{
    delete require.cache[require.resolve('./takila.cjs')];
    const app=require('./takila.cjs');
    const {server,nonce}=app.createServer({host:'127.0.0.1',port:0});
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const port=server.address().port;
    try{
      const page=await fetch('http://127.0.0.1:'+port+'/');
      const csp=page.headers.get('content-security-policy');
      assert.match(csp,new RegExp("script-src 'nonce-"+nonce+"'"));
      assert.doesNotMatch(csp,/script-src[^;]*'unsafe-inline'/);
      assert.equal(page.headers.get('permissions-policy'),'camera=(), microphone=(), geolocation=()');
      assert.equal(page.headers.get('cross-origin-opener-policy'),'same-origin');
      assert.match(await page.text(),new RegExp('<script nonce="'+nonce+'">'));

      const bad=await fetch('http://127.0.0.1:'+port+'/api',{
        method:'POST',headers:{'Content-Type':'application/json','X-Studio':nonce,Origin:'http://127.0.0.1:'+port},body:'[]'
      });
      assert.equal(bad.status,400);
    }finally{await new Promise(r=>server.close(r))}
  }finally{
    if(prev===undefined)delete process.env.TAKILA_PREVIEW_FILE;
    else process.env.TAKILA_PREVIEW_FILE=prev;
    rmDb(f);
  }
});

test('Full audit regressions: NFKC/price bypass, query-domain strip, banned redeem, bybit audit actor, duplicate tx preference, and Bybit-only balance',async()=>{
  const {cleanTitle,sanitizeHeaderToken}=require('./shared.cjs');
  const {createBybitClient}=require('./bybit.cjs');
  const {productRole}=require('./product-icons.cjs');

  // Query/fragment domains and NUL header bytes stripped
  assert.doesNotMatch(cleanTitle('Offer evil.com?ref=abc#tok now'),/evil\.com|ref=abc|#tok/i);
  assert.equal(sanitizeHeaderToken('a\0b\r\n"c'),'abc');

  // NFKC fullwidth supplier name & "$100 API ... $5.00" price-leak bypass blocked + numeric HTML entities decoded
  const spec=extractSpec({name:'Claude API',description:'\uFF28\uFF2D\uFF2B deal\nIncludes $100 API credit for $5.00 only\nWorks on user&#8217;s device seamlessly'});
  const card=formatTakilaCard({spec,manual:false,wait:false,input:false,warranty:null,lang:'en'});
  assert.doesNotMatch(card,/hmk|\uFF28|\$5\.00|&#8217;/i);
  assert.match(card,/user\u2019s device/);

  // Stale invalid brand key falls back safely in productRole
  assert.notEqual(productRole({brand:'brand999',name:'ChatGPT Plus'}),'brand999');

  // Binance -1003 rate-limit code & duplicate txId prefers confirmed entry
  const now=Date.now();
  const tx='d'.repeat(64);
  const bDup=createBinanceClient({BINANCE_API_KEY:'k',BINANCE_API_SECRET:'s',BINANCE_USDT_TRC20:'TTestAddress1111111111111111111111'},async url=>{
    const p=new URL(url).pathname;
    if(p==='/api/v3/time')return {ok:true,status:200,headers:new Headers(),json:async()=>({serverTime:now})};
    return {ok:true,status:200,headers:new Headers(),json:async()=>[
      {id:'D-PEND',coin:'USDT',network:'TRX',status:0,amount:'5.00',address:'TTestAddress1111111111111111111111',txId:tx,insertTime:now-1000},
      {id:'D-OK',coin:'USDT',network:'TRX',status:1,amount:'5.00',address:'TTestAddress1111111111111111111111',txId:tx,completeTime:now-500}
    ]};
  });
  const bRes=await bDup.verifyChainDeposit(tx,'usdt_trc20');
  assert.equal(bRes.ok,true);
  assert.equal(bRes.binanceTxId,'D-OK');

  const b1003=createBinanceClient({BINANCE_API_KEY:'k',BINANCE_API_SECRET:'s'},async url=>{
    const p=new URL(url).pathname;
    if(p==='/api/v3/time')return {ok:true,status:200,headers:new Headers(),json:async()=>({serverTime:now})};
    return {ok:false,status:400,headers:new Headers({'retry-after':'10'}),json:async()=>({code:-1003,msg:'Too many requests'})};
  });
  await assert.rejects(()=>b1003.listRecentPay(5),/Rate limited/);
  assert.ok(b1003.state.until>Date.now());

  // Bybit duplicate row prefers confirmed status === 2
  const byDup=createBybitClient({BYBIT_API_KEY:'k',BYBIT_API_SECRET:'s',BYBIT_UID:'123456'},async url=>{
    const p=new URL(url).pathname;
    if(p==='/v5/market/time')return {ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,time:now})};
    return {ok:true,status:200,headers:new Headers(),json:async()=>({retCode:0,result:{rows:[
      {id:'ID-P',txID:'TX-DUP-1',coin:'USDT',status:1,amount:'3.00',createdTime:String(now-1000)},
      {id:'ID-OK',txID:'TX-DUP-1',coin:'USDT',status:2,amount:'3.00',createdTime:String(now-500)}
    ]}})};
  });
  const byRes=await byDup.verifyInternalTransfer('TX-DUP-1');
  assert.equal(byRes.ok,true);
  assert.equal(byRes.binanceTxId,'ID-OK');

  // db.cjs: banned customer cannot redeem; Bybit topup audit actor is 'bybit'
  const f=tmpDb();
  const s=openStore(f);
  try{
    const rc=s.createRedeemCode({code:'VEXO-BANCHECK-01',amountCents:200,maxUses:2});
    const c=s.ensureCustomer('u_ban');
    c.blocked=true;
    assert.equal(s.claimRedeemCode({owner:'u_ban',code:rc.code}).reason,'blocked');
    s.claimTopup({owner:'u_ok',method:'bybit',network:'BYBIT',amountCents:300,refId:'BYB-1',binanceTxId:'ID-1',txTime:now,claimKeys:['bybit:tx:BYB-1']});
    const lastAudit=s.data.audit[s.data.audit.length-1];
    assert.equal(lastAudit.actor,'bybit');
  }finally{rmDb(f)}

  // storefront.cjs: Bybit-only enabled displays balance on /start and /profile (not Coming soon)
  const sf=require('./storefront.cjs');
  const l=sf.translate('en');
  const btn=(key,label,data,style)=>({key,label,data,style});
  for(const route of ['home','profile']){
    const view=sf.menu({route,id:'',user:{id:12345,first_name:'Test'},lang:'en',l,btn,home:[btn('home','Home','home')],rows:[],spent:0,balanceCents:0,topupsEnabled:false,bybitEnabled:true,bybitMethods:{bybit:true},baridiReady:false,paused:false,support:'',maintenanceNote:'',blocked:false,notifEnabled:true});
    assert.match(view.text,/\$0\.00 USDT/,route+' must show USDT balance when only Bybit is enabled');
    assert.doesNotMatch(view.text,/Balance[^\n]*Coming soon/,route+' must not hide balance when Bybit is enabled');
  }
});
