// Organization motivation tool: sign-in and sync through Supabase.
// Uses its own Supabase project. Tables are set up by supabase-setup.sql.
'use strict';
const SB_URL = 'https://vzcwnenzftljxqpmadmb.supabase.co';
const SB_KEY = 'sb_publishable_Kuqt9xWanthSAQEeAgzbWA_JooVhV1M';

window.Sync = (() => {
  let client = null;
  try { client = supabase.createClient(SB_URL, SB_KEY); } catch (e) { return null; }
  let user = null, status = '', authMsg = '', busy = false, lastSig = '', timer = null;

  const errText = e => (e && (e.message || e.error_description)) || String(e);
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
    user: () => user, name, status: () => status, authMsg: () => authMsg, setAuthMsg,
    signIn, signUp, sendLink, signOut,
    changed() { clearTimeout(timer); timer = setTimeout(() => push(false), 800); },
  };
})();

if (window.App) App.render();
