// Viator: a habit former.
// Habits (daily / weekly / monthly; once, a target number, or set days) and one-time tasks,
// grouped into three categories (Mind, Body, Spirit) and your own subcategories under them.
// Each category raises its monument out of the sand; the sky and land are drawn by world.js.
// Data lives on this device and syncs to your account when signed in (see sync.js).
'use strict';
const STORE = 'omt-v1';        // same key as v1 so existing data migrates in place
const UI_STORE = 'omt-ui';
const XP_CHECK = 10;           // per check-in, up to the period's target
const XP_BONUS = 25;           // finishing a weekly or monthly target
const PER_LEVEL = 100;

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pday = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const now = () => midnight(new Date());
const today = () => dstr(new Date());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const nowIso = () => new Date().toISOString();
const pad2 = n => String(n).padStart(2, '0');
// Small lines and labels are in Title Case. Only for the app's own words: names the user typed stay as typed.
const SMALL = /^(a|an|and|as|at|by|for|in|of|on|or|per|the|to)$/;
const tc = s => s.split(' · ').map(p => p.replace(/(^|[\s(-])([a-z]+)/g, (m, b, w, i) => b === ' ' && SMALL.test(w) && p[i + m.length] === ' ' ? m : b + w[0].toUpperCase() + w.slice(1))).join(' · ');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WD1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

const PALETTE = ['#9FE3EE', '#FFB45E', '#FFE7B0'];
const ROOTS = ['mind', 'body', 'spirit'];
const LIGHT = ['#9FE3EE', '#FFB45E', '#FFE7B0'];     // the light each category's buildings carry
const LATIN = { mind: ['Mind', 'Mens'], body: ['Body', 'Corpus'], spirit: ['Spirit', 'Spiritus'] };
const FULL = 33;                                     // category level at which its monument stands free; all three = full paradise
const SUB_FULL = 10;                                 // level at which a subcategory's building stands free on its own
const BASE_AT = '2026-01-01T00:00:00.000Z';
const DEFAULT_CATS = [
  { id: 'mind', name: 'Mind', color: '#7FD8FF', shape: 'ring' },
  { id: 'body', name: 'Body', color: '#FF8A3D', shape: 'pillar' },
  { id: 'spirit', name: 'Spirit', color: '#F7C873', shape: 'spire' },
];
// buildings a subcategory can have; the order matches world.js
const KINDS = [['observatory', 'Observatory'], ['ziggurat', 'Ziggurat'], ['circle', 'Stone circle'], ['library', 'Library'], ['gate', 'Gate'], ['shrine', 'Tiered shrine'], ['armillary', 'Armillary'], ['aqueduct', 'Aqueduct'], ['lantern', 'Lantern shrine']];
// how a building can look; the order matches world.js. The first stone and light are the ones it starts with.
const STONES = [['sand', 'Sandstone', '#B98663'], ['lime', 'Limestone', '#E2CDB0'], ['basalt', 'Basalt', '#5B5358'], ['terra', 'Terracotta', '#BC5736'], ['jade', 'Jade', '#5F9B7E']];
const LAMPS = [['own', 'Its Own', ''], ['ember', 'Ember', '#FF9A4A'], ['gold', 'Gold', '#FFE7B0'], ['ice', 'Ice', '#9FE3EE'], ['rose', 'Rose', '#FF7F9E'], ['violet', 'Violet', '#B08CFF'], ['emerald', 'Emerald', '#66E39A'], ['moon', 'Moonlight', '#E6ECFF']];
const pick = (list, k) => Math.max(0, list.findIndex(x => x[0] === k));
const stoneOf = c => pick(STONES, c.stone), lampOf = c => pick(LAMPS, c.light);
const OLD_SHAPES = { ring: 'armillary', pillar: 'gate', spire: 'shrine', block: 'ziggurat', arch: 'aqueduct', obelisk: 'lantern' };
const kindOf = c => { const k = OLD_SHAPES[c.shape] || c.shape, i = KINDS.findIndex(x => x[0] === k); return i < 0 ? 1 : i; };

// ---- saved data (v2) ----
// cats:   [{id, name, color, shape, parents:[rootId, rootId?], at, del}]  (mind, body and spirit have no parents)
// habits: [{id, kind:'habit'|'task', name, cat, at, ts, del,
//           habit: period:'day'|'week'|'month', mode:'once'|'count'|'days', target, days:[], start, pauses:[{from,to}]
//           task:  done, doneDay, legacy}]
// checks: {habitId: {"2026-12-20": {n, at}}}
// legacy: {"2026-12-16": 3}  tasks finished per day before habits existed (still counts toward total XP)
// goals:  [{id, name, cat, type:'count'|'steps'|'streak', target, unit, deadline, links:[habitIds],
//           manual:{day:n}, steps:[{id,name,due,done,doneDay}], start, doneAt, at, del,
//           build: a KINDS key if you chose its building (otherwise it's a surprise), notes:{camp:{t,day}}}]
// novas:  [{id, day, made, gift, base:{catId: xp}, ruins:[goalIds], at, del}]  one for each Aurora Nova; the land grows from the XP earned since the last
function migrate(o) {
  o = o || {};
  if (o.v === 2) {
    const cats = (o.cats && o.cats.length) ? o.cats : DEFAULT_CATS.map(c => ({ ...c, at: BASE_AT }));
    return { v: 2, cats, habits: o.habits || [], checks: o.checks || {}, legacy: o.legacy || {}, goals: o.goals || [], novas: o.novas || [] };
  }
  const habits = (o.tasks || []).map(t => ({
    id: t.id, kind: 'task', name: t.t, cat: 'mind', done: !!t.done, doneDay: t.day || null, legacy: true,
    ts: t.ts || Date.now(), at: t.at || nowIso(), del: !!t.del,
  }));
  return { v: 2, cats: DEFAULT_CATS.map(c => ({ ...c, at: BASE_AT })), habits, checks: {}, legacy: { ...(o.log || {}) }, goals: [], novas: [] };
}
function load() { try { return migrate(JSON.parse(localStorage.getItem(STORE))); } catch (e) { return migrate(null); } }
let db = load();
function saveLocal() { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {} }
let hazeMemo = null, firstsMemo = {};
function save() { hazeMemo = null; firstsMemo = {}; saveLocal(); if (window.Sync) Sync.changed(); }

let ui = { view: 'home', scale: 'day', prog: 'skyline', plan: 'habits', latin: true, motion: 'auto', build: 'surprise', remind: false, remindAt: 19 * 60 };
try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_STORE) || '{}') }; } catch (e) {}
// older saved views map onto the new menu: Habits, Goals and Categories now live under Plan
if (['habits', 'goals', 'cats'].includes(ui.view)) { ui.plan = ui.view; ui.view = 'plan'; }
ui.view = 'home';                                   // the app always opens on the sky
const saveUi = () => { try { localStorage.setItem(UI_STORE, JSON.stringify(ui)); } catch (e) {} };

const isRoot = c => ROOTS.includes(c.id);
function rootsOf(id) {                               // which of the three a category feeds, as indexes
  const i = ROOTS.indexOf(id); if (i >= 0) return [i];
  const c = db.cats.find(x => x.id === id);
  return ((c && c.parents) || []).map(p => ROOTS.indexOf(p)).filter(x => x >= 0).slice(0, 2);
}
function shown(c) {                                  // a category as it appears on screen
  const rs = rootsOf(c.id), l = LATIN[c.id];
  return { ...c, name: l && c.name === l[0] && ui.latin ? l[1] : c.name, color: rs.length ? LIGHT[rs[0]] : '#C38D69' };
}
const liveCats = () => db.cats.filter(c => !c.del).map(shown);
const cat = id => { const c = db.cats.find(x => x.id === id); return c ? shown(c) : { id, name: 'Other', color: '#C38D69', shape: 'block' }; };
const rootCats = () => ROOTS.map(cat);
const subCats = () => liveCats().filter(c => !isRoot(c));
const liveHabits = () => db.habits.filter(h => !h.del && h.kind === 'habit');
const liveTasks = () => db.habits.filter(h => !h.del && h.kind === 'task');
const liveGoals = () => (db.goals || []).filter(g => !g.del);
const habitById = id => db.habits.find(h => h.id === id && !h.del);
const goalsFor = h => liveGoals().filter(g => (g.links || []).includes(h.id));

// ---- periods ----
const weekStart = d => { const x = midnight(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
function range(p, d) {
  if (p === 'day') return [midnight(d), midnight(d)];
  if (p === 'week') { const s = weekStart(d); return [s, addDays(s, 6)]; }
  return [new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 0)];
}
const prev = (p, d) => p === 'day' ? addDays(d, -1) : p === 'week' ? addDays(weekStart(d), -7) : new Date(d.getFullYear(), d.getMonth() - 1, 1);
const next = (p, d) => p === 'day' ? addDays(d, 1) : p === 'week' ? addDays(weekStart(d), 7) : new Date(d.getFullYear(), d.getMonth() + 1, 1);
const pkey = (p, d) => p === 'day' ? dstr(d) : p === 'week' ? dstr(weekStart(d)) : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
function eachDay(s, e) { const out = []; for (let d = new Date(s); d <= e; d = addDays(d, 1)) out.push(d); return out; }

// ---- habit maths ----
const units = (h, day) => (db.checks[h.id] && db.checks[h.id][day] && db.checks[h.id][day].n) | 0;
function scheduled(h, d) {
  if (h.mode !== 'days') return true;
  if (h.period === 'week') return (h.days || []).includes((d.getDay() + 6) % 7);
  if (h.period === 'month') return (h.days || []).includes(d.getDate());
  return true;
}
function target(h, d) {
  if (h.mode === 'once') return 1;
  if (h.mode === 'count') return Math.max(1, h.target | 0);
  const [s, e] = range(h.period, d);
  return eachDay(s, e).filter(x => scheduled(h, x)).length || 1;
}
const dayCap = h => (h.period === 'day' && h.mode === 'count') ? Math.max(1, h.target | 0) : 1;
function count(h, d) {
  const [s, e] = range(h.period, d);
  let c = 0;
  for (const x of eachDay(s, e)) { const u = units(h, dstr(x)); c += h.mode === 'days' ? (scheduled(h, x) && u > 0 ? 1 : 0) : u; }
  return c;
}
const met = (h, d) => count(h, d) >= target(h, d);
function paused(h, d) {
  const [s, e] = range(h.period, d);
  return (h.pauses || []).some(p => dstr(s) >= p.from && (!p.to || dstr(e) <= p.to));
}
const isPaused = h => (h.pauses || []).some(p => !p.to);
const started = (h, d) => dstr(range(h.period, d)[1]) >= (h.start || '0000');

function streak(h) {
  let d = now(), s = 0;
  if (met(h, d)) s++;
  d = prev(h.period, d);
  for (let i = 0; i < 2000 && started(h, d); i++) {
    if (paused(h, d)) { d = prev(h.period, d); continue; }
    if (!met(h, d)) break;
    s++; d = prev(h.period, d);
  }
  return s;
}
function best(h) {
  let b = 0, run = 0, d = range(h.period, pday(h.start || today()))[0];
  const end = now();
  for (let i = 0; i < 5000 && d <= end; i++) {
    if (paused(h, d)) { d = next(h.period, d); continue; }
    if (met(h, d)) { run++; b = Math.max(b, run); } else if (range(h.period, d)[1] < end) run = 0;
    d = next(h.period, d);
  }
  return Math.max(b, streak(h));
}
function habitXp(h) {
  const per = {};
  for (const [day, c] of Object.entries(db.checks[h.id] || {})) {
    if (!(c.n > 0)) continue;
    const d = pday(day), k = pkey(h.period, d);
    if (!per[k]) per[k] = { d, u: 0 };
    per[k].u += h.mode === 'days' ? (scheduled(h, d) ? 1 : 0) : c.n;
  }
  let xp = 0;
  for (const { d, u } of Object.values(per)) {
    const t = target(h, d);
    xp += Math.min(u, t) * XP_CHECK;
    if (h.period !== 'day' && h.mode !== 'once' && u >= t) xp += XP_BONUS;
  }
  return xp;
}
const totalChecks = h => Object.values(db.checks[h.id] || {}).reduce((a, c) => a + (c.n | 0), 0);
const unitWord = h => h.period === 'day' ? 'day' : h.period;

const describe = h => tc(describeRaw(h));
function describeRaw(h) {
  if (h.kind === 'task') return h.done ? (h.doneDay === today() ? 'One-time · done today' : 'One-time · done') : 'One-time';
  const t = h.target | 0;
  if (h.period === 'day') return h.mode === 'count' ? `${t} times a day` : 'Every day';
  if (h.mode === 'once') return h.period === 'week' ? 'Once a week' : 'Once a month';
  if (h.mode === 'count') return `${t} times a ${h.period}`;
  if (h.period === 'week') return (h.days || []).slice().sort((a, b) => a - b).map(i => WD[i]).join(' · ') || 'No days set';
  return 'On the ' + ((h.days || []).slice().sort((a, b) => a - b).map(ord).join(', ') || '…');
}

// ---- goals ----
const GOAL_XP = 50;            // reaching a goal
function goalProgress(g) {
  if (g.type === 'steps') { const st = g.steps || []; return { cur: st.filter(x => x.done).length, tgt: Math.max(1, st.length) }; }
  if (g.type === 'streak') { const h = habitById((g.links || [])[0]); return { cur: h ? streak(h) : 0, tgt: Math.max(1, g.target | 0) }; }
  let n = 0;
  for (const hid of g.links || []) for (const [d, c] of Object.entries(db.checks[hid] || {})) if (d >= (g.start || '')) n += c.n | 0;
  for (const v of Object.values(g.manual || {})) n += v | 0;
  return { cur: n, tgt: Math.max(1, g.target | 0) };
}
const reached = g => !!g.doneAt;
function daysLeft(g) { return g.deadline ? Math.round((pday(g.deadline) - now()) / 864e5) : null; }
function timeLeft(g) {
  const d = daysLeft(g);
  if (d === null) return 'No deadline';
  if (d < 0) return `${plural(-d, 'day')} past the deadline`;
  if (d === 0) return 'Due today';
  if (d < 21) return `${plural(d, 'day')} to go`;
  return `${plural(Math.round(d / 7), 'week')} to go`;
}
// how far ahead (+) or behind (−) of an even pace from start to deadline
function pace(g) {
  if (!g.deadline || reached(g)) return null;
  const { cur, tgt } = goalProgress(g);
  if (g.type === 'steps') {
    const late = (g.steps || []).filter(x => !x.done && x.due && x.due < today()).length;
    return late ? { txt: `${plural(late, 'step')} overdue`, bad: true } : { txt: 'on schedule', bad: false };
  }
  if (g.type !== 'count') return null;
  const s = pday(g.start || today()), e = pday(g.deadline), span = Math.max(1, (e - s) / 864e5);
  const frac = Math.min(1, Math.max(0, (now() - s) / 864e5 / span));
  const diff = Math.round(cur - tgt * frac);
  if (diff > 0) return { txt: `${diff} ahead of pace`, bad: false };
  if (diff < 0) return { txt: `${-diff} behind pace`, bad: true };
  return { txt: 'on pace', bad: false };
}
// how well the linked habits have been kept over the last 4 weeks
function momentum(g) {
  const hs = (g.links || []).map(habitById).filter(Boolean);
  if (!hs.length) return null;
  let ok = 0, tot = 0;
  const from = addDays(now(), -27);
  for (const h of hs) {
    for (let d = range(h.period, from)[0]; d <= now(); d = next(h.period, d)) {
      if (!started(h, d) || paused(h, d)) continue;
      const cur = range(h.period, d)[1] >= now();
      if (cur && !met(h, d)) continue;            // the period still running doesn't count against you
      tot++; if (met(h, d)) ok++;
    }
  }
  return tot ? Math.round(ok / tot * 100) : null;
}
function goalXp(g) { return (g.steps || []).filter(x => x.done).length * XP_CHECK + (reached(g) ? GOAL_XP : 0); }
// mark goals that have just been reached; returns their names
function checkGoals() {
  const out = [];
  for (const g of liveGoals()) {
    const { cur, tgt } = goalProgress(g);
    if (reached(g)) { if (g.doneAt === today() && cur < tgt) { g.doneAt = null; g.at = nowIso(); } continue; }  // undone the same day
    if (cur >= tgt) { g.doneAt = today(); g.at = nowIso(); out.push(g); }
  }
  return out;
}

// ---- totals, levels ----
function catXp(id) {
  let xp = 0;
  for (const h of db.habits) {
    if (h.cat !== id) continue;
    if (h.kind === 'habit') xp += habitXp(h);
    else if (h.done && !h.legacy && !h.del) xp += XP_CHECK;
  }
  for (const g of liveGoals()) if (g.cat === id) xp += goalXp(g);
  return xp;
}
const legacyXp = () => Object.values(db.legacy).reduce((a, n) => a + (n | 0), 0) * XP_CHECK;
function totals() {
  const hz = haze(), lc = liveCats();
  const base = (lastNova() || {}).base || {};
  // life: everything ever earned. xp: earned since the last Aurora Nova, which is what raises the land
  const cats = lc.map(c => { const life = Math.max(0, catXp(c.id) - (hz.bankCat[c.id] | 0)), xp = Math.max(0, life - (base[c.id] | 0)); return { ...c, life, xp, lvl: Math.floor(xp / PER_LEVEL) + 1 }; });
  const orphan = db.habits.filter(h => !lc.some(c => c.id === h.cat)).reduce((a, h) => a + (h.kind === 'habit' ? habitXp(h) : (h.done && !h.legacy && !h.del ? XP_CHECK : 0)), 0);
  const orphanGoals = liveGoals().filter(g => !lc.some(c => c.id === g.cat)).reduce((a, g) => a + goalXp(g), 0);
  const pts = cats.reduce((a, c) => a + c.life, 0) + legacyXp() + orphan + orphanGoals;
  // a subcategory's XP counts toward its parent, split evenly if it has two
  const roots = ROOTS.map((id, i) => {
    let xp = 0;
    for (const c of cats) { const rs = rootsOf(c.id); if (rs.includes(i)) xp += c.xp / rs.length; }
    xp = Math.round(xp);
    return { ...cat(id), xp, lvl: Math.floor(xp / PER_LEVEL) + 1 };
  });
  return { pts, lvl: Math.floor(pts / PER_LEVEL) + 1, cats, roots };
}
// ---- Aurora Nova: the land begins again, and one part of the world is better for good ----
// The gifts come in a fixed order, five to a round and then around again: a moon, a robe, a moon, a robe, and the aurora on the fifth.
// Only a robe's color is chosen. A robe's number is the one robe.js draws.
const ORDER = ['moons', 'robe', 'moons', 'robe', 'aurora'];
const giftAt = n => ORDER[(n - 1) % ORDER.length];                 // n: the first dawn is 1
const upTo = (n, k) => { let c = 0; for (let i = 1; i <= n; i++) if (giftAt(i) === k) c++; return c; };
const ROBES = [['robe:1', 'Ivory'], ['robe:2', 'Midnight'], ['robe:3', 'Crimson']];
const NTH = ['Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];
function giftName(n, gift) {
  const r = ROBES.find(x => x[0] === gift), c = upTo(n, giftAt(n)); if (r) return `${r[1]} Robe`;
  return giftAt(n) === 'moons' ? (NTH[c - 1] ? `A ${NTH[c - 1]} Moon` : 'Another Moon') : giftAt(n) === 'aurora' ? (c > 1 ? 'A Brighter Aurora' : 'The Aurora') : 'A New Robe';
}
const giftLine = n => ({ moons: upTo(n, 'moons') > 1 ? 'One more small moon joins the great one.' : 'A small moon circles the great one.', robe: 'Finer cloth with a sewn edge. You pick the color.', aurora: 'Curtains of green and violet light move across the sky.' })[giftAt(n)];
const GIFT_ART = { aurora: '<path d="M3 30C9 12 13 26 20 12S32 22 45 5v9C33 30 28 20 22 24S10 28 3 36z"/>', moons: '<circle cx="21" cy="21" r="12"/><circle class="lt" cx="39" cy="10" r="4.5"/>', robe: '<path d="M24 3c-4 0-6 4-6 8-3 2-4 6-5 11-1 6-3 10-5 14h30c-1-5-2-9-3-14s-2-9-5-11c0-4-2-8-6-8z"/>' };
const giftArt = i => `<svg class="bicon" viewBox="0 0 48 38" style="--c:#FFE7B0;color:#E8A86A" aria-hidden="true">${GIFT_ART[giftAt(i)]}</svg>`;
// the robe being worn: the newest one
const robeOf = k => String(k).startsWith('robe:') ? +k.slice(5) : 0;
const ofSky = k => !robeOf(k);
const robeOn = extra => [...novas().map(n => n.gift), ...(extra ? [extra] : [])].map(robeOf).filter(Boolean).pop() || 0;
// a small portrait of each robe, drawn by the same code that draws it on the road
const portraits = {};
function portrait(k) {
  if (k in portraits) return portraits[k];
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 232; c.height = 232; x.scale(2, 2);
  const g = x.createLinearGradient(0, 0, 0, 116); g.addColorStop(0, '#8A3A1A'); g.addColorStop(0.55, '#E8924A'); g.addColorStop(0.57, '#B9632E'); g.addColorStop(1, '#7A3414'); x.fillStyle = g; x.fillRect(0, 0, 116, 116);
  const h = 300, un = 1.15 * h / 14, foot = 104, l = Math.hypot(.24, .11, .6);
  const ok = Robe.draw(x, { W: 116, H: h, K: 2, hz: (foot - 5.2 * un) / h, at: [0.15, 0, 14], sun: [.24 / l, .11 / l, .6 / l], day: .8, life: .2, t: 1.2, step: 1, walk: 0, sit: 0, robe: robeOf(k) });
  return portraits[k] = ok ? c.toDataURL('image/jpeg', 0.9) : '';
}
const novas = () => (db.novas || []).filter(n => !n.del).sort((a, b) => a.made < b.made ? -1 : 1);
const lastNova = () => novas().slice(-1)[0] || null;
const roman = n => { let o = ''; for (const [v, r] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (n >= v) { o += r; n -= v; } return o; };
let peek = null;                                      // { n, gift }: a dawn being previewed; nothing is saved
const nextOf = k => { let i = novas().length + 1; while (giftAt(i) !== k) i++; return i; };
// the robe shown for a dawn that hasn't come: the next color not yet worn
function nextRobe(i) { const mine = novas().map(x => x.gift), left = ROBES.filter(x => !mine.includes(x[0])), l = left.length ? left : ROBES; return l[Math.max(0, upTo(i, 'robe') - upTo(novas().length, 'robe') - 1) % l.length][0]; }
// everything there is to preview, in order: the rest of this round, with every robe at the first one that brings a robe
function previews() {
  const a = novas().length + 1, end = a - (a - 1) % ORDER.length + ORDER.length - 1, out = []; let robes = false;
  for (let i = a; i <= end; i++) if (giftAt(i) !== 'robe') out.push({ n: i, gift: giftAt(i) }); else if (!robes) { robes = true; for (const x of ROBES) out.push({ n: i, gift: x[0] }); }
  return out;
}
function novaSheet(s) {
  const t = totals(), ready = novaPart(t) >= 1, n = novas().length + 1, pick = ready && giftAt(n) === 'robe', first = n - (n - 1) % ORDER.length;
  const mine = novas().map(x => x.gift); if (pick && !s.gift) s.gift = (ROBES.find(x => !mine.includes(x[0])) || ROBES[0])[0];
  const row = i => { const got = i < n, now = i === n, in3 = `${giftArt(i)}<span class="t"><small>${novaName()} ${roman(i)}</small><b>${giftName(i, got ? mine[i - 1] : '')}</b><small>${got ? 'Yours for good.' : giftLine(i)}</small></span>`;
    return got ? `<div class="gift got">${in3}</div>` : `<button type="button" class="gift${now ? ' on' : ''}" data-a="peek" data-n="${i}" data-id="${giftAt(i) === 'robe' ? (now && s.gift) || nextRobe(i) : giftAt(i)}">${in3}<span class="tag">Preview</span></button>`; };
  const tiles = `<div class="tiles">${ROBES.map(([k, l]) => `<button type="button" class="tile${pick && s.gift === k ? ' on' : ''}" data-a="${pick ? 'giftpick' : 'peek'}" data-n="${nextOf('robe')}" data-id="${k}" ${pick ? `aria-pressed="${s.gift === k}"` : ''} aria-label="${pick ? '' : 'Preview: '}${l} Robe">${portrait(k) ? `<img src="${portrait(k)}" alt="">` : ''}<span>${l}${mine.includes(k) ? ' ✓' : ''}</span></button>`).join('')}</div>`;
  $('sheetInner').innerHTML = `<div class="sheethead"><div><div class="lab">${ready ? 'THE NEW DAWN IS HERE' : `${Math.floor(novaPart(t) * 100)}% OF THE WAY`}</div><h2 id="sheetTitle">${novaName()}${n > 1 ? ' ' + roman(n) : ''}</h2></div><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <p class="novatext">The sand takes the land back, in new colors and new shapes. Your monuments sink, ready to rise again, and the city becomes ruins on the horizon. In return, each dawn brings a gift that is yours for good.</p>
    <p class="novatext"><b>You keep everything you've earned:</b> your level, habits, streaks, goals, stars and chronicle.</p>
    ${pick ? `<p class="lab">CHOOSE YOUR ROBE</p>${tiles}` : ''}<p class="lab">THE GIFTS AHEAD</p><div class="gifts">${ORDER.map((_, i) => row(first + i)).join('')}</div>
    ${pick ? '' : `<p class="lab">THE ROBES</p>${tiles}`}
    ${ready ? '<div class="btns end"><button type="button" class="btn solid" data-a="nova">Let It Begin</button></div>' : '<p class="empty-line">A preview changes nothing and saves nothing.</p>'}`;
}
// sky gifts are shown on the sky; a robe is shown up close, on the Long Walk
let peeking = false;
function startPeek(k, n) {
  peek = { n, gift: k }; peeking = true; closeSheet();
  if (ofSky(k)) { if (ui.view === 'home') render(); else goHome(); }
  else { ui.journey = 'life'; if (ui.view === 'progress' && ui.prog === 'journey') render(); else go('progress', 'prog', 'journey'); }
  peeking = false;
  if (!ofSky(k)) $('trail').scrollIntoView({ block: 'nearest' });
}
function nextPeek() { const l = previews(), i = l.findIndex(x => x.gift === peek.gift && (robeOf(x.gift) || x.n === peek.n)), x = l[(i + 1) % l.length]; startPeek(x.gift, x.n); }
function endPeek() { if (!peek) return; peek = null; render(); }
const peekShown = () => peek && (ofSky(peek.gift) ? ui.view === 'home' : ui.view === 'progress' && ui.prog === 'journey');
function peekBar() {
  const on = peekShown(), el = $('peek'); el.hidden = !on; if (!on) { el.dataset.k = ''; return; }
  const k = peek.n + peek.gift; if (el.dataset.k === k) return; el.dataset.k = k;
  el.innerHTML = `<span><small>PREVIEW</small><b>${giftName(peek.n, peek.gift)}</b></span><button class="btn" data-a="peeknext">Next Gift</button><button class="btn solid" data-a="peekend">End Preview</button>`;
}
// the ceremony: light fills the screen, the land changes behind it, and the light lifts
function beginNova(robe) {
  const t = totals(), k = giftAt(novas().length + 1), gift = k === 'robe' ? robe : k; if (novaPart(t) < 1 || (k === 'robe' && !robeOf(gift))) return;
  const old = new Set(novas().flatMap(n => n.ruins || [])), n = { id: uid(), day: today(), made: nowIso(), at: nowIso(), gift, base: Object.fromEntries(t.cats.map(c => [c.id, c.life])), ruins: liveGoals().filter(g => reached(g) && !old.has(g.id)).map(g => g.id) };
  const d = $('dawn'), num = novas().length + 1, calm = isStill();
  d.innerHTML = `<div><b>${novaName()}${num > 1 ? ' ' + roman(num) : ''}</b><span>${giftName(num, gift)}</span></div>`;
  d.hidden = false; closeSheet(); void d.offsetWidth; d.classList.add('on');
  setTimeout(() => {
    db.novas = [...(db.novas || []), n]; save(); peek = null; if (ui.view === 'home') render(); else goHome();
    const t0 = Date.now(), wait = () => { if ((!World.settled() || Date.now() - t0 < 2600) && Date.now() - t0 < 12000) { setTimeout(wait, 200); return; }
      d.classList.remove('on'); setTimeout(() => { d.hidden = true; }, calm ? 0 : 2400);
      toast('A new world begins.', () => { n.del = true; n.at = nowIso(); save(); render(); }); };
    wait();
  }, calm ? 50 : 1700);
}
// ---- haze ----
// Two missed days in a row (habits were due, nothing got done) bring the haze in. Each missed day adds
// 2 check-ins to clear it, up to 12. XP earned in the haze is held back and lands when it clears.
function haze() {
  if (hazeMemo && hazeMemo.day === today()) return hazeMemo;
  const out = { day: today(), left: 0, need: 0, amount: 0, bank: 0, bankCat: {}, cleared: [] };
  let run = 0, from = null;
  for (let d = pday(firstDay()); d <= now(); d = addDays(d, 1)) {
    const k = dstr(d), n = doneOn(k);
    if (n) {
      run = 0;
      if (out.left) { out.left = Math.max(0, out.left - n); if (!out.left) { out.need = 0; from = null; out.cleared.push(k); } }
    } else if (k !== today() && dayScore(k) === 0) {
      run++;
      if (run >= 2) { out.left = Math.min(12, out.left + (run === 2 ? 4 : 2)); out.need = Math.max(out.need, out.left); from = from || k; }
    }
  }
  if (out.left) {
    out.amount = Math.min(1, 0.45 + out.need * 0.046) * out.left / out.need;
    for (const h of db.habits) {
      let xp = 0;
      if (h.kind === 'habit') { for (const [k, c] of Object.entries(db.checks[h.id] || {})) if (k > from && c.n > 0) xp += Math.min(c.n, dayCap(h)) * XP_CHECK; }
      else if (h.done && !h.legacy && !h.del && h.doneDay > from) xp += XP_CHECK;
      if (xp) { out.bankCat[h.cat] = (out.bankCat[h.cat] | 0) + xp; out.bank += xp; }
    }
  }
  return (hazeMemo = out);
}
// things finished on a day: habit check-ins, tasks, and old-version tasks
function doneOn(day) {
  let n = db.legacy[day] | 0;
  for (const h of db.habits) {
    if (h.kind === 'habit') n += units(h, day) > 0 ? 1 : 0;
    else if (h.done && !h.legacy && h.doneDay === day && !h.del) n++;
  }
  return n;
}
function dayStreak() {
  let s = 0, d = now();
  if (!doneOn(dstr(d))) d = addDays(d, -1);
  while (doneOn(dstr(d)) > 0 && s < 5000) { s++; d = addDays(d, -1); }
  return s;
}

// ---- the Long Walk: your whole story, on the road to the next Aurora Nova; each level is a place you pass ----
const LANDMARKS = ['The Threshold', 'First Light', 'The Dunes', 'Stone Circle', 'The Gate', 'Long Shadow', 'The Ridge', 'Quiet Valley', 'The Tower', 'Ember Fields', 'The Arch', 'Glass Sea', 'High Mesa', 'The Obelisk', 'Far Signal'];
const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
const landmark = lvl => { const lap = Math.floor((lvl - 1) / LANDMARKS.length); return LANDMARKS[(lvl - 1) % LANDMARKS.length] + (lap < ROMAN.length ? ROMAN[lap] : ` ${lap + 1}`); };
function firstDay() {
  const ds = [...Object.keys(db.legacy), ...db.habits.map(h => h.start || (h.doneDay || '')).filter(Boolean)];
  for (const c of Object.values(db.checks)) for (const [d, v] of Object.entries(c)) if (v.n > 0) ds.push(d);
  for (const g of liveGoals()) if (g.start) ds.push(g.start);
  return ds.length ? ds.sort()[0] : today();
}
const walkDay = () => Math.round((now() - pday(firstDay())) / 864e5) + 1;
// Clarity: how much of each day's due habits got done, averaged over the last 14 days
function dayScore(day) {
  const d = pday(day);
  let due = 0, done = 0;
  for (const h of db.habits) {
    if (h.kind !== 'habit' || h.del || paused(h, d) || dstr(d) < (h.start || '')) continue;
    if (h.period === 'day') { due++; done += Math.min(1, units(h, day) / dayCap(h)); }
    else if (h.mode === 'days' && scheduled(h, d)) { due++; done += units(h, day) > 0 ? 1 : 0; }
  }
  return due ? done / due : null;
}
function clarity() {
  const days = [];
  for (let i = 13; i >= 0; i--) { const k = dstr(addDays(now(), -i)); days.push({ k, v: dayScore(k) }); }
  // today only counts once something is done, so the morning doesn't look like a miss
  if (days[13].v === 0) days[13].v = null;
  const vals = days.map(x => x.v).filter(v => v !== null);
  return { days, pct: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 100) : null };
}
// ---- journeys: every goal is an expedition to the building that joins your city when you arrive (drawn by trail.js) ----
// Each goal has a building from the start. You can choose it (Settings); otherwise it stays hidden until you arrive.
const goalKind = g => { const i = KINDS.findIndex(k => k[0] === g.build); if (i >= 0) return i; let n = 7; for (const c of g.id) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n % KINDS.length; };
const hidden = g => !reached(g) && !KINDS.some(k => k[0] === g.build);
const goalBuilding = g => tc(KINDS[goalKind(g)][1].toLowerCase());
const reachedMsg = gs => `Goal reached: ${gs.map(g => g.name).join(', ')} · +${GOAL_XP} XP. ${gs.length > 1 ? 'New buildings join' : `The ${KINDS[goalKind(gs[0])][1].toLowerCase()} joins`} your city.`;
const shortDay = d => pday(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
const STREAK_MARKS = [7, 30, 50, 100, 200, 365];
const MARK_NAMES = { 7: 'Foundation', 30: 'Pillar', 50: 'Spire', 100: 'Monument', 200: 'Citadel', 365: 'Colossus' };
const markName = n => MARK_NAMES[n] || `Colossus ${roman(n / 365)}`;
const ordinal = n => ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n] || ord(n);
// every milestone a habit has ever reached. Breaking a streak never takes one away.
function firsts(h) { const k = today(); if (firstsMemo.day !== k) firstsMemo = { day: k }; return firstsMemo[h.id] || (firstsMemo[h.id] = streakFirsts(h, STREAK_MARKS)); }
let mileT = null;
function celebrate(h, had, x, y) {                    // returns true if this check-in reached a new milestone
  const now = firsts(h); if (now.length <= had) return false;
  const m = now[now.length - 1], c = cat(h.cat), el = $('mile'), sky = World.milestone(x, y, rootsOf(h.cat)[0] || 0);
  el.innerHTML = `<b>${m.n}</b><span>${esc(unitWord(h).toUpperCase())}S IN A ROW</span><h2>${markName(m.n)}</h2><p>${esc(h.name)}<br>Its star gains ${now.length === 1 ? 'its first' : `a ${ordinal(now.length)}`} companion, for good.</p>`;
  el.style.setProperty('--c', c.color); clearTimeout(mileT);
  mileT = setTimeout(() => { el.hidden = false; void el.offsetWidth; el.classList.add('on'); mileT = setTimeout(hideMile, 5200); }, sky ? 1250 : 0);
  return true;
}
function hideMile() { clearTimeout(mileT); const el = $('mile'); el.classList.remove('on'); mileT = setTimeout(() => { el.hidden = true; }, isStill() ? 0 : 700); }
// the day a count goal passed n
function countDay(g, n) {
  const per = {};
  for (const hid of g.links || []) for (const [d, c] of Object.entries(db.checks[hid] || {})) if (d >= (g.start || '')) per[d] = (per[d] | 0) + (c.n | 0);
  for (const [d, v] of Object.entries(g.manual || {})) per[d] = (per[d] | 0) + (v | 0);
  let a = 0;
  for (const d of Object.keys(per).sort()) { a += per[d]; if (a >= n) return d; }
  return null;
}
// the first time a habit's streak got to each milestone: [{n, day}]
function streakFirsts(h, marks) {
  const out = [], end = now();
  let run = 0, d = range(h.period, pday(h.start || today()))[0];
  for (let i = 0; i < 5000 && d <= end; i++, d = next(h.period, d)) {
    if (paused(h, d)) continue;
    if (met(h, d)) { run++; if ((marks.includes(run) || run % 365 === 0) && !out.some(x => x.n === run)) { const e = range(h.period, d)[1]; out.push({ n: run, day: dstr(e < end ? e : end) }); } }
    else if (range(h.period, d)[1] < end) run = 0;
  }
  return out;
}
// the camps on the way: steps, streak milestones, or the quarter marks. The last step is the destination itself.
function goalCamps(g) {
  const { cur, tgt } = goalProgress(g), all = reached(g), note = k => (g.notes || {})[k];
  if (g.type === 'steps') return (g.steps || []).slice(0, -1).map((st, i, a) => ({ key: st.id, f: (i + 1) / (a.length + 1), done: st.done, day: st.doneDay, name: st.name, note: note(st.id) }));
  if (g.type === 'streak') return STREAK_MARKS.filter(n => n < tgt).map(n => ({ key: 'n' + n, f: n / tgt, done: all || cur >= n, name: `${n} in a Row`, note: note('n' + n) }));
  const seen = {};
  return [25, 50, 75].map(q => { const n = Math.max(1, Math.round(tgt * q / 100)); return { key: 'q' + q, n, f: n / tgt }; }).filter(m => m.n < tgt && !seen[m.n] && (seen[m.n] = 1))
    .map(m => ({ ...m, done: all || cur >= m.n, day: cur >= m.n ? countDay(g, m.n) : null, name: `${m.n}${g.unit ? ' ' + g.unit : ''}`, note: note(m.key) }));
}
// steps can be ticked in any order, so he stands at the share that's done
const goalPart = g => { const { cur, tgt } = goalProgress(g); return reached(g) ? 1 : Math.min(1, cur / tgt); };
// how high the sun stands over a journey, 0 to 1: it sinks as a goal falls behind
function daylight(g) {
  if (reached(g)) return 1;
  const d = daysLeft(g); if (d !== null && d < 0) return 0;
  const { cur, tgt } = goalProgress(g);
  if (!g.deadline && g.type !== 'steps') return 0.85;
  if (g.type === 'steps') { const late = (g.steps || []).filter(x => !x.done && x.due && x.due < today()).length; return Math.max(0, 0.9 - 1.8 * late / tgt); }
  if (g.type !== 'count') return 0.85;
  const s = pday(g.start || today()), e = pday(g.deadline), frac = Math.min(1, Math.max(0, (now() - s) / Math.max(1, e - s)));
  return Math.max(0, Math.min(1, 0.8 + (cur / tgt - frac) * 2.6));
}
const GLOWS = [[.62, 1.7, 1.95], [2.6, 1.15, .42], [2.6, 2, 1.15]];
const seedOf = id => { let n = 3; for (const c of id) n = (n * 33 + c.charCodeAt(0)) % 997; return n / 100; };
function goalTrail(g, t) {
  const r = rootsOf(g.cat)[0] || 0;
  return { robe: robeOn(peek && peek.gift), key: g.id, p: goalPart(g), kind: goalKind(g), surprise: hidden(g), done: reached(g), sun: daylight(g), life: worldState(t).third[r], haze: reached(g) ? 0 : haze().amount, glow: GLOWS[r], seed: seedOf(g.id),
    world: novas().length, camps: goalCamps(g).map(m => ({ f: +m.f.toFixed(4), done: !!m.done })), still: isStill() };
}
// the Long Walk ends where all three monuments stand free: the new dawn
const novaParts = t => t.roots.map(r => Math.min(1, r.xp / PER_LEVEL / FULL));
const novaPart = t => novaParts(t).reduce((a, b) => a + b, 0) / 3;
const novaName = () => ui.latin ? 'Aurora Nova' : 'New Dawn';
function lifeTrail(t) {
  const p = novaPart(t), c = clarity().pct;
  return { robe: robeOn(peek && peek.gift), key: 'life', p, kind: 9, surprise: false, done: p >= 1, sun: c === null ? 0.8 : 0.25 + 0.75 * c / 100, life: worldState(t).life, haze: haze().amount, glow: [2.7, 1.75, .9], seed: 4.2 + novas().length * 1.3, world: novas().length, camps: [.25, .5, .75].map(f => ({ f, done: p >= f })), still: isStill() };
}
// ---- the chronicle: real moments, worked out from what you've done ----
function chronicle() {
  const out = [], add = (d, t, c, s, q) => { if (d) out.push({ d, t, c, s, q }); };
  const fd = firstDay();
  if (db.habits.length || liveGoals().length || Object.keys(db.legacy).length) add(fd, 'The walk began', '#FFE7B0');
  for (const h of liveHabits()) for (const x of firsts(h)) add(x.day, `${x.n} ${unitWord(h)}s in a row`, cat(h.cat).color, `${markName(x.n)} · ${h.name}`);
  for (const g of liveGoals()) {
    const col = cat(g.cat).color;
    for (const m of goalCamps(g)) if (m.note) add(m.day || m.note.day, `Camp at ${m.name}`, col, g.name, m.note.t);
    if (reached(g)) add(g.doneAt, `Reached ${g.name}`, col, `The ${KINDS[goalKind(g)][1].toLowerCase()} joined your city`, ((g.notes || {}).end || {}).t);
  }
  novas().forEach((n, i) => { add(n.day, `${novaName()}${i ? ' ' + roman(i + 1) : ''}`, '#FFE7B0', `A new world, with a gift: ${giftName(i + 1, n.gift)}`); });
  for (const d of haze().cleared) add(d, 'The haze cleared', '#E8A86A');
  return out.map((x, i) => ({ ...x, i })).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : b.i - a.i);
}
let chronAll = false;
function selectedJourney() {
  const g = ui.journey && ui.journey !== 'life' ? liveGoals().find(x => x.id === ui.journey) : null;
  return g || null;
}

// ---- the world ----
const deviceStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const isStill = () => ui.motion === 'off' || (ui.motion !== 'on' && deviceStill());
const VIEWS = ['today', 'plan', 'progress'];
const TITLES = {
  la: { menu: ['CARPE', 'CREA', 'CRESCE'], sun: { day: 'CARPE DIEM', week: 'CARPE SEPTIMANAM', month: 'CARPE MENSEM' }, done: 'DIEM CARPSISTI' },
  en: { menu: ['SEIZE', 'PLAN', 'PROGRESS'], sun: { day: 'SEIZE THE DAY', week: 'SEIZE THE WEEK', month: 'SEIZE THE MONTH' }, done: 'DAY SEIZED' },
};
const words = () => ui.latin ? TITLES.la : TITLES.en;
function todayTally(d = now()) {
  const items = [...liveHabits(), ...liveTasks()].filter(h => dueOn(h, d));
  return { n: items.length, done: items.filter(h => doneFor(h, d)).length };
}
function worldState(t) {
  const ruins = new Set(novas().flatMap(n => n.ruins || [])), sky = peek && ofSky(peek.gift), dawns = sky ? peek.n : novas().length, gifts = [upTo(dawns, 'aurora'), upTo(dawns, 'moons')];
  if (sky) { t = { ...t, roots: t.roots.map(r => ({ ...r, xp: 0 })), cats: t.cats.map(c => ({ ...c, xp: 0 })) }; }
  const v = t.roots.map(r => r.xp / PER_LEVEL), part = v.map(x => Math.min(1, x / FULL)), x = (part[0] + part[1] + part[2]) / 3;
  const rise = part.map(p => Math.pow(p, 0.85)), tl = todayTally(), hz = haze(), cl = clarity().pct;
  const act = liveGoals().filter(g => !reached(g)), got = liveGoals().filter(reached).length;
  const moon = act.length ? act.reduce((a, g) => { const p = goalProgress(g); return a + Math.min(1, p.cur / p.tgt); }, 0) / act.length : got ? 1 : 0;
  const subs = t.cats.filter(c => !isRoot(c) && rootsOf(c.id).length).map(c => {
    const rs = rootsOf(c.id);
    // it rises with its parent, but can also rise by itself
    return { type: kindOf(c), ra: rs[0], rb: rs[rs.length - 1], stone: stoneOf(c), light: lampOf(c), rise: Math.max(...rs.map(i => rise[i]), Math.pow(Math.min(1, c.xp / PER_LEVEL / SUB_FULL), 0.8)) };
  });
  return { life: Math.pow(x, 0.8), third: part.map(p => Math.pow(p, 0.8)), rise, subs, mons: { s: t.roots.map(stoneOf), l: t.roots.map(lampOf) }, goals: got,
    builds: liveGoals().filter(reached).sort((a, b) => a.doneAt < b.doneAt ? -1 : a.doneAt > b.doneAt ? 1 : 0).map(g => goalKind(g) + (sky || ruins.has(g.id) ? 100 : 0)),   // 100 and up: ruins from before the last dawn
    gifts, robe: robeOn(), world: dawns,
    haze: hz.amount,
    values: [tl.n ? tl.done / tl.n : 0, Math.min(0.97, Math.max(0.08, moon)), (0.55 + 0.4 * (cl === null ? 0.4 : cl / 100)) * (1 - 0.6 * hz.amount)] };
}
function starList() {
  const gs = liveGoals().filter(g => !reached(g));
  return liveHabits().map(h => ({ cat: rootsOf(h.cat)[0] || 0, goal: gs.findIndex(g => (g.links || []).includes(h.id)), r: 1.6 + Math.min(1.5, streak(h) / 20), m: firsts(h).length }));
}
const starNames = () => rootCats().map(c => c.name.toUpperCase());

// ---- rows ----
const CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#1A0904" stroke-width="3.2" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
function checkBox(h, state, col) {
  // state: 'done' | 'part' | 'open'
  const inner = state === 'done' ? CHECK : '';
  const st = state === 'done' ? `background:${col};border-color:${col}` : state === 'part' ? `border-color:${col};box-shadow:inset 0 0 0 4px rgba(26,9,4,.9),inset 0 0 0 20px ${col}` : `border-color:${col}`;
  return `<button class="chk" data-a="tog" data-id="${esc(h.id)}" aria-label="${state === 'done' ? 'Undo' : 'Check off'}: ${esc(h.name)}"><i style="${st}">${inner}</i></button>`;
}
function dots(done, total, col) {
  const n = Math.min(total, 10);
  let s = '';
  for (let i = 0; i < n; i++) s += `<i style="background:${i < done ? col : 'rgba(255,180,120,.2)'}"></i>`;
  return `<span class="dots" aria-label="${done} of ${total}">${s}</span>`;
}
function habitRow(h) {
  const c = cat(h.cat), col = esc(c.color), d = now(), td = today();
  if (h.kind === 'task') {
    return `<li class="${h.done ? 'done' : ''}">${checkBox(h, h.done ? 'done' : 'open', col)}
      <span class="t"><span class="name">${esc(h.name)}</span><small>${esc(describe(h))}</small></span>
      ${h.done ? `<button class="mini ghost" data-a="delete" data-id="${esc(h.id)}" aria-label="Delete ${esc(h.name)}">×</button>` : `<span class="tag">+${XP_CHECK}</span>`}</li>`;
  }
  const u = units(h, td), cap = dayCap(h), cnt = count(h, d), tg = target(h, d), isMet = cnt >= tg;
  const state = u >= cap ? 'done' : u > 0 ? 'part' : 'open';
  const doneToday = state === 'done';
  const st = streak(h);
  let sub = describe(h);
  if (h.period !== 'day' || h.mode === 'count') sub += ` · ${Math.min(cnt, tg)} of ${tg}${h.period === 'day' ? ' today' : ''}`;
  if (isMet && h.period !== 'day' && !doneToday) sub += ' · done for this ' + h.period;
  const right = (h.mode === 'count' || h.mode === 'days') && !isMet ? dots(cnt, tg, col) : (st ? `<span class="tag" style="color:${col}">${tc(plural(st, unitWord(h)))}</span>` : '');
  const gl = goalsFor(h).filter(g => !reached(g)).map(g => `<span class="goaltag">→ ${esc(g.name)}</span>`).join('');
  return `<li class="${(h.period === 'day' ? doneToday : isMet) ? 'done' : ''}">${checkBox(h, state, col)}
    <button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}</span><small>${esc(tc(sub))}${gl}</small></button>${right}</li>`;
}
// is it on the list for a day, and is it finished for that day
function dueOn(h, d) {
  const k = dstr(d), isNow = k === today();
  if (h.kind === 'task') return isNow ? (!h.done || h.doneDay === k) : false;
  if (isPaused(h) || (!isNow && k < (h.start || '') && !units(h, k))) return false;
  if (h.mode === 'days') return scheduled(h, d);
  if (h.period === 'day') return true;
  return !met(h, d) || units(h, k) > 0;
}
const dueToday = h => dueOn(h, now());
const doneFor = (h, d) => h.kind === 'task' ? h.done : units(h, dstr(d)) >= dayCap(h);
const yesterday = () => dstr(addDays(now(), -1));
let dayOff = 0;                                      // 0 = today, -1 = yesterday (the only past day you can still fill in)
const listDay = () => addDays(now(), dayOff);

function grouped(items, rowFn) {
  const out = [], lc = liveCats();
  for (const c of lc) {
    const its = items.filter(h => h.cat === c.id);
    if (!its.length) continue;
    out.push(`<div class="grp"><i style="background:${esc(c.color)}"></i><span style="color:${esc(c.color)}">${esc(c.name.toUpperCase())}</span></div><ul class="list">${its.map(rowFn).join('')}</ul>`);
  }
  const orphans = items.filter(h => !lc.some(c => c.id === h.cat));
  if (orphans.length) out.push(`<div class="grp"><span>OTHER</span></div><ul class="list">${orphans.map(rowFn).join('')}</ul>`);
  return out.join('');
}

// ---- views ----
const TICK = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#2A0F07" stroke-width="2.2" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 4.6"/></svg>';
const paint = rs => rs.length > 1 ? `linear-gradient(90deg,${LIGHT[rs[0]]} 50%,${LIGHT[rs[1]]} 50%)` : (LIGHT[rs[0]] || '#C38D69');
function carpeRow(h) {
  const d = listDay(), k = dstr(d), rs = rootsOf(h.cat), col = LIGHT[rs[0]] || '#C38D69', done = doneFor(h, d), task = h.kind === 'task';
  const u = task ? 0 : units(h, k), cap = task ? 1 : dayCap(h), c = cat(h.cat), sub = isRoot(c) ? '' : c.name;
  let extra = '', meta;
  if (task) meta = done ? 'Task, done' : 'Task';
  else {
    const st = streak(h), cnt = count(h, d), tg = target(h, d);
    meta = cap > 1 ? `${u} of ${cap}` : h.period !== 'day' ? `${Math.min(cnt, tg)} of ${tg} this ${h.period}` : st > 1 ? `${st} days in a row` : describe(h);
    if (ui.scale === 'week') {
      const s0 = weekStart(d); let got = 0;
      extra = `<span class="wkdots">${WD1.map((l, i) => { const x = addDays(s0, i), on = units(h, dstr(x)) >= cap; got += on ? 1 : 0; return `<i class="${on ? 'on' : ''}${dstr(x) === today() ? ' now' : ''}${h.mode === 'days' && !scheduled(h, x) ? ' off' : ''}" style="--c:${col}">${l}</i>`; }).join('')}</span>`;
      meta = h.period === 'week' ? `${Math.min(cnt, tg)} of ${tg} this week` : `${plural(got, 'day')} this week`;
    } else if (ui.scale === 'month') {
      const [ms] = range('month', d); let ok = 0, tot = 0;
      if (h.period === 'month') { ok = Math.min(count(h, d), target(h, d)); tot = target(h, d); meta = `${ok} of ${tot} this month`; }
      else { for (let x = range(h.period, ms)[0]; x <= d; x = next(h.period, x)) { if (!started(h, x) || (h.period === 'day' && dstr(x) < h.start)) continue; tot++; if (met(h, x)) ok++; } meta = `${ok} of ${tot} ${h.period === 'day' ? 'days' : 'weeks'} so far`; }
      extra = `<span class="mobar"><i style="width:${tot ? Math.round(ok / tot * 100) : 0}%;background:${col}"></i></span>`;
    }
  }
  const gl = task ? [] : goalsFor(h).filter(g => !reached(g)).map(g => g.name);
  const label = `${done ? 'Undo' : cap > 1 ? 'Add one' : 'Check off'}: ${h.name}`;
  return `<li class="crow${done ? ' done' : ''}">
    <button class="mark${task ? ' sq' : ''}" data-a="tog" data-id="${esc(h.id)}" aria-pressed="${done}" aria-label="${esc(label)}" style="--c:${col}"><i style="${done ? `background:${paint(rs)}` : ''}">${done ? TICK : u ? u : ''}</i></button>
    <button class="cname" data-a="${task ? 'edit' : 'open'}" data-id="${esc(h.id)}"><b>${esc(h.name)}</b>${extra}<small>${esc([sub, tc(meta)].filter(Boolean).join(' · '))}</small>${gl.length ? `<small class="feeds">Counts Toward ${esc(gl.join(', '))}</small>` : ''}</button></li>`;
}
function viewToday() {
  const d = listDay(), day = ui.scale === 'day';
  const items = day ? [...liveHabits(), ...liveTasks()].filter(h => dueOn(h, d)) : liveHabits().filter(h => !isPaused(h) && (ui.scale === 'month' || h.period !== 'month'));
  const nav = '';
  if (!items.length) return nav + `<div class="empty center"><p>${!liveHabits().length && !liveTasks().length ? 'Nothing here yet. Add the first habit you want to keep.' : dayOff ? 'Nothing was due yesterday.' : day ? 'Nothing due today.' : 'No habits to show here.'}</p>${dayOff ? '' : '<button class="btn solid" data-a="new">Add a Habit</button>'}</div>`;
  const col = (title, its) => `<section class="ccol"><h3><span>${esc(title.toUpperCase())}</span><span>${its.length ? `${its.filter(h => doneFor(h, d)).length} of ${its.length}` : ''}</span></h3><ul>${its.map(carpeRow).join('') || '<li class="crow none">Nothing Here Today</li>'}</ul></section>`;
  const other = items.filter(h => !rootsOf(h.cat).length);
  return nav + `<div class="ccols">${rootCats().map((c, i) => col(c.name, items.filter(h => rootsOf(h.cat)[0] === i))).join('')}</div>${other.length ? `<div class="ccols">${col('Other', other)}</div>` : ''}`;
}
function emptyState(msg) {
  return `<div class="empty"><p>${esc(msg || 'Nothing due today.')}</p><button class="btn solid" data-a="new">Add a Habit</button></div>`;
}
function viewHabits() {
  const all = liveHabits();
  const row = h => {
    const c = cat(h.cat), st = streak(h);
    return `<li><button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}${isPaused(h) ? ' <em>Paused</em>' : ''}</span><small>${esc(describe(h))}</small></button>
      <span class="tag" style="color:${esc(c.color)}">${st ? tc(plural(st, unitWord(h))) : '—'}</span></li>`;
  };
  const open = liveTasks().filter(t => !t.done), done = liveTasks().filter(t => t.done).slice(-8).reverse();
  return `<div class="viewhead"><h2>Your Habits</h2><span class="count">${all.length ? tc(plural(all.length, 'habit')) : ''}</span></div>
    ${all.length ? grouped(all, row) : emptyState('No habits yet.')}
    <div class="viewhead"><h2>One-Time Tasks</h2><span class="count">${open.length ? open.length + ' Open' : ''}</span></div>
    ${open.length || done.length ? `<ul class="list">${[...open, ...done].map(habitRow).join('')}</ul>` : '<p class="empty-line">No open tasks. Add one with the + at the top.</p>'}
`;
}
function goalCard(g) {
  const c = cat(g.cat), col = esc(c.color), { cur, tgt } = goalProgress(g), pct = Math.min(100, Math.round(cur / tgt * 100));
  const p = pace(g), mo = momentum(g);
  const what = g.type === 'steps' ? `Step ${Math.min(cur + 1, tgt)} of ${tgt}` : g.type === 'streak' ? `${cur} / ${tgt} in a Row` : `${cur} / ${tgt}${g.unit ? ' ' + esc(g.unit) : ''}`;
  const links = (g.links || []).map(habitById).filter(Boolean).map(h => `<span class="chip sm" style="--c:${esc(cat(h.cat).color)}"><i></i>${esc(h.name)}</span>`).join('');
  const meta = g.type === 'streak' ? 'Streak Goal' : timeLeft(g);
  return `<button class="goal${reached(g) ? ' reached' : ''}" data-a="goal" data-id="${esc(g.id)}" style="--c:${col}">
    <span class="goalhead"><span class="lab" style="color:${col}">${esc(c.name.toUpperCase())}</span><span class="meta">${reached(g) ? 'Reached ' + esc(pday(g.doneAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) : esc(tc(meta))}</span></span>
    <span class="gname">${esc(g.name)}</span>
    <span class="bar"><i style="width:${pct}%;background:${col}"></i></span>
    <span class="gfoot"><span><b>${what}</b>${p ? ` <span class="${p.bad ? 'bad' : ''}">· ${esc(tc(p.txt))}</span>` : ''}${mo !== null && !reached(g) ? ` <span class="muted">· Habits ${mo}% Kept</span>` : ''}</span><span class="chips">${links}</span></span>
    ${!(g.links || []).some(habitById) && !reached(g) ? `<span class="suggest">No habit feeds this yet. Open it to add one.</span>` : ''}
  </button>`;
}
function viewGoals() {
  const act = liveGoals().filter(g => !reached(g)), done = liveGoals().filter(reached);
  return `${act.length ? `<p class="count">${act.length} Active</p>` : ''}
    ${act.length ? `<div class="goals">${act.map(goalCard).join('')}</div>` : `<div class="empty"><p>Set something to aim for. Goals can count up from your habits, follow a streak, or be a list of steps.</p><button class="btn solid" data-a="newgoal">Add a goal</button></div>`}
    ${done.length ? `<div class="viewhead"><h2>Reached</h2><span class="count">${done.length}</span></div><div class="goals">${done.map(goalCard).join('')}</div>` : ''}`;
}
// small drawings of the buildings, for the picker
const ICON = {
  observatory: '<path d="M8 34h32v-9H8zM11 25a13 13 0 0 1 26 0z"/><path class="lt" d="M22 13h4v12h-4z"/>',
  ziggurat: '<path d="M4 34h40v-7H4zM10 27h28v-7H10zM16 20h16v-6H16z"/><path class="lt" d="M21 11h6v3h-6z"/>',
  circle: '<path d="M4 34h6V16H4zM13 34h5V14h-5zM30 34h5V14h-5zM38 34h6V16h-6zM12 11h24v4H12z"/><circle class="lt" cx="24" cy="29" r="3.5"/>',
  library: '<path d="M4 34h40v-3H4zM24 6L4 15h40zM7 31h4V17H7zM15 31h4V17h-4zM29 31h4V17h-4zM37 31h4V17h-4z"/><path class="lt" d="M4 15h40v1.6H4z"/>',
  gate: '<path d="M10 34h7l-1-22h-5zM31 34h7l-1-22h-5zM3 8h42v5H3zM9 17h30v3H9z"/><path class="lt" d="M10 13.6h28v1.6H10z"/>',
  shrine: '<path d="M4 34h40v-3H4zM15 31h18v-5H15zM8 26h32v-3H8zM17 23h14v-4H17zM12 19h24v-3H12zM20 16h8v-4h-8z"/><circle class="lt" cx="24" cy="9" r="2.6"/>',
  armillary: '<path d="M16 34h16v-4H16zM23 30h2v-4h-2z"/><g fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="24" cy="16" r="11"/><ellipse cx="24" cy="16" rx="4.5" ry="11"/><ellipse cx="24" cy="16" rx="11" ry="4"/></g><circle class="lt" cx="24" cy="16" r="3"/>',
  aqueduct: '<path d="M3 34V12h42v22h-6v-8a4.5 4.5 0 0 0-9 0v8h-2v-8a4.5 4.5 0 0 0-9 0v8h-2v-8a4.5 4.5 0 0 0-9 0v8z"/><path class="lt" d="M3 9h42v2H3z"/>',
  lantern: '<path d="M8 34h32v-3H8zM11 31h3V17h-3zM34 31h3V17h-3zM24 7L7 17h34z"/><circle class="lt" cx="24" cy="25" r="4"/>',
};
const ROOT_ICON = [
  '<path d="M4 34V21a20 17 0 0 1 40 0v13h-9V22a11 10 0 0 0-22 0v12z"/><path d="M13 34V22a11 10 0 0 1 22 0v12" fill="none" stroke="var(--c)" stroke-width="1.6"/>',
  '<path d="M12 34h24v-3H12zM14 31h20V14H14zM16 13h16V3h-5v3h-3V3h-8z"/><path class="lt" d="M16 10h16v1.8H16z"/>',
  '<path d="M14 34h20v-3H14zM17 31h14L25.4 5h-2.8z"/><path class="lt" d="M23.4 9h1.2l.7 17h-2.6z"/><circle class="lt" cx="24" cy="2.4" r="1.8"/>'];
const icon = (i, col) => `<svg class="bicon" viewBox="0 0 48 38" style="--c:${col}" aria-hidden="true">${ICON[KINDS[i][0]]}</svg>`;
const lampHex = c => LAMPS[lampOf(c)][2] || c.color;
const building = c => `<svg class="bicon" viewBox="0 0 48 38" style="--c:${lampHex(c)};color:${STONES[stoneOf(c)][2]}" aria-hidden="true">${isRoot(c) ? ROOT_ICON[ROOTS.indexOf(c.id)] : ICON[KINDS[kindOf(c)][0]]}</svg>`;
const ROOT_KIND = ['The Arch', 'The Tower', 'The Spire'];
function lookSheet(s) {
  const raw = db.cats.find(x => x.id === s.id && !x.del); if (!raw) { closeSheet(); return; }
  const c = cat(s.id), sw = (f, list, on, cls) => `<div class="swatches">${list.map(([k, l, hex], i) => `<button type="button" class="lookopt ${cls}" data-look="${f}" data-v="${k}" aria-pressed="${i === on}" style="--s:${hex || c.color}"><i></i>${l}</button>`).join('')}</div>`;
  $('sheetInner').innerHTML = `<div class="sheethead"><div><div class="lab" style="color:${c.color}">${esc((isRoot(c) ? ROOT_KIND[ROOTS.indexOf(c.id)] : KINDS[kindOf(c)][1]).toUpperCase())}</div><h2 id="sheetTitle">${esc(c.name)}</h2></div><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <div class="bshow">${building(c)}</div>
    <p class="lab">STONE</p>${sw('stone', STONES, stoneOf(c), '')}
    <p class="lab">LIGHT</p>${sw('light', LAMPS, lampOf(c), 'lamp')}
    ${isRoot(c) ? '' : `<p class="lab">BUILDING</p><div class="kinds">${KINDS.map(([k, l], i) => `<button type="button" class="kind${kindOf(c) === i ? ' on' : ''}" data-look="shape" data-v="${k}" aria-pressed="${kindOf(c) === i}">${icon(i, lampHex(c))}<span>${tc(l)}</span></button>`).join('')}</div>`}
    <div class="btns end"><button type="button" class="btn" data-a="seeland">See It on the Land</button><button type="button" class="btn solid" data-a="close">Done</button></div>`;
}
function setLook(f, v) {
  const c = sheetState && db.cats.find(x => x.id === sheetState.id); if (!c) return;
  c[f] = v; c.at = nowIso(); save(); render(); renderSheet();
  const b = $('sheetInner').querySelector(`[data-look="${f}"][data-v="${v}"]`); if (b) b.focus({ preventScroll: true });
}
function viewCats(t) {
  const subs = t.cats.filter(c => !isRoot(c)), lost = subs.filter(c => !rootsOf(c.id).length);
  const row = c => { const n = db.habits.filter(h => !h.del && h.cat === c.id).length, rs = rootsOf(c.id);
    return `<button class="subrow" data-a="editcat" data-id="${esc(c.id)}">${building(c)}<span class="t"><span class="name">${esc(c.name)}</span><small>Level ${c.lvl} · ${tc(plural(n, 'habit'))}${rs.length > 1 ? ` · Shared with ${esc(rootCats()[rs[1]].name)}` : ''}</small></span><span class="tag">Edit</span></button>`; };
  return `${lost.length ? `<div class="rootcard need"><p>${lost.length === 1 ? 'This category needs' : 'These categories need'} a home. Open ${lost.length === 1 ? 'it' : 'each one'} and choose which of the three it belongs to.</p>${lost.map(row).join('')}</div>` : ''}
    ${t.roots.map((c, i) => { const free = Math.min(100, Math.round(c.xp / PER_LEVEL / FULL * 100));
      return `<div class="rootcard" style="--c:${c.color}"><div class="roothead"><h3>${esc(c.name.toUpperCase())}</h3><span>Level ${c.lvl}</span></div>
        <span class="bar"><i style="width:${free}%;background:${c.color}"></i></span><small>${tc(free >= 100 ? 'Its monument stands free' : `Its monument is ${free}% out of the sand`)} · ${c.xp} XP</small>
        ${subs.filter(x => rootsOf(x.id)[0] === i).map(row).join('')}
        <button class="addsub" data-a="newcat" data-id="${c.id}">+ Add a Subcategory</button></div>`; }).join('')}`;
}
function parentPick(sel, field) {
  return `<div class="chips">${rootCats().map(c => `<button type="button" class="chip${sel.includes(c.id) ? ' on' : ''}" data-f="${field}" data-v="${c.id}" aria-pressed="${sel.includes(c.id)}" style="--c:${c.color}"><i></i>${esc(c.name)}</button>`).join('')}</div>`;
}
const flip = (sel, v) => sel.includes(v) ? sel.filter(x => x !== v) : [...sel, v].slice(-2);
function catSheet(s) {
  const c = s.id ? db.cats.find(x => x.id === s.id) : null, f = s.f, col = LIGHT[ROOTS.indexOf(f.parents[0])] || '#FFB45E';
  const used = c ? db.habits.filter(h => !h.del && h.cat === c.id).length + liveGoals().filter(g => g.cat === c.id).length : 0;
  $('sheetInner').innerHTML = `<form id="catForm" novalidate>
    <div class="sheethead"><h2 id="sheetTitle">${c ? 'Edit Subcategory' : 'New Subcategory'}</h2><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <label class="field"><span class="lab">NAME</span><input id="cName" value="${esc(f.name)}" maxlength="20" placeholder="e.g. Reading, Running, Family" autofocus autocomplete="off"></label>
    <p class="lab">BELONGS TO</p>${parentPick(f.parents, 'cpar')}
    <p class="empty-line">${f.parents.length > 1 ? 'Its XP is split evenly between the two.' : 'Pick one, or two to split its XP between them.'}</p>
    <p class="lab">BUILDING</p><div class="kinds">${KINDS.map(([k, l], i) => `<button type="button" class="kind${f.shape === k ? ' on' : ''}" data-f="cshape" data-v="${k}" aria-pressed="${f.shape === k}">${icon(i, col)}<span>${l}</span></button>`).join('')}</div>
    <p class="formerr" id="formErr" role="alert"></p>
    <button class="btn solid wide">${c ? 'SAVE' : 'ADD SUBCATEGORY'}</button>
    ${c ? `<button type="button" class="btn" data-a="delcat" data-id="${esc(c.id)}" ${used ? 'disabled' : ''}>Remove subcategory</button>${used ? `<p class="empty-line">To remove it, first move or delete what's in it (${plural(used, 'item')}).</p>` : ''}` : ''}
  </form>`;
}
function saveCat() {
  const s = sheetState, f = s.f; f.name = $('cName').value;
  if (!f.name.trim()) { $('formErr').textContent = 'Give it a name.'; return; }
  if (!f.parents.length) { $('formErr').textContent = 'Choose which category it belongs to.'; return; }
  const v = { name: f.name.trim(), color: LIGHT[ROOTS.indexOf(f.parents[0])], shape: f.shape, parents: f.parents.slice(), at: nowIso() };
  if (s.id) Object.assign(db.cats.find(x => x.id === s.id), v); else db.cats.push({ id: uid(), ...v });
  save(); closeSheet(); render(); toast(s.id ? 'Saved.' : `${v.name} added. Its building is out there in the sand.`);
}
function journeyPicker(t) {
  const sel = selectedJourney() ? ui.journey : 'life';
  const row = (id, title, sub, pct, col) => `<button class="jpick${sel === id ? ' on' : ''}" data-a="journey" data-id="${esc(id)}" style="--c:${col}" aria-pressed="${sel === id}">
    <span class="t"><span class="name">${esc(title)}</span><small>${esc(sub)}</small></span><span class="mbar"><i style="width:${pct}%;background:${col}"></i></span></button>`;
  const gs = liveGoals().slice().sort((a, b) => reached(a) - reached(b));
  return `<div class="jpicks">${row('life', 'The Long Walk', `${Math.floor(novaPart(t) * 100)}% of the Way to ${novaName()}`, Math.round(novaPart(t) * 100), '#F7C873')}
    ${gs.map(g => { const p = goalProgress(g); return row(g.id, g.name, reached(g) ? 'Reached' : `${cat(g.cat).name} · ${g.type === 'steps' ? `Step ${Math.min(p.cur + 1, p.tgt)} of ${p.tgt}` : `${p.cur} of ${p.tgt}`}`, reached(g) ? 100 : Math.min(100, Math.round(p.cur / p.tgt * 100)), esc(cat(g.cat).color)); }).join('')}
    ${gs.length ? '' : '<p class="empty-line">Every goal you set becomes an expedition here.</p>'}</div>`;
}
function campRow(g, m, fin) {
  const day = m.day ? shortDay(m.day) : '';
  return `<li class="${m.done ? 'done' : ''}${fin ? ' fin' : ''}"><i></i><div class="camp"><span class="name">${esc(m.name)}</span>${day ? `<small>${esc(day)}</small>` : ''}
    ${m.note ? `<button class="cnote" data-a="note" data-id="${esc(g.id)}" data-k="${esc(m.key)}" aria-label="Edit your note at ${esc(m.name)}">${esc(m.note.t)}</button>` : m.done ? `<button class="addnote" data-a="note" data-id="${esc(g.id)}" data-k="${esc(m.key)}" aria-label="Leave a note at ${esc(m.name)}">Leave a Note</button>` : ''}</div></li>`;
}
function endCamp(g) {
  const last = g.type === 'steps' ? (g.steps || []).slice(-1)[0] : null;
  return { key: 'end', name: last ? last.name : g.type === 'streak' ? `${goalProgress(g).tgt} in a Row` : `${goalProgress(g).tgt}${g.unit ? ' ' + g.unit : ''}`, done: reached(g), day: g.doneAt, note: (g.notes || {}).end };
}
function goalJourneyPanel(g) {
  const c = cat(g.cat), col = esc(c.color), { cur, tgt } = goalProgress(g), p = pace(g), mo = momentum(g), hid = hidden(g);
  const art = hid ? `<svg class="bicon" viewBox="0 0 48 38" style="--c:${col}" aria-hidden="true"><path d="M4 34C8 24 10 30 14 20S22 6 26 10s4 10 8 12 6 6 10 12z" opacity=".55"/><circle class="lt" cx="25" cy="22" r="3"/></svg>` : icon(goalKind(g), col);
  return `<div><div class="lrow"><span class="lab" style="color:${col}">${esc(c.name.toUpperCase())} · ${g.type === 'count' ? 'COUNT UP' : g.type.toUpperCase()}</span><span class="bignum" style="color:${col}">${cur}<small style="font-size:.6em;color:var(--holo-mute)">/${tgt}</small></span></div>
      <p class="goalstatus">${reached(g) ? `Reached on ${esc(shortDay(g.doneAt))}.` : `${esc(g.type === 'streak' ? 'Keep the streak going.' : tc(timeLeft(g)))}${p ? ` · <span class="${p.bad ? 'bad' : ''}">${esc(tc(p.txt))}</span>` : ''}${mo !== null ? ` · Habits ${mo}% Kept Lately` : ''}`}</p></div>
    <div class="ending">${art}<span class="t"><span class="lab">${reached(g) ? 'NOW IN YOUR CITY' : 'AT THE END OF THE ROAD'}</span><b>${hid ? 'A Surprise Until You Arrive' : esc(goalBuilding(g))}</b></span>${!reached(g) && ui.build === 'choose' ? `<button class="mini" data-a="gedit" data-id="${esc(g.id)}">${hid ? 'Choose' : 'Change'}</button>` : ''}</div>
    <div><span class="lab">CAMPS ON THE WAY</span><ol class="stops" style="--c:${col}">${goalCamps(g).map(m => campRow(g, m)).join('')}${campRow(g, endCamp(g), true)}</ol></div>
    <button class="btn" data-a="goal" data-id="${esc(g.id)}">Open Goal</button>`;
}
// one line under the scene that says what the land is telling you
function trailLine(g, t) {
  const hz = haze();
  if (g && reached(g)) return `You've Arrived at the ${goalBuilding(g)}`;
  if (hz.left) return `Resting Until the Haze Clears · ${tc(plural(hz.left, 'check-in'))} to Go`;
  if (!g) return novaPart(t) >= 1 ? `${novaName()} Is Before You` : `Level ${t.lvl} · Passing ${landmark(t.lvl)}`;
  const p = pace(g), d = daysLeft(g);
  if (d !== null && d < 0) return `The Sun Has Set · ${tc(timeLeft(g))}`;
  if (p && p.bad) return `The Sun Is Sinking · ${tc(p.txt)}`;
  const m = goalCamps(g).find(x => !x.done);
  return m ? `Next Camp · ${m.name}` : 'The Last Stretch';
}
function viewJourney(t) {
  const g = selectedJourney(), p = g ? goalPart(g) : novaPart(t), pc = Math.floor(p * 100 + 1e-6), camps = g ? goalCamps(g) : [.25, .5, .75].map(f => ({ f, done: p >= f }));
  return `<div class="walkbox" id="trail"><div class="walkhead"><b>${pc}%</b><span>${esc(g ? g.name : `The Long Walk · Day ${walkDay()}${novas().length ? ` · Dawn ${roman(novas().length + 1)}` : ''}`)}</span></div></div>
    <div class="road" style="--c:${g ? esc(cat(g.cat).color) : '#F7C873'}"><span class="rail"><i style="width:${(p * 100).toFixed(1)}%"></i>${camps.map(m => `<u class="${m.done ? 'on' : ''}" style="left:${(m.f * 100).toFixed(1)}%"></u>`).join('')}<u class="end${p >= 1 ? ' on' : ''}" style="left:100%"></u></span><p>${esc(trailLine(g, t))}</p></div>
    ${journeyPicker(t)}${g ? goalJourneyPanel(g) : lifePanel(t)}`;
}
function noteSheet(s) {
  const g = liveGoals().find(x => x.id === s.id), m = g && [...goalCamps(g), endCamp(g)].find(x => x.key === s.k); if (!m) { closeSheet(); return; }
  $('sheetInner').innerHTML = `<form id="noteForm" novalidate><div class="sheethead"><div><div class="lab" style="color:${esc(cat(g.cat).color)}">${esc(g.name.toUpperCase())}</div><h2 id="sheetTitle">${esc(m.name)}</h2></div><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <label class="field"><span class="lab">YOUR NOTE</span><textarea id="noteText" rows="4" maxlength="280" placeholder="What do you want to remember from here?" autofocus>${esc(m.note ? m.note.t : '')}</textarea></label>
    <p class="empty-line">It stays at this camp, and in the Long Walk's chronicle.</p>
    <button class="btn solid wide">SAVE</button>${m.note ? '<button type="button" class="btn" data-a="rmnote">Remove Note</button>' : ''}</form>`;
}
function saveNote(text) {
  const s = sheetState, g = liveGoals().find(x => x.id === s.id); if (!g) { closeSheet(); return; }
  const notes = { ...(g.notes || {}) }, old = notes[s.k];
  if (text.trim()) notes[s.k] = { t: text.trim(), day: old ? old.day : today() }; else delete notes[s.k];
  g.notes = notes; g.at = nowIso(); save(); closeSheet(); render();
  if (text.trim() || old) toast(text.trim() ? 'Note left at camp.' : 'Note removed.');
}
function lifePanel(t) {
  const cl = clarity(), parts = novaParts(t), ev = chronicle(), show = chronAll ? ev : ev.slice(0, 8);
  const strip = cl.days.map((d, i) => `<div class="cl${i === 13 ? ' now' : ''}" title="${esc(d.k)}"><i style="height:${d.v === null ? 4 : Math.max(4, Math.round(d.v * 100))}%;opacity:${d.v === null ? .25 : (.45 + .55 * d.v).toFixed(2)}"></i></div>`).join('');
  // year map: 26 weeks back, Monday to Sunday
  const startW = addDays(weekStart(now()), -25 * 7), fd = firstDay();
  let cells = '', mx = 1;
  for (let i = 0; i < 26 * 7; i++) mx = Math.max(mx, doneOn(dstr(addDays(startW, i))));
  for (let i = 0; i < 26 * 7; i++) {
    const d = addDays(startW, i), k = dstr(d), n = doneOn(k);
    const st = d > now() ? 'opacity:0' : k < fd ? 'background:rgba(255,180,120,.06)' : n ? `background:rgba(247,200,115,${(.2 + .8 * n / mx).toFixed(2)})` : 'background:rgba(255,180,120,.12)';
    cells += `<i style="${st}" title="${esc(k)}: ${n}"></i>`;
  }
  const checks = Object.values(db.checks).reduce((a, c) => a + Object.values(c).reduce((b, v) => b + (v.n | 0), 0), 0)
    + db.habits.filter(h => h.kind === 'task' && h.done).length + Object.values(db.legacy).reduce((a, n) => a + (n | 0), 0);
  const bestAny = Math.max(0, ...liveHabits().map(best));
  const msg = cl.pct === null ? 'Add a daily habit and your star brightens as you keep it.' : cl.pct >= 80 ? 'Strong and steady.' : cl.pct >= 50 ? 'Getting there. A few more full days will lift it.' : 'One habit today starts to lift it.';
  return `<div><span class="lab">AT THE END OF THE ROAD</span><div class="gname" style="margin:4px 0 6px">${novaName()}</div>
      <p class="empty-line">${novaPart(t) >= 1 ? 'All three monuments stand free. You have reached the new dawn.' : 'The new dawn, where the land begins again. You reach it when all three monuments stand free of the sand.'}</p>
      <div class="nova">${t.roots.map((r, i) => `<div><span>${esc(r.name)}</span><span class="bar"><i style="width:${(parts[i] * 100).toFixed(1)}%;background:${r.color}"></i></span><small>${Math.floor(parts[i] * 100)}%</small></div>`).join('')}</div>
      <button class="btn${novaPart(t) >= 1 ? ' solid' : ''}" style="margin-top:14px" data-a="novasheet">${novaPart(t) >= 1 ? `Begin ${novaName()}` : "See What's Waiting"}</button></div>
    <div><span class="lab">THE CHRONICLE</span>${ev.length ? `<ol class="chron">${show.map(e => `<li style="--c:${esc(e.c)}"><time datetime="${e.d}">${esc(shortDay(e.d))}</time><div><b>${esc(e.t)}</b>${e.s ? `<small>${esc(e.s)}</small>` : ''}${e.q ? `<q>${esc(e.q)}</q>` : ''}</div></li>`).join('')}</ol>${ev.length > 8 ? `<button class="addsub" data-a="chron">${chronAll ? 'Show Fewer' : `Show All ${ev.length} Moments`}</button>` : ''}` : '<p class="empty-line">Your first moments will be written here.</p>'}</div>
    <div><div class="lrow"><span class="lab">CLARITY · LAST 14 DAYS</span><span class="bignum">${cl.pct === null ? '—' : cl.pct + '%'}</span></div>
      <div class="clarity">${strip}</div><p class="empty-line">${esc(msg)} Clarity sets how bright your North Star shines.</p></div>
    <div><div class="lrow"><span class="lab">YOUR YEAR</span><span class="count">Last 26 Weeks</span></div><div class="yearmap">${cells}</div></div>
    <div class="stats3"><div><b>${checks}</b><small>Check-Ins</small></div><div><b>${bestAny}</b><small>Best Streak</small></div><div><b>${liveGoals().filter(reached).length}</b><small>Goals Reached</small></div></div>`;
}
function viewProgress(t) {
  if (ui.prog === 'journey') return viewJourney(t);
  const xp = t.pts % PER_LEVEL;
  const st = worldState(t), subs = t.cats.filter(c => !isRoot(c) && rootsOf(c.id).length);
  const row = (c, up) => { const free = Math.round(Math.min(1, up) * 100); return `<button class="subrow" data-a="look" data-id="${esc(c.id)}">${building(c)}<span class="t"><span class="name">${esc(c.name)}</span><small>Level ${c.lvl} · ${tc(free >= 100 ? 'standing free' : `${free}% out of the sand`)}</small></span><span class="tag">Customize</span></button>`; };
  const rows0 = t.roots.map((c, i) => row(c, c.xp / PER_LEVEL / FULL)).join('') + subs.map((c, i) => row(c, st.subs[i].rise)).join('');
  const top = liveHabits().map(h => ({ h, s: streak(h) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5);
  const rows = [];
  for (let i = 6; i >= 0; i--) { const d = addDays(now(), -i); rows.push({ l: d.toLocaleDateString(undefined, { weekday: 'narrow' }), n: doneOn(dstr(d)), now: !i }); }
  const mx = Math.max(1, ...rows.map(r => r.n));
  return `<p class="count">Level ${t.lvl} · ${t.pts} XP</p>
    <div class="bar big"><i style="width:${xp}%"></i></div><p class="empty-line">${PER_LEVEL - xp} XP to level ${t.lvl + 1}.${novas().length ? ' The land grows from what you earn after each new dawn.' : ''} Each monument stands free at level ${FULL}, and brings back its third of the land on the way.</p>
    <p class="lab">YOUR BUILDINGS</p><div class="rows">${rows0}</div>
    <div class="cards">
      <section class="card"><h3>LAST 7 DAYS</h3><div class="week">${rows.map(r => `<div class="b${r.now ? ' now' : ''}" title="${r.n} done"><div class="track"><div class="bar" style="height:${r.n / mx * 100}%"></div></div>${esc(r.l)}</div>`).join('')}</div></section>
      <section class="card"><h3>LONGEST STREAKS RIGHT NOW</h3>${top.length ? `<ul class="list slim">${top.map(({ h, s }) => `<li><i class="sw" style="background:${esc(cat(h.cat).color)}"></i><span class="t"><span class="name">${esc(h.name)}</span></span><span class="tag">${tc(plural(s, unitWord(h)))}</span></li>`).join('')}</ul>` : '<p class="empty-line">Check off a habit to start one.</p>'}</section>
    </div>`;
}

// ---- sections ----
const SECTIONS = {
  today: { subs: [['day', 'The Day'], ['week', 'The Week'], ['month', 'The Month']], key: 'scale' },
  plan: { subs: [['habits', 'Habits'], ['goals', 'Goals'], ['cats', 'Categories']], key: 'plan' },
  progress: { subs: [['skyline', 'Skyline'], ['journey', 'Journeys']], key: 'prog' },
};
function sectionHead() {
  const sec = SECTIONS[ui.view], cur = ui[sec.key], i = VIEWS.indexOf(ui.view), w = words(), hz = haze(), isDay = ui.view === 'today' && ui.scale === 'day', back = isDay && dayOff, tl = todayTally(back ? listDay() : now());
  let title = w.menu[i], line = '';
  if (ui.view === 'today') {
    const all = tl.n && tl.done === tl.n && ui.scale === 'day' && !dayOff;
    title = all ? w.done : w.sun[ui.scale];
    line = back ? (tl.n ? `${tl.done} of ${tl.n} done yesterday` : '') : hz.left ? `${plural(hz.left, 'check-in')} to clear the haze${hz.bank && !isDay ? ` · ${hz.bank} XP saved` : ''}` : all ? 'Everything is done. The day is yours.' : tl.n ? `${tl.done} of ${tl.n} done today` : '';
  } else if (ui.view === 'plan') line = `${plural(liveHabits().length, 'habit')} · ${plural(liveGoals().filter(g => !reached(g)).length, 'goal')} in progress`;
  else { const c = clarity().pct; line = `Level ${totals().lvl}${c === null ? '' : ` · clarity ${c}%`}`; }
  return `<h1>${title}</h1><p class="sline">${esc(tc(line))}${isDay ? `<button class="daylink" data-a="dayoff" data-s="${back ? 0 : -1}">${back ? 'Back to Today' : 'See Yesterday'}</button>` : ''}</p>
    <div class="stabs${sec.subs.length === 2 ? ' two' : ''}" role="tablist">${sec.subs.map(([v, l]) => `<button role="tab" aria-selected="${v === cur}" data-a="sub" data-k="${sec.key}" data-s="${v}">${l}</button>`).join('')}</div>`;
}
let homeHtml = '';
function renderHome(t) {
  const L = World.layout(), w = words(), tl = todayTally(), hz = haze(), cl = clarity().pct, act = liveGoals().filter(g => !reached(g)).length;
  const lines = [tl.n ? `${tl.done} of ${tl.n} done` : 'Nothing due today', `${plural(liveHabits().length, 'habit')}, ${plural(act, 'goal')}`, cl === null ? `Day ${walkDay()}` : `Clarity ${cl}%`];
  const at = [L.sun, L.moon, L.star];
  const html = `<div class="lvl"><span>LEVEL</span><b id="lvl">${t.lvl}</b><small>${t.pts % PER_LEVEL} of ${PER_LEVEL} XP · Day ${walkDay()}</small>${hz.left ? `<small class="hz">${tc(`Haze has rolled in. ${plural(hz.left, 'check-in')} to clear it${hz.bank ? `, ${hz.bank} XP saved` : ''}`)}</small>` : ''}</div>`
    + VIEWS.map((v, i) => { const sec = SECTIONS[v], b = at[i], pos = L.wide ? `left:${b[0] - 150}px;top:${b[1] - b[2] * 1.45}px;width:300px;--drop:${L.doorY - b[1] + b[2] * 1.45}px` : `left:${b[0] - 56 * L.s}px;right:10px;top:${b[1] - 50 * L.s}px;--in:${112 * L.s}px`;
      return `<div class="door" data-i="${i}" style="${pos}"><button class="dmain" data-a="go" data-v="${v}"><b>${w.menu[i]}</b><small>${esc(tc(lines[i]))}</small></button>
        <div class="dsub${sec.subs.length === 2 ? ' two' : ''}">${sec.subs.map(([s, l]) => `<button data-a="go" data-v="${v}" data-k="${sec.key}" data-s="${s}">${l}</button>`).join('')}</div></div>`; }).join('');
  if (html !== homeHtml) { homeHtml = html; $('home').innerHTML = html; }   // leave it alone when nothing changed
}

// a long list gets the whole height of the screen; re-measured whenever the list, the fonts or the window change
let fitFor = '';
function fitList() {
  const vw = $('view'), box = vw.firstElementChild; if (!box || ui.view === 'home') return;
  const key = [vw.className, box.offsetHeight, innerHeight, $('head').offsetHeight].join(); if (key === fitFor) return; fitFor = key;
  const room = innerHeight - vw.getBoundingClientRect().top - innerHeight * (document.body.classList.contains('wide') ? 0.14 : 0.11);
  document.body.classList.toggle('long', box.offsetHeight + 50 > room);
}
if (window.ResizeObserver) { const ro = new ResizeObserver(() => fitList()); ro.observe($('view')); ro.observe($('head')); }
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitFor = ''; fitList(); });

// ---- render ----
const signedIn = () => !!(window.Sync && Sync.user());
let booted = false;
function render() {
  hazeMemo = null;
  const t = totals(), i = VIEWS.indexOf(ui.view), d = new Date(), L = World.layout();
  document.body.dataset.view = ui.view;
  document.body.classList.toggle('calm', isStill());
  document.body.classList.toggle('wide', L.wide);
  document.body.classList.toggle('flat', booted && !World.running());
  document.documentElement.style.setProperty('--stars', Math.max(0.12, 1 - 1.1 * haze().amount).toFixed(2));
  document.documentElement.style.setProperty('--head', Math.round(L.head[1] + L.head[2] * 1.36 + 12 * L.s) + 'px');
  $('dateLine').textContent = `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'short' })}`.toUpperCase();
  renderHome(t);
  { const l = ui.view === 'plan' && ui.plan === 'goals' ? 'New goal' : ui.view === 'plan' && ui.plan === 'cats' ? 'New subcategory' : 'New habit, task or goal'; $('addBtn').setAttribute('aria-label', l); $('addBtn').title = tc(l); }
  $('home').inert = i >= 0; $('section').inert = i < 0;
  if (i >= 0) {
    $('head').innerHTML = sectionHead();
    $('view').className = ui.view;
    $('view').innerHTML = `<div class="${ui.view === 'today' ? 'open' : 'glass'}">${ui.view === 'today' ? viewToday() : ui.view === 'plan' ? (ui.plan === 'goals' ? viewGoals() : ui.plan === 'cats' ? viewCats(t) : viewHabits()) : viewProgress(t)}</div>`;
    fitList();
    if (ui.view === 'progress' && ui.prog === 'journey') { const g = selectedJourney(); Trail.show($('trail'), g ? goalTrail(g, t) : lifeTrail(t)); }
  }
  if (!booted) { booted = true; World.boot({ state: worldState(t), habits: starList(), names: starNames(), focus: i, still: isStill(), onLayout: render }); }
  else { World.update(worldState(t), starList(), starNames()); World.focus(i); }
  peekBar();
  renderAccount();
  if (sheetState && (sheetState.type === 'detail' || sheetState.type === 'goal')) renderSheet();
}
// moving between the sky and a section; the phone's back button returns to the sky
function go(v, key, sub) {
  const was = ui.view;
  if (!peeking) peek = null;
  ui.view = v; if (key) ui[key] = sub; if (v !== 'today' || was === 'home') dayOff = 0;
  if (was === 'home' && v !== 'home') { clearTimeout(tidy); if (!(history.state && history.state.omt)) history.pushState({ omt: v }, ''); }
  render(); if (v !== 'home') $('view').scrollTop = 0;
  setTimeout(saveUi, 1600);
}
// The move starts at once; the browser's own history is tidied up after it, because that costs a frame or two.
let tidy = 0, quiet = false;
function goHome() {
  if (ui.view === 'home') return;
  go('home');
  clearTimeout(tidy); tidy = setTimeout(() => { if (ui.view === 'home' && history.state && history.state.omt) { quiet = true; history.back(); } }, 1900);
}
window.addEventListener('popstate', () => { if (quiet) { quiet = false; return; } clearTimeout(tidy); if (sheetState) closeSheet(); if (ui.view !== 'home') go('home'); });
const toTop = () => { $('view').scrollTop = 0; };

// ---- the daily reminder ----
// Settings are kept per device: the browser holds the subscription, Supabase holds when to send (see supabase/functions/nudge).
window.Remind = (() => {
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let busy = false, msg = '', bad = false;
  const get = async () => { if (!can) return null; const r = await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; };
  const say = (m, b) => { msg = m; bad = !!b; draw(); };
  const row = sub => { const j = sub.toJSON(); return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', at_min: ui.remindAt }; };
  const bytes = k => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function on() {
    if (busy) return; busy = true; say('Turning on…');
    try {
      if (await Notification.requestPermission() !== 'granted') { say('Notifications are blocked for this app. Allow them in your browser or phone settings, then try again.', true); return; }
      let key; try { key = await Sync.pushKey(); } catch (e) { say('Reminders aren\'t switched on in Supabase yet.', true); return; }
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('The app is still installing. Reload and try again.')), 8000))]);
      let sub = await reg.pushManager.getSubscription();
      if (sub && sub.options.applicationServerKey && String(new Uint8Array(sub.options.applicationServerKey)) !== String(bytes(key))) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
      await Sync.pushSave(row(sub)); ui.remind = true; saveUi(); say('');
    } catch (e) { say(`Couldn't turn it on: ${e.message || e}`, true); } finally { busy = false; draw(); }
  }
  async function off(quiet) {
    const sub = await get().catch(() => null);
    try { if (sub) { await Sync.pushRemove(sub.endpoint); await sub.unsubscribe(); } ui.remind = false; saveUi(); if (!quiet) say(''); }
    catch (e) { if (!quiet) say(`Couldn't turn it off: ${e.message || e}`, true); }
  }
  async function time(v) {
    const m = /^(\d\d):(\d\d)$/.exec(v); if (!m) return; ui.remindAt = m[1] * 60 + +m[2]; saveUi();
    if (!ui.remind) return;
    // a new time may still come today, so today counts as not yet sent
    try { const sub = await get(); if (sub) { await Sync.pushSave({ ...row(sub), last_day: null }); say('Saved.'); } } catch (e) { say(`Couldn't save the time: ${e.message || e}`, true); }
  }
  async function test() { say('Sending…'); try { const sub = await get(); if (!sub) throw new Error('Turn the reminder off and on again.'); await Sync.pushTest(sub.endpoint); say('Sent. It should arrive in a moment.'); } catch (e) { say(e.message || String(e), true); } }
  function draw() {
    const el = $('remind'); if (!el) return;
    const t = `${pad2(Math.floor(ui.remindAt / 60))}:${pad2(ui.remindAt % 60)}`, note = msg ? `<p class="empty-line${bad ? ' bad' : ''}" role="status">${esc(msg)}</p>` : '';
    if (!can) { el.innerHTML = `<p class="empty-line">${apple ? 'On an iPhone or iPad, add the app to your Home Screen first: in Safari, tap Share, then Add to Home Screen. Open it from there and come back to this page.' : 'This browser can\'t show reminders.'}</p>`; return; }
    if (!signedIn()) { el.innerHTML = '<p class="empty-line">Sign in below to get one reminder a day, listing what\'s still left.</p>'; return; }
    el.innerHTML = `<div class="remind"><label for="remindAt">Every day at</label><input id="remindAt" type="time" value="${t}"><button type="button" class="btn${ui.remind ? '' : ' solid'}" data-a="${ui.remind ? 'remoff' : 'remon'}" ${busy ? 'disabled' : ''}>${ui.remind ? 'Turn Off' : 'Turn On'}</button>${ui.remind ? '<button type="button" class="btn" data-a="remtest">Send a Test</button>' : ''}</div>
      <p class="empty-line">${ui.remind ? 'One reminder on this device, up to 15 minutes after that time. Nothing is sent on days when everything is done.' : 'One notification listing what\'s still left. Nothing is sent on days when everything is done.'}</p>${note}`;
  }
  return { on, off, time, test, draw };
})();
function settingsSheet() {
  $('sheetInner').innerHTML = `<div class="sheethead"><h2 id="sheetTitle">Settings</h2><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <p class="lab">TITLES</p>${seg('latin', [['1', 'LATIN'], ['0', 'ENGLISH']], ui.latin ? '1' : '0')}
    <p class="lab">MOTION</p>${seg('motion', [['auto', 'LIKE MY DEVICE'], ['on', 'ON'], ['off', 'OFF']], ui.motion)}
    <p class="empty-line">${ui.motion === 'auto' && deviceStill() ? 'Your device asks apps for less motion, so the sky is holding still. Choose On to see it move.' : isStill() ? 'The sky holds still and changes happen at once.' : 'The sky moves, and sparks fly when you check things off.'}</p>
    <p class="lab">GOAL BUILDINGS</p>${seg('build', [['surprise', 'SURPRISE ME'], ['choose', 'LET ME CHOOSE']], ui.build)}
    <p class="empty-line">${ui.build === 'choose' ? 'Pick the building when you add or edit a goal. It waits on the horizon of its journey.' : 'Each goal\'s building stays hidden in blowing sand until you arrive.'}</p>
    <p class="lab">DAILY REMINDER</p><div id="remind"></div>
    ${World.problem() ? `<p class="empty-line bad">${esc(World.problem())}</p>` : ''}
    ${World.fps() ? `<p class="empty-line">Last move: ${World.fps()} frames a second, longest gap ${World.worst()} ms, ${Math.round(World.quality().all * 100)}% sharpness.</p>` : ''}
    <section id="account" class="account"></section>`;
  Remind.draw(); renderAccount(true);
}
function renderAccount(force) {
  if (!force && $('remind') && document.activeElement !== $('remindAt')) Remind.draw();
  $('acctLink').setAttribute('aria-label', signedIn() ? 'Settings and account' : 'Settings and sign in');
  const el = $('account'); if (!el) return;
  if (!force && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // don't wipe what is being typed
  if (!window.Sync) { el.innerHTML = '<h2>ACCOUNT</h2><p class="status">Sign-in is unavailable while offline. Everything still saves on this device.</p>'; return; }
  const u = Sync.user();
  if (u) {
    el.innerHTML = `<h2>ACCOUNT</h2><p>Signed in as <b>${esc(u.email || Sync.name())}</b></p>
      <p class="status">${esc(Sync.status() || 'Your habits are backed up to your account.')}</p>
      <div class="btns"><button class="btn" id="signOut">Sign out</button></div>`;
  } else {
    el.innerHTML = `<h2>ACCOUNT</h2><p class="status">Saved on this device. Sign in to sync between your phone and computer.</p>
      <form id="authForm"><input id="email" type="email" placeholder="Email" autocomplete="email" required>
      <input id="pw" type="password" placeholder="Password (6+ characters)" autocomplete="current-password" minlength="6">
      <div class="btns" style="flex-basis:100%"><button class="btn solid" data-k="in">Sign in</button><button class="btn" data-k="up">Create account</button><button class="btn" data-k="link">Email me a link</button></div></form>
      <p class="status" id="authStatus">${Sync.authMsg()}</p>`;
  }
}

// ---- toast ----
let undoFn = null, toastT = null, toastWait = 0;
function toast(msg, undo) {
  if (toastWait) { const w = toastWait; toastWait = 0; $('toast').hidden = true; clearTimeout(toastT); toastT = setTimeout(() => toast(msg, undo), w); return; }   // let the spark land first
  $('toastMsg').textContent = msg;
  undoFn = undo || null;
  $('undo').hidden = !undo;
  $('toast').hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { $('toast').hidden = true; undoFn = null; }, undo ? 6000 : 3200);
}
$('undo').addEventListener('click', () => { const f = undoFn; $('toast').hidden = true; undoFn = null; if (f) f(); });

// ---- actions ----
function setUnits(h, day, n) {
  if (!db.checks[h.id]) db.checks[h.id] = {};
  db.checks[h.id][day] = { n, at: nowIso() };
}
function toggle(id, at) {
  const h = db.habits.find(x => x.id === id); if (!h) return;
  const before = totals(), hz0 = haze(), had = h.kind === 'habit' ? firsts(h).length : 0;
  let bonus = false;
  if (h.kind === 'task') {
    h.done = !h.done; h.doneDay = h.done ? today() : null; h.legacy = false; h.at = nowIso();
  } else {
    const td = dstr(listDay()), u = units(h, td), cap = dayCap(h), wasMet = met(h, listDay());
    setUnits(h, td, u < cap ? u + 1 : 0);
    if (u < cap && td < (h.start || td)) { h.start = td; h.at = nowIso(); }
    bonus = u < cap && !wasMet && met(h, listDay()) && h.period !== 'day' && h.mode !== 'once';
  }
  const newly = checkGoals();
  save();
  const after = totals(), gained = after.pts - before.pts, c = cat(h.cat);
  const hz1 = haze();
  if (h.kind === 'habit' && celebrate(h, had, at ? at[0] : innerWidth / 2, at ? at[1] : innerHeight * .8)) { toastWait = 0; if (newly.length) setTimeout(() => toast(reachedMsg(newly)), 7600); render(); return 'milestone'; }
  if (newly.length) { toast(reachedMsg(newly)); render(); return; }
  if (hz0.left && !hz1.left) { toast(gained > 0 ? `The haze has cleared. +${gained} XP landed.` : 'The haze has cleared.'); render(); return; }
  if (hz1.left) { if (hz1.left < hz0.left) toast(`${plural(hz1.left, 'check-in')} until the haze clears · ${hz1.bank} XP saved`); render(); return; }
  const fed = h.kind === 'habit' && units(h, dstr(listDay())) > 0 ? goalsFor(h).filter(g => g.type === 'count' && !reached(g)) : [];
  const bc = before.cats.find(x => x.id === c.id), ac = after.cats.find(x => x.id === c.id);
  if (after.lvl > before.lvl) toast(`Level up. You're level ${after.lvl}.`);
  else if (ac && bc && ac.lvl > bc.lvl) toast(`${c.name} reached level ${ac.lvl}.`);
  else if (gained > 0 && fed.length) { const g = fed[0], p = goalProgress(g); toast(`+${gained} XP · +1 toward ${g.name} · ${p.cur} of ${p.tgt}`); }
  else if (gained > 0) toast(`+${gained} XP · ${c.name}${bonus ? ` · ${h.period} complete` : ''}${h.kind === 'habit' && streak(h) > 1 ? ` · ${plural(streak(h), unitWord(h))} in a row` : ''}`);
  render();
}
function remove(id) {
  const h = db.habits.find(x => x.id === id); if (!h) return;
  h.del = true; h.at = nowIso(); save(); closeSheet(); render();
  toast(`Deleted “${h.name}”`, () => { h.del = false; h.at = nowIso(); save(); render(); });
}
function togglePause(id) {
  const h = db.habits.find(x => x.id === id); if (!h) return;
  h.pauses = h.pauses || [];
  const open = h.pauses.find(p => !p.to);
  if (open) { open.to = dstr(addDays(now(), -1)); if (open.to < open.from) h.pauses = h.pauses.filter(p => p !== open); }
  else h.pauses.push({ from: today(), to: null });
  h.at = nowIso(); save(); render();
  toast(open ? `${h.name} is back on.` : `${h.name} is paused. Its streak is safe until you resume.`);
}

// ---- sheets: new / edit / detail ----
let sheetState = null;
function openSheet(st) {
  sheetState = st; $('sheet').hidden = false; document.body.classList.add('locked'); renderSheet(); $('sheet').scrollTop = 0;
  setTimeout(() => { const f = $('sheet').querySelector('[autofocus]'); if (f && matchMedia('(hover: hover)').matches) f.focus(); }, 30);
}
function closeSheet() { sheetState = null; $('sheet').hidden = true; document.body.classList.remove('locked'); }
function blankForm(kind) {
  return { kind: kind || 'habit', name: '', cat: liveCats()[0] ? liveCats()[0].id : 'mind', period: 'day', mode: 'once', target: 3, days: [], newCat: false, catName: '', catPar: ['mind'],
    goals: [], gtype: 'count', gtarget: 20, unit: '', deadline: '', links: [], steps: [], stepName: '', stepDue: '', build: '' };
}

function renderSheet() {
  const s = sheetState; if (!s) return;
  if (s.type === 'form') renderForm(s); else if (s.type === 'goal') renderGoal(s); else if (s.type === 'cat') catSheet(s); else if (s.type === 'look') lookSheet(s); else if (s.type === 'settings') settingsSheet(); else if (s.type === 'note') noteSheet(s); else if (s.type === 'nova') novaSheet(s); else renderDetail(s);
}
function seg(name, opts, val) {
  return `<div class="seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === val}" data-f="${esc(name)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
}
function renderForm(s) {
  const f = s.f, edit = !!s.id;
  const catChips = liveCats().map(c => `<button type="button" class="chip${f.cat === c.id && !f.newCat ? ' on' : ''}" data-f="cat" data-v="${esc(c.id)}" style="--c:${esc(c.color)}"><i></i>${esc(c.name)}</button>`).join('')
    + `<button type="button" class="chip dashed${f.newCat ? ' on' : ''}" data-f="newCat" data-v="1">+ New Subcategory</button>`;
  const newCat = f.newCat ? `<div class="newcat"><input id="fCatName" placeholder="Name, e.g. Reading" maxlength="20" value="${esc(f.catName)}" aria-label="New subcategory name">
      <p class="lab">BELONGS TO (ONE OR TWO)</p>${parentPick(f.catPar, 'catPar')}</div>` : '';
  let how = '';
  if (f.kind === 'habit') {
    const per = f.period;
    const modes = [['once', f.period === 'day' ? 'Every day' : `Once a ${per}`], ['count', 'A number of times']];
    if (f.period !== 'day') modes.push(['days', 'On set days']);
    const mode = f.period === 'day' && f.mode === 'days' ? 'once' : f.mode;
    const dayPick = f.period === 'week'
      ? `<div class="daypick">${WD1.map((l, i) => `<button type="button" class="day${f.days.includes(i) ? ' on' : ''}" data-f="day" data-v="${i}" aria-label="${WD[i]}" aria-pressed="${f.days.includes(i)}">${l}</button>`).join('')}</div>`
      : `<div class="daypick month">${Array.from({ length: 31 }, (_, i) => i + 1).map(n => `<button type="button" class="day${f.days.includes(n) ? ' on' : ''}" data-f="day" data-v="${n}" aria-pressed="${f.days.includes(n)}">${n}</button>`).join('')}</div>`;
    how = `<p class="lab">REPEATS</p>${seg('period', [['day', 'DAILY'], ['week', 'WEEKLY'], ['month', 'MONTHLY']], f.period)}
      <p class="lab">HOW IT COUNTS</p>
      <div class="opts">${modes.map(([v, l]) => `<div class="opt${mode === v ? ' on' : ''}"><button type="button" class="optbtn" role="radio" aria-checked="${mode === v}" data-f="mode" data-v="${v}"><i></i>${esc(l)}</button>
        ${v === 'count' && mode === 'count' ? `<span class="stepper"><button type="button" data-f="target" data-v="-1" aria-label="Fewer">−</button><b>${f.target}</b><button type="button" data-f="target" data-v="1" aria-label="More">+</button><small>a ${per}</small></span>` : ''}
        ${v === 'days' && mode === 'days' ? dayPick : ''}</div>`).join('')}</div>`;
  }
  if (f.kind === 'habit') {
    const gs = liveGoals().filter(g => !reached(g) && g.type !== 'streak');
    if (gs.length) how += `<p class="lab">SUPPORTS A GOAL</p><div class="chips">${gs.map(g => `<button type="button" class="chip${f.goals.includes(g.id) ? ' on' : ''}" data-f="goal" data-v="${esc(g.id)}" style="--c:${esc(cat(g.cat).color)}"><i></i>${esc(g.name)}</button>`).join('')}</div>`;
  }
  if (f.kind === 'goal') {
    const hs = liveHabits();
    const habitChips = (field, sel) => hs.length ? `<div class="chips">${hs.map(h => `<button type="button" class="chip${sel.includes(h.id) ? ' on' : ''}" data-f="${field}" data-v="${esc(h.id)}" style="--c:${esc(cat(h.cat).color)}"><i></i>${esc(h.name)}</button>`).join('')}</div>` : '<p class="empty-line">No habits yet. You can link one later.</p>';
    how = `<p class="lab">KIND OF GOAL</p>${seg('gtype', [['count', 'COUNT UP'], ['steps', 'STEPS'], ['streak', 'STREAK']], f.gtype)}`;
    if (f.gtype === 'count') how += `<p class="empty-line">Reach a number. Each check-in of a linked habit adds 1, and you can log extra progress by hand.</p>
      <div class="row2"><label class="field"><span class="lab">TARGET</span><input id="gTarget" type="number" inputmode="numeric" min="1" max="100000" value="${f.gtarget}"></label>
      <label class="field"><span class="lab">OF WHAT (OPTIONAL)</span><input id="gUnit" maxlength="20" placeholder="sessions, books…" value="${esc(f.unit)}"></label></div>
      <p class="lab">COUNTS CHECK-INS FROM</p>${habitChips('link', f.links)}`;
    if (f.gtype === 'steps') how += `<p class="empty-line">A checklist to work through, each step with an optional date. Linked habits show how well you're keeping up.</p>
      <ul class="list slim steps">${f.steps.map((st, i) => `<li><span class="t"><span class="name">${esc(st.name)}</span>${st.due ? `<small>by ${esc(pday(st.due).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</small>` : ''}</span><button type="button" class="mini ghost" data-f="rmstep" data-v="${i}" aria-label="Remove step">×</button></li>`).join('')}</ul>
      <div class="row2 stepadd"><input id="gStepName" placeholder="Add a step, e.g. Run 10 km" maxlength="60" value="${esc(f.stepName)}" aria-label="Step name"><input id="gStepDue" type="date" value="${esc(f.stepDue)}" aria-label="Step date (optional)"><button type="button" class="btn" data-f="addstep" data-v="1">ADD</button></div>
      <p class="lab">HABITS THAT HELP</p>${habitChips('link', f.links)}`;
    if (f.gtype === 'streak') how += `<p class="empty-line">Keep one habit going a number of times in a row.</p>
      <p class="lab">WHICH HABIT</p>${habitChips('one', f.links.slice(0, 1))}
      <label class="field"><span class="lab">IN A ROW</span><input id="gTarget" type="number" inputmode="numeric" min="1" max="10000" value="${f.gtarget}"></label>`;
    if (f.gtype !== 'streak') how += `<label class="field"><span class="lab">DEADLINE (OPTIONAL)</span><input id="gDeadline" type="date" value="${esc(f.deadline)}"></label>`;
  }
  if (f.kind === 'goal' && ui.build === 'choose') how += `<p class="lab">THE BUILDING AT THE END</p><div class="kinds"><button type="button" class="kind${f.build ? '' : ' on'}" data-f="build" data-v="" aria-pressed="${!f.build}"><span class="qm" aria-hidden="true">?</span><span>Surprise Me</span></button>${KINDS.map(([k, l], i) => `<button type="button" class="kind${f.build === k ? ' on' : ''}" data-f="build" data-v="${k}" aria-pressed="${f.build === k}">${icon(i, cat(f.cat).color)}<span>${tc(l.toLowerCase())}</span></button>`).join('')}</div>`;
  const xpLine = f.kind === 'goal' ? `+${GOAL_XP} XP when you reach it${f.gtype === 'steps' ? `, plus +${XP_CHECK} for each step` : ''}.` : f.kind === 'habit'
    ? `+${XP_CHECK} XP each time${f.period !== 'day' && f.mode !== 'once' ? `, plus a +${XP_BONUS} bonus for every full ${f.period}` : ''}.`
    : `+${XP_CHECK} XP when it's done.`;
  $('sheetInner').innerHTML = `<form id="habitForm" novalidate>
    <div class="sheethead"><h2 id="sheetTitle">${edit ? 'Edit' : 'New'} ${tc(f.kind)}</h2><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    ${edit ? '' : seg('kind', [['habit', 'HABIT'], ['task', 'TASK'], ['goal', 'GOAL']], f.kind)}
    <label class="field"><span class="lab">NAME</span><input id="fName" value="${esc(f.name)}" maxlength="80" placeholder="${f.kind === 'task' ? 'e.g. Email advisor' : f.kind === 'goal' ? 'e.g. Strong by summer' : 'e.g. Read 20 pages'}" autofocus autocomplete="off"></label>
    <p class="lab">CATEGORY</p><div class="chips">${catChips}</div>${newCat}
    ${how}
    <p class="xpnote">${xpLine}</p>
    <p class="formerr" id="formErr" role="alert"></p>
    <button class="btn solid wide">${edit ? 'SAVE' : 'ADD ' + (f.kind === 'task' ? 'TASK' : f.kind.toUpperCase())}</button>
  </form>`;
}
function readFields() {
  if (!sheetState || !sheetState.f) return;
  const el = $('fName'); if (el) sheetState.f.name = el.value;
  const c = $('fCatName'); if (c) sheetState.f.catName = c.value;
  const v = id => { const e = $(id); return e ? e.value : null; };
  const f = sheetState.f;
  if (v('gTarget') !== null) f.gtarget = Math.max(1, parseInt(v('gTarget'), 10) || 1);
  if (v('gUnit') !== null) f.unit = v('gUnit');
  if (v('gDeadline') !== null) f.deadline = v('gDeadline');
  if (v('gStepName') !== null) { f.stepName = v('gStepName'); f.stepDue = v('gStepDue') || ''; }
}
function formClick(btn) {
  const s = sheetState, f = s.f, k = btn.dataset.f, v = btn.dataset.v;
  readFields();
  if (k === 'kind') f.kind = v;
  else if (k === 'cat') { f.cat = v; f.newCat = false; }
  else if (k === 'newCat') f.newCat = true;
  else if (k === 'catPar') f.catPar = flip(f.catPar, v);
  else if (k === 'period') { f.period = v; f.days = []; if (v === 'day' && f.mode === 'days') f.mode = 'once'; }
  else if (k === 'mode') f.mode = v;
  else if (k === 'target') f.target = Math.max(1, Math.min(99, f.target + Number(v)));
  else if (k === 'day') { const n = Number(v); f.days = f.days.includes(n) ? f.days.filter(x => x !== n) : [...f.days, n]; }
  else if (k === 'goal') f.goals = f.goals.includes(v) ? f.goals.filter(x => x !== v) : [...f.goals, v];
  else if (k === 'gtype') { f.gtype = v; if (v === 'streak') f.links = f.links.slice(0, 1); }
  else if (k === 'link') f.links = f.links.includes(v) ? f.links.filter(x => x !== v) : [...f.links, v];
  else if (k === 'one') f.links = f.links[0] === v ? [] : [v];
  else if (k === 'build') f.build = v;
  else if (k === 'addstep') { if (f.stepName.trim()) { f.steps.push({ id: uid(), name: f.stepName.trim(), due: f.stepDue || null, done: false }); f.stepName = ''; f.stepDue = ''; } }
  else if (k === 'rmstep') f.steps.splice(Number(v), 1);
  const y = $('sheet').scrollTop;
  renderForm(s);
  $('sheet').scrollTop = y;
}
function submitForm() {
  readFields();
  const s = sheetState, f = s.f;
  const err = m => { $('formErr').textContent = m; };
  if (!f.name.trim()) return err('Give it a name.');
  if (f.kind === 'habit' && f.mode === 'days' && !f.days.length) return err('Pick at least one day.');
  if (f.kind === 'goal') {
    if (f.gtype === 'steps' && f.stepName.trim()) { f.steps.push({ id: uid(), name: f.stepName.trim(), due: f.stepDue || null, done: false }); f.stepName = ''; }
    if (f.gtype === 'steps' && !f.steps.length) return err('Add at least one step.');
    if (f.gtype === 'streak' && !f.links.length) return err('Pick the habit to keep going.');
  }
  let catId = f.cat;
  if (f.newCat) {
    const nm = f.catName.trim(); if (!nm) return err('Name the new subcategory, or pick one above.');
    if (!f.catPar.length) return err('Choose which category the new one belongs to.');
    const c = { id: uid(), name: nm, color: LIGHT[ROOTS.indexOf(f.catPar[0])], shape: KINDS[subCats().length % KINDS.length][0], parents: f.catPar.slice(), at: nowIso() };
    db.cats.push(c); catId = c.id;
  }
  if (f.kind === 'goal') return saveGoal(s, f, catId);
  let hid = s.id;
  if (s.id) {
    const h = db.habits.find(x => x.id === s.id);
    Object.assign(h, { name: f.name.trim(), cat: catId, at: nowIso() });
    if (h.kind === 'habit') Object.assign(h, { period: f.period, mode: f.mode, target: f.target, days: f.days.slice().sort((a, b) => a - b) });
    linkGoals(h.id, f.goals); save(); closeSheet(); render(); toast('Saved.');
  } else {
    const h = { id: uid(), kind: f.kind, name: f.name.trim(), cat: catId, ts: Date.now(), at: nowIso() };
    if (f.kind === 'habit') Object.assign(h, { period: f.period, mode: f.mode, target: f.target, days: f.days.slice().sort((a, b) => a - b), start: today(), pauses: [] });
    else Object.assign(h, { done: false, doneDay: null });
    db.habits.push(h); linkGoals(h.id, f.goals); save(); closeSheet();
    render();
    toast(f.kind === 'task' ? 'Task added.' : `Habit added: ${describe(h).toLowerCase()}.`);
  }
}
function linkGoals(hid, ids) {
  for (const g of liveGoals()) {
    if (g.type === 'streak') continue;
    const has = (g.links || []).includes(hid), want = ids.includes(g.id);
    if (has !== want) { g.links = want ? [...(g.links || []), hid] : g.links.filter(x => x !== hid); g.at = nowIso(); }
  }
}
function saveGoal(s, f, catId) {
  const fields = { name: f.name.trim(), cat: catId, type: f.gtype, target: f.gtarget, unit: f.unit.trim(), deadline: f.gtype === 'streak' ? null : (f.deadline || null),
    links: f.links.slice(), steps: f.steps.map(x => ({ ...x })), build: f.build || null, at: nowIso() };
  db.goals = db.goals || [];
  let g;
  if (s.id) { g = db.goals.find(x => x.id === s.id); Object.assign(g, fields); if (goalProgress(g).cur < goalProgress(g).tgt) g.doneAt = null; }
  else { g = { id: uid(), ...fields, manual: {}, start: today(), doneAt: null }; db.goals.push(g); }
  const newly = checkGoals();
  save(); closeSheet(); render();
  toast(newly.length ? reachedMsg(newly) : s.id ? 'Saved.' : 'Goal added.');
}
function renderGoal(s) {
  const g = liveGoals().find(x => x.id === s.id);
  if (!g) { closeSheet(); return; }
  const c = cat(g.cat), col = esc(c.color), { cur, tgt } = goalProgress(g), pct = Math.min(100, Math.round(cur / tgt * 100));
  const p = pace(g), mo = momentum(g);
  const big = g.type === 'steps' ? `${cur}<small>/${tgt}</small>` : `${cur}<small>/${tgt}</small>`;
  const label = g.type === 'steps' ? 'STEPS DONE' : g.type === 'streak' ? 'IN A ROW' : (g.unit ? g.unit.toUpperCase() : 'SO FAR');
  const hs = (g.links || []).map(habitById).filter(Boolean);
  const steps = g.type === 'steps' ? `<p class="lab">STEPS</p><ul class="list slim">${(g.steps || []).map(st => `<li class="${st.done ? 'done' : ''}">
      <button class="chk" data-a="gstep" data-g="${esc(g.id)}" data-s="${esc(st.id)}" aria-label="${st.done ? 'Undo' : 'Done'}: ${esc(st.name)}"><i style="${st.done ? `background:${col};border-color:${col}` : `border-color:${col}`}">${st.done ? CHECK : ''}</i></button>
      <span class="t"><span class="name">${esc(st.name)}</span>${st.due ? `<small class="${!st.done && st.due < today() ? 'bad' : ''}">by ${esc(pday(st.due).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</small>` : ''}</span></li>`).join('')}</ul>` : '';
  const fuel = `<p class="lab">${g.type === 'count' ? 'COUNTING CHECK-INS FROM' : g.type === 'streak' ? 'THE HABIT' : 'FUELED BY YOUR HABITS'}</p>
    ${hs.length ? `<ul class="list slim">${hs.map(h => `<li><i class="sw" style="background:${esc(cat(h.cat).color)}"></i><button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}</span><small>${esc(describe(h))}</small></button><span class="tag" style="color:${esc(cat(h.cat).color)}">${streak(h) ? tc(plural(streak(h), unitWord(h))) : '—'}</span></li>`).join('')}</ul>` : ''}
    ${g.type !== 'streak' && !reached(g) ? `<button class="btn" data-a="goalhabit" data-id="${esc(g.id)}">+ Add a Habit for This Goal</button>` : ''}`;
  $('sheetInner').innerHTML = `<div class="sheethead"><div><div class="lab" style="color:${col}">${esc(c.name.toUpperCase())} · ${g.type === 'count' ? 'COUNT UP' : g.type.toUpperCase()} GOAL</div><h2 id="sheetTitle">${esc(g.name)}</h2></div><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <div class="bigstreak"><b style="color:${col}">${big}</b><span>${esc(label)}</span></div>
    <div class="bar big"><i style="width:${pct}%;background:${col}"></i></div>
    <p class="goalstatus">${reached(g) ? `Reached on ${esc(pday(g.doneAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }))}. +${GOAL_XP} XP.` : `${esc(g.type === 'streak' ? 'Keep the streak going.' : tc(timeLeft(g)))}${p ? ` · <span class="${p.bad ? 'bad' : ''}">${esc(tc(p.txt))}</span>` : ''}${mo !== null ? ` · Habits ${mo}% Kept Lately` : ''}`}</p>
    ${g.type === 'count' && !reached(g) ? `<div class="btns"><button class="btn" data-a="gplus" data-id="${esc(g.id)}">+1 BY HAND</button><span class="empty-line" style="align-self:center">For progress that isn't a habit check-in.</span></div>` : ''}
    ${steps}${fuel}
    <div class="btns end"><button type="button" class="btn" data-a="gjourney" data-id="${esc(g.id)}">See Its Journey</button><button type="button" class="btn" data-a="gdelete" data-id="${esc(g.id)}">Delete</button><button type="button" class="btn solid" data-a="gedit" data-id="${esc(g.id)}">Edit</button></div>`;
}
function renderDetail(s) {
  const h = db.habits.find(x => x.id === s.id);
  if (!h || h.del || h.kind !== 'habit') { closeSheet(); return; }
  const c = cat(h.cat), col = esc(c.color);
  const st = streak(h), b = best(h);
  const m = s.month ? pday(s.month + '-01') : new Date(now().getFullYear(), now().getMonth(), 1);
  const [ms, me] = range('month', m);
  let cells = '';
  for (let i = 0; i < (ms.getDay() + 6) % 7; i++) cells += '<span></span>';
  for (const d of eachDay(ms, me)) {
    const k = dstr(d), u = units(h, k), fut = d > now(), sch = scheduled(h, d);
    const cls = u >= dayCap(h) ? 'on' : u > 0 ? 'part' : fut ? 'fut' : (sch && (h.mode === 'days' || h.period === 'day') && k >= (h.start || '')) ? 'miss' : '';
    cells += `<button type="button" class="cd ${cls}${k === today() ? ' now' : ''}${k < yesterday() ? ' locked' : ''}" data-a="day" data-d="${k}" ${fut || k < yesterday() ? 'disabled' : ''} aria-label="${esc(d.toLocaleDateString())}${u ? ', done' : ''}">${d.getDate()}</button>`;
  }
  let k30 = 0, n30 = 0;
  for (let d = range(h.period, addDays(now(), -29))[0]; d <= now(); d = next(h.period, d)) { if (!started(h, d) || paused(h, d) || (h.period === 'day' && dstr(d) < h.start) || (range(h.period, d)[1] >= now() && !met(h, d))) continue; n30++; if (met(h, d)) k30++; }
  const rs = rootsOf(h.cat), feeds = [...(isRoot(c) || !rs.length ? [] : [`your ${c.name} ${KINDS[kindOf(c)][1].toLowerCase()}`]), ...rs.map(i => rootCats()[i].name)];
  const pm = new Date(m.getFullYear(), m.getMonth() - 1, 1), nm = new Date(m.getFullYear(), m.getMonth() + 1, 1);
  $('sheetInner').innerHTML = `<div class="sheethead"><div><div class="lab" style="color:${col}">${esc(c.name.toUpperCase())} · ${esc(describe(h).toUpperCase())}</div><h2 id="sheetTitle">${esc(h.name)}</h2></div><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <div class="bigstreak"><b style="color:${col}">${st}</b><span>${esc((st === 1 ? unitWord(h) : unitWord(h) + 's').toUpperCase())} IN A ROW${isPaused(h) ? ' · PAUSED' : ''}</span></div>
    <div class="stats3"><div><b>${b}</b><small>Best Streak</small></div><div><b>${totalChecks(h)}</b><small>Times Done</small></div><div><b>+${habitXp(h)}</b><small>XP Earned</small></div></div>
    <div class="kept"><span>${n30 ? tc(`Kept ${k30} of the last ${plural(n30, unitWord(h))}`) : 'Your record starts with the first check-in'}</span><span class="bar"><i style="width:${n30 ? Math.round(k30 / n30 * 100) : 0}%;background:${col}"></i></span></div>
    ${feeds.length ? `<p class="raises" style="--c:${col}">Raises ${esc(feeds.length > 2 ? `${feeds.slice(0, -1).join(', ')} and ${feeds[feeds.length - 1]}` : feeds.join(' and '))}</p>` : ''}
    <p class="lab">MILESTONES</p><ol class="marks" style="--c:${col}">${[...STREAK_MARKS, ...firsts(h).filter(x => x.n > 365).map(x => x.n)].map(n => { const f = firsts(h).find(x => x.n === n); return `<li class="${f ? 'on' : ''}"><b>${n}</b><span>${markName(n)}</span><small>${f ? esc(shortDay(f.day)) : `${esc(unitWord(h))}s`}</small></li>`; }).join('')}</ol>
    <div class="calhead"><button type="button" class="mini" data-a="month" data-m="${pm.getFullYear()}-${pad2(pm.getMonth() + 1)}" aria-label="Previous month">‹</button>
      <span class="lab">${esc(m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }).toUpperCase())}</span>
      <button type="button" class="mini" data-a="month" data-m="${nm.getFullYear()}-${pad2(nm.getMonth() + 1)}" ${nm > now() ? 'disabled' : ''} aria-label="Next month">›</button></div>
    <div class="cal" style="--c:${col}"><span class="wd">M</span><span class="wd">T</span><span class="wd">W</span><span class="wd">T</span><span class="wd">F</span><span class="wd">S</span><span class="wd">S</span>${cells}</div>
    <p class="empty-line">You can still change today and yesterday. Earlier days are set in stone.</p>
    ${goalsFor(h).length ? `<p class="lab">FEEDS ${goalsFor(h).length > 1 ? 'THESE GOALS' : 'THIS GOAL'}</p><div class="chips">${goalsFor(h).map(g => `<button type="button" class="chip" data-a="goal" data-id="${esc(g.id)}" style="--c:${esc(cat(g.cat).color)}"><i></i>${esc(g.name)}${reached(g) ? ' ✓' : ` · ${goalProgress(g).cur}/${goalProgress(g).tgt}`}</button>`).join('')}</div>` : ''}
    <div class="btns end"><button type="button" class="btn" data-a="delete" data-id="${esc(h.id)}">Delete</button><button type="button" class="btn" data-a="pause" data-id="${esc(h.id)}">${isPaused(h) ? 'Resume' : 'Pause'}</button><button type="button" class="btn solid" data-a="edit" data-id="${esc(h.id)}">Edit</button></div>`;
}
function toggleDay(id, day) {
  const h = db.habits.find(x => x.id === id); if (!h) return;
  if (day < yesterday() || day > today()) return;
  const u = units(h, day), cap = dayCap(h), had = firsts(h).length;
  setUnits(h, day, u < cap ? u + 1 : 0);
  if (u < cap && day < (h.start || day)) { h.start = day; h.at = nowIso(); }  // filling in days before the habit was added
  const newly = checkGoals();
  save(); if (celebrate(h, had, innerWidth / 2, innerHeight * .8)) closeSheet(); render();
  if (newly.length) toast(reachedMsg(newly));
}

// ---- events ----
document.addEventListener('click', e => {
  if (e.target.closest('#mile')) { hideMile(); return; }
  if (e.target.id === 'sheet') { closeSheet(); return; }
  if (e.target.id === 'signOut') { Sync.signOut(); return; }
  if (e.target.closest('#acctLink')) { openSheet({ type: 'settings' }); return; }
  if (e.target.closest('#back')) { goHome(); return; }
  const b = e.target.closest('[data-a],[data-f],[data-look]');
  if (!b) return;
  if (b.dataset.look) { setLook(b.dataset.look, b.dataset.v); return; }
  if (b.dataset.f && sheetState && sheetState.type === 'form') { e.preventDefault(); formClick(b); return; }
  if (b.dataset.f && sheetState && sheetState.type === 'cat') {
    e.preventDefault(); sheetState.f.name = $('cName').value;
    if (b.dataset.f === 'cpar') sheetState.f.parents = flip(sheetState.f.parents, b.dataset.v); else sheetState.f.shape = b.dataset.v;
    const y = $('sheet').scrollTop; catSheet(sheetState); $('sheet').scrollTop = y; return;
  }
  if (b.dataset.f && sheetState && sheetState.type === 'settings') {
    if (b.dataset.f === 'latin') ui.latin = b.dataset.v === '1'; else if (b.dataset.f === 'build') ui.build = b.dataset.v; else { ui.motion = b.dataset.v; World.still(isStill()); }
    saveUi(); render(); settingsSheet(); return;
  }
  if (b.dataset.a === 'go') { go(b.dataset.v, b.dataset.k, b.dataset.s); return; }
  if (b.dataset.a === 'sub') { ui[b.dataset.k] = b.dataset.s; dayOff = 0; saveUi(); render(); toTop(); return; }
  if (b.dataset.a === 'dayoff') { dayOff = Number(b.dataset.s); render(); return; }
  const a = b.dataset.a, id = b.dataset.id;
  if (a === 'tog') {
    const h = db.habits.find(x => x.id === id), box = b.getBoundingClientRect(), n = h ? (h.kind === 'task' ? +h.done : units(h, dstr(listDay()))) : 0;
    toastWait = h && World.running() && !isStill() ? 1500 : 0;
    const big = toggle(id, [box.left + box.width / 2, box.top + box.height / 2]) === 'milestone'; toastWait = 0;
    if (!big && h && (h.kind === 'task' ? +h.done : units(h, dstr(listDay()))) > n) World.spark(box.left + box.width / 2, box.top + box.height / 2, rootsOf(h.cat));
  }
  else if (a === 'open') { const h = db.habits.find(x => x.id === id); if (h && h.kind === 'habit') openSheet({ type: 'detail', id }); }
  else if (a === 'journey') { ui.journey = id; saveUi(); render(); toTop(); }
  else if (a === 'gjourney') { ui.journey = id; closeSheet(); go('progress', 'prog', 'journey'); }
  // the one + button makes whatever the open page holds
  else if (b.id === 'addBtn' && ui.view === 'plan' && ui.plan === 'goals') openSheet({ type: 'form', f: blankForm('goal') });
  else if (b.id === 'addBtn' && ui.view === 'plan' && ui.plan === 'cats') openSheet({ type: 'cat', f: { name: '', shape: KINDS[subCats().length % KINDS.length][0], parents: [] } });
  else if (a === 'look') openSheet({ type: 'look', id });
  else if (a === 'seeland') { closeSheet(); goHome(); }
  else if (a === 'new') openSheet({ type: 'form', f: blankForm() });
  else if (a === 'close') closeSheet();
  else if (a === 'note') openSheet({ type: 'note', id, k: b.dataset.k });
  else if (a === 'rmnote') saveNote('');
  else if (a === 'remon') Remind.on();
  else if (a === 'remoff') Remind.off();
  else if (a === 'remtest') Remind.test();
  else if (a === 'novasheet') openSheet({ type: 'nova' });
  else if (a === 'giftpick') { sheetState.gift = id; const y = $('sheet').scrollTop; renderSheet(); $('sheet').scrollTop = y; const b2 = $('sheetInner').querySelector(`[data-a=giftpick][data-id="${id}"]`); if (b2) b2.focus({ preventScroll: true }); }
  else if (a === 'peek') startPeek(id, +b.dataset.n);
  else if (a === 'peeknext') nextPeek();
  else if (a === 'peekend') endPeek();
  else if (a === 'nova') beginNova(sheetState.gift);
  else if (a === 'chron') { chronAll = !chronAll; const y = $('view').scrollTop; render(); $('view').scrollTop = y; }
  else if (a === 'edit') {
    const h = db.habits.find(x => x.id === id);
    openSheet({ type: 'form', id, f: { ...blankForm(h.kind), name: h.name, cat: h.cat, period: h.period || 'day', mode: h.mode || 'once', target: h.target || 3, days: (h.days || []).slice(), goals: goalsFor(h).map(g => g.id) } });
  }
  else if (a === 'delete') remove(id);
  else if (a === 'pause') togglePause(id);
  else if (a === 'day') toggleDay(sheetState.id, b.dataset.d);
  else if (a === 'month') { sheetState.month = b.dataset.m; renderSheet(); }
  else if (a === 'newcat') openSheet({ type: 'cat', f: { name: '', shape: KINDS[subCats().length % KINDS.length][0], parents: id ? [id] : [] } });
  else if (a === 'editcat') { const c = db.cats.find(x => x.id === id); openSheet({ type: 'cat', id, f: { name: c.name, shape: KINDS[kindOf(c)][0], parents: (c.parents || []).slice() } }); }
  else if (a === 'newgoal') openSheet({ type: 'form', f: blankForm('goal') });
  else if (a === 'goal') {
    openSheet({ type: 'goal', id });
  }
  else if (a === 'goalhabit') { const g = liveGoals().find(x => x.id === id); openSheet({ type: 'form', f: { ...blankForm('habit'), cat: g.cat, goals: [g.id] } }); }
  else if (a === 'gplus') {
    const g = liveGoals().find(x => x.id === id); g.manual = g.manual || {}; const k = today();
    g.manual[k] = (g.manual[k] | 0) + 1; g.at = nowIso();
    const newly = checkGoals(); save(); render();
    const p = goalProgress(g);
    toast(newly.length ? reachedMsg(newly) : `+1 toward ${g.name} · ${p.cur} of ${p.tgt}`, () => { g.manual[k] = Math.max(0, (g.manual[k] | 0) - 1); if (goalProgress(g).cur < goalProgress(g).tgt) g.doneAt = null; g.at = nowIso(); save(); render(); });
  }
  else if (a === 'gstep') {
    const g = liveGoals().find(x => x.id === b.dataset.g), st = g && (g.steps || []).find(x => x.id === b.dataset.s); if (!st) return;
    st.done = !st.done; st.doneDay = st.done ? today() : null; g.at = nowIso();
    if (!st.done && goalProgress(g).cur < goalProgress(g).tgt) g.doneAt = null;
    const newly = checkGoals(); save(); render();
    toast(newly.length ? reachedMsg(newly) : st.done ? `+${XP_CHECK} XP · step done` : 'Step reopened.');
  }
  else if (a === 'gedit') {
    const g = liveGoals().find(x => x.id === id);
    openSheet({ type: 'form', id, f: { ...blankForm('goal'), name: g.name, cat: g.cat, gtype: g.type, gtarget: g.target || 20, unit: g.unit || '', deadline: g.deadline || '', links: (g.links || []).slice(), steps: (g.steps || []).map(x => ({ ...x })), build: g.build || '' } });
  }
  else if (a === 'gdelete') {
    const g = liveGoals().find(x => x.id === id); if (!g) return;
    g.del = true; g.at = nowIso(); save(); closeSheet(); render();
    toast(`Deleted “${g.name}”`, () => { g.del = false; g.at = nowIso(); save(); render(); });
  }
  else if (a === 'delcat') {
    const c = db.cats.find(x => x.id === id); if (!c) return;
    if (db.habits.some(h => !h.del && h.cat === id) || liveGoals().some(g => g.cat === id)) { toast(`Move or delete ${c.name}'s habits and goals first.`); return; }
    c.del = true; c.at = nowIso(); save(); closeSheet(); render();
    toast(`Removed ${c.name}.`, () => { c.del = false; c.at = nowIso(); save(); render(); });
  }
});
document.addEventListener('change', e => { if (e.target.id === 'remindAt') Remind.time(e.target.value); });
document.addEventListener('submit', e => {
  const f = e.target.id;
  if (f === 'habitForm') { e.preventDefault(); submitForm(); }
  else if (f === 'catForm') { e.preventDefault(); saveCat(); }
  else if (f === 'noteForm') { e.preventDefault(); saveNote($('noteText').value); }
  else if (f === 'authForm') {
    e.preventDefault();
    const k = (e.submitter && e.submitter.dataset.k) || 'in';
    const email = $('email').value.trim(), pw = $('pw').value;
    if (k !== 'link' && pw.length < 6) { Sync.setAuthMsg('Enter a password of 6+ characters, or use "Email me a link".'); return; }
    k === 'in' ? Sync.signIn(email, pw) : k === 'up' ? Sync.signUp(email, pw) : Sync.sendLink(email);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('mile').hidden) hideMile(); else if (peek) endPeek(); else if (sheetState) closeSheet(); else if (ui.view !== 'home') goHome(); return; }
  if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || sheetState) return;
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  e.preventDefault(); openSheet({ type: 'form', f: blankForm() });
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });

// Called by sync.js when the account or synced data changes.
window.App = {
  get db() { return db; }, set db(v) { db = v; hazeMemo = null; firstsMemo = {}; },
  migrate, saveLocal, totals, render, renderStats: render,
  authChanged() { render(); },
};

document.addEventListener('pointerover', e => { const d = e.target.closest && e.target.closest('.door'); for (let i = 0; i < 3; i++) World.hover(i, !!d && Number(d.dataset.i) === i); });
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { World.still(isStill()); render(); });
if (ui.view !== 'home') history.replaceState({ omt: null }, '');
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
