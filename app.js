import * as S from './store.js?v=60';
import * as XL from './excel.js?v=60';
import './menu.js?v=60';
import { dateField, today, inPeriod, isDay, periodName } from './dates.js?v=60';
import { thumb, loadPhotos } from './photos.js?v=60';
import { okPhoto, pickPhoto, cropPhoto } from './avatar.js?v=60';
import * as RV from './reviews.js?v=60';
import * as WA from './whatsapp.js?v=60';
import * as RT from './returns.js?v=60';

const $ = s => document.querySelector(s);
const view = $('#view'), modal = $('#modal'), mbody = $('#modal-body');
const drawer = $('#drawer'), dbody = $('#drawer-body'), scrim = $('#scrim');

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const egp = n => `<span><span class="num">${Number(n||0).toLocaleString('en-US')}</span> ج</span>`;
const date = iso => iso ? new Date(iso).toLocaleDateString('ar-EG-u-nu-latn',{day:'numeric',month:'short'}) : '—';
const time = iso => new Date(iso).toLocaleString('ar-EG-u-nu-latn',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const days = iso => Math.floor((Date.now() - new Date(iso)) / 864e5);
const fullDate = iso => new Date(iso).toLocaleDateString('ar-EG-u-nu-latn',{day:'numeric',month:'short',year:'numeric'});
const hm = iso => new Date(iso).toLocaleTimeString('ar-EG-u-nu-latn',{hour:'numeric',minute:'2-digit'});
const daysBack = iso => Math.round((new Date().setHours(0,0,0,0) - new Date(iso).setHours(0,0,0,0)) / 864e5);   // calendar days, so last night is yesterday
const ago = iso => { const d = daysBack(iso); return d <= 0 ? `النهارده ${hm(iso)}` : d === 1 ? `امبارح ${hm(iso)}` : d === 2 ? 'من يومين' : `من ${d} ${d < 11 ? 'أيام' : 'يوم'}`; };
// calendar day, not elapsed hours: last night's order is yesterday's
const dayTxt = iso => { const d = new Date(iso), n = new Date(), back = Math.round((new Date(n).setHours(0,0,0,0) - new Date(d).setHours(0,0,0,0)) / 864e5);
  return back === 0 ? 'النهارده' : back === 1 ? 'امبارح' : d.getFullYear() === n.getFullYear() ? date(iso) : fullDate(iso); };
// days an order may sit in one status before it counts as stuck. Postponed and Vrobo wait on the customer, so they never do
const STUCK = { new:1, editing:1, confirmed:2, awb:2, packing:2, failed:2, ready_pickup:3, handed_to_bosta:4, in_transit:4 };
const since = o => days(o.events?.at(-1)?.at || o.createdAt);
const isLate = o => !S.isTest(o) && !!STUCK[o.status] && since(o) >= STUCK[o.status];
const lateTxt = o => { const d = since(o); return `واقف من ${d === 1 ? 'يوم' : d === 2 ? 'يومين' : `${d} ${d < 11 ? 'أيام' : 'يوم'}`}`; };
const latePill = o => isLate(o) ? `<span class="pill low late"><i class="dot"></i>${lateTxt(o)}</span>` : '';
const initial = n => esc((n||'؟').trim()[0]);
const pill = st => `<span class="pill ${st}"><i class="dot"></i>${S.STATUS[st]}</span>`;
const lineTxt = o => o.lines.map(l => `${esc(S.item(l.sku).name)}${l.qty>1?` ×${l.qty}`:''}`).join(' · ');
// orders list: first product on one line, the rest as a number (all of it is in the tooltip and the order)
const prodTxt = o => { const [l, ...rest] = o.lines; return l ? `<span class="pl en" dir="ltr"><span class="p1">${esc(S.item(l.sku).name)}</span>${l.qty > 1 ? `<span>×${l.qty}</span>` : ''}</span>${rest.length ? `<span class="sub-t">+${rest.length} كمان</span>` : ''}` : ''; };
const payTxt = (o, waiting = '') => o.payment !== 'cod' ? 'xpay · مدفوع' : o.paid ? 'عند الاستلام · اتحصّل' : `عند الاستلام${o.swap ? ` · تبديل، هيتحصّل ${S.codOf(o)} ج` : o.deposit ? ` · ديبوزت ${o.deposit} ج` : waiting}`;
const isOpen = o => !['delivered','cancelled','returned'].includes(o.status);
const HIDDEN_SKU = ['PK-BOTTLE','PK-LABEL'];   // come with the product from the factory, never tracked
const lowItems = () => S.data().items.filter(i => i.kind !== 'bundle' && !S.isOff(i) && !HIDDEN_SKU.includes(i.sku) && i.stock <= i.min);
const toast = (msg, o = {}) => { const t = $('#toast');
  t.className = 'toast' + (o.err ? ' err' : '') + (o.action ? ' act' : '');
  t.innerHTML = `<span>${esc(msg)}</span>${o.action ? `<button>${esc(o.action[0])}</button>` : ''}`;
  if (o.action) t.querySelector('button').onclick = () => { t.classList.remove('on'); o.action[1](); };
  requestAnimationFrame(() => t.classList.add('on')); clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), o.err ? 6000 : o.action ? 7000 : 2200); };
const fail = m => toast(m, { err: true });
// our own confirm (the browser's looks foreign, esp. on phones)
function ask(msg, { ok = 'تمام', danger = false } = {}) {
  return new Promise(res => {
    let d = document.getElementById('ask');
    if (!d) { d = document.createElement('dialog'); d.id = 'ask'; document.body.append(d); }
    d.innerHTML = `<form method="dialog"><p>${esc(msg)}</p><div class="m-foot"><button value="1" class="primary ${danger ? 'danger' : ''}">${esc(ok)}</button><button value="" class="ghost">رجوع</button></div></form>`;
    d.onclose = () => res(d.returnValue === '1'); d.returnValue = ''; d.showModal();
  });
}

const I = {
  today:'<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  orders:'<path d="M5 7h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Z"/><path d="M9 7V5.5a3 3 0 0 1 6 0V7"/>',
  archive:'<path d="M4 5h16v4H4zM5.5 9v10h13V9M10 13h4"/>',
  shipping:'<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/>',
  inventory:'<path d="M4 8l8-4 8 4-8 4-8-4Z"/><path d="M4 8v8l8 4 8-4V8M12 12v8"/>',
  team:'<circle cx="12" cy="8" r="3.4"/><path d="M5 20c1-3.6 3.8-5.4 7-5.4s6 1.8 7 5.4"/>',
  audit:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>',
  discounts:'<path d="M20 12.5 12.5 20a1.5 1.5 0 0 1-2.1 0L4 13.6V4h9.6l6.4 6.4a1.5 1.5 0 0 1 0 2.1z"/><circle cx="8.5" cy="8.5" r="1.2"/>',
  checklist:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  customers:'<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M16 5.5a3 3 0 0 1 0 5.6M17.5 14.8c1.5.6 2.6 2 3 4.2"/>',
  support:'<path d="M4 5h16v11H9l-5 4V5Z"/>',
  reviews:'<path d="m12 4.2 2.35 4.9 5.4.75-3.93 3.75.96 5.35L12 16.35l-4.78 2.6.96-5.35L4.25 9.85l5.4-.75Z"/>',
  finance:'<path d="M12 3v18M16.5 7.5c-.6-1.4-2.4-2.3-4.5-2.3-2.6 0-4.5 1.3-4.5 3.3 0 4.4 9.5 2.2 9.5 6.8 0 2-2.1 3.4-5 3.4-2.3 0-4.3-1-5-2.7"/>',
  reports:'<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  print:'<path d="M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z"/>', up:'<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', x:'<path d="M6 6l12 12M18 6 6 18"/>', search:'<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
  wa:'<path d="M4 20l1.3-4A8 8 0 1 1 8 19.1L4 20Z"/>', box:'<path d="M4 8l8-4 8 4v8l-8 4-8-4V8Z"/>', check:'<path d="M5 12.5 10 17l9-10"/>',
  trash:'<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>', down:'<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
};
const icon = k => `<svg class="i" viewBox="0 0 24 24">${I[k]}</svg>`;
const empty = (title, sub = '', ic = 'box') => `<div class="empty">${icon(ic)}<b>${title}</b>${sub}</div>`;

// ---------- nav ----------
const NAV = [
  ['تشغيل', [['today','النهارده'],['orders','الطلبات'],['archive','الأرشيف'],['shipping','الشحن'],['discounts','الخصومات'],['inventory','المخزون']]],
  ['العملاء', [['customers','العملاء'],['support','خدمة العملاء'],['reviews','التقييمات']]],
  ['المالية', [['finance','المالية'],['reports','التقارير']]],
  ['الإدارة', [['team','الفريق'],['audit','السجل']]],
];
const TITLES = { today:'النهارده', orders:'الطلبات', archive:'الأرشيف', shipping:'الشحن', discounts:'الخصومات', inventory:'المخزون', customers:'العملاء', support:'خدمة العملاء', reviews:'التقييمات', team:'الفريق', audit:'السجل', me:'حسابي', finance:'المالية', reports:'التقارير' };

const PRIMARY = ['today','orders','shipping','inventory'];
document.addEventListener('click', () => $('#nav')?.classList.remove('open'));
function renderNav(v) {
  const newCount = S.data().orders.filter(o => o.status === 'new').length;
  const waitN = canSee('support') && talks() ? WA.chats().length : 0, counts = { orders: newCount, support: waitN, reviews: canSee('reviews') ? RV.waiting() : 0 };
  $('#nav').innerHTML = NAV.map(([g, items]) => [g, items.filter(([k]) => canSee(k))]).filter(([, items]) => items.length).map(([g, items]) => `<div class="nav-group">${g}</div>` + items.map(([k, t, soon]) =>
    `<a data-view="${k}" data-label="${t}" class="${k===v?'on':''} ${soon?'soon':''} ${PRIMARY.includes(k)?'':'extra'}">${icon(k)}<span>${t}</span>${counts[k]?`<span class="count">${counts[k]}</span>`:''}</a>`).join('')).join('');
  // phone: everything past the four main pages opens in one sheet above the bar
  $('#nav').insertAdjacentHTML('beforeend', `<div class="nav-more">${[...$('#nav').querySelectorAll('a.extra')].map(a => a.outerHTML.replace(/\bextra\b/, '')).join('')}</div>`);
  const extraOn = [...$('#nav').querySelectorAll('a.extra')].some(a => a.classList.contains('on'));
  $('#nav').insertAdjacentHTML('beforeend', `<a class="more ${extraOn?'on':''}" data-label="المزيد"><svg class="i" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg><span>المزيد</span>${waitN + counts.reviews ? `<span class="count">${waitN + counts.reviews}</span>` : ''}</a>`);
  $('#nav').classList.remove('open');
  $('#nav .more').onclick = e => { e.stopPropagation(); $('#nav').classList.toggle('open'); };
  $('#nav').querySelectorAll('a:not(.soon):not(.more)').forEach(a => a.onclick = () => location.hash = a.dataset.view);
}

// ---------- shared blocks ----------
const rtUi = () => ({ esc, egp, date, ago, icon, empty, openModal, modal, closeModal, ask, fail, toast, mine, openOrder: no => S.data().orders.some(x => x.no === no) ? openDrawer(no) : fail(`${no} مش موجود`) });   // for returns.js
const waUi = () => ({ esc, ago, time, initial, mbody, modal, closeModal, fail, toast, ask, redraw: redrawReviews, openOrder: no => openDrawer(no) });   // for whatsapp.js
const talks = () => isManager() || ['confirm', 'support'].includes(S.auth().member?.role);   // who answers customers
const picked = new Set();
let TEAM = [];
const loadTeam = () => S.cloud && !TEAM.length && S.teamList().then(t => { TEAM = t.filter(m => m.active); }).catch(() => {});
const meName = () => S.auth().member?.name || '';
// a team member's circle: their photo, or the first letter
const face = (email, name, cls = '') => { const p = S.photoOf(email); return `<span class="av ${cls}" title="${esc(name || '')}">${okPhoto(p) ? `<img src="${p}" alt="">` : initial(name)}</span>`; };
const mailOf = name => name && name === meName() ? S.myEmail() : TEAM.find(m => m.name === name)?.email || '';
const nameOf = email => TEAM.find(m => m.email.toLowerCase() === String(email).toLowerCase())?.name || (String(email).toLowerCase() === S.myEmail() ? meName() : '');
const isMine = o => !!meName() && o.assignee === meName();
function paintMe() {
  const m = S.auth().member, name = m?.name || 'فريق Velvina';
  const el = document.querySelector('.me'); el.innerHTML = `${face(S.myEmail(), name)}<div><b>${esc(name)}</b><small>${m ? ROLE[m.role] || m.role : 'نسخة تجريبية · على الجهاز ده'}</small></div>`;
  el.onclick = e => { e.preventDefault(); location.hash = 'me'; };
  if (!S.cloud && !$('#demo-role')) {   // preview only: see the app as each role
    el.insertAdjacentHTML('beforebegin', `<select id="demo-role" class="small" aria-label="جرّب بدور">${[['', 'جرّب: الأدمن'], ...Object.entries(ROLE).filter(([k]) => k !== 'admin')].map(([k, v]) => `<option value="${k}" ${m?.role === k ? 'selected' : ''}>${k ? `جرّب: ${v}` : v}</option>`).join('')}</select>`);
    $('#demo-role').onchange = e => S.demoRole(e.target.value);
  }
}
function printPacking(list) {
  let fr = document.getElementById('printf'); if (fr) fr.remove();
  fr = document.createElement('iframe'); fr.id = 'printf'; fr.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
  document.body.append(fr); const w = fr.contentWindow;
  w.document.open(); w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>Packing list</title><style>
    body{font:13px/1.5 system-ui,sans-serif;color:#3D3640;margin:0;background:#fff}
    .p{page-break-after:always;padding:24px 28px;border-bottom:1px dashed #D15B73}.p:last-child{page-break-after:auto}
    h2{margin:0 0 2px;font-size:20px}small{color:#776F7B}table{width:100%;border-collapse:collapse;margin:12px 0}
    td{padding:6px 0;border-bottom:1px solid #E6E2E5}td:last-child{text-align:left;font-weight:600}.box{display:inline-block;width:14px;height:14px;border:1.5px solid #3D3640;margin-inline-end:8px;vertical-align:-2px}
    @media print{body{background:none}}</style></head><body>${list.map(o => `<div class="p">
    <h2 dir="ltr" style="text-align:right">${esc(o.no)}</h2><small>${esc(o.name)} · <span dir="ltr">${esc(o.phone)}</span> · ${o.delivery==='pickup'?'استلام من عندنا':esc(o.gov)}${o.tracking?` · <span dir="ltr">${esc(o.tracking)}</span>`:''}</small>
    <table>${o.lines.map(l => `<tr><td><span class="box"></span><span dir="ltr">${esc(S.item(l.sku).name)}</span></td><td dir="ltr">×${l.qty}</td></tr>`).join('')}
    <tr><td><span class="box"></span>كارت شكر + شنطة</td><td></td></tr></table>
    ${o.notes?`<div>ملاحظات: ${esc(o.notes)}</div>`:''}<div>${o.payment==='cod'&&!o.paid&&S.codOf(o)?`تحصيل ${S.codOf(o)} ج${o.swap?` (تبديل لأوردر ${esc(o.swap.of)})`:o.deposit?` (ديبوزت ${o.deposit} ج اتدفع)`:''}`:'مدفوع'}</div></div>`).join('')}</body></html>`);
  w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 300);
}
// what export and print work on: the current tab and filters only; ticks narrow it down, ticks left in another tab don't count
const orderSelection = () => { const rows = orderRows().rows, t = rows.filter(o => picked.has(o.no)); return t.length ? t : rows; };
const tabName = () => { const t = orderRows().tabs.find(t => t[0] === ordersFilter)?.[1] || ''; return !inArchive() ? t : ordersFilter === 'a-all' ? 'الأرشيف' : `أرشيف ${t}`; };
function printOrders(list) {
  document.getElementById('printf')?.remove();
  const fr = document.createElement('iframe'); fr.id = 'printf'; fr.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
  document.body.append(fr); const w = fr.contentWindow;
  const title = `${inArchive() ? '' : 'الطلبات: '}${tabName()}${list.length < orderRows().rows.length ? ' (مختارة)' : ''}`;
  w.document.open(); w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>Velvina orders</title><style>
    @page{size:A4 landscape;margin:10mm}body{font:11px/1.45 system-ui,sans-serif;color:#000;margin:0}h2{margin:0;font-size:17px}p{margin:2px 0 10px}
    table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{page-break-inside:avoid}th,td{border:1px solid #999;padding:4px 6px;text-align:right;vertical-align:top}th{background:#eee}.nw{white-space:nowrap}
    </style></head><body><h2>${title}</h2><p>${list.length} أوردر · إجمالي ${list.reduce((s, o) => s + Number(o.total || 0), 0).toLocaleString('en-US')} ج · اتطبع ${time(new Date().toISOString())}</p>
    <table><thead><tr><th>الأوردر</th><th>تاريخ الإنشاء</th><th>المصدر</th><th>العميلة</th><th>الموبايل</th><th>المنتجات</th><th>التوصيل</th><th>الدفع</th><th>الحالة</th><th>الإجمالي</th></tr></thead><tbody>
    ${list.map(o => `<tr><td class="nw"><bdi>${esc(o.no)}</bdi></td><td class="nw">${fullDate(o.createdAt)}<br>${hm(o.createdAt)}</td><td>${S.sourceName(o)}</td><td>${esc(o.name)}</td><td class="nw"><bdi>${esc(o.phone)}</bdi></td><td><bdi>${lineTxt(o)}</bdi></td>
      <td>${o.delivery==='pickup' ? 'استلام من عندنا' : `${esc(o.gov)}، ${esc(o.address)}`}</td><td>${payTxt(o)}</td><td>${S.STATUS[o.status]}</td><td class="nw">${Number(o.total||0).toLocaleString('en-US')} ج</td></tr>`).join('')}</tbody></table></body></html>`);
  w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 300);
}
let flashNo = null;
// phone: each table row also carries one cell laid out for a narrow screen (.m-row); mobile.css shows it and hides the rest
const mRow = (title, side, ...lines) => `<td class="m-row"><div class="m-1"><span class="m-t">${title}</span><span class="m-s">${side}</span></div>${lines.filter(Boolean).map(l => `<div class="m-2">${l}</div>`).join('')}</td>`;
// full: the orders page, with creation date and source in their own columns
function ordersTable(rows, { emptyT = 'مفيش طلبات هنا', emptyS = '', full = false, add = full } = {}) {
  if (!rows.length) return `<div class="card">${empty(emptyT, emptyS, 'orders')}${add ? `<div style="text-align:center;margin:-24px 0 28px"><button class="small new-wa">${icon('plus')}أوردر جديد</button></div>` : ''}</div>`;
  const all = rows.every(o => picked.has(o.no));
  return `<div class="card table"><table class="m-cards ${full?'full':''}">
    <thead><tr><th class="sel"><input type="checkbox" class="cb pick-all" ${all?'checked':''} aria-label="اختار الكل"></th><th>الأوردر</th>${full?'<th>التاريخ</th><th>المصدر</th>':''}<th>العميلة</th><th class="c-prod">المنتجات</th><th>التوصيل</th><th>الحالة</th><th class="end">الإجمالي</th></tr></thead>
    <tbody>${rows.map(o => `<tr class="click ${picked.has(o.no)?'picked':''} ${flashNo===o.no?'flash':''}" data-no="${esc(o.no)}">
      <td class="sel"><input type="checkbox" class="cb pick" data-no="${esc(o.no)}" ${picked.has(o.no)?'checked':''} aria-label="اختار"></td>
      <td class="c-no"><span class="main-t en">${esc(o.no)}</span><span class="sub-t ${full?'t-only':''}">${ago(o.createdAt)}</span>${o.tracking?`<span class="sub-t">بوليصة <bdi class="en">${esc(o.tracking)}</bdi></span>`:''}${S.isTest(o)?'<span class="tagx test">تجربة</span>':''}</td>
      ${full?`<td class="c-date" title="${fullDate(o.createdAt)}">${dayTxt(o.createdAt)}<span class="sub-t">${hm(o.createdAt)}</span></td><td class="c-src"><span class="tagx">${S.sourceName(o)}</span></td>`:''}
      <td class="c-who"><div class="who"><span class="av">${initial(o.name)}</span><div><span class="main-t">${esc(o.name)}</span><span class="sub-t en c-tel">${esc(o.phone)}</span><span class="sub-t en t-only t-prod">${lineTxt(o)}</span></div></div></td>
      <td class="c-prod" ${full ? `title="${lineTxt(o)}"` : ''}>${full ? `<div class="who">${o.lines[0] ? thumb(S.item(o.lines[0].sku)) : ''}<div>${prodTxt(o)}</div></div>` : `<span class="en">${lineTxt(o)}</span>`}</td>
      <td class="c-del">${o.delivery==='pickup'?'استلام من عندنا':esc(o.gov)}<span class="sub-t">${payTxt(o, ' · لسه')}</span></td>
      <td class="c-st"><span class="st-l">${pill(o.status)}${o.assignee ? face(mailOf(o.assignee), o.assignee, 'own') : ''}${o.team?.length ? `<span class="has-n" title="${esc(o.team.at(-1).text)}">${icon('support')}</span>` : ''}</span>${WA.tag(o)}${o.status === 'new' && tries(o) ? `<span class="sub-t">${triesTxt(o)}</span>` : ''}${latePill(o)}</td>
      ${mRow(`${esc(o.name)} <span class="m-q">${o.delivery==='pickup'?'استلام من عندنا':esc(o.gov)}</span>`, egp(o.total), `<span class="m-cut en">${lineTxt(o)}</span>`, o.payment === 'cod' && !o.paid ? '' : payTxt(o),
        `<span class="m-st">${pill(o.status)}${latePill(o)}${o.assignee ? face(mailOf(o.assignee), o.assignee, 'own') : ''}${o.team?.length ? `<span class="has-n" aria-label="فيه ملاحظة">${icon('support')}</span>` : ''}</span><span class="m-id"><bdi class="en">${esc(o.no)}</bdi> · ${ago(o.createdAt)}</span>`,
        `${WA.tag(o)}${o.status === 'new' && tries(o) ? `<span class="sub-t">${triesTxt(o)}</span>` : ''}`,
        [S.isTest(o) ? '<span class="tagx test">تجربة</span>' : '', o.tracking ? `بوليصة <bdi class="en">${esc(o.tracking)}</bdi>` : ''].filter(Boolean).join(' · '))}
      <td class="end c-tot">${egp(o.total)}</td></tr>`).join('')}</tbody></table></div>`;
}

function stockTable(items) {
  const res = S.reserved(), prod = items.some(i => i.kind === 'product');
  return `<div class="card table"><table class="m-act">
    <thead><tr><th>الصنف</th><th>على الرف</th>${prod?'<th>محجوز</th><th>متاح</th>':''}<th>الحد الأدنى</th><th>الحالة</th><th class="end"></th></tr></thead>
    <tbody>${items.map(i => { const low = i.stock <= i.min, pct = Math.max(0, Math.min(100, i.min ? i.stock / (i.min*3) * 100 : 100)), r = res[i.sku] || 0, av = i.stock - r;
      return `<tr><td><div class="who">${thumb(i)}<div><span class="main-t en">${esc(i.name)}</span><span class="sub-t"><span class="en">${esc(i.sku)}</span>${S.isOff(i) ? ' · متوقف على Shopify' : i.shopStatus === 'DRAFT' ? ' · مسودة على Shopify' : i.toShopify ? ' · بيتضاف على Shopify' : ''}</span></div></div></td>
      <td><div class="meter ${low?'low':''}"><span class="num">${i.stock}</span><span class="bar"><i style="width:${pct}%"></i></span></div></td>
      ${prod?`<td class="num" style="text-align:right">${r||'—'}</td><td class="num" style="text-align:right;${av<0?'color:var(--bad)':''}">${av}</td>`:''}
      <td class="num" style="text-align:right">${i.min}</td>
      <td>${low ? '<span class="pill low"><i class="dot"></i>اطلب دلوقتي</span>' : '<span class="pill ok"><i class="dot"></i>كويس</span>'}</td>
      ${mRow(`<span class="en">${esc(i.name)}</span>`, '', `<span class="${low?'stuck':''}">على الرف <b class="num">${i.stock}</b></span>${prod ? ` · متاح ${av}` : ''} · الحد ${i.min}`, `<span class="meter ${low?'low':''}"><span class="bar"><i style="width:${pct}%"></i></span></span>`).replace('m-row">', `m-row m-pic">${thumb(i)}<div>`).replace('</td>', '</div></td>')}
      <td class="end"><button class="small ghost adj" data-sku="${esc(i.sku)}">تعديل</button></td></tr>`; }).join('')}</tbody></table></div>`;
}

const kpi = (k, v, s, opts = {}) => `<div class="card kpi ${opts.alert?'alert':''}" ${opts.go?`data-go="${opts.go}"`:''}>
  <span class="k">${opts.dot?`<i class="dot" style="color:${opts.dot}"></i>`:''}${k}</span><span class="v">${typeof v === 'number' ? `<span class="num" data-count="${v}">${v}</span>` : v}</span><span class="s">${s}</span></div>`;

// ---------- views ----------
let ordersFilter = 'open', q = '', limit = 50;
// the archive is a page of its own (same list, its tabs start with a-), and nothing in it shows under the orders page
const inArchive = () => ordersFilter.startsWith('a-');
// search by a list of codes (typed or from Excel): stays on while moving between tabs, and ticks what it finds in each one
let codes = null;
function codeSearch() {   // where each code landed
  const idx = XL.codeIndex(S.data().orders), found = new Map(), missing = [];
  for (const c of codes) { const o = c.map(v => idx.get(XL.codeKey(v))).find(Boolean); o ? found.set(o.no, o) : missing.push(c[0]); }
  return { found, missing: [...new Set(missing)] };
}
const tickCodes = () => { picked.clear(); if (!codes) return; const { rows } = orderRows(); rows.forEach(o => picked.add(o.no)); limit = Math.max(50, rows.length); };
// a narrower view must not leave ticks on orders that are no longer on screen
const pruneTicks = () => { if (!codes) return; const on = new Set(orderRows().rows.map(o => o.no)); [...picked].forEach(n => on.has(n) || picked.delete(n)); limit = Math.max(50, on.size); };
let fltOpen = false;   // phone only: the filters panel
const fl = { src: '', pay: '', gov: '', range: '', late: '', mine: '', sort: 'new' };
const hasQ = o => [o.no,o.name,o.phone,o.tracking].join(' ').toLowerCase().includes(q.toLowerCase());
// every order in the current tab, search and filters, sorted (not cut to the page limit)
function orderRows() {
  const all = S.data().orders.filter(o => S.isArchived(o) === inArchive());
  const tabs = (inArchive() ? [['a-all','الكل',all], ...[['delivered','اتسلم'],['returned','مرتجع'],['cancelled','ملغي']].map(([k, t]) => ['a-' + k, t, all.filter(o => o.status === k)])]
    : [['open','المفتوحة',all.filter(o => isOpen(o) && o.status !== 'vrobo')],['new','جديد'],['confirmed','اتأكد'],['postponed','مؤجل'],['vrobo','Vrobo'],['editing','بيتعدل'],['awb','بوليصة'],['packing','بيتجهز'],['ready_pickup','جاهز للاستلام'],['in_transit','في الطريق',all.filter(o => ['handed_to_bosta', 'in_transit'].includes(o.status))],['failed','فشل التوصيل'],['delivered','اتسلم'],['returned','مرتجع'],['cancelled','ملغي'],['all','الكل',all]])
    .map(([k,t,list]) => [k, t, list || all.filter(o => o.status === k)]);
  let rows = tabs.find(t => t[0] === ordersFilter)?.[2] || all;
  if (codes) { const { found } = codeSearch(); rows = rows.filter(o => found.has(o.no)); }
  if (q) rows = rows.filter(hasQ);
  if (fl.src) rows = rows.filter(o => fl.src === 'test' ? S.isTest(o) : S.sourceOf(o) === fl.src);
  if (fl.late) rows = rows.filter(isLate);
  if (fl.mine) rows = rows.filter(isMine);
  if (fl.pay) rows = rows.filter(o => fl.pay === 'unpaid' ? o.payment === 'cod' && !o.paid : o.payment === fl.pay);
  if (fl.gov) rows = rows.filter(o => (o.delivery === 'pickup' ? 'pickup' : o.gov) === fl.gov);
  if (fl.range) rows = rows.filter(o => days(o.createdAt) < +fl.range);
  const by = { new: (a, b) => new Date(b.createdAt) - new Date(a.createdAt), old: (a, b) => new Date(a.createdAt) - new Date(b.createdAt), total: (a, b) => b.total - a.total }[ordersFilter === 'new' && fl.sort === 'new' ? 'old' : fl.sort];
  return { tabs, rows: [...rows].sort(by) };
}

const views = {
  today() {
    const d = S.data(), o = d.orders;
    const oldest = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);
    const unconfirmed = o.filter(x => x.status === 'new').sort(oldest);
    const toPack = o.filter(x => ['confirmed','awb','packing'].includes(x.status));
    const ready = o.filter(x => x.status === 'ready_pickup');
    const failed = o.filter(x => x.status === 'failed');
    const mineN = o.filter(x => isMine(x) && isOpen(x)).length, stuck = o.filter(isLate), late = stuck.filter(x => ['handed_to_bosta','in_transit'].includes(x.status));
    const low = lowItems();
    const role = isManager() ? 'all' : S.auth().member?.role, sees = r => role === 'all' || r.includes(role);
    const greet = new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير';
    return `
      <div class="head"><div><h1 class="ar">${greet}${meName() ? ` يا ${esc(meName().trim().split(/\s+/)[0])}` : ''}</h1><p>${new Date().toLocaleDateString('ar-EG-u-nu-latn',{weekday:'long',day:'numeric',month:'long'})}</p></div><span class="grow"></span>${mineN ? `<button class="small" id="go-mine">معاك <span class="c">${mineN}</span></button>` : ''}${stuck.length ? `<button class="small stuck" id="go-late"><i class="dot"></i>${stuck.length === 1 ? 'أوردر واقف' : stuck.length === 2 ? 'أوردرين واقفين' : stuck.length < 11 ? `${stuck.length} أوردرات واقفة` : `${stuck.length} أوردر واقف`}</button>` : ''}</div>
      ${awayTxt()}${isManager() ? teamLeaves() : ''}
      ${role === 'finance' ? (() => { const un = o.filter(x => S.owedByBosta(x) && !S.isTest(x)); return `<h2>مستني تحويل من Bosta <span class="n">${un.length}</span>${un.length ? `<span class="grow"></span><b class="num">${egp(un.reduce((t, x) => t + S.codOf(x), 0))}</b>` : ''}</h2>${ordersTable(un, { emptyT:'كله اتحوّل' })}`; })() : ''}
      ${sees(['confirm','support']) ? WA.calls(waUi()) + WA.replies(waUi()) : ''}
      ${sees(['confirm']) ? `<h2>أكّد قبل ما تجهّز <span class="n">${unconfirmed.length}</span>${callList().length ? `<span class="grow"></span><button class="primary small" id="calls">ابدأ المكالمات <span class="c">${callList().length}</span></button>` : ''}</h2>
      ${ordersTable(unconfirmed, { emptyT:'كله متأكد' })}` : ''}
      ${sees(['confirm','support']) ? ['vrobo','postponed'].map(s => { const l = o.filter(x => x.status === s).sort(oldest); return l.length ? `<h2>${s === 'vrobo' ? 'Vrobo، مستنيين ديبوزت' : 'مؤجل، محجوز لحد ما العميل يطلبه'} <span class="n">${l.length}</span></h2>${ordersTable(l)}` : ''; }).join('') : ''}
      ${sees(['confirm','support']) && o.some(x => x.status === 'editing') ? `<h2>مستنية تعديل <span class="n">${o.filter(x => x.status === 'editing').length}</span></h2>${ordersTable(o.filter(x => x.status === 'editing'))}` : ''}
      ${sees(['fulfil']) ? pickList(toPack.filter(x => !S.isTest(x))) : ''}
      ${sees(['fulfil']) ? `<h2>للتجهيز <span class="n">${toPack.length}</span>${toPack.length?'<span class="grow"></span><button class="small ghost" id="pack-all">طباعة قايمة التجهيز</button>':''}</h2>${ordersTable(toPack, { emptyT:'مفيش حاجة للتجهيز' })}` : ''}
      ${sees(['confirm','support']) && failed.length ? `<h2>فشل التوصيل <span class="n">${failed.length}</span></h2>${ordersTable(failed)}` : ''}
      ${sees(['fulfil','support']) && ready.length ? `<h2>جاهز ومستني العميلة تيجي <span class="n">${ready.length}</span></h2>${ordersTable(ready)}` : ''}
      ${sees(['support']) && late.length ? `<h2>شحنات واقفة في الطريق <span class="n">${late.length}</span></h2>${ordersTable(late)}` : ''}
      ${sees(['fulfil']) && low.length ? `<h2>قرّب يخلص <span class="n">${low.length}</span></h2>${stockTable(low)}` : ''}
`;
  },

  archive() { return views.orders(); },
  orders() {
    const arch = inArchive(), all = S.data().orders.filter(o => S.isArchived(o) === arch);
    let { tabs, rows } = orderRows();
    const n = rows.length, more = n > limit; rows = rows.slice(0, limit);
    const sel = (k, opts) => `<select class="flt small" data-k="${k}">${opts.map(([v, t]) => `<option value="${v}" ${fl[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const inArch = !arch && q && !n ? S.data().orders.filter(o => S.isArchived(o) && hasQ(o)).length : 0;   // looked for here, but it was put away
    const fltN = Object.entries(fl).filter(([k, v]) => v && !(k === 'sort' && v === 'new')).length;
    const govsUsed = [...new Set(all.map(o => o.delivery === 'pickup' ? 'pickup' : o.gov))].filter(Boolean);
    return `
      <div class="head"><div><h1 class="ar">${arch ? 'الأرشيف' : 'الطلبات'}</h1></div>
        <span class="grow"></span><div class="o-acts-w"><button class="small" id="o-more" aria-expanded="false" aria-controls="o-acts">المزيد</button><div class="o-acts" id="o-acts">${arch ? '' : `<button class="small" id="o-import">${icon('up')}استيراد Excel</button>`}<button class="small" id="o-export" title="كل بيانات أوردرات الحالة المفتوحة">${icon('down')}تنزيل الأوردرات</button><button class="small" id="o-items" title="مجموع كل صنف في أوردرات الحالة المفتوحة">${icon('down')}تنزيل مجموع الأصناف</button><button class="small" id="o-print">${icon('print')}طباعة</button></div></div><div class="search">${icon('search')}<input id="q" placeholder="رقم، اسم، موبايل، أو شحنة" value="${esc(q)}"><kbd>/</kbd></div></div>
      <div class="tabs"><span class="ind"></span>${tabs.map(([k,t,l],i) => `<button data-f="${k}" class="${k===ordersFilter?'on':''} ${l.length?'':'zero'}" title="${i<8?i+1:''}">${t} <span class="c">${l.length}</span></button>`).join('')}</div>
      ${codes ? codesBar(tabs) : ''}
      <div class="filters ${fltOpen ? 'open' : ''}"><button class="small" id="flt-t" aria-expanded="${fltOpen}">الفلاتر${fltN ? ` <span class="c">${fltN}</span>` : ''}</button><button class="small" id="o-codes">${icon('search')}بحث بالأكواد أو Excel</button>${meName() ? `<button class="small ${fl.mine ? 'on' : ''}" id="flt-mine" aria-pressed="${!!fl.mine}">أوردراتي</button>` : ''}${arch ? '' : `<button class="small ${fl.late ? 'on' : ''}" id="flt-late" aria-pressed="${!!fl.late}">الواقفة <span class="c">${all.filter(isLate).length}</span></button>`}${sel('range', [['', 'كل الوقت'], ['1', 'النهارده'], ['7', 'آخر 7 أيام'], ['30', 'آخر 30 يوم']])}
        ${sel('src', [['', 'كل المصادر'], ...Object.entries(S.SOURCE), ['test', 'أوردرات التجربة']])}
        ${sel('pay', [['', 'كل طرق الدفع'], ['cod', 'عند الاستلام'], ['unpaid', 'لسه ما اتحصّلش'], ['xpay', 'xpay']])}
        ${sel('gov', [['', 'كل المحافظات'], ...govsUsed.map(g => [g, g === 'pickup' ? 'استلام من عندنا' : g])])}
        ${sel('sort', [['new', 'الأحدث'], ['old', 'الأقدم'], ['total', 'الأعلى قيمة']])}
        ${fltN ? '<button class="small ghost" id="flt-x">مسح الفلاتر</button>' : ''}<span class="grow"></span><span class="note">${n} أوردر</span></div>
      ${ordersTable(rows, { emptyT: q || codes || fl.src || fl.pay || fl.gov || fl.range ? 'مفيش نتايج' : arch ? 'مفيش أوردرات في الأرشيف' : 'مفيش طلبات هنا', emptyS: arch && !q ? 'افتح أي أوردر اتسلم أو رجع أو اتلغى، ودوس "انقله للأرشيف".' : '', full: true, add: !arch && !inArch })}
      ${inArch ? `<div style="text-align:center;margin-top:14px"><button class="small" id="q-arch">لقينا ${inArch} في الأرشيف</button></div>` : ''}
      ${more ? `<div style="text-align:center;margin-top:14px"><button class="small" id="more-rows">اعرض ${Math.min(50, n - limit)} كمان</button></div>` : ''}`;
  },

  shipping() {
    const d = S.data();
    const real = d.orders.filter(o => !S.isTest(o));
    const inFlight = real.filter(o => ['handed_to_bosta','in_transit','failed'].includes(o.status));
    const returned = real.filter(o => o.status === 'returned'), retShown = returned.filter(o => !S.isArchived(o));
    const delivered = real.filter(o => o.status === 'delivered' && o.delivery !== 'pickup').length;
    const rate = delivered + returned.length ? Math.round(returned.length / (delivered + returned.length) * 100) : 0;
    const filled = d.rates.filter(r => r.fee != null).length;
    const reasons = {}; returned.forEach(o => reasons[o.returnReason||'غير محدد'] = (reasons[o.returnReason||'غير محدد']||0)+1);
    return `
      <div class="head"><div><h1 class="ar">الشحن</h1></div></div>
      <div class="kpis">
        ${kpi('في الطريق', inFlight.filter(o=>o.status!=='failed').length, 'مع Bosta دلوقتي')}
        ${kpi('فشل التوصيل', inFlight.filter(o=>o.status==='failed').length, 'محتاج تواصل مع العميلة', { alert: inFlight.some(o=>o.status==='failed') })}
        ${kpi('نسبة المرتجع', `<span class="num">${rate}%</span>`, `${returned.length} من ${delivered + returned.length} شحنة`)}
        ${(() => { const un = real.filter(S.owedByBosta); return kpi('مع Bosta لسه ما اتحوّلش', egp(un.reduce((t, o) => t + S.codOf(o), 0)), `${un.length} أوردر`); })()}
      </div>
      <h2>شحنات شغالة <span class="n">${inFlight.length}</span></h2>${ordersTable(inFlight, { emptyT:'مفيش شحنات في الطريق' })}
      <h2>المرتجع <span class="n">${retShown.length}</span>${returned.length?`<span class="grow"></span><span class="note">${Object.entries(reasons).map(([r,n])=>`${r} ${n}`).join(' · ')}</span>`:''}</h2>
      ${ordersTable(retShown, { emptyT:'مفيش مرتجعات' })}
      ${S.rules() ? shopZones() : `<h2>الشحن حسب المنطقة<span class="grow"></span><span class="note">مجاني من ${egp(d.settings.freeOver)} · أسعار Bosta حجم صغير شاملة الضريبة</span></h2>
      <div class="zones">${ZONES.map(z => { const fee = (d.settings.zoneFees || {})[z.key] ?? z.def;
        return `<div class="card zone"><div class="z-h"><b>${z.name}</b><span class="z-cost">Bosta ${egp(z.cost)}</span></div>
          <div class="z-g">${z.govs.join('، ')}</div>
          <label class="z-f"><span>على العميلة</span><input class="zfee num" data-z="${z.key}" type="number" min="0" value="${fee}" ${isAdminUser() ? '' : 'disabled'}><span>ج</span></label></div>`; }).join('')}</div>`}`;
  },

  discounts() {
    const rs = S.rules(), list = rs?.discounts || [], on = list.filter(d => dState(d) === 'on'), rest = list.filter(d => dState(d) !== 'on'), can = isManager();
    const row = d => { const st = dState(d);
      return `<tr><td><b>${esc(d.title)}</b>${d.kind === 'other' ? `<span class="sub-t">${esc(d.why)} · على الموقع بس، مش بيتحسب هنا</span>` : ''}</td><td data-l="القيمة">${d.kind === 'other' ? '—' : dValue(d)}</td><td data-l="الشرط">${d.kind === 'other' ? '—' : dNeed(d)}</td>
        <td data-l="على">${d.pids ? d.pids.map(p => esc(S.data().items.find(i => i.shopifyId === p)?.name || 'منتج')).join('، ') : 'كل المنتجات'}</td>
        <td data-l="الحالة"><span class="pill ${st === 'on' ? 'ok' : ''}"><i class="dot"></i>${{ on: 'شغال', soon: `هيبدأ ${date(d.startsAt)}`, off: 'واقف' }[st]}</span></td>
        <td class="end">${can ? `${d.kind === 'other' ? '' : `<button class="small d-edit" data-id="${esc(d.id)}">تعديل</button> `}<button class="small ghost d-sw" data-id="${esc(d.id)}" data-to="${st === 'off' ? 'on' : 'off'}">${st === 'off' ? 'شغّل' : 'وقّف'}</button>` : ''}</td></tr>`; };
    const table = l => `<div class="card table"><table class="m-lab"><thead><tr><th>الخصم</th><th>القيمة</th><th>الشرط</th><th>على إيه</th><th>الحالة</th><th class="end"></th></tr></thead><tbody>${l.map(row).join('')}</tbody></table></div>`;
    return `<div class="head"><div><h1 class="ar">الخصومات</h1><p class="note">نفس خصومات Shopify اللي بتتطبق لوحدها. أي تعديل هنا بيسمّع هناك، والعكس. الأوردر بياخد أحسن خصم ليه.</p></div><span class="grow"></span>${can && rs ? `<button class="primary" id="d-new">${icon('plus')}خصم جديد</button>` : ''}</div>
      ${!rs ? `<div class="card">${empty('لسه مش مربوط بـ Shopify', 'الخصومات هتظهر هنا أول ما الربط يشتغل.', 'discounts')}</div>` : `
      <h2>شغالة دلوقتي <span class="n">${on.length}</span></h2>${on.length ? table(on) : `<div class="card">${empty('مفيش خصومات شغالة', '', 'discounts')}</div>`}
      ${rest.length ? `<h2>واقفة <span class="n">${rest.length}</span></h2>${table(rest)}` : ''}`}`;
  },

  inventory() {
    const d = S.data(), res0 = S.reserved();
    const prods = d.items.filter(i => i.kind === 'product' && (!S.isOff(i) || i.stock || res0[i.sku])), pk = d.items.filter(i => i.kind === 'packaging' && !HIDDEN_SKU.includes(i.sku));
    const total = prods.reduce((s,i) => s + i.stock, 0);
    const MOVE = {order:'أوردر',return:'مرتجع',batch:'دفعة',count:'جرد',damage:'تالف',manual:'يدوي',shopify:'تعديل من Shopify'};
    const steps = ['ordered','producing','arrived','counted'];
    return `
      <div class="head"><div><h1 class="ar">المخزون</h1></div>
        <span class="grow"></span>${isManager() ? `<button id="new-prod">${icon('plus')}منتج جديد</button>` : ''}<button class="primary" id="new-batch">${icon('plus')}دفعة تصنيع</button></div>
      <div class="kpis m-hide">
        ${prods.map(i => kpi(`<span class="en">${esc(i.name)}</span>`, `<span class="num">${i.stock}</span>`, i.stock <= i.min ? `تحت الحد (${i.min})` : `الحد الأدنى ${i.min}`, { alert: i.stock <= i.min })).join('')}
        ${kpi('إجمالي المنتج الجاهز', `<span class="num">${total}</span>`, `${prods.length} منتجات`)}
      </div>
      <h2>المنتجات<span class="m-only note">${total} قطعة جاهزة</span></h2>${stockTable(prods)}
      <h2>مستلزمات التعبئة</h2>${stockTable(pk)}
      <h2>دفعات التصنيع <span class="n">${d.batches.length}</span></h2>
      ${d.batches.length ? `<div class="card table"><table class="m-foot-act"><thead><tr><th>الدفعة</th><th>الصنف</th><th>الكمية</th><th>المورّد</th><th>متوقع</th><th>المرحلة</th><th class="end"></th></tr></thead><tbody>
        ${d.batches.map(b => { const nx = steps[steps.indexOf(b.status)+1];
          return `<tr><td class="num" style="text-align:right">#${esc(b.id)}</td><td class="en">${esc(S.item(b.sku).name)}</td><td class="num" style="text-align:right">${b.countedQty ?? b.qty}</td>
          <td>${esc(b.supplier)||'—'}</td><td>${b.expected?date(b.expected):'—'}</td><td><span class="pill ${b.status==='counted'?'ok':''}"><i class="dot"></i>${S.BATCH[b.status]}</span></td>
          ${mRow(`<span class="en">${esc(S.item(b.sku).name)}</span>`, `<span class="pill ${b.status==='counted'?'ok':''}"><i class="dot"></i>${S.BATCH[b.status]}</span>`, `دفعة ${b.id} · ${b.countedQty ?? b.qty} قطعة${b.expected ? ` · متوقعة ${date(b.expected)}` : ''}`, esc(b.supplier || ''))}
          <td class="end">${nx ? `<button class="small adv-batch" data-id="${esc(b.id)}">${S.BATCH[nx]} ←</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>` : `<div class="card">${empty('مفيش دفعات لسه', 'أول ما المصنع يأكد طلبية، سجّلها هنا.')}</div>`}
      <h2>آخر الحركات</h2>
      ${d.moves.length ? `<div class="card table"><table><thead><tr><th>التاريخ</th><th>الصنف</th><th>الحركة</th><th>السبب</th><th class="end">المرجع</th></tr></thead><tbody>
        ${d.moves.slice(0,25).map(m => `<tr><td>${date(m.at)}</td><td class="en">${esc(S.item(m.sku).name)}</td>
        <td><span class="num" style="color:${m.delta>0?'var(--ok)':'var(--text-2)'}">${m.delta>0?'+':''}${m.delta}</span></td><td>${MOVE[m.reason]}</td>${mRow(`<span class="en">${esc(S.item(m.sku).name)}</span>`, `<span class="num" style="color:${m.delta>0?'var(--ok)':'inherit'}">${m.delta>0?'+':'−'}${Math.abs(m.delta)}</span>`, `${MOVE[m.reason]}${m.ref ? ` · <bdi class="en">${esc(m.ref)}</bdi>` : ''} · ${date(m.at)}`)}<td class="end en">${esc(m.ref)}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card">${empty('مفيش حركات لسه')}</div>`}`;
  },

  customers() {
    let list = S.customers();
    const all = list.length, repeat = list.filter(c => c.delivered >= 2).length, risk = list.filter(c => c.refused).length;
    const spent = list.reduce((s, c) => s + c.spent, 0);
    if (cq2) list = list.filter(c => [c.name, c.phone, c.gov].join(' ').toLowerCase().includes(cq2.toLowerCase()));
    if (custTag !== 'all') list = list.filter(c => c.tags.some(t => t[0] === custTag));
    const tagPill = ([k, t]) => `<span class="pill ${k==='risk'||k==='vrobo'?'low':k==='repeat'||k==='vip'?'ok':''}">${t}</span>`;
    const tabs = [['all','الكل',all],['new','أول أوردر'],['repeat','رجعت تشتري',repeat],['vip','VIP'],['risk','رفضت استلام',risk],['vrobo','Vrobo']]
      .map(([k,t,n]) => [k,t,n ?? S.customers().filter(c => c.tags.some(x => x[0]===k)).length]);
    return `
      <div class="head"><div><h1 class="ar">العملاء</h1></div>
        <span class="grow"></span><div class="search">${icon('search')}<input id="cq2" placeholder="اسم، موبايل، أو محافظة" value="${esc(cq2)}"></div></div>
      <div class="kpis">
        ${kpi('العملاء', all, 'عميلة عملت أوردر واحد على الأقل')}
        ${kpi('رجعوا يشتروا', repeat, all ? `${Math.round(repeat/all*100)}% من العملاء` : '—', { dot:'var(--ok)' })}
        ${kpi('متوسط الصرف', `<span class="num">${all ? Math.round(spent/all).toLocaleString('en-US') : 0}</span>`, 'ج لكل عميلة (المستلم بس)')}
        ${kpi('رفضوا استلام', risk, risk ? 'أكّد معاهم كويس قبل الشحن' : 'مفيش', { dot:'var(--bad)', alert: risk > 0 })}
      </div>
      <div class="tabs" style="margin-top:16px"><span class="ind"></span>${tabs.map(([k,t,n]) => `<button data-ct="${k}" class="${k===custTag?'on':''}">${t} <span class="c">${n}</span></button>`).join('')}</div>
      ${list.length ? `<div class="card table"><table>
        <thead><tr><th>العميلة</th><th>المحافظة</th><th>الأوردرات</th><th>آخر أوردر</th><th>التصنيف</th><th class="end">صرفت</th></tr></thead>
        <tbody>${list.map(c => `<tr class="click cust" data-key="${esc(c.key)}">
          <td><div class="who"><span class="av">${initial(c.name)}</span><div><span class="main-t">${esc(c.name)}</span><span class="sub-t en">${esc(c.phone)}</span></div></div></td>
          <td>${esc(c.gov) || 'استلام من عندنا'}</td>
          <td><span class="num">${c.orders.length}</span><span class="sub-t">${c.delivered} اتسلم</span></td>
          <td>${ago(c.last)}</td>
          <td><div style="display:flex;gap:4px;flex-wrap:wrap">${c.tags.map(tagPill).join('') || '—'}</div></td>
          ${mRow(esc(c.name), c.spent ? egp(c.spent) : '', `<bdi class="en">${esc(c.phone)}</bdi> · ${esc(c.gov) || 'استلام من عندنا'}`, `<span>${c.orders.length === 1 ? 'أوردر واحد' : c.orders.length === 2 ? 'أوردرين' : c.orders.length < 11 ? `${c.orders.length} أوردرات` : `${c.orders.length} أوردر`} · ${c.delivered ? `${c.delivered} اتسلم` : 'لسه ما استلمتش'} · ${ago(c.last)}</span>`, c.tags.filter(t => t[0] !== 'new').map(tagPill).join(' '))}
          <td class="end">${egp(c.spent)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card">${empty(cq2 ? 'مفيش نتايج' : 'مفيش عملاء لسه', cq2 ? '' : 'أول أوردر هيعمل ملف للعميلة لوحده.', 'customers')}</div>`}`;
  },

  support() {
    const f = S.followups(), due = f.filter(x => x.d >= 14 && !x.done), soon = f.filter(x => x.d >= 10 && x.d < 14 && !x.done), doneF = f.filter(x => x.done);
    const tk = S.data().tickets, openT = tk.filter(t => !['resolved','rejected'].includes(t.status));
    const tabs = [['followup','متابعة 14 يوم',due.length],['tickets','مرتجع واستبدال وشكاوى',openT.length + S.openRets().length],['templates','ردود جاهزة',S.data().templates.length]];
    let body = '';
    if (supTab === 'followup') {
      const row = (x, act) => `<tr><td><div class="who"><span class="av">${initial(x.o.name)}</span><div><span class="main-t">${esc(x.o.name)}</span><span class="sub-t en">${esc(x.o.phone)}</span></div></div></td>
        <td><span class="en">${lineTxt(x.o)}</span><span class="sub-t en">${esc(x.o.no)}</span></td><td>من ${x.d} يوم</td>
        ${mRow(esc(x.o.name), `<span class="m-q">من ${x.d} يوم</span>`, `<span class="m-cut en">${lineTxt(x.o)}</span>`, `<bdi class="en">${esc(x.o.phone)}</bdi> · <bdi class="en">${esc(x.o.no)}</bdi>`)}
        <td class="end">${act ? `<button class="small primary fu" data-no="${esc(x.o.no)}">${icon('wa')}ابعت الرسالة</button>` : `<span class="pill ok"><i class="dot"></i>اتبعت ${date(x.done)}</span>`}</td></tr>`;
      const tbl = (rows, act) => `<div class="card table"><table class="m-foot-act"><thead><tr><th>العميلة</th><th>المنتجات</th><th>استلمت</th><th class="end"></th></tr></thead><tbody>${rows.map(x => row(x, act)).join('')}</tbody></table></div>`;
      body = `
        <h2>مستحق النهارده <span class="n">${due.length}</span></h2>${due.length ? tbl(due, true) : `<div class="card">${empty('مفيش حد مستحق النهارده', 'أول ما يعدّي 14 يوم على استلام أي أوردر هيظهر هنا.', 'support')}</div>`}
        ${soon.length ? `<h2>جاي قريب <span class="n">${soon.length}</span></h2>${tbl(soon, false).replace(/<span class="pill ok">.*?<\/span>/g, '')}` : ''}
        ${doneF.length ? `<h2>اتبعتلهم <span class="n">${doneF.length}</span></h2>${tbl(doneF, false)}` : ''}`;
    } else if (supTab === 'tickets') {
      body = `${RT.list(rtUi())}
        <div class="bar" style="display:flex;align-items:center;margin:22px 0 12px"><h2 style="margin:0">شكاوى وطلبات <span class="n">${tk.length}</span></h2><span style="flex:1"></span>
          <button class="primary" id="new-ticket">${icon('plus')}طلب جديد</button></div>
        ${tk.length ? `<div class="card table"><table class="m-foot-act"><thead><tr><th>#</th><th>العميلة</th><th>النوع</th><th>السبب</th><th>الحالة</th><th class="end"></th></tr></thead><tbody>
          ${tk.map(t => `<tr><td class="num" style="text-align:right">#${esc(t.id)}<span class="sub-t en">${esc(t.orderNo)}</span></td>
            <td><span class="main-t">${esc(t.name)}</span><span class="sub-t">${ago(t.createdAt)}</span></td>
            <td>${S.TICKET_TYPE[t.type]}</td><td>${esc(t.reason)}${t.note?`<span class="sub-t">${esc(t.note)}</span>`:''}</td>
            <td><span class="pill ${t.status==='resolved'?'ok':t.status==='rejected'?'low':t.status==='open'?'new':''}"><i class="dot"></i>${S.TICKET[t.status]}</span></td>
            ${mRow(esc(t.name), `<span class="pill ${t.status==='resolved'?'ok':t.status==='rejected'?'low':t.status==='open'?'new':''}"><i class="dot"></i>${S.TICKET[t.status]}</span>`, `${S.TICKET_TYPE[t.type]} · ${esc(t.reason)}`, esc(t.note || ''), `<bdi class="en">${esc(t.orderNo)}</bdi> · ${ago(t.createdAt)}`)}
            <td class="end"><div style="display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap">
              <a class="btn small" style="text-decoration:none" target="_blank" rel="noopener" href="${S.waLink(t.phone)}" aria-label="واتساب">${icon('wa')}<span class="m-only">واتساب</span></a>
              ${S.TICKET_NEXT[t.status].map(s => `<button class="small ${s==='rejected'?'ghost danger':''} tk" data-id="${esc(t.id)}" data-to="${s}">${S.TICKET[s]}</button>`).join('')}</div></td></tr>`).join('')}
        </tbody></table></div>` : `<div class="card">${empty('مفيش طلبات', 'لما عميلة تشتكي أو تسأل، سجّلها هنا.', 'support')}</div>`}`;
    } else {
      body = `<p class="note" style="margin:0 0 12px"><span class="en">{name} {no} {items} {total} {payment} {address} {tracking}</span></p>
        <div class="tpl-grid">${S.data().templates.map(t => `<div class="card tpl"><div class="tpl-h"><b>${esc(t.title)}</b><button class="small ghost cp" data-id="${esc(t.id)}">نسخ</button></div>
          <textarea class="tpl-b" data-id="${esc(t.id)}" rows="5" ${isManager() ? '' : 'readonly'}>${esc(t.body)}</textarea></div>`).join('')}</div>`;
    }
    return `<div class="head"><div><h1 class="ar">خدمة العملاء</h1></div><span class="grow"></span>
        ${WA.switchView({ esc, admin: isAdminUser() })}</div>
      ${WA.replies(waUi())}
      <div class="tabs"><span class="ind"></span>${tabs.map(([k,t,n]) => `<button data-st="${k}" class="${k===supTab?'on':''}">${t} <span class="c">${n}</span></button>`).join('')}</div>
      ${body}`;
  },

  reviews() { return RV.view({ esc, icon, empty, ago, admin: isAdminUser() }); },

  team() {
    if (!(S.cloud && isManager())) return `<div class="card">${empty('الصفحة دي للأدمن بس')}</div>`;
    if (!teamCache) { S.teamList().then(t => { teamCache = t; if (lastView === 'team') render(); }).catch(e => fail(e.message)); }
    const t = teamCache || [];
    return `<div class="head"><div><h1 class="ar">الفريق</h1></div>
        <span class="grow"></span>${isAdminUser() ? `<button class="primary" id="invite">${icon('plus')}دعوة شخص</button>` : ''}</div>
      ${teamCache ? `<div class="card table"><table class="m-lab"><thead><tr><th>الشخص</th><th>الدور</th><th>الحالة</th><th class="end"></th></tr></thead><tbody>
        ${t.map(m => `<tr><td><div class="who">${face(m.email, m.name)}<div><span class="main-t">${esc(m.name)}</span><span class="sub-t en">${esc(m.email)}${S.profileOf(m.email).phone ? ` · ${esc(S.profileOf(m.email).phone)}` : ''}</span></div></div></td>
          <td data-l="الدور">${locked(m.email) || !isAdminUser() ? (ROLE[m.role] || m.role)
            : `<select class="tm-role" data-e="${esc(m.email)}" style="width:auto;padding:5px 10px 5px 30px">${Object.entries(ROLE).map(([k,v]) => `<option value="${k}" ${k===m.role?'selected':''}>${v}</option>`).join('')}</select>`}</td>
          <td data-l="الحالة">${m.active ? '<span class="pill ok"><i class="dot"></i>شغال</span>' : '<span class="pill low"><i class="dot"></i>متوقف</span>'}</td>
          <td class="end">${!isAdminUser() ? '' : `<div style="display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap">
            ${m.active ? `<button class="small tm" data-a="reset" data-e="${esc(m.email)}">ابعت لينك باسورد جديد</button>` : ''}
            ${locked(m.email) ? '' : `<button class="small ghost ${m.active?'danger':''} tm" data-a="${m.active?'deactivate':'activate'}" data-e="${esc(m.email)}">${m.active?'إيقاف':'تشغيل'}</button>
              <button class="small ghost danger tm" data-a="delete" data-e="${esc(m.email)}" aria-label="مسح">${icon('trash')}</button>`}
          </div>`}</td></tr>`).join('')}</tbody></table></div>` : `<div class="card">${empty('بنحمّل الفريق…')}</div>`}`;
  },

  audit() {
    if (!(S.cloud && isManager())) return `<div class="card">${empty('الصفحة دي للأدمن بس')}</div>`;
    if (!auditCache) S.auditList(auditF).then(r => { auditCache = r; if (lastView === 'audit') render(); }).catch(e => fail(e.message));
    const rows = auditCache || [];
    const people = [...new Set([...(teamCache || []).map(m => m.email), ...rows.map(r => r.actor)])];
    const TYPES = { orders:'الطلبات', items:'المخزون', batches:'التصنيع', rates:'أسعار الشحن', tickets:'المرتجعات والشكاوى', templates:'الردود', custNotes:'ملاحظات العملاء', followed:'متابعة 14 يوم', profiles:'الحسابات', leaves:'الإجازات', team:'الفريق', settings:'الإعدادات' };
    return `<div class="head"><div><h1 class="ar">السجل</h1></div><span class="grow"></span>
        <select id="af-actor" style="width:auto"><option value="">كل الناس</option>${people.map(p => `<option ${p===auditF.actor?'selected':''}>${esc(p)}</option>`).join('')}</select>
        <select id="af-col" style="width:auto"><option value="">كل الأنواع</option>${Object.entries(TYPES).map(([k,v]) => `<option value="${k}" ${k===auditF.collection?'selected':''}>${v}</option>`).join('')}</select>
        <button class="ghost" id="af-refresh">تحديث</button><button id="export">${icon('down')}نسخة احتياطية</button></div>
      ${!auditCache ? `<div class="card">${empty('بنحمّل…')}</div>` : rows.length ? `<div class="card table"><table><thead><tr><th>الوقت</th><th>مين</th><th>التعديل</th><th class="end"></th></tr></thead><tbody>
        ${rows.filter(r => !['seq','moves','components'].includes(r.collection) || auditF.collection).map(r => `<tr class="click au" data-id="${esc(r.id)}">
          <td style="white-space:nowrap">${time(r.at)}</td>
          <td>${nameOf(r.actor) ? `<div class="who" title="${esc(r.actor)}">${face(r.actor, nameOf(r.actor))}<span>${esc(nameOf(r.actor))}</span></div>` : `<span class="en" style="font-size:12px">${esc(r.actor)}</span>`}</td>
          <td>${describe(r)}</td>
          ${mRow(describe(r), '', `${esc(nameOf(r.actor) || r.actor)} · ${time(r.at)} · ${TYPES[r.collection] || r.collection}`)}
          <td class="end"><span class="tagx">${TYPES[r.collection] || r.collection}</span></td></tr>`).join('')}
      </tbody></table></div>${rows.length >= 150 ? `<div class="actions" style="justify-content:center"><button id="af-more">أقدم</button></div>` : ''}` : `<div class="card">${empty('مفيش تعديلات')}</div>`}`;
  },

  finance() {
    if (!canSee('finance')) return `<div class="card">${empty('الصفحة دي للمالية بس')}</div>`;
    const d = S.data(), F = finCalc(finMonth), costs = S.finCosts(), canEdit = isManager() || S.auth().member?.role === 'finance';
    const exps = S.finList('fin_expenses').filter(e => inPeriod(e.date, finMonth));
    const byCat = {}; exps.forEach(e => byCat[e.category] = (byCat[e.category] || 0) + e.amount);
    const prods = d.items.filter(i => i.kind !== 'packaging');
    return `
      <div class="head"><div><h1 class="ar">المالية</h1></div><span class="grow"></span>
        ${dateField({ type: 'period', id: 'fm', value: finMonth, title: 'اليوم أو الشهر' })}
        ${canEdit ? `<button id="add-exp">${icon('plus')}مصروف</button><button class="primary" id="add-set">${icon('plus')}تحويل Bosta</button>` : ''}</div>
      <div class="kpis">
        ${kpi('المبيعات', `<span class="num">${F.revenue.toLocaleString('en-US')}</span>`, `${F.delivered.length} أوردر اتسلم`)}
        ${kpi('التكاليف', `<span class="num">${F.costs.toLocaleString('en-US')}</span>`, 'بضاعة + تغليف + شحن + مصاريف')}
        ${kpi('صافي الربح', `<span class="num">${F.net.toLocaleString('en-US')}</span>`, F.revenue ? `${Math.round(F.net / F.revenue * 100)}% من المبيعات` : '—', { alert: F.net < 0 })}
        ${kpi('عند Bosta', `<span class="num">${F.pendingCod.toLocaleString('en-US')}</span>`, `${F.pending.length} أوردر لسه ما اتحوّلش`, { dot:'var(--warn)' })}
      </div>
      <h2>${isDay(finMonth) ? `تفاصيل يوم ${periodName(finMonth)}` : 'تفاصيل الشهر'}</h2>
      <div class="card table"><table><tbody>
        <tr><td>المبيعات (شامل الشحن اللي العميلة دفعته)</td><td class="end">${egp(F.revenue)}</td></tr>
        <tr><td>تكلفة البضاعة</td><td class="end">− ${egp(F.cogs)}</td></tr>
        <tr><td>التغليف (كارت + شنطة + علبة Trio)</td><td class="end">− ${egp(F.pack)}</td></tr>
        <tr><td>شحن Bosta (${F.shipped} شحنة)</td><td class="end">− ${egp(F.ship)}</td></tr>
        <tr><td>رجوع لينا من Bosta (${F.returned} شحنة)</td><td class="end">− ${egp(F.ret)}</td></tr>
        <tr><td>رسوم تحصيل 1% فوق 2,000</td><td class="end">− ${egp(F.codFee)}</td></tr>
        <tr><td>المصاريف${Object.keys(byCat).length ? `<span class="sub-t">${Object.entries(byCat).map(([k, v]) => `${k} ${v.toLocaleString('en-US')}`).join(' · ')}</span>` : ''}</td><td class="end">− ${egp(F.exp)}</td></tr>
        <tr><td><b>صافي الربح</b></td><td class="end"><b>${egp(F.net)}</b></td></tr>
      </tbody></table></div>

      <h2>هامش كل منتج<span class="grow"></span><span class="note">قبل الشحن والمصاريف</span></h2>
      <div class="card table"><table class="m-lab"><thead><tr><th>المنتج</th><th>السعر</th><th>تكلفة الوحدة</th><th>التغليف</th><th class="end">الهامش</th></tr></thead><tbody>
        ${prods.map(i => { const c = unitCost(i.sku), pk = packFor(i.sku), m = i.price - c - pk;
          return `<tr><td class="en">${esc(i.name)}</td><td data-l="السعر">${egp(i.price)}</td>
          <td data-l="تكلفة الوحدة">${i.kind === 'bundle' ? `<span class="note">${egp(c)}</span>` : `<input class="ucost num" data-sku="${esc(i.sku)}" type="number" min="0" value="${costs[i.sku] ?? ''}" placeholder="—" style="width:90px;text-align:center" ${canEdit ? '' : 'disabled'}>`}</td>
          <td data-l="التغليف">${egp(pk)}</td><td class="end" data-l="الهامش">${c ? `${egp(m)} <span class="sub-t">${Math.round(m / i.price * 100)}%</span>` : '<span class="note">حط التكلفة</span>'}</td></tr>`; }).join('')}
        <tr><td colspan="5"><label class="z-f" style="justify-content:flex-start;gap:10px">
          <span>كارت + شنطة للأوردر</span><input class="pcost num" data-k="pack" type="number" min="0" value="${costs.pack ?? ''}" placeholder="—" ${canEdit ? '' : 'disabled'}>
          <span>علبة Trio</span><input class="pcost num" data-k="triobox" type="number" min="0" value="${costs.triobox ?? ''}" placeholder="—" ${canEdit ? '' : 'disabled'}></label></td></tr>
      </tbody></table></div>

      <h2>تحويلات Bosta <span class="n">${S.finList('fin_settlements').length}</span><span class="grow"></span><span class="note">بتتحوّل كل أربع</span></h2>
      ${S.finList('fin_settlements').length ? `<div class="card table"><table><thead><tr><th>التاريخ</th><th>الأوردرات</th><th>الملاحظة</th><th class="end">المبلغ</th></tr></thead><tbody>
        ${S.finList('fin_settlements').slice(0, 20).map(t => `<tr><td>${date(t.date)}</td><td><span class="num">${t.orders.length}</span></td><td>${esc(t.note) || '—'}</td>${mRow(date(t.date), egp(t.amount), `${t.orders.length} أوردر${t.note ? ` · ${esc(t.note)}` : ''}`)}<td class="end">${egp(t.amount)}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card">${empty('مفيش تحويلات لسه')}</div>`}

      <h2>${isDay(finMonth) ? 'مصاريف اليوم' : 'مصاريف الشهر'} <span class="n">${exps.length}</span></h2>
      ${exps.length ? `<div class="card table"><table><thead><tr><th>التاريخ</th><th>البند</th><th>ملاحظة</th><th class="end">المبلغ</th></tr></thead><tbody>
        ${exps.map(e => `<tr><td>${date(e.date)}</td><td>${esc(e.category)}</td><td>${esc(e.note) || '—'}</td>${mRow(esc(e.category), egp(e.amount), `${date(e.date)}${e.note ? ` · ${esc(e.note)}` : ''}`)}<td class="end">${egp(e.amount)}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card">${empty(isDay(finMonth) ? 'مفيش مصاريف اليوم ده' : 'مفيش مصاريف الشهر ده')}</div>`}`;
  },

  me() {
    const m = S.auth().member, name = m?.name || 'فريق Velvina', has = okPhoto(S.photoOf(S.myEmail())), tab = !S.cloud || meTab !== 'lock' ? meTab : 'lock';
    const wait = S.leaves().filter(l => l.email === S.myEmail() && l.status === 'wait').length;
    return `<div class="acc"><div class="card acc-h">
        <div class="acc-top"><button class="acc-ph" id="me-photo" aria-label="${has ? 'غيّر الصورة' : 'ضيف صورة'}">${face(S.myEmail(), name, 'big')}<i>${CAM}</i></button>
          <div class="acc-n"><h1 class="ar">${esc(name)}</h1><small>${m ? ROLE[m.role] || m.role : 'نسخة تجريبية'}</small></div>
          ${has ? '<button class="small ghost" id="me-nophoto">شيل الصورة</button>' : ''}</div>
        <div class="acc-t">${[['about','عني'],['leave','إجازاتي'],['lock','الأمان']].map(([k, t]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${t}${k === 'leave' && wait ? ` <span class="c">${wait}</span>` : ''}</button>`).join('')}</div></div>
      ${tab === 'about' ? aboutMe(m) : tab === 'leave' ? myLeaves() : lockMe(m)}</div>`;
  },

  reports() {
    if (!canSee('reports')) return `<div class="card">${empty('الصفحة دي للمالية بس')}</div>`;
    const d = S.data(), inM = v => inPeriod(v, finMonth);
    const os = d.orders.filter(o => inM(o.createdAt) && !S.isTest(o));
    const del = os.filter(o => o.status === 'delivered'), ret = os.filter(o => o.status === 'returned'), canc = os.filter(o => o.status === 'cancelled');
    const done = del.length + ret.length, rev = del.reduce((s, o) => s + S.netOf(o), 0);
    const units = {}; del.forEach(o => S.soldLines(o).forEach(l => units[l.sku] = (units[l.sku] || 0) + l.qty));
    const govs = {}; os.forEach(o => { const g = o.delivery === 'pickup' ? 'استلام من عندنا' : o.gov; govs[g] = (govs[g] || 0) + 1; });
    const src = {}; os.forEach(o => { const n = S.sourceName(o); src[n] = (src[n] || 0) + 1; });
    const reasons = {}; ret.concat(os.filter(o => o.status === 'failed')).forEach(o => { const r = o.returnReason || 'غير محدد'; reasons[r] = (reasons[r] || 0) + 1; });
    const why = {}; canc.forEach(o => { const r = o.cancelReason || 'غير محدد'; why[r] = (why[r] || 0) + 1; });
    const row = (k, v, total) => `<tr><td>${k}</td><td class="end"><span class="num">${v}</span>${total ? `<span class="sub-t">${Math.round(v / total * 100)}%</span>` : ''}</td></tr>`;
    const tbl = (title, obj, total) => `<div><h2>${title}</h2>${Object.keys(obj).length ? `<div class="card table"><table><tbody>${Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => row(k, v, total)).join('')}</tbody></table></div>` : `<div class="card">${empty('مفيش بيانات')}</div>`}</div>`;
    return `
      <div class="head"><div><h1 class="ar">التقارير</h1></div><span class="grow"></span>${dateField({ type: 'period', id: 'fm', value: finMonth, title: 'اليوم أو الشهر' })}</div>
      <div class="kpis">
        ${kpi('أوردرات', os.length, Object.entries(src).map(([n, c]) => `${c} ${n}`).join(' · ') || '—')}
        ${kpi('اتسلم', del.length, os.length ? `${Math.round(del.length / os.length * 100)}% من الأوردرات` : '—', { dot:'var(--ok)' })}
        ${kpi('نسبة المرتجع', `<span class="num">${done ? Math.round(ret.length / done * 100) : 0}%</span>`, `${ret.length} راجع · ${canc.length} اتلغى`, { alert: done && ret.length / done > .15 })}
        ${kpi('متوسط الأوردر', `<span class="num">${del.length ? Math.round(rev / del.length).toLocaleString('en-US') : 0}</span>`, 'ج للأوردر المستلم')}
      </div>
      <div class="rep-grid">
        ${tbl('القطع المباعة', Object.fromEntries(Object.entries(units).map(([k, v]) => [S.item(k)?.name || k, v])), 0)}
        ${tbl('أكتر المحافظات', Object.fromEntries(Object.entries(govs).sort((a, b) => b[1] - a[1]).slice(0, 8)), os.length)}
        ${tbl('أسباب الإلغاء', why, canc.length)}
        ${tbl('أسباب الفشل والمرتجع', reasons, ret.length + os.filter(o => o.status === 'failed').length)}
      </div>`;
  },
};

// ---------- order drawer ----------
const FLOW = { bosta:['new','confirmed','awb','packing','handed_to_bosta','in_transit','delivered'], pickup:['new','confirmed','packing','ready_pickup','delivered'] };
const SHORT = { new:'جديد', confirmed:'اتأكد', awb:'بوليصة', packing:'تجهيز', handed_to_bosta:'Bosta', in_transit:'في الطريق', ready_pickup:'جاهز', delivered:'اتسلم' };

let curNo = null;
const CANCEL = ['مش بترد', 'غيّرت رأيها', 'السعر أو الشحن غالي', 'رقم أو عنوان غلط', 'أوردر مكرر', 'مفيش مخزون', 'أخرى'];
const reasonPick = `<span class="f">السبب</span><div class="seg why">${CANCEL.map(r => `<label><input type="radio" name="r" value="${r}" required><b>${r}</b></label>`).join('')}</div>`;
function doStatus(no, to, extra = {}) {
  const undo = S.setStatusUndoable(no, to, extra);
  flashNo = no; render(); flashNo = null;
  if (drawer.classList.contains('on') && curNo === no) { drawer.classList.add('swap'); openDrawer(no); requestAnimationFrame(() => drawer.classList.remove('swap')); dbody.querySelector('.d-head .pill')?.classList.add('pop'); }
  toast(`${no} ← ${S.STATUS[to]}`, { action: ['تراجع', () => { undo(); render(); if (drawer.classList.contains('on') && curNo === no) openDrawer(no); toast('اترجع زي ما كان'); }] });
}
// changes we asked the server for come back as live updates: don't announce them as somebody else's
const own = new Map(), mine = no => own.set(no, Date.now());
async function doReturn(no, reason) {
  const o = S.data().orders.find(x => x.no === no), again = o.status === 'returned';
  if (!again && !await ask(`${no} رجع فعلًا؟ ${reason === S.DAMAGED ? 'التالف مش هيرجع للرف.' : 'المنتجات والكارت والشنطة هيرجعوا للرف.'}${S.cloud ? ' والأوردر هيتقفل على Shopify.' : ''}`, { danger: true })) return;
  if (!S.cloud) { try { doStatus(no, 'returned', { returnReason: reason }); } catch (err) { fail(err.message); } return; }
  dbody.querySelectorAll('button').forEach(b => b.disabled = true); toast('بنسجّل المرتجع…'); mine(no);
  try { const warn = await S.returnOrder(no, reason); render(); if (curNo === no) openDrawer(no); warn ? fail(`${no} اتسجل راجع · ${warn}`) : toast(again ? `${no} اتقفل على Shopify` : `${no} اتسجل راجع، واتقفل على Shopify`); }
  catch (err) { if (curNo === no) openDrawer(no); fail(err.message); }
}
// ---------- confirmation calls, one order after the other ----------
const RETRY = 3 * 36e5;   // no answer: leave her three hours, then she is back in the list
const tries = o => o.calls?.length || 0;
const resting = o => tries(o) > 0 && Date.now() - new Date(o.calls.at(-1).at) < RETRY;
const callList = () => S.data().orders.filter(o => o.status === 'new' && !S.isTest(o) && !resting(o) && !WA.holds(o.no) && (!o.assignee || !meName() || o.assignee === meName()))
  .sort((a, b) => (tries(a) > 0) - (tries(b) > 0) || new Date(a.createdAt) - new Date(b.createdAt));
const triesTxt = o => tries(o) ? `ما ردتش ${tries(o) === 1 ? 'مرة' : tries(o) === 2 ? 'مرتين' : `${tries(o)} ${tries(o) < 11 ? 'مرات' : 'مرة'}`}` : '';
function callScreen(done = null, skipped = new Set()) {
  const list = callList(), o = list.find(x => !skipped.has(x.no)), open = html => { mbody.innerHTML = html; if (!modal.open) modal.showModal(); };
  const last = done ? `<div class="call-done"><span>${done.msg}</span>${done.wa ? `<a href="${done.wa}" target="_blank" rel="noopener">ابعتلها واتساب</a>` : ''}<button type="button" class="lnk" id="cl-undo">تراجع</button></div>` : '';
  const wire = () => { $('#cx').onclick = closeModal; $('#cl-undo') && ($('#cl-undo').onclick = () => { done.undo(); render(); callScreen(null, skipped); }); };
  if (!o) { open(`<div class="m-head"><h3>المكالمات</h3></div><div class="m-body">${last}<p class="call-end">${list.length ? 'فاضل اللي عدّيتهم بس' : 'خلصت المكالمات'}</p></div><div class="m-foot">${list.length ? '<button class="primary" id="cl-again">ارجعلهم</button>' : ''}<button id="cx">قفل</button></div>`);
    $('#cl-again') && ($('#cl-again').onclick = () => callScreen()); return wire(); }
  const c = S.customers().find(x => x.key === S.normPhone(o.phone)), note = o.team?.at(-1), tel = o.phone.replace(/[^\d+]/g, '');
  open(`<div class="call"><div class="m-head"><h3>${esc(o.name)}</h3><p>${list.filter(x => !skipped.has(x.no)).length} في القايمة · <span class="en">${esc(o.no)}</span> · ${ago(o.createdAt)}</p></div>
    <div class="m-body">${last}
      <div class="call-tel"><b class="en">${esc(o.phone)}</b><a class="btn" href="tel:${esc(tel)}">اتصال</a><a class="btn" href="${S.waLink(o.phone, S.fill(S.template('confirm').body, o))}" target="_blank" rel="noopener">${icon('wa')}واتساب</a></div>
      ${tries(o) || c?.refused || c?.delivered ? `<p class="call-hist">${[tries(o) ? `<span class="warn">${triesTxt(o)}</span>` : '', c?.refused ? `<span class="warn">رجّعت أوردر قبل كده${c.refused > 1 ? ` (${c.refused})` : ''}</span>` : '', c?.delivered ? `<span>استلمت قبل كده${c.delivered > 1 ? ` (${c.delivered})` : ''}</span>` : ''].join('')}</p>` : ''}
      <dl class="kv call-kv"><dt>المنتجات</dt><dd>${o.lines.map(l => `<span class="en">${esc(S.item(l.sku).name)}${l.qty > 1 ? ` ×${l.qty}` : ''}</span>`).join('<br>')}</dd>
        <dt>المطلوب</dt><dd><b>${egp(o.payment === 'cod' ? S.codOf(o) : o.total)}</b> · ${o.payment === 'cod' ? 'عند الاستلام' : 'مدفوع أونلاين'}</dd>
        <dt>العنوان</dt><dd>${o.delivery === 'pickup' ? 'استلام من عندنا' : `${esc(o.gov)}، ${esc(o.address)}`}</dd>
        ${o.notes ? `<dt>ملاحظتها</dt><dd>${esc(o.notes)}</dd>` : ''}${note ? `<dt>من التيم</dt><dd>${esc(note.text)}</dd>` : ''}</dl></div>
    <div class="call-foot"><button class="primary" id="cl-ok">${icon('check')}أكّدت</button><button id="cl-no">ما ردتش</button><button id="cl-late">أجّلت</button><button id="cl-edit">عايزة تعدّل</button><button class="danger" id="cl-x">لغت</button><button class="ghost" id="cl-skip">عدّيها</button><button class="ghost" id="cx">قفل</button></div></div>`);
  wire();
  const act = f => () => { const now = S.data().orders.find(x => x.no === o.no); if (now?.status !== 'new') { return callScreen({ msg: `${esc(o.no)} حد غيرك خلّصه`, undo() {} }, skipped); } try { f(now); } catch (err) { fail(err.message); } };
  const move = (to, msg) => act(now => { const was = now.assignee || ''; if (!was && meName()) S.updateOrder(o.no, { assignee: meName() });
    const undo = S.setStatusUndoable(o.no, to); render(); callScreen({ msg: `${esc(o.name)} · ${msg}`, undo: () => { undo(); S.updateOrder(o.no, { assignee: was }); } }, skipped); });
  $('#cl-ok').onclick = move('confirmed', 'اتأكد'); $('#cl-late').onclick = move('postponed', 'اتأجّل');
  $('#cl-no').onclick = act(now => { const was = now.assignee || ''; S.noAnswer(o.no); render(); callScreen({ msg: `${esc(o.name)} · هترجع القايمة بعد 3 ساعات`, wa: S.waLink(o.phone, S.fill(S.template('confirm').body, o)), undo: () => S.undoNoAnswer(o.no, was) }, skipped); });
  $('#cl-edit').onclick = act(() => { modal.close(); openDrawer(o.no); $('#d-edit')?.click(); });
  $('#cl-x').onclick = act(() => cancelForm(o.no));
  $('#cl-skip').onclick = () => callScreen(null, new Set([...skipped, o.no]));
}
// everything to take off the shelf for the orders being packed, in one go
const got = new Set();
function pickList(list) {
  const need = {}, take = {};
  for (const o of list) for (const [s, q] of Object.entries(S.consumption(o.lines))) { if (HIDDEN_SKU.includes(s)) continue; need[s] = (need[s] || 0) + q; if (o.status !== 'packing') take[s] = (take[s] || 0) + q; }
  const rows = Object.entries(need).sort((a, b) => (S.item(a[0]).kind !== 'product') - (S.item(b[0]).kind !== 'product') || b[1] - a[1]);
  return rows.length ? `<h2>طلّع من الرف</h2><div class="card pick">${rows.map(([s, q]) => { const i = S.item(s), k = `${s}|${q}`, miss = Math.max(0, (take[s] || 0) - i.stock);
    return `<button class="pk ${got.has(k) ? 'got' : ''}" data-k="${esc(k)}" aria-pressed="${got.has(k)}">${thumb(i)}<span class="en">${esc(i.name)}${miss ? `<small>ناقص ${miss}</small>` : ''}</span><b>${q}</b></button>`; }).join('')}</div>` : '';
}
// ---------- my account ----------
let meTab = 'about';
const CAM = '<svg class="i" viewBox="0 0 24 24"><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.3"/></svg>';
const lvDay = d => new Date(`${d}T12:00`).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const leaveDays = l => Math.round((new Date(`${l.to}T12:00`) - new Date(`${l.from}T12:00`)) / 864e5) + 1;
const leaveTxt = l => { const n = leaveDays(l); return n === 1 ? lvDay(l.from) : `${lvDay(l.from)} لحد ${lvDay(l.to)} · ${n === 2 ? 'يومين' : `${n} ${n < 11 ? 'أيام' : 'يوم'}`}`; };
const LEAVE = { wait: ['مستنية الموافقة', 'postponed'], ok: ['موافق عليها', 'delivered'], no: ['مرفوضة', 'returned'] };
const leavePill = l => `<span class="pill ${LEAVE[l.status][1]}"><i class="dot"></i>${LEAVE[l.status][0]}</span>`;
const aboutMe = m => `<div class="card acc-b"><form class="acc-f" id="me-info"><div><label class="f" for="me-phone">موبايلك</label><input id="me-phone" name="phone" type="tel" inputmode="tel" class="en" maxlength="20" autocomplete="tel" value="${esc(S.profileOf(S.myEmail()).phone || '')}"></div><button>حفظ</button></form>
  ${m && S.cloud ? `<dl class="kv"><dt>الإيميل</dt><dd class="en">${esc(m.email)}</dd>${m.created_at ? `<dt>معانا من</dt><dd>${new Date(m.created_at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}</dd>` : ''}</dl>` : ''}</div>`;
const lockMe = m => S.cloud ? `<div class="card acc-b"><form class="acc-pw" id="me-pw"><input type="text" autocomplete="username" value="${esc(m?.email)}" readonly hidden>
    <div><label class="f">الباسورد الحالي</label><input name="now" type="password" required class="en" autocomplete="current-password"></div>
    <div><label class="f">الجديد (10 حروف على الأقل)</label><input name="next" type="password" required minlength="10" class="en" autocomplete="new-password"></div>
    <div><label class="f">الجديد تاني</label><input name="next2" type="password" required minlength="10" class="en" autocomplete="new-password"></div>
    <div id="me-2c" hidden><label class="f">كود الدخول</label><input name="code" inputmode="numeric" maxlength="6" class="en" autocomplete="one-time-code"></div>
    <button>غيّر الباسورد</button><p class="note" id="me-msg" role="alert"></p></form></div>
  <div class="card acc-b acc-2s"><div><b>كود عند الدخول</b><small id="s2-t">…</small></div><button id="s2-b" hidden></button></div>
  <button class="danger acc-out" id="me-out">خروج</button>` : `<div class="card acc-b"><p class="note" style="margin:0">الباسورد والخروج بيظهروا على النسخة اللايف بس</p></div>`;
function myLeaves() {
  const l = S.leaves().filter(x => x.email === S.myEmail()).sort((a, b) => b.from.localeCompare(a.from));
  return `<div class="acc-lh"><button class="primary small" id="lv-new">${icon('plus')}طلب إجازة</button></div>
    <div class="card">${l.length ? l.map(x => `<div class="lv"><div><b>${leaveTxt(x)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</div>${leavePill(x)}${x.status !== 'no' && x.from > today() ? `<button class="small ghost lv-off" data-id="${esc(x.id)}">إلغاء</button>` : ''}</div>`).join('') : empty('مفيش إجازات')}</div>`;
}
// for the manager: what needs an answer, and who is away in the next two weeks
function teamLeaves() {
  const t = today(), end = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), all = S.leaves().filter(l => l.to >= t);
  const wait = all.filter(l => l.status === 'wait').sort((a, b) => a.from.localeCompare(b.from)), soon = all.filter(l => l.status === 'ok' && l.from <= end).sort((a, b) => a.from.localeCompare(b.from));
  if (!wait.length && !soon.length) return '';
  const same = l => soon.filter(x => x.email !== l.email && x.from <= l.to && x.to >= l.from).map(x => esc(x.name)).join('، ');
  return `<h2>الإجازات${wait.length ? ` <span class="n">${wait.length}</span>` : ''}</h2><div class="card">${[...wait, ...soon].map(l => `<div class="lv">${face(l.email, l.name)}<div><b>${esc(l.name)}</b><small>${leaveTxt(l)}${l.note ? ` · ${esc(l.note)}` : ''}</small>${l.status === 'wait' && same(l) ? `<small class="warn">في نفس الأيام: ${same(l)}</small>` : ''}</div>
    ${l.status === 'wait' ? `<button class="small lv-a" data-id="${esc(l.id)}" data-s="ok">موافق</button><button class="small ghost lv-a" data-id="${esc(l.id)}" data-s="no">رفض</button>` : leavePill(l)}</div>`).join('')}</div>`;
}
const awayTxt = () => { const t = today(), n = S.leaves().filter(l => l.status === 'ok' && l.from <= t && l.to >= t).map(l => esc(l.name)); return n.length ? `<p class="away">إجازة النهارده: ${n.join('، ')}</p>` : ''; };
function leaveForm() {
  openModal(`<form id="lf"><div class="m-head"><h3>طلب إجازة</h3></div><div class="m-body"><div class="grid2"><div><label class="f">من</label>${dateField({ name: 'from', value: today(), title: 'من' })}</div><div><label class="f">لحد</label>${dateField({ name: 'to', value: today(), title: 'لحد' })}</div></div>
    <label class="f">ملاحظة (اختياري، التيم ممكن يشوفها)</label><input name="note" maxlength="120" autocomplete="off"><p class="note" id="lf-msg" role="alert" style="color:var(--bad)"></p></div>
    <div class="m-foot"><button class="primary">${isManager() ? 'سجّلها' : 'ابعت الطلب'}</button><button type="button" class="ghost" id="cx">رجوع</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  const f = $('#lf'); f.from.onchange = () => { if (f.to.value < f.from.value) { f.to.value = f.from.value; f.querySelectorAll('.dp-b')[1].innerHTML = f.querySelectorAll('.dp-b')[0].innerHTML; } };
  f.onsubmit = async e => { e.preventDefault(); const from = f.from.value, to = f.to.value, say = t => $('#lf-msg').textContent = t, b = f.querySelector('.primary');
    if (from < today()) return say('اختار يوم من النهارده أو بعده.');
    if (to < from) return say('"لحد" قبل "من".');
    if (S.leaves().some(l => l.email === S.myEmail() && l.status !== 'no' && l.from <= to && l.to >= from)) return say('عندك إجازة في الأيام دي.');
    b.disabled = true;
    try { await S.setLeave(`${Date.now()}-${S.myEmail()}`, { email: S.myEmail(), name: meName() || 'فريق Velvina', from, to, note: f.note.value.trim(), status: isManager() ? 'ok' : 'wait' }); closeModal(); toast(isManager() ? 'الإجازة اتسجلت' : 'الطلب اتبعت للمدير'); }
    catch (err) { b.disabled = false; say(err.message); } };
}
const codeInput = '<input name="code" required inputmode="numeric" maxlength="6" class="en code6" autocomplete="one-time-code" placeholder="000000" aria-label="الكود">';
function codeForm(id, save) {   // the last step of turning it on or off
  $('#cx').onclick = () => modal.close();
  $(id).onsubmit = async e => { e.preventDefault(); const b = e.target.querySelector('.primary'), m = $('#s2-msg'); b.disabled = true; m.textContent = '';
    try { await save(e.target.code.value); modal.close(); render(); toast(id === '#s2f' ? 'كود الدخول اشتغل' : 'كود الدخول وقف'); } catch (err) { m.textContent = err.message; b.disabled = false; e.target.code.select(); } };
}
async function twoStepForm() {
  const b = $('#s2-b'); b.disabled = true; let f; try { f = await S.twoStepStart(); } catch (err) { b.disabled = false; return fail(err.message); }
  b.disabled = false;
  openModal(`<form id="s2f"><div class="m-head"><h3>كود عند الدخول</h3></div><div class="m-body s2">
    <p>1. افتح Google Authenticator أو Passwords على موبايلك وصوّر المربع.</p><img alt="QR" src="${esc(f.qr)}" width="180" height="180">
    <p class="note">أو اكتب المفتاح: <bdi class="en">${esc(f.secret)}</bdi><br>احتفظ بيه في مكان أمان، هتحتاجه لو الموبايل ضاع.</p>
    <p>2. اكتب الكود اللي ظهرلك.</p>${codeInput}<p class="note" id="s2-msg" role="alert" style="color:var(--bad)"></p></div>
    <div class="m-foot"><button class="primary">تشغيل</button><button type="button" class="ghost" id="cx">رجوع</button></div></form>`);
  codeForm('#s2f', c => S.twoStepFinish(f.id, c));
}
function twoStepOffForm() {
  openModal(`<form id="s2x"><div class="m-head"><h3>إيقاف كود الدخول</h3><p>الحساب هيفتح بالباسورد بس.</p></div><div class="m-body s2">${codeInput}<p class="note" id="s2-msg" role="alert" style="color:var(--bad)"></p></div>
    <div class="m-foot"><button class="primary danger">إيقاف</button><button type="button" class="ghost" id="cx">رجوع</button></div></form>`);
  codeForm('#s2x', S.twoStepOff);
}
function cancelForm(no) {
  openModal(`<form id="cf"><div class="m-head"><h3>إلغاء <span class="en">${esc(no)}</span></h3></div>
    <div class="m-body">${S.cloud ? '<p class="note">هيتلغي هنا وعلى Shopify، والقطع هترجع للمخزون. مفيش تراجع.</p>' : ''}${reasonPick}</div>
    <div class="m-foot"><button class="primary danger">إلغاء الأوردر</button><button type="button" class="ghost" id="cx">رجوع</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  $('#cf').onsubmit = e => { e.preventDefault(); const r = e.target.r.value;
    if (!S.cloud) { modal.close(); try { doStatus(no, 'cancelled', { cancelReason: r }); } catch (err) { fail(err.message); } return; }
    const bs = e.target.querySelectorAll('button'); bs.forEach(b => b.disabled = true); bs[0].textContent = 'بيتلغي…';
    mine(no); S.cancelOrder(no, r).then(warn => { modal.close(); render(); if (curNo === no) openDrawer(no); toast(`${no} اتلغى هنا وعلى Shopify${warn ? ` · ${warn}` : ''}`); })
      .catch(err => { modal.close(); render(); fail(err.message); }); };
}
// several orders at once: one reason for all of them, null = went back
function askCancel(list) {
  return new Promise(res => {
    let why = null;
    openModal(`<form id="cf"><div class="m-head"><h3>إلغاء ${list.length} أوردر</h3></div>
      <div class="m-body">${S.cloud ? '<p class="note">هيتلغوا هنا وعلى Shopify، والقطع هترجع للمخزون. مفيش تراجع.</p>' : ''}${reasonPick}</div>
      <div class="m-foot"><button class="primary danger">إلغاء الأوردرات</button><button type="button" class="ghost" id="cx">رجوع</button></div></form>`);
    $('#cx').onclick = () => modal.close();
    $('#cf').onsubmit = e => { e.preventDefault(); why = e.target.r.value; modal.close(); };
    modal.addEventListener('close', () => res(why), { once: true });
  });
}
// a Vrobo order starts moving only when its deposit is written down
function depositForm(no) {
  const o = S.data().orders.find(x => x.no === no);
  openModal(`<form id="df"><div class="m-head"><h3>ديبوزت <span class="en">${esc(no)}</span></h3></div>
    <div class="m-body"><label class="f">المبلغ اللي وصل (الإجمالي ${o.total} ج)</label><input name="d" type="number" min="1" max="${o.total}" step="any" class="num" required autofocus>
      <p class="note" id="dleft" style="margin-top:8px"></p></div>
    <div class="m-foot"><button class="primary">سجّل وأكّد الأوردر</button><button type="button" class="ghost" id="cx">رجوع</button></div></form>`);
  const f = $('#df'); $('#cx').onclick = () => modal.close();
  f.d.oninput = () => { const d = +f.d.value || 0; $('#dleft').textContent = d > 0 && d <= o.total ? `الباقي عند الاستلام: ${S.codOf({ total: o.total, deposit: d })} ج` : ''; };
  f.onsubmit = e => { e.preventDefault(); const d = +f.d.value; modal.close(); try { doStatus(no, 'confirmed', { deposit: d }); } catch (err) { fail(err.message); } };
}
async function toggleVrobo(phone, done) {
  const on = !S.isVrobo(phone), n = S.vroboCount(phone, on);
  if (!await ask(on ? `تصنّف العميل ده Vrobo؟ أي أوردر جديد من رقمه مش هيتجهّز غير بعد ديبوزت.${n ? ` و${n} من أوردراته اللي لسه ما اتجهزتش هتتنقل لـ Vrobo.` : ''}`
    : `تشيل العميل من Vrobo؟${n ? ` و${n} من أوردراته هترجع "جديد".` : ''}`, { danger: on })) return;
  try { S.setVrobo(phone, on); } catch (err) { return fail(err.message); }
  render(); done(); toast(on ? 'العميل بقى Vrobo' : 'العميل اتشال من Vrobo');
}
// buttons say what pressing them does; pills and the log keep the status names
const ACT = { confirmed:'أكّد الأوردر', postponed:'أجّل الأوردر', vrobo:'وقّفه لحد الديبوزت (Vrobo)', editing:'عدّل الأوردر', awb:'اعمل البوليصة', packing:'ابدأ التجهيز', handed_to_bosta:'سلّمه لـ Bosta',
  in_transit:'سجّل إنه في الطريق', ready_pickup:'جاهز للاستلام', delivered:'سجّل إنه اتسلم', failed:'سجّل فشل التوصيل', returned:'سجّل مرتجع', cancelled:'الغي الأوردر' };
const actOf = (o, to) => o.status === 'vrobo' && to === 'confirmed' && !o.paid ? 'الديبوزت وصل' : o.status === 'editing' && to === 'confirmed' ? 'أكّد التعديل'
  : to === 'awb' && (o.tracking || !S.cloud) ? 'البوليصة جاهزة' : o.status === 'failed' && to === 'in_transit' ? 'ابعته تاني' : ACT[to];
function openDrawer(no) {
  curNo = no;
  const o = S.data().orders.find(o => o.no === no);
  const pickup = o.delivery === 'pickup', next = S.nextFor(o);
  const flow = FLOW[pickup ? 'pickup' : 'bosta'], at = flow.indexOf(o.status);
  const wa = `https://wa.me/${o.phone.replace(/\D/g,'').replace(/^0/,'20')}`;
  loadTeam();
  const viaBosta = S.cloud && !pickup;
  if (viaBosta && !o.tracking) next.splice(0, next.length, ...next.filter(s => s !== 'handed_to_bosta'));
  const short = ['new','confirmed','awb','postponed'].includes(o.status) ? S.shortages(no) : [];
  const canRet = o.status === 'delivered' && S.canRet(o); if (o.status === 'delivered') next.splice(0, next.length);   // after delivery things come back by the piece (returns.js)
  const primary = next.find(s => !['cancelled','failed','returned','editing'].includes(s));
  const secondary = next.filter(s => s !== primary);
  const goBtn = s => `<button class="go ${['cancelled','failed','returned'].includes(s)?'danger':''}" data-to="${s}">${actOf(o, s)}</button>`;
  const ship = ['handed_to_bosta','in_transit','failed','delivered'].includes(o.status) ? S.shopShip(no) : null;
  dbody.innerHTML = `
    <div class="d-head">
      <div class="row"><h3 class="en">${esc(o.no)}</h3>${pill(o.status)}${latePill(o)}<button class="ghost small x" id="dx" aria-label="قفل">${icon('x')}</button></div>
      <div class="meta"><span class="tagx">${S.sourceName(o)}</span><span class="tagx">${S.DELIVERY[o.delivery||'bosta']}</span>${S.isArchived(o) ? '<span class="tagx">في الأرشيف</span>' : ''}${S.isTest(o) ? '<span class="tagx test">تجربة · برّه الحسابات</span>' : ''}<span class="tagx">${o.payment==='cod'?'عند الاستلام':'xpay'}${o.paid?' · اتحصّل':''}</span>${o.swap?`<button class="tagx rt-go" data-no="${esc(o.swap.of)}">تبديل لـ <bdi class="en">${esc(o.swap.of)}</bdi></button>`:o.deposit?`<span class="tagx">ديبوزت ${egp(o.deposit)}</span>`:''}${ship && !ship.e ? `<span class="tagx">${ship.sig.endsWith('|paid') ? 'متسلم ومدفوع' : 'متشحن'} على Shopify</span>` : ''}</div>
    </div>
    <div class="d-body">
      ${at >= 0 ? `<div class="steps">${flow.map((s,i) => `<div class="step ${i<at?'done':i===at?'cur':''}"><i></i>${SHORT[s]}</div>`).join('')}</div>` : ''}
      ${short.length ? `<div class="card d-card note" style="color:var(--bad)">ناقص في المخزون: <span class="en">${short.map(x => `${esc(x.name)} ${x.have}/${x.need}`).join(' · ')}</span></div>` : ''}
      ${ship?.e ? `<div class="card d-card note" style="color:var(--bad)"><p style="margin:0 0 10px">الشحن لسه ما اتسجلش على Shopify: ${esc(ship.e)}</p><button class="small" id="d-ship">جرّب تاني</button></div>` : ''}
      ${o.shopOpen ? `<div class="card d-card note" style="color:var(--bad)"><p style="margin:0 0 10px">المرتجع اتسجل هنا، بس الأوردر لسه مفتوح على Shopify: ${esc(o.shopOpen)}</p><button class="small" id="d-shop">جرّب تقفله تاني</button></div>` : ''}
      ${o.shopCancelled && isOpen(o) ? '<div class="card d-card note" style="color:var(--bad)">الأوردر اتلغى من Shopify والشحنة لسه عند Bosta. كلّم Bosta ترجّعها.</div>' : ''}
      ${o.status === 'vrobo' ? '<div class="card d-card note">الأوردر واقف لحد ما العميل يدفع ديبوزت. أول ما يوصل دوس <b>الديبوزت وصل</b> واكتب المبلغ. القطعة محجوزة.</div>' : ''}
      ${o.status === 'postponed' ? '<div class="card d-card note">العميل طلب يستلم بعدين. القطعة محجوزة له، ولما يطلبه دوس <b>أكّد الأوردر</b>.</div>' : ''}
      ${o.status === 'editing' ? `<div class="card d-card note"><p style="margin:0 0 10px">التعديل لسه ما وصلش Shopify. لما تخلص دوس <b>أكّد التعديل</b>، والأوردر والمخزون هيتعدّلوا هناك.</p><button class="small" id="d-drop">رجّعه زي ما كان</button></div>` : ''}
      ${o.swap && !pickup && !o.tracking && ['confirmed','awb','packing'].includes(o.status) ? `<div class="card d-card note">أوردر تبديل: اعمل الشحنة من موقع Bosta نوعها <b class="en">Exchange</b> بتحصيل <b>${egp(S.codOf(o))}</b>، عشان المندوب ياخد القطعة القديمة، واكتب رقمها هنا.</div>` : ''}
      ${RT.section(o, rtUi())}
      <div class="d-sec"><h4>العميلة</h4><div class="card d-card">
        <div class="who d-who" style="margin-bottom:10px"><span class="av">${initial(o.name)}</span><div><span class="main-t">${esc(o.name)}</span><span class="sub-t en">${esc(o.phone)}</span></div>
          <a class="btn small" style="margin-inline-start:auto;text-decoration:none" href="tel:${esc(o.phone.replace(/[^\d+]/g,''))}">اتصال</a>
          <a class="btn small" style="text-decoration:none" href="${wa}" target="_blank" rel="noopener">${icon('wa')}واتساب</a></div>
        <select id="qr" style="margin-bottom:10px"><option value="">رد جاهز على واتساب…</option>${S.data().templates.map(t => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join('')}</select>
        <dl class="kv">${pickup ? '<dt>الاستلام</dt><dd>من عندنا</dd>' : `<dt>المحافظة</dt><dd>${esc(o.gov)}</dd><dt>العنوان</dt><dd>${esc(o.address)}</dd>`}
        ${o.notes?`<dt>ملاحظات</dt><dd>${esc(o.notes)}</dd>`:''}</dl>
        ${S.phoneKey(o.phone) ? `<button class="small ${S.isVrobo(o.phone) ? '' : 'ghost'}" id="d-vrobo" style="margin-top:10px">${S.isVrobo(o.phone) ? 'العميل ده Vrobo · شيل التصنيف' : 'صنّف العميل Vrobo'}</button>` : ''}${isManager() ? `<button class="small ghost" id="d-test" style="margin-top:10px">${S.isTest(o) ? 'ده أوردر حقيقي' : 'علّمه أوردر تجربة'}</button>` : ''}</div></div>
      ${WA.section(o, { esc, time, talks: talks() })}
      <div class="d-sec"><h4>المنتجات<span class="grow"></span>${S.canEdit(o) || o.status === 'editing'?'<button class="small ghost" id="d-edit">تعديل</button>':''}<button class="small ghost" id="d-pack">قايمة التجهيز</button></h4><div class="card d-card lines-l">
        ${o.lines.map(l => `<div class="ln"><span class="who">${thumb(S.item(l.sku))}<span class="en">${esc(S.item(l.sku).name)} <span style="color:var(--text-3)">×${l.qty}</span></span></span><span class="ln-p">${egp(l.price*l.qty)}</span></div>`).join('')}
        ${offOf(o) ? `<div class="ln" style="color:var(--ok)"><span>${esc(o.discountTitle || 'خصم')}</span><span>−${egp(offOf(o))}</span></div>` : ''}
        <div class="ln" style="color:var(--text-2)"><span>الشحن</span>${pickup?'—':o.fee?egp(o.fee):'مجاني'}</div>
        ${o.swap ? (x => [['خصمها القديم', x.off], ['الشحن علينا', x.ship], ['من تمن القطع الراجعة', x.used]].filter(r => r[1] > 0).map(([t, v]) => `<div class="ln" style="color:var(--text-2)"><span>${t}</span><span>− ${egp(v)}</span></div>`).join(''))(S.swapOf(o)) : o.deposit ? `<div class="ln" style="color:var(--text-2)"><span>ديبوزت اتدفع</span><span>− ${egp(o.deposit)}</span></div>` : ''}
        <div class="tot"><span>${o.deposit ? `الإجمالي ${egp(o.total)} · الباقي` : 'الإجمالي'}</span>${egp(o.deposit ? (o.paid ? 0 : S.codOf(o)) : o.total)}</div></div></div>
      <div class="d-sec"><h4>التشغيل</h4><div class="grid2">
        <div><label class="f">المسؤول${meName() && !isMine(o) && isOpen(o) ? '<button type="button" class="lnk" id="d-mine">أنا ماسكه</button>' : ''}</label>${TEAM.length ? `<select id="asg"><option value="">—</option>${[...new Set([...TEAM.map(m => m.name), o.assignee].filter(Boolean))].map(n => `<option ${n === o.assignee ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : `<input id="asg" value="${esc(o.assignee)}" placeholder="اسم الشخص">`}</div>
        ${pickup ? '' : `<div><label class="f">رقم شحنة Bosta</label><input id="trk" class="en" value="${esc(o.tracking)}" placeholder="—"></div>`}
      </div>
      ${viaBosta && (['awb','packing'].includes(o.status) || o.tracking) ? `<div class="bosta-row">
        ${o.tracking ? `<a class="btn small" style="text-decoration:none" target="_blank" rel="noopener" href="https://bosta.co/tracking-shipment/?track_num=${encodeURIComponent(o.tracking)}">تتبّع ${esc(o.tracking)}</a>
          <button class="small" id="b-awb">البوليصة</button>${o.bostaState ? `<span class="tagx">Bosta ${o.bostaState}</span>` : ''}`
        : `<button class="primary small" id="b-create">اعمل البوليصة واطبعها</button>`}</div>${o.tracking && ['awb','packing'].includes(o.status) ? '<p class="note" style="margin:8px 0 0">عشان تعدّل الأوردر أو تلغيه: الغي الشحنة من Bosta، وبعدها امسح رقمها من هنا.</p>' : ''}` : ''}
      ${next.includes('returned') ? `<label class="f">سبب المرتجع (التالف مش بيرجع للرف)</label><select id="rsn">${S.RETURN_REASONS.map(r=>`<option>${r}</option>`).join('')}</select>` : ''}</div>
      <div class="d-sec"><h4>ملاحظات التيم</h4><div class="card d-card">${(o.team || []).map(n => `<div class="tn"><p>${esc(n.text)}</p><small>${n.by ? `${esc(n.by)} · ` : ''}${time(n.at)}</small></div>`).join('')}
        <form class="tn-f" id="tn"><input name="t" maxlength="300" placeholder="ملاحظة للي هيكمّل بعدك" aria-label="ملاحظة" autocomplete="off"><button class="small">ضيف</button></form></div></div>
      <div class="d-sec"><h4>السجل</h4><div class="log">${o.events.slice().reverse().map((e, i) => `<div ${i > 2 ? 'hidden' : ''}><span>${time(e.at)}</span><span>${S.STATUS[e.to]}${e.note?` · ${esc(e.note)}`:''}${e.by?` · ${esc(e.by)}`:''}</span></div>`).join('')}</div>${o.events.length > 3 ? `<button class="small ghost" id="d-log">اعرض الباقي (${o.events.length - 3})</button>` : ''}</div>
    </div>
    ${next.length || canRet || S.canArchive(o) || S.isArchived(o) ? `<div class="d-foot">${canRet ? '<button data-ret="exchange">تبديل</button><button data-ret="return">مرتجع</button>' : ''}${primary?`<button class="primary go" data-to="${primary}">${icon('check')}${actOf(o, primary)} <kbd>⌘↵</kbd></button>`:''}
      ${secondary.length > 1 ? `<div class="more-w"><button id="d-more" aria-haspopup="true" aria-expanded="false" aria-controls="d-menu">المزيد</button><div class="more-m" id="d-menu" hidden>${secondary.map(goBtn).join('')}</div></div>` : secondary.map(goBtn).join('')}${S.canArchive(o) || S.isArchived(o) ? `<button id="d-arch">${S.isArchived(o) ? 'رجّعه من الأرشيف' : 'انقله للأرشيف'}</button>` : ''}</div>` : ''}`;
  $('#tn').onsubmit = e => { e.preventDefault(); const t = e.target.t.value.trim(); if (!t) return; persist(); S.addNote(no, t); render(); openDrawer(no); toast('الملاحظة اتضافت'); };
  $('#d-mine') && ($('#d-mine').onclick = () => { S.updateOrder(no, { assignee: meName() }); render(); openDrawer(no); toast(`${no} بقى معاك`); });
  const persist = () => { const p = { assignee: $('#asg').value.trim(), ...($('#trk') && $('#trk').value !== $('#trk').defaultValue ? { tracking: $('#trk').value.trim() } : {}) };   // only a number typed here: never wipe one that arrived meanwhile
    if (Object.keys(p).some(k => (o[k] || '') !== p[k])) { S.updateOrder(no, p); toast('اتحفظ'); } };
  $('#asg').onchange = persist;
  $('#trk') && ($('#trk').onchange = () => { persist(); if (['awb','packing'].includes(o.status)) openDrawer(no); });   // the number decides which steps are open
  $('#b-awb') && ($('#b-awb').onclick = async e => { e.target.disabled = true; try { await awbPdf([no]); } catch (err) { fail(err.message); } e.target.disabled = false; });
  $('#b-create') && ($('#b-create').onclick = () => { persist(); makeLabels([o]); });
  RT.bind(dbody, o, { ...rtUi(), again: () => { render(); if (curNo === no) openDrawer(no); } });
  dbody.querySelectorAll('[data-ret]').forEach(b => b.onclick = () => { persist(); RT.form(no, b.dataset.ret, rtUi()); });
  $('#d-arch') && ($('#d-arch').onclick = () => { persist(); hideDrawer(); archive([no], !S.isArchived(o)); });
  $('#d-pack').onclick = () => printPacking([o]);
  $('#d-edit') && ($('#d-edit').onclick = () => { persist(); try { if (o.status !== 'editing') S.startEdit(no); } catch (err) { return fail(err.message); } hideDrawer(); orderForm(o.source, S.data().orders.find(x => x.no === no)); });
  $('#d-vrobo') && ($('#d-vrobo').onclick = () => { persist(); toggleVrobo(o.phone, () => openDrawer(no)); });
  $('#d-ship') && ($('#d-ship').onclick = async e => { e.target.disabled = true;
    try { const warn = await S.shipNow(no); warn ? fail(warn) : toast(`${no} اتسجل على Shopify`); } catch (err) { fail(err.message); }
    setTimeout(() => { if (curNo === no) openDrawer(no); }, 800); });
  $('#d-shop') && ($('#d-shop').onclick = () => doReturn(no, o.returnReason));
  $('#d-drop') && ($('#d-drop').onclick = async () => { if (!await ask(`ترجّع ${no} زي ما كان قبل التعديل؟`)) return; S.dropEdit(no); render(); openDrawer(no); toast('اترجع زي ما كان'); });
  $('#qr').onchange = e => { const t = S.template(e.target.value); if (!t) return;
    window.open(S.waLink(o.phone, S.fill(t.body, o)), '_blank', 'noopener'); e.target.value = ''; toast(`فتحنا واتساب برسالة "${t.title}"`); };
  WA.bindOrder(dbody, o, { ...waUi(), again: () => { render(); if (drawer.classList.contains('on') && curNo === no) openDrawer(no); } });
  $('#dx').onclick = () => { persist(); hideDrawer(); };
  $('#d-test') && ($('#d-test').onclick = () => { persist(); markTest([no], !S.isTest(o)); });
  $('#d-log') && ($('#d-log').onclick = e => { dbody.querySelectorAll('.log [hidden]').forEach(x => x.hidden = false); e.currentTarget.remove(); });
  $('#d-more') && ($('#d-more').onclick = e => { const m = $('#d-menu'); m.hidden = !m.hidden; e.currentTarget.setAttribute('aria-expanded', String(!m.hidden)); if (!m.hidden) m.querySelector('button').focus(); });
  scrim.onclick = () => { persist(); hideDrawer(); };
  dbody.querySelectorAll('.go').forEach(b => b.onclick = async () => {
    if (!$('#asg').value.trim() && meName()) $('#asg').value = meName();
    persist(); const to = b.dataset.to;
    if (to === 'packing' && S.shortages(no).length && !await ask('المخزون مش مكفّي الأوردر ده. تجهّزه برضه؟')) return;
    if (to === 'handed_to_bosta' && !$('#trk')?.value.trim() && !await ask('مفيش رقم شحنة. تكمّل؟')) return;
    if (to === 'awb' && S.cloud && !o.tracking) return makeLabels([o]);   // the label step is the label itself: no number, no move
    if (to === 'cancelled') return cancelForm(no);
    if (o.status === 'vrobo' && to === 'confirmed' && !o.paid) return depositForm(no);
    if (to === 'editing' && $('#d-edit')) return $('#d-edit').click();   // straight to the form
    if (to === 'editing') { try { S.startEdit(no); render(); openDrawer(no); toast(`${no} ← ${S.STATUS.editing}`); } catch (err) { fail(err.message); } return; }
    if (o.status === 'editing') {
      const all = dbody.querySelectorAll('button'); all.forEach(x => x.disabled = true); toast('بنعدّل الأوردر على Shopify…');
      try { const warn = await S.finishEdit(no); render(); if (curNo === no) openDrawer(no); toast(`${no} اتعدّل واتأكد${warn ? ` · ${warn}` : ''}`); }
      catch (err) { all.forEach(x => x.disabled = false); fail(err.message); }
      return;
    }
    if (to === 'returned') return doReturn(no, $('#rsn').value);
    if (to === 'delivered' && S.cloud) {   // Shopify can't un-pay an order, so ask first and offer no undo
      if (!await ask(`${no} اتسلم${o.payment === 'cod' && !o.paid && S.codOf(o) ? ` والـ ${S.codOf(o)} ج اتحصّلوا` : ''}؟ هيتسجل على Shopify ومفيش تراجع.`)) return;
      try { S.setStatus(no, to); flashNo = no; render(); flashNo = null; openDrawer(no); toast(`${no} ← ${S.STATUS[to]}`); } catch (err) { fail(err.message); }
      return;
    }
    try { doStatus(no, to); }
    catch (err) { fail(err.message); }
  });
  drawer.classList.add('on'); scrim.classList.add('on'); drawer.setAttribute('aria-hidden','false');
}
const closeMore = () => { const m = $('#d-menu'); if (!m || m.hidden) return false; m.hidden = true; $('#d-more').setAttribute('aria-expanded', 'false'); return true; };
document.addEventListener('click', e => { if (!e.target.closest?.('.more-w') || e.target.closest('#d-menu')) closeMore();
  if (!e.target.closest?.('#o-more') && $('#o-acts')?.classList.contains('open')) { $('#o-acts').classList.remove('open'); $('#o-more').setAttribute('aria-expanded', 'false'); } });
function closeDrawer() { if (closeMore()) return $('#d-more').focus(); $('#dx')?.click(); }
function hideDrawer() { curNo = null; drawer.classList.remove('on'); scrim.classList.remove('on'); drawer.setAttribute('aria-hidden','true'); render(); }

// iPad on its side: the order sits beside the page (tablet.css hides the scrim), so the page stays usable under it
const beside = () => drawer.classList.contains('on') && getComputedStyle(scrim).display === 'none';
document.addEventListener('pointerdown', e => { if (beside() && !drawer.contains(e.target) && drawer.contains(document.activeElement)) document.activeElement.blur(); }, true);   // saves what was typed before moving on

// ---------- modals ----------
const openModal = html => { mbody.innerHTML = html; modal.showModal(); };
const closeModal = () => { modal.close(); render(); };

// ---------- shipping prices and discounts (kept in Shopify) ----------
const dState = d => d.startsAt && Date.parse(d.startsAt) > Date.now() ? 'soon' : d.endsAt && Date.parse(d.endsAt) <= Date.now() ? 'off' : 'on';
const dValue = d => d.kind === 'ship' ? 'شحن مجاني' : d.type === 'percent' ? `${d.value}%` : `${egp(d.value)}${d.each ? ' على كل قطعة' : ''}`;
const dNeed = d => d.minQty ? (d.minQty === 2 ? 'من قطعتين' : d.minQty === 1 ? 'من أول قطعة' : `من ${d.minQty} قطع`) : d.minSub ? `من ${egp(d.minSub)}` : 'من غير شرط';
function shopZones() {
  const can = isManager(), when = r => [r.min ? `من ${egp(r.min)}` : '', r.max != null ? `لحد ${egp(r.max)}` : ''].filter(Boolean).join(' ');
  return `<h2>سعر الشحن على العميلة<span class="grow"></span><span class="note">متربط بـ Shopify في الاتجاهين</span></h2>
    <div class="zones">${S.rules().zones.map(z => { const mine = ZONES.filter(b => z.rest || b.govs.some(g => z.govs.includes(g))), c = mine.map(b => b.cost), lo = Math.min(...c), hi = Math.max(...c);
      return `<div class="card zone"><div class="z-h"><b>${z.rest || z.govs.length >= S.govs.length ? 'كل المحافظات' : esc(z.name)}</b>${c.length ? `<span class="z-cost">تكلفة Bosta ${lo === hi ? egp(lo) : `${lo}–${egp(hi)}`}</span>` : ''}</div>
        <div class="z-g">${z.rest || z.govs.length >= S.govs.length ? 'سعر واحد لكل المحافظات' : z.govs.join('، ')}</div>
        ${z.rates.map(r => `<label class="z-f"><span>${z.rates.length > 1 || when(r) ? esc([r.name, when(r)].filter(Boolean).join(' · ')) : 'على العميلة'}</span><input class="sfee num" data-z="${esc(z.id)}" data-r="${esc(r.id)}" type="number" min="0" step="any" value="${esc(r.price)}" ${can ? '' : 'disabled'}><span>ج</span></label>`).join('')}
        ${z.other ? '<div class="note">فيه سعر بالوزن أو من شركة شحن على الموقع، مش بيتحسب هنا.</div>' : ''}</div>`; }).join('') || `<div class="card">${empty('مفيش سعر شحن لمصر على Shopify')}</div>`}</div>`;
}
function discountForm(d = null) {
  openModal(`<form id="df"><div class="m-head"><h3>${d ? `تعديل ${esc(d.title)}` : 'خصم جديد'}</h3><p>بيتطبق لوحده على الموقع وعلى أوردرات السيستم.</p></div>
    <div class="m-body"><label class="f">الاسم (العميلة بتشوفه)</label><input name="title" required maxlength="100" value="${esc(d?.title || '')}">
      <div class="grid2">
        <div><label class="f">نوع الخصم</label><select name="type">${[['percent', 'نسبة %'], ['amount', 'مبلغ ثابت (ج)'], ['ship', 'شحن مجاني']].filter(([k]) => !d || (d.kind === 'ship') === (k === 'ship')).map(([k, t]) => `<option value="${k}" ${k === (d?.kind === 'ship' ? 'ship' : d?.type) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div id="dv"><label class="f">القيمة</label><input name="value" type="number" min="0.01" step="any" class="num" value="${d?.value ?? ''}"></div>
        <div><label class="f">الشرط</label><select name="need"><option value="qty" ${d && !d.minQty ? '' : 'selected'}>أقل عدد قطع</option><option value="sub" ${d?.minSub ? 'selected' : ''}>أقل مبلغ (ج)</option><option value="" ${d && !d.minQty && !d.minSub ? 'selected' : ''}>من غير شرط</option></select></div>
        <div id="dm"><label class="f">من كام</label><input name="min" type="number" min="1" step="any" class="num" value="${d?.minQty || d?.minSub || ''}"></div>
      </div></div>
    <div class="m-foot"><button class="primary">${d ? 'حفظ' : 'شغّل الخصم'}</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  const f = $('#df'), sync = () => { const s = f.type.value === 'ship'; $('#dv').hidden = s; f.value.required = !s; f.value.max = f.type.value === 'percent' ? 100 : ''; $('#dm').hidden = !f.need.value; f.min.required = !!f.need.value; f.min.step = f.need.value === 'qty' ? 1 : 'any'; };
  f.onchange = sync; sync(); $('#cx').onclick = () => modal.close();
  f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('.primary'), ship = f.type.value === 'ship', n = +f.min.value || 0; b.disabled = true;
    try { await S.rulesCall({ action: 'discount', discount: { ...(d && { id: d.id }), title: f.title.value.trim(), kind: ship ? 'ship' : 'cut', type: ship ? undefined : f.type.value, value: ship ? undefined : +f.value.value, minQty: f.need.value === 'qty' ? n : 0, minSub: f.need.value === 'sub' ? n : 0 } });
      closeModal(); toast('اتحفظ هنا وعلى Shopify'); } catch (err) { b.disabled = false; fail(err.message); } };
}

function orderForm(source, edit = null) {
  const opts = S.data().items.filter(i => i.kind !== 'packaging' && (!S.isOff(i) || edit?.lines.some(l => l.sku === i.sku))).map(i => `<option value="${esc(i.sku)}">${esc(i.name)} · ${i.price} ج</option>`).join('');
  const lrow = `<div class="lrow"><select name="sku">${opts}</select><input name="qty" type="number" min="1" value="1" class="num"><button type="button" class="ghost small rm" aria-label="شيل">${icon('x')}</button></div>`;
  openModal(`<form id="of">
    <div class="m-head"><h3>${edit ? `تعديل <span class="en">${esc(edit.no)}</span>` : source==='whatsapp'?'أوردر واتساب جديد':'أوردر موقع'}</h3></div>
    <div class="m-body">
      <div class="seg">
        <label><input type="radio" name="delivery" value="bosta" checked><span><b>شحن Bosta</b><small>توصيل للعنوان</small></span></label>
        <label><input type="radio" name="delivery" value="pickup"><span><b>استلام من عندنا</b><small>من غير شحن</small></span></label>
      </div>
      <div class="grid2">
        <div><label class="f">الاسم</label><input name="name" required></div>
        <div><label class="f">الموبايل</label><input name="phone" class="en" required inputmode="tel" placeholder="01xxxxxxxxx"></div>
        <div class="ship-only"><label class="f">المحافظة</label><select name="gov">${S.govs.map(g=>`<option>${g}</option>`).join('')}</select></div>
        <div><label class="f">الدفع</label><select name="payment"><option value="cod">عند الاستلام</option><option value="xpay">xpay (مدفوع)</option></select></div>
      </div>
      <div class="ship-only"><label class="f">العنوان</label><textarea name="address" rows="2" required placeholder="الحي، الشارع، رقم العمارة"></textarea></div>
      <label class="f">المنتجات</label><div id="lines">${lrow}</div>
      <button type="button" class="ghost small" id="addline">${icon('plus')}منتج تاني</button>
      <label class="f">ملاحظات</label><textarea name="notes" rows="2"></textarea>
      <div class="note" id="warn" style="color:var(--bad)" hidden></div>
    </div>
    <div class="m-foot"><button class="primary">${edit?'حفظ التعديل':'حفظ الأوردر'}</button><button type="button" class="ghost" id="cx">إلغاء</button><span class="sum" id="sum"></span></div>
  </form>`);
  const f = $('#of');
  if (edit) {
    f.delivery.value = edit.delivery || 'bosta'; f.name.value = edit.name; f.phone.value = edit.phone; f.payment.value = edit.payment; f.notes.value = edit.notes || '';
    if (edit.delivery !== 'pickup') { f.gov.value = edit.gov; f.address.value = edit.address; }
    $('#lines').innerHTML = edit.lines.map(() => lrow).join('');
    f.querySelectorAll('.lrow').forEach((r, i) => { r.querySelector('select').value = edit.lines[i].sku; r.querySelector('input').value = edit.lines[i].qty; });
  }
  f.phone.addEventListener('change', () => {
    if (!edit && S.isVrobo(f.phone.value)) fail('العميل ده Vrobo: الأوردر هيستنى ديبوزت');
    if (edit) return; const k = f.phone.value.replace(/\D/g,'').slice(-10); if (k.length < 10) return;
    const c = S.customers().find(c => c.key.slice(-10) === k), last = c?.orders.at(-1); if (!c) return;
    if (!f.name.value.trim()) f.name.value = c.name;
    if (last && last.delivery !== 'pickup' && !f.address.value.trim().replace(/\s*\n\s*/g, '، ')) { f.gov.value = last.gov; f.address.value = last.address; }
    sum(); if (!c.vrobo) toast(`عميلة قديمة · ${c.orders.length} أوردر`);
  });
  const read = () => [...f.querySelectorAll('.lrow')].map(r => ({ sku:r.querySelector('select').value, qty:+r.querySelector('input').value||0 })).filter(l => l.qty>0);
  const sum = () => {
    const pickup = f.delivery.value === 'pickup';
    f.querySelectorAll('.ship-only').forEach(el => el.hidden = pickup); f.address.required = !pickup;
    const p = edit ? S.editPrice(edit.no, read(), f.gov.value, f.delivery.value) : S.priceOf(read().map(l => ({ ...l, price: S.item(l.sku).price })), f.gov.value, f.delivery.value), w = p.noRate && p.gross > 0;
    $('#warn').hidden = !w; $('#warn').textContent = w ? 'المحافظة دي مالهاش سعر شحن، الشحن هيتحسب صفر.' : '';
    $('#sum').innerHTML = `${p.discount ? `<span class="s-off">${esc(p.title || 'خصم')} −${egp(p.discount)}</span> · ` : ''}${pickup ? 'من غير شحن' : p.freeBy || !p.fee ? 'شحن مجاني' : `شحن ${egp(p.fee)}`} · <b>${Number(p.subtotal + p.fee).toLocaleString('en-US')} ج</b>`;
    f.querySelectorAll('.rm').forEach(b => b.style.visibility = f.querySelectorAll('.lrow').length > 1 ? 'visible' : 'hidden');
  };
  f.addEventListener('input', sum); f.addEventListener('change', sum); sum();
  f.addEventListener('click', e => { const rm = e.target.closest('.rm'); if (rm) { rm.parentElement.remove(); sum(); } });
  if (!edit) S.freshRules().then(ch => { if (ch && f.isConnected) { sum(); toast('الأسعار اتحدّثت من Shopify'); } });
  $('#addline').onclick = () => { $('#lines').insertAdjacentHTML('beforeend', lrow); sum(); };
  $('#cx').onclick = () => modal.close();
  f.onsubmit = e => { e.preventDefault(); const pickup = f.delivery.value === 'pickup';
    if (edit) { try { S.editOrder(edit.no, { delivery:f.delivery.value, name:f.name.value.trim(), phone:f.phone.value.trim(), gov:f.gov.value, address:f.address.value.trim().replace(/\s*\n\s*/g, '، '), payment:f.payment.value, notes:f.notes.value, lines:read() }); closeModal(); toast(`اتحفظ. دوس "أكّد التعديل" عشان يوصل Shopify`); openDrawer(edit.no); } catch (err) { fail(err.message); } return; }
    const btn = f.querySelector('button.primary'); btn.disabled = true;
    S.createOrder({ source, delivery:f.delivery.value, name:f.name.value.trim(), phone:f.phone.value.trim(), gov:pickup?'':f.gov.value, address:pickup?'':f.address.value.trim().replace(/\s*\n\s*/g, '، '), payment:f.payment.value, notes:f.notes.value, lines:read() })
      .then(o => { closeModal(); toast(`اتسجل ${o.no}`); }).catch(err => { btn.disabled = false; fail(err.message); }); };
}

// Excel import: pick a file → review every row → create the good ones one by one
function codesBar(tabs) {
  const { found, missing } = codeSearch(), all = [...found.values()], tab = tabs.find(t => t[0] === ordersFilter)[2], here = all.filter(o => tab.includes(o)), away = all.filter(o => !tab.includes(o));
  const li = (t, items) => items.length ? `<p class="note" style="margin:8px 0 0"><b>${t}:</b> ${items.join('، ')}</p>` : '';
  return `<div class="card d-card" id="codes-bar" style="margin:12px 0"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span><b>${here.length}</b> من ${found.size + missing.length} أوردر في "${esc(tabName())}"</span><span class="grow"></span><button class="small" id="codes-x">${icon('x')}امسح البحث</button></div>
    ${li('في حالة تانية', away.map(o => `<bdi>${esc(o.no)}</bdi> (${S.isArchived(o) ? 'الأرشيف' : S.STATUS[o.status]})`))}${li('مش موجود عندنا', missing.map(c => `<bdi>${esc(c)}</bdi>`))}</div>`;
}
function codesForm() {
  openModal(`<form id="cf"><div class="m-head"><h3>بحث بالأكواد في "${esc(tabName())}"</h3><p>أرقام الأوردرات أو أرقام شحنات Bosta. اللي يتلاقى هيظهر لوحده ومتعلّم عليه.</p></div>
    <div class="m-body"><label class="f">الصق الأكواد، كل كود في سطر</label><textarea name="t" rows="5" class="en" dir="ltr" placeholder="#1016"></textarea>
      <label class="f">أو اختار ملف Excel</label><input type="file" id="cx-f" accept=".xlsx,.xls,.csv" aria-label="ملف Excel"><div id="cx-e"></div></div>
    <div class="m-foot"><button class="primary">ابحث</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  $('#cx').onclick = closeModal;
  $('#cf').onsubmit = async e => { e.preventDefault(); const f = e.target, file = $('#cx-f').files[0], err = m => { $('#cx-e').innerHTML = `<p class="x-err">${esc(m)}</p>`; };
    let list = XL.parseCodes(f.t.value);
    if (file) try { list = [...list, ...await XL.readCodes(file)]; } catch (x) { console.error(x); return err(x.message); }
    if (!list.length) return err('اكتب كود واحد على الأقل أو اختار ملف.');
    codes = list; q = ''; Object.assign(fl, { src: '', pay: '', gov: '', range: '' }); kf = -1; tickCodes(); closeModal(); render();
    toast(picked.size ? `لقينا ${picked.size} أوردر واتعلّم عليهم` : `مفيش ولا كود من دول في "${tabName()}"`); };
}

function importForm() {
  openModal(`<div class="m-head"><h3>استيراد طلبات من Excel</h3><p>للأوردرات اللي جاية من الرسايل. كل صف أوردر: اختار المصدر والتوصيل والدفع من القايمة، وتحت كل منتج الكمية.</p></div>
    <div class="m-body"><input type="file" id="xf" accept=".xlsx,.xls,.csv" aria-label="ملف Excel"><p><button type="button" class="ghost small" id="xt">${icon('down')}نزّل النموذج الفاضي</button></p><div id="xp"></div></div>
    <div class="m-foot"><button class="primary" id="xgo" disabled>استيراد</button><button type="button" class="ghost" id="cx">إلغاء</button></div>`);
  const go = $('#xgo'), box = $('#xp'); let rows = [], busy = false;
  const chosen = () => [...box.querySelectorAll('.xr:checked')].map(c => rows[+c.value]);
  const count = () => { const n = chosen().length; go.disabled = busy || !n; go.textContent = n ? `استورد ${n} أوردر` : 'استيراد'; };
  modal.oncancel = e => { if (busy) e.preventDefault(); };
  $('#cx').onclick = () => { if (!busy) closeModal(); };
  $('#xt').onclick = () => XL.template().catch(() => fail('النموذج ما نزلش، جرّب تاني'));
  const paint = () => {
    const bad = rows.filter(r => r.errors.length).length, dup = rows.filter(r => !r.errors.length && r.dup).length;
    box.innerHTML = rows.length ? `<p class="note">${rows.length} صف${bad ? ` · ${bad} فيهم غلط ومش هيتسجلوا` : ''}${dup ? ` · ${dup} ممكن يكونوا مكررين، علّم عليهم لو عايزهم` : ''}</p>
      <div class="x-list">${rows.map((r, i) => `<label class="x-row"><input type="checkbox" class="cb xr" value="${i}" ${r.errors.length ? 'disabled' : r.dup ? '' : 'checked'}><span><b>${esc(r.order.name || '—')}</b> <span class="en">${esc(r.order.phone)}</span>
        <span class="sub-t">صف ${r.row} · ${S.CHANNELS[r.order.via] || '—'} · ${r.order.payment !== 'xpay' && S.isVrobo(r.order.phone) ? '<b>Vrobo، هيستنى ديبوزت</b> · ' : ''}${r.order.lines.map(l => `${esc(S.item(l.sku).name)} ×${l.qty}`).join(' · ') || 'من غير منتجات'} · ${r.order.delivery === 'pickup' ? 'استلام من عندنا' : esc(r.order.gov || '—')} · ${r.order.payment === 'xpay' ? 'xpay · مدفوع' : 'عند الاستلام'}</span>
        ${r.errors.length || r.dup ? `<span class="x-err">${esc([...r.errors, r.dup].filter(Boolean).join(' · '))}</span>` : ''}</span></label>`).join('')}</div>` : '<p class="note">الشيت فاضي.</p>';
    box.querySelectorAll('.xr').forEach(c => c.onchange = count); count();
  };
  $('#xf').onchange = async e => { const file = e.target.files[0]; rows = []; box.innerHTML = ''; count(); if (!file) return;
    try { rows = await XL.readOrders(file); paint(); } catch (err) { console.error(err); box.innerHTML = `<p class="x-err">${esc(err.message)}</p>`; } };
  go.onclick = async () => {
    const list = chosen(); if (busy || !list.length) return;
    busy = true; $('#xf').disabled = $('#cx').disabled = $('#xt').disabled = true; box.querySelectorAll('.xr').forEach(c => c.disabled = true); go.disabled = true;
    const failed = []; let n = 0;
    for (const r of list) { go.textContent = `${++n} من ${list.length}…`; try { await S.createOrder(r.order); } catch (err) { failed.push({ ...r, errors: [], dup: `ما اتسجلش: ${err.message}. اتأكد إنه مش موجود قبل ما تعيد` }); } }
    busy = false; const ok = list.length - failed.length;
    if (!failed.length) { closeModal(); toast(`اتسجل ${ok} أوردر`); return; }
    $('#xf').disabled = $('#cx').disabled = $('#xt').disabled = false; rows = failed; paint(); render(); fail(`اتسجل ${ok}، و${failed.length} ما اتسجلوش`);
  };
}

function adjustForm(sku) {
  const i = S.item(sku), full = i.kind === 'product' && isManager();   // name + price also go to the website
  openModal(`<form id="af"><div class="m-head"><h3 class="en" style="text-align:right">${esc(i.name)}</h3><p>الكمية دلوقتي <span class="num">${i.stock}</span></p></div>
  <div class="m-body">${full ? `<div class="grid2">
    <div><label class="f">اسم المنتج</label><input name="pname" required class="en" value="${esc(i.name)}"></div>
    <div><label class="f">السعر (ج)</label><input name="price" type="number" min="1" step="any" required class="num" value="${esc(i.price)}"></div>
  </div><p class="note">الاسم والسعر والكمية متربطين بـ Shopify: أي تعديل هنا بيسمّع هناك، والعكس.</p>` : ''}<div class="grid2">
    <div><label class="f">نوع التعديل</label><select name="reason"><option value="count">جرد (الكمية الفعلية)</option><option value="manual">إضافة</option><option value="damage">تالف (خصم)</option></select></div>
    <div><label class="f">الرقم (سيبه فاضي لو الكمية زي ما هي)</label><input name="n" type="number" min="0" class="num"></div>
    <div><label class="f">الحد الأدنى للتنبيه</label><input name="min" type="number" min="0" value="${esc(i.min)}" class="num"></div>
  </div></div>
  <div class="m-foot"><button class="primary">حفظ</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  $('#af').onsubmit = e => { e.preventDefault(); const f = e.target, n = +f.n.value, i = S.item(sku);   // fresh: it may have changed from Shopify while the window was open
    if (full) try { S.editItem(sku, { name: f.pname.value === f.pname.defaultValue ? i.name : f.pname.value, price: f.price.value === f.price.defaultValue ? i.price : f.price.value }); } catch (err) { return fail(err.message); }
    const delta = f.n.value === '' ? 0 : f.reason.value==='count' ? n - i.stock : f.reason.value==='damage' ? -n : n;
    if (delta) S.adjustStock(sku, delta, f.reason.value);
    i.min = +f.min.value; S.save(); closeModal(); toast('اتحفظ'); };
}

function productForm() {
  openModal(`<form id="np"><div class="m-head"><h3>منتج جديد</h3></div>
  <div class="m-body"><p class="note">هيتعمل على Shopify كمسودة. ضيف له الصور والوصف هناك، وبعدها انشره.</p><label class="f">اسم المنتج</label><input name="pname" required class="en">
    <div class="grid2"><div><label class="f">السعر (ج)</label><input name="price" type="number" min="1" step="any" required class="num"></div>
    <div><label class="f">الكمية اللي عندك</label><input name="stock" type="number" min="0" value="0" required class="num"></div>
    <div><label class="f">الحد الأدنى للتنبيه</label><input name="min" type="number" min="0" value="100" required class="num"></div></div></div>
  <div class="m-foot"><button class="primary">إضافة</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  $('#np').onsubmit = e => { e.preventDefault(); const f = e.target;
    try { const i = S.addItem({ name: f.pname.value, price: f.price.value, stock: f.stock.value, min: f.min.value }); closeModal(); toast(`اتضاف ${i.name}`); } catch (err) { fail(err.message); } };
}

function batchForm() {
  const opts = S.data().items.filter(i=>i.kind!=='bundle' && !S.isOff(i)).map(i=>`<option value="${esc(i.sku)}">${esc(i.name)}</option>`).join('');
  openModal(`<form id="bf"><div class="m-head"><h3>دفعة تصنيع جديدة</h3></div>
  <div class="m-body"><div class="grid2">
    <div><label class="f">الصنف</label><select name="sku">${opts}</select></div>
    <div><label class="f">الكمية</label><input name="qty" type="number" min="1" required class="num"></div>
    <div><label class="f">المورّد / المصنع</label><input name="supplier"></div>
    <div><label class="f">متوقع يوصل</label>${dateField({ name: 'expected', clear: true })}</div>
    <div><label class="f">التكلفة الإجمالية (اختياري)</label><input name="cost" type="number" min="0" class="num"></div>
  </div></div>
  <div class="m-foot"><button class="primary">حفظ</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  $('#bf').onsubmit = e => { e.preventDefault(); const f = e.target;
    S.addBatch({ sku:f.sku.value, qty:f.qty.value, supplier:f.supplier.value, expected:f.expected.value, cost:f.cost.value }); closeModal(); toast('الدفعة اتسجلت'); };
}

// the batch is on the shelf: write what was really counted, and that goes into stock
function countForm(bt) {
  openModal(`<form id="cnt"><div class="m-head"><h3>عدّ الدفعة</h3></div>
    <div class="m-body"><p class="note" style="margin:0"><span class="en">${esc(S.item(bt.sku).name)}</span> · المطلوب ${bt.qty}</p>
      <label class="f">الكمية اللي اتعدّت فعلًا</label><input name="n" type="number" min="0" step="1" required class="num" value="${esc(bt.qty)}" autofocus></div>
    <div class="m-foot"><button class="primary">ضيفها للمخزون</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  $('#cnt').onsubmit = e => { e.preventDefault(); const n = +e.target.n.value; S.advanceBatch(bt.id, n); closeModal(); render(); toast(`${n} قطعة دخلت المخزون`); };
}

// ---------- customers & service ----------
let cq2 = '', custTag = 'all', supTab = 'followup';

function openCustomer(key) {
  const c = S.customers().find(x => x.key === key); if (!c) return;
  const avg = c.delivered ? Math.round(c.spent / c.delivered) : 0;
  dbody.innerHTML = `
    <div class="d-head"><div class="row"><span class="av" style="width:34px;height:34px">${initial(c.name)}</span><div><h3>${esc(c.name)}</h3><span class="sub-t en" style="font-size:12px;color:var(--text-3)">${esc(c.phone)}</span></div>
      <button class="ghost small x" id="dx" aria-label="قفل">${icon('x')}</button></div>
      <div class="meta">${c.tags.map(([k,t]) => `<span class="tagx">${t}</span>`).join('')}</div></div>
    <div class="d-body">
      <div class="kpis" style="grid-template-columns:repeat(3,1fr)">
        ${kpi('أوردرات', c.orders.length, `${c.delivered} اتسلم`)}${kpi('صرفت', `<span class="num">${c.spent.toLocaleString('en-US')}</span>`, 'ج')}${kpi('المتوسط', `<span class="num">${avg.toLocaleString('en-US')}</span>`, 'ج للأوردر')}
      </div>
      <div class="d-sec"><h4>تواصل</h4><div class="card d-card" style="display:flex;gap:8px;flex-wrap:wrap">
        <a class="btn" style="text-decoration:none" target="_blank" rel="noopener" href="${S.waLink(c.phone)}">${icon('wa')}واتساب</a>
        <button id="c-ticket">${icon('plus')}طلب مرتجع / شكوى</button>
        ${S.phoneKey(c.phone) ? `<button id="c-vrobo">${c.vrobo ? 'شيله من Vrobo' : 'صنّفه Vrobo'}</button>` : ''}</div>
        ${c.vrobo ? '<p class="note" style="margin:8px 0 0">أي أوردر من الرقم ده بيستنى ديبوزت قبل التجهيز.</p>' : ''}</div>
      <div class="d-sec"><h4>ملاحظات</h4><textarea id="c-note" rows="3" placeholder="مقاسها، الريحة المفضلة، أي حاجة تفيد الفريق…">${esc(c.note)}</textarea></div>
      <div class="d-sec"><h4>الأوردرات</h4><div class="card d-card lines-l">
        ${c.orders.slice().reverse().map(o => `<div class="ln click-o" data-no="${esc(o.no)}" style="cursor:pointer"><span><span class="en">${esc(o.no)}</span> <span style="color:var(--text-3)">· ${date(o.createdAt)}</span><span class="sub-t en">${lineTxt(o)}</span></span><span style="text-align:left">${egp(o.total)}<br>${pill(o.status)}</span></div>`).join('')}
      </div></div>
      <div class="d-sec"><h4>عضوة من</h4><p class="note" style="margin:0">${date(c.first)} · آخر أوردر ${ago(c.last)}</p></div>
    </div>`;
  const saveNote = () => S.setCustNote(c.key, $('#c-note').value.trim());
  $('#c-note').onchange = () => { saveNote(); toast('الملاحظة اتحفظت'); };
  $('#dx').onclick = () => { saveNote(); hideDrawer(); };
  scrim.onclick = () => { saveNote(); hideDrawer(); };
  $('#c-vrobo') && ($('#c-vrobo').onclick = () => { saveNote(); toggleVrobo(c.phone, () => openCustomer(key)); });
  $('#c-ticket').onclick = () => ticketForm(c.orders.at(-1).no);
  dbody.querySelectorAll('.click-o').forEach(el => el.onclick = () => { saveNote(); drawer.classList.add('swap'); openDrawer(el.dataset.no); requestAnimationFrame(() => drawer.classList.remove('swap')); });
  drawer.classList.add('on'); scrim.classList.add('on'); drawer.setAttribute('aria-hidden','false');
}

function ticketForm(orderNo = '') {
  const orders = S.data().orders.filter(o => o.status !== 'cancelled');
  openModal(`<form id="tf"><div class="m-head"><h3>طلب جديد</h3></div>
  <div class="m-body">
    <label class="f">الأوردر</label><select name="orderNo" required>${orders.map(o => `<option value="${esc(o.no)}" ${o.no===orderNo?'selected':''}>${esc(o.no)} · ${esc(o.name)}</option>`).join('')}</select>
    <div class="grid2">
      <div><label class="f">النوع</label><select name="type">${Object.entries(S.TICKET_TYPE).map(([k,v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div><label class="f">السبب</label><select name="reason"><option>الريحة مش عاجباها</option><option>المنتج وصل تالف</option><option>وصلها منتج غلط</option><option>حساسية</option><option>التوصيل اتأخر</option><option>أخرى</option></select></div>
    </div>
    <label class="f">تفاصيل</label><textarea name="note" rows="3"></textarea>
  </div>
  <div class="m-foot"><button class="primary">حفظ</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  if (!orders.length) { $('#tf .m-body').innerHTML = empty('مفيش أوردرات', 'لازم يبقى فيه أوردر الأول.'); }
  $('#cx').onclick = () => modal.close();
  $('#tf').onsubmit = e => { e.preventDefault(); const f = e.target; if (!f.orderNo) return;
    const to = S.data().orders.find(o => o.no === f.orderNo.value);
    if (['return', 'exchange'].includes(f.type.value) && to && S.canRet(to)) { const no = to.no, type = f.type.value, reason = f.reason.value; modal.close(); return RT.form(no, type, rtUi(), { reason }); }
    const t = S.addTicket({ orderNo: f.orderNo.value, type: f.type.value, reason: f.reason.value, note: f.note.value.trim() });
    supTab = 'tickets'; closeModal(); toast(`طلب #${esc(t.id)} اتسجل`); };
}

let teamCache = null;
function inviteForm() {
  openModal(`<form id="if"><div class="m-head"><h3>دعوة شخص للفريق</h3></div>
  <div class="m-body"><div class="grid2">
    <div><label class="f">الاسم</label><input name="name" required></div>
    <div><label class="f">الإيميل</label><input name="email" type="email" required class="en"></div>
    <div><label class="f">الدور</label><select name="role">${Object.entries(ROLE).map(([k,v]) => `<option value="${k}" ${k==='confirm'?'selected':''}>${v}</option>`).join('')}</select></div>
  </div><p class="note" id="imsg" role="alert"></p></div>
  <div class="m-foot"><button class="primary">ابعت الدعوة</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  $('#if').onsubmit = async e => { e.preventDefault(); const f = e.target, b = f.querySelector('.primary'); b.disabled = true;
    try { const r = await S.teamAdmin({ action:'invite', email:f.email.value, name:f.name.value, role:f.role.value });
      teamCache = null; closeModal(); toast(r.sent === 'invite' ? 'الدعوة اتبعتت' : 'عنده حساب قبل كده، فبعتناله لينك باسورد جديد'); }
    catch (err) { $('#imsg').textContent = err.message; b.disabled = false; } };
}

let auditCache = null, auditF = { actor:'', collection:'' };
const AR = { calls:'مكالمات من غير رد', team:'ملاحظات التيم', test:'تجربة', status:'الحالة', assignee:'المسؤول', tracking:'رقم الشحنة', returnReason:'سبب المرتجع', cancelReason:'سبب الإلغاء', notes:'الملاحظات', paid:'التحصيل', address:'العنوان', gov:'المحافظة', phone:'الموبايل', name:'الاسم', stock:'الكمية', min:'الحد الأدنى', fee:'السعر', done:'خلص', body:'النص', v:'القيمة', payment:'الدفع', total:'الإجمالي', lines:'المنتجات', deposit:'الديبوزت', rets:'مرتجع وتبديل', swap:'أوردر تبديل' };
const fmt = v => Array.isArray(v) ? (v.at(-1)?.text ? esc(v.at(-1).text) : String(v.length)) : v === null || v === undefined || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'آه' : 'لأ') : typeof v === 'object' ? '…' : esc(String(v));
function changed(o = {}, n = {}) { return Object.keys({ ...o, ...n }).filter(k => !['events','deliveredAt'].includes(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k])); }
function describe(r) {
  const o = r.old_data || {}, n = r.new_data || {}, c = r.collection;
  if (c === 'team') return ({ invite:`دعوة <b>${esc(n.name||r.record_id)}</b> كـ ${ROLE[n.role]||''}`, reset:`لينك باسورد جديد لـ <span class="en">${esc(r.record_id)}</span>`,
    deactivate:`إيقاف <span class="en">${esc(r.record_id)}</span>`, activate:`تشغيل <span class="en">${esc(r.record_id)}</span>`,
    setRole:`دور <span class="en">${esc(r.record_id)}</span>: ${ROLE[n.from]||'—'} ← ${ROLE[n.role]||''}`, delete:`مسح <span class="en">${esc(r.record_id)}</span>` })[r.action] || r.action;
  if (c === 'orders') {
    if (r.action === 'insert') return `أوردر جديد <b class="en">${esc(n.no)}</b> · ${esc(n.name)} · ${egp(n.total)}`;
    if (o.status !== n.status) return `<b class="en">${esc(n.no)}</b>: ${S.STATUS[o.status]} ← ${S.STATUS[n.status]}${n.returnReason && o.returnReason !== n.returnReason ? ` (${esc(n.returnReason)})` : ''}`;
    return `<b class="en">${esc(n.no || o.no)}</b>: ` + changed(o, n).map(k => `${AR[k]||k} ${fmt(o[k])} ← ${fmt(n[k])}`).join('، ');
  }
  if (c === 'items') return `<span class="en">${esc(n.name||o.name)}</span>: ` + changed(o, n).map(k => `${AR[k]||k} ${fmt(o[k])} ← ${fmt(n[k])}`).join('، ');
  if (c === 'rates') return `شحن ${esc(n.gov)}: ${fmt(o.fee)} ← ${fmt(n.fee)}`;
  if (c === 'checklist') return `${n.done ? 'خلّص' : 'رجّع'} "${esc(n.title)}"`;
  if (c === 'templates') return `عدّل رد "${esc(n.title)}"`;
  if (c === 'tickets') return r.action === 'insert' ? `طلب #${esc(n.id)} (${S.TICKET_TYPE[n.type]}) لـ <span class="en">${esc(n.orderNo)}</span>` : `طلب #${esc(n.id)}: ${S.TICKET[o.status]} ← ${S.TICKET[n.status]}`;
  if (c === 'batches') return r.action === 'insert' ? `دفعة #${esc(n.id)}: <span class="en">${esc(S.item(n.sku)?.name||n.sku)}</span> × ${esc(n.qty)}` : `دفعة #${esc(n.id)}: ${S.BATCH[o.status]} ← ${S.BATCH[n.status]}`;
  if (c === 'profiles') return r.actor?.toLowerCase() === r.record_id ? 'عدّل حسابه' : `عدّل حساب <span class="en">${esc(r.record_id)}</span>`;
  if (c === 'leaves') return `إجازة ${esc(n.v?.name)}: ${esc(n.v?.from === n.v?.to ? n.v?.from : `${n.v?.from} لحد ${n.v?.to}`)} · ${n.v?.status === 'off' ? 'اتلغت' : LEAVE[n.v?.status]?.[0] || ''}`;
  if (c === 'custNotes') return `ملاحظة على عميلة <span class="en">${esc(r.record_id)}</span>`;
  if (c === 'vrobo') return `${n.v ? 'صنّف العميل' : 'شال العميل'} <span class="en">0${esc(r.record_id)}</span> ${n.v ? 'Vrobo' : 'من Vrobo'}`;
  if (c === 'followed') return `متابعة 14 يوم اتبعتت لـ <span class="en">${esc(r.record_id)}</span>`;
  if (c === 'moves') return `حركة مخزون <span class="en">${esc(S.item(n.sku)?.name||n.sku)}</span> ${n.delta > 0 ? '+' : ''}${n.delta}`;
  return `${r.action} ${esc(c)} ${esc(r.record_id)}`;
}
function auditDetail(id) {
  const r = auditCache.find(x => x.id === id); if (!r) return;
  const o = r.old_data || {}, n = r.new_data || {};
  const keys = r.collection === 'team' ? Object.keys(n) : ['profiles','leaves'].includes(r.collection) ? [] : changed(o, n);
  openModal(`<div class="m-head"><h3>${describe(r)}</h3><p></p></div>
    <div class="m-body"><dl class="kv" style="margin-bottom:12px"><dt>مين</dt><dd class="en">${esc(r.actor)}</dd><dt>إمتى</dt><dd>${time(r.at)}</dd></dl>
    ${keys.length ? `<div class="card table"><table><thead><tr><th>الخانة</th><th>قبل</th><th>بعد</th></tr></thead><tbody>
      ${keys.map(k => `<tr><td>${AR[k]||esc(k)}</td><td>${fmt(o[k])}</td><td>${fmt(n[k])}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>
    <div class="m-foot"><button class="primary" id="cx">تمام</button></div>`);
  $('#cx').onclick = () => modal.close();
}

// ---------- finance math ----------
let finMonth = today().slice(0, 7);   // a whole month (2026-12) or one day (2026-12-28)
const BUNDLE_PARTS = { TRIO: { RC250: 1, WM250: 1, WV250: 1 } };
const unitCost = sku => BUNDLE_PARTS[sku] ? Object.entries(BUNDLE_PARTS[sku]).reduce((s, [k, n]) => s + n * (+S.finCosts()[k] || 0), 0) : (+S.finCosts()[sku] || 0);
const packFor = sku => (+S.finCosts().pack || 0) + (sku === 'TRIO' ? (+S.finCosts().triobox || 0) : 0);
const offOf = o => Math.max(0, Math.round(((o.lines || []).reduce((t, l) => t + (+l.price || 0) * l.qty, 0) - (+o.subtotal || 0)) * 100) / 100);   // what the discount took off
const zoneOf = gov => ZONES.find(z => z.govs.includes(gov));
function finCalc(m) {
  const inM = v => inPeriod(v, m), os = S.data().orders.filter(o => !S.isTest(o));
  const delivered = os.filter(o => o.status === 'delivered' && inM(o.deliveredAt || o.createdAt));
  const shippedOs = os.filter(o => o.delivery !== 'pickup' && o.tracking && inM(o.createdAt));
  const returnedOs = os.filter(o => (o.status === 'returned' || S.retsOf(o).some(r => r.status === 'back')) && o.tracking && inM(o.createdAt));
  const counted = os.filter(o => S.earned(o) && inM(o.deliveredAt || o.createdAt));   // delivered, plus what stayed with us from orders returned later
  const revenue = counted.reduce((s, o) => s + S.netOf(o), 0);
  let cogs = 0, pack = 0;
  counted.forEach(o => { if (S.spentLines(o).length) pack += +S.finCosts().pack || 0; S.spentLines(o).forEach(l => { cogs += unitCost(l.sku) * l.qty; if (l.sku === 'TRIO') pack += (+S.finCosts().triobox || 0) * l.qty; }); });
  const ship = shippedOs.reduce((s, o) => s + (zoneOf(o.gov)?.cost || 0), 0);
  const ret = returnedOs.reduce((s, o) => s + (zoneOf(o.gov)?.ret || 0), 0);
  const codFee = Math.round(delivered.filter(o => o.payment === 'cod').reduce((s, o) => s + Math.max(0, S.codOf(o) - 2000) * .01, 0));
  const exp = S.finList('fin_expenses').filter(e => inM(e.date)).reduce((s, e) => s + (+e.amount || 0), 0);
  const costs = Math.round(cogs + pack + ship + ret + codFee + exp);
  const pending = os.filter(S.owedByBosta);
  return { delivered, revenue: Math.round(revenue), cogs: Math.round(cogs), pack: Math.round(pack), ship, shipped: shippedOs.length, ret, returned: returnedOs.length, codFee, exp, costs,
    net: Math.round(revenue - costs), pending, pendingCod: pending.reduce((s, o) => s + S.codOf(o), 0) };
}
const EXP_CATS = ['تصنيع', 'تغليف', 'إعلانات', 'شحن', 'اشتراكات', 'تصوير ومحتوى', 'أخرى'];
function expenseForm() {
  openModal(`<form id="ef"><div class="m-head"><h3>مصروف جديد</h3><p></p></div><div class="m-body"><div class="grid2">
    <div><label class="f">التاريخ</label>${dateField({ name: 'date', value: today() })}</div>
    <div><label class="f">البند</label><select name="category">${EXP_CATS.map(c => `<option>${c}</option>`).join('')}</select></div>
    <div><label class="f">المبلغ</label><input name="amount" type="number" step="0.01" required class="num"></div>
    <div><label class="f">ملاحظة</label><input name="note"></div></div></div>
    <div class="m-foot"><button class="primary">حفظ</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  $('#cx').onclick = () => modal.close();
  $('#ef').onsubmit = e => { e.preventDefault(); const f = e.target; S.addExpense({ date:f.date.value, category:f.category.value, amount:f.amount.value, note:f.note.value.trim() }); closeModal(); toast('المصروف اتسجل'); };
}
function settlementForm() {
  const pend = finCalc(finMonth).pending;
  openModal(`<form id="sf"><div class="m-head"><h3>تحويل من Bosta</h3><p></p></div><div class="m-body">
    ${pend.length ? `<div class="card" style="max-height:260px;overflow:auto">${pend.map(o => `<label class="check"><input type="checkbox" class="so" value="${esc(o.no)}" data-t="${S.codOf(o)}" checked><span class="en">${esc(o.no)}</span><span>${esc(o.name)}</span><span class="area">${egp(S.codOf(o))}</span></label>`).join('')}</div>` : empty('مفيش أوردرات مستنية تحويل')}
    <div class="grid2"><div><label class="f">تاريخ التحويل</label>${dateField({ name: 'date', value: today() })}</div>
    <div><label class="f">المبلغ اللي وصل فعلًا</label><input name="amount" type="number" step="0.01" required class="num" id="samt"></div></div>
    <label class="f">ملاحظة</label><input name="note" placeholder="رقم التحويل أو أي فرق">
    <p class="note" id="sdiff" style="margin-top:8px"></p></div>
    <div class="m-foot"><button class="primary" ${pend.length ? '' : 'disabled'}>حفظ</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  const sum = () => [...mbody.querySelectorAll('.so:checked')].reduce((s, c) => s + +c.dataset.t, 0);
  const upd = () => { const exp = sum(), got = +$('#samt').value || 0; $('#sdiff').textContent = `المتوقع ${exp.toLocaleString('en-US')} ج${got && got !== exp ? ` · فرق ${(got - exp).toLocaleString('en-US')} ج (شحن ورسوم Bosta بتتخصم من التحويل)` : ''}`; };
  mbody.querySelectorAll('.so').forEach(c => c.onchange = upd); $('#samt').oninput = upd; $('#samt').value = sum(); upd();
  $('#cx').onclick = () => modal.close();
  $('#sf').onsubmit = e => { e.preventDefault(); const f = e.target, nos = [...mbody.querySelectorAll('.so:checked')].map(c => c.value);
    if (!nos.length) return; S.addSettlement({ date:f.date.value, amount:f.amount.value, orders:nos, note:f.note.value.trim() }); closeModal(); toast(`اتسجل تحويل ${nos.length} أوردر`); };
}

// ---------- Ctrl + click (or the middle button): open it in a new tab ----------
// A link is a page plus what to show in it: #orders?no=#1020. It only ever opens things; it never saves or changes anything.
const hashView = () => location.hash.slice(1).split('?')[0];
const FORMS = ['new-wa', 'new-web', 'new-prod', 'new-batch', 'new-ticket', 'add-exp', 'add-set', 'invite', 'o-import', 'o-codes', 'd-new'];
const linkTo = (v, p = {}) => { const s = new URLSearchParams(Object.entries(p).filter(([, x]) => x)).toString(); return `${v}${s ? `?${s}` : ''}`; };
const orderLink = no => linkTo(canSee('orders') ? 'orders' : lastView, { no });
function linkOf(target) {
  const el = target.closest?.('button,a,input,select,textarea,label,.sel,[data-go],tr,.click-o,.cmdk-it'); if (!el) return '';
  const d = el.dataset;
  if (el.matches('.cmdk-it')) return citems[+d.i]?.[6] || '';
  if (el.matches('#nav a[data-view]:not(.soon)')) return d.view;
  if (d.go) { const [v, f] = d.go.split(':'); return linkTo(v, { f }); }
  if (el.matches('tr.cust')) return linkTo('customers', { cust: d.key });
  if (el.matches('tr.au')) return linkTo('audit', { au: d.id, who: auditF.actor, col: auditF.collection });
  if (el.matches('tr.click,.click-o')) return d.no ? orderLink(d.no) : '';
  if (el.matches('.tabs button[data-f]')) return linkTo(lastView, { f: d.f });
  if (d.ct) return linkTo('customers', { ct: d.ct });
  if (d.st) return linkTo('support', { st: d.st });
  if (el.matches('.adj')) return linkTo('inventory', { sku: d.sku });
  if (el.matches('.d-edit')) return linkTo('discounts', { disc: d.id });
  if (el.matches('.new-wa')) return linkTo(lastView, { form: 'new-wa' });
  return FORMS.includes(el.id) ? linkTo(lastView, { form: el.id, st: lastView === 'support' ? supTab : '' }) : '';
}
const openTab = link => window.open(`${location.pathname}#${link}`, '_blank', 'noopener');
const newTab = e => { const link = linkOf(e.target); if (!link) return; e.preventDefault(); e.stopPropagation(); if (e.type !== 'mousedown') openTab(link); };
document.addEventListener('click', e => { if (e.ctrlKey || e.metaKey) newTab(e); }, true);
document.addEventListener('auxclick', e => { if (e.button === 1) newTab(e); }, true);
document.addEventListener('mousedown', e => { if (e.button === 1) newTab(e); }, true);   // no scrolling cursor on the middle button
// a page opened from such a link: show the page, then open what it asks for, once
function route() {
  if (beside()) $('#dx')?.click();
  const [v, qs] = location.hash.slice(1).split('?'), p = Object.fromEntries(new URLSearchParams(qs || ''));
  if (qs) history.replaceState(null, '', `#${v}`);
  if (p.f === 'archive') { p.f = 'a-all'; history.replaceState(null, '', '#archive'); }   // links from before the archive had its own page
  if (p.f) { ordersFilter = p.f; codes = null; picked.clear(); }
  if (p.ct) custTag = p.ct;
  if (p.st) supTab = p.st;
  if (p.au) { auditF.actor = p.who || ''; auditF.collection = p.col || ''; auditCache = null; }
  render();
  if (p.no) return S.data().orders.some(o => o.no === p.no) ? openDrawer(p.no) : fail(`${p.no} مش موجود`);
  if (p.cust) return openCustomer(p.cust);
  const id = x => CSS.escape(x), sel = p.sku ? `.adj[data-sku="${id(p.sku)}"]` : p.disc ? `.d-edit[data-id="${id(p.disc)}"]` : p.au ? `tr.au[data-id="${id(p.au)}"]` : FORMS.includes(p.form) ? `#${p.form}` : '';
  // press the same button the person would: what their role can't see stays closed. Some lists arrive a moment later
  const tap = n => { const b = document.querySelector(sel); if (b) b.click(); else if (n) setTimeout(tap, 200, n - 1); };
  if (sel) tap(p.au ? 40 : 5);
}

// ---------- router ----------
let lastView = null, kf = -1;
function render() {
  let v = views[hashView()] ? hashView() : 'today';
  if (!canSee(v)) v = 'today';
  const changed = v !== lastView; lastView = v;
  if (['orders', 'archive'].includes(v) && inArchive() !== (v === 'archive')) {   // a search or filter from one list must not hide orders in the other
    ordersFilter = v === 'archive' ? 'a-all' : 'open'; q = ''; codes = null; picked.clear(); limit = 50; Object.assign(fl, { src: '', pay: '', gov: '', range: '', late: '', mine: '', sort: 'new' }); }
  renderNav(v);
  $('#crumbs').innerHTML = `<span>Velvina · </span><b>${TITLES[v]}</b>`;
  $('#top-actions').innerHTML = `<button class="cmd-trigger" id="cmd-open" aria-label="بحث">${icon('search')}<span>دوّر أو نفّذ أمر</span><kbd>⌘K</kbd></button>
    <button class="primary" id="new-wa">${icon('plus')}أوردر <kbd>N</kbd></button><button class="me-top" id="me-top" aria-label="حسابي">${face(S.myEmail(), meName() || 'ف')}</button>`;
  $('#me-top').onclick = () => location.hash = 'me'; paintMe();
  const y = scrollY;
  view.innerHTML = views[v]();
  if (changed) { kf = -1; view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); countUp(); scrollTo(0,0); }
  else { view.classList.remove('enter'); scrollTo(0, y); }
  bind(); placeInd(!changed); paintKf(); renderBulk();
}

function countUp() {
  view.querySelectorAll('[data-count]').forEach(el => {
    const to = +el.dataset.count; if (!to) return;
    const t0 = performance.now(), dur = 520;
    const tick = t => { const p = Math.min(1, (t - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}

function placeInd(animate) {
  const tabs = view.querySelector('.tabs'); if (!tabs) return;
  const ind = tabs.querySelector('.ind'), on = tabs.querySelector('button.on'); if (!on) return;
  tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;   // the open tab stays in sight
  if (!animate) ind.style.transition = 'none';
  ind.style.transform = `translateX(${on.offsetLeft}px)`; ind.style.width = on.offsetWidth + 'px';
  if (!animate) requestAnimationFrame(() => ind.style.transition = '');
}

// the font arriving late or a resize moves the tabs under the highlight
document.fonts?.addEventListener('loadingdone', () => placeInd());
addEventListener('resize', () => placeInd());

// keyboard row focus
const rowsEls = () => [...view.querySelectorAll('tr.click')];
function paintKf(scroll) {
  const rs = rowsEls(); rs.forEach(r => r.classList.remove('kf'));
  if (kf >= rs.length) kf = rs.length - 1;
  if (kf >= 0 && rs[kf]) { rs[kf].classList.add('kf'); if (scroll) rs[kf].scrollIntoView({ block:'nearest', behavior:'smooth' }); }
}

// test orders stay in the lists with a tag, and out of finance, reports, shipping rates and customers
async function markTest(nos, on) {
  if (on && !await ask(`${nos.length > 1 ? `${nos.length} أوردر يبقوا` : `${nos[0]} يبقى`} تجربة؟ هيخرج من المالية والتقارير ونسب الشحن والعملاء، ويفضل ظاهر في الطلبات.`, { ok: 'تجربة' })) return;
  const done = S.setTest(nos, on); if (!done.length) return;
  picked.clear(); render(); if (curNo && done.includes(curNo)) openDrawer(curNo);
  toast(`${done.length > 1 ? `${done.length} أوردر` : done[0]} ${on ? 'اتعلّم تجربة' : 'رجع أوردر حقيقي'}`, { action: ['تراجع', () => { S.setTest(done, !on); render(); if (curNo && done.includes(curNo)) openDrawer(curNo); toast('اترجع زي ما كان'); }] });
}
// move finished orders to the archive or back, with undo
function archive(nos, on) {
  const done = S.setArchived(nos, on); if (!done.length) return;
  render(); toast(`${done.length > 1 ? `${done.length} أوردر` : done[0]} ${on ? 'اتنقل للأرشيف' : 'رجع من الأرشيف'}`, { action: ['تراجع', () => { S.setArchived(done, !on); render(); toast('اترجع زي ما كان'); }] });
}

// bulk actions
const BULK = { confirmed:'أكّدهم', postponed:'أجّلهم', vrobo:'وقّفهم لحد الديبوزت', awb:'البوالص جاهزة', packing:'ابدأ التجهيز', handed_to_bosta:'سلّمهم لـ Bosta', in_transit:'في الطريق', ready_pickup:'جاهزين للاستلام', delivered:'سجّلهم متسلمين', failed:'سجّل فشل التوصيل', returned:'سجّلهم مرتجع', cancelled:'الغيهم' };
function renderBulk() {
  const b = $('#bulk'), list = S.data().orders.filter(o => picked.has(o.no));
  if (!list.length) { b.classList.remove('on'); return; }
  const common = list.map(o => S.nextFor(o)).reduce((a, n) => a.filter(s => n.includes(s)));
  const bostaOK = S.cloud && list.every(o => o.delivery !== 'pickup' && ['awb','packing'].includes(o.status)) && list.some(o => !o.tracking);
  const awbOK = S.cloud && list.every(o => o.tracking);
  const shown = common.filter(s => s !== 'editing' && !(S.cloud && s === 'handed_to_bosta' && list.some(o => !o.tracking)) && !(s === 'confirmed' && list.some(o => ['editing', 'vrobo'].includes(o.status))));   // edits and deposits are confirmed one by one
  b.innerHTML = `<span class="n">${list.length} مختار</span>${shown.map(s => `<button class="small" data-bulk="${s}">${s === 'awb' && S.cloud && list.some(o => !o.tracking) ? 'اعمل البوالص' : BULK[s] || S.STATUS[s]}</button>`).join('')}
    <button class="small" data-bulk="pack">قايمة التجهيز</button>${bostaOK?'<button class="small primary" data-bulk="bosta">اعمل البوالص</button>':''}${awbOK?'<button class="small" data-bulk="labels">اطبع البوالص</button>':''}
    ${list.every(S.canArchive)?'<button class="small" data-bulk="archive">انقل للأرشيف</button>':''}${list.every(S.isArchived)?'<button class="small" data-bulk="unarchive">رجّع من الأرشيف</button>':''}
    ${!isManager() ? '' : list.every(S.isTest) ? '<button class="small" data-bulk="real">أوردرات حقيقية</button>' : '<button class="small" data-bulk="test">علّمهم تجربة</button>'}
    <button class="small" data-bulk="clear" aria-label="إلغاء">${icon('x')}</button>`;
  b.classList.add('on');
  b.querySelectorAll('[data-bulk]').forEach(x => x.onclick = async () => {
    const to = x.dataset.bulk;
    if (to === 'clear') { picked.clear(); render(); return; }
    if (to === 'archive' || to === 'unarchive') { picked.clear(); archive(list.map(o => o.no), to === 'archive'); return; }
    if (to === 'test' || to === 'real') return markTest(list.map(o => o.no), to === 'test');
    if (to === 'pack') { printPacking(list); return; }
    if (to === 'labels') { toast('بنجيب البوالص…'); awbPdf(list.map(o => o.no)).catch(e => fail(e.message)); return; }
    if (to === 'bosta' || (to === 'awb' && S.cloud && list.some(o => !o.tracking))) { list.forEach(o => { if (to === 'awb' && o.tracking) S.setStatus(o.no, 'awb'); }); makeLabels(list); return; }
    const why = to === 'cancelled' ? await askCancel(list) : 'أخرى'; if (!why) return;
    if ((['failed','returned'].includes(to) || (to === 'delivered' && S.cloud)) && !await ask(`${S.STATUS[to]} لـ ${list.length} أوردر؟${to === 'delivered' ? ' هيتسجلوا متسلمين ومدفوعين على Shopify، ومفيش تراجع.' : ''}`, { danger: to !== 'delivered' })) return;
    if (['cancelled', 'returned'].includes(to) && S.cloud) {
      const bad = [], warns = []; let k = 0; b.querySelectorAll('button').forEach(x => x.disabled = true);
      for (const o of list) { toast(`${++k} من ${list.length}…`); try { mine(o.no); const w = await (to === 'returned' ? S.returnOrder : S.cancelOrder)(o.no, why); if (w) warns.push(`${o.no}: ${w}`); } catch (err) { bad.push(`${o.no}: ${err.message}`); } }
      picked.clear(); render(); const msg = [`${list.length - bad.length} ← ${S.STATUS[to]}`, ...bad, ...warns].join(' · '); bad.length || warns.length ? fail(msg) : toast(msg); return;
    }
    let n = 0; list.forEach(o => { try { S.setStatus(o.no, to, to==='returned'?{returnReason:'أخرى'}:to==='cancelled'?{cancelReason:why}:{}); n++; } catch {} });
    picked.clear(); render(); toast(`${n} أوردر ← ${S.STATUS[to]}`);
  });
}

// labels as one PDF. The tab is opened by the click itself, before the wait: opened later, Chrome would block it
async function awbPdf(nos) {
  const win = window.open('', '_blank');
  try {
    const { pdf } = await S.bostaCall('awb', nos[0], { nos });
    const bytes = Uint8Array.from(atob(pdf.replace(/^data:.*?base64,/, '')), c => c.charCodeAt(0)), url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    win ? win.location = url : fail('الكروم منع فتح البوليصة. اسمح بالنوافذ للموقع ده وجرّب تاني');
  } catch (e) { win?.close(); throw e; }
}
// make the Bosta label: each order gets its number and moves to "awb" together, or stays where it is with the reason
let making = false;
async function makeLabels(list) {
  const todo = list.filter(o => !o.tracking); if (making) return;
  if (!todo.length) return toast('كلهم ليهم أرقام بوالص');
  const cod = todo.filter(o => o.payment === 'cod' && !o.paid).reduce((s, o) => s + S.codOf(o), 0);
  const sw = todo.filter(o => o.swap).map(o => o.no);
  if (sw.length && !await ask(`${sw.join('، ')} تبديل. البوليصة دي بتوصّل الجديد بس، والمندوب مش هياخد القديم. تكمّل؟`)) return;
  if (!await ask(`نعمل ${todo.length === 1 ? `بوليصة Bosta لـ ${todo[0].no}` : `${todo.length} بوليصة على Bosta`}؟ دي شحنة حقيقية.${cod ? ` المندوب هيحصّل ${cod} ج.` : ''}`, { ok: 'اعمل' })) return;
  const ok = [], bad = [], stay = e => e.preventDefault(); let k = 0;
  making = true; addEventListener('beforeunload', stay);
  for (const o of todo) { toast(`بنعمل البوليصة ${++k} من ${todo.length}…`); mine(o.no);
    try { const r = await S.bostaCall('create', o.no); ok.push([o.no, r.tracking]); } catch (e) { bad.push([o.no, e.message]); } }
  making = false; removeEventListener('beforeunload', stay);
  picked.clear(); render(); if (curNo) openDrawer(curNo);
  openModal(`<div class="m-head"><h3>${ok.length ? `اتعملت ${ok.length} بوليصة` : 'البوليصة ما اتعملتش'}</h3></div>
    <div class="m-body">${bad.length ? `<p style="color:var(--bad);margin:0 0 6px">${bad.length} ما اتعملوش، وفضلوا في مكانهم:</p>${bad.map(([n, m]) => `<div class="note"><bdi class="en">${esc(n)}</bdi>: ${esc(m)}</div>`).join('')}<br>` : ''}
      ${ok.map(([n, t]) => `<div class="note"><bdi class="en">${esc(n)}</bdi>: رقم البوليصة <bdi class="en">${esc(t)}</bdi></div>`).join('')}</div>
    <div class="m-foot">${ok.length ? `<button class="primary" id="lb-print">${icon('print')}اطبع ${ok.length === 1 ? 'البوليصة' : 'البوالص'}</button>` : ''}<button class="ghost" id="cx">قفل</button></div>`);
  $('#cx').onclick = () => modal.close();
  $('#lb-print') && ($('#lb-print').onclick = async e => { const b = e.currentTarget; b.disabled = true; try { await awbPdf(ok.map(x => x[0])); } catch (err) { fail(err.message); } b.disabled = false; });
}

// ---------- command palette ----------
const cmdk = $('#cmdk'), cq = $('#cmdk-q'), cl = $('#cmdk-list');
let citems = [], cidx = 0;
const CMD_LINK = { 'أوردر واتساب جديد': () => linkTo(lastView, { form: 'new-wa' }), 'دفعة تصنيع جديدة': () => linkTo('inventory', { form: 'new-batch' }), 'طلب مرتجع / استبدال / شكوى': () => linkTo('support', { form: 'new-ticket', st: 'tickets' }) };
function commands() {
  const go = (v, f) => Object.assign(() => { if (f) { ordersFilter = f; codes = null; picked.clear(); } location.hash = v; if (hashView() === v) render(); }, { link: linkTo(v, { f }) });
  return [
    ['إجراءات', 'plus', 'أوردر واتساب جديد', () => orderForm('whatsapp'), ['N']],
    ['إجراءات', 'plus', 'أوردر موقع (تجريبي)', () => orderForm('shopify')],
    ['إجراءات', 'inventory', 'دفعة تصنيع جديدة', () => { location.hash = 'inventory'; setTimeout(batchForm, 50); }],
    ['انتقال', 'today', 'النهارده', go('today'), ['G','T']],
    ['انتقال', 'orders', 'الطلبات', go('orders'), ['G','O']],
    ['انتقال', 'orders', 'الطلبات · مستني تأكيد', go('orders','new')],
    ['انتقال', 'orders', 'الطلبات · جاهز للاستلام', go('orders','ready_pickup')],
    ['انتقال', 'archive', 'الأرشيف', go('archive')],
    ['انتقال', 'shipping', 'الشحن', go('shipping'), ['G','S']],
    ['انتقال', 'inventory', 'المخزون', go('inventory'), ['G','I']],
    ...(isManager() ? [['انتقال', 'team', 'الفريق', go('team')], ['انتقال', 'audit', 'السجل', go('audit')]] : []),
    ['انتقال', 'customers', 'العملاء', go('customers'), ['G','C']],
    ['انتقال', 'support', 'خدمة العملاء', go('support'), ['G','H']],
    ['انتقال', 'reviews', 'التقييمات', go('reviews')],
    ['إجراءات', 'support', 'طلب مرتجع / استبدال / شكوى', () => ticketForm()],
    ['مساعدة', 'support', 'اختصارات الكيبورد', showKeys, ['?']],
  ].filter(c => c[0] === 'مساعدة' || !(c[1] in views) || canSee(c[1])).map(c => { c[6] = c[3].link || CMD_LINK[c[2]]?.() || ''; return c; });
}
function cmdRender() {
  const t = cq.value.trim().toLowerCase();
  const cmds = commands().filter(c => !t || c[2].toLowerCase().includes(t));
  const ords = t ? S.data().orders.filter(o => [o.no,o.name,o.phone].join(' ').toLowerCase().includes(t)).slice(0,6)
    .map(o => ['طلبات', 'orders', `${o.no} · ${o.name}`, () => { location.hash = 'orders'; setTimeout(() => openDrawer(o.no), 30); }, null, pill(o.status), orderLink(o.no)]) : [];
  const its = t ? S.data().items.filter(i => i.name.toLowerCase().includes(t)).slice(0,4)
    .map(i => ['مخزون', 'inventory', `${i.name} · ${i.stock}`, () => { location.hash = 'inventory'; setTimeout(() => adjustForm(i.sku), 50); }, null, '', linkTo('inventory', { sku: i.sku })]) : [];
  citems = [...ords, ...its, ...cmds];
  cidx = Math.min(cidx, Math.max(0, citems.length - 1));
  let g = '';
  cl.innerHTML = citems.length ? citems.map((c, i) => { const head = c[0] !== g ? `<div class="cmdk-g">${(g = c[0])}</div>` : '';
    return head + `<div class="cmdk-it ${i===cidx?'on':''}" data-i="${i}">${icon(c[1])}<span class="t">${esc(c[2])}</span><span class="r">${c[5]||''}${(c[4]||[]).map(k=>`<kbd>${k}</kbd>`).join('')}</span></div>`; }).join('')
    : `<div class="empty" style="padding:28px">${icon('search')}<b>مفيش نتايج</b></div>`;
  cl.querySelectorAll('.cmdk-it').forEach(el => { el.onmousemove = () => { if (cidx !== +el.dataset.i) { cidx = +el.dataset.i; cmdRender(); } }; el.onclick = () => runCmd(+el.dataset.i); });
  cl.querySelector('.cmdk-it.on')?.scrollIntoView({ block:'nearest' });
}
function openCmd() { cq.value = ''; cidx = 0; cmdRender(); cmdk.classList.add('on'); setTimeout(() => cq.focus(), 20); }
function closeCmd() { cmdk.classList.remove('on'); }
function runCmd(i) { const c = citems[i]; if (!c) return; closeCmd(); c[3](); }
cq.oninput = () => { cidx = 0; cmdRender(); };
cmdk.onclick = e => { if (e.target === cmdk) closeCmd(); };

function showKeys() {
  const K = [['بحث وأوامر',['⌘','K']],['أوردر جديد',['N']],['بحث في الطلبات',['/']],['النهارده / الطلبات / الشحن / المخزون',['G','T · O · S · I']],
    ['تنقّل بين الصفوف',['J','K']],['فتح الأوردر',['↵']],['اختيار الصف',['X']],['تاب الطلبات',['1','…','8']],['الخطوة الجاية (في الأوردر)',['⌘','↵']],['فتح في تاب جديدة',['Ctrl','ضغطة']],['قفل',['Esc']]];
  openModal(`<div class="m-head"><h3>اختصارات الكيبورد</h3></div>
    <div class="m-body"><div class="keys">${K.map(([t,ks]) => `<span>${t}</span><span>${ks.map(k=>`<kbd>${k}</kbd>`).join('')}</span>`).join('')}</div></div>
    <div class="m-foot"><button class="primary" id="cx">تمام</button></div>`);
  $('#cx').onclick = () => modal.close();
}

// ---------- keyboard ----------
let gPending = 0;
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdk.classList.contains('on') ? closeCmd() : openCmd(); return; }
  if (cmdk.classList.contains('on')) {
    if (e.key === 'Escape') closeCmd();
    else if (e.key === 'ArrowDown') { e.preventDefault(); cidx = Math.min(citems.length - 1, cidx + 1); cmdRender(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cidx = Math.max(0, cidx - 1); cmdRender(); }
    else if (e.key === 'Enter') { e.preventDefault(); runCmd(cidx); }
    return;
  }
  if (modal.open) return;
  if (drawer.classList.contains('on')) {
    if (e.key === 'Escape') closeDrawer();
    else if (mod && e.key === 'Enter') { e.preventDefault(); dbody.querySelector('.go.primary')?.click(); }
    return;
  }
  if (typing) { if (e.key === 'Escape') document.activeElement.blur(); return; }
  if (mod || e.altKey) return;
  const k = e.key.toLowerCase();
  if (gPending && Date.now() - gPending < 900) {
    gPending = 0; const m = { t:'today', o:'orders', s:'shipping', i:'inventory', c:'customers', h:'support' }[k];
    if (m) { location.hash = m; e.preventDefault(); } return;
  }
  if (k === 'g') { gPending = Date.now(); return; }
  if (k === 'n') { e.preventDefault(); orderForm('whatsapp'); }
  else if (k === '/') { const qi = $('#q'); if (qi) { e.preventDefault(); qi.focus(); } else { e.preventDefault(); openCmd(); } }
  else if (k === '?') showKeys();
  else if (k === 'j' || e.key === 'ArrowDown') { const n = rowsEls().length; if (n) { e.preventDefault(); kf = Math.min(n - 1, kf + 1); paintKf(true); } }
  else if (k === 'k' || e.key === 'ArrowUp') { if (rowsEls().length) { e.preventDefault(); kf = Math.max(0, kf - 1); paintKf(true); } }
  else if (e.key === 'Enter' && kf >= 0) { rowsEls()[kf]?.click(); }
  else if (k === 'x' && kf >= 0) { const no = rowsEls()[kf]?.dataset.no; if (no) { picked.has(no) ? picked.delete(no) : picked.add(no); render(); } }
  else if (/^[1-8]$/.test(k) && ['orders', 'archive'].includes(lastView)) { view.querySelectorAll('.tabs button')[+k - 1]?.click(); }
  else if (e.key === 'Escape' && picked.size) { picked.clear(); render(); }
});

setInterval(() => { if (!document.hidden && (!S.cloud || S.auth().member)) WA.load(redrawReviews, 25000); }, 30000);
const redrawReviews = () => { if (modal.open || drawer.classList.contains('on') || document.activeElement?.matches('input,textarea,select')) return renderNav(lastView); render(); };
function bind() {
  WA.load(redrawReviews);
  if (canSee('reviews')) RV.load(redrawReviews, lastView === 'reviews' ? 15000 : 180000);
  document.querySelectorAll('tr.click').forEach((r, i) => r.onclick = e => {
    if (e.target.closest('.sel')) return;
    kf = i; paintKf(); openDrawer(r.dataset.no); });
  WA.bind(view, waUi());
  view.querySelectorAll('.pick').forEach(c => c.onchange = () => { c.checked ? picked.add(c.dataset.no) : picked.delete(c.dataset.no); render(); });
  view.querySelectorAll('.pick-all').forEach(c => c.onchange = () => {
    c.closest('table').querySelectorAll('.pick').forEach(p => c.checked ? picked.add(p.dataset.no) : picked.delete(p.dataset.no)); render(); });
  $('#cmd-open').onclick = openCmd;
  $('#flt-t') && ($('#flt-t').onclick = e => { fltOpen = !fltOpen; e.currentTarget.setAttribute('aria-expanded', String(fltOpen)); e.currentTarget.parentElement.classList.toggle('open', fltOpen); });
  $('#o-more') && ($('#o-more').onclick = e => e.currentTarget.setAttribute('aria-expanded', String($('#o-acts').classList.toggle('open'))));
  view.querySelectorAll('[data-go]').forEach(el => el.onclick = () => { const [v, f] = el.dataset.go.split(':'); if (f) { ordersFilter = f; codes = null; picked.clear(); } location.hash = v; if (hashView() === v) render(); });
  view.querySelectorAll('.adj').forEach(b => b.onclick = () => adjustForm(b.dataset.sku));
  view.querySelectorAll('.adv-batch').forEach(b => b.onclick = () => {
    const bt = S.data().batches.find(x => x.id === +b.dataset.id);
    if (bt.status === 'arrived') return countForm(bt);
    S.advanceBatch(bt.id);
    render(); });
  view.querySelectorAll('.sfee').forEach(i => i.onchange = async () => { const was = i.defaultValue; if (i.value === '' || !(+i.value >= 0)) { i.value = was; return; }
    i.disabled = true;
    try { await S.rulesCall({ action: 'price', zone: i.dataset.z, rate: i.dataset.r, price: +i.value }); toast(`الشحن بقى ${i.value} ج هنا وعلى Shopify`); render(); } catch (err) { i.value = was; i.disabled = false; fail(err.message); } });
  $('#d-new') && ($('#d-new').onclick = () => discountForm());
  view.querySelectorAll('.d-edit').forEach(b => b.onclick = () => discountForm(S.rules().discounts.find(d => d.id === b.dataset.id)));
  view.querySelectorAll('.d-sw').forEach(b => b.onclick = async () => { const d = S.rules().discounts.find(x => x.id === b.dataset.id), off = b.dataset.to === 'off';
    if (!await ask(off ? `نوقّف "${d.title}"؟ هيقف على الموقع وفي السيستم.` : `نشغّل "${d.title}"؟ هيشتغل على الموقع وفي السيستم.`, { ok: off ? 'وقّف' : 'شغّل' })) return;
    b.disabled = true; try { await S.rulesCall({ action: b.dataset.to, id: d.id }); toast(off ? 'الخصم وقف' : 'الخصم اشتغل'); render(); } catch (err) { b.disabled = false; fail(err.message); } });
  view.querySelectorAll('.zfee').forEach(i => i.onchange = () => { const z = ZONES.find(x => x.key === i.dataset.z);
    const st = S.data().settings; st.zoneFees = { ...(st.zoneFees || {}), [z.key]: +i.value }; z.govs.forEach(g => S.setRate(g, i.value)); toast(`${z.name}: ${i.value} ج`); });
  view.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { ordersFilter = b.dataset.f; kf = -1; limit = 50; tickCodes(); render(); });   // ticks belong to the tab they were made in
  view.querySelectorAll('.flt').forEach(x => x.onchange = () => { fl[x.dataset.k] = x.value; limit = 50; pruneTicks(); render(); });
  $('#flt-mine') && ($('#flt-mine').onclick = () => { fl.mine = fl.mine ? '' : '1'; picked.clear(); render(); });
  $('#flt-late') && ($('#flt-late').onclick = () => { fl.late = fl.late ? '' : '1'; picked.clear(); render(); });
  $('#go-mine') && ($('#go-mine').onclick = () => { Object.assign(fl, { src: '', pay: '', gov: '', range: '', late: '', mine: '1', sort: 'old' }); q = ''; codes = null; picked.clear(); ordersFilter = 'open'; location.hash = 'orders'; });
  $('#go-late') && ($('#go-late').onclick = () => { Object.assign(fl, { src: '', pay: '', gov: '', range: '', late: '1', mine: '', sort: 'old' }); q = ''; codes = null; picked.clear(); ordersFilter = 'open'; location.hash = 'orders'; });
  $('#flt-x') && ($('#flt-x').onclick = () => { Object.assign(fl, { src: '', pay: '', gov: '', range: '', late: '', mine: '', sort: 'new' }); render(); });
  $('#more-rows') && ($('#more-rows').onclick = () => { limit += 50; render(); });
  const qi = $('#q'); if (qi) qi.oninput = () => { q = qi.value; pruneTicks(); const pos = qi.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  const dl = (id, run, done) => $(id) && ($(id).onclick = async e => { const list = orderSelection(), tab = tabName(); if (!list.length) return fail(`مفيش أوردرات في "${tab}"`);
    const b = e.currentTarget; b.disabled = true;
    try { await run(list, `velvina-${tab.replace(/\s+/g, '-')}-${new Date().toLocaleDateString('en-CA')}`, tab); toast(`${tab}: ${done} ${list.length} أوردر`); } catch (err) { console.error(err); fail('التنزيل ما كملش، جرّب تاني'); }
    b.disabled = false; });
  dl('#o-export', (list, f) => XL.exportOrders(list, `${f}-orders.xlsx`), 'نزل');
  dl('#o-items', (list, f, tab) => XL.exportItems(list, `${f}-items.xlsx`, tab), 'نزل مجموع أصناف');
  $('#o-print') && ($('#o-print').onclick = () => { const list = orderSelection(); list.length ? printOrders(list) : fail('مفيش طلبات تتطبع'); });
  $('#o-import') && ($('#o-import').onclick = importForm);
  $('#o-codes') && ($('#o-codes').onclick = codesForm);
  $('#q-arch') && ($('#q-arch').onclick = () => { ordersFilter = 'a-all'; limit = 50; picked.clear(); Object.assign(fl, { src: '', pay: '', gov: '', range: '', late: '', mine: '' }); location.hash = 'archive'; });
  $('#codes-x') && ($('#codes-x').onclick = () => { codes = null; limit = 50; picked.clear(); render(); });
  $('#new-wa') && ($('#new-wa').onclick = () => orderForm('whatsapp'));
  $('#new-web') && ($('#new-web').onclick = () => orderForm('shopify'));
  $('#new-prod') && ($('#new-prod').onclick = productForm);
  $('#new-batch') && ($('#new-batch').onclick = batchForm);
  view.querySelectorAll('.new-wa').forEach(b => b.onclick = () => orderForm('whatsapp'));
  $('#calls') && ($('#calls').onclick = () => callScreen());
  view.querySelectorAll('.pk').forEach(b => b.onclick = () => { const k = b.dataset.k, on = !got.has(k); on ? got.add(k) : got.delete(k); b.classList.toggle('got', on); b.setAttribute('aria-pressed', on); });
  $('#pack-all') && ($('#pack-all').onclick = () => printPacking(S.data().orders.filter(x => ['confirmed','awb','packing'].includes(x.status))));
  $('#export') && ($('#export').onclick = () => { const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([S.exportJSON()], {type:'application/json'})); a.download = 'velvina-ops-backup.json'; a.click(); });
  view.querySelectorAll('tr.cust').forEach(r => r.onclick = () => openCustomer(r.dataset.key));
  view.querySelectorAll('[data-ct]').forEach(b => b.onclick = () => { custTag = b.dataset.ct; render(); });
  view.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { supTab = b.dataset.st; render(); });
  const c2 = $('#cq2'); if (c2) c2.oninput = () => { cq2 = c2.value; const p = c2.selectionStart; render(); const n = $('#cq2'); n.focus(); n.setSelectionRange(p, p); };
  view.querySelectorAll('.fu').forEach(b => b.onclick = () => {
    const o = S.data().orders.find(x => x.no === b.dataset.no);
    window.open(S.waLink(o.phone, S.fill(S.template('followup').body, o)), '_blank', 'noopener');
    S.markFollowed(o.no); render(); toast('اتعلّمت إنها اتبعتت'); });
  view.querySelectorAll('.tk').forEach(b => b.onclick = async () => {
    if (b.dataset.to === 'rejected' && !await ask('ترفض الطلب؟', { danger: true })) return;
    S.advanceTicket(+b.dataset.id, b.dataset.to); render(); toast(`طلب #${b.dataset.id} ← ${S.TICKET[b.dataset.to]}`); });
  view.querySelectorAll('.tpl-b').forEach(t => t.onchange = () => { S.updateTemplate(t.dataset.id, t.value); toast('الرد اتحفظ'); });
  view.querySelectorAll('.cp').forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(S.template(b.dataset.id).body); toast('اتنسخ'); } catch { toast('النسخ مش متاح هنا'); } });
  $('#new-ticket') && ($('#new-ticket').onclick = () => ticketForm());
  view.querySelectorAll('.ret-r').forEach(b => b.onclick = () => openDrawer(b.dataset.no));
  view.querySelectorAll('.acc-t button').forEach(b => b.onclick = () => { meTab = b.dataset.t; render(); });
  $('#lv-new') && ($('#lv-new').onclick = leaveForm);
  view.querySelectorAll('.lv-off').forEach(b => b.onclick = async () => { if (!await ask('تلغي الإجازة؟', { ok: 'الغيها' })) return; try { await S.setLeave(b.dataset.id, { status: 'off' }); render(); toast('الإجازة اتلغت'); } catch (err) { fail(err.message); } });
  view.querySelectorAll('.lv-a').forEach(b => b.onclick = async () => { b.disabled = true; try { await S.setLeave(b.dataset.id, { status: b.dataset.s, by: meName() }); render(); toast(b.dataset.s === 'ok' ? 'اتوافق عليها' : 'اترفضت'); } catch (err) { b.disabled = false; fail(err.message); } });
  $('#me-photo') && ($('#me-photo').onclick = async () => { const f = await pickPhoto(); if (!f) return;
    try { const p = await cropPhoto(f); if (p) { await S.setMyProfile({ photo: p }); render(); toast('صورتك اتحفظت'); } } catch (err) { fail(err.message); } });
  $('#me-nophoto') && ($('#me-nophoto').onclick = async () => { try { await S.setMyProfile({ photo: '' }); render(); toast('الصورة اتشالت'); } catch (err) { fail(err.message); } });
  $('#me-out') && ($('#me-out').onclick = async () => { if (await ask('تخرج من حسابك على الجهاز ده؟', { ok: 'خروج' })) S.signOut(); });
  $('#me-info') && ($('#me-info').onsubmit = async e => { e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true;
    try { await S.setMyProfile({ phone: e.target.phone.value.trim() }); toast('اتحفظ'); } catch (err) { fail(err.message); } b.disabled = false; });
  $('#me-pw') && ($('#me-pw').onsubmit = async e => { e.preventDefault(); const f = e.target, b = f.querySelector('button'), m = $('#me-msg');
    if (f.next.value !== f.next2.value) { m.textContent = 'الباسوردين مش زي بعض.'; return; }
    b.disabled = true; m.textContent = '';
    try { await S.changePassword(f.now.value, f.next.value, f.code.value); f.reset(); toast('الباسورد اتغيّر'); } catch (err) { m.textContent = err.message; } b.disabled = false; });
  if ($('#s2-b')) S.twoStep().then(on => { const b = $('#s2-b'); if (!b) return;
    $('#s2-t').textContent = on ? 'شغال' : 'مقفول'; $('#s2-t').className = on ? 'ok' : 'warn'; $('#me-2c').hidden = !on;
    b.hidden = false; b.className = on ? 'ghost' : 'primary'; b.textContent = on ? 'إيقاف' : 'تشغيل'; b.onclick = on ? twoStepOffForm : twoStepForm; }).catch(err => { if ($('#s2-t')) $('#s2-t').textContent = err.message; });
  $('#invite') && ($('#invite').onclick = inviteForm);
  $('#fm') && ($('#fm').onchange = e => { finMonth = e.target.value || finMonth; render(); });
  $('#add-exp') && ($('#add-exp').onclick = expenseForm);
  $('#add-set') && ($('#add-set').onclick = settlementForm);
  view.querySelectorAll('.ucost').forEach(i => i.onchange = () => { S.setFinCosts({ [i.dataset.sku]: i.value === '' ? null : +i.value }); render(); toast('التكلفة اتحفظت'); });
  view.querySelectorAll('.pcost').forEach(i => i.onchange = () => { S.setFinCosts({ [i.dataset.k]: i.value === '' ? null : +i.value }); render(); toast('اتحفظ'); });
  view.querySelectorAll('tr.au').forEach(r => r.onclick = () => auditDetail(+r.dataset.id));
  $('#af-actor') && ($('#af-actor').onchange = e => { auditF.actor = e.target.value; auditCache = null; render(); });
  $('#af-col') && ($('#af-col').onchange = e => { auditF.collection = e.target.value; auditCache = null; render(); });
  $('#af-refresh') && ($('#af-refresh').onclick = () => { auditCache = null; render(); });
  $('#af-more') && ($('#af-more').onclick = async () => { const more = await S.auditList({ ...auditF, before: auditCache.at(-1).at }); auditCache = auditCache.concat(more); render(); });
  view.querySelectorAll('.tm-role').forEach(sel => sel.onchange = async () => {
    const prev = teamCache.find(m => m.email === sel.dataset.e)?.role; sel.disabled = true;
    try { await S.teamAdmin({ action:'setRole', email:sel.dataset.e, role:sel.value }); teamCache = null; render(); toast(`الدور اتغير لـ ${ROLE[sel.value]}`); }
    catch (err) { fail(err.message); sel.value = prev; sel.disabled = false; } });
  view.querySelectorAll('.tm').forEach(b => b.onclick = async () => {
    const a = b.dataset.a, e = b.dataset.e;
    if (a === 'deactivate' && !await ask(`توقّف ${e}؟`, { danger: true })) return;
    if (a === 'delete' && !await ask(`تمسح ${e} نهائيًا؟ الحساب هيتمسح ومش هيرجع، ولو عايزه تاني لازم تبعتله دعوة جديدة.`, { danger: true })) return;
    b.disabled = true;
    try { await S.teamAdmin({ action:a, email:e }); teamCache = null; render();
      toast({ reset:'لينك الباسورد الجديد اتبعت', deactivate:'الحساب اتوقف', activate:'الحساب اشتغل', delete:'الحساب اتمسح' }[a]); }
    catch (err) { fail(err.message); b.disabled = false; } });
  $('#reset') && ($('#reset').onclick = async () => { if (await ask('كل البيانات التجريبية هتتمسح من المتصفح ده. متأكد؟', { danger: true })) { S.resetDemo(); render(); } });
  if (lastView === 'reviews') RV.bind(view, { redraw: render, toast, fail, ask, openOrder: no => S.data().orders.some(o => o.no === no) ? openDrawer(no) : fail(`${no} مش موجود`) });
}

// ---------- boot: sign-in when running on Supabase ----------
function gate(html) {
  document.querySelector('.app').style.display = 'none';
  const g = document.createElement('div'); g.className = 'gate'; g.innerHTML = `<div class="gate-box"><div class="brand" style="justify-content:center;padding:0 0 26px"><img class="logo-img" src="assets/logo.png" alt="Velvina" style="height:34px"></div>${html}</div>`;
  document.body.append(g); return g;
}
// Bosta zones (pickup: Cairo). cost = small parcel delivery incl. 14% VAT, from Bosta pricing plan on 2026-11-28
const ZONES = [
  { key:'cairo', name:'القاهرة والجيزة', cost:111, def:111, ret:99, govs:['القاهرة','الجيزة'] },
  { key:'alex', name:'الإسكندرية والبحيرة', cost:116, def:116, ret:105, govs:['الإسكندرية','البحيرة'] },
  { key:'delta', name:'الدلتا والقناة', cost:125, def:125, ret:114, govs:['القليوبية','الشرقية','الدقهلية','الغربية','المنوفية','كفر الشيخ','دمياط','بورسعيد','الإسماعيلية','السويس'] },
  { key:'nup', name:'شمال الصعيد', cost:141, def:141, ret:130, govs:['الفيوم','بني سويف','المنيا','أسيوط'] },
  { key:'sup', name:'جنوب الصعيد', cost:160, def:160, ret:148, govs:['سوهاج','قنا','الأقصر','أسوان','البحر الأحمر'] },
  { key:'coast', name:'الساحل الشمالي', cost:164, def:164, ret:153, govs:['مطروح'] },
  { key:'sinai', name:'سيناء والوادي الجديد', cost:182, def:182, ret:171, govs:['شمال سيناء','جنوب سيناء','الوادي الجديد'] },
];
const OWNER = 'shevelvina@gmail.com';   // permanent admin (also enforced in the database)
const locked = e => [OWNER, S.auth().member?.email].includes(String(e).toLowerCase());
const ADMIN_ONLY = ['team', 'audit'];
const isAdminUser = () => S.auth().member ? S.auth().member.role === 'admin' : !S.cloud;
const isManager = () => isAdminUser() || S.auth().member?.role === 'manager';   // sees and works on everything, no team/settings management
// which pages each role sees (admin sees everything)
const ACCESS = {
  confirm: ['today', 'orders', 'discounts', 'customers', 'support'],
  fulfil:  ['today', 'orders', 'shipping', 'inventory'],
  support: ['today', 'orders', 'discounts', 'customers', 'support', 'reviews'],
  finance: ['today', 'orders', 'shipping', 'customers', 'finance', 'reports'],
};
const canSee = v => v === 'archive' ? canSee('orders') : v === 'me' || isManager() || (ACCESS[S.auth().member?.role] || ['today']).includes(v);
const ROLE = { admin:'أدمن', manager:'مدير', confirm:'تأكيد الطلبات', fulfil:'تعبئة وشحن', support:'خدمة عملاء', finance:'مالية' };

function pwForm(title, sub, btn, onSubmit, withConfirm) {
  const g = gate(`<h3>${title}</h3>${sub ? `<p class="note">${sub}</p>` : ''}
    <form id="pf" class="gate-form">
      ${withConfirm ? '' : '<input name="email" type="email" required placeholder="الإيميل" class="en" autocomplete="username">'}
      <input name="pw" type="password" required minlength="${withConfirm ? 10 : 1}" placeholder="${withConfirm ? 'الباسورد الجديد (10 حروف على الأقل)' : 'الباسورد'}" class="en" autocomplete="${withConfirm ? 'new-password' : 'current-password'}">
      ${withConfirm ? '<input name="pw2" type="password" required minlength="10" placeholder="اكتبه تاني" class="en" autocomplete="new-password">' : ''}
      <button class="primary">${btn}</button>
      <p class="note" id="pmsg" role="alert"></p>
    </form>`);
  g.querySelector('#pf').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = f.querySelector('button'), m = g.querySelector('#pmsg');
    if (withConfirm && f.pw.value !== f.pw2.value) { m.textContent = 'الباسوردين مش زي بعض.'; return; }
    b.disabled = true; m.textContent = '';
    try { await onSubmit(f); } catch (err) { m.textContent = err.message; b.disabled = false; }
  };
  return g;
}

function boot() {
  const { session, member } = S.auth();
  if (S.cloud) {
    const { type, error } = S.link();
    if (error && !session) {
      const g = gate(`<h3>اللينك انتهى</h3><p class="note">اطلب لينك جديد من الأدمن.</p><button id="back" style="width:100%;justify-content:center">رجوع لتسجيل الدخول</button>`);
      g.querySelector('#back').onclick = () => { location.replace(location.pathname); location.reload(); }; return;
    }
    if (session && S.codeNeeded) {
      const g = gate(`<h3>كود الدخول</h3><p class="note">من تطبيق الأكواد على موبايلك</p><form id="cf2" class="gate-form">${codeInput}<button class="primary">دخول</button><p class="note" id="pmsg" role="alert"></p></form><button class="ghost" id="so">خروج</button>`);
      g.querySelector('#so').onclick = S.signOut; g.querySelector('input').focus();
      g.querySelector('#cf2').onsubmit = async e => { e.preventDefault(); const f = e.target, b = f.querySelector('button'), m = g.querySelector('#pmsg'); b.disabled = true; m.textContent = '';
        try { await S.enterCode(f.code.value); if (type) { g.remove(); boot(); } else location.reload(); } catch (err) { m.textContent = err.message; b.disabled = false; f.code.select(); } };
      return;
    }
    if (session && (type === 'invite' || type === 'recovery')) {
      pwForm(type === 'invite' ? 'أهلًا بيك في Velvina Ops' : 'باسورد جديد', `<span class="en">${esc(session.user.email)}</span>`, 'حفظ الباسورد والدخول',
        f => S.setPassword(f.pw.value), true);
      return;
    }
    if (!session) {
      pwForm('تسجيل الدخول', '', 'دخول',
        f => S.signInPw(f.email.value, f.pw.value).catch(err => { throw new Error(/invalid/i.test(err.message) ? 'الإيميل أو الباسورد غلط.' : err.message); }));
      return;
    }
    if (!member) {
      const g = gate(`<h3>مش متاح</h3><p class="note"><span class="en">${esc(session.user.email)}</span> مش متاح.</p><button id="so" style="width:100%;justify-content:center">خروج</button>`);
      g.querySelector('#so').onclick = S.signOut; return;
    }
    loadTeam();
    S.onRemote(ev => {
      if (ev.error) return fail(ev.error);
      if (['profiles','leaves'].includes(ev.collection)) { paintMe(); if (!modal.open && !drawer.classList.contains('on') && !document.activeElement?.matches('input,textarea,select')) render(); return; }
      if (ev.collection === 'shop_ship') { if (curNo === ev.id && !modal.open && !document.activeElement?.closest('#drawer')) openDrawer(curNo); return; }
      if (ev.collection === 'orders' && Date.now() - (own.get(ev.id) || 0) < 15000) { if (!modal.open && !drawer.classList.contains('on')) render(); return; }
      if (ev.collection === 'orders' && curNo && ev.id === curNo && !modal.open) {
        if (document.activeElement?.closest('#drawer') && document.activeElement.matches('input,select,textarea')) { fail('الأوردر ده اتعدّل من حد تاني دلوقتي'); return; }
        openDrawer(curNo); toast('الأوردر اتحدّث من حد تاني'); return; }
      if (modal.open || drawer.classList.contains('on') || document.activeElement?.matches('input,textarea')) { toast('فيه تحديث من حد في الفريق'); return; }
      render(); if (ev.collection === 'orders') toast('وصل تحديث جديد');
    });
  }
  // fill missing governorate prices from the zone defaults (once)
  if (isAdminUser()) ZONES.forEach(z => z.govs.forEach(g => { const r = S.data().rates?.find(x => x.gov === g); if (r && r.fee == null) S.setRate(g, (S.data().settings.zoneFees || {})[z.key] ?? z.def); }));
  window.addEventListener('hashchange', route);
  route();
  // prices and discounts changed in Shopify show up here: on opening, on coming back to this tab, and every 3 minutes
  const look = age => { if (document.visibilityState === 'visible') S.freshRules(age).then(ch => { if (ch && !modal.open && !drawer.classList.contains('on') && !document.activeElement?.matches('input,textarea,select')) render(); }); };
  loadPhotos(S.data().items); setInterval(() => loadPhotos(S.data().items), 36e5);
  look(); window.addEventListener('focus', () => look()); document.addEventListener('visibilitychange', () => look()); setInterval(() => look(170000), 180000);
}
// phone: the back gesture closes what is open on top (window, order, search) before it leaves the page
const phone = matchMedia('(max-width:700px),(max-width:860px) and (max-height:480px)'), isLayer = () => !!history.state?.layer;
let backT = 0;
const topLayer = () => document.querySelector('#ask[open]') || (modal.open && modal) || (cmdk.classList.contains('on') && cmdk) || (drawer.classList.contains('on') && drawer) || null;
function syncBack() {
  clearTimeout(backT);
  if (!phone.matches) return;
  if (topLayer()) { if (!isLayer()) history.pushState({ layer: 1 }, ''); }
  else if (isLayer()) backT = setTimeout(() => { if (!topLayer() && isLayer()) history.back(); }, 120);
}
new MutationObserver(syncBack).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'class'] });
window.addEventListener('popstate', () => {
  const t = topLayer(); if (!t || isLayer()) return;
  if (t === cmdk) closeCmd();
  else if (t === drawer) closeDrawer();
  else if (t.dispatchEvent(new Event('cancel', { cancelable: true }))) t.close();
  setTimeout(syncBack);   // something under it may still be open
});
boot();