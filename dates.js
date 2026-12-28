// The app's own date field. A hidden input keeps the value and fires "change", so forms read it like <input type="date">.
// type "date": one day (2026-12-28). type "period": one day, or a whole month (2026-12).
const L = 'ar-EG-u-nu-latn', two = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const today = () => iso(new Date());   // the local day, not the UTC one
// does this moment (or plain date) fall in the period? counted in local days
export const inPeriod = (v, period) => !!v && (/^\d{4}-\d\d-\d\d$/.test(v) ? v : iso(new Date(v))).startsWith(period);
export const isDay = p => p.length === 10;
export const periodName = p => label(p);
const parse = v => { const [y, m, d] = String(v || '').split('-').map(Number); return y ? new Date(y, m - 1, d || 1) : null; };
const label = v => { const d = parse(v); return !d ? 'اختار التاريخ' : d.toLocaleDateString(L, v.length === 7 ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long', year: 'numeric' }); };
const chev = to => `<svg class="i" viewBox="0 0 24 24"><path d="${to === 'prev' ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'}"/></svg>`;   // right-to-left: back is on the right
const cal = '<svg class="i" viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/></svg>';

export const dateField = ({ type = 'date', value = '', name = '', id = '', title = '', clear = false }) =>
  `<span class="dp" data-type="${type}" ${clear ? 'data-clear' : ''}><input type="hidden" ${name ? `name="${name}"` : ''} ${id ? `id="${id}"` : ''} value="${value}"><button type="button" class="dp-b" aria-haspopup="dialog" aria-expanded="false" ${title ? `aria-label="${title}"` : ''}><span class="${value ? '' : 'none'}">${label(value)}</span>${cal}</button></span>`;

let dp = null, box = null, cur = null, months = false;   // cur: the day under the keyboard; months: the year view, to jump far
const type = () => dp.dataset.type, input = () => dp.querySelector('input'), btn = () => dp.querySelector('.dp-b');

function draw(focus) {
  const val = input().value, now = new Date(), y = cur.getFullYear(), m = cur.getMonth(), month = months, period = type() === 'period', whole = `${y}-${two(m + 1)}`;
  const head = month ? new Date(y, 0, 1).toLocaleDateString(L, { year: 'numeric' }) : cur.toLocaleDateString(L, { month: 'long', year: 'numeric' });
  let body;
  if (month) body = `<div class="dp-m">${Array.from({ length: 12 }, (_, i) => { const v = `${y}-${two(i + 1)}`;
    return `<button type="button" data-m="${i}" tabindex="${i === m ? 0 : -1}" class="${v === val.slice(0, 7) ? 'on' : ''} ${v === iso(now).slice(0, 7) ? 'now' : ''}">${new Date(y, i, 1).toLocaleDateString(L, { month: 'long' })}</button>`; }).join('')}</div>`;
  else {
    const lead = (new Date(y, m, 1).getDay() + 1) % 7, n = new Date(y, m + 1, 0).getDate();   // the week starts on Saturday
    body = `<div class="dp-d">${['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'].map(d => `<i>${d}</i>`).join('')}${'<span></span>'.repeat(lead)}${Array.from({ length: n }, (_, i) => { const d = new Date(y, m, i + 1), v = iso(d);
      return `<button type="button" data-v="${v}" tabindex="${i + 1 === cur.getDate() ? 0 : -1}" aria-label="${label(v)}" class="${v === val ? 'on' : ''} ${v === iso(now) ? 'now' : ''}">${(i + 1).toLocaleString(L)}</button>`; }).join('')}</div>`;
  }
  box.innerHTML = `<div class="dp-h"><button type="button" data-go="-1" aria-label="${month ? 'السنة اللي فاتت' : 'الشهر اللي فات'}">${chev('prev')}</button><button type="button" class="dp-t" data-t aria-label="${month ? 'رجوع للأيام' : 'اختار شهر تاني'}">${head}</button><button type="button" data-go="1" aria-label="${month ? 'السنة الجاية' : 'الشهر الجاي'}">${chev('next')}</button></div>${body}
    <div class="dp-f">${period && !month ? `<button type="button" data-v="${whole}" class="${val === whole ? 'on' : ''}">${cur.toLocaleDateString(L, { month: 'long' })} كله</button>` : ''}<button type="button" data-v="${iso(now)}">النهارده</button>${dp.hasAttribute('data-clear') && val ? '<button type="button" data-v="">امسح</button>' : ''}</div>`;
  if (focus) box.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  place();
}
function place() {
  const r = btn().getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, edge = 8;
  const below = innerHeight - r.bottom - 6 - edge, up = h > below && r.top - 6 - edge > below;
  box.style.left = Math.max(edge, Math.min(r.right - w, innerWidth - w - edge)) + 'px';
  box.style.top = Math.max(edge, Math.min(up ? r.top - 6 - h : r.bottom + 6, innerHeight - h - edge)) + 'px';
}
function open(el) {
  close(); dp = el; months = false; cur = parse(input().value) || new Date();
  if (input().value === today().slice(0, 7)) cur = new Date();
  box = document.createElement('div'); box.className = 'menu dp-box'; box.popover = 'manual'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'اختيار التاريخ');
  (el.closest('dialog') || document.body).append(box); box.showPopover?.();
  btn().setAttribute('aria-expanded', 'true'); draw(true);
  box.onclick = e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
    if ('t' in b.dataset) { months = !months; return draw(true); }
    if (b.dataset.m) { const d = cur.getDate(), y = cur.getFullYear(), m = +b.dataset.m; months = false; cur = new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate())); return draw(true); }
    b.dataset.go ? shift(+b.dataset.go, `[data-go="${b.dataset.go}"]`) : pick(b.dataset.v); };
}
function close(back) { if (!dp) return; const b = btn(); b?.setAttribute('aria-expanded', 'false'); box.remove(); dp = box = null; if (back === true) b?.focus({ preventScroll: true }); }
function shift(by, focus) {   // one page: a month of days, or a year of months
  const d = cur.getDate(); cur = months ? new Date(cur.getFullYear() + by, cur.getMonth(), 1) : new Date(cur.getFullYear(), cur.getMonth() + by, 1);
  cur.setDate(Math.min(d, new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate()));
  draw(!focus); focus && box.querySelector(focus)?.focus({ preventScroll: true });
}
function pick(v) {
  const i = input(), s = btn().querySelector('span'), changed = i.value !== v; i.value = v; s.textContent = label(v); s.className = v ? '' : 'none'; close(true);
  if (changed) i.dispatchEvent(new Event('change', { bubbles: true }));
}
document.addEventListener('click', e => { const b = e.target.closest?.('.dp-b');
  if (b) { const el = b.parentElement; return dp === el ? close(true) : open(el); }
  if (dp && !box.contains(e.target)) close(); }, true);
document.addEventListener('keydown', e => {
  if (!dp) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(true); }
  if (e.key === 'Tab') {   // stay inside the calendar
    const f = [...box.querySelectorAll('button:not([tabindex="-1"])')], i = f.indexOf(document.activeElement);
    e.preventDefault(); e.stopPropagation(); return f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus(); }
  if (e.metaKey || e.ctrlKey) return close();
  e.stopPropagation();   // page shortcuts wait until it closes; Enter and Space still press the focused button
  const month = months, by = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: month ? 3 : 7, ArrowUp: month ? -3 : -7 }[e.key];
  if (by) { e.preventDefault(); cur = month ? new Date(cur.getFullYear(), cur.getMonth() + by, 1) : new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + by); draw(true); }
  else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); shift(e.key === 'PageDown' ? 1 : -1); }
}, true);
document.addEventListener('scroll', e => { if (dp && !box.contains(e.target)) close(); }, true);
addEventListener('resize', close); addEventListener('hashchange', close);
new MutationObserver(() => { if (dp && !dp.isConnected) close(); }).observe(document.body, { childList: true, subtree: true });
