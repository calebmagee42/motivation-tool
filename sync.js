// Viator: sign-in and sync through Supabase.
// Your habits are stored as one JSON document per user (table omt_user_data).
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

  // ---- your habits: one row per user in omt_user_data ----
  let pending = false;
  const sig = () => JSON.stringify(App.db);
  const newer = (a, b) => (!b || (a.at || '') >= (b.at || '')) ? a : b;
  function byId(xs, ys) {
    const m = new Map();
    for (const x of [...(ys || []), ...(xs || [])]) { if (x && x.id) m.set(x.id, newer(x, m.get(x.id))); }
    return [...m.values()];
  }
  // local and remote are both turned into the current shape first, so an old copy merges cleanly
  function merge(localRaw, remoteRaw) {
    const local = App.migrate(localRaw), remote = App.migrate(remoteRaw && Object.keys(remoteRaw).length ? remoteRaw : { v: 2, cats: local.cats });
    const checks = {};
    for (const src of [remote.checks, local.checks]) {
      for (const [hid, days] of Object.entries(src || {})) {
        checks[hid] = checks[hid] || {};
        for (const [d, c] of Object.entries(days || {})) checks[hid][d] = newer(c, checks[hid][d]);
      }
    }
    const legacy = { ...remote.legacy };
    for (const [k, v] of Object.entries(local.legacy)) legacy[k] = Math.max(v | 0, legacy[k] | 0);
    // every top-level list must be merged here, or it is lost on the next pull (goals once were)
    return { v: 2, cats: byId(local.cats, remote.cats), habits: byId(local.habits, remote.habits), goals: byId(local.goals, remote.goals), novas: byId(local.novas, remote.novas), checks, legacy };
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
      App.render();
      await push(true);
    } catch (e) {
      busy = false; status = 'Sync failed: ' + errText(e); App.render();
    }
  }
  async function push(force) {
    if (!user) return;
    if (busy) { pending = true; return; }
    const s = sig();
    if (!force && s === lastSig) return;
    busy = true;
    try {
      const { error } = await client.from('omt_user_data').upsert({ user_id: user.id, data: App.db, updated_at: new Date().toISOString() });
      if (error) throw error;
      lastSig = s; status = 'Synced ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (e) { status = 'Sync failed: ' + errText(e); }
    busy = false;
    if (pending) { pending = false; return push(false); }
    App.render();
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
    await Remind.off(true).catch(() => {});             // this device's reminder belongs to the account
    await client.auth.signOut().catch(() => {});
  }

  // ---- daily reminder: one row per device in omt_push; the nudge function sends them ----
  const FN = SB_URL + '/functions/v1/nudge';
  async function pushKey() { const r = await fetch(FN, { headers: { apikey: SB_KEY } }); if (!r.ok) throw new Error('off'); const k = (await r.json()).key; if (!k) throw new Error('off'); return k; }
  async function pushSave(row) { const { error } = await client.from('omt_push').upsert({ user_id: user.id, ...row }); if (error) throw error; }
  async function pushRemove(endpoint) { if (!user) return; const { error } = await client.from('omt_push').delete().eq('user_id', user.id).eq('endpoint', endpoint); if (error) throw error; }
  async function pushTest(endpoint) {
    const { data } = await client.auth.getSession();
    const r = await fetch(FN, { method: 'POST', headers: { apikey: SB_KEY, authorization: `Bearer ${data.session.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ test: true, endpoint }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The test didn\'t go through.');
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
    signIn, signUp, sendLink, signOut, pushKey, pushSave, pushRemove, pushTest,
    changed() { clearTimeout(timer); timer = setTimeout(() => push(false), 800); },
  };
})();

if (window.App) App.render();
