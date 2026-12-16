// Organization motivation tool: sign-in, sync and groups through Supabase.
// Uses the same Supabase project (and the same accounts) as The Deck. Tables are set up by supabase-setup.sql.
'use strict';
const SB_URL = 'https://bpobcolqbylzzksktktk.supabase.co';
const SB_KEY = 'sb_publishable_cayWOjt6yKb7M8opwwYYtQ_weQIE1JA';

window.Sync = (() => {
  let client = null;
  try { client = supabase.createClient(SB_URL, SB_KEY); } catch (e) { return null; }
  let user = null, status = '', authMsg = '', busy = false, lastSig = '', timer = null, scoreTimer = null, scoreSig = '';

  const errText = e => (e && (e.message || e.error_description)) || String(e);
  const fail = e => { throw new Error(errText(e)); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rawName = () => (user && user.user_metadata && user.user_metadata.username) || '';
  const name = () => rawName() || ((user && user.email) || '').split('@')[0] || 'Player';

  // ---- your own tasks: one row per user in omt_user_data ----
  const sig = () => JSON.stringify([App.db.tasks, App.db.log]);
  function merge(local, remote) {
    const tasks = new Map();
    for (const t of [...(remote.tasks || []), ...(local.tasks || [])]) {
      if (!t || !t.id) continue;
      const old = tasks.get(t.id);
      if (!old || (t.at || '') >= (old.at || '')) tasks.set(t.id, t);
    }
    const log = { ...(remote.log || {}) };
    for (const [k, v] of Object.entries(local.log || {})) log[k] = Math.max(v | 0, log[k] | 0);
    return { tasks: [...tasks.values()], log, group: local.group || remote.group || null };
  }
  async function pull() {
    if (!user || busy) return;
    busy = true; status = 'Syncing…'; App.render();
    try {
      const { data, error } = await client.from('omt_user_data').select('data').eq('user_id', user.id).maybeSingle();
      if (error) throw error;
      App.db = merge(App.db, (data && data.data) || {});
      App.saveLocal();
      busy = false;
      App.renderStats();
      await push(true);
      score(App.totals());
    } catch (e) {
      busy = false; status = 'Sync failed: ' + errText(e); App.render();
    }
  }
  async function push(force) {
    if (!user || busy) return;
    const s = sig();
    if (!force && s === lastSig) return;
    busy = true;
    try {
      const { error } = await client.from('omt_user_data').upsert({
        user_id: user.id, data: { tasks: App.db.tasks, log: App.db.log, group: App.db.group }, updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      lastSig = s; status = 'Synced ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (e) { status = 'Sync failed: ' + errText(e); }
    busy = false; App.render();
  }

  // ---- your score on every group you're in ----
  function score(t, force) {
    if (!user) return;
    clearTimeout(scoreTimer);
    scoreTimer = setTimeout(async () => {
      const row = { name: name().slice(0, 40), xp: t.pts, streak: t.streak, last_day: t.last };
      const s = JSON.stringify(row);
      if (!force && s === scoreSig) return;
      const { error } = await client.from('omt_members').update(row).eq('user_id', user.id);
      if (!error) scoreSig = s;
    }, 500);
  }

  // ---- groups ----
  const toTask = r => ({ id: r.id, t: r.title, done: r.done, by: r.done_by, day: r.done_day, ts: Date.parse(r.created_at) || 0 });
  async function groups() {
    const { data, error } = await client.from('omt_groups').select('id,name,code').order('created_at');
    if (error) fail(error);
    return data || [];
  }
  async function groupData(gid) {
    const [t, m] = await Promise.all([
      client.from('omt_group_tasks').select('*').eq('group_id', gid),
      client.from('omt_members').select('user_id,name,xp,streak,last_day').eq('group_id', gid),
    ]);
    if (t.error) fail(t.error);
    if (m.error) fail(m.error);
    return { tasks: (t.data || []).map(toTask), members: m.data || [] };
  }
  async function createGroup(gname) {
    const { data, error } = await client.rpc('omt_create_group', { p_name: gname, p_display: name() });
    if (error) fail(error);
    return data;
  }
  async function joinGroup(code) {
    const { data, error } = await client.rpc('omt_join_group', { p_code: code, p_display: name() });
    if (error) fail(error);
    return data;
  }
  async function leave(gid) {
    const { error } = await client.from('omt_members').delete().eq('group_id', gid).eq('user_id', user.id);
    if (error) fail(error);
  }
  async function addTask(gid, title) {
    const { error } = await client.from('omt_group_tasks').insert({ group_id: gid, title });
    if (error) fail(error);
  }
  async function setDone(id, done) {
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const { error } = await client.from('omt_group_tasks').update(done ? { done: true, done_by: user.id, done_day: day } : { done: false, done_by: null, done_day: null }).eq('id', id);
    if (error) fail(error);
  }
  async function deleteTask(id) {
    const { error } = await client.from('omt_group_tasks').delete().eq('id', id);
    if (error) fail(error);
  }
  async function restoreTask(t, gid) {
    const { error } = await client.from('omt_group_tasks').insert({ id: t.id, group_id: gid, title: t.t, done: !!t.done, done_by: t.by || null, done_day: t.day || null, created_at: new Date(t.ts || Date.now()).toISOString() });
    if (error) fail(error);
  }

  // ---- account ----
  const redirect = () => location.origin + location.pathname;
  function setAuthMsg(m) { authMsg = m; const el = document.getElementById('authStatus'); if (el) el.innerHTML = m; }
  async function signIn(email, password) {
    setAuthMsg('Signing in…');
    const { error } = await client.auth.signInWithPassword({ email, password });
    setAuthMsg(error ? `Couldn't sign in: ${esc(error.message)}` : '');
  }
  async function signUp(email, password) {
    setAuthMsg('Creating account…');
    const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirect(), data: { has_password: true } } });
    if (error) setAuthMsg(`Couldn't create account: ${esc(error.message)}`);
    else if (!data.session) setAuthMsg(`Almost done. Tap the confirm link we emailed to <b>${esc(email)}</b>, then come back and sign in.`);
    else setAuthMsg('');
  }
  async function sendLink(email) {
    setAuthMsg('Sending…');
    const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect() } });
    setAuthMsg(error ? `Couldn't send: ${esc(error.message)}` : `Check <b>${esc(email)}</b> for a sign-in link. On iPhone, the link signs in Safari, not the home-screen app.`);
  }
  async function setName(n) {
    n = n.slice(0, 20);
    if (!n) return;
    const { data, error } = await client.auth.updateUser({ data: { username: n } });
    if (error) { status = `Couldn't save name: ${errText(error)}`; }
    else { if (data && data.user) user = data.user; status = 'Name saved.'; }
    App.render();
  }
  async function signOut() {
    status = '';
    await client.auth.signOut().catch(() => {});
  }

  client.auth.onAuthStateChange((event, session) => {
    const was = user && user.id;
    user = session ? session.user : null;
    if (user && user.id !== was) setTimeout(() => pull(), 0);
    if ((user && user.id) !== was) setTimeout(() => App.authChanged(), 0);
  });
  window.addEventListener('online', () => pull());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(); });

  return {
    user: () => user, name, rawName, status: () => status, authMsg: () => authMsg, setAuthMsg,
    signIn, signUp, sendLink, signOut, setName,
    groups, groupData, createGroup, joinGroup, leave, addTask, setDone, deleteTask, restoreTask, score,
    changed() { clearTimeout(timer); timer = setTimeout(() => push(false), 800); },
  };
})();

if (window.App) App.render();
