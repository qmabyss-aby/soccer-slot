// 確率の検証: node tools/check.js [人数]
// js/tables.js を使って1人ずつ最後まで遊ばせ、進路の割合を現実の目標と比べる。
"use strict";
global.SOCCER_TABLES = require("../js/tables.js");
const E = require("../js/engine.js");
const D = require("../js/data.js");
E.setTables(global.SOCCER_TABLES);

const N = Number(process.argv[2]) || 100000;
const rng = E.createRng(777);
const POS_W = [["FW", 0.27], ["MF", 0.32], ["DF", 0.32], ["GK", 0.09]];
const pickPos = () => { let u = rng(); for (const [p, w] of POS_W) { u -= w; if (u < 0) return p; } return "MF"; };
const P = D.POLICY;
const policy = {
  choose(L, info) {
    const ids = info.opts.map(o => o.id);
    if (info.br === "jh") return ids.includes("jy") && rng() < P.acceptJy ? "jy" : "jhs";
    if (info.br === "hs") return ids.includes("yth") && rng() < (L.jh === "jy" ? P.acceptYthFromJy : P.acceptYth) ? "yth" : "hs";
    if (info.br === "18") {
      if (ids.includes("pro:0")) return rng() < P.acceptPro18 ? "pro:0" : "uni";
      if (L.hs === "yth") return rng() < P.uniFromYth ? "uni" : "quit";
      return rng() < P.uniFromHs(L.snap["18"].pct) ? "uni" : "quit";
    }
    return ids.includes("pro:0") ? "pro:0" : "quit";
  },
};
const c = { jy: 0, yth: 0, uni: 0, pro: { 高卒: 0, ユース昇格: 0, 大卒: 0 }, league: { J1: 0, J2: 0, J3: 0 }, abroad: 0, caps: 0, j1: 0, retire: [], years: [], games0: 0, titles: {}, tiers: {} };
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const L = E.simulate({ pos: pickPos(), rng, policy });
  if (L.jh === "jy") c.jy++;
  if (L.hs === "yth") c.yth++;
  if (L.snap["22"]) c.uni++;
  if (L.pro) {
    const p = L.pro;
    c.pro[p.from]++; c.league[p.seasons[0].league]++;
    if (p.everAbroad) c.abroad++; if (p.caps) c.caps++; if (p.tot.j1) c.j1++;
    if (!p.tot.games) c.games0++;
    c.retire.push(p.retireAge); c.years.push(p.years);
  }
  const r = E.result(L);
  c.titles[r.title] = (c.titles[r.title] || 0) + 1;
  c.tiers[r.tier] = (c.tiers[r.tier] || 0) + 1;
}
const per = x => (x / N * 50000).toFixed(1);
const pros = c.retire.length;
const avg = a => (a.reduce((s, x) => s + x, 0) / Math.max(1, a.length)).toFixed(1);
console.log(`${N.toLocaleString()} 人 (${((Date.now() - t0) / 1000).toFixed(1)}秒)  ※ 5万人あたりに換算`);
console.log(`ジュニアユース ${per(c.jy)} 人 (${(c.jy / N * 100).toFixed(2)}%)   目標 約1,000〜1,500`);
console.log(`ユース         ${per(c.yth)} 人 (${(c.yth / N * 100).toFixed(2)}%)   目標 約1,200`);
console.log(`大学サッカー   ${per(c.uni)} 人 (${(c.uni / N * 100).toFixed(2)}%)   目標 約4,500〜5,000`);
console.log(`プロ 合計      ${per(pros)} 人 → ${Math.round(N / pros)}人に1人   目標 約175人（約290人に1人）`);
console.log(`  高卒 ${per(c.pro["高卒"])} (目標 24×0.8)  ユース昇格 ${per(c.pro["ユース昇格"])} (目標 56×0.8)  大卒 ${per(c.pro["大卒"])} (目標 95＋α)`);
console.log(`  加入: J1 ${c.league.J1} / J2 ${c.league.J2} / J3 ${c.league.J3}`);
console.log(`  平均引退年齢 ${avg(c.retire)} 歳 (目標 約26)  平均在籍 ${avg(c.years)} 年`);
console.log(`  J1出場あり ${(c.j1 / pros * 100).toFixed(0)}%  海外 ${(c.abroad / pros * 100).toFixed(1)}%  代表 ${(c.caps / pros * 100).toFixed(1)}% (${per(c.caps)}人/学年)  公式戦出場なし ${(c.games0 / pros * 100).toFixed(0)}%`);
console.log("レア度", Object.fromEntries(Object.entries(c.tiers).map(([k, v]) => [k, (v / N * 100).toFixed(3) + "%"])));
console.log("称号", Object.entries(c.titles).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / N * 100).toFixed(3)}%`).join(" / "));

// 現実の範囲から大きく外れていたら失敗にする（GitHub Actions で公開を止めるため）
const proPer = pros / N * 50000;
const bad = [];
if (proPer < 120 || proPer > 230) bad.push(`プロの人数 ${proPer.toFixed(0)}人/5万人（120〜230人の範囲外）`);
if (c.yth / N < 0.015 || c.yth / N > 0.035) bad.push(`ユースの割合 ${(c.yth / N * 100).toFixed(2)}%（1.5〜3.5%の範囲外）`);
if (bad.length) { console.error("NG: " + bad.join(" / ")); process.exitCode = 1; } else console.log("OK: 現実の範囲内です");
