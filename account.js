/* =====================================================================
   Meivi games: the player's account.
   Sign-in is the player's account of the shop meivi.bg (config.js, "account"): the phone goes to the shop's
   sign-in page for the games and comes back with a short proof, the games' server checks it and gives this
   phone a long session.
   The server keeps what the player owns: credits, opened games, "all games" passes.

   Game keys: "s:<id>" a game for one phone (1 credit), "m:<id>" a multiplayer game (2 credits).
   While config.locks is false every game is open for everyone and the account is only shown.
   No text of any language is in this file: words come from T.account.
   ===================================================================== */
(function () {
  const CFG = MEIVI.config, A = CFG.account, T = MEIVI.ui, X = T.account;
  if (!A || !A.login || !A.server || !X || typeof location === "undefined") return;
  const HERE = location.origin + "/";
  /* The shop's sign-in page. A local copy of the app may be pointed at a local copy of the shop:
     ?vhod=http://localhost:<port>/igri-vhod/ */
  const LOGIN = (() => {
    let v = null;
    try { v = new URLSearchParams(location.search).get("vhod"); if (v) sessionStorage.setItem("meivi.vhod", v); else v = sessionStorage.getItem("meivi.vhod"); } catch (e) {}
    return v && location.hostname === "localhost" && /^http:\/\/localhost:\d+\//.test(v) ? v : A.login;
  })();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const box = (store, key, v) => { try { if (v === undefined) return store.getItem(key); if (v === null) store.removeItem(key); else store.setItem(key, v); } catch (e) {} return null; };
  const keep = v => box(localStorage, "meivi.account", v === null ? null : JSON.stringify(v));
  const st = { token: null, account: null, sheet: false, busy: false, error: "", sure: "" };
  try { const s = JSON.parse(box(localStorage, "meivi.account") || "null"); if (s && s.token) Object.assign(st, { token: s.token, account: s.account || null }); } catch (e) {}
  const save = () => keep(st.token ? { token: st.token, account: st.account } : null);
  const redraw = () => { if (MEIVI.app && MEIVI.app.redraw) MEIVI.app.redraw(); };

  /* Trying the locks before they are switched on for everyone: add ?locks=1 to the address once. */
  try { if (new URLSearchParams(location.search).has("locks")) box(sessionStorage, "meivi.locks", "1"); } catch (e) {}
  const locksOn = () => !!CFG.locks || box(sessionStorage, "meivi.locks") === "1";
  const cost = key => key[0] === "m" ? 2 : 1;
  const owns = key => !!st.account && (st.account.passes.includes(key[0]) || st.account.games.includes(key));
  const locked = key => locksOn() && !owns(key);

  async function api(path, method, body) {
    const r = await fetch(A.server + "/" + path, { method: method || "GET", headers: Object.assign({ "Content-Type": "application/json" }, st.token ? { Authorization: "Bearer " + st.token } : {}), body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 && d.error === "signed_out") { Object.assign(st, { token: null, account: null }); save(); }
    if (!r.ok) throw new Error(d.error || "server");
    return d;
  }
  const b64url = bytes => btoa(String.fromCharCode.apply(null, new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const random = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

  /* Off to the sign-in page. "back" says where to return the player afterwards. */
  async function signIn(back) {
    const verifier = random(48), state = random(16);
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    box(sessionStorage, "meivi.signin", JSON.stringify({ verifier, state, back: back || null }));
    location.assign(LOGIN + "?" + new URLSearchParams({ challenge, state, return: HERE }));
  }
  /* Back from the shop with its proof (in the part of the address after #): the games' server checks it. */
  async function finish(code, state) {
    const p = JSON.parse(box(sessionStorage, "meivi.signin") || "null");
    box(sessionStorage, "meivi.signin", null);
    if (!p || p.state !== state) throw new Error("state");
    const s = await api("session", "POST", { code, verifier: p.verifier });
    Object.assign(st, { token: s.token, account: s.account }); save();
    return p.back;
  }
  async function refresh() { if (!st.token) return; try { st.account = (await api("me")).account; save(); } catch (e) {} redraw(); }
  /* Out of the games on this phone. The shop keeps its own sign-in: another person picks their account on the
     shop's page ("Смени профила") the next time somebody signs in here. */
  async function signOut() {
    try { await api("signout", "POST", {}); } catch (e) {}
    Object.assign(st, { token: null, account: null, sheet: false }); save();
    redraw();
  }
  async function unlock(key) {
    st.busy = true; st.error = ""; redraw();
    try { const d = await api("unlock", "POST", { game: key }); st.account = d.account; save();
      /* "no_credits" only when the credits are short; any other refusal (an unknown game) is a plain failure */
      if (d.result !== "ok" && d.result !== "owned") st.error = d.result === "no_credits" ? X.noCredits : X.failed; }
    catch (e) { st.error = X.failed; }
    st.busy = false; st.sure = ""; redraw();
  }

  /* ---------- buying credits ----------
     The player picks here how many credits they want and sees what they cost; the payment itself is on a page of
     the shop (config.js: account.pay), so that every sale is an order of the shop. This phone goes there with the
     number, its session (the shop asks the games' server whose it is) and the address to come back to, and returns
     as …/?kupeno=<credits>. The credits arrive on the server a moment after the payment, so the app asks for them
     a few times. While account.pay is empty nothing is sold: in place of the "buy" button stands "coming soon".
     The prices (account.price) are the shop's own rule, repeated here only to show them: the shop charges by its own. */
  const P = A.price || null;
  /* A local copy of the app may be pointed at a local copy of the shop: ?plashtane=http://localhost:<port>/igri/plashtane/ */
  const PAY = (() => {
    let v = null;
    try { v = new URLSearchParams(location.search).get("plashtane"); if (v) sessionStorage.setItem("meivi.plashtane", v); else v = sessionStorage.getItem("meivi.plashtane"); } catch (e) {}
    return v && location.hostname === "localhost" && /^http:\/\/localhost:\d+\//.test(v) ? v : A.pay || "";
  })();
  const canBuy = () => !!(PAY && P && P.first > 0);
  const priceOf = n => { let sum = 0; for (let k = 0; k < n; k++) sum += Math.max(P.floor, P.first * Math.pow(P.factor, k)); return Math.round(sum); };
  /* the most credits one purchase may hold: what all the games cost together */
  const maxBuy = () => Math.max(1, (MEIVI.app && MEIVI.app.gameKeys ? MEIVI.app.gameKeys() : []).reduce((sum, k) => sum + cost(k), 0));
  const buy = (label, n) => canBuy() ? `<button class="btn" data-act="a-buy" data-n="${Math.max(1, n || 1)}">${esc(label)}</button>` : "";
  const soon = () => canBuy() ? "" : `<p class="note soon">${esc(X.buySoon)}</p>`;
  function buySheet() {
    const b = st.buy, B = X.buy, max = maxBuy(), n = Math.min(b.n, max), total = priceOf(n), saved = n * P.first - total;
    const quick = [1, 5, 10, 20, max].filter((q, i, all) => q <= max && all.indexOf(q) === i);
    return `<div class="sheet rsheet" data-act="a-buyclose"><div role="dialog" aria-label="${esc(B.title)}">
      <h1 class="rsheet-h">${esc(B.title)}</h1>
      <p class="note">${esc(B.lead)}</p>
      <div class="bstep"><button data-act="a-buystep" data-v="-1" aria-label="${esc(B.less)}" ${n <= 1 ? "disabled" : ""}>−</button><b aria-live="polite">${n}</b><button data-act="a-buystep" data-v="1" aria-label="${esc(B.more)}" ${n >= max ? "disabled" : ""}>+</button></div>
      <div class="bquick" role="group" aria-label="${esc(B.quick)}">${quick.map(q => `<button data-act="a-buyset" data-v="${q}" aria-pressed="${q === n}">${esc(q === max ? B.all(q) : q)}</button>`).join("")}</div>
      <section class="bsum">
        <p><span>${esc(B.each)}</span><b>${esc(X.money(Math.round(total / n)))}</b></p>
        <p class="btotal"><span>${esc(B.total(n))}</span><b>${esc(X.money(total))}</b></p>
        <p class="bsave">${esc(saved > 0 ? B.save(X.money(saved)) : B.hint)}</p>
      </section>
      <button class="btn" data-act="a-buypay" ${b.busy ? "disabled" : ""}>${esc(b.busy ? B.going : B.pay(X.money(total)))}</button>
      <p class="note bwhere">${esc(B.where)}</p>
      <button class="btn ghost" data-act="a-buyclose">${esc(X.close)}</button>
    </div></div>`;
  }
  /* Off to the shop's payment page. What the player had is remembered, to see the new credits arrive afterwards. */
  function pay() {
    const b = st.buy; if (!b || b.busy || !st.token) return;
    const f = document.createElement("form");
    f.method = "post"; f.action = PAY; f.hidden = true;
    [["broy", Math.min(b.n, maxBuy())], ["token", st.token], ["nazad", HERE]].forEach(([k, v]) => { const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; f.appendChild(i); });
    box(sessionStorage, "meivi.buy", JSON.stringify({ n: b.n, had: st.account ? st.account.credits : 0 }));
    b.busy = true;
    document.body.appendChild(f); f.submit();
  }
  /* Back from the payment page: the credits are asked for until they show up (the shop tells the server right after
     the payment, which takes a moment), for half a minute at most. */
  function arrive(n) {
    let p = null; try { p = JSON.parse(box(sessionStorage, "meivi.buy") || "null"); } catch (e) {}
    box(sessionStorage, "meivi.buy", null);
    if (!p || !st.token) return;   /* nobody left this phone to pay: the address was typed or shared */
    st.paid = { n, state: "wait" }; st.buy = null;
    let tries = 0;
    const ask = async () => {
      tries++;
      try { st.account = (await api("me")).account; save(); } catch (e) {}
      if (!st.paid) return;
      if (st.account && st.account.credits > p.had) st.paid.state = "done";
      else if (tries >= 15) st.paid.state = "late";
      else setTimeout(ask, 2000);
      repaint();
    };
    ask();
  }
  function paidSheet() {
    const p = st.paid, B = X.buy, done = p.state === "done";
    return `<div class="sheet rsheet" data-act="a-paidclose"><div role="dialog" aria-label="${esc(B.title)}">
      <div class="bpaid"><span class="coin big${p.state === "wait" ? " spin" : ""}" aria-hidden="true"></span>
        <h1 class="rsheet-h">${esc(done ? B.added(p.n) : p.state === "late" ? B.lateTitle : B.waitTitle)}</h1>
        <p class="note">${esc(done ? X.youHave(st.account.credits) : p.state === "late" ? B.late : B.wait)}</p></div>
      ${p.state === "wait" ? "" : `<button class="btn" data-act="a-paidclose">${esc(done ? B.great : X.close)}</button>`}
    </div></div>`;
  }

  /* ---------- what is drawn ---------- */
  /* The small button on the first screen. */
  function button() {
    return st.account ? `<button class="wallet" data-act="a-open" aria-label="${esc(X.title + ": " + X.credits(st.account.credits))}"><span class="coin" aria-hidden="true"></span><b>${esc(st.account.credits)}</b><i class="wsep" aria-hidden="true"></i><small>${esc(X.profile)}</small></button>`
                      : `<button class="btn ghost small acc" data-act="a-in">${esc(st.busy ? X.signingIn : X.signIn)}</button>`;
  }
  /* In place of "start": what a player must do to open a locked game. */
  function gate(key, back) {
    const c = cost(key), a = st.account;
    const head = `<p class="flash">🔒 ${esc(X.locked)}</p>${st.error ? `<p class="flash">${esc(st.error)}</p>` : ""}`;
    if (!a) return `<section class="stack gate">${head}<p class="note">${esc(X.signInToUnlock)}</p>
      <button class="btn" data-act="a-in" data-back="${esc(back || "")}">${esc(X.signIn)}</button></section>`;
    if (a.credits >= c) return `<section class="stack gate">${head}
      <button class="btn" data-act="a-unlock" data-g="${esc(key)}" ${st.busy ? "disabled" : ""}>${esc(st.sure === key ? X.sure : X.unlockWith(c))}</button>
      <p class="note">${esc(X.youHave(a.credits))}</p></section>`;
    return `<section class="stack gate">${head}<p class="note">${esc(X.needMore(c, a.credits))}</p>
      ${buy(X.buyCredits, c - a.credits)}${soon()}</section>`;
  }
  /* The account window. */
  function overlay() {
    if (st.paid) return paidSheet();
    if (st.buy && st.account && canBuy()) return buySheet();
    if (!st.sheet || !st.account) return "";
    const a = st.account, C = X.cashback, k = a.cashback;
    const initial = (a.email || "?").trim()[0] || "?";
    /* Credits for shopping: how far the player is towards the next one. */
    let shopping = "";
    if (C && k && k.step > 0) {
      const into = k.spent % k.step, pct = Math.round(into / k.step * 100);
      shopping = `<section class="cbk">
        <p class="cbk-h"><span aria-hidden="true">🛍️</span><b>${esc(C.title)}</b>${A.shop && C.shop ? `<a class="cbk-shop" href="${esc(A.shop)}" target="_blank" rel="noopener">${esc(C.shop)} <span aria-hidden="true">›</span></a>` : ""}</p>
        <p class="note">${esc(C.how(X.money(k.step)))}</p>
        <div class="cbk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${k.step}" aria-valuenow="${into}" aria-label="${esc(C.title)}"><i style="width:${pct}%"></i></div>
        <p class="cbk-row"><span>${esc(C.of(X.money(into), X.money(k.step)))}</span><b>${esc(C.left(X.money(k.step - into)))}</b></p>
        ${k.earned ? `<p class="cbk-got">${esc(C.earned(k.earned))}</p>` : ""}
      </section>`;
    }
    /* All games the player can open, the "all games" passes included, counted over the games on this site. */
    const keys = MEIVI.app && MEIVI.app.gameKeys ? MEIVI.app.gameKeys() : null;
    const open = keys ? keys.filter(owns).length : a.games.length;
    const owned = open ? [X.opened(open)] : [];
    return `<div class="sheet rsheet" data-act="a-close"><div role="dialog" aria-label="${esc(X.title)}">
      <div class="who-row"><span class="avatar" aria-hidden="true">${esc(initial.toUpperCase())}</span><span><b>${esc(X.title)}</b><small>${esc(a.email)}</small></span></div>
      <section class="wcard">
        <span class="wlabel">${esc(X.walletLabel)}</span>
        <div class="wnum"><span class="coin big" aria-hidden="true"></span><b>${esc(a.credits)}</b><span>${esc(X.creditsWord(a.credits))}</span></div>
        <p>${esc(X.how)}</p>
      </section>
      ${owned.length ? `<div class="owned">${owned.map(t => `<span>✓ ${esc(t)}</span>`).join("")}</div>` : ""}
      ${shopping}
      ${buy(X.buyCredits)}${soon()}
      <div class="row"><button class="btn ghost" data-act="a-out">${esc(X.signOut)}</button><button class="btn ghost" data-act="a-close">${esc(X.close)}</button></div>
    </div></div>`;
  }
  function click(act, b, target) {
    if (act === "a-in") { st.busy = true; signIn(b.dataset.back || "").catch(() => { st.busy = false; st.error = X.failed; redraw(); }); return true; }
    if (act === "a-open") { st.sheet = true; refresh(); return true; }
    if (act === "a-close") { if (b.classList.contains("sheet") && target !== b) return false; st.sheet = false; return true; }
    if (act === "a-out") { signOut(); return true; }
    if (act === "a-buy") { st.buy = { n: Math.min(maxBuy(), Math.max(1, +b.dataset.n || 1)), busy: false }; st.sheet = false; return true; }
    if (act === "a-buyclose") { if ((b.classList.contains("sheet") && target !== b) || (st.buy && st.buy.busy)) return false; st.buy = null; return true; }
    if (act === "a-buystep" && st.buy) { st.buy.n = Math.min(maxBuy(), Math.max(1, st.buy.n + (+b.dataset.v || 0))); return true; }
    if (act === "a-buyset" && st.buy) { st.buy.n = Math.min(maxBuy(), Math.max(1, +b.dataset.v || 1)); return true; }
    if (act === "a-buypay") { pay(); return true; }
    if (act === "a-paidclose") { if ((b.classList.contains("sheet") && target !== b) || (st.paid && st.paid.state === "wait")) return false; st.paid = null; return true; }
    if (act === "a-star" || act.startsWith("a-op")) return ratingClick(act, b, target);
    if (act === "a-unlock") { const key = b.dataset.g; if (st.sure !== key) { st.sure = key; return true; } unlock(key); return true; }
    return false;
  }
  /* Opening the app: coming back from the shop's sign-in page, or simply asking the server what is new. */
  function boot() {
    let h; try { h = new URLSearchParams(location.hash.slice(1)); } catch (e) { return; }
    /* back from the shop's payment page */
    try { const n = parseInt(new URLSearchParams(location.search).get("kupeno"), 10); if (n > 0) { history.replaceState(null, "", HERE); arrive(n); } } catch (e) {}
    const done = back => { st.busy = false; if (back && MEIVI.app.open) MEIVI.app.open(back); else redraw(); };
    const fail = () => { st.busy = false; st.error = X.failed; redraw(); };
    if (h.get("code") && h.get("state") && box(sessionStorage, "meivi.signin")) {
      st.busy = true;
      finish(h.get("code"), h.get("state")).then(done).catch(fail);
      try { history.replaceState(null, "", HERE); } catch (e) {}
    } else {
      if (h.get("code")) { try { history.replaceState(null, "", HERE); } catch (e) {} }
      refresh();
    }
    loadScores();
  }
  /* ---------- how players rate the games ----------
     Above the name of a game: the average of the stars players gave it and, in small brackets, how many gave them.
     The server sends only the games with enough ratings (5), so a game with fewer shows nothing.
     Kept on the phone too, so the list shows it at once the next time. */
  st.scores = {};
  try { st.scores = JSON.parse(box(localStorage, "meivi.scores") || "{}") || {}; } catch (e) {}
  function loadScores() {
    api("scores").then(d => { st.scores = d.scores || {}; box(localStorage, "meivi.scores", JSON.stringify(st.scores)); if (MEIVI.app && MEIVI.app.repaint) MEIVI.app.repaint(); }).catch(() => {});
  }
  function score(game) {
    const s = st.scores[game], Y = X.rating;
    if (!s || !s.n) return "";
    return `<span class="gscore" role="img" aria-label="${esc(Y.scoreLabel(Y.avg(s.avg), s.n))}"><span aria-hidden="true">★</span> ${esc(Y.avg(s.avg))} <i>(${Number(s.n)})</i></span>`;
  }
  /* ---------- ratings: stars on every card and an opinion of the game ----------
     Every player sees five stars on every card and, after a game, five stars and one question about the game.
     A card is known by a short fingerprint of its text, so it is found again in any later game.
     Stars are kept on the phone at once and sent to the server when the player is signed in. */
  const stars = {}, texts = {}, touched = {}, opinions = {}, loaded = {};
  try { Object.assign(stars, JSON.parse(box(localStorage, "meivi.stars") || "{}")); } catch (e) {}
  const keepStars = () => box(localStorage, "meivi.stars", JSON.stringify(stars));
  const R = () => X.rating;
  const cardKey = text => { let x = 0x811c9dc5; for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; } return x.toString(36); };
  const repaint = () => { if (MEIVI.app && MEIVI.app.repaint) MEIVI.app.repaint(); };
  async function loadRatings(game) {
    if (!st.token || loaded[game]) return;
    const asked = Date.now();
    loaded[game] = "busy";
    try {
      const d = await api("ratings?game=" + encodeURIComponent(game)), got = d.cards || {};
      /* A star tapped after this question left is newer than what the server just said. */
      Object.keys(touched).forEach(k => { const [g, c] = k.split("|"); if (g === game && touched[k].at >= asked) { if (touched[k].v) got[c] = touched[k].v; else delete got[c]; } });
      stars[game] = got; keepStars();
      if (d.game && !opinions[game]) opinions[game] = d.game;
      loaded[game] = "yes";
      repaint();
    } catch (e) { loaded[game] = ""; }
  }
  /* Five small stars in the top corner of a card. Tapping the chosen star again takes the rating away. */
  function cardStars(game, text) {
    if (!text) return "";
    const key = cardKey(String(text)), now = (stars[game] || {})[key] || 0;
    texts[game + "|" + key] = String(text);
    return `<div class="cstars" role="group" aria-label="${esc(R().card)}">${[1, 2, 3, 4, 5].map(n =>
      `<button data-act="a-star" data-g="${esc(game)}" data-c="${key}" data-v="${n}" aria-pressed="${now >= n}" aria-label="${n}">★</button>`).join("")}</div>`;
  }
  function setStars(game, key, v) {
    const was = (stars[game] || {})[key] || 0, next = was === v ? 0 : v;
    stars[game] = stars[game] || {};
    if (next) stars[game][key] = next; else delete stars[game][key];
    keepStars();
    if (!st.token) return;
    const id = game + "|" + key; touched[id] = { v: next, at: Date.now() };
    api("rate", "POST", { game, card: key, text: texts[id] || "", stars: next || null }).catch(() => { delete touched[id]; });
  }
  /* The opinion of a whole game, on its last screen: stars and one question. */
  const openOpinion = game => {
    const o = opinions[game] || {};
    st.op = { game, stars: o.stars || 0, text: o.opinion || "", busy: false, err: "" };
  };
  /* What is being typed is kept, so that a redraw of the page does not lose it. */
  if (typeof document !== "undefined") document.addEventListener("input", e => {
    const t = e.target;
    if (t.id === "opText" && st.op) st.op.text = t.value;
  });
  /* On the last screen: a button, and the small window it opens. */
  function gameRating(game) {
    if (!loaded[game]) loadRatings(game);
    const o = opinions[game], Y = R();
    return `<button class="btn ghost" data-act="a-opopen" data-g="${esc(game)}">${esc(o && (o.stars || o.opinion) ? Y.rated : Y.game)}</button>`;
  }
  function ratingSheet() {
    const o = st.op, Y = R();
    if (!o) return "";
    return `<div class="sheet rsheet" data-act="a-opclose"><div role="dialog" aria-label="${esc(Y.title)}">
      <h1 class="rsheet-h">${esc(Y.title)}</h1>
      <div class="stars">${[1, 2, 3, 4, 5].map(n => `<button data-act="a-opstar" data-v="${n}" aria-pressed="${o.stars >= n}" aria-label="${n}">★</button>`).join("")}</div>
      <label class="rform"><b>${esc(Y.question)}</b><textarea id="opText" rows="4" maxlength="1500">${esc(o.text)}</textarea></label>
      ${o.err ? `<p class="flash">${esc(o.err)}</p>` : ""}
      <div class="row"><button class="btn ghost" data-act="a-opclose">${esc(X.close)}</button><button class="btn" data-act="a-opsend" ${o.busy ? "disabled" : ""}>${esc(o.busy ? Y.sending : Y.send)}</button></div>
    </div></div>`;
  }
  function ratingClick(act, b, target) {
    if (act === "a-star") { setStars(b.dataset.g, b.dataset.c, +b.dataset.v); return true; }
    if (act === "a-opopen") { openOpinion(b.dataset.g); return true; }
    const o = st.op;
    if (!o) return false;
    if (act === "a-opclose") { if ((b.classList.contains("sheet") && target !== b) || o.busy) return false; st.op = null; return true; }
    if (act === "a-opstar") { const v = +b.dataset.v; o.stars = o.stars === v ? 0 : v; o.err = ""; return true; }
    if (act === "a-opsend") {
      const el = document.getElementById("opText"); if (el) o.text = el.value;
      if (!o.stars && !o.text.trim()) { o.err = R().empty; return true; }
      const kept = { stars: o.stars, opinion: o.text };
      if (!st.token) { opinions[o.game] = kept; st.op = null; return true; }
      o.busy = true; o.err = "";
      api("opinion", "POST", { game: o.game, stars: o.stars || null, opinion: o.text }).then(() => { opinions[o.game] = kept; st.op = null; })
        .catch(() => { o.busy = false; o.err = X.failed; }).then(repaint);
      return true;
    }
    return false;
  }

  /* The phone's "back" from the payment page brings the app back as it was left: the button works again. */
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pageshow", e => { if (e.persisted && st.buy && st.buy.busy) { st.buy.busy = false; redraw(); } });

  window.MACC = { button, gate, overlay, click, boot, locked, owns, state: st, loadRatings, cardStars, gameRating, ratingSheet, score };
})();
