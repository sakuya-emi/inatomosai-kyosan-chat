// 学生自治会内規チャット 本体
// - 人工無能（matcher.js）でQ&Aを探して答える
// - データ収集に同意した場合だけ、質問ログとフィードバックを
//   GoogleフォームへURLクエリ＋非表示iframeで送信する（config.js参照）

(function () {
  "use strict";

  const config = window.KYOSAN_CONFIG || { version: "0.0.0", formResponseUrl: "", entries: {} };
  const publicIntents = window.KYOSAN_INTENTS || [];
  const internalIntents = window.KYOSAN_LOCAL_INTENTS || [];
  const intents = publicIntents.concat(internalIntents);
  const publicIntentSet = new Set(publicIntents);
  const matcher = window.KyosanMatcher;
  const resources = window.KyosanResources;
  const emptyResources = Object.freeze([]);
  let publicResources = emptyResources, privateResources = emptyResources;
  let catalogLoaded = false, importVersion = 0, pendingResource = null, dateForm = null, previewSerial = 0;
  const teamsHome = "https://teams.microsoft.com/";
  const resourceTopicNames = {
    sponsor: "協賛部署", spring: "春部署", sports: "体育大会", stage: "ステージ企画", talent: "タレント部署", publicity: "広報部署"
  };
  if (window.KYOSAN_PUBLIC_RESOURCES) {
    try { publicResources = resources.parseCatalog(window.KYOSAN_PUBLIC_RESOURCES, true); }
    catch (_) { /* 無効な公開カタログを推測で補わない */ }
  }
  const invitationBody = resources.parseCatalog([{
    category: "other-template",
    title: "協賛依頼状（送付日未定・本文入りWordひな形）",
    url: "templates/invitation-undated.docx",
    preview: "宛先・日付・行事・回答期限は空欄。挨拶と協賛のお願いの本文が入っています。"
  }], true)[0];
  const publicChecklists = resources.parseCatalog([
    {category: "other-template", title: "依頼を始める前のチェックシート", url: "templates/check-invitation.docx", preview: "送付予定日・宛先・添付を確認し、送付後の記録を残すための白紙です。日付別の正式書式ではありません。"},
    {category: "handover", title: "引き継ぎメモのひな形", url: "templates/handover-notes.docx", preview: "完了したこと、回答待ち、次の担当と期限をまとめるための白紙です。"},
    {category: "contract-blank", title: "契約書を準備するための白紙チェックシート", url: "templates/contract-fields-check.docx", preview: "当事者・協賛内容・支払いなど、正式書式に記入する前の確認用です。この白紙は契約書ではありません。"},
    {category: "post-event-report", title: "実施報告のひな形", url: "templates/post-event-report.docx", preview: "行事の実施内容、協賛への対応、残っている作業を整理してから報告できます。"}
  ], true);

  const chatEl = document.getElementById("chat");
  const formEl = document.getElementById("composer");
  const inputEl = document.getElementById("question");
  const consentBtn = document.getElementById("consent-btn");
  const modalEl = document.getElementById("consent-modal");

  let lastCat = null;

  /* 質問の範囲（行事・部署）。指定するとその範囲の回答を優先する。任意。 */
  const SCOPES = [
    { id: "all", label: "指定なし", cats: null, ids: null },
    { id: "jichikai", label: "自治会全体",
      cats: ["自治会全体", "役員・選挙", "会議", "自治会のお金", "連絡・メール", "備品・情報機器"], ids: [] },
    { id: "spring", label: "春部署", cats: [],
      ids: ["spring-dept", "club-support", "annual-events", "join-jichikai", "sns-contact", "jichikai-purpose"],
      children: [
        { id: "spring-all", label: "春部署全体", cats: [], ids: ["spring-dept", "club-support", "annual-events", "join-jichikai"] },
        { id: "spring-ot", label: "O.T.遊撃", cats: [], ids: ["spring-dept", "jichikai-purpose"] },
        { id: "spring-club", label: "クラブ・サークル紹介", cats: [], ids: ["spring-dept", "club-support"] },
        { id: "spring-exchange", label: "交流会", cats: [], ids: ["spring-dept", "annual-events"] }
      ] },
    { id: "sports", label: "体育大会", cats: [],
      ids: ["sports-day-depts", "annual-events", "equipment", "accounting-rules", "executive-meeting", "who-to-ask"],
      children: ["本部", "審判", "景品", "広報", "音響", "装飾"].map((name) => ({
        id: "sports-" + name, label: name + "部署", cats: [],
        ids: ["sports-day-depts", "org-structure", "equipment", "who-to-ask"]
      })) },
    { id: "inatomosai", label: "稲友祭",
      cats: ["全体像", "当日・終了後", "学生企画・援助金", "ステージ企画", "タレント部署", "運営部署", "広報部署", "装飾部署"],
      ids: ["inatomosai-depts", "org-structure", "duties", "schedule", "rates", "festival-day", "thank-you"],
      children: [
        { id: "ina-kyosan", label: "協賛部署",
          cats: ["全体像", "資料・テンプレート", "企業への依頼", "お金・書類", "パンフレット広告", "協賛品", "当日・終了後", "困ったとき"], ids: [] },
        { id: "ina-タレント", label: "タレント部署", cats: ["タレント部署"],
          ids: ["inatomosai-depts", "org-structure", "festival-day", "who-to-ask"] },
        { id: "ina-運営", label: "運営部署", cats: ["運営部署"],
          ids: ["inatomosai-depts", "org-structure", "festival-day", "who-to-ask", "lost-and-found"] },
        { id: "ina-広報", label: "広報部署", cats: ["広報部署"],
          ids: ["inatomosai-depts", "org-structure", "festival-day", "who-to-ask", "sns-contact"] },
        { id: "ina-装飾", label: "装飾部署", cats: ["装飾部署"],
          ids: ["inatomosai-depts", "org-structure", "festival-day", "who-to-ask", "accounting-rules"] },
        { id: "ina-stage", label: "ステージ企画（＆音響）", cats: ["ステージ企画"],
          ids: ["inatomosai-depts", "org-structure", "festival-day", "equipment"] }
      ] },
    { id: "kyosan", label: "協賛部署",
      cats: ["全体像", "資料・テンプレート", "企業への依頼", "お金・書類", "パンフレット広告", "協賛品", "当日・終了後", "困ったとき"], ids: [] }
  ];
  let currentScope = SCOPES[0];
  let currentScopeParent = SCOPES[0];
  try {
    const saved = localStorage.getItem("kyosan-scope") || "";
    const [parentId, childId] = saved.split("/");
    const parent = SCOPES.find((s) => s.id === parentId);
    if (parent) {
      currentScopeParent = parent;
      currentScope = (parent.children || []).find((c) => c.id === childId) || parent;
    }
  } catch (e) { /* localStorageが使えない環境では指定なし */ }

  (function renderScopes() {
    const wrap = document.getElementById("scope-chips");
    const subRow = document.getElementById("scope-sub-row");
    const subWrap = document.getElementById("scope-sub-chips");
    if (!wrap) return;

    function markActive(container, activeBtn) {
      container.querySelectorAll("button").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-pressed", "false");
      });
      if (activeBtn) {
        activeBtn.classList.add("active");
        activeBtn.setAttribute("aria-pressed", "true");
      }
    }

    function renderChildren(scope) {
      subWrap.innerHTML = "";
      if (!scope.children || !scope.children.length) {
        subRow.hidden = true;
        return;
      }
      subRow.hidden = false;
      scope.children.forEach((child, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = child.label;
        btn.addEventListener("click", () => {
          currentScope = child;
          markActive(subWrap, btn);
          try { localStorage.setItem("kyosan-scope", scope.id + "/" + child.id); } catch (e) {}
        });
        subWrap.appendChild(btn);
        if (currentScope.id === child.id) markActive(subWrap, btn);
      });
    }

    SCOPES.forEach((scope) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = scope.label;
      btn.addEventListener("click", () => {
        currentScope = scope;
        markActive(wrap, btn);
        renderChildren(scope);
        try { localStorage.setItem("kyosan-scope", scope.id); } catch (e) {}
      });
      wrap.appendChild(btn);
      if (scope.id === currentScopeParent.id) {
        markActive(wrap, btn);
        renderChildren(scope);
        requestAnimationFrame(() => {
          wrap.scrollLeft = Math.max(0, btn.offsetLeft - wrap.offsetLeft - 8);
        });
      }
    });
  })();

  /* ---------- 同意 ---------- */
  const CONSENT_KEY = "kyosan-chat-consent";
  function getConsent() {
    try { return localStorage.getItem(CONSENT_KEY); } catch (e) { return null; }
  }
  function setConsent(value) {
    try { localStorage.setItem(CONSENT_KEY, value); } catch (e) { /* 保存できない環境ではその場限り */ }
    renderConsentBtn();
  }
  function renderConsentBtn() {
    const c = getConsent();
    consentBtn.textContent = c === "yes" ? "記録：同意中" : c === "no" ? "記録：同意しない" : "記録：未設定";
    consentBtn.classList.toggle("on", c === "yes");
  }
  consentBtn.addEventListener("click", () => { modalEl.hidden = false; });
  document.getElementById("consent-yes").addEventListener("click", () => {
    setConsent("yes"); modalEl.hidden = true;
  });
  document.getElementById("consent-no").addEventListener("click", () => {
    setConsent("no"); modalEl.hidden = true;
  });
  if (!getConsent()) modalEl.hidden = false;
  renderConsentBtn();

  /* ---------- Googleフォーム送信（URLクエリ＋非表示iframe） ---------- */
  function looksPrivate(text) {
    return /[\w.+-]+@[\w-]+\.[\w.]+/.test(text) ||
           /0\d{1,4}[- ]?\d{1,4}[- ]?\d{3,4}/.test(text);
  }
  function formReady() {
    const e = config.entries || {};
    return Boolean(config.formResponseUrl && e.type && e.question);
  }
  // Automatic logging never submits typed content. Only sendFeedbackNote can send a separate user-approved note.
  function sendToForm(type, intent) {
    if (catalogLoaded || internalIntents.length || getConsent() !== "yes" || !formReady()) return false;
    if (intent && !publicIntentSet.has(intent)) return false;
    const e = config.entries;
    const params = new URLSearchParams();
    params.set(e.type, type);
    params.set(e.question, "本文は送信しません");
    if (e.answer) params.set(e.answer, intent ? intent.id : "(該当なし)");
    if (e.version) params.set(e.version, config.version || "");
    params.set("submit", "Submit");
    const iframe = document.querySelector('iframe[name="kyosan-form-sink"]');
    iframe.src = config.formResponseUrl + "?" + params.toString();
    return true;
  }

  function sendFeedbackNote(intent, fields) {
    if (catalogLoaded || internalIntents.length || getConsent() !== "yes" || !formReady()) return false;
    if (intent && !publicIntentSet.has(intent)) return false;
    const e = config.entries;
    if (!/^entry\.\d+$/.test(e.feedback || "")) return false;
    let dest;
    try { dest = new URL(config.formResponseUrl); } catch (_) { return false; }
    if (dest.origin !== "https://docs.google.com" || !/^\/forms\/d\/e\/[A-Za-z0-9_-]+\/formResponse$/.test(dest.pathname) || dest.search || dest.hash) return false;
    const form = document.createElement("form");
    form.method = "POST";
    form.action = dest.href;
    form.target = "kyosan-form-sink";
    form.hidden = true;
    for (const [name, value] of [
      [e.type, "フィードバック（答えが違う）"],
      [e.question, fields.original],
      [e.answer, intent ? intent.id : "(該当なし)"],
      [e.feedback, "チャットが返した回答：\n" + fields.actual +
        "\n\n本来聞きたかったこと：\n" + fields.expectedQuestion + "\n\n期待した回答：\n" + fields.expectedAnswer],
      [e.version, config.version || ""]
    ]) {
      if (!/^entry\.\d+$/.test(name || "")) continue;
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
    form.remove();
    return true;
  }

  /* ---------- 表示 ---------- */
  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
  // 回答文の簡易整形: **太字** と「- 」の箇条書きだけ対応
  function renderAnswer(text) {
    const lines = text.split("\n");
    let html = "", inList = false;
    for (const line of lines) {
      const rich = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      if (line.startsWith("- ")) {
        if (!inList) { html += "<ul>"; inList = true; }
        html += "<li>" + rich.slice(2) + "</li>";
      } else {
        if (inList) { html += "</ul>"; inList = false; }
        if (line.trim()) html += "<p>" + rich + "</p>";
      }
    }
    if (inList) html += "</ul>";
    return html;
  }
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function scrollBottom() {
    chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" });
  }
  // 送信した自分の質問が画面の一番上に来るまでスクロールする
  function scrollToMessage(el) {
    const top = chatEl.scrollTop + el.getBoundingClientRect().top -
      chatEl.getBoundingClientRect().top - 12;
    chatEl.scrollTo({ top, behavior: reducedMotion ? "auto" : "smooth" });
  }

  function addUserMessage(text) {
    const div = document.createElement("div");
    div.className = "msg user";
    div.innerHTML = '<div class="bubble"></div>';
    div.querySelector(".bubble").textContent = text;
    chatEl.appendChild(div);
    return div;
  }

  function addTyping() {
    const div = document.createElement("div");
    div.className = "msg bot typing";
    div.innerHTML = '<div class="bubble"><span class="typing-dots"><span></span><span></span><span></span></span></div>';
    chatEl.appendChild(div);
    return div;
  }

  function addChips(container, questions) {
    if (!questions || !questions.length) return;
    const row = document.createElement("div");
    row.className = "chips";
    for (const q of questions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.textContent = q;
      btn.addEventListener("click", () => ask(q));
      row.appendChild(btn);
    }
    container.appendChild(row);
  }

  function addFeedbackRow(bubble, intent, original, actual) {
    const row = document.createElement("div");
    row.className = "feedback-row";
    const positive = document.createElement("button");
    positive.type = "button";
    positive.className = "feedback-btn";
    positive.textContent = "役に立った";
    const wrong = document.createElement("button");
    wrong.type = "button";
    wrong.className = "feedback-btn";
    wrong.textContent = "答えが違う";
    wrong.setAttribute("aria-expanded", "false");
    row.append(positive, wrong);
    bubble.appendChild(row);
    const done = (text) => {
      const p = document.createElement("p");
      p.className = "feedback-done";
      p.setAttribute("role", "status");
      p.textContent = text;
      row.replaceWith(p);
    };
    let panel = null;
    positive.addEventListener("click", () => {
      if (panel) { for (const el of panel.querySelectorAll("textarea")) el.value = ""; panel.remove(); panel = null; }
      done(sendToForm("フィードバック（役に立った）", intent)
        ? "選んだ評価を送信しました。質問文は送っていません。"
        : "記録への同意、または送信先の設定がないため、送信していません。");
    });
    wrong.addEventListener("click", () => {
      if (panel) { panel.querySelector("[data-expected-question]").focus(); return; }
      panel = document.createElement("form");
      panel.className = "feedback-panel";
      panel.setAttribute("aria-label", "回答へのフィードバック");
      const values = {};
      const field = (key, heading, value, max, placeholder) => {
        const label = document.createElement("label");
        label.textContent = heading;
        const textarea = document.createElement("textarea");
        textarea.rows = key === "actual" ? 4 : 2;
        textarea.maxLength = max;
        textarea.autocomplete = "off";
        textarea.spellcheck = false;
        textarea.value = value;
        if (placeholder) textarea.placeholder = placeholder;
        if (key === "expectedQuestion") textarea.dataset.expectedQuestion = "";
        label.appendChild(textarea); values[key] = {textarea, max};
        return label;
      };
      const expectedQ = field("expectedQuestion", "本来聞きたかったこと", original, 800);
      const expectedA = field("expectedAnswer", "期待した回答", "", 2400, "例：掲載場所と掲載サイズを知りたかった");
      const originalQ = field("original", "実際の質問", original, 800);
      const actualA = field("actual", "チャットが返した回答", actual, 4800);
      const context = document.createElement("details");
      context.className = "feedback-context";
      context.open = true;
      const summary = document.createElement("summary");
      summary.textContent = "実際の質問・回答を確認／修正";
      context.append(summary, originalQ, actualA);
      const note = document.createElement("p");
      note.className = "feedback-privacy";
      note.textContent = "実際の質問・回答と、期待した質問・回答の4項目をGoogleフォームへ送ります。送る前に氏名・社名・連絡先・機密事項を除いてください。";
      const checkLabel = document.createElement("label");
      checkLabel.className = "consent-check";
      const check = document.createElement("input");
      check.type = "checkbox";
      checkLabel.append(check, document.createTextNode("実際の質問・回答を確認し、この4項目を送る"));
      check.addEventListener("change", () => {
        if (check.checked && !context.open) context.open = true;
      });
      const status = document.createElement("p");
      status.setAttribute("role", "status");
      status.className = "feedback-form-status";
      if (getConsent() !== "yes") status.textContent = "記録への同意がオフです。送るには右上の「記録」から同意してください。";
      const actions = document.createElement("div");
      actions.className = "feedback-actions";
      const send = document.createElement("button");
      send.type = "submit";
      send.className = "send-feedback";
      send.textContent = "Googleフォームに送る";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "feedback-btn";
      cancel.textContent = "キャンセル";
      cancel.addEventListener("click", () => {
        for (const v of Object.values(values)) v.textarea.value = "";
        panel.remove(); panel = null;
        wrong.setAttribute("aria-expanded", "false");
        wrong.focus();
      });
      actions.append(send, cancel);
      panel.append(expectedQ, expectedA, context, note, checkLabel, actions, status);
      panel.addEventListener("submit", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const fields = {};
        for (const [key,{textarea,max}] of Object.entries(values)) {
          const v = textarea.value.trim();
          if (!v || Array.from(v).length > max || looksPrivate(v)) {
            if (context.contains(textarea)) context.open = true;
            status.textContent = !v ? "4項目すべて確認・入力してください。" : Array.from(v).length > max
              ? "長い項目を、必要なところだけに絞ってください。"
              : "メールアドレスや電話番号のような記載を削ってください。送信していません。";
            textarea.focus();
            return;
          }
          fields[key] = v;
        }
        if (!check.checked) {
          context.open = true;
          status.textContent = "4項目を確認してから、送信への同意にチェックしてください。";
          check.focus(); return;
        }
        if (!sendFeedbackNote(intent, fields)) {
          status.textContent = "記録への同意、または送信先の設定がないため、送信していません。";
          return;
        }
        for (const v of Object.values(values)) v.textarea.value = "";
        panel.remove(); panel = null;
        done("確認した4項目の送信をGoogleフォームにリクエストしました。");
      });
      row.after(panel);
      wrong.setAttribute("aria-expanded", "true");
      values.expectedQuestion.textarea.focus();
    });
  }

  function addBotMessage(html, options) {
    const opts = options || {};
    const div = document.createElement("div");
    div.className = chatEl.childElementCount === 0 ? "msg bot bun-welcome" : "msg bot";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.innerHTML = html;
    const actualAnswer = opts.feedbackFor ? Array.from(bubble.childNodes).map(el => el.textContent.trim()).filter(Boolean).join("\n\n") + (opts.chips?.length ? "\n\n表示した候補： " + opts.chips.join("／") : "") : "";
    const mascot = document.createElement("span");
    mascot.className = "bun-avatar";
    mascot.setAttribute("aria-hidden", "true");
    const portrait = document.createElement("img");
    portrait.src = "assets/mascot.png";
    portrait.alt = "";
    portrait.width = 125;
    portrait.height = 168;
    mascot.appendChild(portrait);
    const name = document.createElement("p");
    name.className = "bun-name";
    name.textContent = "ぶんちゃん";
    bubble.prepend(name);
    div.append(mascot, bubble);
    chatEl.appendChild(div);
    if (opts.chips) addChips(bubble, opts.chips);
    if (opts.feedbackFor) addFeedbackRow(bubble, opts.feedbackFor.intent, opts.feedbackFor.question, actualAnswer);
    return bubble;
  }

  /* ---------- 資料選び: 日付やファイルは曖昧一致では案内しない ---------- */
  function clearPendingResource() {
    pendingResource = null;
    if (dateForm) {
      for (const control of dateForm.elements) control.disabled = true;
      dateForm = null;
    }
  }
  function configureExternalLink(link) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.referrerPolicy = "no-referrer";
  }
  function addResourceLink(bubble, item) {
    const link = document.createElement("a");
    const name = item.title + (item.year ? "（" + item.year + "年度）" : "");
    link.className = "resource-link";
    link.href = item.url;
    if (!item.isPublic) {
      link.textContent = name + "をDriveで開く";
      configureExternalLink(link);
      bubble.dataset.privateResource = "true";
      bubble.appendChild(link);
      return;
    }
    const card = document.createElement("section");
    card.className = "resource-file-card";
    const title = document.createElement("p");
    title.className = "resource-download-title";
    title.textContent = name;
    card.appendChild(title);
    if (item.preview) {
      const summary = document.createElement("p");
      summary.className = "resource-download-preview";
      summary.textContent = item.preview;
      card.appendChild(summary);
    }
    window.KyosanPreview?.addTo(card, {title:name, url:item.url});
    const format = {docx:"Word",xlsx:"Excel",pdf:"PDF"}[item.url.split(".").pop()] || "ファイル";
    link.classList.add("resource-file-download");
    link.download = "";
    link.textContent = format + "をダウンロード";
    link.setAttribute("aria-label", name + "を" + format + "でダウンロード");
    card.appendChild(link);
    bubble.appendChild(card);
  }
  function showProtectedResource(roster) {
    const title = roster ? "協賛企業の一覧は内部資料です" : "この資料は関係者向けです";
    const copy = roster
      ? "企業名や一覧の中身はここには表示しません。大学アカウントでTeamsを開き、「学生自治会」チームの該当年度の協賛資料を確認してください。"
      : "連絡先・個別条件・口座情報・署名済みの原本などはここには表示しません。大学アカウントでTeamsを開き、「学生自治会」チームで閲覧権限のある資料を確認してください。";
    const bubble = addBotMessage('<p class="answer-title">' + title + '</p><p>' + copy + '</p>');
    bubble.dataset.privateResource = "true";
    const link = document.createElement("a");
    link.className = "resource-link";
    link.textContent = "Microsoft Teamsを開く";
    link.href = teamsHome;
    configureExternalLink(link);
    bubble.appendChild(link);
  }
  function showDateInput(reason) {
    const bubble = addBotMessage('<p class="answer-title">依頼状を送る予定日はいつですか？</p><p>' +
      escapeHtml(reason) + '年・月・日を指定すると、確認できた対象期間だけを照合します。</p>');
    const form = document.createElement("form");
    form.className = "resource-date";
    const label = document.createElement("label");
    label.textContent = "送付予定日";
    const date = document.createElement("input");
    date.type = "date";
    date.min = "1000-01-01";
    date.max = "9999-12-31";
    date.required = true;
    label.appendChild(date);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "send-btn";
    submit.textContent = "この日で照合";
    form.append(label, submit);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (form !== dateForm || !date.value || !form.reportValidity()) return;
      const selectedDate = date.value;
      clearPendingResource();
      ask("依頼状の書式：送付予定日 " + selectedDate);
    });
    bubble.append(form);
    const blankNote = document.createElement("p");
    blankNote.textContent = "送付日が未定なら、先に日付欄が空の依頼状本文を使えます。";
    bubble.append(blankNote);
    addResourceLink(bubble, invitationBody);
    pendingResource = "invitation";
    dateForm = form;
  }
  const displayDate = value => value.replace(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/, "$1年$2月$3日");
  function handleResourceQuestion(question) {
    const route = resources.route(question, pendingResource);
    clearPendingResource();
    if (!route) return false;
    const {kind, state, date, year, topic} = route;
    if (kind === "protected-sponsors" || kind === "protected-documents") {
      showProtectedResource(kind === "protected-sponsors");
    } else if (kind === "resource-directory") {
      addBotMessage('<p class="answer-title">探している資料を選んでください</p>', {
        chips:["依頼状の書式を選ぶ", "契約書", "マニュアル", "部署別の資料", "協賛の依頼メモを作る", "協賛企業一覧（内部）"]
      });
    } else if (kind === "resource-topic-choice") {
      addBotMessage('<p class="answer-title">どの部署・行事の資料を見ますか？</p>', {
        chips:route.topics.map(key => resourceTopicNames[key] + "の資料")
      });
    } else if (kind === "deadline") {
      addBotMessage('<p class="answer-title">書式の対象期間は締切ではありません</p>' +
        '<p>締切や必着日を、このチャットの資料一覧からは確認できません。最新の公式案内か協賛部署の担当者に確認してください。</p>',
        {chips:["依頼状の書式を選ぶ"]});
    } else if (kind === "invitation") {
      if (state !== "exact") {
        const reason = state === "invalid" ? "実在する日付を指定してください。" :
          state === "ambiguous" ? "日付を1つに絞ってください。" :
          state === "year-required" ? "年も含めて指定してください。" : "";
        showDateInput(reason);
      } else {
        const hit = resources.selectInvitation(date, privateResources, publicResources);
        if (hit.state === "selected") {
          const resource = hit.item;
          const bubble = addBotMessage('<p class="answer-title">送付予定日：' + escapeHtml(displayDate(date)) +
            '</p><p>書式の対象：' + escapeHtml(displayDate(resource.from)) + ' ～ ' + escapeHtml(displayDate(resource.to)) +
            '（両端を含む）</p><p>この期間は書式選びの目安で、送付締切ではありません。</p>');
          if (!resource.isPublic) bubble.dataset.privateResource = "true";
          addResourceLink(bubble, resource);
        } else {
          const unconfirmed = hit.state === "overlap"
            ? "対象の書式が複数あり、どれを使うか確認できません。"
            : "この送付予定日に対応する書式は確認できません。";
          const bubble = addBotMessage('<p class="answer-title">送付予定日：' + escapeHtml(displayDate(date)) +
            '</p><p>' + unconfirmed + ' 担当部署には日付別の正式書式を確認してください。</p>' +
            '<p>下のWordは日付欄が空の依頼状本体です。別の期間の書式を選んだものではありません。</p>', {chips:["依頼状の書式を選ぶ"]});
          addResourceLink(bubble, invitationBody);
        }
      }
    } else if (kind === "manual-choice") {
      addBotMessage('<p class="answer-title">どの資料を探していますか？</p><p>必要な場面を選んでください。</p>',
        {chips: ["電話マニュアル", "メールマニュアル", "引き継ぎテンプレート", "その他の資料"]});
    } else if (kind === "contract-choice") {
      addBotMessage('<p class="answer-title">記入例と白紙、どちらを見ますか？</p><p>記入例はチャット内の見本画像だけです。</p>',
        {chips: ["契約書の記入例", "契約書の白紙テンプレート"]});
    } else {
      const available = resources.selectCategory(kind, year, privateResources, publicResources, topic);
      if (kind === "contract-example") {
        const bubble = addBotMessage('<p class="answer-title">契約書の記入例（閲覧用）</p><p>' +
          (available.length ? '記入する場所の参考にしてください。原本・署名済みファイルは案内しません。' : '確認済みの画像はありません。実物の原本は案内しません。') +
          '</p>', {chips:["契約書の白紙テンプレート"]});
        for (const item of available) {
          const figure = document.createElement("figure");
          figure.className = "resource-image";
          const caption = document.createElement("figcaption");
          caption.textContent = item.title + (item.year ? "（" + item.year + "年度）" : "");
          const image = document.createElement("img");
          image.alt = item.title;
          image.src = item.image;
          image.referrerPolicy = "no-referrer";
          figure.append(caption, image);
          bubble.append(figure);
          if (!item.isPublic) bubble.dataset.privateResource = "true";
        }
      } else {
        const categoryNames = {
          "contract-blank":"契約書の白紙", "phone-manual":"電話マニュアル", "email-manual":"メールマニュアル",
          "handover":"引き継ぎ資料", "post-event-report":"実施報告のひな形", "other-template":"その他の資料"
        };
        const backup = !year && !topic && !available.length ? publicChecklists.filter(item => item.category === kind) : [];
        const copy = available.length ? "登録された資料です。年度や配布権限を確認して使ってください。" :
          backup.length ? "正式な書式は確認できません。以下は項目整理用の白紙です。正式な契約書や提出様式の代わりには使えません。" :
          "該当する確認済み資料がありません。担当部署に確認するか、権限のある資料カタログを読み込んでください。";
        const bubble = addBotMessage('<p class="answer-title">' + escapeHtml(topic ? resourceTopicNames[topic] + "の資料" : categoryNames[kind] || "資料") + '</p><p>' + copy + '</p>');
        for (const item of available.concat(backup)) addResourceLink(bubble, item);
      }
    }
    return true;
  }

  const resourceInput = document.getElementById("resource-file");
  const resourceStatus = document.getElementById("resource-status");
  const resourceClear = document.getElementById("resource-clear");
  function clearCatalog() {
    ++importVersion;
    privateResources = emptyResources;
    catalogLoaded = false;
    clearPendingResource();
    resourceClear.hidden = true;
    for (const bubble of chatEl.querySelectorAll('[data-private-resource="true"]')) bubble.closest('.msg').remove();
  }
  resourceClear.addEventListener("click", () => {
    clearCatalog();
    resourceStatus.textContent = "このタブからカタログとその資料表示を取り除きました。";
    resourceInput.focus();
  });
  resourceInput.addEventListener("change", async () => {
    const file = resourceInput.files[0];
    if (!file) return;
    resourceInput.value = "";
    const attempt = ++importVersion;
    resourceStatus.textContent = "読み込み中…";
    try {
      if (file.size > 12000000) throw new Error();
      const parsed = resources.parseCatalog(JSON.parse(await file.text()));
      if (attempt !== importVersion) return;
      clearCatalog();
      privateResources = parsed;
      catalogLoaded = true;
      resourceClear.hidden = false;
      resourceStatus.textContent = "資料 " + parsed.length + "件をこのタブに読み込みました。";
    } catch (_) {
      if (attempt !== importVersion) return;
      resourceStatus.textContent = "カタログを読み込めませんでした。JSONの版、日付、資料リンクと画像形式を確認してください。";
    }
  });

  /* ---------- 質問処理 ---------- */
  let activeOfficeWizard = null;
  function startOfficeWizard() {
    clearPendingResource();
    activeOfficeWizard?.close();
    const b = addBotMessage('');
    if (window.KyosanOfficeWizard) activeOfficeWizard = window.KyosanOfficeWizard.mount(b);
    else b.appendChild(document.createTextNode("書類作成機能を読み込めません。画面を再読み込みしてください。"));
  }
  function ask(rawQuestion) {
    const question = String(rawQuestion || "").trim();
    if (!question) return;
    if (/^(?:協賛の)?(?:依頼メモ|協賛メモ|協賛台帳)(?:を)?(?:作る|作りたい|入力する|出力)(?:[。！!])?$/.test(question)) {
      const buttonRequest = addUserMessage("協賛の依頼メモを作る");
      startOfficeWizard();
      requestAnimationFrame(() => scrollToMessage(buttonRequest));
      return;
    }
    const userEl = addUserMessage(question);
    if (question === "メール返信を作る") {
      clearPendingResource();
      requestAnimationFrame(() => scrollToMessage(userEl));
      setTimeout(startMailWizard, reducedMotion ? 0 : 350);
      return;
    }
    // 自分の質問が画面の一番上に移るまでアニメーションでスクロールし、
    // 回答はその下に出す（画面が切り替わったことが分かるように）
    requestAnimationFrame(() => scrollToMessage(userEl));
    const typingEl = addTyping();
    setTimeout(() => {
      typingEl.remove();
      answerQuestion(question);
    }, reducedMotion ? 0 : 550);
  }

  function answerQuestion(question) {
    const before = chatEl.childElementCount;
    if (handleResourceQuestion(question)) {
      const last = chatEl.lastElementChild;
      const bubble = last?.matches(".msg.bot") ? last.querySelector(".bubble") : null;
      if (chatEl.childElementCount > before && bubble && !bubble.dataset.privateResource &&
          !catalogLoaded && !internalIntents.length && !looksPrivate(question)) {
        const response = Array.from(bubble.children).filter(el =>
          el.matches("p:not(.bun-name),ul,ol,.chips,.resource-file-card") && !el.hidden
        ).map(el => {
          if (el.matches(".resource-file-card")) {
            return "案内した資料: " + (el.querySelector(".resource-download-title")?.textContent || "");
          }
          return el.matches(".chips") ? Array.from(el.children).map(c=>c.textContent).join("／") : el.textContent.trim();
        }).filter(Boolean).join("\n\n");
        if (response) addFeedbackRow(bubble, null, question, response);
      }
      return;
    }
    const oneChar = Array.from(matcher.normalize(question)).length <= 1;
    const result = oneChar ? {level: "fallback", intent: null, candidates: []} : matcher.match(question, intents, {
      lastCat,
      scope: currentScope.cats || currentScope.ids
        ? { cats: currentScope.cats || [], ids: currentScope.ids || [] }
        : null
    });
    const privateHit = looksPrivate(question);
    const loggable = !privateHit && !catalogLoaded && !internalIntents.length &&
      (!result.intent || publicIntentSet.has(result.intent));

    if (result.level === "answer") {
      const intent = result.intent;
      lastCat = intent.cat;
      addBotMessage(
        '<p class="answer-title">' + escapeHtml(intent.title) + "</p>" +
        renderAnswer(intent.answer) +
        (privateHit ? '<p class="privacy-note">個人情報らしき内容が含まれていたため、この質問は記録しませんでした。</p>' : ""),
        { chips: intent.follow || [], feedbackFor: loggable ? { intent, question } : null }
      );
      if (loggable) sendToForm("質問ログ", intent);
    } else if (result.level === "maybe") {
      const candidates = result.candidates.map((c) => c.intent.examples[0] || c.intent.title);
      addBotMessage(
        '<p class="answer-title">何について知りたいですか？</p>' +
        '<p class="maybe-note">まだ回答を絞れません。近い候補を選ぶか、知りたいことを少し具体的に教えてください。</p>',
        { chips: [...new Set(candidates)], feedbackFor: loggable ? { intent: null, question } : null }
      );
      if (loggable) sendToForm("質問ログ（候補のみ）", null);
    } else {
      const candidates = result.candidates.map((c) => c.intent.examples[0] || c.intent.title);
      addBotMessage(
        "<p>すみません、用意しているQ&amp;Aでは答えられませんでした。</p>" +
        "<p>近いものがあれば選んでください。なければ、言い方を変えて聞いてください。急ぎの場合は部署長へ。</p>" +
        (privateHit ? '<p class="privacy-note">個人情報らしき内容が含まれていたため、この質問は記録しませんでした。</p>' : ""),
        { chips: candidates, feedbackFor: loggable ? { intent: null, question } : null }
      );
      if (loggable) sendToForm("質問ログ", null);
    }
  }

  formEl.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const q = inputEl.value;
    inputEl.value = "";
    inputEl.style.height = "auto";
    ask(q);
  });
  inputEl.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      formEl.requestSubmit();
    }
  });
  inputEl.addEventListener("input", () => {
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 140) + "px";
  });

  /* ---------- Q&A照会（サイドバー） ---------- */
  const searchEl = document.getElementById("qa-search");
  const catRowEl = document.getElementById("cat-row");
  const listEl = document.getElementById("qa-list");
  let activeCat = "すべて";

  const categories = ["すべて"].concat([...new Set(intents.map((i) => i.cat))]);
  for (const cat of categories) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cat-chip";
    btn.textContent = cat;
    btn.setAttribute("aria-pressed", cat === activeCat ? "true" : "false");
    btn.addEventListener("click", () => {
      activeCat = cat;
      catRowEl.querySelectorAll(".cat-chip").forEach((el) =>
        el.setAttribute("aria-pressed", el.textContent === cat ? "true" : "false"));
      renderList();
    });
    catRowEl.appendChild(btn);
  }

  function renderList() {
    const q = matcher.normalize(searchEl.value);
    listEl.innerHTML = "";
    const hits = intents.filter((intent) => {
      if (activeCat !== "すべて" && intent.cat !== activeCat) return false;
      if (!q) return true;
      const haystack = matcher.normalize(
        intent.title + intent.cat + (intent.examples || []).join("") +
        (intent.kw || []).map((k) => k[0]).join("") + intent.answer
      );
      return haystack.includes(q);
    });
    if (!hits.length) {
      const li = document.createElement("li");
      li.className = "qa-empty";
      li.textContent = "該当するQ&Aがありません。チャットで直接聞いてみてください。";
      listEl.appendChild(li);
      return;
    }
    for (const intent of hits) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "qa-item";
      btn.innerHTML =
        '<span class="qa-cat"></span><span class="qa-title"></span>' +
        (intent.private ? '<span class="qa-private">内部</span>' : "");
      btn.querySelector(".qa-cat").textContent = intent.cat;
      btn.querySelector(".qa-title").textContent = intent.title;
      btn.addEventListener("click", () => {
        sidebarEl.classList.remove("open"); backdropEl.hidden = true;
        ask(intent.examples[0] || intent.title);
      });
      li.appendChild(btn);
      listEl.appendChild(li);
    }
  }
  searchEl.addEventListener("input", renderList);
  renderList();

  /* ---------- よくある質問（部署・範囲ごとに切り替え） ---------- */
  (function renderPopular() {
    const pop = window.KYOSAN_POPULAR;
    if (!pop) return;
    const groups = Array.isArray(pop.groups) && pop.groups.length
      ? pop.groups
      : (Array.isArray(pop.ids) && pop.ids.length ? [{ id: "all", label: "全体", ids: pop.ids }] : []);
    if (!groups.length) return;
    const tabsEl = document.getElementById("popular-tabs");
    const listEl = document.getElementById("popular-list");

    function renderGroup(group) {
      listEl.innerHTML = "";
      let shown = 0;
      group.ids.forEach((id) => {
        const intent = intents.find((it) => it.id === id);
        if (!intent) return;
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        const rank = document.createElement("span");
        rank.className = "popular-rank";
        rank.textContent = String(shown + 1);
        const label = document.createElement("span");
        label.textContent = intent.title;
        btn.append(rank, label);
        btn.addEventListener("click", () => {
          document.getElementById("sidebar").classList.remove("open");
          const bd = document.getElementById("sidebar-backdrop");
          if (bd) bd.hidden = true;
          ask(intent.examples && intent.examples[0] ? intent.examples[0] : intent.title);
        });
        li.appendChild(btn);
        listEl.appendChild(li);
        shown++;
      });
      listEl.classList.remove("switching");
      void listEl.offsetWidth;
      listEl.classList.add("switching");
      return shown;
    }

    let anyShown = false;
    groups.forEach((group, i) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.textContent = group.label;
      tab.setAttribute("role", "tab");
      tab.className = i === 0 ? "active" : "";
      tab.setAttribute("aria-selected", i === 0 ? "true" : "false");
      tab.addEventListener("click", () => {
        tabsEl.querySelectorAll("button").forEach((b) => {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        tab.classList.add("active");
        tab.setAttribute("aria-selected", "true");
        renderGroup(group);
      });
      tabsEl.appendChild(tab);
    });
    anyShown = renderGroup(groups[0]) > 0;
    if (anyShown) document.getElementById("popular").hidden = false;
  })();

  const sidebarEl = document.getElementById("sidebar");
  const backdropEl = document.getElementById("sidebar-backdrop");
  const menuBtn = document.getElementById("menu-btn");
  function syncMenuBtn(open) {
    menuBtn.classList.toggle("is-open", open);
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    menuBtn.setAttribute("aria-label", open ? "Q&A一覧を閉じる" : "Q&A一覧を開く");
  }
  function setMobileSidebar(open) {
    sidebarEl.classList.toggle("open", open);
    backdropEl.hidden = !open;
    syncMenuBtn(open);
  }
  menuBtn.addEventListener("click", () => {
    if (window.innerWidth <= 820) {
      setMobileSidebar(!sidebarEl.classList.contains("open"));
    } else {
      const collapsed = document.querySelector(".layout").classList.toggle("sidebar-collapsed");
      syncMenuBtn(!collapsed);
    }
  });
  backdropEl.addEventListener("click", () => setMobileSidebar(false));
  function syncMenuBtnForViewport() {
    if (window.innerWidth <= 820) {
      syncMenuBtn(sidebarEl.classList.contains("open"));
    } else {
      syncMenuBtn(!document.querySelector(".layout").classList.contains("sidebar-collapsed"));
    }
  }
  syncMenuBtnForViewport();
  window.addEventListener("resize", syncMenuBtnForViewport);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") setMobileSidebar(false);
  });

/* ---------- メール返信ウィザード ----------
メール全文の理解はせず、「何を聞かれているか」を選択してもらい、
テンプレートで返信文を組み立てる。貼り付けた本文は記録・送信しない。 */
const MAIL_TOPICS = [
{ id: "schedule", label: "日程調整（訪問・打ち合わせの日時）", kw: ["日程", "候補", "訪問", "アポ", "打ち合わせ", "お伺い", "何時", "ご都合"]},
{ id: "sponsor-decided", label: "協賛決定の連絡を受けた", kw: ["実施決定", "協賛いたします", "協賛させて", "決定いたしました"]},
{ id: "sponsor-request", label: "協賛のお願いをしたい（こちらから依頼）", kw: ["協賛のお願い", "ご協賛", "ご検討いただけ", "協賛依頼"]},
{ id: "money", label: "金額・掲載料・振込先の確認", kw: ["金額", "掲載料", "料金", "費用", "振込", "振込先", "お支払い", "いくら", "口座"]},
{ id: "ad-data", label: "広告データの提出・修正・表記確認", kw: ["広告", "データ", "原稿", "入稿", "デザイン", "ロゴ", "表記", "枠なし", "広告枠", "パンフレット", "掲載"]},
{ id: "documents", label: "契約書・依頼状・請求書・領収書の手続き", kw: ["契約書", "請求書", "領収書", "依頼状", "書類", "押印", "署名"]},
{ id: "goods", label: "協賛品の発送・受け取り", kw: ["協賛品", "物品", "景品", "受け取り", "受取", "発送", "配送", "納品"]},
{ id: "send-materials", label: "企画書・資料を送ってほしいと言われた", kw: ["資料", "送って", "お送り", "添付", "企画書", "協賛資料"]},
{ id: "thanks-report", label: "お礼・終了報告を送りたい", kw: ["お礼", "ありがとう", "報告書", "終了", "無事"]},
{ id: "decline", label: "相手からお断り・辞退の連絡を受けた", kw: ["辞退", "見送", "難しい", "お断り", "今回は"]},
{ id: "question", label: "相手からの質問・確認事項に答える", kw: ["ご質問", "教えて", "確認させて", "いかがでしょうか", "でしょうか"]},
{ id: "other", label: "その他（当てはまるものがない）", kw: []}
];
const MAIL_STANCES = [
{ id: "accept", label: "相手の提案・内容を受け入れる", desc: "承知したことと、次の手続きを進めることを伝えます"},
{ id: "propose", label: "こちらから日時候補を提示する", desc: "学生側が訪問・打ち合わせの候補日時を出します"},
{ id: "check", label: "部署内で確認してから改めて返答する", desc: "即答せず、確認後に連絡することを伝えます"},
{ id: "answer", label: "相手の質問に回答する", desc: "聞かれた内容への回答を本文に入れます"},
{ id: "request", label: "こちらからお願い・依頼をする", desc: "協賛や協力のお願いを切り出します"},
{ id: "apologize", label: "遅れ・不備をお詫びする", desc: "学生側の対応の遅れや不備について謝罪します"},
{ id: "decline", label: "希望に添えないことを丁重に伝える", desc: "代替案の提示や、改めて相談する形にします"},
{ id: "attach", label: "資料を添付して送る", desc: "添付資料の案内と確認のお願いを入れます"}
];
const MAIL_HISTORIES = [
{ id: "first", label: "初めて連絡する相手", desc: "「突然のご連絡失礼いたします」から始めます"},
{ id: "continuing", label: "前回に続くやり取り", desc: "前回の連絡へのお礼から始めます"},
{ id: "long-gap", label: "間が空いた相手への連絡", desc: "「ご無沙汰しております」から始めます"},
{ id: "none", label: "特になし（経緯は書かない）", desc: "通常の挨拶から始めます"}
];
const MAIL_NEXT_ACTIONS = [
{ id: "none", label: "特になし（お願いは書かない）"},
{ id: "confirm", label: "内容を確認してほしい"},
{ id: "sign", label: "署名・捺印して返送してほしい"},
{ id: "reply-date", label: "日程の可否を返信してほしい"},
{ id: "send-data", label: "広告データ・資料を送ってほしい"},
{ id: "pay", label: "振込手続きをお願いしたい"},
{ id: "wait", label: "こちらからの次の連絡を待ってほしい"}
];
const MAIL_URGENCIES = [
{ id: "none", label: "期限は書かない"},
{ id: "soon", label: "できるだけ早めにお願いしたい", desc: "日付は明記せず、早めの対応をお願いします"},
{ id: "deadline", label: "日付を指定して期限を書く", desc: "次の入力欄で期限の日付を指定します"}
];
const MAIL_ATTACHMENTS = [
{ id: "none", label: "添付なし"},
{ id: "request-letter", label: "依頼状を添付する"},
{ id: "proposal", label: "企画書を添付する"},
{ id: "contract", label: "契約書・請求書を添付する"},
{ id: "pamphlet", label: "昨年度パンフレットを添付する"},
{ id: "report", label: "報告書・写真を添付する"},
{ id: "other-file", label: "その他のファイルを添付する", desc: "ファイル名は次の入力欄で指定します"}
];

function wizardChoices(bubble, choices, onPick, suggestedId) {
const row = document.createElement("div");
row.className = "wizard-choices";
choices.forEach((choice) => {
const btn = document.createElement("button");
btn.type = "button";
const main = document.createElement("span");
main.textContent = choice.label + (choice.id === suggestedId? "（推測）": "");
btn.appendChild(main);
if (choice.desc) {
const desc = document.createElement("span");
desc.className = "choice-desc";
desc.textContent = choice.desc;
btn.appendChild(desc);
}
if (choice.id === suggestedId) btn.className = "suggested";
btn.addEventListener("click", () => {
row.querySelectorAll("button").forEach((b) => { b.disabled = true;});
btn.disabled = false;
const userEl = addUserMessage(choice.label);
requestAnimationFrame(() => scrollToMessage(userEl));
onPick(choice);
});
row.appendChild(btn);
});
bubble.appendChild(row);
return row;
}

function wizardStep(title, why) {
return addBotMessage(
'<p class="wizard-q">' + title + "</p>" +
(why? '<p class="wizard-why">' + why + "</p>": "")
);
}

function maskPrivateInfo(text) {
let count = 0;
const masked = String(text || "")
.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, () => { count++; return "〈メールアドレス〉"; })
.replace(/0\d{1,4}[- ]\d{1,4}[- ]\d{3,4}/g, () => { count++; return "〈電話番号〉"; })
.replace(/https?:\/\/[^\s]+/g, () => { count++; return "〈URL〉"; });
return { masked, count };
}

function classifyMailTopic(text) {
let best = null;
let bestScore = 0;
for (const topic of MAIL_TOPICS) {
let score = 0;
for (const kw of topic.kw) if (text.includes(kw)) score++;
if (score > bestScore) { bestScore = score; best = topic;}
}
return bestScore > 0? best.id: null;
}

function buildMailDraft(state) {
// 学生自治会側が、企業・大学・関係者へ返す前提の文面
const to = state.addressee || "〈宛名〉様";
const isCompany = state.partner === "company";
const senderRole = isCompany
? "名古屋文理大学 稲友祭実行委員会 協賛担当"
: "名古屋文理大学 学生自治会";
const greeting = state.history === "first"
? "突然のご連絡失礼いたします。"
: state.history === "long-gap"
? "ご無沙汰しております。"
: state.history === "continuing"
? "先日はご連絡いただき、誠にありがとうございました。"
: "お世話になっております。";
const intro = greeting + "\n" + senderRole + (isCompany? "を担当しております、〈氏名〉と申します。": "の〈氏名〉と申します。") +
(isCompany? "\n稲友祭へのご協賛につきまして、日頃よりご理解とご協力をいただき、誠にありがとうございます。": "");

const topicLine = {
schedule: "訪問日程",
money: "掲載料・お振込",
"sponsor-decided": "ご協賛",
"sponsor-request": "稲友祭へのご協賛のお願い",
"ad-data": "パンフレット広告データ",
documents: "契約書・依頼状等の書類",
goods: "協賛品",
"send-materials": "企画書・資料",
"thanks-report": "稲友祭終了のご報告",
decline: "ご連絡",
question: "ご質問",
other: "ご連絡"
}[state.topic] || "ご連絡";

const bodyByStance = {
accept: topicLine + "の件、ご連絡いただきありがとうございます。\nご提示いただいた内容で承知いたしました。学生側で次の手続きを進めさせていただきます。\n進捗がありましたら、改めてこちらからご連絡いたします。",
propose: topicLine + "の件、ご連絡いただきありがとうございます。\nこちらからお伺いする日程として、下記の候補はいかがでしょうか。\n\n" + (state.detail || "〈候補日時を入力〉") + "\n\nご都合のよい日時がございましたら、お知らせいただけますと幸いです。いずれもご都合が合わない場合は、改めて候補をご提示いたします。\nお忙しいところ恐れ入りますが、よろしくお願いいたします。",
check: topicLine + "の件、ご連絡いただきありがとうございます。\n学生側で確認が必要なため、部署内で確認のうえ、改めてご連絡させていただきます。" + (state.detail? "\n" + state.detail + "までにご連絡いたします。": "") + "\nお時間をいただき恐れ入りますが、何卒よろしくお願いいたします。",
answer: topicLine + "の件、ご連絡いただきありがとうございます。\nご質問いただいた内容につきまして、下記のとおりご回答いたします。\n\n" + (state.detail || "〈回答内容を入力〉") + "\n\nご不明な点がございましたら、お気軽にお知らせください。",
request: "このたび、" + topicLine + "につきまして、ご相談させていただきたくご連絡いたしました。\n" + (state.detail || "〈お願いしたい内容を入力〉") + "\n学生団体のため至らぬ点もございますが、ご検討いただけますと幸いです。ご不明な点がございましたら、お気軽にお知らせください。",
apologize: "このたびは、学生側の対応が遅くなり、誠に申し訳ございませんでした。\n" + topicLine + "の件につきまして、" + (state.detail || "〈対応内容を入力〉") + "\n学生団体のため至らぬ点もございますが、今後はこのようなことがないよう、部署内で共有し改善してまいります。\n引き続きご指導いただけますと幸いです。",
decline: topicLine + "の件、ご連絡いただきありがとうございます。\n学生側で検討いたしましたが、ご希望に添うことが難しく、誠に申し訳ございません。" + (state.detail? "\n代わりとして、" + state.detail + "はいかがでしょうか。": "\n可能な範囲で代替案をご提示できればと考えておりますので、改めてご相談させてください。") + "\n何卒ご理解いただけますと幸いです。",
attach: topicLine + "の件につきまして、資料を添付してお送りいたします。\n学生側で作成した資料のため、ご不明な点やご指摘がございましたら、お知らせいただけますと幸いです。\nご確認のほど、よろしくお願いいたします。"
};

const topicExtra = {
money: "\n掲載料は〈金額〉です。お振込先は、契約書・請求書にてご案内いたします。ご不明な点がございましたら、学生側担当までお知らせください。",
"ad-data": "\nいただいた広告データは学生側で確認し、掲載イメージができましたら、最終確認をお願いする予定です（2週間ほどお時間をいただきます）。修正のご希望がございましたら、お気軽にお知らせください。",
documents: "\n書類の内容にご不明な点がございましたら、お気軽にお知らせください。学生側の記入に不備がございましたら、ご指摘いただけますと助かります。",
goods: "\n協賛品をお送りいただき、誠にありがとうございます。受け取りましたら、学生側から改めてお礼のご連絡をいたします。",
"sponsor-decided": "\nご協賛いただけること、学生一同心より感謝申し上げます。今後の手続き（契約書・広告データ・お振込など）につきましては、順にご案内いたします。",
"sponsor-request": "\n稲友祭の企画内容や協賛の種類につきましては、企画書・協賛資料にてご案内いたします。",
"send-materials": "\n稲友祭の企画内容や協賛のお願いについてまとめた資料です。ご検討いただけますと幸いです。",
"thanks-report": "\nおかげさまで、稲友祭を無事に終えることができました。ご協賛いただき、誠にありがとうございました。報告書とパンフレットは、準備ができ次第お送りいたします。",
decline: "\nこのたびはご検討いただき、誠にありがとうございました。また機会がございましたら、よろしくお願いいたします。"
}[state.topic] || "";

const attachmentName = {
"request-letter": "依頼状",
proposal: "企画書",
contract: "契約書・請求書",
pamphlet: "昨年度パンフレット",
report: "報告書・写真",
"other-file": state.attachmentName || "〈添付ファイル名を入力〉"
}[state.attachment];
const attachmentLine = attachmentName && state.stance !== "attach"
? "\nなお、" + attachmentName + "を添付しております。あわせてご確認いただけますと幸いです。"
: attachmentName && state.stance === "attach"
? "\n添付：" + attachmentName
: state.stance === "attach"
? "\n添付：〈添付ファイル名を入力〉"
: "";

const nextActionLine = {
confirm: "\nお手数をおかけいたしますが、内容をご確認いただけますと幸いです。",
sign: "\nお手数をおかけいたしますが、ご署名・ご捺印のうえ、ご返送いただけますと幸いです。",
"reply-date": "\nご都合のよい日時がございましたら、ご返信いただけますと幸いです。",
"send-data": "\nお手数をおかけいたしますが、データをお送りいただけますと幸いです。",
pay: "\nお手数をおかけいたしますが、お振込手続きをお願いできますと幸いです。",
wait: "\n学生側で準備が整い次第、改めてご連絡いたしますので、今しばらくお待ちいただけますと幸いです。"
}[state.nextAction] || "";

const urgencyLine = state.urgency === "soon"
? "\n恐れ入りますが、可能な範囲でお早めにご対応いただけますと助かります。"
: state.urgency === "deadline"
? "\n恐れ入りますが、" + (state.deadline || "〈期限の日付を入力〉") + "までにご対応いただけますと幸いです。期限内のご対応が難しい場合は、学生側担当までご連絡ください。"
: "";

return to + "\n\n" + intro + "\n\n" +
(bodyByStance[state.stance] || bodyByStance.accept) + topicExtra +
attachmentLine + nextActionLine + urgencyLine +
"\n\n学生団体のため至らぬ点もあるかと存じますが、何卒よろしくお願いいたします。\n\n" + senderRole + "\n〈氏名〉";
}


function startMailWizard() {
const state = { partner: null, history: "none", topic: null, stance: null,
nextAction: "none", urgency: "none", attachment: "none",
addressee: "", detail: "", deadline: "", attachmentName: ""};
const bubble = addBotMessage(
'<p class="answer-title">メール返信を作る</p>' +
"<p>質問に順に答えていくと、学生自治会側から返す返信文の下書きを組み立てます。相手のメール全文を貼ると、用件を推測して候補に表示します。</p>" +
'<p class="privacy-note">対策：本文はこの端末の中だけで処理し、記録・送信・保存はしません。メールアドレス・電話番号・URLは判定前に自動で伏せ、判定後は入力欄から消去します。氏名などの個人名は、念のため伏せて貼るとより安全です。</p>'
);
const textarea = document.createElement("textarea");
textarea.className = "wizard-textarea";
textarea.placeholder = "相手のメール本文を貼り付け（任意）";
bubble.appendChild(textarea);
const actions = document.createElement("div");
actions.className = "wizard-actions";
const analyzeBtn = document.createElement("button");
analyzeBtn.type = "button";
analyzeBtn.textContent = "本文から用件を推測して進む";
const skipBtn = document.createElement("button");
skipBtn.type = "button";
skipBtn.className = "secondary";
skipBtn.textContent = "貼らずに選ぶ";
const examplesBtn = document.createElement("button");
examplesBtn.type = "button";
examplesBtn.className = "secondary";
examplesBtn.textContent = "返信例集を見る（47件）";
examplesBtn.addEventListener("click", () => openExamples(null));
actions.append(analyzeBtn, skipBtn, examplesBtn);
bubble.appendChild(actions);
scrollBottom();

function stepPartner(suggestedTopicId) {
const b = wizardStep("1. 返信する相手はどなたですか？",
"相手によって、冒頭の挨拶・名乗り・締めの丁寧さが変わります。");
wizardChoices(b, [
{ id: "company", label: "企業（協賛先・協賛候補）", desc: "協賛部署として名乗る文面になります"},
{ id: "university", label: "大学の先生・職員", desc: "教学課など、大学関係者への文面になります"},
{ id: "internal", label: "自治会内（役員・部署メンバー）"},
{ id: "club", label: "クラブ・サークル"},
{ id: "other", label: "その他"}
], (choice) => {
state.partner = choice.id;
stepHistory(suggestedTopicId);
});
}
function stepHistory(suggestedTopicId) {
const b = wizardStep("2. 相手とのやり取りの経緯はどれですか？",
"経緯によって冒頭の挨拶が変わります。迷う場合は「特になし」で問題ありません。");
wizardChoices(b, MAIL_HISTORIES, (choice) => {
state.history = choice.id;
stepTopic(suggestedTopicId);
});
}
function stepTopic(suggestedTopicId) {
const b = wizardStep("3. 何についてのメールですか？",
"用件に一番近いものを選んでください。用件ごとに、本文へ入れる補足の文が変わります。" +
(suggestedTopicId? "本文からは「推測」の用件が近そうです。": ""));
wizardChoices(b, MAIL_TOPICS, (choice) => {
state.topic = choice.id;
stepStance();
}, suggestedTopicId);
}
function stepStance() {
const b = wizardStep("4. どのように返しますか？",
"返信の中心になる文面が決まります。各選択肢の下に、本文へ入る内容の説明があります。");
const topicExamples = EXAMPLE_SCENES.filter((s) => s.wizardTopic === state.topic);
if (topicExamples.length > 0) {
const linkBtn = document.createElement("button");
linkBtn.type = "button";
linkBtn.className = "examples-link-btn";
const count = topicExamples.reduce((n, s) => n + s.examples.length, 0);
linkBtn.textContent = count > 0
? "この用件の返信例を見る（" + count + "件）"
: "この用件の返信例を見る（実例なし）";
linkBtn.addEventListener("click", () => openExamples(state.topic));
b.appendChild(linkBtn);
}
wizardChoices(b, MAIL_STANCES, (choice) => {
state.stance = choice.id;
stepNextAction();
});
}
function stepNextAction() {
const b = wizardStep("5. 相手に次にお願いしたいことはありますか？",
"選ぶと、お願いの一文が本文の最後に入ります。お願いがない場合は「特になし」を選んでください。");
wizardChoices(b, MAIL_NEXT_ACTIONS, (choice) => {
state.nextAction = choice.id;
stepUrgency();
});
}
function stepUrgency() {
const b = wizardStep("6. 期限や急ぎの度合いを伝えますか？",
"期限を書く場合は、次の入力欄で日付を指定します。急ぎでない場合は「期限は書かない」を選んでください。");
wizardChoices(b, MAIL_URGENCIES, (choice) => {
state.urgency = choice.id;
stepAttachment();
});
}
function stepAttachment() {
const b = wizardStep("7. ファイルを添付しますか？",
"選ぶと、添付資料を案内する一文が本文に入ります。添付しない場合は「添付なし」を選んでください。");
wizardChoices(b, MAIL_ATTACHMENTS, (choice) => {
state.attachment = choice.id;
stepDetail();
});
}
function stepDetail() {
const b = wizardStep("8. 最後に、本文へ入れたい情報を入力してください。",
"すべて任意です。入力しない項目は、〈〉の目印のまま下書きに入るため、送信前に書き換えてください。");
const mk = (label, placeholder) => {
const lab = document.createElement("label");
lab.className = "wizard-label";
lab.textContent = label;
const input = document.createElement("input");
input.className = "wizard-input";
input.placeholder = placeholder;
b.append(lab, input);
return input;
};
const addresseeInput = mk("宛名（相手の会社名・氏名）", "例：○○株式会社 ○○様");
const detailSpec = {
propose: ["提示する候補日時", "例：8月20日（木）14時〜／8月21日（金）10時〜"],
check: ["改めて連絡する期限", "例：8月22日（金）17時"],
answer: ["回答内容", "例：掲載料は1ページ12,000円です"],
request: ["お願いしたい内容", "例：稲友祭へのご協賛をご検討いただけないでしょうか"],
apologize: ["対応内容（何をしたか・どうするか）", "例：確認が遅れ、改めて資料をお送りいたします"],
decline: ["代替案（あれば）", "例：企業名のみの掲載はいかがでしょうか"]
}[state.stance];
const detailInput = detailSpec? mk(detailSpec[0], detailSpec[1]): null;
const deadlineInput = state.urgency === "deadline"
? mk("相手への期限", "例：8月25日（月）"): null;
const attachmentInput = state.attachment === "other-file"
? mk("添付ファイル名", "例：協賛資料.pdf"): null;
const row = document.createElement("div");
row.className = "wizard-actions";
const genBtn = document.createElement("button");
genBtn.type = "button";
genBtn.textContent = "返信文を作る";
row.appendChild(genBtn);
b.appendChild(row);
scrollBottom();
genBtn.addEventListener("click", () => {
state.addressee = addresseeInput.value.trim();
state.detail = detailInput? detailInput.value.trim(): "";
state.deadline = deadlineInput? deadlineInput.value.trim(): "";
state.attachmentName = attachmentInput? attachmentInput.value.trim(): "";
genBtn.disabled = true;
showDraft();
});
}
function showDraft() {
const draft = buildMailDraft(state);
const b = addBotMessage(
'<p class="answer-title">返信文の下書き</p>' +
"<p>〈〉の部分を埋めて、宛名・日時・金額を必ず確認してから送ってください。</p>"
);
const pre = document.createElement("div");
pre.className = "mail-draft";
pre.textContent = draft;
b.appendChild(pre);
const row = document.createElement("div");
row.className = "wizard-actions";
const copyBtn = document.createElement("button");
copyBtn.type = "button";
copyBtn.textContent = "コピーする";
copyBtn.addEventListener("click", async () => {
try {
await navigator.clipboard.writeText(draft);
copyBtn.textContent = "コピーしました";
} catch (e) {
copyBtn.textContent = "コピーできませんでした（長押しで選択してください）";
}
});
const againBtn = document.createElement("button");
againBtn.type = "button";
againBtn.className = "secondary";
againBtn.textContent = "最初から作り直す";
againBtn.addEventListener("click", startMailWizard);
row.append(copyBtn, againBtn);
b.appendChild(row);
scrollBottom();
}

analyzeBtn.addEventListener("click", () => {
const raw = textarea.value.trim();
analyzeBtn.disabled = true;
skipBtn.disabled = true;
const result = maskPrivateInfo(raw);
textarea.value = "";
textarea.placeholder = "本文は消去しました（記録・送信していません）";
if (result.count > 0) {
addBotMessage("<p>個人情報らしき部分を" + result.count + "件伏せて判定しました。本文は消去済みです。</p>");
}
stepPartner(result.masked? classifyMailTopic(result.masked): null);
});
skipBtn.addEventListener("click", () => {
analyzeBtn.disabled = true;
skipBtn.disabled = true;
stepPartner(null);
});
}


/* ---------- メール返信例集 ---------- */
const EXAMPLE_SCENES = window.MAIL_EXAMPLE_SCENES || [];
let examplesSceneFilter = "all";
let examplesTopicFilter = null;

function examplesMatchingScenes() {
const q = document.getElementById("examples-search").value.trim().toLowerCase();
return EXAMPLE_SCENES
.filter((scene) => examplesSceneFilter === "all" || scene.id === examplesSceneFilter)
.filter((scene) => !examplesTopicFilter || scene.wizardTopic === examplesTopicFilter || scene.wizardStance === examplesTopicFilter)
.map((scene) => {
if (!q) return scene;
const sceneHit = (scene.title + " " + (scene.notes || []).join(" ")).toLowerCase().includes(q);
const examples = scene.examples.filter((ex) =>
sceneHit || (ex.id + " " + ex.title + " " + ex.scene + " " + ex.summary + " " + ex.source + " " + ex.body).toLowerCase().includes(q));
return Object.assign({}, scene, { examples, _sceneHit: sceneHit });
})
.filter((scene) => !q || scene.examples.length > 0 || (scene.noExample && scene._sceneHit));
}

function renderExamples() {
const chipsEl = document.getElementById("examples-chips");
chipsEl.textContent = "";
const mkChip = (id, label) => {
const btn = document.createElement("button");
btn.type = "button";
btn.textContent = label;
btn.className = examplesSceneFilter === id && !examplesTopicFilter ? "active" : "";
btn.setAttribute("aria-pressed", btn.className === "active" ? "true" : "false");
btn.addEventListener("click", () => {
examplesSceneFilter = id;
examplesTopicFilter = null;
renderExamples();
});
chipsEl.appendChild(btn);
};
mkChip("all", "すべての場面");
EXAMPLE_SCENES.forEach((scene) =>
mkChip(scene.id, scene.id + ". " + scene.title + (scene.noExample ? "（実例なし）" : "（" + scene.examples.length + "件）")));

const listEl = document.getElementById("examples-list");
listEl.textContent = "";
const scenes = examplesMatchingScenes();
let shown = 0;
scenes.forEach((scene) => {
const h = document.createElement("h3");
h.className = "example-scene-title";
h.textContent = scene.id + ". " + scene.title;
listEl.appendChild(h);
if (scene.noExample) {
const box = document.createElement("div");
box.className = "example-none";
const badge = document.createElement("span");
badge.className = "none-badge";
badge.textContent = "実例なし";
box.appendChild(badge);
(scene.notes || []).forEach((note) => {
const p = document.createElement("p");
p.textContent = note;
box.appendChild(p);
});
listEl.appendChild(box);
return;
}
scene.examples.forEach((ex) => {
shown++;
const card = document.createElement("article");
card.className = "example-card";
const title = document.createElement("h3");
title.textContent = "例" + ex.id + " " + ex.title;
card.appendChild(title);
[["場面", ex.scene], ["相手のメール要旨", ex.summary], ["出典", ex.source]].forEach(([label, value]) => {
if (!value) return;
const p = document.createElement("p");
p.className = "example-meta";
const strong = document.createElement("strong");
strong.textContent = label + "：";
p.append(strong, document.createTextNode(value));
card.appendChild(p);
});
const body = document.createElement("div");
body.className = "example-body";
body.textContent = ex.body;
card.appendChild(body);
const actions = document.createElement("div");
actions.className = "example-actions";
const copyBtn = document.createElement("button");
copyBtn.type = "button";
copyBtn.className = "example-copy";
copyBtn.textContent = "例文をコピーする";
copyBtn.addEventListener("click", async () => {
try {
await navigator.clipboard.writeText(ex.body);
copyBtn.textContent = "コピーしました";
} catch (e) {
const ta = document.createElement("textarea");
ta.value = ex.body;
ta.style.position = "fixed";
ta.style.opacity = "0";
document.body.appendChild(ta);
ta.select();
let ok = false;
try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
ta.remove();
copyBtn.textContent = ok ? "コピーしました" : "コピーできませんでした（長押しで選択してください）";
}
setTimeout(() => { copyBtn.textContent = "例文をコピーする"; }, 2500);
});
actions.appendChild(copyBtn);
card.appendChild(actions);
listEl.appendChild(card);
});
});
if (scenes.length === 0) {
const p = document.createElement("p");
p.className = "examples-empty";
p.textContent = "条件に合う例文がありません。検索語や場面を変えてみてください。";
listEl.appendChild(p);
}
document.getElementById("examples-count").textContent =
"例文" + shown + "件を表示中（全47件・18場面）";
}

function openExamples(topicFilter) {
examplesTopicFilter = topicFilter || null;
examplesSceneFilter = "all";
document.getElementById("examples-search").value = "";
document.getElementById("examples-modal").hidden = false;
renderExamples();
document.getElementById("examples-list").scrollTop = 0;
document.getElementById("examples-close").focus();
}
function closeExamples() {
document.getElementById("examples-modal").hidden = true;
}
document.getElementById("examples-btn").addEventListener("click", () => openExamples(null));
document.getElementById("examples-close").addEventListener("click", closeExamples);
document.getElementById("examples-modal").addEventListener("click", (ev) => {
if (ev.target.id === "examples-modal") closeExamples();
});
document.getElementById("examples-search").addEventListener("input", renderExamples);
document.addEventListener("keydown", (ev) => {
if (ev.key === "Escape" && !document.getElementById("examples-modal").hidden) closeExamples();
});

document.getElementById("mail-btn").addEventListener("click", startMailWizard);

  /* ---------- 初期メッセージ ---------- */
  addBotMessage(
    "<p>こんにちは、ぶんちゃんです。稲友祭の準備や自治会の資料探しをお手伝いします。</p>" +
    "<p>「自治会って何？」「選挙はいつ？」「掲載料いくら？」みたいに雑に聞いて大丈夫です。左の一覧から照会もできます。</p>",
    { chips: ["学生自治会って何？", "年間の行事は？", "掲載料いくら？", "協賛の依頼メモを作る"] }
  );
})();
