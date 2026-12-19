"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const R = require("../resources.js");

const sample = (from, to, path = "templates/test-only-fixture.txt") => ({
  category: "invitation", title: "架空のテスト", from, to, url: path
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

for (const pathName of ["check-invitation.txt","handover-notes.txt","contract-fields-check.txt","post-event-report.txt"]) {
  const template = fs.readFileSync(path.join(__dirname, "..", "templates", pathName), "utf8");
  assert.ok(template.length > 150, pathName);
  assert.doesNotMatch(template, /https?:\/\/|@/);
}
console.log("Resource routing, strict dates, privacy validation and blank templates passed.");
