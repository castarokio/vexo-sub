'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {openStore}=require('./db.cjs');
const {maskRef,isBigRestock,diffCatalog,buildAdminAlertView,buildPublicAnnouncementView,buildBulkAnnouncementView,buildNewProductView,buildSoldOutView,buildOrderCompletedView,buildDepositSuccessfulView,createWatcher}=require('./watcher.cjs');
const {parseTelegramCommand}=require('./telegram.cjs');
const {renderMessage,keyboard}=require('./takila.cjs');

const EMOJI_RE=/[\p{Extended_Pictographic}\p{Regional_Indicator}]/gu;

test('diffCatalog primes baseline, detects restock/drop/increase/sold_out/new without auto-raising',()=>{
  const settings={pricingTiers:undefined,roundStepCents:5,autoApplyPriceDrops:true,watcher:{minDropPct:5}};
  const products=[
    {id:'p1',routed:true,active:true,cost:500,price:650,priceLocked:false},
    {id:'p2',routed:true,active:true,cost:200,price:270,priceLocked:false}
  ];
  const g1={id:'p1',name:'ChatGPT Plus 1M',brand:'brand0',inStock:true,input:false,manual:false,best:{stock:5,cost:500,source:'hmk'}};
  const g2={id:'p2',name:'Spotify 3M',brand:'brand12',inStock:false,input:false,manual:false,best:{stock:0,cost:200,source:'assm'}};

  const base=diffCatalog({prevMap:null,nextGroups:[g1,g2],products,settings});
  assert.equal(base.events.length,0,'First sync must prime baseline silently');

  const dropped=[];
  const next=diffCatalog({
    prevMap:base.nextMap,
    nextGroups:[
      {...g1,best:{stock:5,cost:300,source:'hmk'}}, // cost drop -> auto price drop!
      {...g2,inStock:true,best:{stock:9,cost:200,source:'assm'}}, // restock -> public eligible!
      {id:'p3',name:'Canva Pro 1Y',brand:'brand8',inStock:true,input:false,manual:false,best:{stock:4,cost:100,source:'bat'}} // new offer
    ],
    products,settings,
    onAutoDrop:(listing,res)=>{dropped.push([listing.id,res.oldPrice,res.newPrice])}
  });
  assert.equal(dropped.length,1);
  assert.equal(dropped[0][0],'p1');
  assert.ok(next.events.some(e=>e.kind==='price_drop'&&e.publicEligible===true));
  assert.ok(next.events.some(e=>e.kind==='restock'&&e.publicEligible===true));
  assert.ok(next.events.some(e=>e.kind==='new_product'&&e.publicEligible===false)); // unpriced offer stays private until priced

  const inc=diffCatalog({
    prevMap:next.nextMap,
    nextGroups:[
      {...g1,best:{stock:5,cost:700,source:'hmk'}}, // increase -> admin only, never public!
      {...g2,inStock:false,best:{stock:0,cost:200,source:'assm'}} // sold out -> admin only
    ],
    products:[{id:'p1',routed:true,active:true,cost:500,price:650,priceLocked:false},products[1]],
    settings
  });
  assert.ok(inc.events.some(e=>e.kind==='price_increase'&&e.publicEligible===false&&e.aboveCeiling===true));
  assert.ok(inc.events.some(e=>e.kind==='sold_out'&&e.publicEligible===false));
});

test('public announcements are VEXO SUB-only, with strikethrough, zero price-rise text and zero bare emoji',()=>{
  assert.equal(buildPublicAnnouncementView({kind:'price_increase',id:'p1',name:'X'}),null);
  assert.equal(buildPublicAnnouncementView({kind:'sold_out',id:'p1',name:'X'}),null);
  assert.equal(buildPublicAnnouncementView({kind:'cost_drop',id:'p1',name:'X'}),null);

  for(const lang of ['ar','en','fr']){
    const drop=buildPublicAnnouncementView({
      kind:'price_drop',id:'p1',name:'ChatGPT Plus 1M',nameAr:'ChatGPT Plus · شهر واحد',
      oldPrice:650,newPrice:490,dropPct:25,stock:5,manual:false,source:'hmk',cost:300
    },{botUsername:'vexosubbot',lang,includeMute:true});
    const plain=renderMessage(drop,false);
    assert.doesNotMatch(plain.text,EMOJI_RE);
    assert.doesNotMatch(JSON.stringify(drop),/hmk|assm|storebat|3\.00/i,'No supplier names or costs in public post');
    assert.ok(plain.entities.some(e=>e.type==='strikethrough'));
    assert.equal(drop.buttons.length,1,'No mute button on announcements — managed in /settings');
    assert.equal(drop.buttons[0][0].url,'https://t.me/vexosubbot?start=item_p1');
    assert.doesNotMatch(plain.text,/Bulk pricing/i,'Bulk pricing must stay removed until feature exists');
    assert.match(plain.text,/\/settings/);

    const newCard=buildNewProductView({id:'p9',name:'Super Duolingo 1Y',nameAr:'Super Duolingo · سنة واحدة',iconKey:'brand20',price:200},{botUsername:'vexosubbot',lang});
    assert.doesNotMatch(renderMessage(newCard,false).text,EMOJI_RE);
    assert.equal(newCard.buttons[0][0].url,'https://t.me/vexosubbot?start=item_p9');

    const ord=buildOrderCompletedView({id:'ORD-CEE49971',name:'CapCut Pro 1 Month FW',quantity:1,price:145},{lang});
    const ordPlain=renderMessage(ord,false).text;
    assert.doesNotMatch(ordPlain,EMOJI_RE);
    assert.doesNotMatch(ordPlain,/ORD-CEE49971|hmk|assm/i,'Order ref must be masked and supplier-free');
    assert.match(ordPlain,/ORD-CE\*\*\*71/);

    const dep=buildDepositSuccessfulView({id:'TOP-1',method:'binance_pay',amountCents:500,refId:'47256812348640'},{botUsername:'vexosubbot',lang});
    const depPlain=renderMessage(dep,false).text;
    const depPrem=renderMessage(dep,true);
    assert.doesNotMatch(depPlain,EMOJI_RE);
    assert.doesNotMatch(depPlain,/47256812348640/);
    assert.doesNotMatch(depPlain,/5\.00/,'Deposit dollar value must stay hidden on public/group cards');
    assert.match(depPlain,lang==='ar'?/المبلغ: مخفي/:lang==='fr'?/Montant: Masqué/:/Amount: Hidden/);
    assert.doesNotMatch(depPrem.text,/5\.00|Hidden|Masqué|مخفي/,'Premium card must show only the hidden-amount icon, not text or dollar value');
    assert.ok(depPrem.entities.some(e=>e.type==='custom_emoji'&&e.custom_emoji_id==='6089140105233044310'));
    assert.match(depPlain,/472568\*\*\*40/);
    assert.equal(dep.buttons[0][0].url,'https://t.me/vexosubbot?start=wallet');
  }
  const depRedeem=renderMessage(buildDepositSuccessfulView({id:'TOP-2',method:'redeem_code',amountCents:250,refId:'VEXO-TEST-1234'},{botUsername:'vexosubbot'}),false).text;
  assert.match(depRedeem,/DEPOSIT SUCCESSFUL/);
  assert.match(depRedeem,/Redeem Code/);
  const depBybit=renderMessage(buildDepositSuccessfulView({id:'TOP-3',method:'bybit',amountCents:1000,refId:'BYB-12345678'},{botUsername:'vexosubbot'}),false).text;
  assert.match(depBybit,/Bybit/);

  assert.equal(maskRef('1234567890'),'123456***90');
  const adminView=buildAdminAlertView([
    {kind:'restock',name:'A',stock:3,price:200,cost:100},
    {kind:'price_increase',name:'B',oldCost:100,newCost:200,aboveCeiling:true}
  ]);
  const adminPlain=renderMessage(adminView,false).text;
  assert.doesNotMatch(adminPlain,EMOJI_RE);
  assert.doesNotMatch(adminPlain,/cost increase|price rise|Catalog Update/i,'Must never say price rise or cost increase');
  assert.equal(buildAdminAlertView([{kind:'price_increase',name:'B'}]),null,'Only price_increase events produce null view');

  const allNew=buildBulkAnnouncementView([
    {kind:'new_product',id:'n1',name:'Item One',price:150},
    {kind:'new_product',id:'n2',name:'Item Two',price:250}
  ],{botUsername:'vexosubbot',lang:'en'});
  assert.match(renderMessage(allNew,false).text,/New Products \(2\)/);
});

test('buildBulkAnnouncementView groups 2+ items with brand icons, Added/Stock/Warranty/Bulk and zero supplier leaks',()=>{
  const items=[
    {kind:'restock',id:'p1',name:'Codex API 100M 3D',nameAr:'Codex API 100M · 3 أيام',iconKey:'brand2',added:30,stock:47,price:599,manual:false,warranty:{kind:'days',n:3},bulkTiers:[{minQty:5,priceCents:580}],source:'tvr',cost:380},
    {kind:'restock',id:'p2',name:'Claude API 10M Tokens 1D',nameAr:'Claude API 10M Tokens · يوم واحد',iconKey:'brand1',added:88,stock:108,price:150,manual:false,warranty:{kind:'days',n:1},source:'hmk',cost:95},
    {kind:'restock',id:'p3',name:'Canva Pro 1Y',nameAr:'Canva Pro · سنة واحدة',iconKey:'brand8',added:10,stock:22,price:249,manual:false,warranty:{kind:'full'},source:'ds',cost:150}
  ];
  for(const lang of ['ar','en','fr']){
    const v=buildBulkAnnouncementView(items,{botUsername:'vexosubbot',lang,includeMute:true});
    const plain=renderMessage(v,false);
    assert.doesNotMatch(plain.text,EMOJI_RE);
    assert.doesNotMatch(JSON.stringify(v),/toolverio|hmk|digitspot|3\.80|0\.95/i);
    // 3 green URL buttons (one per product), NO mute button (managed in /settings)
    assert.equal(v.buttons.length,3);
    assert.equal(v.buttons[0][0].style,'success');
    assert.equal(v.buttons[0][0].key,'brand2');
    assert.equal(v.buttons[0][0].url,'https://t.me/vexosubbot?start=item_p1');
    assert.equal(v.buttons[1][0].key,'brand1');
    assert.equal(v.buttons[2][0].key,'brand8');
    assert.doesNotMatch(plain.text,/Bulk pricing/i,'Bulk pricing must stay removed until feature exists');
    assert.match(plain.text,/\/settings/);
  }
});

test('createWatcher dispatches Stock Channel, Public Channel, opt-in DMs, skips admin DMs by default and auto-mutes 403 users',async()=>{
  const f=path.join(os.tmpdir(),'takila-watch-'+crypto.randomUUID()+'.json');
  const s=openStore(f);
  try{
    assert.equal(s.data.settings.watcher.adminAlertsEnabled,false,'Catalog Update DMs must be OFF by default');
    s.data.settings.watcher={
      pollIntervalMs:3000,announceCooldownMs:0,productCooldownMs:120000,
      stockAnnounceCooldownMs:0,stockProductCooldownMs:120000,maxStockPostsPerHour:6,
      bigRestockMinQty:20,bigRestockMinPct:50,restockFromZeroMinQty:5,soldOutMinPrevStock:5,
      channelMinDropPct:15,announceMode:'bulk',adminAlertsEnabled:false,
      channelBroadcastEnabled:true,stockChannelBroadcastEnabled:true,updatesChatEnabled:true,dmBroadcastEnabled:true,
      channelEvents:{new_product:false,price_drop:true},
      stockEvents:{new_product:true,restock:true,sold_out:true,price_drop:false},
      updatesEvents:{price_drop:true,sold_out:false},
      minDropPct:5
    };
    s.data.products=[{id:'p1',routed:true,active:true,cost:500,price:650,name:'ChatGPT Plus 1M',priceLocked:false}];
    s.data.customers={
      u_ok:{id:'u_ok',telegramChatId:'111111',lang:'ar',notifications:true,blocked:false},
      u_block:{id:'u_block',telegramChatId:'222222',lang:'en',notifications:true,blocked:false},
      u_muted:{id:'u_muted',telegramChatId:'333333',lang:'fr',notifications:false,blocked:false},
      u_admin:{id:'u_admin',telegramChatId:'999999',lang:'en',notifications:true,blocked:false}
    };
    let step=0;
    const sent=[];
    const w=createWatcher({
      pollFn:async()=>({ok:true}),
      getCatalog:()=>step===0
        ?[{id:'p1',name:'ChatGPT Plus 1M',brand:'brand0',inStock:false,input:false,manual:false,best:{stock:0,cost:500,source:'hmk'}}]
        :[{id:'p1',name:'ChatGPT Plus 1M',brand:'brand0',inStock:true,input:false,manual:false,best:{stock:8,cost:500,source:'hmk'}}],
      store:s,
      sendToChat:async(chatId,payload)=>{
        if(String(chatId)==='222222'){const e=Error('blocked');e.code=403;throw e}
        sent.push([String(chatId),payload]);
      },
      renderMessage,
      keyboard,
      getAdminId:()=>'999999',
      getPublicChannelId:()=>'@vexosub_updates',
      getStockChannelId:()=>'-100999888777',
      getUpdatesChatId:()=>'-1009999999998',
      getBotUsername:()=>'vexosubbot'
    });

    await w.tick(); // prime
    assert.equal(sent.length,0);
    step=1;
    const res=await w.tick(); // restock
    assert.equal(res.events.length,1);
    await new Promise(r=>setTimeout(r,200)); // let DM queue finish
    const targets=sent.map(x=>x[0]);
    assert.ok(!targets.includes('999999'),'Admin Catalog Update DM skipped by default');
    assert.ok(targets.includes('-100999888777'),'Stock channel received restock');
    assert.ok(!targets.includes('@vexosub_updates'),'Public channel skips routine restocks (curated highlights only)');
    assert.ok(targets.includes('111111'),'Opted-in customer received DM');
    // Broadcast channels must receive plain-text (zero raw Unicode SLOT placeholders since Telegram strips custom_emoji there)
    const chPayload=sent.find(x=>x[0]==='-100999888777')[1];
    assert.doesNotMatch(chPayload.text,EMOJI_RE,'Broadcast channel must not contain raw Unicode emoji placeholders');
    assert.match(chPayload.text,/JUST RESTOCKED/,'Channel/supergroup updates must be strictly English even when defaultLang is ar');
    assert.doesNotMatch(chPayload.text,/Bulk pricing/i,'Bulk pricing must stay removed until feature exists');
    assert.doesNotMatch(chPayload.text,/[\u0600-\u06FF]/,'Channel/supergroup updates must not contain Arabic text');
    assert.ok(!chPayload.entities.some(e=>e.type==='custom_emoji'),'Broadcast channel must not send custom_emoji by default');
    const dmPayload=sent.find(x=>x[0]==='111111')[1];
    assert.ok(dmPayload.entities.some(e=>e.type==='custom_emoji'),'Private DM keeps animated custom_emoji entities');
    // Supergroup (e.g. migrated UPDATES_CHAT_ID -100...) keeps full animated custom emojis under Bot API 9.4!
    const updSent=[];
    const wUpd=createWatcher({
      pollFn:async()=>({ok:true}),getCatalog:()=>[],store:s,
      sendToChat:async(cid,payload)=>{updSent.push([String(cid),payload])},
      renderMessage,keyboard,
      getAdminId:()=>'',getPublicChannelId:()=>'',getStockChannelId:()=>'',
      getUpdatesChatId:()=>'-1009999999999',getChatType:()=>'supergroup',getBotUsername:()=>'vexosubbot'
    });
    await wUpd.sendView('-1009999999999',buildOrderCompletedView({id:'ORD-123456',name:'Plan',quantity:1,price:100},{lang:'en'}));
    assert.ok(updSent[0][1].entities.some(e=>e.type==='custom_emoji'),'Supergroup keeps animated custom_emoji entities');
    assert.ok(!targets.includes('333333'),'Muted customer skipped');
    assert.equal(s.data.customers.u_block.notifications,false,'403 customer auto-muted');
    assert.equal(w.status().primed,true);
    assert.equal(w.status().stockChannelConfigured,true);
    assert.equal(w.status().updatesChatConfigured,true);
  }finally{
    for(const p of [f,f+'.bak',f+'.tmp'])fs.rmSync(p,{force:true});
  }
});

test('createWatcher retries 429 rate_limited DMs (capped) and avoids burning product cooldown when delivery fails',async()=>{
  const f=path.join(os.tmpdir(),'takila-watch-rl-'+crypto.randomUUID()+'.json');
  const s=openStore(f);
  try{
    s.data.settings.watcher={pollIntervalMs:3000,announceCooldownMs:0,productCooldownMs:1800000,stockAnnounceCooldownMs:0,stockProductCooldownMs:1800000,maxStockPostsPerHour:6,bigRestockMinQty:20,bigRestockMinPct:50,restockFromZeroMinQty:5,soldOutMinPrevStock:5,channelMinDropPct:15,announceMode:'bulk',adminAlertsEnabled:false,channelBroadcastEnabled:false,stockChannelBroadcastEnabled:true,updatesChatEnabled:false,dmBroadcastEnabled:true,stockEvents:{new_product:true,restock:true,sold_out:true,price_drop:false},updatesEvents:{price_drop:true,sold_out:false},channelEvents:{new_product:false,price_drop:true},minDropPct:5};
    s.data.products=[{id:'p1',routed:true,active:true,cost:500,price:650,name:'Test Plan',priceLocked:false}];
    s.data.customers={u1:{id:'u1',telegramChatId:'111111',lang:'en',notifications:true,blocked:false}};
    let dmCalls=0,chCalls=0;
    const w=createWatcher({
      pollFn:async()=>({ok:true}),
      getCatalog:()=>[{id:'p1',name:'Test Plan',brand:'brand0',inStock:true,input:false,manual:false,best:{stock:5,cost:500,source:'hmk'}}],
      store:s,
      sendToChat:async(chatId)=>{
        if(String(chatId)==='-100777'){
          chCalls++;
          const e=Error('invalid');e.code=400;e.description='Bad Request: chat not found';throw e;
        }
        dmCalls++;
        if(dmCalls===1){const e=Error('rate_limited');e.code=429;e.retryAfter=1;throw e}
      },
      renderMessage,keyboard,
      getAdminId:()=>'',getPublicChannelId:()=>'',getStockChannelId:()=>'-100777',getBotUsername:()=>'vexosubbot'
    });
    const r=await w.dispatchEvents([{kind:'restock',id:'p1',name:'Test Plan',price:650,stock:15,added:15,fromZero:true,publicEligible:true}]);
    assert.equal(r.channelSent,0);
    assert.equal(r.dmQueued,1);
    await new Promise(res=>setTimeout(res,1250));
    assert.equal(chCalls,1);
    assert.equal(dmCalls,2,'429 DM must be re-queued and delivered on retry');
    assert.equal(w.status().backoffCount,1);
  }finally{
    for(const p of [f,f+'.bak',f+'.tmp'])fs.rmSync(p,{force:true});
  }
});

test('Schema v8 big-restock filter, sold-out Notify Me, zero-duplicate routing, watchlist ping and safe public mode',async()=>{
  // Big restock thresholds
  const cfg={bigRestockMinQty:20,bigRestockMinPct:50,restockFromZeroMinQty:10};
  assert.equal(isBigRestock({kind:'restock',fromZero:true,added:3,stock:3},cfg),false);
  assert.equal(isBigRestock({kind:'restock',fromZero:true,added:12,stock:12},cfg),true);
  assert.equal(isBigRestock({kind:'restock',fromZero:false,added:15,prevStock:10},cfg),false);
  assert.equal(isBigRestock({kind:'restock',fromZero:false,added:25,prevStock:40},cfg),true);
  assert.equal(isBigRestock({kind:'restock',fromZero:false,added:25,prevStock:100},cfg),false);

  // Sold out cards & deep links (AR/EN/FR, zero Unicode emojis)
  for(const lang of ['ar','en','fr']){
    const sv=buildSoldOutView({kind:'sold_out',id:'p9',name:'ChatGPT Plus',prevStock:18,price:650},{botUsername:'vexosubbot',lang});
    const svPlain=renderMessage(sv,false);
    assert.doesNotMatch(svPlain.text,EMOJI_RE);
    assert.ok(svPlain.entities.some(e=>e.type==='strikethrough'),'Sold out card should show strikethrough price when available');
    assert.equal(sv.buttons[0][0].url,'https://t.me/vexosubbot?start=watch_p9');
  }
  const digest=buildBulkAnnouncementView([
    {kind:'restock',id:'a1',name:'Plan A',stock:20,added:20,price:200},
    {kind:'restock',id:'a2',name:'Plan B',stock:30,added:30,price:300}
  ],{botUsername:'vexosubbot',lang:'en',includeNotifyBtn:true});
  assert.equal(digest.buttons.at(-1)[0].url,'https://t.me/vexosubbot?start=alerts_on');
  assert.equal(parseTelegramCommand('/start watch_p9','u1'),'watchadd:p9');
  assert.equal(parseTelegramCommand('/start alerts_on','u1'),'alerts:on');

  // Zero-duplicate routing + maxStockPostsPerHour + one-shot watchlist DM
  const f=path.join(os.tmpdir(),'takila-watch-v8-'+crypto.randomUUID()+'.json');
  const s=openStore(f);
  try{
    s.data.settings.watcher={
      pollIntervalMs:3000,announceCooldownMs:0,productCooldownMs:0,
      stockAnnounceCooldownMs:0,stockProductCooldownMs:0,maxStockPostsPerHour:2,
      bigRestockMinQty:20,bigRestockMinPct:50,restockFromZeroMinQty:10,soldOutMinPrevStock:5,
      channelMinDropPct:15,announceMode:'bulk',adminAlertsEnabled:false,
      channelBroadcastEnabled:true,stockChannelBroadcastEnabled:true,updatesChatEnabled:true,dmBroadcastEnabled:false,
      stockEvents:{new_product:true,restock:true,sold_out:true,price_drop:false},
      updatesEvents:{price_drop:true,sold_out:false},
      channelEvents:{new_product:false,price_drop:true},
      minDropPct:5
    };
    s.data.products=[
      {id:'p1',routed:true,active:true,cost:400,price:550,name:'Item One'},
      {id:'p2',routed:true,active:true,cost:200,price:300,name:'Item Two'}
    ];
    s.touchCustomer('u_w',{id:777888,first_name:'Wael'});
    assert.equal(s.toggleWatchItem('u_w','p1',{addOnly:true}).watching,true);

    const sent=[];
    const w=createWatcher({
      pollFn:async()=>({ok:true}),
      getCatalog:()=>[
        {id:'p1',name:'Item One',brand:'brand0',inStock:true,input:false,manual:false,best:{stock:15,cost:400,source:'hmk'}},
        {id:'p2',name:'Item Two',brand:'brand1',inStock:false,input:false,manual:false,best:{stock:0,cost:200,source:'hmk'}}
      ],
      store:s,
      sendToChat:async(cid,p)=>{sent.push([String(cid),p])},
      renderMessage,keyboard,
      getAdminId:()=>'',
      getPublicChannelId:()=>'-100CH',
      getStockChannelId:()=>'-100ST',
      getUpdatesChatId:()=>'-100UP',
      getBotUsername:()=>'vexosubbot'
    });
    await w.dispatchEvents([
      {kind:'restock',id:'p1',name:'Item One',fromZero:true,added:15,stock:15,price:550,publicEligible:true},
      {kind:'sold_out',id:'p2',name:'Item Two',prevStock:10,soldOutEligible:true},
      {kind:'price_drop',id:'p1',name:'Item One',oldPrice:650,newPrice:550,dropPct:15,stock:15,publicEligible:true}
    ]);
    await new Promise(r=>setTimeout(r,150));
    const stMsgs=sent.filter(([id])=>id==='-100ST');
    const upMsgs=sent.filter(([id])=>id==='-100UP');
    const chMsgs=sent.filter(([id])=>id==='-100CH');
    const dmMsgs=sent.filter(([id])=>id==='777888');
    assert.equal(stMsgs.length,2,'Stock gets restock digest + sold_out digest (hits maxStockPostsPerHour=2)');
    assert.equal(upMsgs.length,1,'Updates gets price_drop only — zero duplicate sold_out');
    assert.match(upMsgs[0][1].text,/PRICE DROP/);
    assert.equal(chMsgs.length,1,'Channel gets >=15% flagship price drop');
    assert.equal(dmMsgs.length,1,'Watcher received one-shot back-in-stock DM');
    assert.equal(s.data.customers.u_w.watchlist.length,0,'Watchlist cleared after one-shot ping');

    // Isolated temp-file check: public mode blocks DEMO checkout & watch/alerts screens have zero Unicode emojis
    const isoFile=path.join(os.tmpdir(),'takila-pub-iso-'+crypto.randomUUID()+'.json');
    const prevFile=process.env.TAKILA_PREVIEW_FILE;
    process.env.TAKILA_PREVIEW_FILE=isoFile;
    const takPath=require.resolve('./takila.cjs');
    const prevMod=require.cache[takPath];
    delete require.cache[takPath];
    try{
      const iso=require('./takila.cjs');
      iso.db.settings.publicModeEnabled=true;
      iso.db.settings.checkoutMode='preview';
      assert.equal(iso.resolveTelegramOwner('9876543210').isPublic,true);
      const demoItem=iso.db.products.find(p=>!p.routed&&p.active);
      assert.ok(demoItem);
      const pv=iso.screen('tg:9876543210','item:'+demoItem.id);
      assert.ok(pv.buttons.flat().every(b=>!String(b.data||'').startsWith('buy:')),'Public users never see Simulate buy');
      const bv=iso.screen('tg:9876543210','buy:'+demoItem.id+':'+demoItem.price+':abcdef123456789012');
      assert.doesNotMatch(bv.text,/DEMO-/);
      const wa=iso.screen('tg:9876543210','watchadd:p1');
      assert.doesNotMatch(iso.renderMessage(wa,false).text,EMOJI_RE);
      const al=iso.screen('tg:9876543210','alerts:on');
      assert.doesNotMatch(iso.renderMessage(al,false).text,EMOJI_RE);
    }finally{
      delete require.cache[takPath];
      if(prevMod)require.cache[takPath]=prevMod;
      if(prevFile===undefined)delete process.env.TAKILA_PREVIEW_FILE;else process.env.TAKILA_PREVIEW_FILE=prevFile;
      for(const p of [isoFile,isoFile+'.bak',isoFile+'.tmp'])fs.rmSync(p,{force:true});
    }
  }finally{
    for(const p of [f,f+'.bak',f+'.tmp'])fs.rmSync(p,{force:true});
  }
});

test('Schema v10 watcher approval gate queues new offers privately and keeps exact $ profit on drops',async()=>{
  const f=path.join(os.tmpdir(),'takila-watch-v10-'+crypto.randomUUID()+'.json');
  const s=openStore(f);
  try{
    s.data.settings.newProductApproval=true;
    s.data.settings.priceDropMode='keep_profit';
    s.data.settings.priceDropApproval='auto';
    s.data.settings.autoApplyPriceDrops=true;
    s.data.settings.watcher={...s.data.settings.watcher,announceCooldownMs:0,productCooldownMs:0,stockAnnounceCooldownMs:0,stockProductCooldownMs:0,adminAlertsEnabled:false,channelBroadcastEnabled:true,stockChannelBroadcastEnabled:true,updatesChatEnabled:true,dmBroadcastEnabled:true,minDropPct:3};
    s.data.products=[{id:'p_keep',routed:true,active:true,cost:210,price:310,priceLocked:false,name:'Keep Profit Plan'}];

    let curGroups=[{id:'p_keep',name:'Keep Profit Plan',brand:'brand0',inStock:true,input:false,manual:false,best:{stock:10,cost:210,source:'hmk'}}];
    const pendingBatches=[],sent=[];
    const w=createWatcher({
      pollFn:async()=>({ok:true}),
      getRawCatalog:()=>curGroups,
      store:s,
      sendToChat:async(cid,p)=>{sent.push([String(cid),p])},
      renderMessage,keyboard,
      getAdminId:()=>'111',getPublicChannelId:()=>'-100CH',getStockChannelId:()=>'-100ST',getUpdatesChatId:()=>'-100UP',getBotUsername:()=>'vexosubbot',
      onNewPending:async items=>{pendingBatches.push(items)}
    });
    // Baseline sync: silent
    await w.tick();
    assert.equal(pendingBatches.length,0);
    assert.equal(sent.length,0);

    // Cycle 2: 2 brand-new offers + $0.10 cost drop ($2.10 -> $2.00)
    curGroups=[
      {id:'p_keep',name:'Keep Profit Plan',brand:'brand0',inStock:true,input:false,manual:false,best:{stock:10,cost:200,source:'hmk'}},
      {id:'p_new_1',name:'New Unapproved A',brand:'brand1',inStock:true,input:false,manual:false,best:{stock:5,cost:120,source:'assm',description:'Clean plan A'}},
      {id:'p_new_2',name:'New Unapproved B',brand:'brand2',inStock:true,input:false,manual:true,best:{stock:2,cost:350,source:'ds',description:'Clean plan B'}}
    ];
    await w.tick();
    await new Promise(r=>setTimeout(r,60));

    assert.equal(pendingBatches.length,1,'Must batch newly discovered offers into 1 Admin DM callback');
    assert.equal(pendingBatches[0].length,2);
    assert.equal(s.data.pendingProducts.filter(x=>x.status==='pending').length,2);
    assert.ok(!s.data.products.some(x=>x.id==='p_new_1'||x.id==='p_new_2'),'New offers must NOT auto-publish');
    assert.equal(sent.filter(([id])=>id==='-100ST').length,0,'Unapproved new offers must NOT post to stock channel');

    // Keep-profit auto-drop: cost $2.10 -> $2.00 => retail $3.10 -> $3.00 (exact $1.00 profit preserved)
    const kp=s.data.products.find(x=>x.id==='p_keep');
    assert.equal(kp.cost,200);
    assert.equal(kp.price,300);
    assert.equal(kp.lastPriceCents,310);

    // Now test queue mode for cost drops
    s.data.settings.priceDropApproval='queue';
    curGroups=[{id:'p_keep',name:'Keep Profit Plan',brand:'brand0',inStock:true,input:false,manual:false,best:{stock:10,cost:180,source:'hmk'}}];
    await w.tick();
    assert.equal(s.data.products.find(x=>x.id==='p_keep').price,300,'Queue mode must hold retail price until approved');
    assert.ok(s.data.pendingPriceDrops.some(x=>x.productId==='p_keep'&&x.newPrice===280&&x.keptProfitCents===100&&x.status==='pending'));
  }finally{
    for(const p of [f,f+'.bak',f+'.tmp'])fs.rmSync(p,{force:true});
  }
});
