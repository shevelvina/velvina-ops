// Pick a photo, place it in the circle, get back a small square JPEG (about 6 KB) as a data URL. null = went back.
const OUT = 160, BOX = 220;
export const okPhoto = p => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p || '') && p.length < 60000;

export const pickPhoto = () => new Promise(res => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = () => res(i.files[0] || null); i.oncancel = () => res(null); i.click();
});

export async function cropPhoto(file) {
  const url = URL.createObjectURL(file), img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('الصورة دي مش بتفتح. جرّب JPG أو PNG.'); }
  const d = document.createElement('dialog'); d.className = 'crop';
  d.innerHTML = `<form method="dialog"><div class="m-head"><h3>ظبّط الصورة</h3></div>
    <div class="crop-b"><canvas width="${BOX * 2}" height="${BOX * 2}" tabindex="0" aria-label="حرّك الصورة"></canvas>
      <input type="range" min="1" max="3" step="0.01" value="1" aria-label="تكبير"></div>
    <div class="m-foot"><button class="primary" value="1">حفظ</button><button value="" class="ghost">رجوع</button></div></form>`;
  document.body.append(d);
  const cv = d.querySelector('canvas'), z = d.querySelector('input'), W = img.naturalWidth, H = img.naturalHeight, base = BOX / Math.min(W, H);
  let k = 1, x = 0, y = 0;   // offset of the photo centre from the circle centre
  const clamp = () => { const mx = (W * base * k - BOX) / 2, my = (H * base * k - BOX) / 2; x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); };
  const paint = (c, size) => { const s = size / BOX, w = W * base * k * s, h = H * base * k * s, g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.imageSmoothingQuality = 'high'; g.drawImage(img, (size - w) / 2 + x * s, (size - h) / 2 + y * s, w, h); };
  const draw = () => { clamp(); paint(cv, BOX * 2); };
  let from = null;
  cv.onpointerdown = e => { from = [e.clientX - x, e.clientY - y]; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => { if (from) { x = e.clientX - from[0]; y = e.clientY - from[1]; draw(); } };
  cv.onpointerup = cv.onpointercancel = () => from = null;
  cv.onkeydown = e => { const m = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key]; if (m) { e.preventDefault(); x += m[0]; y += m[1]; draw(); } };
  z.oninput = () => { const n = +z.value; x *= n / k; y *= n / k; k = n; draw(); };
  draw(); d.returnValue = ''; d.showModal();
  return new Promise(res => d.onclose = () => {
    let out = null; if (d.returnValue === '1') { const c = document.createElement('canvas'); c.width = c.height = OUT; paint(c, OUT); out = c.toDataURL('image/jpeg', .82); }
    URL.revokeObjectURL(url); d.remove(); res(out);
  });
}
