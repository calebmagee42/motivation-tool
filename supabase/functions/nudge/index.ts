// The daily reminder. Runs every 15 minutes (see supabase-reminders.sql) and sends one notification to each device
// whose chosen time has come, only if something is still left to do that day.
//
// Safe to call by anyone: it never sends twice in a day, and a test needs you to be signed in.
// In Supabase, turn OFF "Verify JWT" for this function; it does its own checks.
const env = (k) => Deno.env.get(k) || '';
const BASE = env('SUPABASE_URL');
const secret = () => { try { const d = JSON.parse(env('SUPABASE_SECRET_KEYS')); const k = d.default || Object.values(d)[0]; if (k) return k; } catch (_) { /* older projects */ } return env('SUPABASE_SERVICE_ROLE_KEY'); };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json' } });

async function rest(path, opt = {}) {
  const k = secret(), r = await fetch(`${BASE}/rest/v1/${path}`, { ...opt, headers: { apikey: k, ...(k.startsWith('eyJ') ? { authorization: `Bearer ${k}` } : {}), 'content-type': 'application/json', prefer: 'return=representation', ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(`database ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const t = await r.text(); return t ? JSON.parse(t) : [];
}

// ---- bytes ----
const enc = (s) => new TextEncoder().encode(s);
const b64 = (u) => { let s = ''; for (const c of new Uint8Array(u)) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

// ---- the key that proves notifications come from this app: made once, on first use, and kept in the database ----
async function keys() {
  let [row] = await rest('omt_push_key?select=pub,priv&id=eq.1');
  if (!row) {
    const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = b64(await crypto.subtle.exportKey('raw', p.publicKey)), priv = await crypto.subtle.exportKey('jwk', p.privateKey);
    await rest('omt_push_key', { method: 'POST', headers: { prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ id: 1, pub, priv }) });
    [row] = await rest('omt_push_key?select=pub,priv&id=eq.1');
  }
  return row;
}
async function vapid(endpoint, k, contact) {
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: k.priv.x, y: k.priv.y, d: k.priv.d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64(enc(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))), body = b64(enc(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64(sig)}, k=${k.pub}`;
}
// Web Push encryption (RFC 8291 and RFC 8188). `fixed` is only for checking against the published example.
export async function encrypt(text, p256dh, auth, fixed) {
  const ua = unb64(p256dh), salt = fixed ? fixed.salt : crypto.getRandomValues(new Uint8Array(16));
  const me = fixed ? fixed.pair : await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const theirs = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, me.privateKey, 256);
  const hkdf = async (ikm, s, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const ikm = await hkdf(shared, unb64(auth), cat(enc('WebPush: info\0'), ua, mine), 32);
  const cek = await hkdf(ikm, salt, enc('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(ikm, salt, enc('Content-Encoding: nonce\0'), 12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), cat(enc(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, sealed);
}
// only real browser push services, so a made-up address can't turn this into a way to call other sites
export const allowed = (u) => { try { const x = new URL(u), h = x.hostname; return x.protocol === 'https:' && !x.port && (h === 'fcm.googleapis.com' || h === 'updates.push.services.mozilla.com' || h === 'web.push.apple.com' || h.endsWith('.push.apple.com') || h.endsWith('.notify.windows.com')); } catch (_) { return false; } };
async function send(row, msg) {
  const where = `omt_push?user_id=eq.${row.user_id}&endpoint=eq.${encodeURIComponent(row.endpoint)}`;
  if (!allowed(row.endpoint)) { await rest(where, { method: 'DELETE' }); return 0; }
  const k = await keys();
  const r = await fetch(row.endpoint, { method: 'POST', redirect: 'error', body: await encrypt(JSON.stringify(msg), row.p256dh, row.auth), headers: { ttl: '14400', urgency: 'normal', 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', authorization: await vapid(row.endpoint, k, BASE) } });
  await r.body?.cancel();
  if (r.status === 404 || r.status === 410) await rest(where, { method: 'DELETE' });      // that device turned notifications off
  return r.status;
}

// ---- what's left today: the same rules as the app (dueOn and doneFor in app.js) ----
const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const str = (d) => d.toISOString().slice(0, 10);
const add = (d, n) => new Date(d.getTime() + n * 864e5);
export function leftOn(db, k) {
  const d = day(k), wd = (d.getUTCDay() + 6) % 7, checks = db.checks || {};
  const units = (h, x) => ((checks[h.id] || {})[x] || {}).n | 0;
  const span = (p) => p === 'week' ? [add(d, -wd), add(d, 6 - wd)] : p === 'month' ? [new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))] : [d, d];
  return (db.habits || []).filter((h) => {
    if (h.del) return false;
    if (h.kind === 'task') return !h.done;
    if ((h.pauses || []).some((p) => !p.to)) return false;
    const cap = h.period === 'day' && h.mode === 'count' ? Math.max(1, h.target | 0) : 1;
    if (units(h, k) >= cap) return false;
    if (h.mode === 'days' && h.period !== 'day') return (h.days || []).includes(h.period === 'week' ? wd : d.getUTCDate());
    if (h.period === 'day') return true;
    let n = 0; const [a, b] = span(h.period); for (let x = a; x <= b; x = add(x, 1)) n += units(h, str(x));
    return n < (h.mode === 'count' ? Math.max(1, h.target | 0) : 1);
  });
}
export function message(left) {
  const names = left.map((h) => h.name), more = names.length - 3;
  return { title: names.length === 1 ? 'One thing left today' : `${names.length} things left today`, body: names.slice(0, 3).join(', ') + (more > 0 ? `, and ${more} more` : '') };
}
// the date and minute of the day where the person is
export function local(tz, at) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
async function round() {
  let sent = 0, failed = 0;
  for (const row of await rest('omt_push?select=*')) {
    try {
      const t = local(row.tz, new Date()), late = t.min - row.at_min;
      if (late < 0 || late > 90 || row.last_day === t.day) continue;
      // claim the day first, so two runs at once can't both send
      const won = await rest(`omt_push?user_id=eq.${row.user_id}&endpoint=eq.${encodeURIComponent(row.endpoint)}&or=(last_day.is.null,last_day.neq.${t.day})`, { method: 'PATCH', body: JSON.stringify({ last_day: t.day }) });
      if (!won.length) continue;
      const [u] = await rest(`omt_user_data?select=data&user_id=eq.${row.user_id}`), left = u ? leftOn(u.data || {}, t.day) : [];
      if (left.length) { const s = await send(row, message(left)); if (s >= 200 && s < 300) sent++; else failed++; }
    } catch (e) { failed++; console.error('one reminder failed:', String(e).slice(0, 200)); }
  }
  return { sent, failed };
}
export async function handler(req) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    if (req.method === 'GET') return reply({ key: (await keys()).pub });
    const body = await req.json().catch(() => ({}));
    if (!body.test) return reply(await round());
    const who = await fetch(`${BASE}/auth/v1/user`, { headers: { apikey: req.headers.get('apikey') || '', authorization: req.headers.get('authorization') || '' } });
    if (!who.ok) { await who.body?.cancel(); return reply({ error: 'Sign in first.' }, 401); }
    const { id } = await who.json(), [row] = await rest(`omt_push?select=*&user_id=eq.${id}&endpoint=eq.${encodeURIComponent(String(body.endpoint || ''))}`);
    if (!row) return reply({ error: 'This device has no reminder.' }, 404);
    const [u] = await rest(`omt_user_data?select=data&user_id=eq.${id}`), left = u ? leftOn(u.data || {}, local(row.tz, new Date()).day) : [];
    const s = await send(row, left.length ? message(left) : { title: 'Everything is done today', body: 'This was a test. On a real day like this, no reminder is sent.' });
    return s >= 200 && s < 300 ? reply({ ok: true }) : reply({ error: `The notification service answered ${s}.` }, 502);
  } catch (e) { console.error(e); return reply({ error: 'Something went wrong. See the function logs in Supabase.' }, 500); }
}
Deno.serve(handler);
