'use strict';
// VEXO SUB Console v3.0 — لوحة تحكم محلية عربية (RTL) · USDT · Schema v10.
// بدون مكتبات خارجية أو CDNs، متوافقة مع CSP nonce، وعرض DOM آمن ضد XSS.
const html=String.raw`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>VEXO SUB · لوحة التحكم</title>
<style>
*,*::before,*::after{box-sizing:border-box}
:root{
  color-scheme:light;
  --bg:#f6f7f9;
  --surface:#ffffff;
  --raised:#f6f7f9;
  --hover:#f0f2f5;
  --border:#e7e9ee;
  --border-hi:#d7dbe1;
  --text:#181a20;
  --muted:#555d69;
  --dim:#666e7b;
  --accent:#ff9f24;
  --accent-ink:#161719;
  --accent-dim:rgba(255,157,20,.12);
  --green:#087953;
  --blue:#245fc1;
  --amber:#955300;
  --red:#c5313e;
  --violet:#7147ba;
  --tg-green:#2f7d32;
  --tg-blue:#2474a6;
  --tg-red:#9b323b;
  --font:'IBM Plex Sans Arabic','Noto Sans Arabic','Segoe UI',Tahoma,system-ui,-apple-system,sans-serif;
  --mono:ui-monospace,SFMono-Regular,'Cascadia Mono',Consolas,monospace;
  --radius:17px;
  --radius-sm:9px;
  --sidebar-w:234px;
  --topbar-h:74px;
  accent-color:#995200;
  scrollbar-color:#c7ccd4 #ffffff;
}
@supports not (scrollbar-color:auto){
  *{scrollbar-width:auto}
  ::-webkit-scrollbar{width:9px;height:9px}
  ::-webkit-scrollbar-track{background:#ffffff}
  ::-webkit-scrollbar-thumb{background:#c7ccd4;border-radius:6px;border:2px solid #ffffff}
}
html,body{height:100%;margin:0;background:var(--bg);color:var(--text);font:14px/1.55 var(--font);-webkit-font-smoothing:antialiased}
button,input,select,textarea{font:inherit;color:var(--text)}
.mono{font-family:var(--mono);font-size:12px;direction:ltr;unicode-bidi:isolate}
.ltr{direction:ltr;unicode-bidi:isolate;display:inline-block}
.num{font-variant-numeric:tabular-nums;text-align:end;white-space:nowrap;direction:ltr;unicode-bidi:isolate}
.sr-only{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.muted{color:var(--muted)}
.dim{color:var(--dim)}
.truncate{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block;vertical-align:bottom}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}

/* Shell */
.shell{display:flex;min-height:100vh}
.sidebar{
  width:var(--sidebar-w);flex-shrink:0;background:var(--surface);border-inline-end:1px solid var(--border);
  display:flex;flex-direction:column;position:sticky;top:0;height:100dvh;padding:0 13px 14px;z-index:20;
}
.brand{display:flex;align-items:center;gap:11px;padding:0 9px;height:74px;flex:none;border:0;margin:0}
.mark{
  width:35px;height:35px;border-radius:11px;flex-shrink:0;display:grid;place-items:center;background:var(--accent);
  border:0;color:#151515;font:900 16px system-ui,sans-serif;letter-spacing:-1px;
}
.brand-txt{min-width:0}
.brand-txt strong{display:block;font-size:17px;font-weight:700;letter-spacing:-.4px;line-height:1.15;direction:ltr;text-align:start}
.brand-txt small{display:block;font-size:11.5px;color:var(--dim);margin-top:2px}
.nav{display:flex;flex-direction:column;gap:4px;flex:1;overflow-y:auto;padding:0 3px 10px;scrollbar-width:thin}
.nav-sep{
  font-size:11px;color:var(--dim);padding:18px 12px 6px;font-weight:650;
}
.nav button{
  display:flex;align-items:center;justify-content:flex-start;gap:11px;width:100%;text-align:start;padding:9px 12px;
  border:1px solid transparent;border-radius:var(--radius-sm);background:transparent;color:#454b55;
  font-size:13.5px;font-weight:500;cursor:pointer;min-height:42px;
}
.nav button svg{width:19px;height:19px;flex-shrink:0;opacity:1}
.nav button:hover{color:var(--text);background:var(--hover)}
.nav button[aria-current="page"]{color:var(--text);background:#fff2df;border-color:transparent;font-weight:650}
.nav button[aria-current="page"] svg{color:#ca6800;opacity:1}
.nav .cnt{
  margin-inline-start:auto;font:600 11px var(--font);color:#565f6b;padding:2px 7px;border-radius:20px;background:#eff1f4;
  border:none;direction:ltr;unicode-bidi:isolate;
}
.nav .cnt.warn{color:var(--amber);background:#ffebcc}
.nav .cnt.err{color:#b52937;background:#ffe2e4}
.side-foot{
  border-top:1px solid var(--border);padding:14px 9px 0;font-size:11.5px;color:var(--dim);display:flex;
  flex-direction:column;gap:5px;
}
.dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--dim);vertical-align:middle;margin-inline-end:6px;flex-shrink:0}
.dot.ok{background:var(--green)}
.dot.blue{background:var(--blue)}
.dot.warn{background:var(--amber)}
.dot.err{background:var(--red)}
.dot.cyan{background:var(--accent)}

/* Main area */
.main{flex:1;min-width:0;display:flex;flex-direction:column}
.topbar{
  position:sticky;top:0;z-index:15;min-height:var(--topbar-h);display:flex;align-items:center;justify-content:space-between;
  gap:12px;padding:10px 28px;background:var(--surface);border-bottom:1px solid var(--border);
}
.top-left{display:flex;align-items:center;gap:10px;min-width:0}
.top-left h1{margin:0;font-size:21px;font-weight:700;white-space:nowrap;line-height:1.25}
.top-left .sub{
  color:var(--dim);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;margin-top:2px;
}
.top-right{display:flex;align-items:center;gap:8px;flex-shrink:0;flex-wrap:wrap}
.status-chip{
  display:inline-flex;align-items:center;font:550 12px var(--font);color:var(--muted);padding:5px 10px;
  border:none;border-radius:20px;background:var(--bg);white-space:nowrap;
}
.status-chip.warn{color:var(--amber);background:#fff4e2}
.status-chip.live{background:#e4f7ef;color:var(--green)}
.kbd{font:500 10.5px/1 var(--mono);color:var(--dim);background:var(--bg);border:1px solid var(--border-hi);border-radius:4px;padding:2px 5px;direction:ltr}

.content{padding:24px 28px 48px;display:flex;flex-direction:column;gap:20px;max-width:1620px;width:100%;margin-inline:auto}

/* Controls */
button{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;
  padding:7px 14px;min-height:36px;font-size:13px;font-weight:550;
  border:1px solid var(--border-hi);border-radius:var(--radius-sm);background:white;color:var(--text);white-space:nowrap;
}
button:hover{background:var(--hover);border-color:#99a2ae}
button:disabled{opacity:.48;cursor:not-allowed}
button.primary{background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:650}
button.primary:hover{filter:brightness(1.06)}
button.ok{background:rgba(34,197,94,.12);color:#087953;border-color:rgba(34,197,94,.38)}
button.danger{background:rgba(239,68,68,.11);color:#b52937;border-color:rgba(239,68,68,.38)}
button.warn{background:rgba(234,179,8,.11);color:#915100;border-color:rgba(234,179,8,.35)}
button.ghost{background:transparent;border-color:var(--border);color:var(--muted)}
button.ghost:hover{color:var(--text);background:var(--hover);border-color:var(--border-hi)}
button.sm{padding:5px 11px;min-height:31px;font-size:12px}
input,select,textarea{
  padding:8px 10px;min-height:36px;font-size:13px;max-width:100%;border:1px solid var(--border-hi);
  border-radius:var(--radius-sm);background:var(--bg);color:var(--text);
}
input::placeholder,textarea::placeholder{color:var(--dim)}
input:focus,select:focus,textarea:focus{border-color:var(--accent);outline:none;box-shadow:0 0 0 2px var(--accent-dim)}
input[type=checkbox]{width:15px;height:15px;min-height:15px;padding:0;cursor:pointer}
input[type=number]{width:86px;font-variant-numeric:tabular-nums;direction:ltr;text-align:start}
input.wide{width:250px;max-width:100%}
textarea{width:100%;min-height:76px;resize:vertical;line-height:1.5}

/* Panels & Strips */
.panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden}
.panel-head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:16px 20px;border-bottom:1px solid var(--border);background:var(--surface);
}
.panel-head h2{margin:0;font-size:16px;font-weight:700;display:flex;align-items:center;gap:8px}
.panel-head small{color:var(--dim);font-size:11.5px}
.panel-body{padding:20px}
.subpanel{background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);padding:12px}

.kpi-strip{
  display:grid;grid-template-columns:repeat(6,minmax(0,1fr));
  background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;
}
.kpi-strip.k5{grid-template-columns:repeat(5,minmax(0,1fr))}
.kpi-strip.k4{grid-template-columns:repeat(4,minmax(0,1fr))}
.kpi-cell{padding:18px 16px;border-inline-end:1px solid var(--border);min-width:0}
.kpi-cell:last-child{border-inline-end:none}
.kpi-cell small{
  display:block;font-size:12px;color:var(--dim);font-weight:550;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.kpi-cell b{
  display:block;font:700 clamp(19px,1.56vw,27px)/1.35 var(--font);font-variant-numeric:tabular-nums;
  margin-top:4px;color:var(--text);letter-spacing:-.4px;overflow-wrap:anywhere;direction:ltr;text-align:start;
}
.kpi-cell span{display:block;font-size:12px;color:var(--muted);margin-top:3px;white-space:normal;overflow:hidden}
.kpi-cell b.green{color:var(--green)}
.kpi-cell b.red{color:#b52937}
.kpi-cell b.amber{color:var(--amber)}

.notice{
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  padding:9px 14px;border:1px solid rgba(234,179,8,.38);background:rgba(234,179,8,.07);
  border-radius:var(--radius-sm);color:#915100;font-size:12.5px;
}
.notice.err{border-color:rgba(239,68,68,.42);background:rgba(239,68,68,.08);color:#b52937}

.badge{
  display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:5px;
  font:600 11px/1.25 var(--font);border:1px solid var(--border-hi);background:var(--raised);color:var(--muted);white-space:nowrap;
}
.badge.ok{color:#087953;border-color:rgba(34,197,94,.32);background:rgba(34,197,94,.08)}
.badge.blue{color:#235bb4;border-color:rgba(59,130,246,.32);background:rgba(59,130,246,.08)}
.badge.warn{color:#915100;border-color:rgba(234,179,8,.32);background:rgba(234,179,8,.08)}
.badge.err{color:#b52937;border-color:rgba(239,68,68,.35);background:rgba(239,68,68,.09)}
.badge.cyan{color:#995200;border-color:rgba(255,157,20,.32);background:rgba(255,157,20,.08)}
.badge.violet{color:#6d43ad;border-color:rgba(167,139,250,.32);background:rgba(167,139,250,.08)}

.row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.spread{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.three-col{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
.field label{display:block;font-size:11.5px;color:var(--muted);margin-bottom:4px;font-weight:600}
.field input,.field select,.field textarea{width:100%}
.toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:14px 20px;border-bottom:1px solid var(--border);background:var(--surface)}
.bulk-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:10px 16px;background:rgba(255,157,20,.08);border-bottom:1px solid rgba(255,157,20,.28)}

.seg{display:inline-flex;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);padding:2px;gap:2px;flex-wrap:wrap}
.seg button{border:none;background:transparent;color:var(--dim);padding:4px 10px;min-height:26px;font-size:12px;border-radius:6px}
.seg button:hover{color:var(--text);background:transparent}
.seg button[aria-pressed="true"]{background:white;color:var(--text);box-shadow:0 1px 4px #1823331c;font-weight:650}

.chips{display:flex;gap:5px;flex-wrap:wrap}
.chip{padding:4px 10px;min-height:28px;font-size:12px;border-radius:99px;border:1px solid var(--border);background:transparent;color:var(--muted)}
.chip[aria-pressed="true"]{background:#fff2df;border-color:var(--accent);color:var(--text);font-weight:650}

/* Tables */
.table-wrap{overflow:auto;max-inline-size:100%;max-block-size:min(68vh,740px);container-type:inline-size}
.table-wrap.compact{max-block-size:min(42vh,380px)}
table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}
thead{position:sticky;inset-block-start:0;z-index:2;background:var(--raised)}
th{
  text-align:start;font-size:11px;font-weight:650;
  color:var(--dim);padding:10px 13px;border-bottom:1px solid var(--border);white-space:nowrap;background:var(--raised);
}
th.num{text-align:end}
th:has(> button){padding:0}
th > button{
  width:100%;min-height:32px;padding:7px 10px;justify-content:flex-start;border:none;border-radius:0;
  background:transparent;color:var(--dim);font-size:11px;font-weight:650;
}
th.num > button{justify-content:flex-end}
th > button:hover{color:var(--text);background:rgba(0,0,0,.03)}
th[aria-sort] > button{color:var(--text)}
th > button .sort-ico{display:inline-block;width:10px;text-align:center;opacity:.4;font-size:9px;margin-inline-start:3px}
th[aria-sort="ascending"] > button .sort-ico::after{content:'\25B2';opacity:1;color:var(--accent)}
th[aria-sort="descending"] > button .sort-ico::after{content:'\25BC';opacity:1;color:var(--accent)}
th:not([aria-sort]) > button .sort-ico::after{content:'\2195'}
td{padding:11px 13px;border-bottom:1px solid var(--border);vertical-align:middle}
tbody tr:hover td{background:#fafbfc}
tbody tr:last-child td{border-bottom:none}
tbody tr.expand-row td{background:var(--bg);padding:14px 16px;border-bottom:1px solid var(--border)}
tbody tr.expand-row:hover td{background:var(--bg)}
.thumb{width:22px;height:22px;object-fit:contain;vertical-align:middle;border-radius:4px;background:var(--bg);border:1px solid var(--border);flex-shrink:0}
.thumb-ph{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:4px;background:var(--raised);border:1px solid var(--border);color:var(--muted);font:700 8px/1 var(--mono);flex-shrink:0}
.meter{height:5px;background:var(--bg);border:1px solid var(--border);border-radius:99px;overflow:hidden;min-width:60px}
.meter>i{display:block;height:100%;background:var(--accent)}
.sim-out{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--border);border:1px solid var(--border);border-radius:var(--radius-sm);overflow:hidden;margin-top:10px}
.sim-out div{background:var(--bg);padding:9px 11px}
.sim-out small{display:block;font-size:10.5px;color:var(--dim)}
.sim-out b{display:block;font:650 14px/1.3 var(--mono);font-variant-numeric:tabular-nums;margin-top:2px;direction:ltr;text-align:start}
.desc-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.desc-box{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:9px;white-space:pre-line;font-size:12px;line-height:1.55;max-height:180px;overflow:auto}
.timeline{margin:8px 0 0;padding-inline-start:18px;color:var(--muted);font-size:11.5px}
.timeline li{margin-bottom:3px}

/* Curve Chart — HTML axis labels + plot-only SVG (kept LTR for time axis) */
.chart-box{display:grid;grid-template-columns:max-content minmax(0,1fr);grid-template-rows:1fr 22px;column-gap:8px;align-items:stretch;user-select:none;direction:ltr}
.chart-yaxis{display:flex;flex-direction:column;justify-content:space-between;text-align:right;font:500 12px/1 var(--font);color:var(--dim);padding:1px 0}
.chart-plot{position:relative;min-width:0}
.chart-plot svg{width:100%;height:100%;display:block;overflow:visible}
.chart-xaxis{grid-column:2;position:relative;height:20px;font:500 12px/1 var(--font);color:var(--dim);margin-top:10px}
.chart-xaxis span{position:absolute;top:0;white-space:nowrap}
.chart-tip{
  position:absolute;pointer-events:none;background:#ffffff;border:1px solid var(--border-hi);border-radius:10px;
  padding:10px 14px;font:13px/1.65 var(--font);z-index:4;white-space:nowrap;box-shadow:0 4px 16px #19284312;direction:rtl;
}
.chart-tip b{display:block;color:var(--text);margin-bottom:2px}
.legend-row{
  display:flex;align-items:center;gap:24px;flex-wrap:wrap;padding:16px 12px;font-size:13px;color:var(--muted);
  justify-content:center;border:0;
}
.legend-row .dot{width:17px;height:3px;border-radius:4px}

/* Broadcast preview */
.bc-preview{background:#f6f8fb;border:1px solid #e5e9ef;border-radius:8px;padding:12px 14px;white-space:pre-line;min-height:110px;line-height:1.6}
.bc-preview .bc-btn{display:inline-flex;margin-top:10px;padding:6px 12px;border-radius:6px;background:var(--tg-green);color:#fff;font-weight:600;font-size:12px}

/* Dialogs */
dialog{
  padding:0;border:1px solid var(--border-hi);border-radius:12px;background:var(--surface);color:var(--text);
  max-width:460px;width:calc(100vw - 32px);
}
dialog::backdrop{background:rgba(18,24,35,.34);overflow:hidden;overscroll-behavior:contain}
dialog:modal{overscroll-behavior:contain}
.dlg-head{padding:13px 16px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.dlg-head h1{margin:0;font-size:15px;font-weight:700}
.dlg-body{padding:14px 16px;font-size:13px;color:var(--muted)}
.dlg-foot{padding:11px 16px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:8px;background:var(--raised)}
dialog.cmd-dlg{max-width:520px;margin-top:12vh}
.cmd-list{max-height:320px;overflow-y:auto;padding:6px}
.cmd-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:start;border:none;background:transparent;padding:8px 10px;border-radius:6px;color:var(--text);font-size:13px;min-height:34px}
.cmd-item:hover,.cmd-item:focus{background:var(--hover);outline:none}

/* Preview Drawer opens from the LEFT in RTL so it never overlaps the right sidebar */
dialog#previewDrawer{
  position:fixed;inset:var(--topbar-h) auto 0 0;margin:0;width:400px;max-width:100vw;height:calc(100vh - var(--topbar-h));
  max-height:none;border:none;border-inline-start:1px solid var(--border-hi);border-radius:0;background:var(--surface);
  display:none;flex-direction:column;z-index:30;box-shadow:6px 0 28px rgba(18,24,35,.08);
}
dialog#previewDrawer[open],dialog#previewDrawer:popover-open{display:flex}
.drawer-body{flex:1;overflow-y:auto;padding:12px 14px}
.quick-nav{display:flex;gap:4px;flex-wrap:wrap;padding:8px 14px;border-bottom:1px solid var(--border);background:var(--bg)}
.quick-nav button{padding:4px 8px;min-height:26px;font:550 11px/1 var(--font)}
.bubble{padding:14px;border-radius:10px 10px 10px 3px;background:#f6f8fb;border:1px solid #e5e9ef;white-space:pre-line;margin:8px 0;line-height:1.6;overflow-wrap:anywhere;font-size:12.5px}
.bubble[dir=rtl]{border-radius:10px 10px 3px 10px;text-align:right;font-family:var(--font)}
.bubble blockquote,.bubble details.tg-exp{margin:6px 0;background:rgba(255,157,20,.07);padding:8px 10px;border-inline-start:2.5px solid var(--accent);border-radius:6px;white-space:pre-line}
.bubble details.tg-exp{background:rgba(167,139,250,.09);border-inline-start-color:var(--violet)}
.bubble details.tg-exp summary{cursor:pointer;list-style:none;font-weight:600;color:#513a95}
.bubble details.tg-exp summary::-webkit-details-marker{display:none}
.bubble details.tg-exp .exp-body{margin-top:5px;padding-top:5px;border-top:1px solid rgba(0,0,0,.08)}
.bubble a{color:#165bad;text-decoration:underline}
.bubble code{display:inline-block;background:#ffffff;border:1px solid #dadfe6;color:#995200;padding:2px 6px;border-radius:4px;font:11.5px var(--mono);direction:ltr;unicode-bidi:bidi-override;word-break:break-all;cursor:pointer}
.bubble .inline-emoji{width:16px;height:16px;object-fit:contain;vertical-align:text-bottom;margin-inline-end:3px}
.bubble .banner-img{display:block;width:calc(100% + 28px);max-width:none;margin:-14px -14px 10px;border-radius:9px 9px 2px 2px;object-fit:cover;max-height:158px;border-bottom:1px solid rgba(0,0,0,.06)}
.keys{display:flex;gap:4px;margin-bottom:4px}
.keys button,.keys a.btn-link{flex:1;min-width:0;padding:7px 6px;background:#1e2a3b;border:none;font-size:11.5px;border-radius:6px;text-align:center;text-decoration:none;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:550;cursor:pointer}
.keys .primary{background:var(--tg-blue)}
.keys .success{background:var(--tg-green)}
.keys .danger{background:var(--tg-red)}
.keys img{width:16px;height:16px;object-fit:contain;margin-inline-end:4px}

/* Toast Stack (bottom-left in RTL) */
.toast-region{position:fixed;inset:auto auto 16px 16px;display:flex;flex-direction:column;gap:6px;z-index:50;pointer-events:none;max-width:360px}
.toast{
  pointer-events:auto;position:static;margin:0;inset:auto;background:var(--surface);color:var(--text);
  border:1px solid var(--border-hi);border-inline-start:3px solid var(--accent);border-radius:8px;
  padding:9px 11px;display:flex;align-items:center;gap:10px;font-size:12.5px;box-shadow:0 8px 24px rgba(25,32,45,.12);
}
.toast.ok{border-inline-start-color:var(--green)}
.toast.err{border-inline-start-color:var(--red)}
.toast.warn{border-inline-start-color:var(--amber)}
.toast button{margin-inline-start:auto;padding:2px 6px;min-height:22px;font-size:12px;border:none;background:transparent;color:var(--dim)}
.toast button:hover{color:var(--text);background:var(--hover)}
@supports not selector(:popover-open){.toast[popover]:not(.\:popover-open){display:none}}

/* Navigation & Compact Rail */
.nav svg,.topbar svg,#navClose svg{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.side-foot>div:first-child{font-size:12px;font-weight:600;color:var(--text)}
.heading{min-width:0}
.topbar svg,#navClose svg{width:18px;height:18px}
#navClose,#navToggle{padding:7px;min-width:34px;border:none;background:transparent}
#navToggle:hover,#navClose:hover{background:var(--hover)}
#navClose{display:none;margin-inline-start:auto}
.compact #navToggle svg{transform:scaleX(-1)}
.compact .sidebar{width:74px;padding-inline:9px}
.compact .brand,.compact .nav button{justify-content:center;padding-inline:0}
.compact .brand-txt,.compact .nav button span,.compact .side-foot{display:none}
.compact .nav-sep{font-size:0;padding:0;margin:8px;border-top:1px solid var(--border)}
.compact .nav-sep:first-child{border:0}
.compact .nav button{position:relative}
.compact .nav button .cnt:is(.err,.warn){display:block;position:absolute;top:6px;inset-inline-start:5px;width:7px;height:7px;background:currentColor;padding:0;font-size:0}
#navTip{position:fixed;inset-inline-start:80px;transform:translateY(-50%);padding:6px 11px;background:#181a20;color:white;border-radius:7px;z-index:30;font-size:12px;pointer-events:none}
.topbar button.sm{border-radius:24px;padding:7px 14px;font-size:13px;min-height:36px}
#cmdBtn{background:var(--bg);color:var(--text);border-color:transparent}
#pauseBtn{background:white}
.panel,.kpi-strip{box-shadow:0 3px 12px rgba(21,31,50,.035)}
.panel-head>*,.row>*,.seg,.dlg-head>*{min-width:0;max-width:100%}
.activity{container-type:inline-size}
.activity .panel-head{display:grid;grid-template-columns:1fr auto;padding:20px 24px 0;gap:12px}
.activity h2{font-size:19px}
.activity .row{display:contents}
.activity .seg:first-child{grid-row:2;grid-column:1/-1;background:none;border:0;padding:0;gap:4px 18px}
.activity .seg:first-child button{padding:10px 0 13px;border-radius:0;border-bottom:3px solid transparent;font-size:13px}
.activity .seg:first-child button[aria-pressed=true]{box-shadow:none;border-color:var(--accent);background:none;font-weight:700}
.activity .seg:last-child{border:0;padding:3px;border-radius:20px}
.activity .seg:last-child button{border-radius:20px;padding:6px 13px;font-size:12px}
.plot-pad{padding:28px 26px 12px}
#sessionWarning:not([hidden]){
  display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;
  position:sticky;top:0;z-index:16;background:#fff3d9;color:#663b00;padding:12px 18px;
  border-bottom:1px solid #ffd991;font-size:14px;
}
.edit-section{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:11px;margin-top:9px;min-width:0}
.edit-section-title{font-size:11.5px;font-weight:700;color:var(--dim);margin:0 0 8px}
#tblProducts th,#tblProducts td{padding:9px 8px}
#tblProducts .truncate{max-width:190px}
#tblProducts td[data-lbl="إجراءات"] .row{gap:3px;flex-wrap:wrap}
#tblProducts td[data-lbl="إجراءات"] button.sm{padding:4px 8px;min-height:28px;font-size:11.5px}
#tblProducts tr.expand-row td{padding:10px 10px;white-space:normal}
#tblProducts .form-grid{grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px}
#tblProducts .three-col{gap:8px}
#tblProducts input[type=number]{width:66px;direction:ltr}
input[type=number]{unicode-bidi:plaintext}

/* Responsive */
@container (width < 640px){
  .table-stacked thead{display:none}
  .table-stacked,.table-stacked tbody,.table-stacked tr,.table-stacked td{display:block;width:100%}
  .table-stacked tr{border-bottom:1px solid var(--border-hi);padding:6px 10px}
  .table-stacked td{border:none;padding:3px 0;text-align:start !important}
  .table-stacked td[data-lbl]::before{content:attr(data-lbl) ": ";color:var(--dim);font-size:11px;font-weight:650}
}
@container (max-width:570px){
  .chart-xaxis .tick{display:none}
  .chart-plot,.chart-yaxis{height:220px!important}
  .activity .panel-head{padding:14px 12px 0}
  .activity h2{font-size:16px}
  .activity .seg:last-child button{padding:5px 8px}
  .activity .seg:first-child{gap:2px 14px}
  .activity .seg:first-child button{padding:6px 0;font-size:12px}
  .plot-pad{padding:19px 14px 5px}
}
@media(max-width:1180px){
  .kpi-strip,.kpi-strip.k5{grid-template-columns:repeat(3,minmax(0,1fr))}
  .kpi-cell{border-bottom:1px solid var(--border)}
}
@media(max-width:1350px){.top-left .sub{display:none}.kpi-cell{padding:16px 11px}}
@media(max-width:1200px){.topbar{flex-wrap:wrap;gap:7px}.top-right{flex-shrink:1;gap:6px}.topbar button.sm{padding-inline:10px}}
@media(max-width:900px){
  .sidebar{position:fixed;inset:0 0 0 auto;width:min(280px,88vw);display:none}
  .drawer-open{overflow:hidden}
  .drawer-open .sidebar{display:flex}
  #shade{position:fixed;inset:0;background:#12172255;z-index:19}
  #navClose{display:flex}
  .two-col,.three-col,.desc-grid{grid-template-columns:1fr}
  .kpi-strip,.kpi-strip.k4,.kpi-strip.k5,.sim-out{grid-template-columns:repeat(2,minmax(0,1fr))}
  .content{padding:14px;gap:14px}
  .topbar{padding:10px 14px}
  .panel-body,.panel-head{padding:14px}
}
@media(max-width:740px){
  .topbar{display:grid;grid-template-columns:1fr auto auto;gap:8px}
  .top-right{display:contents}
  #cmdBtn span{display:none}
  #healthBadge{grid-row:2;grid-column:1;font-size:10px;padding:0;background:transparent;white-space:normal}
  .top-left{gap:4px}
  .top-left h1{font-size:18px}
  .topbar button.sm{font-size:11px;min-height:32px;padding:5px 9px}
  #openPreviewBtn,#pauseBtn{grid-row:2}
  #openPreviewBtn svg{display:none}
  #mode{font-size:11px;text-align:center}
  #cmdBtn{justify-self:end}
  .kpi-cell{padding:12px}
  .kpi-cell span{font-size:11px}
  .kpi-cell small{white-space:normal}
  .dlg-head{padding:12px}
  .panel-head,.panel-body{overflow-wrap:anywhere}
}
@media(max-width:370px){
  .topbar{padding:8px;gap:4px}
  .top-left h1{font-size:16px}
  #mode{padding:4px}
  .content{padding:8px}
}
@media(prefers-reduced-motion:reduce){*{transition:none !important;animation:none !important}}
@media(forced-colors:active){
  .panel,.kpi-strip,.nav button[aria-current="page"],dialog,.toast{border:1px solid CanvasText}
  .dot{border:1px solid CanvasText}
}
</style>
</head>
<body>
<div class="shell">
  <div id="shade" hidden></div>
  <aside id="sidebar" class="sidebar" aria-label="التنقل الرئيسي">
    <div class="brand">
      <div class="mark">VX</div>
      <div class="brand-txt"><strong>VEXO SUB</strong><small>لوحة الإدارة</small></div>
      <button type="button" id="navClose" aria-label="إغلاق القائمة"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    </div>
    <nav class="nav" id="nav"></nav>
    <div class="side-foot">
      <div><span id="liveDot" class="dot"></span><span id="liveLabel">جارٍ الاتصال…</span></div>
      <div><span class="ltr">127.0.0.1</span> · اتصال محلي آمن</div>
      <div id="lastSyncTxt">آخر تحديث: —</div>
    </div>
  </aside>

  <div id="navTip" hidden></div>
  <div class="main" id="workspace">
    <header class="topbar">
      <div class="top-left">
        <button type="button" id="navToggle" aria-controls="sidebar" aria-label="طي أو فتح القائمة"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16m7-11-3 3 3 3"/></svg></button>
        <div class="heading"><h1 id="pageTitle">نظرة عامة</h1>
        <span class="sub" id="pageSub">حالة المتجر، المبيعات بـ USDT ومراقبة المخزون</span></div>
      </div>
      <div class="top-right">
        <button id="cmdBtn" class="ghost sm" type="button" title="انتقال سريع (Ctrl+K)" aria-label="انتقال سريع"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>بحث سريع</span> <span class="kbd">Ctrl+K</span></button>
        <span id="mode" class="status-chip">جارٍ التحميل</span>
        <span id="healthBadge" class="status-chip">جارٍ التحميل…</span>
        <button id="openPreviewBtn" class="sm primary" type="button"><svg viewBox="0 0 24 24"><path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>معاينة العميل</button>
        <button id="pauseBtn" class="sm danger" type="button">إيقاف المتجر</button>
      </div>
    </header>
    <div id="sessionWarning" role="alert" hidden>
      <span>انتهت جلسة لوحة التحكم بعد إعادة تشغيل الخادم. أعد تحميل الصفحة لإعادة الاتصال (ستُفقد التعديلات غير المحفوظة).</span>
      <button type="button" class="primary" id="reloadSession">إعادة تحميل اللوحة</button>
    </div>
    <main id="content" class="content"></main>
  </div>
</div>

<!-- معاينة تيليجرام الجانبية -->
<dialog id="previewDrawer" popover="manual" aria-labelledby="previewTitle">
  <div class="dlg-head">
    <h1 id="previewTitle">معاينة البوت (تيليجرام)</h1>
    <div class="row">
      <button class="sm" id="pvStart" type="button">البداية</button>
      <button class="sm" id="pvShop" type="button">المتجر</button>
      <button class="sm ghost" id="closePreviewBtn" type="button" aria-label="إغلاق المعاينة">إغلاق</button>
    </div>
  </div>
  <div class="quick-nav">
    <button data-chat="profile" type="button">حسابي</button>
    <button data-chat="wallet" type="button">المحفظة</button>
    <button data-chat="orders" type="button">طلباتي</button>
    <button data-chat="redeem:start" type="button">تفعيل كود</button>
    <button data-chat="settings" type="button">الإعدادات</button>
    <button data-chat="search" type="button">بحث</button>
    <button data-chat="help" type="button">مساعدة</button>
  </div>
  <div class="drawer-body">
    <div id="chat"></div>
    <div class="subpanel" style="margin-top:10px">
      <div class="row" style="justify-content:space-between">
        <select id="scenario" aria-label="محاكاة التسليم" style="flex:1">
          <option value="instant">تسليم تلقائي فوري</option>
          <option value="delay">انتظار 8 ثوانٍ</option>
          <option value="timeout">انتهاء مهلة المورد</option>
        </select>
        <button id="demoBtn" class="sm primary" type="button">اختبار الشراء</button>
      </div>
      <div class="row" style="margin-top:8px;font-size:11.5px;color:var(--dim)">
        <span><i class="dot ok"></i>تلقائي</span>
        <span><i class="dot blue"></i>يدوي / علامة</span>
        <span><i class="dot err"></i>نفد المخزون</span>
      </div>
    </div>
  </div>
</dialog>

<!-- نافذة التأكيد / إدخال السبب -->
<dialog id="confirmDlg" closedby="any" aria-labelledby="confirmTitle">
  <form method="dialog" id="confirmForm">
    <div class="dlg-head"><h1 id="confirmTitle">تأكيد الإجراء</h1></div>
    <div class="dlg-body">
      <p id="confirmText" style="margin:0 0 10px"></p>
      <div class="field" id="confirmInputWrap" style="display:none">
        <label id="confirmInputLabel" for="confirmInput">السبب (اختياري)</label>
        <input id="confirmInput" maxlength="200">
      </div>
    </div>
    <div class="dlg-foot">
      <button value="cancel" type="submit" autofocus>إلغاء</button>
      <button value="ok" id="confirmOkBtn" class="primary" type="submit">تأكيد</button>
    </div>
  </form>
</dialog>

<!-- الانتقال السريع -->
<dialog id="cmdDlg" class="cmd-dlg" closedby="any" aria-labelledby="cmdTitle">
  <div class="dlg-head">
    <h1 id="cmdTitle">انتقال سريع</h1>
    <button class="sm ghost" id="cmdClose" type="button">إغلاق</button>
  </div>
  <div style="padding:10px 12px;border-bottom:1px solid var(--border)">
    <input id="cmdSearch" style="width:100%" placeholder="اكتب اسم قسم أو إجراء أو منتج…" autocomplete="off">
  </div>
  <div id="cmdList" class="cmd-list" role="listbox"></div>
</dialog>

<!-- الإشعارات المنبثقة -->
<div id="toastRegion" class="toast-region" role="region" aria-label="الإشعارات"></div>
<div id="srStatus" class="sr-only" role="status" aria-live="polite"></div>

<script nonce="__NONCE__">
'use strict';
const $=id=>document.getElementById(id);
let tab='Overview',data=null,currentReceipt=null,requestSeq=0,refreshBusy=false,lastRefreshAt=0,hoveringChart=false;
const uiState={
  range:14,primaryMetric:'revenue',
  productQuery:'',productFilter:'all',productBrand:'all',productSort:'priority',bulkBrand:'',productView:'catalog',pendingDrafts:{},
  editingProduct:null,showCreate:false,selectedProducts:{},
  createDraft:{name:'',price:'2.50',brand:'',delay:'0',sortOrder:'0',descAr:'',desc:'',descFr:''},
  editDraft:null,
  orderQuery:'',orderFilter:'all',includePreviews:false,expandedOrder:null,
  routeQuery:'',routeBrand:'all',routeFilter:'all',expandedRoute:null,
  simCost:'2.50',
  sourceTab:'hmk',supplierQuery:'',
  userQuery:'',userFilter:'all',showPreviewUsers:false,expandedUser:null,
  redeemQuery:'',redeemFilter:'all',expandedRedeem:null,
  bcTemplate:'',bcTitle:'',bcBody:'',bcLang:'en',bcTarget:'updates',bcIcon:'channel',bcCtaType:'shop',bcCtaLabel:'Browse Shop',bcCtaItem:'',
  emojiQuery:'',emojiPage:0,emojiFilter:'all',emojiRole:'shop',auditQuery:''
};
const TAB_LABELS={
  Overview:'نظرة عامة',
  Products:'المنتجات',
  Prices:'الأسعار والتوجيه',
  Orders:'الطلبات',
  Users:'المستخدمون',
  Redeem:'أكواد الشحن',
  Broadcasts:'الإعلانات والبث',
  Sources:'المصادر',
  Payments:'المدفوعات',
  Emoji:'الرموز',
  Settings:'الإعدادات'
};
const PAGE_SUBS={
  Overview:'حالة المتجر، المبيعات بـ USDT، التفاعلات وصحة الربط',
  Products:'تحكم كامل في الظهور، الترتيب، الأسماء، الأوصاف، الأسعار والمعاينة المباشرة',
  Prices:'صيغ التسعير المتدرج، محاكي الهامش ومقارنة عروض الموردين',
  Orders:'سجل الطلبات، قائمة المراجعة، الأرباح وتصدير CSV',
  Users:'المستخدمون، النقرات، الحظر، تعديل الأرصدة وبيانات السحب المحفوظة',
  Redeem:'إنشاء أكواد الشحن بـ USDT وحدود الاستخدام وسجل التفعيل',
  Broadcasts:'قوالب الإعلانات، عينات الاختبار وقواعد القنوات ضد الإزعاج',
  Sources:'حالة APIs الموردين (قراءة فقط)، فحص الطلبات وكتالوج الاستيراد',
  Payments:'Binance وBybit (قراءة فقط)، طلبات BaridiMob، السحوبات اليدوية والسجل',
  Emoji:'ربط الرموز المتحركة المعتمدة والبحث في قاعدة الرموز',
  Settings:'الإعدادات العامة، وضع الإطلاق والحماية'
};
const SVG_ICONS={
  Overview:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  Products:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg>',
  Prices:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.4"/></svg>',
  Orders:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/></svg>',
  Users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>',
  Redeem:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="8" width="20" height="4" rx="1"/><path d="M4 12v9h16v-9M12 21V8C11-1 1 2 6 7Q7 8 12 8C13-1 23 2 18 7Q17 8 12 8"/></svg>',
  Broadcasts:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 9h5l11-5v15L8 14H3zM8 9v5m-3 0 2 7h3l-2-7m14-5v5"/></svg>',
  Sources:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/></svg>',
  Payments:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 8V6H5a2 2 0 0 1 0-4h12v4M3 4v15q0 2 2 2h15v-5"/><rect x="13" y="10" width="9" height="6" rx="2"/><path d="M16 13h.1"/></svg>',
  Emoji:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>',
  Settings:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>'
};

const STATE_AR={Delivered:'تم التسليم',Pending:'قيد الانتظار',Review:'قيد المراجعة',Fulfilling:'جارٍ التنفيذ',Cancelled:'ملغى',Credited:'تم الشحن',Paid:'مدفوع',Rejected:'مرفوض'};
const METHOD_AR={binance_pay:'Binance Pay',bybit:'Bybit داخلي',usdt_trc20:'USDT · TRC20',usdt_bep20:'USDT · BEP20',usdt_aptos:'USDT · Aptos',baridimob:'BaridiMob'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const fmtTime=t=>t?new Date(t).toLocaleString('ar-DZ'):'—';
const fmtAgo=t=>{if(!t)return 'أبدًا';const s=Math.max(0,Math.round((Date.now()-t)/1000));return s<60?s+' ث':s<3600?Math.round(s/60)+' د':Math.round(s/3600)+' س'};
const fmtUsdt=(c,unit=true)=>Number.isSafeInteger(c)?'$'+(c/100).toFixed(2)+(unit?' USDT':''):'—';
const fmtDec=c=>Number.isSafeInteger(c)&&c>0?(c/100).toFixed(2):'';
const usd=c=>Number.isSafeInteger(c)&&c>0?'$'+(c/100).toFixed(2):'—';
const srcLabel=s=>s==='bat'?'StoreBat':s==='assm'?'ASSM':s==='hmk'?'HMK':s==='ds'?'DigitSpot':s==='tvr'?'Toolverio':s==='tiger'?'Tiger':s==='bunny'?'Bunny':String(s||'—');
const brandLabel=(d,k)=>k==='more'?'أخرى':(d.brands||[]).find(b=>b.key===k)?.name||'';
const validEmojiId=id=>typeof id==='string'&&/^\d{15,21}$/.test(id);
const collator=new Intl.Collator('ar',{numeric:true,sensitivity:'base'});

function parseDecCents(raw){
  const s=String(raw??'').trim();
  if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(s))return null;
  const [w,f='']=s.split('.');
  const n=Number(w)*100+Number(f.padEnd(2,'0'));
  return Number.isSafeInteger(n)&&n>=0&&n<=1000000?n:null;
}

function toast(msg,kind='ok'){
  const region=$('toastRegion');
  if(!region||!msg)return;
  const el=document.createElement('div');
  el.className='toast '+kind;
  el.setAttribute('popover','manual');
  const txt=document.createElement('span');
  txt.textContent=msg;
  const close=document.createElement('button');
  close.type='button';close.textContent='×';close.setAttribute('aria-label','إغلاق الإشعار');
  el.append(txt,close);
  region.append(el);
  try{el.showPopover?.()}catch{}
  $('srStatus').textContent=msg;
  const dismiss=()=>{try{el.hidePopover?.()}catch{}el.remove()};
  close.onclick=dismiss;
  let timer=setTimeout(dismiss,kind==='err'?6500:3600);
  el.addEventListener('focusin',()=>clearTimeout(timer));
  el.addEventListener('pointerenter',()=>clearTimeout(timer));
  el.addEventListener('pointerleave',()=>{timer=setTimeout(dismiss,1800)});
  while(region.children.length>4)region.firstElementChild.remove();
}

function confirmModal({title,text,okLabel='تأكيد',danger=false,inputLabel='',inputPlaceholder=''}){
  return new Promise(resolve=>{
    const dlg=$('confirmDlg');
    $('confirmTitle').textContent=title;
    $('confirmText').textContent=text;
    const okBtn=$('confirmOkBtn');
    okBtn.textContent=okLabel;
    okBtn.className=danger?'danger':'primary';
    const wrap=$('confirmInputWrap'),inp=$('confirmInput');
    if(inputLabel){
      wrap.style.display='';
      $('confirmInputLabel').textContent=inputLabel;
      inp.placeholder=inputPlaceholder;inp.value='';
    }else{wrap.style.display='none';inp.value=''}
    const onClose=()=>{
      dlg.removeEventListener('close',onClose);
      inp.onkeydown=null;
      const val=dlg.returnValue;
      dlg.returnValue='';
      resolve(val==='ok'?{ok:true,input:inp.value.trim()}:{ok:false,input:''});
    };
    inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();dlg.close('ok')}};
    dlg.addEventListener('close',onClose);
    dlg.showModal();
  });
}

if(!('closedBy' in HTMLDialogElement.prototype)){
  const outside=(e,dlg)=>{const r=dlg.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom};
  for(const dlg of document.querySelectorAll('dialog[closedby="any"]')){
    let down=false;
    dlg.addEventListener('pointerdown',e=>{down=outside(e,dlg)});
    dlg.addEventListener('pointerup',e=>{if(down&&outside(e,dlg))dlg.close()});
  }
}

$('reloadSession').onclick=()=>{
  try{sessionStorage.setItem('vexo.returnTab',tab)}catch{}
  location.reload();
};
try{
  const saved=sessionStorage.getItem('vexo.returnTab');
  sessionStorage.removeItem('vexo.returnTab');
  if(saved&&Object.hasOwn(PAGE_SUBS,saved))tab=saved;
}catch{}

async function api(body){
  if(!$('sessionWarning').hidden)throw Error('انتهت الجلسة. أعد تحميل الصفحة أولًا.');
  let r;
  try{r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Studio':'__NONCE__'},body:JSON.stringify(body)})}
  catch{
    throw Error(body.op==='adjustBalance'?'انقطع الاتصال. راجع سجل المحفظة قبل إعادة المحاولة.':'تعذر الوصول إلى البوت المحلي. تحقق من التشغيل.');
  }
  if(r.status===401||r.status===403){
    $('sessionWarning').hidden=false;
    $('liveLabel').textContent='غير متصل';
    $('liveDot').className='dot err';
    throw Error(body.op==='adjustBalance'?'انتهت الجلسة ولم يتم أي تعديل على الرصيد. أعد تحميل اللوحة.':'انتهت الجلسة. أعد تحميل اللوحة.');
  }
  const payload=await r.json().catch(()=>null);
  if(body.op==='adjustBalance'&&(!payload||r.status>=500))throw Error('لم يتأكد تعديل الرصيد. راجع السجل قبل إعادة المحاولة.');
  if(!payload||!r.ok)throw Error(payload?.error||'فشل الطلب (HTTP '+r.status+').');
  return payload;
}
window.addEventListener('unhandledrejection',e=>{toast(e.reason?.message||'فشل الطلب','err')});

async function change(a,okMsg='تم الحفظ'){
  try{
    const res=await api(a);
    await refresh(true);
    toast(okMsg,'ok');
    if(a.op==='resolve'&&currentReceipt==='receipt:'+a.id&&isPreviewOpen())await chat(currentReceipt);
    else if(isPreviewOpen()&&['toggle','pause','price','hmk','assm','ds','tvr','tiger','bunny','publish','publishBatch','createProduct','updateProduct','deleteProduct','bulkProducts','settings','customer','adjustBalance','toggleBinanceTopups','toggleBybitTopups','toggleWithdrawals','toggleForceJoin','togglePublicMode','setCheckoutMode','toggleInvoiceStrict','resolveBaridi','updateWithdrawSettings','clearCustomerPayout','resolveWithdrawal','updatePricingTiers','recalculatePrices','updateWatcher','toggleHideOutOfStock','createRedeemCode','toggleRedeemCode','deleteRedeemCode','emoji','resetEmoji'].includes(a.op)){
      await chat('home');
    }
    return res;
  }catch(e){toast(e.message,'err');return null}
}

function downloadFile(name,content,mime){
  const blob=new Blob([content],{type:mime});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function copyText(txt,msg='تم النسخ'){
  navigator.clipboard?.writeText(String(txt)).then(()=>toast(msg,'ok')).catch(()=>toast('المتصفح منع النسخ التلقائي','warn'));
}

function calcTierRetail(costCents){
  if(!Number.isSafeInteger(costCents)||costCents<=0||!data?.settings)return null;
  const tiers=Array.isArray(data.settings.pricingTiers)&&data.settings.pricingTiers.length?data.settings.pricingTiers:null;
  if(!tiers)return {cents:Math.max(costCents+1,Math.ceil(costCents*(1+(data.settings.defaultMarginPct||30)/100)/5)*5),tier:null};
  const tier=tiers.find(t=>t.maxCostCents==null||costCents<=t.maxCostCents)||tiers[tiers.length-1];
  let target=costCents;
  if(tier.mode==='fixed')target=costCents+Math.max(tier.fixedProfitCents||0,tier.minProfitCents||0);
  else if(tier.mode==='percent')target=costCents+Math.max(Math.ceil((costCents*(tier.percent||0))/100),tier.minProfitCents||0);
  else target=costCents+Math.max(Math.ceil((costCents*(tier.percent||0))/100),tier.fixedProfitCents||0,tier.minProfitCents||0);
  const step=data.settings.roundStepCents??5;
  let val=Math.max(costCents+1,Math.ceil(target));
  if(step===99){
    if(val>=100){const w=Math.floor(val/100);val=val%100<=49?w*100+49:w*100+99}
    else val=Math.ceil(val/5)*5;
  }else if([1,5,10,25].includes(step)&&step>1)val=Math.ceil(val/step)*step;
  return {cents:Math.min(1000000,Math.max(costCents+1,val)),tier};
}
const sugCents=c=>calcTierRetail(c)?.cents??null;
function profitText(price,cost){
  if(!Number.isSafeInteger(price)||!Number.isSafeInteger(cost)||cost<=0)return '—';
  const d=price-cost,pct=Math.round((d/cost)*100);
  return (d>=0?'+':'-')+'$'+(Math.abs(d)/100).toFixed(2)+' ('+(pct>=0?'+':'')+pct+'%)';
}

function sortTableBy(table,button){
  const th=button.closest('th'),tbody=table.tBodies[0];
  if(!th||!tbody)return;
  const dir=th.getAttribute('aria-sort')==='ascending'?'descending':'ascending';
  for(const h of table.tHead.rows[0].cells)h.removeAttribute('aria-sort');
  th.setAttribute('aria-sort',dir);
  const idx=th.cellIndex,type=th.dataset.type||'text',factor=dir==='ascending'?1:-1;
  const groups=[];
  for(const row of [...tbody.rows]){
    if(row.classList.contains('expand-row')&&groups.length)groups[groups.length-1].extra.push(row);
    else groups.push({main:row,extra:[],val:row.cells[idx]?.dataset.value??row.cells[idx]?.textContent.trim()??''});
  }
  groups.sort((a,b)=>{
    if(type==='number')return factor*((Number(a.val)||0)-(Number(b.val)||0));
    return factor*collator.compare(String(a.val),String(b.val));
  });
  for(const g of groups){
    for(const r of [g.main,...g.extra]){
      if(typeof tbody.moveBefore==='function')tbody.moveBefore(r,null);
      else tbody.append(r);
    }
  }
  $('srStatus').textContent='تم الترتيب حسب '+button.textContent.trim();
}
function bindSortableTables(){
  document.querySelectorAll('table[data-sortable]').forEach(table=>{
    table.addEventListener('command',e=>{if(e.command==='--sort')sortTableBy(table,e.source)});
    if(!('commandForElement' in HTMLButtonElement.prototype)){
      table.tHead?.querySelectorAll('button[command="--sort"]').forEach(b=>{
        b.onclick=()=>sortTableBy(table,b);
      });
    }
  });
}

function smoothPath(pts){
  if(!pts.length)return '';
  if(pts.length===1)return 'M '+pts[0][0]+' '+pts[0][1];
  const n=pts.length,dx=[],dy=[],m=[];
  for(let i=0;i<n-1;i++){dx.push(pts[i+1][0]-pts[i][0]);dy.push(pts[i+1][1]-pts[i][1]);m.push(dx[i]?dy[i]/dx[i]:0)}
  const t=new Array(n).fill(0);t[0]=m[0];t[n-1]=m[n-2];
  for(let i=1;i<n-1;i++)t[i]=(m[i-1]*m[i]<=0)?0:(m[i-1]+m[i])/2;
  for(let i=0;i<n-1;i++){
    if(m[i]===0){t[i]=0;t[i+1]=0;continue}
    const a=t[i]/m[i],b=t[i+1]/m[i],s=a*a+b*b;
    if(s>9){const k=3/Math.sqrt(s);t[i]=k*a*m[i];t[i+1]=k*b*m[i]}
  }
  let d='M '+pts[0][0].toFixed(1)+' '+pts[0][1].toFixed(1);
  for(let i=0;i<n-1;i++){
    const h=dx[i]/3;
    d+=' C '+(pts[i][0]+h).toFixed(1)+' '+(pts[i][1]+t[i]*h).toFixed(1)+', '+(pts[i+1][0]-h).toFixed(1)+' '+(pts[i+1][1]-t[i+1]*h).toFixed(1)+', '+pts[i+1][0].toFixed(1)+' '+pts[i+1][1].toFixed(1);
  }
  return d;
}
function renderCurve({id,labels,series,fmtY=v=>String(v),height=228}){
  const W=1000,H=height,padT=6,padB=6,cw=W,ch=H-padT-padB;
  const minV=Math.floor(Math.min(0,...series.flatMap(s=>s.values)));
  const rawMax=Math.max(...series.flatMap(s=>s.values),1);
  const maxV=rawMax<=4?4:Math.ceil(rawMax*1.12);
  const n=Math.max(labels.length,1);
  const xOf=i=>n<=1?cw/2:(cw*i)/(n-1);
  const yOf=v=>padT+ch-((v-minV)/(maxV-minV))*ch;
  let grid='',paths='',dots='',yHtml='',xHtml='';
  for(let g=4;g>=0;g--){
    const val=minV+(maxV-minV)*(g/4),y=yOf(val).toFixed(1);
    grid+='<line x1="0" y1="'+y+'" x2="'+W+'" y2="'+y+'" stroke="#e9ecf0" vector-effect="non-scaling-stroke"/>';
    yHtml+='<span>'+esc(fmtY(val))+'</span>';
  }
  const step=n<=10?1:n<=16?2:Math.ceil(n/8);
  const middle=step*Math.round((n-1)/(2*step));
  labels.forEach((lbl,i)=>{
    if(i===n-1||(i%step===0&&(n-1-i)>=Math.ceil(step*0.65))){
      const pct=n<=1?50:(i/(n-1))*100;
      const tf=i===0?'translateX(0)':i===n-1?'translateX(-100%)':'translateX(-50%)';
      xHtml+='<span class="'+(i===0||i===n-1?'edge':i===middle?'middle':'tick')+'" style="left:'+pct.toFixed(2)+'%;transform:'+tf+'">'+esc(lbl)+'</span>';
    }
  });
  series.forEach(s=>{
    const pts=s.values.map((v,i)=>[xOf(i),yOf(v)]);
    paths+='<path d="'+smoothPath(pts)+'" fill="none" stroke="'+s.color+'" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';
    if(n===1)pts.forEach(([px,py])=>{dots+='<circle cx="'+px.toFixed(1)+'" cy="'+py.toFixed(1)+'" r="2.6" fill="#ffffff" stroke="'+s.color+'" stroke-width="1.8" vector-effect="non-scaling-stroke"/>'});
  });
  return '<div class="chart-box" data-chart="'+esc(id)+'">'+
    '<div class="chart-yaxis" style="height:'+height+'px">'+yHtml+'</div>'+
    '<div class="chart-plot" style="height:'+height+'px">'+
      '<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none">'+grid+paths+dots+
      '<line data-cross x1="0" y1="'+padT+'" x2="0" y2="'+(padT+ch)+'" stroke="#99a2ae" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" style="display:none"/></svg>'+
      '<div class="chart-tip" data-tip style="display:none"></div>'+
    '</div>'+
    '<div class="chart-xaxis">'+xHtml+'</div></div>';
}
function bindChart(id,labels,series,fmtY){
  const wrap=document.querySelector('[data-chart="'+id+'"]');
  if(!wrap||!labels.length)return;
  const plot=wrap.querySelector('.chart-plot'),cross=wrap.querySelector('[data-cross]'),tip=wrap.querySelector('[data-tip]');
  const W=1000;
  plot.onpointermove=e=>{
    hoveringChart=true;
    const r=plot.getBoundingClientRect();
    const t=Math.max(0,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width)));
    const idx=Math.round(t*(labels.length-1));
    const cx=labels.length===1?W/2:idx*W/(labels.length-1);
    cross.setAttribute('x1',cx.toFixed(1));cross.setAttribute('x2',cx.toFixed(1));cross.style.display='';
    const pct=cx/10;
    tip.innerHTML='<b>'+esc(labels[idx])+'</b>'+series.map(s=>'<div><i class="dot" style="background:'+s.color+'"></i>'+esc(s.label)+': <span class="ltr">'+esc(fmtY(s.values[idx]))+'</span></div>').join('');
    tip.style.display='';
    tip.style.left=Math.max(0,Math.min(r.width-tip.offsetWidth,r.width*pct/100-tip.offsetWidth/2))+'px';
    tip.style.top='6px';
  };
  plot.onpointercancel=plot.onpointerleave=()=>{hoveringChart=false;cross.style.display='none';tip.style.display='none'};
}
function sparkSvg(vals){
  if(!vals||vals.length<2)return '';
  const W=110,H=22,min=Math.min(...vals),max=Math.max(...vals),span=Math.max(1,max-min);
  const pts=vals.map((v,i)=>[(i/(vals.length-1))*W,H-3-((v-min)/span)*(H-6)]);
  return '<svg viewBox="0 0 '+W+' '+H+'" style="width:110px;height:22px;vertical-align:middle"><path d="'+smoothPath(pts)+'" fill="none" stroke="#ff9f24" stroke-width="1.6"/></svg>';
}

function thumbHtml(id,uncachedSet,fallback='ID'){
  if(!validEmojiId(id))return '';
  if(uncachedSet.has(id))return '<span class="thumb-ph">'+esc(fallback)+'</span>';
  return '<img class="thumb" src="/emoji/'+esc(id)+'.webp" alt="">';
}
const sortBtn=(tbl,label,num=false)=>'<th scope="col" class="'+(num?'num':'')+'" data-type="'+(num?'number':'text')+'"><button type="button" commandfor="'+tbl+'" command="--sort" aria-description="قابل للترتيب">'+esc(label)+'<span class="sort-ico" aria-hidden="true"></span></button></th>';
const bindFilter=(id,key)=>{
  const el=$(id);if(!el)return;
  el.oninput=e=>{
    const pos=e.target.selectionStart??e.target.value.length;
    if(key==='emojiQuery')uiState.emojiPage=0;
    uiState[key]=e.target.value;render();
    const next=$(id);if(next){next.focus();try{next.setSelectionRange(pos,pos)}catch{}}
  };
};

// Preview Drawer
function isPreviewOpen(){return $('previewDrawer').hasAttribute('open')||$('previewDrawer').matches?.(':popover-open')}
function togglePreview(force){
  const d=$('previewDrawer');
  const open=force!==undefined?force:!isPreviewOpen();
  if(open){
    d.setAttribute('open','');
    try{d.showPopover?.()}catch{}
    if(!$('chat').hasChildNodes())chat('home');
  }else{
    try{d.hidePopover?.()}catch{}
    d.removeAttribute('open');
  }
}
function previewCmd(cmd){
  togglePreview(true);
  chat(cmd);
}
function renderBubble(container,v){
  const b=document.createElement('div');b.className='bubble';b.dir=v.rtl?'rtl':'ltr';
  if(v.banner&&/^\/assets\/[a-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(v.banner)){
    const img=document.createElement('img');img.className='banner-img';img.alt='VEXO SUB';img.src=v.banner;
    img.onerror=()=>img.remove();b.append(img);
  }
  const rendered=v.rendered||{text:v.text,entities:v.entities||[]};
  const text=rendered.text||'',entities=rendered.entities||[];
  const isBlk=e=>e.type==='blockquote'||e.type==='expandable_blockquote';
  const blocks=entities.filter(isBlk).sort((a,b2)=>a.offset-b2.offset);
  const appendRange=(parent,start,end,trim=false)=>{
    if(trim){while(start<end&&text[start]==='\n')start++;while(end>start&&text[end-1]==='\n')end--}
    if(end<=start)return;
    const spans=entities.filter(e=>!isBlk(e)&&e.offset>=start&&e.offset+e.length<=end).sort((a,b2)=>a.offset-b2.offset||b2.length-a.length);
    let pos=start;
    for(const e of spans){
      if(e.offset<pos)continue;
      if(e.offset>pos)parent.append(document.createTextNode(text.slice(pos,e.offset)));
      const slice=text.slice(e.offset,e.offset+e.length);
      if(e.type==='custom_emoji'&&validEmojiId(e.custom_emoji_id)){
        const img=document.createElement('img');img.className='inline-emoji';img.alt='';img.src='/emoji/'+e.custom_emoji_id+'.webp';
        img.onerror=()=>img.remove();parent.append(img);pos=e.offset+e.length;if(text[pos]===' ')pos++;continue;
      }else if(e.type==='bold'){const s=document.createElement('strong');s.textContent=slice;parent.append(s)}
      else if(e.type==='italic'){const s=document.createElement('em');s.textContent=slice;parent.append(s)}
      else if(e.type==='strikethrough'){const s=document.createElement('s');s.style.opacity='.65';s.textContent=slice;parent.append(s)}
      else if(e.type==='text_link'&&/^https:\/\/t\.me\/[a-z0-9_]{1,32}(?:\?start=[a-z0-9_-]{1,64})?$/i.test(e.url||'')){
        const a=document.createElement('a');a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=slice;parent.append(a);
      }else if(e.type==='code'){
        const c=document.createElement('code');c.textContent=slice;c.title='اضغط للنسخ';c.onclick=()=>copyText(slice,'تم نسخ الكود');parent.append(c);
      }else parent.append(document.createTextNode(slice));
      pos=e.offset+e.length;
    }
    if(pos<end)parent.append(document.createTextNode(text.slice(pos,end)));
  };
  if(blocks.length){
    let cur=0;
    for(const blk of blocks){
      if(blk.offset<cur)continue;
      if(blk.offset>cur){const seg=document.createElement('div');appendRange(seg,cur,blk.offset,true);if(seg.childNodes.length)b.append(seg)}
      const bs=blk.offset,be=blk.offset+blk.length;
      if(blk.type==='expandable_blockquote'){
        const det=document.createElement('details');det.className='tg-exp';
        const nl=text.indexOf('\n',bs),sum=document.createElement('summary');
        if(nl!==-1&&nl<be){appendRange(sum,bs,nl,false);const bd=document.createElement('div');bd.className='exp-body';appendRange(bd,nl+1,be,true);det.append(sum,bd)}
        else{appendRange(sum,bs,be,false);det.append(sum)}
        b.append(det);
      }else{const bq=document.createElement('blockquote');appendRange(bq,bs,be,false);b.append(bq)}
      cur=be;
    }
    if(cur<text.length){const tail=document.createElement('div');appendRange(tail,cur,text.length,true);if(tail.childNodes.length)b.append(tail)}
  }else appendRange(b,0,text.length,false);
  container.append(b);
}
async function chat(cmd){
  const seq=++requestSeq;
  const v=await api({op:'screen',cmd,review:$('scenario').value==='timeout',delay:$('scenario').value==='delay'});
  if(seq!==requestSeq)return;
  currentReceipt=cmd.startsWith('buy:')?'receipt:'+cmd.split(':')[3]:cmd.startsWith('receipt:')?cmd:null;
  const isPending=Boolean(v.pending||/(Pending|قيد الانتظار|En attente)/.test(v.text));
  if(currentReceipt&&isPending)setTimeout(()=>{if(seq===requestSeq)chat(currentReceipt)},1500);
  else if(currentReceipt)await refresh(true);
  if(seq!==requestSeq)return;
  const host=$('chat');host.innerHTML='';renderBubble(host,v);
  const addPrompt=(ph,lbl,onSub)=>{
    const f=document.createElement('form');f.className='row';f.style.margin='8px 0';f.dir=v.rtl?'rtl':'ltr';
    const inp=document.createElement('input');inp.maxLength=140;inp.required=true;inp.style.flex='1';inp.placeholder=ph;
    const sub=document.createElement('button');sub.className='primary sm';sub.type='submit';sub.textContent=lbl;
    f.append(inp,sub);f.onsubmit=e=>{e.preventDefault();onSub(inp.value.trim())};host.append(f);
  };
  if(v.search)addPrompt(v.rtl?'اكتب اسم المنتج…':'Product name…',v.rtl?'بحث':'Search',val=>chat('query:'+val));
  if(v.verifyMethod)addPrompt(v.verifyMethod==='binance_pay'?'رقم طلب Binance Pay…':v.verifyMethod==='bybit'?'رقم تحويل Bybit الداخلي…':'TxID…',v.rtl?'تحقق':'Verify',val=>chat('verifySubmit:'+v.verifyMethod+':'+val));
  if(v.redeemPrompt)addPrompt('VEXO-XXXXXXXX-XXXXXXXX',v.rtl?'تفعيل':'Redeem',val=>chat('redeemSubmit:'+val));
  if(v.baridiPrompt)addPrompt('2500 98451234',v.rtl?'إرسال':'Submit',val=>chat('baridiSubmit:'+val));
  if(v.withdrawPrompt){
    const wp=v.withdrawPrompt;
    const ph=wp.mode==='amount'?'5.00':wp.method==='binance_pay'?'Binance Pay ID…':wp.method==='bybit'?'Bybit UID…':wp.method==='usdt_trc20'?'T… (TRC20)':'0x…';
    const lbl=wp.mode==='amount'?(v.rtl?'سحب':'Withdraw'):wp.mode==='once'?(v.rtl?'التالي':'Next'):(v.rtl?'حفظ':'Save');
    addPrompt(ph,lbl,val=>chat(
      wp.mode==='amount'
        ?(wp.dest?'wdOnceSubmit:'+wp.method+':'+wp.dest+':'+val:'wdSubmit:'+wp.method+':'+val)
        :(wp.mode==='once'?'wdOnceDest:':'linkSubmit:')+wp.method+':'+val
    ));
  }
  const uncached=new Set((data?.emojiCatalog||[]).filter(x=>x.cached===false).map(x=>x.id));
  for(const row of (v.buttons||[])){
    const box=document.createElement('div');box.className='keys';box.dir=v.rtl?'rtl':'ltr';
    for(const btn of row){
      const isCopy=typeof btn.copyText==='string'&&btn.copyText.length>=1&&btn.copyText.length<=256;
      const isUrl=!isCopy&&typeof btn.url==='string'&&/^https:\/\/t\.me\/[a-z0-9_]{3,32}(?:\?start=[a-z0-9_-]{1,64})?$/i.test(btn.url);
      const el=document.createElement(isUrl?'a':'button');
      const icon=data?.emoji?.[btn.key];
      if(validEmojiId(icon)&&!uncached.has(icon)){const img=document.createElement('img');img.alt='';img.onerror=()=>img.remove();img.src='/emoji/'+icon+'.webp';el.append(img)}
      el.append(document.createTextNode(btn.label));
      el.className=(isUrl?'btn-link ':'')+(btn.style||'');
      if(isCopy){el.type='button';el.onclick=()=>copyText(btn.copyText,'تم نسخ '+btn.copyText)}
      else if(isUrl){el.href=btn.url;el.target='_blank';el.rel='noopener noreferrer'}
      else{el.type='button';el.onclick=()=>chat(btn.data)}
      box.append(el);
    }
    host.append(box);
  }
}

// الانتقال السريع
function openCmdPalette(){
  $('cmdSearch').value='';
  renderCmdList('');
  $('cmdDlg').showModal();
  $('cmdSearch').focus();
}
function renderCmdList(q){
  const ql=q.toLowerCase();
  const sections=Object.keys(TAB_LABELS)
    .map(name=>({label:'الانتقال إلى '+TAB_LABELS[name],hint:'قسم',run:()=>goTab(name)}));
  const extras=[
    {label:'فتح معاينة المتجر في تيليجرام',hint:'معاينة',run:()=>previewCmd('shop')},
    {label:'مزامنة جميع المصادر الآن',hint:'إجراء',run:async()=>{const r=await api({op:'refreshSupplier',supplier:'all'});await refresh(true);toast(r.note||'تمت المزامنة','ok')}},
    {label:'تصدير الطلبات بصيغة CSV',hint:'تنزيل',run:async()=>{const r=await api({op:'exportCsv',paidOnly:!uiState.includePreviews});downloadFile(r.filename,r.csv,'text/csv;charset=utf-8');toast('تم تصدير CSV','ok')}},
    {label:'تحميل نسخة احتياطية JSON',hint:'تنزيل',run:async()=>{const b=await api({op:'exportBackup'});downloadFile('vexo-sub-backup-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(b,null,2),'application/json');toast('تم تحميل النسخة الاحتياطية','ok')}},
    {label:(data?.paused?'استئناف':'إيقاف')+' المتجر مؤقتًا',hint:'حالة',run:()=>change({op:'pause'},data?.paused?'تم استئناف المتجر':'تم إيقاف المتجر')}
  ];
  const prods=(data?.products||[]).slice(0,220).map(p=>({label:p.customNameAr||p.customName||p.name,hint:fmtUsdt(p.price,false),run:()=>{uiState.productQuery=p.customNameAr||p.customName||p.name;uiState.editingProduct=p.id;uiState.editDraft=null;goTab('Products')}}));
  const hits=[...sections,...extras,...prods].filter(x=>!ql||x.label.toLowerCase().includes(ql)||x.hint.toLowerCase().includes(ql)).slice(0,24);
  const list=$('cmdList');list.innerHTML='';
  for(const item of hits){
    const b=document.createElement('button');b.type='button';b.className='cmd-item';b.role='option';
    const l=document.createElement('span');l.textContent=item.label;
    const h=document.createElement('span');h.className='muted mono';h.textContent=item.hint;
    b.append(l,h);
    b.onclick=()=>{$('cmdDlg').close();item.run()};
    list.append(b);
  }
  if(!hits.length){const p=document.createElement('div');p.className='muted';p.style.padding='12px';p.textContent='لا توجد نتائج مطابقة.';list.append(p)}
}

const kpiCell=(lbl,val,meta,cls='')=>'<div class="kpi-cell"><small>'+lbl+'</small><b class="'+cls+'">'+val+'</b><span>'+meta+'</span></div>';
const stateBadge=st=>st==='Delivered'?'ok':st==='Pending'?'blue':st==='Review'?'warn':'err';
const mobileNav=matchMedia('(max-width:900px)');
let previousNav='',drawerOpen=false,compact=false;
try{compact=localStorage.getItem('vexo.compact')==='1'}catch{}
function setNavigation(open){
  const mobile=mobileNav.matches;
  const wasOpen=drawerOpen;
  drawerOpen=mobile&&open;
  document.body.classList.toggle('compact',!mobile&&compact);
  document.body.classList.toggle('drawer-open',drawerOpen);
  $('shade').hidden=!drawerOpen;
  $('navTip').hidden=true;
  $('workspace').inert=drawerOpen;
  $('sidebar').inert=mobile&&!drawerOpen;
  const expanded=mobile?drawerOpen:!compact;
  $('navToggle').setAttribute('aria-expanded',String(expanded));
  $('navToggle').title=expanded?'طي القائمة':'فتح القائمة';
  if(drawerOpen)$('navClose').focus();
  else if(wasOpen)$('navToggle').focus({preventScroll:true});
}
$('navToggle').onclick=()=>{
  if(!mobileNav.matches){
    compact=!compact;
    try{localStorage.setItem('vexo.compact',compact?'1':'0')}catch{}
  }
  setNavigation(true);
};
$('shade').onclick=$('navClose').onclick=()=>setNavigation(false);
mobileNav.addEventListener('change',()=>setNavigation(false));
window.addEventListener('keydown',e=>{
  if(drawerOpen&&(e.key==='Escape'||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')))setNavigation(false);
});
function showNavTip(e){
  const btn=e.target.closest('button[data-tab]');
  if(!btn||!document.body.classList.contains('compact'))return;
  const tip=$('navTip'),r=btn.getBoundingClientRect();
  tip.textContent=btn.getAttribute('aria-label');
  tip.style.top=(r.top+r.height/2)+'px';
  tip.hidden=false;
}
$('nav').onmouseover=$('nav').onfocusin=showNavTip;
$('nav').onmouseout=$('nav').onfocusout=$('nav').onscroll=()=>{$('navTip').hidden=true};
setNavigation(false);

const goTab=next=>{if(drawerOpen)setNavigation(false);tab=next;render();try{window.scrollTo(0,0)}catch{}};

// ===================== الأقسام =====================
function renderOverview(d,postRender){
  const t=d.totals,an=d.analytics||{},w=d.watcher||{};
  const sliced=(d.statsSeries||[]).slice(-uiState.range);
  const labels=sliced.map(r=>r.label||r.date.slice(5));
  const revSlice=sliced.reduce((a,r)=>a+r.revenueCents,0);
  const profSlice=sliced.reduce((a,r)=>a+r.profitCents,0);
  const ordSlice=sliced.reduce((a,r)=>a+r.ordersDelivered,0);
  const newSlice=sliced.reduce((a,r)=>a+r.newUsers,0);
  const clkSlice=sliced.reduce((a,r)=>a+r.clicks+r.commands,0);
  const blkSlice=sliced.reduce((a,r)=>a+r.blockedByUsers,0);
  let h='';
  const alerts=[];
  if(d.paused)alerts.push('المتجر متوقف مؤقتًا.');
  if(d.review>0)alerts.push(d.review+' طلب بانتظار المراجعة اليدوية.');
  if(t.costAlerts>0)alerts.push(t.costAlerts+' منتج متوقف بسبب تجاوز سقف التكلفة.');
  if(an.blockedByUsers>0)alerts.push(an.blockedByUsers+' مستخدم حظر البوت (403).');
  if(d.binance?.unsafePermissions)alerts.push('مفتاح Binance يملك صلاحيات تداول أو سحب غير آمنة!');
  if(d.bybit?.unsafePermissions)alerts.push('مفتاح Bybit ليس للقراءة فقط!');
  const badApi=Boolean(d.binance?.unsafePermissions||d.bybit?.unsafePermissions);
  if(alerts.length)h+='<div class="notice'+(badApi||t.costAlerts?' err':'')+'"><span>'+alerts.map(esc).join(' · ')+'</span><button class="sm" data-jump="'+(d.review>0?'Orders':t.costAlerts>0?'Products':badApi?'Payments':'Users')+'">فحص الآن</button></div>';

  h+='<div class="kpi-strip">'+
    kpiCell('المبيعات ('+uiState.range+' يوم)',esc(fmtUsdt(revSlice,false)),'الإجمالي الكلي '+esc(fmtUsdt(t.revenue,false)))+
    kpiCell('الربح التقديري ('+uiState.range+' يوم)',esc(fmtUsdt(profSlice,false)),'الإجمالي الكلي '+esc(fmtUsdt(t.estProfitCents,false)),'green')+
    kpiCell('المسلّمة ('+uiState.range+' يوم)',String(ordSlice),'الكل '+t.delivered+' · مراجعة '+d.review)+
    kpiCell('مستخدمون جدد ('+uiState.range+' يوم)',String(newSlice),'الإجمالي '+(an.totalUsers??0)+' · نشط 7 أيام: '+(an.active7d??0))+
    kpiCell('التفاعلات ('+uiState.range+' يوم)',String(clkSlice),'مدى الحياة '+((an.totalClicks||0)+(an.totalCommands||0)))+
    kpiCell('حظر 403 / إداري',(an.blockedByUsers||0)+' / '+(an.bannedUsers||0),'كتم '+(an.alertsMuted||0)+' · آخر '+uiState.range+' يوم: '+blkSlice,(an.blockedByUsers||an.bannedUsers)?'red':'')+
  '</div>';

  const pSeries=uiState.primaryMetric==='orders'
    ?[{label:'مُسلّم',values:sliced.map(r=>r.ordersDelivered)},{label:'مُنشأ',values:sliced.map(r=>r.ordersCreated)}]
    :uiState.primaryMetric==='topups'
      ?[{label:'الشحن (USDT)',values:sliced.map(r=>r.topupsCents/100)}]
      :uiState.primaryMetric==='engagement'
        ?[{label:'مستخدمون جدد',values:sliced.map(r=>r.newUsers)},{label:'نقرات وأوامر',values:sliced.map(r=>r.clicks+r.commands)}]
        :uiState.primaryMetric==='safety'
          ?[{label:'حظر البوت (403)',values:sliced.map(r=>r.blockedByUsers)},{label:'حظر إداري',values:sliced.map(r=>r.bannedCount)}]
          :uiState.primaryMetric==='broadcasts'
            ?[{label:'إعلانات',values:sliced.map(r=>r.broadcastsSent)},{label:'استخدام أكواد',values:sliced.map(r=>r.redeemClaims)}]
            :[{label:'المبيعات (USDT)',values:sliced.map(r=>r.revenueCents/100)},{label:'الربح (USDT)',values:sliced.map(r=>r.profitCents/100)}];
  pSeries.forEach((series,i)=>{series.color=i?'#3471d9':'#ee8700'});
  const isMoney=['revenue','topups'].includes(uiState.primaryMetric);
  const pFmt=isMoney?(v=>'$'+Number(v).toFixed(2)):(v=>String(Math.round(v)));

  h+='<section class="panel activity"><div class="panel-head"><h2>النشاط اليومي</h2>'+
    '<div class="row"><div class="seg">'+
    [['revenue','المبيعات والأرباح'],['orders','الطلبات'],['topups','الشحن'],['engagement','المستخدمون والنقرات'],['safety','الحظر'],['broadcasts','البث والأكواد']]
      .map(([k,l])=>'<button type="button" data-pm="'+k+'" aria-pressed="'+(uiState.primaryMetric===k)+'">'+l+'</button>').join('')+
    '</div><div class="seg">'+[7,14,30].map(n=>'<button type="button" data-range="'+n+'" aria-pressed="'+(uiState.range===n)+'">'+n+' ي</button>').join('')+'</div></div></div>'+
    '<div class="plot-pad">'+renderCurve({id:'main',labels,series:pSeries,fmtY:pFmt,height:320})+'</div>'+
    '<div class="legend-row">'+pSeries.map(x=>'<span><i class="dot" style="background:'+x.color+'"></i>'+esc(x.label)+'</span>').join('')+'</div></section>';
  postRender.push(()=>bindChart('main',labels,pSeries,pFmt));

  h+='<div class="two-col">'+
    '<section class="panel"><div class="panel-head"><h2>توجيه تيليجرام والمراقب</h2><button class="sm ghost" data-jump="Broadcasts" type="button">إعداد</button></div>'+
    '<div class="table-wrap compact"><table><caption class="sr-only">قنوات ومجموعات تيليجرام</caption><thead><tr><th>الهدف</th><th>المتغير</th><th>النوع</th><th>الحالة</th></tr></thead><tbody>'+
    (d.chatTargets||[]).map(ct=>{
      const sg=ct.chatType==='supergroup'||ct.chatType==='group';
      const lblAr=ct.role==='updates'?'مجموعة التحديثات والصفقات':ct.role==='stock'?'مجموعة تنبيهات المخزون':'القناة الرئيسية';
      const mode=!ct.configured?'<span class="badge warn">غير مضبوط</span>':sg?'<span class="badge ok">مجموعة · متحركة</span>':ct.chatType==='channel'?'<span class="badge blue">قناة · عادية</span>':'<span class="badge">غير مؤكد</span>';
      return '<tr><td><b>'+esc(lblAr)+'</b></td><td class="mono dim">'+esc(ct.envKey)+'</td><td>'+mode+'</td><td><span class="badge '+(ct.enabled?'ok':'')+'">'+(ct.enabled?'مفعل':'متوقف')+'</span></td></tr>';
    }).join('')+
    '<tr><td><b>مراقب الكتالوج</b></td><td class="mono dim">'+(w.totalPolls||0)+' فحص</td><td class="muted">'+(w.totalEvents||0)+' تغيير · '+(w.backoffCount||0)+' تراجع</td><td><span class="badge '+(w.running?'ok':'warn')+'">'+(w.running?Math.round((w.pollIntervalMs||3000)/1000)+' ث':'خامل')+'</span></td></tr>'+
    '</tbody></table></div></section>'+

    '<section class="panel"><div class="panel-head"><h2>أحدث الطلبات الحقيقية</h2><button class="sm ghost" data-jump="Orders" type="button">عرض الكل</button></div>'+
    '<div class="table-wrap compact"><table><caption class="sr-only">أحدث الطلبات</caption><thead><tr><th>المعرف</th><th>المنتج</th><th class="num">السعر</th><th>الحالة</th></tr></thead><tbody>'+
    (d.orders.filter(o=>!o.isPreview).slice(0,7).map(o=>'<tr><td class="mono dim">#'+esc(o.id.slice(0,8))+'</td><td><span class="truncate" title="'+esc(o.name)+'">'+esc(o.name)+'</span></td><td class="num mono">'+esc(fmtUsdt(o.price,false))+'</td><td><span class="badge '+stateBadge(o.state)+'">'+esc(STATE_AR[o.state]||o.state)+'</span></td></tr>').join('')||'<tr><td colspan="4" class="muted">لا توجد طلبات مدفوعة بعد.</td></tr>')+
    '</tbody></table></div></section>'+
  '</div>';

  h+='<section class="panel"><div class="panel-head"><h2>أحدث سجلات التدقيق</h2><button class="sm ghost" data-jump="Settings" type="button">السجل الكامل</button></div>'+
    '<div class="table-wrap compact"><table><caption class="sr-only">سجل التدقيق</caption><thead><tr><th>الوقت</th><th>المنفذ</th><th>الإجراء</th><th>الملخص</th></tr></thead><tbody>'+
    (d.audit.slice(0,8).map(a=>'<tr><td class="dim" style="white-space:nowrap">منذ '+esc(fmtAgo(a.at))+'</td><td>'+esc(a.actor)+'</td><td><span class="badge violet mono">'+esc(a.action)+'</span></td><td>'+esc(a.summary||a.target)+'</td></tr>').join('')||'<tr><td colspan="4" class="muted">لا توجد أحداث مسجلة.</td></tr>')+
    '</tbody></table></div></section>';
  return h;
}

function structuredToLines(card){
  if(!card)return {summary:'',accessLine:'',features:'',exclusions:'',warnings:'',requirements:'',warrantyLine:''};
  return {
    summary:card.summary||'',
    accessLine:card.accessLine||'',
    features:(card.features||[]).join('\n'),
    exclusions:(card.exclusions||[]).join('\n'),
    warnings:(card.warnings||[]).join('\n'),
    requirements:(card.requirements||[]).map(r=>(r.icon||'info')+': '+r.text).join('\n'),
    warrantyLine:card.warrantyLine||''
  };
}
function linesToStructured(prefix){
  const readL=id=>String($(id)?.value||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const parseReqs=id=>readL(id).map(line=>{
    const m=line.match(/^(mail|region|card|clock|bell|info|link|shield|check|cross|alert)\s*:\s*(.+)$/i);
    return m?{icon:m[1].toLowerCase(),text:m[2].trim()}:{icon:'info',text:line};
  });
  const mk=lang=>({
    summary:String($(prefix+lang+'Sum')?.value||'').trim(),
    accessLine:String($(prefix+lang+'Acc')?.value||'').trim(),
    features:readL(prefix+lang+'Feat'),
    exclusions:readL(prefix+lang+'Excl'),
    warnings:readL(prefix+lang+'Warn'),
    requirements:parseReqs(prefix+lang+'Req'),
    warrantyLine:String($(prefix+lang+'War')?.value||'').trim()
  });
  const ar=mk('Ar'),en=mk('En');
  const has=c=>c.summary||c.accessLine||c.features.length||c.exclusions.length||c.warnings.length||c.requirements.length||c.warrantyLine;
  return (has(ar)||has(en))?{...(has(ar)?{ar}:{}),...(has(en)?{en}:{})}:null;
}

function renderProducts(d,uncached){
  const activeCnt=d.products.filter(p=>p.active).length;
  const hiddenCnt=d.products.length-activeCnt;
  const featCnt=d.products.filter(p=>p.featured).length;
  const oosCnt=d.products.filter(p=>p.routed&&!p.inStock).length;
  const alertCnt=d.products.filter(p=>p.costAlert).length;
  const hideOos=d.settings.hideOutOfStockOnShop!==false;
  const pendProds=d.pendingProducts||[];
  const pendDrops=d.pendingPriceDrops||[];
  const dupGroups=d.duplicateGroups||[];

  let h='<div class="kpi-strip k5">'+
    kpiCell('إجمالي المنتجات',String(d.products.length),'مرتبط: '+d.products.filter(p=>p.routed).length)+
    kpiCell('ظاهرة في المتجر',String(activeCnt),'مخفية يدويًا: '+hiddenCnt,'green')+
    kpiCell('بانتظار الموافقة',String(pendProds.length),'مخبأة حتى اعتمادك',pendProds.length?'amber':'')+
    kpiCell('تخفيضات مقترحة',String(pendDrops.length),'الربح الثابت محفوظ',pendDrops.length?'amber':'')+
    kpiCell('تنبيهات تكلفة / تكرار',alertCnt+' / '+dupGroups.length,'مميزة: '+featCnt+' · نفد: '+oosCnt,alertCnt?'red':'')+
  '</div>';

  h+='<div class="seg" style="margin-bottom:4px">'+
    [['catalog','المنشور ('+d.products.length+')'],['pending','بانتظار الموافقة ('+pendProds.length+')'],['drops','تخفيضات الأسعار ('+pendDrops.length+')'],['dups','التكرارات ('+dupGroups.length+')']]
      .map(([k,lbl])=>'<button type="button" data-pview="'+k+'" aria-pressed="'+(uiState.productView===k)+'">'+lbl+'</button>').join('')+
  '</div>';

  if(uiState.productView==='pending'){
    h+='<section class="panel"><div class="panel-head"><h2>منتجات جديدة بانتظار الموافقة ('+pendProds.length+')</h2><small>لا تظهر في المتجر أو القنوات حتى تعتمدها</small></div>'+
      '<div class="panel-body">'+
      (pendProds.length?pendProds.map(pp=>{
        const dr=uiState.pendingDrafts[pp.id]||{};
        const priceVal=dr.priceUsd??fmtDec(pp.suggestedPriceCents||(pp.costCents?pp.costCents+50:100));
        const profC=pp.costCents&&parseDecCents(priceVal)?parseDecCents(priceVal)-pp.costCents:null;
        return '<div class="subpanel" style="margin-bottom:10px">'+
          '<div class="spread" style="margin-bottom:8px"><div><b>'+esc(pp.name)+'</b> <span class="badge blue mono">'+esc(srcLabel(pp.source))+'</span> '+(pp.manual?'<span class="badge blue">يدوي</span>':'<span class="badge ok">تلقائي</span>')+' <span class="badge">مخزون: '+esc(pp.stock??'—')+'</span></div><div class="mono dim">التكلفة: <b>'+esc(pp.costCents?usd(pp.costCents):'—')+'</b>'+(profC!==null?' · الربح: <b style="color:var(--green)">'+esc(fmtUsdt(profC,false))+'</b>':'')+'</div></div>'+
          '<div class="form-grid">'+
            '<div class="field"><label>اسم العرض (عربي)</label><input data-pp-name-ar="'+esc(pp.id)+'" value="'+esc(dr.customNameAr||'')+'" placeholder="'+esc(pp.name)+'"></div>'+
            '<div class="field"><label>العلامة التجارية</label><select data-pp-brand="'+esc(pp.id)+'"><option value="">تلقائي</option>'+d.brands.map(b=>'<option value="'+esc(b.key)+'"'+((dr.brand??pp.brand)===b.key?' selected':'')+'>'+esc(b.name)+'</option>').join('')+'<option value="more">أخرى</option></select></div>'+
            '<div class="field"><label>سعر البيع (USDT)</label><input data-pp-price="'+esc(pp.id)+'" type="number" step="0.01" min="0.01" value="'+esc(priceVal)+'"></div>'+
            '<div class="field"><label>التسليم</label><select data-pp-deliv="'+esc(pp.id)+'"><option value="">افتراضي</option><option value="auto"'+(dr.deliveryMode==='auto'?' selected':'')+'>تلقائي (أخضر)</option><option value="manual"'+(dr.deliveryMode==='manual'?' selected':'')+'>يدوي (أزرق)</option></select></div>'+
          '</div>'+
          '<div class="row" style="margin-top:8px;justify-content:space-between">'+
            '<label class="row muted" style="font-size:12px"><input type="checkbox" data-pp-ann="'+esc(pp.id)+'" checked> إعلان المنتج في @vexosubstock عند الاعتماد</label>'+
            '<div class="row">'+
              '<button class="sm ghost" type="button" data-pp-rephrase="'+esc(pp.id)+'">إعادة صياغة الوصف</button>'+
              '<button class="sm danger" type="button" data-pp-dismiss="'+esc(pp.id)+'">تجاهل</button>'+
              '<button class="sm ok" type="button" data-pp-approve="'+esc(pp.id)+'">اعتماد ونشر</button>'+
            '</div>'+
          '</div>'+
          (dr.descStructured?.ar?'<div class="desc-box" dir="rtl" style="margin-top:8px"><b>'+esc(dr.descStructured.ar.summary)+'</b>\n'+esc(dr.descStructured.ar.accessLine)+'\n'+esc((dr.descStructured.ar.features||[]).join(' · '))+'</div>':'')+
        '</div>';
      }).join(''):'<p class="muted" style="margin:0">لا توجد منتجات جديدة بانتظار الموافقة حاليًا. عند إضافة الموردين أي منتج جديد سيظهر هنا تلقائيًا مع تنبيه خاص لك.</p>')+
      '</div></section>';
    return h;
  }

  if(uiState.productView==='drops'){
    h+='<section class="panel"><div class="panel-head"><h2>تخفيضات الأسعار المقترحة ('+pendDrops.length+')</h2>'+(pendDrops.length?'<button class="sm ok" id="applyAllDropsBtn" type="button">اعتماد الكل</button>':'')+'</div>'+
      '<div class="table-wrap"><table><thead><tr><th>المنتج</th><th>المصدر</th><th class="num">التكلفة</th><th class="num">الربح الثابت</th><th class="num">السعر</th><th>إجراءات</th></tr></thead><tbody>'+
      (pendDrops.map(pd=>'<tr><td><b>'+esc(pd.name)+'</b></td><td><span class="badge blue mono">'+esc(srcLabel(pd.source))+'</span></td><td class="num mono">'+esc(usd(pd.oldCost))+' → '+esc(usd(pd.newCost))+'</td><td class="num mono" style="color:var(--green)">+'+esc(fmtUsdt(pd.keptProfitCents,false))+'</td><td class="num mono">'+esc(usd(pd.oldPrice))+' → <b>'+esc(usd(pd.newPrice))+'</b> (-'+pd.dropPct+'%)</td><td><div class="row" style="flex-wrap:nowrap;gap:4px"><button class="sm ok" type="button" data-pd-apply="'+esc(pd.id)+'">اعتماد</button><button class="sm ghost" type="button" data-pd-dismiss="'+esc(pd.id)+'">تجاهل</button></div></td></tr>').join('')||'<tr><td colspan="6" class="muted">لا توجد تخفيضات معلقة حاليًا (الوضع التلقائي يطبقها مباشرة مع الحفاظ على نفس مبلغ الربح).</td></tr>')+
      '</tbody></table></div></section>';
    return h;
  }

  if(uiState.productView==='dups'){
    h+='<section class="panel"><div class="panel-head"><h2>كشف المنتجات المكررة أو المتقاربة ('+dupGroups.length+')</h2><small>اخفِ العروض الأضعف بنقرة واحدة</small></div><div class="panel-body">'+
      (dupGroups.length?dupGroups.map(dg=>'<div class="subpanel" style="margin-bottom:10px"><div style="margin-bottom:6px"><b>'+esc(brandLabel(d,dg.items[0]?.brand)||dg.key)+'</b> · '+dg.items.length+' عروض متقاربة</div>'+
        dg.items.map(it=>'<div class="spread" style="padding:5px 0;border-top:1px solid var(--border)"><div><span dir="auto"><b>'+esc(it.name)+'</b></span> <span class="badge '+(it.inStock?'ok':'err')+'">'+(it.inStock?'متوفر':'نفد')+'</span> '+(it.source?'<span class="badge blue mono">'+esc(srcLabel(it.source))+'</span>':'')+'</div><div class="row"><span class="mono">'+esc(usd(it.price))+(it.liveCost?' / '+esc(usd(it.liveCost)):'')+'</span><button class="sm ghost" type="button" data-preview-prod="plan:'+esc(it.id)+'">معاينة</button><button class="sm warn" type="button" data-toggle="'+esc(it.id)+'">إخفاء</button></div></div>').join('')+
      '</div>').join(''):'<p class="muted" style="margin:0">لا توجد تكرارات ظاهرة حاليًا.</p>')+
      '</div></section>';
    return h;
  }

  const q=uiState.productQuery.toLowerCase();
  let list=d.products.filter(p=>{
    const brName=brandLabel(d,p.brand);
    if(q&&!((p.customNameAr||'')+' '+(p.customNameEn||'')+' '+(p.customNameFr||'')+' '+(p.customName||p.name)+' '+p.id+' '+(p.notes||'')+' '+brName).toLowerCase().includes(q))return false;
    if(uiState.productBrand!=='all'){
      if(uiState.productBrand==='none'&&p.brand)return false;
      if(uiState.productBrand!=='none'&&p.brand!==uiState.productBrand)return false;
    }
    if(uiState.productFilter==='active')return p.active;
    if(uiState.productFilter==='hidden')return !p.active;
    if(uiState.productFilter==='featured')return !!p.featured;
    if(uiState.productFilter==='routed')return !!p.routed;
    if(uiState.productFilter==='demo')return !p.routed;
    if(uiState.productFilter==='auto')return !p.deliveryMode?!p.liveManual:p.deliveryMode==='auto';
    if(uiState.productFilter==='manual')return p.deliveryMode==='manual'||(!p.deliveryMode&&p.liveManual);
    if(uiState.productFilter==='alert')return !!p.costAlert;
    if(uiState.productFilter==='locked')return !!p.priceLocked;
    if(uiState.productFilter==='oos')return p.routed&&!p.inStock;
    return true;
  });

  if(uiState.productSort==='priority')list=list.slice().sort((a,b)=>Number(Boolean(b.featured))-Number(Boolean(a.featured))||(b.sortOrder||0)-(a.sortOrder||0)||Number(Boolean(b.active))-Number(Boolean(a.active))||collator.compare(a.customNameAr||a.customName||a.name,b.customNameAr||b.customName||b.name));
  else if(uiState.productSort==='profit_desc')list=list.slice().sort((a,b)=>((b.routed&&(b.liveCost||b.cost))?b.price-(b.liveCost||b.cost):-999999)-((a.routed&&(a.liveCost||a.cost))?a.price-(a.liveCost||a.cost):-999999));
  else if(uiState.productSort==='price_asc')list=list.slice().sort((a,b)=>(a.price||0)-(b.price||0));
  else if(uiState.productSort==='price_desc')list=list.slice().sort((a,b)=>(b.price||0)-(a.price||0));
  else if(uiState.productSort==='updated')list=list.slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));

  const selIds=Object.keys(uiState.selectedProducts).filter(id=>uiState.selectedProducts[id]);

  h+='<section class="panel"><div class="panel-head"><h2>التحكم في المنتجات ('+list.length+'/'+d.products.length+')</h2>'+
    '<div class="row">'+
      '<button class="sm ghost" id="previewShopBtn" type="button">معاينة المتجر</button>'+
      '<button class="sm '+(hideOos?'ok':'warn')+'" id="toggleHideOosBtn" type="button">إخفاء المنتهي: '+(hideOos?'مفعل':'معطل')+'</button>'+
      '<button class="sm primary" id="toggleCreateBtn" type="button">'+(uiState.showCreate?'إغلاق النموذج':'+ منتج جديد')+'</button>'+
    '</div></div>';

  if(uiState.showCreate){
    const dr=uiState.createDraft;
    h+='<form id="createProdForm" class="panel-body" style="border-bottom:1px solid var(--border);background:var(--bg)">'+
      '<div class="form-grid">'+
        '<div class="field"><label for="cpName">اسم العرض</label><input id="cpName" required maxlength="90" value="'+esc(dr.name)+'" placeholder="باقة برو · شهر واحد"></div>'+
        '<div class="field"><label for="cpPrice">سعر البيع (USDT)</label><input id="cpPrice" type="number" step="0.01" min="0.01" max="10000" required value="'+esc(dr.price)+'"></div>'+
        '<div class="field"><label for="cpBrand">العلامة التجارية</label><select id="cpBrand"><option value="">تجريبي فقط (خارج /shop)</option>'+d.brands.map(b=>'<option value="'+esc(b.key)+'"'+(dr.brand===b.key?' selected':'')+'>'+esc(b.name)+'</option>').join('')+'<option value="more"'+(dr.brand==='more'?' selected':'')+'>أخرى</option></select></div>'+
        '<div class="field"><label for="cpDelay">نوع التسليم</label><select id="cpDelay"><option value="0"'+(dr.delay==='0'?' selected':'')+'>تلقائي (أخضر)</option><option value="1"'+(dr.delay==='1'?' selected':'')+'>يدوي (أزرق)</option></select></div>'+
        '<div class="field"><label for="cpSort">أولوية الظهور</label><input id="cpSort" type="number" min="-999" max="999" value="'+esc(dr.sortOrder||'0')+'"></div>'+
      '</div><div class="three-col" style="margin-top:8px">'+
        '<div class="field"><label for="cpDescAr">الوصف بالعربية</label><textarea id="cpDescAr" dir="rtl" maxlength="500">'+esc(dr.descAr)+'</textarea></div>'+
        '<div class="field"><label for="cpDesc">الوصف بالإنجليزية</label><textarea id="cpDesc" dir="ltr" maxlength="500">'+esc(dr.desc)+'</textarea></div>'+
        '<div class="field"><label for="cpDescFr">الوصف بالفرنسية</label><textarea id="cpDescFr" dir="ltr" maxlength="500">'+esc(dr.descFr)+'</textarea></div>'+
      '</div><div class="row" style="margin-top:10px"><button class="primary sm" type="submit">إنشاء المنتج</button></div></form>';
  }

  if(selIds.length){
    h+='<div class="bulk-bar"><b>تم تحديد '+selIds.length+' منتج</b>'+
      '<button class="sm ok" data-bulk="show" type="button">إظهار</button>'+
      '<button class="sm warn" data-bulk="hide" type="button">إخفاء</button>'+
      '<button class="sm" data-bulk="lock" type="button">قفل السعر</button>'+
      '<button class="sm" data-bulk="unlock" type="button">فك القفل</button>'+
      '<button class="sm" data-bulk="feature" type="button">تمييز</button>'+
      '<button class="sm" data-bulk="unfeature" type="button">إلغاء التمييز</button>'+
      '<button class="sm ghost" data-bulk="reprice" type="button">تطبيق المقترح</button>'+
      '<select id="bulkBrandSel" aria-label="تعيين علامة تجارية"><option value="">اختر علامة…</option>'+d.brands.map(b=>'<option value="'+esc(b.key)+'"'+(uiState.bulkBrand===b.key?' selected':'')+'>'+esc(b.name)+'</option>').join('')+'<option value="more">أخرى</option></select>'+
      '<button class="sm" id="bulkBrandBtn" type="button">تعيين العلامة</button>'+
      '<button class="sm danger" id="bulkDeleteBtn" type="button">حذف المحدد</button>'+
      '<button class="sm ghost" id="clearSelBtn" type="button">إلغاء التحديد</button></div>';
  }

  h+='<div class="toolbar">'+
    '<input class="wide" id="prodSearch" placeholder="ابحث بالاسم، المعرف، العلامة، الملاحظة…" value="'+esc(uiState.productQuery)+'">'+
    '<select id="prodBrandFilter" aria-label="تصفية حسب العلامة"><option value="all">كل العلامات</option><option value="none"'+(uiState.productBrand==='none'?' selected':'')+'>بدون تجاوز علامة</option>'+d.brands.map(b=>'<option value="'+esc(b.key)+'"'+(uiState.productBrand===b.key?' selected':'')+'>'+esc(b.name)+'</option>').join('')+'<option value="more"'+(uiState.productBrand==='more'?' selected':'')+'>أخرى</option></select>'+
    '<select id="prodSortSel" aria-label="ترتيب العرض">'+[['priority','الترتيب: الأولوية ثم الاسم'],['profit_desc','الأعلى ربحًا'],['price_asc','الأقل سعرًا'],['price_desc','الأعلى سعرًا'],['updated','الأحدث تعديلًا']].map(([k,l])=>'<option value="'+k+'"'+(uiState.productSort===k?' selected':'')+'>'+l+'</option>').join('')+'</select>'+
    '<div class="chips">'+[['all','الكل'],['active','ظاهر'],['hidden','مخفي'],['featured','مميز'],['routed','مرتبط'],['demo','مخصص'],['auto','تلقائي'],['manual','يدوي'],['alert','تنبيه تكلفة'],['locked','مقفل'],['oos','نفد المخزون']].map(([k,l])=>'<button class="chip" type="button" data-pfilter="'+k+'" aria-pressed="'+(uiState.productFilter===k)+'">'+l+'</button>').join('')+'</div></div>';

  h+='<div class="table-wrap table-stacked" tabindex="0" role="region" aria-label="جدول المنتجات"><table id="tblProducts" data-sortable><caption class="sr-only">كتالوج المنتجات</caption><thead><tr>'+
    '<th style="width:32px"><input type="checkbox" id="selAllProd" aria-label="تحديد المنتجات الظاهرة"></th>'+
    sortBtn('tblProducts','المنتج')+sortBtn('tblProducts','الحالة والظهور')+sortBtn('tblProducts','السقف',true)+sortBtn('tblProducts','التكلفة الحية',true)+sortBtn('tblProducts','الربح',true)+sortBtn('tblProducts','السعر (USDT)',true)+'<th style="width:215px">إجراءات</th>'+
    '</tr></thead><tbody>';

  h+=list.map(p=>{
    const effCost=p.liveCost||p.cost||0;
    const margin=p.routed&&effCost?p.price-effCost:0;
    const iconId=p.brand&&d.emoji[p.brand]?d.emoji[p.brand]:'';
    const checked=Boolean(uiState.selectedProducts[p.id]);
    const isManual=p.deliveryMode==='manual'||(!p.deliveryMode&&p.liveManual);
    const disp=p.customNameAr||p.customName||p.name;
    const brLbl=brandLabel(d,p.brand);
    const stFlags=[
      !p.active?'<span class="badge">مخفي</span>':'',
      p.costAlert?'<span class="badge err">فوق السقف</span>':'',
      p.routed&&!p.inStock?'<span class="badge err">نفد</span>':'',
      p.lowBalance?'<span class="badge warn">رصيد منخفض</span>':'',
      p.priceLocked?'<span class="badge blue">مقفل</span>':'',
      p.featured?'<span class="badge violet">مميز</span>':'',
      p.sortOrder?'<span class="badge cyan">ترتيب '+esc(p.sortOrder)+'</span>':'',
      p.active&&(!p.routed||p.inStock)&&!p.costAlert?'<span class="badge '+(isManual?'blue':'ok')+'">'+(isManual?'يدوي':'تلقائي')+'</span>':'',
      Number.isInteger(p.stock)&&p.stock>0?'<span class="badge mono">×'+p.stock+'</span>':''
    ].filter(Boolean).join(' ');
    let row='<tr><td data-lbl="تحديد"><input type="checkbox" data-sel-prod="'+esc(p.id)+'"'+(checked?' checked':'')+' aria-label="تحديد '+esc(disp)+'"></td>'+
      '<td data-lbl="المنتج" data-value="'+esc(disp)+'"><div class="row" style="flex-wrap:nowrap;gap:7px">'+thumbHtml(iconId,uncached,'VX')+'<div style="min-width:0"><span class="truncate" dir="auto" title="'+esc(p.name)+'"><b>'+esc(disp)+'</b></span>'+(brLbl?'<br><small class="dim">'+esc(brLbl)+'</small>':'')+'</div></div></td>'+
      '<td data-lbl="الحالة">'+stFlags+'</td>'+
      '<td class="num mono dim" data-lbl="السقف" data-value="'+(p.cost||0)+'">'+(p.routed?esc(usd(p.cost)):'—')+'</td>'+
      '<td class="num mono" data-lbl="التكلفة الحية" data-value="'+(p.liveCost||0)+'">'+(p.routed?(p.liveCost?esc(srcLabel(p.liveSource)+' '+usd(p.liveCost)):'<span class="muted">نفد</span>'):'—')+'</td>'+
      '<td class="num mono" data-lbl="الربح" data-value="'+margin+'" style="color:'+(margin>0?'var(--green)':margin<0?'#b52937':'var(--dim)')+'">'+(p.routed&&effCost?esc(profitText(p.price,effCost)):'—')+'</td>'+
      '<td class="num" data-lbl="السعر" data-value="'+p.price+'"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap;gap:4px"><input type="number" step="0.01" min="0.01" max="10000" style="width:74px;padding:3px 6px;min-height:28px" id="p'+esc(p.id)+'" value="'+esc(fmtDec(p.price))+'" aria-label="سعر USDT لـ '+esc(disp)+'"><button class="sm" data-price="'+esc(p.id)+'" type="button">حفظ</button></div></td>'+
      '<td data-lbl="إجراءات"><div class="row" style="flex-wrap:nowrap;gap:4px">'+
        (p.costAlert?'<button class="sm ok" data-approve-cost="'+esc(p.id)+'" type="button">اعتماد</button>':'')+
        '<button class="sm ghost" data-preview-prod="'+esc(p.previewCmd||('item:'+p.id))+'" type="button">معاينة</button>'+
        '<button class="sm '+(p.active?'ghost':'ok')+'" data-toggle="'+esc(p.id)+'" type="button">'+(p.active?'إخفاء':'إظهار')+'</button>'+
        '<button class="sm '+(uiState.editingProduct===p.id?'primary':'ghost')+'" data-edit-prod="'+esc(p.id)+'" type="button">'+(uiState.editingProduct===p.id?'إغلاق':'تعديل')+'</button>'+
      '</div></td></tr>';

    if(uiState.editingProduct===p.id){
      const ed=uiState.editDraft&&uiState.editDraft.id===p.id?uiState.editDraft:{
        id:p.id,price:fmtDec(p.price),active:p.active?'1':'0',
        customName:p.customName||'',customNameAr:p.customNameAr||'',customNameEn:p.customNameEn||'',customNameFr:p.customNameFr||'',
        brand:p.brand||'',featured:p.featured?'1':'0',lock:p.priceLocked?'1':'0',
        deliveryMode:p.deliveryMode||'',sortOrder:String(p.sortOrder||0),
        descAr:p.customDescAr||'',descEn:p.customDescEn||'',descFr:p.customDescFr||'',notes:p.notes||''
      };
      const hist=(p.costHistory||[]).map(c=>c.cost);
      row+='<tr class="expand-row"><td colspan="8"><form data-update-prod="'+esc(p.id)+'">'+
        '<div class="edit-section"><p class="edit-section-title">الظهور والتصنيف والتسعير</p><div class="form-grid">'+
          '<div class="field"><label for="epActive">الظهور في المتجر</label><select id="epActive"><option value="1"'+(ed.active==='1'?' selected':'')+'>ظاهر</option><option value="0"'+(ed.active==='0'?' selected':'')+'>مخفي</option></select></div>'+
          '<div class="field"><label for="epBrand">تجاوز العلامة التجارية</label><select id="epBrand"><option value="">تلقائي (افتراضي)</option>'+d.brands.map(b=>'<option value="'+esc(b.key)+'"'+(ed.brand===b.key?' selected':'')+'>'+esc(b.name)+'</option>').join('')+'<option value="more"'+(ed.brand==='more'?' selected':'')+'>أخرى</option></select></div>'+
          '<div class="field"><label for="epSort">ترتيب الظهور (الأعلى أولًا)</label><input id="epSort" type="number" min="-999" max="999" value="'+esc(ed.sortOrder)+'"></div>'+
          '<div class="field"><label for="epFeat">تمييز المنتج</label><select id="epFeat"><option value="0"'+(ed.featured==='0'?' selected':'')+'>عادي</option><option value="1"'+(ed.featured==='1'?' selected':'')+'>مميز في الأعلى</option></select></div>'+
          '<div class="field"><label for="epDeliv">نوع التسليم المعروض</label><select id="epDeliv"><option value=""'+(ed.deliveryMode===''?' selected':'')+'>افتراضي المورد</option><option value="auto"'+(ed.deliveryMode==='auto'?' selected':'')+'>تلقائي (أخضر)</option><option value="manual"'+(ed.deliveryMode==='manual'?' selected':'')+'>يدوي (أزرق)</option></select></div>'+
          '<div class="field"><label for="epLock">قفل السعر</label><select id="epLock"><option value="0"'+(ed.lock==='0'?' selected':'')+'>يقبل التخفيض التلقائي</option><option value="1"'+(ed.lock==='1'?' selected':'')+'>مقفل يدويًا</option></select></div>'+
          '<div class="field"><label for="epPrice">سعر البيع (USDT)</label><div class="row" style="flex-wrap:nowrap;gap:4px"><input id="epPrice" type="number" step="0.01" min="0.01" max="10000" value="'+esc(ed.price)+'">'+(p.suggestedCents?'<button class="sm ghost" type="button" id="epUseSugBtn" data-sug="'+esc(fmtDec(p.suggestedCents))+'">مقترح '+esc(fmtDec(p.suggestedCents))+'</button>':'')+'</div></div>'+
        '</div></div>'+
        '<div class="edit-section"><p class="edit-section-title">الأسماء المخصصة (اتركه فارغًا لاستخدام الاسم التلقائي النظيف)</p><div class="form-grid">'+
          '<div class="field"><label for="epName">اسم عام (لكل اللغات)</label><input id="epName" maxlength="90" value="'+esc(ed.customName)+'" placeholder="'+esc(p.name)+'"></div>'+
          '<div class="field"><label for="epNameAr">الاسم بالعربية</label><input id="epNameAr" dir="rtl" maxlength="90" value="'+esc(ed.customNameAr)+'" placeholder="مثال: شات جي بي تي بلس · شهر"></div>'+
          '<div class="field"><label for="epNameEn">الاسم بالإنجليزية</label><input id="epNameEn" dir="ltr" maxlength="90" value="'+esc(ed.customNameEn)+'" placeholder="ChatGPT Plus · 1 Month"></div>'+
          '<div class="field"><label for="epNameFr">الاسم بالفرنسية</label><input id="epNameFr" dir="ltr" maxlength="90" value="'+esc(ed.customNameFr)+'" placeholder="ChatGPT Plus · 1 mois"></div>'+
        '</div></div>'+
        '<div class="edit-section"><p class="edit-section-title">توجيه المورد (تثبيت أو حظر مصدر لهذا المنتج)</p><div class="form-grid">'+
          '<div class="field"><label for="epPin">تثبيت مورد معين</label><select id="epPin"><option value=""'+(((ed.supplierPin??p.supplierPin)||'')===''?' selected':'')+'>تلقائي (الأرخص)</option>'+['hmk','assm','bat','ds','tvr','tiger','bunny'].map(k=>'<option value="'+k+'"'+(((ed.supplierPin??p.supplierPin)||'')===k?' selected':'')+'>'+srcLabel(k)+'</option>').join('')+'</select></div>'+
          '<div class="field" style="grid-column:span 2"><label>حظر مصادر غير موثوقة لهذا المنتج</label><div class="row" style="gap:14px;flex-wrap:wrap;padding-top:6px">'+['hmk','assm','bat','ds','tvr','tiger','bunny'].map(k=>'<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);white-space:nowrap;margin:0;cursor:pointer"><input type="checkbox" class="ep-blk" value="'+k+'" style="width:auto;margin:0"'+(((ed.blockedSources??p.blockedSources)||[]).includes(k)?' checked':'')+'> '+srcLabel(k)+'</label>').join('')+'</div></div>'+
        '</div></div>'+
        '<div class="edit-section"><div class="spread" style="margin-bottom:8px"><p class="edit-section-title" style="margin:0">البطاقة المنظمة الجديدة (العربية + الإنجليزية المخفية للضغط)</p><button class="sm ghost" type="button" id="epImportDescBtn" data-id="'+esc(p.id)+'">استيراد وإعادة صياغة من API</button></div>'+
          (()=>{const stD=ed.descStructured!==undefined?ed.descStructured:p.descStructured;const arL=structuredToLines(stD?.ar);const enL=structuredToLines(stD?.en);return '<div class="two-col">'+
            '<div class="subpanel"><b style="font-size:12px">النسخة العربية</b>'+
              '<div class="field" style="margin-top:6px"><label>الملخص والمدة</label><input id="epsArSum" dir="rtl" value="'+esc(arL.summary)+'" placeholder="YouTube Premium Lite لمدة 3 أشهر"></div>'+
              '<div class="field" style="margin-top:6px"><label>توصلك (نوع الوصول)</label><input id="epsArAcc" dir="rtl" value="'+esc(arL.accessLine)+'" placeholder="رابط تفعيل: يُطبَّق على حساب Gmail الخاص بك"></div>'+
              '<div class="field" style="margin-top:6px"><label>المزايا (سطر لكل ميزة)</label><textarea id="epsArFeat" dir="rtl" style="min-height:56px">'+esc(arL.features)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>غير مشمول (سطر لكل عنصر)</label><textarea id="epsArExcl" dir="rtl" style="min-height:48px">'+esc(arL.exclusions)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>تنبيهات</label><textarea id="epsArWarn" dir="rtl" style="min-height:40px">'+esc(arL.warnings)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>متطلبات التفعيل (أيقونة: نص — mail/region/card/clock/bell)</label><textarea id="epsArReq" dir="rtl" style="min-height:58px">'+esc(arL.requirements)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>سطر الضمان</label><input id="epsArWar" dir="rtl" value="'+esc(arL.warrantyLine)+'" placeholder="الضمان: حتى التفعيل"></div>'+
            '</div>'+
            '<div class="subpanel"><b style="font-size:12px">English (مخفية داخل قسم قابل للفتح للعرب)</b>'+
              '<div class="field" style="margin-top:6px"><label>Summary &amp; duration</label><input id="epsEnSum" dir="ltr" value="'+esc(enL.summary)+'" placeholder="YouTube Premium Lite for 3 months"></div>'+
              '<div class="field" style="margin-top:6px"><label>Access line</label><input id="epsEnAcc" dir="ltr" value="'+esc(enL.accessLine)+'"></div>'+
              '<div class="field" style="margin-top:6px"><label>Features (one per line)</label><textarea id="epsEnFeat" dir="ltr" style="min-height:56px">'+esc(enL.features)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>Exclusions (one per line)</label><textarea id="epsEnExcl" dir="ltr" style="min-height:48px">'+esc(enL.exclusions)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>Warnings</label><textarea id="epsEnWarn" dir="ltr" style="min-height:40px">'+esc(enL.warnings)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>Requirements (icon: text)</label><textarea id="epsEnReq" dir="ltr" style="min-height:58px">'+esc(enL.requirements)+'</textarea></div>'+
              '<div class="field" style="margin-top:6px"><label>Warranty line</label><input id="epsEnWar" dir="ltr" value="'+esc(enL.warrantyLine)+'"></div>'+
            '</div>'+
          '</div>';})()+
        '</div>'+
        '<div class="edit-section"><p class="edit-section-title">الأوصاف النصية البديلة (للمنتجات الكلاسيكية)</p><div class="three-col">'+
          '<div class="field"><label for="epDescAr">العربية</label><textarea id="epDescAr" dir="rtl" maxlength="500" placeholder="'+esc(p.previewDescAr||'')+'">'+esc(ed.descAr)+'</textarea></div>'+
          '<div class="field"><label for="epDescEn">الإنجليزية</label><textarea id="epDescEn" dir="ltr" maxlength="500" placeholder="'+esc(p.previewDescEn||'')+'">'+esc(ed.descEn)+'</textarea></div>'+
          '<div class="field"><label for="epDescFr">الفرنسية</label><textarea id="epDescFr" dir="ltr" maxlength="500" placeholder="'+esc(p.previewDescFr||'')+'">'+esc(ed.descFr)+'</textarea></div>'+
        '</div></div>'+
        '<div class="spread" style="margin-top:10px">'+
          '<div class="row" style="flex:1;min-width:220px"><input id="epNotes" style="flex:1" maxlength="300" placeholder="ملاحظة إدارية خاصة (لا تظهر للعميل أبدًا)" value="'+esc(ed.notes)+'">'+(hist.length?'<span class="dim" style="font-size:11px">تاريخ التكلفة:</span>'+sparkSvg(hist):'')+'</div>'+
          '<div class="row">'+
            '<button class="sm ghost" type="button" data-preview-prod="'+esc(p.previewCmd||('item:'+p.id))+'">معاينة البطاقة</button>'+
            '<button class="sm warn" type="button" data-reset-prod="'+esc(p.id)+'" data-reset-name="'+esc(disp)+'">إعادة ضبط</button>'+
            '<button class="sm danger" type="button" data-del-prod="'+esc(p.id)+'" data-del-name="'+esc(disp)+'">حذف</button>'+
            '<button class="sm primary" type="submit">حفظ التغييرات</button>'+
          '</div>'+
        '</div>'+
      '</form></td></tr>';
    }
    return row;
  }).join('')||'<tr><td colspan="8" class="muted">لا توجد منتجات مطابقة للتصفية.</td></tr>';
  return h+'</tbody></table></div></section>';
}

function updateSimReadout(){
  const raw=$('simCost')?.value??uiState.simCost;
  const c=parseDecCents(raw);
  if(!c){['simOutC','simOutR','simOutP','simOutM'].forEach(id=>{if($(id))$(id).textContent='—'});return}
  const r=calcTierRetail(c)?.cents||c;
  const p=r-c;
  if($('simOutC'))$('simOutC').textContent=fmtUsdt(c,false);
  if($('simOutR'))$('simOutR').textContent=fmtUsdt(r);
  if($('simOutP'))$('simOutP').textContent='+'+fmtUsdt(p,false);
  if($('simOutM'))$('simOutM').textContent='+'+Math.round((p/c)*100)+'%';
}

function renderPrices(d){
  const st=d.settings,tiers=Array.isArray(st.pricingTiers)?st.pricingTiers:[];
  const simC=parseDecCents(uiState.simCost)||250;
  const simR=calcTierRetail(simC)?.cents||simC;
  const simP=simR-simC;
  const pol=d.pricingPolicy||{newProductApproval:true,priceDropMode:'keep_profit',priceDropApproval:'auto'};
  let h='<section class="panel"><div class="panel-head"><h2>سياسة المنتجات الجديدة وانخفاض التكلفة</h2></div><form id="policyForm" class="panel-body form-grid">'+
    '<div class="field"><label for="polNewApp">موافقة يدوية للمنتجات الجديدة</label><select id="polNewApp"><option value="1"'+(pol.newProductApproval?' selected':'')+'>مفعلة (مخبأة حتى تعتمدها)</option><option value="0"'+(pol.newProductApproval?'':' selected')+'>معطلة</option></select></div>'+
    '<div class="field"><label for="polDropMode">حساب انخفاض التكلفة</label><select id="polDropMode"><option value="keep_profit"'+(pol.priceDropMode==='keep_profit'?' selected':'')+'>الحفاظ على نفس مبلغ الربح ($)</option><option value="tier_formula"'+(pol.priceDropMode==='tier_formula'?' selected':'')+'>إعادة الحساب بالشرائح</option></select></div>'+
    '<div class="field"><label for="polDropApp">تنفيذ تخفيضات السعر</label><select id="polDropApp"><option value="auto"'+(pol.priceDropApproval==='auto'?' selected':'')+'>تطبيق تلقائي فوري + إعلان</option><option value="queue"'+(pol.priceDropApproval==='queue'?' selected':'')+'>مراجعة في اللوحة أولًا</option></select></div>'+
    '<div class="field" style="align-self:end"><button class="sm primary" type="submit">حفظ السياسة</button></div>'+
  '</form></section>';
  h+='<div class="two-col">'+
    '<section class="panel"><div class="panel-head"><h2>صيغ التسعير المتدرج ('+tiers.length+')</h2><div class="row"><button type="button" class="sm" id="addTierBtn">+ شريحة</button><button type="button" class="sm primary" id="recalcBtn">إعادة حساب غير المقفلة</button></div></div>'+
    '<form id="tiersForm" class="panel-body"><div class="table-wrap compact"><table><thead><tr><th>أقصى تكلفة $</th><th>النمط</th><th>%</th><th>ربح ثابت $</th><th>حد أدنى $</th><th></th></tr></thead><tbody>'+
    tiers.map((tr,i)=>'<tr class="tier-row"><td><input class="t-max" type="number" step="0.01" min="0.01" style="width:74px" placeholder="الكل" value="'+esc(tr.maxCostCents?(tr.maxCostCents/100).toFixed(2):'')+'"></td>'+
      '<td><select class="t-mode"><option value="max_of_both"'+(tr.mode==='max_of_both'?' selected':'')+'>الأكبر (% أو $)</option><option value="percent"'+(tr.mode==='percent'?' selected':'')+'>نسبة %</option><option value="fixed"'+(tr.mode==='fixed'?' selected':'')+'>ثابت $</option></select></td>'+
      '<td><input class="t-pct" type="number" min="0" max="500" style="width:58px" value="'+esc(tr.percent)+'"></td>'+
      '<td><input class="t-fix" type="number" step="0.01" min="0" style="width:66px" value="'+esc(((tr.fixedProfitCents||0)/100).toFixed(2))+'"></td>'+
      '<td><input class="t-min" type="number" step="0.01" min="0" style="width:66px" value="'+esc(((tr.minProfitCents||0)/100).toFixed(2))+'"></td>'+
      '<td>'+(tiers.length>1?'<button type="button" class="sm danger" data-del-tier="'+i+'">×</button>':'')+'</td></tr>').join('')+
    '</tbody></table></div><div class="row" style="margin-top:10px">'+
      '<select id="stRoundStep" aria-label="التقريب">'+[[1,'دقيق $0.01'],[5,'خطوة $0.05'],[10,'خطوة $0.10'],[25,'خطوة $0.25'],[99,'سعر جذاب .49/.99']].map(([v,l])=>'<option value="'+v+'"'+((st.roundStepCents??5)===v?' selected':'')+'>'+l+'</option>').join('')+'</select>'+
      '<select id="stAutoDrop" aria-label="التخفيض التلقائي"><option value="1"'+(st.autoApplyPriceDrops!==false?' selected':'')+'>تطبيق التخفيضات تلقائيًا</option><option value="0"'+(st.autoApplyPriceDrops===false?' selected':'')+'>يدوي فقط</option></select>'+
      '<button class="sm primary" type="submit">حفظ الشرائح</button></div></form></section>'+

    '<section class="panel"><div class="panel-head"><h2>محاكي الهامش</h2><small>حساب بالسنت الدقيق · معاينة فورية</small></div><div class="panel-body">'+
      '<div class="field"><label for="simCost">اختبار تكلفة الاستيراد (USD)</label><input id="simCost" type="number" step="0.01" min="0.01" max="10000" value="'+esc(uiState.simCost)+'"></div>'+
      '<div class="sim-out"><div><small>التكلفة</small><b id="simOutC">'+esc(fmtUsdt(simC,false))+'</b></div><div><small>سعر البيع</small><b id="simOutR" style="color:var(--green)">'+esc(fmtUsdt(simR))+'</b></div><div><small>الربح</small><b id="simOutP" style="color:#995200">+'+esc(fmtUsdt(simP,false))+'</b></div><div><small>النسبة</small><b id="simOutM">+'+Math.round((simP/simC)*100)+'%</b></div></div>'+
      '<p class="dim" style="margin:10px 0 0;font-size:12px">ارتفاع التكلفة لا يرفع سعر البيع تلقائيًا أبدًا؛ يُغلق البيع مؤقتًا حتى تعتمد السقف الجديد.</p></div></section>'+
  '</div>';

  const q=uiState.routeQuery.toLowerCase();
  const list=d.routes.slice().sort((a,b)=>Number(!!b.inStock)-Number(!!a.inStock)||b.prices.length-a.prices.length||a.name.localeCompare(b.name)).filter(g=>{
    if(uiState.routeBrand!=='all'&&g.brand!==uiState.routeBrand)return false;
    if(q&&!(g.displayNameEn||g.name).toLowerCase().includes(q))return false;
    const saved=d.products.find(p=>p.id===g.id);
    if(uiState.routeFilter==='instock')return !!g.inStock&&!g.input;
    if(uiState.routeFilter==='published')return !!saved;
    if(uiState.routeFilter==='multi')return g.prices.length>1;
    if(uiState.routeFilter==='alert')return Boolean(saved&&g.cost&&g.cost>saved.cost);
    if(uiState.routeFilter==='lowbal')return !!g.lowBalance;
    if(uiState.routeFilter==='out')return !g.inStock||g.input;
    return true;
  });
  const unpricedVis=list.slice(0,150).filter(g=>g.selected&&!g.input&&!d.products.some(p=>p.id===g.id));
  h+='<section class="panel"><div class="panel-head"><h2>التوجيه متعدد المصادر ('+list.length+'/'+d.routes.length+')</h2><div class="row">'+(unpricedVis.length?'<button class="sm primary" id="publishAllUnpriced" type="button">نشر '+unpricedVis.length+' ظاهر</button>':'')+'<button class="sm ghost" id="refreshAllBtn" type="button">مزامنة الكل</button></div></div>'+
    '<div class="toolbar"><input class="wide" id="routeSearch" placeholder="تصفية العروض…" value="'+esc(uiState.routeQuery)+'">'+
    '<select id="routeBrand"><option value="all">كل العلامات</option>'+d.brands.map(b=>'<option value="'+esc(b.key)+'"'+(uiState.routeBrand===b.key?' selected':'')+'>'+esc(b.name)+'</option>').join('')+'<option value="more"'+(uiState.routeBrand==='more'?' selected':'')+'>أخرى</option></select>'+
    '<div class="chips">'+[['all','الكل'],['instock','متوفر'],['published','منشور'],['multi','متعدد المصادر'],['alert','تنبيه'],['lowbal','رصيد منخفض'],['out','نفد/يتطلب إدخال']].map(([k,l])=>'<button class="chip" type="button" data-rfilter="'+k+'" aria-pressed="'+(uiState.routeFilter===k)+'">'+l+'</button>').join('')+'</div></div>'+
    '<div class="table-wrap table-stacked" tabindex="0" role="region" aria-label="جدول التوجيه"><table id="tblRoutes" data-sortable><caption class="sr-only">عروض التوجيه</caption><thead><tr>'+
    sortBtn('tblRoutes','العرض')+sortBtn('tblRoutes','النوع')+sortBtn('tblRoutes','أفضل سعر',true)+'<th>جميع أسعار المصادر</th>'+sortBtn('tblRoutes','البيع (USDT)',true)+'<th style="width:155px">إجراءات</th>'+
    '</tr></thead><tbody>';
  h+=list.slice(0,150).map(g=>{
    const saved=d.products.find(p=>p.id===g.id);
    const alert=saved&&g.cost&&g.cost>saved.cost;
    const sug=g.suggestedCents??sugCents(g.cost);
    const quotes=g.prices.map(([src,id,c,funded,stk])=>srcLabel(src)+' '+usd(c)+(Number.isInteger(stk)?'×'+stk:'')+(c&&funded===false?'($0)':'')).join(' · ');
    const badge=g.input?'<span class="badge err">يتطلب إدخال</span>':!g.inStock?'<span class="badge err">نفد</span>':g.manual?'<span class="badge blue">يدوي</span>':'<span class="badge ok">تلقائي</span>';
    let row='<tr><td data-lbl="العرض" data-value="'+esc(g.displayNameEn||g.name)+'"><b>'+esc(g.displayNameEn||g.name)+'</b>'+(g.lowBalance?' <span class="badge warn">رصيد $0</span>':'')+'</td>'+
      '<td data-lbl="النوع">'+badge+'</td>'+
      '<td class="num mono" data-lbl="الأفضل" data-value="'+(g.cost||0)+'">'+(g.selected?'<span class="badge '+(alert?'err':'cyan')+'">'+esc(srcLabel(g.selected)+' '+usd(g.cost))+'</span>':'—')+'</td>'+
      '<td class="dim mono" data-lbl="الأسعار" style="font-size:11px">'+esc(quotes)+'</td>'+
      '<td class="num" data-lbl="البيع" data-value="'+(saved?.price||sug||0)+'">'+(g.selected&&!g.input?'<input type="number" step="0.01" min="0.01" style="width:74px;padding:3px 6px;min-height:28px" id="route'+esc(g.id)+'" value="'+esc(saved?fmtDec(saved.price):(sug?fmtDec(sug):''))+'">':'—')+'</td>'+
      '<td data-lbl="إجراءات"><div class="row" style="flex-wrap:nowrap;gap:4px">'+(g.selected&&!g.input?'<button class="sm primary" data-publish="'+esc(g.id)+'" type="button">'+(saved?'تحديث':'نشر')+'</button>':'')+'<button class="sm ghost" data-expand-route="'+esc(g.id)+'" type="button">'+(uiState.expandedRoute===g.id?'إخفاء':'الوصف')+'</button></div></td></tr>';
    if(uiState.expandedRoute===g.id){
      row+='<tr class="expand-row"><td colspan="6"><div class="desc-grid"><div><small class="dim">العربية</small><div class="desc-box" dir="rtl">'+esc(g.descAr)+'</div></div><div><small class="dim">الإنجليزية</small><div class="desc-box" dir="ltr">'+esc(g.descEn)+'</div></div><div><small class="dim">الفرنسية</small><div class="desc-box" dir="ltr">'+esc(g.descFr)+'</div></div></div></td></tr>';
    }
    return row;
  }).join('')||'<tr><td colspan="6" class="muted">لا توجد عروض مطابقة.</td></tr>';
  return h+'</tbody></table></div></section>';
}

function renderOrders(d){
  const t=d.totals,q=uiState.orderQuery.toLowerCase();
  const ledger=uiState.includePreviews?d.orders:d.orders.filter(o=>!o.isPreview);
  const list=ledger.filter(o=>{
    if(uiState.orderFilter!=='all'&&o.state!==uiState.orderFilter)return false;
    if(q&&!(o.id+' '+o.name+' '+o.owner+' '+(o.note||'')).toLowerCase().includes(q))return false;
    return true;
  });
  let h='<div class="kpi-strip k5">'+
    kpiCell('مُسلّمة',String(t.delivered),'الإجمالي '+esc(fmtUsdt(t.revenue,false)),'green')+
    kpiCell('الربح التقديري',esc(fmtUsdt(t.estProfitCents,false)),'الطلبات المرتبطة')+
    kpiCell('قيد الانتظار',String(t.pending),'تسليم قيد المعالجة')+
    kpiCell('تحتاج مراجعة',String(t.review),'طابور يدوي',t.review?'amber':'')+
    kpiCell('ملغاة',String(t.cancelled),'طلبات ملغاة / مستردة',t.cancelled?'red':'')+
  '</div>';
  h+='<section class="panel"><div class="panel-head"><h2>الطلبات ('+list.length+'/'+ledger.length+')</h2><button class="sm" id="exportCsvBtn" type="button">تصدير CSV</button></div>'+
    '<div class="toolbar"><input class="wide" id="orderSearch" placeholder="ابحث بالمعرف، المنتج، المستخدم…" value="'+esc(uiState.orderQuery)+'">'+
    '<label class="row"><input type="checkbox" id="includePreviews" '+(uiState.includePreviews?'checked':'')+'> تضمين طلبات المعاينة</label>'+
    '<div class="chips">'+['all','Review','Fulfilling','Pending','Delivered','Cancelled'].map(s=>'<button class="chip" type="button" data-ofilter="'+s+'" aria-pressed="'+(uiState.orderFilter===s)+'">'+(s==='all'?'الكل':(STATE_AR[s]||s))+'</button>').join('')+'</div></div>'+
    '<div class="table-wrap table-stacked" tabindex="0" role="region" aria-label="جدول الطلبات"><table id="tblOrders" data-sortable><caption class="sr-only">سجل الطلبات</caption><thead><tr>'+
    sortBtn('tblOrders','المعرف')+sortBtn('tblOrders','المنتج')+sortBtn('tblOrders','المستخدم')+sortBtn('tblOrders','السعر',true)+sortBtn('tblOrders','الربح',true)+sortBtn('tblOrders','الحالة')+sortBtn('tblOrders','التاريخ',true)+'<th style="width:170px">إجراءات</th>'+
    '</tr></thead><tbody>';
  h+=list.map(o=>{
    const prof=o.route&&Number.isSafeInteger(o.route.cost)?o.price-o.route.cost:null;
    let row='<tr><td class="mono dim" data-lbl="المعرف">#'+esc(o.id.slice(0,10))+(o.isPreview?' <span class="badge">معاينة</span>':'')+'</td>'+
      '<td data-lbl="المنتج"><b>'+esc(o.name)+'</b>'+(o.route?' <span class="dim mono" style="font-size:11px">'+esc(srcLabel(o.route.source))+'</span>':'')+'</td>'+
      '<td class="mono muted" data-lbl="المستخدم">'+esc(o.owner)+'</td>'+
      '<td class="num mono" data-lbl="السعر" data-value="'+o.price+'">'+esc(fmtUsdt(o.price,false))+'</td>'+
      '<td class="num mono" data-lbl="الربح" data-value="'+(prof??0)+'" style="color:'+(prof>0?'var(--green)':'var(--dim)')+'">'+(prof!==null?esc(profitText(o.price,o.route.cost)):'—')+'</td>'+
      '<td data-lbl="الحالة"><span class="badge '+stateBadge(o.state)+'">'+esc(STATE_AR[o.state]||o.state)+'</span></td>'+
      '<td class="num mono dim" data-lbl="التاريخ" data-value="'+(o.at||0)+'">'+esc(new Date(o.at).toLocaleDateString('ar-DZ'))+'</td>'+
      '<td data-lbl="إجراءات"><div class="row" style="flex-wrap:nowrap;gap:4px">'+((o.state==='Review'||o.state==='Fulfilling'||(o.state==='Pending'&&o.debitedCents>0))?'<button class="sm ok" data-ok="'+esc(o.id)+'" data-debited="'+(o.debitedCents||0)+'" type="button">تسليم</button><button class="sm danger" data-no="'+esc(o.id)+'" data-debited="'+(o.debitedCents||0)+'" type="button">'+(o.debitedCents>0?'استرداد':'إلغاء')+'</button>':'')+'<button class="sm ghost" data-exp-order="'+esc(o.id)+'" type="button">'+(uiState.expandedOrder===o.id?'إخفاء':'التفاصيل')+'</button></div></td></tr>';
    if(uiState.expandedOrder===o.id){
      row+='<tr class="expand-row"><td colspan="8"><div class="row"><input class="wide" data-order-note-inp value="'+esc(o.note||'')+'" placeholder="ملاحظة خاصة بالطلب" maxlength="300"><button class="sm primary" data-order-note="'+esc(o.id)+'" type="button">حفظ الملاحظة</button>'+(o.owner==='browser'?'<button class="sm ghost" data-open-receipt="'+esc(o.id)+'" type="button">فتح الإيصال</button>':'')+'</div>'+
        '<ul class="timeline">'+(o.events||[]).map(ev=>'<li><span class="mono">'+esc(fmtTime(ev.at))+'</span> · <b>'+esc(STATE_AR[ev.state]||ev.state)+'</b> ('+esc(ev.by)+')'+(ev.note?' — '+esc(ev.note):'')+'</li>').join('')+'</ul></td></tr>';
    }
    return row;
  }).join('')||'<tr><td colspan="8" class="muted">لا توجد طلبات مطابقة.</td></tr>';
  return h+'</tbody></table></div></section>';
}

function renderUsers(d){
  const an=d.analytics||{},q=uiState.userQuery.toLowerCase();
  const list=d.customers.filter(c=>{
    if(!uiState.showPreviewUsers&&c.isPreview)return false;
    if(q&&!(c.id+' '+c.firstName+' '+c.lastName+' '+c.username+' '+(c.note||'')+' '+(c.banReason||'')).toLowerCase().includes(q))return false;
    if(uiState.userFilter==='banned')return Boolean(c.blocked);
    if(uiState.userFilter==='bot_blocked')return Boolean(c.blockedBot);
    if(uiState.userFilter==='active')return !c.blocked&&!c.blockedBot;
    if(uiState.userFilter==='balance')return (c.balanceCents||0)>0;
    if(uiState.userFilter==='muted')return c.notifications===false;
    return true;
  });
  let h='<div class="kpi-strip">'+
    kpiCell('مستخدمون حقيقيون',String(an.totalUsers||0),'نشط 7 أيام: '+(an.active7d||0)+' · معاينة: '+(an.previewUsers||0))+
    kpiCell('جدد (7 أيام)',String(an.d7?.newUsers||0),'اليوم: '+(an.today?.newUsers||0))+
    kpiCell('التفاعلات',String((an.totalClicks||0)+(an.totalCommands||0)),'نقرات '+(an.totalClicks||0)+' · أوامر '+(an.totalCommands||0))+
    kpiCell('إجمالي الأرصدة',esc(fmtUsdt(an.totalWalletCents||0,false)),'أرصدة حقيقية','green')+
    kpiCell('حظر إداري',String(an.bannedUsers||0),'آخر 30 يوم: '+(an.d30?.bannedCount||0),an.bannedUsers?'red':'')+
    kpiCell('حظر البوت (403)',String(an.blockedByUsers||0),'كتم التنبيهات: '+(an.alertsMuted||0),an.blockedByUsers?'amber':'')+
  '</div>';
  h+='<section class="panel"><div class="panel-head"><h2>المستخدمون والإدارة ('+list.length+')</h2><label class="row muted" style="font-size:12px;cursor:pointer"><input type="checkbox" id="togglePreviewUsers"'+(uiState.showPreviewUsers?' checked':'')+'> إظهار حسابات المعاينة والاختبار</label></div>'+
    '<div class="toolbar"><input class="wide" id="custSearch" placeholder="ابحث بالمعرف، الاسم، @username، الملاحظة…" value="'+esc(uiState.userQuery)+'">'+
    '<div class="chips">'+[['all','الكل'],['active','نشط'],['balance','لديه رصيد'],['banned','محظور'],['bot_blocked','حظر البوت 403'],['muted','مكتوم']].map(([k,l])=>'<button class="chip" type="button" data-ufilter="'+k+'" aria-pressed="'+(uiState.userFilter===k)+'">'+l+'</button>').join('')+'</div></div>'+
    '<div class="table-wrap table-stacked" tabindex="0" role="region" aria-label="جدول المستخدمين"><table id="tblUsers" data-sortable><caption class="sr-only">المستخدمون</caption><thead><tr>'+
    sortBtn('tblUsers','المستخدم')+sortBtn('tblUsers','اللغة')+sortBtn('tblUsers','الرصيد',true)+sortBtn('tblUsers','الطلبات',true)+sortBtn('tblUsers','النقرات',true)+'<th>الحالة</th>'+sortBtn('tblUsers','آخر ظهور',true)+'<th style="width:205px">إجراءات</th>'+
    '</tr></thead><tbody>';
  h+=list.map(c=>{
    const name=([c.firstName,c.lastName].filter(Boolean).join(' '))||c.id;
    const clicks=(c.clicks||0)+(c.commands||0);
    const flags=[
      c.isPreview?'<span class="badge">معاينة</span>':'',
      c.blocked?'<span class="badge err">محظور</span>':'',
      c.blockedBot?'<span class="badge warn">حظر 403</span>':'',
      c.notifications===false?'<span class="badge">مكتوم</span>':'<span class="badge ok">التنبيهات مفعلة</span>'
    ].filter(Boolean).join(' ');
    let row='<tr><td data-lbl="المستخدم" data-value="'+esc(name)+'"><b>'+esc(name)+'</b> '+(c.username?'<span class="dim ltr">@'+esc(c.username)+'</span>':'')+'<br><small class="mono dim">'+esc(c.id)+'</small></td>'+
      '<td data-lbl="اللغة" class="mono">'+esc((c.lang||'ar').toUpperCase())+'</td>'+
      '<td class="num mono" data-lbl="الرصيد" data-value="'+(c.balanceCents||0)+'">'+esc(fmtUsdt(c.balanceCents||0,false))+'</td>'+
      '<td class="num mono" data-lbl="الطلبات" data-value="'+c.orders+'">'+c.orders+' <span class="dim">('+esc(fmtUsdt(c.spent,false))+')</span></td>'+
      '<td class="num mono" data-lbl="النقرات" data-value="'+clicks+'">'+clicks+'</td>'+
      '<td data-lbl="الحالة">'+flags+'</td>'+
      '<td class="dim" data-lbl="آخر ظهور" data-value="'+(c.lastSeen||0)+'">'+esc(fmtAgo(c.lastSeen))+'</td>'+
      '<td data-lbl="إجراءات"><div class="row" style="flex-wrap:nowrap;gap:4px"><button class="sm" data-exp-user="'+esc(c.id)+'" type="button">'+(uiState.expandedUser===c.id?'إخفاء':'إدارة')+'</button><button class="sm ghost" data-cust-alert="'+esc(c.id)+'" data-alert-next="'+(c.notifications===false?'1':'0')+'" type="button">'+(c.notifications===false?'تفعيل':'كتم')+'</button><button class="sm '+(c.blocked?'ok':'danger')+'" data-cust-ban="'+esc(c.id)+'" data-ban-next="'+(c.blocked?'0':'1')+'" data-ban-label="'+esc(name)+'" type="button">'+(c.blocked?'رفع الحظر':'حظر')+'</button></div></td></tr>';
    if(uiState.expandedUser===c.id){
      const ledger=d.topups.filter(tp=>tp.owner===c.id).slice(0,5);
      const pmEntries=Object.entries(c.payoutMethods||{}).filter(([,v])=>v);
      const pmHtml=pmEntries.length
        ?'<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center"><span class="dim" style="font-size:11.5px">بيانات السحب المحفوظة:</span>'+pmEntries.map(([m,val])=>'<span class="badge blue mono">'+esc(METHOD_AR[m]||m)+': '+esc(val)+' <button type="button" class="sm ghost" style="padding:1px 6px;font-size:10.5px;margin-inline-start:4px" data-reset-payout="'+esc(c.id)+'" data-payout-method="'+esc(m)+'">إزالة</button></span>').join('')+'</div>'
        :'<div class="dim" style="margin-top:6px;font-size:11.5px">بيانات السحب المحفوظة: لا يوجد</div>';
      row+='<tr class="expand-row"><td colspan="8"><div class="two-col">'+
        '<form class="row" data-bal-form="'+esc(c.id)+'"><input type="number" step="0.01" min="0.01" max="10000" name="amt" placeholder="USDT" required><input style="flex:1;min-width:120px" name="reason" placeholder="ملاحظة خاصة لتعديل الرصيد">'+
          (c.canReceiveReceipt?'<label class="row"><input type="checkbox" name="notify" checked> إرسال إيصال خاص</label>':'<small class="muted">إيصال تيليجرام غير متاح</small>')+
          '<button type="submit" name="dir" value="+" class="sm ok">+ إضافة</button><button type="submit" name="dir" value="-" class="sm danger">- خصم</button></form>'+
        '<form class="row" data-note-form="'+esc(c.id)+'"><input style="flex:1" name="note" value="'+esc(c.note||'')+'" placeholder="ملاحظة إدارية خاصة" maxlength="240"><button class="sm primary" type="submit">حفظ الملاحظة</button></form>'+
      '</div><div class="dim" style="margin-top:8px;font-size:11.5px">أول ظهور: '+esc(fmtTime(c.firstSeen))+' · الزيارات: '+c.visits+' · آخر إجراء: '+esc(c.lastAction||'—')+' · الأكواد: '+(c.redeemCount||0)+(c.blocked?' · <b style="color:#b52937">سبب الحظر: '+esc(c.banReason||'غير محدد')+'</b>':'')+'</div>'+
      pmHtml+
      (ledger.length?'<div style="margin-top:8px;font-size:11.5px" class="mono muted">'+ledger.map(tp=>esc(tp.id)+' · '+esc(tp.network)+' '+(tp.amountCents>=0?'+':'-')+esc(fmtUsdt(Math.abs(tp.amountCents),false))+' ('+esc(STATE_AR[tp.status]||tp.status)+')').join(' &nbsp;|&nbsp; ')+'</div>':'')+'</td></tr>';
    }
    return row;
  }).join('')||'<tr><td colspan="8" class="muted">لا يوجد مستخدمون مطابقون.</td></tr>';
  return h+'</tbody></table></div></section>';
}

function renderRedeem(d){
  const codes=d.redeemCodes||[];
  const active=codes.filter(c=>c.active&&c.usedCount<c.maxUses&&(!c.expiresAt||c.expiresAt>Date.now()));
  const claims=codes.reduce((a,c)=>a+(c.usedCount||0),0);
  const face=codes.reduce((a,c)=>a+(c.amountCents||0)*(c.maxUses||1),0);
  const q=uiState.redeemQuery.toLowerCase();
  const list=codes.filter(c=>{
    if(q&&!(c.code+' '+(c.note||'')).toLowerCase().includes(q))return false;
    const exp=Boolean(c.expiresAt&&c.expiresAt<=Date.now()),exh=c.usedCount>=c.maxUses;
    if(uiState.redeemFilter==='active')return c.active&&!exp&&!exh;
    if(uiState.redeemFilter==='used')return exh;
    if(uiState.redeemFilter==='inactive')return !c.active||exp;
    return true;
  });
  let h='<div class="kpi-strip k4">'+
    kpiCell('إجمالي الأكواد',String(codes.length),'توليد عشوائي 64-بت')+
    kpiCell('المتاحة',String(active.length),'جاهزة في /redeem','green')+
    kpiCell('عدد الاستخدامات',String(claims),'اليوم: '+(d.analytics?.today?.redeemClaims||0))+
    kpiCell('القيمة الإجمالية',esc(fmtUsdt(face,false)),'الحد الأقصى للرصيد')+
  '</div>';
  h+='<section class="panel"><div class="panel-head"><h2>إنشاء أكواد شحن</h2><small>تعمل فورًا في المحفظة وأمر /redeem</small></div>'+
    '<form id="redeemForm" class="panel-body"><div class="form-grid">'+
      '<div class="field"><label for="rcCode">كود مخصص (فارغ = تلقائي)</label><input id="rcCode" dir="ltr" maxlength="40" placeholder="VEXO-VIP-2026"></div>'+
      '<div class="field"><label for="rcUsd">القيمة (USDT)</label><input id="rcUsd" type="number" step="0.01" min="0.01" max="10000" required value="5.00"></div>'+
      '<div class="field"><label for="rcUses">أقصى استخدامات</label><input id="rcUses" type="number" min="1" max="1000" required value="1"></div>'+
      '<div class="field"><label for="rcCount">العدد (1–50)</label><input id="rcCount" type="number" min="1" max="50" required value="1"></div>'+
      '<div class="field"><label for="rcDays">الصلاحية بالأيام (0 = مفتوح)</label><input id="rcDays" type="number" min="0" max="3650" required value="30"></div>'+
      '<div class="field"><label for="rcNote">ملاحظة</label><input id="rcNote" maxlength="200" placeholder="هدية / تعويض"></div>'+
    '</div><div class="row" style="margin-top:10px"><button class="primary sm" type="submit">إنشاء</button></div></form></section>';
  h+='<section class="panel"><div class="panel-head"><h2>سجل الأكواد ('+list.length+'/'+codes.length+')</h2></div>'+
    '<div class="toolbar"><input class="wide" id="redeemSearch" placeholder="ابحث بالكود أو الملاحظة…" value="'+esc(uiState.redeemQuery)+'">'+
    '<div class="chips">'+[['all','الكل'],['active','نشط'],['used','مستنفد'],['inactive','معطل / منتهي']].map(([k,l])=>'<button class="chip" type="button" data-rcfilter="'+k+'" aria-pressed="'+(uiState.redeemFilter===k)+'">'+l+'</button>').join('')+'</div></div>'+
    '<div class="table-wrap table-stacked" tabindex="0" role="region" aria-label="أكواد الشحن"><table id="tblRedeem" data-sortable><caption class="sr-only">أكواد الشحن</caption><thead><tr>'+
    sortBtn('tblRedeem','الكود')+sortBtn('tblRedeem','USDT',true)+sortBtn('tblRedeem','الاستخدام',true)+'<th>الحالة</th><th>الانتهاء</th><th>ملاحظة</th><th style="width:215px">إجراءات</th>'+
    '</tr></thead><tbody>';
  h+=list.map(c=>{
    const exp=Boolean(c.expiresAt&&c.expiresAt<=Date.now()),exh=c.usedCount>=c.maxUses;
    const st=exp?'<span class="badge warn">منتهي</span>':exh?'<span class="badge blue">مستنفد</span>':c.active?'<span class="badge ok">نشط</span>':'<span class="badge err">معطل</span>';
    let row='<tr><td class="mono" style="color:#995200;font-weight:600" data-lbl="الكود">'+esc(c.code)+'</td><td class="num mono" data-lbl="USDT" data-value="'+c.amountCents+'">'+esc(fmtUsdt(c.amountCents,false))+'</td><td class="num mono" data-lbl="الاستخدام" data-value="'+c.usedCount+'">'+c.usedCount+'/'+c.maxUses+'</td><td data-lbl="الحالة">'+st+'</td><td class="mono dim" data-lbl="الانتهاء">'+esc(c.expiresAt?new Date(c.expiresAt).toLocaleDateString('ar-DZ'):'مفتوح')+'</td><td class="muted" data-lbl="ملاحظة">'+esc(c.note||'—')+'</td>'+
      '<td data-lbl="إجراءات"><div class="row" style="flex-wrap:nowrap;gap:4px"><button class="sm ghost" data-copy-rc="'+esc(c.code)+'" type="button">نسخ</button><button class="sm ghost" data-toggle-rc="'+esc(c.id)+'" data-rc-next="'+(c.active?'0':'1')+'" type="button">'+(c.active?'تعطيل':'تفعيل')+'</button><button class="sm ghost" data-exp-rc="'+esc(c.id)+'" type="button">السجل</button><button class="sm danger" data-del-rc="'+esc(c.id)+'" data-del-code="'+esc(c.code)+'" type="button">حذف</button></div></td></tr>';
    if(uiState.expandedRedeem===c.id)row+='<tr class="expand-row"><td colspan="7">'+(c.usedBy?.length?c.usedBy.map(u=>'<span class="badge" style="margin:2px">'+esc(u.owner)+' · '+esc(fmtTime(u.at))+'</span>').join(''):'<span class="muted">لا توجد استخدامات بعد.</span>')+'</td></tr>';
    return row;
  }).join('')||'<tr><td colspan="7" class="muted">لا توجد أكواد بعد.</td></tr>';
  return h+'</tbody></table></div></section>';
}

const announcements={
  maintenance:['bell','none',
    ['Bot under maintenance','VEXO SUB is temporarily offline for maintenance. Please wait before placing an order or sending a payment. We’ll post an update here when service resumes.'],
    ['البوت قيد الصيانة','بوت VEXO SUB متوقف مؤقتًا للصيانة. يرجى الانتظار قبل تقديم طلب أو إرسال دفعة. سنعلن هنا عند عودة الخدمة.'],
    ['Bot en maintenance','VEXO SUB est temporairement hors ligne pour maintenance. Merci de patienter avant de passer commande ou d’effectuer un paiement. Nous annoncerons la reprise ici.']],
  planned:['bell','none',
    ['Scheduled maintenance','VEXO SUB will be offline from [start] to [end] [time zone]. Please plan orders and payments around this window.'],
    ['صيانة مجدولة','ستتوقف خدمة VEXO SUB من [البداية] إلى [النهاية] حسب توقيت [المنطقة]. يرجى تجنب الطلب والدفع خلال هذه الفترة.'],
    ['Maintenance prévue','VEXO SUB sera indisponible de [début] à [fin] [fuseau horaire]. Merci de prévoir vos commandes et paiements en dehors de cette période.']],
  resumed:['verified','shop',
    ['We’re back online','Maintenance is complete. You can browse the shop and place orders again. Thank you for your patience.'],
    ['عادت الخدمة','انتهت الصيانة. يمكنكم الآن تصفح المتجر وتقديم الطلبات من جديد. شكرًا لصبركم.'],
    ['Service rétabli','La maintenance est terminée. Vous pouvez à nouveau consulter la boutique et passer commande. Merci pour votre patience.']],
  delays:['bell','none',
    ['Order delays','Some orders are taking longer than usual. Check /orders for your status. Please avoid placing a duplicate order.'],
    ['تأخر تسليم الطلبات','يستغرق تسليم بعض الطلبات وقتًا أطول من المعتاد. تحقق من حالة طلبك عبر /orders وتجنب تكرار الطلب.'],
    ['Retard de livraison','Certaines commandes prennent plus de temps que prévu. Consultez /orders pour suivre votre commande. Évitez de la passer une deuxième fois.']],
  payments:['wallet','none',
    ['Top-ups temporarily unavailable','Please hold off on new deposits. If you already sent a payment, keep your receipt and do not send it again. We’ll post an update here.'],
    ['الشحن غير متاح مؤقتًا','يرجى تجنب الإيداع حاليًا. إذا أرسلت دفعة بالفعل، احتفظ بالإيصال ولا ترسلها مرة أخرى. سنعلن عن المستجدات هنا.'],
    ['Recharges temporairement indisponibles','Merci de suspendre vos dépôts. Si vous avez déjà payé, conservez votre reçu et ne renvoyez pas le paiement. Nous vous tiendrons au courant ici.']],
  restored:['wallet','wallet',
    ['Top-ups are back','You can top up your wallet again. Check your balance before retrying any earlier payment.'],
    ['عاد شحن الرصيد','يمكنك شحن محفظتك من جديد. تحقق من رصيدك قبل إعادة أي دفعة سابقة.'],
    ['Recharges rétablies','Vous pouvez à nouveau recharger votre portefeuille. Vérifiez votre solde avant de renouveler un paiement.']],
  stock:['restock','shop',
    ['Back in stock','Previously unavailable products are back. Open the shop to check current prices and availability.'],
    ['عاد المخزون','عادت منتجات كانت غير متوفرة. افتح المتجر لمعرفة الأسعار والتوفر الحالي.'],
    ['Retour en stock','Des produits en rupture sont de retour. Consultez la boutique pour voir les prix et les disponibilités.']],
  promo:['fire','shop',
    ['Special offer','[offer] is available until [end date and time]. Check the price before confirming your order.'],
    ['عرض خاص','يتوفر [العرض] حتى [تاريخ ووقت الانتهاء]. تحقق من السعر قبل تأكيد الطلب.'],
    ['Offre spéciale','[offre] est disponible jusqu’au [date et heure]. Vérifiez le prix avant de confirmer votre commande.']]
};
const templateFields=Object.values(announcements).flatMap(entry=>entry.slice(2).flatMap(([,body])=>body.match(/\[[^\]]+\]/g)||[]));
function loadAnnouncement(key){
  const index=['en','ar','fr'].indexOf(uiState.bcLang);
  const [icon,cta,...versions]=announcements[key];
  const [title,body]=versions[index];
  const labels={shop:['Open shop','فتح المتجر','Voir la boutique'],wallet:['Open wallet','فتح المحفظة','Voir mon portefeuille']};
  Object.assign(uiState,{bcTemplate:key,bcIcon:icon,bcCtaType:cta,bcCtaLabel:labels[cta]?.[index]||'',bcTitle:title,bcBody:body,bcTarget:'preview'});
}
function renderBroadcasts(d){
  const w=d.watcher||{},wCfg=d.settings.watcher||{};
  const dmReach=d.customers.filter(c=>!c.isPreview&&!c.blocked&&!c.blockedBot&&c.notifications!==false&&c.id==='tg:'+c.telegramChatId).length;
  let h='<div class="kpi-strip k4">'+
    kpiCell('المرسلة (30 يوم)',String(d.analytics?.d30?.broadcastsSent||0),'اليوم: '+(d.analytics?.today?.broadcastsSent||0))+
    kpiCell('وصول الرسائل الخاصة',String(dmReach),'مكتوم '+(d.analytics?.alertsMuted||0)+' · حظر 403: '+(d.analytics?.blockedByUsers||0),'green')+
    kpiCell('طابور الانتظار',String(w.pendingAnnouncements||0),'طابور الخاص: '+(w.dmQueueSize||0))+
    kpiCell('دورة المراقب',Math.round((w.pollIntervalMs||3000)/1000)+' ث',(w.totalPolls||0)+' فحص · '+(w.lastCycleMs||0)+'ms')+
  '</div>';
  h+='<div class="two-col">'+
    '<section class="panel"><div class="panel-head"><h2>إنشاء إعلان أو بث</h2><small>يزيل أسماء الموردين والإيموجي القياسية</small></div><form id="bcForm" class="panel-body">'+
      '<div class="field" style="margin-bottom:12px"><label for="bcTemplate">قالب جاهز</label><select id="bcTemplate"><option value="">رسالة مخصصة</option>'+Object.entries(announcements).map(([key,values])=>'<option value="'+key+'"'+(uiState.bcTemplate===key?' selected':'')+'>'+esc(values[3][0])+'</option>').join('')+'</select><small class="muted">القوالب تبدأ بوضع المعاينة ولا توقف المتجر تلقائيًا.</small></div>'+
      '<div class="three-col">'+
        '<div class="field"><label for="bcTarget">الوجهة</label><select id="bcTarget">'+[['updates','مجموعة التحديثات'],['stock','مجموعة المخزون'],['channel','القناة الرئيسية'],['admin','رسالة خاصة للأدمن'],['dm','العملاء المشتركون ('+dmReach+')'],['preview','معاينة فقط']].map(([v,l])=>'<option value="'+v+'"'+(uiState.bcTarget===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div>'+
        '<div class="field"><label for="bcLang">اللغة</label><select id="bcLang">'+[['en','الإنجليزية (افتراضي للعامة)'],['ar','العربية (RTL)'],['fr','الفرنسية']].map(([v,l])=>'<option value="'+v+'"'+(uiState.bcLang===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div>'+
        '<div class="field"><label for="bcIcon">الأيقونة</label><select id="bcIcon">'+['channel','fire','restock','price_drop','sparkle','bell','shop','wallet','verified'].map(k=>'<option value="'+k+'"'+(uiState.bcIcon===k?' selected':'')+'>'+k+'</option>').join('')+'</select></div>'+
      '</div>'+
      '<div class="field" style="margin-top:8px"><label for="bcTitle">العنوان</label><input id="bcTitle" maxlength="100" value="'+esc(uiState.bcTitle)+'" placeholder="VEXO SUB Announcement"></div>'+
      '<div class="field" style="margin-top:8px"><label for="bcBody">نص الرسالة</label><textarea id="bcBody" maxlength="900" placeholder="اكتب نص الإعلان…">'+esc(uiState.bcBody)+'</textarea></div>'+
      '<div class="form-grid" style="margin-top:8px">'+
        '<div class="field"><label for="bcCtaType">زر الإجراء</label><select id="bcCtaType">'+[['none','بدون زر'],['shop','فتح المتجر'],['wallet','فتح المحفظة'],['item','رابط منتج']].map(([v,l])=>'<option value="'+v+'"'+(uiState.bcCtaType===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div>'+
        '<div class="field"><label for="bcCtaLabel">نص الزر</label><input id="bcCtaLabel" maxlength="48" value="'+esc(uiState.bcCtaLabel)+'"></div>'+
        (uiState.bcCtaType==='item'?'<div class="field"><label for="bcCtaItem">المنتج</label><select id="bcCtaItem">'+d.products.filter(p=>p.active).slice(0,80).map(p=>'<option value="'+esc(p.id)+'"'+(uiState.bcCtaItem===p.id?' selected':'')+'>'+esc(p.customNameAr||p.customName||p.name)+'</option>').join('')+'</select></div>':'')+
      '</div><div class="row" style="margin-top:10px"><button class="primary sm" type="submit">'+(uiState.bcTarget==='preview'?'اختبار بدون إرسال':'إرسال الإعلان')+'</button><button class="ghost sm" type="button" id="bcPreviewBtn">تحديث المعاينة</button></div></form></section>'+

    '<section class="panel"><div class="panel-head"><h2>المعاينة المباشرة</h2><span class="badge">'+esc(uiState.bcLang.toUpperCase())+'</span></div><div class="panel-body">'+
      '<div class="bc-preview" dir="'+(uiState.bcLang==='ar'?'rtl':'ltr')+'"><strong style="color:#995200">'+esc(uiState.bcTitle||(uiState.bcLang==='ar'?'إعلان VEXO SUB':'VEXO SUB Announcement'))+'</strong>\n\n'+
      esc(uiState.bcBody||(uiState.bcLang==='ar'?'اكتب رسالتك هنا لمعاينة الشكل في تيليجرام.':'Preview updates here before you send.'))+
      (uiState.bcCtaType!=='none'&&uiState.bcCtaLabel?'\n<span class="bc-btn">'+esc(uiState.bcCtaLabel)+'</span>':'')+'</div>'+
      '<div style="margin-top:12px"><small class="dim" style="display:block;margin-bottom:6px;font-weight:650">إرسال عينة إنجليزية لخاص الأدمن</small><div class="row">'+
      [['new_product','جديد'],['restock','تجديد مخزون'],['sold_out','نفد المخزون'],['price_drop','تخفيض سعر'],['bulk_restock','ملخص مجمع'],['order_completed','طلب مكتمل'],['deposit_successful','إيداع ناجح']].map(([k,l])=>'<button class="sm ghost" data-sample="'+k+'" type="button">'+l+'</button>').join('')+'</div></div></div></section>'+
  '</div>';

  const cEv=wCfg.channelEvents||{new_product:false,price_drop:true};
  const sEv=wCfg.stockEvents||{new_product:true,restock:true,sold_out:true,price_drop:false};
  const uEv=wCfg.updatesEvents||{price_drop:true,sold_out:false};
  h+='<section class="panel"><div class="panel-head"><h2>توزيع القنوات وقواعد منع الإزعاج</h2><span class="badge '+(w.running?'ok':'warn')+'">'+(w.running?'يعمل':'خامل')+' · '+(w.stockPostsLastHour||0)+'/'+(wCfg.maxStockPostsPerHour??6)+' منشور/ساعة</span></div>'+
    '<form id="watcherForm" class="panel-body"><div class="form-grid">'+
      '<div class="field"><label for="wPoll">الفحص (مللي ثانية)</label><input id="wPoll" type="number" min="2000" max="60000" step="500" value="'+esc(wCfg.pollIntervalMs||3000)+'"></div>'+
      '<div class="field"><label for="wAnnCd">نافذة العروض (ث)</label><input id="wAnnCd" type="number" min="0" max="3600" value="'+esc(Math.round((wCfg.announceCooldownMs??300000)/1000))+'"></div>'+
      '<div class="field"><label for="wProdCd">تبريد منتج العروض (ث)</label><input id="wProdCd" type="number" min="0" max="86400" value="'+esc(Math.round((wCfg.productCooldownMs??1800000)/1000))+'"></div>'+
      '<div class="field"><label for="wStockAnnCd">ملخص المخزون (ث)</label><input id="wStockAnnCd" type="number" min="0" max="3600" value="'+esc(Math.round((wCfg.stockAnnounceCooldownMs??600000)/1000))+'"></div>'+
      '<div class="field"><label for="wStockProdCd">تبريد منتج المخزون (ث)</label><input id="wStockProdCd" type="number" min="0" max="86400" value="'+esc(Math.round((wCfg.stockProductCooldownMs??3600000)/1000))+'"></div>'+
      '<div class="field"><label for="wMaxStockHr">أقصى منشورات/ساعة</label><input id="wMaxStockHr" type="number" min="1" max="60" value="'+esc(wCfg.maxStockPostsPerHour??6)+'"></div>'+
      '<div class="field"><label for="wBigQty">تجديد كبير +كمية</label><input id="wBigQty" type="number" min="1" max="10000" value="'+esc(wCfg.bigRestockMinQty??20)+'"></div>'+
      '<div class="field"><label for="wBigPct">تجديد كبير +%</label><input id="wBigPct" type="number" min="1" max="1000" value="'+esc(wCfg.bigRestockMinPct??50)+'"></div>'+
      '<div class="field"><label for="wZeroQty">عودة من الصفر ≥</label><input id="wZeroQty" type="number" min="1" max="10000" value="'+esc(wCfg.restockFromZeroMinQty??10)+'"></div>'+
      '<div class="field"><label for="wSoldMin">نفاد بعد مخزون ≥</label><input id="wSoldMin" type="number" min="1" max="10000" value="'+esc(wCfg.soldOutMinPrevStock??5)+'"></div>'+
      '<div class="field"><label for="wDropPct">تخفيض التحديثات ≥%</label><input id="wDropPct" type="number" min="1" max="90" value="'+esc(wCfg.minDropPct??5)+'"></div>'+
      '<div class="field"><label for="wChDropPct">تخفيض القناة ≥%</label><input id="wChDropPct" type="number" min="1" max="90" value="'+esc(wCfg.channelMinDropPct??15)+'"></div>'+
      '<div class="field"><label for="wMode">نمط الإرسال</label><select id="wMode"><option value="bulk"'+(wCfg.announceMode!=='separate'?' selected':'')+'>مجمّع</option><option value="separate"'+(wCfg.announceMode==='separate'?' selected':'')+'>منفصل</option></select></div>'+
      '<div class="field"><label for="wStockCh">@vexosubstock</label><select id="wStockCh"><option value="0"'+(wCfg.stockChannelBroadcastEnabled?'':' selected')+'>متوقف</option><option value="1"'+(wCfg.stockChannelBroadcastEnabled?' selected':'')+'>مفعل</option></select></div>'+
      '<div class="field"><label for="wUpdatesCh">@vexosubupdates</label><select id="wUpdatesCh"><option value="0"'+(wCfg.updatesChatEnabled?'':' selected')+'>متوقف</option><option value="1"'+(wCfg.updatesChatEnabled?' selected':'')+'>مفعل</option></select></div>'+
      '<div class="field"><label for="wChannel">@vexosub</label><select id="wChannel"><option value="0"'+(wCfg.channelBroadcastEnabled?'':' selected')+'>متوقف</option><option value="1"'+(wCfg.channelBroadcastEnabled?' selected':'')+'>مفعل</option></select></div>'+
      '<div class="field"><label for="wDm">رسائل خاصة عامة</label><select id="wDm"><option value="0"'+(wCfg.dmBroadcastEnabled?'':' selected')+'>متوقف</option><option value="1"'+(wCfg.dmBroadcastEnabled?' selected':'')+'>مفعل</option></select></div>'+
      '<div class="field"><label for="wAdmin">تنبيهات الأدمن</label><select id="wAdmin"><option value="0"'+(wCfg.adminAlertsEnabled===true?'':' selected')+'>متوقف</option><option value="1"'+(wCfg.adminAlertsEnabled===true?' selected':'')+'>مفعل</option></select></div>'+
      '<div class="field"><label for="wHideOos">إخفاء المنتهي في /shop</label><select id="wHideOos"><option value="1"'+(d.settings.hideOutOfStockOnShop!==false?' selected':'')+'>نعم</option><option value="0"'+(d.settings.hideOutOfStockOnShop===false?' selected':'')+'>لا</option></select></div>'+
    '</div>'+
    '<div class="table-wrap compact" style="margin-top:12px"><table><thead><tr><th>الوجهة</th><th>منتج جديد</th><th>تجديد كبير</th><th>نفد المخزون</th><th>تخفيض سعر</th></tr></thead><tbody>'+
      '<tr><td><b class="ltr">@vexosubstock</b> <span class="dim">(المخزون)</span></td><td><input type="checkbox" id="seNew"'+(sEv.new_product?' checked':'')+'></td><td><input type="checkbox" id="seRestock"'+(sEv.restock?' checked':'')+'></td><td><input type="checkbox" id="seSold"'+(sEv.sold_out?' checked':'')+'></td><td><input type="checkbox" id="seDrop"'+(sEv.price_drop?' checked':'')+'></td></tr>'+
      '<tr><td><b class="ltr">@vexosubupdates</b> <span class="dim">(+ الطلبات والإيداعات)</span></td><td class="dim">—</td><td class="dim">—</td><td><input type="checkbox" id="ueSold"'+(uEv.sold_out?' checked':'')+'></td><td><input type="checkbox" id="ueDrop"'+(uEv.price_drop?' checked':'')+'></td></tr>'+
      '<tr><td><b class="ltr">@vexosub</b> <span class="dim">(العروض المميزة)</span></td><td><input type="checkbox" id="ceNew"'+(cEv.new_product?' checked':'')+'></td><td class="dim">—</td><td class="dim">—</td><td><input type="checkbox" id="ceDrop"'+(cEv.price_drop?' checked':'')+'></td></tr>'+
    '</tbody></table></div>'+
    '<div class="row" style="margin-top:10px"><button class="primary sm" type="submit">حفظ القواعد</button></div></form></section>';

  h+='<section class="panel"><div class="panel-head"><h2>سجل الإرسال ('+(d.notificationsLog||[]).length+')</h2></div>'+
    '<div class="table-wrap compact"><table><thead><tr><th>الوجهة</th><th>النوع</th><th>الملخص</th><th class="num">العدد</th><th class="num">منذ</th></tr></thead><tbody>'+
    ((d.notificationsLog||[]).slice(0,40).map(n=>'<tr><td><span class="badge blue">'+esc(n.channel)+'</span></td><td class="mono">'+esc(n.kind)+'</td><td>'+esc(n.summary)+'</td><td class="num mono">'+esc(n.count)+'</td><td class="dim">'+esc(fmtAgo(n.at))+'</td></tr>').join('')||'<tr><td colspan="5" class="muted">لا توجد إرسالات بعد.</td></tr>')+
    '</tbody></table></div></section>';
  return h;
}

function renderSources(d){
  const s=d.suppliers||{},ss=d.supplierStats||{};
  const sups=[['hmk','HMK Store',s.hmk],['assm','ASSM',s.assm],['bat','StoreBat',s.bat],['ds','DigitSpot',s.ds],['tvr','Toolverio',s.tvr],['tiger','Tiger (منتقى)',s.tiger],['bunny','Bunny (منتقى)',s.bunny]];
  const maxOff=Math.max(...sups.map(([k])=>ss[k]?.offers||0),1);
  let h='<section class="panel"><div class="panel-head"><h2>المصادر المتصلة (قراءة فقط)</h2><button class="sm primary" id="refreshAllBtn" type="button">مزامنة الكل</button></div>'+
    '<div class="table-wrap"><table><thead><tr><th>المصدر</th><th>الحالة</th><th class="num">الرصيد</th><th class="num">الكتالوج</th><th class="num">الفائز</th><th class="num">الاستجابة</th><th>التغطية</th><th>إجراء</th></tr></thead><tbody>'+
    sups.map(([k,n,info])=>{
      const st=ss[k]||{offers:0,inStock:0,routed:0};
      const pct=Math.round((st.offers/maxOff)*100);
      return '<tr><td><b class="ltr">'+n+'</b></td><td><span class="badge '+(info?.connected?'ok':'warn')+'">'+esc(info?.status||'بدون مفتاح')+'</span></td>'+
        '<td class="num mono">'+(info?.balance!=null?esc(info.balance+' '+(info.currency||'USD')):'وضع التسعير')+'</td>'+
        '<td class="num mono">'+esc(info?.count||0)+'</td><td class="num mono">'+st.inStock+'</td><td class="num mono dim">'+(info?.latencyMs?info.latencyMs+'ms':'—')+'</td>'+
        '<td><div class="meter"><i style="width:'+pct+'%"></i></div></td>'+
        '<td>'+(info?.connected?'<button class="sm ghost" data-sync="'+k+'" type="button">مزامنة</button>':'—')+'</td></tr>';
    }).join('')+
    '<tr><td><b class="ltr">QXR</b></td><td><span class="badge warn">'+(d.pendingSources?.qxrConfigured?'المفتاح محفوظ · بانتظار الوثائق':'غير مضبوط')+'</span></td><td colspan="6" class="dim">بانتظار رابط API ووثائق الربط.</td></tr>'+
    '</tbody></table></div></section>';

  h+='<section class="panel"><div class="panel-head"><h2>فحص الطلبات (قراءة فقط)</h2><small>لا يعرض أكواد التسليم أو المفاتيح</small></div><div class="panel-body two-col">'+
    '<form class="row" id="lookupHmk"><select id="hmkKind"><option value="id">HMK ID</option><option value="key">Idem key</option></select><input style="flex:1" dir="ltr" id="hmkRef" placeholder="ORD-7F2A1C" required><button class="sm" type="submit">فحص</button><span id="hmkOut" class="mono muted"></span></form>'+
    '<form class="row" id="lookupAssm"><span class="badge">ASSM</span><input style="flex:1" dir="ltr" id="assmRef" placeholder="12345" inputmode="numeric" required><button class="sm" type="submit">فحص</button><span id="assmOut" class="mono muted"></span></form>'+
    '<form class="row" id="lookupDs"><span class="badge">DigitSpot</span><input style="flex:1" dir="ltr" id="dsRef" placeholder="ORD-3F9981F6" required><button class="sm" type="submit">فحص</button><span id="dsOut" class="mono muted"></span></form>'+
    '<form class="row" id="lookupTvr"><span class="badge">Toolverio</span><input style="flex:1" dir="ltr" id="tvrRef" placeholder="TVR-8F3K2M" required><button class="sm" type="submit">فحص</button><span id="tvrOut" class="mono muted"></span></form>'+
    '<form class="row" id="lookupTiger"><span class="badge">Tiger</span><input style="flex:1" dir="ltr" id="tigerRef" placeholder="order-uuid" required><button class="sm" type="submit">فحص</button><span id="tigerOut" class="mono muted"></span></form>'+
  '</div></section>';

  const map={
    hmk:['HMK',d.catalog||[],'h','data-add','USD'],
    assm:['ASSM',d.assmCatalog||[],'a','data-add-assm',d.assmCurrency||'USDT'],
    ds:['DigitSpot',d.dsCatalog||[],'d','data-add-ds','USD'],
    tvr:['Toolverio',d.tvrCatalog||[],'t','data-add-tvr','USDT'],
    tiger:['Tiger',d.tigerCatalog||[],'g','data-add-tiger','USD'],
    bunny:['Bunny',d.bunnyCatalog||[],'y','data-add-bunny','USD'],
    bat:['StoreBat',d.batCatalog||[],'b','data-quote','USD']
  };
  const [curLabel,rawItems,prefix,attr,cur]=map[uiState.sourceTab]||map.hmk;
  const sq=uiState.supplierQuery.toLowerCase();
  const items=rawItems.filter(p=>!sq||String(p.name||'').toLowerCase().includes(sq));
  h+='<section class="panel"><div class="panel-head"><h2>كتالوج الاستيراد — '+curLabel+' ('+items.length+')</h2>'+
    '<div class="seg">'+[['hmk','HMK'],['assm','ASSM'],['ds','DigitSpot'],['tvr','Toolverio'],['tiger','Tiger'],['bunny','Bunny'],['bat','StoreBat']].map(([k,l])=>'<button type="button" data-stab="'+k+'" aria-pressed="'+(uiState.sourceTab===k)+'">'+l+'</button>').join('')+'</div></div>'+
    '<div class="toolbar"><input class="wide" id="supSearch" placeholder="بحث في '+curLabel+'…" value="'+esc(uiState.supplierQuery)+'"></div>'+
    '<div class="table-wrap" tabindex="0" role="region" aria-label="كتالوج الاستيراد"><table><thead><tr><th>الاسم</th><th class="num">التكلفة ('+esc(cur)+')</th><th class="num">المخزون</th><th>التسليم</th><th style="width:170px">إجراء</th></tr></thead><tbody>'+
    items.slice(0,120).map(p=>{
      if(uiState.sourceTab==='bat'){
        return '<tr><td><b>'+esc(p.name)+'</b> <span class="mono dim">#'+esc(p.id)+'</span></td><td class="num dim">تسعير</td><td class="num mono">'+esc(p.stock??'—')+'</td><td>'+esc(p.delivery||'—')+'</td><td><div class="row"><span id="q_'+esc(p.id)+'" class="mono muted"></span><button class="sm" data-quote="'+esc(p.id)+'" type="button">تسعير</button></div></td></tr>';
      }
      const sug=sugCents(parseDecCents(p.price));
      return '<tr><td><b>'+esc(p.name)+'</b></td><td class="num mono">$'+esc(p.price)+'</td><td class="num mono">'+esc(p.stock)+'</td><td>'+esc(p.delivery||'—')+'</td><td>'+(p.eligible?'<div class="row" style="flex-wrap:nowrap;gap:4px"><input type="number" step="0.01" min="0.01" style="width:72px;padding:3px 6px;min-height:28px" placeholder="'+(sug?fmtDec(sug):'')+'" id="'+prefix+esc(p.id)+'"><button class="sm primary" '+attr+'="'+esc(p.id)+'" type="button">حفظ</button></div>':'<span class="badge err">'+(p.input?'يتطلب إدخال':'نفد')+'</span>')+'</td></tr>';
    }).join('')||'<tr><td colspan="5" class="muted">لا توجد عروض.</td></tr>';
  return h+'</tbody></table></div></section>';
}

function renderPayments(d){
  const b=d.binance||{receiving:{},methodsReady:{}},by=d.bybit||{methodsReady:{}},t=d.totals;
  const wds=d.withdrawals||[],ws=d.withdrawSettings||{enabled:false,dbEnabled:false,envForced:false,minWithdrawCents:100};
  const pendWds=wds.filter(w=>w.status==='Pending');
  const heldCents=pendWds.reduce((a,w)=>a+(w.amountCents||0),0);
  let h='<div class="kpi-strip">'+
    kpiCell('إيداعات مؤكدة',esc(fmtUsdt(t.creditedTopupsCents,false)),t.creditedTopupsCount+' عملية موثقة','green')+
    kpiCell('إيداعات 30 يوم',esc(fmtUsdt(d.analytics?.d30?.topupsCents||0,false)),(d.analytics?.d30?.topupsCount||0)+' عملية')+
    kpiCell('سحوبات معلقة',String(pendWds.length),'محجوز: '+esc(fmtUsdt(heldCents,false)),pendWds.length?'amber':'')+
    kpiCell('Binance API',b.readOnlyVerified?'قراءة فقط':b.unsafePermissions?'غير آمن':'تحقق',esc(b.status||'غير مضبوط'),b.readOnlyVerified?'green':b.unsafePermissions?'red':'amber')+
    kpiCell('Bybit API (داخلي)',by.readOnlyVerified?'قراءة فقط':by.unsafePermissions?'غير آمن':'تحقق',esc(by.status||'غير مضبوط'),by.readOnlyVerified?'green':by.unsafePermissions?'red':'amber')+
  '</div>';
  if(b.unsafePermissions)h+='<div class="notice err">تم اكتشاف صلاحيات تداول أو سحب على BINANCE_API_KEY! الشحن موقوف حتى تقتصر الصلاحية على القراءة فقط.</div>';
  if(by.unsafePermissions)h+='<div class="notice err">مفتاح Bybit ليس للقراءة فقط! الشحن موقوف حتى تعديله.</div>';
  if(b.envTopupsForced)h+='<div class="notice">ENABLE_BINANCE_TOPUPS مفعل قسرًا في .env — احذفه أو اضبطه على 0 للتحكم من اللوحة فقط.</div>';
  if(by.envTopupsForced)h+='<div class="notice">ENABLE_BYBIT_TOPUPS مفعل قسرًا في .env — احذفه أو اضبطه على 0 للتحكم من اللوحة فقط.</div>';
  if(ws.envForced)h+='<div class="notice">ENABLE_WITHDRAWALS مفعل قسرًا في .env — احذفه أو اضبطه على 0 للتحكم من اللوحة فقط.</div>';
  const acc=d.access||{invoiceStrictMode:false};
  h+='<section class="panel"><div class="panel-head"><h2>بوابات الدفع والتحكم</h2><div class="row"><button class="sm" id="checkBinanceBtn" type="button">فحص Binance</button><button class="sm '+(b.dbEnabled?'danger':'primary')+'" id="toggleTopupsBtn" type="button">'+(b.dbEnabled?'تعطيل Binance':'تفعيل Binance')+'</button><button class="sm" id="checkBybitBtn" type="button">فحص Bybit</button><button class="sm '+(by.dbEnabled?'danger':'primary')+'" id="toggleBybitBtn" type="button">'+(by.dbEnabled?'تعطيل Bybit':'تفعيل Bybit')+'</button><button class="sm '+(acc.invoiceStrictMode?'ok':'ghost')+'" id="toggleInvoiceStrictBtn" type="button">مطابقة الفواتير الصارمة: '+(acc.invoiceStrictMode?'مفعلة':'متوقفة')+'</button></div></div>'+
    '<div class="table-wrap"><table><thead><tr><th>الطريقة</th><th>العنوان / المعرف (مقنّع)</th><th>الحالة</th></tr></thead><tbody>'+
    [['Binance Pay',b.receiving.payId,b.methodsReady.binance_pay?'جاهز':'ينقص مفتاح'],['Bybit Internal UID',by.uid,by.methodsReady?.bybit?'داخلي فقط · جاهز':'ينقص مفتاح/UID'],['USDT · TRC20',b.receiving.usdt_trc20,'Binance'],['USDT · BEP20',b.receiving.usdt_bep20,'Binance'],['USDT · Aptos',b.receiving.usdt_aptos,'Binance'],['BaridiMob RIP',b.baridiMasked,b.baridiReady?'يدوي / RIP':'غير مضبوط']].map(([m,v,st])=>'<tr><td><b class="ltr">'+m+'</b></td><td class="mono muted">'+esc(v||'غير مضبوط')+'</td><td><span class="badge '+(v?'ok':'warn')+'">'+esc(st)+'</span></td></tr>').join('')+
    '</tbody></table></div></section>';
  const pendingBaridi=d.topups.filter(tp=>tp.method==='baridimob'&&tp.status==='Pending');
  if(pendingBaridi.length){
    h+='<section class="panel"><div class="panel-head"><h2>طلبات BaridiMob المعلقة ('+pendingBaridi.length+')</h2></div>'+
      '<div class="table-wrap table-stacked"><table><thead><tr><th>المعرف</th><th>المستخدم</th><th>دج / ملاحظة</th><th>المرجع</th><th class="num">منذ</th><th>إجراءات</th></tr></thead><tbody>'+
      pendingBaridi.map(tp=>'<tr><td class="mono dim" data-lbl="المعرف">'+esc(tp.id)+'</td><td class="mono" data-lbl="المستخدم">'+esc(tp.owner)+'</td><td data-lbl="ملاحظة">'+esc(tp.note||'—')+'</td><td class="mono" data-lbl="المرجع">'+esc(tp.refId)+'</td><td class="dim" data-lbl="منذ">'+esc(fmtAgo(tp.createdAt))+'</td><td data-lbl="إجراءات"><div class="row" style="gap:4px;flex-wrap:nowrap"><button class="sm ok" type="button" data-bd-ok="'+esc(tp.id)+'">إضافة USDT</button><button class="sm danger" type="button" data-bd-no="'+esc(tp.id)+'">رفض</button></div></td></tr>').join('')+
      '</tbody></table></div></section>';
  }
  h+='<section class="panel"><div class="panel-head"><h2>طابور السحوبات اليدوية ('+wds.length+')</h2><div class="row"><form id="wdMinForm" class="row" style="gap:6px"><label class="dim" for="wdMinUsd" style="font-size:12px">الحد الأدنى USDT</label><input id="wdMinUsd" type="number" step="0.01" min="0.10" max="1000" style="width:90px" value="'+esc(((ws.minWithdrawCents||100)/100).toFixed(2))+'" required><button class="sm ghost" type="submit">حفظ الحد</button></form><button class="sm '+(ws.dbEnabled?'danger':'primary')+'" id="toggleWithdrawalsBtn" type="button">'+(ws.dbEnabled?'تعطيل السحوبات':'تفعيل السحوبات')+'</button></div></div>'+
    '<div class="table-wrap table-stacked"><table><thead><tr><th>المعرف</th><th>المستخدم</th><th>الطريقة</th><th>الوجهة</th><th class="num">المبلغ</th><th>الرسوم</th><th>الحالة</th><th class="num">منذ</th><th>إجراءات</th></tr></thead><tbody>'+
    (wds.map(w=>{
      const stCls=w.status==='Paid'?'ok':w.status==='Rejected'?'err':'warn';
      const feeTxt=w.feeMode==='internal_zero_fee'?'0% داخلي':'على المستخدم';
      const acts=w.status==='Pending'
        ?'<div class="row" style="flex-wrap:nowrap;gap:4px"><button class="sm ok" type="button" data-wd-pay="'+esc(w.id)+'" data-wd-amt="'+esc(fmtUsdt(w.amountCents))+'">تم الدفع</button><button class="sm danger" type="button" data-wd-reject="'+esc(w.id)+'" data-wd-amt="'+esc(fmtUsdt(w.amountCents))+'">رفض</button></div>'
        :'<span class="dim mono" style="font-size:11px">'+esc(w.txRef||w.note||'—')+'</span>';
      return '<tr><td class="mono dim" data-lbl="المعرف">'+esc(w.id)+'</td><td class="mono" data-lbl="المستخدم">'+esc(w.owner)+'</td><td data-lbl="الطريقة"><span class="badge blue">'+esc(METHOD_AR[w.method]||w.method)+'</span></td><td class="mono" data-lbl="الوجهة"><span class="truncate" style="max-width:170px" title="'+esc(w.destination)+'">'+esc(w.destination)+'</span> <button class="sm ghost" style="padding:1px 6px;font-size:10.5px" type="button" data-copy-dest="'+esc(w.destination)+'">نسخ</button></td><td class="num mono" data-lbl="المبلغ">'+esc(fmtUsdt(w.amountCents,false))+'</td><td data-lbl="الرسوم"><span class="badge '+(w.feeMode==='internal_zero_fee'?'ok':'')+'">'+feeTxt+'</span></td><td data-lbl="الحالة"><span class="badge '+stCls+'">'+esc(STATE_AR[w.status]||w.status)+'</span></td><td class="dim" data-lbl="منذ">'+esc(fmtAgo(w.createdAt))+'</td><td data-lbl="إجراءات">'+acts+'</td></tr>';
    }).join('')||'<tr><td colspan="9" class="muted">لا توجد طلبات سحب بعد.</td></tr>')+
    '</tbody></table></div></section>';
  h+='<div class="two-col">'+
    '<section class="panel"><div class="panel-head"><h2>فحص معاملة يدويًا (قراءة فقط)</h2></div><div class="panel-body"><form class="row" id="binanceCheckForm"><select id="bcMethod"><option value="binance_pay">Binance Pay</option><option value="bybit">Bybit داخلي</option><option value="usdt_trc20">TRC20</option><option value="usdt_bep20">BEP20</option><option value="usdt_aptos">Aptos</option></select><input style="flex:1" dir="ltr" id="bcRef" placeholder="Order ID / Transfer ID / TxID" required><button class="sm primary" type="submit">تحقق</button></form><div id="bcOut" class="mono muted" style="margin-top:8px">لا يضيف أي رصيد تلقائيًا.</div></div></section>'+
    '<section class="panel"><div class="panel-head"><h2>آخر الإيداعات الواردة</h2><button class="sm ghost" id="loadBinanceFeedBtn" type="button">تحميل القائمة</button></div><div id="binanceFeed" class="panel-body muted">اضغط «تحميل القائمة» لفحص آخر تحويلات Binance وBybit.</div></section>'+
  '</div>';
  h+='<section class="panel"><div class="panel-head"><h2>سجل المحفظة الموحد ('+d.topups.length+')</h2></div>'+
    '<div class="table-wrap"><table><thead><tr><th>المعرف</th><th>المستخدم</th><th>الشبكة</th><th>المرجع</th><th class="num">المبلغ</th><th>الحالة</th><th class="num">منذ</th></tr></thead><tbody>'+
    (d.topups.map(tp=>'<tr><td class="mono dim">'+esc(tp.id)+'</td><td class="mono">'+esc(tp.owner)+'</td><td><span class="badge blue">'+esc(tp.network)+'</span></td><td class="mono muted">'+esc(tp.method==='redeem_code'?'(كود)':(tp.refId||'').slice(0,22))+'</td><td class="num mono" style="color:'+(tp.amountCents>=0?'var(--green)':'#b52937')+'">'+(tp.amountCents>=0?'+':'-')+esc(fmtUsdt(Math.abs(tp.amountCents),false))+'</td><td><span class="badge '+(tp.status==='Credited'?'ok':'violet')+'">'+esc(STATE_AR[tp.status]||tp.status)+'</span></td><td class="dim">'+esc(fmtAgo(tp.createdAt))+'</td></tr>').join('')||'<tr><td colspan="7" class="muted">لا توجد حركات بعد.</td></tr>')+
    '</tbody></table></div></section>';
  return h;
}

function renderEmoji(d,uncached){
  const eq=uiState.emojiQuery.toLowerCase();
  const roles=Object.keys(d.icons).filter(k=>{
    if(uiState.emojiFilter==='overridden'&&!d.overrides[k])return false;
    if(uiState.emojiFilter==='brands'&&!k.startsWith('brand'))return false;
    if(uiState.emojiFilter==='products'&&!k.startsWith('product_'))return false;
    if(eq&&!(k+' '+(d.emoji[k]||'')).toLowerCase().includes(eq))return false;
    return true;
  });
  const cachedCount=d.emojiCatalog.filter(x=>x.cached!==false).length;
  const matches=(eq?d.emojiCatalog.filter(x=>(x.name+' '+x.category+' '+x.id).toLowerCase().includes(eq)):d.emojiCatalog.slice().sort((a,b)=>Number(b.cached!==false)-Number(a.cached!==false)));
  const perPage=50,pageCount=Math.max(1,Math.ceil(matches.length/perPage));
  const current=Math.min(uiState.emojiPage,pageCount-1);
  const hits=matches.slice(current*perPage,(current+1)*perPage);
  let h='<section class="panel"><div class="panel-head"><h2>ربط أدوار الرموز ('+roles.length+')</h2><span class="badge ok">'+cachedCount+'/'+d.emojiCatalog.length+' محفوظ محليًا</span></div>'+
    '<div class="toolbar"><select id="role">'+Object.keys(d.icons).map(k=>'<option value="'+esc(k)+'"'+(uiState.emojiRole===k?' selected':'')+'>'+esc(k)+'</option>').join('')+'</select><input class="wide" dir="ltr" list="ids" id="icon" placeholder="معرف رمز (15–21 رقم)"><datalist id="ids">'+d.emojiCatalog.slice(0,500).map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('')+'</datalist><button class="sm primary" id="assignBtn" type="button">تعيين</button>'+
    '<input class="wide" id="emojiSearch" placeholder="ابحث في الأدوار أو قاعدة الرموز…" value="'+esc(uiState.emojiQuery)+'" style="margin-inline-start:auto"><select id="emojiFilter">'+[['all','الكل'],['overridden','معدل يدويًا'],['brands','العلامات'],['products','المنتجات']].map(([v,l])=>'<option value="'+v+'"'+(uiState.emojiFilter===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div>'+
    '<div class="table-wrap compact"><table><thead><tr><th>معاينة</th><th>الدور</th><th>المعرف</th><th>الحالة</th><th></th></tr></thead><tbody>'+
    roles.map(k=>{const id=d.emoji[k]||'',ov=Boolean(d.overrides[k]);return '<tr><td>'+thumbHtml(id,uncached,'VX')+'</td><td class="mono"><b>'+esc(k)+'</b></td><td class="mono muted">'+esc(id||'نص عادي')+'</td><td>'+(ov?'<span class="badge warn">مخصص</span>':'<span class="badge">افتراضي</span>')+'</td><td>'+(ov?'<button class="sm ghost" data-reset-emoji="'+esc(k)+'" type="button">استعادة</button>':'')+'</td></tr>'}).join('')+
    '</tbody></table></div></section>';
  h+='<section class="panel"><div class="panel-head"><h2>قاعدة الرموز المعتمدة ('+matches.length+')</h2>'+
    '<div class="row"><button type="button" class="sm" id="lineStorePack">LineStore Brands</button>'+
    '<button type="button" class="sm" data-emoji-page="'+(current-1)+'" '+(current===0?'disabled':'')+'>السابق</button>'+
    '<span class="muted ltr">'+(current+1)+' / '+pageCount+'</span>'+
    '<button type="button" class="sm" data-emoji-page="'+(current+1)+'" '+(current+1>=pageCount?'disabled':'')+'>التالي</button></div></div>'+
    '<div class="table-wrap compact"><table><thead><tr><th>معاينة</th><th>الاسم</th><th>الفئة</th><th>المعرف</th><th></th></tr></thead><tbody>'+
    hits.map(x=>'<tr><td>'+thumbHtml(x.id,uncached,'ID')+'</td><td><b>'+esc(x.name)+'</b></td><td class="muted">'+esc(x.category)+'</td><td class="mono dim">'+esc(x.id)+'</td><td><button class="sm ghost" data-pick-emoji="'+esc(x.id)+'" type="button">اختيار</button></td></tr>').join('')+
    '</tbody></table></div></section>';
  return h;
}

function renderSettings(d){
  const st=d.settings,dbS=d.dbStats,w=d.watcher||{};
  const aq=uiState.auditQuery.toLowerCase();
  const auditRows=d.audit.filter(a=>!aq||(a.action+' '+a.actor+' '+a.target+' '+(a.summary||'')).toLowerCase().includes(aq));
  const pol=d.pricingPolicy||{newProductApproval:true,priceDropMode:'keep_profit',priceDropApproval:'auto'};
  let h='<section class="panel"><div class="panel-head"><h2>سياسة المنتجات الجديدة وانخفاض التكلفة</h2></div><form id="policyForm" class="panel-body form-grid">'+
    '<div class="field"><label for="polNewApp">موافقة يدوية للمنتجات الجديدة</label><select id="polNewApp"><option value="1"'+(pol.newProductApproval?' selected':'')+'>مفعلة (مخبأة حتى تعتمدها)</option><option value="0"'+(pol.newProductApproval?'':' selected')+'>معطلة</option></select></div>'+
    '<div class="field"><label for="polDropMode">حساب انخفاض التكلفة</label><select id="polDropMode"><option value="keep_profit"'+(pol.priceDropMode==='keep_profit'?' selected':'')+'>الحفاظ على نفس مبلغ الربح ($)</option><option value="tier_formula"'+(pol.priceDropMode==='tier_formula'?' selected':'')+'>إعادة الحساب بالشرائح</option></select></div>'+
    '<div class="field"><label for="polDropApp">تنفيذ تخفيضات السعر</label><select id="polDropApp"><option value="auto"'+(pol.priceDropApproval==='auto'?' selected':'')+'>تطبيق تلقائي فوري + إعلان</option><option value="queue"'+(pol.priceDropApproval==='queue'?' selected':'')+'>مراجعة في اللوحة أولًا</option></select></div>'+
    '<div class="field" style="align-self:end"><button class="sm primary" type="submit">حفظ السياسة</button></div>'+
  '</form></section>';
  h+='<div class="two-col">'+
    '<section class="panel"><div class="panel-head"><h2>الإعدادات العامة (USDT)</h2></div><form id="settingsForm" class="panel-body"><div class="form-grid">'+
      '<div class="field"><label for="stLang">لغة المتجر الافتراضية</label><select id="stLang">'+[['ar','العربية (افتراضي)'],['en','الإنجليزية'],['fr','الفرنسية']].map(([v,l])=>'<option value="'+v+'"'+(st.defaultLang===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div>'+
      '<div class="field"><label for="stMargin">هامش الربح الاحتياطي %</label><input id="stMargin" type="number" min="0" max="500" required value="'+st.defaultMarginPct+'"></div>'+
      '<div class="field"><label for="stMinProfit">الحد الأدنى للربح USDT</label><input id="stMinProfit" type="number" step="0.01" min="0" max="1000" required value="'+esc((st.minProfitCents/100).toFixed(2))+'"></div>'+
      '<div class="field"><label for="stSupport">حساب الدعم</label><input id="stSupport" dir="ltr" maxlength="64" placeholder="@support" value="'+esc(st.supportHandle||'')+'"></div>'+
    '</div><div class="field" style="margin-top:8px"><label for="stMaint">رسالة التوقف المؤقت (نص عادي)</label><input id="stMaint" maxlength="180" value="'+esc(st.maintenanceNote||'')+'"></div>'+
    '<div class="row" style="margin-top:10px"><button class="primary sm" type="submit">حفظ الإعدادات</button></div></form></section>'+

    '<section class="panel"><div class="panel-head"><h2>قاعدة البيانات والنسخ الاحتياطي</h2><span class="badge cyan">مخطط v'+dbS.version+'</span></div><div class="panel-body">'+
      '<div class="table-wrap"><table><tbody>'+
        '<tr><td class="muted">ملف البيانات</td><td class="mono">'+esc(dbS.file)+'</td></tr>'+
        '<tr><td class="muted">حالة النسخة الاحتياطية</td><td>'+(dbS.recoveredFromBackup?'<span class="badge warn">تم الاسترداد من .bak</span>':'<span class="badge ok">سليمة</span>')+'</td></tr>'+
        '<tr><td class="muted">الإحصاءات</td><td>'+dbS.products+' منتج · '+dbS.orders+' طلب · '+dbS.customers+' مستخدم · '+(dbS.redeemCodes||0)+' كود</td></tr>'+
      '</tbody></table></div>'+
      '<div class="row" style="margin-top:10px"><button class="primary sm" id="exportBackupBtn" type="button">تحميل نسخة JSON</button><button class="sm" id="exportCsvBtn" type="button">تصدير الطلبات CSV</button></div>'+
      '<p class="dim" style="margin:8px 0 0;font-size:11.5px">النسخ الاحتياطية تستبعد مفاتيح API وأكواد التسليم. احتفظ بالملف في مكان خاص.</p>'+
    '</div></section>'+
  '</div>';

  const acc=d.access||{publicModeEnabled:false,dbPublicMode:false,envPublicForced:false,checkoutMode:'preview',liveFulfillmentEnv:false};
  h+='<section class="panel"><div class="panel-head"><h2>الوصول العام ووضع الشراء</h2><div class="row"><select id="checkoutModeSel"><option value="preview"'+(acc.dbCheckoutMode!=='manual'&&acc.dbCheckoutMode!=='live'?' selected':'')+'>الشراء: قريبًا (معاينة)</option><option value="manual"'+(acc.dbCheckoutMode==='manual'?' selected':'')+'>الشراء: يدوي مع ضمان الرصيد</option><option value="live"'+(acc.dbCheckoutMode==='live'?' selected':'')+'>الشراء: مباشر تلقائي (env)</option></select><button class="sm" id="saveCheckoutModeBtn" type="button">حفظ</button><button class="sm '+(acc.dbPublicMode?'danger':'primary')+'" id="togglePublicModeBtn" type="button">'+(acc.dbPublicMode?'تحويل إلى خاص':'تفعيل الوضع العام')+'</button></div></div><div class="panel-body">'+
    (acc.envPublicForced?'<div class="notice" style="margin-bottom:8px">PUBLIC_MODE مفعل قسرًا في .env — احذفه أو اضبطه على 0 للتحكم من اللوحة فقط.</div>':'')+
    '<div class="row"><span class="badge '+(acc.publicModeEnabled?'ok':'warn')+'">'+(acc.publicModeEnabled?'الوضع العام مفعل':'معاينة خاصة')+'</span><span class="badge blue">وضع الشراء النشط: '+(acc.checkoutMode==='live'?'مباشر حقيقي':acc.checkoutMode==='manual'?'يدوي':'معاينة')+'</span><span class="badge '+(acc.liveFulfillmentEnv?'ok':'')+'">LIVE_FULFILLMENT_ENABLED: '+(acc.liveFulfillmentEnv?'مفعل':'متوقف')+'</span><span class="badge">مطابقة الفواتير الصارمة: '+(acc.invoiceStrictMode?'مفعلة':'متوقفة')+'</span></div>'+
  '</div></section>';

  const fj=d.forceJoin||{enabled:false,dbEnabled:false,envForced:false,targets:[]};
  h+='<section class="panel"><div class="panel-head"><h2>بوابة الاشتراك الإجباري</h2><button class="sm '+(fj.dbEnabled?'danger':'primary')+'" id="toggleForceJoinBtn" type="button">'+(fj.dbEnabled?'تعطيل البوابة':'تفعيل البوابة')+'</button></div><div class="panel-body">'+
    (fj.envForced?'<div class="notice" style="margin-bottom:8px">FORCE_JOIN_ENABLED مفعل قسرًا في .env — احذفه أو اضبطه على 0 للتحكم من اللوحة فقط.</div>':'')+
    '<div class="row" style="margin-bottom:8px"><span class="badge '+(fj.enabled?'ok':'')+'">الحالة: '+(fj.enabled?'مفعلة (لغير الأدمن)':'متوقفة')+'</span><span class="badge">تفتح تلقائيًا عند خطأ API</span><span class="badge">الأدمن مستثنى</span></div>'+
    '<div class="table-wrap compact"><table><thead><tr><th>الدور</th><th>الدردشة</th><th>النوع</th><th>الرابط</th></tr></thead><tbody>'+
    ((fj.targets||[]).map(t=>'<tr><td><b>'+(t.role==='channel'?'القناة':'التحديثات')+'</b></td><td class="mono">'+esc(t.username?'@'+t.username:t.title)+'</td><td>'+(t.type==='channel'?'قناة':t.type==='supergroup'?'مجموعة فائقة':t.type==='group'?'مجموعة':esc(t.type||'—'))+'</td><td class="mono muted">'+esc(t.url||'اضبط المعرف أو الرابط')+'</td></tr>').join('')||'<tr><td colspan="4" class="muted">اضبط PUBLIC_CHANNEL_ID / UPDATES_CHAT_ID في .env</td></tr>')+
    '</tbody></table></div></div></section>';

  h+='<section class="panel"><div class="panel-head"><h2>ملخص المراقب وتوجيه تيليجرام</h2><button class="sm ghost" data-jump="Broadcasts" type="button">تعديل في الإعلانات</button></div><div class="panel-body row">'+
    '<span class="badge '+(w.running?'ok':'warn')+'">المراقب '+Math.round((st.watcher?.pollIntervalMs||3000)/1000)+' ث</span>'+
    '<span class="badge '+(st.watcher?.stockChannelBroadcastEnabled?'ok':'')+'">المخزون: '+(st.watcher?.stockChannelBroadcastEnabled?'مفعل':'متوقف')+'</span>'+
    '<span class="badge '+(st.watcher?.updatesChatEnabled?'ok':'')+'">التحديثات والصفقات: '+(st.watcher?.updatesChatEnabled?'مفعل':'متوقف')+'</span>'+
    '<span class="badge '+(st.watcher?.channelBroadcastEnabled?'ok':'')+'">القناة الرئيسية: '+(st.watcher?.channelBroadcastEnabled?'مفعل':'متوقف')+'</span>'+
    '<span class="badge '+(st.watcher?.dmBroadcastEnabled?'ok':'')+'">الرسائل الخاصة: '+(st.watcher?.dmBroadcastEnabled?'مفعل':'متوقف')+'</span>'+
    '<span class="badge">لغة التحديثات: الإنجليزية</span>'+
  '</div></section>';

  h+='<section class="panel"><div class="panel-head"><h2>سجل التدقيق ('+auditRows.length+'/'+d.audit.length+')</h2><input class="wide" id="auditSearch" placeholder="تصفية الإجراء، المنفذ، الهدف…" value="'+esc(uiState.auditQuery)+'"></div>'+
    '<div class="table-wrap compact"><table><thead><tr><th>الوقت</th><th>المنفذ</th><th>الإجراء</th><th>الهدف</th><th>الملخص</th></tr></thead><tbody>'+
    (auditRows.slice(0,100).map(a=>'<tr><td class="mono dim" style="white-space:nowrap">'+esc(fmtTime(a.at))+'</td><td>'+esc(a.actor)+'</td><td><span class="badge violet mono">'+esc(a.action)+'</span></td><td class="mono dim">'+esc(a.target)+'</td><td>'+esc(a.summary)+'</td></tr>').join('')||'<tr><td colspan="5" class="muted">لا توجد سجلات.</td></tr>')+
    '</tbody></table></div></section>';
  return h;
}

// ===================== العرض الرئيسي =====================
function render(){
  if(!data)return;
  hoveringChart=false;
  const d=data,t=d.totals,an=d.analytics||{},w=d.watcher||{};
  const uncached=new Set((d.emojiCatalog||[]).filter(x=>x.cached===false).map(x=>x.id));
  $('pageTitle').textContent=TAB_LABELS[tab]||tab;
  const mode=d.access?.checkoutMode;
  $('mode').textContent=mode==='live'?'شراء مباشر حقيقي':mode==='manual'?'شراء يدوي':'وضع معاينة';
  $('mode').className='status-chip '+(mode==='live'?'live':'warn');
  $('pageSub').textContent=(PAGE_SUBS[tab]||'')+(tab==='Settings'?' · مخطط v'+d.dbStats.version:'');
  $('pauseBtn').textContent=d.paused?'استئناف المتجر':'إيقاف المتجر';
  $('pauseBtn').className='sm '+(d.paused?'ok':'danger');
  $('liveDot').className='dot '+(w.running?'ok':'warn');
  $('liveLabel').textContent=w.running?'المراقب '+Math.round((w.pollIntervalMs||3000)/1000)+' ث · '+(w.trackedOffers||0)+' عرض':'المراقب خامل';
  $('lastSyncTxt').textContent='آخر تحديث: منذ '+fmtAgo(lastRefreshAt);
  $('healthBadge').textContent=d.dbStats.products+' منتج · '+t.inStockOffers+' جاهز · '+t.connectedSuppliers+' مصادر';

  const payAlertCnt=(d.pendingWithdrawals||0)+(d.pendingBaridi||0);
  const prodAlertCnt=(t.costAlerts||0)+(d.pendingProducts?.length||0)+(d.pendingPriceDrops?.length||0);
  const navGroups=[
    ['الأساسيات',[['Overview',0,''],['Products',prodAlertCnt,t.costAlerts?'err':'warn'],['Prices',d.routes.length,''],['Orders',d.review,'warn']]],
    ['الجمهور',[['Users',an.totalUsers||0,''],['Redeem',(d.redeemCodes||[]).filter(r=>r.active).length,''],['Broadcasts',(d.notificationsLog||[]).length,'']]],
    ['النظام',[['Sources',t.connectedSuppliers,''],['Payments',payAlertCnt||t.creditedTopupsCount,payAlertCnt?'warn':''],['Emoji',Object.keys(d.overrides||{}).length,''],['Settings',0,'']]]
  ];
  const focusedTab=document.activeElement?.dataset.tab;
  const navHtml=navGroups.map(([grp,items])=>
    '<div class="nav-sep">'+grp+'</div>'+items.map(([name,badge,cls])=>
      '<button type="button" aria-label="'+TAB_LABELS[name]+(badge?', '+badge:'')+'" data-tab="'+name+'"'+(tab===name?' aria-current="page"':'')+'>'+SVG_ICONS[name]+'<span>'+TAB_LABELS[name]+'</span>'+(badge?'<span class="cnt '+cls+'">'+badge+'</span>':'')+'</button>'
    ).join('')
  ).join('');

  if(navHtml!==previousNav){
    previousNav=navHtml;
    $('navTip').hidden=true;
    $('nav').innerHTML=navHtml;
    if(focusedTab)$('nav').querySelector('[data-tab="'+focusedTab+'"]')?.focus({preventScroll:true});
  }

  const postRender=[];
  let h='';
  if(tab==='Overview')h=renderOverview(d,postRender);
  else if(tab==='Products')h=renderProducts(d,uncached);
  else if(tab==='Prices')h=renderPrices(d);
  else if(tab==='Orders')h=renderOrders(d);
  else if(tab==='Users')h=renderUsers(d);
  else if(tab==='Redeem')h=renderRedeem(d);
  else if(tab==='Broadcasts')h=renderBroadcasts(d);
  else if(tab==='Sources')h=renderSources(d);
  else if(tab==='Payments')h=renderPayments(d);
  else if(tab==='Emoji')h=renderEmoji(d,uncached);
  else if(tab==='Settings')h=renderSettings(d);

  $('content').innerHTML=h;
  document.querySelectorAll('img.thumb').forEach(img=>{img.onerror=()=>img.remove()});
  bindSortableTables();
  postRender.forEach(fn=>fn());

  // ربط الأحداث
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>goTab(b.dataset.tab));
  document.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>goTab(b.dataset.jump));
  document.querySelectorAll('[data-range]').forEach(b=>b.onclick=()=>{uiState.range=Number(b.dataset.range);render()});
  document.querySelectorAll('[data-pm]').forEach(b=>b.onclick=()=>{uiState.primaryMetric=b.dataset.pm;render()});

  bindFilter('prodSearch','productQuery');
  bindFilter('orderSearch','orderQuery');
  if($('includePreviews'))$('includePreviews').onchange=e=>{uiState.includePreviews=e.target.checked;render()};
  bindFilter('routeSearch','routeQuery');
  bindFilter('supSearch','supplierQuery');
  bindFilter('custSearch','userQuery');
  bindFilter('redeemSearch','redeemQuery');
  bindFilter('emojiSearch','emojiQuery');
  const showEmojiPage=n=>{
    const value=$('icon').value;
    uiState.emojiPage=n;render();
    $('icon').value=value;
    $('lineStorePack').scrollIntoView({block:'center'});
  };
  if($('lineStorePack'))$('lineStorePack').onclick=()=>{uiState.emojiQuery='LineStore Brands';showEmojiPage(0)};
  document.querySelectorAll('[data-emoji-page]').forEach(b=>b.onclick=()=>showEmojiPage(Number(b.dataset.emojiPage)));
  bindFilter('auditSearch','auditQuery');

  document.querySelectorAll('[data-pfilter]').forEach(b=>b.onclick=()=>{uiState.productFilter=b.dataset.pfilter;render()});
  if($('prodBrandFilter'))$('prodBrandFilter').onchange=e=>{uiState.productBrand=e.target.value;render()};
  if($('prodSortSel'))$('prodSortSel').onchange=e=>{uiState.productSort=e.target.value;render()};
  document.querySelectorAll('[data-rfilter]').forEach(b=>b.onclick=()=>{uiState.routeFilter=b.dataset.rfilter;render()});
  document.querySelectorAll('[data-ofilter]').forEach(b=>b.onclick=()=>{uiState.orderFilter=b.dataset.ofilter;render()});
  document.querySelectorAll('[data-ufilter]').forEach(b=>b.onclick=()=>{uiState.userFilter=b.dataset.ufilter;render()});
  document.querySelectorAll('[data-rcfilter]').forEach(b=>b.onclick=()=>{uiState.redeemFilter=b.dataset.rcfilter;render()});
  document.querySelectorAll('[data-stab]').forEach(b=>b.onclick=()=>{uiState.sourceTab=b.dataset.stab;uiState.supplierQuery='';render()});
  if($('routeBrand'))$('routeBrand').onchange=e=>{uiState.routeBrand=e.target.value;render()};
  if($('emojiFilter'))$('emojiFilter').onchange=e=>{uiState.emojiFilter=e.target.value;render()};
  if($('togglePreviewUsers'))$('togglePreviewUsers').onchange=e=>{uiState.showPreviewUsers=e.target.checked;render()};

  // إدارة المنتجات
  document.querySelectorAll('[data-pview]').forEach(b=>b.onclick=()=>{uiState.productView=b.dataset.pview;render()});
  document.querySelectorAll('[data-pp-rephrase]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.ppRephrase;b.disabled=true;
    try{
      const r=await api({op:'importRephrase',id});
      uiState.pendingDrafts[id]={...(uiState.pendingDrafts[id]||{}),descStructured:r.draft};
      toast('تمت إعادة صياغة الوصف بنجاح','ok');render();
    }catch(e){toast(e.message,'err')}finally{b.disabled=false}
  });
  document.querySelectorAll('[data-pp-dismiss]').forEach(b=>b.onclick=()=>change({op:'dismissPendingProduct',id:b.dataset.ppDismiss},'تم تجاهل المنتج'));
  document.querySelectorAll('[data-pp-approve]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.ppApprove;
    const dr=uiState.pendingDrafts[id]||{};
    const res=await change({
      op:'approvePendingProduct',id,
      customNameAr:document.querySelector('[data-pp-name-ar="'+id+'"]')?.value?.trim()||'',
      brand:document.querySelector('[data-pp-brand="'+id+'"]')?.value??'',
      priceUsd:document.querySelector('[data-pp-price="'+id+'"]')?.value?.trim()||'',
      deliveryMode:document.querySelector('[data-pp-deliv="'+id+'"]')?.value||'',
      announce:Boolean(document.querySelector('[data-pp-ann="'+id+'"]')?.checked),
      descStructured:dr.descStructured||null
    },'تم اعتماد المنتج ونشره في المتجر');
    if(res){delete uiState.pendingDrafts[id];render()}
  });
  if($('applyAllDropsBtn'))$('applyAllDropsBtn').onclick=()=>change({op:'applyAllPendingDrops'},'تم اعتماد جميع التخفيضات');
  document.querySelectorAll('[data-pd-apply]').forEach(b=>b.onclick=()=>change({op:'applyPendingDrop',id:b.dataset.pdApply},'تم اعتماد التخفيض'));
  document.querySelectorAll('[data-pd-dismiss]').forEach(b=>b.onclick=()=>change({op:'dismissPendingDrop',id:b.dataset.pdDismiss},'تم تجاهل التخفيض'));
  if($('previewShopBtn'))$('previewShopBtn').onclick=()=>previewCmd('shop');
  if($('toggleHideOosBtn'))$('toggleHideOosBtn').onclick=()=>change({op:'toggleHideOutOfStock'},'تم تحديث خيار إخفاء المنتهي');
  document.querySelectorAll('[data-preview-prod]').forEach(b=>b.onclick=()=>previewCmd(b.dataset.previewProd));
  if($('toggleCreateBtn'))$('toggleCreateBtn').onclick=()=>{uiState.showCreate=!uiState.showCreate;render()};
  const bindDraft=(id,k)=>{if($(id))$(id).oninput=e=>{uiState.createDraft[k]=e.target.value}};
  [['cpName','name'],['cpPrice','price'],['cpBrand','brand'],['cpDelay','delay'],['cpSort','sortOrder'],['cpDescAr','descAr'],['cpDesc','desc'],['cpDescFr','descFr']].forEach(([id,k])=>bindDraft(id,k));
  if($('createProdForm'))$('createProdForm').onsubmit=async e=>{
    e.preventDefault();
    const res=await change({op:'createProduct',name:$('cpName').value.trim(),desc:$('cpDesc').value.trim(),descAr:$('cpDescAr').value.trim(),descFr:$('cpDescFr').value.trim(),priceUsd:$('cpPrice').value.trim(),brand:$('cpBrand').value,delayed:$('cpDelay').value==='1',sortOrder:Number($('cpSort')?.value||0)},'تم إنشاء المنتج');
    if(res){uiState.showCreate=false;uiState.createDraft={name:'',price:'2.50',brand:'',delay:'0',sortOrder:'0',descAr:'',desc:'',descFr:''};render()}
  };
  if($('selAllProd'))$('selAllProd').onchange=e=>{document.querySelectorAll('[data-sel-prod]').forEach(cb=>{uiState.selectedProducts[cb.dataset.selProd]=e.target.checked});render()};
  document.querySelectorAll('[data-sel-prod]').forEach(cb=>cb.onchange=()=>{uiState.selectedProducts[cb.dataset.selProd]=cb.checked;render()});
  if($('clearSelBtn'))$('clearSelBtn').onclick=()=>{uiState.selectedProducts={};render()};
  if($('bulkBrandSel'))$('bulkBrandSel').onchange=e=>{uiState.bulkBrand=e.target.value};
  document.querySelectorAll('[data-bulk]').forEach(b=>b.onclick=async()=>{
    const ids=Object.keys(uiState.selectedProducts).filter(id=>uiState.selectedProducts[id]);
    if(!ids.length)return;
    const res=await change({op:'bulkProducts',ids,mode:b.dataset.bulk},'تم تطبيق الإجراء على '+ids.length+' منتج');
    if(res){uiState.selectedProducts={};render()}
  });
  if($('bulkBrandBtn'))$('bulkBrandBtn').onclick=async()=>{
    const ids=Object.keys(uiState.selectedProducts).filter(id=>uiState.selectedProducts[id]);
    if(!ids.length)return;
    const brand=$('bulkBrandSel')?.value??'';
    const res=await change({op:'bulkProducts',ids,mode:'brand',brand},'تم تعيين العلامة لـ '+ids.length+' منتج');
    if(res){uiState.selectedProducts={};render()}
  };
  if($('bulkDeleteBtn'))$('bulkDeleteBtn').onclick=async()=>{
    const ids=Object.keys(uiState.selectedProducts).filter(id=>uiState.selectedProducts[id]);
    if(!ids.length)return;
    const c=await confirmModal({title:'حذف المنتجات المحددة؟',text:'سيتم حذف '+ids.length+' منتج نهائيًا من القائمة.',okLabel:'حذف الكل',danger:true});
    if(!c.ok)return;
    const res=await change({op:'bulkProducts',ids,mode:'delete'},'تم حذف '+ids.length+' منتج');
    if(res){uiState.selectedProducts={};uiState.editingProduct=null;render()}
  };
  document.querySelectorAll('[data-edit-prod]').forEach(b=>b.onclick=()=>{uiState.editingProduct=uiState.editingProduct===b.dataset.editProd?null:b.dataset.editProd;uiState.editDraft=null;render()});
  document.querySelectorAll('[data-update-prod]').forEach(f=>{
    const capture=()=>{uiState.editDraft={
      id:f.dataset.updateProd,price:$('epPrice')?.value||'',active:$('epActive')?.value||'1',
      customName:$('epName')?.value||'',customNameAr:$('epNameAr')?.value||'',customNameEn:$('epNameEn')?.value||'',customNameFr:$('epNameFr')?.value||'',
      brand:$('epBrand')?.value||'',featured:$('epFeat')?.value||'0',lock:$('epLock')?.value||'0',
      deliveryMode:$('epDeliv')?.value||'',sortOrder:$('epSort')?.value||'0',
      supplierPin:$('epPin')?.value||'',
      blockedSources:Array.from(f.querySelectorAll('.ep-blk:checked')).map(c=>c.value),
      descStructured:linesToStructured('eps'),
      descAr:$('epDescAr')?.value||'',descEn:$('epDescEn')?.value||'',descFr:$('epDescFr')?.value||'',notes:$('epNotes')?.value||''
    }};
    f.addEventListener('input',capture);f.addEventListener('change',capture);
    if($('epUseSugBtn'))$('epUseSugBtn').onclick=()=>{if($('epPrice')){$('epPrice').value=$('epUseSugBtn').dataset.sug;capture()}};
    if($('epImportDescBtn'))$('epImportDescBtn').onclick=async()=>{
      const id=$('epImportDescBtn').dataset.id;
      try{
        const r=await api({op:'importRephrase',id});
        capture();
        uiState.editDraft.descStructured=r.draft;
        toast('تم استيراد وإعادة صياغة الوصف — راجعه ثم اضغط حفظ التغييرات','ok');
        render();
      }catch(e){toast(e.message,'err')}
    };
    f.onsubmit=async e=>{
      e.preventDefault();capture();
      const res=await change({
        op:'updateProduct',id:f.dataset.updateProd,
        priceUsd:$('epPrice')?.value.trim()||undefined,
        active:$('epActive').value==='1',
        customName:$('epName').value.trim(),
        customNameAr:$('epNameAr').value.trim(),
        customNameEn:$('epNameEn').value.trim(),
        customNameFr:$('epNameFr').value.trim(),
        customDescAr:$('epDescAr').value.trim(),
        customDescEn:$('epDescEn').value.trim(),
        customDescFr:$('epDescFr').value.trim(),
        descStructured:linesToStructured('eps'),
        supplierPin:$('epPin')?.value||'',
        blockedSources:Array.from(f.querySelectorAll('.ep-blk:checked')).map(c=>c.value),
        brand:$('epBrand').value,
        featured:$('epFeat').value==='1',
        priceLocked:$('epLock').value==='1',
        deliveryMode:$('epDeliv').value,
        sortOrder:Number($('epSort').value||0),
        notes:$('epNotes').value.trim()
      },'تم تحديث المنتج');
      if(res){uiState.editingProduct=null;uiState.editDraft=null;render()}
    };
  });
  document.querySelectorAll('[data-reset-prod]').forEach(b=>b.onclick=async()=>{
    const c=await confirmModal({title:'إعادة ضبط التخصيص؟',text:'سيتم مسح الأسماء والأوصاف والترتيب المخصص للمنتج "'+b.dataset.resetName+'".',okLabel:'إعادة ضبط',danger:true});
    if(!c.ok)return;
    const res=await change({op:'updateProduct',id:b.dataset.resetProd,resetCustom:true},'تمت إعادة الضبط');
    if(res){uiState.editDraft=null;render()}
  });
  document.querySelectorAll('[data-del-prod]').forEach(b=>b.onclick=async()=>{
    const c=await confirmModal({title:'حذف المنتج؟',text:'إزالة "'+b.dataset.delName+'" من قائمة VEXO SUB؟',okLabel:'حذف',danger:true});
    if(!c.ok)return;
    const res=await change({op:'deleteProduct',id:b.dataset.delProd},'تم حذف المنتج');
    if(res){uiState.editingProduct=null;uiState.editDraft=null;render()}
  });
  document.querySelectorAll('[data-approve-cost]').forEach(b=>b.onclick=()=>change({op:'updateProduct',id:b.dataset.approveCost,approveCost:true},'تم اعتماد سقف التكلفة الجديد'));
  document.querySelectorAll('[data-price]').forEach(b=>b.onclick=()=>change({op:'price',id:b.dataset.price,priceUsd:$('p'+b.dataset.price).value.trim()},'تم حفظ السعر'));
  document.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>change({op:'toggle',id:b.dataset.toggle},'تم تحديث حالة الظهور'));

  // الأسعار والمحاكي
  if($('policyForm'))$('policyForm').onsubmit=e=>{
    e.preventDefault();
    change({
      op:'updatePricingPolicy',
      newProductApproval:$('polNewApp').value==='1',
      priceDropMode:$('polDropMode').value,
      priceDropApproval:$('polDropApp').value
    },'تم حفظ سياسة المنتجات والتخفيضات');
  };
  if($('simCost'))$('simCost').oninput=e=>{uiState.simCost=e.target.value;updateSimReadout()};
  const readTiers=()=>Array.from(document.querySelectorAll('.tier-row')).map(row=>{
    const mr=row.querySelector('.t-max')?.value?.trim();
    return {maxCostCents:mr?(parseDecCents(mr)||null):null,mode:row.querySelector('.t-mode')?.value||'max_of_both',percent:Math.max(0,Math.round(Number(row.querySelector('.t-pct')?.value||0))),fixedProfitCents:parseDecCents(row.querySelector('.t-fix')?.value||0)||0,minProfitCents:parseDecCents(row.querySelector('.t-min')?.value||0)||0};
  });
  if($('addTierBtn'))$('addTierBtn').onclick=()=>{const cur=readTiers();cur.unshift({maxCostCents:100,mode:'max_of_both',percent:30,fixedProfitCents:30,minProfitCents:30});change({op:'updatePricingTiers',tiers:cur},'تمت إضافة الشريحة')};
  document.querySelectorAll('[data-del-tier]').forEach(b=>b.onclick=()=>{const cur=readTiers().filter((_,i)=>i!==Number(b.dataset.delTier));if(cur.length)change({op:'updatePricingTiers',tiers:cur},'تم حذف الشريحة')});
  if($('tiersForm'))$('tiersForm').onsubmit=e=>{e.preventDefault();change({op:'updatePricingTiers',tiers:readTiers(),roundStepCents:Number($('stRoundStep').value),autoApplyPriceDrops:$('stAutoDrop').value==='1'},'تم حفظ شرائح التسعير')};
  if($('recalcBtn'))$('recalcBtn').onclick=async()=>{try{const r=await api({op:'recalculatePrices'});await refresh(true);toast('تم تحديث '+(r.updated||0)+' منتج غير مقفل','ok')}catch(e){toast(e.message,'err')}};
  document.querySelectorAll('[data-publish]').forEach(b=>b.onclick=()=>change({op:'publish',id:b.dataset.publish,priceUsd:$('route'+b.dataset.publish).value.trim()},'تم نشر العرض'));
  if($('publishAllUnpriced'))$('publishAllUnpriced').onclick=()=>{
    const items=[];document.querySelectorAll('[data-publish]').forEach(b=>{if(b.textContent==='نشر'){const v=$('route'+b.dataset.publish)?.value?.trim();if(v)items.push({id:b.dataset.publish,priceUsd:v})}});
    if(items.length)change({op:'publishBatch',items},'تم نشر '+items.length+' عرض');
  };
  document.querySelectorAll('[data-expand-route]').forEach(b=>b.onclick=()=>{uiState.expandedRoute=uiState.expandedRoute===b.dataset.expandRoute?null:b.dataset.expandRoute;render()});

  // الطلبات
  document.querySelectorAll('[data-exp-order]').forEach(b=>b.onclick=()=>{uiState.expandedOrder=uiState.expandedOrder===b.dataset.expOrder?null:b.dataset.expOrder;render()});
  document.querySelectorAll('[data-order-note]').forEach(b=>b.onclick=()=>{const inp=b.closest('tr')?.querySelector('[data-order-note-inp]');change({op:'orderNote',id:b.dataset.orderNote,note:(inp?.value||'').trim()},'تم حفظ الملاحظة')});
  document.querySelectorAll('[data-open-receipt]').forEach(b=>b.onclick=()=>previewCmd('receipt:'+b.dataset.openReceipt));
  document.querySelectorAll('[data-ok],[data-no]').forEach(b=>b.onclick=async()=>{
    const isOk=Boolean(b.dataset.ok),id=b.dataset.ok||b.dataset.no,deb=Number(b.dataset.debited||0);
    const c=await confirmModal({
      title:isOk?'تسليم الطلب؟':(deb>0?'إلغاء الطلب واسترداد المبلغ؟':'إلغاء الطلب؟'),
      text:'طلب #'+id.slice(0,10)+(deb>0?(isOk?' — سيتم اعتباره مُسلّمًا وإرسال الكود للعميل.':' — سيتم استرداد '+fmtUsdt(deb)+' تلقائيًا إلى محفظة العميل.'):' — معاينة فقط.'),
      okLabel:isOk?'تسليم':(deb>0?'استرداد وإلغاء':'إلغاء'),danger:!isOk,
      inputLabel:isOk?'كود أو بيانات التسليم (اختياري)':'السبب (اختياري)',
      inputPlaceholder:isOk?'ألصق الكود هنا أو اتركه فارغًا':'سبب الإلغاء'
    });
    if(c.ok)change({op:'resolve',id,delivered:isOk,deliveryCode:isOk?c.input:'',note:isOk?'':c.input},isOk?'تم تسليم الطلب':(deb>0?'تم استرداد الطلب':'تم إلغاء الطلب'));
  });

  // المستخدمون
  document.querySelectorAll('[data-exp-user]').forEach(b=>b.onclick=()=>{uiState.expandedUser=uiState.expandedUser===b.dataset.expUser?null:b.dataset.expUser;render()});
  document.querySelectorAll('[data-cust-alert]').forEach(b=>b.onclick=()=>change({op:'customer',id:b.dataset.custAlert,notifications:b.dataset.alertNext==='1'},b.dataset.alertNext==='1'?'تم تفعيل التنبيهات':'تم كتم التنبيهات'));
  document.querySelectorAll('[data-cust-ban]').forEach(b=>b.onclick=async()=>{
    const isBan=b.dataset.banNext==='1';
    const c=await confirmModal({
      title:(isBan?'حظر ':'رفع الحظر عن ')+b.dataset.banLabel+'؟',
      text:isBan?'لن يتمكن المستخدم المحظور من الشراء أو استخدام المتجر.':'استعادة صلاحية الوصول للمتجر.',
      okLabel:isBan?'حظر':'رفع الحظر',danger:isBan,
      inputLabel:isBan?'السبب (اختياري)':'',inputPlaceholder:'مثال: إساءة استخدام'
    });
    if(c.ok)change({op:'customer',id:b.dataset.custBan,blocked:isBan,banReason:c.input},isBan?'تم حظر المستخدم':'تم رفع الحظر');
  });
  document.querySelectorAll('[data-bal-form]').forEach(f=>f.onsubmit=async e=>{
    e.preventDefault();
    const sub=e.submitter;
    const dir=sub?.value==='-'?'-':'+';
    const amt=f.querySelector('[name=amt]').value.trim();
    const reason=f.querySelector('[name=reason]').value.trim()||(dir==='-'?'خصم إداري':'إضافة إدارية');
    if(!amt)return;
    const notify=!!f.elements.notify?.checked;
    const buttons=f.querySelectorAll('button');
    if(f.dataset.busy)return;
    f.dataset.busy='1';
    buttons.forEach(b=>b.disabled=true);
    try{
      const label=dir==='-'?'خصم':'إضافة';
      const choice=await confirmModal({title:label+' رصيد؟',text:label+' '+amt+' USDT للحساب '+f.dataset.balForm+'؟ '+(notify?'سيُرسل إيصال خاص في تيليجرام.':'بدون إرسال إيصال.'),okLabel:label,danger:dir==='-'});
      if(!choice.ok)return;
      const result=await change({op:'adjustBalance',id:f.dataset.balForm,deltaUsd:dir+amt,note:reason,notify},dir==='-'?'تم خصم الرصيد':'تمت إضافة الرصيد');
      if(result&&notify){
        if(result.notification==='sent')toast('تم إرسال الإيصال الخاص','ok');
        else toast('تم تعديل الرصيد ولكن لم يتأكد وصول الإيصال. لا تكرر العملية.','warn');
      }
    }finally{delete f.dataset.busy;buttons.forEach(b=>b.disabled=false)}
  });
  document.querySelectorAll('[data-note-form]').forEach(f=>f.onsubmit=e=>{e.preventDefault();change({op:'customer',id:f.dataset.noteForm,note:f.querySelector('[name=note]').value.trim()},'تم حفظ الملاحظة')});
  document.querySelectorAll('[data-reset-payout]').forEach(b=>b.onclick=async()=>{
    const uid=b.dataset.resetPayout,m=b.dataset.payoutMethod;
    const c=await confirmModal({title:'إزالة وسيلة السحب المحفوظة؟',text:'إزالة '+m+' من حساب '+uid+'؟',okLabel:'إزالة',danger:true});
    if(c.ok)change({op:'clearCustomerPayout',id:uid,method:m},'تمت إزالة وسيلة السحب');
  });

  // أكواد الشحن
  if($('redeemForm'))$('redeemForm').onsubmit=async e=>{
    e.preventDefault();
    const res=await change({op:'createRedeemCode',code:$('rcCode').value.trim(),amountUsd:$('rcUsd').value.trim(),maxUses:Number($('rcUses').value),count:Number($('rcCount').value),expiresDays:Number($('rcDays').value),note:$('rcNote').value.trim()},'تم إنشاء الكود');
    if(res){
      if(res.created?.length===1)copyText(res.created[0].code,'تم الإنشاء والنسخ: '+res.created[0].code);
      if($('rcCode'))$('rcCode').value='';
      if($('rcNote'))$('rcNote').value='';
    }
  };
  document.querySelectorAll('[data-copy-rc]').forEach(b=>b.onclick=()=>copyText(b.dataset.copyRc,'تم نسخ '+b.dataset.copyRc));
  document.querySelectorAll('[data-toggle-rc]').forEach(b=>b.onclick=()=>change({op:'toggleRedeemCode',id:b.dataset.toggleRc,active:b.dataset.rcNext==='1'},'تم تحديث حالة الكود'));
  document.querySelectorAll('[data-exp-rc]').forEach(b=>b.onclick=()=>{uiState.expandedRedeem=uiState.expandedRedeem===b.dataset.expRc?null:b.dataset.expRc;render()});
  document.querySelectorAll('[data-del-rc]').forEach(b=>b.onclick=async()=>{
    const c=await confirmModal({title:'حذف كود الشحن؟',text:'حذف '+b.dataset.delCode+' نهائيًا؟',okLabel:'حذف',danger:true});
    if(c.ok)change({op:'deleteRedeemCode',id:b.dataset.delRc},'تم حذف الكود');
  });

  // الإعلانات والبث
  if($('bcTemplate'))$('bcTemplate').onchange=async e=>{
    const key=e.target.value;
    if(!key){uiState.bcTemplate='';return}
    if(!uiState.bcTemplate&&(uiState.bcTitle||uiState.bcBody)){
      const replace=await confirmModal({title:'استبدال المسودة الحالية؟',text:'سيستبدل القالب المختار النص والزر الحاليين.',okLabel:'استبدال'});
      if(!replace.ok){$('bcTemplate').value='';return}
    }
    loadAnnouncement(key);render();
  };
  if($('bcTarget'))$('bcTarget').onchange=e=>{uiState.bcTarget=e.target.value;render()};
  if($('bcLang'))$('bcLang').onchange=e=>{uiState.bcLang=e.target.value;if(uiState.bcTemplate)loadAnnouncement(uiState.bcTemplate);render()};
  if($('bcIcon'))$('bcIcon').onchange=e=>{uiState.bcTemplate='';$('bcTemplate').value='';uiState.bcIcon=e.target.value};
  if($('bcTitle'))$('bcTitle').oninput=e=>{uiState.bcTemplate='';$('bcTemplate').value='';uiState.bcTitle=e.target.value};
  if($('bcBody'))$('bcBody').oninput=e=>{uiState.bcTemplate='';$('bcTemplate').value='';uiState.bcBody=e.target.value};
  if($('bcCtaType'))$('bcCtaType').onchange=e=>{uiState.bcTemplate='';$('bcTemplate').value='';uiState.bcCtaType=e.target.value;render()};
  if($('bcCtaLabel'))$('bcCtaLabel').oninput=e=>{uiState.bcTemplate='';$('bcTemplate').value='';uiState.bcCtaLabel=e.target.value};
  if($('bcCtaItem'))$('bcCtaItem').onchange=e=>{uiState.bcCtaItem=e.target.value};
  if($('bcPreviewBtn'))$('bcPreviewBtn').onclick=()=>render();
  if($('bcForm'))$('bcForm').onsubmit=async e=>{
    e.preventDefault();
    const isDm=uiState.bcTarget==='dm';
    if(uiState.bcTarget!=='preview'&&templateFields.some(field=>uiState.bcBody.includes(field))){
      toast('يرجى تعبئة التفاصيل بين الأقواس قبل الإرسال.','warn');return;
    }
    if(!isDm&&uiState.bcTarget!=='preview'){
      const target=$('bcTarget').selectedOptions[0].textContent;
      const answer=await confirmModal({title:'إرسال الإعلان؟',text:'إرسال “'+uiState.bcTitle+'” إلى '+target+'؟',okLabel:'إرسال'});
      if(!answer.ok)return;
    }
    if(isDm){
      const reach=d.customers.filter(c=>!c.isPreview&&!c.blocked&&!c.blockedBot&&c.notifications!==false&&c.id==='tg:'+c.telegramChatId).length;
      const c=await confirmModal({title:'جدولة بث خاص؟',text:'إرسال هذه الرسالة إلى '+reach+' مستخدم مشترك عبر طابور الحماية؟',okLabel:'بدء الإرسال',danger:true});
      if(!c.ok)return;
    }
    const sub=e.submitter||$('bcForm')?.querySelector('[type="submit"]');
    if(sub)sub.disabled=true;
    try{
      const r=await api({op:'sendBroadcast',target:uiState.bcTarget,lang:uiState.bcLang,iconKey:uiState.bcIcon,title:uiState.bcTitle,body:uiState.bcBody,ctaType:uiState.bcCtaType,ctaLabel:uiState.bcCtaLabel,ctaItem:uiState.bcCtaItem||$('bcCtaItem')?.value||'',confirmDm:isDm});
      await refresh(true);
      toast(r.error||(r.sentTo==='preview_only'?'معاينة فقط. لم تُرسل أي رسالة.':'تم الإرسال إلى '+r.sentTo+' ('+(r.sentCount??0)+(r.queued?' بالطابور':' مرسلة')+')'),r.error?'err':'ok');
    }catch(err){toast(err.message,'err')}
    finally{if(sub)sub.disabled=false}
  };
  document.querySelectorAll('[data-sample]').forEach(b=>b.onclick=async()=>{
    try{const r=await api({op:'testAlert',kind:b.dataset.sample,target:'admin'});await refresh(true);toast(r.error||('تم إرسال العينة إلى '+r.sentTo),r.error?'err':'ok')}catch(e){toast(e.message,'err')}
  });
  if($('watcherForm'))$('watcherForm').onsubmit=e=>{
    e.preventDefault();
    change({
      op:'updateWatcher',
      pollIntervalMs:Number($('wPoll').value),
      announceCooldownMs:Math.max(0,Math.round(Number($('wAnnCd').value||0)*1000)),
      productCooldownMs:Math.max(0,Math.round(Number($('wProdCd').value||0)*1000)),
      stockAnnounceCooldownMs:Math.max(0,Math.round(Number($('wStockAnnCd').value||0)*1000)),
      stockProductCooldownMs:Math.max(0,Math.round(Number($('wStockProdCd').value||0)*1000)),
      maxStockPostsPerHour:Number($('wMaxStockHr').value),
      bigRestockMinQty:Number($('wBigQty').value),
      bigRestockMinPct:Number($('wBigPct').value),
      restockFromZeroMinQty:Number($('wZeroQty').value),
      soldOutMinPrevStock:Number($('wSoldMin').value),
      channelMinDropPct:Number($('wChDropPct').value),
      announceMode:$('wMode').value,
      minDropPct:Number($('wDropPct').value),
      adminAlertsEnabled:$('wAdmin').value==='1',
      stockChannelBroadcastEnabled:$('wStockCh').value==='1',
      updatesChatEnabled:$('wUpdatesCh').value==='1',
      channelBroadcastEnabled:$('wChannel').value==='1',
      dmBroadcastEnabled:$('wDm').value==='1',
      hideOutOfStockOnShop:$('wHideOos').value==='1',
      stockEvents:{new_product:$('seNew').checked,restock:$('seRestock').checked,sold_out:$('seSold').checked,price_drop:$('seDrop').checked},
      updatesEvents:{sold_out:$('ueSold').checked,price_drop:$('ueDrop').checked},
      channelEvents:{new_product:$('ceNew').checked,price_drop:$('ceDrop').checked}
    },'تم حفظ قواعد القنوات');
  };

  // المصادر
  if($('refreshAllBtn'))$('refreshAllBtn').onclick=async()=>{try{const r=await api({op:'refreshSupplier',supplier:'all'});await refresh(true);toast(r.note||'تمت المزامنة','ok')}catch(e){toast(e.message,'err')}};
  document.querySelectorAll('[data-sync]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const r=await api({op:'refreshSupplier',supplier:b.dataset.sync});await refresh(true);toast(r.note||'تمت المزامنة','ok')}catch(e){toast(e.message,'err')}finally{b.disabled=false}});
  document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>change({op:'hmk',id:Number(b.dataset.add),priceUsd:$('h'+b.dataset.add).value.trim()},'تم حفظ سعر HMK'));
  document.querySelectorAll('[data-add-assm]').forEach(b=>b.onclick=()=>change({op:'assm',id:Number(b.dataset.addAssm),priceUsd:$('a'+b.dataset.addAssm).value.trim()},'تم حفظ سعر ASSM'));
  document.querySelectorAll('[data-add-ds]').forEach(b=>b.onclick=()=>change({op:'ds',id:Number(b.dataset.addDs),priceUsd:$('d'+b.dataset.addDs).value.trim()},'تم حفظ سعر DigitSpot'));
  document.querySelectorAll('[data-add-tvr]').forEach(b=>b.onclick=()=>change({op:'tvr',id:Number(b.dataset.addTvr),priceUsd:$('t'+b.dataset.addTvr).value.trim()},'تم حفظ سعر Toolverio'));
  document.querySelectorAll('[data-add-tiger]').forEach(b=>b.onclick=()=>change({op:'tiger',id:b.dataset.addTiger,priceUsd:$('g'+b.dataset.addTiger).value.trim()},'تم حفظ سعر Tiger'));
  document.querySelectorAll('[data-add-bunny]').forEach(b=>b.onclick=()=>change({op:'bunny',id:Number(b.dataset.addBunny),priceUsd:$('y'+b.dataset.addBunny).value.trim()},'تم حفظ سعر Bunny'));
  document.querySelectorAll('[data-quote]').forEach(b=>b.onclick=async()=>{const id=Number(b.dataset.quote);b.disabled=true;try{const q=await api({op:'quote',id});$('q_'+id).textContent=Object.entries(q).map(([k,v])=>k+' '+v).join(' · ')||'—'}catch(e){toast(e.message,'err')}finally{b.disabled=false}});
  const bindLookup=(fid,oid,fn)=>{const f=$(fid),o=$(oid);if(!f)return;f.onsubmit=async e=>{e.preventDefault();o.textContent='جارٍ الفحص…';try{o.textContent=await fn()}catch{o.textContent='فشل الفحص'}}};
  bindLookup('lookupHmk','hmkOut',async()=>{const r=await api({op:'lookupHmk',kind:$('hmkKind').value,ref:$('hmkRef').value.trim()});return r.error||[r.id,r.state,r.total&&'$'+r.total].filter(Boolean).join(' · ')});
  bindLookup('lookupAssm','assmOut',async()=>{const r=await api({op:'lookupAssm',id:$('assmRef').value.trim()});return r.error||['#'+r.id,r.state,r.price&&'$'+r.price].filter(Boolean).join(' · ')});
  bindLookup('lookupDs','dsOut',async()=>{const r=await api({op:'lookupDs',ref:$('dsRef').value.trim()});return r.error||[r.id,r.state,r.totalPaid&&'$'+r.totalPaid].filter(Boolean).join(' · ')});
  bindLookup('lookupTvr','tvrOut',async()=>{const r=await api({op:'lookupTvr',code:$('tvrRef').value.trim()});return r.error||[r.code,r.state,r.total&&'$'+r.total].filter(Boolean).join(' · ')});
  bindLookup('lookupTiger','tigerOut',async()=>{const r=await api({op:'lookupTiger',id:$('tigerRef').value.trim()});return r.error||[r.id,r.state,r.total&&'$'+r.total].filter(Boolean).join(' · ')});

  // المدفوعات
  if($('checkBinanceBtn'))$('checkBinanceBtn').onclick=async()=>{try{const r=await api({op:'binanceHealth'});await refresh(true);toast('Binance: '+r.status,r.readOnlyVerified?'ok':'warn')}catch(e){toast(e.message,'err')}};
  if($('toggleTopupsBtn'))$('toggleTopupsBtn').onclick=()=>change({op:'toggleBinanceTopups'},'تم تحديث حالة Binance');
  if($('checkBybitBtn'))$('checkBybitBtn').onclick=async()=>{try{const r=await api({op:'bybitHealth'});await refresh(true);toast('Bybit: '+r.status,r.readOnlyVerified?'ok':'warn')}catch(e){toast(e.message,'err')}};
  if($('toggleBybitBtn'))$('toggleBybitBtn').onclick=()=>change({op:'toggleBybitTopups'},'تم تحديث حالة Bybit');
  if($('toggleInvoiceStrictBtn'))$('toggleInvoiceStrictBtn').onclick=()=>change({op:'toggleInvoiceStrict'},'تم تحديث مطابقة الفواتير');
  document.querySelectorAll('[data-bd-ok]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.bdOk;
    const c=await confirmModal({title:'اعتماد طلب BaridiMob '+id+'؟',text:'أدخل مبلغ USDT الصحيح لإضافته لمحفظة العميل.',okLabel:'اعتماد وإضافة',danger:false,inputLabel:'مبلغ USDT (مثال: 10.00)',inputPlaceholder:'10.00'});
    if(c.ok&&c.input.trim())change({op:'resolveBaridi',id,approve:true,amountUsd:c.input.trim()},'تمت إضافة رصيد BaridiMob');
  });
  document.querySelectorAll('[data-bd-no]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.bdNo;
    const c=await confirmModal({title:'رفض طلب BaridiMob '+id+'؟',text:'رفض الطلب بدون إضافة أي رصيد.',okLabel:'رفض',danger:true,inputLabel:'السبب (اختياري)',inputPlaceholder:'إيصال غير مطابق'});
    if(c.ok)change({op:'resolveBaridi',id,approve:false,note:c.input},'تم رفض طلب BaridiMob');
  });
  if($('toggleWithdrawalsBtn'))$('toggleWithdrawalsBtn').onclick=()=>change({op:'toggleWithdrawals'},'تم تحديث حالة السحوبات');
  if($('wdMinForm'))$('wdMinForm').onsubmit=e=>{e.preventDefault();change({op:'updateWithdrawSettings',minWithdrawUsd:$('wdMinUsd').value.trim()},'تم تحديث الحد الأدنى للسحب')};
  document.querySelectorAll('[data-copy-dest]').forEach(b=>b.onclick=()=>copyText(b.dataset.copyDest,'تم نسخ الوجهة'));
  document.querySelectorAll('[data-wd-pay]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.wdPay,amt=b.dataset.wdAmt;
    const c=await confirmModal({title:'تأكيد دفع '+id+'؟',text:'تأكيد إرسال '+amt+' يدويًا إلى الوجهة المطلوبة.',okLabel:'تم الدفع',danger:false,inputLabel:'TxID / المرجع (اختياري)',inputPlaceholder:'رقم التحويل أو hash'});
    if(c.ok)change({op:'resolveWithdrawal',id,approve:true,txRef:c.input},'تم تأكيد الدفع');
  });
  document.querySelectorAll('[data-wd-reject]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.wdReject,amt=b.dataset.wdAmt;
    const c=await confirmModal({title:'رفض واسترداد '+id+'؟',text:'سيتم استرداد '+amt+' فورًا لمحفظة العميل.',okLabel:'رفض واسترداد',danger:true,inputLabel:'السبب (اختياري)',inputPlaceholder:'مثال: عنوان غير صحيح'});
    if(c.ok)change({op:'resolveWithdrawal',id,approve:false,note:c.input},'تم رفض السحب واسترداد المبلغ');
  });
  if($('toggleForceJoinBtn'))$('toggleForceJoinBtn').onclick=()=>change({op:'toggleForceJoin'},'تم تحديث بوابة الاشتراك الإجباري');
  if($('togglePublicModeBtn'))$('togglePublicModeBtn').onclick=()=>change({op:'togglePublicMode'},'تم تحديث وضع الوصول العام');
  if($('saveCheckoutModeBtn'))$('saveCheckoutModeBtn').onclick=()=>change({op:'setCheckoutMode',mode:$('checkoutModeSel').value},'تم تحديث وضع الشراء');
  if($('binanceCheckForm'))$('binanceCheckForm').onsubmit=async e=>{e.preventDefault();$('bcOut').textContent='جارٍ التحقق…';try{const r=await api({op:'binanceVerify',method:$('bcMethod').value,ref:$('bcRef').value.trim()});$('bcOut').textContent=r.error||(r.ok?'مؤكد · '+fmtUsdt(r.amountCents)+' · '+r.network+(r.claimed?' · مستخدم سابقًا':''):'غير موجود ('+(r.reason||'none')+')')}catch(err){$('bcOut').textContent=err.message}};
  if($('loadBinanceFeedBtn'))$('loadBinanceFeedBtn').onclick=async()=>{
    const box=$('binanceFeed');box.textContent='جارٍ التحميل…';
    try{
      const r=await api({op:'binanceRecent'});if(r.error){box.textContent=r.error;return}
      const rows=[
        ...(r.pay||[]).map(p=>'<div>Pay <span class="mono">'+esc(p.orderId||p.transactionId)+'</span> · <b class="ltr">'+esc(fmtUsdt(p.amountCents,false))+'</b>'+(p.claimed?' · مستخدم':'')+'</div>'),
        ...(r.chain||[]).map(c=>'<div>'+esc(c.network)+' <span class="mono">'+esc(c.txId.slice(0,18))+'…</span> · <b class="ltr">'+esc(fmtUsdt(c.amountCents,false))+'</b>'+(c.claimed?' · مستخدم':'')+'</div>'),
        ...(r.bybit||[]).map(y=>'<div>Bybit <span class="mono">'+esc(y.txId||y.id)+'</span> · <b class="ltr">'+esc(fmtUsdt(y.amountCents,false))+'</b>'+(y.claimed?' · مستخدم':'')+'</div>')
      ];
      box.innerHTML=rows.join('')||'لا توجد إيداعات حديثة.';
    }catch(err){box.textContent=err.message}
  };

  // الرموز والإعدادات
  document.querySelectorAll('[data-reset-emoji]').forEach(b=>b.onclick=()=>change({op:'resetEmoji',id:b.dataset.resetEmoji},'تمت استعادة الرمز الافتراضي'));
  document.querySelectorAll('[data-pick-emoji]').forEach(b=>b.onclick=()=>{if($('icon')){$('icon').value=b.dataset.pickEmoji;$('icon').focus()}});
  if($('role'))$('role').onchange=e=>{uiState.emojiRole=e.target.value};
  if($('assignBtn'))$('assignBtn').onclick=()=>change({op:'emoji',id:$('role').value,value:$('icon').value.trim()},'تم تعيين الرمز');
  if($('settingsForm'))$('settingsForm').onsubmit=e=>{e.preventDefault();change({op:'settings',defaultLang:$('stLang').value,defaultMarginPct:Number($('stMargin').value),minProfitUsd:$('stMinProfit').value.trim(),supportHandle:$('stSupport').value.trim(),maintenanceNote:$('stMaint').value.trim()},'تم حفظ الإعدادات')};
  if($('exportBackupBtn'))$('exportBackupBtn').onclick=async()=>{try{const b=await api({op:'exportBackup'});downloadFile('vexo-sub-backup-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(b,null,2),'application/json');toast('تم تحميل النسخة الاحتياطية','ok')}catch(e){toast(e.message,'err')}};
  if($('exportCsvBtn'))$('exportCsvBtn').onclick=async()=>{try{const r=await api({op:'exportCsv',paidOnly:!uiState.includePreviews});downloadFile(r.filename||'vexo-sub-orders.csv',r.csv,'text/csv;charset=utf-8');toast('تم تصدير CSV','ok')}catch(e){toast(e.message,'err')}};
}

async function refresh(silent=false){
  if(refreshBusy)return;
  refreshBusy=true;
  try{
    data=await api({op:'summary'});
    lastRefreshAt=Date.now();
    render();
  }catch(err){
    if(!silent)toast(err.message,'err');
  }finally{refreshBusy=false}
}

$('openPreviewBtn').onclick=()=>togglePreview();
$('closePreviewBtn').onclick=()=>togglePreview(false);
$('demoBtn').onclick=()=>chat('demo');
$('pauseBtn').onclick=()=>change({op:'pause'},data?.paused?'تم استئناف المتجر':'تم إيقاف المتجر');
$('pvStart').onclick=()=>chat('home');
$('pvShop').onclick=()=>chat('shop');
document.querySelectorAll('[data-chat]').forEach(b=>b.onclick=()=>chat(b.dataset.chat));
$('cmdBtn').onclick=openCmdPalette;
$('cmdClose').onclick=()=>$('cmdDlg').close();
$('cmdSearch').oninput=e=>renderCmdList(e.target.value);
window.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openCmdPalette()}
  else if(e.key==='Escape'&&isPreviewOpen()&&!$('confirmDlg').open&&!$('cmdDlg').open)togglePreview(false);
});

refresh(false);
setInterval(()=>{
  if(!$('sessionWarning').hidden||document.hidden||hoveringChart||$('confirmDlg').open||$('cmdDlg').open)return;
  if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;
  if(uiState.editingProduct||uiState.showCreate||uiState.expandedUser||uiState.expandedOrder||uiState.expandedRoute||uiState.expandedRedeem)return;
  if(tab==='Overview'||tab==='Orders'||tab==='Sources')refresh(true);
},12000);
</script>
</body>
</html>`;

module.exports={html};
