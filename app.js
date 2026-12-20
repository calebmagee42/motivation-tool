// Organization motivation tool: a habit former.
// Habits (daily / weekly / monthly; once, a target number, or set days) and one-time tasks,
// grouped into categories (Mind, Body, Spirit + your own). Each category earns XP and levels up,
// and shows as a monument on the skyline.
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
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WD1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

const PALETTE = ['#7FD8FF', '#FF8A3D', '#F7C873', '#B8F28A', '#FF8FB8', '#C9A7FF', '#9FE6D2'];
const SHAPES = ['ring', 'pillar', 'spire', 'block', 'arch', 'obelisk'];
const BASE_AT = '2026-01-01T00:00:00.000Z';
const DEFAULT_CATS = [
  { id: 'mind', name: 'Mind', color: '#7FD8FF', shape: 'ring' },
  { id: 'body', name: 'Body', color: '#FF8A3D', shape: 'pillar' },
  { id: 'spirit', name: 'Spirit', color: '#F7C873', shape: 'spire' },
];

// ---- saved data (v2) ----
// cats:   [{id, name, color, shape, at, del}]
// habits: [{id, kind:'habit'|'task', name, cat, at, ts, del,
//           habit: period:'day'|'week'|'month', mode:'once'|'count'|'days', target, days:[], start, pauses:[{from,to}]
//           task:  done, doneDay, legacy}]
// checks: {habitId: {"2026-12-20": {n, at}}}
// legacy: {"2026-12-16": 3}  tasks finished per day before habits existed (still counts toward total XP)
// goals:  [{id, name, cat, type:'count'|'steps'|'streak', target, unit, deadline, links:[habitIds],
//           manual:{day:n}, steps:[{id,name,due,done,doneDay}], start, doneAt, at, del}]
function migrate(o) {
  o = o || {};
  if (o.v === 2) {
    const cats = (o.cats && o.cats.length) ? o.cats : DEFAULT_CATS.map(c => ({ ...c, at: BASE_AT }));
    return { v: 2, cats, habits: o.habits || [], checks: o.checks || {}, legacy: o.legacy || {}, goals: o.goals || [] };
  }
  const habits = (o.tasks || []).map(t => ({
    id: t.id, kind: 'task', name: t.t, cat: 'mind', done: !!t.done, doneDay: t.day || null, legacy: true,
    ts: t.ts || Date.now(), at: t.at || nowIso(), del: !!t.del,
  }));
  return { v: 2, cats: DEFAULT_CATS.map(c => ({ ...c, at: BASE_AT })), habits, checks: {}, legacy: { ...(o.log || {}) }, goals: [] };
}
function load() { try { return migrate(JSON.parse(localStorage.getItem(STORE))); } catch (e) { return migrate(null); } }
let db = load();
function saveLocal() { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {} }
function save() { saveLocal(); if (window.Sync) Sync.changed(); }

let ui = { view: 'home', scale: 'day', prog: 'skyline', plan: 'habits' };
try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_STORE) || '{}') }; } catch (e) {}
// older saved views map onto the new menu: Habits, Goals and Categories now live under Plan
if (['habits', 'goals', 'cats'].includes(ui.view)) { ui.plan = ui.view; ui.view = 'plan'; }
if (!['home', 'today', 'plan', 'progress'].includes(ui.view)) ui.view = 'home';
const saveUi = () => { try { localStorage.setItem(UI_STORE, JSON.stringify(ui)); } catch (e) {} };

const liveCats = () => db.cats.filter(c => !c.del);
const cat = id => db.cats.find(c => c.id === id) || { id, name: 'Other', color: '#C38D69', shape: 'block' };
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

function describe(h) {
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
  const lc = liveCats();
  const cats = lc.map(c => { const xp = catXp(c.id); return { ...c, xp, lvl: Math.floor(xp / PER_LEVEL) + 1 }; });
  const orphan = db.habits.filter(h => !lc.some(c => c.id === h.cat)).reduce((a, h) => a + (h.kind === 'habit' ? habitXp(h) : (h.done && !h.legacy && !h.del ? XP_CHECK : 0)), 0);
  const orphanGoals = liveGoals().filter(g => !lc.some(c => c.id === g.cat)).reduce((a, g) => a + goalXp(g), 0);
  const pts = cats.reduce((a, c) => a + c.xp, 0) + legacyXp() + orphan + orphanGoals;
  return { pts, lvl: Math.floor(pts / PER_LEVEL) + 1, cats };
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

// ---- skyline ----
function monument(c, x, groundY, lvl) {
  const h = 70 + Math.min(lvl - 1, 22) * 7, col = esc(c.color);
  const dark = '#8C3510', mid = '#A64418';
  switch (c.shape) {
    case 'ring': {
      const r = 30 + Math.min(lvl, 20) * 0.9, cy = groundY - h + r;
      return `<rect x="${x - r * 0.42}" y="${cy + r - 4}" width="${r * 0.84}" height="${groundY - cy - r + 4}" fill="${dark}"/>
        <circle cx="${x}" cy="${cy}" r="${r}" fill="none" stroke="${mid}" stroke-width="${r * 0.3}"/>
        <circle class="glow" cx="${x}" cy="${cy}" r="${r * 0.78}" fill="none" stroke="${col}" stroke-opacity=".6" stroke-width="2"/>`;
    }
    case 'pillar':
      return `<rect x="${x - 24}" y="${groundY - h}" width="48" height="${h}" fill="${dark}"/><rect x="${x - 24}" y="${groundY - h}" width="48" height="8" fill="${mid}"/>
        <rect class="glow" x="${x - 24}" y="${groundY - h + 22}" width="48" height="4" fill="${col}"/>`;
    case 'spire':
      return `<path d="M${x - 16} ${groundY} L${x - 6} ${groundY - h * 0.7} L${x} ${groundY - h} L${x + 6} ${groundY - h * 0.7} L${x + 16} ${groundY} Z" fill="${dark}"/>
        <circle class="glow" cx="${x}" cy="${groundY - h - 2}" r="5" fill="${col}"/><circle class="glow" cx="${x}" cy="${groundY - h - 2}" r="15" fill="${col}" opacity=".28"/>`;
    case 'arch':
      return `<path d="M${x - 34} ${groundY} V${groundY - h + 34} A34 34 0 0 1 ${x + 34} ${groundY - h + 34} V${groundY} H${x + 20} V${groundY - h + 34} A20 20 0 0 0 ${x - 20} ${groundY - h + 34} V${groundY} Z" fill="${dark}"/>
        <path class="glow" d="M${x - 20} ${groundY - h + 34} A20 20 0 0 1 ${x + 20} ${groundY - h + 34}" fill="none" stroke="${col}" stroke-width="2" stroke-opacity=".7"/>`;
    case 'obelisk':
      return `<path d="M${x - 11} ${groundY} V${groundY - h + 16} L${x} ${groundY - h} L${x + 11} ${groundY - h + 16} V${groundY} Z" fill="${dark}"/>
        <rect class="glow" x="${x - 11}" y="${groundY - h + 30}" width="22" height="3" fill="${col}"/>`;
    default: {
      let win = '';
      for (let i = 0; i < Math.min(lvl, 8); i++) win += `<rect class="glow" x="${x - 18 + (i % 3) * 14}" y="${groundY - h + 14 + Math.floor(i / 3) * 18}" width="7" height="9" fill="${col}" opacity=".8"/>`;
      return `<rect x="${x - 30}" y="${groundY - h}" width="60" height="${h}" fill="${dark}"/>${win}`;
    }
  }
}
function renderSkyline(t) {
  const W = 400, H = 300, G = 276, cs = t.cats.slice(0, 6), w = W / Math.max(cs.length, 1);
  const body = cs.map((c, i) => monument(c, w * (i + 0.5), G, c.lvl)).join('');
  $('skyline').innerHTML = `<g fill="#EC9256" opacity=".55"><rect x="6" y="150" width="22" height="150"/><rect x="372" y="130" width="24" height="170"/></g>${body}
    <path d="M0 ${G - 6} Q ${W / 2} ${G - 22} ${W} ${G - 6} L${W} ${H} L0 ${H} Z" fill="#5E2209"/>`;
  $('catChips').style.gridTemplateColumns = `repeat(${Math.max(cs.length, 1)}, minmax(0, 1fr))`;
  $('catChips').innerHTML = cs.map(c => `<span><b style="color:${esc(c.color)}">${esc(c.name.toUpperCase())}</b> ${c.lvl}</span>`).join('');
}

// ---- the Long Walk: overall progress as a journey; each level is a landmark ----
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
function applyClarity() {
  const c = clarity().pct;
  document.documentElement.style.setProperty('--fog', c === null ? 0.5 : (1 - c / 100).toFixed(2));
}
const bez = (t, p) => { const u = 1 - t; return [u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]]; };
// A journey is a path across the dunes with landmarks on it and a walker at your position.
// The Long Walk is your overall level; every goal has its own journey to a finish monument.
const PATH = [[20, 300], [150, 262], [230, 196], [356, 150]];
const pathPt = tt => bez(tt, PATH);
function pathD(a, b) {
  let d = 'M' + pathPt(a).map(n => n.toFixed(1)).join(' ');
  for (let i = 1; i <= 36; i++) d += ' L' + pathPt(a + (b - a) * i / 36).map(n => n.toFixed(1)).join(' ');
  return d;
}
function lifeJourney(t) {
  const here = 0.42, frac = (t.pts % PER_LEVEL) / PER_LEVEL, marks = [];
  for (let L = Math.max(1, t.lvl - 3); L <= t.lvl + 4; L++) {
    const tt = here + (L - (t.lvl + frac)) * 0.17;
    if (tt >= 0.03 && tt <= 0.97) marks.push({ t: tt, past: L <= t.lvl, label: L === t.lvl + 1 ? `LV ${L} · ${landmark(L).toUpperCase()}` : '', next: L === t.lvl + 1 });
  }
  return { key: 'life', tTo: here, marks, finish: null };
}
function goalMarks(g) {
  const { tgt } = goalProgress(g);
  if (g.type === 'steps') return (g.steps || []).slice(0, -1).map((st, i, a) => ({ f: (i + 1) / (a.length + 1), done: st.done, name: st.name }));
  if (g.type === 'streak') return [7, 30, 50, 100, 200, 365].filter(n => n < tgt).map(n => ({ f: n / tgt, n, name: `${n} in a row` }));
  return [0.25, 0.5, 0.75].map(f => ({ f, n: Math.round(tgt * f), name: `${Math.round(tgt * f)}${g.unit ? ' ' + g.unit : ''}` }));
}
function goalJourney(g) {
  const { cur, tgt } = goalProgress(g), p = reached(g) ? 1 : Math.min(1, cur / tgt), t0 = 0.06, t1 = 0.9;
  const ms = goalMarks(g);
  const nextIdx = ms.findIndex(m => g.type === 'steps' ? !m.done : m.f > p);
  const marks = ms.map((m, i) => ({ t: t0 + (t1 - t0) * m.f, past: g.type === 'steps' ? m.done : m.f <= p, label: i === nextIdx && !reached(g) ? m.name.toUpperCase().slice(0, 28) : '', next: i === nextIdx && !reached(g) }));
  let tTo = t0 + (t1 - t0) * p;
  if (!reached(g) && marks.some(m => Math.abs(m.t - tTo) < 0.02)) tTo += 0.025;   // stand just past a landmark, not on it
  return { key: 'g:' + g.id, tTo, marks, finish: { t: t1 + 0.02, lit: reached(g), label: g.name.toUpperCase().slice(0, 26), next: nextIdx === -1 && !reached(g) } };
}
let walkAnim = { key: null, t: null, raf: 0 };
function walkerSvg() {
  return `<g class="walker"><g class="bob"><circle cx="0" cy="-21" r="3.4"/><path d="M-2.6 -17h5.2l1.4 11h-8z"/>
    <line class="leg l1" x1="-1.2" y1="-6.5" x2="-1.2" y2="3" stroke="#1A0904" stroke-width="2.2" stroke-linecap="round"/>
    <line class="leg l2" x1="1.2" y1="-6.5" x2="1.2" y2="3" stroke="#1A0904" stroke-width="2.2" stroke-linecap="round"/>
    <line class="arm a1" x1="-2.4" y1="-15" x2="-3.6" y2="-8" stroke="#1A0904" stroke-width="1.6" stroke-linecap="round"/>
    <line class="arm a2" x1="2.4" y1="-15" x2="3.6" y2="-8" stroke="#1A0904" stroke-width="1.6" stroke-linecap="round"/></g></g>`;
}
function renderJourney(cfg) {
  const sc = tt => 1.15 - tt * 0.85;
  let marks = '', label = '';
  for (const m of cfg.marks) {
    const [x, y] = pathPt(m.t), k = sc(m.t), w = 9 * k, h = 30 * k;
    marks += `<rect x="${(x - w / 2).toFixed(1)}" y="${(y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${m.past ? '#5E2209' : '#A64418'}"/>`;
    if (m.past) marks += `<rect class="lit" x="${(x - w / 2).toFixed(1)}" y="${(y - h - 3 * k).toFixed(1)}" width="${w.toFixed(1)}" height="${(3 * k).toFixed(1)}" fill="#F7C873"/>`;
    if (m.next) marks += `<circle class="beacon" cx="${x.toFixed(1)}" cy="${(y - h - 2).toFixed(1)}" r="4" fill="none" stroke="#FFE6A8" stroke-width="1.5"/><circle class="glow" cx="${x.toFixed(1)}" cy="${(y - h - 2).toFixed(1)}" r="2.6" fill="#FFE6A8"/>`;
    if (m.label) label = `<text paint-order="stroke" stroke="#F2A866" stroke-width="4" stroke-linejoin="round" x="${x.toFixed(1)}" y="${(y - h - 12).toFixed(1)}" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="600" font-size="11" letter-spacing=".08em" fill="#2A0F05">${esc(m.label)}</text>`;
  }
  let fin = '';
  if (cfg.finish) {
    const [x, y] = pathPt(cfg.finish.t);
    fin = `<path d="M${x - 10} ${y} L${x - 4} ${y - 48} L${x} ${y - 66} L${x + 4} ${y - 48} L${x + 10} ${y} Z" fill="${cfg.finish.lit ? '#5E2209' : '#A64418'}"/>
      <circle class="${cfg.finish.lit ? 'glow' : 'beacon'}" cx="${x}" cy="${y - 68}" r="${cfg.finish.lit ? 9 : 4}" fill="${cfg.finish.lit ? '#FFE6A8' : 'none'}" stroke="#FFE6A8" stroke-width="1.5" opacity="${cfg.finish.lit ? .9 : 1}"/>
      ${cfg.finish.lit ? `<circle class="glow" cx="${x}" cy="${y - 68}" r="26" fill="#F7C873" opacity=".3"/>` : ''}
      <text paint-order="stroke" stroke="#F2A866" stroke-width="4" stroke-linejoin="round" x="${Math.min(x, 360)}" y="${y - 80}" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-weight="600" font-size="11" letter-spacing=".08em" fill="#2A0F05">${cfg.finish.lit ? 'REACHED · ' : ''}${esc(cfg.finish.label)}</text>`;
  }
  let sand = '';
  for (let i = 0; i < 9; i++) sand += `<circle class="sand" cx="${410 + i * 7}" cy="${(170 + (i * 37) % 120).toFixed(0)}" r="${(0.8 + (i % 3) * 0.5).toFixed(1)}" fill="#FFE6C8" style="animation-delay:${(-i * 1.37).toFixed(2)}s;animation-duration:${(6 + (i % 4) * 1.6).toFixed(1)}s"/>`;
  $('skyline').innerHTML = `<g class="dune d1"><path d="M-20 214 Q 120 192 230 200 T 420 190 L420 300 L-20 300 Z" fill="#B9531F"/></g>
    <g class="dune d2"><path d="M-20 252 Q 150 228 260 244 T 420 236 L420 300 L-20 300 Z" fill="#8C3510"/></g>
    <path d="M0 284 Q 120 268 230 280 T 400 272 L400 300 L0 300 Z" fill="#5E2209"/>
    ${cfg.finish ? '' : '<path d="M352 150 L358 96 L361 74 L364 96 L370 150 Z" fill="#B9531F" opacity=".8"/>'}
    <path class="ahead" d="${pathD(cfg.tTo, 1)}" fill="none" stroke="#FFD9B5" stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="2 6"/>
    <path class="walked" d="${pathD(0, cfg.tTo)}" fill="none" stroke="#F7C873" stroke-width="2.5" stroke-linecap="round"/>
    ${marks}${fin}${label}${walkerSvg()}${sand}`;
  $('catChips').innerHTML = '';
  placeWalker(cfg);
}
// walk the figure from where it was to where it is now, drawing the path behind it
function placeWalker(cfg) {
  const svg = $('skyline'), w = svg.querySelector('.walker'), walked = svg.querySelector('.walked'), ahead = svg.querySelector('.ahead');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let from = walkAnim.key === cfg.key && walkAnim.t !== null ? walkAnim.t : Math.max(0.01, cfg.tTo - 0.16);
  if (still || Math.abs(from - cfg.tTo) < 0.002) from = cfg.tTo;
  cancelAnimationFrame(walkAnim.raf);
  walkAnim.key = cfg.key;
  const set = tt => {
    const [x, y] = pathPt(tt), k = 1.15 - tt * 0.85;
    w.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(k * 1.05).toFixed(3)})`);
    walked.setAttribute('d', pathD(0, tt)); ahead.setAttribute('d', pathD(tt, 1));
    walkAnim.t = tt;
  };
  if (from === cfg.tTo) { set(cfg.tTo); w.classList.remove('moving'); return; }
  const dur = 900 + Math.abs(cfg.tTo - from) * 5000, t0 = performance.now();
  w.classList.add('moving');
  const step = now => {
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 2.2);
    set(from + (cfg.tTo - from) * e);
    if (p < 1) walkAnim.raf = requestAnimationFrame(step); else w.classList.remove('moving');
  };
  set(from); walkAnim.raf = requestAnimationFrame(step);
}
function selectedJourney() {
  const g = ui.journey && ui.journey !== 'life' ? liveGoals().find(x => x.id === ui.journey) : null;
  return g || null;
}

// ---- header ----
function renderStats() {
  const t = totals(), xp = t.pts % PER_LEVEL, st = dayStreak();
  const walk = ui.view === 'progress' && ui.prog === 'journey';
  document.body.classList.toggle('walking', walk);
  const jg = walk ? selectedJourney() : null;
  if (jg) {
    const gp = goalProgress(jg), pc = reached(jg) ? 100 : Math.min(100, Math.round(gp.cur / gp.tgt * 100));
    $('lvlLabel').textContent = `JOURNEY · ${cat(jg.cat).name.toUpperCase()}`;
    $('lvl').textContent = `${pc}%`;
    $('xpLine').innerHTML = `<span>${esc(jg.name)}</span><span>${reached(jg) ? 'Reached' : esc(jg.type === 'streak' ? `${gp.cur} of ${gp.tgt} in a row` : timeLeft(jg))}</span>`;
  } else {
    $('lvlLabel').textContent = walk ? 'THE LONG WALK' : 'LEVEL';
    $('lvl').textContent = walk ? `Day ${walkDay()}` : pad2(t.lvl);
    $('xpLine').innerHTML = walk
      ? `<span>${t.pts} XP walked</span><span>${PER_LEVEL - xp} XP to ${esc(landmark(t.lvl + 1))}</span>`
      : `<span>${xp} / ${PER_LEVEL} XP</span><span>${st ? plural(st, 'day') + ' in a row' : 'Start a streak today'}</span>`;
  }
  const d = new Date();
  $('dateLine').textContent = `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'short' })}`.toUpperCase() + (walk ? ` · LEVEL ${t.lvl}` : '');
  if (walk) { const g = selectedJourney(); renderJourney(g ? goalJourney(g) : lifeJourney(t)); }
  else { walkAnim.key = null; renderSkyline(t); }
  applyClarity();
  return t;
}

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
  const right = (h.mode === 'count' || h.mode === 'days') && !isMet ? dots(cnt, tg, col) : (st ? `<span class="tag" style="color:${col}">${plural(st, unitWord(h))}</span>` : '');
  const gl = goalsFor(h).filter(g => !reached(g)).map(g => `<span class="goaltag">→ ${esc(g.name)}</span>`).join('');
  return `<li class="${(h.period === 'day' ? doneToday : isMet) ? 'done' : ''}">${checkBox(h, state, col)}
    <button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}</span><small>${esc(sub)}${gl}</small></button>${right}</li>`;
}
function dueToday(h) {
  if (h.kind === 'task') return !h.done || h.doneDay === today();
  if (isPaused(h)) return false;
  const d = now();
  if (h.mode === 'days') return scheduled(h, d);
  if (h.period === 'day') return true;
  return !met(h, d) || units(h, today()) > 0;
}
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
function viewToday() {
  const scale = ui.scale;
  let body = '', summary = '';
  const all = liveHabits(), tasks = liveTasks();
  if (scale === 'day') {
    const items = [...all.filter(dueToday), ...tasks.filter(dueToday)];
    const done = items.filter(h => h.kind === 'task' ? h.done : units(h, today()) >= dayCap(h)).length;
    summary = items.length ? `${done} of ${items.length} done today` : '';
    body = items.length ? grouped(items, habitRow) : emptyState();
  } else if (scale === 'week') {
    const [s] = range('week', now());
    const head = `<div class="weekhead"><span></span>${WD1.map((l, i) => `<span class="${dstr(addDays(s, i)) === today() ? 'now' : ''}">${l}</span>`).join('')}</div>`;
    const row = h => {
      const col = esc(cat(h.cat).color);
      const cells = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(s, i), k = dstr(d), u = units(h, k), sch = scheduled(h, d);
        return `<i class="${k === today() ? 'now' : ''}" style="${u > 0 ? `background:${col};border-color:${col}` : sch && h.mode === 'days' ? 'border-color:rgba(255,180,120,.5)' : ''}"></i>`;
      }).join('');
      const cnt = count(h, now()), tg = target(h, now());
      return `<li class="wk"><button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}</span><small>${h.period === 'week' ? `${Math.min(cnt, tg)} of ${tg} this week` : esc(describe(h))}</small></button><span class="cells">${cells}</span></li>`;
    };
    const items = all.filter(h => h.period !== 'month' && !isPaused(h));
    const wk = items.filter(h => h.period === 'week'), metN = wk.filter(h => met(h, now())).length;
    summary = wk.length ? `${metN} of ${wk.length} weekly habits complete` : '';
    body = items.length ? head + grouped(items, row) : emptyState('No daily or weekly habits yet.');
  } else {
    const [s, e] = range('month', now());
    const row = h => {
      const col = esc(cat(h.cat).color);
      let pct, label;
      if (h.period === 'month') { const c = count(h, now()), t = target(h, now()); pct = Math.min(1, c / t); label = `${Math.min(c, t)} of ${t} this month`; }
      else {
        let ok = 0, tot = 0;
        for (let d = range(h.period, s)[0]; d <= now(); d = next(h.period, d)) { if (!started(h, d)) continue; tot++; if (met(h, d)) ok++; }
        pct = tot ? ok / tot : 0; label = `${ok} of ${tot} ${h.period === 'day' ? 'days' : 'weeks'} so far`;
      }
      return `<li><button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}</span><small>${label}</small></button>
        <span class="mbar"><i style="width:${Math.round(pct * 100)}%;background:${col}"></i></span><span class="tag">${Math.round(pct * 100)}%</span></li>`;
    };
    const items = all.filter(h => !isPaused(h));
    summary = `${e.toLocaleDateString(undefined, { month: 'long' })} · day ${now().getDate()} of ${e.getDate()}`;
    body = items.length ? grouped(items, row) : emptyState('No habits yet.');
  }
  return `${summary ? `<p class="count">${esc(summary)}</p>` : ''}${body}`;
}
function emptyState(msg) {
  return `<div class="empty"><p>${esc(msg || 'Nothing due today.')}</p><button class="btn solid" data-a="new">Add a habit</button></div>`;
}
function viewHabits() {
  const all = liveHabits();
  const row = h => {
    const c = cat(h.cat), st = streak(h);
    return `<li><button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}${isPaused(h) ? ' <em>paused</em>' : ''}</span><small>${esc(describe(h))}</small></button>
      <span class="tag" style="color:${esc(c.color)}">${st ? plural(st, unitWord(h)) : '—'}</span></li>`;
  };
  const open = liveTasks().filter(t => !t.done), done = liveTasks().filter(t => t.done).slice(-8).reverse();
  return `<div class="viewhead"><h2>Your habits</h2><span class="count">${all.length ? plural(all.length, 'habit') : ''}</span></div>
    ${all.length ? grouped(all, row) : emptyState('No habits yet.')}
    <div class="viewhead"><h2>One-time tasks</h2><span class="count">${open.length ? open.length + ' open' : ''}</span></div>
    ${open.length || done.length ? `<ul class="list">${[...open, ...done].map(habitRow).join('')}</ul>` : '<p class="empty-line">No tasks. Add one with the + button.</p>'}
`;
}
function goalCard(g) {
  const c = cat(g.cat), col = esc(c.color), { cur, tgt } = goalProgress(g), pct = Math.min(100, Math.round(cur / tgt * 100));
  const p = pace(g), mo = momentum(g);
  const what = g.type === 'steps' ? `Step ${Math.min(cur + 1, tgt)} of ${tgt}` : g.type === 'streak' ? `${cur} / ${tgt} in a row` : `${cur} / ${tgt}${g.unit ? ' ' + esc(g.unit) : ''}`;
  const links = (g.links || []).map(habitById).filter(Boolean).map(h => `<span class="chip sm" style="--c:${esc(cat(h.cat).color)}"><i></i>${esc(h.name)}</span>`).join('');
  const meta = g.type === 'streak' ? 'Streak goal' : timeLeft(g);
  return `<button class="goal${reached(g) ? ' reached' : ''}" data-a="goal" data-id="${esc(g.id)}" style="--c:${col}">
    <span class="goalhead"><span class="lab" style="color:${col}">${esc(c.name.toUpperCase())}</span><span class="meta">${reached(g) ? 'Reached ' + esc(pday(g.doneAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) : esc(meta)}</span></span>
    <span class="gname">${esc(g.name)}</span>
    <span class="bar"><i style="width:${pct}%;background:${col}"></i></span>
    <span class="gfoot"><span><b>${what}</b>${p ? ` <span class="${p.bad ? 'bad' : ''}">· ${esc(p.txt)}</span>` : ''}${mo !== null && !reached(g) ? ` <span class="muted">· habits ${mo}% kept</span>` : ''}</span><span class="chips">${links}</span></span>
    ${!(g.links || []).some(habitById) && !reached(g) ? `<span class="suggest">No habit feeds this yet. Open it to add one.</span>` : ''}
  </button>`;
}
function viewGoals() {
  const act = liveGoals().filter(g => !reached(g)), done = liveGoals().filter(reached);
  return `${act.length ? `<p class="count">${act.length} active</p>` : ''}
    ${act.length ? `<div class="goals">${act.map(goalCard).join('')}</div>` : `<div class="empty"><p>Set something to aim for. Goals can count up from your habits, follow a streak, or be a list of steps.</p><button class="btn solid" data-a="newgoal">Add a goal</button></div>`}
    ${done.length ? `<div class="viewhead"><h2>Reached</h2><span class="count">${done.length}</span></div><div class="goals">${done.map(goalCard).join('')}</div>` : ''}`;
}
const SHAPE_NAMES = { ring: 'Ring', pillar: 'Pillar', spire: 'Spire', block: 'Tower', arch: 'Arch', obelisk: 'Obelisk' };
function viewCats(t) {
  const cards = t.cats.map(c => {
    const hs = liveHabits().filter(h => h.cat === c.id).length, gs = liveGoals().filter(g => g.cat === c.id && !reached(g)).length, r = c.xp % PER_LEVEL;
    return `<button class="catrow" data-a="editcat" data-id="${esc(c.id)}" style="--c:${esc(c.color)}">
      <svg class="catshape" viewBox="0 0 80 110" aria-hidden="true">${monument({ ...c, color: c.color }, 40, 104, Math.min(c.lvl, 4))}</svg>
      <span class="catinfo"><span class="lab" style="color:${esc(c.color)}">${esc(c.name.toUpperCase())} · LEVEL ${c.lvl}</span>
        <span class="bar"><i style="width:${r}%;background:${esc(c.color)}"></i></span>
        <small>${c.xp} XP · ${plural(hs, 'habit')}${gs ? ' · ' + plural(gs, 'goal') : ''} · ${esc(SHAPE_NAMES[c.shape] || 'Tower')}</small></span>
      <span class="tag">Edit</span></button>`;
  }).join('');
  return `<p class="empty-line">${t.cats.length} ${t.cats.length === 1 ? 'category' : 'categories'}. Each one earns its own XP and grows its own monument on your skyline.</p>
    <div class="catrows">${cards}</div>`;
}
function catSheet(s) {
  const c = s.id ? db.cats.find(x => x.id === s.id) : null, f = s.f;
  const shapes = SHAPES.map(sh => `<button type="button" class="shapebtn${f.shape === sh ? ' on' : ''}" data-f="cshape" data-v="${sh}" aria-pressed="${f.shape === sh}"><svg viewBox="0 0 80 110" aria-hidden="true">${monument({ shape: sh, color: f.color }, 40, 104, 3)}</svg><span>${SHAPE_NAMES[sh]}</span></button>`).join('');
  const used = c ? db.habits.filter(h => !h.del && h.cat === c.id).length + liveGoals().filter(g => g.cat === c.id).length : 0;
  $('sheetInner').innerHTML = `<form id="catForm" novalidate>
    <div class="sheethead"><h2 id="sheetTitle">${c ? 'Edit category' : 'New category'}</h2><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <label class="field"><span class="lab">NAME</span><input id="cName" value="${esc(f.name)}" maxlength="20" placeholder="e.g. Work, Money, Family" autofocus autocomplete="off"></label>
    <p class="lab">COLOUR</p><div class="swatches">${PALETTE.map(p => `<button type="button" class="swatch${f.color === p ? ' on' : ''}" data-f="ccolor" data-v="${p}" style="background:${p}" aria-label="Colour ${p}"></button>`).join('')}</div>
    <p class="lab">MONUMENT</p><div class="shapes">${shapes}</div>
    <p class="formerr" id="formErr" role="alert"></p>
    <button class="btn solid wide">${c ? 'SAVE' : 'ADD CATEGORY'}</button>
    ${c && !DEFAULT_CATS.some(d => d.id === c.id) ? `<button type="button" class="btn" data-a="delcat" data-id="${esc(c.id)}" ${used ? 'disabled' : ''}>Remove category</button>${used ? `<p class="empty-line">To remove it, first move or delete the ${used} habits, tasks and goals in it.</p>` : ''}` : ''}
  </form>`;
}
function saveCat() {
  const s = sheetState, f = s.f; f.name = $('cName').value;
  if (!f.name.trim()) { $('formErr').textContent = 'Give it a name.'; return; }
  if (s.id) { const c = db.cats.find(x => x.id === s.id); Object.assign(c, { name: f.name.trim(), color: f.color, shape: f.shape, at: nowIso() }); }
  else db.cats.push({ id: uid(), name: f.name.trim(), color: f.color, shape: f.shape, at: nowIso() });
  save(); closeSheet(); render(); toast(s.id ? 'Saved.' : `Added ${f.name.trim()}. Its monument is on your skyline.`);
}
function journeyPicker(t) {
  const sel = selectedJourney() ? ui.journey : 'life', xp = t.pts % PER_LEVEL;
  const row = (id, title, sub, pct, col) => `<button class="jpick${sel === id ? ' on' : ''}" data-a="journey" data-id="${esc(id)}" style="--c:${col}" aria-pressed="${sel === id}">
    <span class="t"><span class="name">${esc(title)}</span><small>${esc(sub)}</small></span><span class="mbar"><i style="width:${pct}%;background:${col}"></i></span></button>`;
  const gs = liveGoals().slice().sort((a, b) => reached(a) - reached(b));
  return `<div class="jpicks">${row('life', 'The Long Walk', `Level ${t.lvl} · ${PER_LEVEL - xp} XP to ${landmark(t.lvl + 1)}`, xp, '#F7C873')}
    ${gs.map(g => { const p = goalProgress(g); return row(g.id, g.name, reached(g) ? 'Reached' : `${cat(g.cat).name} · ${g.type === 'steps' ? `step ${Math.min(p.cur + 1, p.tgt)} of ${p.tgt}` : `${p.cur} of ${p.tgt}`}`, reached(g) ? 100 : Math.min(100, Math.round(p.cur / p.tgt * 100)), esc(cat(g.cat).color)); }).join('')}
    ${gs.length ? '' : '<p class="empty-line">Every goal you set gets its own journey here.</p>'}</div>`;
}
function goalJourneyPanel(g) {
  const c = cat(g.cat), col = esc(c.color), { cur, tgt } = goalProgress(g), p = pace(g), mo = momentum(g);
  const ms = goalMarks(g);
  const stops = [...ms.map(m => ({ name: m.name, done: g.type === 'steps' ? m.done : (reached(g) || cur >= (m.n || 0)) })), { name: g.type === 'steps' ? (g.steps || []).slice(-1)[0]?.name || 'Finish' : 'The finish', done: reached(g), fin: true }];
  return `<div><div class="lrow"><span class="lab" style="color:${col}">${esc(c.name.toUpperCase())} · ${g.type === 'count' ? 'COUNT UP' : g.type.toUpperCase()}</span><span class="bignum" style="color:${col}">${cur}<small style="font-size:.6em;color:var(--holo-mute)">/${tgt}</small></span></div>
      <div class="gname" style="margin:4px 0 8px">${esc(g.name)}</div>
      <p class="goalstatus">${reached(g) ? 'Reached. The finish is lit.' : `${esc(g.type === 'streak' ? 'Keep the streak going.' : timeLeft(g))}${p ? ` · <span class="${p.bad ? 'bad' : ''}">${esc(p.txt)}</span>` : ''}${mo !== null ? ` · habits ${mo}% kept lately` : ''}`}</p></div>
    <div><span class="lab">LANDMARKS ON THE WAY</span><ol class="stops">${stops.map(st => `<li class="${st.done ? 'done' : ''}${st.fin ? ' fin' : ''}" style="--c:${col}"><i></i>${esc(st.name)}</li>`).join('')}</ol></div>
    <button class="btn" data-a="goal" data-id="${esc(g.id)}">Open goal</button>`;
}
function viewJourney(t) {
  const g = selectedJourney();
  const head = `<p class="count">${liveGoals().length + 1} journeys · tap one to walk it</p>`;
  if (g) return head + journeyPicker(t) + goalJourneyPanel(g);
  return head + journeyPicker(t) + lifePanel(t);
}
function lifePanel(t) {
  const cl = clarity(), xp = t.pts % PER_LEVEL;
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
  const passed = [];
  for (let L = Math.max(2, t.lvl - 2); L <= t.lvl; L++) passed.push(L);
  const msg = cl.pct === null ? 'Add a daily habit and the sky starts to clear as you keep it.' : cl.pct >= 80 ? 'The haze is thin. Keep going and the light stays with you.' : cl.pct >= 50 ? 'Some haze. A few more days kept will clear it.' : 'The haze has rolled in. One habit today starts to clear it.';
  return `<div><div class="lrow"><span class="lab">NEXT LANDMARK</span><span class="tag">${PER_LEVEL - xp} XP</span></div>
      <div class="gname" style="margin:4px 0 8px">Level ${t.lvl + 1} · ${esc(landmark(t.lvl + 1))}</div>
      <div class="bar big"><i style="width:${xp}%;background:#F7C873"></i></div>
      ${passed.length ? `<p class="empty-line" style="margin-top:8px">Behind you: ${passed.map(L => esc(landmark(L))).join(' · ')}</p>` : ''}</div>
    <div><div class="lrow"><span class="lab">CLARITY · LAST 14 DAYS</span><span class="bignum">${cl.pct === null ? '—' : cl.pct + '%'}</span></div>
      <div class="clarity">${strip}</div><p class="empty-line">${esc(msg)} Clarity sets how thick the haze is across the whole app.</p></div>
    <div><div class="lrow"><span class="lab">YOUR YEAR</span><span class="count">last 26 weeks</span></div><div class="yearmap">${cells}</div></div>
    <div class="stats3"><div><b>${checks}</b><small>Check-ins</small></div><div><b>${bestAny}</b><small>Best streak</small></div><div><b>${liveGoals().filter(reached).length}</b><small>Goals reached</small></div></div>`;
}
function viewProgress(t) {
  if (ui.prog === 'journey') return viewJourney(t);
  const xp = t.pts % PER_LEVEL;
  const cats = t.cats.map(c => {
    const r = c.xp % PER_LEVEL;
    return `<div class="catcard" style="border-color:${esc(c.color)}66"><div class="lab" style="color:${esc(c.color)}">${esc(c.name.toUpperCase())} · LEVEL ${c.lvl}</div>
    <div class="bar"><i style="width:${r}%;background:${esc(c.color)}"></i></div><small>${c.xp} XP · ${PER_LEVEL - r} to level ${c.lvl + 1}</small></div>`;
  }).join('');
  const top = liveHabits().map(h => ({ h, s: streak(h) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5);
  const rows = [];
  for (let i = 6; i >= 0; i--) { const d = addDays(now(), -i); rows.push({ l: d.toLocaleDateString(undefined, { weekday: 'narrow' }), n: doneOn(dstr(d)), now: !i }); }
  const mx = Math.max(1, ...rows.map(r => r.n));
  return `<p class="count">Level ${t.lvl} · ${t.pts} XP</p>
    <div class="bar big"><i style="width:${xp}%"></i></div><p class="empty-line">${PER_LEVEL - xp} XP to level ${t.lvl + 1}. Every category's XP adds up to your overall level.</p>
    <div class="catcards">${cats}</div>
    <div class="cards">
      <section class="card"><h3>LAST 7 DAYS</h3><div class="week">${rows.map(r => `<div class="b${r.now ? ' now' : ''}" title="${r.n} done"><div class="track"><div class="bar" style="height:${r.n / mx * 100}%"></div></div>${esc(r.l)}</div>`).join('')}</div></section>
      <section class="card"><h3>LONGEST STREAKS RIGHT NOW</h3>${top.length ? `<ul class="list slim">${top.map(({ h, s }) => `<li><i class="sw" style="background:${esc(cat(h.cat).color)}"></i><span class="t"><span class="name">${esc(h.name)}</span></span><span class="tag">${plural(s, unitWord(h))}</span></li>`).join('')}</ul>` : '<p class="empty-line">Check off a habit to start one.</p>'}</section>
    </div>`;
}

// ---- main menu and sections ----
const SECTIONS = {
  today: { name: 'Today', subs: [['day', 'DAY'], ['week', 'WEEK'], ['month', 'MONTH']], key: 'scale' },
  plan: { name: 'Plan', subs: [['habits', 'HABITS'], ['goals', 'GOALS'], ['cats', 'CATEGORIES']], key: 'plan' },
  progress: { name: 'Progress', subs: [['skyline', 'SKYLINE'], ['journey', 'JOURNEYS']], key: 'prog' },
};
function newButton() {
  if (ui.view === 'plan' && ui.plan === 'goals') return '<button class="btn solid newbtn" data-a="newgoal">+ NEW GOAL</button>';
  if (ui.view === 'plan' && ui.plan === 'cats') return '<button class="btn solid newbtn" data-a="newcat">+ NEW CATEGORY</button>';
  if (ui.view === 'progress') return ui.prog === 'journey' ? '<button class="btn newbtn" data-a="newgoal">+ NEW GOAL</button>' : '';
  return '<button class="btn solid newbtn" data-a="new">+ NEW</button>';
}
function sectionHead() {
  const sec = SECTIONS[ui.view], cur = ui[sec.key];
  return `<div class="sechead"><button class="back" data-a="go" data-v="home">‹ MENU</button><h2>${esc(sec.name.toUpperCase())}</h2>${newButton()}</div>
    <div class="subtabs" role="tablist" aria-label="${esc(sec.name)}">${sec.subs.map(([v, l]) => `<button role="tab" aria-selected="${v === cur}" data-a="sub" data-k="${sec.key}" data-s="${v}">${l}</button>`).join('')}</div>`;
}
function viewHome(t) {
  const items = [...liveHabits().filter(dueToday), ...liveTasks().filter(dueToday)];
  const done = items.filter(h => h.kind === 'task' ? h.done : units(h, today()) >= dayCap(h)).length;
  const cl = clarity().pct, act = liveGoals().filter(g => !reached(g));
  const card = (v, title, big, sub, pct, subs, key) => `<div class="menucard">
    <button class="menumain" data-a="go" data-v="${v}"><span class="lab">${title}</span><span class="menubig">${big}</span><span class="menusub">${sub}</span>
      ${pct === null ? '' : `<span class="bar"><i style="width:${pct}%"></i></span>`}<span class="arrow" aria-hidden="true">›</span></button>
    <div class="menulinks">${subs.map(([s, l]) => `<button data-a="go" data-v="${v}" data-k="${key}" data-s="${s}">${l}</button>`).join('')}</div></div>`;
  return `<div class="menu">
    ${card('today', 'TODAY', items.length ? `${done} of ${items.length} done` : 'Nothing due', items.length ? (done === items.length ? 'All done. The light is yours.' : `${items.length - done} left today`) : 'Add a habit to get started', items.length ? Math.round(done / items.length * 100) : null, SECTIONS.today.subs, 'scale')}
    ${card('plan', 'PLAN', `${plural(liveHabits().length, 'habit')} · ${plural(act.length, 'goal')}`, `${liveTasks().filter(x => !x.done).length} open tasks · ${t.cats.length} categories`, null, SECTIONS.plan.subs, 'plan')}
    ${card('progress', 'PROGRESS', `Level ${t.lvl}`, `${t.pts} XP${cl === null ? '' : ` · clarity ${cl}%`} · Day ${walkDay()} of the Long Walk`, t.pts % PER_LEVEL, SECTIONS.progress.subs, 'prog')}
  </div>`;
}

// ---- render ----
const signedIn = () => !!(window.Sync && Sync.user());
function render() {
  const t = renderStats();
  for (const b of document.querySelectorAll('#tabs [data-v]')) b.setAttribute('aria-current', b.dataset.v === ui.view ? 'page' : 'false');
  let body;
  if (ui.view === 'home') body = viewHome(t);
  else if (ui.view === 'today') body = sectionHead() + viewToday();
  else if (ui.view === 'plan') body = sectionHead() + (ui.plan === 'goals' ? viewGoals() : ui.plan === 'cats' ? viewCats(t) : viewHabits());
  else body = sectionHead() + viewProgress(t);
  $('view').innerHTML = body;
  $('account').hidden = ui.view !== 'home';   // account lives at the bottom of the main menu
  renderAccount();
  if (sheetState && (sheetState.type === 'detail' || sheetState.type === 'goal')) renderSheet();
}

function renderAccount() {
  const el = $('account');
  $('acctLink').setAttribute('aria-label', signedIn() ? 'Account' : 'Sign in');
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
let undoFn = null, toastT = null;
function toast(msg, undo) {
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
function toggle(id) {
  const h = db.habits.find(x => x.id === id); if (!h) return;
  const before = totals();
  let bonus = false;
  if (h.kind === 'task') {
    h.done = !h.done; h.doneDay = h.done ? today() : null; h.legacy = false; h.at = nowIso();
  } else {
    const td = today(), u = units(h, td), cap = dayCap(h), wasMet = met(h, now());
    setUnits(h, td, u < cap ? u + 1 : 0);
    bonus = u < cap && !wasMet && met(h, now()) && h.period !== 'day' && h.mode !== 'once';
  }
  const newly = checkGoals();
  save();
  const after = totals(), gained = after.pts - before.pts, c = cat(h.cat);
  if (newly.length) { toast(`Goal reached: ${newly.map(g => g.name).join(', ')} · +${GOAL_XP} XP`); pop(); render(); return; }
  const fed = h.kind === 'habit' && units(h, today()) > 0 ? goalsFor(h).filter(g => g.type === 'count' && !reached(g)) : [];
  const bc = before.cats.find(x => x.id === c.id), ac = after.cats.find(x => x.id === c.id);
  if (after.lvl > before.lvl) { toast(`Level up. You're level ${after.lvl}.`); pop(); }
  else if (ac && bc && ac.lvl > bc.lvl) toast(`${c.name} reached level ${ac.lvl}.`);
  else if (gained > 0 && fed.length) { const g = fed[0], p = goalProgress(g); toast(`+${gained} XP · +1 toward ${g.name} · ${p.cur} of ${p.tgt}`); }
  else if (gained > 0) toast(`+${gained} XP · ${c.name}${bonus ? ` · ${h.period} complete` : ''}${h.kind === 'habit' && streak(h) > 1 ? ` · ${plural(streak(h), unitWord(h))} in a row` : ''}`);
  render();
}
function pop() { const b = $('lvl'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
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
  sheetState = st; $('sheet').hidden = false; document.body.classList.add('locked'); renderSheet();
  setTimeout(() => { const f = $('sheet').querySelector('[autofocus]'); if (f && matchMedia('(hover: hover)').matches) f.focus(); }, 30);
}
function closeSheet() { sheetState = null; $('sheet').hidden = true; document.body.classList.remove('locked'); }
function blankForm(kind) {
  return { kind: kind || 'habit', name: '', cat: liveCats()[0] ? liveCats()[0].id : 'mind', period: 'day', mode: 'once', target: 3, days: [], newCat: false, catName: '', catColor: PALETTE[3],
    goals: [], gtype: 'count', gtarget: 20, unit: '', deadline: '', links: [], steps: [], stepName: '', stepDue: '' };
}

function renderSheet() {
  const s = sheetState; if (!s) return;
  if (s.type === 'form') renderForm(s); else if (s.type === 'goal') renderGoal(s); else if (s.type === 'cat') catSheet(s); else renderDetail(s);
}
function seg(name, opts, val) {
  return `<div class="seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === val}" data-f="${esc(name)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
}
function renderForm(s) {
  const f = s.f, edit = !!s.id;
  const catChips = liveCats().map(c => `<button type="button" class="chip${f.cat === c.id && !f.newCat ? ' on' : ''}" data-f="cat" data-v="${esc(c.id)}" style="--c:${esc(c.color)}"><i></i>${esc(c.name)}</button>`).join('')
    + `<button type="button" class="chip dashed${f.newCat ? ' on' : ''}" data-f="newCat" data-v="1">+ New category</button>`;
  const newCat = f.newCat ? `<div class="newcat"><input id="fCatName" placeholder="Category name, e.g. Work" maxlength="20" value="${esc(f.catName)}" aria-label="New category name">
      <div class="swatches">${PALETTE.map(p => `<button type="button" class="swatch${f.catColor === p ? ' on' : ''}" data-f="catColor" data-v="${p}" style="background:${p}" aria-label="Colour ${p}"></button>`).join('')}</div></div>` : '';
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
  const xpLine = f.kind === 'goal' ? `+${GOAL_XP} XP when you reach it${f.gtype === 'steps' ? `, plus +${XP_CHECK} for each step` : ''}.` : f.kind === 'habit'
    ? `+${XP_CHECK} XP each time${f.period !== 'day' && f.mode !== 'once' ? `, plus a +${XP_BONUS} bonus for every full ${f.period}` : ''}.`
    : `+${XP_CHECK} XP when it's done.`;
  $('sheetInner').innerHTML = `<form id="habitForm" novalidate>
    <div class="sheethead"><h2 id="sheetTitle">${edit ? 'Edit' : 'New'} ${f.kind === 'task' ? 'task' : f.kind}</h2><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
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
  else if (k === 'catColor') f.catColor = v;
  else if (k === 'period') { f.period = v; f.days = []; if (v === 'day' && f.mode === 'days') f.mode = 'once'; }
  else if (k === 'mode') f.mode = v;
  else if (k === 'target') f.target = Math.max(1, Math.min(99, f.target + Number(v)));
  else if (k === 'day') { const n = Number(v); f.days = f.days.includes(n) ? f.days.filter(x => x !== n) : [...f.days, n]; }
  else if (k === 'goal') f.goals = f.goals.includes(v) ? f.goals.filter(x => x !== v) : [...f.goals, v];
  else if (k === 'gtype') { f.gtype = v; if (v === 'streak') f.links = f.links.slice(0, 1); }
  else if (k === 'link') f.links = f.links.includes(v) ? f.links.filter(x => x !== v) : [...f.links, v];
  else if (k === 'one') f.links = f.links[0] === v ? [] : [v];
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
    const nm = f.catName.trim(); if (!nm) return err('Name the new category, or pick one above.');
    const n = db.cats.length;
    const c = { id: uid(), name: nm, color: f.catColor, shape: SHAPES[3 + ((n - 3) % 3 + 3) % 3], at: nowIso() };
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
    if (ui.view === 'home' || ui.view === 'progress') { ui.view = 'today'; ui.scale = 'day'; } saveUi(); render();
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
    links: f.links.slice(), steps: f.steps.map(x => ({ ...x })), at: nowIso() };
  db.goals = db.goals || [];
  let g;
  if (s.id) { g = db.goals.find(x => x.id === s.id); Object.assign(g, fields); if (goalProgress(g).cur < goalProgress(g).tgt) g.doneAt = null; }
  else { g = { id: uid(), ...fields, manual: {}, start: today(), doneAt: null }; db.goals.push(g); }
  const newly = checkGoals();
  save(); closeSheet(); if (!(ui.view === 'progress' && ui.prog === 'journey')) { ui.view = 'plan'; ui.plan = 'goals'; } saveUi(); render();
  toast(newly.length ? `Goal reached: ${g.name} · +${GOAL_XP} XP` : s.id ? 'Saved.' : 'Goal added.');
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
    ${hs.length ? `<ul class="list slim">${hs.map(h => `<li><i class="sw" style="background:${esc(cat(h.cat).color)}"></i><button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}</span><small>${esc(describe(h))}</small></button><span class="tag" style="color:${esc(cat(h.cat).color)}">${streak(h) ? plural(streak(h), unitWord(h)) : '—'}</span></li>`).join('')}</ul>` : ''}
    ${g.type !== 'streak' && !reached(g) ? `<button class="btn" data-a="goalhabit" data-id="${esc(g.id)}">+ Add a habit for this goal</button>` : ''}`;
  $('sheetInner').innerHTML = `<div class="sheethead"><div><div class="lab" style="color:${col}">${esc(c.name.toUpperCase())} · ${g.type === 'count' ? 'COUNT UP' : g.type.toUpperCase()} GOAL</div><h2 id="sheetTitle">${esc(g.name)}</h2></div><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <div class="bigstreak"><b style="color:${col}">${big}</b><span>${esc(label)}</span></div>
    <div class="bar big"><i style="width:${pct}%;background:${col}"></i></div>
    <p class="goalstatus">${reached(g) ? `Reached on ${esc(pday(g.doneAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }))}. +${GOAL_XP} XP.` : `${esc(g.type === 'streak' ? 'Keep the streak going.' : timeLeft(g))}${p ? ` · <span class="${p.bad ? 'bad' : ''}">${esc(p.txt)}</span>` : ''}${mo !== null ? ` · habits ${mo}% kept lately` : ''}`}</p>
    ${g.type === 'count' && !reached(g) ? `<div class="btns"><button class="btn" data-a="gplus" data-id="${esc(g.id)}">+1 BY HAND</button><span class="empty-line" style="align-self:center">For progress that isn't a habit check-in.</span></div>` : ''}
    ${steps}${fuel}
    <div class="btns end"><button type="button" class="btn" data-a="gjourney" data-id="${esc(g.id)}">See its journey</button><button type="button" class="btn" data-a="gdelete" data-id="${esc(g.id)}">Delete</button><button type="button" class="btn solid" data-a="gedit" data-id="${esc(g.id)}">Edit</button></div>`;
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
    cells += `<button type="button" class="cd ${cls}${k === today() ? ' now' : ''}" data-a="day" data-d="${k}" ${fut ? 'disabled' : ''} aria-label="${esc(d.toLocaleDateString())}${u ? ', done' : ''}">${d.getDate()}</button>`;
  }
  const pm = new Date(m.getFullYear(), m.getMonth() - 1, 1), nm = new Date(m.getFullYear(), m.getMonth() + 1, 1);
  $('sheetInner').innerHTML = `<div class="sheethead"><div><div class="lab" style="color:${col}">${esc(c.name.toUpperCase())} · ${esc(describe(h).toUpperCase())}</div><h2 id="sheetTitle">${esc(h.name)}</h2></div><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    <div class="bigstreak"><b style="color:${col}">${st}</b><span>${esc((st === 1 ? unitWord(h) : unitWord(h) + 's').toUpperCase())} IN A ROW${isPaused(h) ? ' · PAUSED' : ''}</span></div>
    <div class="stats3"><div><b>${b}</b><small>Best streak</small></div><div><b>${totalChecks(h)}</b><small>Times done</small></div><div><b>+${habitXp(h)}</b><small>${esc(c.name)} XP</small></div></div>
    <div class="calhead"><button type="button" class="mini" data-a="month" data-m="${pm.getFullYear()}-${pad2(pm.getMonth() + 1)}" aria-label="Previous month">‹</button>
      <span class="lab">${esc(m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }).toUpperCase())}</span>
      <button type="button" class="mini" data-a="month" data-m="${nm.getFullYear()}-${pad2(nm.getMonth() + 1)}" ${nm > now() ? 'disabled' : ''} aria-label="Next month">›</button></div>
    <div class="cal" style="--c:${col}"><span class="wd">M</span><span class="wd">T</span><span class="wd">W</span><span class="wd">T</span><span class="wd">F</span><span class="wd">S</span><span class="wd">S</span>${cells}</div>
    <p class="empty-line">Tap a past day to fill in or clear a check-in you forgot.</p>
    ${goalsFor(h).length ? `<p class="lab">FEEDS ${goalsFor(h).length > 1 ? 'THESE GOALS' : 'THIS GOAL'}</p><div class="chips">${goalsFor(h).map(g => `<button type="button" class="chip" data-a="goal" data-id="${esc(g.id)}" style="--c:${esc(cat(g.cat).color)}"><i></i>${esc(g.name)}${reached(g) ? ' ✓' : ` · ${goalProgress(g).cur}/${goalProgress(g).tgt}`}</button>`).join('')}</div>` : ''}
    <div class="btns end"><button type="button" class="btn" data-a="delete" data-id="${esc(h.id)}">Delete</button><button type="button" class="btn" data-a="pause" data-id="${esc(h.id)}">${isPaused(h) ? 'Resume' : 'Pause'}</button><button type="button" class="btn solid" data-a="edit" data-id="${esc(h.id)}">Edit</button></div>`;
}
function toggleDay(id, day) {
  const h = db.habits.find(x => x.id === id); if (!h) return;
  const u = units(h, day), cap = dayCap(h);
  setUnits(h, day, u < cap ? u + 1 : 0);
  if (u < cap && day < (h.start || day)) { h.start = day; h.at = nowIso(); }  // filling in days before the habit was added
  const newly = checkGoals();
  save(); render();
  if (newly.length) toast(`Goal reached: ${newly.map(g => g.name).join(', ')} · +${GOAL_XP} XP`);
}

// ---- events ----
document.addEventListener('click', e => {
  if (e.target.id === 'sheet') { closeSheet(); return; }
  if (e.target.id === 'signOut') { Sync.signOut(); return; }
  if (e.target.closest('#acctLink')) { e.preventDefault(); ui.view = 'home'; saveUi(); render(); $('account').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const b = e.target.closest('[data-a],[data-f],#tabs [data-v]');
  if (!b) return;
  if (b.dataset.f && sheetState && sheetState.type === 'form') { e.preventDefault(); formClick(b); return; }
  if (b.dataset.f && sheetState && sheetState.type === 'cat') {
    e.preventDefault(); sheetState.f.name = $('cName').value;
    if (b.dataset.f === 'ccolor') sheetState.f.color = b.dataset.v; else sheetState.f.shape = b.dataset.v;
    catSheet(sheetState); return;
  }
  if (b.closest('#tabs') && b.dataset.v) { ui.view = b.dataset.v; saveUi(); render(); window.scrollTo({ top: 0 }); return; }
  if (b.dataset.a === 'go') { ui.view = b.dataset.v; if (b.dataset.k) ui[b.dataset.k] = b.dataset.s; saveUi(); render(); window.scrollTo({ top: 0 }); return; }
  if (b.dataset.a === 'sub') { ui[b.dataset.k] = b.dataset.s; saveUi(); render(); return; }
  const a = b.dataset.a, id = b.dataset.id;
  if (a === 'tog') toggle(id);
  else if (a === 'open') { const h = db.habits.find(x => x.id === id); if (h && h.kind === 'habit') openSheet({ type: 'detail', id }); }
  else if (a === 'scale') { ui.scale = b.dataset.s; saveUi(); render(); }
  else if (a === 'prog') { ui.prog = b.dataset.s; saveUi(); render(); }
  else if (a === 'journey') { ui.journey = id; saveUi(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  else if (a === 'gjourney') { ui.view = 'progress'; ui.prog = 'journey'; ui.journey = id; saveUi(); closeSheet(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  else if (a === 'new') openSheet({ type: 'form', f: blankForm() });
  else if (a === 'close') closeSheet();
  else if (a === 'edit') {
    const h = db.habits.find(x => x.id === id);
    openSheet({ type: 'form', id, f: { ...blankForm(h.kind), name: h.name, cat: h.cat, period: h.period || 'day', mode: h.mode || 'once', target: h.target || 3, days: (h.days || []).slice(), goals: goalsFor(h).map(g => g.id) } });
  }
  else if (a === 'delete') remove(id);
  else if (a === 'pause') togglePause(id);
  else if (a === 'day') toggleDay(sheetState.id, b.dataset.d);
  else if (a === 'month') { sheetState.month = b.dataset.m; renderSheet(); }
  else if (a === 'newcat') { const n = db.cats.length; openSheet({ type: 'cat', f: { name: '', color: PALETTE[n % PALETTE.length], shape: SHAPES[n % SHAPES.length] } }); }
  else if (a === 'editcat') { const c = db.cats.find(x => x.id === id); openSheet({ type: 'cat', id, f: { name: c.name, color: c.color, shape: c.shape || 'block' } }); }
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
    toast(newly.length ? `Goal reached: ${g.name} · +${GOAL_XP} XP` : `+1 toward ${g.name} · ${p.cur} of ${p.tgt}`, () => { g.manual[k] = Math.max(0, (g.manual[k] | 0) - 1); if (goalProgress(g).cur < goalProgress(g).tgt) g.doneAt = null; g.at = nowIso(); save(); render(); });
  }
  else if (a === 'gstep') {
    const g = liveGoals().find(x => x.id === b.dataset.g), st = g && (g.steps || []).find(x => x.id === b.dataset.s); if (!st) return;
    st.done = !st.done; st.doneDay = st.done ? today() : null; g.at = nowIso();
    if (!st.done && goalProgress(g).cur < goalProgress(g).tgt) g.doneAt = null;
    const newly = checkGoals(); save(); render();
    toast(newly.length ? `Goal reached: ${g.name} · +${GOAL_XP} XP` : st.done ? `+${XP_CHECK} XP · step done` : 'Step reopened.');
    if (newly.length) pop();
  }
  else if (a === 'gedit') {
    const g = liveGoals().find(x => x.id === id);
    openSheet({ type: 'form', id, f: { ...blankForm('goal'), name: g.name, cat: g.cat, gtype: g.type, gtarget: g.target || 20, unit: g.unit || '', deadline: g.deadline || '', links: (g.links || []).slice(), steps: (g.steps || []).map(x => ({ ...x })) } });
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
document.addEventListener('submit', e => {
  const f = e.target.id;
  if (f === 'habitForm') { e.preventDefault(); submitForm(); }
  else if (f === 'catForm') { e.preventDefault(); saveCat(); }
  else if (f === 'authForm') {
    e.preventDefault();
    const k = (e.submitter && e.submitter.dataset.k) || 'in';
    const email = $('email').value.trim(), pw = $('pw').value;
    if (k !== 'link' && pw.length < 6) { Sync.setAuthMsg('Enter a password of 6+ characters, or use "Email me a link".'); return; }
    k === 'in' ? Sync.signIn(email, pw) : k === 'up' ? Sync.signUp(email, pw) : Sync.sendLink(email);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sheetState) { closeSheet(); return; }
  if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || sheetState) return;
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  e.preventDefault(); openSheet({ type: 'form', f: blankForm() });
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });

// Called by sync.js when the account or synced data changes.
window.App = {
  get db() { return db; }, set db(v) { db = v; },
  migrate, saveLocal, totals, render, renderStats: render,
  authChanged() { render(); },
};

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
