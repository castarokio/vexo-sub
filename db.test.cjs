'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {openStore,SCHEMA_VERSION}=require('./db.cjs');

function tmpFile(){
  return path.join(os.tmpdir(),'takila-db-'+crypto.randomUUID()+'.json');
}
function cleanup(f){
  for(const p of [f,f+'.bak',f+'.tmp'])fs.rmSync(p,{force:true});
}

test('migrates v1 state losslessly and preserves orders, products and overrides',()=>{
  const f=tmpFile();
  try{
    const v1={
      products:[{id:'art',name:'Studio • Brush collection',price:180,active:true,desc:'Brushes'}],
      orders:[{id:'S100',at:1797355030542,owner:'sample',name:'Studio • Brush collection',price:180,state:'Delivered',code:'DEMO-S100'}],
      paused:true,lang:{admin:'en'},offset:42,
      overrides:{brand0:'5246801734638002426',bad:'not-a-valid-id'},
      storeLanguage:{admin:'fr',evil:'xx'}
    };
    fs.writeFileSync(f,JSON.stringify(v1));
    const s=openStore(f);
    assert.equal(s.data.version,SCHEMA_VERSION);
    assert.equal(s.data.paused,true);
    assert.equal(s.data.offset,42);
    assert.equal(s.data.orders.length,1);
    assert.equal(s.data.orders[0].events.length,1);
    assert.equal(s.data.overrides.brand0,'5246801734638002426');
    assert.equal(s.data.overrides.bad,undefined);
    assert.equal(s.data.storeLanguage.admin,'fr');
    assert.equal(s.data.storeLanguage.evil,undefined);
    assert.equal(s.data.settings.defaultLang,'ar');
    s.save();
    const s2=openStore(f);
    assert.equal(s2.data.version,SCHEMA_VERSION);
    assert.equal(s2.data.orders[0].id,'S100');
  }finally{cleanup(f)}
});

test('recovers automatically from .bak when primary JSON is corrupted',()=>{
  const f=tmpFile();
  try{
    const s1=openStore(f);
    s1.data.paused=true;
    s1.recordAudit('admin','test','target','before corruption');
    s1.save();
    // Second save creates .bak from first save, then corrupt primary
    s1.data.offset=99;
    s1.save();
    fs.writeFileSync(f,'{"corrupt": true, broken');
    const s2=openStore(f);
    assert.equal(s2.stats().recoveredFromBackup,true);
    assert.equal(s2.data.paused,true);
    assert.equal(s2.data.audit.length,1);
  }finally{cleanup(f)}
});

test('caps audit ring buffer and cost history, sanitizes CSV and strips codes from backups',()=>{
  const f=tmpFile();
  try{
    const s=openStore(f);
    for(let i=0;i<550;i++)s.recordAudit('admin','bulk','t'+i,'entry '+i);
    assert.equal(s.data.audit.length,500);
    assert.equal(s.data.audit[0].target,'t50');

    const p=s.data.products[0];
    for(let c=100;c<125;c++)s.recordCostHistory(p,c,'hmk');
    assert.equal(p.costHistory.length,12);
    assert.equal(p.costHistory[p.costHistory.length-1].cost,124);

    s.data.orders.push({
      id:'CSV-1',at:Date.now(),owner:'=CMD|evil',name:'+Formula Product',price:99,
      state:'Delivered',code:'DEMO-SECRET-CODE',note:'@SUM(A1:A2)',events:[]
    });
    const backup=s.exportBackup();
    assert.doesNotMatch(JSON.stringify(backup),/DEMO-SECRET-CODE/);
    const csv=s.exportOrdersCsv();
    assert.match(csv,/"'=CMD\|evil"/);
    assert.match(csv,/"'\+Formula Product"/);
    assert.match(csv,/"'@SUM\(A1:A2\)"/);
    assert.doesNotMatch(csv,/DEMO-SECRET-CODE/);
  }finally{cleanup(f)}
});

test('migrates v4 state to v5 with tiered pricing, watcher defaults, wide brand keys and notification controls',()=>{
  const f=tmpFile();
  try{
    const v4={
      version:4,
      products:[
        {id:'p1',name:'Item A',price:300,active:true,brand:'brand89'},
        {id:'p2',name:'Item B',price:200,active:true,brand:'invalid_brand'}
      ],
      orders:[],
      customers:{
        u1:{id:'u1',firstName:'Ali',lang:'ar',balanceCents:500,visits:2}
      },
      settings:{defaultLang:'ar',currency:'USDT',defaultMarginPct:30,minProfitCents:50,binanceTopupsEnabled:false}
    };
    fs.writeFileSync(f,JSON.stringify(v4));
    const s=openStore(f);
    assert.equal(s.data.version,10);
    assert.equal(s.data.products[0].brand,'brand89');
    assert.equal(s.data.products[0].priceLocked,false);
    assert.equal(s.data.products[1].brand,'');
    assert.equal(s.data.settings.pricingTiers.length,5);
    assert.equal(s.data.settings.roundStepCents,5);
    assert.equal(s.data.settings.autoApplyPriceDrops,true);
    assert.equal(s.data.settings.hideOutOfStockOnShop,true);
    assert.equal(s.data.settings.watcher.pollIntervalMs,3000);
    assert.equal(s.data.customers.u1.notifications,true);
    assert.equal(s.data.customers.u1.balanceCents,500);
    s.setCustomerNotifications('u1',false);
    assert.equal(s.data.customers.u1.notifications,false);
    for(let i=0;i<220;i++)s.recordNotification('admin','test','msg '+i,1);
    assert.equal(s.data.notificationsLog.length,200);
    assert.equal(s.stats().notifications,200);
    assert.equal(s.stats().version,10);
    s.save();
    const s2=openStore(f);
    assert.equal(s2.data.customers.u1.notifications,false);
    assert.equal(s2.data.notificationsLog.length,200);
  }finally{cleanup(f)}
});

test('Schema v9 redeem codes, real click/ban/bot-block stats and 30d curve series',()=>{
  const f=tmpFile();
  try{
    const s=openStore(f);
    assert.equal(s.data.version,10);
    s.touchCustomer('u_live',{id:555555,first_name:'Sam'});
    s.recordUserActivity('u_live',{kind:'click',action:'shop'});
    s.recordUserActivity('u_live',{kind:'command',action:'start'});
    assert.equal(s.data.customers.u_live.clicks,1);
    assert.equal(s.data.customers.u_live.commands,1);
    assert.equal(s.data.customers.u_live.lastAction,'start');

    // Bot block (403) increments once & clears on return
    s.markBotBlocked('u_live',true);
    s.markBotBlocked('u_live',true);
    assert.equal(s.data.customers.u_live.blockedBot,true);
    assert.equal(s.data.customers.u_live.notifications,false);
    const todaySeries=s.buildStatsSeries(7).at(-1);
    assert.equal(todaySeries.blockedByUsers,1);
    assert.equal(todaySeries.clicks,1);
    assert.equal(todaySeries.commands,1);
    s.recordUserActivity('u_live',{kind:'click',action:'home'});
    assert.equal(s.data.customers.u_live.blockedBot,false);

    // Redeem code creation, claim, duplicate guard, disable & expiry
    const rc=s.createRedeemCode({code:'VEXO-TEST-100',amountCents:250,maxUses:2,note:'test gift'});
    const ok1=s.claimRedeemCode({owner:'u_live',code:'vexo-test-100'});
    assert.equal(ok1.ok,true);
    assert.equal(ok1.balanceCents,250);
    assert.equal(s.claimRedeemCode({owner:'u_live',code:'VEXO-TEST-100'}).reason,'already_claimed');
    s.setRedeemActive(rc.id,false);
    assert.equal(s.claimRedeemCode({owner:'u_other',code:'VEXO-TEST-100'}).reason,'inactive');
    s.setRedeemActive(rc.id,true);
    assert.equal(s.claimRedeemCode({owner:'u_other',code:'VEXO-TEST-100'}).ok,true);
    assert.equal(s.claimRedeemCode({owner:'u_third',code:'VEXO-TEST-100'}).reason,'exhausted');
    const exp=s.createRedeemCode({code:'VEXO-EXP-1',amountCents:100,maxUses:1});
    exp.expiresAt=Date.now()-1000;
    assert.equal(s.claimRedeemCode({owner:'u_third',code:'VEXO-EXP-1'}).reason,'expired');
    s.deleteRedeemCode(exp.id);
    assert.equal(s.data.redeemCodes.length,1);
    assert.equal(s.buildStatsSeries(30).length,30);
    assert.equal(s.buildStatsSeries(7).at(-1).redeemClaims,2);
  }finally{cleanup(f)}
});

test('writeAtomic never overwrites a healthy .bak with corrupt primary JSON and balance errors are accurate',()=>{
  const f=tmpFile();
  try{
    const s=openStore(f);
    s.data.paused=true;
    s.save();
    s.data.offset=77;
    s.save(); // healthy .bak now exists
    fs.writeFileSync(f,'{corrupt'); // corrupt primary externally
    s.data.offset=88;
    s.save(); // must NOT overwrite .bak with '{corrupt'
    const bak=JSON.parse(fs.readFileSync(f+'.bak','utf8'));
    assert.equal(bak.paused,true);
    s.touchCustomer('u_lim',null);
    s.data.customers.u_lim.balanceCents=99999900;
    assert.throws(()=>s.adjustCustomerBalance({owner:'u_lim',deltaCents:5000}),/limit exceeded/i);
    assert.throws(()=>s.adjustCustomerBalance({owner:'u_lim',deltaCents:-99999999}),/Invalid|negative/i);
  }finally{cleanup(f)}
});
