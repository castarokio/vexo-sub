'use strict';
const fs=require('node:fs'),path=require('node:path');
const {brandFor,brandByKey}=require('./brands.cjs');
// All product logo rules resolve strictly to verified animated custom emoji IDs from bundled telegram_emojis.json.
// No standard Unicode emoji fallbacks: missing icons render as plain text.
const rules=[
  ['eleven_reader',/\beleven\s*reader\b/i,'Eleven Reader Official Animated Logo'],
  ['adobe_light',/\badobe\s*express\b/i,'Adobe Express Dark Animated Logo'],
  ['adobe',/\badobe\b/i,'Adobe · LineStore'],
  ['kimi',/\bkimi\b/i,'Kimi AI Official Animated Logo'],
  ['deepseek',/\bdeepseek\b/i,'DeepSeek Official Animated Logo'],
  ['runway',/\brunway\b/i,'Runway Official Animated Logo'],
  ['picsart',/\bpicsart\b/i,'Picsart Official Animated Logo'],
  ['framer',/\bframer\b/i,'Framer Official Animated Logo'],
  ['linkedin',/\blinkedin\b/i,'LinkedIn Official Animated Logo'],
  ['stripe',/\bstripe\b/i,'Stripe Official Animated Logo'],
  ['nord',/\bnord\s*vpn\b/i,'NordVPN Official Animated Logo'],
  ['express',/\bexpress\s*vpn\b/i,'ExpressVPN Official Animated Logo'],
  ['copilot',/\bcopilot\b/i,'Microsoft Copilot'],
  ['windows',/\bwindows\b/i,'Microsoft Windows'],
  ['office',/\bms\s*office\b|\bmicrosoft\s*(?:office|365)\b|\boffice\s*365\b/i,'Microsoft Office 365 Official Animated Logo'],
  ['zoom',/\bzoom\b/i,'Zoom Official Animated Logo'],
  ['gemini',/\bgoogle\s*ai\b|\bgemini\b|\bveo\s*3\b/i,'Google Gemini Official Animated Logo'],
  ['figma',/\bfigma\b/i,'Figma Official Animated Logo'],
  ['apple',/\bapple\s*tv\b/i,'Apple TV · LineStore'],
  ['gmail',/\bgmail\b/i,'Gmail'],
  ['outlook',/\boutlook\b|\bhotmail\b/i,'Microsoft Outlook'],
  ['telegram',/\btelegram\b/i,'3D Glossy Blue Telegram App Icon'],
  ['discord',/\bdiscord\b/i,'Animated Discord Logo Badge'],
  ['bybit',/\bbybit\b/i,'Bybit Official Animated Badge'],
  ['netflix',/\bnetflix\b/i,'Netflix'],
  ['manus',/\bmanus\b/i,'Manus AI Official Animated Logo'],
  ['wispr',/\bwispr\b/i,'Wispr Flow Official Animated Logo'],
  ['granola',/\bgranola\b/i,'Granola Official Animated Logo'],
  ['pangram',/\bpangram\b/i,'Pangram Official Animated Logo'],
  ['langsmith',/\blangsmith\b/i,'LangSmith Official Animated Logo'],
  ['higgsfield',/\bhiggsfield\b/i,'Higgsfield Official Animated Logo'],
  ['replit',/\breplit\b/i,'Replit Official Animated Logo'],
  ['patterns',/\bmagic\s*patterns\b/i,'Magic Patterns Official Animated Logo'],
  ['warp',/\bwarp\b/i,'Warp Official Animated Logo'],
  ['railway',/\brailway\b/i,'Railway Official Animated Logo'],
  ['n8n',/\bn8n\b/i,'n8n Official Animated Logo'],
  ['automation',/\bopenrouter\b/i,'OpenRouter · LineStore'],
  ['sentry',/\bsentry\b/i,'Sentry Official Animated Logo'],
  ['posthog',/\bposthog\b/i,'PostHog Official Animated Logo'],
  ['host',/\bhostinger\b/i,'Hostinger Official Animated Logo'],
  ['photos',/\bphotoroom\b/i,'Photoroom Official Animated Logo'],
  ['mobbin',/\bmobbin\b/i,'Mobbin Official Animated Logo'],
  ['udemy',/\budemy\b/i,'Udemy Official Animated Logo'],
  ['course',/\bcoursera\b/i,'Coursera Official Animated Logo'],
  ['edx',/\bedx\b/i,'edX Official Animated Logo'],
  ['reader',/\breadwise\b/i,'Readwise Official Animated Logo'],
  ['scribd',/\bscribd\b/i,'Scribd Official Animated Logo'],
  ['wordwall',/\bwordwall\b/i,'Wordwall Official Animated Logo'],
  ['write',/\btextexpander\b/i,'TextExpander Official Animated Logo'],
  ['email',/\bcustomer\.io\b/i,'Customer.io Official Animated Logo'],
  ['fin',/\bfin\s+(?:ai|ia)\b/i,'Fin AI Official Animated Logo'],
  ['jam',/\bjam\b/i,'Jam Official Animated Logo'],
  ['cut',/\bsupercut\b/i,'Supercut Official Animated Logo'],
  ['mercury',/\bmercury\b/i,'Mercury Official Animated Logo'],
  ['pdf2go',/\bpdf2go\b/i,'PDF2GO Official Animated Logo'],
  ['pdf',/\bilovepdf\b|\bpdf\b/i,'iLovePDF Official Animated Logo'],
  ['driver',/\bdriver\b/i,'Driver Booster Official Animated Logo'],
  ['stream',/\bdazn\b/i,'DAZN Official Animated Logo'],
  ['love',/\blovable\b/i,'Lovable Official Animated Logo'],
  ['linear',/\blinear\b/i,'Linear · LineStore'],
  ['miro',/\bmiro\b/i,'Miro Official Animated Logo'],
  ['jetbrains',/\bjetbrains\b/i,'JetBrains Official Animated Logo'],
  ['cursor',/\bcursor\b/i,'Cursor Official Animated Logo'],
  ['suno',/\bsuno\b/i,'Suno AI Official Animated Logo'],
  ['grammarly',/\bgrammarly\b/i,'Grammarly Official Animated Logo'],
  ['github',/\bgithub\b/i,'GitHub Official Animated Logo'],
  ['morning',/\bwaking\s*up\b/i,'Waking Up Official Animated Logo'],
  ['hma',/\bhma\b/i,'HMA VPN Official Animated Logo'],
  ['vpn',/\bvpn\b/i,'Blue Security Checkmark Shield'],
  ['trading',/\btradingview\b/i,'TradingView · LineStore'],
  ['airtable',/\bairtable\b/i,'Airtable · LineStore'],
  ['hbo',/\bhbo\b/i,'HBO Max · LineStore'],
  ['leonardo',/\bleonardo\b/i,'Leonardo AI · LineStore'],
  ['bundle',/.+/,'Animated Gift Box']
];

function configure(dir,icons,custom){
  let entries=[];
  try{entries=Object.values(JSON.parse(fs.readFileSync(path.join(dir,'telegram_emojis.json'),'utf8'))).flat()}catch{}
  for(const [key,,name] of rules){
    const role='product_'+key;
    icons[role]='';
    custom[role]=entries.find(x=>x.name===name&&/^\d{15,21}$/.test(x.id))?.id||custom.star||custom.orders;
  }
}

function productRole(x){
  const name=String(x?.name||'');
  // Sub-brand override (e.g. Eleven Reader under ElevenLabs uses Eleven Reader's dedicated icon!)
  if(/\beleven\s*reader\b/i.test(name))return 'product_eleven_reader';
  if(/\badobe\s*express\b/i.test(name))return 'product_adobe_light';
  if(x?.brand&&x.brand!=='more'&&brandByKey.has(x.brand))return x.brand;
  const matchedBrand=brandFor({name,category:x?.category});
  if(matchedBrand)return matchedBrand.key;
  return 'product_'+(rules.find(([,re])=>re.test(name))?.[0]||'bundle');
}

module.exports={configure,productRole,rules};
