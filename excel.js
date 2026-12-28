// Orders ⇄ Excel. One row per order, one quantity column per product.
// The exported sheet, the empty template and the import all use the same headers.
import * as S from './store.js?v=55';

const lib = () => import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');   // loaded only when needed
const products = () => S.sellable();
const H = { no:'رقم الأوردر', at:'تاريخ الإنشاء', src:'المصدر', name:'الاسم', phone:'الموبايل', gov:'المحافظة', address:'العنوان',
  delivery:'التوصيل', payment:'الدفع', fee:'الشحن', total:'الإجمالي', deposit:'ديبوزت', paid:'اتحصّل', status:'الحالة', tracking:'رقم الشحنة', notes:'ملاحظات' };
const PAY = { cod:'عند الاستلام', xpay:'مدفوع' };

// Excel has no time zones: write the local wall-clock time as a serial number
const serial = iso => { const d = new Date(iso); return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) - Date.UTC(1899, 11, 30)) / 864e5; };

function download(X, aoa, file, dateCol = -1) {
  const ws = X.utils.aoa_to_sheet(aoa);
  if (dateCol >= 0) for (let r = 1; r < aoa.length; r++) { const c = ws[X.utils.encode_cell({ r, c: dateCol })]; if (c) c.z = 'yyyy-mm-dd hh:mm'; }
  ws['!cols'] = aoa[0].map(h => ({ wch: h === H.address || h === H.notes ? 36 : h === H.name ? 22 : h === H.at ? 17 : 14 }));
  if (aoa.length > 1) ws['!autofilter'] = { ref: ws['!ref'] };
  const wb = X.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  X.utils.book_append_sheet(wb, ws, 'الطلبات');
  X.writeFile(wb, file);
}

export async function exportOrders(list, file) {
  const X = await lib(), ps = S.data().items.filter(i => i.kind !== 'packaging' && (!S.isOff(i) || list.some(o => o.lines.some(l => l.sku === i.sku))));
  const head = [H.no, H.at, H.src, H.name, H.phone, H.gov, H.address, H.delivery, H.payment, ...ps.map(p => p.name), H.fee, H.total, H.deposit, H.paid, H.status, H.tracking, H.notes];
  const rows = list.map(o => [o.no, serial(o.createdAt), S.sourceName(o), o.name, String(o.phone || ''), o.delivery === 'pickup' ? '' : o.gov, o.delivery === 'pickup' ? '' : o.address,
    S.DELIVERY[o.delivery || 'bosta'], PAY[o.payment] || o.payment, ...ps.map(p => o.lines.filter(l => l.sku === p.sku).reduce((t, l) => t + l.qty, 0) || null),
    o.fee, o.total, o.deposit || null, o.paid ? 'أيوه' : 'لأ', S.STATUS[o.status], o.tracking || '', o.notes || '']);
  download(X, [head, ...rows], file, 1);
}

// How many of each product the given orders hold together, biggest first, with a total row
export function itemTotals(list) {
  const by = {};
  for (const o of list) for (const sku of new Set(o.lines.map(l => l.sku))) {
    const t = by[sku] ||= { sku, name: S.data().items.find(i => i.sku === sku)?.name || sku, qty: 0, orders: 0 };
    t.qty += o.lines.filter(l => l.sku === sku).reduce((n, l) => n + Number(l.qty), 0); t.orders++;
  }
  return Object.values(by).sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
}
export async function exportItems(list, file, tab) {
  const X = await lib(), rows = itemTotals(list);
  const aoa = [['الصنف', 'الكود', 'العدد', 'في كام أوردر'], ...rows.map(r => [r.name, r.sku, r.qty, r.orders]), ['الإجمالي', '', rows.reduce((n, r) => n + r.qty, 0), list.length]];
  const ws = X.utils.aoa_to_sheet(aoa), wb = X.utils.book_new();
  ws['!cols'] = [{ wch: 38 }, { wch: 14 }, { wch: 10 }, { wch: 14 }];
  wb.Workbook = { Views: [{ RTL: true }] };
  X.utils.book_append_sheet(wb, ws, `أصناف ${tab}`.slice(0, 31));
  X.writeFile(wb, file);
}

// Empty sheet with drop-down lists. SheetJS can't write those, so this one uses ExcelJS (sets window.ExcelJS).
export async function template() {
  if (!window.ExcelJS) await import('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js');
  const wb = new window.ExcelJS.Workbook(), ws = wb.addWorksheet('الطلبات', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  const heads = [H.src, H.name, H.phone, H.gov, H.address, H.delivery, H.payment, ...products().map(p => p.name), H.notes];
  ws.columns = heads.map(h => ({ header: h, width: h === H.address || h === H.notes ? 36 : h === H.name ? 22 : 17, style: h === H.phone ? { numFmt: '@' } : {} }));   // phone as text keeps its leading zero
  ws.getRow(1).font = { bold: true };
  const pick = { [H.src]: S.CHANNELS, [H.delivery]: S.DELIVERY, [H.payment]: PAY };
  heads.forEach((h, i) => { if (!pick[h]) return; const c = ws.getColumn(i + 1).letter;
    ws.dataValidations.add(`${c}2:${c}1000`, { type: 'list', allowBlank: true, formulae: [`"${Object.values(pick[h]).join(',')}"`],
      showErrorMessage: true, errorStyle: 'stop', errorTitle: h, error: 'اختار من القايمة' }); });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'velvina-orders-template.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ---------- reading ----------
const latin = s => String(s ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const norm = s => latin(s).trim().toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const bare = s => norm(s).replace(/^ال/, '');             // "اسكندرية" = "الإسكندرية"
function phoneOf(v) {
  let p = latin(v).replace(/\D/g, '').replace(/^00/, '');
  if (p.length === 12 && p.startsWith('20')) p = p.slice(2);
  if (p.length === 10 && p.startsWith('1')) p = '0' + p;        // Excel drops the leading zero
  return p;
}
const IS_COD = ['', 'cod', 'عند الاستلام', 'الدفع عند الاستلام', 'كاش', 'cash'].map(norm);
const IS_PAID = ['xpay', 'xpay (مدفوع)', 'مدفوع'].map(norm);
const IS_SHIP = ['', 'bosta', 'شحن', 'توصيل', S.DELIVERY.bosta].map(norm);
const IS_PICKUP = ['pickup', 'استلام', S.DELIVERY.pickup].map(norm);
const CHANNEL_WORDS = { facebook:['facebook','فيس','فيس بوك'], instagram:['instagram','انستا','انستغرام'], whatsapp:['whatsapp','واتس'], tiktok:['tiktok','tik tok','تيكتوك'] };
const channelOf = v => Object.keys(S.CHANNELS).find(k => [S.CHANNELS[k], ...CHANNEL_WORDS[k]].some(w => norm(w) === norm(v))) || '';
const sig = (phone, lines) => S.normPhone(phone) + '|' + lines.map(l => `${l.sku}:${l.qty}`).sort().join(',');

// → [{ row, order, errors:[], dup:'' }]
export async function readOrders(file) {
  const X = await lib(), wb = X.read(await file.arrayBuffer());
  const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', blankrows: true });
  const head = (aoa[0] || []).map(norm), col = h => head.indexOf(norm(h)), ps = products();
  const twice = ps.find((p, i) => ps.some((q, j) => j < i && norm(q.name) === norm(p.name)));
  if (twice) throw new Error(`فيه منتجين بنفس الاسم "${twice.name}". غيّر اسم واحد منهم الأول.`);
  const missing = [H.src, H.name, H.phone].filter(h => col(h) < 0);
  if (!ps.some(p => col(p.name) >= 0)) missing.push('أعمدة المنتجات');
  if (missing.length) throw new Error(`الشيت ناقصه: ${missing.join('، ')}. نزّل النموذج الجديد واملاه.`);

  const known = [...Object.values(H), ...ps.map(p => p.name)].map(norm), odd = (aoa[0] || []).filter(h => norm(h) && !known.includes(norm(h)));
  if (odd.length) throw new Error(`أعمدة مش معروفة: ${odd.join('، ')}. لو اسم منتج اتغيّر، نزّل النموذج الجديد.`);   // never drop a renamed product silently

  const nos = new Set(S.data().orders.map(o => String(o.no)));
  const open = new Set(S.data().orders.filter(o => !['delivered', 'cancelled', 'returned'].includes(o.status)).map(o => sig(o.phone, o.lines)));
  const seen = new Set(), out = [];
  aoa.slice(1).forEach((r, i) => {
    if (r.every(c => String(c).trim() === '')) return;
    const get = h => col(h) < 0 ? '' : String(r[col(h)] ?? '').trim(), errors = [], lines = [];
    const name = get(H.name), phone = phoneOf(get(H.phone)), pay = norm(get(H.payment)), del = norm(get(H.delivery));
    const pickup = IS_PICKUP.includes(del), gov = S.govs.find(g => bare(g) === bare(get(H.gov))) || '', address = get(H.address);
    const via = channelOf(get(H.src));
    if (!via) errors.push(!get(H.src) ? 'المصدر ناقص' : norm(get(H.src)) === norm(S.SOURCE.site) ? 'أوردرات السايت بتنزل لوحدها' : `المصدر "${get(H.src)}" مش معروف`);
    if (!name) errors.push('الاسم ناقص');
    if (!/^01[0125]\d{8}$/.test(phone)) errors.push('الموبايل مش مظبوط');
    if (!pickup && !IS_SHIP.includes(del)) errors.push(`التوصيل "${get(H.delivery)}" مش معروف`);
    if (!pickup && !gov) errors.push(get(H.gov) ? `المحافظة "${get(H.gov)}" مش معروفة` : 'المحافظة ناقصة');
    if (!pickup && !address) errors.push('العنوان ناقص');
    if (!IS_COD.includes(pay) && !IS_PAID.includes(pay)) errors.push(`الدفع "${get(H.payment)}" مش معروف`);
    for (const p of ps) {
      const raw = latin(get(p.name)); if (raw === '' || raw === '0') continue;
      if (/^\d+$/.test(raw)) lines.push({ sku: p.sku, qty: +raw }); else errors.push(`كمية ${p.name} مش رقم صحيح`);
    }
    if (!lines.length && !errors.some(e => e.startsWith('كمية'))) errors.push('مفيش منتجات');
    const no = get(H.no), key = sig(phone, lines);
    const dup = no && nos.has(no) ? `${no} موجود` : open.has(key) ? 'فيه أوردر مفتوح زيه' : seen.has(key) ? 'متكرر في الشيت' : '';
    seen.add(key);
    out.push({ row: i + 2, errors, dup, order: { source: 'whatsapp', via, delivery: pickup ? 'pickup' : 'bosta', name, phone,
      gov: pickup ? '' : gov, address: pickup ? '' : address, payment: IS_PAID.includes(pay) ? 'xpay' : 'cod', notes: get(H.notes), lines } });
  });
  return out;
}

// ---------- searching by codes: order numbers or Bosta tracking numbers ----------
export const codeKey = v => latin(v).toUpperCase().replace(/[^0-9A-Z]/g, '');   // "#1016", " 1016" and ١٠١٦ are the same code
export function codeIndex(orders) {
  const m = new Map();
  for (const o of orders) { m.set(codeKey(o.no), o); if (o.tracking) m.set(codeKey(o.tracking), o); }
  return m;
}
const isCode = v => /\d/.test(latin(v)) && codeKey(v).length > 0;
export const parseCodes = text => String(text).split(/[\s,،;؛|]+/).filter(isCode).map(c => [c]);
const CODE_HEADS = [H.no, H.tracking, 'رقم الاوردر', 'رقم الطلب', 'كود الاوردر', 'كود بوسطة', 'tracking number', 'tracking no', 'tracking', 'awb', 'order', 'order number', 'order no', 'order id', 'business reference'].map(norm);
// → one entry per row: the codes that may name its order. Uses the columns titled as codes, otherwise the column that matches our orders best,
// so that prices, quantities and phones in the same sheet are not taken for order numbers.
export async function readCodes(file) {
  const X = await lib(), wb = X.read(await file.arrayBuffer());
  const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', blankrows: false });
  const known = codeIndex(S.data().orders), width = Math.max(0, ...aoa.map(r => r.length)), cols = [...Array(width).keys()];
  const top = aoa.slice(0, 10).findIndex(r => r.some(c => CODE_HEADS.includes(norm(c)))), body = top < 0 ? aoa : aoa.slice(top + 1);
  const hits = c => body.filter(r => known.has(codeKey(r[c] ?? ''))).length, titled = top < 0 ? [] : cols.filter(c => CODE_HEADS.includes(norm(aoa[top][c] ?? '')));
  let use = titled.filter(hits);
  if (!use.length) { const best = cols.reduce((b, c) => hits(c) > hits(b) ? c : b, 0); use = width && hits(best) ? [best] : titled.length ? titled : width === 1 ? [0] : []; }
  if (!use.length) throw new Error('مالقيناش في الشيت عمود فيه أرقام أوردرات أو أرقام شحنات Bosta من اللي عندنا.');
  return body.map(r => use.map(c => String(r[c] ?? '').trim()).filter(isCode)).filter(r => r.length);
}
