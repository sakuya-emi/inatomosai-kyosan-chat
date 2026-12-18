// 人工無能マッチャー: キーワード重み付け + 例文類似度 + あいまい一致で
// 用意済みQ&Aから一番近いものを探す。LLMは使わない。
// ブラウザ（window.KyosanMatcher）とNode（module.exports）の両方で使える。

(function (global) {
"use strict";

// 言い回しのゆれ吸収（正規化後の文字列に対して置換する）
const SYNONYMS = [
[/ぱんふ(?!れっと)/g, "ぱんふれっと"],
[/振り込み|振込み/g, "振込"],
[/御礼/g, "お礼"],
[/あぽいんとめんと/g, "あぽ"],
[/すけじゅーる/g, "すけじゅーる"],
[/きょうさん/g, "協賛"],
[/きぎょう/g, "企業"],
[/けいさいりょう/g, "掲載料"],
[/りょうしゅうしょ/g, "領収書"],
[/せいきゅうしょ/g, "請求書"],
[/けいやくしょ/g, "契約書"],
[/いらいじょう/g, "依頼状"],
[/こうざ/g, "口座"],
[/ほうもん/g, "訪問"],
    [/もちもの/g, "持ち物"],
    [/ほうこくしょ/g, "報告書"],
    [/しりょう/g, "資料"],
    [/おれい/g, "お礼"],
    [/でーた/g, "でーた"]
];

// 質問の定型フレーズ（一致判定のノイズになるので落とす）
const FILLERS = [
"教えてください", "教えて", "ください", "ですか", "ますか", "でしょうか",
"どうすればいい", "どうしたらいい", "どうすれば", "どうしたら",
"について", "って何", "とは何", "なんだっけ", "だっけ", "お願いします",
"知りたい", "聞きたい", "のですが", "なんだけど", "けど", "です", "ます"
];

function normalize(text) {
let s = String(text || "").normalize("NFKC").toLowerCase();
// カタカナ → ひらがな
s = s.replace(/[\u30a1-\u30f6]/g, (ch) =>
String.fromCharCode(ch.charCodeAt(0) - 0x60));
for (const [re, rep] of SYNONYMS) s = s.replace(re, rep);
for (const f of FILLERS) s = s.split(f).join("");
// 空白・記号を除去
s = s.replace(/[\s、。！？!?・「」『』（）()\[\]〜~ー\-_\/\\:：;；,.]/g, "");
return s;
}

function bigrams(s) {
const set = new Map();
for (let i = 0; i < s.length - 1; i++) {
const g = s.slice(i, i + 2);
set.set(g, (set.get(g) || 0) + 1);
}
return set;
}

// 文字bigramのDice係数（0〜1）
function similarity(a, b) {
if (!a ||!b) return 0;
if (a === b) return 1;
if (a.length < 2 || b.length < 2) return a.includes(b) || b.includes(a)? 0.6: 0;
const ga = bigrams(a), gb = bigrams(b);
let hit = 0, total = 0;
for (const [g, n] of ga) { total += n; hit += Math.min(n, gb.get(g) || 0);}
for (const n of gb.values()) total += n;
return (2 * hit) / total;
}

function levenshtein(a, b) {
const m = a.length, n = b.length;
if (Math.abs(m - n) > 2) return 99;
const dp = Array.from({ length: m + 1}, (_, i) => [i,...Array(n).fill(0)]);
for (let j = 0; j <= n; j++) dp[0][j] = j;
for (let i = 1; i <= m; i++) {
for (let j = 1; j <= n; j++) {
dp[i][j] = Math.min(
dp[i - 1][j] + 1,
dp[i][j - 1] + 1,
dp[i - 1][j - 1] + (a[i - 1] === b[j - 1]? 0: 1)
);
}
}
return dp[m][n];
}

// キーワードが質問文に（多少の誤字込みで）含まれるか
function fuzzyIncludes(query, keyword) {
if (query.includes(keyword)) return 1;
if (keyword.length < 3) return 0;
const limit = keyword.length >= 6? 2: 1;
for (let len = keyword.length - 1; len <= keyword.length + 1; len++) {
if (len < 2) continue;
for (let i = 0; i + len <= query.length; i++) {
const part = query.slice(i, i + len);
if (part[0]!== keyword[0]) continue;
if (levenshtein(part, keyword) <= limit) return 0.7;
}
}
return 0;
}

function scoreIntent(query, intent, context) {
let score = 0;
for (const [word, weight] of intent.kw || []) {
const w = normalize(word);
if (!w) continue;
if (weight < 0) {
if (query.includes(w)) score += weight;
continue;
}
score += weight * fuzzyIncludes(query, w);
}
let bestExample = 0;
for (const ex of intent.examples || []) {
bestExample = Math.max(bestExample, similarity(query, normalize(ex)));
}
score += bestExample * 6;
score += similarity(query, normalize(intent.title)) * 3;
// 文脈: 「それはいつまで？」のような短い追質問は直前のカテゴリを少し優遇
if (context && context.lastCat === intent.cat &&
/それ|その|じゃあ|では|いつまで|期限|もっと/.test(query)) {
score += 1.2;
}
// 範囲指定（行事・部署）: 範囲内の回答を優遇し、範囲外を少し下げる。
// ただし無関係な質問に範囲内の回答を無理に当てないよう、素点がある場合だけ。
if (context && context.scope && score >= 3) {
const inScope =
(context.scope.cats && context.scope.cats.includes(intent.cat)) ||
(context.scope.ids && context.scope.ids.includes(intent.id));
score += inScope ? 2.4 : -0.8;
}
return score;
}

// 戻り値: { level: "answer"|"maybe"|"fallback", intent, score, candidates}
function match(question, intents, context) {
const query = normalize(question);
if (!query) return { level: "fallback", intent: null, score: 0, candidates: []};
const ranked = intents
.map((intent) => ({ intent, score: scoreIntent(query, intent, context)}))
.sort((a, b) => b.score - a.score);
const top = ranked[0];
const candidates = ranked.slice(0, 3).filter((r) => r.score > 0.8);
if (top && top.score >= 4.2) {
return { level: "answer", intent: top.intent, score: top.score, candidates};
}
if (top && top.score >= 2.2) {
return { level: "maybe", intent: top.intent, score: top.score, candidates};
}
return { level: "fallback", intent: null, score: top? top.score: 0, candidates};
}

const api = { normalize, similarity, match};
if (typeof module!== "undefined" && module.exports) module.exports = api;
global.KyosanMatcher = api;
})(typeof window!== "undefined"? window: globalThis);
