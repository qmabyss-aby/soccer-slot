// 確率表を作る: node tools/build_tables.js [人数]
// 同学年をまるごとシミュレーションして、学年ごとの能力の分布・スカウトやプロの境目を決め、js/tables.js に書き出す。
// 境目は「現実の人数」に合うように決める（数字の出典は js/data.js / PLAN.md）。
"use strict";
const fs = require("fs");
const path = require("path");
const E = require("../js/engine.js");
const D = require("../js/data.js");

const N = Number(process.argv[2]) || 300000;
const rng = E.createRng(20261204);
const POS_W = [["FW", 0.27], ["MF", 0.32], ["DF", 0.32], ["GK", 0.09]];
const pickPos = () => { let u = rng(); for (const [p, w] of POS_W) { u -= w; if (u < 0) return p; } return "MF"; };

const T = { hist: { FW: {}, MF: {}, DF: {}, GK: {} }, th: { league: {} }, uniShare: 0.1 };
E.setTables(T);

function buildHist(key, lives) {
  for (const pos of Object.keys(T.hist)) {
    const xs = lives.filter(L => L.pos === pos).map(E.score);
    if (!xs.length) continue;
    const step = 0.5, lo = Math.floor(Math.min(...xs)), hi = Math.max(...xs);
    const c = new Array(Math.floor((hi - lo) / step) + 1).fill(0);
    for (const x of xs) c[Math.floor((x - lo) / step)]++;
    T.hist[pos][key] = { lo, step, n: xs.length, c };
  }
}
// 上から count 人目のスコア
function topK(scores, count) {
  const s = scores.slice().sort((a, b) => b - a);
  const k = Math.max(1, Math.round(count));
  return s[Math.min(s.length - 1, k - 1)];
}
const P = D.POLICY;

console.log(`${N.toLocaleString()} 人で計算します`);
const lives = [];
for (let i = 0; i < N; i++) lives.push(E.newLife({ pos: pickPos(), rng }));

// 小1〜高3
for (let y = 0; y < 12; y++) {
  for (const L of lives) E.applyGains(L, E.rollYear(L));
  buildHist("c" + (y + 1), lives);
  const groups = {};
  for (const L of lives) (groups[E.envAt(L, y)] = groups[E.envAt(L, y)] || []).push(L);
  for (const [env, g] of Object.entries(groups)) buildHist(env + "_" + (y + 1), g);
  for (const L of lives) E.endYear(L);

  if (y === 5) {   // 中学への分かれ道: ジュニアユースのスカウト
    const sc = lives.map(L => E.scoutScore(L, "jh"));
    T.th.jy = topK(sc, N * D.TARGET.jyOffer);
    for (const L of lives) { const info = E.prepareBranch(L); E.choose(L, L.offer.jy && rng() < P.acceptJy ? "jy" : "jhs"); }
  }
  if (y === 8) {   // 高校への分かれ道: ユースのスカウト
    const sc = lives.map(L => E.scoutScore(L, "hs"));
    T.th.yth = topK(sc, N * D.TARGET.ythOffer);
    for (const L of lives) { E.prepareBranch(L); E.choose(L, L.offer.yth && rng() < (L.jh === "jy" ? P.acceptYthFromJy : P.acceptYth) ? "yth" : "hs"); }
  }
}
// 18歳: プロのオファー
{
  const hs = lives.filter(L => L.hs === "hs"), yth = lives.filter(L => L.hs === "yth");
  T.th.pro_hs = topK(hs.map(L => E.scoutScore(L, "18")), N * D.TARGET.proHs);
  T.th.pro_yth = topK(yth.map(L => E.scoutScore(L, "18")), N * D.TARGET.proYth);
  for (const [g, list] of [["hs", hs], ["yth", yth]]) {
    const m = list.map(L => E.scoutScore(L, "18") - T.th["pro_" + g]).filter(x => x >= 0);
    const sh = D.LEAGUE_SPLIT[g];
    T.th.league[g] = [topK(m, m.length * sh[0]), topK(m, m.length * (sh[0] + sh[1]))];
  }
  for (const L of lives) {
    const info = E.prepareBranch(L);
    let id = "quit";
    if (L.offer.pro18) id = rng() < P.acceptPro18 ? "pro:0" : "uni";
    else if (L.hs === "yth") id = rng() < P.uniFromYth ? "uni" : "quit";
    else id = rng() < P.uniFromHs(L.snap["18"].pct) ? "uni" : "quit";
    E.choose(L, id);
  }
}
// 大学
const uni = lives.filter(L => L.stage === "uni");
T.uniShare = uni.length / N;
for (let k = 0; k < 4; k++) {
  for (const L of uni) E.applyGains(L, E.rollYear(L));
  buildHist("u" + (k + 1), uni);
  for (const L of uni) E.endYear(L);
}
{
  T.th.pro_uni = topK(uni.map(L => E.scoutScore(L, "22")), N * D.TARGET.proUni);
  const m = uni.map(L => E.scoutScore(L, "22") - T.th.pro_uni).filter(x => x >= 0);
  const sh = D.LEAGUE_SPLIT.uni;
  T.th.league.uni = [topK(m, m.length * sh[0]), topK(m, m.length * (sh[0] + sh[1]))];
}
T.meta = { n: N, built: new Date().toISOString().slice(0, 10) };

const round = o => JSON.stringify(o, (k, v) => typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 10000) / 10000 : v);
const out = `// 自動生成: node tools/build_tables.js （手で直さない）
(function (r) { var T = ${round(T)};
  if (typeof module !== "undefined" && module.exports) module.exports = T; if (r) r.SOCCER_TABLES = T; })(typeof window !== "undefined" ? window : globalThis);
`;
fs.writeFileSync(path.join(__dirname, "..", "js", "tables.js"), out);
console.log("th", T.th, "uniShare", T.uniShare.toFixed(4));
console.log("js/tables.js を書き出しました", (out.length / 1024).toFixed(0) + "KB");
