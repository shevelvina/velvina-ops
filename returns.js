// Customer returns and exchanges: the form, the block inside an order, and the list in customer service.
// All the numbers come from store.js; `ui` carries app.js's own helpers.
import * as S from './store.js?v=60';

const REASONS = ['الريحة مش عاجباها', 'المنتج وصل تالف', 'وصلها منتج غلط', 'حساسية', 'أخرى'], OURS = REASONS.slice(1, 3);   // our mistake: shipping is on us
const TYPE = { return: 'مرتجع', exchange: 'تبديل' };
const state = r => r.status === 'wait' ? ['', 'مستنيين القطعة'] : S.refundOf(r) > 0 ? ['low', 'لسه الفلوس'] : ['ok', 'خلص'];

export function section(o, { esc, egp, date }) {
  const list = S.retsOf(o);
  return list.length ? `<div class="d-sec"><h4>مرتجع وتبديل</h4>${list.map(r => { const [c, t] = state(r), due = S.refundOf(r);
    return `<div class="card d-card ret"><div class="ret-h"><b>${TYPE[r.type]}</b><span class="pill ${c}"><i class="dot"></i>${t}</span></div>
      <p><span class="en">${esc(S.namesOf(r.lines))}</span> · ${esc(r.reason)}${r.damaged ? ' · رجع تالف' : ''}</p>
      ${r.newNo ? `<p>البديل في أوردر <button class="lnk rt-go" data-no="${esc(r.newNo)}"><bdi class="en">${esc(r.newNo)}</bdi></button></p>` : ''}
      ${r.refund ? `<p>رجّعنا ${egp(r.refund.amount)} يوم ${date(r.refund.at)}</p>` : due > 0 ? `<p>${r.status === 'wait' ? 'لما توصل، ليها' : 'رجّعلها'} <b>${egp(due)}</b></p>` : ''}
      <div class="ret-b">${r.status === 'wait' ? `<button class="small primary rt" data-a="ok" data-id="${r.id}">وصلت سليمة</button><button class="small rt" data-a="bad" data-id="${r.id}">وصلت تالفة</button>` : ''}
        ${S.canDrop(r) ? `<button class="small ghost rt" data-a="drop" data-id="${r.id}">الغي الطلب</button>` : ''}
        ${r.status === 'back' && due > 0 ? `<button class="small primary rt" data-a="paid" data-id="${r.id}">الفلوس رجعت للعميلة</button>` : ''}</div></div>`; }).join('')}</div>` : '';
}

export function bind(root, o, ui) {
  const { ask, fail, toast, again, openOrder, mine } = ui, no = o.no;
  root.querySelectorAll('.rt-go').forEach(b => b.onclick = () => openOrder(b.dataset.no));
  root.querySelectorAll('.rt').forEach(b => b.onclick = async () => {
    const r = o.rets.find(x => x.id === b.dataset.id), a = b.dataset.a, names = S.namesOf(r.lines);
    const q = { ok: `${names} رجعت فعلًا وسليمة؟ هترجع للرف بالكارت والشنطة.`, bad: `${names} رجعت تالفة؟ مش هترجع للرف.`, drop: 'العميلة مش هترجّع حاجة؟ الطلب هيتلغي.', paid: `بعتّ للعميلة ${S.refundOf(r)} ج؟ السيستم بيسجلها بس، مش بيحوّل فلوس.` }[a];
    if (!await ask(q, { danger: a === 'bad' || a === 'drop' })) return;
    root.querySelectorAll('button').forEach(x => x.disabled = true);
    try {
      if (a === 'drop') { S.dropRet(no, r.id); toast('الطلب اتلغى'); }
      else if (a === 'paid') toast(`اتسجل: ${S.markRefund(no, r.id)} ج رجعوا للعميلة`);
      else { mine(no); const warn = await S.retBack(no, r.id, a === 'bad'); warn ? fail(warn) : toast(a === 'ok' ? 'رجعت للرف' : 'اتسجلت تالفة'); }
    } catch (e) { fail(e.message); }
    again();
  });
}

export function list({ esc, egp, ago, empty }) {
  const rows = S.openRets();
  return `<h2>مرتجع وتبديل شغال <span class="n">${rows.length}</span></h2>${rows.length ? `<div class="card ret-l">${rows.map(({ o, r }) => { const [c, t] = state(r), due = S.refundOf(r);
    return `<button class="ret-r" data-no="${esc(o.no)}"><span><b>${esc(o.name)}</b> <bdi class="en">${esc(o.no)}</bdi><small>${TYPE[r.type]} · <span class="en">${esc(S.namesOf(r.lines))}</span> · ${ago(r.at)}</small></span>
      <span class="ret-e"><span class="pill ${c}"><i class="dot"></i>${t}</span>${due > 0 ? `<small>ليها ${egp(due)}</small>` : ''}</span></button>`; }).join('')}</div>`
    : `<div class="card">${empty('مفيش مرتجع أو تبديل شغال', 'افتح الأوردر اللي اتسلم ودوس "مرتجع" أو "تبديل".', 'support')}</div>`}`;
}

export function form(no, type, ui, pre = {}) {
  const { esc, egp, icon, openModal, modal, closeModal, toast, fail, openOrder } = ui;
  const o = S.data().orders.find(x => x.no === no), left = S.leftOf(o);
  const opts = S.sellable().map(i => `<option value="${esc(i.sku)}">${esc(i.name)} · ${i.price} ج</option>`).join(''), one = left.length === 1 && left[0].qty === 1;
  const row = sku => `<div class="lrow"><select name="sku" aria-label="المنتج البديل">${opts.replace(`value="${esc(sku)}"`, '$& selected')}</select><input name="qty" type="number" min="1" value="1" class="num" aria-label="الكمية"><button type="button" class="ghost small rm" aria-label="شيل">${icon('x')}</button></div>`;
  const reason = pre.reason && REASONS.includes(pre.reason) ? pre.reason : REASONS[0];
  openModal(`<form id="rf"><div class="m-head"><h3>${TYPE[type]} من <span class="en">${esc(no)}</span></h3></div>
    <div class="m-body">
      <label class="f">إيه اللي هيرجع؟</label>
      <div class="card">${left.map(l => `<div class="ret-p"><label><input type="checkbox" class="cb rp" value="${esc(l.sku)}" ${one ? 'checked' : ''}><span class="en">${esc(S.item(l.sku).name)}</span></label>
        ${l.qty > 1 ? `<select class="rq" aria-label="الكمية">${Array.from({ length: l.qty }, (_, i) => `<option>${i + 1}</option>`).join('')}</select>` : ''}</div>`).join('')}</div>
      <label class="f" for="rs">السبب</label><select name="reason" id="rs">${REASONS.map(r => `<option ${r === reason ? 'selected' : ''}>${r}</option>`).join('')}</select>
      ${type === 'exchange' ? `<label class="f">هتاخد بدالها</label><div id="rlines">${row(left[0].sku)}</div><button type="button" class="ghost small" id="radd">${icon('plus')}منتج تاني</button>
        ${o.delivery === 'pickup' ? '' : `<label class="f">شحن التبديل</label><div class="seg"><label><input type="radio" name="pay" value="1"><span><b>على العميلة</b></span></label><label><input type="radio" name="pay" value=""><span><b>علينا</b></span></label></div>`}
        <div class="card d-card ret-s" id="rsum" aria-live="polite"></div>`
      : `<label class="f" for="rv">هيرجعلها كام؟</label><input name="value" id="rv" type="number" min="0" step="any" class="num" required><p class="note" id="rnote" style="margin:6px 0 0"></p>
        <label class="ret-now"><input type="checkbox" class="cb" name="now"><span>القطع وصلتني فعلًا وسليمة</span></label>`}
    </div><div class="m-foot"><button class="primary">${type === 'exchange' ? 'اعمل أوردر التبديل' : 'سجّل المرتجع'}</button><button type="button" class="ghost" id="cx">إلغاء</button></div></form>`);
  const f = document.getElementById('rf'), $ = s => f.querySelector(s); let touched = false;
  const back = () => [...f.querySelectorAll('.ret-p')].filter(p => p.querySelector('.rp').checked).map(p => { const l = left.find(x => x.sku === p.querySelector('.rp').value); return { ...l, qty: +(p.querySelector('.rq')?.value || 1) }; });
  const want = () => [...f.querySelectorAll('.lrow')].map(r => ({ sku: r.querySelector('select').value, qty: Math.floor(+r.querySelector('input').value) || 0 })).filter(l => l.qty > 0);
  const setPay = () => { if (f.pay) f.pay.value = OURS.includes(f.reason.value) ? '' : '1'; };
  const paint = () => {
    const b = back();
    if (type === 'return') { const w = S.worthOf(o, b); if (!touched) f.value.value = b.length ? w : ''; f.value.max = S.netOf(o);
      $('#rnote').textContent = b.length ? `دفعت في القطع دي ${w} ج${o.fee && !o.swap ? `، غير الشحن (${o.fee} ج)` : ''}.` : ''; return; }
    f.querySelectorAll('.rm').forEach(x => x.style.visibility = f.querySelectorAll('.lrow').length > 1 ? 'visible' : 'hidden');
    const n = want(); if (!b.length || !n.length) return void ($('#rsum').innerHTML = '<span class="note">اختار القطعة والبديل عشان نحسب الفرق.</span>');
    const p = S.swapQuote(o, b, n, !!f.pay?.value), short = Object.entries(S.consumption(n)).filter(([s, q]) => S.item(s).stock < q).map(([s]) => S.item(s).name);
    const line = (t, v) => `<div class="ln"><span>${t}</span><span>${v}</span></div>`;
    $('#rsum').innerHTML = line('البديل', egp(p.subtotal - p.off)) + (o.delivery === 'pickup' ? '' : line('الشحن', p.fee - p.ship > 0 ? egp(p.fee - p.ship) : 'علينا')) + line('دفعته قبل كده', `− ${egp(p.credit)}`)
      + `<div class="tot"><span>${p.back > 0 ? 'هترجّعلها' : 'هتدفع'}</span>${egp(p.back || p.due)}</div>${short.length ? `<p class="note" style="color:var(--bad);margin:8px 0 0">ناقص في المخزون: <span class="en">${esc(short.join('، '))}</span></p>` : ''}`;
  };
  setPay(); paint();
  f.addEventListener('input', e => { if (e.target.name === 'value') touched = true; paint(); });
  f.addEventListener('change', e => { if (e.target.name === 'reason') setPay(); if (e.target.matches('.rp,.rq')) touched = false; paint(); });
  f.addEventListener('click', e => { const x = e.target.closest('.rm'); if (x) { x.parentElement.remove(); paint(); } });
  $('#radd') && ($('#radd').onclick = () => { document.getElementById('rlines').insertAdjacentHTML('beforeend', row('')); paint(); });
  $('#cx').onclick = () => modal.close();
  if (type === 'exchange') S.freshRules().then(ch => { if (ch && f.isConnected) paint(); });
  f.onsubmit = async e => { e.preventDefault(); const go = $('button.primary'); if (go.disabled) return; go.disabled = true;
    try {
      const now = !!f.now?.checked, r = await S.startRet(no, { type, lines: back(), reason: f.reason.value, value: f.value?.value, newLines: type === 'exchange' ? want() : [], pay: !!f.pay?.value });
      let warn = ''; if (now) { ui.mine(no); try { warn = await S.retBack(no, r.id, false); } catch (x) { warn = x.message; } }
      closeModal(); openOrder(no); warn ? fail(warn) : toast(type === 'exchange' ? `اتعمل أوردر التبديل ${r.newNo}` : now ? 'المرتجع اتسجل ورجع للرف' : 'المرتجع اتسجل، مستنيين القطعة');
    } catch (x) { go.disabled = false; fail(x.message); } };
}
