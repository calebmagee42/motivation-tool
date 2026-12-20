// Organization motivation tool: tasks, XP, streaks and a group leaderboard.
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
// log:   {"2026-12-16": 3}  tasks finished per day, yours and the group's
// group: id of the group shown on the Group tab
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
let view = location.hash === '#group' ? 'group' : 'mine';
let G = { groups: [], tasks: [], members: [], loading: false, error: '' };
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
  if (window.Sync) Sync.score(totals());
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

// ---- lists ----
const signedIn = () => !!(window.Sync && Sync.user());
const me = () => (window.Sync && Sync.user() ? Sync.user().id : null);
const activeGroup = () => G.groups.find(g => g.id === db.group) || null;

function render() {
  $('tMine').setAttribute('aria-pressed', view === 'mine');
  $('tGroup').setAttribute('aria-pressed', view === 'group');
  const g = view === 'group';
  const grp = g && activeGroup();
  $('add').hidden = g && !grp;
  $('list').hidden = g && !grp;
  $('listTitle').textContent = g ? 'Shared list' : 'Today';
  $('newTask').placeholder = g ? 'Add a group task' : 'Add a task';
  $('levelView').hidden = !!grp;
  $('groupView').hidden = !grp;
  renderGroupBar();
  if (!g) {
    const open = db.tasks.filter(t => !t.del);
    const done = open.filter(t => t.done && t.day === today()).length, left = open.filter(t => !t.done).length;
    $('count').textContent = open.length ? `${done} done today · ${left} left` : '';
    $('note').textContent = signedIn() ? '' : `Each task is worth +${PTS} XP. Saved on this device; sign in to sync.`;
    renderList(open, false);
  } else if (grp) {
    const done = G.tasks.filter(t => t.done).length;
    $('count').textContent = G.tasks.length ? `${done} of ${G.tasks.length} done` : '';
    $('note').textContent = G.error || '';
    renderList(G.tasks, true);
  } else {
    $('count').textContent = '';
    $('note').textContent = G.loading ? 'Loading your groups…' : (G.error || '');
  }
  renderBoard();
  renderAccount();
}

const CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#1A0904" stroke-width="3.2" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
function renderList(arr, isGroup) {
  arr = arr.slice().sort((a, b) => (a.done - b.done) || ((b.ts || 0) - (a.ts || 0)));
  if (!arr.length) {
    $('list').innerHTML = `<li class="empty">${isGroup ? 'No group tasks yet. Add the first one.' : 'No tasks yet. Add one above to start your streak.'}</li>`;
    return;
  }
  $('list').innerHTML = arr.map(t => `<li class="${t.done ? 'done' : ''}" data-id="${esc(t.id)}">
    <button class="chk" data-a="tog" aria-label="${t.done ? 'Mark not done' : 'Mark done'}: ${esc(t.t)}"><i>${t.done ? CHECK : ''}</i></button>
    <span class="t">${esc(t.t)}${isGroup && t.done ? `<span class="who-did">done by ${esc(who(t.by))}</span>` : ''}</span>
    ${t.done ? '' : `<span class="plus">+${PTS}</span>`}
    <button class="del" data-a="del" aria-label="Delete: ${esc(t.t)}">×</button></li>`).join('');
}
function who(id) {
  if (id && id === me()) return 'you';
  const m = G.members.find(x => x.user_id === id);
  return (m && m.name) || 'someone';
}

// The leaderboard: big pillars in the Group view, a small chart beside your list.
function renderBoard() {
  const grp = activeGroup();
  const td = today(), y = dstr(back(1));
  const arr = G.members.map(m => ({ ...m, st: (m.last_day === td || m.last_day === y) ? (m.streak | 0) : 0 }))
    .sort((a, b) => (b.xp | 0) - (a.xp | 0)).slice(0, 8);
  const mx = Math.max(1, ...arr.map(m => m.xp | 0));
  const nm = m => (m.user_id === me() ? 'You' : (m.name || 'Player'));
  $('miniCard').hidden = !(grp && view === 'mine' && arr.length);
  if (!grp) return;
  $('grpName').textContent = grp.name;
  $('grpCodeLine').textContent = `GROUP · CODE ${grp.code}`;
  $('miniTitle').textContent = grp.name.toUpperCase();
  const fig = '<svg class="figure" viewBox="0 0 14 26" aria-hidden="true"><circle cx="7" cy="4" r="3.4" fill="#2A0F05"/><path d="M4 9h6l1.2 9h-2l-1 8h-2.4l-1-8h-2z" fill="#2A0F05"/></svg>';
  $('pillars').innerHTML = arr.length ? arr.map((m, i) => `<div class="pillar${m.user_id === me() ? ' me' : ''}">
      ${i === 0 && (m.xp | 0) > 0 ? fig : ''}
      <div class="col" style="height:${Math.max(12, (m.xp | 0) / mx * 100)}%;background:${['#8C3510', '#A64418', '#C65A24', '#D9692C'][Math.min(i, 3)]}"><span>${m.xp | 0}</span></div>
      <div class="who">${esc(nm(m))}<small>Lv ${Math.floor((m.xp | 0) / PER_LEVEL) + 1} · ${m.st} day${m.st === 1 ? '' : 's'}</small></div>
    </div>`).join('') : '<p class="empty" style="color:#2A0F05">No one here yet.</p>';
  $('mini').innerHTML = arr.map(m => `<div class="b${m.user_id === me() ? ' me' : ''}" title="${esc(nm(m))}: ${m.xp | 0} XP"><div class="track"><div class="bar" style="height:${Math.max(4, (m.xp | 0) / mx * 100)}%"></div></div><span>${esc(nm(m))}</span></div>`).join('');
}

function renderGroupBar() {
  const bar = $('groupBar'), setup = $('groupSetup');
  if (view !== 'group') { bar.hidden = true; setup.hidden = true; return; }
  if (!window.Sync) {
    bar.hidden = true; setup.hidden = false;
    setup.innerHTML = '<p class="empty">Group play needs an internet connection. Your own tasks still work offline.</p>';
    return;
  }
  if (!signedIn()) {
    bar.hidden = true; setup.hidden = false;
    setup.innerHTML = '<p class="empty">Sign in to make a group or join one with a code. <a href="#account">Sign in below</a>.</p>';
    return;
  }
  const grp = activeGroup();
  setup.hidden = !!grp && !setupOpen;
  bar.hidden = !grp;
  if (grp) {
    const opts = G.groups.length > 1
      ? `<select id="grpPick" aria-label="Switch group">${G.groups.map(g => `<option value="${esc(g.id)}"${g.id === grp.id ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : `<b>${esc(grp.name)}</b>`;
    bar.innerHTML = `${opts}<span>Code <span class="code">${esc(grp.code)}</span></span><span class="sp"></span>
      <button id="grpCopy">Copy code</button><button id="grpMore">${setupOpen ? 'Close' : 'New / join'}</button><button id="grpLeave">Leave</button>`;
  }
  if (!setup.hidden) {
    setup.innerHTML = `<div class="setup">
      <div><h3>Make a group</h3><form id="grpCreate"><input id="grpName" placeholder="Group name" maxlength="60" required><button>Create</button></form></div>
      <div><h3>Join with a code</h3><form id="grpJoin"><input id="grpCode" placeholder="6-letter code" maxlength="12" autocapitalize="characters" required><button>Join</button></form></div>
    </div>`;
  }
}
let setupOpen = false;

function renderAccount() {
  const el = $('account');
  $('acctLink').setAttribute('aria-label', signedIn() ? 'Account' : 'Sign in');
  if (!window.Sync) { el.innerHTML = '<h2>Account</h2><p class="empty">Sign-in is unavailable while offline.</p>'; return; }
  const u = Sync.user();
  if (u) {
    el.innerHTML = `<div class="acct"><h2>ACCOUNT</h2>
      <p>Signed in as <b>${esc(Sync.name())}</b> <span class="status">(${esc(u.email || '')})</span></p>
      <form id="nameForm"><input id="dispName" placeholder="Display name" maxlength="20" value="${esc(Sync.rawName())}"><button>Save name</button></form>
      <p class="status">${esc(Sync.status() || 'Your tasks are backed up to your account.')}</p>
      <div class="btns"><button class="btn" id="signOut">Sign out</button></div></div>`;
  } else {
    el.innerHTML = `<div class="acct"><h2>ACCOUNT</h2>
      <p class="status">Sign in to sync between devices and play with a group.</p>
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

// ---- group tasks ----
async function refreshGroups() {
  if (!signedIn()) { G = { groups: [], tasks: [], members: [], loading: false, error: '' }; render(); return; }
  G.loading = true; G.error = ''; render();
  try {
    G.groups = await Sync.groups();
    if (!G.groups.find(g => g.id === db.group)) { db.group = G.groups[0] ? G.groups[0].id : null; save(); }
    await refreshGroup();
  } catch (e) { G.error = 'Couldn’t load groups: ' + e.message; }
  G.loading = false; render();
}
async function refreshGroup() {
  if (!db.group || !signedIn()) { G.tasks = []; G.members = []; return; }
  try {
    const r = await Sync.groupData(db.group);
    G.tasks = r.tasks; G.members = r.members; G.error = '';
  } catch (e) { G.error = 'Couldn’t load the group: ' + e.message; }
  render();
}
async function addGroup(text) {
  try { await Sync.addTask(db.group, text); await refreshGroup(); } catch (e) { toast('Couldn’t add: ' + e.message); }
}
async function toggleGroup(id) {
  const t = G.tasks.find(x => x.id === id); if (!t) return;
  if (t.done && t.by && t.by !== me()) { toast(`Only ${who(t.by)} can undo that one.`); return; }
  const done = !t.done, prev = t.day;
  try {
    await Sync.setDone(id, done);
    if (done) { bump(1); toast(`+${PTS} XP`); } else if (prev === today()) bump(-1);
  } catch (e) { toast('Couldn’t save: ' + e.message); }
  refreshGroup();
}
async function delGroup(id) {
  const t = G.tasks.find(x => x.id === id); if (!t) return;
  try {
    await Sync.deleteTask(id);
    G.tasks = G.tasks.filter(x => x.id !== id); render();
    toast('Task deleted', async () => { try { await Sync.restoreTask(t, db.group); } catch (e) { toast('Couldn’t restore: ' + e.message); } refreshGroup(); });
  } catch (e) { toast('Couldn’t delete: ' + e.message); }
}

// ---- events ----
$('add').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('newTask').value.trim(); if (!v) return;
  $('newTask').value = '';
  view === 'group' ? addGroup(v) : addMine(v);
});
$('list').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = b.closest('li').dataset.id, g = view === 'group';
  if (b.dataset.a === 'tog') g ? toggleGroup(id) : toggleMine(id);
  else g ? delGroup(id) : delMine(id);
});
function setView(v) {
  view = v;
  history.replaceState(null, '', v === 'group' ? '#group' : '#mine');
  render();
  if (v === 'group' && signedIn()) refreshGroups();
}
$('tMine').addEventListener('click', () => setView('mine'));
$('tGroup').addEventListener('click', () => setView('group'));

document.addEventListener('change', e => {
  if (e.target.id === 'grpPick') { db.group = e.target.value; save(); G.tasks = []; G.members = []; render(); refreshGroup(); }
});
document.addEventListener('click', async e => {
  const id = e.target.id;
  if (id === 'grpCopy') {
    const g = activeGroup(); if (!g) return;
    try { await navigator.clipboard.writeText(g.code); toast('Code copied. Send it to your group.'); } catch (err) { toast('Code: ' + g.code); }
  } else if (id === 'grpMore') { setupOpen = !setupOpen; render(); }
  else if (id === 'grpLeave') {
    const g = activeGroup(); if (!g) return;
    if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = 'Tap to leave'; return; }
    try { await Sync.leave(g.id); db.group = null; save(); toast(`You left ${g.name}.`); } catch (err) { toast('Couldn’t leave: ' + err.message); }
    refreshGroups();
  } else if (id === 'signOut') { Sync.signOut(); }
});
document.addEventListener('submit', async e => {
  const f = e.target.id;
  if (f === 'grpCreate' || f === 'grpJoin') {
    e.preventDefault();
    try {
      const g = f === 'grpCreate' ? await Sync.createGroup($('grpName').value.trim()) : await Sync.joinGroup($('grpCode').value.trim());
      db.group = g.id; save(); setupOpen = false;
      toast(f === 'grpCreate' ? `Group made. Share code ${g.code}.` : `You joined ${g.name}.`);
      Sync.score(totals());
      refreshGroups();
    } catch (err) { toast(err.message); }
  } else if (f === 'authForm') {
    e.preventDefault();
    const k = (e.submitter && e.submitter.dataset.k) || 'in';
    const email = $('email').value.trim(), pw = $('pw').value;
    if (k !== 'link' && pw.length < 6) { Sync.setAuthMsg('Enter a password of 6+ characters, or use "Email me a link".'); return; }
    k === 'in' ? Sync.signIn(email, pw) : k === 'up' ? Sync.signUp(email, pw) : Sync.sendLink(email);
  } else if (f === 'nameForm') {
    e.preventDefault();
    await Sync.setName($('dispName').value.trim());
    Sync.score(totals(), true);
    refreshGroup();
  }
});
// Desktop shortcut: N jumps to the new-task box.
document.addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || $('add').hidden) return;
  e.preventDefault(); $('newTask').focus();
});
addEventListener('hashchange', () => {
  if (location.hash === '#group' || location.hash === '#mine') setView(location.hash.slice(1));
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { renderStats(); if (view === 'group') refreshGroup(); }
});
setInterval(() => { if (document.visibilityState === 'visible' && view === 'group' && signedIn()) refreshGroup(); }, 30000);

// Called by sync.js when the account or synced data changes.
window.App = {
  get db() { return db; }, set db(v) { db = v; },
  saveLocal() { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {} },
  totals, render, renderStats, refreshGroups,
  authChanged() { render(); if (signedIn()) refreshGroups(); else { G = { groups: [], tasks: [], members: [], loading: false, error: '' }; render(); } },
};

renderStats();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
