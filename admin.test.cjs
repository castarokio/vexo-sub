'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const file=path.join(os.tmpdir(),'takila-admin-'+crypto.randomUUID()+'.json');
process.env.TAKILA_PREVIEW_FILE=file;
const app=require('./takila.cjs');

let server,baseUrl,nonce;
test.before(async()=>{
  const created=app.createServer({host:'127.0.0.1',port:0});
  server=created.server;nonce=created.nonce;
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  baseUrl='http://127.0.0.1:'+server.address().port;
});
test.after(async()=>{
  if(server)await new Promise(r=>server.close(r));
  for(const p of [file,file+'.bak',file+'.tmp'])fs.rmSync(p,{force:true});
});

async function api(body,headers={}){
  const r=await fetch(baseUrl+'/api',{
    method:'POST',
    headers:{'Content-Type':'application/json','X-Studio':nonce,Origin:baseUrl,...headers},
    body:typeof body==='string'?body:JSON.stringify(body)
  });
  return {status:r.status,json:await r.json().catch(()=>null),headers:r.headers};
}

test('HTTP server enforces security headers, nonce, origin, host and path safety',async()=>{
  const home=await fetch(baseUrl+'/');
  assert.equal(home.status,200);
  assert.equal(home.headers.get('x-frame-options'),'DENY');
  assert.equal(home.headers.get('x-content-type-options'),'nosniff');
  assert.equal(home.headers.get('referrer-policy'),'no-referrer');
  assert.match(home.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  const html=await home.text();
  assert.ok(html.includes(nonce));
  assert.doesNotMatch(html,/__NONCE__/);
  assert.match(html,/<html lang="ar" dir="rtl">/);

  // A dashboard tab left open through a restart cannot mutate any wallet.
  const ledgerSize=app.db.topups.length;
  for(const deltaUsd of ['+1.25','-1.25']){
    const rejected=await api({op:'adjustBalance',id:'browser',deltaUsd,notify:true},{'X-Studio':'expired'});
    assert.equal(rejected.status,403);
    assert.equal(app.db.topups.length,ledgerSize);
  }
  // Wrong nonce / missing origin rejected with 403
  assert.equal((await api({op:'summary'},{'X-Studio':'wrong'})).status,403);
  assert.equal((await api({op:'summary'},{Origin:'https://evil.example'})).status,403);

  // Oversized body rejected cleanly with 400
  const big=await api({op:'orderNote',id:'S100',note:'x'.repeat(70000)});
  assert.equal(big.status,400);
  assert.match(big.json.error,/large/i);

  // Path traversal on /emoji/ rejected
  const trav=await fetch(baseUrl+'/emoji/..%2Ftakila.cjs');
  assert.equal(trav.status,403);
});

test('Studio API handles full product CRUD, settings, customers, orders, emoji reset and exports',async()=>{
  // Summary & initial state
  const s0=await api({op:'summary'});
  assert.equal(s0.status,200);
  assert.equal(s0.json.dbStats.version,10);
  assert.equal(s0.json.dbStats.currency,'USDT');
  assert.ok(Array.isArray(s0.json.statsSeries)&&s0.json.statsSeries.length===30);
  assert.ok(s0.json.analytics&&typeof s0.json.analytics.totalUsers==='number');
  assert.ok(Array.isArray(s0.json.chatTargets)&&s0.json.chatTargets.length===3);
  assert.ok(s0.json.supplierStats&&s0.json.supplierStats.hmk);
  assert.ok(Array.isArray(s0.json.brands)&&s0.json.brands.length===92);
  assert.ok(Array.isArray(s0.json.settings.pricingTiers)&&s0.json.settings.pricingTiers.length===5);
  assert.ok(s0.json.watcher&&typeof s0.json.watcher.running==='boolean');

  // Create custom branded listing in USDT (strips Unicode emoji & supplier names!)
  const create=await api({op:'createProduct',name:'🔥 Takila Pro Pack HMK Store',desc:'Fast preview access',descAr:'وصف عربي نظيف',priceUsd:'2.40',brand:'brand0',delayed:false});
  assert.equal(create.status,200);
  const s1=await api({op:'summary'});
  const created=s1.json.products.find(p=>p.name==='Takila Pro Pack');
  assert.ok(created,'custom listing created and sanitized');
  assert.equal(created.brand,'brand0');
  assert.equal(created.price,240);

  // Appears in customer /shop under ChatGPT (brand0) in USDT
  const brandScreen=await api({op:'screen',cmd:'brand:brand0'});
  assert.equal(brandScreen.status,200);
  assert.ok(brandScreen.json.buttons.flat().some(b=>b.label.includes('Takila Pro Pack')&&b.label.includes('$2.40 USDT')&&b.style==='success'));
  assert.doesNotMatch(brandScreen.json.fallbackText,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);

  // Update product custom name, per-language description, featured, private note (must NOT leak to customers!)
  const upd=await api({op:'updateProduct',id:created.id,customName:'Takila VIP',customDescAr:'وصف مخصص بالعربية',customDescEn:'Clean description',featured:true,notes:'SECRET_ADMIN_NOTE_XYZ'});
  assert.equal(upd.status,200);
  const itemView=await api({op:'screen',cmd:'item:'+created.id});
  assert.match(itemView.json.text,/Takila VIP/);
  assert.match(itemView.json.text,/وصف مخصص بالعربية/);
  assert.match(itemView.json.text,/\$2\.40 USDT/);
  assert.doesNotMatch(JSON.stringify(itemView.json),/SECRET_ADMIN_NOTE_XYZ/);

  // Checkout timeout -> Review -> orderNote -> Resolve Delivered
  const buyCmd=itemView.json.buttons[0][0].data;
  const orderId=buyCmd.split(':')[3];
  const rev=await api({op:'screen',cmd:buyCmd,review:true});
  assert.match(rev.json.text,/قيد المراجعة|Review/);
  assert.equal((await api({op:'orderNote',id:orderId,note:'Checked manually'})).status,200);
  assert.equal((await api({op:'resolve',id:orderId,delivered:true})).status,200);
  const s2=await api({op:'summary'});
  const ord=s2.json.orders.find(o=>o.id===orderId);
  assert.equal(ord.state,'Delivered');
  assert.equal(ord.note,'Checked manually');
  assert.ok(ord.events.length>=2);

  // Customer balance adjustment & block / unblock
  assert.equal((await api({op:'adjustBalance',id:'browser',deltaUsd:'+5.50',note:'Test credit'})).status,200);
  assert.equal((await api({op:'adjustBalance',id:'browser',deltaUsd:'-1.50',note:'Test debit'})).status,200);
  assert.equal((await api({op:'adjustBalance',id:'browser',deltaUsd:'-99.00',note:'Overdraft'})).status,400);
  const sBal=await api({op:'summary'});
  assert.equal(sBal.json.customers.find(c=>c.id==='browser').balanceCents,400);
  assert.equal((await api({op:'customer',id:'browser',blocked:true,note:'Test block'})).status,200);
  const blockedView=await api({op:'screen',cmd:'shop'});
  assert.match(blockedView.json.text,/الوصول مقيد|Access restricted/);
  assert.equal(blockedView.json.buttons.length,0);
  assert.equal((await api({op:'customer',id:'browser',blocked:false})).status,200);

  // Settings update & validation (USDT margin calculator)
  assert.equal((await api({op:'settings',defaultLang:'ar',defaultMarginPct:35,minProfitUsd:'0.75',supportHandle:'@takila_help',maintenanceNote:'Back soon'})).status,200);
  assert.equal((await api({op:'settings',supportHandle:'not-a-handle'})).status,400);
  assert.equal((await api({op:'settings',minProfitUsd:'-1'})).status,400);

  // Emoji assign & reset
  const prevShopIcon=s0.json.emoji.shop;
  assert.equal((await api({op:'emoji',id:'shop',value:'5262463216918733429'})).status,200);
  assert.equal((await api({op:'resetEmoji',id:'shop'})).status,200);
  const s3=await api({op:'summary'});
  assert.equal(s3.json.emoji.shop,prevShopIcon);
  assert.equal(s3.json.overrides.shop,undefined);

  // Unconfigured supplier lookups return safe errors, not 500
  const lHmk=await api({op:'lookupHmk',kind:'id',ref:'ORD-1'});
  assert.equal(lHmk.status,200);
  assert.match(lHmk.json.error,/HMK_KEY/);
  const lAssm=await api({op:'lookupAssm',id:'123'});
  assert.equal(lAssm.status,200);
  assert.match(lAssm.json.error,/ASSM_KEY/);
  const lDs=await api({op:'lookupDs',ref:'ORD-3F9981F6'});
  assert.equal(lDs.status,200);
  assert.match(lDs.json.error,/DIGITSPOT_KEY/);
  const lTvr=await api({op:'lookupTvr',code:'TVR-8F3K2M'});
  assert.equal(lTvr.status,200);
  assert.match(lTvr.json.error,/TOOLVERIO_KEY/);

  // Exports
  const bkp=await api({op:'exportBackup'});
  assert.equal(bkp.status,200);
  assert.equal(bkp.json.schema,10);
  assert.equal(bkp.json.currency,'USDT');
  assert.doesNotMatch(JSON.stringify(bkp.json),/DEMO-/);
  const csv=await api({op:'exportCsv'});
  assert.equal(csv.status,200);
  assert.match(csv.json.csv,/price_usdt/);
  assert.match(csv.json.csv,/profit_usdt/);
  assert.match(csv.json.csv,/Takila VIP/);

  // Batch publish unpriced in-stock offers in one manual click
  Object.assign(app.assm,{updated:Date.now(),balance:'0.00000000',currency:'USDT',catalog:app.normalizeAssm([
    {id:501,name:'Figma PRO EDU · 12M',description:'Ready account. 30-day warranty.',price:'3.50',stock:5,available:true,max_quantity:null,type:'instant',quantity_discounts:[]},
    {id:502,name:'Spotify 3M · IN',description:'Full warranty.',price:'0.90',stock:8,available:true,max_quantity:null,type:'instant',quantity_discounts:[]}
  ])});
  const sBatch0=await api({op:'summary'});
  const batchItems=sBatch0.json.routes.filter(r=>r.inStock).map(r=>({id:r.id,priceUsd:((r.cost+100)/100).toFixed(2)}));
  assert.equal((await api({op:'publishBatch',items:batchItems})).status,200);
  const shopAfterBatch=await api({op:'screen',cmd:'shop'});
  const figmaPlan=shopAfterBatch.json.buttons.flat().find(b=>b.label.includes('Figma'));
  assert.equal(figmaPlan.style,'success');
  assert.match(figmaPlan.label,/\$4.50 USDT/);
  const figmaPage=await api({op:'screen',cmd:figmaPlan.data});
  assert.equal(figmaPage.json.buttons[1][0].data,'shop');

  // Tiered pricing rules, recalculatePrices, priceLocked, watcher settings, hideOos toggle, testAlert
  assert.equal((await api({op:'updatePricingTiers',tiers:[{maxCostCents:200,mode:'fixed',percent:0,fixedProfitCents:100,minProfitCents:100},{maxCostCents:null,mode:'percent',percent:50,fixedProfitCents:0,minProfitCents:50}],roundStepCents:99,autoApplyPriceDrops:true})).status,200);
  assert.equal((await api({op:'updatePricingTiers',roundStepCents:7})).status,400);
  const spotifyId=sBatch0.json.routes.find(r=>r.name.includes('Spotify')).id;
  const figmaId=sBatch0.json.routes.find(r=>r.name.includes('Figma')).id;
  assert.equal((await api({op:'updateProduct',id:figmaId,priceLocked:true})).status,200);
  const recalc=await api({op:'recalculatePrices'});
  assert.equal(recalc.status,200);
  assert.equal(recalc.json.updated,1,'Only unlocked Spotify should recalculate');
  const sAfterRecalc=await api({op:'summary'});
  assert.equal(sAfterRecalc.json.products.find(p=>p.id===figmaId).price,450,'Locked Figma stays $4.50');
  assert.equal(sAfterRecalc.json.products.find(p=>p.id===spotifyId).price,199,'Spotify ($0.90 + $1.00 = $1.90) rounds to charm $1.99');

  assert.equal((await api({op:'updateWatcher',pollIntervalMs:4000,announceCooldownMs:60000,productCooldownMs:120000,announceMode:'bulk',minDropPct:10,adminAlertsEnabled:true,channelBroadcastEnabled:false,dmBroadcastEnabled:true,hideOutOfStockOnShop:true})).status,200);
  assert.equal((await api({op:'updateWatcher',pollIntervalMs:500})).status,400);
  assert.equal((await api({op:'updateWatcher',announceMode:'bad'})).status,400);
  assert.equal((await api({op:'toggleHideOutOfStock'})).status,200);
  const testAlert=await api({op:'testAlert',kind:'price_drop',target:'admin'});
  assert.equal(testAlert.status,200);
  assert.equal(testAlert.json.sentTo,'preview_only');
  assert.match(testAlert.json.preview,/PRICE DROP/);
  assert.doesNotMatch(testAlert.json.preview,/Bulk pricing/i);
  const testBulk=await api({op:'testAlert',kind:'bulk_restock',target:'admin'});
  assert.equal(testBulk.status,200);
  assert.match(testBulk.json.preview,/Claude API/);

  // Redeem codes CRUD + live Customer View claim + Bulk products + Broadcast guard + Ban reason
  const rcBatch=await api({op:'createRedeemCode',amountUsd:'2.50',maxUses:1,count:2,expiresDays:7,note:'studio test'});
  assert.equal(rcBatch.status,200);
  assert.equal(rcBatch.json.created.length,2);
  const rcCode=rcBatch.json.created[0].code;
  const claimView=await api({op:'screen',cmd:'redeemSubmit:'+rcCode});
  assert.equal(claimView.status,200);
  assert.match(claimView.json.text,/2\.50/);
  const dupView=await api({op:'screen',cmd:'redeemSubmit:'+rcCode});
  assert.match(dupView.json.text,/مسبقًا|already/i);
  assert.equal((await api({op:'toggleRedeemCode',id:rcBatch.json.created[1].id,active:false})).status,200);
  assert.equal((await api({op:'deleteRedeemCode',id:rcBatch.json.created[1].id})).status,200);

  assert.equal((await api({op:'bulkProducts',ids:[figmaId,spotifyId],mode:'hide'})).status,200);
  assert.equal((await api({op:'summary'})).json.products.find(p=>p.id===figmaId).active,false);
  assert.equal((await api({op:'bulkProducts',ids:[figmaId,spotifyId],mode:'show'})).status,200);

  assert.equal((await api({op:'sendBroadcast',target:'dm',title:'Hi',body:'Test',confirmDm:false})).status,400,'DM broadcast must require confirmation');
  const bcPrev=await api({op:'sendBroadcast',target:'preview',lang:'en',title:'Flash Sale HMK',body:'Big discount today',ctaType:'shop',ctaLabel:'Open Shop'});
  assert.equal(bcPrev.status,200);
  assert.doesNotMatch(bcPrev.json.preview,/HMK/i,'Broadcast strips supplier names');

  assert.equal((await api({op:'customer',id:'browser',blocked:true,banReason:'Abuse test',notifications:false})).status,200);
  const banCust=(await api({op:'summary'})).json.customers.find(c=>c.id==='browser');
  assert.equal(banCust.banReason,'Abuse test');
  assert.equal(banCust.notifications,false);
  assert.equal((await api({op:'customer',id:'browser',blocked:false,notifications:true})).status,200);

  // Delete custom product
  assert.equal((await api({op:'deleteProduct',id:created.id})).status,200);
  const s4=await api({op:'summary'});
  assert.ok(!s4.json.products.some(p=>p.id===created.id));
  assert.ok(s4.json.audit.length>=8);
});

test('dashboard separates paid activity from samples, mixed counters and Telegram previews',async()=>{
  const owner='tg:712345678901',now=Date.now(),yesterday=now-86400000;
  const {db,store}=app;
  const before=app.summary();
  assert.equal(before.totals.delivered,0);
  assert.equal(before.totals.revenue,0);
  assert.ok(before.orders.some(o=>o.isPreview));
  store.touchCustomer(owner,{});
  store.recordUserActivity(owner,{kind:'click'});
  store.touchCustomer(owner,{});
  store.recordUserActivity(owner,{kind:'command'});
  store.touchCustomer('admin',{});
  store.recordUserActivity('admin',{kind:'click'});
  store.recordStat('revenueCents',99999);
  db.orders.push(
    {owner,id:'report-preview',at:now,state:'Delivered',fulfillmentMode:'preview',price:500},
    {owner,id:'report-live',at:yesterday,deliveredAt:now,state:'Delivered',fulfillmentMode:'live',debitedCents:120,price:120,route:{cost:145}},
    {owner,id:'report-manual',at:now,state:'Review',fulfillmentMode:'manual',debitedCents:250,price:250}
  );
  db.topups.push(
    {owner,method:'binance_pay',createdAt:yesterday,creditedAt:now,status:'Credited',amountCents:300},
    {owner,method:'redeem_code',createdAt:now,status:'Credited',amountCents:200}
  );
  const report=app.summary(),today=report.statsSeries.at(-1),prev=report.statsSeries.at(-2);
  assert.equal(report.totals.delivered,1);
  assert.equal(report.totals.revenue,120);
  assert.equal(report.totals.estProfitCents,-25);
  assert.equal(report.review,1);
  assert.equal(report.totals.creditedTopupsCents,300);
  assert.equal(today.topupsCents,300);
  assert.equal(today.redeemClaims,1);
  assert.equal(today.profitCents,-25);
  assert.equal(today.revenueCents,120);
  assert.equal(prev.revenueCents,0);
  assert.equal(prev.ordersCreated,1);
  assert.equal(today.ordersCreated,1);
  assert.equal(today.clicks,1);
  assert.equal(today.commands,1);
  assert.equal(report.analytics.totalUsers,1);
  const csv=(await api({op:'exportCsv',paidOnly:true})).json.csv;
  assert.match(csv,/report-live/);
  assert.doesNotMatch(csv,/report-preview|sample/);
});


test('private wallet receipts follow successful changes only and never expose the staff note',async()=>{
  const prev=process.env.TELEGRAM_BOT_TOKEN;
  const owner='tg:812345678901',chatId=owner.slice(3);
  const original=app.watcher.sendView;
  const calls=[];
  try{
    app.watcher.sendView=async(id,view)=>{calls.push({id,view});return {ok:true}};
    process.env.TELEGRAM_BOT_TOKEN='test-only';
    const c=app.store.touchCustomer(owner,{id:chatId}).customer;
    c.lang='fr';
    const change=(deltaUsd,notify=true)=>api({op:'adjustBalance',id:owner,deltaUsd,note:'Private staff memo',notify});
    assert.equal((await change('+4.50')).json.notification,'sent');
    assert.equal(calls[0].id,chatId);
    assert.match(app.renderMessage(calls[0].view,false).text,/crédité/);
    assert.equal(calls[0].view.buttons[0][0].data,'wallet');
    c.lang='ar';
    assert.equal((await change('-1.25')).json.notification,'sent');
    const text=app.renderMessage(calls[1].view,false).text;
    assert.match(text,/خصم/);
    assert.match(text,/1\.25 USDT/);
    assert.match(text,/3\.25 USDT/);
    assert.doesNotMatch(JSON.stringify(calls),/Private staff memo/);
    assert.equal((await change('-99')).status,400);
    assert.equal((await change('+1',false)).json.notification,'off');
    c.telegramChatId='811111111111';
    assert.equal((await change('+1')).json.notification,'unavailable');
    assert.equal(calls.length,2);
    c.telegramChatId=chatId;
    app.watcher.sendView=async()=>{throw Error('offline')};
    const failed=await change('-1');
    assert.equal(failed.status,200);
    assert.equal(failed.json.notification,'failed');
    assert.equal(app.store.walletBalance(owner),425);
  }finally{
    app.watcher.sendView=original;
    if(prev===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=prev;
  }
});

test('admin wallet credits and debits notify only the matching admin chat while excluded from analytics',async t=>{
  const prev={TELEGRAM_BOT_TOKEN:process.env.TELEGRAM_BOT_TOKEN,ADMIN_ID:process.env.ADMIN_ID};
  t.after(()=>{for(const [key,value] of Object.entries(prev)){
    if(value===undefined)delete process.env[key];else process.env[key]=value;
  }});
  const chat='912345678901';
  const send=t.mock.method(app.watcher,'sendView',async()=>({ok:true}));
  process.env.TELEGRAM_BOT_TOKEN='test-only';
  process.env.ADMIN_ID=chat;
  const admin=app.store.touchCustomer('admin',{id:chat}).customer;
  admin.lang='ar';
  const profile=()=>app.summary().customers.find(c=>c.id==='admin');
  assert.equal(profile().isPreview,true);
  assert.equal(profile().canReceiveReceipt,true);
  const change=(deltaUsd,notify=true)=>api({op:'adjustBalance',id:'admin',deltaUsd,notify,note:'never disclose'});
  const start=admin.balanceCents;
  for(const delta of ['+5','-5'])assert.equal((await change(delta)).json.notification,'sent');
  assert.equal(admin.balanceCents,start);
  assert.equal(send.mock.callCount(),2);
  for(const [i,call] of send.mock.calls.entries()){
    const [id,view]=call.arguments;
    assert.equal(id,chat);
    const text=app.renderMessage(view,false).text;
    assert.match(text,i===0?/إضافة/:/خصم/);
    assert.doesNotMatch(text,/never disclose/);
  }
  assert.equal((await change('+1',false)).json.notification,'off');
  admin.telegramChatId='922222222222';
  assert.equal(profile().canReceiveReceipt,false);
  assert.equal((await change('-1')).json.notification,'unavailable');
  assert.equal(send.mock.callCount(),2);
});

test('ChatGPT storefront selection keeps Plus, both Codex plans, ChatGPT Go 3M and approved ChatGPT plans',()=>{
  const selected=id=>app.selectedForShop({brand:'brand0',id});
  for(const id of ['pc1f001e8164d229c63','p7c9dd386cc055582bf','pd9d75b86244d3f78b8','p4b0be41282828dee46','p5af76ee7e9be578830','p59455c138ca3af5a1b','paf362d2c64a65569e4'])assert.equal(selected(id),true);
  for(const id of ['pb85a5e0e341fa560a5','p2f347e092b22f92439','new-placeholder'])assert.equal(selected(id),false);
  assert.equal(app.selectedForShop({brand:'brand1',id:'other'}),true);
});

test('expanded product controls: multilingual names, sortOrder, deliveryMode, resetCustom and bulk brand/reprice/delete',async()=>{
  assert.equal((await api({op:'createProduct',name:'Control Alpha',priceUsd:'3.00',brand:'brand2',delayed:false})).status,200);
  assert.equal((await api({op:'createProduct',name:'Control Beta',priceUsd:'4.00',brand:'brand2',delayed:false})).status,200);
  const s0=await api({op:'summary'});
  const a=s0.json.products.find(p=>p.name==='Control Alpha');
  const b=s0.json.products.find(p=>p.name==='Control Beta');
  assert.ok(a&&b);
  assert.equal(a.previewCmd,'item:'+a.id);

  assert.equal((await api({op:'updateProduct',id:b.id,customNameAr:'بيتا مميز',customNameEn:'Beta Custom',customNameFr:'Beta Perso',sortOrder:50,deliveryMode:'manual'})).status,200);
  assert.equal((await api({op:'updateProduct',id:a.id,sortOrder:10})).status,200);
  const brandView=await api({op:'screen',cmd:'brand:brand2'});
  const planBtns=brandView.json.buttons.flat().filter(x=>x.data.startsWith('plan:'));
  const idxB=planBtns.findIndex(x=>x.label.includes('بيتا مميز'));
  const idxA=planBtns.findIndex(x=>x.label.includes('Control Alpha'));
  assert.ok(idxB>=0&&idxA>=0&&idxB<idxA,'higher sortOrder must appear first');
  assert.equal(planBtns[idxB].style,'primary','deliveryMode manual displays blue');

  assert.equal((await api({op:'bulkProducts',ids:[a.id,b.id],mode:'brand',brand:'brand3'})).status,200);
  let s1=await api({op:'summary'});
  assert.equal(s1.json.products.find(p=>p.id===a.id).brand,'brand3');
  assert.equal(s1.json.products.find(p=>p.id===b.id).brand,'brand3');

  assert.equal((await api({op:'updateProduct',id:b.id,resetCustom:true})).status,200);
  s1=await api({op:'summary'});
  const bReset=s1.json.products.find(p=>p.id===b.id);
  assert.equal(bReset.customNameAr,'');
  assert.equal(bReset.sortOrder,0);
  assert.equal(bReset.deliveryMode,'');

  assert.equal((await api({op:'bulkProducts',ids:[a.id,b.id],mode:'delete'})).status,200);
  s1=await api({op:'summary'});
  assert.ok(!s1.json.products.some(p=>p.id===a.id||p.id===b.id));
});

test('Schema v10 YouTube light icon, collapsible AR+EN structured cards, pending approvals, drops and supplier pin/block',async()=>{
  // 1. Light white-frame YouTube animated icon registered in brands.cjs
  const {brandByKey}=require('./brands.cjs');
  assert.equal(brandByKey.get('brand10')?.emoji,'6239776067276513087');

  // 2. Pricing policy update & validation
  assert.equal((await api({op:'updatePricingPolicy',newProductApproval:true,priceDropMode:'keep_profit',priceDropApproval:'queue'})).status,200);
  assert.equal((await api({op:'updatePricingPolicy',priceDropMode:'invalid'})).status,400);
  assert.equal((await api({op:'updatePricingPolicy',priceDropApproval:'invalid'})).status,400);
  let s=await api({op:'summary'});
  assert.equal(s.json.pricingPolicy.newProductApproval,true);
  assert.equal(s.json.pricingPolicy.priceDropMode,'keep_profit');
  assert.equal(s.json.pricingPolicy.priceDropApproval,'queue');

  // 3. Pending product approval workflow + importRephrase
  app.store.upsertPendingProduct({
    id:'pend_yt_lite_1',name:'YouTube Premium Lite - 3 Month Link',brand:'brand10',source:'hmk',
    stock:125,inStock:true,costCents:200,manual:false,
    rawDesc:'YouTube Premium Lite for 3 months\nActivation link applied to your own Gmail account\nNo ads on most videos\nYouTube Music is NOT included\nThis is the Lite plan - not full Premium\nA fresh Gmail account that never had Premium or a trial\nA USA VPN during activation\nA card to confirm a $0.00 payment\nUse the link within 2 hours of delivery\nCancel before the 3 months end so your card is not charged\nWarranty until activation\nHMK Store reseller price $1.90'
  });
  const rep=await api({op:'importRephrase',id:'pend_yt_lite_1'});
  assert.equal(rep.status,200);
  assert.ok(rep.json.draft?.ar&&rep.json.draft?.en);
  assert.doesNotMatch(JSON.stringify(rep.json.draft),/HMK\s*Store|\$1\.90|[\p{Extended_Pictographic}\p{Regional_Indicator}]/iu);
  assert.match(JSON.stringify(rep.json.draft.en),/\$0\.00/);

  // Hidden from /shop before approval
  const preShop=await api({op:'screen',cmd:'brand:brand10'});
  assert.ok(!JSON.stringify(preShop.json).includes('pend_yt_lite_1'));

  // Approve & publish without external announcement
  const apr=await api({
    op:'approvePendingProduct',id:'pend_yt_lite_1',priceUsd:'3.00',brand:'brand10',
    descStructured:rep.json.draft,announce:false
  });
  assert.equal(apr.status,200);
  assert.equal(apr.json.announced,false);
  s=await api({op:'summary'});
  assert.ok(!s.json.pendingProducts.some(x=>x.id==='pend_yt_lite_1'&&x.status==='pending'));
  const pubProd=s.json.products.find(x=>x.id==='pend_yt_lite_1');
  assert.ok(pubProd&&pubProd.active&&pubProd.price===300);

  // 4. Structured card renders collapsible expandable_blockquote English ONLY on Arabic cards
  await api({op:'screen',cmd:'lang:ar'});
  const arItem=await api({op:'screen',cmd:'item:pend_yt_lite_1'});
  assert.ok(arItem.json.rendered.entities.some(e=>e.type==='expandable_blockquote'),'Arabic card must include expandable_blockquote');
  assert.match(arItem.json.text,/English — اضغط للعرض/);
  assert.match(arItem.json.text,/\$3\.00 USDT/);
  assert.doesNotMatch(arItem.json.fallbackText,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);
  assert.doesNotMatch(arItem.json.text,/HMK\s*Store|\$1\.90/i);

  await api({op:'screen',cmd:'lang:en'});
  const enItem=await api({op:'screen',cmd:'item:pend_yt_lite_1'});
  assert.ok(!enItem.json.text.includes('English — اضغط للعرض'),'EN card must render single language');
  assert.ok(!enItem.json.rendered.entities.some(e=>e.type==='expandable_blockquote'),'EN card must not collapse English');
  assert.doesNotMatch(enItem.json.fallbackText,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);

  await api({op:'screen',cmd:'lang:fr'});
  const frItem=await api({op:'screen',cmd:'item:pend_yt_lite_1'});
  assert.ok(!frItem.json.text.includes('English — اضغط للعرض'),'FR card must render single language');
  assert.doesNotMatch(frItem.json.fallbackText,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u);
  await api({op:'screen',cmd:'lang:ar'});

  // 5. Supplier pin & blockedSources + pending drop apply/dismiss
  assert.equal((await api({op:'updateProduct',id:'pend_yt_lite_1',supplierPin:'hmk',blockedSources:['tvr','bat']})).status,200);
  s=await api({op:'summary'});
  const pinned=s.json.products.find(x=>x.id==='pend_yt_lite_1');
  assert.equal(pinned.supplierPin,'hmk');
  assert.deepEqual(pinned.blockedSources,['tvr','bat']);

  // Drop queue: apply keeps exact $ profit ($3.00 - $2.00 = $1.00 -> $2.90 on cost $1.90)
  app.store.upsertPendingPriceDrop({
    productId:'pend_yt_lite_1',name:'YouTube Premium Lite',oldCost:200,newCost:190,
    oldPrice:300,newPrice:290,keptProfitCents:100,dropPct:3,source:'hmk'
  });
  s=await api({op:'summary'});
  const dropRec=s.json.pendingPriceDrops.find(x=>x.productId==='pend_yt_lite_1'&&x.status==='pending');
  assert.ok(dropRec);
  assert.equal((await api({op:'applyPendingDrop',id:dropRec.id})).status,200);
  s=await api({op:'summary'});
  const afterDrop=s.json.products.find(x=>x.id==='pend_yt_lite_1');
  assert.equal(afterDrop.price,290);
  assert.equal(afterDrop.cost,190);
  assert.equal(afterDrop.lastPriceCents,300);

  // Dismiss pending product
  app.store.upsertPendingProduct({id:'pend_skip_1',name:'Skip Offer',brand:'more',source:'ds',stock:2,inStock:true,costCents:100,manual:false,rawDesc:''});
  assert.equal((await api({op:'dismissPendingProduct',id:'pend_skip_1'})).status,200);
  s=await api({op:'summary'});
  assert.ok(!s.json.pendingProducts.some(x=>x.id==='pend_skip_1'&&x.status==='pending'));

  // Cleanup test items
  assert.equal((await api({op:'bulkProducts',ids:['pend_yt_lite_1'],mode:'delete'})).status,200);
});
