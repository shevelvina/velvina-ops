// Product photos, straight from Shopify by product number. Read-only and keyless: the shop's public Storefront API.
// While the shop is behind its password Shopify refuses this API, so START covers the products that exist now;
// once it opens, the main photo of every published product is picked up here, new or changed.
const SHOP = 'https://shevelvina-qubeuvg6.myshopify.com/api/2026-10/graphql.json', KEY = 'velvina-photos', F = 'https://cdn.shopify.com/s/files/1/1030/6990/9301/files/';
const START = {
  15635179798837: F + 'Velvina_So_Sexy_Body_Lotion_New_Label_436d33c5-6880-4ce7-8afe-92819b0ee04e.png?v=1798374663',
  15639305781557: F + 'Velvina_Cotton_Candy_Body_Lotion.png?v=1798374143',
  15639386358069: F + 'Velvina_Pomegranate_Musk_Body_Lotion.png?v=1798375838',
};
let map = { ...START }; try { map = { ...START, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
const safe = u => /^https:\/\/cdn\.shopify\.com\//.test(u || '') ? u : '';
const small = u => { const x = new URL(u); x.searchParams.set('width', '120'); return x.href.replace(/&/g, '&amp;').replace(/"/g, '&quot;'); };
const BOX = '<svg class="i" viewBox="0 0 24 24"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/></svg>';
const inner = id => safe(map[id]) ? `<img src="${small(map[id])}" alt="" loading="lazy" decoding="async">` : BOX;

export const thumb = i => { const id = String(i?.shopifyId || '').replace(/\D/g, ''); return `<span class="thumb" data-p="${id}">${inner(id)}</span>`; };

export async function loadPhotos(items) {
  const ids = items.map(i => String(i.shopifyId || '').replace(/\D/g, '')).filter(Boolean); if (!ids.length) return;
  try {
    const r = await fetch(SHOP, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      query: 'query($ids:[ID!]!){nodes(ids:$ids){... on Product{id featuredImage{url}}}}', variables: { ids: ids.slice(0, 200).map(i => 'gid://shopify/Product/' + i) } }) });
    if (!r.ok) return;
    const got = {}; for (const n of (await r.json()).data?.nodes || []) if (safe(n?.featuredImage?.url)) got[n.id.split('/').pop()] = n.featuredImage.url;
    const changed = Object.keys(got).filter(k => map[k] !== got[k]); if (!changed.length) return;
    Object.assign(map, got); try { localStorage.setItem(KEY, JSON.stringify(map)); } catch {}
    changed.forEach(id => document.querySelectorAll(`.thumb[data-p="${id}"]`).forEach(t => t.innerHTML = inner(id)));   // in place: no redraw under someone's hands
  } catch {}   // no photo is never worth an error message
}
// a photo that was deleted in Shopify falls back to the box
document.addEventListener('error', e => { const t = e.target.closest?.('.thumb'); if (t) t.innerHTML = BOX; }, true);
