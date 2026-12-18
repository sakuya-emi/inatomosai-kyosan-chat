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

  /* ---------- 初期メッセージ ---------- */
  addBotMessage(
    "<p>こんにちは。学生自治会全体と協賛部署の仕事について、会則や引き継ぎ資料をもとに答えるチャットです。</p>" +
    "<p>「自治会って何？」「選挙はいつ？」「掲載料いくら？」みたいに雑に聞いて大丈夫です。左の一覧から照会もできます。</p>",
    { chips: ["学生自治会って何？", "年間の行事は？", "選挙はいつ？", "掲載料いくら？"] }
  );
})();
