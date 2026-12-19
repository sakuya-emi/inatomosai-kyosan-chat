/* Verified resource routing. Never use fuzzy matching to select a dated document. */
(function (global) {
  "use strict";
  const categories = new Set([
    "invitation", "contract-blank", "contract-example", "phone-manual",
    "email-manual", "handover", "post-event-report", "other-template"
  ]);
  const topicPatterns = new Map([
    ["sponsor", /協賛|スポンサー/],
    ["meeting", /議事録|会議の書類/],
    ["spring", /春部署|春(?:の)?行事/],
    ["sports", /体育大会|体育祭|運動会/],
    ["stage", /ステージ|音響/],
    ["talent", /タレント|出演者/],
    ["publicity", /広報|宣伝/]
  ]);
  const isoPattern = /^(\d{4})-(\d{2})-(\d{2})$/;
  const fullDate = /(?<!\d)(\d{4})(?:\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日|([/-])(\d{1,2})\4(\d{1,2}))(?!\d)/g;
  const partialDate = /(?<!\d)(?:\d{1,2}\s*月\s*\d{1,2}\s*日|\d{1,2}[/.-]\d{1,2})(?!\d)/;
  const roughDate = /(?<!\d)\d{1,2}\s*月(?:の)?(?:上旬|中旬|下旬|初め|はじめ|末|頃|ごろ)/;
  const relativeDate = /今日|明日|明後日|今週|来週|今月|来月|今年|来年/;
  const japaneseYear = /(?<!\d)(\d{4})\s*年(?:度)?/g;
  const exact = (year, month, day) => {
    year = Number(year); month = Number(month); day = Number(day);
    if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) return null;
    return d.toISOString().slice(0, 10);
  };
  const iso = value => {
    const match = typeof value === "string" && value.match(isoPattern);
    return match ? exact(...match.slice(1)) : null;
  };
  const normalize = text => String(text || "").normalize("NFKC").trim();
  function readDate(value) {
    const text = normalize(value);
    const matches = [...text.matchAll(fullDate)];
    const rest = text.replace(fullDate, "");
    if (matches.length > 1 || [...rest.matchAll(new RegExp(partialDate.source, "g"))].length > 1 ||
        (matches.length && (partialDate.test(rest) || relativeDate.test(rest) || roughDate.test(rest) || /頃|ごろ|以降|以前|前後|あたり|〜|～|\s~\s/.test(rest)))) {
      return { state: "ambiguous" };
    }
    if (matches.length === 1) {
      const [, year, jm, jd, , im, id] = matches[0];
      const date = exact(year, jm || im, jd || id);
      return date ? { state: "exact", date } : { state: "invalid" };
    }
    return { state: roughDate.test(text) ? "ambiguous" : partialDate.test(text) || relativeDate.test(text) ? "year-required" : "missing" };
  }
  const dateReply = text => {
    const rest = text.replace(fullDate, "").replace(new RegExp(partialDate.source, "g"), "")
      .replace(roughDate, "").replace(relativeDate, "").replace(japaneseYear, "");
    return /\d|今日|明日|明後日|今週|来週|今月|来月|今年|来年/.test(text) &&
      /^(?:[\s、。,!?？です。ね]|に|で|から|まで|頃|ごろ|送付|送る|郵送|発送|メール|する|します|予定|つもり|場合|だったら|だと|なら|の|と|〜|~|以降|以前|前後|あたり)*$/.test(rest);
  };

  const sponsorParty = /協賛(?:企業|会社|先|団体)|(?:企業|会社|団体)(?:が|の)協賛|スポンサー(?:企業|会社)?|協賛(?:した|してくれた)(?:企業|会社|団体)/;
  function sponsorRoster(q) {
    if (!sponsorParty.test(q)) return false;
    const prior = /昨年度?|去年|一昨年|前年(?:度)?|前回|過年(?:度)?|過去|歴代|(?:19|20)\d{2}年/.test(q);
    const roster = /一覧|リスト|名簿|台帳|会社名|企業名/.test(q);
    const lookup = /どこ|見せ|見たい|見れ|閲覧|確認|教え|誰|どの|ダウンロード|ファイル|ある|共有|探して/.test(q);
    const prospective = /新規|候補|作成|作り|作る|作って|リストアップ|探し方|選び方|開拓/.test(q);
    return (roster && (!prospective || prior || /保管|既存|共有/.test(q)) && !/リストアップ/.test(q)) ||
      (prior && lookup && !prospective);
  }
  function protectedRecord(q) {
    const contract = /契約書|協賛契約/.test(q);
    const examples = /契約書の?(?:記入)?例|実例|記入(?:済み)?の?例|例として|見本|サンプル|参考画像/.test(q);
    const signed = /締結済|署名済|押印済|署名入り|押印入り/.test(q);
    if (contract && (/原本|元ファイル|実物|実際の契約書/.test(q) ||
        (signed && !examples))) return true;
    if (/領収書|請求書|見積書|取引明細/.test(q) && /原本|元ファイル|発行済/.test(q) && !/白紙|見本|書き方/.test(q)) return true;

    const specificCompany = /株式会社|有限会社|合同会社|(?:企業|会社|協賛先|各社)別|(?:企業|会社|協賛先|社)ごと|個別の?(?:企業|会社)|その会社|この会社|[一-龯々ァ-ヶA-Za-z]{2,}社の/.test(q);
    const company = sponsorParty.test(q) || specificCompany;
    const how = /手順|マニュアル|調べ方|どう調べ|探し方|調べるには|調べれば|見本|例文|書き方|書けば|記入方法|意味|フォーマット|BCC/.test(q);
    const contacts = /電話番号|連絡先|メールアドレス|担当者(?:名|の名前|は誰|はどなた|を教え)|窓口(?:の)?(?:番号|アドレス)/.test(q);
    if (company && contacts && !how) return true;
    const terms = /契約条件|契約内容|個別条件|協賛条件|協賛金額|協賛額|取引条件|入金状況|支払(?:い)?状況|(?:実際の|個別(?:の)?|会社別|企業別|各社の|社ごとの)金額|いくら(?:払|出|受け取)|何円(?:払|出|受け取)/.test(q);
    if (company && (terms || (specificCompany && /協賛金|金額|掲載料|支払額/.test(q))) &&
        !how && !/相場|料金表|標準|掲載料の目安/.test(q)) return true;
    const account = /口座(?:の)?番号|口座(?:の)?名義|振込先(?:の)?(?:口座|銀行(?:名)?|支店(?:名)?)|金融機関コード|銀行(?:の)?支店番号|^振込先(?:を|は)?(?:教え|どこ|何|見せ)/.test(q);
    return account && !how && !/雛形|ひな形|ダミー|チェック項目/.test(q);
  }

  function route(raw, pending) {
    const q = normalize(raw);
    if (!q) return null;
    if (protectedRecord(q)) return { kind: "protected-documents" };
    if (sponsorRoster(q)) return { kind: "protected-sponsors" };
    if (/議事録/.test(q) && /様式|用紙|テンプレ|ひな形|原本|ファイル|見せて|ダウンロード/.test(q)) return {kind:"other-template",topic:"meeting"};
    if (/^(?:資料|書類|ファイル|テンプレート)(?:は|って|の場所|の保管先)?(?:どこ(?:にある(?:の)?|ですか)?|を見たい|を探したい)?[?。!]*$/.test(q)) {
      return { kind: "resource-directory" };
    }
    const invitation = /依頼状|依頼文|依頼書|協賛のお願い/.test(q);
    const deadline = /締[切め]|〆切|期限|必着|いつまで|間に合/.test(q);
    const privateDate = invitation && (/書式|ひな[形型]|テンプレ|様式|本体|本文|版|ファイル|出して|見せて|送って|どれ|何日|いつ|タイミング|送付日|発送日|送る日|郵送日|ほしい|欲しい|ください|ダウンロード/.test(q)
      || /^(?:協賛の)?(?:依頼状|依頼文|依頼書)(?:を使いたい|がほしい|が欲しい)?[。?]*$/.test(q)
      || readDate(q).state !== "missing");
    if ((invitation || pending === "invitation") && deadline &&
        (invitation || !/入稿|広告|振込|提出|パンフ|支払|契約|領収|返事|返信/.test(q))) {
      return { kind: "deadline" };
    }
    if (privateDate) return { kind: "invitation", ...readDate(q) };
    if (/契約書/.test(q)) {
      const example = /契約書の?(?:記入)?例|実例|記入例|記入済|完成(例|版|した)|見本|サンプル|締結済|署名済|押印済/.test(q);
      const blank = /白紙|テンプレ|ひな[形型]|空欄|空の契約書|記入前|様式|書式/.test(q);
      const wantResource = example || blank || /見[たせ]|ほしい|欲しい|ちょうだい|ください|入手|ダウンロード|ダウンロ[―ー]ド|どこ|ファイル|^協賛契約書[?。]*$|^契約書[?。]*$/.test(q);
      if (wantResource) return { kind: example === blank ? "contract-choice" : example ? "contract-example" : "contract-blank", year: getYear(q) };
    }
    const manual = /マニュアル|手順書/.test(q);
    const phone = /電話|架電/.test(q), email = /メール/.test(q);
    if (!(manual && (phone || email)) && /資料|手順書|引き継ぎ|引継ぎ?|チェック|テンプレ|マニュアル/.test(q)) {
      const topics = [...topicPatterns].filter(([, pattern]) => pattern.test(q)).map(([topic]) => topic);
      if (topics.length === 1) return { kind: "other-template", topic: topics[0], year: getYear(q) };
      if (topics.length > 1) return { kind: "resource-topic-choice", topics };
    }
    if ((manual && /引き?継ぎ|引継ぎ?/.test(q)) || /(?:引き?継ぎ|引継ぎ?).*(?:資料|テンプレ|ひな[形型]|様式)/.test(q)) return { kind: "handover", year: getYear(q) };
    if (manual) {
      return { kind: phone === email ? "manual-choice" : phone ? "phone-manual" : "email-manual", year: getYear(q) };
    }
    if (/事後報告|終了後の報告|実施報告|活動報告/.test(q) && /ひな[形型]|テンプレ|様式|ファイル|報告書/.test(q)) return { kind: "post-event-report", year: getYear(q) };
    if (/その他のテンプレ|その他の資料|部署別の資料/.test(q)) return { kind: "other-template", year: getYear(q) };
    if (pending === "invitation" && dateReply(q)) return { kind: "invitation", ...readDate(q) };
    return null;
  }
  function getYear(text) {
    const years = [...text.matchAll(japaneseYear)];
    return years.length === 1 ? Number(years[0][1]) : null;
  }

  
  const imageTypes = /.(?:png|jpe?g|webp|svg)$/i;
  function assetPath(path, image) {
    if (typeof path !== "string") return null;
    return (image ? /^templates\/[a-z0-9][a-z0-9_-]{0,95}\.[a-z]+$/.test(path) && imageTypes.test(path) :
      /^originals\/[a-z0-9][a-z0-9_-]{0,95}\.(?:docx|xlsx|pdf|pptx)$/.test(path)) ? path : null;
  }
  function driveUrl(value) {
    if (typeof value !== "string" || value.length > 1500 || !/^https:\/\//.test(value) || /[\s\\]/.test(value)) return null;
    let url;
    try { url = new URL(value); } catch (_) { return null; }
    if (url.username || url.password || url.port) return null;
    const identifier = "[A-Za-z0-9_-]{8,}";
    const isDrive = url.hostname === "drive.google.com" && (new RegExp("^/file/d/" + identifier + "(?:/(?:view|edit))?/?$").test(url.pathname)
      || (url.pathname === "/open" && new RegExp("^" + identifier + "$").test(url.searchParams.get("id") || "")));
    const isDocs = url.hostname === "docs.google.com" && new RegExp("^/(?:document|spreadsheets|presentation)/d/" + identifier + "(?:/(?:edit|view|preview))?/?$").test(url.pathname);
    return isDrive || isDocs ? url.href : null;
  }
  function rasterData(source) {
    if (typeof source !== "string" || source.length > 4000000) return null;
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(source);
    if (!match || match[2].length % 4 !== 0) return null;
    const sig = match[1] === "png" ? "iVBORw0KGgo" : "/9j/";
    return match[2].startsWith(sig) ? source : null;
  }
  function parseCatalog(data, isPublic = false) {
    const resources = isPublic && Array.isArray(data) ? data : data && data.version === 1 && data.resources;
    if (!Array.isArray(resources) || resources.length > 150) throw new Error("形式または件数が正しくありません");
    const parsed = [];
    for (const item of resources) {
      if (!item || !categories.has(item.category) || typeof item.title !== "string" || !item.title.trim() || item.title.length > 160) {
        throw new Error("資料の種類または表示名が正しくありません");
      }
      const out = { category: item.category, title: item.title.trim(), isPublic };
      if (item.year !== undefined) {
        if (!Number.isInteger(item.year) || item.year < 1000 || item.year > 9999) throw new Error("年度が正しくありません");
        out.year = item.year;
      }
      if (item.category === "invitation") {
        const from = iso(item.from), to = iso(item.to);
        if (!from || !to || from > to || from.slice(0, 4) !== to.slice(0, 4) ||
            (out.year && out.year !== Number(from.slice(0, 4)))) {
          throw new Error("依頼状の対象期間が正しくありません");
        }
        out.from = from; out.to = to;
      }
      if (item.category === "contract-example") {
        if (item.url !== undefined) throw new Error("記入例には原本リンクを付けられません");
        out.image = isPublic ? assetPath(item.image, true) : rasterData(item.imageData);
        if (!out.image) throw new Error("記入例の画像形式が正しくありません");
      } else {
        const url = isPublic ? assetPath(item.url, false) : driveUrl(item.url);
        if (!url) throw new Error("資料リンクの形式が正しくありません");
        out.url = url;
        if (isPublic && typeof item.preview === "string") {
          const preview = item.preview.trim().replace(/\s+/g, " ");
          if (preview && Array.from(preview).length <= 180 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(preview)) out.preview = preview;
        }
        if (isPublic) {
          if (typeof item.filename !== "string" || item.filename.length > 180 || !item.filename.trim() ||
              /[\/\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(item.filename) ||
              !item.filename.toLowerCase().endsWith("." + url.split(".").pop())) {
            throw new Error("原本のファイル名が正しくありません");
          }
          out.filename = item.filename;
          out.format = {docx:"Word",xlsx:"Excel",pdf:"PDF",pptx:"PowerPoint"}[url.split(".").pop()];
        } else if (["Word","Excel","PDF","PowerPoint","画像","ファイル"].includes(item.format)) out.format = item.format;
        if (topicPatterns.has(item.topic)) out.topic = item.topic;
      }
      parsed.push(Object.freeze(out));
    }
    return Object.freeze(parsed);
  }
  function selectInvitation(date, privateItems, publicItems) {
    if (!iso(date)) return { state: "invalid" };
    const hits = items => items.filter(item => item.category === "invitation" && item.from <= date && date <= item.to);
    const preferred = hits(privateItems);
    const selected = preferred.length ? preferred : hits(publicItems);
    return selected.length === 1 ? { state: "selected", item: selected[0] } : { state: selected.length ? "overlap" : "unavailable" };
  }
  function selectCategory(kind, year, privateItems, publicItems, topic) {
    const hits = items => items.filter(item => (item.category === kind || (kind === "other-template" && topic && item.category !== "invitation" && item.category !== "contract-example")) && (!year || item.year === year) &&
      (!topic || item.topic === topic));
    const preferred = hits(privateItems);
    const published = hits(publicItems);
    return kind === "other-template" ? preferred.concat(published) : preferred.length ? preferred : published;
  }

  const api = { assetPath, driveUrl, parseCatalog, readDate, route, selectInvitation, selectCategory };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.KyosanResources = api;
})(typeof window !== "undefined" ? window : globalThis);
