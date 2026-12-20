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
function migrate(o) {
  o = o || {};
  if (o.v === 2) {
    const cats = (o.cats && o.cats.length) ? o.cats : DEFAULT_CATS.map(c => ({ ...c, at: BASE_AT }));
    return { v: 2, cats, habits: o.habits || [], checks: o.checks || {}, legacy: o.legacy || {} };
  }
  const habits = (o.tasks || []).map(t => ({
    id: t.id, kind: 'task', name: t.t, cat: 'mind', done: !!t.done, doneDay: t.day || null, legacy: true,
    ts: t.ts || Date.now(), at: t.at || nowIso(), del: !!t.del,
  }));
  return { v: 2, cats: DEFAULT_CATS.map(c => ({ ...c, at: BASE_AT })), habits, checks: {}, legacy: { ...(o.log || {}) } };
}
function load() { try { return migrate(JSON.parse(localStorage.getItem(STORE))); } catch (e) { return migrate(null); } }
let db = load();
function saveLocal() { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {} }
function save() { saveLocal(); if (window.Sync) Sync.changed(); }

let ui = { view: 'today', scale: 'day' };
try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_STORE) || '{}') }; } catch (e) {}
const saveUi = () => { try { localStorage.setItem(UI_STORE, JSON.stringify(ui)); } catch (e) {} };

const liveCats = () => db.cats.filter(c => !c.del);
const cat = id => db.cats.find(c => c.id === id) || { id, name: 'Other', color: '#C38D69', shape: 'block' };
const liveHabits = () => db.habits.filter(h => !h.del && h.kind === 'habit');
const liveTasks = () => db.habits.filter(h => !h.del && h.kind === 'task');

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

// ---- totals, levels ----
function catXp(id) {
  let xp = 0;
  for (const h of db.habits) {
    if (h.cat !== id) continue;
    if (h.kind === 'habit') xp += habitXp(h);
    else if (h.done && !h.legacy && !h.del) xp += XP_CHECK;
  }
  return xp;
}
const legacyXp = () => Object.values(db.legacy).reduce((a, n) => a + (n | 0), 0) * XP_CHECK;
function totals() {
  const lc = liveCats();
  const cats = lc.map(c => { const xp = catXp(c.id); return { ...c, xp, lvl: Math.floor(xp / PER_LEVEL) + 1 }; });
  const orphan = db.habits.filter(h => !lc.some(c => c.id === h.cat)).reduce((a, h) => a + (h.kind === 'habit' ? habitXp(h) : (h.done && !h.legacy && !h.del ? XP_CHECK : 0)), 0);
  const pts = cats.reduce((a, c) => a + c.xp, 0) + legacyXp() + orphan;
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

// ---- header ----
function renderStats() {
  const t = totals(), xp = t.pts % PER_LEVEL, st = dayStreak();
  $('lvl').textContent = pad2(t.lvl);
  $('xpLine').innerHTML = `<span>${xp} / ${PER_LEVEL} XP</span><span>${st ? plural(st, 'day') + ' in a row' : 'Start a streak today'}</span>`;
  const d = new Date();
  $('dateLine').textContent = `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'short' })}`.toUpperCase();
  renderSkyline(t);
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
  return `<li class="${(h.period === 'day' ? doneToday : isMet) ? 'done' : ''}">${checkBox(h, state, col)}
    <button class="t" data-a="open" data-id="${esc(h.id)}"><span class="name">${esc(h.name)}</span><small>${esc(sub)}</small></button>${right}</li>`;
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
  const tabs = ['day', 'week', 'month'].map(s => `<button role="tab" aria-selected="${s === scale}" data-a="scale" data-s="${s}">${s.toUpperCase()}</button>`).join('');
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
  return `<div class="viewhead"><div role="tablist" aria-label="Timescale" class="scale">${tabs}</div><span class="count">${esc(summary)}</span></div>${body}`;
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
  const cats = liveCats().map(c => `<li><i class="sw" style="background:${esc(c.color)}"></i><span class="t"><span class="name">${esc(c.name)}</span><small>${plural(liveHabits().filter(h => h.cat === c.id).length, 'habit')}</small></span>${DEFAULT_CATS.some(d => d.id === c.id) ? '' : `<button class="mini" data-a="delcat" data-id="${esc(c.id)}">Remove</button>`}</li>`).join('');
  return `<div class="viewhead"><h2>Your habits</h2><span class="count">${all.length ? plural(all.length, 'habit') : ''}</span></div>
    ${all.length ? grouped(all, row) : emptyState('No habits yet.')}
    <div class="viewhead"><h2>One-time tasks</h2><span class="count">${open.length ? open.length + ' open' : ''}</span></div>
    ${open.length || done.length ? `<ul class="list">${[...open, ...done].map(habitRow).join('')}</ul>` : '<p class="empty-line">No tasks. Add one with the + button.</p>'}
    <div class="viewhead"><h2>Categories</h2></div><ul class="list slim">${cats}</ul>
    <button class="btn" data-a="newcat">+ New category</button>`;
}
function viewProgress(t) {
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
  return `<div class="viewhead"><h2>Progress</h2><span class="count">Level ${t.lvl} · ${t.pts} XP</span></div>
    <div class="bar big"><i style="width:${xp}%"></i></div><p class="empty-line">${PER_LEVEL - xp} XP to level ${t.lvl + 1}. Every category's XP adds up to your overall level.</p>
    <div class="catcards">${cats}</div>
    <div class="cards">
      <section class="card"><h3>LAST 7 DAYS</h3><div class="week">${rows.map(r => `<div class="b${r.now ? ' now' : ''}" title="${r.n} done"><div class="track"><div class="bar" style="height:${r.n / mx * 100}%"></div></div>${esc(r.l)}</div>`).join('')}</div></section>
      <section class="card"><h3>LONGEST STREAKS RIGHT NOW</h3>${top.length ? `<ul class="list slim">${top.map(({ h, s }) => `<li><i class="sw" style="background:${esc(cat(h.cat).color)}"></i><span class="t"><span class="name">${esc(h.name)}</span></span><span class="tag">${plural(s, unitWord(h))}</span></li>`).join('')}</ul>` : '<p class="empty-line">Check off a habit to start one.</p>'}</section>
    </div>`;
}

// ---- render ----
const signedIn = () => !!(window.Sync && Sync.user());
function render() {
  const t = renderStats();
  for (const b of document.querySelectorAll('#tabs [data-v]')) b.setAttribute('aria-current', b.dataset.v === ui.view ? 'page' : 'false');
  $('view').innerHTML = ui.view === 'habits' ? viewHabits() : ui.view === 'progress' ? viewProgress(t) : viewToday();
  $('account').hidden = ui.view !== 'habits';   // account lives at the bottom of the Habits tab
  renderAccount();
  if (sheetState && sheetState.type === 'detail') renderSheet();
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
  save();
  const after = totals(), gained = after.pts - before.pts, c = cat(h.cat);
  const bc = before.cats.find(x => x.id === c.id), ac = after.cats.find(x => x.id === c.id);
  if (after.lvl > before.lvl) { toast(`Level up. You're level ${after.lvl}.`); pop(); }
  else if (ac && bc && ac.lvl > bc.lvl) toast(`${c.name} reached level ${ac.lvl}.`);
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
function blankForm(kind) { return { kind: kind || 'habit', name: '', cat: liveCats()[0] ? liveCats()[0].id : 'mind', period: 'day', mode: 'once', target: 3, days: [], newCat: false, catName: '', catColor: PALETTE[3] }; }

function renderSheet() {
  const s = sheetState; if (!s) return;
  if (s.type === 'form') renderForm(s); else renderDetail(s);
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
  const xpLine = f.kind === 'habit'
    ? `+${XP_CHECK} XP each time${f.period !== 'day' && f.mode !== 'once' ? `, plus a +${XP_BONUS} bonus for every full ${f.period}` : ''}.`
    : `+${XP_CHECK} XP when it's done.`;
  $('sheetInner').innerHTML = `<form id="habitForm" novalidate>
    <div class="sheethead"><h2 id="sheetTitle">${edit ? 'Edit' : 'New'} ${f.kind === 'task' ? 'task' : 'habit'}</h2><button type="button" class="x" data-a="close" aria-label="Close">×</button></div>
    ${edit ? '' : seg('kind', [['habit', 'HABIT'], ['task', 'ONE-TIME TASK']], f.kind)}
    <label class="field"><span class="lab">NAME</span><input id="fName" value="${esc(f.name)}" maxlength="80" placeholder="${f.kind === 'task' ? 'e.g. Email advisor' : 'e.g. Read 20 pages'}" autofocus autocomplete="off"></label>
    <p class="lab">CATEGORY</p><div class="chips">${catChips}</div>${newCat}
    ${how}
    <p class="xpnote">${xpLine}</p>
    <p class="formerr" id="formErr" role="alert"></p>
    <button class="btn solid wide">${edit ? 'SAVE' : f.kind === 'task' ? 'ADD TASK' : 'ADD HABIT'}</button>
  </form>`;
}
function readFields() {
  if (!sheetState || !sheetState.f) return;
  const el = $('fName'); if (el) sheetState.f.name = el.value;
  const c = $('fCatName'); if (c) sheetState.f.catName = c.value;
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
  let catId = f.cat;
  if (f.newCat) {
    const nm = f.catName.trim(); if (!nm) return err('Name the new category, or pick one above.');
    const n = db.cats.length;
    const c = { id: uid(), name: nm, color: f.catColor, shape: SHAPES[3 + ((n - 3) % 3 + 3) % 3], at: nowIso() };
    db.cats.push(c); catId = c.id;
  }
  if (s.id) {
    const h = db.habits.find(x => x.id === s.id);
    Object.assign(h, { name: f.name.trim(), cat: catId, at: nowIso() });
    if (h.kind === 'habit') Object.assign(h, { period: f.period, mode: f.mode, target: f.target, days: f.days.slice().sort((a, b) => a - b) });
    save(); closeSheet(); render(); toast('Saved.');
  } else {
    const h = { id: uid(), kind: f.kind, name: f.name.trim(), cat: catId, ts: Date.now(), at: nowIso() };
    if (f.kind === 'habit') Object.assign(h, { period: f.period, mode: f.mode, target: f.target, days: f.days.slice().sort((a, b) => a - b), start: today(), pauses: [] });
    else Object.assign(h, { done: false, doneDay: null });
    db.habits.push(h); save(); closeSheet();
    ui.view = 'today'; ui.scale = 'day'; saveUi(); render();
    toast(f.kind === 'task' ? 'Task added.' : `Habit added: ${describe(h).toLowerCase()}.`);
  }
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
    <div class="btns end"><button type="button" class="btn" data-a="delete" data-id="${esc(h.id)}">Delete</button><button type="button" class="btn" data-a="pause" data-id="${esc(h.id)}">${isPaused(h) ? 'Resume' : 'Pause'}</button><button type="button" class="btn solid" data-a="edit" data-id="${esc(h.id)}">Edit</button></div>`;
}
function toggleDay(id, day) {
  const h = db.habits.find(x => x.id === id); if (!h) return;
  const u = units(h, day), cap = dayCap(h);
  setUnits(h, day, u < cap ? u + 1 : 0);
  if (u < cap && day < (h.start || day)) { h.start = day; h.at = nowIso(); }  // filling in days before the habit was added
  save(); render();
}

// ---- events ----
document.addEventListener('click', e => {
  if (e.target.id === 'sheet') { closeSheet(); return; }
  if (e.target.id === 'signOut') { Sync.signOut(); return; }
  if (e.target.closest('#acctLink')) { e.preventDefault(); ui.view = 'habits'; saveUi(); render(); $('account').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const b = e.target.closest('[data-a],[data-f],#tabs [data-v]');
  if (!b) return;
  if (b.dataset.f && sheetState && sheetState.type === 'form') { e.preventDefault(); formClick(b); return; }
  if (b.closest('#tabs') && b.dataset.v) { ui.view = b.dataset.v; saveUi(); render(); window.scrollTo({ top: 0 }); return; }
  const a = b.dataset.a, id = b.dataset.id;
  if (a === 'tog') toggle(id);
  else if (a === 'open') { const h = db.habits.find(x => x.id === id); if (h && h.kind === 'habit') openSheet({ type: 'detail', id }); }
  else if (a === 'scale') { ui.scale = b.dataset.s; saveUi(); render(); }
  else if (a === 'new') openSheet({ type: 'form', f: blankForm() });
  else if (a === 'close') closeSheet();
  else if (a === 'edit') {
    const h = db.habits.find(x => x.id === id);
    openSheet({ type: 'form', id, f: { ...blankForm(h.kind), name: h.name, cat: h.cat, period: h.period || 'day', mode: h.mode || 'once', target: h.target || 3, days: (h.days || []).slice() } });
  }
  else if (a === 'delete') remove(id);
  else if (a === 'pause') togglePause(id);
  else if (a === 'day') toggleDay(sheetState.id, b.dataset.d);
  else if (a === 'month') { sheetState.month = b.dataset.m; renderSheet(); }
  else if (a === 'newcat') openSheet({ type: 'form', f: { ...blankForm('habit'), newCat: true } });
  else if (a === 'delcat') {
    const c = db.cats.find(x => x.id === id); if (!c) return;
    if (db.habits.some(h => !h.del && h.cat === id)) { toast(`Move or delete ${c.name}'s habits first.`); return; }
    c.del = true; c.at = nowIso(); save(); render();
    toast(`Removed ${c.name}.`, () => { c.del = false; c.at = nowIso(); save(); render(); });
  }
});
document.addEventListener('submit', e => {
  const f = e.target.id;
  if (f === 'habitForm') { e.preventDefault(); submitForm(); }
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
