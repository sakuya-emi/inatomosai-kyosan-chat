/* Browser-local, dependency-free OOXML drafts. No network or persistent storage. */
(function (root) {
  "use strict";
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const PKG = "http://schemas.openxmlformats.org/package/2006";
  const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006";
  const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const SHEET = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const encoder = new TextEncoder();

  function x(value) {
    return String(value ?? "")
      .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
      .replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[character]);
  }
  const crcTable = Uint32Array.from({length:256}, (_, i) => {
    for (let bit=0; bit<8; bit++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
    return i >>> 0;
  });
  function crc32(bytes) {
    let running = 0xffffffff;
    for (let i=0; i<bytes.length; i++) running = crcTable[(running ^ bytes[i]) & 255] ^ (running >>> 8);
    return (running ^ 0xffffffff) >>> 0;
  }
  function zip(entries) {
    let offset = 0, cdLength = 0;
    const local = [], central = [];
    function head(n) {
      const bytes = new Uint8Array(n), dv = new DataView(bytes.buffer);
      return {bytes, short: (o,v) => dv.setUint16(o,v,true), long: (o,v) => dv.setUint32(o,v,true)};
    }
    for (const [path, xml] of Object.entries(entries)) {
      const label=encoder.encode(path), body=encoder.encode(xml), hash=crc32(body);
      const lh=head(30), ch=head(46);
      lh.long(0,0x04034b50); lh.short(4,20); lh.short(6,0x800); lh.short(12,33);
      lh.long(14,hash); lh.long(18,body.length); lh.long(22,body.length); lh.short(26,label.length);
      ch.long(0,0x02014b50); ch.short(4,20); ch.short(6,20); ch.short(8,0x800); ch.short(14,33);
      ch.long(16,hash); ch.long(20,body.length); ch.long(24,body.length); ch.short(28,label.length); ch.long(42,offset);
      local.push(lh.bytes,label,body); central.push(ch.bytes,label);
      offset += lh.bytes.length + label.length + body.length;
      cdLength += ch.bytes.length + label.length;
    }
    const count = central.length/2, end=head(22);
    end.long(0,0x06054b50); end.short(8,count); end.short(10,count); end.long(12,cdLength); end.long(16,offset);
    const buffer=new Uint8Array(offset+cdLength+end.bytes.length);
    let cursor=0;
    for (const part of [...local,...central,end.bytes]) {buffer.set(part,cursor); cursor+=part.length;}
    return buffer;
  }

  const rels = entries => XML + '<Relationships xmlns="'+PKG+'/relationships">'+entries.map(([target,type,id='rId1'])=>
    '<Relationship Id="'+id+'" Type="'+OFFICE+'/relationships/'+type+'" Target="'+target+'"/>').join("")+'</Relationships>';
  const types = entries => XML+'<Types xmlns="'+PKG+'/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
    entries.map(([part, type])=>'<Override PartName="/'+part+'" ContentType="'+type+'"/>').join("")+'</Types>';
  const docStyles = XML+'<w:styles xmlns:w="'+WORD+'">'+
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Yu Gothic"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="130" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'+
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:after="220"/></w:pPr><w:rPr><w:b/><w:sz w:val="38"/></w:rPr></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="29"/></w:rPr></w:style></w:styles>';
  const typeLabel = value => value === "money" ? "金銭協賛" : "物品協賛";
  const amountLabel = (amount, kind) => amount == null ? (kind === "money" ? "未定" : "未入力") : Number(amount).toLocaleString("ja-JP")+" 円";

  function paragraph(value, style) {
    return '<w:p>'+(style?'<w:pPr><w:pStyle w:val="'+style+'"/></w:pPr>':'')+'<w:r>'+
      String(value).split(/\r\n|[\r\n]/).map((line, i)=>(i?'<w:br/>':'')+'<w:t xml:space="preserve">'+x(line)+'</w:t>').join("")+'</w:r></w:p>';
  }
  function word(data) {
    const main= "word/document.xml", sty="word/styles.xml";
    const info = [
      ["会社・団体", data.company], ["相手の氏名・担当", data.recipient], ["協賛区分", typeLabel(data.kind)],
      ...(data.kind==="item" ? [["物品名",data.item],["数量",data.quantity||"未定"]] : []),
      [data.kind==="item" ? "参考額" : "協賛金額", amountLabel(data.amount,data.kind)]
    ];
    const body = [
      paragraph("協賛依頼の作成メモ","Title"),
      paragraph("下書きです。正式な依頼状・契約書ではありません。"),
      paragraph("宛先と協賛内容","Heading1"),
      ...info.map(([label,value])=>paragraph(label+"： "+value)),
      paragraph("送付前に確認すること","Heading1"),
      paragraph("宛名の表記、協賛内容、今年度の正式書式を担当者と確認してください。")
    ].join("");
    const doc=XML+'<w:document xmlns:w="'+WORD+'"><w:body>'+body+
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
    return zip({
      "[Content_Types].xml": types([[main,"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"],[sty,"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"]]),
      "_rels/.rels": rels([[main,"officeDocument"]]),
      [main]: doc,
      "word/_rels/document.xml.rels": rels([["styles.xml","styles"]]),
      [sty]: docStyles
    });
  }

  const workbookStyles = XML+'<styleSheet xmlns="'+SHEET+'">'+
    '<fonts count="2"><font><sz val="11"/><name val="Yu Gothic"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Yu Gothic"/></font></fonts>'+
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFA7004F"/><bgColor indexed="64"/></patternFill></fill></fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'+
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'+
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  function workbook(data) {
    const book="xl/workbook.xml", sheet="xl/worksheets/sheet1.xml", styles="xl/styles.xml";
    const headers=["会社・団体","相手の氏名・担当","協賛区分","協賛金額（円）","物品名","数量","物品参考額（円）","入力状態"];
    const values=[data.company,data.recipient,typeLabel(data.kind),data.kind==="money"? data.amount:null,
      data.kind==="item"?data.item:null,data.kind==="item"?data.quantity:null,
      data.kind==="item"?data.amount:null,"下書き・未確定"];
    function cells(row, dataRow) {
      return dataRow.map((value,i)=>{
        if (value==null||value==="") return "";
        const addr=String.fromCharCode(65+i)+row;
        if (row===2&&(i===3||i===6)) return '<c r="'+addr+'" s="2" t="n"><v>'+Number(value)+'</v></c>';
        return '<c r="'+addr+'" s="'+(row===1?1:3)+'" t="inlineStr"><is><t xml:space="preserve">'+x(value)+'</t></is></c>';
      }).join("");
    }
    const cols=[26,26,16,19,30,17,20,22].map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join("");
    return zip({
      "[Content_Types].xml": types([[book,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"],[sheet,"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"],[styles,"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"]]),
      "_rels/.rels": rels([[book,"officeDocument"]]),
      [book]: XML+'<workbook xmlns="'+SHEET+'" xmlns:r="'+OFFICE+'/relationships"><sheets><sheet name="協賛台帳入力" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": rels([["worksheets/sheet1.xml","worksheet"],["styles.xml","styles","rId2"]]),
      [sheet]: XML+'<worksheet xmlns="'+SHEET+'"><dimension ref="A1:H2"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>'+cols+'</cols><sheetData><row r="1" ht="22" customHeight="1">'+cells(1,headers)+'</row><row r="2" ht="48" customHeight="1">'+cells(2,values)+'</row></sheetData></worksheet>',
      [styles]: workbookStyles
    });
  }

  const fields = {
    recipient:{label:"相手のお名前・担当名", question:"相手のお名前は？", hint:"例：山田 花子、広報ご担当者", max:80},
    company:{label:"会社・団体名", question:"相手の会社・団体は？", hint:"例：株式会社〇〇", max:100},
    kind:{label:"協賛区分", question:"どちらの協賛ですか？"},
    item:{label:"物品名", question:"提供予定の物品は？", hint:"例：ノベルティセット", max:100},
    quantity:{label:"数量", question:"物品の数量は？", hint:"例：30個。未定なら空欄で進めます。", max:40, optional:true},
    amount:{label:"金額（円）", question:"金額はいくらですか？", hint:"半角または全角の数字。未定なら空欄で進めます。", optional:true}
  };
  const sequence = kind => ["recipient","company","kind",...(kind==="item"?["item","quantity"]:[]),"amount"];
  function confirmValue(key, raw) {
    if (key==="kind") {
      if (raw!=="money"&&raw!=="item") return {error:"金銭協賛または物品協賛を選んでください。"};
      return {value:raw};
    }
    const value=String(raw??"").trim();
    if (!value) return fields[key].optional?{value:key==="amount"?null:""}:{error:fields[key].label+"を入力してください。"};
    if (key==="amount") {
      const digits=value.normalize("NFKC");
      if (!/^(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})$/.test(digits)) {
        return {error:"9桁以内の整数（円）で入力してください。例：10000、または10,000"};
      }
      return {value:Number(digits.replace(/,/g,""))};
    }
    if (value.length>fields[key].max) return {error:fields[key].max+"文字までで入力してください。"};
    return {value};
  }

  function mount(bubble) {
    if (!(bubble instanceof root.Element)) throw new TypeError("A chat bubble is required.");
    if (bubble.querySelector(".kyosan-wizard")) return null;
    let data=Object.create(null), active=true;
    const el=(tag,text,props)=>{
      const node=root.document.createElement(tag);
      if(text!=null)node.textContent=text;
      if(props) for(const [key,value] of Object.entries(props)) node.setAttribute(key,value);
      return node;
    };
    const section=el("section",null,{class:"kyosan-wizard","aria-label":"協賛依頼メモを作る"});
    const status=el("p","",{class:"wizard-status",role:"status","aria-live":"polite"});
    const panel=el("div");
    section.append(el("h2","協賛依頼メモを作る"),el("p","入力はこの画面だけで処理し、送信や保存はしません。生成したファイルの保管・共有にご注意ください。",{class:"wizard-privacy"}),panel,status);
    bubble.appendChild(section);
    const action=(text,handler,style)=>{
      const button=el("button",text,{type:"button",class:"wizard-button"+(style?" "+style:"")});
      button.addEventListener("click",handler);
      return button;
    };
    function dispose(focus=true) {
      if(!active)return;
      active=false;
      data=Object.create(null);
      status.textContent="";
      panel.replaceChildren(el("p","作成を終了し、入力内容を消しました。",{tabindex:"-1"}));
      if(focus)panel.firstElementChild.focus();
      root.removeEventListener("pagehide",clearBuffer);
    }
    const clearBuffer=()=>dispose(false);
    root.addEventListener("pagehide",clearBuffer,{once:true});
    function resetPanel() {status.textContent="";panel.replaceChildren();}
    function focus(node) {node.focus();}
    function pretty(key) {
      if(key==="kind") return typeLabel(data.kind);
      if(key==="amount") return amountLabel(data.amount,data.kind);
      return data[key]||"未定";
    }
    function download(ext) {
      const bytes=ext==="docx"?word(data):workbook(data);
      const url=root.URL.createObjectURL(new root.Blob([bytes],{type:ext==="docx"?DOCX:XLSX}));
      const link=el("a",null,{href:url,download:(ext==="docx"?"協賛依頼の作成メモ":"協賛台帳入力_1件")+"."+ext,hidden:""});
      section.appendChild(link); link.click(); link.remove();
      root.setTimeout(()=>root.URL.revokeObjectURL(url),30000);
      status.textContent=(ext==="docx"?"Word":"Excel")+"ファイルをダウンロードします。";
    }
    function review() {
      if(!active)return;
      const missing=sequence(data.kind).find(key=>!fields[key].optional&&!data[key]);
      if(missing){render(missing,true);return;}
      resetPanel();
      const title=el("h3","入力内容を確認",{tabindex:"-1"});
      const list=el("dl",null,{class:"wizard-review"});
      for(const key of sequence(data.kind)){
        const label=key==="amount"&&data.kind==="item"?"参考額（円）":fields[key].label;
        const line=el("div");
        const dd=el("dd");dd.append(el("span",pretty(key)),action("変更",()=>render(key,true),"wizard-edit"));
        dd.lastElementChild.setAttribute("aria-label",label+"を変更");
        line.append(el("dt",label),dd);list.appendChild(line);
      }
      const buttons=el("div",null,{class:"wizard-actions"});
      buttons.append(action("Wordの下書きを保存",()=>download("docx"),"wizard-primary"),
        action("Excelの台帳入力を保存",()=>download("xlsx"),"wizard-primary"),action("終了して入力を消す",dispose));
      panel.append(title,list,el("p","正式書式や締結済み契約書ではありません。",{class:"wizard-privacy"}),buttons);
      focus(title);
    }
    function render(key, editing) {
      if(!active)return;
      resetPanel();
      const kind=data.kind, keys=sequence(kind), index=keys.indexOf(key), def=fields[key], form=el("form");
      const question=key==="amount"&&kind==="item"?"物品の参考額はありますか？":def.question;
      if(!editing)panel.appendChild(el("p",kind?((index+1)+" / "+keys.length):((index+1)+"問目"),{class:"wizard-step"}));
      const label=el("label",question);
      let input;
      if(key==="kind"){
        input=el("select",null,{autocomplete:"off"});
        for(const [value,name] of [["","選んでください"],["money","金銭協賛（協賛金）"],["item","物品協賛"]])input.append(el("option",name,{value}));
        input.value=data.kind||"";
      } else {
        input=el("input",null,{type:"text",autocomplete:"off",autocapitalize:"off",spellcheck:"false",maxlength:String(def.max||15)});
        if(key==="amount")input.setAttribute("inputmode","numeric");
        input.value=data[key]??"";
      }
      label.appendChild(input);
      form.appendChild(label);
      if(def.hint)form.appendChild(el("p",def.hint,{class:"wizard-hint"}));
      const nav=el("div",null,{class:"wizard-actions"});
      nav.append(el("button",editing?"確認へ戻る":index===keys.length-1?"入力を確認":"次へ",{type:"submit",class:"wizard-button wizard-primary"}));
      if(editing)nav.append(action("変更しない",review));
      else if(index>0)nav.append(action("戻る",()=>render(keys[index-1],false)));
      nav.append(action("終了",dispose));
      form.appendChild(nav);
      form.addEventListener("submit",event=>{
        event.preventDefault();
        // Keep private form values out of any document/composer-level submit handler.
        event.stopPropagation();
        const parsed=confirmValue(key,input.value);
        if(parsed.error){status.textContent=parsed.error;input.setAttribute("aria-invalid","true");focus(input);return;}
        if(key==="kind"&&data.kind&&data.kind!==parsed.value){delete data.amount;delete data.item;delete data.quantity;}
        data[key]=parsed.value;
        input.value="";
        const steps=sequence(data.kind), here=steps.indexOf(key);
        if(editing||here===steps.length-1)review();
        else render(steps[here+1],false);
      });
      panel.appendChild(form);
      focus(input);
    }
    render("recipient",false);
    return Object.freeze({close:dispose});
  }
  const api=Object.freeze({mount});
  if(typeof module==="object"&&module.exports)module.exports={word,workbook,confirmValue};
  else root.KyosanOfficeWizard=api;
})(typeof window!=="undefined"?window:globalThis);
