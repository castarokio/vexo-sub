'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {DEFAULT_TIERS,sanitizeTiers,pickTier,roundRetail,calculateRetailCents,evaluatePriceChange}=require('./pricing.cjs');

test('sanitizeTiers sorts brackets, guards invalid inputs and ensures catch-all tier',()=>{
  assert.equal(sanitizeTiers([]).length,DEFAULT_TIERS.length);
  const s=sanitizeTiers([
    {maxCostCents:500,mode:'percent',percent:25,fixedProfitCents:0,minProfitCents:10},
    {maxCostCents:100,mode:'fixed',percent:0,fixedProfitCents:40,minProfitCents:0},
    {maxCostCents:999999999,mode:'bad',percent:999,fixedProfitCents:-5,minProfitCents:0}
  ]);
  assert.equal(s[0].maxCostCents,100);
  assert.equal(s[1].maxCostCents,500);
  assert.equal(s[2].maxCostCents,null);
  assert.equal(s[2].mode,'max_of_both');
  assert.equal(s[2].percent,25);
  // Duplicate catch-all tiers collapse to a single trailing catch-all
  const dup=sanitizeTiers([
    {maxCostCents:null,mode:'fixed',percent:0,fixedProfitCents:20,minProfitCents:0},
    {maxCostCents:null,mode:'fixed',percent:0,fixedProfitCents:50,minProfitCents:0},
    {maxCostCents:200,mode:'percent',percent:30,fixedProfitCents:0,minProfitCents:0}
  ]);
  assert.equal(dup.filter(t=>t.maxCostCents===null).length,1);
  assert.equal(dup[dup.length-1].maxCostCents,null);
});

test('roundRetail supports exact, step and charm .49/.99 pricing while never <= cost',()=>{
  assert.equal(roundRetail(101,100,1),101);
  assert.equal(roundRetail(101,100,5),105);
  assert.equal(roundRetail(101,100,10),110);
  assert.equal(roundRetail(101,100,25),125);
  assert.equal(roundRetail(101,100,99),149);
  assert.equal(roundRetail(150,100,99),199);
  assert.equal(roundRetail(50,100,1),101);
  assert.equal(roundRetail(52,50,99),55);
});

test('calculateRetailCents picks correct bracket and mode',()=>{
  assert.equal(calculateRetailCents(0),null);
  assert.equal(calculateRetailCents(-10),null);
  // $0.20 (tier <= $0.25): max(ceil(20*0.50)=10, 10, 8) = 10 -> 30 cents
  assert.equal(pickTier(20,DEFAULT_TIERS).maxCostCents,25);
  assert.equal(calculateRetailCents(20),30);
  // $1.00 (tier <= $1.50): max(35, 35, 35) = 35 -> $1.35
  assert.equal(calculateRetailCents(100),135);
  // $20.00 (catch-all): max(300, 250, 250) = 300 -> $23.00
  assert.equal(calculateRetailCents(2000),2300);
});

test('evaluatePriceChange handles keep_profit drops, tier_formula, locks and never auto-raises',()=>{
  // Default keep_profit mode preserves exact dollar profit ($3.10 - $2.10 = $1.00 -> cost $2.00 => retail $3.00)
  const kpSettings={pricingTiers:DEFAULT_TIERS,roundStepCents:5,priceDropMode:'keep_profit',priceDropApproval:'auto',autoApplyPriceDrops:true,watcher:{minDropPct:5}};
  const yt={id:'yt1',cost:210,price:310,priceLocked:false};
  assert.equal(evaluatePriceChange({product:yt,newCostCents:250,settings:kpSettings}).action,'increase');
  const kpDrop=evaluatePriceChange({product:yt,newCostCents:200,settings:kpSettings});
  assert.equal(kpDrop.action,'drop');
  assert.equal(kpDrop.newPrice,300);
  assert.equal(kpDrop.keptProfitCents,100);
  assert.equal(evaluatePriceChange({product:{...yt,priceLocked:true},newCostCents:200,settings:kpSettings}).action,'locked');
  assert.equal(evaluatePriceChange({product:yt,newCostCents:200,settings:{...kpSettings,priceDropApproval:'queue'}}).action,'suggest_drop');
  assert.equal(evaluatePriceChange({product:yt,newCostCents:200,settings:{...kpSettings,autoApplyPriceDrops:false}}).action,'suggest_drop');

  // Legacy tier_formula mode still respects minDropPct and autoApplyPriceDrops
  const tfSettings={pricingTiers:DEFAULT_TIERS,roundStepCents:5,priceDropMode:'tier_formula',autoApplyPriceDrops:true,watcher:{minDropPct:5}};
  const base={id:'p1',cost:500,price:650,priceLocked:false};
  const drop=evaluatePriceChange({product:base,newCostCents:300,settings:tfSettings});
  assert.equal(drop.action,'drop');
  assert.ok(drop.newPrice<650);
  assert.equal(evaluatePriceChange({product:{...base,priceLocked:true},newCostCents:300,settings:tfSettings}).action,'locked');
  assert.equal(evaluatePriceChange({product:base,newCostCents:300,settings:{...tfSettings,autoApplyPriceDrops:false}}).action,'suggest_drop');
  assert.equal(evaluatePriceChange({product:base,newCostCents:300,settings:{...tfSettings,watcher:{minDropPct:80}}}).action,'suggest_drop');
});
