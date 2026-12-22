// Turns raw visits into what the admin page shows: real people first, every bot in one place.
// A browser name can be faked, so "person" means "nothing about the visit looks automated".
const VIEWS = new Set(['page_view', 'guide_view']);
const CLICKS = new Set(['button_click', 'guide_click', 'share_card']);
const PROOF = new Set(['scan', 'signup', 'login', 'scan_quota_exceeded', 'share_card']); // things the page-reading bots seen so far never do
const VISIT_GAP = 30 * 60 * 1000;

function parseMeta(m) { try { return m ? JSON.parse(m) : {}; } catch { return {}; } }
function eventTime(t) {
  const s = String(t).replace(' ', 'T');
  return Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
}
const words = (slug) => {
  let s = String(slug || '');
  try { s = decodeURIComponent(s); } catch { /* a broken address is shown as it came */ }
  s = s.replace(/-/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};

// What a visitor touched, in plain words: { kind, title }.
const APP_PAGES = { '/': 'Home page', '/upgrade': 'Upgrade page', '/learn': 'Learn page', '/about': 'About page', '/account': 'Their account', '/account/billing': 'Billing page' };
function describePage(event, meta) {
  const path = (String(meta.page || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/').slice(0, 120);
  const [first, second] = path.split('/').filter(Boolean);
  if (event === 'guide_view') {
    if (!first) return { kind: 'Guide home', title: 'Guide home' };
    if (first === 'mushrooms' && second) return { kind: 'Mushroom page', title: words(second) };
    if (first === 'compare' && second) return { kind: 'Look-alike page', title: words(second) };
    if (first === 'news') return { kind: 'News', title: words(second) || 'News page' };
    if (first === 'articles' || first === 'guides') return { kind: 'Article', title: words(second) || 'Article list' };
    return { kind: 'Other guide page', title: words(second || first) };
  }
  if (first === 'learn' && second) return { kind: 'Article', title: words(second) };
  if (path === '/') return { kind: 'App home', title: 'Home page' };
  return { kind: 'Other app page', title: APP_PAGES[path] || words(second || first) };
}
function scanResult(meta) {
  const score = Number(meta.confidence);
  return { species: meta.species ? String(meta.species).slice(0, 80) : null, confidence: meta.confidence == null || !Number.isFinite(score) ? null : Math.round(score <= 1 ? score * 100 : score), uploadId: /^[\w-]{8,64}$/.test(meta.uploadId || '') ? meta.uploadId : null };
}
function describeAction(event, meta) {
  if (event === 'scan') return 'Scanned a mushroom';
  if (event === 'scan_quota_exceeded') return 'Ran out of free scans';
  if (event === 'signup') return 'Signed up';
  if (event === 'login') return 'Logged in';
  if (event === 'share_card') return 'Shared a result';
  if (event === 'guide_click') return meta.target === 'scan' ? 'Went from the guide to scan' : meta.target === 'upgrade' ? 'Went from the guide to Pro' : 'Went from the guide to the app';
  if (event === 'button_click') {
    if (meta.button === 'analyze') return 'Pressed Analyze';
    if (meta.button === 'guide_link') return 'Opened the guide from the app';
    if (meta.button === 'upgrade') return 'Pressed Upgrade';
    if (meta.button === 'view_scan') return 'Opened a past scan';
    if (meta.button === 'share_result') return 'Shared a result';
    return 'Pressed a button';
  }
  return null;
}

// Where a visit came from. The trackers send only the other site's name, never the full address.
const SOURCES = [
  ['Google search', /(^|\.)google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/], ['Bing', /(^|\.)bing\.com$/], ['DuckDuckGo', /(^|\.)duckduckgo\.com$/],
  ['Yahoo', /(^|\.)yahoo\.[a-z.]+$/], ['Other search', /(^|\.)(ecosia\.org|baidu\.com|yandex\.[a-z.]+|search\.brave\.com|startpage\.com)$/],
  ['AI assistants', /(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/],
  ['Facebook or Instagram', /(^|\.)(facebook\.com|instagram\.com|fb\.com|threads\.net)$/], ['Reddit', /(^|\.)(reddit\.com|com\.reddit\.frontpage)$/],
  ['Pinterest', /(^|\.)pinterest\.[a-z.]+$/], ['Quora', /(^|\.)quora\.com$/], ['YouTube', /(^|\.)youtube\.com$/], ['X (Twitter)', /^(t\.co|x\.com|twitter\.com)$/],
];
function sourceName(ref) {
  const host = String(ref || '').toLowerCase().replace(/^www\./, '').slice(0, 80);
  if (!host) return null;
  if (host === 'direct') return 'Typed the address or a private link';
  const ai = SOURCES.find(([n]) => n === 'AI assistants');
  if (ai[1].test(host)) return ai[0];
  const hit = SOURCES.find(([, re]) => re.test(host));
  return hit ? hit[0] : /^[a-z0-9.-]+$/.test(host) ? host : 'Another site';
}

function deviceOf(ua) {
  const s = String(ua || '');
  return /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Macintosh/.test(s) ? 'Mac' : /Linux|X11/.test(s) ? 'Linux' : 'Other device';
}

// A disguised bot looks like a normal browser. Two patterns give it away, and a scan, sign-up, login or
// share always clears it:
//  crowd:  the same exact browser from 5+ addresses in one city, almost no pages each
//  speed:  15 or more pages opened within 2 minutes
function findDisguised(visitors) {
  const crowds = new Map();
  for (const v of visitors) {
    if (v.proof) continue;
    const k = JSON.stringify([v.ua, v.country, v.city]);
    if (!crowds.has(k)) crowds.set(k, []);
    crowds.get(k).push(v);
  }
  const out = new Map();
  for (const list of crowds.values()) {
    const addresses = new Set(list.map(v => v.address)).size;
    const views = list.reduce((s, v) => s + v.events.length, 0);
    // One popular phone in one city is not a crowd: phones hide their model, so many people share a name.
    const mobile = /iPhone|iPad|Android 10; K\)/.test(list[0].ua || '');
    if (list[0].city && addresses >= (mobile ? 25 : 5) && views / addresses <= 3) for (const v of list) out.set(v, 'Same browser from many addresses');
  }
  for (const v of visitors) {
    if (v.proof || out.has(v)) continue;
    const t = v.events.filter(e => VIEWS.has(e.event)).map(e => e.t).sort((a, b) => a - b);
    if (t.some((x, i) => i >= 14 && x - t[i - 14] <= 120000)) out.set(v, 'Opened pages faster than a person can');
  }
  return out;
}

const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, n);
const bump = (map, k, n = 1) => map.set(k, (map.get(k) || 0) + n);

/**
 * rows: analytics_events, oldest or newest first, internal visits already left out, from the start of the period before this one.
 * tools: { botKind(ua) -> [kind, name] | null, isBrowser(ua), who(ip) -> address key, dayOf(ms) -> 'YYYY-MM-DD' }
 * days: list of calendar days in this period, oldest first. byMonth: count the trend per month.
 */
function buildAudience(rows, { tools, days, today, names = {}, byMonth = false }) {
  const inDays = new Set(days);
  const slot = (day) => (byMonth ? day.slice(0, 7) + '-01' : day); // the trend's step: a day, or a month for long periods
  const visitors = new Map(), bots = [];
  for (const r of rows) {
    const t = eventTime(r.created_at);
    if (!Number.isFinite(t)) continue;
    const e = { id: Number(r.id), event: r.event, t, day: tools.dayOf(t), meta: parseMeta(r.metadata) };
    const signedIn = r.user_id !== null && r.user_id !== undefined;
    const kind = signedIn ? null : tools.botKind(r.user_agent || '') || (tools.isBrowser(r.user_agent || '') ? null : ['Other bots', r.user_agent ? 'Unnamed software' : 'No name given']);
    if (kind) { bots.push({ ...e, kind: kind[0], name: kind[1], address: r.ip, country: r.country, city: r.city }); continue; }
    const address = tools.who(r.ip) || 'unknown';
    const key = address + '|' + deviceOf(r.user_agent) + '|' + String(r.user_agent || '').replace(/[\d._]+/g, '');
    if (!visitors.has(key)) visitors.set(key, { key, address, ua: r.user_agent, events: [], proof: false, userId: null, country: null, city: null, lat: null, lon: null });
    const v = visitors.get(key);
    v.events.push(e);
    if (signedIn) v.userId = Number(r.user_id);
    if (signedIn || PROOF.has(r.event)) v.proof = true;
    if (r.country && !v.country) Object.assign(v, { country: r.country, city: r.city, lat: r.lat == null ? null : Number(r.lat), lon: r.lon == null ? null : Number(r.lon) });
  }
  const disguised = findDisguised([...visitors.values()]);
  for (const [v, why] of disguised) {
    visitors.delete(v.key);
    for (const e of v.events) bots.push({ ...e, kind: 'Disguised bots', name: why, address: v.address, country: v.country, city: v.city });
  }
  // One account on two devices is one person.
  const people = new Map();
  for (const v of visitors.values()) {
    const id = v.userId ? 'u' + v.userId : v.key;
    if (!people.has(id)) people.set(id, { ...v, id, events: [...v.events] });
    else { const p = people.get(id); p.events.push(...v.events); if (!p.country) Object.assign(p, { country: v.country, city: v.city, lat: v.lat, lon: v.lon }); }
  }

  const perDay = new Map(days.map(d => [slot(d), { day: slot(d), people: 0, scanners: 0, bots: 0 }]));
  const places = new Map(), kinds = new Map(), pages = new Map(), actions = new Map(), sources = new Map(), sourceDays = new Map(), countryDays = new Map(), devices = new Map();
  const scan = { scans: 0, people: 0, signedIn: 0, anonymous: 0, list: [] };
  const nameOf = (p) => (p.userId ? names[p.userId] || 'Signed-in member' : null);
  let now = 0, before = 0, todayCount = 0, returning = 0, pageViews = 0;
  const visits = [];
  const touch = (map, k, who, extra) => { if (!map.has(k)) map.set(k, { who: new Set(), uses: 0, ...extra }); const m = map.get(k); m.who.add(who); m.uses++; };
  for (const p of people.values()) {
    p.events.sort((a, b) => a.t - b.t || a.id - b.id);
    const mine = p.events.filter(e => inDays.has(e.day));
    if (p.events.some(e => e.day < days[0])) before++;
    if (!mine.length) continue;
    now++;
    if (new Set(p.events.map(e => e.day)).size > 1) returning++;
    bump(devices, deviceOf(p.ua));
    const place = JSON.stringify([p.country || null, p.city || null]);
    if (!places.has(place)) places.set(place, { country: p.country || null, city: p.city || null, lat: p.lat, lon: p.lon, people: 0 });
    const pl = places.get(place); pl.people++; if (pl.lat === null) { pl.lat = p.lat; pl.lon = p.lon; }
    const daysHere = new Set(), scanDays = new Set();
    let scans = 0, seenToday = false;
    for (const e of mine) {
      daysHere.add(slot(e.day)); if (e.day === today) seenToday = true;
      if (VIEWS.has(e.event)) {
        const d = describePage(e.event, e.meta); pageViews++;
        touch(kinds, d.kind, p.id); touch(pages, d.kind + '|' + d.title, p.id, d);
        if (e.meta.ref) { const s = sourceName(e.meta.ref); if (s) { touch(sources, s, p.id); touch(sourceDays, slot(e.day) + '|' + s, p.id, { day: slot(e.day), name: s }); } }
      } else { const a = describeAction(e.event, e.meta); if (a) touch(actions, a, p.id); }
      if (e.event === 'scan') { scans++; scanDays.add(slot(e.day)); scan.list.push({ at: new Date(e.t).toISOString(), who: nameOf(p), country: p.country, city: p.city, ...scanResult(e.meta) }); }
    }
    for (const d of daysHere) { perDay.get(d).people++; touch(countryDays, d + '|' + (p.country || '?'), p.id, { day: d, name: p.country || '?' }); }
    if (seenToday) todayCount++;
    for (const d of scanDays) perDay.get(d).scanners++;
    if (scans) { scan.scans += scans; scan.people++; scan[p.userId ? 'signedIn' : 'anonymous']++; }
    let cur = null;
    for (const e of mine) {
      if (!cur || e.t - cur.end > VISIT_GAP) { cur = { start: e.t, end: e.t, steps: [], source: null, scans: 0 }; visits.push({ p, v: cur }); }
      cur.end = e.t;
      if (e.event === 'scan') cur.scans++;
      if (!cur.source && e.meta.ref) cur.source = sourceName(e.meta.ref);
      const d = VIEWS.has(e.event) ? describePage(e.event, e.meta) : { kind: 'Action', title: e.event === 'scan' && e.meta.species ? `Scanned ${scanResult(e.meta).species}` : describeAction(e.event, e.meta) };
      const last = cur.steps.at(-1);
      if (d.title && !(last && last.title === d.title && last.kind === d.kind)) cur.steps.push(d);
    }
  }

  const bot = { events: 0, addresses: new Set(), kinds: new Map(), places: new Map(), pages: new Map() };
  for (const b of bots) {
    if (!inDays.has(b.day)) continue;
    bot.events++; if (b.address) bot.addresses.add(b.address); perDay.get(slot(b.day)).bots++;
    if (!bot.kinds.has(b.kind)) bot.kinds.set(b.kind, { events: 0, who: new Set(), names: new Map() });
    const k = bot.kinds.get(b.kind); k.events++; if (b.address) k.who.add(b.address); bump(k.names, b.name);
    if (b.country) bump(bot.places, JSON.stringify([b.country, b.city || null]));
    if (VIEWS.has(b.event)) { const d = describePage(b.event, b.meta); bump(bot.pages, JSON.stringify(d)); }
  }
  scan.list = scan.list.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 30);
  const list = (map) => [...map.values()].map(({ who, ...x }) => ({ ...x, people: who.size })).sort((a, b) => b.people - a.people || b.uses - a.uses);
  const named = (map) => [...map.entries()].map(([name, m]) => ({ name, people: m.who.size, uses: m.uses })).sort((a, b) => b.people - a.people || b.uses - a.uses);
  return {
    today, step: byMonth ? 'month' : 'day', days: [...perDay.values()],
    people: { now, before, today: todayCount, returning, pageViews, signedIn: [...people.values()].filter(p => p.userId && p.events.some(e => inDays.has(e.day))).length },
    scan, places: [...places.values()].sort((a, b) => b.people - a.people),
    kinds: named(kinds), pages: list(pages).slice(0, 60), actions: named(actions),
    sources: named(sources), sourceDays: list(sourceDays), countryDays: list(countryDays),
    devices: top(devices, 8).map(([name, n]) => ({ name, people: n })),
    visits: visits.sort((a, b) => b.v.end - a.v.end).slice(0, 40).map(({ p, v }) => ({
      at: new Date(v.end).toISOString(), minutes: Math.round((v.end - v.start) / 60000), country: p.country, city: p.city, device: deviceOf(p.ua),
      who: nameOf(p), source: v.source, scans: v.scans, steps: v.steps.slice(0, 12), more: Math.max(0, v.steps.length - 12) })),
    bots: {
      events: bot.events, addresses: bot.addresses.size,
      kinds: [...bot.kinds.entries()].map(([kind, k]) => ({ kind, events: k.events, addresses: k.who.size, top: top(k.names, 5).map(([name, n]) => ({ name, n })) })).sort((a, b) => b.events - a.events),
      places: top(bot.places, 15).map(([k, n]) => { const [country, city] = JSON.parse(k); return { country, city, events: n }; }),
      pages: top(bot.pages, 8).map(([k, n]) => ({ ...JSON.parse(k), events: n })),
    },
  };
}

module.exports = { buildAudience, describePage, describeAction, sourceName, deviceOf };
