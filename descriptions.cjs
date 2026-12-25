'use strict';
// Sanitized VEXO SUB-only structured product extractor & 100% native AR/EN/FR description generator.
// Treats all supplier text strictly as untrusted data: strips HTML, Unicode emojis,
// supplier brands, handles, URLs, domains, reseller notes and internal references.
const {clean}=require('./routing.cjs');
const {SUPPLIER_BLOCKLIST_RE,BARE_DOMAIN_RE,EMOJI_RE,cleanMultiline}=require('./shared.cjs');

const SUPPLIER_LINE_RE=/\b(?:reseller|resale|wholesale|our\s+cost|your\s+cost|buy\s+price|bulk\s+(?:orders?|discounts?)|message\s+(?:us|@)|contact\s+(?:us|support|admin)|whatsapp|telegram\s+(?:group|channel)|join\s+(?:our|us)|supplier\s+says|aibusters|ganibot|assm|storebat|ventebot|hmk|digit[\s._-]*spot|zzgram\.com|toolverio(?:bot)?|qxr|tiger[\s._-]*(?:store|global|support)|crowmail|amigopost|dongvanfb|hitools|generator\.email|luuvan|tmpmails|haiproxy|2fa\.live|g9key|lemonycoconut|telegra\.ph|api-mail|00969600|drive\.google|video\s+guide|activation\s+website|open\s+guide|example:|suppose\s+your\s+order|inbox\s+links?\s+would|if\s+this\s+happens,\s+visit|on,\s+enter\s+the\s+provided)\b/i;
const PHONE_RE=/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]\d{3,4}\b|\b\d{10,15}\b/;
const EMAIL_RE=/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi;
const HTML_TAG_RE=/<[^>]*>/g;

function decodeHtmlEntities(str){
  return str
    .replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
    .replace(/&quot;/gi,'"').replace(/&#39;|&rsquo;|&lsquo;/gi,"'")
    .replace(/&ldquo;|&rdquo;/gi,'"').replace(/&ndash;/gi,'–').replace(/&mdash;/gi,'—')
    .replace(/&#x([0-9a-f]{1,4});/gi,(_,h)=>{const cp=parseInt(h,16);return cp>=32&&cp<0xD800?String.fromCharCode(cp):' '})
    .replace(/&#(\d{1,5});/g,(_,d)=>{const cp=Number(d);return cp>=32&&cp<0xD800?String.fromCharCode(cp):' '});
}
function stripUnsafe(raw){
  return decodeHtmlEntities(
    String(raw??'').normalize('NFKC')
      .replace(/<br\s*\/?>/gi,'\n')
      .replace(/<\/(?:p|div|li|h[1-6])>/gi,'\n')
      .replace(HTML_TAG_RE,' ')
  )
    .replace(/(?:https?:\/\/|www\.|t\.me\/|@)\S+/gi,'')
    .replace(EMAIL_RE,'')
    .replace(BARE_DOMAIN_RE,'')
    .replace(SUPPLIER_BLOCKLIST_RE,'')
    .replace(EMOJI_RE,'');
}

function detectDuration(text){
  const s=String(text||'');
  const rangeM=s.match(/\b(\d{1,2})\s*[–-]\s*(\d{1,2})\s*(?:months?|mo|m)\b(?!\s*(?:tokens?|credits?)\b)/i);
  if(rangeM)return {kind:'range_m',a:Number(rangeM[1]),b:Number(rangeM[2])};
  const y=s.match(/\b(\d{1,2})\s*(?:years?|yrs?|yr|y)\b/i);
  if(y&&Number(y[1])>=1&&Number(y[1])<=10)return {kind:'m',n:Number(y[1])*12};
  const m=s.match(/\b(\d{1,2})\s*(?:months?|mo|m)\b(?!\s*(?:tokens?|credits?|requests?|chars?|views?|followers?|subs?|users?|api|msg|messages?|context|words?|calls?)\b)/i);
  if(m&&Number(m[1])>=1&&Number(m[1])<=36)return {kind:'m',n:Number(m[1])};
  const d=s.match(/\b(\d{1,3})\s*(?:days?|d)\b/i);
  if(d&&Number(d[1])>=1&&Number(d[1])<=365)return {kind:'d',n:Number(d[1])};
  return null;
}

function detectAccessType(text){
  const s=String(text||'').toLowerCase();
  if(/\b(?:cdk|activation\s+key|redeem\s+code|promo\s+code|voucher|coupon|license\s+key)\b/.test(s))return 'code';
  if(/\b(?:gift\s+link|activation\s+link|redeem\s*\/?\s*activation\s+link|invite\s+link|link\s+to\s+activate|\blink\b|invitation|invites?)\b/.test(s))return 'link';
  if(/\b(?:server\s+boost|discord\s+boost)\b/.test(s))return 'boost';
  if(/\b(?:api\s*key|\d+\s*(?:m|b)\s*tokens?|\$\s*\d+\s*api|\d+\s*\$\s*api)\b/.test(s)&&!/muse\s*ai/i.test(s))return 'api';
  if(/\b(?:ready\s+account|private\s+(?:pro\s+)?account|personal\s+account|email\s*[|:/]\s*pass|login\s*[|:/]\s*pass|account\s+for|gmail|outlook|hotmail|profiles?|pro\s+team\s+account|admin\s+dashboard)\b/.test(s))return 'account';
  return null;
}

function detectWarranty(text,warrantyDays){
  if(Number.isSafeInteger(warrantyDays)&&warrantyDays>0)return {kind:'days',n:warrantyDays};
  const s=String(text||'');
  if(/\b(?:full\s+warranty|\(fw\)|\bfw\b)\b/i.test(s))return {kind:'full'};
  const wDays=s.match(/(?:warranty[^.\n]{0,28}?(\d{1,3})\s*[-\s]?days?|\b(\d{1,3})\s*[-\s]?day\s+(?:replacement\s+)?warranty|\(w(\d{1,3})d\)|\((\d{1,3})dw\))/i);
  if(wDays){const n=Number(wDays[1]||wDays[2]||wDays[3]||wDays[4]);if(n>0&&n<=365)return {kind:'days',n}}
  const wMonths=s.match(/(?:warranty[^.\n]{0,28}?(\d{1,2})\s*[-\s]?months?|\b(\d{1,2})\s*[-\s]?month\s+(?:replacement\s+)?warranty|\(w(\d{1,2})m\)|\((\d{1,2})mw\))/i);
  if(wMonths){const n=Number(wMonths[1]||wMonths[2]||wMonths[3]||wMonths[4]);if(n>0&&n<=24)return {kind:'days',n:n*30}}
  const wHours=s.match(/(?:warranty[^.\n]{0,28}?(\d{1,2}(?:\.\d)?)\s*[-\s]?hours?|\(w(\d{1,2})h\))/i);
  if(wHours){const n=Number(wHours[1]||wHours[2]);if(n>0&&n<=72)return {kind:'hours',n}}
  if(/\b(?:no\s+warranty|without\s+warranty|\(nw\))\b/i.test(s))return {kind:'none'};
  if(/\b(?:first[-\s]?login\s+warranty|login\s+warranty|first\s+sign-?in|activation\s+warranty|activation\s+only)\b/i.test(s))return {kind:'login'};
  return null;
}

function detectRegion(text){
  const s=String(text||'');
  if(/\bglobal\b/i.test(s))return 'global';
  if(/\b(?:usa|us\s+region|united\s+states)\b/i.test(s))return 'usa';
  if(/\b(?:india|indian\s+vpn|·\s*in\b)\b/i.test(s))return 'india';
  if(/\b(?:canada|·\s*ca\b)\b/i.test(s))return 'canada';
  if(/\b(?:mexico|\bmx\b)\b/i.test(s))return 'mexico';
  if(/\b(?:mix(?:ed)?\s+countries|ip\s+mix)\b/i.test(s))return 'mix';
  return null;
}

function detectCardNote(text){
  const s=String(text||'');
  if(/\b(?:no\s+(?:payment\s+)?(?:card|method)\s+(?:is\s+)?(?:required|needed)|no\s+card)\b/i.test(s))return 'no_card';
  if(/\b(?:payment\s+method\s+is\s+required|bank\s+card\s+may\s+be\s+required|valid\s+card)\b/i.test(s))return 'card_req';
  return null;
}

function detectAttributes(combined){
  const s=String(combined||'');
  const attrs={};
  const tok=s.match(/\b(\d{1,4}(?:[.,]\d)?)\s*(billion|million|m|b|k)\s*(?:tokens?|credits?)\b/i);
  if(tok){
    const rawUnit=tok[2].toLowerCase();
    const kind=/credit/i.test(tok[0])?'credits':'tokens';
    const unit=rawUnit==='b'||rawUnit==='billion'?'B':rawUnit==='m'||rawUnit==='million'?'M':'K';
    attrs.quota={amount:tok[1],unit,kind};
  }else{
    const cr=s.match(/\b(\d{2,6}(?:,\d{3})*)\s*(credits?|tokens?)(?:\s*\/\s*month|\s+per\s+month)?\b/i);
    if(cr)attrs.quota={amount:cr[1],unit:'',kind:/credit/i.test(cr[2])?'credits':'tokens',monthly:/month/i.test(cr[0])};
  }
  const apiUsd=s.match(/(?:\$\s*(\d{2,4})|(\d{2,4})\s*\$)\s*api\b|\bapi\s*(?:\$\s*(\d{2,4})|(\d{2,4})\s*\$)/i);
  if(apiUsd)attrs.apiCreditUsd=Number(apiUsd[1]||apiUsd[2]||apiUsd[3]||apiUsd[4]);
  const seats=s.match(/\b(\d{1,4})\s*(?:x\s*)?(?:seats?|users?|devices?|profiles?|invitations?|invites?)\b/i);
  if(seats)attrs.seats={count:Number(seats[1]),kind:/profile/i.test(seats[0])?'profiles':/device/i.test(seats[0])?'devices':/invite|invitation/i.test(seats[0])?'invites':'seats'};
  const redeem=s.match(/\bredeem\s+(?:within|in)\s+(\d{1,2})\s*(hours?|days?)\b|\bvalid\s+for\s+(\d{1,2})\s*(hours?|days?)\b/i);
  if(redeem)attrs.redeemWindow={n:Number(redeem[1]||redeem[3]),unit:/hour/i.test(redeem[2]||redeem[4])?'hours':'days'};
  if(/\b4k\s*uhd\b|\buhd\b/i.test(s))attrs.uhd4k=true;
  if(/\bcertificates?\b/i.test(s))attrs.certificates=true;
  if(/\b2fa\b|\btwo[-\s]factor\b/i.test(s))attrs.has2fa=true;
  if(/\botp\b|\bemail\s+access\b|\bmailbox\b/i.test(s)&&!/inbox\s+access\s+is\s+not\s+included/i.test(s))attrs.inboxIncluded=true;
  if(/inbox\s+access\s+is\s+not\s+included|recovery\s+email\s+is\s+not\s+provided/i.test(s))attrs.noInbox=true;
  if(/\brenew\s+it\s+yourself\b/i.test(s))attrs.selfRenewable=true;
  if(/\bnever\s+had\s+a\s+subscription\b|\bnew\s+account\b/i.test(s))attrs.newAccountOnly=true;
  if(/\bedu\b|\beducational\b/i.test(s))attrs.edu=true;
  if(/\bprivate\b|\bpersonal\b/i.test(s))attrs.privateAccount=true;
  if(/\bteam\b|\borganization\b|\borg\+/i.test(s))attrs.teamAccess=true;
  const age=s.match(/\b(20\d{2})\s*[–-]\s*(20\d{2})\b/);
  if(age)attrs.accountAge=age[1]+'–'+age[2];
  return attrs;
}

function extractHighlights(rawDesc,cleanName){
  if(typeof rawDesc!=='string'||!rawDesc.trim())return [];
  const plain=stripUnsafe(rawDesc);
  const nameLower=String(cleanName||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const lines=plain.split(/\r?\n/)
    .map(l=>l.replace(/^[\s•·\-–—*▸\u25aa>]+/,'').replace(/\s+([.,!?;:])/g,'$1').replace(/\s+/g,' ').trim())
    .filter(Boolean);
  const out=[],seen=new Set();
  for(const line of lines){
    if(line.length<10||line.length>220)continue;
    if(SUPPLIER_LINE_RE.test(line))continue;
    if(PHONE_RE.test(line))continue;
    // Reject any line containing non-API dollar/USDT prices (prevents "$100 API credit - cost $5.00" bypass).
    if(/\$\s*\d+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?\s*usdt\b/i.test(line.replace(/\$\s*\d{2,4}\s*api\b/gi,'')))continue;
    if(/^\d+[.)]\s/.test(line))continue;
    if(/^(?:how\s+to|delivery(?:\s+format)?\s*:?$|about(?:\s+the\s+account)?\s*:?$|prepare\s+your|after\s+activation|usage\s+rules|important\s*:?$|note\s*:?$|product\s+(?:details|info)|why\s+choose|email\s+access\s*:?$|before\s+activation|by\s+purchasing|warranty\s*:?$|full\s+warranty\.?$|login\s+warranty\.?$|type\s*:|region\s*:|country\s*:|validity\s*:)/i.test(line))continue;
    if(/:\s*$/.test(line))continue;
    if(/email\s*[|:/-]+\s*(?:pass|email\s*pass|capcut)|login\s*[|:/-]+\s*pass|refresh_token|client_id|\|\s*2fa\b/i.test(line))continue;
    const normLine=line.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    if(!normLine||normLine===nameLower||(nameLower.length>=12&&nameLower.includes(normLine)))continue;
    const safe=clean(line).replace(/\s+([.,!?;:])/g,'$1').trim();
    if(!safe||safe.length<10)continue;
    const key=safe.toLowerCase();
    if(seen.has(key))continue;
    seen.add(key);
    out.push(safe);
    if(out.length>=5)break;
  }
  return out;
}

function extractSpec(offer){
  const name=clean(offer?.name||'');
  const rawDesc=typeof offer?.description==='string'?offer.description:'';
  const combined=name+'\n'+stripUnsafe(rawDesc);
  return {
    duration:detectDuration(combined),
    accessType:detectAccessType(combined),
    warranty:detectWarranty(combined,offer?.warranty_days),
    region:detectRegion(combined),
    card:detectCardNote(combined),
    attrs:detectAttributes(combined),
    highlights:extractHighlights(rawDesc,name)
  };
}

function arCount(n,one,two,few,many){
  if(n===1)return one;
  if(n===2)return two;
  if(n>=3&&n<=10)return n+' '+few;
  return n+' '+many;
}
function arDays(n){return arCount(n,'يوم واحد','يومان','أيام','يومًا')}
function arMonths(n){return arCount(n,'شهر واحد','شهران','أشهر','شهرًا')}
function arHours(n){return arCount(n,'ساعة واحدة','ساعتان','ساعات','ساعة')}

function formatDuration(d,lang){
  if(!d)return '';
  if(d.kind==='range_m'){
    if(lang==='ar')return d.a+'–'+d.b+' شهرًا';
    if(lang==='fr')return d.a+'–'+d.b+' mois';
    return d.a+'–'+d.b+' months';
  }
  if(d.kind==='m'){
    if(lang==='ar')return arMonths(d.n);
    if(lang==='fr')return d.n+' mois';
    return d.n+(d.n===1?' month':' months');
  }
  if(d.kind==='d'){
    if(lang==='ar')return arDays(d.n);
    if(lang==='fr')return d.n+(d.n===1?' jour':' jours');
    return d.n+(d.n===1?' day':' days');
  }
  return '';
}

function formatWarranty(w,lang){
  if(!w)return '';
  if(w.kind==='full')return lang==='ar'?'ضمان كامل طوال المدة':lang==='fr'?'Garantie complète':'Full warranty';
  if(w.kind==='none')return lang==='ar'?'بدون ضمان بعد التفعيل':lang==='fr'?'Sans garantie après activation':'No warranty after activation';
  if(w.kind==='login')return lang==='ar'?'ضمان عند أول تسجيل دخول / تفعيل':lang==='fr'?'Garantie au premier accès / activation':'First-login / activation warranty';
  if(w.kind==='hours')return lang==='ar'?arHours(w.n):lang==='fr'?w.n+' h':w.n+(w.n===1?' hour':' hours');
  if(w.kind==='days')return lang==='ar'?arDays(w.n):lang==='fr'?w.n+(w.n===1?' jour':' jours'):w.n+(w.n===1?' day':' days');
  return '';
}

const ACCESS_LABELS={
  account:{ar:'حساب جاهز',en:'Ready account',fr:'Compte prêt à l’emploi'},
  link:{ar:'رابط تفعيل / دعوة',en:'Activation / invite link',fr:'Lien d’activation / invitation'},
  code:{ar:'كود / قسيمة تفعيل',en:'Activation key / coupon',fr:'Code / coupon d’activation'},
  api:{ar:'مفتاح / رصيد API',en:'API key / credit',fr:'Clé / crédit API'},
  boost:{ar:'تعزيز خادم',en:'Server boost',fr:'Boost serveur'}
};
const REGION_LABELS={
  global:{ar:'عالمي',en:'Global',fr:'Mondial'},
  usa:{ar:'الولايات المتحدة',en:'USA',fr:'États-Unis'},
  india:{ar:'الهند',en:'India',fr:'Inde'},
  canada:{ar:'كندا',en:'Canada',fr:'Canada'},
  mexico:{ar:'المكسيك',en:'Mexico',fr:'Mexique'},
  mix:{ar:'دول متعددة',en:'Mixed regions',fr:'Régions variées'}
};
const CARD_LABELS={
  no_card:{ar:'لا يتطلب بطاقة بنكية',en:'No payment card required',fr:'Sans carte bancaire'},
  card_req:{ar:'يتطلب وسيلة دفع للتفعيل',en:'Payment method required to activate',fr:'Moyen de paiement requis pour activer'}
};

function nativeBullets({spec,manual,wait,input,warranty,lang}){
  const l=lang==='ar'||lang==='fr'?lang:'en';
  const s=spec||{};
  const a=s.attrs||{};
  const out=[];
  const dur=formatDuration(s.duration,l);

  if(a.apiCreditUsd){
    out.push(l==='ar'?'رصيد API بقيمة $'+a.apiCreditUsd+' جاهز للاستخدام المباشر':l==='fr'?'Crédit API de $'+a.apiCreditUsd+' prêt à l’emploi':'Includes $'+a.apiCreditUsd+' API credit ready for use');
  }
  if(a.quota){
    const uAr=a.quota.unit==='B'?' مليار':a.quota.unit==='M'?' مليون':a.quota.unit==='K'?' ألف':'';
    const uEn=a.quota.unit==='B'?' Billion':a.quota.unit==='M'?' Million':a.quota.unit==='K'?'K':'';
    const kAr=a.quota.kind==='credits'?'رصيد (Credits)':'توكن (Tokens)';
    const kEn=a.quota.kind==='credits'?'credits':'tokens';
    const kFr=a.quota.kind==='credits'?'crédits':'tokens';
    const moAr=a.quota.monthly?' شهريًا':'';
    const moEn=a.quota.monthly?' / month':'';
    const moFr=a.quota.monthly?' / mois':'';
    out.push(l==='ar'?'يشمل '+a.quota.amount+uAr+' '+kAr+moAr:l==='fr'?'Inclut '+a.quota.amount+uEn+' '+kFr+moFr:'Includes '+a.quota.amount+uEn+' '+kEn+moEn);
  }
  if(dur){
    out.push(l==='ar'?'مدة الاشتراك / الصلاحية: '+dur:l==='fr'?'Durée de validité : '+dur:'Plan validity: '+dur);
  }
  if(a.seats){
    const map={
      profiles:{ar:a.seats.count+' ملفات شخصية',en:a.seats.count+' user profiles',fr:a.seats.count+' profils'},
      devices:{ar:'يعمل حتى '+a.seats.count+' أجهزة',en:'Supports up to '+a.seats.count+' devices',fr:'Jusqu’à '+a.seats.count+' appareils'},
      invites:{ar:'يشمل '+a.seats.count+' دعوات للتفعيل',en:'Includes '+a.seats.count+' activation invites',fr:'Inclut '+a.seats.count+' invitations'},
      seats:{ar:'يشمل حتى '+a.seats.count+' مقاعد / مستخدمين',en:'Covers up to '+a.seats.count+' seats / users',fr:'Jusqu’à '+a.seats.count+' sièges / utilisateurs'}
    };
    out.push(map[a.seats.kind][l]);
  }
  if(a.uhd4k)out.push(l==='ar'?'دقة عرض فائقة 4K UHD':l==='fr'?'Qualité Ultra HD 4K':'Ultra HD 4K streaming quality');
  if(a.certificates)out.push(l==='ar'?'شامل الدورات والشهادات المعتمدة':l==='fr'?'Cours et certificats inclus':'Courses and verified certificates included');
  if(a.privateAccount)out.push(l==='ar'?'حساب شخصي خاص وجاهز للاستخدام':l==='fr'?'Compte privé prêt à l’emploi':'Private ready-to-use account');
  else if(a.teamAccess)out.push(l==='ar'?'وصول كامل عبر باقة الفريق / المؤسسة':l==='fr'?'Accès complet via espace Équipe / Org':'Full Team / Organization workspace access');
  if(a.edu)out.push(l==='ar'?'مفعّل على بريد تعليمي (EDU)':l==='fr'?'Activé avec compte éducatif (EDU)':'Educational (EDU) subscription access');
  if(a.selfRenewable)out.push(l==='ar'?'قابل للتجديد الذاتي بعد انتهاء المدة':l==='fr'?'Renouvelable par toi-même à la fin':'Self-renewable after initial term');
  if(a.accountAge)out.push(l==='ar'?'حساب قديم موثوق ('+a.accountAge+')':l==='fr'?'Compte ancien vérifié ('+a.accountAge+')':'Aged verified account ('+a.accountAge+')');
  if(a.inboxIncluded)out.push(l==='ar'?'يشمل بيانات الدخول والبريد الإلكتروني':l==='fr'?'Identifiants et accès boîte mail inclus':'Complete login and mailbox access included');
  if(a.has2fa)out.push(l==='ar'?'يدعم تسجيل الدخول بالتحقق الثنائي (2FA)':l==='fr'?'Connexion sécurisée avec 2FA':'Two-factor authentication (2FA) login');
  if(a.redeemWindow){
    const wAr=a.redeemWindow.unit==='hours'?arHours(a.redeemWindow.n):arDays(a.redeemWindow.n);
    const wEn=a.redeemWindow.n+' '+(a.redeemWindow.unit==='hours'?(a.redeemWindow.n===1?'hour':'hours'):(a.redeemWindow.n===1?'day':'days'));
    const wFr=a.redeemWindow.n+' '+(a.redeemWindow.unit==='hours'?'h':(a.redeemWindow.n===1?'jour':'jours'));
    out.push(l==='ar'?'يُرجى التفعيل خلال '+wAr+' من الشراء':l==='fr'?'À activer dans les '+wFr+' suivant l’achat':'Redeem within '+wEn+' of purchase');
  }
  if(a.newAccountOnly)out.push(l==='ar'?'مخصص للحسابات الجديدة أو التي لا تملك اشتراكًا سابقًا':l==='fr'?'Valable uniquement pour comptes sans abonnement préalable':'Eligible for accounts without a prior or active subscription');
  if(s.region&&REGION_LABELS[s.region]){
    out.push((l==='ar'?'المنطقة المدعومة: ':l==='fr'?'Région : ':'Region: ')+REGION_LABELS[s.region][l]);
  }
  if(s.card&&CARD_LABELS[s.card])out.push(CARD_LABELS[s.card][l]);
  if(a.noInbox)out.push(l==='ar'?'الدخول للتطبيق مباشرة بدون بريد استرداد':l==='fr'?'Accès direct sans boîte de récupération':'Direct app access (mailbox/recovery not included)');

  // Ensure delivery & warranty clarity is always represented
  if(input){
    out.push(l==='ar'?'يتطلب إدخال بيانات التفعيل قبل تأكيد الطلب':l==='fr'?'Informations requises avant confirmation':'Requires customer activation details before checkout');
  }else if(manual){
    out.push(l==='ar'?'تسليم وتفعيل يدوي سريع عبر فريق VEXO SUB':l==='fr'?'Livraison manuelle rapide par l’équipe VEXO SUB':'Fast manual fulfillment handled by the VEXO SUB team');
  }else if(wait){
    out.push(l==='ar'?'تسليم تلقائي (قد يستغرق وقتًا قصيرًا عند تجديد المخزون)':l==='fr'?'Livraison automatique (court délai possible en réassort)':'Automatic delivery (short refill wait possible)');
  }else{
    out.push(l==='ar'?'تسليم تلقائي فوري مباشرة بعد الطلب':l==='fr'?'Livraison automatique instantanée après commande':'Instant automatic delivery right after purchase');
  }

  const wText=formatWarranty(s.warranty||(warranty>0?{kind:'days',n:warranty}:null),l);
  if(wText){
    out.push((l==='ar'?'سياسة الضمان: ':l==='fr'?'Garantie : ':'Warranty: ')+wText);
  }

  // Deduplicate cleanly and cap at 6 concise native bullets
  const seen=new Set(),dedup=[];
  for(const item of out){
    const k=item.toLowerCase();
    if(!seen.has(k)){seen.add(k);dedup.push(item)}
    if(dedup.length>=6)break;
  }
  return dedup;
}

function describeFields({spec,manual,wait,input,warranty,lang}){
  const l=lang==='ar'||lang==='fr'?lang:'en';
  const s=spec||{};
  const delivText=input
    ?(l==='ar'?'يتطلب بيانات تفعيل قبل الطلب':l==='fr'?'Informations requises avant commande':'Customer input required before ordering')
    :manual
      ?(l==='ar'?'تسليم يدوي عبر الفريق':l==='fr'?'Livraison manuelle par l’équipe':'Manual team delivery')
      :wait
        ?(l==='ar'?'تسليم تلقائي (قد يتأخر قليلًا عند تجديد المخزون)':l==='fr'?'Livraison automatique (court délai possible)':'Auto delivery (short wait possible)')
        :(l==='ar'?'تسليم تلقائي فوري بعد الطلب':l==='fr'?'Livraison automatique instantanée':'Instant automatic delivery');
  const fields=[];
  if(s.accessType&&ACCESS_LABELS[s.accessType])fields.push({icon:'tag',label:l==='ar'?'النوع':l==='fr'?'Type':'Type',value:ACCESS_LABELS[s.accessType][l]});
  const dur=formatDuration(s.duration,l);
  if(dur)fields.push({icon:'clock',label:l==='ar'?'المدة':l==='fr'?'Durée':'Duration',value:dur});
  fields.push({icon:manual?'clock':'bolt',label:l==='ar'?'التسليم':l==='fr'?'Livraison':'Delivery',value:delivText});
  const wText=formatWarranty(s.warranty||(warranty>0?{kind:'days',n:warranty}:null),l);
  if(wText)fields.push({icon:'shield',label:l==='ar'?'الضمان':l==='fr'?'Garantie':'Warranty',value:wText});
  if(s.region&&REGION_LABELS[s.region])fields.push({icon:'region',label:l==='ar'?'المنطقة':l==='fr'?'Région':'Region',value:REGION_LABELS[s.region][l]});
  if(s.card&&CARD_LABELS[s.card])fields.push({icon:'card',label:l==='ar'?'التفعيل':l==='fr'?'Activation':'Activation',value:CARD_LABELS[s.card][l]});

  const native=nativeBullets({spec:s,manual,wait,input,warranty,lang:l});
  // For English, preserve clean extracted English highlights first (if non-empty) merged with native bullets;
  // for Arabic and French, use 100% native localized bullets (zero broken supplier English!).
  const highlights=l==='en'&&Array.isArray(s.highlights)&&s.highlights.length
    ?[...new Set([...s.highlights,...native])].slice(0,6)
    :native;

  return {
    fields,
    typeText:s.accessType&&ACCESS_LABELS[s.accessType]?ACCESS_LABELS[s.accessType][l]:'',
    durationText:dur,
    deliveryText:delivText,
    warrantyText:wText,
    regionText:s.region&&REGION_LABELS[s.region]?REGION_LABELS[s.region][l]:'',
    cardText:s.card&&CARD_LABELS[s.card]?CARD_LABELS[s.card][l]:'',
    nativeBullets:native,
    highlights
  };
}

function generateNativeDescription({spec,cleanTitle,manual,wait,input,warranty,lang}){
  const l=lang==='ar'||lang==='fr'?lang:'en';
  const info=describeFields({spec,manual,wait,input,warranty,lang:l});
  const intro=l==='ar'
    ?'احصل على '+cleanTitle+' جاهز للاستخدام مع تسليم سريع ودعم VEXO SUB.'
    :l==='fr'
      ?'Obtiens '+cleanTitle+' prêt à l’emploi avec livraison rapide VEXO SUB.'
      :'Get '+cleanTitle+' ready to use with fast VEXO SUB delivery.';
  return {
    intro,
    bullets:info.nativeBullets,
    info
  };
}

function formatTakilaCard({spec,manual,wait,input,warranty,lang,customDesc}){
  const l=lang==='ar'||lang==='fr'?lang:'en';
  const override=typeof customDesc==='string'?cleanMultiline(customDesc,500):'';
  if(override)return override;
  const {fields,highlights}=describeFields({spec,manual,wait,input,warranty,lang:l});
  let body=fields.map(f=>f.label+': '+f.value).join('\n');
  if(highlights.length){
    body+='\n\n'+(l==='ar'?'تفاصيل ومزايا المنتج':l==='fr'?'Détails & avantages':'Product highlights')+'\n'+highlights.map(x=>'• '+x).join('\n');
  }
  return body;
}

const REQ_ICONS=new Set(['mail','region','card','clock','bell','info','link','shield','check','cross','alert']);
function sanitizeCardLang(raw){
  if(!raw||typeof raw!=='object')return null;
  const sLine=(v,max=180)=>clean(stripUnsafe(String(v??''))).replace(/\s+/g,' ').trim().slice(0,max);
  const sList=arr=>Array.isArray(arr)?arr.map(x=>sLine(x,180)).filter(Boolean).slice(0,8):[];
  const sReqs=arr=>Array.isArray(arr)?arr.map(r=>{
    if(!r||typeof r!=='object')return null;
    const text=sLine(r.text,180);
    if(!text)return null;
    const icon=REQ_ICONS.has(String(r.icon||''))?String(r.icon):'info';
    return {icon,text};
  }).filter(Boolean).slice(0,8):[];
  const out={
    summary:sLine(raw.summary,160),
    accessLine:sLine(raw.accessLine,180),
    features:sList(raw.features),
    exclusions:sList(raw.exclusions),
    warnings:sList(raw.warnings),
    requirements:sReqs(raw.requirements),
    warrantyLine:sLine(raw.warrantyLine,140)
  };
  const hasAny=out.summary||out.accessLine||out.features.length||out.exclusions.length||out.warnings.length||out.requirements.length||out.warrantyLine;
  return hasAny?out:null;
}
function sanitizeStructuredDesc(raw){
  if(!raw||typeof raw!=='object')return null;
  const out={};
  for(const l of ['ar','en','fr']){
    const c=sanitizeCardLang(raw[l]);
    if(c)out[l]=c;
  }
  return Object.keys(out).length?out:null;
}

function classifyReqIcon(line){
  const s=String(line||'').toLowerCase();
  if(/\b(cancel|auto[-\s]?renew|before\s+the\s+end|remind|not\s+be\s+charged|is\s+not\s+charged)\b|ألغِ|إلغاء|تجديد|تُخصم/.test(s))return 'bell';
  if(/\b(gmail|email|e-mail|account|inbox|outlook|hotmail|fresh\s+account)\b|بريد|حساب/.test(s))return 'mail';
  if(/\b(vpn|country|region|usa|india|canada|proxy|ip)\b|منطقة|دولة|أمريكي/.test(s))return 'region';
  if(/\b(card|visa|mastercard|payment\s+method|billing|\$0\.00|0\.00\$)\b|بطاقة|دفع/.test(s))return 'card';
  if(/\b(within|hours?|minutes?|redeem\s+in|valid\s+for|expire)\b|ساعة|ساعات|ساعتين|خلال/.test(s))return 'clock';
  return 'info';
}

function buildStructuredForLang({spec,rawDesc,cleanTitle,manual,wait,input,warranty,lang}){
  const l=lang==='ar'||lang==='fr'?lang:'en';
  const s=spec||extractSpec({name:cleanTitle,description:rawDesc,warranty_days:warranty});
  const dur=formatDuration(s.duration,l);
  const title=clean(stripUnsafe(cleanTitle||''))||'VEXO SUB Product';
  const summary=dur
    ?(l==='ar'?title+' لمدة '+dur:l==='fr'?title+' pour '+dur:title+' for '+dur)
    :title;
  const accessLbl=s.accessType&&ACCESS_LABELS[s.accessType]?ACCESS_LABELS[s.accessType][l]:'';
  const accessLine=accessLbl
    ?(l==='ar'?accessLbl+(s.accessType==='link'?': يُطبَّق على حسابك الشخصي':''):l==='fr'?accessLbl+(s.accessType==='link'?' : appliqué à votre compte':''):accessLbl+(s.accessType==='link'?': applied to your own account':''))
    :(manual?(l==='ar'?'تفعيل يدوي عبر فريق VEXO SUB':l==='fr'?'Activation manuelle par VEXO SUB':'Manual activation by VEXO SUB'):(l==='ar'?'تسليم رقمي فوري':l==='fr'?'Livraison numérique instantanée':'Instant digital delivery'));

  const features=[],exclusions=[],warnings=[],requirements=[];
  const seen=new Set();
  const pushUnique=(arr,val)=>{
    const v=clean(stripUnsafe(val)).replace(/\s+/g,' ').trim();
    if(!v||v.length<4)return;
    const k=v.toLowerCase();
    if(seen.has(k))return;
    seen.add(k);
    arr.push(v.slice(0,180));
  };

  // Parse raw sanitized lines into features / exclusions / warnings / requirements
  const rawLines=stripUnsafe(rawDesc||'')
    .split(/\r?\n/)
    .map(line=>line.replace(/^[\s•·\-–—*▸\u25aa>]+/,'').replace(/\s+/g,' ').trim())
    .filter(line=>line.length>=6&&line.length<=190&&!SUPPLIER_LINE_RE.test(line)&&!PHONE_RE.test(line));

  for(const line of rawLines){
    // Block non-$0.00 price leaks from supplier notes
    const scrubbed=line.replace(/\$\s*0\.00\b|0\.00\s*\$/g,'').replace(/\$\s*\d{2,4}\s*api\b/gi,'');
    if(/\$\s*\d+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?\s*usdt\b/i.test(scrubbed))continue;
    if(/:\s*$/.test(line))continue;
    if(/^(?:warranty|delivery|type|region|country|note|important|how\s+to\s+activate)\s*:/i.test(line))continue;

    const isExcl=/\b(not\s+included|no\s+youtube\s+music|still\s+show\s+ads|without\s+|does\s+not\s+include|excludes?|not\s+full\s+premium|non\s+inclus)\b|غير\s+مشمول|تبقى\s+فيها\s+إعلانات/i.test(line);
    const isWarn=/\b(lite\s+plan|not\s+full|shared\s+account|do\s+not\s+change|warning|caution)\b|ليست\s+.*الكاملة|لا\s+تغيّر/i.test(line);
    const isReq=/\b(fresh\s+gmail|new\s+gmail|never\s+had|vpn\s+during|card\s+to\s+confirm|use\s+the\s+link\s+within|redeem\s+within|cancel\s+before|must\s+use|requires?|need(?:ed)?\s+to\s+activate)\b|للتفعيل|حساب\s+gmail|vpn|بطاقة|خلال\s+(?:\d+|ساعتين)|ألغِ\s+قبل/i.test(line);

    if(l==='en'){
      if(isWarn)pushUnique(warnings,line);
      else if(isExcl)pushUnique(exclusions,line);
      else if(isReq){
        const text=clean(stripUnsafe(line)).slice(0,180);
        if(text&&!seen.has(text.toLowerCase())){seen.add(text.toLowerCase());requirements.push({icon:classifyReqIcon(text),text})}
      }else if(features.length<6){
        pushUnique(features,line);
      }
    }
  }

  // Native localized bullets fill AR/FR (and enrich EN when raw desc is sparse)
  const native=nativeBullets({spec:s,manual,wait,input,warranty,lang:l});
  if(!features.length){
    for(const b of native){
      if(/ضمان|warranty|garantie/i.test(b))continue;
      if(/خلال|redeem within|à activer|بطاقة|card|carte|منطقة|region|région|جديدة|without a prior/i.test(b)){
        requirements.push({icon:classifyReqIcon(b),text:b});
      }else{
        pushUnique(features,b);
      }
    }
  }
  // Common detected requirements from extractSpec attributes
  const a=s.attrs||{};
  if(a.newAccountOnly&&!requirements.some(r=>r.icon==='mail')){
    requirements.push({icon:'mail',text:l==='ar'?'حساب جديد لم يسبق له الاشتراك أو التجربة المجانية':l==='fr'?'Compte neuf sans abonnement ni essai préalable':'A fresh account that never had a subscription or trial'});
  }
  if(s.region&&REGION_LABELS[s.region]&&!requirements.some(r=>r.icon==='region')){
    requirements.push({icon:'region',text:l==='ar'?'منطقة / VPN: '+REGION_LABELS[s.region].ar:l==='fr'?'Région / VPN : '+REGION_LABELS[s.region].fr:'Region / VPN: '+REGION_LABELS[s.region].en});
  }
  if(s.card==='card_req'&&!requirements.some(r=>r.icon==='card')){
    requirements.push({icon:'card',text:l==='ar'?'وسيلة دفع لتأكيد التفعيل':l==='fr'?'Moyen de paiement requis pour confirmer':'A payment card to confirm activation'});
  }
  if(a.redeemWindow&&!requirements.some(r=>r.icon==='clock')){
    const wTxt=a.redeemWindow.unit==='hours'
      ?(l==='ar'?arHours(a.redeemWindow.n):l==='fr'?a.redeemWindow.n+' h':a.redeemWindow.n+' hours')
      :(l==='ar'?arDays(a.redeemWindow.n):l==='fr'?a.redeemWindow.n+' jours':a.redeemWindow.n+' days');
    requirements.push({icon:'clock',text:l==='ar'?'استخدم الرابط أو الكود خلال '+wTxt+' من التسليم':l==='fr'?'Utiliser dans les '+wTxt+' après livraison':'Use within '+wTxt+' of delivery'});
  }
  if(/youtube\s+(?:premium\s+)?lite/i.test(title)&&!warnings.length){
    warnings.push(l==='ar'?'هذه باقة Lite — وليست Premium الكاملة':l==='fr'?'Offre Lite — pas la formule Premium complète':'This is the Lite plan — not full Premium');
    exclusions.push(l==='ar'?'YouTube Music غير مشمول':l==='fr'?'YouTube Music non inclus':'YouTube Music is NOT included');
    exclusions.push(l==='ar'?'الموسيقى والكليبات وShorts تبقى فيها إعلانات':l==='fr'?'La musique, les clips et Shorts affichent des pubs':'Music, music videos and Shorts still show ads');
  }

  const wText=formatWarranty(s.warranty||(warranty>0?{kind:'days',n:warranty}:null),l)
    ||(l==='ar'?'حتى التفعيل والفحص الأول بعد التسليم':l==='fr'?'Jusqu’à activation et première vérification':'Until activation and first check after delivery');
  return sanitizeCardLang({summary,accessLine,features,exclusions,warnings,requirements,warrantyLine:(l==='ar'?'الضمان: ':l==='fr'?'Garantie : ':'Warranty: ')+wText});
}

function rephraseToStructuredDraft({name,description,warrantyDays,manual,wait,input}){
  const rawDesc=typeof description==='string'?description:'';
  const spec=extractSpec({name,description:rawDesc,warranty_days:warrantyDays});
  const base={spec,rawDesc,cleanTitle:clean(stripUnsafe(name||'')),manual:Boolean(manual),wait:Boolean(wait),input:Boolean(input),warranty:warrantyDays};
  return sanitizeStructuredDesc({
    ar:buildStructuredForLang({...base,lang:'ar'}),
    en:buildStructuredForLang({...base,lang:'en'}),
    fr:buildStructuredForLang({...base,lang:'fr'})
  });
}

module.exports={
  extractSpec,describeFields,generateNativeDescription,nativeBullets,formatTakilaCard,
  sanitizeStructuredDesc,sanitizeCardLang,rephraseToStructuredDraft,classifyReqIcon,
  formatDuration,formatWarranty,arDays,arMonths,arHours,arCount,stripUnsafe
};
