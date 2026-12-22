'use strict';
const {fmtUsdt}=require('./db.cjs');
const {arCount}=require('./descriptions.cjs');
const {navigation}=require('./brands.cjs');

// Plain-text fallback roles (no standard Unicode emoji in labels, buttons or fallbacks).
const icons={
  wallet:'',withdraw:'',bot:'',api:'',gift:'',settings:'',search:'',ticket:'',
  binance:'',bybit:'',coin:'',card:'',web:'',identity:'',balance:'',
  soon:'',check:'',lang_ar:'',lang_en:'',lang_fr:''
};
for(const k of Object.keys(navigation))icons[k]='';

// 100% ANIMATED (tgs_anim / webm_video) vibrant custom emoji IDs verified in bundled telegram_emojis.json.
const premium={
  ...navigation,
  wallet:'5278535688915012421',    // Animated Blue Wallet
  withdraw:'5445355530111437729',  // Animated Withdraw / Outgoing Arrow Tray
  bot:'5310170944843579391',       // Bot Mascot (webm_video)
  api:'5193177581888755275',       // Laptop with Gold Dollar Coin (tgs_anim)
  gift:'5332724926216428039',      // Referral User Network Nodes (tgs_anim)
  settings:'5418090107053832263',  // System Settings (tgs_anim)
  search:'5379999674193172777',    // Golden Spyglass Telescope (tgs_anim)
  ticket:'5303138782004924588',    // TON Crypto Chat Bubbles (tgs_anim)
  binance:'6039582908555992947',   // Binance Official Animated Badge
  bybit:'6039801591110837135',     // Bybit Official Animated Badge
  coin:'6039754827506918138',      // Tether USDT Official Animated Badge
  baridi:'6042014083383828495',    // BaridiMob Official Animated Logo
  redot:'6039883573446584060',     // RedotPay Official Animated Logo
  card:'5445353829304387411',      // Blue Bank Credit Card (tgs_anim)
  web:'5224450179368767019',       // Global Transfer Earth (tgs_anim)
  star:'5278362086336908780'       // Gold Star (tgs_anim)
};

// Telegram MessageEntity custom_emoji slots require a single placeholder character while premium=true;
// renderMessage(view, false) strips all decoration slots completely for plain-text fallback.
const SLOT={
  welcome:'\uD83D\uDC51',
  verified:'\u2705',
  shop:'\uD83D\uDECD\uFE0F',
  bag:'\uD83D\uDECD\uFE0F',
  buy:'\uD83D\uDED2',
  orders:'\uD83D\uDCCB',
  receipt:'\uD83E\uDDFE',
  profile:'\uD83D\uDC64',
  identity:'\uD83E\uDEAA',
  username:'\uD83D\uDCAC',
  wallet:'\uD83D\uDC5B',
  balance:'\uD83D\uDCB0',
  price:'\uD83D\uDCB0',
  box:'\uD83D\uDCE6',
  tag:'\uD83C\uDFF7\uFE0F',
  chart:'\uD83D\uDCCA',
  diamond:'\uD83D\uDC8E',
  sparkle:'\u2728',
  rocket:'\uD83D\uDE80',
  bank:'\uD83C\uDFE6',
  confetti:'\uD83C\uDF89',
  more:'\uD83D\uDCE6',
  search:'\uD83D\uDD0D',
  settings:'\u2699\uFE0F',
  language:'\uD83C\uDF10',
  help:'\uD83D\uDCE9',
  info:'\u2139\uFE0F',
  guide:'\uD83D\uDCA1',
  faq:'\u2753',
  shield:'\uD83D\uDEE1\uFE0F',
  hidden_amount:'\uD83D\uDCB2',
  bolt:'\u26A1',
  clock:'\u23F0',
  region:'\uD83C\uDF0D',
  alert:'\u26A0\uFE0F',
  bullet:'\uD83D\uDD39',
  dot_green:'\uD83D\uDFE2',
  dot_blue:'\uD83D\uDD35',
  dot_red:'\uD83D\uDD34',
  check:'\u2705',
  soon:'\u23F3',
  deposit:'\uD83D\uDCE5',
  withdraw:'\uD83D\uDCE4',
  baridi:'\uD83D\uDCB3',
  redot:'\uD83D\uDCB3',
  binance:'\uD83D\uDCB3',
  coin:'\uD83E\uDE99',
  card:'\uD83D\uDCB3',
  trc20:'\uD83E\uDE99',
  bep20:'\uD83E\uDE99',
  aptos:'\uD83D\uDD17',
  fire:'\uD83D\uDD25',
  star:'\u2B50',
  bell:'\uD83D\uDD14',
  bell_off:'\uD83D\uDD15',
  channel:'\uD83D\uDCE2',
  price_drop:'\u26A1',
  restock:'\u2795',
  plus:'\u2795',
  stock_bars:'\uD83D\uDCCA',
  dollar:'\uD83D\uDCB2',
  discount:'\uD83C\uDFF7\uFE0F',
  arrow_down:'\u2B07\uFE0F',
  hourglass:'\u23F3'
};

const translations={
 'Home':'القائمة الرئيسية','All brands':'كل العلامات','More products':'منتجات أخرى','Demo shop':'تجربة الشراء',
 'Previous':'السابق','Next':'التالي','Back':'رجوع','Shop paused':'المتجر متوقف مؤقتًا','Details':'التفاصيل',
 'Manual delivery':'تسليم يدوي','Instant delivery':'تسليم تلقائي فوري','May wait for stock':'تسليم تلقائي (قد يتأخر قليلًا)',
 'Warranty · ':'الضمان · ',' days':' يومًا','The collection':'تجربة الشراء','Choose a pack for details.':'اختر منتجًا تجريبيًا لعرض التفاصيل.',
 'Shop paused or empty.':'لا توجد منتجات حاليًا.','No real charge':'لن يُخصم أي مبلغ','Simulate order':'تجربة الطلب',
 'Order ':'طلب رقم ','Demo code':'رمز تجريبي','\nDelivery in progress…':'\nجارٍ التسليم…','Orders':'طلباتي',
 'Offer changed':'تغيّر العرض','Check price and availability.':'تحقق من السعر والتوفر.','Older':'الأقدم','Newer':'الأحدث',
 'Your orders':'طلباتي','Open a receipt to view your demo code.':'افتح أي طلب لعرض الإيصال ورمز التسليم التجريبي.','No orders yet.':'لا توجد طلبات حتى الآن.',
 ' plans · Choose a product':' عرضًا · اختر منتجًا','Delivered':'تم التسليم','Review':'قيد المراجعة','Pending':'قيد الانتظار','Cancelled':'ملغى',
 'Coming soon':'قريبًا','Out of stock':'نفد المخزون','Available':'متوفر','Search':'بحث','Choose a product':'اختر منتجًا','All products':'المتجر · كل المنتجات',
 'Total':'إجمالي العروض','No results':'لا توجد نتائج مطابقة','Type a product name':'اكتب اسم المنتج أو العلامة التجارية',
 'Access restricted':'الوصول مقيد','Contact support for assistance.':'تواصل مع الدعم للمساعدة.',
 'Order under verification.':'الطلب قيد المراجعة والتحقق عبر الفريق.','No real charge was made.':'لم يتم خصم أي مبلغ.',
 'Price':'السعر','Status':'الحالة',
 'Current balance':'الرصيد الحالي','Choose a top-up method':'اختر طريقة الشحن',
 'Choose USDT network':'اختر شبكة USDT','Verify payment':'تأكيد الدفع','Verify deposit':'تأكيد الإيداع',
 'Top-up credited':'تم شحن الرصيد بنجاح','New balance':'الرصيد الجديد','Amount':'المبلغ',
 'Verification failed':'تعذّر التحقق','Deposit pending':'الإيداع قيد التأكيد'
};
const frTranslations={
 'Delivered':'Livré','Review':'En révision','Pending':'En attente','Cancelled':'Annulé'
};

function translate(lang){
  return (en,fr,ar)=>lang==='ar'?(ar??translations[en]??en):lang==='fr'?(fr??frTranslations[en]??en):en;
}
function isoLtr(val,lang){
  return lang==='ar'?'\u2066'+String(val)+'\u2069':String(val);
}
function plansHeading(count,lang){
  if(lang==='ar')return arCount(count,'عرض واحد','عرضان','عروض','عرضًا')+' · اختر باقة لعرض السعر والوصف الكامل';
  if(lang==='fr')return count+(count===1?' offre':' offres')+' · Choisis une formule pour prix & détails';
  return count+(count===1?' plan':' plans')+' · Tap any offer for price & full details';
}

// Fluent UTF-16 entity builder supporting bold, italic, code, text_link,
// blockquote, expandable_blockquote and custom_emoji decoration slots.
function createDoc(rtl){
  let text='';
  const entities=[],decorations=[];
  const doc={
    add(s,type,attrs={}){
      const str=String(s??'');
      if(type&&str.length)entities.push({type,offset:text.length,length:str.length,...attrs});
      text+=str;
      return doc;
    },
    bold(s){return doc.add(s,'bold')},
    italic(s){return doc.add(s,'italic')},
    code(s){return doc.add(s,'code')},
    link(s,url){return doc.add(s,'text_link',{url})},
    icon(key,fallback='',noSpace=false){
      if(!key)return doc;
      const slot=SLOT[key]||'\u2B50';
      decorations.push({type:'custom_emoji',offset:text.length,length:slot.length,key,...(fallback?{fallback}:{})});
      text+=noSpace?slot:slot+' ';
      return doc;
    },
    nl(n=1){text+='\n'.repeat(n);return doc},
    hr(len=16){text+='━'.repeat(len);return doc},
    title(iconKey,heading,subtitle){
      if(rtl)text+='\u200F';
      if(iconKey)doc.icon(iconKey);
      doc.bold(heading);
      if(subtitle){doc.nl();if(rtl)text+='\u200F';doc.italic(subtitle)}
      return doc;
    },
    kv(iconKey,labelText,valText,valBold=true){
      if(rtl)text+='\u200F';
      if(iconKey)doc.icon(iconKey);
      doc.bold(labelText+': ');
      if(valBold)doc.bold(valText);else doc.add(valText);
      return doc;
    },
    block(fn,expandable=false){
      const start=text.length;
      if(rtl)text+='\u200F';
      fn(doc);
      const len=text.length-start;
      if(len>0)entities.push({type:expandable?'expandable_blockquote':'blockquote',offset:start,length:len});
      return doc;
    },
    build(buttons,extra={}){
      entities.sort((a,b)=>a.offset-b.offset||b.length-a.length);
      return {text,buttons,entities,decorations,rtl,...extra};
    }
  };
  return doc;
}

function decoratedPage({title,titleIcon,subtitle,body,bodyIcon,buttons,rtl,blockquoteRange}){
  const doc=createDoc(rtl);
  doc.title(titleIcon,title,subtitle);
  doc.nl(2);
  const bodyStart=doc.build([]).text.length;
  if(bodyIcon)doc.icon(bodyIcon);
  doc.add(body);
  const built=doc.build(buttons);
  if(blockquoteRange){
    const [start,len]=blockquoteRange(bodyStart,built.text);
    if(len>0){
      built.entities.push({type:'blockquote',offset:start,length:len});
      built.entities.sort((a,b)=>a.offset-b.offset||b.length-a.length);
    }
  }
  return built;
}

function menu({route,id,user,lang,l,btn,home,rows,spent,balanceCents=0,topupsEnabled=false,binanceMethods={},bybitEnabled=false,bybitMethods={},baridiReady=false,withdrawalsEnabled=false,paused,support,maintenanceNote,blocked,notifEnabled=true}){
  const rtl=lang==='ar';
  const ltr=s=>isoLtr(s,lang);
  const soon=l('Coming soon','Bientôt');
  const label={
    wallet:l('Wallet','Portefeuille','المحفظة'),
    withdraw:l('Withdraw assets','Retirer des actifs','سحب أموالي'),
    profile:l('My account','Mon compte','حسابي'),
    api:l('Reseller API','API revendeur','واجهة الموزّعين API'),
    gift:l('Referrals','Parrainage','الإحالة'),
    settings:l('Settings','Paramètres','الإعدادات'),
    help:l('Guide & Support','Guide & Aide','الدليل والدعم'),
    ticket:l('New ticket','Nouveau ticket','تذكرة جديدة'),
    direct:l('Direct support','Contact direct','التواصل المباشر'),
    web:l('Website','Site web','الموقع'),
    binance:'Binance Pay',
    bybit:'Bybit',
    coin:'USDT',
    baridi:'BaridiMob',
    redot:'RedotPay',
    code:l('Redeem code','Code cadeau','كود شحن'),
    email:l('Link email','Associer un e-mail','ربط البريد الإلكتروني'),
    statement:l('Transaction history','Historique','كشف الحساب'),
    account:l('Web account','Compte web','حسابي على الموقع')
  };

  if(blocked){
    const doc=createDoc(rtl);
    doc.title('alert',l('Access restricted','Accès restreint'));
    doc.nl(2).block(d=>d.icon('info').add(support?ltr(support):l('Contact support for assistance.','Contacte l’assistance pour obtenir de l’aide.')));
    return doc.build([]);
  }

  const anyTopup=topupsEnabled||bybitEnabled;
  const later=(key,icon=key,style='primary')=>btn(icon,label[key]+' · '+soon,'soon:'+key,style);
  const name=[user?.first_name,user?.last_name].filter(Boolean).join(' ').replace(/[\u0000-\u001f\u007f]+/g,' ').trim().slice(0,100)||l('Guest','Visiteur','زائر');
  const handle=/^[a-z0-9_]{1,32}$/i.test(user?.username||'')?'@'+user.username:'—';
  const isProfile=route==='profile';

  if(isProfile){
    const doc=createDoc(rtl);
    doc.title('profile',label.profile);
    doc.nl().kv('balance',l('Balance','Solde','الرصيد'),anyTopup||balanceCents>0?ltr(fmtUsdt(balanceCents)):soon);
    doc.nl(2).block(d=>{
      d.kv('orders',l('Orders','Commandes','الطلبات'),String(rows.length));
      d.nl().kv('box',l('Total Spent','Total dépensé','المصروف'),ltr(fmtUsdt(spent)));
      d.nl().kv('gift',l('Referrals','Parrainage','الإحالة'),soon,false);
      d.nl().kv('verified',l('Account Tier','Statut','الحالة'),l('VEXO SUB Member','Membre VEXO SUB','عضو في VEXO SUB'),false);
    });
    doc.nl(2).block(d=>{
      d.icon('profile').bold(name);
      if(handle!=='—'){
        d.add('  ·  ');
        if(rtl)d.add('\u2066');
        d.link(handle,'https://t.me/'+handle.slice(1));
        if(rtl)d.add('\u2069');
      }
      d.nl().icon('identity').bold(l('ID','Identifiant','المعرّف')+'  ');
      if(rtl&&user?.id)d.add('\u2066');
      d.code(String(user?.id||'—'));
      if(rtl&&user?.id)d.add('\u2069');
    });
    doc.nl(2).icon('shield').italic(l(
      'All order receipts remain saved in Orders.',
      'Tous tes reçus restent enregistrés dans Commandes.',
      'جميع إيصالات طلباتك محفوظة في قسم «طلباتي».'
    ));
    return doc.build([
      [btn('orders',l('Orders','Commandes'),'orders','success'),later('statement','receipt','primary')],
      [later('email','help','primary'),later('account','web','primary')],
      home
    ]);
  }

  if(['home','/start','lang'].includes(route)){
    const doc=createDoc(rtl);
    doc.title(
      'shop',
      l('Welcome to VEXO SUB','Bienvenue chez VEXO SUB','أهلًا بك في VEXO SUB'),
      l('Your gateway to digital subscriptions — instant delivery 24/7','Votre accès aux abonnements numériques — livraison instantanée 24/7','بوابتك إلى الاشتراكات الرقمية — تسليم تلقائي سريع على مدار الساعة')
    );
    doc.nl(2);
    doc.block(d=>{
      d.icon('profile').bold(l('Account info','Informations du compte','معلومات الحساب'));
      d.nl().icon('identity').bold(l('ID','Identifiant','المعرّف')+': ');
      if(rtl&&user?.id)d.add('\u2066');
      d.code(String(user?.id||'—'));
      if(rtl&&user?.id)d.add('\u2069');
      d.nl().icon('profile').bold(l('Name','Nom','الاسم')+': ').add(name);
      if(handle!=='—'){
        d.nl().icon('mail').bold(l('Username','Pseudo','اليوزر')+': ');
        if(rtl)d.add('\u2066');
        d.link(handle,'https://t.me/'+handle.slice(1));
        if(rtl)d.add('\u2069');
      }
      d.nl().icon('dollar').bold(l('Balance','Solde','الرصيد')+': ').bold(anyTopup||balanceCents>0?ltr(fmtUsdt(balanceCents)):soon);
      d.nl().icon('bolt').add(l('Instant delivery · USDT & BaridiMob','Livraison auto · USDT & BaridiMob','تسليم فوري تلقائي · شحن USDT و BaridiMob'));
    });
    doc.nl(2);
    if(paused){
      doc.icon('alert').add(maintenanceNote||l('Shop paused','Boutique en pause'));
    }else{
      doc.add(rtl?'\u200F':'').bold(l('Choose from the menu below','Choisis une option ci-dessous','اختر من القائمة بالأسفل')).add(' ').icon('arrow_down','',true);
    }
    const buttons=[
      [btn('shop',l('Store','Boutique','المتجر'),'shop','primary')],
      [btn('wallet',label.wallet,'wallet','success'),btn('profile',label.profile,'profile','success')],
      [withdrawalsEnabled?btn('withdraw',label.withdraw,'withdraw','primary'):later('withdraw','withdraw','primary')],
      [later('gift','gift','primary'),later('api','api','primary')],
      [btn('help',label.help,'help','success'),btn('settings',label.settings,'settings','danger')]
    ];
    return doc.build(buttons,{welcome:true,banner:'/assets/welcome-banner.jpg'});
  }

  if(route==='settings'){
    const langName=({ar:'العربية',en:'English',fr:'Français'})[lang];
    const doc=createDoc(rtl);
    doc.title('settings',label.settings,l('Choose your storefront language and alert preferences.','Choisis la langue et tes préférences d’alertes.','اختر لغة واجهة المتجر وإعدادات إشعارات العروض والخصومات.'));
    doc.nl(2);
    doc.block(d=>{
      d.kv('language',l('Language','Langue','اللغة الحالية'),langName);
      d.nl().kv(
        notifEnabled?'bell':'bell_off',
        l('Restock & Drop Alerts','Alertes réassort & promos','إشعارات التجديد والخصومات'),
        notifEnabled?l('Enabled','Activées','مفعّلة'):l('Muted','Désactivées','متوقفة')
      );
      d.nl().icon('info').add(l(
        'Menus, product descriptions and warranty labels switch immediately. You can mute DM alerts anytime.',
        'Les menus et fiches changent immédiatement. Tu peux couper les alertes privées à tout moment.',
        'تتحدّث القوائم والأوصاف والضمان فورًا، ويمكنك تفعيل أو إيقاف إشعارات الخاص في أي وقت.'
      ));
    });
    const alertLabel=l('Restock & Drop Alerts: ','Alertes promos : ','إشعارات العروض: ')+
      (notifEnabled?l('ON','ACTIF','مفعّلة'):l('OFF','INACTIF','متوقفة'));
    return doc.build([
      [btn('lang_ar','العربية','lang:ar',lang==='ar'?'success':'primary'),btn('lang_en','English','lang:en',lang==='en'?'success':'primary')],
      [btn('lang_fr','Français','lang:fr',lang==='fr'?'success':'primary')],
      [btn(notifEnabled?'bell':'bell_off',alertLabel,'notif:toggle',notifEnabled?'success':'danger')],
      home
    ]);
  }

  if(route==='wallet'){
    const hasPay=topupsEnabled&&binanceMethods.binance_pay;
    const hasBybit=bybitEnabled&&bybitMethods.bybit;
    const hasChain=topupsEnabled&&(binanceMethods.usdt_trc20||binanceMethods.usdt_bep20||binanceMethods.usdt_aptos);
    const anyTopup=topupsEnabled||bybitEnabled;
    const doc=createDoc(rtl);
    doc.title('wallet',label.wallet);
    doc.nl().kv('balance',l('Balance','Solde','الرصيد'),anyTopup||balanceCents>0?ltr(fmtUsdt(balanceCents)):soon);
    doc.nl().kv('diamond',l('Total Spent','Total dépensé','إجمالي الإنفاق'),ltr(fmtUsdt(spent)));
    if(anyTopup){
      doc.nl().italic(l('Minimum top-up: ','Dépôt minimum : ','الحد الأدنى للشحن: ')+ltr('$0.10 USDT'));
    }
    doc.nl(2).icon('deposit').bold(anyTopup||baridiReady
      ?l('Choose a payment method:','Choisis une méthode de paiement :','اختر طريقة الشحن:')
      :l('Top-ups (USDT)','Recharges (USDT)','شحن المحفظة (USDT)')+' · '+soon);
    const walletRows=[
      [hasPay?btn('binance',label.binance+' · 0% Fee','topup:binance_pay','primary'):later('binance','binance','primary')],
      [hasBybit?btn('bybit',label.bybit+' · Internal','topup:bybit','primary'):later('bybit','bybit','primary')],
      [hasChain?btn('coin','USDT (TRC20 · BEP20 · Aptos)','topup:usdt','primary'):later('coin','coin','primary')],
      [baridiReady?btn('baridi',label.baridi+' · DZD','topup:baridimob','primary'):later('baridi','baridi','primary')],
      [later('redot','redot','primary')],
      [btn('confetti',label.code,'redeem:start','primary')],
      [later('statement','receipt','primary')],
      [btn('home',l('Home','Accueil','القائمة الرئيسية'),'home','danger')]
    ];
    return doc.build(walletRows);
  }

  if(route==='help'||route==='guide'){
    const doc=createDoc(rtl);
    doc.title('help',label.help,l('Everything you need to browse, top up and order smoothly.','Tout pour explorer, recharger et commander facilement.','دليلك الكامل لفهم الشراء والألوان والشحن والضمان.'));
    doc.nl(2);
    doc.block(d=>{
      d.icon('shop').bold(l('Order in 3 simple steps','Commander en 3 étapes','الطلب في 3 خطوات بسيطة'));
      d.nl().icon('sparkle').add(l('1. Open Store and pick a brand or use Search.','1. Ouvre Boutique, choisis une marque ou utilise la recherche.','1. افتح المتجر واختر علامة تجارية أو استخدم البحث.'));
      d.nl().icon('sparkle').add(l('2. Tap any product to read USDT price, full description & warranty.','2. Clique sur un produit pour lire prix USDT, fiche & garantie.','2. اضغط على أي منتج لقراءة السعر والوصف الكامل ونوع التسليم والضمان.'));
      d.nl().icon('sparkle').add(l('3. Confirm your order and view your receipt anytime under Orders.','3. Confirme puis retrouve ton reçu à tout moment dans Commandes.','3. أكّد الطلب وتابع الإيصال ورمز التسليم في أي وقت من «طلباتي».'));
    });
    doc.nl(2);
    doc.block(d=>{
      d.icon('info').bold(l('Button color guide','Code couleur des boutons','دليل ألوان الأزرار'));
      d.nl().icon('dot_green').bold(l('Green: ','Vert : ','الأخضر: '))
        .add(l('In stock · instant automatic delivery.','En stock · livraison automatique instantanée.','متوفر · تسليم تلقائي فوري بعد الطلب.'));
      d.nl().icon('dot_blue').bold(l('Blue: ','Bleu : ','الأزرق: '))
        .add(l('Brand categories, or in-stock manual delivery by our team.','Marques, ou offre en stock livrée manuellement.','أقسام العلامات التجارية، أو منتج متوفر بتسليم يدوي.'));
      d.nl().icon('dot_red').bold(l('Red: ','Rouge : ','الأحمر: '))
        .add(l('Out of stock temporarily (tap to view description).','En rupture temporaire (cliquer pour la fiche).','نفد المخزون مؤقتًا (اضغط لقراءة الوصف الكامل).'));
    });
    doc.nl(2);
    doc.block(d=>{
      d.icon('faq').bold(l('FAQ & Warranty (tap to open)','FAQ & Garantie (cliquer)','أسئلة شائعة حول الشحن والضمان (اضغط)'));
      d.nl().icon('sparkle').bold(l('Payment methods? ','Moyens de paiement ? ','طرق الشحن المتاحة؟ '))
        .add(l('Binance Pay (0% fee), Bybit Internal, USDT (TRC20/BEP20/Aptos), and BaridiMob (DZD).','Binance Pay (0 %), Bybit, USDT (TRC20/BEP20/Aptos) et BaridiMob (DZD).','Binance Pay (0% رسوم)، Bybit، شبكات USDT، و BaridiMob بالدينار الجزائري.'));
      d.nl().icon('sparkle').bold(l('Where is the warranty? ','Où voir la garantie ? ','أين يظهر الضمان؟ '))
        .add(l('Clearly stated on every product page before checkout.','Affichée clairement sur chaque fiche avant commande.','يظهر بوضوح في بطاقة كل منتج قبل إتمام الطلب.'));
      d.nl().icon('sparkle').bold(l('Why are some items red? ','Pourquoi certains produits sont rouges ? ','لماذا بعض المنتجات حمراء؟ '))
        .add(l('Stock is temporarily 0; they turn green automatically once restocked.','Stock temporairement à 0 ; redeviennent verts dès le réassort.','المخزون 0 حاليًا، وتعود خضراء تلقائيًا فور توفر المخزون.'));
    },true);
    doc.nl(2);
    if(support){
      doc.icon('help').bold(l('Direct support: ','Contact direct : ','الدعم المباشر: '));
      if(/^@[a-z0-9_]{3,32}$/i.test(support)){
        if(rtl)doc.add('\u2066');
        doc.link(support,'https://t.me/'+support.slice(1));
        if(rtl)doc.add('\u2069');
      }else{
        doc.bold(ltr(support));
      }
    }else{
      doc.icon('soon').add(l('Support tickets','Tickets','تذاكر الدعم')+' · '+soon);
    }
    return doc.build([
      [btn('shop',l('Store','Boutique','المتجر'),'shop','primary'),btn('wallet',label.wallet,'wallet','success')],
      [btn('orders',l('Orders','Commandes'),'orders','success'),later('ticket','ticket','primary')],
      ...support?[]:[[later('direct','help','primary')]],
      home
    ]);
  }

  if(route==='soon'){
    const parent=['web','binance','bybit','coin','baridi','redot','code','statement'].includes(id)?'wallet':['ticket','direct'].includes(id)?'help':['email','account'].includes(id)?'profile':'home';
    const doc=createDoc(rtl);
    doc.title('soon',Object.hasOwn(label,id)?label[id]:'VEXO SUB');
    doc.nl(2);
    doc.block(d=>{
      d.icon('info').bold(soon);
      d.nl().add(l(
        'This section is being prepared and will open soon in VEXO SUB.',
        'Cette section est en préparation et sera bientôt disponible sur VEXO SUB.',
        'هذا القسم قيد التجهيز وسيتم تفعيله قريبًا داخل متجر VEXO SUB.'
      ));
    });
    return doc.build(parent==='home'?[home]:[[btn('back',l('Back','Retour'),parent,'primary')],home]);
  }
}

module.exports={menu,translate,icons,premium,createDoc,decoratedPage,isoLtr,plansHeading,SLOT};
