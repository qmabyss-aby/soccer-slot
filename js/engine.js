/* サッカー人生スロット: 画面を持たない計算部分
 * ブラウザでは window.SoccerEngine、Node では require() で使う。
 * 乱数はすべて L.rng() を通す（tools/build_tables.js で再現できるように）。
 */
(function (root) {
  "use strict";

  /* ---------- 決まりごと ---------- */
  const STATS = {
    fp: [["spd", "スピード"], ["sta", "スタミナ"], ["phy", "フィジカル"], ["tec", "テクニック"], ["sht", "シュート"], ["hed", "ヘディング"]],
    gk: [["spd", "スピード"], ["sta", "スタミナ"], ["phy", "フィジカル"], ["tec", "テクニック"], ["sav", "セービング"], ["coa", "コーチング"]],
  };
  // 総合の重み（ポジションごと）
  const POS = {
    FW: { name: "フォワード", role: "fp", w: [0.22, 0.10, 0.13, 0.17, 0.28, 0.10], key: 4 },
    MF: { name: "ミッドフィルダー", role: "fp", w: [0.15, 0.22, 0.10, 0.30, 0.13, 0.10], key: 3 },
    DF: { name: "ディフェンダー", role: "fp", w: [0.17, 0.15, 0.25, 0.13, 0.05, 0.25], key: 2 },
    GK: { name: "ゴールキーパー", role: "gk", w: [0.10, 0.05, 0.17, 0.13, 0.35, 0.20], key: 4 },
  };
  const COHORT = 50000;   // 同学年のサッカー選手（JFA 第2種 150,750人 ÷ 3学年）
  const YEARS = ["小学1年", "小学2年", "小学3年", "小学4年", "小学5年", "小学6年", "中学1年", "中学2年", "中学3年", "高校1年", "高校2年", "高校3年"];
  const TYPES = ["早熟", "普通", "晩成"];
  const GRADES = [[90, "S", "#ff4fb8"], [80, "A", "#c94ae0"], [70, "B", "#e8402e"], [60, "C", "#f08018"], [50, "D", "#e0b400"], [40, "E", "#3fae4a"], [20, "F", "#3d9be0"], [0, "G", "#8e9bb0"]];

  // スロットの段階: 灰 青 緑 赤 金 虹
  const TIER_NAMES = ["灰", "青", "緑", "赤", "金", "虹"];
  const BASE = [12, 44, 28, 11, 4, 1];
  const LO = [0, 1, 3, 5, 8, 12], HI = [0, 2, 4, 7, 11, 18];
  const TAL_P = [0.25, 0.30, 0.25, 0.13, 0.05, 0.02];          // 素質（設定1〜6）の出やすさ
  const TAL_M = [0.80, 0.91, 1.00, 1.10, 1.22, 1.36];          // 素質の伸び倍率
  const TYPE_P = [0.25, 0.5, 0.25];
  // 年代の伸び（小1〜高3, 大1〜大4）
  const STAGE_MUL = [0.75, 0.75, 0.75, 0.75, 0.75, 0.75, 1.15, 1.15, 1.15, 1.05, 1.05, 1.05, 1.0, 0.97, 0.94, 0.92];
  // 成長期RUSHに入る確率（早熟/普通/晩成 × 16年）
  const RUSH_IN = [
    [.03, .03, .12, .12, .25, .25, .15, .15, .15, .05, .05, .05, .02, .02, .02, .02],
    [.01, .01, .04, .04, .12, .12, .28, .28, .28, .12, .12, .12, .05, .05, .04, .04],
    [0, 0, .02, .02, .05, .05, .15, .15, .15, .30, .30, .30, .20, .20, .15, .15]];

  // 環境ごとの伸び（アカデミーは伸びるが、試合に出ないと伸び止まる）
  const ENV = {
    es: { name: "サッカースクール", mul: 1.0 },
    jhs: { name: "中学のサッカー部", mul: 1.0, play: 1.05 },
    jy: { name: "Jリーグジュニアユース", mul: 1.15, sit: 1.0, rookie: 1.08 },
    hs: { name: "高校のサッカー部", mul: 1.0, play: 1.05 },
    yth: { name: "Jリーグユース", mul: 1.20, sit: 1.0, rookie: 1.08 },
    uni: { name: "大学のサッカー部", mul: 1.0, play: 1.05 },
  };
  // 立場の境目（チームの中での位置がこれ以上なら）。添字 = 最上級生まであと何年（0=最上級生）
  const ROLE_TH = {
    club: { star: [0.92, 0.97, 0.995], reg: [0.45, 0.70, 0.88], bench: [0.20, 0.45, 0.70] },
    acad: { star: [0.90, 0.96, 0.99], reg: [0.45, 0.72, 0.90], bench: [0.15, 0.40, 0.65] },
    uni: { star: [0.95, 0.975, 0.99, 0.997], reg: [0.72, 0.82, 0.90, 0.96], bench: [0.40, 0.55, 0.70, 0.85] },
  };
  const KIND_FP = { rookie: "スクール生", star: "エース", reg: "レギュラー", bench: "ベンチ入り", stand: "ベンチ外" };
  const KIND_GK = { rookie: "スクール生", star: "守護神", reg: "正GK", bench: "控えGK", stand: "ベンチ外" };
  const ROLE_BONUS = { star: 0.25, reg: 0.10, bench: -0.15, stand: -0.45, rookie: 0 };

  // 大会: [チーム数, 全国出場数, 大会名]
  const TOURS = {
    es: [8000, 48, "全日本U-12選手権"],
    jhs: [6500, 32, "全国中学校サッカー大会"],
    jy: [1500, 48, "日本クラブユース選手権(U-15)"],
    hs: [3800, 48, "全国高校サッカー選手権"],
    yth: [300, 32, "日本クラブユース選手権(U-18)"],
    uni: [300, 24, "全日本大学サッカー選手権"],
  };
  const TOUR_BASE = { es: 0, jhs: 0, jy: 0.4, hs: 0, yth: 0.3, uni: 0 };
  const TOUR_BONUS = [0.45, 0.38, 0.3, 0.22, 0.12, 0.04, 0, -0.04];

  // 架空のクラブ
  const CLUBS = {
    J1: ["北嶺スノウズ", "奥羽ホークス", "常陸ブレイズ", "武蔵ユナイテッド", "湘南マリナーズ", "駿河オレンジーズ", "尾張グランパス天", "浪速ファルコンズ", "神戸港シーガルズ", "瀬戸内ウェーブ", "博多ブレイブス", "肥後ボルケーノ"],
    J2: ["道央ベアーズ", "陸奥ブルーム", "上州レッドウルフ", "房総ドルフィンズ", "多摩ヴェルデ", "甲斐フジヤマ", "信州アルプス", "加賀ブルーフォックス", "近江レイクス", "吉備ピーチーズ", "伊予サンライズ", "薩摩ストーム"],
    J3: ["函館ポートFC", "岩手ノーザンズ", "会津タイガース", "下野ストーンズ", "秩父マウンテン", "伊豆オーシャン", "越後ライスFC", "紀州ウメッツ", "因幡サンドFC", "土佐ホエールズ", "日向ドリームス", "琉球コーラルズ"],
  };
  const ABROAD = ["ベルギー1部", "オランダ1部", "ポルトガル1部", "ドイツ2部", "スコットランド1部", "ドイツ1部", "スペイン1部", "イングランド2部", "フランス1部", "イングランド1部"];

  const SEI = ["佐藤", "鈴木", "高橋", "田中", "伊藤", "渡辺", "山本", "中村", "小林", "加藤", "吉田", "山田", "松本", "井上", "木村", "清水", "斎藤", "山口", "池田", "橋本"];
  const MEI = ["陽翔", "蓮", "湊", "悠真", "大和", "颯太", "樹", "陸", "翔", "健太", "大翔", "蒼", "律", "朝陽", "悠人", "一輝", "拓海", "航", "颯", "晴"];

  /* ---------- 小さな道具 ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sigm = x => 1 / (1 + Math.exp(-x));
  const rnd = (L, a, b) => a + Math.floor(L.rng() * (b - a + 1));
  const pick = (L, a) => a[Math.floor(L.rng() * a.length)];
  const pickW = (L, w) => { let s = 0; for (const x of w) s += x; let u = L.rng() * s; for (let i = 0; i < w.length; i++) { u -= w[i]; if (u < 0) return i; } return w.length - 1; };
  const gauss = L => { let u = L.rng(); if (u < 1e-12) u = 1e-12; return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * L.rng()); };
  // 標準正規分布の累積と逆関数
  function Phi(x) {
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const d = 0.3989423 * Math.exp(-x * x / 2);
    const q = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - q : q;
  }
  function invPhi(p) {
    p = clamp(p, 1e-9, 1 - 1e-9);
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425;
    let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  function createRng(seed) {
    let a = Number(seed) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  let seedCount = 0;
  const autoSeed = () => ((Date.now() ^ Math.floor((typeof performance !== "undefined" ? performance.now() : 0) * 1000)) + Math.imul(++seedCount, 0x9E3779B1)) >>> 0;

  /* ---------- 確率表（tools/build_tables.js が作る） ---------- */
  let T = (root && root.SOCCER_TABLES) || null;
  function setTables(t) { T = t; }
  function getTables() { return T; }
  const cumCache = new WeakMap();
  function tablePct(pos, key, s) {
    const H = T && T.hist && T.hist[pos] && T.hist[pos][key];
    if (!H || !H.n) return null;
    let cum = cumCache.get(H);
    if (!cum) { cum = new Float64Array(H.c.length + 1); for (let i = 0; i < H.c.length; i++) cum[i + 1] = cum[i] + H.c[i]; cumCache.set(H, cum); }
    const x = (s - H.lo) / H.step, i = Math.floor(x);
    if (i < 0) return 0.5 / H.n;
    if (i >= H.c.length) return 1 - 0.5 / H.n;
    return clamp((cum[i] + H.c[i] * (x - i)) / H.n, 0.5 / H.n, 1 - 0.5 / H.n);
  }

  /* ---------- 新しい人生 ---------- */
  function newLife(opt) {
    opt = opt || {};
    const pos = POS[opt.pos] ? opt.pos : "MF";
    const role = POS[pos].role;
    const rng = typeof opt.rng === "function" ? opt.rng : createRng(opt.rng == null ? autoSeed() : opt.rng);
    const L = { pos, role, rng };
    const stats = STATS[role];
    // 得意はポジションの要の能力になりやすい
    const good = rng() < 0.45 ? POS[pos].key : rnd(L, 0, 5);
    let bad = (good + rnd(L, 1, 5)) % 6;
    Object.assign(L, {
      name: opt.name || (pick(L, SEI) + " " + pick(L, MEI)),
      stats, vals: stats.map(() => rnd(L, 3, 8)),
      talent: pickW(L, TAL_P), gtype: pickW(L, TYPE_P), good, bad,
      coach: (rng() - 0.5) * 0.12,
      stage: "school", year: 0, uniYear: 0,
      jh: "jhs", hs: "hs", acad: null, kind: "rookie", rush: 0,
      snap: {}, tour: {}, luck: {}, offer: {}, choice: {}, pro: null, quit: null, peakZ: -9,
      counts: { gold: 0, rainbow: 0, rush: 0 },
      log: [],
    });
    return L;
  }

  /* ---------- 状態の読み取り ---------- */
  function score(L) { const w = POS[L.pos].w; let s = 0; for (let i = 0; i < 6; i++) s += L.vals[i] * w[i]; return s; }
  function total(L) { return Math.round(score(L)); }
  function gradeOf(v) { return GRADES.find(g => v >= g[0]); }

  // 学年 g（0〜11）のときの環境。0〜5 小学、6〜8 中学、9〜11 高校
  function envAt(L, g) { g = clamp(g, 0, 11); return g < 6 ? "es" : g < 9 ? L.jh : L.hs; }
  // いま回している年の環境
  function envKey(L) { return L.stage === "uni" ? "uni" : envAt(L, L.stage === "school" ? L.year : 11); }
  // 終えたばかりの年の環境（年の終わりの計算に使う）
  function doneEnv(L) { return L.stage === "uni" ? "uni" : envAt(L, L.stage === "school" ? L.year - 1 : 11); }
  // 同学年の中の位置（0〜1）
  function cohortPct(L) {
    if (L.stage === "uni" || (L.stage !== "school" && L.uniYear > 0)) {
      const p = tablePct(L.pos, "u" + Math.max(1, L.uniYear), score(L));
      const share = (T && T.uniShare) || 0.1;
      return p == null ? 0.9 : 1 - (1 - p) * share;
    }
    const p = tablePct(L.pos, "c" + clamp(L.year, 1, 12), score(L));
    return p == null ? 0.5 : p;
  }
  function cohortZ(L) { return invPhi(cohortPct(L)); }
  // 今いるチーム（環境）の中の位置
  function envPct(L) {
    const key = L.stage === "uni" ? "u" + Math.max(1, L.uniYear) : doneEnv(L) + "_" + clamp(L.year, 1, 12);
    const p = tablePct(L.pos, key, score(L));
    return p == null ? cohortPct(L) : p;
  }
  function cohortRank(L) {
    if (L.pro) return clamp(Math.round((1 - Phi(L.pro.peak)) * COHORT), 1, COHORT);
    return clamp(Math.round((1 - cohortPct(L)) * COHORT), 1, COHORT);
  }

  function stageLabel(L) {
    if (L.stage === "school") return YEARS[Math.min(11, L.year)];
    if (L.stage === "uni") return "大学" + Math.min(4, L.uniYear + 1) + "年";
    if (L.stage === "pro") return "プロ";
    return "引退";
  }
  function teamLabel(L) {
    if (L.stage === "uni") return ENV.uni.name;
    if (L.stage === "pro") return L.pro ? L.pro.club : "";
    const y = Math.min(L.year, 11), env = y < 6 ? "es" : y < 9 ? L.jh : L.hs;
    if ((env === "jy" || env === "yth") && L.acad) return `${L.acad.club} ${env === "jy" ? "U-15" : "U-18"}`;
    return ENV[env].name;
  }
  function kindLabel(L, k) { return ((L.role === "gk") ? KIND_GK : KIND_FP)[k || L.kind] || ""; }
  function yearsLeft(L) {
    if (L.stage === "school") return 12 - L.year;
    if (L.stage === "uni") return 4 - L.uniYear;
    return 0;
  }

  /* ---------- 1年ぶんの抽選 ---------- */
  function yearIndex(L) { return L.stage === "uni" ? 12 + L.uniYear : L.year; }
  function growMul(L) {
    const yi = yearIndex(L);
    let m = STAGE_MUL[Math.min(15, yi)];
    const e = ENV[envKey(L)];
    if (e.sit) m *= L.kind === "rookie" ? e.rookie : (L.kind === "reg" || L.kind === "star") ? e.mul : e.sit;
    else if (e.play) m *= (L.kind === "reg" || L.kind === "star") ? e.play : 1;
    return m;
  }
  function rollYear(L, force) {
    let rush = null;
    if (L.rush > 0) { if (L.rush < 4 && L.rng() < 0.6) { L.rush++; rush = "keep"; } else { L.rush = 0; rush = "end"; } }
    if (L.rush === 0 && (force === "rush" || (rush !== "end" && L.rng() < RUSH_IN[L.gtype][Math.min(15, yearIndex(L))]))) { L.rush = 1; rush = "in"; L.counts.rush++; }
    const m = TAL_M[L.talent] * growMul(L) * (L.rush ? 1.6 : 1);
    let tiers = L.vals.map((v, i) => {
      const mm = m * (i === L.good ? 1.25 : i === L.bad ? 0.8 : 1) * (v >= 85 ? 0.55 : v >= 70 ? 0.8 : 1);
      return pickW(L, BASE.map((w, k) => w * Math.pow(mm, k)));
    });
    if (typeof force === "number") { const j = rnd(L, 0, 5); tiers[j] = force; }
    const gains = tiers.map((t, i) => Math.max(0, Math.min(99 - L.vals[i], rnd(L, LO[t], HI[t]))));
    const best = Math.max(...tiers);
    if (best === 4) L.counts.gold++;
    if (best === 5) L.counts.rainbow++;
    return { tiers, gains, rush, best };
  }
  // 予告（強い当たりが来そうなとき光る。たまにガセ）
  function yokoku(L, o) {
    const r = L.rng(), b = o.best;
    if (b === 5) return r < 0.85 ? 5 : 4;
    if (b === 4) return r < 0.55 ? 4 : r < 0.7 ? 3 : 0;
    if (b === 3) return r < 0.2 ? 3 : 0;
    return r < 0.03 ? 4 : 0;
  }
  function applyGains(L, o) { for (let i = 0; i < 6; i++) L.vals[i] = clamp(L.vals[i] + (o.gains[i] || 0), 0, 99); }

  /* ---------- 1年の終わり ---------- */
  function calcKind(L) {
    let th, senior;
    if (L.stage === "uni") { th = ROLE_TH.uni; senior = 4 - L.uniYear; }
    else {
      const y = L.year;   // 終えた年数
      if (y <= 3) return "rookie";
      const st = y <= 6 ? 0 : y <= 9 ? 1 : 2, len = [6, 3, 3][st], g = y - [0, 6, 9][st];
      senior = len - g;
      const env = doneEnv(L);
      th = (env === "jy" || env === "yth") ? ROLE_TH.acad : ROLE_TH.club;
    }
    const k = Math.min(senior, th.reg.length - 1);
    const q = envPct(L) + L.coach;
    return q >= th.star[k] ? "star" : q >= th.reg[k] ? "reg" : q >= th.bench[k] ? "bench" : "stand";
  }

  // 大会の結果（チームの強さ = 環境 + 自分の貢献 + 運）
  function tournament(L, env) {
    const [N, nat, name] = TOURS[env];
    const playing = L.kind === "star" || L.kind === "reg";
    const self = clamp(invPhi(envPct(L)), -2, 3) * (playing ? 0.45 : 0.12) + (L.kind === "star" ? 0.3 : 0);
    const t = TOUR_BASE[env] + self + gauss(L);
    const tail = 1 - Phi(t / 1.15);
    const reg = env === "yth" || env === "jy" ? "地域予選" : env === "uni" ? "地域リーグ" : "県大会";
    const ladder = [[1 / N, "全国優勝"], [2 / N, "全国準優勝"], [4 / N, "全国ベスト4"], [8 / N, "全国ベスト8"], [nat / N, "全国大会出場"],
      [Math.min(0.2, nat * 6 / N), reg + "ベスト8"], [0.4, reg + "敗退"], [1, env === "uni" || env === "yth" ? "出場ならず" : "地区予選敗退"]];
    const rank = ladder.findIndex(x => tail <= x[0]);
    return { env, name, rank, label: ladder[rank][1], national: rank <= 4 };
  }

  // 背番号
  function uniformNumber(L) {
    const k = L.kind;
    if (k === "stand" || k === "rookie") return null;
    if (L.role === "gk") return k === "bench" ? pick(L, [12, 21, 22, 23]) : 1;
    if (k === "star") return L.pos === "DF" ? pick(L, [4, 5]) : L.pos === "MF" ? pick(L, [10, 7, 8]) : pick(L, [9, 10, 11]);
    if (k === "reg") return L.pos === "DF" ? pick(L, [2, 3, 4, 5, 6]) : L.pos === "MF" ? pick(L, [6, 7, 8, 14]) : pick(L, [9, 11, 13]);
    return rnd(L, 12, 25);
  }

  // 1年を締める。立場・大会・分かれ道の準備。画面に出す出来事を返す
  function endYear(L) {
    const ev = [];
    const prev = L.kind;
    if (L.stage === "school") L.year++; else if (L.stage === "uni") L.uniYear++;
    L.kind = calcKind(L);
    if (L.kind !== prev && L.kind !== "rookie") {
      const up = ["stand", "bench", "reg", "star"];
      const msg = up.indexOf(L.kind) > up.indexOf(prev) ? `${kindLabel(L)}に昇格！` : `${kindLabel(L)}に…`;
      if (prev !== "rookie" || L.kind !== "stand") ev.push({ type: "kind", text: msg, good: up.indexOf(L.kind) > up.indexOf(prev) });
    }
    L.peakZ = Math.max(L.peakZ, cohortZ(L));
    const br = atBranch(L);
    if (br) {
      const env = doneEnv(L);
      const tr = tournament(L, env);
      L.tour[br] = tr;
      L.snap[br] = { kind: L.kind, pct: cohortPct(L), total: total(L), env, num: uniformNumber(L) };
      L.luck[br] = gauss(L) * 0.25;
      ev.push({ type: "tour", text: `${tr.name}：${tr.label}`, good: tr.national, tour: tr });
    }
    return ev;
  }

  /* ---------- 分かれ道 ---------- */
  function atBranch(L) {
    let br = null;
    if (L.stage === "school") br = L.year === 6 ? "jh" : L.year === 9 ? "hs" : L.year === 12 ? "18" : null;
    else if (L.stage === "uni") br = L.uniYear === 4 ? "22" : null;
    return br && !L.choice[br] ? br : null;   // 選んだあとは分かれ道ではない
  }
  // スカウトの評価 = 同学年の中の位置 + 立場 + 大会 + 運
  function scoutScore(L, br) {
    const s = L.snap[br];
    let v = invPhi(s.pct) + ROLE_BONUS[s.kind] + TOUR_BONUS[L.tour[br].rank] + (L.luck[br] || 0);
    if (br === "hs" && L.jh === "jy") v += 0.35;   // ジュニアユースからの昇格
    return v;
  }
  function proGroup(L, br) { return br === "22" ? "uni" : L.hs === "yth" ? "yth" : "hs"; }
  // スカウトやオファーを決める（T.th が必要）
  function prepareBranch(L) {
    const br = atBranch(L); if (!br || !T || !T.th) return null;
    const s = scoutScore(L, br), th = T.th;
    const anyClub = () => { const lg = pick(L, ["J1", "J2", "J3"]); return { club: pick(L, CLUBS[lg]), league: lg }; };
    if (br === "jh") { L.offer.jy = s >= th.jy; if (L.offer.jy) L.offer.jyClub = anyClub(); }
    if (br === "hs") { L.offer.yth = s >= th.yth; if (L.offer.yth) L.offer.ythClub = L.jh === "jy" && L.acad ? L.acad : anyClub(); }
    if (br === "18" || br === "22") {
      const g = proGroup(L, br), need = th["pro_" + g];
      if (s >= need) {
        const margin = s - need, lm = th.league[g];
        const league = margin >= lm[0] ? "J1" : margin >= lm[1] ? "J2" : "J3";
        // ユースの選手は、まず自分のクラブのトップチームから
        const own = g === "yth" && L.acad;
        const clubs = [own ? L.acad.club : pick(L, CLUBS[league])];
        // 上のほうの評価なら、もう1クラブから声がかかる
        if (margin >= lm[1] && L.rng() < 0.5) { const l2 = league === "J1" ? "J2" : "J3"; clubs.push(pick(L, CLUBS[l2])); }
        L.offer["pro" + br] = clubs.map((c, i) => ({ club: c, league: i === 0 ? (own ? L.acad.league : league) : (league === "J1" ? "J2" : "J3") }));
      } else L.offer["pro" + br] = null;
    }
    return branchInfo(L);
  }
  function branchInfo(L) {
    const br = atBranch(L); if (!br) return null;
    const pct = L.snap[br].pct, top = Math.max(0.1, (1 - pct) * 100);
    const opts = [];
    if (br === "jh") {
      if (L.offer.jy) opts.push({ id: "jy", label: `${L.offer.jyClub.club} U-15`, tags: ["伸び◎", "試合に出にくい", "仲間は全員エリート"], scout: true });
      opts.push({ id: "jhs", label: "中学のサッカー部", tags: ["伸びふつう", "レギュラーになりやすい", "試合で伸びる"] });
    } else if (br === "hs") {
      if (L.offer.yth) opts.push({ id: "yth", label: `${L.offer.ythClub.club} U-18`, tags: ["伸び◎", "試合に出にくい", "トップ昇格の道"], scout: true });
      opts.push({ id: "hs", label: "高校のサッカー部", tags: ["伸びふつう", "選手権を目指す", "レギュラーになりやすい"] });
    } else if (br === "18") {
      (L.offer.pro18 || []).forEach((o, i) => opts.push({ id: "pro:" + i, label: `${o.club}（${o.league}）`, tags: [L.hs === "yth" && L.acad && o.club === L.acad.club ? "トップ昇格" : "高卒でプロ", o.league + "クラブ", "プロ契約"], pro: true }));
      opts.push({ id: "uni", label: "大学でサッカーを続ける", tags: ["4年間で伸ばす", "大卒でプロを目指す"] });
      opts.push({ id: "quit", label: "サッカーをやめる", tags: ["別の道へ"] });
    } else if (br === "22") {
      (L.offer.pro22 || []).forEach((o, i) => opts.push({ id: "pro:" + i, label: `${o.club}（${o.league}）`, tags: ["大卒でプロ", o.league + "クラブ", "プロ契約"], pro: true }));
      opts.push({ id: "quit", label: "サッカーをやめる", tags: ["社会人として新しい道へ"] });
    }
    return { br, opts, topPct: top };
  }
  function choose(L, id) {
    const br = atBranch(L); if (!br) return;
    L.choice[br] = id;
    if (br === "jh") { L.jh = id === "jy" ? "jy" : "jhs"; if (id === "jy") L.acad = L.jyClub = L.offer.jyClub; L.kind = "rookie"; return; }
    if (br === "hs") { L.hs = id === "yth" ? "yth" : "hs"; L.acad = id === "yth" ? L.offer.ythClub : null; L.kind = "rookie"; return; }
    if (id === "uni") { L.stage = "uni"; L.uniYear = 0; L.kind = "rookie"; return; }
    if (id === "quit") { L.stage = "done"; L.quit = br === "18" ? 18 : 22; return; }
    if (id.startsWith("pro:")) {
      const o = L.offer["pro" + br][Number(id.slice(4))];
      L.declined = false;
      L.stage = "pro";
      L.pro = { from: br === "22" ? "大卒" : L.hs === "yth" ? "ユース昇格" : "高卒", club: o.club, league: o.league, age: br === "22" ? 22 : 18 };
    }
  }

  /* ---------- プロ（簡易キャリア） ---------- */
  // 力は「同学年の中での z 値」で表す。Jのリーグごとの平均とばらつき
  const LEAGUE = { J3: 2.9, J2: 3.12, J1: 3.35, 海外: 3.7 };
  const LEAGUE_SD = 0.22;
  const PRO_GROW = [[20, 0.05], [23, 0.03], [25, 0.01], [27, 0.0], [29, -0.05], [31, -0.1], [99, -0.18]];
  function proCareer(L) {
    const P = L.pro, entryAge = P.age;
    let r = L.stage === "pro" && entryAge === 22 ? invPhi(1 - (1 - tablePct(L.pos, "u4", score(L))) * ((T && T.uniShare) || 0.1)) : cohortZ(L);
    r = Math.max(r, 2.55) + (L.luck.pro = gauss(L) * 0.12);
    let league = P.league, club = P.club, age = entryAge, strike = 0, caps = 0;
    const seasons = [];
    const tot = { games: 0, goals: 0, j1: 0, abroad: 0, cs: 0 };
    let maxLeague = league, everAbroad = false, retired = false, released = 0;
    P.peak = r;
    while (!retired && age < 41) {
      age++;
      // 成長と衰え
      const g = PRO_GROW.find(x => age <= x[0])[1];
      const tShift = L.gtype === 0 ? (age <= 23 ? 0.03 : -0.03) : L.gtype === 2 ? (age <= 23 ? -0.02 : age <= 30 ? 0.03 : 0) : 0;
      const dr = g + tShift + TAL_M[L.talent] * 0.03 - 0.03 + gauss(L) * 0.08;
      r += dr;
      for (let i = 0; i < 6; i++) L.vals[i] = clamp(Math.round(L.vals[i] + dr * 10 * (0.6 + L.rng() * 0.8)), 1, 99);
      P.peak = Math.max(P.peak, r);
      // 出場
      const z = (r - LEAGUE[league]) / LEAGUE_SD + gauss(L) * 0.6 + (seasons.length === 0 ? -0.5 : 0);
      const games = Math.round(38 * clamp(sigm(1.5 * z + 0.2) * 1.05 - 0.03, 0, 1));
      const rate = L.pos === "FW" ? 0.32 : L.pos === "MF" ? 0.1 : L.pos === "DF" ? 0.035 : 0;
      let goals = 0;
      if (rate) for (let k = 0; k < games; k++) if (L.rng() < rate * clamp(0.6 + 0.25 * z, 0.3, 1.6) * (league === "J3" ? 1.1 : 1)) goals++;
      const cs = L.pos === "GK" ? Math.round(games * clamp(0.22 + 0.04 * z + (league === "J1" ? -0.02 : 0), 0.08, 0.45)) : 0;
      // 代表
      let cap = 0;
      if ((league === "J1" || league === "海外") && games >= 18 && r >= 4.05 && age >= 20) cap = rnd(L, 2, 9);
      caps += cap;
      const s = { age, league, club, games, goals, cs, caps: cap, note: "" };
      tot.games += games; tot.goals += goals; tot.cs += cs;
      if (league === "J1") tot.j1 += games;
      if (league === "海外") tot.abroad += games;
      seasons.push(s);
      // 来季
      strike = games < 14 ? strike + 1 : 0;
      const rank = { J3: 0, J2: 1, J1: 2, 海外: 3 };
      const nextUp = { J3: "J2", J2: "J1" }[league];
      if (league === "J1" && r >= 3.82 && games >= 25 && age <= 29 && L.rng() < 0.3) {
        league = "海外"; club = pick(L, ABROAD) + "のクラブ"; everAbroad = true; s.note = "海外移籍";
      } else if (league === "海外" && (games < 10 || (age >= 30 && L.rng() < 0.35))) {
        league = "J1"; club = pick(L, CLUBS.J1); s.note = "Jリーグ復帰";
      } else if (nextUp && games >= 26 && z > 0.6 && L.rng() < 0.5) {
        league = nextUp; club = pick(L, CLUBS[nextUp]); s.note = nextUp + "へ移籍";
      } else if (strike >= 2 || (strike >= 1 && L.rng() < (age >= 24 ? 0.65 : 0.4))) {
        released++;
        const down = { 海外: "J1", J1: "J2", J2: "J3", J3: null }[league];
        if (down && r >= LEAGUE[down] - 0.15 && L.rng() < 0.5) { league = down; club = pick(L, CLUBS[down]); s.note = "契約満了 → " + down + "へ"; strike = 0; }
        else { retired = true; s.note = "契約満了"; }
      }
      if (!retired && age >= 23) {
        // 試合に出ている選手はベテランになるまで辞めない。出られない選手は早く見切りをつける
        const p = games >= 20 ? (age >= 31 ? 0.06 + 0.06 * (age - 31) : 0)
          : 0.06 + 0.05 * (age - 23) + (games < 10 ? 0.2 : 0) + (league === "J3" ? 0.12 : 0);
        if (L.rng() < p) { retired = true; s.note = s.note ? s.note + "・引退" : "引退"; }
      }
      if (!retired && age >= 40) retired = true;
      if (rank[league] > rank[maxLeague]) maxLeague = league;
      if (retired && !/引退/.test(s.note)) s.note = (s.note ? s.note + "・" : "") + "引退";
    }
    Object.assign(P, { seasons, tot, caps, retireAge: age, years: seasons.length, maxLeague, everAbroad, released, endR: r });
    L.stage = "done";
    return P;
  }

  /* ---------- 結果 ---------- */
  const TIERS = ["N", "R", "SR", "SSR", "UR"];
  const TITLE_RULES = [
    ["日本代表の柱", 4, c => c.pro && c.P.caps >= 40],
    ["海外組の日本代表", 4, c => c.pro && c.P.caps > 0 && c.P.everAbroad],
    ["日本代表", 4, c => c.pro && c.P.caps > 0],
    ["海を渡ったサムライ", 4, c => c.pro && c.P.everAbroad],
    ["J1のレジェンド", 4, c => c.pro && c.P.tot.j1 >= 250],
    ["J1の主力", 3, c => c.pro && c.P.tot.j1 >= 80],
    ["Jリーグの職人", 3, c => c.pro && c.P.tot.games >= 200],
    ["J1のピッチに立った", 3, c => c.pro && c.P.tot.j1 > 0],
    ["ストライカー", 3, c => c.pro && c.P.tot.goals >= 30],
    ["Jリーガー", 3, c => c.pro && c.P.tot.games >= 30],
    ["プロの壁を知った", 3, c => c.pro && c.P.tot.games > 0],
    ["公式戦出場なきプロ", 3, c => c.pro],
    ["プロを断った男", 2, c => c.declined],
    ["インカレ優勝メンバー", 2, c => c.uni && c.tu && c.tu.rank === 0 && c.playU],
    ["大学サッカーの星", 2, c => c.uni && c.kU === "star"],
    ["インカレ戦士", 2, c => c.uni && c.tu && c.tu.national && c.playU],
    ["大学サッカーの主力", 1, c => c.uni && c.playU],
    ["大学サッカー部員", 1, c => c.uni],
    ["日本一の高校生", 2, c => c.th && c.th.rank === 0 && c.play18],
    ["選手権のヒーロー", 2, c => c.hsClub && c.th && c.th.national && c.k18 === "star"],
    ["選手権に出た", 2, c => c.hsClub && c.th && c.th.national && c.play18],
    ["Jユースの至宝", 2, c => c.yth && c.k18 === "star"],
    ["Jユース出身", 1, c => c.yth],
    ["元ジュニアユース", 1, c => c.jy],
    ["部活のエース", 1, c => c.k18 === "star"],
    ["部活の守護神", 1, c => c.gk && c.k18 === "reg"],
    ["部活のレギュラー", 1, c => c.k18 === "reg"],
    ["スタンドで声を枯らした", 0, c => c.k18 === "stand"],
    ["ベンチから支えた3年間", 0, c => true],
  ];
  function result(L) {
    const P = L.pro;
    const s18 = L.snap["18"] || {}, s22 = L.snap["22"] || {};
    const c = {
      L, P, pro: !!P, gk: L.role === "gk", uni: !!L.snap["22"], declined: !P && !!L.offer.pro18,
      yth: L.hs === "yth", jy: L.jh === "jy", hsClub: L.hs === "hs",
      k18: s18.kind, kU: s22.kind, th: L.tour["18"], tu: L.tour["22"],
      play18: s18.kind === "star" || s18.kind === "reg", playU: s22.kind === "star" || s22.kind === "reg",
    };
    const rule = TITLE_RULES.find(r => r[2](c));
    const tier = TIERS[rule[1]];
    const hist = [];
    const tl = br => L.tour[br] ? L.tour[br].label : "";
    const kl = br => L.snap[br] ? kindLabel(L, L.snap[br].kind) : "";
    const num = br => L.snap[br] && L.snap[br].num ? "背番号" + L.snap[br].num : "背番号なし";
    hist.push(["小6", "サッカースクール", tl("jh")]);
    hist.push(["中3", L.jh === "jy" && L.jyClub ? L.jyClub.club + " U-15" : ENV[L.jh].name, tl("hs") + "・" + kl("hs")]);
    hist.push(["高3", L.hs === "yth" && L.acad ? L.acad.club + " U-18" : ENV[L.hs].name, tl("18") + "・" + num("18")]);
    if (L.snap["22"]) hist.push(["大4", "大学のサッカー部", tl("22") + "・" + kl("22")]);
    let stat = null;
    if (P) {
      hist.push(["プロ", `${P.from}で${P.seasons[0].club}（${P.seasons[0].league}）`, `${P.years}年・${P.retireAge}歳で引退`]);
      stat = c.gk
        ? [["出場", P.tot.games], ["J1出場", P.tot.j1], ["完封", P.tot.cs]]
        : [["出場", P.tot.games], ["J1出場", P.tot.j1], ["得点", P.tot.goals]];
      if (P.caps) stat[1] = ["代表", P.caps];
      else if (P.tot.abroad) stat[1] = ["海外出場", P.tot.abroad];
    }
    const rank = cohortRank(L), tot = total(L);
    const end = P ? `${P.retireAge}歳で引退` : L.quit === 22 ? "大学卒業でサッカーを引退" : "高校卒業でサッカーを引退";
    let share = `サッカー人生スロットで「${rule[0]}」になった。${POS[L.pos].name}・総合${tot}・同学年${COHORT.toLocaleString("ja-JP")}人中${rank.toLocaleString("ja-JP")}位`;
    if (P) share += `／プロ${P.years}年 ${P.tot.games}試合${c.gk ? "" : P.tot.goals + "得点"}${P.caps ? "・代表" + P.caps + "試合" : ""}`;
    share += " #サッカー人生スロット";
    return { title: rule[0], tier, hist, stat, rank, total: tot, talent: L.talent + 1, gtype: TYPES[L.gtype], end, share, pos: L.pos, posName: POS[L.pos].name };
  }

  /* ---------- 画面なしで1人ぶん（検証用） ---------- */
  function simulate(opt) {
    opt = opt || {};
    const policy = Object.assign({ choose: (L, info) => info.opts[0].id }, opt.policy);
    const L = newLife({ pos: opt.pos, rng: opt.rng });
    while (L.stage === "school" || L.stage === "uni") {
      const o = rollYear(L); applyGains(L, o); endYear(L);
      if (atBranch(L)) { const info = prepareBranch(L); choose(L, policy.choose(L, info)); }
    }
    if (L.stage === "pro") proCareer(L);
    return L;
  }

  const API = {
    STATS, POS, COHORT, YEARS, TYPES, GRADES, TIER_NAMES, LO, HI, ENV, TOURS, CLUBS, TAL_P,
    clamp, Phi, invPhi, createRng, setTables, getTables, tablePct, gauss,
    newLife, score, total, gradeOf, envKey, envAt, doneEnv, cohortPct, cohortZ, envPct, cohortRank,
    stageLabel, teamLabel, kindLabel, yearsLeft, rollYear, yokoku, applyGains, calcKind, endYear,
    atBranch, scoutScore, proGroup, prepareBranch, branchInfo, choose, proCareer, result, simulate,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root) root.SoccerEngine = API;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
