{
const API = 'https://hqapi.adisyo.com/api/';
const CH = [['ty', 'Trendyol'], ['ys', 'Yemeksepeti'], ['gt', 'Getir'], ['mg', 'Migros'], ['ub', 'Uber Eats ortak'], ['dg', 'Diğer']];
const CHMAP = { 'trendyol by uber eats': 'ty', 'deliveryhero': 'ys', 'getir by uber eats': 'gt', 'getir yemek': 'gt', 'migros yemek': 'mg', 'uber eats (trendyol + getir)': 'ub' };
const GROUPS = ['Burger', 'Burger Menü', 'Promosyonlu Menü', 'Pizza', 'Pizza Menü', 'Sandviç', 'Dürüm', 'Cajun Sepeti & Full Menü', 'Salata', 'Yan Ürün', 'Sos', 'Tatlı', 'İçecek', 'Seçim / Ekstra', 'Diğer'];
const KPI_GROUPS = ['Pizza', 'Sandviç', 'Dürüm', 'Salata', 'Cajun Sepeti & Full Menü', 'Promosyonlu Menü', 'Sos'];
const PERIODS = [['anlik', 'Anlık'], ['gunluk', 'Günlük'], ['haftalik', 'Haftalık'], ['aylik', 'Aylık']];
const DAY = 864e5;

const $ = id => document.getElementById(id);
const key = s => String(s ?? '').trim().toLocaleLowerCase('tr-TR');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const n0 = v => v ? nf.format(v) : '–';
const tl = v => nf.format(Math.round(v)) + ' ₺';
const pct = v => '%' + (v * 100).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const chColor = c => `var(--c-${c})`;
const hm = d => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const dm = (d, o) => d.toLocaleDateString('tr-TR', o || { day: 'numeric', month: 'long' });

// ---------- storage ----------
let dbp;
function idb(mode, fn) {
  dbp ??= new Promise((res, rej) => { const r = indexedDB.open('f5panel', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbp.then(d => new Promise((res, rej) => { const t = d.transaction('kv', mode); const q = fn(t.objectStore('kv')); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); }));
}
const get = k => idb('readonly', s => s.get(k)).catch(() => undefined);
const put = (k, v) => idb('readwrite', s => s.put(v, k)).catch(() => {});
const del = k => idb('readwrite', s => s.delete(k)).catch(() => {});

// ---------- Adisyo API ----------
let auth = null; // { token, username, password? }
class AuthError extends Error {}
async function login(username, password) {
  const r = await fetch(API + 'Auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Skip-Token': 'true', Source: 'falcao' }, body: JSON.stringify({ username, password }) });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch (e) { /* plain-text error */ }
  if (!r.ok || !j?.result?.token) throw new AuthError(typeof j === 'string' ? j : (j?.errorMessage || 'Giriş başarısız (' + r.status + ')'));
  return j.result.token;
}
async function api(path, params, retried) {
  if (!auth?.token) throw new AuthError('Giriş gerekli');
  const r = await fetch(API + path + (params ? '?' + new URLSearchParams(params) : ''), {
    headers: { Authorization: 'Bearer ' + auth.token, Source: 'falcao', 'X-Report-Format': 'v2', timeZone: String(new Date().getTimezoneOffset()), Accept: 'application/json' }
  });
  if (r.status === 401) {
    if (!retried && auth.password) { auth.token = await login(auth.username, auth.password); put('auth', auth); return api(path, params, true); }
    throw new AuthError('Oturum süresi doldu, yeniden giriş yapın.');
  }
  if (!r.ok) throw new Error('Adisyo yanıt vermedi (' + r.status + ')');
  return (await r.json()).result;
}
async function salesItems(start, end, rid) {
  const res = await api('reporting/productbasedsales', { endDate: end.toISOString(), startDate: start.toISOString(), orderTypes: '', paymentTypes: '', externalApps: '', restaurantIds: rid || '', sortingColumn: '', sortingType: '', currentPage: '0', pageSize: '100000', selectedReport: '0', salesChannelIds: '' });
  return res?.data?.items || [];
}

// ---------- periods (business day starts 07:00) ----------
function bizStart(d) { const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 7); if (d < s) s.setDate(s.getDate() - 1); return s; }
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds());
function range(p, off) {
  const now = new Date(), today = bizStart(now);
  if (p === 'anlik') {
    return { start: today, end: now, prev: [addDays(today, -1), addDays(now, -1)], label: `Bugün ${hm(today)} – ${hm(now)}`, cmp: 'dün aynı saate göre' };
  }
  if (p === 'gunluk') {
    const s = addDays(today, -1 + off), e = addDays(s, 1);
    return { start: s, end: e, prev: [addDays(s, -1), s], label: dm(s, { day: 'numeric', month: 'long', weekday: 'long' }), cmp: 'önceki güne göre', last: off >= 0 };
  }
  if (p === 'haftalik') {
    const mon = addDays(today, -((today.getDay() + 6) % 7) + 7 * off), full = addDays(mon, 7), e = full < now ? full : now;
    return { start: mon, end: e, prev: [addDays(mon, -7), addDays(e, -7)], label: `${dm(mon)} – ${dm(addDays(full, -1))}`, cmp: 'önceki haftanın aynı dönemine göre', last: off >= 0 };
  }
  const m = new Date(today.getFullYear(), today.getMonth() + off, 1, 7), full = new Date(m.getFullYear(), m.getMonth() + 1, 1, 7), e = full < now ? full : now;
  const pm = new Date(m.getFullYear(), m.getMonth() - 1, 1, 7), pe = e >= full ? m : new Date(Math.min(+pm + (e - m), +m));
  return { start: m, end: e, prev: [pm, pe], label: dm(m, { month: 'long', year: 'numeric' }), cmp: 'önceki ayın aynı dönemine göre', last: off >= 0 };
}

// ---------- statistics (same logic as the ÜRÜN ÇIKIŞ RAPORU sheet) ----------
let MAP = new Map();
function compute(items) {
  const by = new Map(), chT = {}, chC = {};
  let ciro = 0;
  for (const it of items) {
    const nm = it.productName;
    if (nm == null || String(nm).trim() === '') continue;
    const ch = CHMAP[key(it.orderChannel)] || 'dg', price = +it.unitPrice || 0, tut = +it.salesAmount || 0, adet = +it.quantity || 0;
    const k = key(nm);
    let a = by.get(k);
    if (!a) by.set(k, a = { name: String(nm).trim(), paid: 0, menu: 0, tot: 0, ciro: 0, ch: {} });
    if (price > 0) a.paid += adet; else if (price === 0) a.menu += adet;
    a.tot += adet; a.ciro += tut; a.ch[ch] = (a.ch[ch] || 0) + adet;
    chT[ch] = (chT[ch] || 0) + adet; chC[ch] = (chC[ch] || 0) + tut;
    ciro += tut;
  }
  const prods = new Map(), un = [];
  let burger = 0, drink = 0;
  for (const [k, a] of by) {
    const m = MAP.get(k);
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
    rows: items.length,
    kpi: { burger, drink, ciro, un: un.reduce((s, a) => s + a.tot, 0), g: Object.fromEntries(KPI_GROUPS.map(g => [g, gi[g].tot])) },
    groups: groups.filter(g => g.n), prods: [...prods.values()], un, chT, chC
  };
}

// ---------- state & loading ----------
const st = { period: 'anlik', off: 0, rid: '', branches: [] };
let data = null, prev = null, fetchedAt = null, busy = false, err = '';
function toast(t, ms = 3500) { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(toast.t); if (ms) toast.t = setTimeout(() => m.classList.remove('on'), ms); }
const cacheKey = () => `${st.period}|${st.off}|${st.rid}`;

async function load(quiet) {
  if (!auth?.token || busy) return;
  busy = true; err = ''; $('reload').disabled = true; $('reload').textContent = 'Yükleniyor';
  const rg = range(st.period, st.off), ck = cacheKey();
  try {
    const [cur, old] = await Promise.all([salesItems(rg.start, rg.end, st.rid), salesItems(rg.prev[0], rg.prev[1], st.rid)]);
    if (ck !== cacheKey()) return;
    data = compute(cur); prev = compute(old); fetchedAt = Date.now();
    put('cache', { ck, data, prev, fetchedAt });
  } catch (e) {
    if (e instanceof AuthError) { auth.token = null; put('auth', auth); }
    err = e.message || String(e);
    if (!quiet) toast(err, 6000);
  } finally {
    busy = false; $('reload').disabled = false; $('reload').textContent = 'Yenile';
    render();
  }
}
async function loadBranches() {
  try {
    const b = await api('Branch/allWithTags');
    st.branches = (b || []).map(x => [String(x.restaurantId), x.branchName]).sort((a, b) => a[1].localeCompare(b[1], 'tr'));
    put('branches', st.branches);
  } catch (e) { /* keep the cached list */ }
  renderBranches();
}
function renderBranches() {
  $('branch').innerHTML = `<option value="">Tüm şubeler</option>` + st.branches.map(([id, n]) => `<option value="${esc(id)}"${id === st.rid ? ' selected' : ''}>${esc(n)}</option>`).join('');
}

// ---------- controls ----------
$('reload').onclick = () => load();
$('branch').onchange = e => { st.rid = e.target.value; put('prefs', { rid: st.rid }); data = prev = null; render(); load(); };
$('seg').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  st.period = b.dataset.p; st.off = 0; data = prev = null; render(); load();
};
$('pprev').onclick = () => { st.off--; data = prev = null; render(); load(); };
$('pnext').onclick = () => { if (!range(st.period, st.off).last) { st.off++; data = prev = null; render(); load(); } };
setInterval(() => { if (st.period === 'anlik' && document.visibilityState === 'visible' && auth?.token) load(true); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && auth?.token && (!fetchedAt || Date.now() - fetchedAt > 60000)) load(true); });

// ---------- views ----------
const views = { ozet: vOzet, urunler: vUrunler, kanallar: vKanallar, gruplar: vGruplar, eslesmeyen: vUn };
const ui = { q: '', sort: 'tot', grp: '', open: new Set() };

function render() {
  const id = views[location.hash.slice(1)] ? location.hash.slice(1) : 'ozet';
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const logged = !!auth?.token;
  document.body.classList.toggle('out', !logged);
  if (!logged) { $('view').innerHTML = vLogin(); bindLogin(); return; }
  const rg = range(st.period, st.off);
  document.querySelectorAll('#seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === st.period));
  $('plabel').textContent = rg.label;
  $('pnav').hidden = st.period === 'anlik';
  $('pnext').disabled = !!rg.last;
  $('meta').textContent = fetchedAt ? `Güncellendi ${hm(new Date(fetchedAt))}${st.period === 'anlik' ? ' · dakikada bir yenilenir' : ''}` : (busy ? 'Adisyo\'dan çekiliyor…' : '');
  if (!data) { $('view').innerHTML = err ? `<div class="empty"><b>Veri alınamadı</b>${esc(err)}<br>İnternet bağlantısını kontrol edip Yenile'ye basın.</div>` : `<div class="empty"><b>Yükleniyor…</b>${esc(rg.label)} satışları Adisyo'dan çekiliyor.</div>`; return; }
  $('view').innerHTML = views[id]();
  if (id === 'urunler') bindProducts();
  if (id === 'ozet') $('logout').onclick = async () => { await del('auth'); await del('cache'); auth = null; data = prev = null; render(); };
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

function vLogin() {
  return `<form class="login" id="lf" autocomplete="on">
   <h1>Adisyo ile giriş</h1>
   <p class="note">F5 Panel satışları doğrudan Adisyo Patron'dan çeker. Adisyo Patron kullanıcı adı ve şifrenizi girin. Bilgiler sadece bu telefonda kalır ve yalnızca Adisyo'ya gönderilir.</p>
   <label>Kullanıcı adı<input name="u" autocomplete="username" required value="${esc(auth?.username || '')}"></label>
   <label>Şifre<input name="p" type="password" autocomplete="current-password" required></label>
   <label class="chk"><input type="checkbox" name="r" checked> Beni hatırla (oturum bitince otomatik yeniden giriş)</label>
   <button class="btn pri" type="submit">Giriş yap</button>
   <p class="note" id="lerr" role="alert"></p></form>`;
}
function bindLogin() {
  $('lf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, u = f.u.value.trim(), p = f.p.value, b = f.querySelector('button');
    b.disabled = true; b.textContent = 'Giriş yapılıyor…'; $('lerr').textContent = '';
    try {
      const token = await login(u, p);
      auth = { token, username: u, password: f.r.checked ? p : null };
      await put('auth', auth);
      render(); loadBranches(); load();
    } catch (x) { $('lerr').textContent = x.message || String(x); b.disabled = false; b.textContent = 'Giriş yap'; }
  };
}

function chBar(t) {
  const sum = CH.reduce((s, [c]) => s + (t[c] || 0), 0) || 1;
  return `<div class="sbar" role="img" aria-label="Kanal payları">${CH.map(([c]) => t[c] ? `<i style="width:${t[c] / sum * 100}%;background:${chColor(c)}"></i>` : '').join('')}</div>`;
}
function legend(t, fmt) {
  const sum = CH.reduce((s, [c]) => s + (t[c] || 0), 0) || 1;
  return `<ul class="legend">${CH.filter(([c]) => t[c]).map(([c, n]) => `<li><span class="sw" style="background:${chColor(c)}"></span>${n} <b>${fmt(t[c])}</b> <span style="color:var(--mute)">${pct(t[c] / sum)}</span></li>`).join('')}</ul>`;
}
function delta(cur, old, fmt = n0) {
  if (!old && !cur) return '';
  const d = cur - old, cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
  const r = old ? ` (${d >= 0 ? '+' : '−'}${pct(Math.abs(d) / old)})` : '';
  return `<em class="dl ${cls}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${d ? fmt(Math.abs(d)) : '0'}${r}</em>`;
}

function vOzet() {
  const k = data.kpi, pk = prev.kpi, rg = range(st.period, st.off);
  const tiles = KPI_GROUPS.map(g => [g, n0(k.g[g]), delta(k.g[g], pk.g[g])]).concat([['Toplam ciro', tl(k.ciro), delta(k.ciro, pk.ciro, tl)], ['Eşleşmeyen ürün adedi', n0(k.un), '']]);
  const top = [...data.prods].sort((a, b) => b.tot - a.tot).slice(0, 8), max = top[0]?.tot || 1;
  return `<h1>Genel özet</h1>
  <p class="note">${esc(rg.label)} · değişimler ${rg.cmp}.</p>
  <div class="hero"><div><span>Burger çıkışı</span><strong>${n0(k.burger)}</strong>${delta(k.burger, pk.burger)}</div><div><span>İçecek çıkışı</span><strong>${n0(k.drink)}</strong>${delta(k.drink, pk.drink)}</div></div>
  <div class="tiles">${tiles.map(([n, v, d], i) => `<div class="tile${i === tiles.length - 1 && k.un ? ' warn' : ''}"><span>${n}</span><strong>${v}</strong>${d}</div>`).join('')}</div>
  <div class="two">
   <section><h2>Satılan ürün adedi, kanallara göre</h2>${data.rows ? chBar(data.chT) + legend(data.chT, n0) : '<p class="note">Bu dönemde satış yok.</p>'}</section>
   <section><h2>En çok çıkan ürünler</h2>${top.length ? `<ul class="rows">${top.map(p => `<li><span class="nm">${esc(p.name)}</span><span class="v">${n0(p.tot)}</span><div class="bar"><i style="width:${p.tot / max * 100}%"></i></div></li>`).join('')}</ul>` : '<p class="note">Bu dönemde satış yok.</p>'}</section>
  </div>
  <p class="note" style="margin-top:20px">Kaynak: Adisyo Patron, iş günü 07:00–07:00. Toplam çıkış, menü içinde 0 TL seçilen ürünleri de sayar. <button class="linkbtn" id="logout" type="button">Adisyo oturumunu kapat</button></p>`;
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
  if (html) return html;
  return ui.q ? `<div class="empty"><b>Sonuç yok</b>"${esc(ui.q)}" ile eşleşen ürün bulunamadı. Aramayı kısaltın veya grup filtresini kaldırın.</div>` : `<div class="empty"><b>Bu dönemde satış yok</b>Başka bir dönem veya şube seçin.</div>`;
}
function vUrunler() {
  const sorts = [['tot', 'Toplam çıkış'], ['paid', 'Ücretli satış'], ['menu', 'Menü içi'], ['ciro', 'Ciro'], ['name', 'Ad (A–Z)']];
  if (ui.grp && !data.groups.some(g => g.name === ui.grp)) ui.grp = '';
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
  if (!data.rows) return `<h1>Kanallar</h1><div class="empty"><b>Bu dönemde satış yok</b>Başka bir dönem veya şube seçin.</div>`;
  const sT = CH.reduce((s, [c]) => s + (data.chT[c] || 0), 0) || 1, sC = CH.reduce((s, [c]) => s + (data.chC[c] || 0), 0) || 1;
  return `<h1>Kanallar</h1>
  <div class="two">
   <section><h2>Ürün adedi payı</h2><div class="donut">${donut(data.chT)}${legend(data.chT, n0)}</div></section>
   <section><h2>Ciro payı</h2><div class="donut">${donut(data.chC)}${legend(data.chC, tl)}</div></section>
  </div>
  <h2>Kanal tablosu</h2>
  <div class="scroll"><table><thead><tr><th>Kanal</th><th>Adet</th><th>Adet payı</th><th>Ciro</th><th>Ciro payı</th><th>Önceki ciro</th></tr></thead><tbody>
  ${CH.filter(([c]) => data.chT[c] || data.chC[c] || prev.chC[c]).map(([c, n]) => `<tr><td><span class="sw" style="display:inline-block;background:${chColor(c)};margin-right:6px"></span>${n}</td><td>${n0(data.chT[c])}</td><td>${pct((data.chT[c] || 0) / sT)}</td><td>${tl(data.chC[c] || 0)}</td><td>${pct((data.chC[c] || 0) / sC)}</td><td>${tl(prev.chC[c] || 0)}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="note" style="margin-top:12px">"Getir by Uber Eats" ve "Getir Yemek" Getir altında toplanır. Paket, Gel Al ve salon satışları Diğer'dedir. Adetler 0 TL menü içi satırları da içerir.</p>`;
}
function vGruplar() {
  if (!data.groups.length) return `<h1>Gruplar</h1><div class="empty"><b>Bu dönemde satış yok</b>Başka bir dönem veya şube seçin.</div>`;
  const max = Math.max(...data.groups.map(g => g.tot), 1), sum = data.groups.reduce((s, g) => s + g.ciro, 0) || 1;
  const pg = Object.fromEntries(prev.groups.map(g => [g.name, g.tot]));
  return `<h1>Gruplar</h1><p class="note">Çubuk: toplam çıkış adedi. Altta ciro ve toplam cirodaki payı.</p>
  <ul class="rows">${[...data.groups].sort((a, b) => b.tot - a.tot).map(g => `<li><span class="nm">${esc(g.name)}</span><span class="v">${n0(g.tot)} ${delta(g.tot, pg[g.name] || 0)}</span>
   <div class="bar"><i style="width:${g.tot / max * 100}%"></i></div>
   <span class="sub">Ücretli ${n0(g.paid)} · Menü içi ${n0(g.menu)} · ${g.n} ürün · ${tl(g.ciro)} (${pct(g.ciro / sum)})</span></li>`).join('')}</ul>`;
}
function vUn() {
  if (!data.un.length) return `<h1>Eşleşmeyenler</h1><div class="empty"><b>Tüm ürünler eşleşti</b>Bu dönemdeki her ürün adı eşleştirme tablosunda var.</div>`;
  return `<h1>Eşleşmeyenler</h1>
  <p class="note">${data.un.length} ürün adı eşleştirme tablosunda yok (toplam ${n0(data.kpi.un)} adet). Bunlar burger ve içecek çıkışına sayılmaz. Tabloya eklenmesi için bu listeyi iletin.</p>
  <ul class="rows">${data.un.map(a => `<li><span class="nm">${esc(a.name)}</span><span class="v">${n0(a.tot)}</span><span class="sub">Ücretli ${n0(a.paid)} · Menü içi ${n0(a.menu)} · ${tl(a.ciro)} · ${CH.filter(([c]) => a.ch[c]).map(([c, n]) => n + ' ' + n0(a.ch[c])).join(', ')}</span></li>`).join('')}</ul>`;
}

// ---------- start ----------
(async () => {
  $('seg').innerHTML = PERIODS.map(([p, n]) => `<button type="button" data-p="${p}">${n}</button>`).join('');
  try { MAP = new Map((await fetch('mapping.json').then(r => r.json())).map(m => [key(m[0]), m])); } catch (e) { toast('Eşleştirme tablosu yüklenemedi.'); }
  auth = (await get('auth')) || null;
  st.rid = (await get('prefs'))?.rid || '';
  st.branches = (await get('branches')) || [];
  renderBranches();
  const c = await get('cache');
  if (c && c.ck === cacheKey()) { data = c.data; prev = c.prev; fetchedAt = c.fetchedAt; }
  render();
  if (auth?.token || auth?.password) {
    if (!auth.token) { try { auth.token = await login(auth.username, auth.password); put('auth', auth); } catch (e) { /* show login */ } }
    render(); loadBranches(); load();
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
