{
const API = 'https://hqapi.adisyo.com/api/';
const CH = [['ty', 'Trendyol'], ['ys', 'Yemeksepeti'], ['gt', 'Getir'], ['mg', 'Migros'], ['ub', 'Uber Eats ortak'], ['dg', 'Diğer']];
const CHMAP = { 'trendyol by uber eats': 'ty', 'deliveryhero': 'ys', 'yemeksepeti (dh)': 'ys', 'getir by uber eats': 'gt', 'getir yemek': 'gt', 'migros yemek': 'mg', 'uber eats (trendyol + getir)': 'ub' };
const GROUPS = ['Burger', 'Burger Menü', 'Promosyonlu Menü', 'Pizza', 'Pizza Menü', 'Sandviç', 'Dürüm', 'Cajun Sepeti & Full Menü', 'Salata', 'Yan Ürün', 'Sos', 'Tatlı', 'İçecek', 'Seçim / Ekstra', 'Diğer'];
const KPI_GROUPS = ['Promosyonlu Menü', 'Cajun Sepeti & Full Menü', 'Salata', 'Dürüm', 'Sos', 'Sandviç'];
const PERIODS = [['anlik', 'Anlık'], ['gunluk', 'Gün'], ['haftalik', 'Hafta'], ['aylik', 'Ay']];
const TITLES = { ozet: 'Özet', urunler: 'Ürünler', kanallar: 'Kanallar', gruplar: 'Gruplar', eslesmeyen: 'Eşleşmeyenler' };
const CHEV = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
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
// Net ciro = what the orders were actually sold for after discounts (Adisyo "Satış Özeti" Toplam Satış Tutarı).
async function settlement(start, end, rid) {
  const d = (await api('reporting/settlementreport', { startDate: start.toISOString(), endDate: end.toISOString(), paymentTypes: '', orderTypes: '', externalApps: '', restaurantIds: rid || '', salesChannelIds: '' }))?.data || {};
  const ch = {}, no = {};
  for (const o of d.orderTypeBasedReport || []) { const c = CHMAP[key(o.name)] || 'dg'; ch[c] = (ch[c] || 0) + (+o.salesAmount || 0); no[c] = (no[c] || 0) + (+o.orderCount || 0); }
  const s = d.summary || {};
  return { net: +s.salesAmount || 0, gross: +s.grossAmount || 0, ch, no };
}
// Platform deductions on net ciro: [share of net ciro, fixed TL per order]. Yemeksepeti: 12% commission + ~3.5% tax/stopaj, own courier 120 TL.
const FEES = { ty: [0.384, 0], gt: [0.384, 0], ub: [0.384, 0], mg: [0.40, 0], ys: [0.155, 120], dg: [0, 0] };
function withNet(c, s) {
  c.kpi.brut = s.gross; c.kpi.ciro = s.net; c.chC = s.ch; c.chN = s.no; c.chF = {};
  for (const [ch] of CH) c.chF[ch] = (s.ch[ch] || 0) * FEES[ch][0] + (s.no[ch] || 0) * FEES[ch][1];
  c.kpi.fee = Object.values(c.chF).reduce((a, b) => a + b, 0);
  return c;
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
let MAP = new Map(), COST = {}; // COST: report product name -> estimated unit cost (costs.json)
// 0 ₺ rows of these groups are menu contents: their cost is already on the menu row
const MENU_PART = new Set(['Burger', 'Pizza', 'İçecek']);
function compute(items) {
  const by = new Map(), chT = {}, chC = {}, chK = {};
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
    const m = MAP.get(k); if (m && !(price === 0 && MENU_PART.has(m[2]))) chK[ch] = (chK[ch] || 0) + adet * (COST[m[1]] || 0);
    ciro += tut;
  }
  const prods = new Map(), un = [];
  let burger = 0, drink = 0, cost = 0;
  for (const [k, a] of by) {
    const m = MAP.get(k);
    if (!m) { un.push(a); continue; }
    burger += a.tot * m[3]; drink += a.tot * m[4];
    const cq = MENU_PART.has(m[2]) ? a.tot - a.menu : a.tot;
    const c = cq * (COST[m[1]] || 0); cost += c;
    const pk = m[2] + '|' + key(m[1]);
    let p = prods.get(pk);
    if (!p) prods.set(pk, p = { name: m[1], group: m[2], paid: 0, menu: 0, tot: 0, ciro: 0, cost: 0, cq: 0, ch: {}, raw: [] });
    p.paid += a.paid; p.menu += a.menu; p.tot += a.tot; p.ciro += a.ciro; p.cost += c; p.cq += cq; p.raw.push(a.name);
    for (const c in a.ch) p.ch[c] = (p.ch[c] || 0) + a.ch[c];
  }
  const groups = GROUPS.map(g => ({ name: g, paid: 0, menu: 0, tot: 0, ciro: 0, cost: 0, n: 0 }));
  const gi = Object.fromEntries(GROUPS.map((g, i) => [g, groups[i]]));
  for (const p of prods.values()) { const g = gi[p.group]; g.paid += p.paid; g.menu += p.menu; g.tot += p.tot; g.ciro += p.ciro; g.cost += p.cost; g.n++; }
  for (const p of prods.values()) p.share = gi[p.group].tot ? p.tot / gi[p.group].tot : 0;
  un.sort((a, b) => b.tot - a.tot);
  return {
    rows: items.length,
    kpi: { burger, pizza: gi['Pizza'].tot, drink, ciro, cost, un: un.reduce((s, a) => s + a.tot, 0), g: Object.fromEntries(KPI_GROUPS.map(g => [g, gi[g].tot])) },
    groups: groups.filter(g => g.n), prods: [...prods.values()], un, chT, chC, chK
  };
}

// ---------- state & loading ----------
const st = { period: 'anlik', off: 0, rid: '', branches: [] };
let data = null, prev = null, fetchedAt = null, busy = false, err = '';
function toast(t, ms = 3500) { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(toast.t); if (ms) toast.t = setTimeout(() => m.classList.remove('on'), ms); }
const cacheKey = () => `${st.period}|${st.off}|${st.rid}`;

async function load(quiet) {
  if (!auth?.token || busy) return;
  busy = true; err = ''; $('reload').classList.add('spin');
  const rg = range(st.period, st.off), ck = cacheKey();
  try {
    const [cur, old, sCur, sOld] = await Promise.all([salesItems(rg.start, rg.end, st.rid), salesItems(rg.prev[0], rg.prev[1], st.rid),
      settlement(rg.start, rg.end, st.rid), settlement(rg.prev[0], rg.prev[1], st.rid)]);
    if (ck !== cacheKey()) return;
    data = withNet(compute(cur), sCur); prev = withNet(compute(old), sOld); fetchedAt = Date.now();
    put('cache', { ck, data, prev, fetchedAt });
  } catch (e) {
    if (e instanceof AuthError) { auth.token = null; put('auth', auth); }
    err = e.message || String(e);
    if (!quiet) toast(err, 6000);
  } finally {
    busy = false; $('reload').classList.remove('spin');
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
  const rg = range(st.period, st.off), live = st.period === 'anlik';
  $('title').textContent = TITLES[id];
  document.querySelectorAll('#seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === st.period));
  const upd = fetchedAt ? `Güncellendi ${hm(new Date(fetchedAt))}` : (busy ? 'Adisyo\'dan çekiliyor…' : '');
  $('plabel').innerHTML = live
    ? `<span class="live"><i></i>Canlı</span><small>Bugün 07:00'den beri${upd ? ' · ' + esc(upd) : ''}</small>`
    : `${esc(rg.label)}<small>${esc(upd)}</small>`;
  $('pprev').style.visibility = $('pnext').style.visibility = live ? 'hidden' : '';
  $('pnext').disabled = !!rg.last;
  if (!data) {
    $('view').innerHTML = err
      ? `<div class="empty"><b>Veri alınamadı</b>${esc(err)}<br><button class="linkbtn" type="button" id="retry">Tekrar dene</button></div>`
      : `<div class="hero"><div class="skel"></div><div class="skel"></div></div><div class="skel" style="height:220px"></div>`;
    if (err) $('retry').onclick = () => load();
    return;
  }
  $('view').innerHTML = views[id]();
  if (id === 'urunler') bindProducts();
  if (id === 'ozet') $('logout').onclick = async () => { await del('auth'); await del('cache'); auth = null; data = prev = null; render(); };
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

function vLogin() {
  return `<form class="login" id="lf" autocomplete="on">
   <img class="logo" src="icons/icon-192.png" alt="" width="72" height="72">
   <h1>F5 Panel</h1>
   <p class="cap">Satışlar doğrudan Adisyo Patron'dan gelir. Bilgileriniz yalnızca bu telefonda kalır ve sadece Adisyo'ya gönderilir.</p>
   <div class="fields">
    <input name="u" autocomplete="username" required placeholder="Adisyo kullanıcı adı" aria-label="Adisyo kullanıcı adı" value="${esc(auth?.username || '')}">
    <input name="p" type="password" autocomplete="current-password" required placeholder="Şifre" aria-label="Şifre">
   </div>
   <label class="toggle">Beni hatırla<input type="checkbox" name="r" role="switch" checked></label>
   <p class="cap" style="text-align:left;margin:8px 16px 0">Açıkken oturum bittiğinde uygulama kendisi yeniden giriş yapar.</p>
   <button class="primary" type="submit">Giriş yap</button>
   <p class="cap" id="lerr" role="alert"></p></form>`;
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

const chSum = t => CH.reduce((s, [c]) => s + (t[c] || 0), 0);
function stack(t) {
  const sum = chSum(t) || 1;
  return `<div class="stack" role="img" aria-label="Kanal payları">${CH.map(([c]) => t[c] ? `<i style="flex:${t[c] / sum};background:${chColor(c)}"></i>` : '').join('')}</div>`;
}
function delta(cur, old, fmt = n0) {
  if (!old && !cur) return '<em class="dl none">–</em>';
  const d = cur - old, cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
  const arrow = d > 0 ? '▲' : d < 0 ? '▼' : '';
  const txt = old ? pct(Math.abs(d) / old) : (fmt(Math.abs(d)));
  return `<em class="dl ${cls}" title="Önceki: ${esc(fmt(old) === '–' ? '0' : fmt(old))}">${arrow} ${d ? txt : 'Aynı'}</em>`;
}
const empty = (t, s) => `<div class="empty"><b>${t}</b>${s}</div>`;
const NOSALE = empty('Bu dönemde satış yok', 'Başka bir dönem veya şube seçin.');

function vOzet() {
  const k = data.kpi, pk = prev.kpi, rg = range(st.period, st.off);
  const rows = KPI_GROUPS.map(g => [g, k.g[g], pk.g[g]]);
  rows.splice(KPI_GROUPS.indexOf('Dürüm') + 1, 0, ['İçecek', k.drink, pk.drink]);
  const tiles = rows.filter(([, a, b]) => a || b);
  const top = [...data.prods].sort((a, b) => b.tot - a.tot).slice(0, 6), max = top[0]?.tot || 1;
  const sum = chSum(data.chT) || 1;
  return `<div class="hero">
    <div class="card"><span class="lbl">Burger çıkışı</span><span class="big">${n0(k.burger)}</span>${delta(k.burger, pk.burger)}</div>
    <div class="card"><span class="lbl">Pizza çıkışı</span><span class="big">${n0(k.pizza)}</span>${delta(k.pizza, pk.pizza)}</div>
  </div>
  <div class="card ciro"><div><span class="lbl">Net ciro</span><span class="mid">${tl(k.ciro)}</span>${k.brut != null ? `<span class="lbl" style="font-size:13px">İndirim öncesi ${tl(k.brut)} · KDV dahil</span>` : ''}</div>${delta(k.ciro, pk.ciro, tl)}</div>
  ${k.cost != null ? `<div class="card ciro"><div><span class="lbl">Brüt kâr · marj ${pct(k.ciro ? (k.ciro - k.cost) / k.ciro : 0)}</span><span class="mid">${tl(k.ciro - k.cost)}</span><span class="lbl" style="font-size:13px">Tahmini maliyet ${tl(k.cost)}</span></div>${delta(k.ciro - k.cost, pk.ciro - (pk.cost || 0), tl)}</div>` : ''}
  ${k.fee != null && k.cost != null ? `<div class="card ciro"><div><span class="lbl">Ele geçen · marj ${pct(k.ciro ? (k.ciro - k.fee - k.cost) / k.ciro : 0)}</span><span class="mid">${tl(k.ciro - k.fee - k.cost)}</span><span class="lbl" style="font-size:13px">Platform kesintisi ${tl(k.fee)} (YS kurye dahil)</span></div>${delta(k.ciro - k.fee - k.cost, pk.ciro - (pk.fee || 0) - (pk.cost || 0), tl)}</div>` : ''}
  <p class="cap">Değişimler ${esc(rg.cmp)}.</p>
  ${tiles.length ? `<section class="sec"><h2>Ürün grupları</h2><ul class="list">${tiles.map(([g, a, b]) => `<li><span class="nm">${esc(g)}</span><span class="v kv">${n0(a)}${delta(a, b)}</span></li>`).join('')}</ul></section>` : ''}
  ${k.un ? `<ul class="list" style="margin-top:12px"><li><a href="#eslesmeyen" style="all:unset;display:contents;cursor:pointer"><span class="nm">Eşleşmeyen ürünler</span><span class="v" style="color:var(--acc)">${n0(k.un)} adet ›</span></a></li></ul>` : ''}
  <section class="sec"><h2>Kanallar</h2>
   ${data.rows ? `<ul class="list"><li style="display:block;min-height:0;padding:16px 16px 10px">${stack(data.chT)}</li>${CH.filter(([c]) => data.chT[c]).map(([c, n]) => `<li><span class="nm"><span class="dot" style="background:${chColor(c)}"></span>${n}</span><span class="v">${n0(data.chT[c])} <span style="color:var(--ink2);font-weight:500;font-size:14px">${pct(data.chT[c] / sum)}</span></span></li>`).join('')}</ul>` : NOSALE}
  </section>
  <section class="sec"><h2>En çok çıkanlar</h2>
   ${top.length ? `<ul class="list">${top.map(p => `<li><span class="nm">${esc(p.name)}</span><span class="v">${n0(p.tot)}</span><div class="meter"><i style="width:${p.tot / max * 100}%"></i></div></li>`).join('')}</ul>
   <p class="cap"><a href="#urunler" class="linkbtn" style="padding:4px 0">Tüm ürünler ›</a></p>` : NOSALE}
  </section>
  <p class="cap" style="margin-top:28px">Kaynak: Adisyo Patron · iş günü 07:00–07:00 · toplam çıkış menü içinde 0 TL seçilen ürünleri de sayar.</p>
  <p class="cap"><button class="linkbtn" id="logout" type="button">Adisyo oturumunu kapat</button></p>`;
}

function prodHtml(p) {
  const open = ui.open.has(p.group + '|' + p.name);
  return `<li class="prod${open ? ' open' : ''}" data-k="${esc(p.group + '|' + p.name)}">
   <button type="button" aria-expanded="${open}"><span class="nm">${esc(p.name)}</span><span class="v">${n0(p.tot)}</span>
   <span class="sub">${n0(p.paid)} ücretli · ${n0(p.menu)} menü içi · ${tl(p.ciro)}</span><span class="pay">${pct(p.share)}</span></button>
   <div class="det">${stack(p.ch)}<dl>${CH.filter(([c]) => p.ch[c]).map(([c, n]) => `<div><dt><span class="dot" style="background:${chColor(c)};width:8px;height:8px;border-radius:50%;display:inline-block"></span>${n}</dt><dd>${n0(p.ch[c])}</dd></div>`).join('')}</dl>
   ${p.cost ? `<div class="raw">Tahmini maliyet ${tl(p.cost)} (adet başı ${tl(p.cost / p.cq)})</div>` : ''}
   ${p.raw.length > 1 || p.raw[0] !== p.name ? `<div class="raw">Adisyo adları: ${p.raw.map(esc).join(' · ')}</div>` : ''}</div></li>`;
}
function plist() {
  const q = key(ui.q), s = ui.sort;
  const cmp = s === 'name' ? (a, b) => a.name.localeCompare(b.name, 'tr') : (a, b) => b[s] - a[s];
  const html = data.groups.filter(g => !ui.grp || g.name === ui.grp).map(g => {
    const ps = data.prods.filter(p => p.group === g.name && (!q || key(p.name).includes(q) || p.raw.some(r => key(r).includes(q)))).sort(cmp);
    return ps.length ? `<section class="grp"><h3><span>${esc(g.name)}</span><span>${n0(g.tot)} adet · ${tl(g.ciro)}</span></h3><ul class="list">${ps.map(prodHtml).join('')}</ul></section>` : '';
  }).join('');
  if (html) return html;
  return ui.q ? empty('Sonuç yok', `"${esc(ui.q)}" ile eşleşen ürün bulunamadı.`) : NOSALE;
}
function vUrunler() {
  const sorts = [['tot', 'Toplam'], ['paid', 'Ücretli'], ['menu', 'Menü içi'], ['ciro', 'Ciro'], ['name', 'A–Z']];
  if (ui.grp && !data.groups.some(g => g.name === ui.grp)) ui.grp = '';
  return `<div class="search"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><input type="search" id="q" placeholder="Ara" value="${esc(ui.q)}" aria-label="Ürün ara"></div>
  <div class="tools">
   <div class="chips" role="group" aria-label="Grup"><button class="chip" type="button" data-g="" aria-pressed="${!ui.grp}">Tümü</button>${data.groups.map(g => `<button class="chip" type="button" data-g="${esc(g.name)}" aria-pressed="${ui.grp === g.name}">${esc(g.name)}</button>`).join('')}</div>
   <label class="sort"><select id="sort" aria-label="Sıralama">${sorts.map(([v, n]) => `<option value="${v}"${ui.sort === v ? ' selected' : ''}>${n}</option>`).join('')}</select>${CHEV}</label>
  </div>
  <div id="plist">${plist()}</div>
  <p class="cap" style="margin-top:14px">Satıra dokunun: kanal dağılımı açılır. Sağdaki yüzde, ürünün grubundaki payıdır.</p>`;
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

function donut(t, center, sub) {
  const sum = chSum(t);
  if (!sum) return '';
  let a = -Math.PI / 2, out = '';
  const R = 84, r = 64, P = (ang, rad) => [90 + rad * Math.cos(ang), 90 + rad * Math.sin(ang)].map(v => v.toFixed(2)).join(' ');
  for (const [c] of CH) {
    const v = t[c] || 0; if (!v) continue;
    const da = v / sum * Math.PI * 2;
    if (da >= Math.PI * 2 - 1e-6) { out += `<circle cx="90" cy="90" r="${(R + r) / 2}" fill="none" stroke="${chColor(c)}" stroke-width="${R - r}"/>`; break; }
    const b = a + da, L = da > Math.PI ? 1 : 0;
    out += `<path d="M${P(a, R)} A${R} ${R} 0 ${L} 1 ${P(b, R)} L${P(b, r)} A${r} ${r} 0 ${L} 0 ${P(a, r)}Z" fill="${chColor(c)}" stroke="var(--bg2)" stroke-width="2"/>`;
    a = b;
  }
  return `<svg viewBox="0 0 180 180" role="img" aria-label="Kanal payları">${out}<text x="90" y="88" text-anchor="middle" font-size="22" font-weight="700">${esc(center)}</text><text x="90" y="108" text-anchor="middle" font-size="11" style="fill:var(--ink2)">${esc(sub)}</text></svg>`;
}
function vKanallar() {
  if (!data.rows) return NOSALE;
  const sT = chSum(data.chT) || 1, sC = chSum(data.chC) || 1;
  const rows = CH.filter(([c]) => data.chT[c] || data.chC[c] || prev.chC[c]);
  return `<div class="card donut">${donut(data.chC, nf.format(Math.round(sC / 1000)) + 'K ₺', 'ciro')}</div>
  <section class="sec"><h2>Ciro</h2><ul class="list">${rows.map(([c, n]) => `<li><span class="nm"><span class="dot" style="background:${chColor(c)}"></span>${n}</span><span class="v">${tl(data.chC[c] || 0)}</span>
   <span class="sub">${data.chN ? `<b style="color:var(--ink)">${nf.format(data.chN[c] || 0)} sipariş</b> · önceki ${nf.format(prev.chN?.[c] || 0)} ${delta(data.chN[c] || 0, prev.chN?.[c] || 0)}<br>` : ''}${pct((data.chC[c] || 0) / sC)} pay · önceki ${tl(prev.chC[c] || 0)} ${delta(data.chC[c] || 0, prev.chC[c] || 0, tl)}${data.chF ? `<br>Kesinti ${tl(data.chF[c] || 0)} · maliyet ${tl(data.chK?.[c] || 0)}<br>Ele geçen <b style="color:var(--ink)">${tl((data.chC[c] || 0) - (data.chF[c] || 0) - (data.chK?.[c] || 0))}</b>` : ''}</span></li>`).join('')}</ul></section>
  <section class="sec"><h2>Ürün adedi</h2><ul class="list">${rows.map(([c, n]) => `<li><span class="nm"><span class="dot" style="background:${chColor(c)}"></span>${n}</span><span class="v">${n0(data.chT[c])}</span>
   <span class="sub">${pct((data.chT[c] || 0) / sT)} pay</span></li>`).join('')}</ul></section>
  <p class="cap">"Getir by Uber Eats" ve "Getir Yemek" Getir'de toplanır. Paket, Gel Al ve salon satışları Diğer'dedir. Adetler menü içi 0 TL ürünleri de sayar.</p>`;
}
function vGruplar() {
  if (!data.groups.length) return NOSALE;
  const max = Math.max(...data.groups.map(g => g.tot), 1), sum = data.groups.reduce((s, g) => s + g.ciro, 0) || 1;
  const pg = Object.fromEntries(prev.groups.map(g => [g.name, g.tot]));
  return `<ul class="list">${[...data.groups].sort((a, b) => b.tot - a.tot).map(g => `<li><span class="nm">${esc(g.name)}</span><span class="v">${n0(g.tot)}</span>
   <div class="meter"><i style="width:${g.tot / max * 100}%"></i></div>
   <span class="sub" style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-top:4px"><span>${n0(g.paid)} ücretli · ${n0(g.menu)} menü içi · ${tl(g.ciro)} (${pct(g.ciro / sum)})${g.cost ? '<br>Tahmini maliyet ' + tl(g.cost) : ''}</span>${delta(g.tot, pg[g.name] || 0)}</span></li>`).join('')}</ul>
  <p class="cap">Çubuk toplam çıkış adedini gösterir; değişim ${esc(range(st.period, st.off).cmp)}.</p>`;
}
function vUn() {
  if (!data.un.length) return empty('Tüm ürünler eşleşti', 'Bu dönemdeki her ürün adı eşleştirme tablosunda var.');
  return `<p class="cap" style="margin:0 4px 12px">${data.un.length} ürün adı eşleştirme tablosunda yok (${n0(data.kpi.un)} adet). Bunlar burger ve içecek çıkışına sayılmaz; tabloya eklenmeleri için listeyi iletin.</p>
  <ul class="list">${data.un.map(a => `<li><span class="nm">${esc(a.name)}</span><span class="v">${n0(a.tot)}</span><span class="sub">${n0(a.paid)} ücretli · ${n0(a.menu)} menü içi · ${tl(a.ciro)} · ${CH.filter(([c]) => a.ch[c]).map(([c, n]) => n + ' ' + n0(a.ch[c])).join(', ')}</span></li>`).join('')}</ul>`;
}

// ---------- start ----------
(async () => {
  $('seg').innerHTML = PERIODS.map(([p, n]) => `<button type="button" data-p="${p}">${n}</button>`).join('');
  try { MAP = new Map((await fetch('mapping.json').then(r => r.json())).map(m => [key(m[0]), m])); } catch (e) { toast('Eşleştirme tablosu yüklenemedi.'); }
  try { COST = await fetch('costs.json').then(r => r.json()); } catch (e) { toast('Maliyet tablosu yüklenemedi.'); }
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
