(() => {
  "use strict";

  // This path must also exist as an own key in the bundled public dictionary.
  // No URL from the dictionary ever becomes a DOM link/iframe/src.
  const publicPath = /^templates\/[a-z0-9][a-z0-9-]{0,160}\.(docx|xlsx|pdf|txt)$/;
  const badControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

  function readContent(doc, item) {
    if (!item || item.isPublic === false || typeof item.url !== "string") return null;
    const path = publicPath.exec(item.url);
    if (!path) return null;
    // Guard against a cross-origin or redirected base on the host page.
    try {
      const resolved = new URL(item.url, doc.baseURI);
      const direct = new URL(item.url, doc.URL);
      if (resolved.href !== direct.href || !["http:", "https:", "file:"].includes(direct.protocol)) return null;
    } catch (_) { return null; }

    const catalog = window.KYOSAN_PREVIEW_CONTENT;
    if (!catalog || typeof catalog !== "object" || !owns(catalog, item.url)) return null;
    const entry = catalog[item.url];
    if (!entry || entry.type !== path[1] || !Array.isArray(entry.blocks) || !entry.blocks.length || entry.blocks.length > 200) return null;

    let chars = 0;
    let hasText = false;
    const bounded = value => {
      if (typeof value !== "string" || value.length > 24000 || badControls.test(value)) return null;
      chars += value.length;
      if (chars > 120000) return null;
      if (value.trim()) hasText = true;
      return value.replace(/\r\n?/g, "\n");
    };
    const cells = values => {
      if (!Array.isArray(values) || values.length === 0 || values.length > 30) return null;
      const row = [];
      for (const value of values) {
        const text = bounded(value);
        if (text === null) return null;
        row.push(text);
      }
      return row;
    };
    const blocks = [];
    for (const block of entry.blocks) {
      if (!block || typeof block !== "object") return null;
      if (block.kind === "h" || block.kind === "p") {
        const text = bounded(block.text);
        if (text === null) return null;
        if (text.trim()) blocks.push({kind: block.kind, text});
      } else if (block.kind === "table") {
        if (!Array.isArray(block.rows) || block.rows.length > 300) return null;
        const headers = block.headers === undefined ? null : cells(block.headers);
        if (block.headers !== undefined && !headers) return null;
        const rows = [];
        for (const input of block.rows) {
          const row = cells(input);
          if (!row) return null;
          rows.push(row);
        }
        if (headers || rows.length) blocks.push({kind: "table", rows, headers});
      } else {
        return null;
      }
    }
    return hasText ? {type: entry.type, truncated: entry.truncated === true, blocks} : null;
  }

  function readTitle(item) {
    if (typeof item.title !== "string" || item.title.length > 200 || badControls.test(item.title)) return null;
    return item.title.replace(/\s+/g, " ").trim() || null;
  }

  function renderTable(doc, block) {
    const columns = Math.max(block.headers ? block.headers.length : 0, ...block.rows.map(row => row.length));
    const table = doc.createElement("table");
    table.className = "resource-body-preview-table";
    if (columns > 3) table.classList.add("resource-body-preview-wide-table");
    const fill = (tr, values, tag) => {
      for (let i = 0; i < columns; i++) {
        const cell = doc.createElement(tag);
        cell.textContent = values[i] || "";
        if (tag === "th") cell.scope = "col";
        tr.append(cell);
      }
    };
    if (block.headers) fill(table.createTHead().insertRow(), block.headers, "th");
    const body = table.createTBody();
    for (const row of block.rows) fill(body.insertRow(), row, "td");
    return table;
  }

  function addTo(container, item) {
    if (!container || container.nodeType !== 1) return null;
    const doc = container.ownerDocument;
    const content = readContent(doc, item);
    const title = content && readTitle(item);
    if (!content || !title) return null;

    const details = doc.createElement("details");
    details.className = "resource-body-preview";
    const summary = doc.createElement("summary");
    summary.textContent = "本文をプレビュー";
    summary.setAttribute("aria-label", "本文をプレビュー：" + title);

    const body = doc.createElement("div");
    body.className = "resource-body-preview-content";
    body.setAttribute("role", "region");
    body.setAttribute("aria-label", title + "の本文");
    // Keyboard access to scroll the preview if long/wide. Avoid inheriting
    // the chat log's live announcements while large content is expanded.
    body.tabIndex = 0;
    body.setAttribute("aria-live", "off");

    if (content.type !== "txt" || content.truncated) {
      const note = doc.createElement("p");
      note.className = "resource-body-preview-note";
      note.textContent = content.truncated
        ? "本文の一部を表示しています。全文はダウンロードして確認できます。"
        : content.type === "xlsx"
          ? "セルに表示される内容です。元の書式などはダウンロードして確認できます。"
          : "文書の本文です。図やレイアウトを確認するにはダウンロードしてください。";
      body.append(note);
    }
    for (const block of content.blocks) {
      if (block.kind === "table") {
        body.append(renderTable(doc, block));
        continue;
      }
      const paragraph = doc.createElement(block.kind === "h" ? "h4" : "p");
      paragraph.className = "resource-body-preview-line";
      paragraph.textContent = block.text;
      body.append(paragraph);
    }
    details.append(summary, body);
    container.append(details);
    return details;
  }

  window.KyosanPreview = Object.freeze({addTo});
})();
