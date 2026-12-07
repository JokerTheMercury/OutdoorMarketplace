(() => {
  "use strict";
  const S = window.SEED;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const baht = (n) => "฿" + Number(n).toLocaleString("en-US");
  const ico = (n, c = "ico") => `<svg class="${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const DAY = 864e5;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
  const ICONS = { shelter: "tent", packs: "pack", footwear: "shoe", clothing: "jacket", climbing: "draw", cooking: "stove", sleep: "bag", lights: "lamp", other: "other" };

  /* =====================================================================
     Mode. With Supabase settings in config.js the site is live: real
     accounts, shared listings and private messages. Without them it runs
     the demo on sample data saved only in this browser.
     ===================================================================== */
  const CFG = window.OM_CONFIG || {};
  // Note this before Supabase starts: it strips ?code= from the address itself
  // once it has finished signing the person in.
  const ARRIVAL = new URLSearchParams(location.search);
  const ARRIVED = ARRIVAL.has("code") || ARRIVAL.has("error") || ARRIVAL.has("error_description");
  const LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
  const sb = LIVE ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
  }) : null;

  // Shared, in-memory view of the data. Views read from here; db.* writes.
  let st = { listings: [], threads: [], conversations: [] };
  const users = new Map();
  let me = null;        // signed-in person's profile: { id, name, province }
  let authUser = null;  // live: signed in, maybe without a profile yet
  let ready = !LIVE, bootError = null;

  const user = (id) => users.get(id) || { name: "Member", province: "" };
  const myId = () => (me ? me.id : null);

  /* ---------- Demo store (localStorage) ---------- */
  const KEY = "om-demo-v1";
  function seedState() {
    const now = Date.now();
    return {
      listings: S.listings.map((l, i) => ({ ...l, no: S.listings.length - i, at: now - l.daysAgo * DAY - i * 3600e3, photos: [] })),
      threads: S.threads.map((t, i) => ({ ...t, no: S.threads.length - i, at: now - t.daysAgo * DAY - i * 3600e3,
        replies: t.replies.map((r, j) => ({ ...r, id: t.id + "-r" + j, at: now - r.daysAgo * DAY + j * 600e3 })) })),
      conversations: S.conversations.map((c) => ({ ...c, read: true, messages: c.messages.map((m, j) => ({ ...m, at: now - m.daysAgo * DAY + j * 900e3 })) })),
      seq: { L: 100, T: 100, C: 100 },
      ...seedModeration(now)
    };
  }
  // Demo: a few sample reports so the Manage page has something to show.
  function seedModeration(now) {
    return {
      reports: [
        { id: 1, type: "listing", target: "L10", reporter: "u-nok", at: now - 5 * 3600e3, status: "open", reason: "Sample report: the seller asked me to pay a deposit by bank transfer before we could meet." },
        { id: 2, type: "listing", target: "L10", reporter: "u-fah", at: now - 2 * 3600e3, status: "open", reason: "Sample report: I've seen these exact photos in an old Facebook post." },
        { id: 3, type: "reply", target: "T2-r0", reporter: "u-arm", at: now - 9 * 3600e3, status: "open", reason: "Sample report: I think this is wrong, many people do buy used harnesses." },
        { id: 4, type: "thread", target: "T5", reporter: "u-tee", at: now - 3 * DAY, status: "dismissed", handledAt: now - 2 * DAY, note: "Not a duplicate", reason: "Sample report: duplicate of an older thread." }
      ],
      bans: {}, modlog: [], managers: [{ id: S.me.id, at: now - 30 * DAY }], rseq: 10
    };
  }
  const save = () => { if (LIVE) return; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { toast("Browser storage is full. Try smaller photos."); } };

  const read = {
    listing: (id) => st.listings.find((l) => l.id === id),
    thread: (id) => st.threads.find((t) => t.id === id),
    convo: (id) => st.conversations.find((c) => c.id === id)
  };

  const demoDb = {
    async addListing(d, photos) {
      const id = "L" + ++st.seq.L; const no = Math.max(0, ...st.listings.map((l) => l.no)) + 1;
      st.listings.unshift({ ...d, photos, id, no, at: Date.now(), seller: myId(), icon: ICONS[d.cat] }); save(); return id;
    },
    async markSold(id) { read.listing(id).sold = true; save(); },
    async deleteListing(id) { st.listings = st.listings.filter((l) => l.id !== id); st.conversations = st.conversations.filter((c) => c.listing !== id); save(); },
    async addThread(d) {
      const id = "T" + ++st.seq.T; const no = Math.max(0, ...st.threads.map((t) => t.no)) + 1;
      st.threads.unshift({ ...d, id, no, at: Date.now(), author: myId(), replies: [] }); save(); return id;
    },
    async reply(id, body) { read.thread(id).replies.push({ id: id + "-r" + Date.now(), author: myId(), body, at: Date.now() }); save(); },
    async startConvo(listingId) {
      let c = st.conversations.find((x) => x.listing === listingId);
      if (!c) { const l = read.listing(listingId); c = { id: "C" + ++st.seq.C, listing: listingId, with: l.seller, messages: [], read: true }; st.conversations.unshift(c); save(); }
      return c.id;
    },
    async send(cid, body, photos) {
      const c = read.convo(cid); c.messages.push({ from: myId(), body, photos, at: Date.now() }); save();
      // Demo only: a labelled automatic reply so the flow can be tried end to end.
      if (c.messages.filter((m) => m.from !== myId()).length === 0 || Math.random() < 0.5) {
        setTimeout(() => {
          c.messages.push({ from: c.with, body: "Demo auto-reply: thanks, I'll get back to you soon.", at: Date.now(), auto: true });
          c.read = location.hash === "#/messages/" + cid; save(); renderUnread(); refreshMessages(cid);
        }, 1600);
      }
    },
    async markRead(cid) { const c = read.convo(cid); if (c && !c.read) { c.read = true; save(); } },
    async report(type, id, reason) { st.reports.unshift({ id: ++st.rseq, type, target: String(id), reporter: myId(), at: Date.now(), status: "open", reason }); save(); },
    reset() { localStorage.removeItem(KEY); st = seedState(); }
  };

  /* ---------- Live store (Supabase) ---------- */
  const listingPhotoUrl = (path) => `${CFG.supabaseUrl}/storage/v1/object/public/listing-photos/${path}`;
  const signed = new Map(); // private message photo path -> temporary URL (or our own local copy)

  function dataUrlToBlob(d) {
    const [head, b64] = d.split(","); const bin = atob(b64); const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: head.slice(5, head.indexOf(";")) || "image/jpeg" });
  }
  const fail = (error) => { if (error) throw error; };
  const mapListing = (r) => ({
    id: String(r.id), no: r.id, kind: r.kind, title: r.title, brand: r.brand, cat: r.cat, cond: r.cond, price: r.price || 0,
    exchangeFor: r.exchange_for || "", province: r.province, body: r.body, seller: r.seller, sold: r.sold,
    at: Date.parse(r.created_at), icon: ICONS[r.cat] || "other", paths: r.photos || [], photos: (r.photos || []).map(listingPhotoUrl)
  });
  const mapThread = (r) => ({ id: String(r.id), no: r.id, topic: r.topic, brand: r.brand || "", title: r.title, body: r.body, author: r.author, at: Date.parse(r.created_at), replies: [] });
  const mapReply = (r) => ({ id: r.id, author: r.author, body: r.body, at: Date.parse(r.created_at) });
  const mapMsg = (r) => ({ id: r.id, from: r.sender, body: r.body || "", paths: r.photos || [], at: Date.parse(r.created_at) });
  function mapConvo(r) {
    const mine = r.buyer === myId() ? r.buyer_read_at : r.seller_read_at;
    const read = !r.last_message_at || r.last_sender === myId() || (!!mine && Date.parse(mine) >= Date.parse(r.last_message_at));
    return { id: String(r.id), listing: String(r.listing_id), with: r.buyer === myId() ? r.seller : r.buyer, messages: [], read };
  }

  async function loadProfiles(ids) {
    const missing = [...new Set(ids)].filter((id) => id && !users.has(id));
    for (let i = 0; i < missing.length; i += 100) {
      const { data, error } = await sb.from("profiles").select("id,name,province").in("id", missing.slice(i, i + 100)); fail(error);
      data.forEach((p) => users.set(p.id, p));
    }
  }
  // Small community for now: the newest 500 listings and threads, with their
  // replies, load at once. Page this when the register grows past that.
  let loadedAt = 0;
  async function loadPublic() {
    const [L, T, R] = await Promise.all([
      sb.from("listings").select("*").order("created_at", { ascending: false }).limit(500),
      sb.from("threads").select("*").order("created_at", { ascending: false }).limit(500),
      sb.from("replies").select("*").order("created_at").limit(5000)
    ]);
    fail(L.error); fail(T.error); fail(R.error);
    const keep = st.listings.filter((l) => l.extra); // listings fetched for older conversations
    st.listings = [...L.data.map(mapListing), ...keep.filter((k) => !L.data.some((r) => String(r.id) === k.id))];
    const threads = T.data.map(mapThread); const byId = new Map(threads.map((t) => [t.id, t]));
    R.data.forEach((r) => byId.get(String(r.thread_id))?.replies.push(mapReply(r)));
    st.threads = threads;
    await loadProfiles([...st.listings.map((l) => l.seller), ...threads.map((t) => t.author), ...R.data.map((r) => r.author)]);
    loadedAt = Date.now();
  }
  async function loadConvos() {
    if (!me) { st.conversations = []; return; }
    // Managers can also read reported conversations; those don't belong in their inbox.
    const { data: rows, error } = await sb.from("conversations").select("*").or(`buyer.eq.${me.id},seller.eq.${me.id}`)
      .order("last_message_at", { ascending: false, nullsFirst: false }); fail(error);
    const convos = rows.map(mapConvo);
    if (convos.length) {
      const { data: msgs, error: e2 } = await sb.from("messages").select("*").in("conversation_id", rows.map((r) => r.id)).order("created_at"); fail(e2);
      const byId = new Map(convos.map((c) => [c.id, c]));
      msgs.forEach((m) => byId.get(String(m.conversation_id))?.messages.push(mapMsg(m)));
      // Conversations about listings older than the newest 500
      const missing = convos.map((c) => c.listing).filter((id) => !read.listing(id));
      if (missing.length) {
        const { data: more, error: e3 } = await sb.from("listings").select("*").in("id", missing); fail(e3);
        more.forEach((r) => st.listings.push({ ...mapListing(r), extra: true }));
        await loadProfiles(more.map((r) => r.seller));
      }
      await loadProfiles(convos.map((c) => c.with));
    }
    st.conversations = convos;
  }
  async function uploadPhotos(bucket, folder, dataUrls) {
    const paths = [];
    for (const d of dataUrls) {
      const path = `${folder}/${uid()}.jpg`;
      const { error } = await sb.storage.from(bucket).upload(path, dataUrlToBlob(d), { contentType: "image/jpeg", upsert: false }); fail(error);
      paths.push(path);
    }
    return paths;
  }
  async function ensureMsgPhotos(c) {
    const need = c.messages.flatMap((m) => m.paths || []).filter((p) => !signed.has(p));
    if (!need.length) return false;
    const { data, error } = await sb.storage.from("message-photos").createSignedUrls(need, 3600); fail(error);
    let added = false;
    data.forEach((d) => { if (d.signedUrl && d.path) { signed.set(d.path, d.signedUrl); added = true; } });
    return added;
  }

  // Someone followed a link to something posted after this page loaded.
  const tried = new Set();
  async function fetchListing(id) {
    const { data, error } = await sb.from("listings").select("*").eq("id", id).maybeSingle(); fail(error);
    if (data && !read.listing(id)) { await loadProfiles([data.seller]); st.listings.push(mapListing(data)); }
  }
  async function fetchThread(id) {
    const [T, R] = await Promise.all([
      sb.from("threads").select("*").eq("id", id).maybeSingle(),
      sb.from("replies").select("*").eq("thread_id", id).order("created_at")
    ]);
    fail(T.error); fail(R.error); if (!T.data) return false;
    await loadProfiles([T.data.author, ...R.data.map((x) => x.author)]);
    let t = read.thread(id);
    if (!t) { t = mapThread(T.data); st.threads.push(t); }
    const before = t.replies.length; t.replies = R.data.map(mapReply);
    return t.replies.length !== before;
  }
  function loadMissing(kind, id) {
    if (!LIVE || !/^\d+$/.test(id || "") || tried.has("miss" + kind + id)) return false;
    tried.add("miss" + kind + id); loadingView();
    (kind === "L" ? fetchListing(id) : fetchThread(id)).catch((err) => console.warn(err)).then(() => {
      if (location.hash.split("/")[2] === id) route();
    });
    return true;
  }

  const liveDb = {
    async addListing(d, photos) {
      const paths = await uploadPhotos("listing-photos", myId(), photos);
      const { data, error } = await sb.from("listings").insert({
        kind: d.kind, title: d.title, brand: d.brand, cat: d.cat, cond: d.cond, province: d.province, body: d.body,
        price: d.kind === "exchange" ? null : d.price, exchange_for: d.kind === "exchange" ? d.exchangeFor : null, photos: paths
      }).select().single(); fail(error);
      const l = mapListing(data); st.listings.unshift(l); return l.id;
    },
    async markSold(id) { const { error } = await sb.from("listings").update({ sold: true }).eq("id", id); fail(error); read.listing(id).sold = true; },
    async deleteListing(id) {
      const l = read.listing(id);
      const { error } = await sb.from("listings").delete().eq("id", id); fail(error);
      if (l.paths.length) sb.storage.from("listing-photos").remove(l.paths); // best effort
      st.listings = st.listings.filter((x) => x.id !== id); st.conversations = st.conversations.filter((c) => c.listing !== id);
    },
    async addThread(d) {
      const { data, error } = await sb.from("threads").insert({ title: d.title, topic: d.topic, brand: d.brand, body: d.body }).select().single(); fail(error);
      const t = mapThread(data); st.threads.unshift(t); return t.id;
    },
    async reply(id, body) {
      const { data, error } = await sb.from("replies").insert({ thread_id: Number(id), body }).select().single(); fail(error);
      read.thread(id).replies.push(mapReply(data));
    },
    async startConvo(listingId) {
      const { data: cid, error } = await sb.rpc("start_conversation", { p_listing: Number(listingId) }); fail(error);
      if (!read.convo(String(cid))) await loadConvos();
      return String(cid);
    },
    async send(cid, body, photos) {
      const paths = await uploadPhotos("message-photos", `${cid}/${myId()}`, photos);
      paths.forEach((p, i) => signed.set(p, photos[i])); // show our own copy straight away
      const { data, error } = await sb.from("messages").insert({ conversation_id: Number(cid), body, photos: paths }).select().single(); fail(error);
      addMessage(read.convo(cid), mapMsg(data));
    },
    async markRead(cid) {
      const c = read.convo(cid); if (!c) return;
      if (!c.read) { c.read = true; renderUnread(); }
      const { error } = await sb.rpc("mark_read", { p_conv: Number(cid) }); fail(error);
    },
    async report(type, id, reason) { const { error } = await sb.from("reports").insert({ target_type: type, target_id: Number(id), reason }); fail(error); }
  };
  const db = LIVE ? liveDb : demoDb;

  /* ---------- Managers (the Manage page) ---------- */
  // admin: may use #/manage. banned: suspended, can read but not post.
  const mod = { admin: false, banned: false, reason: "", open: 0 };
  const typeLabel = { listing: "Entry", thread: "Thread", reply: "Reply", conversation: "Conversation" };

  // Take something off this page's copy of the data once it's removed.
  function dropLocal(type, id) {
    id = String(id);
    if (type === "listing") { st.listings = st.listings.filter((l) => l.id !== id); st.conversations = st.conversations.filter((c) => c.listing !== id); }
    if (type === "thread") st.threads = st.threads.filter((t) => t.id !== id);
    if (type === "reply") st.threads.forEach((t) => { t.replies = t.replies.filter((x) => String(x.id) !== id); });
  }
  const findReply = (id) => { for (const t of st.threads) { const x = t.replies.find((y) => String(y.id) === String(id)); if (x) return [x, t]; } return [null, null]; };
  const sumListing = (l) => l && { title: l.title, owner: l.seller, href: "#/item/" + l.id, photo: (l.photos || [])[0] || "", body: l.body,
    sub: `${kindLabel[l.kind]} · ${l.kind === "exchange" ? "swap" : baht(l.price)} · ${l.province}${l.sold ? " · closed" : ""}` };
  const sumThread = (t) => t && { title: t.title, owner: t.author, href: "#/thread/" + t.id, body: t.body, sub: S.boardTopics[t.topic] + (t.brand ? " · " + t.brand : "") };
  const sumReply = (x, t) => x && { title: t ? `Reply in “${t.title}”` : "Reply", owner: x.author, href: t ? "#/thread/" + t.id : "", body: x.body };
  const sumConvo = (l, people, messages) => ({ title: l ? `About “${l.title}”` : "About an entry", href: l ? "#/item/" + l.id : "", people, messages });

  const liveAdmin = {
    async whoami() {
      const { data, error } = await sb.rpc("whoami"); fail(error);
      Object.assign(mod, { admin: !!data.admin, banned: !!data.banned, reason: data.reason || "" });
      if (mod.admin) await this.countOpen();
    },
    async countOpen() { const { count, error } = await sb.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"); fail(error); mod.open = count || 0; },
    async overview() { const { data, error } = await sb.rpc("admin_overview"); fail(error); mod.open = data.reports_open; return data; },
    async reports(status) {
      const { data, error } = await sb.from("reports").select("*").eq("status", status).order("created_at", { ascending: false }).limit(300); fail(error);
      await loadProfiles(data.map((x) => x.reporter));
      return data.map((x) => ({ id: x.id, type: x.target_type, target: String(x.target_id), reason: x.reason, reporter: x.reporter, at: Date.parse(x.created_at),
        status: x.status, note: x.note || "", handledAt: x.handled_at ? Date.parse(x.handled_at) : 0 }));
    },
    async target(type, id) {
      if (type === "listing") { if (!read.listing(id)) await fetchListing(id); return sumListing(read.listing(id)); }
      if (type === "thread") { if (!read.thread(id)) await fetchThread(id); return sumThread(read.thread(id)); }
      if (type === "reply") {
        const { data, error } = await sb.from("replies").select("*").eq("id", id).maybeSingle(); fail(error); if (!data) return null;
        const tid = String(data.thread_id); if (!read.thread(tid)) await fetchThread(tid);
        await loadProfiles([data.author]); return sumReply(mapReply(data), read.thread(tid));
      }
      const { data: c, error } = await sb.from("conversations").select("*").eq("id", id).maybeSingle(); fail(error); if (!c) return null;
      const { data: msgs, error: e2 } = await sb.from("messages").select("*").eq("conversation_id", id).order("created_at"); fail(e2);
      if (!read.listing(String(c.listing_id))) await fetchListing(String(c.listing_id));
      await loadProfiles([c.buyer, c.seller]);
      const messages = msgs.map(mapMsg); await ensureMsgPhotos({ messages }).catch((err) => console.warn(err));
      return sumConvo(read.listing(String(c.listing_id)), [c.buyer, c.seller], messages);
    },
    async resolve(ids, status, note) { const { error } = await sb.rpc("admin_resolve", { p_ids: ids.map(Number), p_status: status, p_note: note || null }); fail(error); },
    async remove(type, id, note) {
      const { data: photos, error } = await sb.rpc("admin_remove", { p_type: type, p_id: Number(id), p_note: note || null }); fail(error);
      if (photos && photos.length) sb.storage.from("listing-photos").remove(photos); // best effort
      dropLocal(type, id);
    },
    async people(q) {
      const { data, error } = await sb.rpc("admin_people", { p_q: q || "" }); fail(error);
      return data.map((x) => ({ id: x.id, email: x.email, name: x.name, province: x.province, joined: Date.parse(x.joined), lastSeen: x.last_seen ? Date.parse(x.last_seen) : 0,
        listings: x.listings, posts: x.posts, admin: x.is_admin, banned: !!x.banned_at, reason: x.ban_reason || "" }));
    },
    async ban(userId, ban, reason, removePosts) {
      const { data: photos, error } = await sb.rpc("admin_ban", { p_user: userId, p_ban: ban, p_reason: reason || null, p_remove_posts: !!removePosts }); fail(error);
      if (photos && photos.length) sb.storage.from("listing-photos").remove(photos);
      if (removePosts) await loadPublic();
    },
    async log() {
      const { data, error } = await sb.rpc("admin_log", { p_limit: 300 }); fail(error);
      return data.map((x) => ({ at: Date.parse(x.at), who: x.admin_name, action: x.action, type: x.target_type, detail: x.detail || "" }));
    },
    async managers() { const { data, error } = await sb.rpc("admin_managers"); fail(error); return data.map((x) => ({ id: x.user_id, email: x.email, name: x.name, at: Date.parse(x.added_at) })); },
    async addManager(email) { const { error } = await sb.rpc("admin_add_manager", { p_email: email }); fail(error); },
    async dropManager(id) { const { error } = await sb.rpc("admin_drop_manager", { p_user: id }); fail(error); }
  };

  // Demo: the same, on this browser's copy. You're the only manager.
  const demoEmail = (u) => u.name.split(" ")[0].toLowerCase().replace(/[^a-z]/g, "") + "@example.com";
  const demoAdmin = {
    async whoami() { Object.assign(mod, { admin: st.managers.some((m) => m.id === myId()), banned: false, reason: "" }); this.countOpen(); },
    countOpen() { mod.open = st.reports.filter((x) => x.status === "open").length; },
    note(action, type, detail) { st.modlog.unshift({ at: Date.now(), who: me.name, action, type, detail }); },
    async overview() {
      const week = Date.now() - 7 * DAY, replies = st.threads.flatMap((t) => t.replies), msgs = st.conversations.flatMap((c) => c.messages);
      this.countOpen();
      return { people: S.users.length, people_7d: 0, banned: Object.keys(st.bans).length, listings: st.listings.length, listings_open: st.listings.filter((l) => !l.sold).length,
        listings_7d: st.listings.filter((l) => l.at > week).length, threads: st.threads.length, replies: replies.length,
        posts_7d: st.threads.filter((t) => t.at > week).length + replies.filter((x) => x.at > week).length,
        conversations: st.conversations.length, messages_7d: msgs.filter((m) => m.at > week).length, reports_open: mod.open };
    },
    async reports(status) { return st.reports.filter((x) => x.status === status).sort((a, b) => b.at - a.at); },
    async target(type, id) {
      if (type === "listing") return sumListing(read.listing(id));
      if (type === "thread") return sumThread(read.thread(id));
      if (type === "reply") { const [x, t] = findReply(id); return sumReply(x, t); }
      const c = read.convo(id); return c && sumConvo(read.listing(c.listing), [myId(), c.with], c.messages);
    },
    async resolve(ids, status, note) {
      st.reports.forEach((x) => { if (ids.map(String).includes(String(x.id))) Object.assign(x, { status, note: status === "open" ? "" : note || "", handledAt: status === "open" ? 0 : Date.now() }); });
      this.note(status === "open" ? "reopen" : status === "done" ? "resolve" : "dismiss", "report", note || `${ids.length} report(s)`); save();
    },
    async remove(type, id, note) {
      const sum = await this.target(type, id); if (!sum) throw new Error("It was already removed");
      dropLocal(type, id);
      st.reports.forEach((x) => { if (x.status === "open" && !this.exists(x.type, x.target)) Object.assign(x, { status: "done", note: note || "Removed", handledAt: Date.now() }); });
      this.note("remove", type, sum.title + (note ? " — " + note : "")); save();
    },
    exists(type, id) { return type === "listing" ? !!read.listing(id) : type === "thread" ? !!read.thread(id) : type === "reply" ? !!findReply(id)[0] : !!read.convo(id); },
    async people(q) {
      q = (q || "").toLowerCase();
      return S.users.map((u) => ({ id: u.id, email: demoEmail(u), name: u.name, province: u.province, joined: Date.now() - 40 * DAY, lastSeen: u.id === myId() ? Date.now() : Date.now() - 2 * DAY,
        listings: st.listings.filter((l) => l.seller === u.id).length, posts: st.threads.filter((t) => t.author === u.id).length + st.threads.flatMap((t) => t.replies).filter((x) => x.author === u.id).length,
        admin: st.managers.some((m) => m.id === u.id), banned: !!st.bans[u.id], reason: st.bans[u.id]?.reason || "" }))
        .filter((p) => !q || p.name.toLowerCase().includes(q) || p.email.includes(q));
    },
    async ban(userId, ban, reason, removePosts) {
      if (ban) {
        if (userId === myId()) throw new Error("You can't suspend yourself");
        if (st.managers.some((m) => m.id === userId)) throw new Error("Remove them as a manager first");
        st.bans[userId] = { reason, at: Date.now() };
        if (removePosts) {
          st.listings = st.listings.filter((l) => l.seller !== userId); st.threads = st.threads.filter((t) => t.author !== userId);
          st.threads.forEach((t) => { t.replies = t.replies.filter((x) => x.author !== userId); });
          st.reports.forEach((x) => { if (x.status === "open" && !this.exists(x.type, x.target)) Object.assign(x, { status: "done", note: "Removed", handledAt: Date.now() }); });
        }
        this.note("suspend", "user", `${user(userId).name}: ${reason}${removePosts ? " (posts removed)" : ""}`);
      } else { delete st.bans[userId]; this.note("restore", "user", user(userId).name); }
      save();
    },
    async log() { return st.modlog; },
    async managers() { return st.managers.map((m) => { const u = user(m.id); return { id: m.id, name: u.name, email: demoEmail(u), at: m.at }; }); },
    async addManager(email) {
      const u = S.users.find((x) => demoEmail(x) === email.trim().toLowerCase());
      if (!u) throw new Error("No account with that email. Ask them to sign in on the site once, then try again.");
      if (st.bans[u.id]) throw new Error("That account is suspended");
      if (!st.managers.some((m) => m.id === u.id)) st.managers.push({ id: u.id, at: Date.now() });
      this.note("add-manager", "user", email.trim()); save();
    },
    async dropManager(id) {
      if (st.managers.length <= 1) throw new Error("The site needs at least one manager");
      st.managers = st.managers.filter((m) => m.id !== id); this.note("remove-manager", "user", user(id).name); save();
    }
  };
  const adminDb = LIVE ? liveAdmin : demoAdmin;

  function addMessage(c, m) {
    if (!c || c.messages.some((x) => x.id != null && x.id === m.id)) return false;
    c.messages.push(m); c.messages.sort((a, b) => a.at - b.at); return true;
  }

  /* ---------- Live: who is signed in ---------- */
  let channel = null;
  async function setSignedIn(u) {
    authUser = u;
    const { data, error } = await sb.from("profiles").select("id,name,province").eq("id", u.id).maybeSingle(); fail(error);
    me = data || null;
    await liveAdmin.whoami();
    if (me) { users.set(me.id, me); await loadConvos(); subscribe(); }
    renderAccount(); renderUnread();
  }
  function setSignedOut() {
    authUser = null; me = null; st.conversations = []; signed.clear();
    Object.assign(mod, { admin: false, banned: false, reason: "", open: 0 });
    if (channel) { sb.removeChannel(channel); channel = null; }
    renderAccount(); renderUnread();
  }
  function subscribe() {
    if (channel) return;
    // Row-level security means we only ever receive our own conversations' messages.
    channel = sb.channel("om-messages").on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, async ({ new: row }) => {
      const cid = String(row.conversation_id);
      // A brand-new conversation: fetching it also brings this message along.
      const isNew = !read.convo(cid);
      if (isNew) await loadConvos();
      const c = read.convo(cid); if (!c) return;
      const m = mapMsg(row);
      const added = addMessage(c, m);
      if (m.from === myId() || (!added && !isNew)) { renderUnread(); refreshMessages(cid); return; }
      const looking = location.hash === "#/messages/" + cid && document.visibilityState === "visible";
      if (looking) db.markRead(cid).catch(() => {}); else { c.read = false; toast(`New message from ${user(c.with).name}`); }
      renderUnread(); refreshMessages(cid);
    }).subscribe();
  }
  // Sent back from the sign-in email (?code=...): continue where they were.
  function cleanAuthUrl() {
    if (!ARRIVED) return;
    if (ARRIVAL.get("error_description")) setTimeout(() => toast(ARRIVAL.get("error_description").replace(/\+/g, " ")), 300);
    const next = localStorage.getItem("om-next") || "#/market"; localStorage.removeItem("om-next");
    history.replaceState(null, "", location.pathname + next);
  }
  const friendly = (e) => {
    const m = String((e && e.message) || e || "");
    if (/fetch|network|Failed to/i.test(m)) return "Couldn't reach the server. Check your connection and try again.";
    if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a minute and try again.";
    if (/row-level security|suspended/i.test(m) && mod.banned) return "Your account is suspended, so you can't do that. Your account page says why.";
    if (/row-level security|permission denied|Managers only/i.test(m)) return "You don't have permission to do that.";
    return m || "Something went wrong. Try again.";
  };

  /* =====================================================================
     Helpers
     ===================================================================== */
  function ago(t) {
    const d = Math.floor((Date.now() - t) / DAY);
    if (d <= 0) { const h = Math.floor((Date.now() - t) / 3600e3); if (h > 0) return `${h} h ago`; const m = Math.floor((Date.now() - t) / 60e3); return m <= 0 ? "just now" : `${m} min ago`; }
    return d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  const dateCol = (t) => new Date(t).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  const kindLabel = { sell: "For sale", wanted: "Wanted", exchange: "Exchange" };
  function stamp(l, cls = "") {
    if (l.sold) return `<span class="stamp stamp-sold ${cls}">Sold</span>`;
    return `<span class="stamp stamp-${l.kind} ${cls}">${kindLabel[l.kind]}</span>`;
  }
  function priceCell(l) {
    if (l.kind === "exchange") return `<span class="px-ex">Swap for</span> ${esc(l.exchangeFor || "offers")}`;
    if (l.kind === "wanted") return `<span class="px-ex">Up to</span> ${baht(l.price)}`;
    return `<span class="px">${baht(l.price)}</span>`;
  }
  function photo(l, cls = "ph") {
    if (l.photos && l.photos[0]) return `<img class="${cls}" src="${esc(l.photos[0])}" alt="${esc(l.title)}" loading="lazy">`;
    return `<span class="${cls} ph-draw" role="img" aria-label="Sketch of ${esc(S.categories[l.cat] || "item")}, no photo">${ico(l.icon || "other", "ph-ico")}</span>`;
  }
  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200); }
  function renderUnread() {
    const n = st.conversations.filter((c) => !c.read).length;
    const b = $("#unread"); b.hidden = !n; b.textContent = n; b.setAttribute("aria-label", `${n} unread`);
  }
  function renderManage() {
    const a = $("#mgr"); a.hidden = !mod.admin;
    const b = $("#openReports"); b.hidden = !mod.admin || !mod.open; b.textContent = mod.open; b.setAttribute("aria-label", `${mod.open} open ${mod.open === 1 ? "report" : "reports"}`);
  }
  function renderAccount() {
    renderManage();
    const a = $("#acct"); if (!LIVE) return;
    a.hidden = false;
    a.href = authUser ? "#/account" : "#/signin";
    $("#acctName").textContent = me ? me.name.split(" ")[0] : authUser ? "Account" : "Sign in";
  }
  const main = $("#main");
  function view(html, title) {
    main.innerHTML = html;
    document.title = (title ? title + " · " : "") + "OutdoorMarketplace";
  }
  const here = () => location.hash || "#/market";

  const contact = () => (CFG.contactEmail ? ` Write to <a href="mailto:${esc(CFG.contactEmail)}">${esc(CFG.contactEmail)}</a> if you think this is a mistake.` : "");
  const suspendedNote = () => `<p class="suspended" role="note">${ico("flag")}<span><b>Your account is suspended.</b> You can still read, but you can't post, reply, message or report.${mod.reason ? ` Reason: ${esc(mod.reason)}.` : ""}${contact()}</span></p>`;
  // Pages that need a signed-in person with a name.
  function gate(what, readOnly) {
    if (LIVE && me && mod.banned && !readOnly) {
      view(`<section class="page form-page"><div class="sheet gate">${ico("flag")}<h1>You can't ${esc(what)} right now</h1>${suspendedNote()}<a class="btn btn-ghost" href="#/market">Go to the register</a></div></section>`, "Suspended");
      return true;
    }
    if (!LIVE || me) return false;
    const next = encodeURIComponent(here());
    view(`
      <section class="page form-page">
        <div class="sheet gate">
          ${ico("user")}
          <h1>${authUser ? "Choose your name first" : `Sign in to ${esc(what)}`}</h1>
          <p class="muted">${authUser ? "Pick the name other people will see next to your posts." : "We'll email you a sign-in link. No password needed."}</p>
          <a class="btn btn-stamp" href="#/${authUser ? "welcome" : "signin"}?next=${next}">${authUser ? "Choose a name" : "Sign in with email"}</a>
        </div>
      </section>`, "Sign in");
    return true;
  }
  function needMe() {
    if (!LIVE || me) return true;
    location.hash = `#/${authUser ? "welcome" : "signin"}?next=${encodeURIComponent(here())}`;
    return false;
  }

  /* =====================================================================
     Market (the register)
     ===================================================================== */
  const mf = { kind: "all", cat: "all", cond: "all", q: "", sort: "new" };
  function marketView() {
    const counts = { all: st.listings.length };
    for (const k of ["sell", "wanted", "exchange"]) counts[k] = st.listings.filter((l) => l.kind === k).length;
    view(`
      <section class="page" aria-labelledby="mTitle">
        <div class="page-head">
          <h1 id="mTitle">Gear register</h1>
          <p>Sell, look for, or swap gear with other outdoor people. Message the poster to ask questions or make an offer.</p>
        </div>
        <div class="dividers" role="tablist" aria-label="Kind of entry">
          ${["all", "sell", "wanted", "exchange"].map((k) => `<button type="button" role="tab" aria-selected="${mf.kind === k}" data-kind="${k}">${k === "all" ? "All entries" : kindLabel[k]}<span class="n">${counts[k]}</span></button>`).join("")}
        </div>
        <div class="sheet">
          <div class="tools">
            <label class="fld fld-q"><span>Search</span><input type="search" id="q" value="${esc(mf.q)}" placeholder="Item or brand, e.g. tent, Salomon"></label>
            <label class="fld"><span>Category</span><select id="fcat"><option value="all">All categories</option>${Object.entries(S.categories).map(([k, v]) => `<option value="${k}" ${mf.cat === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
            <label class="fld"><span>Condition</span><select id="fcond"><option value="all">Any condition</option>${S.conditions.map((c) => `<option ${mf.cond === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
            <label class="fld"><span>Sort</span><select id="fsort"><option value="new" ${mf.sort === "new" ? "selected" : ""}>Newest first</option><option value="low" ${mf.sort === "low" ? "selected" : ""}>Price, low to high</option><option value="high" ${mf.sort === "high" ? "selected" : ""}>Price, high to low</option></select></label>
          </div>
          <div class="ledger" role="table" aria-label="Gear entries">
            <div class="lg-head" role="row"><span role="columnheader">No.</span><span role="columnheader">Date</span><span role="columnheader" class="c-item">Item</span><span role="columnheader">Condition</span><span role="columnheader">Where</span><span role="columnheader" class="c-price">Price / swap</span></div>
            <div id="rows" role="rowgroup"></div>
          </div>
        </div>
      </section>`, "Gear register");
    drawRows();
    $$(".dividers button").forEach((b) => b.addEventListener("click", () => { mf.kind = b.dataset.kind; $$(".dividers button").forEach((x) => x.setAttribute("aria-selected", String(x === b))); drawRows(); }));
    $("#q").addEventListener("input", (e) => { mf.q = e.target.value; drawRows(); });
    $("#fcat").addEventListener("change", (e) => { mf.cat = e.target.value; drawRows(); });
    $("#fcond").addEventListener("change", (e) => { mf.cond = e.target.value; drawRows(); });
    $("#fsort").addEventListener("change", (e) => { mf.sort = e.target.value; drawRows(); });
  }
  function drawRows() {
    const q = mf.q.trim().toLowerCase();
    let list = st.listings.filter((l) => (mf.kind === "all" || l.kind === mf.kind) && (mf.cat === "all" || l.cat === mf.cat) && (mf.cond === "all" || l.cond === mf.cond)
      && (!q || (l.title + " " + l.brand + " " + l.body).toLowerCase().includes(q)));
    const pv = (l) => (l.kind === "exchange" ? Infinity : l.price);
    if (mf.sort === "low") list.sort((a, b) => pv(a) - pv(b));
    else if (mf.sort === "high") list.sort((a, b) => (b.kind === "exchange" ? -1 : b.price) - (a.kind === "exchange" ? -1 : a.price));
    else list.sort((a, b) => b.at - a.at);
    const rows = $("#rows");
    if (!list.length) {
      rows.innerHTML = st.listings.length
        ? `<div class="lg-empty"><p>No entries match. Try another category, or post a <a href="#/post?kind=wanted">Wanted</a> entry so sellers can find you.</p></div>`
        : `<div class="lg-empty"><p>The register is empty. Be the first to sell, swap or ask for something.</p><a class="btn btn-stamp" href="#/post">${ico("pen")}Post an entry</a></div>`;
      return;
    }
    rows.innerHTML = list.map((l) => `
      <a class="lg-row${l.sold ? " is-sold" : ""}" role="row" href="#/item/${esc(l.id)}">
        <span role="cell" class="c-no">${String(l.no).padStart(3, "0")}</span>
        <span role="cell" class="c-date">${dateCol(l.at)}</span>
        <span role="cell" class="c-item">
          ${photo(l)}
          <span class="it-text"><span class="it-title">${esc(l.title)}</span><span class="it-brand">${esc(l.brand)} · ${esc(S.categories[l.cat])}</span></span>
        </span>
        <span role="cell" class="c-cond">${esc(l.cond)}</span>
        <span role="cell" class="c-where">${esc(l.province)}</span>
        <span role="cell" class="c-price">${priceCell(l)}</span>
        <span class="c-stamp">${stamp(l)}</span>
      </a>`).join("");
  }

  /* =====================================================================
     Listing detail
     ===================================================================== */
  function itemView(id) {
    const l = read.listing(id);
    if (!l) return loadMissing("L", id) || notFound("That entry isn't in the register. It may have been removed.");
    const u = user(l.seller), mine = !!myId() && l.seller === myId();
    const brandThreads = l.brand && l.brand !== "Any" ? st.threads.filter((t) => t.brand.toLowerCase() === l.brand.toLowerCase()) : [];
    const doneWord = l.kind === "wanted" ? "found" : l.kind === "exchange" ? "swapped" : "sold";
    view(`
      <article class="page item">
        <a class="back" href="#/market">${ico("back")}Back to the register</a>
        <div class="entry">
          <div class="entry-media">
            ${l.photos && l.photos.length ? l.photos.map((p, i) => `<img src="${esc(p)}" alt="${esc(l.title)}, photo ${i + 1}">`).join("") : photo(l, "ph-big")}
          </div>
          <div class="entry-text">
            <p class="entry-no">Entry No. ${String(l.no).padStart(3, "0")} · ${ago(l.at)}</p>
            <h1>${esc(l.title)}</h1>
            ${stamp(l, "stamp-big")}
            <p class="entry-price">${priceCell(l)}</p>
            <dl class="facts">
              <div><dt>Brand</dt><dd>${esc(l.brand)}</dd></div>
              <div><dt>Category</dt><dd>${esc(S.categories[l.cat])}</dd></div>
              <div><dt>Condition</dt><dd>${esc(l.cond)}</dd></div>
              <div><dt>Where</dt><dd>${esc(l.province)}</dd></div>
              <div><dt>Posted by</dt><dd>${esc(u.name)}</dd></div>
            </dl>
            <p class="entry-body">${esc(l.body)}</p>
            <div class="entry-actions">
              ${mine
                ? (l.sold ? `<p class="muted">You marked this entry as ${doneWord}.</p>` : `<button type="button" class="btn btn-stamp" data-act="sold" data-id="${esc(l.id)}">Mark as ${doneWord}</button>`)
                : l.sold ? `<p class="muted">This entry is closed.</p>` : mod.banned ? `<p class="muted">Your account is suspended, so you can't send messages.</p>`
                : `<button type="button" class="btn btn-stamp" data-act="message" data-id="${esc(l.id)}">${ico("mail")}Message ${esc(u.name.split(" ")[0])}</button>`}
              <a class="link" href="#/safety">${ico("shield")}Trading safely</a>
              ${mine ? `<button type="button" class="link-btn danger" data-act="delete" data-id="${esc(l.id)}">Delete entry</button>`
                : `<button type="button" class="link-btn quiet" data-act="report" data-type="listing" data-id="${esc(l.id)}">${ico("flag")}Report</button>`}
              ${mod.admin && !mine ? `<button type="button" class="link-btn danger" data-act="mod-remove" data-type="listing" data-id="${esc(l.id)}">Remove as manager</button>` : ""}
            </div>
          </div>
        </div>
        ${l.brand && l.brand !== "Any" ? `
        <section class="aside-board" aria-labelledby="bt">
          <h2 id="bt">What the board says about ${esc(l.brand)}</h2>
          ${brandThreads.length ? `<ul class="mini-threads">${brandThreads.map((t) => `<li><a href="#/thread/${esc(t.id)}">${esc(t.title)}</a> <span class="muted">${t.replies.length} ${t.replies.length === 1 ? "reply" : "replies"}</span></li>`).join("")}</ul>`
            : `<p class="muted">No threads about ${esc(l.brand)} yet.</p>`}
          <a class="link" href="#/new-thread?brand=${encodeURIComponent(l.brand)}">${ico("pen")}Start a thread about ${esc(l.brand)}</a>
        </section>` : ""}
      </article>`, l.title);
  }

  /* =====================================================================
     Board
     ===================================================================== */
  const bf = { topic: "all", brand: null };
  function boardView() {
    const brands = [...new Set(st.threads.map((t) => t.brand).filter(Boolean))].sort();
    view(`
      <section class="page" aria-labelledby="bTitle">
        <div class="page-head">
          <h1 id="bTitle">Board</h1>
          <p>Talk about brands, gear and trips. Ask before you buy second hand.</p>
          <a class="btn btn-ghost" href="#/new-thread">${ico("pen")}Start a thread</a>
        </div>
        <div class="dividers" role="tablist" aria-label="Topic">
          ${[["all", "All topics"], ...Object.entries(S.boardTopics)].map(([k, v]) => `<button type="button" role="tab" aria-selected="${bf.topic === k}" data-topic="${k}">${v}</button>`).join("")}
        </div>
        <div class="sheet">
          ${brands.length ? `<p class="brand-line"><span>Brands talked about:</span> ${brands.map((b) => `<button type="button" class="chip" data-brand="${esc(b)}" aria-pressed="${bf.brand === b}">${esc(b)}</button>`).join("")}</p>` : ""}
          <ol class="threads" id="threads"></ol>
        </div>
      </section>`, "Board");
    drawThreads();
    $$(".dividers button").forEach((b) => b.addEventListener("click", () => { bf.topic = b.dataset.topic; bf.brand = null; $$(".dividers button").forEach((x) => x.setAttribute("aria-selected", String(x === b))); $$(".chip[data-brand]").forEach((x) => x.setAttribute("aria-pressed", "false")); drawThreads(); }));
    $$(".chip[data-brand]").forEach((b) => b.addEventListener("click", () => { bf.brand = bf.brand === b.dataset.brand ? null : b.dataset.brand; $$(".chip[data-brand]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.brand === bf.brand))); drawThreads(); }));
  }
  const last = (t) => (t.replies.length ? t.replies[t.replies.length - 1].at : t.at);
  function drawThreads() {
    const list = st.threads.filter((t) => (bf.topic === "all" || t.topic === bf.topic) && (!bf.brand || t.brand === bf.brand)).sort((a, b) => last(b) - last(a));
    $("#threads").innerHTML = list.length ? list.map((t) => `
      <li class="th-row">
        <span class="c-no">${String(t.no).padStart(3, "0")}</span>
        <div class="th-main">
          <a class="th-title" href="#/thread/${esc(t.id)}">${esc(t.title)}</a>
          <span class="th-meta">${esc(S.boardTopics[t.topic])}${t.brand ? ` · <b>${esc(t.brand)}</b>` : ""} · started by ${esc(user(t.author).name)}</span>
        </div>
        <span class="th-count"><b>${t.replies.length}</b> ${t.replies.length === 1 ? "reply" : "replies"}</span>
        <span class="th-last">${ago(last(t))}</span>
      </li>`).join("") : `<li class="lg-empty"><p>No threads here yet. <a href="#/new-thread">Start the first one.</a></p></li>`;
  }

  function threadView(id) {
    const t = read.thread(id);
    if (!t) return loadMissing("T", id) || notFound("That thread isn't on the board. It may have been removed.");
    // Pick up replies posted since the page loaded (keeps a half-written reply).
    if (LIVE && !tried.has("T" + id)) {
      tried.add("T" + id);
      fetchThread(id).then((changed) => {
        tried.delete("T" + id);
        if (changed && location.hash.split("/")[2] === id && !($("#replyText") && $("#replyText").value.trim())) route();
      }).catch(() => tried.delete("T" + id));
    }
    const forSale = t.brand ? st.listings.filter((l) => l.brand.toLowerCase() === t.brand.toLowerCase() && !l.sold) : [];
    view(`
      <article class="page thread">
        <a class="back" href="#/board">${ico("back")}Back to the board</a>
        <header class="th-head">
          <p class="entry-no">Thread No. ${String(t.no).padStart(3, "0")} · ${esc(S.boardTopics[t.topic])}${t.brand ? " · " + esc(t.brand) : ""}</p>
          <h1>${esc(t.title)}</h1>
        </header>
        <ol class="posts">
          ${[{ author: t.author, body: t.body, at: t.at }, ...t.replies].map((p, i) => `
          <li class="post${p.author === myId() ? " mine" : ""}">
            <div class="post-head"><b>${esc(user(p.author).name)}</b><span class="muted">${esc(user(p.author).province)} · ${ago(p.at)}</span><span class="post-n">#${i + 1}</span>
              ${p.author !== myId() ? `<button type="button" class="link-btn quiet post-report" data-act="report" data-type="${i ? "reply" : "thread"}" data-id="${esc(i ? p.id : t.id)}" aria-label="Report post ${i + 1}">${ico("flag")}</button>` : ""}
              ${mod.admin && p.author !== myId() ? `<button type="button" class="link-btn danger post-remove" data-act="mod-remove" data-type="${i ? "reply" : "thread"}" data-id="${esc(i ? p.id : t.id)}">${i ? "Remove reply" : "Remove thread"}</button>` : ""}</div>
            <p>${esc(p.body)}</p>
          </li>`).join("")}
        </ol>
        ${mod.banned ? suspendedNote() : LIVE && !me ? `<p class="reply-gate"><a class="btn btn-ghost" href="#/${authUser ? "welcome" : "signin"}?next=${encodeURIComponent(here())}">${ico("user")}Sign in to reply</a></p>` : `
        <form class="reply" id="replyForm">
          <label for="replyText">Add a reply</label>
          <textarea id="replyText" required maxlength="2000" placeholder="Share what you know. Be specific and kind."></textarea>
          <button type="submit" class="btn btn-stamp">${ico("send")}Post reply</button>
        </form>`}
        ${forSale.length ? `
        <section class="aside-board" aria-labelledby="fs">
          <h2 id="fs">${esc(t.brand)} in the register</h2>
          <ul class="mini-threads">${forSale.map((l) => `<li><a href="#/item/${esc(l.id)}">${esc(l.title)}</a> <span class="muted">${kindLabel[l.kind]} · ${l.kind === "exchange" ? "swap" : baht(l.price)}</span></li>`).join("")}</ul>
        </section>` : ""}
      </article>`, t.title);
    $("#replyForm")?.addEventListener("submit", async (e) => {
      e.preventDefault(); const v = $("#replyText").value.trim(); if (!v) return;
      const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
      try { await db.reply(id, v); } catch (err) { btn.disabled = false; return toast(friendly(err)); }
      route(); toast("Reply posted.");
      requestAnimationFrame(() => $$(".post").slice(-1)[0]?.scrollIntoView({ block: "center", behavior: reduce() ? "auto" : "smooth" }));
    });
  }

  /* =====================================================================
     Messages
     ===================================================================== */
  // Spots what a scammer asks for. A nudge, not a filter: the person can still send.
  function luhn(d) { let sum = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; } return sum % 10 === 0; }
  function sensitive(text) {
    const runs = text.match(/\d[\d -]{11,22}\d/g) || [];
    if (runs.some((r) => { const d = r.replace(/\D/g, ""); return d.length >= 13 && d.length <= 19 && luhn(d); })) return "a card number";
    if (/\b(cvv|cvc|security code)\b|\bexp(iry|iration)?\b[^\n]{0,12}\d{2}\s*\/\s*\d{2}/i.test(text)) return "card details";
    if (/\b(otp|one[- ]time (code|password)|verification code)\b|รหัส\s*otp|รหัสยืนยัน/i.test(text)) return "a one-time code";
    if (/\b(password|passcode)\b|รหัสผ่าน/i.test(text)) return "a password";
    if (/\bpin\b(\s*code)?\s*(is|:|=)?\s*\d{4,6}\b|รหัส\s*pin/i.test(text)) return "a PIN";
    return null;
  }

  const MAX_MSG_PHOTOS = 4;
  const msgPhotos = (m) => (LIVE ? (m.paths || []).map((p) => signed.get(p) || "") : m.photos || []);
  const preview = (m) => { const n = msgPhotos(m).length; return m.body || (n > 1 ? `${n} photos` : "Photo"); };
  const lastAt = (c) => (c.messages.length ? c.messages[c.messages.length - 1].at : 0);
  function bubPhotos(m, mi) {
    const ph = msgPhotos(m); if (!ph.length) return "";
    const who = m.from === myId() ? "your" : `${user(m.from).name}'s`;
    return `<div class="bub-ph n${Math.min(ph.length, 4)}">${ph.map((p, i) => p
      ? `<button type="button" data-view="${mi}:${i}" aria-label="Open ${esc(who)} photo ${i + 1} of ${ph.length}"><img src="${esc(p)}" alt=""></button>`
      : `<span class="ph-wait" role="img" aria-label="Photo loading"></span>`).join("")}</div>`;
  }
  function convoListHtml(cid) {
    const list = st.conversations.filter((c) => c.messages.length || c.id === cid).sort((a, b) => lastAt(b) - lastAt(a));
    return list.length ? list.map((x) => { const xl = read.listing(x.listing); return `
      <a class="convo${x.id === cid ? " on" : ""}${x.read ? "" : " unread"}" href="#/messages/${esc(x.id)}" ${x.id === cid ? 'aria-current="page"' : ""}>
        <b>${esc(user(x.with).name)}</b><span>${esc(xl ? xl.title : "Listing")}</span>
        <span class="muted c-prev">${x.messages.length ? esc(preview(x.messages[x.messages.length - 1])) : "No messages yet"}</span>
      </a>`; }).join("") : `<p class="muted pad">No conversations yet. Open an entry in the register and message the poster.</p>`;
  }
  function bubblesHtml(c) {
    return c.messages.length ? c.messages.map((m, mi) => `<li class="bub${m.from === myId() ? " me" : ""}${msgPhotos(m).length ? " has-ph" : ""}">${bubPhotos(m, mi)}${m.body ? `<p>${esc(m.body)}</p>` : ""}<span>${ago(m.at)}${m.auto ? " · automatic demo reply" : ""}</span></li>`).join("")
      : `<li class="hint">Say hi and ask about the item. Agree on price, meet-up or shipping here.</li>`;
  }
  // Redraw only the list and bubbles so a half-written message and its photos survive.
  function refreshMessages(cid) {
    const list = $(".msgs .convos"); if (!list) return;
    const open = location.hash.split("/")[2];
    list.innerHTML = convoListHtml(open);
    const b = $("#bubbles");
    if (b && open === cid) {
      const atEnd = b.scrollHeight - b.scrollTop - b.clientHeight < 80;
      const c = read.convo(cid);
      b.innerHTML = bubblesHtml(c);
      if (atEnd) b.scrollTop = b.scrollHeight;
      keepBottomOnLoad(b);
      if (LIVE) ensureMsgPhotos(c).then((changed) => changed && refreshMessages(cid)).catch((err) => console.warn("Message photos:", err));
    }
  }
  function keepBottomOnLoad(b) { $$("img", b).forEach((img) => { if (!img.complete) img.addEventListener("load", () => { b.scrollTop = b.scrollHeight; }, { once: true }); }); }

  function messagesView(cid) {
    if (gate("read and send messages", true)) return;
    const c = cid ? read.convo(cid) : null;
    if (cid && !c) return notFound("That conversation isn't here. It may have been removed with its entry.");
    if (c) db.markRead(c.id).then(renderUnread).catch(() => {});
    const l = c && read.listing(c.listing);
    view(`
      <section class="page msgs${c ? " has-convo" : ""}" aria-labelledby="msgTitle">
        <div class="page-head"><h1 id="msgTitle">Messages</h1><p>Private between you and the other person. Nobody else can read them.</p></div>
        <div class="msg-wrap">
          <nav class="convos" aria-label="Conversations">${convoListHtml(cid)}</nav>
          <div class="convo-pane">
            ${c ? `
              <div class="cv-head">
                <a class="back cv-back" href="#/messages">${ico("back")}All messages</a>
                <div><b>${esc(user(c.with).name)}</b> about ${l ? `<a href="#/item/${esc(l.id)}">${esc(l.title)}</a>` : "an entry"}</div>
                ${l ? stamp(l) : ""}
                ${LIVE ? `<button type="button" class="link-btn quiet" data-act="report" data-type="conversation" data-id="${esc(c.id)}">${ico("flag")}Report</button>` : ""}
              </div>
              <ol class="bubbles" id="bubbles">${bubblesHtml(c)}</ol>
              <div class="msg-warn" id="msgWarn">
                ${ico("shield")}
                <p><b>Never send passwords, OTP codes or card details here, not even as a photo.</b> <span class="warn-more">We will never ask for them, and nobody you trade with needs them. <a href="#/safety">Trading safely</a></span>
                <span lang="th">ห้ามส่งรหัสผ่าน รหัส OTP หรือข้อมูลบัตรเครดิตทางข้อความ รวมถึงรูปถ่ายบัตร</span></p>
              </div>
              <div class="msg-alert" id="msgAlert" role="alert" hidden>
                <p id="msgAlertText"></p>
                <div class="msg-alert-acts">
                  <button type="button" class="btn btn-ghost" data-alert="edit">Edit message</button>
                  <button type="button" class="link-btn" data-alert="send">Send anyway</button>
                </div>
              </div>
              ${mod.banned ? suspendedNote() : `<div class="att" id="att" hidden><div class="thumbs" id="attThumbs"></div><small id="attNote"></small></div>
              <form class="composer" id="composer">
                <label class="attach-btn" title="Add photos">
                  <input type="file" id="msgPhotos" accept="image/*" multiple>
                  ${ico("camera")}<span class="visually-hidden">Add photos (up to ${MAX_MSG_PHOTOS})</span>
                </label>
                <label class="visually-hidden" for="msgText">Message</label>
                <textarea id="msgText" rows="1" maxlength="1000" placeholder="Write a message" aria-describedby="msgWarn"></textarea>
                <button type="submit" class="btn btn-stamp" aria-label="Send">${ico("send")}<span>Send</span></button>
              </form>`}`
            : `<div class="cv-empty"><p>Pick a conversation.</p></div>`}
          </div>
        </div>
        <dialog class="viewer" id="viewer" aria-label="Photo">
          <img id="viewerImg" alt="">
          <button type="button" class="viewer-x" id="viewerX" aria-label="Close photo">${ico("close")}</button>
        </dialog>
      </section>`, "Messages");
    if (!c) return;
    const b = $("#bubbles"); b.scrollTop = b.scrollHeight; keepBottomOnLoad(b);
    if (LIVE) ensureMsgPhotos(c).then((changed) => changed && refreshMessages(c.id)).catch((err) => console.warn("Message photos:", err));
    if (mod.banned) return;
    const ta = $("#msgText"), form = $("#composer"), sendBtn = form.querySelector("button[type=submit]");
    const submit = () => (form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true })));
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } });
    const alertBox = $("#msgAlert");
    // Photos waiting to be sent with the next message
    const att = [];
    const drawAtt = (note = "") => {
      $("#att").hidden = !att.length && !note;
      $("#attThumbs").innerHTML = att.map((p, i) => `<span class="thumb"><img src="${esc(p)}" alt="Photo ${i + 1} to send"><button type="button" data-rm="${i}" aria-label="Remove photo ${i + 1}">${ico("close")}</button></span>`).join("");
      $("#attNote").textContent = note || (att.length ? `${att.length} of ${MAX_MSG_PHOTOS} photos. Add a note or press Send.` : "");
    };
    $("#msgPhotos").addEventListener("change", async (e) => {
      const files = [...e.target.files].filter((f) => f.type.startsWith("image/")); e.target.value = "";
      const room = MAX_MSG_PHOTOS - att.length;
      for (const file of files.slice(0, room)) { const d = await shrink(file); if (d) att.push(d); }
      drawAtt(files.length > room ? `Up to ${MAX_MSG_PHOTOS} photos per message. Send these, then add more.` : "");
      ta.focus();
    });
    $("#attThumbs").addEventListener("click", (e) => { const x = e.target.closest("[data-rm]"); if (!x) return; att.splice(+x.dataset.rm, 1); drawAtt(); });
    let sending = false;
    const sendNow = async (v) => {
      if (sending) return; sending = true; sendBtn.disabled = true; alertBox.hidden = true;
      try {
        await db.send(c.id, v, att.slice());
        ta.value = ""; att.length = 0; drawAtt();
        b.scrollTop = b.scrollHeight; refreshMessages(c.id); b.scrollTop = b.scrollHeight;
      } catch (err) { toast(friendly(err)); }
      sending = false; sendBtn.disabled = false; ta.focus();
    };
    form.addEventListener("submit", (e) => {
      e.preventDefault(); const v = ta.value.trim(); if (!v && !att.length) { ta.focus(); return; }
      const risk = v && sensitive(v);
      if (risk && alertBox.hidden) {
        $("#msgAlertText").textContent = `This message mentions ${risk}. Never share one here: nobody you trade with needs it, and we never ask for it. If someone asked you for it, it's a scam: stop trading with them.`;
        alertBox.hidden = false; alertBox.querySelector("[data-alert=edit]").focus(); return;
      }
      sendNow(v);
    });
    ta.addEventListener("input", () => { alertBox.hidden = true; });
    alertBox.addEventListener("click", (e) => {
      const act = e.target.closest("[data-alert]")?.dataset.alert; if (!act) return;
      if (act === "edit") { alertBox.hidden = true; ta.focus(); }
      if (act === "send") { const v = ta.value.trim(); if (v || att.length) sendNow(v); }
    });
    if (matchMedia("(min-width: 761px)").matches) ta.focus({ preventScroll: true });
    // Full-size photo viewer
    const viewer = $("#viewer"); let opener = null;
    const closeViewer = () => { if (viewer.open) viewer.close(); };
    b.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-view]"); if (!btn) return;
      const [mi, pi] = btn.dataset.view.split(":").map(Number);
      const src = msgPhotos(c.messages[mi])[pi]; if (!src) return;
      $("#viewerImg").src = src; $("#viewerImg").alt = btn.getAttribute("aria-label").replace(/^Open /, "");
      opener = btn;
      if (viewer.showModal) viewer.showModal(); else window.open(src);
    });
    $("#viewerX").addEventListener("click", closeViewer);
    viewer.addEventListener("click", (e) => { if (e.target === viewer) closeViewer(); });
    viewer.addEventListener("close", () => opener?.focus());
  }

  /* =====================================================================
     Post an entry
     ===================================================================== */
  function postView(params) {
    if (gate("post an entry")) return;
    const kind = ["sell", "wanted", "exchange"].includes(params.get("kind")) ? params.get("kind") : "sell";
    view(`
      <section class="page form-page" aria-labelledby="pTitle">
        <a class="back" href="#/market">${ico("back")}Back to the register</a>
        <div class="page-head"><h1 id="pTitle">Post an entry</h1><p>Be honest about condition. Clear photos and details get faster replies.</p></div>
        <form class="sheet form" id="postForm" novalidate>
          <fieldset class="kinds"><legend>What kind of entry?</legend>
            ${["sell", "wanted", "exchange"].map((k) => `<label><input type="radio" name="kind" value="${k}" ${k === kind ? "checked" : ""}><span class="stamp stamp-${k}">${kindLabel[k]}</span></label>`).join("")}
          </fieldset>
          <label class="fld"><span>Title</span><input name="title" required minlength="3" maxlength="80" placeholder="e.g. 2-person tent, used 3 nights"></label>
          <div class="two">
            <label class="fld"><span>Brand</span><input name="brand" required maxlength="40" placeholder="e.g. Naturehike, or Any" list="brandList"></label>
            <label class="fld"><span>Category</span><select name="cat" required>${Object.entries(S.categories).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
          </div>
          <datalist id="brandList">${[...new Set(st.listings.map((l) => l.brand))].map((b) => `<option value="${esc(b)}">`).join("")}</datalist>
          <div class="two">
            <label class="fld"><span>Condition</span><select name="cond" required>${S.conditions.map((c) => `<option>${c}</option>`).join("")}</select></label>
            <label class="fld"><span>Province</span><select name="province" required>${S.provinces.map((p) => `<option ${p === (me ? me.province : "Bangkok") ? "selected" : ""}>${p}</option>`).join("")}</select></label>
          </div>
          <label class="fld" data-for="price"><span id="priceLabel">Price (฿)</span><input name="price" type="number" inputmode="numeric" min="1" step="1" placeholder="0"></label>
          <label class="fld" data-for="exchange"><span>Swap for</span><input name="exchangeFor" maxlength="80" placeholder="e.g. same shoe in EU 42, or a sleeping pad"></label>
          <label class="fld"><span>Details</span><textarea name="body" required maxlength="1500" placeholder="How much it's been used, any marks or repairs, what's included, meet-up or shipping."></textarea></label>
          <div class="fld"><span>Photos (up to 4)</span>
            <label class="drop"><input type="file" id="photos" accept="image/*" multiple>${ico("camera")}<span>Add photos</span><small>${LIVE ? "Anyone can see listing photos. Don't show your address or documents." : "Saved in this browser only during the demo"}</small></label>
            <div class="thumbs" id="thumbs"></div>
          </div>
          <p class="form-err" id="formErr" role="alert"></p>
          <button type="submit" class="btn btn-stamp btn-wide">${ico("pen")}Add to the register</button>
        </form>
      </section>`, "Post an entry");
    const f = $("#postForm"), photos = [];
    const sync = () => {
      const k = f.kind.value;
      $("[data-for=price]").hidden = k === "exchange";
      $("[data-for=exchange]").hidden = k !== "exchange";
      $("#priceLabel").textContent = k === "wanted" ? "Budget, up to (฿)" : "Price (฿)";
    };
    f.addEventListener("change", (e) => { if (e.target.name === "kind") sync(); }); sync();
    const drawThumbs = () => { $("#thumbs").innerHTML = photos.map((p, i) => `<span class="thumb"><img src="${esc(p)}" alt="Photo ${i + 1}"><button type="button" data-rm="${i}" aria-label="Remove photo ${i + 1}">${ico("close")}</button></span>`).join(""); };
    $("#photos").addEventListener("change", async (e) => {
      for (const file of [...e.target.files].slice(0, 4 - photos.length)) { const d = await shrink(file); if (d) photos.push(d); }
      drawThumbs(); e.target.value = "";
    });
    $("#thumbs").addEventListener("click", (e) => { const b = e.target.closest("[data-rm]"); if (!b) return; photos.splice(+b.dataset.rm, 1); drawThumbs(); });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f)); const k = d.kind;
      const miss = [];
      if (d.title.trim().length < 3) miss.push("a title"); if (!d.brand.trim()) miss.push("a brand (or 'Any')"); if (!d.body.trim()) miss.push("some details");
      if (k !== "exchange" && !(Number(d.price) > 0)) miss.push(k === "wanted" ? "a budget" : "a price");
      if (k === "exchange" && !d.exchangeFor.trim()) miss.push("what you'd swap for");
      if (miss.length) { $("#formErr").textContent = "Please add " + (miss.length > 1 ? miss.slice(0, -1).join(", ") + " and " + miss.slice(-1)[0] : miss[0]) + "."; f.querySelector(":invalid, input[name=title]")?.focus(); return; }
      const btn = f.querySelector("button[type=submit]"); btn.disabled = true; $("#formErr").textContent = LIVE ? "Saving…" : "";
      try {
        const id = await db.addListing({ kind: k, title: d.title.trim(), brand: d.brand.trim(), cat: d.cat, cond: d.cond, province: d.province,
          price: k === "exchange" ? 0 : Math.round(Number(d.price)), exchangeFor: (d.exchangeFor || "").trim(), body: d.body.trim() }, photos);
        sessionStorage.setItem("om-stamp", id);
        location.hash = "#/item/" + id;
      } catch (err) { btn.disabled = false; $("#formErr").textContent = friendly(err); }
    });
  }
  function shrink(file) {
    return new Promise((res) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => { const s = Math.min(1, 1024 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", 0.75)); };
      img.onerror = () => { URL.revokeObjectURL(url); res(""); }; img.src = url;
    });
  }

  function newThreadView(params) {
    if (gate("start a thread")) return;
    const brand = params.get("brand") || "";
    view(`
      <section class="page form-page" aria-labelledby="ntTitle">
        <a class="back" href="#/board">${ico("back")}Back to the board</a>
        <div class="page-head"><h1 id="ntTitle">Start a thread</h1><p>Ask a question or share what you know. Name the brand so people can find it from listings.</p></div>
        <form class="sheet form" id="ntForm">
          <label class="fld"><span>Title</span><input name="title" required minlength="3" maxlength="120" placeholder="e.g. Are these trail shoes true to size?"></label>
          <div class="two">
            <label class="fld"><span>Topic</span><select name="topic">${Object.entries(S.boardTopics).map(([k, v]) => `<option value="${k}" ${brand && k === "brands" ? "selected" : ""}>${v}</option>`).join("")}</select></label>
            <label class="fld"><span>Brand (optional)</span><input name="brand" maxlength="40" value="${esc(brand)}" placeholder="e.g. Salomon"></label>
          </div>
          <label class="fld"><span>Your post</span><textarea name="body" required maxlength="3000" placeholder="Give enough detail for people to answer well."></textarea></label>
          <p class="form-err" id="ntErr" role="alert"></p>
          <button type="submit" class="btn btn-stamp btn-wide">${ico("pen")}Post thread</button>
        </form>
      </section>`, "Start a thread");
    $("#ntForm").addEventListener("submit", async (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
      if (d.title.trim().length < 3 || !d.body.trim()) return e.target.reportValidity();
      const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
      try {
        const id = await db.addThread({ title: d.title.trim(), topic: d.topic, brand: d.brand.trim(), body: d.body.trim() });
        location.hash = "#/thread/" + id; toast("Thread posted.");
      } catch (err) { btn.disabled = false; $("#ntErr").textContent = friendly(err); }
    });
  }

  /* =====================================================================
     Accounts (live only)
     ===================================================================== */
  function signinView(params) {
    if (!LIVE) { location.hash = "#/market"; return; }
    const next = params.get("next") || "#/market";
    if (authUser) { location.hash = me ? next : "#/welcome?next=" + encodeURIComponent(next); return; }
    view(`
      <section class="page form-page" aria-labelledby="siTitle">
        <div class="page-head"><h1 id="siTitle">Sign in</h1><p>New here? This also creates your account. We'll email you a link, so there's no password to remember.</p></div>
        <form class="sheet form" id="siForm">
          <label class="fld"><span>Email</span><input type="email" name="email" required autocomplete="email" inputmode="email" placeholder="you@example.com"></label>
          <p class="form-err" id="siErr" role="alert"></p>
          <button type="submit" class="btn btn-stamp btn-wide">${ico("mail")}Email me a sign-in link</button>
        </form>
        <form class="sheet form" id="codeForm" hidden>
          <p><b>Check your email.</b> We sent a link to <b id="siEmail"></b>. Open it on this device to sign in.</p>
          <p class="muted">Opened the email on another device or app? Type the code from the email here instead.</p>
          <label class="fld"><span>Code from the email</span><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" placeholder="123456"></label>
          <p class="form-err" id="codeErr" role="alert"></p>
          <button type="submit" class="btn btn-stamp btn-wide">Sign in with code</button>
          <button type="button" class="link-btn" id="siAgain">Use a different email</button>
        </form>
        <p class="muted small">By signing in you agree to keep trades honest and to follow <a href="#/safety">Trading safely</a>.</p>
      </section>`, "Sign in");
    let email = "";
    $("#siForm").addEventListener("submit", async (e) => {
      e.preventDefault(); email = e.target.email.value.trim(); if (!email) return;
      const btn = e.target.querySelector("button"); btn.disabled = true; $("#siErr").textContent = "";
      localStorage.setItem("om-next", next);
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
      btn.disabled = false;
      if (error) { $("#siErr").textContent = friendly(error); return; }
      $("#siEmail").textContent = email; $("#siForm").hidden = true; $("#codeForm").hidden = false; $("#codeForm input").focus();
    });
    $("#siAgain").addEventListener("click", () => { $("#codeForm").hidden = true; $("#siForm").hidden = false; $("#siForm input").focus(); });
    $("#codeForm").addEventListener("submit", async (e) => {
      e.preventDefault(); const token = e.target.code.value.replace(/\s/g, ""); if (!token) return;
      const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true; $("#codeErr").textContent = "";
      const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
      btn.disabled = false;
      if (error) { $("#codeErr").textContent = /expired|invalid/i.test(error.message) ? "That code didn't work. Check it, or ask for a new link." : friendly(error); return; }
      // onAuthStateChange takes it from here, and sends them back to "om-next".
    });
  }

  function profileForm(title, intro, btnLabel) {
    return `
      <section class="page form-page" aria-labelledby="pfTitle">
        <div class="page-head"><h1 id="pfTitle">${title}</h1><p>${intro}</p></div>
        <form class="sheet form" id="pfForm">
          <label class="fld"><span>Your name on OutdoorMarketplace</span><input name="name" required minlength="2" maxlength="40" value="${esc(me ? me.name : "")}" placeholder="e.g. Ploy, or Ploy K."></label>
          <label class="fld"><span>Province</span><select name="province">${S.provinces.map((p) => `<option ${p === (me ? me.province : "Bangkok") ? "selected" : ""}>${p}</option>`).join("")}</select></label>
          <p class="muted small">Your name and province are public. Your email is never shown.</p>
          <p class="form-err" id="pfErr" role="alert"></p>
          <button type="submit" class="btn btn-stamp btn-wide">${btnLabel}</button>
        </form>`;
  }
  async function saveProfile(form) {
    const name = form.name.value.trim(), province = form.province.value;
    if (name.length < 2) { $("#pfErr").textContent = "Your name needs at least 2 letters."; return false; }
    const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
    const q = me ? sb.from("profiles").update({ name, province }).eq("id", me.id) : sb.from("profiles").insert({ id: authUser.id, name, province });
    const { data, error } = await q.select("id,name,province").single();
    btn.disabled = false;
    if (error) { $("#pfErr").textContent = friendly(error); return false; }
    const first = !me; me = data; users.set(me.id, me); renderAccount();
    if (first) { await loadConvos().catch(() => {}); subscribe(); renderUnread(); }
    return true;
  }
  function welcomeView(params) {
    if (!LIVE) { location.hash = "#/market"; return; }
    if (!authUser) { location.hash = "#/signin"; return; }
    const next = params.get("next") || "#/market";
    if (me) { location.hash = next; return; }
    view(profileForm("Welcome", "Choose the name people will see next to your entries, threads and messages.", "Save and continue") + `</section>`, "Welcome");
    $("#pfForm input").focus();
    $("#pfForm").addEventListener("submit", async (e) => { e.preventDefault(); if (await saveProfile(e.target)) { toast(`Welcome, ${me.name}.`); location.hash = next; } });
  }
  function accountView() {
    if (!LIVE) { location.hash = "#/market"; return; }
    if (gate("see your account", true)) return;
    const mine = st.listings.filter((l) => l.seller === me.id);
    view(profileForm("Your account", `Signed in as <b>${esc(authUser.email || "")}</b>.`, "Save changes") + `
        ${mod.banned ? suspendedNote() : ""}
        ${mod.admin ? `<p class="muted">You're a manager. <a href="#/manage">Open the Manage page</a>.</p>` : ""}
        <section class="aside-board" aria-labelledby="myTitle">
          <h2 id="myTitle">Your entries</h2>
          ${mine.length ? `<ul class="mini-threads">${mine.map((l) => `<li><a href="#/item/${esc(l.id)}">${esc(l.title)}</a> <span class="muted">${l.sold ? "Closed" : kindLabel[l.kind]}</span></li>`).join("")}</ul>` : `<p class="muted">You haven't posted anything yet.</p>`}
        </section>
        <p class="signout"><button type="button" class="btn btn-ghost" data-act="signout">Sign out</button></p>
      </section>`, "Your account");
    $("#pfForm").addEventListener("submit", async (e) => { e.preventDefault(); if (await saveProfile(e.target)) { toast("Saved."); route(); } });
  }

  /* =====================================================================
     Manage (managers only)
     ===================================================================== */
  const MG_TABS = [["reports", "Reports"], ["people", "People"], ["log", "Log"], ["managers", "Managers"]];
  const ACTIONS = { remove: "Removed", suspend: "Suspended", restore: "Restored", resolve: "Marked handled", dismiss: "Dismissed", reopen: "Reopened", "add-manager": "Added manager", "remove-manager": "Removed manager" };
  const when = (t) => (t ? `<time datetime="${new Date(t).toISOString()}" title="${new Date(t).toLocaleString("en-GB")}">${ago(t)}</time>` : "—");
  let mgSeq = 0;
  function manageView(tab, params) {
    if (gate("manage the site", true)) return;
    if (!mod.admin) return notFound("This page is only for the site's managers.");
    if (!MG_TABS.some(([k]) => k === tab)) tab = "reports";
    const seq = ++mgSeq, still = () => seq === mgSeq && location.hash.startsWith("#/manage");
    view(`
      <section class="page manage" aria-labelledby="mgTitle">
        <div class="page-head"><h1 id="mgTitle">Manage</h1><p>Handle reports, suspend accounts and see what every manager did. Only managers can open this page.${LIVE ? "" : " In the demo you're a manager, and changes stay in this browser."}</p></div>
        <dl class="stats" id="mgStats" aria-busy="true">${statsHtml(null)}</dl>
        <nav class="dividers" aria-label="Manage sections">
          ${MG_TABS.map(([k, v]) => `<a href="#/manage/${k}" ${k === tab ? 'aria-current="page"' : ""}>${v}${k === "reports" && mod.open ? `<span class="n">${mod.open}</span>` : ""}</a>`).join("")}
        </nav>
        <div class="sheet mg-body" id="mgBody"><p class="muted pad" aria-busy="true">Loading…</p></div>
      </section>`, "Manage");
    adminDb.overview().then((o) => { if (still()) { $("#mgStats").innerHTML = statsHtml(o); $("#mgStats").removeAttribute("aria-busy"); renderManage(); } })
      .catch((err) => console.warn(err));
    const body = $("#mgBody");
    const run = { reports: mgReports, people: mgPeople, log: mgLog, managers: mgManagers }[tab];
    run(body, params, still).catch((err) => { if (still()) body.innerHTML = `<div class="lg-empty"><p>${esc(friendly(err))}</p><button type="button" class="btn btn-ghost" data-act="retry-route">Try again</button></div>`; });
  }
  function statsHtml(o) {
    const n = (v) => (o ? Number(v).toLocaleString("en-US") : "–");
    const items = [
      ["Open reports", o && o.reports_open, o && o.reports_open ? "need a look" : "all clear", o && o.reports_open ? " hot" : ""],
      ["People", o && o.people, o ? `+${n(o.people_7d)} this week` : ""],
      ["Open entries", o && o.listings_open, o ? `${n(o.listings)} in all · +${n(o.listings_7d)} this week` : ""],
      ["Board posts", o && o.threads + o.replies, o ? `+${n(o.posts_7d)} this week` : ""],
      ["Messages", o && o.messages_7d, "this week"],
      ["Suspended", o && o.banned, "accounts"]
    ];
    return items.map(([k, v, sub, cls = ""]) => `<div class="stat${cls}"><dt>${k}</dt><dd><b>${n(v)}</b><span>${sub}</span></dd></div>`).join("");
  }

  // Reports, grouped so several reports about one thing are handled together.
  async function mgReports(body, params, still) {
    const show = ["open", "done", "dismissed"].includes(params.get("show")) ? params.get("show") : "open";
    const list = await adminDb.reports(show); if (!still()) return;
    const groups = new Map();
    for (const x of list) { const k = x.type + ":" + x.target; if (!groups.has(k)) groups.set(k, { type: x.type, target: x.target, reports: [] }); groups.get(k).reports.push(x); }
    const gs = [...groups.values()];
    await Promise.all(gs.map(async (g) => { try { g.sum = await adminDb.target(g.type, g.target); } catch (err) { console.warn(err); g.sum = null; } }));
    if (!still()) return;
    const empty = { open: "No open reports. All quiet.", done: "Nothing handled yet.", dismissed: "No dismissed reports." }[show];
    body.innerHTML = `
      <div class="mg-filter" role="group" aria-label="Which reports">
        ${[["open", "Open"], ["done", "Handled"], ["dismissed", "Dismissed"]].map(([k, v]) => `<a class="chip" href="#/manage/reports?show=${k}" ${k === show ? 'aria-current="true"' : ""}>${v}</a>`).join("")}
      </div>
      ${gs.length ? `<div class="rp-list">${gs.map(reportCard).join("")}</div>` : `<div class="lg-empty"><p>${empty}</p></div>`}`;
  }
  function reportCard(g) {
    const s = g.sum, first = g.reports[0], open = first.status === "open", ids = g.reports.map((x) => x.id).join(",");
    const reporters = new Set(g.reports.map((x) => x.reporter));
    // For a conversation, the person to look at is the one who didn't report it.
    const owner = s ? (s.people ? s.people.find((p) => !reporters.has(p)) || null : s.owner) : null;
    const label = typeLabel[g.type];
    return `
      <article class="rp${open ? "" : " closed"}" aria-label="${esc(label)} report">
        <header class="rp-head">
          <span class="rp-type">${label}</span>
          ${s ? (s.href ? `<a class="rp-title" href="${esc(s.href)}">${esc(s.title)}</a>` : `<b class="rp-title">${esc(s.title)}</b>`) : `<b class="rp-title gone">Already removed</b>`}
          ${owner ? `<span class="muted">${g.type === "conversation" ? "Reported person:" : "By"} ${esc(user(owner).name)}</span>` : ""}
          <span class="rp-count">${g.reports.length} ${g.reports.length === 1 ? "report" : "reports"}</span>
        </header>
        ${s ? targetHtml(g.type, s) : ""}
        <ul class="rp-reasons">${g.reports.map((x) => `<li><p>${esc(x.reason)}</p><span class="muted">${esc(user(x.reporter).name)} · ${when(x.at)}</span></li>`).join("")}</ul>
        ${open ? "" : `<p class="rp-done">${first.status === "done" ? "Handled" : "Dismissed"} ${when(first.handledAt)}${first.note ? ` · ${esc(first.note)}` : ""}</p>`}
        <div class="rp-acts">
          ${open ? `
            ${s && g.type !== "conversation" ? `<button type="button" class="btn btn-danger" data-mg="remove" data-type="${g.type}" data-id="${esc(g.target)}">Remove ${label.toLowerCase()}</button>` : ""}
            ${owner && owner !== myId() ? `<button type="button" class="btn btn-ghost" data-mg="ban" data-user="${esc(owner)}" data-name="${esc(user(owner).name)}" data-ids="${ids}">Suspend ${esc(user(owner).name)}</button>` : ""}
            <button type="button" class="btn btn-ghost" data-mg="done" data-ids="${ids}">Mark handled</button>
            <button type="button" class="link-btn" data-mg="dismiss" data-ids="${ids}">Dismiss</button>`
          : `<button type="button" class="link-btn" data-mg="reopen" data-ids="${ids}">Reopen</button>`}
        </div>
      </article>`;
  }
  function targetHtml(type, s) {
    if (type === "conversation") return `
      <details class="rp-convo">
        <summary>Read the conversation (${s.messages.length} ${s.messages.length === 1 ? "message" : "messages"})</summary>
        <p class="muted small">You can read this because someone in it reported it. Keep what you read to yourself.</p>
        <ol class="rp-msgs">${s.messages.map((m) => `<li><b>${esc(user(m.from).name)}</b> <span class="muted">${when(m.at)}</span>${m.body ? `<p>${esc(m.body)}</p>` : ""}
          ${msgPhotos(m).filter(Boolean).map((p) => `<a href="${esc(p)}" target="_blank" rel="noopener"><img src="${esc(p)}" alt="Photo sent by ${esc(user(m.from).name)}"></a>`).join("")}</li>`).join("") || `<li class="muted">No messages.</li>`}</ol>
      </details>`;
    const body = s.body.length > 320 ? s.body.slice(0, 320) + "…" : s.body;
    return `<div class="rp-target">${s.photo ? `<img src="${esc(s.photo)}" alt="">` : ""}<div>${s.sub ? `<p class="muted small">${esc(s.sub)}</p>` : ""}<p>${esc(body)}</p></div></div>`;
  }

  async function mgPeople(body, params, still) {
    const q = params.get("q") || "";
    body.innerHTML = `
      <form class="tools mg-search" id="pplForm" role="search">
        <label class="fld fld-q"><span>Find a person</span><input type="search" name="q" value="${esc(q)}" placeholder="Name or email"></label>
        <button type="submit" class="btn btn-ghost">Search</button>
      </form>
      <div id="pplList"><p class="muted pad" aria-busy="true">Loading…</p></div>`;
    $("#pplForm").addEventListener("submit", (e) => { e.preventDefault(); location.hash = "#/manage/people" + (e.target.q.value.trim() ? "?q=" + encodeURIComponent(e.target.q.value.trim()) : ""); });
    const list = await adminDb.people(q); if (!still()) return;
    list.forEach((p) => { if (p.name && !users.has(p.id)) users.set(p.id, { id: p.id, name: p.name, province: p.province }); });
    $("#pplList").innerHTML = list.length ? `
      <div class="mg-scroll"><table class="mg-table">
        <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Joined</th><th scope="col">Last seen</th><th scope="col" class="num">Entries</th><th scope="col" class="num">Posts</th><th scope="col">Status</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody>${list.map((p) => `
          <tr${p.banned ? ' class="is-banned"' : ""}>
            <th scope="row">${p.name ? esc(p.name) : `<span class="muted">No name yet</span>`}<small>${esc(p.province || "")}</small></th>
            <td class="mail">${esc(p.email || "")}</td>
            <td>${when(p.joined)}</td><td>${when(p.lastSeen)}</td>
            <td class="num">${p.listings}</td><td class="num">${p.posts}</td>
            <td>${p.admin ? `<span class="tag">Manager</span>` : ""}${p.banned ? `<span class="tag tag-ban" title="${esc(p.reason)}">Suspended</span><small>${esc(p.reason)}</small>` : ""}${!p.admin && !p.banned ? `<span class="muted">Active</span>` : ""}</td>
            <td class="act">${p.id === myId() ? `<span class="muted small">You</span>` : p.admin ? "" : p.banned
              ? `<button type="button" class="link-btn" data-mg="restore" data-user="${esc(p.id)}" data-name="${esc(p.name || p.email)}">Restore</button>`
              : `<button type="button" class="link-btn danger" data-mg="ban" data-user="${esc(p.id)}" data-name="${esc(p.name || p.email)}">Suspend</button>`}</td>
          </tr>`).join("")}</tbody>
      </table></div>
      ${list.length >= 300 ? `<p class="muted small pad">Showing the newest 300. Search to find someone older.</p>` : ""}`
      : `<div class="lg-empty"><p>${q ? `Nobody matches “${esc(q)}”.` : "Nobody has signed up yet."}</p></div>`;
  }

  async function mgLog(body, params, still) {
    const list = await adminDb.log(); if (!still()) return;
    body.innerHTML = list.length ? `
      <div class="mg-scroll"><table class="mg-table">
        <thead><tr><th scope="col">When</th><th scope="col">Manager</th><th scope="col">What</th><th scope="col">Details</th></tr></thead>
        <tbody>${list.map((x) => `<tr><td>${when(x.at)}</td><td>${esc(x.who)}</td><td><b>${esc(ACTIONS[x.action] || x.action)}</b>${x.action === "remove" && x.type ? ` ${esc((typeLabel[x.type] || x.type).toLowerCase())}` : ""}</td><td>${esc(x.detail)}</td></tr>`).join("")}</tbody>
      </table></div>` : `<div class="lg-empty"><p>Nothing yet. Every removal, suspension and report decision will be listed here.</p></div>`;
  }

  async function mgManagers(body, params, still) {
    const list = await adminDb.managers(); if (!still()) return;
    body.innerHTML = `
      <ul class="mg-people">${list.map((m) => `
        <li><span><b>${esc(m.name || "No name yet")}</b>${m.id === myId() ? " (you)" : ""}<small>${esc(m.email || "")} · manager since ${new Date(m.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</small></span>
          ${list.length > 1 ? `<button type="button" class="link-btn danger" data-mg="unmanager" data-user="${esc(m.id)}" data-name="${esc(m.name || m.email)}">${m.id === myId() ? "Step down" : "Remove"}</button>` : ""}</li>`).join("")}
      </ul>
      <form class="form mg-add" id="mgrForm">
        <label class="fld"><span>Add a manager by email</span><input type="email" name="email" required placeholder="${LIVE ? "name@example.com" : "e.g. ploy@example.com"}"></label>
        <button type="submit" class="btn btn-stamp">Add manager</button>
        <p class="muted small">They must have signed in on the site at least once. Managers can remove anything, suspend people and read reported conversations, so only add people you trust.</p>
        <p class="form-err" id="mgrErr" role="alert"></p>
      </form>`;
    $("#mgrForm").addEventListener("submit", async (e) => {
      e.preventDefault(); const btn = e.target.querySelector("button"); btn.disabled = true; $("#mgrErr").textContent = "";
      try { await adminDb.addManager(e.target.email.value); toast("Manager added."); route(); }
      catch (err) { $("#mgrErr").textContent = friendly(err); btn.disabled = false; }
    });
  }

  /* ---------- Suspend dialog ---------- */
  const banDlg = $("#banDlg"); let banTarget = null;
  function openBan(userId, name, ids) {
    banTarget = { userId, ids }; $("#banForm").reset(); $("#banErr").textContent = "";
    $("#banTitle").textContent = `Suspend ${name}`;
    $("#banIntro").textContent = `${name} will still be able to sign in and read, but not post, reply, message or report until you restore the account.`;
    banDlg.showModal ? banDlg.showModal() : banDlg.setAttribute("open", "");
  }
  $("#banCancel").addEventListener("click", () => banDlg.close());
  $("#banForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const reason = e.target.reason.value.trim(), removePosts = e.target.remove.checked;
    if (reason.length < 3) { $("#banErr").textContent = "Give a reason. They'll see it."; return; }
    if (removePosts && !confirm("Remove all of their entries, threads and replies? This can't be undone.")) return;
    const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      await adminDb.ban(banTarget.userId, true, reason, removePosts);
      if (banTarget.ids) await adminDb.resolve(banTarget.ids, "done", "Suspended");
      banDlg.close(); toast("Account suspended."); await adminDb.whoami().catch(() => {}); renderManage(); route();
    } catch (err) { $("#banErr").textContent = friendly(err); }
    btn.disabled = false;
  });

  async function manageAction(a) {
    const act = a.dataset.mg, ids = (a.dataset.ids || "").split(",").filter(Boolean);
    if (act === "remove") {
      if (!confirm(`Remove this ${typeLabel[a.dataset.type].toLowerCase()} for everyone? This can't be undone.`)) return;
      a.disabled = true; await adminDb.remove(a.dataset.type, a.dataset.id); toast("Removed.");
    }
    if (act === "ban") return openBan(a.dataset.user, a.dataset.name, ids.length ? ids : null);
    if (act === "restore") { a.disabled = true; await adminDb.ban(a.dataset.user, false); toast(`${a.dataset.name} can post again.`); }
    if (act === "done" || act === "dismiss" || act === "reopen") {
      a.disabled = true; await adminDb.resolve(ids, act === "reopen" ? "open" : act, act === "dismiss" ? "Dismissed" : "");
      toast(act === "reopen" ? "Reopened." : act === "done" ? "Marked handled." : "Dismissed.");
    }
    if (act === "unmanager") {
      const self = a.dataset.user === myId();
      if (!confirm(self ? "Stop being a manager? You'll lose access to this page." : `Remove ${a.dataset.name} as a manager?`)) return;
      a.disabled = true; await adminDb.dropManager(a.dataset.user); toast(self ? "You're no longer a manager." : "Manager removed.");
      if (self) { await adminDb.whoami().catch(() => {}); renderManage(); location.hash = "#/market"; return; }
    }
    await adminDb.whoami().catch(() => {}); renderManage(); route();
  }

  function safetyView() {
    view(`
      <article class="page prose" aria-labelledby="sTitle">
        <a class="back" href="#/market">${ico("back")}Back to the register</a>
        <h1 id="sTitle">Trading safely</h1>
        <ol class="rules">
          <li><b>Keep talk in Messages</b> until you trust the other person. You don't need to share your phone number or LINE.</li>
          <li><b>Never send passwords, OTP codes or card details</b> in messages, not even to "confirm" a payment. OutdoorMarketplace will never ask for them. Anyone who does is trying to scam you.</li>
          <li><b>Meet in public</b>, like a climbing gym, a mall or a busy café, and check the item before paying.</li>
          <li><b>For shipping</b>, use tracked post and ask for photos of the actual item with today's date written on paper.</li>
          <li><b>Never pay a deposit</b> to someone who pushes you to hurry or wants payment outside Thailand.</li>
          <li><b>Safety gear</b> (ropes, harnesses, slings, helmets): ask about its age and history. Many climbers won't buy these used at all.</li>
          <li><b>Be honest</b> about condition. The register works because people tell the truth.</li>
          <li><b>See something wrong?</b> Use <b>Report</b> on the entry, post or conversation. Reports go to the site's managers, and the person you report isn't told who reported them. Managers can read a conversation only after someone in it reports it.</li>
        </ol>
      </article>`, "Trading safely");
  }

  function notFound(msg) { view(`<section class="page"><div class="lg-empty"><p>${esc(msg)}</p><a class="btn btn-ghost" href="#/market">Go to the register</a></div></section>`, "Not found"); }
  function loadingView() { view(`<section class="page"><div class="lg-empty" aria-busy="true"><p>Opening the register…</p></div></section>`, ""); }
  function errorView() {
    view(`<section class="page"><div class="lg-empty"><p>Couldn't load the register. Check your connection and try again.</p><button type="button" class="btn btn-ghost" data-act="retry">Try again</button></div></section>`, "Offline");
  }

  /* =====================================================================
     Router
     ===================================================================== */
  function route() {
    const [path, qs] = (location.hash.slice(1) || "/market").split("?");
    const p = path.split("/").filter(Boolean), params = new URLSearchParams(qs || "");
    const top = p[0] || "market";
    const navKey = top === "item" ? "market" : top === "thread" || top === "new-thread" ? "board" : top === "signin" || top === "welcome" ? "account" : top;
    if (top !== "manage") mgSeq++; // drop any Manage page still loading
    $$("[data-nav]").forEach((a) => a.toggleAttribute("aria-current", a.dataset.nav === navKey));
    if (!ready) return bootError ? errorView() : loadingView();
    if (top === "market") marketView();
    else if (top === "item") itemView(p[1]);
    else if (top === "board") boardView();
    else if (top === "thread") threadView(p[1]);
    else if (top === "messages") messagesView(p[1]);
    else if (top === "post") postView(params);
    else if (top === "new-thread") newThreadView(params);
    else if (top === "safety") safetyView();
    else if (top === "signin") signinView(params);
    else if (top === "welcome") welcomeView(params);
    else if (top === "account") accountView();
    else if (top === "manage") manageView(p[1] || "reports", params);
    else notFound("That page isn't here.");
    const fresh = sessionStorage.getItem("om-stamp");
    if (fresh && top === "item" && p[1] === fresh) { sessionStorage.removeItem("om-stamp"); $(".stamp-big")?.classList.add("press"); toast("Your entry is in the register."); }
    // Live: pick up other people's new posts when coming back to a list after a while.
    if (LIVE && (top === "market" || top === "board") && Date.now() - loadedAt > 60e3) {
      loadPublic().then(() => { if ((location.hash.split("/")[1] || "market") === top) { const y = scrollY; route(); scrollTo(0, y); } }).catch(() => {});
    }
  }
  let lastTop = null;
  window.addEventListener("hashchange", () => {
    const top = location.hash.split("/")[1];
    route();
    if (top !== lastTop || top === "item" || top === "thread") { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
    lastTop = top;
  });

  /* ---------- Report dialog ---------- */
  const dlg = $("#reportDlg"); let reportTarget = null;
  function openReport(type, id) {
    if (!needMe()) return;
    reportTarget = { type, id }; $("#reportForm").reset(); $("#reportErr").textContent = "";
    dlg.showModal ? dlg.showModal() : dlg.setAttribute("open", "");
  }
  $("#reportCancel").addEventListener("click", () => dlg.close());
  $("#reportForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const reason = e.target.reason.value.trim();
    if (reason.length < 3) { $("#reportErr").textContent = "Tell us a little about what's wrong."; return; }
    const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
    try { await db.report(reportTarget.type, reportTarget.id, reason); dlg.close(); toast(LIVE ? "Thanks. Your report was sent." : "Thanks. (Demo: you'll find it on the Manage page.)"); if (mod.admin) { adminDb.whoami().then(renderManage).catch(() => {}); } }
    catch (err) { $("#reportErr").textContent = friendly(err); }
    btn.disabled = false;
  });

  document.addEventListener("click", async (e) => {
    const m = e.target.closest("[data-mg]");
    if (m) { try { await manageAction(m); } catch (err) { m.disabled = false; toast(friendly(err)); } return; }
    const a = e.target.closest("[data-act]"); if (!a) return;
    const act = a.dataset.act;
    try {
      if (act === "sold") { a.disabled = true; await db.markSold(a.dataset.id); route(); $(".stamp-big")?.classList.add("press"); toast("Entry closed. Thanks for keeping the register tidy."); }
      if (act === "delete") {
        if (!confirm("Delete this entry? Its messages will be deleted too. This can't be undone.")) return;
        a.disabled = true; await db.deleteListing(a.dataset.id); location.hash = "#/market"; toast("Entry deleted.");
      }
      if (act === "message") { if (!needMe()) return; a.disabled = true; location.hash = "#/messages/" + (await db.startConvo(a.dataset.id)); }
      if (act === "report") openReport(a.dataset.type, a.dataset.id);
      if (act === "mod-remove") {
        const what = typeLabel[a.dataset.type].toLowerCase();
        if (!confirm(`Remove this ${what} for everyone? This can't be undone. It will be listed in the manager log.`)) return;
        a.disabled = true; await adminDb.remove(a.dataset.type, a.dataset.id, "Removed from the page");
        await adminDb.whoami().catch(() => {}); renderManage(); toast("Removed.");
        if (a.dataset.type === "listing") location.hash = "#/market"; else if (a.dataset.type === "thread") location.hash = "#/board"; else route();
      }
      if (act === "retry-route") route();
      if (act === "signout") { await sb.auth.signOut(); location.hash = "#/market"; toast("Signed out."); }
      if (act === "retry") boot();
      if (act === "reset-demo" && !LIVE) { if (confirm("Reset the demo? Your posts and messages in this browser will be cleared.")) { db.reset(); demoAdmin.whoami(); renderManage(); location.hash = "#/market"; route(); toast("Demo reset."); } }
    } catch (err) { a.disabled = false; toast(friendly(err)); }
  });

  /* =====================================================================
     Start
     ===================================================================== */
  async function boot() {
    bootError = null; ready = false; route();
    try {
      // getSession waits for Supabase to finish reading any ?code= from the
      // sign-in link; only then is it safe to tidy the address bar.
      const { data: { session } } = await sb.auth.getSession();
      cleanAuthUrl();
      await loadPublic();
      if (session) await setSignedIn(session.user); else renderAccount();
      ready = true;
    } catch (err) { bootError = err; console.error(err); }
    route();
    if (ready && authUser && !me && !/^#\/(welcome|signin)/.test(here())) location.hash = "#/welcome?next=" + encodeURIComponent(here());
  }

  if (LIVE) {
    $("#demoNote").hidden = true;
    renderAccount();
    sb.auth.onAuthStateChange((event, session) => {
      // Don't call Supabase inside this callback directly (it can deadlock); hop out first.
      setTimeout(async () => {
        try {
          // While starting up, boot() handles the session itself (including a
          // sign-in link that just landed), so only react once the page is ready.
          if (!ready) return;
          if (event === "SIGNED_IN" && session && (!authUser || authUser.id !== session.user.id)) {
            await setSignedIn(session.user);
            const next = localStorage.getItem("om-next"); localStorage.removeItem("om-next");
            if (!me) location.hash = "#/welcome?next=" + encodeURIComponent(next || "#/market");
            else if (next) location.hash = next;
            else route();
            toast(me ? `Signed in as ${me.name}.` : "Signed in.");
          } else if (event === "SIGNED_OUT") { setSignedOut(); if (ready) route(); }
        } catch (err) { toast(friendly(err)); }
      }, 0);
    });
    boot();
  } else {
    try { st = JSON.parse(localStorage.getItem(KEY)) || seedState(); } catch { st = seedState(); }
    if (!st.seq) st = seedState();
    // Saved before the Manage page existed: add its sample data, and ids for replies.
    if (!st.reports) Object.assign(st, seedModeration(Date.now()));
    st.threads.forEach((t) => t.replies.forEach((x, j) => { if (!x.id) x.id = t.id + "-r" + j; }));
    S.users.forEach((u) => users.set(u.id, u));
    me = S.me;
    demoAdmin.whoami(); renderManage();
    $("#demoNote").hidden = false;
    renderUnread();
    route();
  }
})();
