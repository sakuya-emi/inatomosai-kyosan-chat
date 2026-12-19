"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const R = require("../resources.js");

const sample = (from, to, path = "originals/test-only-fixture.docx") => ({
  category: "invitation", title: "架空のテスト", from, to, url: path, filename: "テスト.docx"
});
const publicData = R.parseCatalog({version: 1, resources: [
  sample("2090-06-01", "2090-06-10"), sample("2090-06-21", "2090-06-30")
]}, true);
const privateData = R.parseCatalog({version: 1, resources: [
  sample("2090-06-01", "2090-06-10", "https://drive.google.com/file/d/TEST_fixture_Only/view")
]});
const noMatch = R.selectInvitation;
assert.equal(noMatch("2090-06-01", [], publicData).state, "selected");
assert.equal(noMatch("2090-06-10", [], publicData).state, "selected");
assert.equal(noMatch("2090-06-11", [], publicData).state, "unavailable");
assert.equal(noMatch("2090-06-20", [], publicData).state, "unavailable");
assert.equal(noMatch("2090-06-21", [], publicData).state, "selected");
assert.equal(noMatch("2027-06-05", [], publicData).state, "unavailable");
assert.equal(noMatch("1994-06-05", [], publicData).state, "unavailable");
assert.equal(noMatch("2090-06-04", privateData, publicData).item.isPublic, false);
assert.equal(noMatch("2090-06-04", privateData.concat(privateData), publicData).state, "overlap");
assert.equal(noMatch("2090-06-04", [], publicData.concat(publicData)).state, "overlap");
assert.equal(noMatch("2090-06-31", [], publicData).state, "invalid");

for (const [input, want] of [
  ["２０９０年６月５日", {state:"exact",date:"2090-06-05"}],
  ["2090/06/05に送る", {state:"exact",date:"2090-06-05"}],
  ["6月5日", {state:"year-required"}],
  ["来週", {state:"year-required"}],
  ["2090年ごろ", {state:"missing"}],
  ["6月上旬", {state:"ambiguous"}],
  ["2090年6月5日ごろ", {state:"ambiguous"}],
  ["2090-06-05〜6/10", {state:"ambiguous"}],
  ["2090年6月5日と2090年6月6日", {state:"ambiguous"}],
  ["2027年2月29日", {state:"invalid"}],
  ["2000年2月29日", {state:"exact",date:"2000-02-29"}],
  ["1900/2/29", {state:"invalid"}]
]) assert.deepEqual(R.readDate(input), want, input);

for (const [input, pending, kind, state] of [
  ["依頼状を郵送するときは何を送る？", null, null],
  ["依頼状の書式を選びたい", null, "invitation", "missing"],
  ["2090-06-05", "invitation", "invitation", "exact"],
  ["8月5日に郵送する", "invitation", "invitation", "year-required"],
  ["6/5と6/6で考えてる", "invitation", null],
  ["6/5と6/6", "invitation", "invitation", "ambiguous"],
  ["来週なら", "invitation", "invitation", "year-required"],
  ["依頼状はいつまで？", null, "deadline"],
  ["2090年6月5日が必着？", "invitation", "deadline"],
  ["広告の締切は？", "invitation", null],
  ["2090年6月5日の会議は何時？", "invitation", null],
  ["8月5日の電話マニュアル", "invitation", "phone-manual"],
  ["2090-06-05", null, null],
  ["昨年度の協賛企業一覧を見たい", null, "protected-sponsors"],
  ["協賛先リスト", null, "protected-sponsors"],
  ["去年どの企業が協賛した？", null, "protected-sponsors"],
  ["前年度の協賛企業の連絡先を教えて", null, "protected-documents"],
  ["スポンサーのメールアドレスが欲しい", null, "protected-documents"],
  ["架空の株式会社の契約条件を確認したい", null, "protected-documents"],
  ["企業別の金額と入金状況", null, "protected-documents"],
  ["協賛先ごとの協賛金はいくら？", null, "protected-documents"],
  ["協賛企業の担当者は誰？", null, "protected-documents"],
  ["協賛金の振込先口座の番号を確認したい", null, "protected-documents"],
  ["振込先を教えて", null, "protected-documents"],
  ["締結済み契約書の原本をダウンロード", null, "protected-documents"],
  ["署名済み契約書のPDFをください", null, "protected-documents"],
  ["締結済みの契約書を見せて", null, "protected-documents"],
  ["契約書原本を見せて", null, "protected-documents"],
  ["前年度の領収書原本", null, "protected-documents"],
  ["協賛企業の選び方は？", null, null],
  ["新しい協賛企業の候補リストを探して", null, null],
  ["協賛企業をリストアップしたい", null, null],
  ["協賛企業の電話番号の調べ方は？", null, null],
  ["協賛金の掲載料はいくら？", null, null],
  ["口座番号の書き方", null, null],
  ["メールのBCCで取引先に送るには？", null, null],
  ["協賛企業への電話マニュアル", null, "phone-manual"],
  ["資料どこ？", null, "resource-directory"],
  ["ステージ企画の手順書", null, "other-template"],
  ["協賛部署の引き継ぎ資料", null, "other-template"],
  ["広報部署とステージ企画の資料", null, "resource-topic-choice"],
  ["マニュアル", null, "manual-choice"],
  ["メール手順書", null, "email-manual"],
  ["引き継ぎテンプレート", null, "handover"],
  ["契約書", null, "contract-choice"],
  ["契約書の白紙", null, "contract-blank"],
  ["締結済みの契約書を例として", null, "contract-example"],
  ["契約書例", null, "contract-example"],
  ["署名済み契約書の見本をダウンロード", null, "contract-example"],
  ["記入済みの例と白紙テンプレの契約書", null, "contract-choice"],
  ["契約書の項目は何？", null, null],
  ["実施報告書のテンプレート", null, "post-event-report"]
]) {
  const actual = R.route(input, pending);
  assert.equal(actual?.kind ?? null, kind, input);
  if (state) assert.equal(actual.state, state, input);
}

assert.throws(() => R.parseCatalog({version:2,resources:[]}));
assert.throws(() => R.parseCatalog({version:1,resources:[sample("2091-06-01","2090-06-10")]}, true));
assert.throws(() => R.parseCatalog({version:1,resources:[sample("2090-06-01","2091-06-10")]}, true));
assert.throws(() => R.parseCatalog({version:1,resources:[sample("2090-6-01","2090-06-10")]}, true));
assert.throws(() => R.parseCatalog({version:1,resources:[sample("2090-06-01","2090-06-10")]}));
assert.throws(() => R.parseCatalog({version:1,resources:[{category:"contract-example",title:"テスト", url:"https://drive.google.com/file/d/TEST_fixture_Only/view"}]}));
assert.throws(() => R.parseCatalog({version:1,resources:[{category:"contract-example",title:"テスト", imageData:"data:image/svg+xml;base64,PHN2Zz4="}]}));
assert.equal(R.assetPath("templates/fixture.svg", true), "templates/fixture.svg");
assert.equal(R.assetPath("templates/fixture.svg", false), null);
assert.equal(R.assetPath("templates/../README.md", false), null);
assert.equal(R.assetPath("https://example.test/a.svg", true), null);
assert.equal(R.driveUrl("https://docs.google.com/document/d/TEST_fixture_Only/edit"), "https://docs.google.com/document/d/TEST_fixture_Only/edit");
for (const url of [
  "http://drive.google.com/file/d/TEST_fixture_Only/view",
  "https://evil.example/file/d/TEST_fixture_Only/view",
  "https://drive.google.com.evil.example/file/d/TEST_fixture_Only/view",
  "https://eve@drive.google.com/file/d/TEST_fixture_Only/view",
  "https://drive.google.com:8443/file/d/TEST_fixture_Only/view",
  "https://drive.google.com/uc?export=download&id=TEST_fixture_Only",
  "https://docs.google.com/forms/d/TEST_fixture_Only/viewform",
  "javascript:alert(1)"
]) assert.equal(R.driveUrl(url), null, url);

const previewRegistry = R.parseCatalog({version: 1, resources: [
  {category:"other-template", topic:"sports", title:"架空の大会メモ", preview:"準備、 片付けを確認。", url:"originals/fixture.docx", filename:"テスト.docx"},
  {category:"other-template", topic:"publicity", title:"架空の広報メモ", preview:"説明が長い".repeat(70), url:"originals/fixture.docx", filename:"テスト.docx"},
  {category:"contract-example", title:"架空の契約例", preview:"表示対象外", image:"templates/fixture.png"}
]}, true);
assert.equal(previewRegistry[0].preview, "準備、 片付けを確認。");
assert.equal(previewRegistry[1].preview, undefined);
assert.equal(previewRegistry[2].preview, undefined);
const localOnly = R.parseCatalog({version: 1, resources:[
  {category:"other-template", topic:"sports", title:"テスト用", preview:"外には出さない", url:"https://drive.google.com/file/d/TEST_fixture_Only/view"}
]});
assert.equal(localOnly[0].preview, undefined);
assert.equal(localOnly[0].topic, "sports");
assert.equal(R.selectCategory("other-template", null, localOnly, [], "sports").length, 1);
assert.equal(R.route("体育大会のチェックリスト").topic, "sports");
assert.equal(R.route("広報部署の資料").topic, "publicity");
assert.equal(R.selectCategory("other-template", null, [], previewRegistry, "sports").length, 1);
assert.equal(R.selectCategory("other-template", null, [], previewRegistry).length, 2);

const originalsOnlyHtml = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const originalsOnlyApp = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
assert.doesNotMatch(originalsOnlyHtml, /public-resources\.js|office-wizard\.js|resource-preview-content\.js/);
assert.doesNotMatch(originalsOnlyApp, /templates\/|KYOSAN_PUBLIC_RESOURCES|KyosanOfficeWizard/);
console.log("Resource routing, strict dates, privacy validation and original-only delivery passed.");
const sandbox = {window: {}};
require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'original-downloads.js'), 'utf8'),sandbox);
const manifest = R.parseCatalog(sandbox.window.JICHIKAI_ORIGINAL_DOWNLOADS,true);
assert.equal(manifest.filter(x=>x.category==='invitation').length,10);
assert.equal(R.selectInvitation("2027-08-21", [], manifest).item.filename,"依頼状2027 8月21~31日.docx");
assert.equal(R.selectCategory("other-template",null,[],manifest,"meeting").length,1);
assert.equal(R.selectCategory("phone-manual",null,[],manifest).length,2);
for (const f of manifest) assert.ok(fs.existsSync(path.join(__dirname, "..", f.url)),f.url);
assert.throws(()=>R.parseCatalog([{category:"other-template",title:"x",url:"originals/x.docx",filename:"../a.docx"}],true));
