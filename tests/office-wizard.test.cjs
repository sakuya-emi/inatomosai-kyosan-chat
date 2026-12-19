"use strict";
const assert = require("node:assert/strict");
const {word, workbook, confirmValue} = require("../office-wizard.js");

function storedEntries(binary) {
  const b = Buffer.from(binary);
  const eocd = b.length - 22, directory = b.readUInt32LE(eocd + 16);
  assert.equal(b.readUInt32LE(eocd), 0x06054b50, "end of directory");
  let pointer = 0;
  const entries = {};
  while (pointer < directory) {
    assert.equal(b.readUInt32LE(pointer),0x04034b50,"local header");
    assert.equal(b.readUInt16LE(pointer+8),0,"uncompressed OOXML part");
    const n=b.readUInt16LE(pointer+26), extra=b.readUInt16LE(pointer+28), length=b.readUInt32LE(pointer+18);
    const name=b.toString("utf8",pointer+30,pointer+30+n);
    const start=pointer+30+n+extra;
    entries[name]=b.toString("utf8",start,start+length);
    pointer=start+length;
  }
  assert.equal(Object.keys(entries).length,b.readUInt16LE(eocd+10));
  assert.ok(entries["[Content_Types].xml"] && entries["_rels/.rels"]);
  return entries;
}

const person = '=HYPERLINK("x") <&😀>';
const data = {recipient:person,company:'会社<&> "sample"',kind:"money",amount:1220};
assert.deepEqual(confirmValue("amount","１２,３４５"),{value:12345});
assert.deepEqual(confirmValue("amount",""),{value:null});
assert.deepEqual(confirmValue("amount","0"),{value:0});
for(const invalid of ["10.5","10,00","-3","3円","1000000000","+10"]) assert.ok(confirmValue("amount",invalid).error);
assert.ok(confirmValue("recipient","   ").error);
const w = storedEntries(word(data))["word/document.xml"];
const s = storedEntries(workbook(data))["xl/worksheets/sheet1.xml"];
assert.ok(w.includes("正式な依頼状・契約書ではありません"), "labeled draft");
assert.ok(w.includes("1,220 円") && w.includes("会社&lt;&amp;&gt; &quot;sample&quot;"));
assert.ok(s.includes('r="B2" s="3" t="inlineStr"') && s.includes('=HYPERLINK(&quot;x&quot;) &lt;&amp;😀&gt;'));
assert.ok(s.includes('r="D2" s="2" t="n"><v>1220</v>')&&!s.includes("<f>"));
const goods = storedEntries(workbook({...data,kind:"item",amount:null,item:"ノベルティ",quantity:"+30箱"}))["xl/worksheets/sheet1.xml"];
assert.ok(!goods.includes('r="D2"')&&!goods.includes('r="G2"'));
assert.ok(goods.includes('r="F2" s="3" t="inlineStr"') && goods.includes("+30箱"));
console.log("PASS Office draft package MIME parts, numeric yen, literal strings, nullable amount and quantity");
