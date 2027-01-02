// Data layer. Works two ways:
//  • config.js empty  → local demo, browser storage only
//  • config.js filled → Supabase: shared by the whole team, sign-in required, live updates
// The rest of the app only ever talks to the in-memory `db`; save() pushes what changed.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js?v=59';
const KEY = 'velvina-ops-v1';
export const cloud = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

const seed = () => ({
  items: [
    { sku:'RC250', name:'Rose Cotton', kind:'product', price:480, stock:0, min:30 },
    { sku:'WM250', name:'White Musk', kind:'product', price:480, stock:0, min:30 },
    { sku:'WV250', name:'Warm Vanilla', kind:'product', price:480, stock:0, min:30 },
    { sku:'TRIO', name:'The Trio', kind:'bundle', price:1290, stock:0, min:0 },
    { sku:'PK-BOTTLE', name:'Bottle 250ml', kind:'packaging', stock:0, min:60 },
    { sku:'PK-LABEL', name:'Label', kind:'packaging', stock:0, min:100 },
    { sku:'PK-TRIOBOX', name:'Trio box', kind:'packaging', stock:0, min:20 },
    { sku:'PK-CARD', name:'Thank-you card', kind:'packaging', stock:0, min:60 },
    { sku:'PK-BAG', name:'Bag', kind:'packaging', stock:0, min:60 },
  ],
  // one unit of parent consumes these on packing
  components: {
    RC250: { 'PK-CARD':1, 'PK-BAG':1 },
    WM250: { 'PK-CARD':1, 'PK-BAG':1 },
    WV250: { 'PK-CARD':1, 'PK-BAG':1 },
    TRIO:  { RC250:1, WM250:1, WV250:1, 'PK-TRIOBOX':1, 'PK-CARD':1, 'PK-BAG':1 },
  },
  orders: [], moves: [], batches: [],
  rates: GOVS.map(g => ({ gov:g, fee:null })),
  settings: { freeOver: 1000 },
  checklist: CHECK.map((t,i) => ({ id:i+1, title:t[0], area:t[1], done:false })),
  seq: { wa: 0, batch: 0 },
});

const GOVS = ['القاهرة','الجيزة','الإسكندرية','القليوبية','الشرقية','الدقهلية','الغربية','المنوفية','البحيرة','كفر الشيخ','دمياط','بورسعيد','الإسماعيلية','السويس','الفيوم','بني سويف','المنيا','أسيوط','سوهاج','قنا','الأقصر','أسوان','البحر الأحمر','مطروح','شمال سيناء','جنوب سيناء','الوادي الجديد'];

const CHECK = [
  ['حذف الـ customer التجريبي من Shopify','Shopify'],
  ['نشر ثيم "Copy of Horizon"','Shopify'],
  ['نشر النسخة العربي','Shopify'],
  ['ترجمة Judge.me للعربي','Judge.me'],
  ['ربط Bosta بـ Shopify','Bosta'],
  ['ملء أسعار الشحن لكل محافظة من Bosta','Bosta'],
  ['ربط xpay وتجربة دفع حقيقية','الدفع'],
  ['تفعيل الدفع عند الاستلام','الدفع'],
  ['استبدال صور Sleek المؤقتة (vtmp-hero / show / stat-1..3)','Shopify'],
  ['تصحيح handles بتاعة White Musk وWarm Vanilla','Shopify'],
  ['تعيين قالب trio لمنتج The Trio بعد نشر الثيم','Shopify'],
  ['شرط الشحن المجاني فوق 1,000 ج','Shopify'],
  ['تسعير The Trio بـ 1,290 ج','Shopify'],
  ['نشر سياسة المرتجعات والاستبدال','المحتوى'],
  ['تفعيل رقم واتساب Business','خدمة العملاء'],
  ['تحديد مسؤول لكل دور في الفريق','الفريق'],
  ['جرد أول دفعة من المصنع وإدخالها','المخزون'],
  ['أوردر تجريبي كامل من أوله لآخره','الكل'],
];

let db;
try { db = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { db = seed(); }
export const save = () => {
  if (!cloud) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} }
  else schedulePush();
};
export const data = () => db;

export const STATUS = {
  new:'جديد', confirmed:'اتأكد', postponed:'مؤجل', vrobo:'Vrobo', editing:'بيتعدل', awb:'بوليصة', packing:'بيتجهز', handed_to_bosta:'اتسلم لـ Bosta',
  in_transit:'في الطريق', ready_pickup:'جاهز للاستلام', delivered:'اتسلم', cancelled:'اتلغى', failed:'فشل التوصيل', returned:'راجع',
};
export const NEXT = {
  new:['confirmed','postponed','vrobo','editing','cancelled'], confirmed:['awb','postponed','vrobo','editing','cancelled'],
  awb:['packing','postponed','vrobo','editing','cancelled'],   // the Bosta label is made and printed first; units stay reserved until packing
  postponed:['confirmed','vrobo','editing','cancelled'],   // the customer wants it later: units stay reserved, nothing is packed
  vrobo:['confirmed','cancelled'],                         // nothing is prepared before a deposit is in
  editing:['confirmed','cancelled'], packing:['handed_to_bosta','editing','cancelled'],
  handed_to_bosta:['in_transit','failed'], in_transit:['delivered','failed'],
  failed:['returned','in_transit'], delivered:['returned'], cancelled:[], returned:[],
};
// pickup orders have no label and skip Bosta: confirmed → packing → ready → handed over in person
const NEXT_PICKUP = { ...NEXT, confirmed:['packing','postponed','vrobo','editing','cancelled'], packing:['ready_pickup','editing','cancelled'], ready_pickup:['delivered','editing','cancelled'], delivered:['returned'] };
export const nextFor = o => (o.delivery === 'pickup' ? NEXT_PICKUP : NEXT)[o.status].filter(s => ['editing', 'cancelled'].includes(s) || (o.status === 'awb' && s !== 'packing') ? !o.tracking : s === 'returned' ? !retsOf(o).length : s !== 'vrobo' || !(o.deposit || o.paid));   // once pieces come back one by one, the whole order can't be returned over them
// what the courier (or we, at pickup) still has to collect: the total less the deposit
export const codOf = o => Math.max(0, Number(o.total || 0) - (Number(o.deposit) || 0));
export const DELIVERY = { bosta:'شحن Bosta', pickup:'استلام من عندنا' };
// where the order came from. Excel imports keep source 'whatsapp' (message order) and carry the real channel in `via`
export const CHANNELS = { facebook:'فيسبوك', instagram:'انستجرام', whatsapp:'واتساب', tiktok:'تيك توك' };
export const SOURCE = { site:'سايت', ...CHANNELS, excel:'إكسيل · رسايل' };   // excel: imports made before the sheet had a source column
export const sourceOf = o => SOURCE[o.via] ? o.via : o.source === 'whatsapp' ? 'whatsapp' : 'site';
export const sourceName = o => SOURCE[sourceOf(o)];
export const DAMAGED = 'منتج تالف';   // comes back, but not to the shelf
export const RETURN_REASONS = ['رفض الاستلام','مش بيرد','عنوان غلط','العميلة لغت','منتج تالف','أخرى'];
export const govs = GOVS;

// an order can arrive a moment before its new product does: show the code instead of breaking the page
export const item = sku => db.items.find(i => i.sku === sku) || { sku, name: sku, kind: 'product', price: 0, stock: 0, min: 0 };
export const isOff = i => ['ARCHIVED', 'DELETED'].includes(i.shopStatus);   // stopped in Shopify: kept for old orders, not for new ones
export const sellable = () => db.items.filter(i => i.kind !== 'packaging' && !isOff(i));
const PACK = { 'PK-CARD':1, 'PK-BAG':1 };                                    // every product ships with a card and a bag

// expand order lines → stock consumption (bundle explodes into its parts)
export function consumption(lines) {
  const out = {};
  // products inside a bundle don't bring their own card/bag — the bundle's packaging covers it
  const add = (sku, q, inBundle) => {
    const comp = db.components[sku] || (item(sku).kind === 'product' ? PACK : null);
    if (item(sku).kind !== 'bundle') out[sku] = (out[sku]||0) + q;
    if (comp && !inBundle) for (const [c, n] of Object.entries(comp)) add(c, n*q, item(sku).kind === 'bundle');
  };
  lines.forEach(l => add(l.sku, l.qty, false));
  return out;
}

function move(sku, delta, reason, ref) {
  item(sku).stock += delta;
  db.moves.unshift({ id: uid(), sku, delta, reason, ref, at: new Date().toISOString() });
}

export function shippingFee(subtotal, gov) {
  if (subtotal >= db.settings.freeOver) return 0;
  const r = db.rates.find(r => r.gov === gov);
  return r && r.fee != null ? Number(r.fee) : 0;
}

// ---- what an order costs under the shop's own rules (same code in store.js and shopify-create)
// Shopify gives one automatic discount per order (the best one); free shipping joins it only when both allow that.
function quote(rules, lines, gov, pickup, pidOf) {
  const r2 = n => Math.round(n * 100) / 100, now = Date.now(), sum = ls => ls.reduce((t, l) => t + Number(l.price) * Number(l.qty), 0), count = ls => ls.reduce((t, l) => t + Number(l.qty), 0);
  const gross = r2(sum(lines)), on = d => (!d.startsAt || Date.parse(d.startsAt) <= now) && (!d.endsAt || Date.parse(d.endsAt) > now), cut = [], free = [];
  const zone = pickup ? null : rules.zones.find(z => z.govs.includes(gov)) || rules.zones.find(z => z.rest);
  const feeAt = sub => { const ok = (zone?.rates || []).filter(r => (r.min == null || sub >= r.min) && (r.max == null || sub <= r.max)); return ok.length ? Math.min(...ok.map(r => r.price)) : null; };
  for (const d of rules.discounts) if (d.kind !== 'other' && on(d)) {
    const mine = d.pids ? lines.filter(l => d.pids.includes(String(pidOf(l.sku)))) : lines, base = sum(mine);
    if (!mine.length || !(base > 0) || (d.minQty && count(mine) < d.minQty)) continue;
    if (d.kind === 'ship') free.push(d);
    else if (!d.minSub || base >= d.minSub) cut.push({ d, off: r2(Math.min(base, d.type === 'percent' ? base * d.value / 100 : d.value * (d.each ? count(mine) : 1))) });
  }
  const plans = [{ off: 0 }, ...cut].map(c => {
    const sub = r2(gross - c.off), fee = pickup ? 0 : feeAt(sub);
    const s = fee && free.find(f => (!f.minSub || sub >= f.minSub) && (f.maxShip == null || fee <= f.maxShip) && (!c.d || (c.d.withShip && f.withOrder)));
    return { gross, discount: c.off, title: c.d?.title || '', subtotal: sub, fee: s ? 0 : fee || 0, freeBy: s ? s.title : '', noRate: !pickup && fee == null };
  });
  return plans.reduce((a, b) => b.subtotal + b.fee < a.subtotal + a.fee ? b : a);
}

// shipping prices and automatic discounts live in Shopify; db.shop_rules is our copy (see the shopify-rules function)
export const rules = () => db.shop_rules || null;
export const priceOf = (lines, gov, delivery) => {
  if (db.shop_rules) return quote(db.shop_rules, lines, gov, delivery === 'pickup', sku => item(sku).shopifyId || '');
  const gross = lines.reduce((t, l) => t + l.price * l.qty, 0), fee = delivery === 'pickup' ? 0 : shippingFee(gross, gov);   // not linked yet
  return { gross, discount: 0, title: '', subtotal: gross, fee, freeBy: fee || delivery === 'pickup' || gross < db.settings.freeOver ? '' : 'شحن مجاني', noRate: delivery !== 'pickup' && gross < db.settings.freeOver && !db.rates.find(r => r.gov === gov && r.fee != null) };
};
export async function rulesCall(body) {
  if (!cloud) throw new Error('مش متاح في النسخة التجريبية');
  const { data, error } = await sb.functions.invoke('shopify-rules', { body });
  let m = data?.error || '';
  if (error) { m = error.message; try { const j = await error.context.json(); if (j?.error) m = j.error; } catch {} }
  if (m) throw new Error(m);
  const before = JSON.stringify(sorted(db.shop_rules)), now = JSON.stringify(sorted(data.rules));
  if (before !== now) applyRecord({ collection: 'shop_rules', id: 'main', data: data.rules });
  return before !== now;
}
const sorted = x => Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x;
let rulesAt = 0;
export async function freshRules(maxAge = 15000) {   // true when Shopify had something new
  if (!cloud || !member || Date.now() - rulesAt < maxAge) return false;
  rulesAt = Date.now();
  try { return await rulesCall({ action: 'read' }); } catch (e) { console.warn('shop rules:', e.message); return false; }
}

// order numbers come from a database sequence in the cloud, so two people can't get the same one.
// Hand-made orders use WA- (WhatsApp) or M- (manual) so they never clash with Shopify's #numbers.
async function nextNo(source) {
  if (!cloud) return source === 'whatsapp' ? 'WA-' + String(++db.seq.wa).padStart(4,'0') : 'M-' + String(db.seq.m = (db.seq.m || 0) + 1).padStart(4,'0');
  const { data, error } = await sb.rpc('next_order_no', { kind: source === 'whatsapp' ? 'whatsapp' : 'manual' });
  if (error) throw new Error('مقدرناش ناخد رقم أوردر، جرّب تاني'); return data;
}
export async function createOrder({ source, via = '', delivery = 'bosta', name, phone, gov, address, payment, lines, notes }) {
  if (cloud) {   // every order gets its number from Shopify, so the whole system shares one series (#1001…)
    const p = priceOf(lines.map(l => ({ ...l, price: item(l.sku).price })), gov, delivery);   // the server works it out again with Shopify's latest rules
    const { data, error } = await sb.functions.invoke('shopify-create', { body: { source, via, delivery, name, phone, gov, address, payment, notes: notes || '',
      lines: lines.map(l => ({ ...l, price: item(l.sku).price })), subtotal: p.subtotal, fee: p.fee, total: p.subtotal + p.fee, discountTitle: p.title } });
    let m = data?.error || '';
    if (error) { m = error.message; try { const j = await error.context.json(); if (j?.error) m = j.error; } catch {} }
    if (!m) { applyRecord({ collection: 'orders', id: data.order.no, data: data.order }); const o = db.orders.find(o => o.no === data.order.no); if (via) o.via = via; save(); return o; }
    if (!/write_orders|access denied/i.test(m)) throw new Error(m);
    console.warn('Shopify order creation not allowed yet, using our own numbers:', m);   // until the Shopify app gets write_orders
  }
  const no = await nextNo(source);
  const { subtotal, fee, title } = priceOf(lines.map(l => ({ ...l, price: item(l.sku).price })), gov, delivery);
  if (delivery === 'pickup') { gov = gov || '—'; address = address || 'استلام من عندنا'; }
  const o = {
    no, source, ...(via && { via }), delivery, name, phone, gov, address, payment, notes: notes||'',
    lines: lines.map(l => ({ ...l, price: item(l.sku).price })),
    subtotal, fee, total: subtotal + fee, ...(title && { discountTitle: title }), status: payment !== 'xpay' && isVrobo(phone) ? 'vrobo' : 'new', paid: payment === 'xpay',
    tracking:'', returnReason:'', assignee:'',
    events:[{ to:'new', at:new Date().toISOString() }], createdAt:new Date().toISOString(),
  };
  o.events[0].to = o.status;
  db.orders.unshift(o); save(); return o;
}

export function setStatus(no, to, extra = {}) {
  const o = db.orders.find(o => o.no === no);
  if (!nextFor(o).includes(to) || to === 'editing' || (o.status === 'editing' && to !== 'cancelled')) throw new Error('انتقال غير مسموح');   // edits go through startEdit / finishEdit
  if (o.status === 'vrobo' && to === 'confirmed' && !o.paid) {
    const d = Number(extra.deposit);
    if (!(d > 0)) throw new Error('سجّل الديبوزت الأول');
    if (d > o.total) throw new Error('الديبوزت أكبر من إجمالي الأوردر');
  }
  if (o.status === 'editing') { Object.assign(o, o.editFrom); delete o.editFrom; }
  // packed but never left: everything goes back on the shelf
  if (to === 'cancelled' && ['packing', 'ready_pickup'].includes(o.status))
    for (const [s,q] of Object.entries(consumption(o.lines))) move(s, q, 'return', no);
  // stock leaves when packing starts; comes back only when the parcel is physically back
  if (to === 'packing') for (const [s,q] of Object.entries(consumption(o.lines))) move(s, -q, 'order', no);
  if (to === 'returned' && ['failed','delivered'].includes(o.status) && extra.returnReason !== DAMAGED)
    for (const [s,q] of Object.entries(consumption(o.lines))) move(s, q, 'return', no);   // with its card and bag
  if (to === 'delivered') { o.deliveredAt = new Date().toISOString(); if (o.payment === 'cod') o.paid = true; }
  Object.assign(o, extra);
  o.events.push({ from:o.status, to, at:new Date().toISOString(), by: who(), note: extra.returnReason || extra.cancelReason || (extra.deposit ? `ديبوزت ${extra.deposit} ج` : '') });
  o.status = to; save();
}

// cancel in Shopify and here together; if Shopify refuses, nothing changes
export const cancelOrder = async (no, reason) => cloud ? close('cancel', no, reason) : (setStatus(no, 'cancelled', { cancelReason: reason }), '');
// back from the courier or the customer: shelf here, then the Shopify order is closed. Calling it again retries only Shopify
export const returnOrder = async (no, reason) => cloud ? close('return', no, reason) : (setStatus(no, 'returned', { returnReason: reason }), '');
export const shopShip = no => db.shop_ship?.[no];
export async function shipNow(no) {
  const { data, error } = await sb.functions.invoke('shopify-create', { body: { action: 'ship', no } });
  if (error || data?.error) throw new Error(data?.error || 'ما وصلناش لـ Shopify، جرّب تاني');
  return data.warn || '';
}
async function close(action, no, reason) {
  const { data, error } = await sb.functions.invoke('shopify-create', { body: { action, no, reason } });
  let m = data?.error || '';
  if (error) { m = error.message; try { const j = await error.context.json(); if (j?.error) m = j.error; } catch {} }
  if (m) throw new Error(m);
  applyRecord({ collection: 'orders', id: no, data: data.order });
  // an exchange has no deposit to give back, and pieces that came back have their own amount: only Shopify's part of the message is true for them
  if (data.order.swap || retsOf(data.order).length) return data.order.shopOpen ? `الأوردر ما اتقفلش على Shopify: ${data.order.shopOpen}` : '';
  return data.warn || '';
}

// ---- after delivery: the customer sends pieces back (return) or swaps them (exchange).
// Each request is kept on the order in `rets`: wait → back, or dropped. The shelf moves only at "back", and only for those pieces.
// An exchange also makes a normal new order carrying `swap`; its `deposit` is what she does not pay again, so the courier collects the difference only.
const r2 = n => Math.round(n * 100) / 100;
const grossOf = ls => ls.reduce((t, l) => t + Number(l.price) * Number(l.qty), 0);
export const retsOf = o => (o.rets || []).filter(r => r.status !== 'dropped');
const backOf = o => retsOf(o).filter(r => r.status === 'back');
const byNo = no => db.orders.find(o => o.no === no);
const less = (lines, rets) => {   // lines of the same product are joined, then the returned pieces come off
  const m = new Map();
  for (const l of lines) { const x = m.get(l.sku); x ? (x.price = (x.price * x.qty + l.price * l.qty) / (x.qty + l.qty), x.qty += l.qty) : m.set(l.sku, { sku: l.sku, qty: +l.qty, price: +l.price }); }
  for (const r of rets) for (const l of r.lines) if (m.has(l.sku)) m.get(l.sku).qty -= l.qty;
  return [...m.values()].filter(l => l.qty > 0);
};
export const leftOf = o => less(o.lines, retsOf(o));
export const canRet = o => o.status === 'delivered' && leftOf(o).length > 0;
// how an exchange order is paid. She keeps the discount she had (off), pays the shipping agreed on (pay), and her old pieces cover the rest
export function swapOf(o) {
  const s = o.swap; if (!s) return { off: 0, ship: 0, used: 0, due: codOf(o), back: 0 };
  const gross = grossOf(o.lines), had = Math.max(0, s.gross - s.credit), own = Math.max(0, gross - o.subtotal);
  const off = s.gross > 0 ? r2(Math.max(0, had * Math.min(1, gross / s.gross) - own)) : 0, ship = r2(Math.max(0, (o.fee || 0) - s.pay));
  const net = r2(Math.max(0, o.total - off - ship)), used = Math.min(s.credit, net);
  return { off, ship, used, due: r2(net - used), back: r2(s.credit - used) };
}
const setSwap = o => { if (o.swap) { const x = swapOf(o); o.deposit = r2(o.total - x.due); } };
// what these pieces really cost her, with her share of the order's discount
export const worthOf = (o, lines) => { const g = grossOf(o.lines); return g > 0 ? r2(grossOf(lines) * (o.subtotal - swapOf(o).off) / g) : 0; };
// money an order really brought: no exchange discounts, no value of pieces that came back
export const netOf = o => { const x = swapOf(o); return r2(o.total - x.off - x.ship - backOf(o).reduce((t, r) => t + r.value, 0)); };
// orders whose money counts: delivered, or fully returned piece by piece (the shipping she paid stays with us)
export const earned = o => o.status === 'delivered' || (o.status === 'returned' && backOf(o).length > 0);
export const soldLines = o => less(o.lines, backOf(o));
export const spentLines = o => o.status === 'delivered' ? less(o.lines, backOf(o).filter(r => !r.damaged)) : backOf(o).filter(r => r.damaged).flatMap(r => r.lines);   // left the shelf for good
export const owedByBosta = o => earned(o) && o.delivery !== 'pickup' && o.payment === 'cod' && !o.settled && codOf(o) > 0;
const alive = n => !!n && n.status !== 'cancelled' && (n.status !== 'returned' || backOf(n).length > 0);
export const refundOf = r => r.refund ? 0 : r.type === 'exchange' && alive(byNo(r.newNo)) ? swapOf(byNo(r.newNo)).back : r.value;
export const canDrop = r => r.status === 'wait' && (r.type === 'return' || !alive(byNo(r.newNo)));
export const retOpen = r => r.status === 'wait' || (r.status === 'back' && refundOf(r) > 0);
export const openRets = () => db.orders.flatMap(o => retsOf(o).filter(retOpen).map(r => ({ o, r })));
export const namesOf = lines => lines.map(l => `${item(l.sku).name}${l.qty > 1 ? ` ×${l.qty}` : ''}`).join(' + ');
export const swapQuote = (o, back, lines, pay) => {   // before saving: what the new order would cost and what is left to pay
  const ls = lines.map(l => ({ ...l, price: item(l.sku).price })), p = priceOf(ls, o.gov, o.delivery), credit = worthOf(o, back);
  const n = { lines: ls, subtotal: p.subtotal, fee: p.fee, total: p.subtotal + p.fee };
  return { ...n, credit, ...swapOf({ ...n, swap: { credit, gross: grossOf(back), pay: pay ? p.fee : 0 } }) };
};
export async function startRet(no, { type, lines, reason, value, newLines = [], pay }) {
  let o = byNo(no); const left = Object.fromEntries(leftOf(o).map(l => [l.sku, l]));
  if (o.status !== 'delivered') throw new Error('الأوردر لازم يكون اتسلم الأول');
  if (!lines.length) throw new Error('اختار القطع اللي هترجع');
  if (lines.some(l => !left[l.sku] || !(l.qty > 0) || l.qty > left[l.sku].qty)) throw new Error('الكمية أكبر من اللي مع العميلة');
  lines = lines.map(l => ({ sku: l.sku, qty: l.qty, price: left[l.sku].price }));
  const id = uid(), at = new Date().toISOString(), r = { id, type, lines, reason, status: 'wait', at, by: who(), value: worthOf(o, lines) };
  if (type === 'exchange') {
    if (!newLines.length) throw new Error('اختار المنتج البديل');
    const n = await createOrder({ source: 'whatsapp', via: sourceOf(o), delivery: o.delivery || 'bosta', name: o.name, phone: o.phone, gov: o.gov, address: o.address, payment: 'cod', lines: newLines, notes: `تبديل لأوردر ${no}` });
    n.swap = { of: no, id, credit: r.value, gross: grossOf(lines), pay: pay ? Number(n.fee) || 0 : 0 }; setSwap(n);
    n.events.push({ from: n.status, to: 'confirmed', at, by: who(), note: `تبديل لأوردر ${no}` }); n.status = 'confirmed';   // she asked for it herself: nothing to confirm
    if (o.test) n.test = true;
    r.newNo = n.no; o = byNo(no);
  } else {
    r.value = r2(Number(value));
    if (!(r.value >= 0) || r.value > netOf(o)) throw new Error(`المبلغ لازم يكون من صفر لحد ${netOf(o)} ج`);
  }
  delete o.archived; (o.rets ||= []).push(r);
  o.events.push({ from: o.status, to: o.status, at, by: who(), note: `${type === 'exchange' ? `تبديل بأوردر ${r.newNo}` : 'العميلة هترجّع'}: ${namesOf(lines)}` });
  save(); return r;
}
const flush = async () => { if (cloud) { clearTimeout(pushTimer); await push(); } };
export async function retBack(no, id, damaged) {
  let o = byNo(no), r = o.rets.find(x => x.id === id), warn = '';
  if (r.status !== 'wait') throw new Error('القطع دي اتسجلت قبل كده');
  const whole = retsOf(o).length === 1 && !less(o.lines, [r]).length, why = damaged ? DAMAGED : r.reason;
  if (whole) {   // nothing is left with her: the order itself is returned, and closed in Shopify
    const mine = r;
    if (cloud) { await flush(); warn = await close('return', no, why); }
    else { o.rets = o.rets.filter(x => x !== mine); try { setStatus(no, 'returned', { returnReason: why }); } finally { o.rets.push(mine); } }
    o = byNo(no); r = (o.rets ||= []).find(x => x.id === id); if (!r) o.rets.push(r = mine);
  } else if (!damaged) for (const [s, q] of Object.entries(consumption(r.lines))) move(s, q, 'return', no);
  const at = new Date().toISOString(); Object.assign(r, { status: 'back', backAt: at, damaged: !!damaged });
  if (!whole) o.events.push({ from: o.status, to: o.status, at, by: who(), note: `رجع${damaged ? ' تالف' : ''}: ${namesOf(r.lines)}` });
  save(); return warn;
}
export function dropRet(no, id) {
  const o = byNo(no), r = o.rets.find(x => x.id === id);
  if (!canDrop(r)) throw new Error('الغي أوردر التبديل الأول');
  r.status = 'dropped'; o.events.push({ from: o.status, to: o.status, at: new Date().toISOString(), by: who(), note: `اتلغى طلب ${TICKET_TYPE[r.type]}: ${namesOf(r.lines)}` }); save();
}
export function markRefund(no, id) {   // we only write it down; the money is sent by a person
  const o = byNo(no), r = o.rets.find(x => x.id === id), amount = refundOf(r); if (r.status !== 'back' || !(amount > 0)) return 0;
  r.refund = { amount, at: new Date().toISOString(), by: who() };
  o.events.push({ from: o.status, to: o.status, at: r.refund.at, by: who(), note: `رجّعنا للعميلة ${amount} ج` }); save(); return amount;
}

// change status and get back a function that puts everything (order + stock) back as it was
export function setStatusUndoable(no, to, extra = {}) {
  const o = db.orders.find(x => x.no === no), before = JSON.parse(JSON.stringify(o)), m0 = db.moves.length;
  setStatus(no, to, extra);
  const made = db.moves.slice(0, db.moves.length - m0);
  return () => {
    for (const m of made) move(m.sku, -m.delta, 'manual', `${no} تراجع`);
    const cur = db.orders.find(x => x.no === no); for (const k of Object.keys(extra)) if (!(k in before)) delete cur[k];
    Object.assign(cur, before, { events: [...before.events, { from: to, to: before.status, at: new Date().toISOString(), by: who(), note: 'تراجع' }] });
    save();
  };
}

// ---- archive: finished orders put out of sight. The status stays (money, reports and stock still count them), and it is not Shopify's archive.
// The mark holds the status it was made at, so an archived order that moves again (a late return) comes back into view by itself.
export const isArchived = o => !!o.archived && o.archived.status === o.status;
export const canArchive = o => ['delivered', 'returned', 'cancelled'].includes(o.status) && !o.shopOpen && !isArchived(o) && !retsOf(o).some(retOpen);
export function setArchived(nos, on) {
  const list = db.orders.filter(o => nos.includes(o.no) && (on ? canArchive(o) : isArchived(o)));
  for (const o of list) if (on) o.archived = { status: o.status, at: new Date().toISOString() }; else delete o.archived;
  if (list.length) save(); return list.map(o => o.no);
}

// ---- test orders: marked by hand, kept out of every total. Status, stock and Shopify are not touched.
export const isTest = o => !!o.test || o.source === 'test';
export function setTest(nos, on) {
  const list = db.orders.filter(o => nos.includes(o.no) && o.source !== 'test' && !!o.test !== on);
  for (const o of list) if (on) o.test = true; else delete o.test;
  if (list.length) save(); return list.map(o => o.no);
}

const who = () => member?.name || '';
// confirmation calls nobody answered, and notes the team leaves each other on an order
export function noAnswer(no) { const o = db.orders.find(x => x.no === no); (o.calls ||= []).push({ at: new Date().toISOString(), by: who() }); if (!o.assignee) o.assignee = who(); save(); }
export function undoNoAnswer(no, assignee) { const o = db.orders.find(x => x.no === no); o.calls.pop(); o.assignee = assignee; save(); }
export function addNote(no, text) { const o = db.orders.find(x => x.no === no); (o.team ||= []).push({ at: new Date().toISOString(), by: who(), text }); save(); }
export function updateOrder(no, patch) { Object.assign(db.orders.find(o => o.no === no), patch); save(); }

// what packing this order would take from the shelf, and what's missing
export function shortages(no) {
  const o = db.orders.find(x => x.no === no);
  return Object.entries(consumption(o.lines)).map(([sku, need]) => ({ sku, name: item(sku).name, need, have: item(sku).stock }))
    .filter(x => x.have < x.need);
}

// units held by open orders that haven't been packed yet (new / confirmed / awb / postponed / vrobo)
export function reserved() {
  const out = {};
  for (const o of db.orders) if (['new', 'confirmed', 'awb', 'postponed', 'vrobo', 'editing'].includes(o.status))
    for (const [sku, q] of Object.entries(consumption(o.editFrom?.lines || o.lines))) if (item(sku).kind === 'product') out[sku] = (out[sku] || 0) + q;
  return out;
}

// edit an order until it's handed to the courier
// ---- editing: the order moves to 'editing' (keeping a copy of what it was), gets changed, then goes back to 'confirmed'.
// Until then Shopify and the reserved stock stay as they were; confirming sends the change to both.
export const EDITABLE = ['new', 'confirmed', 'awb', 'postponed', 'packing', 'ready_pickup'];
const EDIT_KEYS = ['delivery', 'name', 'phone', 'gov', 'address', 'payment', 'paid', 'notes', 'lines', 'subtotal', 'fee', 'total', 'discountTitle'];
export const canEdit = o => EDITABLE.includes(o.status) && !o.tracking;
export function startEdit(no) {
  const o = db.orders.find(x => x.no === no);
  if (!canEdit(o)) throw new Error('الأوردر اتشحن، مينفعش يتعدّل');
  if (['packing', 'ready_pickup'].includes(o.status)) for (const [s, q] of Object.entries(consumption(o.lines))) move(s, q, 'manual', `${no} تعديل`);   // back on the shelf; packing takes it again
  o.editFrom = JSON.parse(JSON.stringify(Object.fromEntries(EDIT_KEYS.map(k => [k, o[k] ?? '']))));
  o.events.push({ from: o.status, to: 'editing', at: new Date().toISOString(), by: who() });
  o.status = 'editing'; save();
}
function costAfter(was, lines, gov, delivery) {
  const sum = ls => ls.reduce((t, l) => t + l.price * l.qty, 0), old = Object.fromEntries(was.lines.map(l => [l.sku, l.price]));
  lines = lines.map(l => ({ ...l, price: old[l.sku] ?? item(l.sku).price }));                      // what was ordered keeps its price
  const key = ls => ls.map(l => `${l.sku}:${l.qty}`).sort().join(), had = Math.max(0, sum(was.lines) - was.subtotal), q = priceOf(lines, gov, delivery);
  // same products: the order keeps the discount it was sold with. Other products: today's rule, and adding more never costs her the discount she had
  const keep = key(lines) === key(was.lines) || !db.shop_rules || (sum(lines) >= sum(was.lines) && had > q.discount), off = keep ? had : q.discount;
  const subtotal = Math.max(0, Math.round((sum(lines) - off) * 100) / 100), discountTitle = keep ? was.discountTitle || '' : q.title;
  const before = priceOf(was.lines, was.gov, was.delivery).fee, after = q.fee, fee = before === after ? was.fee : after;
  return { lines, subtotal, fee, discountTitle };
}
export function editOrder(no, { delivery, name, phone, gov, address, payment, lines, notes }) {
  const o = db.orders.find(x => x.no === no), was = o.editFrom;
  if (o.status !== 'editing' || !was) throw new Error('حوّل الأوردر لـ "بيتعدل" الأول');
  if (!lines.length) throw new Error('الأوردر لازم يكون فيه منتج');
  const c = costAfter(was, lines, gov, delivery), { subtotal, fee, discountTitle } = c; lines = c.lines;
  Object.assign(o, { delivery, name, phone, payment, notes: notes || '',
    gov: delivery === 'pickup' ? '—' : gov, address: delivery === 'pickup' ? 'استلام من عندنا' : address,
    lines, subtotal, fee, total: subtotal + fee, discountTitle, paid: payment === 'xpay' ? true : was.payment === payment && !!was.paid });
  setSwap(o); save();
}
// what an edited order would cost, for the form
export function editPrice(no, lines, gov, delivery) {
  const o = db.orders.find(x => x.no === no), was = o.editFrom || o, c = costAfter(was, lines, gov, delivery);
  return { ...priceOf(c.lines, gov, delivery), title: c.discountTitle, discount: Math.round((c.lines.reduce((t, l) => t + l.price * l.qty, 0) - c.subtotal) * 100) / 100, subtotal: c.subtotal, fee: c.fee, freeBy: '' };
}
export async function finishEdit(no) {
  const o = db.orders.find(x => x.no === no);
  if (o.status !== 'editing') throw new Error('الأوردر مش في حالة تعديل');
  if (cloud) {
    const { data, error } = await sb.functions.invoke('shopify-create', { body: { action: 'edit', no, order: Object.fromEntries(EDIT_KEYS.map(k => [k, o[k]])) } });
    let m = data?.error || '';
    if (error) { m = error.message; try { const j = await error.context.json(); if (j?.error) m = j.error; } catch {} }
    if (m) throw new Error(/order_?edits|access denied/i.test(m) ? 'Shopify محتاج صلاحية write_order_edits لتطبيق Velvina Ops' : m);
    applyRecord({ collection: 'orders', id: no, data: data.order }); const n = byNo(no); if (n.swap) { setSwap(n); save(); } return data.warn || '';
  }
  delete o.editFrom; o.events.push({ from: 'editing', to: 'confirmed', at: new Date().toISOString(), by: who(), note: 'اتعدّل' }); o.status = 'confirmed'; save(); return '';
}
// changed their mind: everything goes back to how it was before the edit
export function dropEdit(no) {
  const o = db.orders.find(x => x.no === no); if (o.status !== 'editing') return;
  Object.assign(o, o.editFrom); delete o.editFrom; setSwap(o);
  o.events.push({ from: 'editing', to: 'confirmed', at: new Date().toISOString(), by: who(), note: 'من غير تعديل' }); o.status = 'confirmed'; save();
}

// name, price and stock are kept in step with Shopify, both ways, by the shopify-stock function
export function addItem({ name, price, stock, min }) {
  name = String(name).trim().replace(/\s+/g, ' '); price = Number(price); stock = Math.floor(Number(stock) || 0); min = Math.floor(Number(min) || 0);
  if (!name) throw new Error('اكتب اسم المنتج');
  if (!(price > 0)) throw new Error('السعر لازم يكون أكبر من صفر');
  if (stock < 0 || min < 0) throw new Error('الكمية مينفعش تبقى بالسالب');
  if (db.items.some(i => i.name.toLowerCase() === name.toLowerCase())) throw new Error('فيه صنف بنفس الاسم');
  let sku; do sku = 'P' + Math.random().toString(36).slice(2, 7).toUpperCase(); while (db.items.some(i => i.sku === sku));
  db.items.push({ sku, name, kind: 'product', price, stock: 0, min, toShopify: true });   // the server creates it in Shopify as a draft
  db.items.sort(SORT.items); if (stock) move(sku, stock, 'manual', 'منتج جديد'); save(); return item(sku);
}
export function editItem(sku, { name, price }) {
  name = String(name).trim().replace(/\s+/g, ' '); price = Number(price);
  if (!name) throw new Error('اكتب اسم المنتج');
  if (!(price > 0)) throw new Error('السعر لازم يكون أكبر من صفر');
  if (db.items.some(i => i.sku !== sku && i.name.toLowerCase() === name.toLowerCase())) throw new Error('فيه صنف تاني بنفس الاسم');
  const i = item(sku); if (i.name === name && i.price === price) return false;
  Object.assign(i, { name, price }); save(); return true;
}
export function adjustStock(sku, delta, reason) { move(sku, delta, reason, 'يدوي'); save(); }

export function addBatch({ sku, qty, supplier, expected, cost }) {
  db.batches.unshift({ id: ++db.seq.batch, sku, qty:+qty, supplier, expected, cost: cost ? +cost : null, status:'ordered', at:new Date().toISOString() });
  save();
}
export const BATCH = { ordered:'اتطلب', producing:'في التصنيع', arrived:'وصل', counted:'اتعد' };
export function advanceBatch(id, countedQty) {
  const b = db.batches.find(b => b.id === id);
  const order = ['ordered','producing','arrived','counted'];
  const nxt = order[order.indexOf(b.status)+1]; if (!nxt) return;
  if (nxt === 'counted') { b.countedQty = countedQty ?? b.qty; move(b.sku, b.countedQty, 'batch', 'دفعة ' + b.id); }
  b.status = nxt; save();
}

export function setRate(gov, fee) { db.rates.find(r => r.gov === gov).fee = fee === '' ? null : +fee; save(); }
export function toggleCheck(id) { const c = db.checklist.find(c => c.id === id); c.done = !c.done; save(); }

export function exportJSON() { return JSON.stringify(db, null, 2); }
export function resetDemo() { if (cloud) throw new Error('مش متاح على النسخة المشتركة'); db = seed(); ensure(); }

// ================= customers & customer service =================
const TEMPLATES = [
  ['confirm', 'تأكيد الأوردر', 'أهلًا {name} 🤍 معاكي Velvina.\nبنأكد أوردرك {no}: {items}\nالإجمالي {total} ج، {payment}.\nالعنوان: {address}\nنأكد ونبدأ التجهيز؟'],
  ['shipped', 'اتشحن', 'أهلًا {name}، أوردرك {no} اتسلم لـ Bosta النهارده.\nرقم الشحنة: {tracking}\nهيوصلك خلال 2–4 أيام إن شاء الله.'],
  ['pickup', 'جاهز للاستلام', 'أهلًا {name} 🤍 أوردرك {no} جاهز.\nتقدري تيجي تستلميه في الميعاد اللي يناسبك، قوليلنا إمتى.'],
  ['delay', 'تأخير', 'أهلًا {name}، آسفين على التأخير في أوردر {no}.\nبنتابع مع Bosta وهنطمنك أول ما يتحرك.'],
  ['failed', 'فشل التوصيل', 'أهلًا {name}، المندوب حاول يوصل أوردر {no} ومعرفش يوصلك.\nممكن تأكديلنا العنوان والميعاد المناسب؟'],
  ['followup', 'متابعة بعد 14 يوم', 'أهلًا {name} 🤍\nبقالك أسبوعين مع {items}. حابين نطمن عليكي: إيه رأيك لحد دلوقتي؟\nولو حابة، تقييمك على الموقع بيفرق معانا جدًا.'],
  ['return', 'المرتجع والاستبدال', 'أهلًا {name}، استلمنا طلبك بخصوص أوردر {no}.\nهنراجعه ونرد عليكي خلال 24 ساعة.'],
];

function ensure() {
  db.custNotes ||= {};
  db.templates ||= TEMPLATES.map(([id, title, body]) => ({ id, title, body }));
  db.tickets ||= [];
  db.followed ||= {};
  db.vrobo ||= {};
  db.leaves ||= {};     // id → { email, name, from, to, note, status }
  db.profiles ||= {};   // email → { photo }: each person looks after their own
  db.seq.ticket ||= 0;
  save();
}
ensure();

export const normPhone = p => String(p || '').replace(/\D/g, '').replace(/^20/, '0');

// Vrobo: customers who must pay a deposit first. Kept by the last 10 digits, so 010…, +2010… and 2010… are the same person.
// shopify-create and shopify-orders read the same list, to send new orders there by themselves.
export const phoneKey = p => { const k = String(p || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '').slice(-10); return k.length === 10 ? k : ''; };
export const isVrobo = phone => !!db.vrobo?.[phoneKey(phone)];
const vroboMoves = (phone, on) => db.orders.filter(o => phoneKey(o.phone) === phoneKey(phone) && (on ? ['new', 'confirmed', 'awb', 'postponed'].includes(o.status) && !o.tracking && !o.paid && !o.deposit : o.status === 'vrobo'));
export const vroboCount = (phone, on) => vroboMoves(phone, on).length;
export function setVrobo(phone, on) {
  const k = phoneKey(phone); if (!k) throw new Error('رقم الموبايل مش مظبوط');
  const at = new Date().toISOString(), list = vroboMoves(phone, on), to = on ? 'vrobo' : 'new';
  db.vrobo[k] = on ? { at } : false;
  for (const o of list) { o.events.push({ from: o.status, to, at, note: on ? 'العميل اتصنّف Vrobo' : 'العميل اتشال من Vrobo' }); o.status = to; }
  save(); return list.length;
}

export function customers() {
  const map = new Map();
  for (const o of db.orders.filter(o => !isTest(o)).reverse()) {           // oldest first
    const k = normPhone(o.phone);
    const c = map.get(k) || { phone: o.phone, key: k, name: o.name, gov: '', orders: [], spent: 0 };
    c.name = o.name; if (o.delivery !== 'pickup' && o.gov) c.gov = o.gov;
    c.orders.push(o);
    if (earned(o)) c.spent += netOf(o);
    map.set(k, c);
  }
  return [...map.values()].map(c => {
    const delivered = c.orders.filter(o => o.status === 'delivered').length;
    const refused = c.orders.filter(o => o.status === 'returned' && ['رفض الاستلام','مش بيرد'].includes(o.returnReason)).length;
    const tags = [], vrobo = isVrobo(c.phone);
    if (vrobo) tags.push(['vrobo', 'Vrobo']);
    if (delivered >= 2) tags.push(['repeat', 'رجعت تشتري']);
    if (c.spent >= 2000) tags.push(['vip', 'VIP']);
    if (refused) tags.push(['risk', 'رفضت استلام']);
    if (c.orders.length === 1) tags.push(['new', 'أول أوردر']);
    return { ...c, vrobo, delivered, refused, tags, last: c.orders.at(-1).createdAt, first: c.orders[0].createdAt, note: db.custNotes[c.key] || '' };
  }).sort((a, b) => new Date(b.last) - new Date(a.last));
}
export function setCustNote(key, note) { db.custNotes[key] = note; save(); }

export function fill(body, o) {
  const items = o.lines.map(l => `${item(l.sku).name}${l.qty > 1 ? ` ×${l.qty}` : ''}`).join(' + ');
  const v = { name: o.name.split(' ')[0], no: o.no, items, total: Number(o.swap ? codOf(o) : o.total).toLocaleString('en-US'),
    payment: o.payment === 'cod' ? 'الدفع عند الاستلام' : 'مدفوع أونلاين', address: o.delivery === 'pickup' ? 'استلام من عندنا' : `${o.address}، ${o.gov}`,
    tracking: o.tracking || '—' };
  return body.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
}
export const waLink = (phone, text = '') => `https://wa.me/${normPhone(phone).replace(/^0/, '20')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export function updateTemplate(id, body) { db.templates.find(t => t.id === id).body = body; save(); }
export const template = id => db.templates.find(t => t.id === id);

// 14-day check-in
export function followups() {
  const now = Date.now();
  return db.orders.filter(o => o.status === 'delivered' && o.deliveredAt && !isTest(o)).map(o => ({ o, d: Math.floor((now - new Date(o.deliveredAt)) / 864e5), done: db.followed[o.no] }));
}
export function markFollowed(no) { db.followed[no] = new Date().toISOString(); save(); }

// returns / exchanges / complaints
export const TICKET_TYPE = { return: 'مرتجع', exchange: 'استبدال', complaint: 'شكوى', question: 'استفسار' };
export const TICKET = { open: 'مفتوح', approved: 'اتوافق عليه', received: 'المنتج وصلنا', resolved: 'اتقفل', rejected: 'مرفوض' };
export const TICKET_NEXT = { open: ['approved', 'resolved', 'rejected'], approved: ['received', 'resolved'], received: ['resolved'], resolved: [], rejected: [] };
export function addTicket({ orderNo, type, reason, note }) {
  const o = db.orders.find(x => x.no === orderNo);
  const t = { id: ++db.seq.ticket, orderNo, phone: o?.phone || '', name: o?.name || '', type, reason, note: note || '', status: 'open',
    events: [{ to: 'open', at: new Date().toISOString() }], createdAt: new Date().toISOString() };
  db.tickets.unshift(t); save(); return t;
}
export function advanceTicket(id, to, note = '') {
  const t = db.tickets.find(x => x.id === id);
  if (!TICKET_NEXT[t.status].includes(to)) throw new Error('انتقال غير مسموح');
  t.status = to; t.events.push({ to, at: new Date().toISOString(), note }); save();
}


// ================= cloud sync (Supabase) =================
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const ARR = { items:'sku', orders:'no', moves:'id', batches:'id', rates:'gov', checklist:'id', templates:'id', tickets:'id', fin_expenses:'id', fin_settlements:'id' };
const MAP = ['custNotes', 'followed', 'vrobo', 'profiles', 'leaves', 'shop_ship'];   // shop_ship: written by the server only, what Shopify knows about each shipment
const ONE = ['settings', 'seq', 'components', 'fin_costs', 'shop_rules'];   // shop_rules: written by the server only
const SKU_ORDER = seed().items.map(i => i.sku);
const rank = i => { const n = SKU_ORDER.indexOf(i.sku); return n >= 0 ? n : i.kind === 'product' ? 2.5 : 99; };   // new products sit after the first three
const SORT = {
  items: (a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name)),
  orders: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  moves: (a, b) => new Date(b.at) - new Date(a.at),
  batches: (a, b) => b.id - a.id, tickets: (a, b) => b.id - a.id,
  checklist: (a, b) => a.id - b.id, rates: (a, b) => GOVS.indexOf(a.gov) - GOVS.indexOf(b.gov),
  templates: () => 0,
  fin_expenses: (a, b) => String(b.date).localeCompare(String(a.date)),
  fin_settlements: (a, b) => String(b.date).localeCompare(String(a.date)),
};

var sb = null, ready = false, snap = new Map(), pushTimer = null, session = null, member = null;  // var: save() can run before this line
const listeners = new Set();
export const onRemote = cb => listeners.add(cb);
export const auth = () => ({ session, member });

function toRecords(d) {
  const out = new Map();
  for (const [c, k] of Object.entries(ARR)) for (const x of d[c] || []) {
    if (x[k] == null) x[k] = uid();
    out.set(`${c}|${x[k]}`, { collection: c, id: String(x[k]), data: x });
  }
  for (const c of MAP) for (const [k, v] of Object.entries(d[c] || {})) out.set(`${c}|${k}`, { collection: c, id: k, data: { v } });
  for (const c of ONE) if (d[c] != null) out.set(`${c}|main`, { collection: c, id: 'main', data: d[c] });
  return out;
}
function applyRecord(r) {
  const c = r.collection;
  if (ARR[c]) {
    const k = ARR[c], list = db[c] ||= [], i = list.findIndex(x => String(x[k]) === r.id);
    if (i >= 0) list[i] = r.data; else list.push(r.data);
    list.sort(SORT[c]);
  } else if (MAP.includes(c)) (db[c] ||= {})[r.id] = r.data.v;
  else if (ONE.includes(c)) db[c] = r.data;
  snap.set(`${c}|${r.id}`, JSON.stringify(r.data));
}

function schedulePush() {
  if (!ready) return;
  clearTimeout(pushTimer); pushTimer = setTimeout(push, 120);
}
async function push() {
  let rows = []; const prevSnap = new Map(snap);
  for (const [key, r] of toRecords(db)) {
    const j = JSON.stringify(r.data);
    if (snap.get(key) !== j) { rows.push({ collection: r.collection, id: r.id, data: r.data, updated_at: new Date().toISOString() }); snap.set(key, j); }
  }
  // items: send the stock CHANGE, the database adds it atomically (two people packing at once can't overwrite each other)
  for (const r of rows.filter(r => r.collection === 'items')) {
    const old = JSON.parse(prevSnap.get(`items|${r.id}`) || 'null'), delta = (Number(r.data.stock) || 0) - (Number(old?.stock) || 0);
    if (!old) continue;
    const { data, error } = await sb.rpc('patch_item', { p_sku: r.id, p_delta: delta, p_patch: r.data });
    if (error) { console.error(error); snap.delete(`items|${r.id}`); listeners.forEach(cb => cb({ error: 'المخزون ما اتحفظش، هنحاول تاني' })); setTimeout(schedulePush, 4000); continue; }
    if (data) applyRecord({ collection: 'items', id: r.id, data });
  }
  const plain = rows.filter(r => r.collection !== 'items' || !prevSnap.get(`items|${r.id}`));
  if (!plain.length) return;
  rows = plain;
  const { error } = await sb.from('records').upsert(rows);
  if (error?.code === '42501') { listeners.forEach(cb => cb({ error: 'مش مسموح لحسابك' })); setTimeout(() => location.reload(), 1500); return; }   // refused, not failed: show what is really saved
  if (error) { console.error(error); rows.forEach(r => snap.delete(`${r.collection}|${r.id}`)); listeners.forEach(cb => cb({ error: 'التعديل ما اتحفظش على السيرفر. هنحاول تاني.' })); setTimeout(schedulePush, 4000); }
}

async function pull() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('records').select('collection,id,data').range(from, from + 999);
    if (error) throw error;
    rows.push(...data); if (data.length < 1000) break;
  }
  if (!rows.length) { db = seed(); snap = new Map(); ready = true; ensure(); await push(); return; }  // first run: seed the shared DB
  db = { orders: [], moves: [], batches: [], items: [], rates: [], checklist: [], templates: [], tickets: [], custNotes: {}, followed: {} };
  snap = new Map(); rows.forEach(applyRecord);
  ready = true; ensure();
}

function live() {
  sb.channel('records').on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, p => {
    const r = p.new; if (!r || !(r.collection in ARR || MAP.includes(r.collection) || ONE.includes(r.collection))) return;   // e.g. shopify_sync is server-only
    if (snap.get(`${r.collection}|${r.id}`) === JSON.stringify(r.data)) return;   // our own echo
    applyRecord(r); listeners.forEach(cb => cb({ by: r.updated_by, collection: r.collection, id: r.id }));
  }).subscribe();
}

// ---- auth: email + password only. No self sign-up, no self reset: the admin sends invite / new-password links.
var linkType = null, linkError = null;
export const link = () => ({ type: linkType, error: linkError });
const SEEN = 'velvina-seen', DAY = 864e5;
const seen = () => localStorage.setItem(SEEN, Date.now());
if (cloud) { let t = 0; for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (session && Date.now() - t > 6e4) { t = Date.now(); seen(); } }, { passive: true });
  setInterval(() => { if (session && Date.now() - (+localStorage.getItem(SEEN) || Date.now()) > DAY) location.reload(); }, 6e5); }

// ---- two-step sign-in: a 6-digit code from an authenticator app. The database refuses everything until it is entered.
export var codeNeeded = false;
const codeDue = async () => { const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); return data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2'; };
const OFFLINE = 'مفيش اتصال. جرّب تاني، أو افتح الموقع من Safari أو Chrome.';
// a phone that went to the codes app and came back may lose its first request or two, so those are sent again
const steady = async go => { for (let i = 0; ; i++) { const x = await go(); if (x.error?.name !== 'AuthRetryableFetchError') return x; if (i === 3) throw new Error(OFFLINE); await new Promise(f => setTimeout(f, 500 * 2 ** i)); } };
const factors = async () => { const { data, error } = await steady(() => sb.auth.mfa.listFactors()); if (error) throw new Error(error.message); return data.all; };
const tryCode = async (factorId, code) => {
  code = String(code || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
  if (code.length !== 6) throw new Error('الكود 6 أرقام.');
  const { error } = await steady(() => sb.auth.mfa.challengeAndVerify({ factorId, code }));
  if (error) throw new Error(/invalid|expired/i.test(error.message) ? 'الكود غلط أو انتهى. اكتب الكود اللي ظاهر دلوقتي.' : error.message);
};
export async function enterCode(code) { await tryCode((session.user.factors?.length ? session.user.factors : await factors()).find(f => f.status === 'verified').id, code); session = (await sb.auth.getSession()).data.session; codeNeeded = false; }
export const twoStep = async () => (await factors()).some(f => f.status === 'verified');
export async function twoStepStart() {
  for (const f of await factors()) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });   // left from a time it was not finished
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'Velvina Ops', friendlyName: `Velvina ${Date.now()}` });
  if (error) throw new Error(error.message); return { id: data.id, qr: 'data:image/svg+xml,' + encodeURIComponent(data.totp.qr_code.slice(data.totp.qr_code.indexOf('<'))), secret: data.totp.secret };
}
export async function twoStepFinish(id, code) { await tryCode(id, code); await sb.auth.signOut({ scope: 'others' }); }
export async function twoStepOff(code) {
  const f = (await factors()).find(x => x.status === 'verified'); await tryCode(f.id, code);
  const { error } = await sb.auth.mfa.unenroll({ factorId: f.id }); if (error) throw new Error(error.message);
  await sb.auth.refreshSession();
}
export async function signInPw(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw error;
  seen(); location.replace(location.pathname + '#today'); location.reload();
}
export async function setPassword(pw) {
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) throw error;
  location.replace(location.pathname + '#today'); location.reload();
}
// the current one is asked for first, so an open laptop is not enough to take over an account
export async function changePassword(now, next, code) {
  if (!cloud) throw new Error('مش متاح في النسخة التجريبية');
  const { error: wrong } = await sb.auth.signInWithPassword({ email: session.user.email, password: now });
  if (wrong) throw new Error(/invalid/i.test(wrong.message) ? 'الباسورد الحالي غلط.' : wrong.message);
  if (await codeDue()) await enterCode(code);   // signing in again asks for the code again
  const { error } = await sb.auth.updateUser({ password: next });
  if (!error) await sb.auth.signOut({ scope: 'others' });   // whoever was in with the old one is out
  if (error) throw new Error(/different/i.test(error.message) ? 'الجديد لازم يكون مختلف عن الحالي.' : /weak|at least/i.test(error.message) ? 'الباسورد ضعيف، اختار واحد أطول.' : error.message);
}
// profile photos
export const myEmail = () => String(member?.email || 'demo').toLowerCase();
export const photoOf = email => db.profiles?.[String(email || '').toLowerCase()]?.photo || '';
export const profileOf = email => db.profiles?.[String(email || '').toLowerCase()] || {};
async function saveOne(collection, id, v) {   // saved on its own, so a refusal is said once and never retried behind the scenes
  const data = { v };
  if (cloud) { const { error } = await sb.from('records').upsert({ collection, id, data, updated_at: new Date().toISOString() }); if (error) { console.error(error); throw new Error('ما اتحفظش، جرّب تاني'); } }
  (db[collection] ||= {})[id] = v; snap.set(`${collection}|${id}`, JSON.stringify(data)); if (!cloud) save();
}
export const setMyProfile = patch => saveOne('profiles', myEmail(), { ...profileOf(myEmail()), ...patch });
export const leaves = () => Object.entries(db.leaves || {}).map(([id, l]) => ({ id, ...l })).filter(l => ['wait', 'ok', 'no'].includes(l.status) && l.from && l.to);
export const setLeave = (id, patch) => saveOne('leaves', id, { ...db.leaves?.[id], ...patch, at: new Date().toISOString() });
// demo only: look at the app the way each role sees it
export const demoRole = role => { if (cloud) return; role ? localStorage.setItem('velvina-demo-role', role) : localStorage.removeItem('velvina-demo-role'); location.reload(); };
export async function signOut() { await sb.auth.signOut({ scope: 'local' }); location.replace(location.pathname); location.reload(); }

// team (admin)
export async function teamList() {
  const { data, error } = await sb.from('team').select('email,name,role,active,created_at').order('created_at');
  if (error) throw error; return data;
}
export async function teamAdmin(body) {
  const { data, error } = await sb.functions.invoke('team-admin', { body: { ...body, redirectTo: location.origin + location.pathname } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

if (!cloud) { const role = localStorage.getItem('velvina-demo-role'); if (role) member = { email: 'demo', name: 'سارة محمد', role, active: true }; }
if (cloud) {
  // read what kind of email link brought us here before supabase-js consumes the URL
  const h = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search);
  linkType = h.get('type') || q.get('type');
  linkError = h.get('error_description') || q.get('error_description');
  const { createClient } = await (await import('./libs.js?v=59')).lib('supabase');
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true } });
  session = (await sb.auth.getSession()).data.session;
  // a whole day without a touch on this device: ask for the password again
  if (session && !linkType && Date.now() - (+localStorage.getItem(SEEN) || Date.now()) > DAY) { await sb.auth.signOut({ scope: 'local' }); session = null; }
  if (session) { seen(); if (await codeDue()) codeNeeded = true; }
  if (session && !codeNeeded) {
    member = (await sb.from('team').select('email,name,role,active,created_at').ilike('email', session.user.email.replace(/[\\%_]/g, '\\$&')).maybeSingle()).data;
    if (member && !member.active) member = null;
    if (member) { await pull(); live(); }
  }
}

// audit log (admin only — enforced by the database)
export async function auditList({ actor = '', collection = '', before = null, limit = 150 } = {}) {
  let q = sb.from('audit_log').select('id,at,actor,collection,record_id,action,old_data,new_data').order('at', { ascending: false }).limit(limit);
  if (actor) q = q.eq('actor', actor);
  if (collection) q = q.eq('collection', collection);
  if (before) q = q.lt('at', before);
  const { data, error } = await q;
  if (error) throw error; return data;
}

// product reviews from the shop: their own table, so the customer's words can't be edited from here (the database refuses it)
const DEMO_REVIEWS = cloud ? [] : [
  { id: 'd1', created_at: new Date(Date.now() - 36e5).toISOString(), product_id: '15635179798837', rating: 5, name: 'سارة', body: 'ريحته هادية وبتفضل معايا، والقوام خفيف.', photos: 0, phone: '1001234567', order_no: '#1020', status: 'pending', reply: '' },
  { id: 'd2', created_at: new Date(Date.now() - 9e7).toISOString(), product_id: '15639305781557', rating: 2, name: 'Nour', body: 'The pump arrived loose.', photos: 0, phone: '', order_no: null, status: 'pending', reply: '' },
  { id: 'd3', created_at: new Date(Date.now() - 3e8).toISOString(), product_id: '15639386358069', rating: 4, name: 'منة', body: '', photos: 0, phone: '', order_no: null, status: 'approved', reply: 'شكرًا ليكي يا منة.' },
];
const mustOne = ({ data, error }) => { if (error) throw error; if (!data?.length) throw new Error('مش مسموح، أو التقييم اتمسح'); return data[0]; };
export async function reviewList() {
  if (!cloud) return DEMO_REVIEWS.map(r => ({ ...r }));
  const { data, error } = await sb.from('reviews').select('id,created_at,product_id,rating,name,body,photos,phone,order_no,status,reply').order('created_at', { ascending: false }).limit(500);
  if (error) throw error; return data;
}
export async function reviewSet(id, patch) {   // status and reply only
  if (!cloud) return Object.assign(DEMO_REVIEWS.find(r => r.id === id), patch);
  return mustOne(await sb.from('reviews').update(patch).eq('id', id).select('id'));
}
export async function reviewPhotos(r) {
  if (!cloud || !r.photos) return [];
  const { data } = await sb.storage.from('review-photos').createSignedUrls(Array.from({ length: r.photos }, (_, i) => `${r.id}/${i + 1}.jpg`), 3600);
  return (data || []).map(x => x.signedUrl).filter(Boolean);
}
export async function reviewDelete(r) {   // admin only (the database refuses the rest): photos first, then the review
  if (!cloud) return void DEMO_REVIEWS.splice(DEMO_REVIEWS.findIndex(x => x.id === r.id), 1);
  if (r.photos) {
    const { error } = await sb.storage.from('review-photos').remove(Array.from({ length: r.photos }, (_, i) => `${r.id}/${i + 1}.jpg`));
    if (error) throw error;
    if ((await reviewPhotos(r)).length) throw new Error('الصور ما اتمسحتش');
  }
  mustOne(await sb.from('reviews').delete().eq('id', r.id).select('id'));
}

// order confirmation on WhatsApp: the state lives in its own tables, changed only by the server function
const DEMO_WA = cloud ? null : { on: true, orders: {}, chats: [{ phone: '1001234567', name: 'سارة', order_no: null, last_text: 'ممكن أغيّر العنوان؟', last_in_at: new Date(Date.now() - 9e5).toISOString() }] };
export async function waBoard() {
  if (!cloud) { const all = ['sent', 'no_reply', 'help', 'failed']; db.orders.filter(o => o.status === 'new').forEach((o, i) => { DEMO_WA.orders[o.no] ||= { state: all[i % 4], at: o.createdAt, error: null }; }); return JSON.parse(JSON.stringify(DEMO_WA)); }
  const { data, error } = await sb.rpc('wa_board'); if (error) throw error; return data;
}
export async function waThread(phone) {
  if (!cloud) return { open: true, messages: [{ id: 1, dir: 'out', kind: 'confirm', status: 'read', at: new Date(Date.now() - 36e5).toISOString(), body: 'أهلًا سارة، وصلنا طلبك رقم #1042.\n\nالمنتجات: So Sexy Body Lotion × 1\nالإجمالي بالشحن: 368 جنيه\nالدفع: عند الاستلام\nالعنوان: 12 شارع النيل، القاهرة\n\nأكّدي الطلب عشان نبدأ تجهيزه.' }, { id: 2, dir: 'in', kind: 'text', status: '', at: new Date(Date.now() - 9e5).toISOString(), body: 'ممكن أغيّر العنوان؟' }] };
  const { data, error } = await sb.rpc('wa_thread', { p_phone: phone }); if (error) throw error; return data;
}
export async function waHandled(phone) {
  if (!cloud) return void (DEMO_WA.chats = DEMO_WA.chats.filter(c => c.phone !== phone));
  const { error } = await sb.rpc('wa_handled', { p_phone: phone }); if (error) throw error;
}
export async function waCall(body) {   // status, switch, send, reply
  if (!cloud) { if (body.action === 'switch') DEMO_WA.on = body.on; return { ready: true, on: DEMO_WA.on }; }
  const { data, error } = await sb.functions.invoke('wa-confirm', { body });
  let m = data?.error || '';
  if (error) { m = 'ما وصلناش للخدمة، جرّب تاني'; try { const j = await error.context.json(); if (j?.error) m = j.error; } catch {} }
  if (m) throw new Error(m); return data;
}

// Bosta (server function holds the API key)
export async function bostaCall(action, no, extra = {}) {
  const { data, error } = await sb.functions.invoke('bosta', { body: { action, no, ...extra } });
  if (error) { let m = error.message; try { const j = await error.context.json(); if (j?.error) m = j.error; } catch {} throw new Error(m); }
  if (data?.error) throw new Error(data.error);
  if (data?.order) applyRecord({ collection: 'orders', id: no, data: data.order });   // the number is on the order at once, without waiting for the live update
  return data;
}


// ================= finance (fin_* collections are readable by admin / manager / finance only) =================
export const finList = c => db[c] || [];
export const finCosts = () => db.fin_costs || {};
export function setFinCosts(patch) { db.fin_costs = { ...(db.fin_costs || {}), ...patch }; save(); }
export function addExpense({ date, category, amount, note }) {
  (db.fin_expenses ||= []).unshift({ id: uid(), date, category, amount: +amount, note: note || '', at: new Date().toISOString() }); save();
}
// Bosta transfers COD money weekly: mark the orders it covers as settled
export function addSettlement({ date, amount, orders, note }) {
  const id = uid();
  (db.fin_settlements ||= []).unshift({ id, date, amount: +amount, orders, note: note || '', at: new Date().toISOString() });
  for (const no of orders) { const o = db.orders.find(x => x.no === no); if (o) { o.settled = true; o.settlementId = id; } }
  save();
}
