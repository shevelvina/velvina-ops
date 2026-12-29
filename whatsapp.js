// Order confirmation on WhatsApp (Meta's official API). The wa-confirm server function sends and decides;
// this file only shows where each order stands, and lets a person answer.
import * as S from './store.js?v=57';

let board = { on: false, orders: {}, chats: [] }, link = null, at = 0, loading = false, linkAt = 0;
const STATE = {
  queued: ['الرسالة بتتبعت', ''], sending: ['الرسالة بتتبعت', ''], sent: ['اتبعتت، مستنيين ردها', 'postponed'], delivered: ['وصلتها، مستنيين ردها', 'postponed'], read: ['قرأتها، مستنيين ردها', 'postponed'],
  confirmed: ['أكّدت من واتساب', 'ok'], cancelling: ['لغت، بننفّذ الإلغاء', 'postponed'], cancelled: ['لغت من واتساب', 'low'], help: ['محتاجة مساعدة', 'new'],
  no_reply: ['ما ردتش على واتساب، كلّمها', 'packing'], failed: ['الرسالة ما وصلتش، كلّمها', 'low'], closed: ['التيم خلّصه', ''],
};
const WAITING = ['queued', 'sending', 'sent', 'delivered', 'read', 'cancelling'];
const of = no => board.orders[no];
export const chats = () => board.chats;
export const holds = no => WAITING.includes(of(no)?.state);   // still waiting on her answer: not in the call list yet
export const tag = o => { const w = of(o.no); return o.status === 'new' && w && STATE[w.state] ? `<span class="sub-t">${STATE[w.state][0]}</span>` : ''; };

export async function load(redraw, maxAge = 30000) {
  if (loading || Date.now() - at < maxAge) return;
  loading = true; const before = JSON.stringify(board);
  try { board = await S.waBoard(); } catch (e) { console.warn('whatsapp:', e.message); }
  loading = false; at = Date.now();
  if (before !== JSON.stringify(board)) redraw();
}
async function loadLink(redraw) {   // is the number connected? asked only on the support page
  if (Date.now() - linkAt < 60000) return;
  linkAt = Date.now(); const before = JSON.stringify(link);
  try { link = await S.waCall({ action: 'status' }); } catch (e) { console.warn('whatsapp:', e.message); link = { problem: true }; }
  if (before !== JSON.stringify(link)) redraw();
}

export function switchView({ esc, admin }) {
  const ready = !!link?.ready, on = ready && board.on;
  const says = !link ? '' : link.problem ? 'مش عارفين نوصل للخدمة دلوقتي' : !ready ? 'مستني ربط رقم الواتساب' : link.error && on && Date.now() - new Date(link.error_at) < 864e5 ? `آخر مشكلة: ${esc(link.error)}` : '';
  return `<label class="wa-sw ${on ? 'on' : ''}" ${admin ? '' : 'title="الأدمن بس"'}><input type="checkbox" id="wa-on" ${on ? 'checked' : ''} ${admin && ready ? '' : 'disabled'}><span></span>تأكيد الطلبات على واتساب</label>${says ? `<span class="note wa-says">${says}</span>` : ''}`;
}
export function replies({ esc, ago, initial }) {
  const list = board.chats; if (!list.length) return '';
  return `<h2>رسايل واتساب محتاجة رد <span class="n">${list.length}</span></h2>
    <div class="card table replies"><table><thead><tr><th>العميلة</th><th>كتبت</th><th class="end"></th></tr></thead><tbody>${list.map(c => { const o = S.data().orders.find(x => x.no === c.order_no), name = o?.name || c.name || 'عميلة'; return `<tr>
      <td><div class="who"><span class="av">${initial(name)}</span><div><span class="main-t">${esc(name)}</span><span class="sub-t en">${esc(c.order_no || c.phone)}</span></div></div></td>
      <td><bdi>${esc(c.last_text)}</bdi> <span class="sub-t">${ago(c.last_in_at)}</span></td>
      <td class="end"><button class="small wa-open" data-phone="${esc(c.phone)}" data-name="${esc(name)}">افتح المحادثة</button> <button class="small ghost wa-done" data-phone="${esc(c.phone)}">اتردّ عليها</button></td></tr>`; }).join('')}</tbody></table></div>`;
}
// no answer in four hours, or the message never reached her: someone has to call
export const toCall = () => S.data().orders.filter(o => o.status === 'new' && !S.isTest(o) && ['no_reply', 'failed'].includes(of(o.no)?.state)).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
export function calls({ esc, ago, initial }) {
  const list = toCall(); if (!list.length) return '';
  return `<h2>ما ردوش على واتساب، اتصل بيهم <span class="n">${list.length}</span></h2>
    <div class="card table replies"><table><thead><tr><th>العميلة</th><th>السبب</th><th class="end"></th></tr></thead><tbody>${list.map(o => `<tr>
      <td><div class="who"><span class="av">${initial(o.name)}</span><div><span class="main-t">${esc(o.name)}</span><span class="sub-t en">${esc(o.no)}</span></div></div></td>
      <td>${of(o.no).state === 'failed' ? 'الرسالة ما وصلتش' : 'عدّى 4 ساعات من غير رد'} <span class="sub-t">طلبت ${ago(o.createdAt)}</span></td>
      <td class="end"><a class="btn small" style="text-decoration:none" href="tel:${esc(o.phone.replace(/[^\d+]/g, ''))}">اتصال <span class="en" dir="ltr">${esc(o.phone)}</span></a> <button class="small ghost wa-order" data-no="${esc(o.no)}">افتح الطلب</button></td></tr>`).join('')}</tbody></table></div>`;
}
// inside the order: where the confirmation stands
export function section(o, { esc, time, talks }) {
  const w = of(o.no), canSend = talks && board.on && o.status === 'new' && o.payment === 'cod' && (!w || ['failed', 'closed'].includes(w.state));
  if (!w && !canSend) return '';
  const [txt, cls] = STATE[w?.state] || ['لسه ما اتبعتتش', ''];
  return `<div class="d-sec"><h4>التأكيد على واتساب</h4><div class="card d-card wa-d"><div><span class="pill ${cls}"><i class="dot"></i>${txt}</span>${w ? `<span class="sub-t">${time(w.at)}</span>` : ''}${w?.error && ['failed', 'help'].includes(w.state) ? `<span class="sub-t"><bdi>${esc(w.error)}</bdi></span>` : ''}</div>
    <span class="grow"></span>${canSend ? `<button class="small" id="wa-send">${w ? 'ابعتها تاني' : 'ابعت رسالة التأكيد'}</button>` : ''}${talks && w ? '<button class="small ghost" id="wa-talk">المحادثة</button>' : ''}</div></div>`;
}

const DID = { sent: 'اتبعتت', delivered: 'وصلت', read: 'اتقرت', failed: 'ما وصلتش' };
export async function open(phone, name, ui) {
  const { esc, time, mbody, modal, closeModal, fail, toast } = ui;
  let t; try { t = await S.waThread(phone); } catch (e) { console.error(e); return fail('المحادثة ما فتحتش، جرّب تاني'); }
  mbody.innerHTML = `<div class="m-head"><h3>${esc(name)}</h3><p class="en">${esc(/^1\d{9}$/.test(phone) ? '0' + phone : phone)}</p></div>
    <div class="m-body"><div class="wa-t" tabindex="0" role="log" aria-label="المحادثة">${t.messages.map(m => `<div class="wa-m ${m.dir}"><p dir="auto">${esc(m.body)}</p><small>${time(m.at)}${m.dir === 'out' ? ` · ${DID[m.status] || ''}` : ''}</small></div>`).join('') || '<p class="note">مفيش رسايل</p>'}</div>
      ${t.open ? '<form id="wa-f"><label class="f" for="wa-r">الرد هيوصلها على واتساب</label><textarea id="wa-r" rows="3" maxlength="1500"></textarea></form>' : '<p class="note">واتساب بيسمح بالرد خلال 24 ساعة من آخر رسالة منها، والوقت ده عدّى. كلّمها تليفون.</p>'}</div>
    <div class="m-foot">${t.open ? '<button class="primary" id="wa-go">ابعت الرد</button>' : ''}<button type="button" class="ghost" id="cx">قفل</button></div>`;
  if (!modal.open) modal.showModal();
  const box = mbody.querySelector('.wa-t'); box.scrollTop = box.scrollHeight;
  mbody.querySelector('#cx').onclick = closeModal;
  const go = mbody.querySelector('#wa-go'); if (!go) return;
  go.onclick = async () => {
    const f = mbody.querySelector('#wa-r'), text = f.value.trim(); if (!text) return f.focus();
    go.disabled = true;
    try { await S.waCall({ action: 'reply', phone, text }); } catch (e) { go.disabled = false; return fail(e.message); }
    at = 0; closeModal(); toast('الرد اتبعت');
  };
}
export function bind(root, ui) {
  const { redraw, ask, fail, toast } = ui;
  const sw = root.querySelector('#wa-on');
  if (sw) { loadLink(redraw); sw.onchange = async () => {
    const on = sw.checked;
    if (on && !await ask('كل طلب جديد من الموقع بالدفع عند الاستلام هتوصله رسالة تأكيد لوحدها من دلوقتي، والرسالة بفلوس. نشغّلها؟', { ok: 'شغّل' })) { sw.checked = false; return; }
    try { await S.waCall({ action: 'switch', on }); } catch (e) { sw.checked = !on; return fail(e.message); }
    board.on = on; at = 0; redraw(); toast(on ? 'التأكيد على واتساب اشتغل' : 'التأكيد على واتساب وقف');
  }; }
  root.querySelectorAll('.wa-order').forEach(b => b.onclick = () => ui.openOrder(b.dataset.no));
  root.querySelectorAll('.wa-open').forEach(b => b.onclick = () => open(b.dataset.phone, b.dataset.name, ui));
  root.querySelectorAll('.wa-done').forEach(b => b.onclick = async () => { b.disabled = true;
    try { await S.waHandled(b.dataset.phone); } catch (e) { b.disabled = false; return fail('ما اتحفظش، جرّب تاني'); }
    board.chats = board.chats.filter(c => c.phone !== b.dataset.phone); redraw(); });
}
export function bindOrder(root, o, ui) {
  const send = root.querySelector('#wa-send'), talk = root.querySelector('#wa-talk');
  if (send) send.onclick = async () => { send.disabled = true;
    try { await S.waCall({ action: 'send', no: o.no }); } catch (e) { send.disabled = false; return ui.fail(e.message); }
    at = 0; ui.toast('الرسالة في الطريق'); load(ui.again, 0); };
  if (talk) talk.onclick = () => open(o.phone, o.name, ui);
}
