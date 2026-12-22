'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {extractSpec,formatTakilaCard,rephraseToStructuredDraft,arDays,arMonths}=require('./descriptions.cjs');

test('extracts structured metadata and strips HTML, emojis, domains, handles and reseller notes',()=>{
  const offer={
    name:'🎨 Figma PRO EDU · Ready Account · 12–24M',
    description:'🎨 <b>Figma Professional (EDU) — ready account · 24 months</b>\n\n✅ Full Figma Professional plan for 24 months\n✅ Suitable for resale as a 12-month or 24-month plan\n✅ 500 credits/month included\n📥 <b>Delivery format:</b> <code>Email | Password | 2FA</code>\n🛡 Warranty: 30-day replacement if cancelled. No warranty on bans.\n📖 <b>Instructions:</b> <a href="https://telegra.ph/Figma-instructions">Open guide</a>\nMessage @ne_gan1 or visit crowmail.sbs and g9key.com'
  };
  const spec=extractSpec(offer);
  assert.deepEqual(spec.duration,{kind:'range_m',a:12,b:24});
  assert.equal(spec.accessType,'account');
  assert.deepEqual(spec.warranty,{kind:'days',n:30});

  for(const lang of ['ar','en','fr']){
    const card=formatTakilaCard({spec,manual:false,wait:false,input:false,warranty:null,lang});
    assert.doesNotMatch(card,/<[^>]+>/,'HTML tag leaked');
    assert.doesNotMatch(card,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u,'Unicode emoji leaked');
    assert.doesNotMatch(card,/telegra\.ph|crowmail\.sbs|g9key\.com|@ne_gan1|resale|https?:/i,'Supplier/external reference leaked');
    assert.ok(card.length>25);
  }
  const ar=formatTakilaCard({spec,manual:false,wait:false,input:false,warranty:null,lang:'ar'});
  assert.match(ar,/حساب جاهز/);
  assert.match(ar,/12–24 شهرًا/);
  assert.match(ar,/30 يومًا/);
  assert.match(ar,/تسليم تلقائي فوري/);
  const en=formatTakilaCard({spec,manual:false,wait:false,input:false,warranty:null,lang:'en'});
  assert.match(en,/Ready account/);
  assert.match(en,/500 credits\/month included/);
  assert.doesNotMatch(en,/Suitable for resale/);
});

test('Arabic plural helpers handle 1, 2, 3-10 and 11+ naturally',()=>{
  assert.equal(arDays(1),'يوم واحد');
  assert.equal(arDays(2),'يومان');
  assert.equal(arDays(7),'7 أيام');
  assert.equal(arDays(30),'30 يومًا');
  assert.equal(arMonths(1),'شهر واحد');
  assert.equal(arMonths(2),'شهران');
  assert.equal(arMonths(6),'6 أشهر');
  assert.equal(arMonths(12),'12 شهرًا');
});

test('rephraseToStructuredDraft builds clean YouTube Lite AR/EN/FR sections preserving $0.00 and blocking leaks',()=>{
  const draft=rephraseToStructuredDraft({
    name:'YouTube Premium Lite - 3 Month Link',
    description:[
      'YouTube Premium Lite for 3 months',
      'Activation link applied to your own Gmail account',
      'No ads on most videos',
      'Background play + downloads (most videos)',
      'YouTube Music is NOT included',
      'Music, music videos and Shorts still show ads',
      'This is the Lite plan - not full Premium',
      'A fresh Gmail account that never had Premium or a trial',
      'A USA VPN during activation',
      'A card to confirm a $0.00 payment',
      'Use the link within 2 hours of delivery',
      'Cancel before the 3 months end so your card is not charged',
      'Warranty until activation',
      'Bought from HMK Store at $1.90 wholesale - https://example.com @seller'
    ].join('\n'),
    warrantyDays:0,manual:false,wait:false,input:false
  });
  assert.ok(draft?.ar&&draft?.en&&draft?.fr);
  const raw=JSON.stringify(draft);
  assert.doesNotMatch(raw,/[\p{Extended_Pictographic}\p{Regional_Indicator}]/u,'Zero Unicode emojis');
  assert.doesNotMatch(raw,/HMK|wholesale|\$1\.90|example\.com|@seller|https?:/i,'Zero supplier or non-$0.00 price leaks');
  assert.ok(draft.en.features.length>=1,'English features extracted');
  assert.ok(draft.en.exclusions.length>=1,'Exclusions extracted');
  assert.ok(draft.en.warnings.length>=1,'Lite warning extracted');
  assert.ok(draft.en.requirements.some(r=>r.icon==='card'&&/\$0\.00/.test(r.text)),'$0.00 verification card note preserved');
  assert.ok(draft.en.requirements.some(r=>r.icon==='clock'),'Redeem window icon classified');
  assert.ok(draft.en.requirements.some(r=>r.icon==='bell'),'Cancel reminder icon classified');
  assert.ok(draft.ar.warnings.length>=1&&draft.ar.exclusions.length>=1,'Arabic Lite warning & exclusion included');
  assert.ok(draft.ar.warrantyLine&&draft.en.warrantyLine);
});
