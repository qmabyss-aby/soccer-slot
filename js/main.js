/* サッカー人生スロット: 画面と演出 */
(function () {
  "use strict";
  const E = window.SoccerEngine, D = window.SOCCER_DATA;
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fmt = n => Number(n).toLocaleString("ja-JP");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("soccerslot." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("soccerslot." + k, JSON.stringify(v)); } catch (e) { /* 保存できない環境 */ } },
  };

  /* ---------- 音 ---------- */
  const Sound = {
    on: store.get("sound", true), ctx: null,
    init() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; } } },
    tone(freq, dur, type, vol, delay) {
      if (!this.on || !this.ctx) return;
      const t = this.ctx.currentTime + (delay || 0), o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || "square"; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    },
    stop(tier) { const f = [330, 440, 523, 659, 784, 988][tier]; this.tone(f, 0.12, "square", 0.04); if (tier >= 4) { this.tone(f * 1.5, 0.25, "triangle", 0.06, 0.08); this.tone(f * 2, 0.35, "triangle", 0.05, 0.16); } },
    yokoku() { [660, 880, 660, 880].forEach((f, i) => this.tone(f, 0.08, "sawtooth", 0.03, i * 0.07)); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, "triangle", 0.07, i * 0.11)); },
    sad() { [392, 349, 294].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.05, i * 0.16)); },
    click() { this.tone(520, 0.05, "square", 0.03); },
  };

  /* ---------- スタート画面 ---------- */
  let role = "fp", pos = "MF";
  const POS_NOTE = {
    FW: "シュートとスピードが総合に効く。点を取るのが仕事。",
    MF: "テクニックとスタミナが総合に効く。チームの心臓。",
    DF: "フィジカルとヘディングが総合に効く。最後の壁。",
    GK: "セービングとコーチングが総合に効く。ただ1人の特別なポジション。",
  };
  function updateStartNote() {
    const p = role === "gk" ? "GK" : pos;
    $("stat-note").innerHTML = `能力：${E.STATS[role].map(s => s[1]).join("・")}<br>${POS_NOTE[p]}`;
    $("pos-wrap").classList.toggle("hide", role === "gk");
  }
  document.querySelectorAll("#seg-role button").forEach(b => b.addEventListener("click", () => {
    role = b.dataset.role; document.querySelectorAll("#seg-role button").forEach(x => x.classList.toggle("on", x === b)); updateStartNote();
  }));
  document.querySelectorAll("#seg-pos button").forEach(b => b.addEventListener("click", () => {
    pos = b.dataset.pos; document.querySelectorAll("#seg-pos button").forEach(x => x.classList.toggle("on", x === b)); updateStartNote();
  }));
  function refreshStartFoot() {
    const lives = store.get("lives", 0), best = store.get("best", null);
    $("life-count").textContent = `${lives + 1}回目の人生`;
    $("best-record").textContent = best ? `これまでの最高：${best.title}（${fmt(best.rank)}位）` : "";
  }

  function show(id) {
    document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === id));
    window.scrollTo(0, 0);
  }

  /* ---------- ゲーム ---------- */
  let L = null, busy = false, auto = false, skipping = false, lifeNo = 0;

  $("start-form").addEventListener("submit", ev => {
    ev.preventDefault();
    Sound.init(); Sound.click();
    const name = $("name").value.trim().slice(0, 8);
    L = E.newLife({ pos: role === "gk" ? "GK" : pos, name: name || undefined });
    lifeNo = store.get("lives", 0) + 1;
    store.set("lives", lifeNo);
    buildStats();
    $("g-name").textContent = L.name;
    $("g-pos").textContent = L.pos;
    setMsg("タップして1年を回す");
    auto = false; skipping = false; $("btn-auto").classList.remove("on");
    renderAll(false);
    show("screen-game");
  });

  function buildStats() {
    const box = $("stats"); box.innerHTML = "";
    L.stats.forEach((s, i) => {
      const row = document.createElement("div");
      row.className = "st" + (i === L.good ? " good" : "");
      row.innerHTML = `<div class="st-name">${s[1]}</div><div class="st-bar"><i id="bar-${i}"></i></div><div class="st-val" id="val-${i}">0</div><div class="st-grade" id="grd-${i}">G</div><div class="reel" id="reel-${i}">-</div>`;
      box.appendChild(row);
    });
  }
  function pctText(p) { const top = (1 - p) * 100; return top < 1 ? top.toFixed(top < 0.1 ? 2 : 1) : Math.round(top).toString(); }
  function leftText() {
    if (L.stage === "school") {
      const y = L.year;
      if (y < 6) return `中学進学まで あと${6 - y}年`;
      if (y < 9) return `高校進学まで あと${9 - y}年`;
      return `高校卒業まで あと${12 - y}年`;
    }
    if (L.stage === "uni") return `大学卒業まで あと${4 - L.uniYear}年`;
    return "";
  }
  function renderAll(bump) {
    $("g-year").textContent = E.stageLabel(L);
    $("g-team").textContent = E.teamLabel(L);
    const k = $("g-kind");
    k.className = "badge k-" + L.kind;
    k.textContent = L.kind === "rookie" ? (L.year === 0 && L.stage === "school" ? "" : (L.year < 4 && L.stage === "school" ? "スクール生" : "新入部員")) : E.kindLabel(L);
    const tot = E.total(L);
    const tEl = $("g-total");
    if (bump && String(tot) !== tEl.textContent) { tEl.classList.remove("bump"); void tEl.offsetWidth; tEl.classList.add("bump"); }
    tEl.textContent = tot;
    if (L.year === 0 && L.stage === "school") { $("g-rank").textContent = "-"; $("g-top").textContent = ""; }
    else { $("g-rank").textContent = fmt(E.cohortRank(L)); $("g-top").textContent = `上位 ${pctText(E.cohortPct(L))}%`; }
    L.vals.forEach((v, i) => {
      const g = E.gradeOf(v);
      $("val-" + i).textContent = v;
      const bar = $("bar-" + i); bar.style.width = v + "%"; bar.style.background = g[2];
      const ge = $("grd-" + i); ge.textContent = g[1]; ge.style.color = g[2];
    });
    $("g-left").textContent = leftText();
    $("screen-game").classList.toggle("rush", L.rush > 0);
  }
  function setMsg(t, hot) { const m = $("g-msg"); m.textContent = t; m.classList.toggle("hot", !!hot); }

  let toastTimer = 0;
  function toast(text, good) {
    const t = $("toast"); t.textContent = text; t.classList.toggle("bad", good === false); t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }
  function cutin(small, big, cls, wait) {
    return new Promise(res => {
      const c = $("cutin");
      $("cutin-inner").innerHTML = `<div class="ci-small">${esc(small)}</div><div class="ci-big">${esc(big)}</div><div class="ci-tap">タップで次へ</div>`;
      c.className = "cutin show " + (cls || "");
      let done = false;
      const fin = () => { if (done) return; done = true; c.className = "cutin"; c.removeEventListener("click", fin); res(); };
      c.addEventListener("click", fin);
      setTimeout(fin, wait || 2200);
    });
  }

  async function spinOnce(fast) {
    // 分かれ道で止まっている間や、その年代の残りが無いときは回さない（余分に回すと分かれ道を飛び越えてしまう）
    if (busy || !L || (L.stage !== "school" && L.stage !== "uni") || E.atBranch(L) || E.yearsLeft(L) <= 0) return;
    busy = true;
    const btn = $("btn-spin"); btn.disabled = true;
    const o = E.rollYear(L);
    const yk = fast ? 0 : E.yokoku(L, o);
    if (o.rush === "in") { renderAll(false); if (!skipping) { Sound.fanfare(); await cutin("確変突入", "成長期 RUSH！", "rush", 1400); } }
    if (o.rush === "end" && !skipping) toast("RUSH 終了", false);
    const reels = L.stats.map((_, i) => $("reel-" + i));
    if (!fast) {
      setMsg(yk >= 3 ? "……チャンス！" : "", yk >= 3);
      reels.forEach(r => { r.className = "reel spin"; });
      const timer = setInterval(() => reels.forEach(r => { if (r.classList.contains("spin")) r.textContent = "+" + Math.floor(Math.random() * 12); }), 55);
      const base = auto ? 260 : 420;
      await sleep(base);
      if (yk) { btn.classList.add("yk" + yk); Sound.yokoku(); $("screen-game").classList.remove("flash"); void btn.offsetWidth; $("screen-game").classList.add("flash"); await sleep(auto ? 250 : 450); }
      // 強い当たりほど最後に止まる
      const order = [0, 1, 2, 3, 4, 5].sort((a, b) => o.tiers[a] - o.tiers[b] || a - b);
      for (let n = 0; n < 6; n++) {
        const i = order[n], t = o.tiers[i];
        if (n === 5 && t >= 4) await sleep(auto ? 200 : 450);
        reels[i].className = "reel t" + t + " stop";
        reels[i].textContent = "+" + o.gains[i];
        Sound.stop(t);
        await sleep(auto ? 70 : 130);
      }
      clearInterval(timer);
      btn.classList.remove("yk3", "yk4", "yk5");
    } else {
      reels.forEach((r, i) => { r.className = "reel t" + o.tiers[i]; r.textContent = "+" + o.gains[i]; });
    }
    E.applyGains(L, o);
    const sum = o.gains.reduce((a, b) => a + b, 0);
    const ev = E.endYear(L);
    renderAll(true);
    if (o.best === 5) setMsg(`虹！ 合計 +${sum}`, true);
    else if (o.best === 4) setMsg(`金！ 合計 +${sum}`, true);
    else setMsg(`合計 +${sum}`);
    for (const e of ev) if (e.type === "kind" && !skipping) { toast(e.text, e.good); if (e.good) Sound.fanfare(); }
    if (!fast) await sleep(auto ? 250 : 120);
    if (E.atBranch(L)) {
      // 分かれ道の画面が出るまでボタンは押せないままにする
      auto = false; skipping = false; $("btn-auto").classList.remove("on");
      await sleep(fast ? 300 : 600);
      await goFork();
      busy = false; btn.disabled = false;
      return;
    }
    busy = false; btn.disabled = false;
  }
  $("btn-spin").addEventListener("click", () => { Sound.init(); spinOnce(false); });
  $("btn-auto").addEventListener("click", async () => {
    Sound.init();
    auto = !auto; $("btn-auto").classList.toggle("on", auto);
    while (auto && L && (L.stage === "school" || L.stage === "uni") && !E.atBranch(L)) { if (busy) { await sleep(100); continue; } await spinOnce(false); }
  });
  $("btn-skip").addEventListener("click", async () => {
    if (busy || skipping) return;
    skipping = true; auto = false; $("btn-auto").classList.remove("on");
    while (skipping && L && (L.stage === "school" || L.stage === "uni") && !E.atBranch(L)) { await spinOnce(true); await sleep(140); }
    skipping = false;
  });
  document.addEventListener("keydown", e => {
    if ((e.key === " " || e.key === "Enter") && $("screen-game").classList.contains("active") && document.activeElement.tagName !== "INPUT") { e.preventDefault(); spinOnce(false); }
  });
  $("btn-mute").addEventListener("click", () => { Sound.on = !Sound.on; store.set("sound", Sound.on); $("btn-mute").textContent = Sound.on ? "🔊" : "🔇"; });
  $("btn-mute").textContent = Sound.on ? "🔊" : "🔇";

  /* ---------- 分かれ道 ---------- */
  const BR_TITLE = { jh: "中学進学", hs: "高校進学", "18": "高校卒業", "22": "大学卒業" };
  async function goFork() {
    const info = E.prepareBranch(L);
    const br = info.br, tour = L.tour[br];
    Sound.init();
    if (tour.national) Sound.fanfare(); else Sound.click();
    await cutin(`${BR_TITLE[br] === "中学進学" ? "小学6年" : BR_TITLE[br] === "高校進学" ? "中学3年" : BR_TITLE[br] === "高校卒業" ? "高校3年" : "大学4年"}・最後の大会　${tour.name}`, tour.label, tour.national ? "gold" : "", 2600);

    $("f-stage").textContent = BR_TITLE[br];
    const f = $("f-tour"); f.className = "f-tour" + (tour.national ? " nat" : "");
    f.innerHTML = `${esc(tour.name)}<b>${esc(tour.label)}</b>`;
    $("f-total").textContent = E.total(L);
    $("f-top").textContent = br === "22" ? `大学サッカー部の上位 ${pctText(E.envPct(L))}%` : `同学年の上位 ${pctText(L.snap[br].pct)}%`;

    const sc = $("f-scout"); let head = "", quote = "", none = false;
    const pro = L.offer["pro" + br];
    if (br === "jh") {
      if (L.offer.jy) { head = "Jクラブのスカウトが来た"; quote = "「うちのジュニアユースで、プロを目指さないか」"; }
      else { none = true; head = "スカウトは来なかった"; quote = "地元の中学で、サッカー部に入る。"; }
    } else if (br === "hs") {
      if (L.offer.yth) {
        if (L.jh === "jy") { head = "ユースへの昇格が決まった"; quote = "「このままユースで、トップを目指そう」"; }
        else { head = "Jクラブのユースからスカウトが来た"; quote = "「うちのユースで、トップ昇格を目指さないか」"; }
      } else if (L.jh === "jy") { none = true; head = "ユースへの昇格は見送りになった"; quote = "高校のサッカー部で、見返してやる。"; }
      else { none = true; head = "スカウトは来なかった"; quote = "高校のサッカー部で、選手権を目指す。"; }
    } else if (pro) {
      head = br === "18" && L.hs === "yth" ? "トップチーム昇格のオファー！" : "プロからオファーが届いた！";
      quote = pro.map(o => `${o.club}（${o.league}）`).join("・");
      Sound.fanfare();
    } else {
      none = true; head = "プロからの声はかからなかった";
      quote = br === "18" ? "大学で4年間、もう一度挑戦するか。それとも――" : "サッカー人生に、区切りをつけるときが来た。";
      Sound.sad();
    }
    sc.className = "f-scout" + (none ? " none" : "");
    sc.innerHTML = `<div class="s-head">${esc(head)}</div><div class="s-quote">${esc(quote)}</div>`;

    const box = $("f-opts"); box.innerHTML = "";
    info.opts.forEach(o => {
      const b = document.createElement("button");
      b.className = "opt" + (o.scout ? " scout" : "") + (o.pro ? " pro" : "") + (o.id === "quit" ? " quit" : "");
      b.innerHTML = `<div class="opt-label">${esc(o.label)}</div><div class="opt-tags">${o.tags.map(t => `<span>${esc(t)}</span>`).join("")}</div><div class="opt-go">${o.id === "quit" ? "" : "選ぶ ›"}</div>`;
      b.addEventListener("click", () => pickOption(o, b));
      box.appendChild(b);
    });
    $("f-cap").textContent = br === "jh" || br === "hs" ? (info.opts.length > 1 ? "どちらを選んでも、プロへの道はある" : "")
      : br === "18" ? "新人Jリーガーの約半分は大卒。大学からの道もある。" : "";
    show("screen-fork");
  }
  let picking = false;
  async function pickOption(o, b) {
    if (picking) return;
    Sound.click();
    // やめるときは、もう一度押して確定（confirm() は Artifact の中で使えないので画面で確かめる）
    if (o.id === "quit" && b && !b.classList.contains("armed")) {
      b.classList.add("armed");
      b.querySelector(".opt-label").textContent = "もう一度押すと、サッカーをやめる";
      return;
    }
    picking = true;
    E.choose(L, o.id);
    picking = false;
    if (L.stage === "pro") return goPro();
    if (L.stage === "done") return showResult();
    // 新しい環境
    $("stats").querySelectorAll(".reel").forEach(r => { r.className = "reel"; r.textContent = "-"; });
    renderAll(false);
    setMsg(`${E.teamLabel(L)}での1年目が始まる`);
    show("screen-game");
  }

  /* ---------- プロ ---------- */
  let proSkip = false;
  async function goPro() {
    const P = E.proCareer(L);
    const first = P.seasons[0];
    $("p-title").textContent = `${P.from}で ${first.club} に加入`;
    $("p-sub").textContent = `${first.league}・${L.posName || E.POS[L.pos].name}・背番号${L.pos === "GK" ? 21 : 14 + Math.floor(Math.random() * 20)}`;
    $("p-col").textContent = L.pos === "GK" ? "完封" : "得点";
    $("p-rows").innerHTML = ""; $("p-sum").textContent = "";
    const btn = $("btn-pro-next"); btn.disabled = true;
    show("screen-pro");
    Sound.fanfare();
    proSkip = false;
    const wrap = document.querySelector(".p-table-wrap");
    for (const s of P.seasons) {
      const tr = document.createElement("tr");
      const extra = [s.caps ? `日本代表 ${s.caps}試合` : "", s.note].filter(Boolean).join("・");
      tr.innerHTML = `<td>${s.age}歳</td><td><span class="lg lg-${s.league}">${s.league}</span><span class="club">${esc(s.club)}</span></td><td class="n">${s.games}</td><td class="n">${L.pos === "GK" ? s.cs : s.goals}</td><td class="note">${esc(extra)}</td>`;
      $("p-rows").appendChild(tr);
      wrap.scrollTop = wrap.scrollHeight;
      if (s.caps) Sound.fanfare(); else Sound.stop(Math.min(5, Math.floor(s.games / 8)));
      if (!proSkip) await sleep(420);
    }
    const T = P.tot;
    $("p-sum").textContent = `プロ${P.years}年 通算${T.games}試合${L.pos === "GK" ? `・完封${T.cs}` : `・${T.goals}得点`}${P.caps ? `・日本代表${P.caps}試合` : ""} ／ ${P.retireAge}歳で引退`;
    btn.disabled = false;
  }
  $("screen-pro").addEventListener("click", e => { if (e.target.id !== "btn-pro-next") proSkip = true; });
  $("btn-pro-next").addEventListener("click", () => showResult());

  /* ---------- 結果 ---------- */
  let lastResult = null;
  function showResult() {
    const r = E.result(L);
    lastResult = r;
    const best = store.get("best", null);
    if (!best || r.rank < best.rank) store.set("best", { title: r.title, rank: r.rank });
    const statsHtml = L.stats.map((s, i) => `<span>${s[1]}<b style="color:${E.gradeOf(L.vals[i])[2]}">${L.vals[i]}</b></span>`).join("");
    $("card").className = "card tier-" + r.tier;
    $("card").innerHTML = `
      <div class="c-top"><span>⚽ サッカー人生スロット　${lifeNo}回目の人生</span><span class="c-tier">${r.tier}</span></div>
      <div class="c-name">${esc(L.name)}　${r.posName}</div>
      <div class="c-title">${esc(r.title)}</div>
      <div class="c-nums">
        <div><div class="t-label">総合</div><div class="t-num">${r.total}</div></div>
        <div><div class="t-label">同学年 50,000人中</div><div class="r-num">${fmt(r.rank)}<small>位</small></div></div>
      </div>
      ${r.stat ? `<div class="c-stat">${r.stat.map(s => `<div><b>${fmt(s[1])}</b><small>${s[0]}</small></div>`).join("")}</div>` : ""}
      <div class="c-hist">${r.hist.map(h => `<div><b>${h[0]}</b><span>${esc(h[1])}<small>${esc(h[2])}</small></span></div>`).join("")}</div>
      <div class="c-stats6">${statsHtml}</div>
      <div class="c-foot"><span>素質 設定${r.talent}</span><span>成長の型 ${r.gtype}</span><span>${esc(r.end)}</span></div>`;
    $("again-count").textContent = `${lifeNo + 1}回目の人生へ`;
    setShareLink(r);
    show("screen-result");
    if (r.tier === "UR" || r.tier === "SSR") Sound.fanfare();
  }
  $("btn-again").addEventListener("click", () => { refreshStartFoot(); show("screen-start"); });
  // 𝕏 の投稿画面へのリンク（window.open は Artifact の中で使えないので、ふつうのリンクにする）
  function setShareLink(r) {
    let inFrame = true;
    try { inFrame = window.top !== window.self; } catch (e) { inFrame = true; }
    const url = !inFrame && /^https?:/.test(location.href) ? " " + location.href.split(/[?#]/)[0] : "";
    $("btn-share").href = "https://x.com/intent/post?text=" + encodeURIComponent(r.share + url);
  }
  // 画像は画面に出して、長押し・右クリックで保存してもらう（ダウンロードは Artifact の中で使えない）
  $("btn-save").addEventListener("click", () => {
    if (!lastResult) return;
    $("card-img").src = drawCard(lastResult).toDataURL("image/png");
    $("modal-image").classList.add("show");
  });

  // 画像（1080×1350）
  function drawCard(r) {
    const cv = $("share-canvas"), c = cv.getContext("2d"), W = 1080, H = 1350;
    const F = "'Noto Sans JP', 'Hiragino Sans', 'Yu Gothic', sans-serif", N = "'Rajdhani', " + F;
    const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#1d4632"); g.addColorStop(1, "#0b1f17");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 140) { c.fillStyle = "rgba(255,255,255,.025)"; c.fillRect(0, y, W, 70); }
    const TC = { N: "#5a7366", R: "#4b9be8", SR: "#c94ae0", SSR: "#f6c544", UR: null };
    if (r.tier === "UR") { const rg = c.createLinearGradient(0, 0, W, 0); ["#ff4d6d", "#ffb340", "#ffe24a", "#4be37c", "#46b5ff", "#9a6bff"].forEach((col, i) => rg.addColorStop(i / 5, col)); c.strokeStyle = rg; }
    else c.strokeStyle = TC[r.tier];
    c.lineWidth = 16; c.strokeRect(8, 8, W - 16, H - 16);
    const text = (t, x, y, size, color, font, align, weight) => { c.font = `${weight || 900} ${size}px ${font || F}`; c.fillStyle = color || "#f3f7f4"; c.textAlign = align || "left"; c.fillText(t, x, y); };
    text(`⚽ サッカー人生スロット　${lifeNo}回目の人生`, 70, 110, 34, "#a9bcb1", F, "left", 700);
    c.fillStyle = TC[r.tier] || "#f6c544"; c.fillRect(W - 210, 70, 140, 56);
    text(r.tier, W - 140, 114, 44, r.tier === "SSR" || r.tier === "UR" ? "#3a2900" : "#fff", N, "center", 700);
    text(`${L.name}　${r.posName}`, 70, 200, 40, "#a9bcb1", F, "left", 700);
    let size = 96; c.font = `900 ${size}px ${F}`; while (c.measureText(r.title).width > W - 140 && size > 50) { size -= 4; c.font = `900 ${size}px ${F}`; }
    text(r.title, 70, 310, size);
    c.fillStyle = "rgba(0,0,0,.28)"; c.fillRect(70, 360, 380, 190); c.fillRect(470, 360, 540, 190);
    text("総合", 100, 410, 30, "#a9bcb1", F, "left", 700); text(String(r.total), 100, 525, 110, "#fff", N, "left", 700);
    text("同学年 50,000人中", 500, 410, 30, "#a9bcb1", F, "left", 700);
    text(fmt(r.rank), 500, 520, 96, "#fff", N, "left", 700);
    c.font = `700 96px ${N}`; const rw = c.measureText(fmt(r.rank)).width; text("位", 510 + rw, 520, 36, "#fff", F, "left", 700);
    let y = 610;
    if (r.stat) {
      r.stat.forEach((s, i) => { const x = 70 + i * 320; c.fillStyle = "rgba(0,0,0,.28)"; c.fillRect(x, y, 300, 130); text(fmt(s[1]), x + 150, y + 82, 64, "#fff", N, "center", 700); text(s[0], x + 150, y + 118, 26, "#a9bcb1", F, "center", 700); });
      y += 170;
    }
    r.hist.forEach(h => {
      c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(70, y, W - 140, 2);
      text(h[0], 70, y + 52, 32, "#36d27a"); text(h[1], 170, y + 52, 32, "#f3f7f4", F, "left", 700);
      text(h[2], 170, y + 92, 26, "#a9bcb1", F, "left", 500);
      y += 112;
    });
    text(`素質 設定${r.talent}　成長の型 ${r.gtype}　${r.end}`, 70, H - 70, 30, "#a9bcb1", F, "left", 700);
    return cv;
  }

  /* ---------- モーダル ---------- */
  $("m-facts").innerHTML = D.FACTS.map(f => `<tr><td>${esc(f[0])}<small>${esc(f[2])}</small></td><td>${esc(f[1])}</td></tr>`).join("");
  $("m-sources").innerHTML = D.SOURCES.map(s => `<li>${esc(s[0])}<br><a href="${esc(s[1])}" target="_blank" rel="noopener">${esc(s[1])}</a></li>`).join("");
  document.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => $(b.dataset.open).classList.add("show")));
  document.querySelectorAll(".modal").forEach(m => m.addEventListener("click", e => { if (e.target === m || e.target.hasAttribute("data-close")) m.classList.remove("show"); }));

  // 動作確認用: ?debug を付けると window.__game.L で今の人生を触れる
  if (new URLSearchParams(location.search).has("debug")) window.__game = { get L() { return L; } };

  updateStartNote();
  refreshStartFoot();
})();
