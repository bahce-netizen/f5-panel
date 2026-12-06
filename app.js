{
const CH = [['ty', 'Trendyol'], ['ys', 'Yemeksepeti'], ['gt', 'Getir'], ['mg', 'Migros'], ['ub', 'Uber Eats ortak'], ['dg', 'Diğer']];
const CHMAP = { 'trendyol by uber eats': 'ty', 'deliveryhero': 'ys', 'getir by uber eats': 'gt', 'getir yemek': 'gt', 'migros yemek': 'mg', 'uber eats (trendyol + getir)': 'ub' };
const GROUPS = ['Burger', 'Burger Menü', 'Promosyonlu Menü', 'Pizza', 'Pizza Menü', 'Sandviç', 'Dürüm', 'Cajun Sepeti & Full Menü', 'Salata', 'Yan Ürün', 'Sos', 'Tatlı', 'İçecek', 'Seçim / Ekstra', 'Diğer'];
const KPI_GROUPS = ['Pizza', 'Sandviç', 'Dürüm', 'Salata', 'Cajun Sepeti & Full Menü', 'Promosyonlu Menü', 'Sos'];

const $ = id => document.getElementById(id);
const key = s => String(s ?? '').trim().toLocaleLowerCase('tr-TR');
const num = v => typeof v === 'number' ? v : (parseFloat(String(v ?? '').replace(',', '.')) || 0);
const plain = s => String(s).toLocaleUpperCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/İ/g, 'I');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const n0 = v => v ? nf.format(v) : '–';
const tl = v => nf.format(Math.round(v)) + ' ₺';
const pct = v => '%' + (v * 100).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const chColor = c => `var(--c-${c})`;

// ---------- storage ----------
let dbp;
function idb(mode, fn) {
  dbp ??= new Promise((res, rej) => { const r = indexedDB.open('f5panel', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbp.then(d => new Promise((res, rej) => { const t = d.transaction('kv', mode); const q = fn(t.objectStore('kv')); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); }));
}
const get = k => idb('readonly', s => s.get(k)).catch(() => undefined);
const put = (k, v) => idb('readwrite', s => s.put(v, k)).catch(() => {});

// ---------- statistics (same logic as the ÜRÜN ÇIKIŞ RAPORU sheet) ----------
function readMapping(wb) {
  const nm = wb.SheetNames.find(n => plain(n).includes('ESLESTIRME'));
  if (!nm) return null;
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[nm], { header: 1, defval: null });
  const out = [];
  for (const r of rows.slice(1)) {
    if (r[0] == null || String(r[0]).trim() === '') continue;
    const g = String(r[2] ?? '').trim();
    out.push([String(r[0]), String(r[1] ?? '').trim() || String(r[0]).trim(), GROUPS.includes(g) ? g : 'Diğer', num(r[3]), num(r[4])]);
  }
  return out;
}

function compute(wb, mapping, fileName) {
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
  if (!raw.length || plain(raw[0][5] ?? '') !== 'URUN') throw new Error('İlk sayfa Adisyo "Ürün Satış Raporu" biçiminde değil (F sütunu "Ürün" olmalı).');
  const map = new Map();
  for (const m of mapping || []) { const k = key(m[0]); if (!map.has(k)) map.set(k, m); }

  const by = new Map(), chT = {}, chC = {}, rest = new Set();
  let rows = 0, ciro = 0;
  for (const r of raw.slice(1)) {
    const nm = r[5];
    if (nm == null || String(nm).trim() === '') continue;
    rows++;
    const ch = CHMAP[key(r[3])] || 'dg', price = num(r[11]), tut = num(r[12]), adet = num(r[13]);
    const k = key(nm);
    let a = by.get(k);
    if (!a) by.set(k, a = { name: String(nm).trim(), paid: 0, menu: 0, tot: 0, ciro: 0, ch: {} });
    if (price > 0) a.paid += adet; else if (price === 0) a.menu += adet;
    a.tot += adet; a.ciro += tut; a.ch[ch] = (a.ch[ch] || 0) + adet;
    chT[ch] = (chT[ch] || 0) + adet; chC[ch] = (chC[ch] || 0) + tut;
    ciro += tut;
    if (r[1]) rest.add(String(r[1]).trim());
  }

  const prods = new Map(), un = [];
  let burger = 0, drink = 0;
  for (const [k, a] of by) {
    const m = map.get(k);
    if (!m) { un.push(a); continue; }
    burger += a.tot * m[3]; drink += a.tot * m[4];
    const pk = m[2] + '|' + key(m[1]);
    let p = prods.get(pk);
    if (!p) prods.set(pk, p = { name: m[1], group: m[2], paid: 0, menu: 0, tot: 0, ciro: 0, ch: {}, raw: [] });
    p.paid += a.paid; p.menu += a.menu; p.tot += a.tot; p.ciro += a.ciro; p.raw.push(a.name);
    for (const c in a.ch) p.ch[c] = (p.ch[c] || 0) + a.ch[c];
  }
  const groups = GROUPS.map(g => ({ name: g, paid: 0, menu: 0, tot: 0, ciro: 0, n: 0 }));
  const gi = Object.fromEntries(GROUPS.map((g, i) => [g, groups[i]]));
  for (const p of prods.values()) { const g = gi[p.group]; g.paid += p.paid; g.menu += p.menu; g.tot += p.tot; g.ciro += p.ciro; g.n++; }
  for (const p of prods.values()) p.share = gi[p.group].tot ? p.tot / gi[p.group].tot : 0;
  un.sort((a, b) => b.tot - a.tot);
  return {
    file: fileName, at: Date.now(), rows, rest: [...rest], mapped: !!mapping, mapSize: map.size,
    kpi: { burger, drink, ciro, un: un.reduce((s, a) => s + a.tot, 0), g: Object.fromEntries(KPI_GROUPS.map(g => [g, gi[g].tot])) },
    groups: groups.filter(g => g.n), prods: [...prods.values()], un, chT, chC
  };
}

// ---------- loading ----------
let data = null;
function toast(t, ms = 3500) { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(toast.t); if (ms) toast.t = setTimeout(() => m.classList.remove('on'), ms); }

async function loadBuf(buf, name, handle) {
  toast('Dosya okunuyor…', 0);
  await new Promise(r => setTimeout(r, 30));
  try {
    const wb = XLSX.read(buf, { type: 'array', dense: true });
    let mapping = readMapping(wb), note = '';
    if (mapping) put('map', mapping);
    else { mapping = await get('map'); note = mapping ? ' Dosyada EŞLEŞTİRME yok, son kayıtlı eşleştirme kullanıldı.' : ' Dosyada EŞLEŞTİRME sayfası yok, ürünler eşleşmedi.'; }
    data = compute(wb, mapping, name);
    render();
    put('data', data); put('file', { name, buf, handle: handle || null });
    toast(`${nf.format(data.rows)} satır okundu.` + note, note ? 7000 : 3000);
  } catch (e) { toast('Okunamadı: ' + (e.message || e), 8000); }
}
async function loadFile(f, handle) { await loadBuf(await f.arrayBuffer(), f.name, handle); }

const canFS = 'showOpenFilePicker' in window && window.top === window;
async function pick() {
  if (canFS) {
    try {
      const [h] = await showOpenFilePicker({ types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] });
      return loadFile(await h.getFile(), h);
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  $('file').click();
}
$('pick').onclick = pick;
$('file').onchange = e => { const f = e.target.files[0]; if (f) loadFile(f); e.target.value = ''; };
$('reload').onclick = async () => {
  const s = await get('file');
  if (!s) return pick();
  if (s.handle) {
    try {
      let p = await s.handle.queryPermission({ mode: 'read' });
      if (p !== 'granted') p = await s.handle.requestPermission({ mode: 'read' });
      if (p === 'granted') return loadFile(await s.handle.getFile(), s.handle);
    } catch (e) { /* file moved or provider refused: fall back to the stored copy */ }
  }
  await loadBuf(s.buf, s.name, s.handle);
  if (!s.handle) toast('Son seçilen dosyanın kayıtlı kopyası yeniden okundu. Güncel veri için "Dosya" ile yeniden seçin.', 6000);
};

// ---------- views ----------
const views = { ozet: vOzet, urunler: vUrunler, kanallar: vKanallar, gruplar: vGruplar, eslesmeyen: vUn };
const ui = { q: '', sort: 'tot', grp: '', open: new Set() };

function render() {
  const id = views[location.hash.slice(1)] ? location.hash.slice(1) : 'ozet';
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (data) {
    const d = new Date(data.at);
    $('meta').innerHTML = `<b>${esc(data.rest.join(', ') || data.file)}</b><span>${d.toLocaleDateString('tr-TR')} ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} · ${esc(data.file)}</span>`;
  }
  $('view').innerHTML = data ? views[id]() : `<div class="empty"><b>Henüz veri yok</b>Adisyo'dan alınan "Ürün Satış Raporu" Excel dosyasını <b style="display:inline;font-size:inherit">Dosya</b> düğmesiyle seçin (OneDrive veya Dosyalar). Dosya yalnızca bu telefonda okunur.</div>`;
  if (id === 'urunler' && data) bindProducts();
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

function chBar(t) {
  const sum = CH.reduce((s, [c]) => s + (t[c] || 0), 0) || 1;
  return `<div class="sbar" role="img" aria-label="Kanal payları">${CH.map(([c]) => t[c] ? `<i style="width:${t[c] / sum * 100}%;background:${chColor(c)}"></i>` : '').join('')}</div>`;
}
function legend(t, fmt) {
  const sum = CH.reduce((s, [c]) => s + (t[c] || 0), 0) || 1;
  return `<ul class="legend">${CH.filter(([c]) => t[c]).map(([c, n]) => `<li><span class="sw" style="background:${chColor(c)}"></span>${n} <b>${fmt(t[c])}</b> <span style="color:var(--mute)">${pct(t[c] / sum)}</span></li>`).join('')}</ul>`;
}

function vOzet() {
  const k = data.kpi;
  const tiles = KPI_GROUPS.map(g => [g, n0(k.g[g])]).concat([['Toplam ciro', tl(k.ciro)], ['Eşleşmeyen ürün adedi', n0(k.un)]]);
  const top = [...data.prods].sort((a, b) => b.tot - a.tot).slice(0, 8), max = top[0]?.tot || 1;
  return `<h1>Genel özet</h1>
  ${data.mapped ? '' : '<p class="note">Bu dosyada EŞLEŞTİRME sayfası yok; burger ve içecek çıkışı hesaplanamadı.</p>'}
  <div class="hero"><div><span>Burger çıkışı</span><strong>${n0(k.burger)}</strong></div><div><span>İçecek çıkışı</span><strong>${n0(k.drink)}</strong></div></div>
  <div class="tiles">${tiles.map(([n, v], i) => `<div class="tile${i === tiles.length - 1 && k.un ? ' warn' : ''}"><span>${n}</span><strong>${v}</strong></div>`).join('')}</div>
  <div class="two">
   <section><h2>Satılan ürün adedi, kanallara göre</h2>${chBar(data.chT)}${legend(data.chT, n0)}</section>
   <section><h2>En çok çıkan ürünler</h2><ul class="rows">${top.map(p => `<li><span class="nm">${esc(p.name)}</span><span class="v">${n0(p.tot)}</span><div class="bar"><i style="width:${p.tot / max * 100}%"></i></div></li>`).join('')}</ul></section>
  </div>
  <p class="note" style="margin-top:20px">${nf.format(data.rows)} veri satırı · ${data.mapSize} eşleştirme kaydı. Toplam çıkış, menü içinde 0 TL seçilen ürünleri de sayar.</p>`;
}

function prodHtml(p) {
  const open = ui.open.has(p.group + '|' + p.name);
  return `<div class="prod${open ? ' open' : ''}" data-k="${esc(p.group + '|' + p.name)}">
   <button type="button" aria-expanded="${open}"><span class="nm">${esc(p.name)}</span><span class="v">${n0(p.tot)}</span>
   <span class="sub">Ücretli ${n0(p.paid)} · Menü içi ${n0(p.menu)} · ${tl(p.ciro)}</span><span class="pay">${pct(p.share)}</span></button>
   <div class="det">${chBar(p.ch)}<dl>${CH.map(([c, n]) => `<div><dt><span class="sw" style="background:${chColor(c)}"></span>${n}</dt><dd>${n0(p.ch[c])}</dd></div>`).join('')}</dl>
   ${p.raw.length > 1 || p.raw[0] !== p.name ? `<div class="raw">Adisyo adları: ${p.raw.map(esc).join(' · ')}</div>` : ''}</div></div>`;
}
function plist() {
  const q = key(ui.q), s = ui.sort;
  const cmp = s === 'name' ? (a, b) => a.name.localeCompare(b.name, 'tr') : (a, b) => b[s] - a[s];
  const html = data.groups.filter(g => !ui.grp || g.name === ui.grp).map(g => {
    const ps = data.prods.filter(p => p.group === g.name && (!q || key(p.name).includes(q) || p.raw.some(r => key(r).includes(q)))).sort(cmp);
    return ps.length ? `<section class="grp"><h3>${esc(g.name)}<small>${n0(g.tot)} adet · ${tl(g.ciro)}</small></h3>${ps.map(prodHtml).join('')}</section>` : '';
  }).join('');
  return html || `<div class="empty"><b>Sonuç yok</b>"${esc(ui.q)}" ile eşleşen ürün bulunamadı. Aramayı kısaltın veya grup filtresini kaldırın.</div>`;
}
function vUrunler() {
  const sorts = [['tot', 'Toplam çıkış'], ['paid', 'Ücretli satış'], ['menu', 'Menü içi'], ['ciro', 'Ciro'], ['name', 'Ad (A–Z)']];
  return `<h1>Ürünler</h1>
  <div class="tools"><input type="search" id="q" placeholder="Ürün ara" value="${esc(ui.q)}" aria-label="Ürün ara">
  <select id="sort" aria-label="Sıralama">${sorts.map(([v, n]) => `<option value="${v}"${ui.sort === v ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
  <div class="chips" role="group" aria-label="Grup filtresi"><button class="chip" type="button" data-g="" aria-pressed="${!ui.grp}">Tümü</button>${data.groups.map(g => `<button class="chip" type="button" data-g="${esc(g.name)}" aria-pressed="${ui.grp === g.name}">${esc(g.name)}</button>`).join('')}</div>
  <p class="note">Satıra dokunun: kanal dağılımı açılır. Sağdaki yüzde, ürünün grup içi payıdır.</p>
  <div class="plist" id="plist">${plist()}</div>`;
}
function bindProducts() {
  const pl = $('plist');
  $('q').oninput = e => { ui.q = e.target.value; pl.innerHTML = plist(); };
  $('sort').onchange = e => { ui.sort = e.target.value; pl.innerHTML = plist(); };
  document.querySelector('.chips').onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    ui.grp = b.dataset.g;
    document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b));
    pl.innerHTML = plist();
  };
  pl.onclick = e => {
    const b = e.target.closest('.prod>button'); if (!b) return;
    const el = b.parentElement, k = el.dataset.k, on = !ui.open.has(k);
    on ? ui.open.add(k) : ui.open.delete(k);
    el.classList.toggle('open', on); b.setAttribute('aria-expanded', on);
  };
}

function donut(t) {
  const sum = CH.reduce((s, [c]) => s + (t[c] || 0), 0);
  if (!sum) return '';
  let a = -Math.PI / 2, out = '';
  const R = 60, r = 38, P = (ang, rad) => [75 + rad * Math.cos(ang), 75 + rad * Math.sin(ang)].map(v => v.toFixed(2)).join(' ');
  for (const [c] of CH) {
    const v = t[c] || 0; if (!v) continue;
    const da = v / sum * Math.PI * 2;
    if (da >= Math.PI * 2 - 1e-6) { out += `<circle cx="75" cy="75" r="${(R + r) / 2}" fill="none" stroke="${chColor(c)}" stroke-width="${R - r}"/>`; break; }
    const b = a + da, L = da > Math.PI ? 1 : 0;
    out += `<path d="M${P(a, R)} A${R} ${R} 0 ${L} 1 ${P(b, R)} L${P(b, r)} A${r} ${r} 0 ${L} 0 ${P(a, r)}Z" fill="${chColor(c)}" stroke="var(--bg)" stroke-width="1.5"/>`;
    a = b;
  }
  return `<svg viewBox="0 0 150 150" role="img" aria-label="Kanal payı halka grafiği">${out}</svg>`;
}
function vKanallar() {
  const sT = CH.reduce((s, [c]) => s + (data.chT[c] || 0), 0) || 1, sC = CH.reduce((s, [c]) => s + (data.chC[c] || 0), 0) || 1;
  return `<h1>Kanallar</h1>
  <div class="two">
   <section><h2>Ürün adedi payı</h2><div class="donut">${donut(data.chT)}${legend(data.chT, n0)}</div></section>
   <section><h2>Ciro payı</h2><div class="donut">${donut(data.chC)}${legend(data.chC, tl)}</div></section>
  </div>
  <h2>Kanal tablosu</h2>
  <div class="scroll"><table><thead><tr><th>Kanal</th><th>Adet</th><th>Adet payı</th><th>Ciro</th><th>Ciro payı</th></tr></thead><tbody>
  ${CH.filter(([c]) => data.chT[c] || data.chC[c]).map(([c, n]) => `<tr><td><span class="sw" style="display:inline-block;background:${chColor(c)};margin-right:6px"></span>${n}</td><td>${n0(data.chT[c])}</td><td>${pct((data.chT[c] || 0) / sT)}</td><td>${tl(data.chC[c] || 0)}</td><td>${pct((data.chC[c] || 0) / sC)}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="note" style="margin-top:12px">"Getir by Uber Eats" ve "Getir Yemek" Getir altında toplanır. Adetler 0 TL menü içi satırları da içerir.</p>`;
}
function vGruplar() {
  const max = Math.max(...data.groups.map(g => g.tot), 1), sum = data.groups.reduce((s, g) => s + g.ciro, 0) || 1;
  return `<h1>Gruplar</h1><p class="note">Çubuk: toplam çıkış adedi. Sağda ciro ve toplam cirodaki payı.</p>
  <ul class="rows">${[...data.groups].sort((a, b) => b.tot - a.tot).map(g => `<li><span class="nm">${esc(g.name)}</span><span class="v">${n0(g.tot)}</span>
   <div class="bar"><i style="width:${g.tot / max * 100}%"></i></div>
   <span class="sub">Ücretli ${n0(g.paid)} · Menü içi ${n0(g.menu)} · ${g.n} ürün · ${tl(g.ciro)} (${pct(g.ciro / sum)})</span></li>`).join('')}</ul>`;
}
function vUn() {
  if (!data.un.length) return `<h1>Eşleşmeyenler</h1><div class="empty"><b>Tüm ürünler eşleşti</b>Dosyadaki her ürün adı EŞLEŞTİRME sayfasında var.</div>`;
  return `<h1>Eşleşmeyenler</h1>
  <p class="note">${data.un.length} ürün adı EŞLEŞTİRME sayfasında yok (toplam ${n0(data.kpi.un)} adet). Bu adları Excel'deki EŞLEŞTİRME sayfasına ekleyip dosyayı yeniden seçin.</p>
  <ul class="rows">${data.un.map(a => `<li><span class="nm">${esc(a.name)}</span><span class="v">${n0(a.tot)}</span><span class="sub">Ücretli ${n0(a.paid)} · Menü içi ${n0(a.menu)} · ${tl(a.ciro)} · ${CH.filter(([c]) => a.ch[c]).map(([c, n]) => n + ' ' + n0(a.ch[c])).join(', ')}</span></li>`).join('')}</ul>`;
}

// ---------- start ----------
(async () => {
  data = (await get('data')) || null;
  render();
  if (new URLSearchParams(location.search).has('shared') && 'caches' in window) {
    try {
      const c = await caches.open('f5-share'), r = await c.match('shared-file');
      if (r) { const name = decodeURIComponent(r.headers.get('x-name') || 'paylasilan.xlsx'); await loadBuf(await r.arrayBuffer(), name); await c.delete('shared-file'); }
    } catch (e) { toast('Paylaşılan dosya okunamadı.'); }
    history.replaceState(null, '', location.pathname + location.hash);
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
