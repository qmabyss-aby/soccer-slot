// index.html から Artifact 用のページ（artifact.html）を作る: node tools/make_artifact.js
// Artifact は <html><head><body> を自分で付けるので、その外枠を外して中身だけにする。
"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "index.html"), "utf8");

const head = src.match(/<head>([\s\S]*?)<\/head>/)[1];
const body = src.match(/<body>([\s\S]*?)<\/body>/)[1];
const keep = head.split("\n")
  .map(l => l.trim())
  .filter(l => /^<(title|link)\b/.test(l) || /name="description"/.test(l));

const out = [...keep, body.trim()].join("\n").replace(/\?v=\d+/g, "")
  .replace(/<title>[^<]*<\/title>/, "<title>サッカー人生スロット</title>") + "\n";
fs.writeFileSync(path.join(root, "artifact.html"), out);
console.log("artifact.html を書き出しました", out.length, "文字");
