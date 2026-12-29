// Product reviews: what customers send from the shop waits here until someone publishes or rejects it.
import * as S from './store.js?v=58';
import { thumb } from './photos.js?v=58';

let list = null, tab = 'pending', problem = '', at = 0, loading = false;
const links = new Map();   // review id → photo links
const TABS = [['pending', 'مستني المراجعة'], ['approved', 'منشور'], ['rejected', 'مرفوض']];
const digits = x => String(x || '').replace(/\D/g, '');
const product = r => S.data().items.find(i => digits(i.shopifyId) === r.product_id);

export const waiting = () => (list || []).filter(r => r.status === 'pending').length;
export async function load(redraw, maxAge = 60000) {
  if (loading || Date.now() - at < maxAge) return;
  loading = true;
  const before = JSON.stringify(list) + problem;
  try { list = await S.reviewList(); problem = ''; } catch (e) { console.error(e); problem = 'التقييمات ما اتحمّلتش. اعمل ريفرش وجرّب تاني.'; }
  loading = false; at = Date.now();
  if (before !== JSON.stringify(list) + problem) redraw();
}

export function view({ esc, icon, empty, ago, admin }) {
  const head = '<div class="head"><div><h1 class="ar">التقييمات</h1></div></div>';
  if (!list) return `${head}<div class="card">${empty(problem || 'بنحمّل التقييمات…', '', 'reviews')}</div>`;
  const of = s => list.filter(r => r.status === s), rows = of(tab);
  const none = { pending: ['مفيش تقييمات مستنية', 'أول ما عميلة تقيّم منتج من الموقع هيظهر هنا.'], approved: ['لسه مفيش تقييمات منشورة', ''], rejected: ['مفيش تقييمات مرفوضة', ''] }[tab];
  return `${head}
    <div class="tabs"><span class="ind"></span>${TABS.map(([k, t]) => `<button data-rt="${k}" class="${k === tab ? 'on' : ''}">${t} <span class="c">${of(k).length}</span></button>`).join('')}</div>
    ${tab === 'pending' && rows.length ? '<p class="note rv-rule">انشر الرأي الحلو والوحش. ارفض بس السبام، أو الألفاظ، أو الكلام اللي مش عن المنتج.</p>' : ''}
    ${rows.length ? `<div class="rv-list">${rows.map(r => { const p = product(r); return `<article class="card rv" data-id="${esc(r.id)}">
      <div class="rv-h">${thumb(p)}<div><span class="main-t en">${esc(p?.name || 'منتج مش موجود')}</span><span class="rv-s" role="img" aria-label="${r.rating} من 5"><b>${'★'.repeat(r.rating)}</b>${'★'.repeat(5 - r.rating)}</span></div>
        <span class="grow"></span>${r.order_no ? `<button class="small click-o rv-o" data-no="${esc(r.order_no)}">اشترت · <span class="en">${esc(r.order_no)}</span></button>` : '<span class="pill">مفيش أوردر مطابق</span>'}</div>
      ${r.body ? `<p class="rv-b" dir="auto">${esc(r.body)}</p>` : ''}
      ${r.photos ? `<div class="rv-p">${(links.get(r.id) || []).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="صورة من العميلة"></a>`).join('') || `<span class="note">${links.has(r.id) ? 'الصور ما وصلتش' : 'بنحمّل الصور…'}</span>`}</div>` : ''}
      <div class="sub-t"><bdi>${esc(r.name)}</bdi> · ${ago(r.created_at)}${r.phone ? ` · <span class="en">0${esc(r.phone)}</span>` : ''}</div>
      ${tab === 'approved' ? `<form class="rv-r"><label class="f" for="rp-${esc(r.id)}">رد Velvina، بيظهر على الموقع</label><textarea id="rp-${esc(r.id)}" rows="2" maxlength="600">${esc(r.reply)}</textarea><button class="small">احفظ الرد</button></form>` : ''}
      <div class="rv-a">${r.status !== 'approved' ? `<button class="small ${r.status === 'pending' ? 'primary' : ''}" data-to="approved">انشره</button>` : ''}
        ${r.status !== 'rejected' ? `<button class="small ghost danger" data-to="rejected">${r.status === 'approved' ? 'شيله من الموقع' : 'ارفضه'}</button>` : ''}
        ${admin ? `<span class="grow"></span><button class="small ghost danger rv-x" aria-label="امسحه نهائي" title="امسحه نهائي">${icon('trash')}</button>` : ''}</div>
    </article>`; }).join('')}</div>` : `<div class="card">${empty(none[0], none[1], 'reviews')}</div>`}`;
}

export function bind(view, { redraw, toast, fail, openOrder, ask }) {
  const change = async (r, patch, done, undo) => {
    const was = Object.fromEntries(Object.keys(patch).map(k => [k, r[k]]));
    try { await S.reviewSet(r.id, patch); } catch (e) { console.error(e); return fail('ما اتحفظش، جرّب تاني'); }
    Object.assign(r, patch); redraw();
    toast(done, undo ? { action: ['تراجع', () => change(r, was, 'رجع زي ما كان')] } : {});
  };
  view.querySelectorAll('[data-rt]').forEach(b => b.onclick = () => { tab = b.dataset.rt; redraw(); });
  view.querySelectorAll('.rv').forEach(el => {
    const r = list.find(x => x.id === el.dataset.id);
    el.querySelectorAll('[data-to]').forEach(b => b.onclick = () => { b.disabled = true; change(r, { status: b.dataset.to }, b.dataset.to === 'approved' ? 'اتنشر على الموقع' : 'مش هيظهر على الموقع', true); });
    const form = el.querySelector('.rv-r');
    if (form) form.onsubmit = e => { e.preventDefault(); change(r, { reply: form.querySelector('textarea').value.trim() }, 'الرد اتحفظ'); };
    const del = el.querySelector('.rv-x');
    if (del) del.onclick = async () => {
      if (!await ask(`تقييم ${r.name} هيتمسح نهائي بالاسم والموبايل${r.photos ? ' والصور' : ''}، ومش هيرجع.`, { ok: 'امسح نهائي', danger: true })) return;
      del.disabled = true;
      try { await S.reviewDelete(r); } catch (e) { console.error(e); del.disabled = false; return fail('ما اتمسحش، جرّب تاني'); }
      list = list.filter(x => x !== r); links.delete(r.id); redraw(); toast('التقييم اتمسح نهائي');
    };
    const order = el.querySelector('.rv-o');
    if (order) order.onclick = () => openOrder(r.order_no);
    if (r.photos && !links.has(r.id)) { links.set(r.id, []); S.reviewPhotos(r).then(u => { links.set(r.id, u); if (!document.activeElement?.matches('textarea')) redraw(); }).catch(() => {}); }
  });
}
