// Organization motivation tool: tasks, XP and streaks.
// Your own tasks live on this device (and sync to your account when signed in, see sync.js).
'use strict';
const STORE = 'omt-v1';
const PTS = 10;            // XP per finished task
const PER_LEVEL = 100;     // XP per level

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dstr(new Date());
const back = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const nowIso = () => new Date().toISOString();

// ---- saved data ----
// tasks: [{id, t, done, day, ts, at, del}]  (del marks a deleted task so the delete syncs)
// log:   {"2026-12-16": 3}  tasks finished per day
// group: unused; kept so data saved by the group version still loads
function load() {
  try {
    const o = JSON.parse(localStorage.getItem(STORE)) || {};
    return { tasks: o.tasks || [], log: o.log || {}, group: o.group || null };
  } catch (e) { return { tasks: [], log: {}, group: null }; }
}
let db = load();
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {}
  if (window.Sync) Sync.changed();
}

// ---- screen state ----
let lastLevel = null, undoFn = null, toastT = null;

// ---- stats ----
function totals() {
  let pts = 0;
  for (const k in db.log) pts += (db.log[k] | 0) * PTS;
  let streak = 0, i = (db.log[today()] | 0) > 0 ? 0 : 1;
  while ((db.log[dstr(back(i))] | 0) > 0) { streak++; i++; }
  const last = Object.keys(db.log).filter(k => db.log[k] > 0).sort().pop() || null;
  return { pts, streak, td: db.log[today()] | 0, last };
}
function bump(delta) {
  const k = today();
  db.log[k] = Math.max(0, (db.log[k] | 0) + delta);
  save();
  renderStats();
}

const pad2 = n => String(n).padStart(2, '0');
function renderStats() {
  const { pts, streak, td } = totals();
  const lv = Math.floor(pts / PER_LEVEL) + 1, xp = pts % PER_LEVEL;
  $('lvl').textContent = pad2(lv);
  $('xpt').textContent = `${xp} / ${PER_LEVEL} XP`;
  $('toNext').textContent = `${PER_LEVEL - xp} TO LEVEL ${pad2(lv + 1)}`;
  const on = Math.floor(xp / (PER_LEVEL / 10));
  $('xpSegs').innerHTML = Array.from({ length: 10 }, (_, i) => `<i${i < on ? ' class="on"' : ''}></i>`).join('');
  $('streak').textContent = streak;
  $('pts').textContent = pts;
  $('today').textContent = td;
  const d = new Date();
  $('dateLine').textContent = `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'short' })}`.toUpperCase() + (streak ? ` · DAY ${streak}` : '');
  if (lastLevel !== null && lv > lastLevel) {
    toast(`Level up. You reached level ${lv}.`);
    const b = $('lvl'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  }
  lastLevel = lv;
  renderChart();
}

function renderChart() {
  const rows = [];
  for (let i = 6; i >= 0; i--) {
    const d = back(i);
    rows.push({ l: d.toLocaleDateString(undefined, { weekday: 'narrow' }), n: db.log[dstr(d)] | 0, now: !i });
  }
  const mx = Math.max(1, ...rows.map(r => r.n));
  $('chart').innerHTML = rows.map(r => `<div class="b${r.now ? ' now' : ''}" title="${r.n * PTS} XP"><div class="track"><div class="bar" style="height:${r.n / mx * 100}%"></div></div>${esc(r.l)}</div>`).join('');
}

// ---- list ----
const signedIn = () => !!(window.Sync && Sync.user());

function render() {
  const open = db.tasks.filter(t => !t.del);
  const done = open.filter(t => t.done && t.day === today()).length, left = open.filter(t => !t.done).length;
  $('count').textContent = open.length ? `${done} done today · ${left} left` : '';
  $('note').textContent = signedIn() ? '' : `Each task is worth +${PTS} XP. Saved on this device; sign in to sync.`;
  renderList(open);
  renderAccount();
}

const CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#1A0904" stroke-width="3.2" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
function renderList(arr) {
  arr = arr.slice().sort((a, b) => (a.done - b.done) || ((b.ts || 0) - (a.ts || 0)));
  if (!arr.length) {
    $('list').innerHTML = `<li class="empty">No tasks yet. Add one above to start your streak.</li>`;
    return;
  }
  $('list').innerHTML = arr.map(t => `<li class="${t.done ? 'done' : ''}" data-id="${esc(t.id)}">
    <button class="chk" data-a="tog" aria-label="${t.done ? 'Mark not done' : 'Mark done'}: ${esc(t.t)}"><i>${t.done ? CHECK : ''}</i></button>
    <span class="t">${esc(t.t)}</span>
    ${t.done ? '' : `<span class="plus">+${PTS}</span>`}
    <button class="del" data-a="del" aria-label="Delete: ${esc(t.t)}">×</button></li>`).join('');
}
function renderAccount() {
  const el = $('account');
  $('acctLink').setAttribute('aria-label', signedIn() ? 'Account' : 'Sign in');
  if (!window.Sync) { el.innerHTML = '<h2>Account</h2><p class="empty">Sign-in is unavailable while offline.</p>'; return; }
  const u = Sync.user();
  if (u) {
    el.innerHTML = `<div class="acct"><h2>ACCOUNT</h2>
      <p>Signed in as <b>${esc(u.email || Sync.name())}</b></p>
      <p class="status">${esc(Sync.status() || 'Your tasks are backed up to your account.')}</p>
      <div class="btns"><button class="btn" id="signOut">Sign out</button></div></div>`;
  } else {
    el.innerHTML = `<div class="acct"><h2>ACCOUNT</h2>
      <p class="status">Sign in to sync your tasks between devices.</p>
      <form id="authForm"><input id="email" type="email" placeholder="Email" autocomplete="email" required>
      <input id="pw" type="password" placeholder="Password (6+ characters)" autocomplete="current-password" minlength="6">
      <div class="btns" style="flex-basis:100%"><button class="btn solid" data-k="in">Sign in</button><button class="btn" data-k="up">Create account</button><button class="btn" data-k="link">Email me a link</button></div></form>
      <p class="status" id="authStatus">${Sync.authMsg()}</p></div>`;
  }
}

// ---- toast ----
function toast(msg, undo) {
  $('toastMsg').textContent = msg;
  undoFn = undo || null;
  $('undo').hidden = !undo;
  $('toast').hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { $('toast').hidden = true; undoFn = null; }, undo ? 6000 : 3000);
}
$('undo').addEventListener('click', () => { const f = undoFn; $('toast').hidden = true; undoFn = null; if (f) f(); });

// ---- my tasks ----
function addMine(text) {
  const t = { id: uid(), t: text, done: false, day: null, ts: Date.now(), at: nowIso() };
  db.tasks.push(t); save(); render();
}
function toggleMine(id) {
  const t = db.tasks.find(x => x.id === id); if (!t) return;
  const prev = t.day;
  t.done = !t.done; t.day = t.done ? today() : null; t.at = nowIso();
  if (t.done) { bump(1); toast(`+${PTS} XP`); } else if (prev === today()) bump(-1); else save();
  render();
}
function delMine(id) {
  const t = db.tasks.find(x => x.id === id); if (!t) return;
  t.del = true; t.at = nowIso(); save(); render();
  toast('Task deleted', () => { t.del = false; t.at = nowIso(); save(); render(); });
}

// ---- events ----
$('add').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('newTask').value.trim(); if (!v) return;
  $('newTask').value = '';
  addMine(v);
});
$('list').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = b.closest('li').dataset.id;
  b.dataset.a === 'tog' ? toggleMine(id) : delMine(id);
});
document.addEventListener('click', e => {
  if (e.target.id === 'signOut') Sync.signOut();
});
document.addEventListener('submit', e => {
  const f = e.target.id;
  if (f === 'authForm') {
    e.preventDefault();
    const k = (e.submitter && e.submitter.dataset.k) || 'in';
    const email = $('email').value.trim(), pw = $('pw').value;
    if (k !== 'link' && pw.length < 6) { Sync.setAuthMsg('Enter a password of 6+ characters, or use "Email me a link".'); return; }
    k === 'in' ? Sync.signIn(email, pw) : k === 'up' ? Sync.signUp(email, pw) : Sync.sendLink(email);
  }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { renderStats(); render(); } });
// Desktop shortcut: N jumps to the new-task box.
document.addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  e.preventDefault(); $('newTask').focus();
});
// Called by sync.js when the account or synced data changes.
window.App = {
  get db() { return db; }, set db(v) { db = v; },
  saveLocal() { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {} },
  totals, render, renderStats,
  authChanged() { render(); },
};

renderStats();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
