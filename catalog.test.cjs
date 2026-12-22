'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeProductTitle,partitionShop,smartCase,trimTitle}=require('./catalog-engine.cjs');
const {brandFor,unSmallCaps}=require('./brands.cjs');
const {extractSpec}=require('./descriptions.cjs');

test('smartCase and normalizeProductTitle strip jargon, fix typos and localize AR/EN/FR',()=>{
  assert.equal(smartCase('CAPCUT PRO 1600 CREDITS'),'Capcut PRO 1600 Credits');
  assert.equal(unSmallCaps('ᴄʀᴜɴᴄʜʏʀᴏʟʟ 1 ᴍᴏɴᴛʜ'),'crunchyroll 1 month');
  assert.equal(normalizeProductTitle('Doulingo Super 12M (FW)',{warranty:{kind:'full'}},'en'),'Duolingo Super 12 Months · Full Warranty');
  assert.equal(normalizeProductTitle('Muse Ai 1Y (NW) (UPI) (MiDDle)',null,'en'),'Muse AI 1 Year');
  assert.equal(normalizeProductTitle('ᴄʀᴜɴᴄʜʏʀᴏʟʟ 1 ᴍᴏɴᴛʜ Link',null,'en'),'Crunchyroll 1 Month Link');
  assert.match(normalizeProductTitle('Spotify 3M Account',null,'ar'),/3 أشهر/);
  assert.match(normalizeProductTitle('Spotify 3M Account',null,'fr'),/3 mois/);
  // Million token/credit suffixes must never be misread as months
  assert.equal(normalizeProductTitle('Claude API 10M Token 1Day Warranty',null,'ar'),'Claude API 10M Token يوم واحد Warranty');
  assert.equal(normalizeProductTitle('Claude API 50M Token (2Day)',null,'en'),'Claude API 50M Token (2 Days)');
  assert.equal(normalizeProductTitle('Claude 10M API',null,'en'),'Claude 10M API');
  assert.equal(normalizeProductTitle('CapCut Pro · Full Warranty',{warranty:{kind:'full'}},'ar'),'CapCut Pro · ضمان كامل');
  assert.equal(extractSpec({name:'Claude API 10M Token 1Day Warranty'}).duration?.kind,'d');
  assert.equal(extractSpec({name:'Claude API 10M Token 1Day Warranty'}).duration?.n,1);
  // Word-boundary trim avoids cutting Arabic words mid-word
  assert.equal(trimTitle('Bybit Visa + Mastercard – 2 Cards in One حساب',44),'Bybit Visa + Mastercard – 2 Cards in One');
});

test('brandFor classifies small-caps, new brands and combos cleanly',()=>{
  assert.equal(brandFor({name:'ᴄʀᴜɴᴄʜʏʀᴏʟʟ 1 ᴍᴏɴᴛʜ Link'}).name,'Crunchyroll');
  assert.equal(brandFor({name:'Bybit Ready-Made Mastercard'}).name,'Bybit');
  assert.equal(brandFor({name:'APPLE TV 12M ACTIVATION LINK'}).name,'Apple TV');
  assert.equal(brandFor({name:'COPILOT PREMIUM 1 MONTH'}).name,'Microsoft Copilot');
  assert.equal(brandFor({name:'Windows 11 Pro Key'}).name,'Windows');
  assert.equal(brandFor({name:'Tradingview'}).name,'TradingView');
  assert.equal(brandFor({name:'OpenRouter $100 in credits'}).name,'OpenRouter');
  assert.equal(brandFor({name:'Grok + Cursor 1M'}).name,'Grok');
  assert.equal(brandFor({name:'Kimi + DeepSeek API 100M'}).name,'Kimi AI');
});

test('partitionShop groups single offers, keeps unknowns together and hides empty brands',()=>{
  const items=[
    {id:'1',name:'ChatGPT Plus 1M',brand:'brand0',inStock:true},
    {id:'2',name:'ChatGPT Team 1M',brand:'brand0',inStock:true},
    {id:'3',name:'Canva Pro 1Y',brand:'brand8',inStock:true},
    {id:'4',name:'Canva Edu 1Y',brand:'brand8',inStock:false},
    {id:'5',name:'Spotify 3M',brand:'brand12',inStock:true},
    {id:'6',name:'Custom Unbranded Pack',brand:'more',inStock:true},
    {id:'7',name:'Gamma Out',brand:'brand6',inStock:false}
  ];
  const hidden=partitionShop(items,{hideOutOfStock:true});
  assert.deepEqual(hidden.folders.map(b=>b.key),['brand0','brand8','brand12','more']);
  assert.equal(hidden.folders[0].items.length,2);
  assert.deepEqual(hidden.folders.flatMap(b=>b.items.map(x=>x.id)).sort(),['1','2','3','5','6']);
  assert.equal(hidden.availTotal,5);
  assert.equal(hidden.catalogTotal,7);

  const shown=partitionShop(items,{hideOutOfStock:false});
  assert.deepEqual(shown.folders.map(b=>b.key).sort(),['brand0','brand12','brand6','brand8','more']);
  assert.equal(shown.folders.flatMap(b=>b.items).length,items.length);
});
