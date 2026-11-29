/* =====================================================================
   Meivi games: the app.
   No text of any language lives in this file. It reads:
     config.js                    which site this is: language, shop address, list of games
     catalog.js                   what every game is (how it is played, players, colour), without text
     lang/<lang>/ui.js            every word of the app itself, as T
     lang/<lang>/games/<id>.js    the text of one game
   A new game = one line in catalog.js and one text file per language, with no change here.

   Three ways to play: cards (passed around), quiz (four answers), match (two people).
   Cards: [kind, text, level]; kind is "A" confession | "V" who of us | "Q" question | "D" task | "G" guess.
          In a text {o} is another player, {h} the first player (the hero), "text||answer" hides an answer.
   Quiz:  [question, [right, wrong, wrong, wrong]] (shown shuffled).
   Match: text (a choice between the two names), [question, [a, b]],
          or [about myself, about the other with {n}, [options]].
          A game's "extra" list (e.g. "И двете", "Нито едното") is added under every [question, [a, b]].
   A cards game's "last" (the text of one of its cards) makes that card the last one of every game.
   ===================================================================== */
const CFG = MEIVI.config, T = MEIVI.ui;
const SHELVES = MEIVI.catalog.categories;
const GAMES = MEIVI.catalog.games
  .filter(m => MEIVI.texts[m.id] && (!CFG.games || CFG.games.includes(m.id)))
  .map(m => {
    const t = MEIVI.texts[m.id];
    const g = Object.assign({}, t, {
      id: m.id, grp: m.cat, c: m.color, eng: m.eng, n: m.players, ico: m.icon,
      adult: m.adult, levels: m.levels, modes: m.modes, drinkOpt: m.drink, ordered: m.ordered,
      cat: t.label, aw: t.awards, rounds: m.rounds || [15, 30, 50],
      /* files with heavy data (the questions of the quiz), loaded when the game is opened: see needData() */
      data: m.data || null
    });
    /* A quiz with topics: every question also carries the number of its topic. The questions may come later,
       with their data file, so the list is made when it is asked for and made again when there are more of them. */
    let qs = null, had = -1;
    Object.defineProperty(g, "qs", { enumerable: true, get() {
      if (!t.topics) return t.questions;
      const n = t.topics.reduce((a, tp) => a + tp.questions.length, 0);
      if (n !== had) { had = n; qs = t.topics.flatMap((tp, i) => tp.questions.map(([q, o]) => [q, o, i])); }
      return qs;
    } });
    return g;
  });

/* Games for several phones are only announced for now; a site without them starts straight at the list. */
const MULTI = MEIVI.multi && MEIVI.catalog.multi ? MEIVI.catalog.multi : null;
const multiCount = () => MULTI.length;
/* "How many are you?": a game fits when the number is between its fewest and its most players.
   6 stands for "six or more". A game that is not built yet has no "max" and fits from its fewest up. */
const multiFits = (g, n) => !n || (n >= 6 ? g.min <= 6 && (g.max == null || g.max >= 6) : g.min <= n && (g.max == null || g.max >= n));
const multiReady = g => !!(MEIVI.mready && MEIVI.mready(g.id));

const KIND_CLASS = {A:"c-gold",V:"c-mint",Q:"c-hot",D:"c-lilac"};
const KIND_COLOR = {A:"gold",V:"mint",Q:"hot",D:"lilac",G:"gold"};
function poolOf(g){
  return g.cards.filter(([k,t,l]) => (!g.levels || (l >= Math.max(1,S.level-1) && l <= S.level)) && (!g.modes || S.kinds[k]));
}

/* The questions of a quiz that may be drawn: with topics, only those of the topics that are switched on. */
function quizPool(g){
  return g.topics ? g.qs.filter(q => !S.topicsOff[g.topics[q[2]].id]) : g.qs.slice();
}

/* ---------- State ---------- */
let S = {screen: MULTI ? "start" : "home", g:null, rounds:15, level:2, kinds:{A:true,V:true,Q:true,D:true}, drink:true, players:[], deck:[], i:0, stats:[], sel:[], flash:"",
         sheet:false, copied:false, picked:null, m:null, mn:0, msoon:false, run:0, story:{}, shelfOpen:{}, topicsOff:{}, rules:null};
try{ S.mn = +(localStorage.getItem("meivi.multi.n") || 0) || 0; }catch(e){}

const app = document.getElementById("app");
const h = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const bold = s => `<b>${h(s)}</b>`;
const rand = n => Math.floor(Math.random()*n);
const shuffle = a => { for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];} return a; };
const game = () => GAMES.find(g => g.id === S.g);
/* Five small stars in the top corner of a card, for every player to rate it (account.js). */
/* How players rate a game: "★ 4,8 (23)" above its name, once enough people have rated it (account.js). */
const score = g => window.MACC && MACC.score ? MACC.score("s:" + g.id) : "";
const rv = text => window.MACC ? MACC.cardStars("s:" + S.g, text) : "";
const playersLabel = g => T.players(g.n[0], g.n[1]);
/* The longest word of a text, in letters: a title or a name with a very long word is written smaller. */
const longest = s => Math.max(0, ...String(s).split(/\s+/).map(w => w.length));
/* A short question is written larger on its card. */
/* A long label on a card (see the styles: it must leave room for the stars). */
const tagCls = s => String(s).length >= 14 ? "tag long" : "tag";
const qSize = s => { const n = String(s).length, w = longest(s); return n <= 42 && w <= 11 ? " xl" : n <= 80 && w <= 13 ? " lg" : ""; };
/* The mood of a shelf while one of its games is played: the page behind the card (styles "mood-<shelf>"),
   whether it is dark, and the colour of the phone's own bar above the page. */
const MOODS = {sea:{bar:"#FFE7D3"}, couples:{bar:"#FBE2E0"}, friends:{bar:"#FFF1D2"}, adult:{bar:"#1B070C", dark:true}, quiz:{bar:"#0E2B52", dark:true}};
function setMood(){
  if(!document.body) return;
  /* a game in a room says its own mood (rooms.js) */
  const g = game(), room = S.screen === "room" && window.MROOM && MROOM.mood ? MROOM.mood() : null;
  const grp = room ? room.grp : g && (S.screen === "play" || S.screen === "end") ? g.grp : "", on = MOODS[grp];
  const cls = on ? `mood-${grp}${on.dark ? " dark" : ""}${(room ? room.play : S.screen === "play") ? " play" : ""}` : "";
  if(document.body.className !== cls) document.body.className = cls;
  const meta = document.querySelector?.('meta[name="theme-color"]');
  if(meta) meta.setAttribute("content", on ? on.bar : "#FBF1F0");
}

function loadNames(){
  try{
    const v = JSON.parse(localStorage.getItem("meivi.games.players")||"null");
    if(Array.isArray(v) && v.length) S.players = v.slice(0,12).map(String).filter(x => !T.autoName.test(x));
  }catch(e){}
}
function saveNames(){ try{ localStorage.setItem("meivi.games.players", JSON.stringify(S.players)); }catch(e){} }

/* ---------- Building the deck ---------- */
function begin(){
  const g = game(), n = S.players.length;
  S.run++; S.i = 0; S.sel = []; S.flash = ""; S.sheet = false; S.copied = false; S.picked = null; S.answered = 0; S.hist = [];
  S.stats = S.players.map(() => ({a:0,b:0,pass:0}));
  if(g.eng === "cards"){
    let deck = poolOf(g).map(([k,t,l]) => ({k,t,l}));
    /* a game's "last" card (its text) always ends the game, whatever the number of cards */
    const fin = g.last ? deck.find(c => c.t === g.last) : null;
    if(fin) deck = deck.filter(c => c !== fin);
    const R = Math.min(S.rounds - (fin ? 1 : 0), deck.length);
    if(g.ordered) deck = Array.from({length:R}, (_,i) => deck[R > 1 ? Math.round(i*(deck.length-1)/(R-1)) : 0]);
    else deck = shuffle(deck).slice(0, R);
    if(fin) deck.push(fin);
    let turn = g.ordered ? 0 : rand(n);
    deck.forEach(c => {
      if(c.k==="Q" || c.k==="D"){
        c.p = turn % n; turn++;
        let o = rand(n-1); if(o >= c.p) o++;
        c.o = o;
      }
    });
    S.deck = deck;
  }else if(g.eng === "quiz"){
    S.deck = shuffle(quizPool(g)).slice(0, S.rounds).map(([q,opts,tp]) => ({q, tag: g.topics ? g.topics[tp].name : "", opts: shuffle(opts.map((t,i) => ({t, ok:i===0})))}));
  }else{
    S.deck = shuffle(g.qs.slice()).slice(0, S.rounds);
    S.m = {step:0, ans:[null,null], hits:0, guess:[0,0], asked:[0,0]};
  }
  S.screen = "play";
  rememberPlayed(g.id);
  if(window.MACC) MACC.loadRatings("s:" + g.id);
}

/* ---------- First screen: one phone or several ---------- */
function viewStart(){
  return `${window.MACC ? `<div class="top acctop">${MACC.button()}</div>` : ""}
  <header class="stack hero">
    <img class="logo" src="logo-ink.png" alt="Meivi"><span class="brand">${T.brand}</span>
    <h1>${T.startTitle}</h1>
  </header>
  <div class="grid ways">
    <button class="tile big c-hot" data-act="home">
      <span class="ico" aria-hidden="true">📱</span>
      <span class="tx"><b>${T.onePhone}</b><span class="d">${T.onePhoneText}</span><small>${T.gamesCount(GAMES.length)}</small></span>
    </button>
    <button class="tile big c-lilac" data-act="multi">
      <span class="ico two" aria-hidden="true">📱📱</span>
      <span class="tx"><b>${T.manyPhones}</b><span class="d">${T.manyPhonesText}</span><small>${T.multiCount(MULTI.filter(g => MEIVI.mready && MEIVI.mready(g.id)).length, multiCount())}</small></span>
    </button>
  </div>${window.MACC ? MACC.overlay() : ""}`;
}

/* ---------- Games for several phones ---------- */
function viewMulti(){
  const M = MEIVI.multi;
  const locked = g => !!(window.MACC && MACC.locked("m:" + g.id));
  const forWhom = g => g.min === 2 && g.max === 2 ? T.forTwo : T.players(g.min, g.max);
  /* A game that is built: one row like the rows of the one-phone games, with what the game is about, for how many it is
     and its price or "play". It opens the rules of the game. */
  const row = g => { const t = M.games[g.id] || {name: g.id}, tx = MEIVI.mtexts[g.id] || {};
    return `<button class="grow c-${g.color || "hot"}${locked(g) ? " off" : ""}" data-act="r-open" data-g="${g.id}">
      <span class="ico" aria-hidden="true">${g.icon || "🎲"}</span>
      <span class="tx">${window.MACC && MACC.score ? MACC.score("m:" + g.id) : ""}<b>${t.name}${g.adult ? ` <i class="age">18+</i>` : ""}</b><small>${h(tx.about || t.desc || "")}</small>
        <span class="gmeta"><i class="ppl">👥 ${forWhom(g)}</i><span class="go">${locked(g) ? `🔒 ${T.price2}` : T.play}</span></span></span>
      <span class="arr" aria-hidden="true">›</span>
    </button>`; };
  /* A game that is only announced: a narrow grey row. */
  const soonRow = g => { const t = M.games[g.id] || {name: g.id};
    return `<div class="mrow wait c-${g.color || "hot"}"><span class="ico" aria-hidden="true">${g.icon || "🎲"}</span>
      <span class="tx"><b>${t.name}</b>${t.desc || t.hint ? `<small>${t.desc || t.hint}</small>` : ""}</span>
      <span class="end"><i class="pill">${T.soon}</i>${g.adult ? `<i class="age">18+</i>` : ""}</span></div>`; };
  const fit = MULTI.filter(g => multiFits(g, S.mn)), ready = fit.filter(multiReady), soon = fit.filter(g => !multiReady(g));
  /* Top right: the profile button, with "join a room" under it. */
  return `<div class="top"><button class="btn ghost small" data-act="landing"><span aria-hidden="true">←</span> ${T.toStart}</button>
    <div class="tright">${window.MACC ? MACC.button() : ""}${window.MROOM ? `<button class="btn small join" data-act="r-join">${T.rooms.joinRoom}</button>` : ""}</div></div>
  <header class="stack hero">
    <img class="logo" src="logo-ink.png" alt="Meivi"><span class="brand">${T.manyPhones}</span>
    <h1>${T.multiTitle}</h1>
    <p class="note">${T.multiNote}</p>
  </header>
  <section class="stack">
    <h2 class="mid">${T.howMany}</h2>
    <div class="seg" role="group" aria-label="${T.howMany}">${[2, 3, 4, 5, 6].map(n => `<button data-act="mn" data-n="${n}" aria-pressed="${S.mn === n}">${n === 6 ? T.sixPlus : n}</button>`).join("")}</div>
  </section>
  <section class="stack">
    ${ready.length ? `<div class="gcard c-lilac">
      <div class="ghd"><h2>${S.mn ? T.multiFor(S.mn) : T.multiAll}</h2><span class="cnt">${T.gamesCount(ready.length)}</span></div>
      ${ready.map(row).join("")}
    </div>` : `<div class="headrow"><h2>${S.mn ? T.multiFor(S.mn) : T.multiAll}</h2><span class="cnt">${T.gamesCount(0)}</span></div>
    <p class="how">${T.multiNone}</p>`}
    ${soon.length ? `<button class="msoon" data-act="msoon" aria-expanded="${S.msoon}">${T.soonMore(soon.length)} <span aria-hidden="true">${S.msoon ? "▴" : "▾"}</span></button>
    ${S.msoon ? `<div class="mlist">${soon.map(soonRow).join("")}</div>` : ""}` : ""}
  </section>${window.MROOM ? MROOM.overlay() : ""}${window.MACC ? MACC.overlay() : ""}`;
}

/* ---------- Games for one phone ---------- */
/* The games played on this phone, the last one first (for "My games"). */
function playedRecently(){ try{ return JSON.parse(localStorage.getItem("meivi.played") || "[]"); }catch(e){ return []; } }
function rememberPlayed(id){ try{ localStorage.setItem("meivi.played", JSON.stringify([id].concat(playedRecently().filter(x => x !== id)).slice(0, 60))); }catch(e){} }

function viewHome(){
  /* One game = one row in its own colour, with its whole description. A locked game shows its price quietly; an open one has "play" in its colour. */
  const locked = g => !!(window.MACC && MACC.locked("s:" + g.id));
  /* For how many people a game is: "for two", or the fewest and the most players. */
  const forWhom = g => g.n[0] === 2 && g.n[1] === 2 ? T.forTwo : playersLabel(g);
  const row = (g, sub) => `<button class="grow c-${g.c}${locked(g) ? " off" : ""}" data-act="open" data-g="${g.id}">
      <span class="ico" aria-hidden="true">${g.ico || "🎲"}</span>
      <span class="tx">${score(g)}<b>${g.name}${g.adult ? ` <i class="age">18+</i>` : ""}</b><small>${sub || g.desc}</small>
        <span class="gmeta"><i class="ppl">👥 ${forWhom(g)}</i><span class="go">${locked(g) ? `🔒 ${T.price1}` : T.play}</span></span></span>
      <span class="arr" aria-hidden="true">›</span>
    </button>`;
  /* A shelf with no game on this site is not shown at all. */
  const shelves = SHELVES.filter(id => GAMES.some(g => g.grp === id));
  /* "My games": the ones this player has opened, when some are open and some are not. */
  const mine = window.MACC && MACC.state.account ? GAMES.filter(g => !locked(g)) : [];
  /* the games played last come first */
  const last = playedRecently();
  mine.sort((a, b) => (last.includes(a.id) ? last.indexOf(a.id) : 999) - (last.includes(b.id) ? last.indexOf(b.id) : 999));
  const showMine = mine.length > 0 && mine.length < GAMES.length;
  const card = (id, title, gs, color, isMine) => {
    /* A shelf shows all its games. "My games" repeats games of the shelves below,
       so it stays closed (only its title line) until the player opens it. */
    const open = !isMine || !!S.shelfOpen[id];
    if(isMine) return `<section class="gcard mine c-${color}${open ? "" : " shut"}" id="cat-${id}">
      <button class="ghd gtoggle" data-act="shelf-more" data-i="${id}" aria-expanded="${open}"><h2>${title} <span class="cnt">(${gs.length})</span></h2><span class="gsee">${open ? T.hideMine : T.seeMine}</span></button>
      ${open ? gs.map(g => row(g, T.shelves[g.grp])).join("") : ""}
    </section>`;
    /* A shelf with one game is that game alone, as one large panel. */
    if(!isMine && gs.length === 1){ const g = gs[0]; return `<button class="tile big gbig c-${g.c}" id="cat-${id}" data-act="open" data-g="${g.id}">
      <span class="ico" aria-hidden="true">${g.ico || "🎲"}</span>
      <span class="tx">${score(g)}<b>${g.name}${g.adult ? ` <i class="age">18+</i>` : ""}</b><span class="d">${g.desc}</span>
        <small>👥 ${forWhom(g)} · ${locked(g) ? `🔒 ${T.price1}` : T.play}</small></span>
    </button>`; }
    return `<section class="gcard c-${color}" id="cat-${id}">
      <div class="ghd"><h2>${title}</h2><span class="cnt">${T.gamesCount(gs.length)}</span></div>
      ${gs.map(g => row(g, "")).join("")}
    </section>`;
  };
  return `
  ${MULTI || window.MACC ? `<div class="top">${MULTI ? `<button class="btn ghost small" data-act="landing"><span aria-hidden="true">←</span> ${T.toStart}</button>` : "<span></span>"}${window.MACC ? MACC.button() : ""}</div>` : ""}
  <header class="stack hero">
    <img class="logo" src="logo-ink.png" alt="Meivi"><span class="brand">${T.brand}</span>
    <h1>${T.homeTitle}</h1>
    <p class="note">${T.homeNote(GAMES.length, shelves.length)}</p>
  </header>
  <nav class="cats" aria-label="${T.shelvesLabel}">${showMine ? `<button data-act="cat" data-i="mine">${T.myGames}</button>` : ""}${shelves.map(id => `<button data-act="cat" data-i="${id}">${T.shelves[id]}</button>`).join("")}</nav>
  ${showMine ? card("mine", T.myGames, mine, "mint", true) : ""}
  ${shelves.map(id => { const gs = GAMES.filter(g => g.grp === id); return card(id, T.shelves[id], gs, gs[0].c, false); }).join("")}
  ${window.MACC ? MACC.overlay() : ""}`;
}

/* ---------- The rules of a game ----------
   A window that opens when a game is chosen from the list (then "Напред" leads to the game's first screen),
   and again from that screen with the button "Правила". S.rules is the id of the game it shows. */
function viewRules(){
  const g = GAMES.find(x => x.id === S.rules);
  if(!g) return "";
  const first = S.screen !== "setup";
  return `<div class="sheet rsheet" data-act="rules-close"><div role="dialog" aria-label="${T.rulesTitle}">
    <header class="stack c-${g.c} ghead">
      <span class="ico lg" aria-hidden="true">${g.ico || "🎲"}</span>
      ${score(g)}<h1${longest(g.name) >= 15 ? ` class="long"` : ""}>${g.name}</h1>
      <p class="note">${playersLabel(g)}${g.adult ? ` · <i class="age">18+</i>` : ""}</p>
    </header>
    <p class="how">${g.desc}</p>
    <ol class="rrules">${(g.rules || []).map(r => `<li>${h(r)}</li>`).join("")}</ol>
    ${first && window.MACC && MACC.locked("s:" + g.id)
      /* a locked game is unlocked right here, under its rules, as with the games for several phones */
      ? `<div class="stack rfoot">${MACC.gate("s:" + g.id, "s:" + g.id)}<button class="btn ghost" data-act="rules-close">${T.close}</button></div>`
      : `<div class="row rfoot">${first
      ? `<button class="btn ghost" data-act="rules-close">${T.close}</button><button class="btn" data-act="rules-go">${T.rulesGo}</button>`
      : `<button class="btn" data-act="rules-close">${T.rulesOk}</button>`}</div>`}
  </div></div>`;
}

/* The heavy data of a game (catalog.js: "data") is fetched when the game is opened. Until it is here the game
   cannot start; "fail" means the phone could not get it (no connection) and offers to try again. */
const dataState = g => !g || !g.data || MEIVI.loaded(g.data) ? "ok" : S.dataFail === g.id ? "fail" : "wait";
function needData(g){
  if(!g || !g.data || MEIVI.loaded(g.data) || S.dataBusy === g.id) return;
  S.dataBusy = g.id; S.dataFail = null;
  MEIVI.load(g.data, ok => { S.dataBusy = null; S.dataFail = ok ? null : g.id; render(); });
}

/* ---------- Before the game ---------- */
function viewSetup(){
  const g = game(), n = S.players.length;
  if(!g.rounds.includes(S.rounds)) S.rounds = g.rounds[0];
  const data = dataState(g);
  if(data === "wait") needData(g);
  const anyKind = !g.modes || Object.values(S.kinds).some(Boolean);
  const pool = g.eng==="cards" ? poolOf(g).length : g.topics ? quizPool(g).length : 0;
  const anyTopic = !g.topics || pool > 0 || data !== "ok";
  /* A quiz with topics is played with exactly the chosen number of questions, so the chosen topics must hold that many. */
  const enough = !g.topics || pool >= S.rounds || data !== "ok";
  const ok = n >= g.n[0] && n <= g.n[1] && anyKind && anyTopic && enough && data === "ok";
  const extra = `${g.topics ? `<section class="stack"><div class="headrow"><h2>${T.topics}</h2>
      <button class="btn ghost small" data-act="topics-all">${g.topics.some(t => S.topicsOff[t.id]) ? T.topicsAll : T.topicsNone}</button></div>
    <div class="modes topics">${g.topics.map(t => `<button class="mode c-${g.c}" data-act="topic" data-k="${t.id}" aria-pressed="${!S.topicsOff[t.id]}"><b><span aria-hidden="true">${t.icon}</span> ${h(t.name)}</b></button>`).join("")}</div>
    ${anyTopic ? "" : `<p class="flash" style="text-align:left">${T.pickTopic}</p>`}</section>` : ""}
  ${g.modes ? `<section class="stack"><h2>${T.modes}</h2>
    <div class="modes">${["A","V","Q","D"].map(k => `<button class="mode ${KIND_CLASS[k]}" data-act="kind" data-k="${k}" aria-pressed="${S.kinds[k]}"><b>${g.tags[k]}</b><small>${T.modeHints[k]}</small></button>`).join("")}</div>
    ${anyKind ? "" : `<p class="flash" style="text-align:left">${T.pickMode}</p>`}</section>` : ""}
  ${g.levels ? `<section class="stack"><h2>${T.spice}</h2>
    <div class="seg">${T.levels.map((t,i) => `<button data-act="level" data-v="${i+1}" aria-pressed="${S.level===i+1}">${t}</button>`).join("")}</div></section>` : ""}
  ${g.drinkOpt ? `<section class="stack"><h2>${T.penalty}</h2>
    <div class="seg"><button data-act="drink" data-v="1" aria-pressed="${S.drink}">${T.sip}</button><button data-act="drink" data-v="0" aria-pressed="${!S.drink}">${T.pointsOnly}</button></div></section>` : ""}`;
  return `
  <div class="top"><button class="btn ghost small" data-act="home">${T.allGames}</button><img class="logo sm" src="logo-ink.png" alt="Meivi"></div>
  <header class="stack c-${g.c} ghead">
    <span class="ico lg" aria-hidden="true">${g.ico || "🎲"}</span>
    <span class="brand" style="color:var(--m)">${g.cat}</span>
    ${score(g)}<h1${longest(g.name) >= 15 ? ` class="long"` : ""}>${g.name}</h1>
    <p>${g.desc}</p>
  </header>
  <button class="btn ghost small" data-act="rules-show" style="align-self:flex-start">${T.rulesBtn}</button>
  ${g.hero ? `<p class="how">${T.heroHow(g.hero)}</p>` : ""}
  <section class="stack">
    <div class="headrow"><h2>${T.playersTitle(n)}</h2><span class="req">${T.playersNeed(g.n[0], g.n[1])}</span></div>
    <div class="chips">
      ${S.players.map((p,i) => `<span class="chip ${g.hero && i===0 ? "first" : ""}">
        <button class="nm" data-act="front" data-i="${i}" ${g.hero ? "" : "disabled"}>${h(p)}</button>
        <button class="x" data-act="del" data-i="${i}" aria-label="${T.removePlayer(h(p))}">×</button></span>`).join("")}
    </div>
    ${n >= g.n[1] ? "" : `<form class="add" id="addForm">
      <input id="newName" maxlength="18" placeholder="${g.hero && n===0 ? T.heroFirst(g.hero) : T.playerName}" autocomplete="off" aria-label="${T.playerName}">
      <button class="btn small" type="submit">${T.add}</button>
    </form>`}
    <p class="${n >= g.n[0] && n <= g.n[1] ? "note" : "flash"}" style="text-align:left">${T.playersStatus(n, g.n[0], g.n[1])}</p>
  </section>
  ${extra}
  <section class="stack">
    <h2>${g.eng==="cards" ? T.cardsCount : T.questionsCount}</h2>
    <div class="seg times">${g.rounds.map(n => `<button data-act="rounds" data-v="${n}" aria-pressed="${S.rounds===n}"><b>${n}</b><small>${T.time[g.eng][n]}</small></button>`).join("")}</div>
    ${g.eng==="cards" && anyKind && pool < S.rounds ? `<p class="note">${T.poolNote(pool)}</p>` : ""}${anyTopic && !enough ? `<p class="flash" style="text-align:left">${T.needTopics(S.rounds, Math.ceil(S.rounds / Math.min(...g.topics.map(t => t.questions.length))))}</p>` : ""}
  </section>
  ${data === "fail" ? `<p class="flash" style="text-align:left">${T.loadFailed}</p>` : ""}
  ${window.MACC && MACC.locked("s:" + g.id) ? MACC.gate("s:" + g.id, "s:" + g.id)
    : data === "fail" ? `<button class="btn" data-act="data-retry">${T.retry}</button>`
    : `<button class="btn" data-act="start" ${ok ? "" : "disabled"}>${data === "wait" ? T.loading : g.adult ? T.startAdult : T.start}</button>`}${window.MACC ? MACC.overlay() : ""}`;
}

/* ---------- Shared parts ---------- */
/* Back: with cards and "for two" it restores the state from before the last action (points too).
   In a quiz it only shows the previous question; the answer and the points stay. */
function keep(){
  (S.hist = S.hist || []).push(JSON.stringify({screen:S.screen, i:S.i, sel:S.sel, picked:S.picked, stats:S.stats, m:S.m, flash:S.flash}));
}
function canBack(){
  const g = game();
  if(S.screen === "end") return !!S.deck.length && (g.eng === "quiz" || !!(S.hist && S.hist.length));
  return g.eng === "quiz" ? S.i > 0 : !!(S.hist && S.hist.length);
}
function goBack(){
  const g = game();
  if(!canBack()) return;
  if(g.eng === "quiz"){
    if(S.screen === "end") S.screen = "play"; else S.i--;
    S.picked = S.deck[S.i].pick ?? null;
  }else{
    Object.assign(S, JSON.parse(S.hist.pop()));
    if(g.eng === "cards") S.flash = T.cardBack;
  }
  S.sheet = false; S.copied = false;
}
function topBar(total){
  const g = game();
  return `<div class="stack c-${g.c}">
    <div class="top">
      <button class="btn ghost small" data-act="back" aria-label="${T.backLabel}" ${canBack() ? "" : "disabled"}><span aria-hidden="true">←</span> ${T.back}</button>
      <span class="count">${T.progress(S.i+1, total)}</span>
      <span class="grp">${g.eng==="match" ? "" : `<button class="btn ghost small" data-act="sheet">${T.score}</button>`}<button class="btn ghost small" data-act="quit">${T.end}</button></span>
    </div>
    <div class="bar"><i style="width:${Math.round((S.i+1)/total*100)}%"></i></div>
  </div>`;
}
function fill(t, c){
  return h(t).replace(/\{o\}/g, `<u>${h(S.players[c.o] ?? "")}</u>`).replace(/\{h\}/g, `<u>${h(S.players[0])}</u>`);
}

/* ---------- Cards ---------- */
function viewCards(){
  const g = game(), c = S.deck[S.i];
  const pen = g.drinkOpt && S.drink;
  const group = c.k==="A" || c.k==="V" || c.k==="G";
  const parts = String(c.t).split("||");
  const text = fill(parts[0], c);
  const ans = parts[1] ? `<details class="ans"><summary>${T.showAnswer}</summary><b>${h(parts[1])}</b></details>` : "";
  let body, rule, actions;
  const q = `<p class="q${qSize(parts[0])}">${c.k==="V" ? "…" : ""}${text}</p>`;
  if(c.k==="A"){ body = q; rule = g.ruleA || T.rules.A(pen); }
  else if(c.k==="V"){ body = `<p class="lead">${h(g.lead)}</p>${q}`; rule = g.ruleV || T.rules.V(pen); }
  else if(c.k==="G"){ body = q; rule = T.rules.G(h(S.players[0])); }
  else if(c.k==="Q"){ body = `<p class="who">${T.questionTo(bold(S.players[c.p]))}</p>${q}`; rule = g.ruleQ || T.rules.Q(pen); }
  else { body = `<p class="who">${T.taskFor(bold(S.players[c.p]))}</p>${q}`; rule = g.ruleD || T.rules.D(pen); }
  body += ans;
  if(group){
    const ask = c.k==="A" ? (g.askA || T.ask.A) : T.ask[c.k];
    actions = `<div class="stack"><h2>${ask}</h2>
      <div class="pick">${S.players.map((p,i) => (c.k==="G" && g.hero && i===0) ? "" :
        `<button data-act="pick" data-i="${i}" aria-pressed="${S.sel.includes(i)}">${h(p)}</button>`).join("")}</div></div>
      <button class="btn" data-act="next">${S.sel.length ? T.saveNext : T.nobodyNext}</button>`;
  }else{
    actions = `<div class="row"><button class="btn ghost" data-act="pass">${T.pass}</button>
      <button class="btn" data-act="done">${c.k==="Q" ? T.answered : T.done}</button></div>`;
  }
  return `${topBar(S.deck.length)}
  <div class="deck"><article class="card c-${KIND_COLOR[c.k]}">${rv(c.t)}<span class="${tagCls(g.tags?.[c.k] || T.kinds[c.k])}">${g.tags?.[c.k] || T.kinds[c.k]}</span>${c.l ? `<span class="heat" role="img" aria-label="${T.levelLabel(c.l)}">${[1,2,3].map(n => `<i class="${n<=c.l ? "on" : ""}"></i>`).join("")}</span>` : ""}${body}<p class="rule">${rule}</p></article></div>
  <p class="flash" aria-live="polite">${h(S.flash)}</p>
  ${actions}${S.sheet ? viewSheet() : ""}`;
}

/* ---------- Quiz ---------- */
function viewQuiz(){
  const g = game(), c = S.deck[S.i], n = S.players.length, p = S.i % n;
  const done = S.picked !== null;
  const right = c.opts.find(o => o.ok).t;
  return `${topBar(S.deck.length)}
  <div class="deck"><article class="card c-${g.c}">${rv(c.q + " → " + right)}<span class="${tagCls(c.tag || g.cat)}">${h(c.tag || g.cat)}</span>
    ${n > 1 ? `<p class="who">${T.turn(bold(S.players[p]))}</p>` : ""}
    <p class="q${qSize(c.q)}">${h(c.q)}</p>
  </article></div>
  <div class="opts c-${g.c}">${c.opts.map((o,i) => `<button class="opt abc ${done ? (o.ok ? "ok" : i===S.picked ? "bad" : "") : ""}"
      data-act="q-pick" data-i="${i}" ${done ? "disabled" : ""}><span class="ltr" aria-hidden="true">${T.letters[i] || ""}</span><span class="t">${h(o.t)}</span></button>`).join("")}</div>
  <p class="flash" aria-live="polite">${done ? (c.opts[S.picked].ok ? T.right : T.rightIs(h(right))) : ""}</p>
  ${done ? `<button class="btn" data-act="q-next">${T.next}</button>` : ""}
  ${S.sheet ? viewSheet() : ""}`;
}

/* ---------- For two ---------- */
function matchInfo(){
  const q = S.deck[S.i], about = Array.isArray(q) && q.length===3, same = Array.isArray(q) && q.length===2;
  const subj = about ? S.i % 2 : 0;
  const order = about ? [subj, 1-subj] : [0,1];
  // "extra": answers a game adds under every "this or that" question (e.g. "И двете", "Нито едното").
  const opts = about ? q[2] : same ? q[1].concat(game().extra || []) : [S.players[0], S.players[1]];
  const neutral = about ? q[1].replace("{n}", S.players[subj]) : same ? q[0] : T.whichOfTwo(q);
  return {q, about, subj, order, opts, neutral};
}
function viewMatch(){
  const g = game(), m = S.m, I = matchInfo();
  const bar = topBar(S.deck.length);
  if(m.step===0 || m.step===2){
    const who = I.order[m.step/2];
    const name = S.players[who];
    return `${bar}<section class="cover pass c-${g.c}">
      <div class="cmid"><span class="ph" aria-hidden="true">📱</span>
        <p class="note">${T.handTo}</p><b style="font-size:min(44px, calc((min(100vw, 480px) - 84px) / ${(Math.max(5, longest(name)) * 0.86).toFixed(2)}))">${h(name)}</b>
        <p class="note">${m.step===2 ? T.otherLooksAway : I.about ? (who===I.subj ? T.forYourself : T.guessOther) : T.oneByOne}</p></div>
      <button class="btn" data-act="m-ready">${T.gotPhone}</button></section>`;
  }
  if(m.step===1 || m.step===3){
    const who = I.order[(m.step-1)/2];
    const prompt = I.about ? (who===I.subj ? I.q[0] : I.q[1].replace("{n}", S.players[I.subj])) : I.neutral;
    /* "About me" cards also take an answer in one's own words, for when the right one is not among the four. */
    const own = I.about && m.typing
      ? `<form class="add own" id="ownForm"><input id="ownAns" maxlength="80" value="${h(m.draft || "")}" placeholder="${T.ownPlaceholder}" autocomplete="off" aria-label="${T.ownPlaceholder}">
          <button class="btn small" type="submit">${T.ownDone}</button></form>
         <button class="btn ghost small" data-act="m-type" style="align-self:center">${T.ownBack}</button>`
      : `<div class="opts">${I.opts.map((o,i) => `<button class="opt" data-act="m-pick" data-i="${i}">${h(o)}</button>`).join("")}
         ${I.about ? `<button class="opt other" data-act="m-type">${T.ownAnswer}</button>` : ""}</div>`;
    return `${bar}
    <div class="deck"><article class="card c-${g.c}"><span class="tag">${g.cat}</span>
      <p class="who">${T.answers(bold(S.players[who]))}</p><p class="q${qSize(prompt)}">${h(prompt)}</p></article></div>
    ${own}`;
  }
  const said = a => typeof a === "number" ? h(I.opts[a]) : `„${h(a.txt)}“`;
  const r = matchResult(m, I);
  const guesser = S.players[I.order[1]], subj = S.players[I.order[0]];
  /* An answer in someone's own words: the one the question was about says how close the guess was. */
  const judge = r === null
    ? `<p class="who">${T.judgeAsk(bold(subj), bold(guesser))}</p>
       <div class="judge"><button class="btn j-yes" data-act="m-judge" data-v="1">${T.judge.yes}</button>
         <button class="btn j-half" data-act="m-judge" data-v="0.5">${T.judge.half}</button>
         <button class="btn j-no" data-act="m-judge" data-v="0">${T.judge.no}</button></div>`
    : `<button class="btn" data-act="m-next">${T.next}</button>`;
  const verdict = r === null ? "" : m.judged == null ? (r === 1 ? T.same : T.different) : (r === 1 ? T.judged.yes : r === 0.5 ? T.judged.half : T.judged.no);
  return `${bar}
  <div class="deck"><article class="card c-${g.c}">${rv(Array.isArray(I.q) ? I.q[0] : I.q)}<span class="${tagCls(g.cat)}">${g.cat}</span>
    <p class="q${qSize(I.neutral)}">${h(I.neutral)}</p>
    <div class="ans"><span>${h(S.players[I.order[0]])}</span><b>${said(m.ans[0])}</b></div>
    <div class="ans"><span>${h(S.players[I.order[1]])}</span><b>${said(m.ans[1])}</b></div>
    ${verdict ? `<p class="verdict" style="color:${r === 1 ? "#1E7F6B" : r === 0.5 ? "#B7791F" : "#B12A29"}">${verdict}</p>` : ""}
  </article></div>
  ${judge}`;
}
/* How the two answers of a round compare: 1 the same, 0 different, 0.5 "almost" (judged by a person),
   null when an answer was written in one's own words and the person the question is about has not judged yet. */
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function matchResult(m, I){
  const [a, b] = m.ans;
  if(typeof a === "number" && typeof b === "number") return a === b ? 1 : 0;
  const ta = typeof a === "number" ? I.opts[a] : a.txt, tb = typeof b === "number" ? I.opts[b] : b.txt;
  if(plain(ta) === plain(tb)) return 1;
  return m.judged == null ? null : m.judged;
}
/* Counts a finished round once its result is known. */
function scoreRound(){
  const m = S.m, I = matchInfo(), r = matchResult(m, I);
  if(r === null) return;
  m.played = (m.played||0) + 1;
  m.hits += r;
  if(r === 1) fx = true;
  if(I.about){ const guesser = 1 - I.subj; m.asked[guesser]++; m.guess[guesser] += r; }
}
/* 3.5 is written the Bulgarian way, 3,5. */
const num = n => Number.isInteger(n) ? String(n) : String(n).replace(".", ",");

/* ---------- Points and the end ---------- */
function scoreTable(){
  const g = game();
  const rows = S.players.map((p,i) => ({p, ...S.stats[i]})).sort((x,y) => (y.a+y.b)-(x.a+x.b));
  if(g.eng==="quiz") return `<table><thead><tr><th>${T.colPlayer}</th><th>${T.colRight}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${h(r.p)}</td><td>${r.b}</td></tr>`).join("")}</tbody></table>`;
  return `<table><thead><tr><th>${T.colPlayer}</th><th>${T.colPointed}</th><th>${T.colPoints}</th><th>${T.colPass}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${h(r.p)}</td><td>${r.a}</td><td>${r.b}</td><td>${r.pass}</td></tr>`).join("")}</tbody></table>`;
}
function viewSheet(){
  return `<div class="sheet" data-act="sheet-close"><div role="dialog" aria-label="${T.score}">
    <h1 style="font-size:24px">${T.scoreSoFar}</h1>${scoreTable()}
    <button class="btn" data-act="sheet-close">${T.backToPlay}</button></div></div>`;
}
const andJoin = names => names.join(` ${T.and} `);
function topBy(key){
  let best = 0, who = [];
  S.stats.forEach((s,i) => { if(s[key] > best){ best = s[key]; who = [i]; } else if(s[key] === best && best > 0) who.push(i); });
  return best > 0 ? {names: andJoin(who.map(i => S.players[i])), n: best} : null;
}
function summary(){
  const g = game();
  if(g.eng==="match"){
    const m = S.m, played = m.played || 0;
    const pct = played ? Math.round(m.hits/played*100) : 0;
    const rows = [];
    if(S.deck.some(q => Array.isArray(q) && q.length===3)){
      rows.push([T.guessed(S.players[0]), T.outOf(num(m.guess[0]), m.asked[0])], [T.guessed(S.players[1]), T.outOf(num(m.guess[1]), m.asked[1])]);
      if(m.guess[0] !== m.guess[1]) rows.push([T.knowsBetter, S.players[m.guess[0] > m.guess[1] ? 0 : 1]]);
    }else rows.push([T.matches, T.outOf(num(m.hits), played)]);
    return {big:`${pct}%`, title:T.tier(pct), rows};
  }
  if(g.eng==="quiz"){
    const t = topBy("b"), n = S.players.length;
    const rows = t ? [[n>1 ? T.winner : T.result, n>1 ? `${t.names} (${t.n})` : T.rightOutOf(t.n, S.answered || S.deck.length)]] : [];
    return {title: t ? T.finalRanking : T.noRight, rows};
  }
  const rows = [];
  const a = topBy("a"), b = topBy("b"), p = topBy("pass");
  if(a && g.aw[0]) rows.push([g.aw[0], a.names]);
  if(b && g.aw[1]) rows.push([g.aw[1], b.names]);
  if(g.aw[2]){
    const least = Math.min(...S.stats.map(x => x.a));
    const who = S.players.filter((_,i) => S.stats[i].a === least);
    if(who.length < S.players.length) rows.push([g.aw[2], andJoin(who)]);
  }
  if(p) rows.push([T.passKing, p.names]);
  return {title:T.recap, rows};
}
/* The same result as the end screen, as plain data for the picture (story.js). */
function storyData(){
  const g = game(), s = summary(), n = S.players.length;
  let rows = s.rows.slice(), hero;
  if(s.big) hero = {kind:"ring", big:s.big, word:T.matchWord, title:s.title, names:`${S.players[0]} ${T.and} ${S.players[1]}`};
  else if(g.eng==="quiz" && n > 1 && rows.length){ hero = {kind:"podium", label:T.finalRanking, top:S.players.map((p,i) => ({p, b:S.stats[i].b})).sort((x,y) => y.b - x.b).slice(0,3)}; rows = []; }
  else if(rows.length){ const [k,v] = rows.shift(); hero = {kind:"name", label:k, name:v}; }
  else hero = {kind:"title", title:s.title};
  let rank = null;
  if(g.eng !== "match" && (g.eng !== "quiz" || n > 3)){
    const list = S.players.map((p,i) => ({p, ...S.stats[i]})).sort((x,y) => (y.a+y.b)-(x.a+x.b));
    let cols = g.eng==="quiz" ? [[T.colRight,"b"]] : [[T.colPointed,"a"],[T.colPoints,"b"],[T.colPass,"pass"]].filter(([,k]) => list.some(r => r[k] > 0));
    if(!cols.length) cols = [[T.colPoints,"b"]];
    rank = {head:T.ranking, cols:cols.map(([t]) => t), list:list.map(r => ({p:r.p, v:cols.map(([,k]) => r[k])}))};
  }
  return {color:g.c, icon:g.ico || "", game:g.name, brand:T.brand, foot:T.playToo(location.host), hero, rows, rank};
}
/* The picture is made as soon as the end screen shows, so that "share" can open the phone's menu at once. */
function prepareStory(){
  if(!MEIVI.story || S.story.run === S.run) return;
  const run = S.run; S.story = {run, file:null, url:"", sheet:false, wanted:false};
  MEIVI.story.make(storyData()).then(blob => {
    if(!blob || S.story.run !== run) return;
    S.story.file = new File([blob], "meivi-" + S.g + ".png", {type:"image/png"});
    S.story.url = URL.createObjectURL(blob);
    if(S.story.wanted && S.screen === "end") render();
  }).catch(() => {});
}
function shareStory(){
  const st = S.story, text = T.shareText(game().name, location.origin);
  if(!st.file){ st.wanted = true; return; }
  st.wanted = false;
  try{
    if(navigator.canShare && navigator.canShare({files:[st.file]})){
      navigator.share({files:[st.file], text}).catch(() => {});
      return;
    }
  }catch(e){}
  st.sheet = true;   /* no sharing of pictures on this phone: show it, to be kept by hand */
}
function viewStorySheet(){
  return `<div class="sheet" data-act="story-close"><div role="dialog" aria-label="${T.shareTitle}">
    <h1 class="rsheet-h">${T.shareTitle}</h1>
    <img class="storyimg" src="${S.story.url}" alt="">
    <p class="note">${T.shareKeep}</p>
    <a class="btn" href="${S.story.url}" download="meivi-${h(S.g)}.png">${T.shareSave}</a>
    <button class="btn ghost" data-act="story-close">${T.close}</button></div></div>`;
}

function viewEnd(){
  const g = game(), s = summary(), n = S.players.length;
  let rows = s.rows.slice(), hero;
  if(s.big){
    hero = `<div class="ring" style="--p:${parseInt(s.big, 10)}"><b${String(s.big).length > 3 ? ` class="sm"` : ""}>${s.big}</b><span>${T.matchWord}</span></div>
      <p class="ptitle${/\S{15,}/.test(s.title) ? " long" : ""}">${h(s.title)}</p>
      <p class="pnames">${h(S.players[0])} <i>${T.and}</i> ${h(S.players[1])}</p>`;
  }else if(g.eng==="quiz" && n > 1 && rows.length){
    const top3 = S.players.map((p,i) => ({p, b:S.stats[i].b})).sort((x,y) => y.b - x.b).slice(0,3);
    const slot = (r, cls) => r ? `<div class="p ${cls}">${cls==="p1" ? `<span class="cr" aria-hidden="true">👑</span>` : ""}<span class="pn">${h(r.p)}</span><i>${r.b}</i></div>` : "";
    hero = `<p class="plabel">${T.finalRanking}</p><div class="podium">${slot(top3[1],"p2")}${slot(top3[0],"p1")}${slot(top3[2],"p3")}</div>`;
    rows = [];
  }else if(rows.length){
    const [k,v] = rows.shift();
    hero = `<p class="plabel">${h(k)}</p><p class="pname${String(v).length > 12 ? " long" : ""}">${h(v)}</p>`;
  }else{
    hero = `<p class="pname long">${h(s.title)}</p>`;
  }
  let rank = "";
  if(g.eng !== "match" && (g.eng !== "quiz" || n > 3)){
    const list = S.players.map((p,i) => ({p, ...S.stats[i]})).sort((x,y) => (y.a+y.b)-(x.a+x.b));
    let cols = g.eng==="quiz" ? [[T.colRight,"b"]] : [[T.colPointed,"a"],[T.colPoints,"b"],[T.colPass,"pass"]].filter(([,k]) => list.some(r => r[k] > 0));
    if(!cols.length) cols = [[T.colPoints,"b"]];
    rank = `<div class="prank" style="--c:${cols.length}">
      <div class="pr ph"><span>${T.ranking}</span>${cols.map(([t]) => `<span>${t}</span>`).join("")}</div>
      ${list.map((r,i) => `<div class="pr"><span><i>${i+1}</i>${h(r.p)}</span>${cols.map(([,k]) => `<span>${r[k]}</span>`).join("")}</div>`).join("")}
    </div>`;
  }
  return `
  <section class="poster c-${g.c}">
    <div class="phead"><span class="plogo"><img class="logo" src="logo-ink.png" alt="Meivi"></span><span>${T.brand}</span></div>
    <p class="pgame"><span aria-hidden="true">${g.ico || "🎲"}</span>${g.name}</p>
    <div class="phero">${hero}</div>
    ${rows.length ? `<div class="pchips">${rows.map(([k,v]) => `<div><span>${h(k)}</span><b>${h(v)}</b></div>`).join("")}</div>` : ""}
    ${rank}
    <p class="pfoot">${T.playToo(`<b>${h(CFG.site)}</b>`)}</p>
  </section>
  <div class="stack">
    <button class="btn" data-act="share" ${MEIVI.story ? "" : "disabled"}>${S.story.wanted && !S.story.file ? T.shareWait : T.shareStory}</button>
    ${window.MACC ? MACC.gameRating("s:" + g.id) : ""}
    <div class="row">${canBack() ? `<button class="btn ghost" data-act="back"><span aria-hidden="true">←</span> ${T.back}</button>` : ""}<button class="btn ghost" data-act="again">${T.again}</button></div>
    <button class="btn ghost small" data-act="home" style="align-self:center">${T.toAllGames}</button>
  </div>${S.story.sheet && S.story.url ? viewStorySheet() : ""}${window.MACC ? MACC.ratingSheet() : ""}`;
}

let held = false, heldAt = 0;
function render(){
  let v;
  if(S.screen==="start" && MULTI) v = viewStart();
  else if(S.screen==="multi" && MULTI) v = viewMulti();
  else if(S.screen==="room" && window.MROOM) v = MROOM.view();
  else if(S.screen==="home" || !game()) v = viewHome();
  else if(S.screen==="setup") v = viewSetup();
  else if(S.screen==="end") v = viewEnd();
  else v = {cards:viewCards, quiz:viewQuiz, match:viewMatch}[game().eng]();
  if(S.rules) v += viewRules();
  setMood();
  app.innerHTML = v;
  app.querySelector?.(".card")?.style.setProperty("--tilt", (S.i % 2 ? 1.3 : -1.3) + "deg");
  const key = S.screen + ":" + S.g + ":" + S.i + ":" + (S.m ? S.m.step : "");
  if(key === lastKey) app.querySelector?.(".deck")?.classList.add("still");
  lastKey = key;
  if(fx){ fx = false; confetti(); }
  if(window.MROOM && (S.screen==="room" || S.screen==="multi")) MROOM.after();
  /* While a window (rules, account, a code) is open, the page behind it stays still, exactly where it was. */
  const windowOpen = !!app.querySelector?.(".sheet");
  if(windowOpen !== held && document.body){
    held = windowOpen;
    if(held){ heldAt = window.scrollY || 0; document.body.style.top = -heldAt + "px"; document.documentElement.classList.add("noscroll"); }
    else { document.documentElement.classList.remove("noscroll"); document.body.style.top = ""; window.scrollTo(0, heldAt); }
  }
  if(S.screen === "end") prepareStory();
  if(window.MEIVI_UPDATE) MEIVI_UPDATE.idle();
}

/* ---------- Actions ---------- */
let busy = false, fx = false, lastKey = "";
const calm = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
function confetti(){
  if(!document.body || calm()) return;
  const box = document.createElement("div"); box.className = "fx";
  const cols = ["#B12A29","#EF8F61","#1E7F6B","#6B4FB3","#1F6FB5","#F7C948"];
  for(let n=0; n<26; n++){
    const i = document.createElement("i");
    i.style.cssText = `left:${38+Math.random()*24}%;background:${cols[n%cols.length]};--x:${(Math.random()*2-1)*44}vw;--y:${-(18+Math.random()*40)}vh;--r:${Math.random()*720-360}deg;animation-delay:${Math.random()*.12}s`;
    box.append(i);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 1400);
}
function advance(){
  const go = () => {
    busy = false;
    S.sel = []; S.picked = null;
    if(S.i + 1 >= S.deck.length){ S.screen = "end"; S.flash = ""; S.copied = false; fx = true; }
    else{ S.i++; S.picked = S.deck[S.i].pick ?? null; }
    render(); window.scrollTo(0,0);
  };
  const el = document.querySelector?.(".card");
  if(el && !calm()){ busy = true; el.classList.add("out"); setTimeout(go, 190); }
  else go();
}
/* What is typed in "Друго…" survives a redraw of the screen. */
app.addEventListener("input", e => { if(e.target.id === "ownAns" && S.m) S.m.draft = e.target.value; });
app.addEventListener("submit", e => {
  e.preventDefault();
  /* An answer in one's own words ("Друго…") in the game for two. */
  if(e.target.id === "ownForm"){
    const txt = (document.getElementById("ownAns")?.value || "").trim().slice(0, 80), m = S.m;
    if(!txt || busy){ document.getElementById("ownAns")?.focus(); return; }
    keep();
    m.ans[(m.step-1)/2] = {txt}; m.step++; m.typing = false; m.draft = "";
    if(m.step === 4){ m.judged = null; scoreRound(); }
    render(); window.scrollTo(0,0); return;
  }
  /* Forms of the rooms (name, code, a letter) are handled by rooms.js. */
  if(e.target.id !== "addForm"){ if(window.MROOM){ MROOM.submit(e.target); render(); } return; }
  const inp = document.getElementById("newName"), name = inp.value.trim();
  if(name && S.players.length < (game() ? game().n[1] : 12)){ S.players.push(name); saveNames(); render(); document.getElementById("newName")?.focus(); }
});
app.addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if(!b || busy || b.disabled) return;
  const act = b.dataset.act;
  if(act==="sheet-close" && b.classList.contains("sheet") && e.target !== b) return;
  /* Everything that starts with "r-" belongs to the rooms. */
  if(act.startsWith("r-")){ if(window.MROOM && MROOM.click(act, b, e.target)) render(); return; }
  /* ...and everything that starts with "a-" to the account. */
  if(act.startsWith("a-")){ if(window.MACC && MACC.click(act, b, e.target)) render(); return; }
  switch(act){
    case "cat": if(b.dataset.i === "mine" && !S.shelfOpen.mine){ S.shelfOpen.mine = true; render(); }
      document.getElementById("cat-" + b.dataset.i)?.scrollIntoView?.({behavior: calm() ? "auto" : "smooth", block:"start"}); return;
    /* A game chosen from the list: first its rules, then its first screen. */
    case "open": S.rules = b.dataset.g; needData(GAMES.find(x => x.id === S.rules)); break;
    case "data-retry": S.dataFail = null; needData(game()); break;
    case "rules-go": S.g = S.rules; S.rules = null; S.screen = "setup"; window.scrollTo(0,0); break;
    case "rules-show": S.rules = S.g; break;
    case "rules-close": if(b.classList.contains("sheet") && e.target !== b) return; S.rules = null; break;
    case "home": S.screen = "home"; S.g = null; window.scrollTo(0,0); break;
    case "landing": S.screen = "start"; S.g = null; window.scrollTo(0,0); break;
    case "multi": S.screen = "multi"; S.g = null; window.scrollTo(0,0); break;
    case "mn": S.mn = S.mn === +b.dataset.n ? 0 : +b.dataset.n; try{ localStorage.setItem("meivi.multi.n", S.mn); }catch(e){} break;
    case "msoon": S.msoon = !S.msoon; break;
    case "shelf-more": S.shelfOpen[b.dataset.i] = !S.shelfOpen[b.dataset.i]; if(!S.shelfOpen[b.dataset.i]) document.getElementById("cat-" + b.dataset.i)?.scrollIntoView?.({block:"start"}); break;
    case "rounds": S.rounds = +b.dataset.v; break;
    case "level": S.level = +b.dataset.v; break;
    case "kind": S.kinds[b.dataset.k] = !S.kinds[b.dataset.k]; break;
    case "topic": S.topicsOff[b.dataset.k] = !S.topicsOff[b.dataset.k]; break;
    case "topics-all": { const ts = game().topics, off = !ts.some(t => S.topicsOff[t.id]); ts.forEach(t => { S.topicsOff[t.id] = off; }); break; }
    case "drink": S.drink = b.dataset.v==="1"; break;
    case "del": S.players.splice(+b.dataset.i,1); saveNames(); break;
    case "front": { const i = +b.dataset.i; S.players.unshift(S.players.splice(i,1)[0]); saveNames(); break; }
    case "start": begin(); window.scrollTo(0,0); break;
    // "Играй пак": back to the game's first screen (players, rounds), not straight into a new deck.
    case "again": S.screen = "setup"; window.scrollTo(0,0); break;
    case "pick": { const i = +b.dataset.i, k = S.sel.indexOf(i); if(k>=0) S.sel.splice(k,1); else S.sel.push(i); break; }
    case "back": goBack(); window.scrollTo(0,0); break;
    case "next": {
      keep();
      const c = S.deck[S.i], key = c.k==="G" ? "b" : "a";
      S.sel.forEach(i => S.stats[i][key]++);
      const names = S.sel.map(i => S.players[i]).join(", ");
      S.flash = names ? (c.k==="G" ? T.guessedBy(names) : T.marked(names)) : "";
      return advance();
    }
    case "done": { keep(); const c = S.deck[S.i], pts = c.k==="D" ? 2 : 1; S.stats[c.p].b += pts; S.flash = `${S.players[c.p]}: +${pts}`; return advance(); }
    case "pass": { keep(); const c = S.deck[S.i]; S.stats[c.p].pass++; S.flash = T.saidPass(S.players[c.p]); return advance(); }
    case "q-pick": {
      if(S.picked !== null) return;
      S.picked = +b.dataset.i; S.deck[S.i].pick = S.picked;
      S.answered = (S.answered||0) + 1;
      if(S.deck[S.i].opts[S.picked].ok){ S.stats[S.i % S.players.length].b++; fx = true; }
      break;
    }
    case "q-next": return advance();
    case "m-ready": keep(); S.m.step++; break;
    case "m-pick": {
      keep();
      const m = S.m;
      m.ans[(m.step-1)/2] = +b.dataset.i; m.step++; m.typing = false; m.draft = "";
      if(m.step === 4){ m.judged = null; scoreRound(); }
      break;
    }
    case "m-type": S.m.typing = !S.m.typing; break;
    case "m-judge": { keep(); S.m.judged = +b.dataset.v; scoreRound(); break; }
    case "m-next": keep(); S.m.step = 0; S.m.ans = [null,null]; S.m.judged = null; return advance();
    case "sheet": S.sheet = true; break;
    case "sheet-close": S.sheet = false; break;
    case "quit": if(game().eng !== "quiz") keep(); S.screen = "end"; S.sheet = false; S.copied = false; fx = true; break;
    case "share": shareStory(); break;
    case "story-close": if(b.classList.contains("sheet") && e.target !== b) return; S.story.sheet = false; break;
  }
  render();
});

/* ---------- Start ---------- */
/* What rooms.js needs from the app: go to a screen, draw again. */
MEIVI.app = {
  show(screen){ S.screen = screen; S.g = null; render(); window.scrollTo(0,0); },
  refresh(){ if(S.screen === "room" || S.screen === "multi") render(); },
  redraw(){ if(S.screen !== "play") render(); },
  repaint(){ render(); },
  /* Every game a player can open on this site: "s:<id>" for one phone, "m:<id>" multiplayer (only those already built). */
  gameKeys(){ return [...GAMES.map(g => "s:" + g.id), ...(MULTI ? MULTI.filter(multiReady).map(g => "m:" + g.id) : [])]; },
  /* For the update check (index.html): is the player on a list of games, with nothing open and nothing going on? */
  idle(){ return ["start","home","multi"].includes(S.screen) && !S.sheet && !S.rules && !(window.MROOM && (MROOM.room.st.mode || MROOM.ui.sheet)) && !(window.MACC && (MACC.state.sheet || MACC.state.busy)); },
  /* ...and remember the screen, so that the new release opens on the same list. */
  park(){ try{ sessionStorage.setItem("meivi.screen", S.screen); }catch(e){} },
  /* Back from signing in: to the game the player wanted ("s:<id>" one phone, "m:<id>" multiplayer). */
  open(key){
    const id = String(key).slice(2);
    /* a one-phone game: its rules, where it is unlocked */
    if(key[0] === "s" && GAMES.some(g => g.id === id)){ S.g = null; S.screen = "home"; S.rules = id; }
    else if(key[0] === "m" && MULTI){ S.g = null; S.screen = "multi"; if(window.MROOM && MEIVI.mready(id)) MROOM.ui.sheet = { k: "rules", game: id }; }
    render(); window.scrollTo(0,0);
  }
};
document.documentElement.lang = CFG.lang;
document.title = T.title;
window.addEventListener("error", e => { if(!app.innerHTML) app.textContent = T.loadError(e.message); });
loadNames();
try{ const p = sessionStorage.getItem("meivi.screen"); if(p){ sessionStorage.removeItem("meivi.screen"); if(p === "home" || (p === "multi" && MULTI)) S.screen = p; } }catch(e){}
try{ render(); }catch(e){ app.textContent = T.loadError(e.message); }
if(window.MROOM) MROOM.boot();
if(window.MACC) MACC.boot();
/* A link from the shop (meivi.bg/igri/) opens a game straight away: ?igra=s:<id> or ?igra=m:<id>. */
try{ const k = new URLSearchParams(location.search).get("igra"); if(k && /^[sm]:[a-z0-9]+$/.test(k)){ history.replaceState(null, "", location.pathname + location.hash); MEIVI.app.open(k); } }catch(e){}
try{
  window.claude?.hot?.snapshot?.(() => S);
  window.claude?.hot?.ready?.(d => { try{ if(d && d.screen && Array.isArray(d.players)){ S = Object.assign(S, d); render(); } }catch(e){} });
}catch(e){}
