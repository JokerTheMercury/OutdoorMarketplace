/*
 * Security test for supabase/schema.sql.
 *
 * Three signed-in test users (Alice, Bob, Carol) and a signed-out visitor
 * try things they should and shouldn't be able to do. Run it against a LOCAL
 * or test project only: it creates users, posts and files.
 *
 *   npm install @supabase/supabase-js
 *   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... node tests/security.test.mjs
 */
import { createClient } from '@supabase/supabase-js';
const URL = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_ANON_KEY, SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON || !SERVICE) { console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY (see SETUP.md).'); process.exit(2); }
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const results = []; let fails = 0;
const check = (name, ok, detail = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) fails++; };
async function mk(tag) {
  const email = `${tag}-${Date.now()}@test.local`, password = 'pw-' + Math.random().toString(36).slice(2) + 'X9!';
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true }); if (error) throw error;
  const c = createClient(URL, ANON, opts); const s = await c.auth.signInWithPassword({ email, password }); if (s.error) throw s.error;
  return { c, id: data.user.id };
}
const A = await mk('alice'), B = await mk('bob'), C = await mk('carol'); const anon = createClient(URL, ANON, opts);
const jpg = new Blob([Uint8Array.from([0xff,0xd8,0xff,0xe0,0,0x10,0x4a,0x46,0x49,0x46,0,1,0xff,0xd9])], { type: 'image/jpeg' });

// profiles
check('anon cannot create a profile', !!(await anon.from('profiles').insert({ id: A.id, name: 'Fake' })).error);
for (const [u, n] of [[A, 'Alice'], [B, 'Bob'], [C, 'Carol']]) check(`${n} creates own profile`, !(await u.c.from('profiles').insert({ id: u.id, name: n, province: 'Bangkok' })).error);
check('Carol cannot create a profile for someone else', !!(await C.c.from('profiles').insert({ id: crypto.randomUUID(), name: 'Ghost' })).error);
let r = await C.c.from('profiles').update({ name: 'Hacked' }).eq('id', A.id).select(); check("Carol cannot rename Alice", !r.error && r.data.length === 0);

// listings
const up = await A.c.storage.from('listing-photos').upload(`${A.id}/${crypto.randomUUID()}.jpg`, jpg, { contentType: 'image/jpeg' });
check('Alice uploads a listing photo to her folder', !up.error, up.error?.message);
const upBad = await C.c.storage.from('listing-photos').upload(`${A.id}/${crypto.randomUUID()}.jpg`, jpg, { contentType: 'image/jpeg' });
check("Carol cannot upload into Alice's photo folder", !!upBad.error);
r = await A.c.from('listings').insert({ kind: 'sell', title: 'Tent', brand: 'Naturehike', cat: 'shelter', cond: 'Good', price: 2400, province: 'Chiang Mai', body: 'Used 4 nights', photos: [up.data?.path].filter(Boolean) }).select().single();
check('Alice posts a listing with a photo', !r.error, r.error?.message); const L = r.data;
check('anon can read listings', ((await anon.from('listings').select('id')).data || []).length >= 1);
check('anon cannot post a listing', !!(await anon.from('listings').insert({ kind: 'sell', title: 'Spam', brand: 'x', cat: 'other', cond: 'New', price: 1, province: 'x', body: 'x' })).error);
check('Carol cannot post a listing as Alice', !!(await C.c.from('listings').insert({ seller: A.id, kind: 'sell', title: 'Fake', brand: 'x', cat: 'other', cond: 'New', price: 1, province: 'x', body: 'x' })).error);
check("Carol cannot use Alice's photo in her listing", !!(await C.c.from('listings').insert({ kind: 'sell', title: 'Stolen pic', brand: 'x', cat: 'other', cond: 'New', price: 1, province: 'x', body: 'x', photos: [up.data?.path] })).error);
check('photo path with HTML tricks is refused', !!(await C.c.from('listings').insert({ kind: 'sell', title: 'XSS', brand: 'x', cat: 'other', cond: 'New', price: 1, province: 'x', body: 'x', photos: [`${C.id}/a.jpg" onerror="alert(1)`] })).error);
check('sell listing without a price is refused', !!(await C.c.from('listings').insert({ kind: 'sell', title: 'No price', brand: 'x', cat: 'other', cond: 'New', province: 'x', body: 'x' })).error);
r = await C.c.from('listings').update({ price: 1 }).eq('id', L.id).select(); check("Carol cannot change Alice's price", !r.error && r.data.length === 0);
r = await C.c.from('listings').delete().eq('id', L.id).select(); check("Carol cannot delete Alice's listing", !r.error && r.data.length === 0);
r = await A.c.from('listings').update({ seller: C.id, created_at: '2000-01-01' }).eq('id', L.id).select().single();
check('Alice cannot hand her listing to someone else or back-date it', r.data?.seller === A.id && !r.data?.created_at.startsWith('2000'));

// threads & replies
r = await B.c.from('threads').insert({ topic: 'brands', brand: 'Naturehike', title: 'Rain test?', body: 'Anyone?' }).select().single(); check('Bob starts a thread', !r.error, r.error?.message); const T = r.data;
check('Carol replies', !(await C.c.from('replies').insert({ thread_id: T.id, body: 'Seal the seams' })).error);
r = await C.c.from('threads').update({ title: 'Hacked' }).eq('id', T.id).select(); check("Carol cannot edit Bob's thread", !r.error && r.data.length === 0);
check('anon cannot reply', !!(await anon.from('replies').insert({ thread_id: T.id, body: 'spam' })).error);

// conversations & messages
check('Alice cannot message herself about her own listing', !!(await A.c.rpc('start_conversation', { p_listing: L.id })).error);
check('anon cannot start a conversation', !!(await anon.rpc('start_conversation', { p_listing: L.id })).error);
r = await B.c.rpc('start_conversation', { p_listing: L.id }); check('Bob starts a conversation with Alice', !r.error, r.error?.message); const CID = r.data;
check('starting again returns the same conversation', (await B.c.rpc('start_conversation', { p_listing: L.id })).data === CID);
check('nobody can insert a conversation directly', !!(await C.c.from('conversations').insert({ listing_id: L.id, buyer: C.id, seller: A.id })).error);
check('Bob sends a message', !(await B.c.from('messages').insert({ conversation_id: CID, body: 'Still available?' })).error);
const mp = await B.c.storage.from('message-photos').upload(`${CID}/${B.id}/${crypto.randomUUID()}.jpg`, jpg, { contentType: 'image/jpeg' });
check('Bob uploads a photo into the conversation', !mp.error, mp.error?.message);
check('Bob sends the photo', !(await B.c.from('messages').insert({ conversation_id: CID, photos: [mp.data?.path] })).error);
check('Carol cannot upload into their conversation', !!(await C.c.storage.from('message-photos').upload(`${CID}/${C.id}/${crypto.randomUUID()}.jpg`, jpg, { contentType: 'image/jpeg' })).error);
check("Bob cannot attach a photo from another folder", !!(await B.c.from('messages').insert({ conversation_id: CID, photos: [`${CID}/${A.id}/x.jpg`] })).error);
check('empty message is refused', !!(await B.c.from('messages').insert({ conversation_id: CID, body: '   ' })).error);
check('Alice can read the messages', ((await A.c.from('messages').select('id').eq('conversation_id', CID)).data || []).length === 2);
check('Alice can open the photo', !(await A.c.storage.from('message-photos').createSignedUrl(mp.data?.path, 60)).error);
check('Carol sees none of their messages', ((await C.c.from('messages').select('id').eq('conversation_id', CID)).data || []).length === 0);
check('Carol sees none of their conversations', ((await C.c.from('conversations').select('id')).data || []).length === 0);
check('Carol cannot open the private photo', !!(await C.c.storage.from('message-photos').createSignedUrl(mp.data?.path, 60)).error);
check('Carol cannot post into their conversation', !!(await C.c.from('messages').insert({ conversation_id: CID, body: 'hi' })).error);
check('Carol cannot send as Bob', !!(await C.c.from('messages').insert({ conversation_id: CID, sender: B.id, body: 'fake' })).error);
check('anon sees no messages', ((await anon.from('messages').select('id')).data || []).length === 0);
check('the public photo URL for a private message photo does not work', (await fetch(`${URL}/storage/v1/object/public/message-photos/${mp.data?.path}`)).status >= 400);
r = await A.c.from('conversations').select('*').eq('id', CID).single();
check('Alice sees the conversation as unread', r.data && r.data.last_sender === B.id && (!r.data.seller_read_at || r.data.seller_read_at < r.data.last_message_at));
await A.c.rpc('mark_read', { p_conv: CID }); r = await A.c.from('conversations').select('*').eq('id', CID).single();
check('mark_read clears it', r.data.seller_read_at >= r.data.last_message_at);
r = await B.c.from('messages').update({ body: 'changed' }).eq('conversation_id', CID).select(); check('messages cannot be edited', !!r.error || r.data.length === 0);

// reports
check('Carol can report a listing', !(await C.c.from('reports').insert({ target_type: 'listing', target_id: L.id, reason: 'Looks like a scam' })).error);
check('Carol cannot read reports', ((await C.c.from('reports').select('id')).data || []).length === 0);
check('reporting as someone else is refused', !!(await C.c.from('reports').insert({ reporter: A.id, target_type: 'listing', target_id: L.id, reason: 'xxx' })).error);

check('a report cannot be filed as already handled', !!(await C.c.from('reports').insert({ target_type: 'listing', target_id: L.id, reason: 'xxx', status: 'done' })).error);

// managers: nobody can make themselves one, and the manager tools refuse everyone else
check('Carol cannot make herself a manager', !!(await C.c.from('admins').insert({ user_id: C.id })).error);
check('Carol is not a manager', (await C.c.rpc('whoami')).data?.admin === false);
for (const [fn, args] of [['admin_overview', {}], ['admin_people', { p_q: '' }], ['admin_log', {}], ['admin_managers', {}],
  ['admin_remove', { p_type: 'listing', p_id: L.id }], ['admin_ban', { p_user: A.id, p_ban: true, p_reason: 'test' }],
  ['admin_resolve', { p_ids: [1], p_status: 'done' }], ['admin_add_manager', { p_email: 'x@test.local' }], ['admin_drop_manager', { p_user: A.id }]]) {
  check(`Carol cannot run ${fn}`, !!(await C.c.rpc(fn, args)).error);
}
check('anon cannot run admin_overview', !!(await anon.rpc('admin_overview')).error);
check('Carol cannot read the moderation log', ((await C.c.from('mod_log').select('id')).data || []).length === 0);
check('Carol cannot run internal helpers', !!(await C.c.rpc('close_orphan_reports')).error);

const D = await mk('dave'); await D.c.from('profiles').insert({ id: D.id, name: 'Dave', province: 'Bangkok' });
await admin.from('admins').insert({ user_id: D.id });
check('Dave is a manager', (await D.c.rpc('whoami')).data?.admin === true);
check('Dave reads reports', ((await D.c.from('reports').select('id')).data || []).length >= 1);
check('Dave cannot read an unreported conversation', ((await D.c.from('messages').select('id').eq('conversation_id', CID)).data || []).length === 0);
check('Dave cannot open its photos either', !!(await D.c.storage.from('message-photos').createSignedUrl(mp.data?.path, 60)).error);
check('Bob reports the conversation', !(await B.c.from('reports').insert({ target_type: 'conversation', target_id: CID, reason: 'Asked for my bank PIN' })).error);
check('now Dave can read it', ((await D.c.from('messages').select('id').eq('conversation_id', CID)).data || []).length === 2);
check('and open its photos', !(await D.c.storage.from('message-photos').createSignedUrl(mp.data?.path, 60)).error);
check('Dave cannot write into it', !!(await D.c.from('messages').insert({ conversation_id: CID, body: 'hello' })).error);
r = await D.c.rpc('admin_overview'); check('Dave sees the overview', !r.error && r.data.reports_open >= 2, r.error?.message);
r = await D.c.rpc('admin_people', { p_q: 'carol' }); check('Dave finds Carol by email', !r.error && r.data.some((p) => p.id === C.id));

r = await C.c.from('replies').insert({ thread_id: T.id, body: 'Buy cheap gear at my-spam-site' }).select().single(); const spam = r.data;
await A.c.from('reports').insert({ target_type: 'reply', target_id: spam.id, reason: 'Spam' });
r = await D.c.rpc('admin_remove', { p_type: 'reply', p_id: spam.id, p_note: 'Spam' }); check('Dave removes the spam reply', !r.error, r.error?.message);
check('the reply is gone', ((await anon.from('replies').select('id').eq('id', spam.id)).data || []).length === 0);
r = await D.c.from('reports').select('status').eq('target_type', 'reply').eq('target_id', spam.id); check('its report is closed', r.data?.length === 1 && r.data[0].status === 'done');
r = await D.c.from('reports').select('id').eq('target_type', 'listing').eq('target_id', L.id);
check('Dave dismisses the listing report', !(await D.c.rpc('admin_resolve', { p_ids: r.data.map((x) => x.id), p_status: 'dismissed', p_note: 'Looked fine' })).error);

const up2 = await A.c.storage.from('listing-photos').upload(`${A.id}/${crypto.randomUUID()}.jpg`, jpg, { contentType: 'image/jpeg' });
const L2 = (await A.c.from('listings').insert({ kind: 'sell', title: 'Fake Rolex', brand: 'x', cat: 'other', cond: 'New', price: 99, province: 'Bangkok', body: 'x', photos: [up2.data.path] }).select().single()).data;
r = await D.c.rpc('admin_remove', { p_type: 'listing', p_id: L2.id }); check('Dave removes a listing and gets its photo paths', !r.error && r.data?.[0] === up2.data.path, r.error?.message);
check('Dave deletes the photo file', ((await D.c.storage.from('listing-photos').remove([up2.data.path])).data || []).length === 1);
check('Alice can delete her own photo file', ((await A.c.storage.from('listing-photos').remove([(await A.c.storage.from('listing-photos').upload(`${A.id}/${crypto.randomUUID()}.jpg`, jpg, { contentType: 'image/jpeg' })).data.path])).data || []).length === 1);
check('Carol cannot delete Alice\'s photo files', ((await C.c.storage.from('listing-photos').remove([up.data.path])).data || []).length === 0);

check('Dave cannot suspend himself', !!(await D.c.rpc('admin_ban', { p_user: D.id, p_ban: true, p_reason: 'oops' })).error);
check('a suspension needs a reason', !!(await D.c.rpc('admin_ban', { p_user: C.id, p_ban: true, p_reason: '' })).error);
check('Dave suspends Carol', !(await D.c.rpc('admin_ban', { p_user: C.id, p_ban: true, p_reason: 'Spamming the board' })).error);
r = await C.c.rpc('whoami'); check('Carol is told she is suspended, and why', r.data?.banned === true && r.data?.reason === 'Spamming the board');
check('suspended: cannot post a listing', !!(await C.c.from('listings').insert({ kind: 'sell', title: 'More spam', brand: 'x', cat: 'other', cond: 'New', price: 1, province: 'x', body: 'x' })).error);
check('suspended: cannot start a thread', !!(await C.c.from('threads').insert({ topic: 'gear', title: 'More spam', body: 'x' })).error);
check('suspended: cannot reply', !!(await C.c.from('replies').insert({ thread_id: T.id, body: 'spam' })).error);
check('suspended: cannot start a conversation', !!(await C.c.rpc('start_conversation', { p_listing: L.id })).error);
check('suspended: cannot report', !!(await C.c.from('reports').insert({ target_type: 'listing', target_id: L.id, reason: 'revenge' })).error);
check('suspended: cannot lift her own suspension', ((await C.c.from('bans').delete().eq('user_id', C.id).select()).data || []).length === 0 && (await C.c.rpc('whoami')).data?.banned === true);
check('suspended: can still read', ((await C.c.from('listings').select('id').eq('id', L.id)).data || []).length === 1);
check('Dave restores Carol', !(await D.c.rpc('admin_ban', { p_user: C.id, p_ban: false })).error);
check('Carol can reply again', !(await C.c.from('replies').insert({ thread_id: T.id, body: 'Sorry about that' })).error);
check('suspend and remove posts', !(await D.c.rpc('admin_ban', { p_user: C.id, p_ban: true, p_reason: 'Again', p_remove_posts: true })).error);
check("Carol's replies are gone", ((await anon.from('replies').select('id').eq('author', C.id)).data || []).length === 0);
r = await D.c.rpc('admin_log'); check('everything is in the log', !r.error && r.data.filter((x) => ['remove', 'suspend', 'restore', 'dismiss'].includes(x.action)).length >= 5);
check('Dave cannot make a suspended account a manager', !!(await D.c.rpc('admin_add_manager', { p_email: (await admin.auth.admin.getUserById(C.id)).data.user.email })).error);
const bobEmail = (await admin.auth.admin.getUserById(B.id)).data.user.email;
check('Dave adds Bob as a manager', !(await D.c.rpc('admin_add_manager', { p_email: bobEmail.toUpperCase() })).error && (await B.c.rpc('whoami')).data?.admin === true);
check('Dave removes Bob as a manager', !(await D.c.rpc('admin_drop_manager', { p_user: B.id })).error && (await B.c.rpc('whoami')).data?.admin === false);
await admin.from('admins').delete().eq('user_id', D.id);

// cascade: Alice deletes listing -> conversation and messages go too
check('Alice deletes her listing', ((await A.c.from('listings').delete().eq('id', L.id).select()).data || []).length === 1);
check('its conversation is gone', ((await B.c.from('conversations').select('id').eq('id', CID)).data || []).length === 0);

console.log(results.join('\n')); console.log(fails ? `\n${fails} FAILED` : `\nALL ${results.length} PASSED`);
process.exit(fails ? 1 : 0);
