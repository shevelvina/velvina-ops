// Every <select> opens the app's own list instead of the system one.
// The <select> stays in the page and keeps the value, so forms, validation and change handlers work as before.
let sel = null, box = null, at = -1, typed = '', typedAt = 0, start = null;
const usable = t => { const s = t?.closest?.('select'); return s && !s.disabled && !s.multiple ? s : null; };
const rows = () => [...box.children];

function mark(i, scroll = true) {
  at = i;
  rows().forEach((r, n) => r.classList.toggle('at', n === i));
  const r = box.children[i]; if (!r) return;
  sel.setAttribute('aria-activedescendant', r.id);
  if (scroll) r.scrollIntoView({ block: 'nearest' });
}
function place() {
  const r = sel.getBoundingClientRect(), gap = 6, edge = 8, below = innerHeight - r.bottom - gap - edge, above = r.top - gap - edge;
  box.style.minWidth = r.width + 'px'; box.style.maxHeight = '';
  const up = box.scrollHeight > below && above > below;
  box.style.maxHeight = Math.min(320, Math.max(120, up ? above : below)) + 'px';
  const w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = Math.max(edge, Math.min(r.right - w, innerWidth - w - edge)) + 'px';
  box.style.top = (up ? r.top - gap - h : r.bottom + gap) + 'px';
}
function open(s) {
  close(); sel = s; box = document.createElement('div');
  box.className = 'menu'; box.id = 'menu'; box.setAttribute('role', 'listbox'); box.popover = 'manual';
  [...s.options].forEach((o, i) => { const d = document.createElement('div');
    d.id = 'menu-' + i; d.setAttribute('role', 'option'); d.setAttribute('aria-selected', String(i === s.selectedIndex));
    if (o.disabled) d.setAttribute('aria-disabled', 'true'); if (o.hidden) d.hidden = true;
    d.textContent = o.text; d.dir = 'auto'; box.append(d); });
  (s.closest('dialog') || document.body).append(box);   // inside an open dialog, anything outside it can't be clicked
  box.showPopover?.();
  s.setAttribute('aria-expanded', 'true'); s.setAttribute('aria-controls', 'menu');
  place(); mark(s.selectedIndex);
  box.onmousemove = e => { const i = rows().indexOf(e.target); if (i >= 0 && i !== at) mark(i, false); };
  box.onmousedown = e => e.preventDefault();   // focus stays on the field
  box.onclick = e => { e.stopPropagation(); const i = rows().indexOf(e.target); if (i >= 0) pick(i); };
}
function close() {
  if (!sel) return;
  ['aria-expanded', 'aria-controls', 'aria-activedescendant'].forEach(a => sel.removeAttribute(a));
  box.remove(); sel = box = null; at = -1; typed = '';
}
function pick(i) {
  const s = sel, o = s.options[i]; if (!o || o.disabled) return;
  const changed = s.selectedIndex !== i; close();
  if (!changed) return;
  s.selectedIndex = i;
  s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
}
const step = (from, by) => { let i = from + by; while (sel.options[i] && (sel.options[i].disabled || sel.options[i].hidden)) i += by; return sel.options[i] ? i : from; };

document.addEventListener('mousedown', e => {
  const s = usable(e.target);
  if (s) { if (e.button) return; e.preventDefault(); if (sel === s) return close(); s.focus({ preventScroll: true }); return open(s); }
  if (sel && !box.contains(e.target)) close();
}, true);
// touch: a tap opens the list, a scroll that starts on the field doesn't
document.addEventListener('touchstart', e => { const t = e.touches[0]; start = usable(e.target) ? [t.clientX, t.clientY] : null; if (sel && !box.contains(e.target) && !start) close(); }, { capture: true, passive: true });
document.addEventListener('touchend', e => {
  const s = usable(e.target); if (!s || !start) return;
  const t = e.changedTouches[0], moved = Math.hypot(t.clientX - start[0], t.clientY - start[1]) > 10; start = null;
  if (moved) return;
  e.preventDefault(); sel === s ? close() : open(s);
}, { capture: true, passive: false });
document.addEventListener('keydown', e => {
  if (!sel) { const s = usable(e.target);
    if (s && !e.metaKey && !e.ctrlKey && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); open(s); }
    return; }
  if (e.key === 'Tab') return close();
  if (e.metaKey || e.ctrlKey) return close();
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'Escape') close();
  else if (e.key === 'Enter' || (e.key === ' ' && !typed)) pick(at);
  else if (e.key === 'ArrowDown') mark(step(at, 1));
  else if (e.key === 'ArrowUp') mark(step(at, -1));
  else if (e.key === 'Home') mark(step(-1, 1));
  else if (e.key === 'End') mark(step(sel.options.length, -1));
  else if (e.key.length === 1) {   // type to jump
    typed = Date.now() - typedAt < 800 ? typed + e.key : e.key; typedAt = Date.now();
    const i = [...sel.options].findIndex(o => !o.disabled && !o.hidden && o.text.trim().toLowerCase().startsWith(typed.toLowerCase())); if (i >= 0) mark(i);
  }
}, true);
document.addEventListener('scroll', e => { if (sel && e.target !== box) close(); }, true);
addEventListener('resize', close); addEventListener('blur', close); addEventListener('hashchange', close);
// the page behind was redrawn (new data came in): its list goes with it
new MutationObserver(() => { if (sel && !sel.isConnected) close(); }).observe(document.body, { childList: true, subtree: true });
