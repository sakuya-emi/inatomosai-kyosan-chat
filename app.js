// 学生自治会内規チャット 本体
// - 人工無能（matcher.js）でQ&Aを探して答える
// - データ収集に同意した場合だけ、質問ログとフィードバックを
//   GoogleフォームへURLクエリ＋非表示iframeで送信する（config.js参照）

(function () {
  "use strict";

  const config = window.KYOSAN_CONFIG || { version: "0.0.0", formResponseUrl: "", entries: {} };
  const intents = (window.KYOSAN_INTENTS || []).concat(window.KYOSAN_LOCAL_INTENTS || []);
  const matcher = window.KyosanMatcher;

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
    { id: "inatomosai", label: "稲友祭", cats: ["全体像", "当日・終了後"],
      ids: ["inatomosai-depts", "org-structure", "duties", "schedule", "rates", "festival-day", "thank-you"],
      children: [
        { id: "ina-kyosan", label: "協賛部署",
          cats: ["全体像", "資料・テンプレート", "企業への依頼", "お金・書類", "パンフレット広告", "協賛品", "当日・終了後", "困ったとき"], ids: [] },
        ...["タレント", "運営", "広報", "装飾"].map((name) => ({
          id: "ina-" + name, label: name + "部署", cats: [],
          ids: ["inatomosai-depts", "org-structure", "festival-day", "who-to-ask"]
        })),
        { id: "ina-stage", label: "ステージ企画（＆音響）", cats: [],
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
  // 戻り値: "sent" | "no-consent" | "not-configured" | "private"
  function sendToForm(payload) {
    if (getConsent() !== "yes") return "no-consent";
    if (!formReady()) return "not-configured";
    if (looksPrivate(payload.question || "") || looksPrivate(payload.feedback || "")) return "private";
    const e = config.entries;
    const params = new URLSearchParams();
    params.set(e.type, payload.type);
    params.set(e.question, payload.question || "");
    if (e.answer) params.set(e.answer, payload.answer || "");
    if (e.feedback) params.set(e.feedback, payload.feedback || "");
    if (e.version) params.set(e.version, config.version || "");
    params.set("submit", "Submit");
    const iframe = document.querySelector('iframe[name="kyosan-form-sink"]');
    iframe.src = config.formResponseUrl + "?" + params.toString();
    return "sent";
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

  function addFeedbackRow(bubble, question, intent) {
    const row = document.createElement("div");
    row.className = "feedback-row";
    const goodBtn = document.createElement("button");
    goodBtn.type = "button";
    goodBtn.className = "feedback-btn";
    goodBtn.textContent = "役に立った";
    const badBtn = document.createElement("button");
    badBtn.type = "button";
    badBtn.className = "feedback-btn";
    badBtn.textContent = "答えが違う";
    row.append(goodBtn, badBtn);
    bubble.appendChild(row);

    goodBtn.addEventListener("click", () => {
      goodBtn.classList.add("done");
      goodBtn.textContent = "ありがとうございます";
      goodBtn.disabled = true;
      sendToForm({
        type: "フィードバック（役に立った）",
        question,
        answer: intent ? intent.id + " / " + intent.title : "",
        feedback: ""
      });
    });

    badBtn.addEventListener("click", () => {
      if (bubble.querySelector(".feedback-panel")) return;
      const panel = document.createElement("div");
      panel.className = "feedback-panel";
      const needsConsent = getConsent() !== "yes";
      panel.innerHTML =
        '<label>どう違いましたか？ 欲しかった回答を教えてください。</label>' +
        '<textarea placeholder="例：掲載料じゃなくて、振込の期限が知りたかった"></textarea>' +
        (needsConsent
          ? '<label class="consent-check"><input type="checkbox" class="fb-consent">' +
            "<span>フィードバック送信のため、データ収集に同意する（質問文とこの内容がGoogleフォームへ送られます）</span></label>"
          : "") +
        '<button type="button" class="send-feedback">フィードバックを送る</button>';
      bubble.appendChild(panel);
      const textarea = panel.querySelector("textarea");
      const sendBtn = panel.querySelector(".send-feedback");
      const consentCheck = panel.querySelector(".fb-consent");
      textarea.focus();
      scrollBottom();

      sendBtn.addEventListener("click", () => {
        const feedback = textarea.value.trim();
        if (!feedback) { textarea.focus(); return; }
        if (consentCheck) {
          if (!consentCheck.checked) { consentCheck.focus(); return; }
          setConsent("yes");
        }
        const result = sendToForm({
          type: "フィードバック（違う）",
          question,
          answer: intent ? intent.id + " / " + intent.title : "",
          feedback
        });
        const done = document.createElement("p");
        done.className = "feedback-done";
        done.textContent =
          result === "sent" ? "フィードバックを送りました。ありがとうございます。" :
          result === "not-configured" ? "受け付けました（送信先フォームが未設定のため、まだ外部へは送られていません）。" :
          result === "private" ? "個人情報らしき内容が含まれるため、送信しませんでした。" :
          "同意が確認できないため、送信しませんでした。";
        panel.replaceWith(done);
        badBtn.classList.add("done");
        scrollBottom();
      });
    });
  }

  function addBotMessage(html, options) {
    const opts = options || {};
    const div = document.createElement("div");
    div.className = "msg bot";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.innerHTML = html;
    div.appendChild(bubble);
    chatEl.appendChild(div);
    if (opts.chips) addChips(bubble, opts.chips);
    if (opts.feedbackFor) addFeedbackRow(bubble, opts.feedbackFor.question, opts.feedbackFor.intent);
    return bubble;
  }

  /* ---------- 質問処理 ---------- */
  function ask(rawQuestion) {
    const question = String(rawQuestion || "").trim();
    if (!question) return;
    const userEl = addUserMessage(question);
    if (question === "メール返信を作る") {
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
    const result = matcher.match(question, intents, {
      lastCat,
      scope: currentScope.cats || currentScope.ids
        ? { cats: currentScope.cats || [], ids: currentScope.ids || [] }
        : null
    });
    const privateHit = looksPrivate(question);

    if (result.level === "answer" || result.level === "maybe") {
      const intent = result.intent;
      lastCat = intent.cat;
      const maybeNote = result.level === "maybe"
        ? '<p class="maybe-note">もしかして、このことでしょうか？ 違ったら下の候補か、「答えが違う」から教えてください。</p>'
        : "";
      const candidates = result.level === "maybe"
        ? result.candidates.filter((c) => c.intent.id !== intent.id)
            .map((c) => c.intent.examples[0] || c.intent.title)
        : [];
      const bubble = addBotMessage(
        '<p class="answer-title">' + escapeHtml(intent.title) + "</p>" +
        maybeNote + renderAnswer(intent.answer) +
        (privateHit ? '<p class="privacy-note">個人情報らしき内容が含まれていたため、この質問は記録しませんでした。</p>' : ""),
        { chips: candidates.concat(intent.follow || []), feedbackFor: { question, intent } }
      );
      void bubble;
      // 同意済みの場合だけ質問ログを送る（フィードバック欄は空）
      sendToForm({
        type: "質問ログ",
        question,
        answer: intent.id + " / " + intent.title,
        feedback: ""
      });
    } else {
      const candidates = result.candidates.map((c) => c.intent.examples[0] || c.intent.title);
      addBotMessage(
        "<p>すみません、用意しているQ&amp;Aでは答えられませんでした。</p>" +
        "<p>近いものがあれば選んでください。なければ、言い方を変えて聞くか、「答えが違う」から欲しかった回答を送ってください。急ぎの場合は部署長へ。</p>" +
        (privateHit ? '<p class="privacy-note">個人情報らしき内容が含まれていたため、この質問は記録しませんでした。</p>' : ""),
        { chips: candidates, feedbackFor: { question, intent: null } }
      );
      sendToForm({ type: "質問ログ", question, answer: "(該当なし)", feedback: "" });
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
{ id: "schedule", label: "日程調整・アポ", kw: ["日程", "候補", "訪問", "アポ", "打ち合わせ", "お伺い", "何時", "ご都合"]},
{ id: "sponsor-decided", label: "協賛決定の連絡", kw: ["実施決定", "協賛いたします", "協賛させて", "決定いたしました"]},
{ id: "money", label: "金額・掲載料・振込先", kw: ["金額", "掲載料", "料金", "費用", "振込", "振込先", "お支払い", "いくら", "口座"]},
{ id: "ad-data", label: "広告データ・表記確認", kw: ["広告", "データ", "原稿", "入稿", "デザイン", "ロゴ", "表記", "枠なし", "広告枠", "パンフレット", "掲載"]},
{ id: "documents", label: "契約書・請求書・領収書", kw: ["契約書", "請求書", "領収書", "依頼状", "書類", "押印", "署名"]},
{ id: "goods", label: "協賛品の発送・受け取り", kw: ["協賛品", "物品", "景品", "受け取り", "受取", "発送", "配送", "納品"]},
{ id: "send-materials", label: "企画書・資料の送付依頼", kw: ["資料", "送って", "お送り", "添付", "企画書", "協賛資料"]},
{ id: "thanks-report", label: "お礼・報告", kw: ["お礼", "ありがとう", "報告書", "終了", "無事"]},
{ id: "decline", label: "お断り・辞退の連絡", kw: ["辞退", "見送", "難しい", "お断り", "今回は"]},
{ id: "other", label: "その他・確認事項", kw: []}
];
const MAIL_STANCES = [
{ id: "accept", label: "承諾する"},
{ id: "propose", label: "日時候補を提示する"},
{ id: "check", label: "確認してから返答する"},
{ id: "apologize", label: "お詫びする"},
{ id: "decline", label: "丁重にお断りする"},
{ id: "attach", label: "資料を添付して送る"}
];

function wizardChoices(bubble, choices, onPick, suggestedId) {
const row = document.createElement("div");
row.className = "wizard-choices";
choices.forEach((choice) => {
const btn = document.createElement("button");
btn.type = "button";
btn.textContent = choice.label + (choice.id === suggestedId? "（推測）": "");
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
? "名古屋文理大学 学生自治会 稲友祭協賛部署"
: "名古屋文理大学 学生自治会";
const intro = isCompany
? "突然のご連絡失礼いたします。\n" + senderRole + "を担当しております、〈氏名〉と申します。\n稲友祭へのご協賛につきまして、日頃よりご理解とご協力をいただき、誠にありがとうございます。"
: "お世話になっております。\n" + senderRole + "の〈氏名〉と申します。";

const topicLine = {
schedule: "訪問日程",
money: "掲載料・お振込",
"sponsor-decided": "ご協賛",
"ad-data": "パンフレット広告データ",
documents: "契約書・依頼状等の書類",
goods: "協賛品",
"send-materials": "企画書・資料",
"thanks-report": "稲友祭終了のご報告",
decline: "ご連絡",
other: "ご連絡"
}[state.topic] || "ご連絡";

const bodyByStance = {
accept: topicLine + "の件、ご連絡いただきありがとうございます。\nご提示いただいた内容で承知いたしました。学生側で次の手続きを進めさせていただきます。\n進捗がありましたら、改めてこちらからご連絡いたします。",
propose: topicLine + "の件、ご連絡いただきありがとうございます。\nこちらからお伺いする日程として、下記の候補はいかがでしょうか。\n\n" + (state.detail || "〈候補日時を入力〉") + "\n\nご都合のよい日時がございましたら、お知らせいただけますと幸いです。いずれもご都合が合わない場合は、改めて候補をご提示いたします。\nお忙しいところ恐れ入りますが、よろしくお願いいたします。",
check: topicLine + "の件、ご連絡いただきありがとうございます。\n学生側で確認が必要なため、部署内で確認のうえ、改めてご連絡させていただきます。" + (state.detail? "\n" + state.detail + "までにご連絡いたします。": "") + "\nお時間をいただき恐れ入りますが、何卒よろしくお願いいたします。",
apologize: "このたびは、学生側の対応が遅くなり、誠に申し訳ございませんでした。\n" + topicLine + "の件につきまして、" + (state.detail || "〈対応内容を入力〉") + "\n学生団体のため至らぬ点もございますが、今後はこのようなことがないよう、部署内で共有し改善してまいります。\n引き続きご指導いただけますと幸いです。",
decline: topicLine + "の件、ご連絡いただきありがとうございます。\n学生側で検討いたしましたが、ご希望に添うことが難しく、誠に申し訳ございません。" + (state.detail? "\n代わりとして、" + state.detail + "はいかがでしょうか。": "\n可能な範囲で代替案をご提示できればと考えておりますので、改めてご相談させてください。") + "\n何卒ご理解いただけますと幸いです。",
attach: topicLine + "の件につきまして、資料を添付してお送りいたします。\n" + (state.detail? "添付：" + state.detail + "\n": "〈添付ファイル名を入力〉\n") + "学生側で作成した資料のため、ご不明な点やご指摘がございましたら、お知らせいただけますと幸いです。\nご確認のほど、よろしくお願いいたします。"
};

const topicExtra = {
money: "\n掲載料は〈金額〉です。お振込先は、契約書・請求書にてご案内いたします。ご不明な点がございましたら、学生側担当までお知らせください。",
"ad-data": "\nいただいた広告データは学生側で確認し、掲載イメージができましたら、最終確認をお願いする予定です（1週間から10日ほどお時間をいただきます）。修正のご希望がございましたら、お気軽にお知らせください。",
documents: "\n書類をご確認いただき、ご署名・ご捺印のうえご返送いただけますと幸いです。学生側の記入に不備がございましたら、ご指摘いただけますと助かります。",
goods: "\n協賛品をお送りいただき、誠にありがとうございます。受け取りましたら、学生側から改めてお礼のご連絡をいたします。",
"sponsor-decided": "\nご協賛いただけること、学生一同心より感謝申し上げます。今後の手続き（契約書・広告データ・お振込など）につきましては、順にご案内いたします。",
"send-materials": "\n稲友祭の企画内容や協賛のお願いについてまとめた資料です。ご検討いただけますと幸いです。",
"thanks-report": "\nおかげさまで、稲友祭を無事に終えることができました。ご協賛いただき、誠にありがとうございました。報告書とパンフレットは、準備ができ次第お送りいたします。"
}[state.topic] || "";

return to + "\n\n" + intro + "\n\n" +
(bodyByStance[state.stance] || bodyByStance.accept) + topicExtra +
"\n\n学生団体のため至らぬ点もあるかと存じますが、何卒よろしくお願いいたします。\n\n" + senderRole + "\n〈氏名〉";
}


function startMailWizard() {
const state = { partner: null, topic: null, stance: null, addressee: "", detail: ""};
const bubble = addBotMessage(
'<p class="answer-title">メール返信を作る</p>' +
"<p>「何を聞かれているか」を選んでいくと、返信文の下書きを組み立てます。相手のメール全文を貼っても大丈夫です。</p>" +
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
actions.append(analyzeBtn, skipBtn);
bubble.appendChild(actions);
scrollBottom();

function stepPartner(suggestedTopicId) {
const b = addBotMessage("<p>まず、相手はどなたですか？</p>");
wizardChoices(b, [
{ id: "company", label: "企業（協賛先）"},
{ id: "university", label: "大学の先生・職員"},
{ id: "internal", label: "自治会内"},
{ id: "club", label: "クラブ・サークル"},
{ id: "other", label: "その他"}
], (choice) => {
state.partner = choice.id;
stepTopic(suggestedTopicId);
});
}
function stepTopic(suggestedTopicId) {
const b = addBotMessage(
"<p>何を聞かれていますか？（用件に一番近いものを選んでください）</p>" +
(suggestedTopicId? '<p class="maybe-note">本文からは「推測」の用件が近そうです。</p>': "")
);
wizardChoices(b, MAIL_TOPICS, (choice) => {
state.topic = choice.id;
stepStance();
}, suggestedTopicId);
}
function stepStance() {
const b = addBotMessage("<p>どう返しますか？</p>");
wizardChoices(b, MAIL_STANCES, (choice) => {
state.stance = choice.id;
stepDetail();
});
}
function stepDetail() {
const b = addBotMessage("<p>最後に、入れたい情報があれば入力してください（すべて任意です）。</p>");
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
const addresseeInput = mk("宛名", "例：○○株式会社 ○○様");
const detailInput = mk("日時候補・期限・添付ファイル名など", "例：8月20日（木）14時〜／8月21日（金）10時〜");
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
state.detail = detailInput.value.trim();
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

document.getElementById("mail-btn").addEventListener("click", startMailWizard);

  /* ---------- 初期メッセージ ---------- */
  addBotMessage(
    "<p>こんにちは。学生自治会全体と協賛部署の仕事について、会則や引き継ぎ資料をもとに答えるチャットです。</p>" +
    "<p>「自治会って何？」「選挙はいつ？」「掲載料いくら？」みたいに雑に聞いて大丈夫です。左の一覧から照会もできます。</p>",
    { chips: ["学生自治会って何？", "年間の行事は？", "掲載料いくら？", "メール返信を作る"] }
  );
})();
