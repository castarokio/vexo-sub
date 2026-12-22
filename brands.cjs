'use strict';
// Telegram custom emoji IDs are decimal strings. Keep their full precision.
// Plain text fallback only: no standard Unicode emoji in customer-facing labels or buttons.
// Every brand logo below is a verified animated custom emoji from bundled telegram_emojis.json.

// Core 18 flagship brand keys keep stable indices brand0..brand17 for backwards compatibility
// with saved admin overrides and existing product brand assignments; extended brands use brand18+.
const brandDefs=[
  // Core 0..17
  ['ChatGPT','6039449841879228393',[/\bchat\s*gpt\b/i]],
  ['Claude API','5798399307811922055',[/\bclaude\b/i]],
  ['Codex API','5798713493259559634',[/\bcodex\b/i]],
  ['Muse AI','5891219692881714411',[/\bmuse\s*ai\b/i]],
  ['Grok','6039843041840209509',[/\bgrok\b|\bxai\b/i]],
  ['ElevenLabs','6039575297873944195',[/\beleven\s*labs?\b|\beleven\s*reader\b/i]],
  ['Gamma','5773965999074188332',[/\bgamma\b/i]],
  ['CapCut','6041785475159563756',[/\bcap\s*cut\b/i]],
  ['Canva','6039719024659542735',[/\bcanva\b/i]],
  ['Autodesk','6039809103008636605',[/\bautodesk\b/i]],
  ['YouTube Premium','6239776067276513087',[/\byoutube\b/i]],
  ['Amazon Prime Video','6039504203280296029',[/\bamazon\s*prime\b|\bprime\s*video\b/i]],
  ['Spotify','6039425034148127030',[/\bspotify\b/i]],
  ['Crunchyroll','6041656832299113858',[/\bcrunchy\s*roll\b|ᴄʀᴜɴᴄʜʏʀᴏʟʟ/i]],
  ['Surfshark','6039503971352059456',[/\bsurfshark\b/i]],
  ['Proton VPN','6039865547468840880',[/\bproton\b/i]],
  ['Notion','6039334676626155763',[/\bnotion\b/i]],
  ['Duolingo','6039599465654918993',[/\bduolingo\b|\bdoulingo\b/i]],
  // Extended recognized brands (18+) — zero unclassified "more" pile
  ['Google Gemini','6039524497000767282',[/\bgemini\b|\bgoogle\s*ai\b|\bveo\s*3\b/i]],
  ['Telegram Premium','6087079590377820415',[/\btelegram\b/i]],
  ['Netflix','5246799187722400555',[/\bnetflix\b/i]],
  ['Adobe','5841720194795316129',[/\badobe\b/i]],
  ['Figma','6039330931414670538',[/\bfigma\b/i]],
  ['Gmail','5307602416961609760',[/\bgmail\b/i]],
  ['Outlook','5796683820564484775',[/\boutlook\b|\bhotmail\b/i]],
  ['Discord','5330533449218411847',[/\bdiscord\b/i]],
  ['Microsoft 365','6039723882267549436',[/\bms\s*office\b|\bmicrosoft\s*(?:office|365)\b|\boffice\s*365\b/i]],
  ['NordVPN','6039389647912575012',[/\bnord\s*vpn\b/i]],
  ['ExpressVPN','5852971140800062345',[/\bexpress\s*vpn\b/i]],
  ['HMA VPN','5771669024794484872',[/\bhma\b/i]],
  ['Coursera','6039430518821362916',[/\bcoursera\b/i]],
  ['Udemy','6039328388794031848',[/\budemy\b/i]],
  ['edX','5771485805784605979',[/\bedx\b/i]],
  ['LinkedIn','6039439452353339970',[/\blinkedin\b/i]],
  ['Lovable','6039566377226870814',[/\blovable\b/i]],
  ['Replit','6039752826052158218',[/\breplit\b/i]],
  ['Runway','5852599377020854972',[/\brunway\b/i]],
  ['Cursor','5852660838002861880',[/\bcursor\b/i]],
  ['Manus AI','5852798448755025762',[/\bmanus\b/i]],
  ['DeepSeek','5852778593121215328',[/\bdeepseek\b/i]],
  ['Kimi AI','5850725409775165659',[/\bkimi\b/i]],
  ['Wispr Flow','5852635003774575407',[/\bwispr\b/i]],
  ['Granola','5852517510649225789',[/\bgranola\b/i]],
  ['Pangram','5852626431019853070',[/\bpangram\b/i]],
  ['LangSmith','5852977557481202226',[/\blangsmith\b/i]],
  ['Magic Patterns','5852645260156477961',[/\bmagic\s*patterns\b/i]],
  ['Warp','5852737627723149743',[/\bwarp\b/i]],
  ['Railway','5852457475596361993',[/\brailway\b/i]],
  ['n8n','5852821276506203701',[/\bn8n\b/i]],
  ['Sentry','5852499970002789312',[/\bsentry\b/i]],
  ['PostHog','5852543886043390737',[/\bposthog\b/i]],
  ['Hostinger','5850345275104699954',[/\bhostinger\b/i]],
  ['Picsart','6039465647358878362',[/\bpicsart\b/i]],
  ['Photoroom','5852474449307115622',[/\bphotoroom\b/i]],
  ['Framer','5852840230196880172',[/\bframer\b/i]],
  ['Mobbin','5852592449238606047',[/\bmobbin\b/i]],
  ['Miro','6039453419586986600',[/\bmiro\b/i]],
  ['JetBrains','6039365909628330651',[/\bjetbrains\b/i]],
  ['GitHub','5852935818989020162',[/\bgithub\b/i]],
  ['Suno AI','5852442447505812822',[/\bsuno\b/i]],
  ['Grammarly','5771525207814578379',[/\bgrammarly\b/i]],
  ['Bolt','5773751839119909083',[/\bbolt\.new\b|\bbolt\s+pro\b/i]],
  ['Readwise','5852667405007856404',[/\breadwise\b/i]],
  ['Scribd','5850363086334076295',[/\bscribd\b/i]],
  ['Wordwall','5852650865088799112',[/\bwordwall\b/i]],
  ['Jam','5852584619513225402',[/\bjam\s+team\b|\bjam\b/i]],
  ['Supercut','5852553996396405076',[/\bsupercut\b/i]],
  ['TextExpander','5852486715733712887',[/\btextexpander\b/i]],
  ['Stripe','5852738813134119002',[/\bstripe\b/i]],
  ['Mercury','5852603294031028568',[/\bmercury\b/i]],
  ['Customer.io','5852865720827781711',[/\bcustomer\.io\b/i]],
  ['Fin AI','5850255613367428606',[/\bfin\s+(?:ai|ia)\b/i]],
  ['iLovePDF','6039753878319144456',[/\bilovepdf\b/i]],
  ['PDF2GO','5852555576944369575',[/\bpdf2go\b/i]],
  ['Zoom','6039441732980973278',[/\bzoom\b/i]],
  ['Driver Booster','5852721586020294271',[/\bdriver\s*booster\b/i]],
  ['DAZN','5852466061235987599',[/\bdazn\b/i]],
  ['Waking Up','6039460433268579880',[/\bwaking\s*up\b/i]],
  ['Higgsfield','6039446569114149116',[/\bhiggsfield\b/i]],
  ['Snapchat','6039695947800256643',[/\bsnapchat\b/i]],
  ['Envato','6039354656814014651',[/\benvato\b/i]],
  ['Freepik','5852499798204096747',[/\bfreepik\b/i]],
  ['Kling AI','5771650663809295221',[/\bkling\b/i]],
  ['Linear','5838928955679190730',[/\blinear\b/i]],
  ['Bybit','6039801591110837135',[/\bbybit\b/i]],
  ['Apple TV','5841596164729743107',[/\bapple\s*tv\b/i]],
  ['Microsoft Copilot','5249103089784348137',[/\bcopilot\b/i]],
  ['Windows','5798553402648565182',[/\bwindows\b/i]],
  ['TradingView','5839291270530343314',[/\btradingview\b/i]],
  ['OpenRouter','5841325908207610049',[/\bopenrouter\b/i]],
  ['Apple Music','5248998580345139084',[/\bapple\s*music\b/i]],
  ['Google Account','5839183209153176666',[/\bgoogle\s+accounts?\b/i]]
];

const brands=brandDefs.map(([name,emoji,patterns],i)=>({key:'brand'+i,name,symbol:'',emoji,patterns}));
const brandByKey=new Map(brands.map(b=>[b.key,b]));

// 100% ANIMATED (tgs_anim / webm_video) custom emojis verified in bundled telegram_emojis.json
const navigation={
  welcome:'5433758796289685818',   // Animated Golden Crown
  verified:'5350486389806868244',  // Blue Verified Badge
  shop:'5278702045883292456',      // Retail Storefront Shop
  bag:'5451937962629544243',       // Animated Shopping Bag
  buy:'5312361253610475399',       // Full Shopping Cart
  orders:'5197269100878907942',    // Signed Contract Clipboard & Pen
  receipt:'5444856076954520455',   // Printed Paper Receipt / Invoice
  profile:'5841539380967121733',   // User profile · LineStore (modern blue/orange avatar)
  identity:'5278383148856526002',  // ID Card Badge
  username:'5416117059207572332',  // Blue Telegram Arrow
  wallet:'5278535688915012421',    // Animated Blue Wallet
  withdraw:'5445355530111437729',  // Animated Withdraw / Outgoing Arrow Tray
  balance:'5224257782013769471',   // Animated Money Bag with Gold Bow
  price:'5224257782013769471',     // Animated Money Bag with Gold Bow
  box:'5278711610775457808',       // Animated Green Stock Box
  tag:'5240228673738527951',       // Animated Golden Price Tag
  chart:'6093382540784046658',     // 3D Rising Color Bar Chart
  diamond:'5427168083074628963',   // Animated Blue Diamond
  sparkle:'5891216553260617496',   // Crisp Sky Blue Diamond (TGS animated)
  rocket:'5195033767969839232',    // Animated Rocket
  bank:'5332455502917949981',      // Classical Bank Building
  confetti:'5193018401810822951',  // Animated Party Popper
  home:'5416041192905265756',      // Animated Vibrant House
  back:'5332348837405145999',      // Left Arrow
  next:'6093852921307337895',      // 3D Glossy Blue Right Arrow
  more:'5262517101578443800',      // Purple Neon Cube
  search:'5379999674193172777',    // Golden Spyglass Telescope
  settings:'5418090107053832263',  // System Settings
  language:'5224450179368767019',  // Global Transfer Globe
  help:'6095865895169560113',      // 3D Blue Double Chat Bubbles
  info:'5332679880599418983',      // Info Circle
  guide:'5422439311196834318',     // Vibrant Animated Lightbulb (TGS animated)
  faq:'5188540541922480562',       // Orange Question Circle
  shield:'5197288647275071607',    // Blue Security Checkmark Shield
  hidden_amount:'6089140105233044310', // 3D Glossy Green Dollar Sign (hidden deposit amount)
  bolt:'6095843123252957701',      // 3D Golden Lightning Bolt
  clock:'5841708173181853937',     // Hourglass · LineStore (visible animated frame)
  hourglass:'5841708173181853937', // Hourglass · LineStore
  plus:'5839354651362729166',      // Add · LineStore (vibrant green +)
  stock_bars:'6093382540784046658',// 3D Rising Color Bar Chart (stock)
  dollar:'5197434882321567830',    // Green Dollar Sign ($)
  discount:'5839276955404345967',  // Discount coupon · LineStore (%)
  arrow_down:'5838996502629851212',// Download · LineStore (blue down arrow)
  region:'5332618260703624145',    // Globe Wireframe
  alert:'6089079808187174973',     // 3D Yellow Warning Triangle
  bell:'6093852083788715042',      // 3D Golden Notification Bell
  bell_off:'6086741365998227951',  // 3D Glossy Red Ban Sign
  channel:'6095891759462617671',   // 3D Orange Megaphone Bullhorn
  price_drop:'6095843123252957701',// 3D Golden Lightning Bolt (Price Drop)
  restock:'5839354651362729166',   // Add · LineStore green + (Restock)
  bullet:'5891216553260617496',    // Sky Blue Diamond
  dot_green:'5332440771180116150', // Green Circle Dot
  dot_blue:'5332571076192910271',  // Light Blue Circle Dot
  dot_red:'5318840353510408444',   // Glowing Red Dot
  check:'6089196601232854885',     // 3D Glossy Green Checkmark
  cross:'5210952531676504517',     // Verified animated Red Cross (exclusions)
  mail:'5841227106779930691',      // Mail Envelope (account / Gmail requirement)
  card:'5445353829304387411',      // Blue Bank Credit Card ($0.00 card check / billing)
  link:'5271604874419647061',      // Blue Chain Link (activation link / access format)
  doc:'5197269100878907942',       // Contract / Description header
  soon:'5382194935057372936',      // Blue Stopwatch Timer
  deposit:'5443127283898405358',   // Deposit / Incoming Arrow Tray
  baridi:'6042014083383828495',    // BaridiMob Official Animated Logo
  redot:'6039883573446584060',     // RedotPay Official Animated Logo
  trc20:'5391239186994967770',     // Tron Round Coin
  bep20:'5278338017340183421',     // Binance BNB Roundel
  aptos:'5271604874419647061',     // Blue Chain Link
  fire:'6086954744268460848',      // 3D Glossy Fire Flame
  lang_ar:'5294286064133879533',   // Algeria Flag
  lang_en:'5294447773947543583',   // United Kingdom Flag
  lang_fr:'5294324697364707139'    // France Flag
};

const SMALL_CAPS={'ᴀ':'a','ʙ':'b','ᴄ':'c','ᴅ':'d','ᴇ':'e','ꜰ':'f','ɢ':'g','ʜ':'h','ɪ':'i','ᴊ':'j','ᴋ':'k','ʟ':'l','ᴍ':'m','ɴ':'n','ᴏ':'o','ᴘ':'p','ǫ':'q','ʀ':'r','ꜱ':'s','ᴛ':'t','ᴜ':'u','ᴠ':'v','ᴡ':'w','ʏ':'y','ᴢ':'z'};
function unSmallCaps(str){
  return String(str||'').replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ]/g,c=>SMALL_CAPS[c]||c);
}

function brandFor(p){
  const category=unSmallCaps(String(p?.category||'')).trim().toLowerCase();
  const rawName=unSmallCaps(String(p?.name||'')).replace(/^[^a-z0-9]+/i,'').trim();
  const name=rawName.toLowerCase();
  // 1. Exact category match (when supplier sends clean brand as category, e.g. HMK)
  if(category){
    const byCat=brands.find(b=>b.name.toLowerCase()===category);
    if(byCat)return byCat;
    if(category==='adobe')return brands.find(b=>b.name==='Adobe');
  }
  // 2. Explicit combo precedence (e.g. "Grok + Cursor" -> Grok, "Kimi + DeepSeek" -> Kimi AI)
  if(/\bgrok\b/i.test(name))return brands.find(b=>b.name==='Grok');
  if(/\bkimi\b/i.test(name))return brands.find(b=>b.name==='Kimi AI');
  // 3. Exact prefix or regex pattern match across all 92 recognized brands (title first, then category fallback)
  return brands.find(b=>name.startsWith(b.name.toLowerCase()))||
    brands.find(b=>b.patterns.some(re=>re.test(rawName)))||
    (category?brands.find(b=>b.patterns.some(re=>re.test(category))):null)||
    null;
}

module.exports={brands,brandByKey,navigation,brandFor,unSmallCaps};
