"use strict";

/* ============================================================
   NEXUS AI — PERSONAL INTELLIGENCE PLATFORM
   FRONTEND ENGINE V6.3.2
   Hindi First | Hybrid AI | Multimodal | Developer Mode
   Backend Compatibility: V6.1+
============================================================ */

(() => {
  const VERSION = "6.3.2";
  const API_URL = "/api/chat";

  if (window.__NEXUS_V632_INITIALIZED__) return;
  window.__NEXUS_V632_INITIALIZED__ = true;

  const LIMITS = {
    message: 10000,
    historyMessages: 60,
    apiMessages: 12,
    historyChats: 30,
    historyChars: 120000,
    fileCount: 15,
    fileSize: 12 * 1024 * 1024,
    imageSize: 5.2 * 1024 * 1024,
    totalImages: 18 * 1024 * 1024,
    pdfPages: 30,
    pdfText: 20000,
    documentText: 12000,
    totalContext: 30000,
    requestTimeout: 60000,
    memoryChars: 6000
  };

  const KEYS = {
    chats: "sam_chats_v2",
    active: "sam_active_chat_v2",
    memory: "sam_personal_memory_v2",
    settings: "sam_settings_v2",
    legacyProvider: "sam_provider",
    legacyAccess: "sam_access",
    legacyMemory: "sam_memory",
    feedback: "nexus_feedback_v1"
  };

  const DEFAULT_SETTINGS = {
    provider: "hybrid",
    accessCode: "",
    saveHistory: true,
    voiceResponse: false,
    personalMemory: true,
    developerMode: false
  };

  const $ = id => document.getElementById(id);

  const chat = $("chat");
  const input = $("messageInput");
  const sendBtn = $("sendBtn");
  const welcome = $("welcome");

  if (!chat || !input || !sendBtn) {
    console.error("NEXUS: Required chat elements missing.");
    return;
  }

  let chats = [];
  let activeChatId = null;
  let settings = loadSettings();
  let memory = loadMemory();

  let pendingFiles = [];
  let activeRequestFiles = [];
  let isGenerating = false;
  let activeController = null;
  let generationId = 0;
  let speechRecognition = null;
  let speechVoices = [];
  let mathQueue = Promise.resolve();
  let toastTimer = null;
  let lastRequestMetrics = null;

  const objectURLs = new Set();

  /* ============================================================
     SAFE STORAGE
  ============================================================ */

  function safeGet(key, fallback = "") {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      console.warn("NEXUS storage read error:", error);
      return fallback;
    }
  }

  function safeRead(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      console.warn("NEXUS storage parse error:", error);
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn("NEXUS storage write error:", error);
      showToast("Storage भर गया है या उपलब्ध नहीं है।");
      return false;
    }
  }

  function safeRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function cleanText(value, max = 300) {
    return String(value ?? "").slice(0, max);
  }

  function loadSettings() {
    const rawSaved = safeRead(KEYS.settings, {});
    const saved = rawSaved &&
      typeof rawSaved === "object" &&
      !Array.isArray(rawSaved)
        ? rawSaved
        : {};

    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      accessCode:
        typeof saved.accessCode === "string"
          ? saved.accessCode
          : safeGet(KEYS.legacyAccess, ""),
      provider: ["hybrid", "gemini", "openai"].includes(saved.provider)
        ? saved.provider
        : "hybrid",
      saveHistory: saved.saveHistory !== false,
      personalMemory: saved.personalMemory !== false,
      voiceResponse: saved.voiceResponse === true,
      developerMode: saved.developerMode === true
    };
  }

  function loadMemory() {
    return safeGet(KEYS.memory, safeGet(KEYS.legacyMemory, ""));
  }

  function saveSettings() {
    settings.provider = ["hybrid", "gemini", "openai"].includes(
      settings.provider
    ) ? settings.provider : "hybrid";

    const saved = safeWrite(KEYS.settings, settings);

    try {
      localStorage.setItem(KEYS.legacyProvider, settings.provider);
      if (saved) localStorage.removeItem(KEYS.legacyAccess);
    } catch (error) {
      console.warn("NEXUS legacy storage:", error);
    }

    return saved;
  }

  function saveMemory(value) {
    memory = String(value || "").slice(0, LIMITS.memoryChars);

    try {
      localStorage.setItem(KEYS.memory, memory);
      localStorage.setItem(KEYS.legacyMemory, memory);
      return true;
    } catch (_) {
      showToast("Memory save नहीं हो पाई।");
      return false;
    }
  }

  /* ============================================================
     TOAST
  ============================================================ */

  function showToast(message) {
    let toast = $("samToast");

    if (!toast) {
      toast = document.createElement("div");
      toast.id = "samToast";
      toast.className = "sam-toast";

      Object.assign(toast.style, {
        position: "fixed",
        bottom: "90px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: "99999",
        padding: "11px 18px",
        borderRadius: "12px",
        background: "#18243b",
        color: "#fff",
        fontSize: "14px",
        boxShadow: "0 5px 25px #0008",
        maxWidth: "90%",
        textAlign: "center"
      });

      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.style.display = "block";

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.display = "none";
    }, 2600);
  }

  async function copyText(value) {
    const text = String(value || "");

    try {
      await navigator.clipboard.writeText(text);
      showToast("कॉपी हो गया।");
    } catch (_) {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();

      try {
        document.execCommand("copy");
        showToast("कॉपी हो गया।");
      } catch (_) {
        showToast("Copy नहीं हो पाया।");
      }

      area.remove();
    }
  }

  /* ============================================================
     CHAT MANAGEMENT
  ============================================================ */

  function makeId() {
    return Date.now().toString(36) +
      Math.random().toString(36).slice(2, 9);
  }

  function getActiveChat() {
    return chats.find(item => item.id === activeChatId);
  }

  function loadChats() {
    const stored = settings.saveHistory
      ? safeRead(KEYS.chats, [])
      : [];

    chats = Array.isArray(stored)
      ? stored
          .filter(item =>
            item &&
            typeof item.id === "string" &&
            Array.isArray(item.messages)
          )
          .map(item => ({
            ...item,
            title: typeof item.title === "string"
              ? cleanText(item.title, 70) || "नई बातचीत"
              : "नई बातचीत",
            messages: item.messages
              .filter(message =>
                message &&
                typeof message === "object" &&
                ["user", "assistant"].includes(message.role)
              )
              .map(message => ({
                ...message,
                content: cleanText(message.content, LIMITS.message),
                displayText: typeof message.displayText === "string"
                  ? cleanText(message.displayText, LIMITS.message)
                  : undefined
              }))
          }))
      : [];

    chats = chats.slice(0, LIMITS.historyChats);
    activeChatId = safeGet(KEYS.active, null);

    if (!chats.some(item => item.id === activeChatId)) {
      activeChatId = chats[0]?.id || null;
    }

    if (!activeChatId) createNewChat(false);

    saveChats();
  }

  function saveChats() {
    if (!settings.saveHistory) return;

    const trimmed = chats.slice(0, LIMITS.historyChats);
    let total = 0;

    for (const item of trimmed) {
      item.messages = item.messages
        .slice(-LIMITS.historyMessages)
        .map(message => ({
          role: message.role,
          content: cleanText(message.content, LIMITS.message),
          displayText: message.displayText
            ? cleanText(message.displayText, LIMITS.message)
            : undefined,
          diagnostics: message.diagnostics
            ? cleanDiagnostics(message.diagnostics)
            : undefined,
          feedback: ["positive", "negative"].includes(message.feedback)
            ? message.feedback
            : undefined,
          time: message.time || Date.now()
        }));

      total += JSON.stringify(item).length;
    }

    while (total > LIMITS.historyChars && trimmed.length > 1) {
      const removed = trimmed.pop();
      total -= JSON.stringify(removed).length;
    }

    chats = trimmed;
    safeWrite(KEYS.chats, chats);

    try {
      localStorage.setItem(KEYS.active, activeChatId || "");
    } catch (_) {}
  }

  function createNewChat(render = true) {
    const item = {
      id: makeId(),
      title: "नई बातचीत",
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    chats.unshift(item);
    chats = chats.slice(0, LIMITS.historyChats);
    activeChatId = item.id;

    pendingFiles = [];
    showAttachments();
    saveChats();

    if (render) {
      renderChat();
      renderHistory();
      input.focus();
    }

    return item;
  }

  function switchChat(id) {
    if (!chats.some(item => item.id === id)) return;

    if (isGenerating) stopGeneration();

    activeChatId = id;
    pendingFiles = [];

    showAttachments();
    saveChats();
    renderChat();
    renderHistory();
    closeDrawer();
  }

  function deleteChat(id) {
    if (isGenerating && activeChatId === id) {
      stopGeneration();
    }

    chats = chats.filter(item => item.id !== id);

    if (activeChatId === id) {
      activeChatId = chats[0]?.id || null;
      if (!activeChatId) createNewChat(false);
    }

    saveChats();
    renderChat();
    renderHistory();
    showToast("Chat delete हो गई।");
  }

  function renameChat(id, title) {
    const item = chats.find(entry => entry.id === id);
    if (!item) return;

    item.title = cleanText(String(title ?? "").trim(), 70) || "नई बातचीत";
    saveChats();
    renderHistory();
  }

  function updateChatTitle(item) {
    if (!item || item.messages.length !== 1) return;

    const first = item.messages[0];

    if (first.role === "user") {
      item.title = cleanText(
        String(first.displayText || first.content)
          .replace(/\s+/g, " "),
        45
      ) || "नई बातचीत";
    }
  }

  /* ============================================================
     EXPORT
  ============================================================ */

  function downloadFile(filename, content, mime = "text/plain") {
    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast("Export तैयार है।");
    } catch (error) {
      console.error(error);
      showToast("Export नहीं हो पाया।");
    }
  }

  function exportChat(format = "markdown") {
    const item = getActiveChat();
    if (!item) return showToast("कोई active chat नहीं है।");

    const safeTitle = item.title.replace(/[^\w\u0900-\u097F-]/g, "_");

    if (format === "json") {
      downloadFile(
        `NEXUS-${safeTitle}.json`,
        JSON.stringify(item, null, 2),
        "application/json"
      );
      return;
    }

    const content = item.messages.map(message => {
      const role = message.role === "user" ? "You" : "NEXUS AI";
      return `## ${role}\n\n${message.content || ""}`;
    }).join("\n\n---\n\n");

    downloadFile(
      `NEXUS-${safeTitle}.md`,
      `# ${item.title}\n\n${content}`,
      "text/markdown"
    );
  }

  function exportAllChats() {
    downloadFile(
      "NEXUS-Conversation-Backup.json",
      JSON.stringify({
        application: "NEXUS AI",
        exportVersion: VERSION,
        exportedAt: new Date().toISOString(),
        chats
      }, null, 2),
      "application/json"
    );
  }

  /* ============================================================
     MARKDOWN
  ============================================================ */

  function safeURL(url) {
    try {
      const parsed = new URL(url);

      if (["https:", "http:", "mailto:"].includes(parsed.protocol)) {
        return escapeHTML(parsed.href);
      }
    } catch (_) {}

    return "";
  }

  function renderInline(text) {
    let value = escapeHTML(text);
    const codeBlocks = [];

    value = value.replace(/`([^`]+)`/g, (_, code) => {
      const index = codeBlocks.push(
        `<code class="inline-code">${code}</code>`
      ) - 1;

      return `@@INLINECODE${index}@@`;
    });

    value = value.replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      (_, label, url) => {
        const safe = safeURL(url);

        return safe
          ? `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`
          : label;
      }
    );

    value = value.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    value = value.replace(/__(.+?)__/g, "<strong>$1</strong>");
    value = value.replace(/\*(.+?)\*/g, "<em>$1</em>");
    value = value.replace(/_(.+?)_/g, "<em>$1</em>");
    value = value.replace(/~~(.+?)~~/g, "<del>$1</del>");

    return value.replace(
      /@@INLINECODE(\d+)@@/g,
      (_, index) => codeBlocks[Number(index)] || ""
    );
  }

  function renderMarkdown(source) {
    let text = String(source || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");

    const blocks = [];

    text = text.replace(/```([\w-]*)\n?([\s\S]*?)```/g,
      (_, lang, code) => {
        const index = blocks.push(
          `<pre class="code-block"><code class="language-${escapeHTML(lang || "text")}">${escapeHTML(code)}</code></pre>`
        ) - 1;

        return `@@BLOCK${index}@@`;
      }
    );

    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
      const index = blocks.push(
        `<div class="math-display">\\[${escapeHTML(math)}\\]</div>`
      ) - 1;

      return `@@BLOCK${index}@@`;
    });

    const output = [];
    const lines = text.split("\n");
    let inList = false;
    let listType = "";
    let inQuote = false;

    function closeList() {
      if (!inList) return;
      output.push(listType === "ol" ? "</ol>" : "</ul>");
      inList = false;
    }

    function closeQuote() {
      if (!inQuote) return;
      output.push("</blockquote>");
      inQuote = false;
    }

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed) {
        closeList();
        closeQuote();
        continue;
      }

      if (/^@@BLOCK\d+@@$/.test(trimmed)) {
        closeList();
        closeQuote();
        output.push(trimmed);
        continue;
      }

      const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);

      if (heading) {
        closeList();
        closeQuote();
        const level = heading[1].length;
        output.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        closeList();
        closeQuote();
        output.push("<hr>");
        continue;
      }

      if (trimmed.startsWith(">")) {
        closeList();

        if (!inQuote) {
          output.push("<blockquote>");
          inQuote = true;
        }

        output.push(
          `<p>${renderInline(trimmed.replace(/^>\s?/, ""))}</p>`
        );
        continue;
      }

      const list = trimmed.match(/^([-*+]|\d+\.)\s+(.+)$/);

      if (list) {
        closeQuote();
        const type = /^\d/.test(list[1]) ? "ol" : "ul";

        if (!inList || type !== listType) {
          closeList();
          output.push(type === "ol" ? "<ol>" : "<ul>");
          inList = true;
          listType = type;
        }

        output.push(`<li>${renderInline(list[2])}</li>`);
        continue;
      }

      closeList();
      closeQuote();
      output.push(`<p>${renderInline(trimmed)}</p>`);
    }

    closeList();
    closeQuote();

    return output.join("\n").replace(
      /@@BLOCK(\d+)@@/g,
      (_, index) => blocks[Number(index)] || ""
    );
  }

  /* ============================================================
     DIAGNOSTICS — V6.3.2
     Preserve actual upstream provider error messages.
  ============================================================ */

  function cleanDiagnostics(data) {
    if (!data || typeof data !== "object") return null;

    const safe = {
      nexusVersion: cleanText(data.nexusVersion || "Unknown", 40),
      taskType: cleanText(data.taskType || "Unknown", 40),
      provider: cleanText(data.provider || "Unknown", 40),
      model: cleanText(data.model || "Unknown", 100),
      selfEvaluated: data.selfEvaluated === true,
      reviewApplied: data.reviewApplied === true,
      reviewStatus: cleanText(data.reviewStatus || "unknown", 40),
      verificationStatus: cleanText(
        data.verificationStatus || "unknown", 60
      ),
      fallbackUsed: data.fallbackUsed === true,
      clientLatencyMs: Number.isFinite(data.clientLatencyMs)
        ? Math.max(0, Math.round(data.clientLatencyMs))
        : null,
      diagnostics: []
    };

    if (Array.isArray(data.diagnostics)) {
      safe.diagnostics = data.diagnostics.slice(0, 10).map(item => ({
        provider: cleanText(item?.provider, 40),
        code: cleanText(item?.code, 100),
        upstreamMessage: cleanText(
          item?.upstreamMessage || "No upstream message",
          500
        ),
        status: Number.isFinite(Number(item?.status))
          ? Number(item.status)
          : 0,
        retryable: item?.retryable === true
      }));
    }

    return safe;
  }

  function installDiagnosticsStyles() {
    if ($("nexusV63Styles")) return;

    const style = document.createElement("style");
    style.id = "nexusV63Styles";

    style.textContent = `
      .nexus-diagnostics {
        margin-top: 12px;
        padding: 11px 13px;
        border: 1px solid rgba(54,217,255,.23);
        border-radius: 13px;
        background: rgba(10,20,38,.78);
        font-size: 12px;
      }
      .nexus-diagnostics summary {
        cursor: pointer;
        color: #36d9ff;
        font-weight: 650;
        list-style-position: inside;
      }
      .nexus-diagnostics-content { margin-top: 12px; }
      .nexus-diagnostic-row {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 8px 0;
        border-bottom: 1px solid rgba(255,255,255,.07);
      }
      .nexus-diagnostic-row span { color: #9baac4; }
      .nexus-diagnostic-row strong {
        text-align: right;
        overflow-wrap: anywhere;
        color: #e5f4ff;
      }
      .nexus-diagnostic-error {
        padding: 8px;
        margin-top: 6px;
        border-radius: 7px;
        background: rgba(255,101,122,.09);
        color: #ffb7c2;
        overflow-wrap: anywhere;
        white-space: pre-wrap;
        line-height: 1.5;
      }
      .nexus-diagnostic-note {
        color: #aabbd1;
        line-height: 1.5;
        margin-top: 10px;
      }
      .nexus-message-tools {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
        margin-top: 8px;
      }
      .nexus-message-tools button {
        font-size: 11px;
        padding: 5px 9px;
        border-radius: 8px;
        cursor: pointer;
      }
      .nexus-tools-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding: 8px 0;
      }
      .nexus-tools-bar button {
        padding: 7px 10px;
        border-radius: 9px;
        cursor: pointer;
      }
      .nexus-feedback-active {
        border-color: #36d9ff !important;
        color: #36d9ff !important;
      }
      .nexus-developer-setting {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin: 14px 0;
        padding: 12px;
        border: 1px solid rgba(54,217,255,.2);
        border-radius: 12px;
        background: rgba(54,217,255,.045);
      }
      .nexus-developer-setting label {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .nexus-developer-setting small {
        color: #9baac4;
        font-size: 11px;
      }
      .nexus-developer-setting input {
        width: 20px;
        height: 20px;
        accent-color: #36d9ff;
      }
      #stopGenerationBtn[hidden] { display: none !important; }
      @media (max-width: 480px) {
        .nexus-diagnostic-row { align-items: flex-start; }
        .nexus-diagnostic-row strong { max-width: 58%; }
      }
    `;

    document.head.appendChild(style);
  }

  function addDiagnosticsUI(wrapper, metadata) {
    if (!settings.developerMode || !metadata) return;

    const details = document.createElement("details");
    details.className = "nexus-diagnostics";

    const summary = document.createElement("summary");
    summary.textContent = "⚙ System Diagnostics";

    const panel = document.createElement("div");
    panel.className = "nexus-diagnostics-content";

    const fields = [
      ["Backend Version", metadata.nexusVersion],
      ["Task Type", metadata.taskType],
      ["Provider", metadata.provider],
      ["Model", metadata.model],
      ["Self Evaluation", metadata.selfEvaluated ? "Completed" : "Not completed"],
      ["Review Applied", metadata.reviewApplied ? "Yes" : "No"],
      ["Review Status", metadata.reviewStatus],
      ["External Verification", metadata.verificationStatus],
      ["Fallback Used", metadata.fallbackUsed ? "Yes" : "No"]
    ];

    if (metadata.clientLatencyMs !== null &&
        metadata.clientLatencyMs !== undefined) {
      fields.push(["Client Latency", `${metadata.clientLatencyMs} ms`]);
    }

    fields.forEach(([label, value]) => {
      const row = document.createElement("div");
      row.className = "nexus-diagnostic-row";

      const name = document.createElement("span");
      name.textContent = label;

      const result = document.createElement("strong");
      result.textContent = String(value ?? "Unknown");

      row.append(name, result);
      panel.appendChild(row);
    });

    if (metadata.diagnostics?.length) {
      const heading = document.createElement("p");
      heading.textContent = "Provider Diagnostics";
      panel.appendChild(heading);

      metadata.diagnostics.forEach(item => {
        const line = document.createElement("div");
        line.className = "nexus-diagnostic-error";

        line.textContent = [
          `Provider: ${item.provider}`,
          `Code: ${item.code}`,
          `HTTP Status: ${item.status}`,
          `Retry: ${item.retryable ? "Yes" : "No"}`,
          `Actual Error: ${item.upstreamMessage || "Not provided"}`
        ].join("\n");

        panel.appendChild(line);
      });
    }

    const note = document.createElement("p");
    note.className = "nexus-diagnostic-note";
    note.textContent =
      "Self-review एक AI आधारित दूसरी जाँच है। External verification का अर्थ स्वतंत्र बाहरी स्रोतों से पुष्टि है।";
    panel.appendChild(note);

    details.append(summary, panel);
    wrapper.appendChild(details);
  }

  function refreshDiagnostics() {
    renderChat();
  }

  /* ============================================================
     MESSAGE RENDERING
  ============================================================ */

  function renderChat() {
    const item = getActiveChat();
    if (!item) return;

    chat.innerHTML = "";

    if (welcome) {
      welcome.hidden = item.messages.length > 0;
      welcome.style.display = item.messages.length > 0 ? "none" : "";
    }

    item.messages.forEach(message => {
      addMessageElement(
        message.role,
        message.displayText || message.content,
        false,
        [],
        message.diagnostics,
        message.feedback
      );
    });

    scrollToBottom();
    typesetMath(chat);
  }

  function addMessageElement(
    role,
    content,
    shouldScroll = true,
    imageFiles = [],
    diagnostics = null,
    feedback = null
  ) {
    const wrapper = document.createElement("div");
    wrapper.className =
      `message ${role === "user" ? "user" : "assistant"}`;

    const bubble = document.createElement("div");
    bubble.className = "message-content";

    if (role === "user") {
      if (content) {
        const textNode = document.createElement("div");
        textNode.className = "user-message-text";
        textNode.textContent = String(content);
        bubble.appendChild(textNode);
      }

      if (imageFiles.length) {
        const gallery = document.createElement("div");
        gallery.className = "sent-image-gallery";

        imageFiles.forEach(file => {
          try {
            const image = document.createElement("img");
            image.src = createTrackedURL(file);
            image.alt = file.name || "Attached image";
            image.loading = "lazy";

            image.addEventListener("click", () => {
              const viewer = document.createElement("div");
              viewer.className = "image-lightbox";

              const close = document.createElement("button");
              close.type = "button";
              close.textContent = "×";
              close.setAttribute("aria-label", "Close image");

              const large = document.createElement("img");
              large.alt = image.alt;
              large.src = image.src;

              close.addEventListener("click", () => viewer.remove());
              viewer.addEventListener("click", event => {
                if (event.target === viewer) viewer.remove();
              });

              viewer.append(close, large);
              document.body.appendChild(viewer);
            });

            gallery.appendChild(image);
          } catch (_) {}
        });

        bubble.appendChild(gallery);
      }
    } else {
      bubble.innerHTML = renderMarkdown(content);
    }

    wrapper.appendChild(bubble);

    if (role !== "user") {
      const actions = document.createElement("div");
      actions.className = "message-actions nexus-message-tools";

      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "message-copy";
      copy.textContent = "कॉपी करें";
      copy.addEventListener("click", () => copyText(content));

      const up = document.createElement("button");
      up.type = "button";
      up.textContent = "👍";
      up.title = "Helpful response";

      if (feedback === "positive") {
        up.classList.add("nexus-feedback-active");
      }

      const down = document.createElement("button");
      down.type = "button";
      down.textContent = "👎";
      down.title = "Needs improvement";

      if (feedback === "negative") {
        down.classList.add("nexus-feedback-active");
      }

      up.addEventListener("click", () =>
        saveFeedback(content, "positive", up, down)
      );

      down.addEventListener("click", () =>
        saveFeedback(content, "negative", up, down)
      );

      const saveTask = document.createElement("button");
      saveTask.type = "button";
      saveTask.className = "message-save-task";
      saveTask.textContent = "＋ Save as task";
      saveTask.addEventListener("click", () => saveAssistantResponseAsTask(content, saveTask));

      actions.append(copy, saveTask, up, down);
      wrapper.appendChild(actions);

      addDiagnosticsUI(wrapper, diagnostics);
    }

    chat.appendChild(wrapper);

    if (shouldScroll) scrollToBottom();
    if (role !== "user") typesetMath(wrapper);

    return wrapper;
  }

  function saveFeedback(content, value, up, down) {
    const item = getActiveChat();
    if (!item) return;

    const message = [...item.messages].reverse().find(
      entry => entry.role === "assistant" && entry.content === content
    );

    if (!message) return;

    message.feedback = value;
    saveChats();

    up.classList.toggle("nexus-feedback-active", value === "positive");
    down.classList.toggle("nexus-feedback-active", value === "negative");

    showToast("Feedback इस device पर सुरक्षित हुआ।");
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      chat.scrollTop = chat.scrollHeight;
    });
  }

  function typesetMath(element) {
    if (!window.MathJax?.typesetPromise) return;

    mathQueue = mathQueue
      .then(() => window.MathJax.typesetPromise([element]))
      .catch(error => console.warn("MathJax error:", error));

    return mathQueue;
  }

  /* ============================================================
     OBJECT URL MANAGEMENT
  ============================================================ */

  function createTrackedURL(file) {
    const url = URL.createObjectURL(file);
    objectURLs.add(url);
    return url;
  }

  function releaseTrackedURL(url) {
    if (!url || !objectURLs.has(url)) return;

    URL.revokeObjectURL(url);
    objectURLs.delete(url);
  }

  function clearTrackedURLs() {
    objectURLs.forEach(url => URL.revokeObjectURL(url));
    objectURLs.clear();
  }

  /* ============================================================
     ATTACHMENTS
  ============================================================ */

  function getFileInput() {
    return $("fileInput") ||
      $("attachmentInput") ||
      document.querySelector('input[type="file"]');
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / 1024 / 1024).toFixed(1) + " MB";
  }

  function showAttachments() {
    let area = $("attachmentPreview");

    if (!area) {
      area = document.createElement("div");
      area.id = "attachmentPreview";
      area.className = "attachment-preview";

      const composer = input.closest(".composer") || input.parentElement;
      composer?.insertBefore(area, input);
    }

    area.querySelectorAll("img[data-object-url]").forEach(image => {
      releaseTrackedURL(image.dataset.objectUrl);
    });

    area.innerHTML = "";

    pendingFiles.forEach((file, index) => {
      const item = document.createElement("div");
      item.className = "attachment-item";

      if (file.type === "image" && file.file) {
        const thumb = document.createElement("img");
        thumb.className = "attachment-thumb";
        thumb.alt = file.name;

        const url = createTrackedURL(file.file);
        thumb.src = url;
        thumb.dataset.objectUrl = url;

        item.appendChild(thumb);
      }

      const name = document.createElement("span");
      name.className = "attachment-name";
      name.textContent = `${file.name} (${formatBytes(file.size)})`;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove attachment");

      remove.addEventListener("click", () => {
        pendingFiles.splice(index, 1);
        showAttachments();
      });

      item.append(name, remove);
      area.appendChild(item);
    });
  }

  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("File पढ़ने में समस्या।"));
      reader.readAsDataURL(file);
    });
  }

  function readAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Document पढ़ने में समस्या।"));
      reader.readAsText(file);
    });
  }

  async function compressImage(file) {
    let source = file;
    const extension = String(file.name || "").split(".").pop().toLowerCase();
    const mimeByExtension = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp"
    };
    let outputMime = ["image/jpeg", "image/jpg", "image/png", "image/webp"]
      .includes(String(file.type || "").toLowerCase())
        ? String(file.type).toLowerCase()
        : (mimeByExtension[extension] || "");

    if (typeof createImageBitmap === "function") {
      let bitmap;
      try {
        bitmap = await createImageBitmap(file);
        const maxDimension = 1800;

        const scale = Math.min(
          1,
          maxDimension / Math.max(bitmap.width, bitmap.height)
        );

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));

        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");

        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

        const compressed = await new Promise(resolve => {
          canvas.toBlob(resolve, "image/jpeg", 0.82);
        });

        if (compressed) {
          source = compressed;
          outputMime = "image/jpeg";
        }
      } catch (error) {
        console.warn("Image compression:", error);
        source = file;
      } finally {
        bitmap?.close?.();
      }
    }

    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(outputMime)) {
      throw new Error(`${file.name}: केवल JPEG, PNG और WebP images समर्थित हैं।`);
    }

    if (source.size > LIMITS.imageSize) {
      throw new Error(`${file.name}: Image 5.2 MB से बड़ी है।`);
    }

    const data = await readAsDataURL(source);
    const base64 = String(data).split(",")[1];

    if (!base64) throw new Error("Image पढ़ी नहीं जा सकी।");

    return {
      kind: "image",
      name: file.name,
      mimeType: outputMime === "image/jpg" ? "image/jpeg" : outputMime,
      data: base64,
      size: source.size
    };
  }

  async function extractPDF(file) {
    if (!window.pdfjsLib) {
      throw new Error("PDF reader उपलब्ध नहीं है।");
    }

    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }

    const pdf = await window.pdfjsLib.getDocument({
      data: new Uint8Array(await file.arrayBuffer())
    }).promise;

    const totalPages = Math.min(pdf.numPages, LIMITS.pdfPages);
    let result = "";
    let truncated = pdf.numPages > LIMITS.pdfPages;

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      if (result.length >= LIMITS.pdfText) {
        truncated = true;
        break;
      }

      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();

      result += `\n\n[Page ${pageNumber}]\n` +
        content.items.map(item => item.str || "").join(" ");

      if (result.length > LIMITS.pdfText) {
        result = result.slice(0, LIMITS.pdfText);
        truncated = true;
        break;
      }
    }

    if (!result.trim()) {
      result = "[PDF में extract किया जा सकने वाला text नहीं मिला।]";
    }

    if (truncated) {
      result += "\n\n[PDF का कुछ हिस्सा सीमा के कारण नहीं पढ़ा गया.]";
    }

    return result;
  }

  async function extractDocument(file) {
    const extension = file.name.split(".").pop().toLowerCase();

    if (extension === "pdf") return extractPDF(file);

    if (extension === "docx") {
      if (!window.mammoth) {
        throw new Error("DOCX reader उपलब्ध नहीं है।");
      }

      const result = await window.mammoth.extractRawText({
        arrayBuffer: await file.arrayBuffer()
      });

      return String(result.value || "").slice(0, LIMITS.documentText);
    }

    if (["txt", "csv", "md", "json", "xml"].includes(extension)) {
      return (await readAsText(file)).slice(0, LIMITS.documentText);
    }

    throw new Error(`${file.name}: यह format समर्थित नहीं है।`);
  }

  async function handleFiles(files) {
    const selected = Array.from(files || []);
    if (!selected.length) return;

    if (pendingFiles.length + selected.length > LIMITS.fileCount) {
      showToast("एक बार में अधिकतम 15 files जोड़ सकते हैं।");
      return;
    }

    for (const file of selected) {
      try {
        if (file.size > LIMITS.fileSize) {
          throw new Error(`${file.name}: File 12 MB से बड़ी है।`);
        }

        const extension = file.name.split(".").pop().toLowerCase();

        const isImage = file.type.startsWith("image/") ||
          ["jpg", "jpeg", "png", "webp"].includes(extension);

        if (isImage) {
          pendingFiles.push({
            type: "image",
            file,
            name: file.name,
            size: file.size
          });
        } else {
          const text = await extractDocument(file);

          pendingFiles.push({
            type: "document",
            file,
            name: file.name,
            size: file.size,
            text
          });
        }
      } catch (error) {
        showToast(error.message || "File पढ़ने में समस्या।");
      }
    }

    showAttachments();
  }

  async function prepareAttachments(files) {
    const images = [];
    const documents = [];
    let totalImageBytes = 0;

    for (const item of files) {
      if (item.type === "document") {
        documents.push(
          `\n\n--- Document: ${item.name} ---\n${item.text}`
        );
        continue;
      }

      const image = await compressImage(item.file);
      totalImageBytes += image.size;

      if (totalImageBytes > LIMITS.totalImages) {
        throw new Error("सभी images का combined size 18 MB से अधिक है।");
      }

      images.push(image);
    }

    return {
      images,
      documentText: documents.join("\n").slice(0, LIMITS.totalContext)
    };
  }

  /* ============================================================
     GENERATION CONTROLS
  ============================================================ */

  function createStopButton() {
    let button = $("stopGenerationBtn");

    if (!button) {
      button = document.createElement("button");
      button.id = "stopGenerationBtn";
      button.type = "button";
      button.textContent = "■ Stop";
      button.className = "stop-generation-btn";

      Object.assign(button.style, {
        display: "none",
        padding: "9px 15px",
        margin: "5px",
        borderRadius: "10px",
        border: "1px solid #ff657a",
        background: "#401b2b",
        color: "#fff",
        cursor: "pointer"
      });

      sendBtn.parentElement?.appendChild(button);
    }

    button.hidden = true;
    button.addEventListener("click", stopGeneration);
    return button;
  }

  const stopBtn = createStopButton();

  function setGenerating(value) {
    isGenerating = Boolean(value);
    sendBtn.disabled = isGenerating;
    input.disabled = isGenerating;

    stopBtn.hidden = !isGenerating;
    stopBtn.style.display = isGenerating ? "inline-flex" : "";

    if (!isGenerating) input.focus();
  }

  function stopGeneration() {
    if (!activeController && !isGenerating) return;

    generationId++;

    if (activeRequestFiles.length) {
      pendingFiles = [
        ...activeRequestFiles,
        ...pendingFiles
      ].slice(0, LIMITS.fileCount);
      activeRequestFiles = [];
      showAttachments();
    }

    if (activeController) {
      activeController.abort();
      activeController = null;
    }

    setGenerating(false);
    showToast("Generation रोक दी गई।");
  }

  function buildConversation(item) {
    return item.messages
      .slice(-LIMITS.apiMessages)
      .map(message => ({
        role: message.role,
        content: String(message.content || "").slice(0, LIMITS.message)
      }));
  }

  /* ============================================================
     API ENGINE — IMPROVED ERROR DIAGNOSTICS
  ============================================================ */

  async function callAPI(messages, attachments, requestNumber) {
    const controller = new AbortController();
    activeController = controller;

    const startedAt = Date.now();
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, LIMITS.requestTimeout);

    try {
      const headers = {
        "Content-Type": "application/json"
      };

      const accessCode = String(settings.accessCode || "").trim();

      if (accessCode) {
        if (/^[\x20-\x7E]+$/.test(accessCode)) {
          headers["X-Nexus-Access"] = accessCode;
        } else {
          throw new Error(
            "Access Code में unsupported characters हैं। English अक्षर, नंबर और सामान्य symbols इस्तेमाल करें।"
          );
        }
      }

      const response = await fetch(API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider: settings.provider,
          messages,
          memory: settings.personalMemory === false ? "" : (memory || ""),
          attachments
        }),
        signal: controller.signal
      });

      const latency = Date.now() - startedAt;

      if (!response.ok) {
        let serverData = null;
        let message = `Server error (${response.status})`;

        try {
          const raw = await response.text();

          try {
            serverData = raw ? JSON.parse(raw) : null;
          } catch (_) {
            serverData = {
              message: cleanText(raw, 500)
            };
          }

          if (
            serverData?.error === "SEARCH_UNAVAILABLE" &&
            typeof serverData?.message === "string"
          ) {
            message = serverData.message.slice(0, 300);
          } else if (typeof serverData?.error === "string") {
            message = serverData.error.slice(0, 300);
          } else if (typeof serverData?.message === "string") {
            message = serverData.message.slice(0, 300);
          }
        } catch (parseError) {
          console.warn("NEXUS error response parse:", parseError);
        }

        const error = new Error(message);
        error.status = response.status;
        error.latency = latency;
        error.serverData = serverData;

        throw error;
      }

      const data = await response.json();

      if (requestNumber !== generationId) {
        throw new DOMException("Request cancelled", "AbortError");
      }

      if (!data || typeof data.reply !== "string") {
        throw new Error("AI से सही response नहीं मिला।");
      }

      lastRequestMetrics = {
        latencyMs: latency,
        receivedAt: new Date().toISOString(),
        online: navigator.onLine
      };

      return {
        ...data,
        clientLatencyMs: latency
      };

    } catch (error) {
      if (timedOut) {
        const timeoutError = new Error("Request timed out");
        timeoutError.name = "ClientTimeoutError";
        timeoutError.code = "CLIENT_TIMEOUT";
        timeoutError.isClientTimeout = true;
        timeoutError.timeoutMs = LIMITS.requestTimeout;
        timeoutError.latencyMs = Date.now() - startedAt;
        throw timeoutError;
      }

      throw error;

    } finally {
      clearTimeout(timeout);

      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  /* ============================================================
     FAILED REQUEST DIAGNOSTICS — V6.3.2
  ============================================================ */

  function buildErrorDiagnostics(serverData) {
    if (!serverData || typeof serverData !== "object") return null;

    const metadata = {
      nexusVersion: cleanText(
        serverData.nexusVersion || "Unknown",
        40
      ),
      provider: cleanText(serverData.provider || "Unknown", 40),
      model: cleanText(serverData.model || "Unknown", 100),
      taskType: cleanText(serverData.taskType || "Unknown", 40),
      diagnostics: []
    };

    if (Array.isArray(serverData.diagnostics)) {
      metadata.diagnostics = serverData.diagnostics
        .slice(0, 10)
        .map(item => ({
          provider: cleanText(item?.provider || "Unknown", 40),
          code: cleanText(item?.code || "Unknown", 100),
          upstreamMessage: cleanText(
            item?.upstreamMessage || "No upstream message",
            500
          ),
          status: Number.isFinite(Number(item?.status))
            ? Number(item.status)
            : 0,
          retryable: item?.retryable === true
        }));
    }

    return metadata;
  }

  function formatErrorDiagnostics(serverData) {
    if (!settings.developerMode || !serverData) return "";

    const metadata = buildErrorDiagnostics(serverData);
    if (!metadata) return "";

    const lines = [
      "",
      "",
      "**Developer Diagnostics**",
      `- Backend: ${metadata.nexusVersion}`,
      `- Provider: ${metadata.provider}`,
      `- Model: ${metadata.model}`,
      `- Task: ${metadata.taskType}`
    ];

    if (metadata.diagnostics.length) {
      lines.push("", "**Provider Errors**");

      metadata.diagnostics.forEach(item => {
        lines.push(
          `- Provider: ${item.provider}`,
          `  Code: ${item.code}`,
          `  HTTP Status: ${item.status}`,
          `  Retry: ${item.retryable ? "Yes" : "No"}`,
          `  Actual Error: ${item.upstreamMessage || "Not provided"}`
        );
      });
    } else {
      lines.push(
        "- Backend ने provider diagnostics उपलब्ध नहीं कराए।"
      );
    }

    return lines.join("\n");
  }

  /* ============================================================
     SEND MESSAGE
  ============================================================ */

  async function sendMessage(customText) {
    if (isGenerating) return;

    const messageText = String(
      customText !== undefined ? customText : input.value
    ).trim();

    if (!messageText && !pendingFiles.length) return;

    if (messageText.length > LIMITS.message) {
      showToast("Message बहुत लंबा है।");
      return;
    }

    if (!navigator.onLine) {
      showToast("Internet connection उपलब्ध नहीं है।");
      return;
    }

    const item = getActiveChat() || createNewChat(false);
    const filesToProcess = [...pendingFiles];
    activeRequestFiles = filesToProcess;

    const userDisplay = messageText ||
      filesToProcess.map(file => file.name).join(", ");

    const attachmentPrompt = filesToProcess.some(file => file.type === "image")
      ? "Please analyze the attached image or images and describe what is visible."
      : "Please read and summarize the attached document or documents.";

    item.messages.push({
      role: "user",
      content: messageText || attachmentPrompt,
      displayText: userDisplay,
      time: Date.now()
    });

    updateChatTitle(item);

    const sentImageFiles = filesToProcess
      .filter(file => file.type === "image")
      .map(file => file.file);

    addMessageElement("user", userDisplay, true, sentImageFiles);

    if (welcome) {
      welcome.hidden = true;
      welcome.style.display = "none";
    }

    input.value = "";
    input.style.height = "";

    pendingFiles = [];
    showAttachments();

    saveChats();
    renderHistory();

    setGenerating(true);

    const requestNumber = ++generationId;

    const placeholder = document.createElement("div");
    placeholder.className = "message assistant";

    const placeholderBubble = document.createElement("div");
    placeholderBubble.className = "message-content";
    placeholderBubble.textContent = "NEXUS सोच रहा है...";

    placeholder.appendChild(placeholderBubble);
    chat.appendChild(placeholder);
    scrollToBottom();

    try {
      const prepared = await prepareAttachments(filesToProcess);

      if (requestNumber !== generationId) return;

      const conversation = buildConversation(item);

      if (prepared.documentText) {
        const last = conversation[conversation.length - 1];

        if (last?.role === "user") {
          last.content = (
            last.content +
            "\n\nAttached document content:\n" +
            prepared.documentText
          ).slice(0, LIMITS.message);
        }
      }

      const data = await callAPI(
        conversation,
        prepared.images,
        requestNumber
      );

      if (requestNumber !== generationId) return;

      activeRequestFiles = [];
      const reply = data.reply.trim();
      const metadata = cleanDiagnostics(data);

      placeholder.remove();

      item.messages.push({
        role: "assistant",
        content: reply,
        diagnostics: metadata,
        time: Date.now()
      });

      item.updatedAt = Date.now();

      if (activeChatId === item.id) {
        addMessageElement(
          "assistant",
          reply,
          true,
          [],
          metadata
        );
      }

      saveChats();
      renderHistory();

      if (settings.voiceResponse) speak(reply);

    } catch (error) {
      placeholder.remove();

      if (requestNumber !== generationId) return;

      pendingFiles = [
        ...filesToProcess,
        ...pendingFiles
      ].slice(0, LIMITS.fileCount);
      showAttachments();

      if (error.name === "AbortError") {
        const stoppedMessage =
          "अनुरोध रोक दिया गया या समय सीमा समाप्त हो गई। कृपया दोबारा कोशिश करें।";
        item.messages.push({
          role: "assistant",
          content: stoppedMessage,
          time: Date.now()
        });
        item.updatedAt = Date.now();
        if (activeChatId === item.id) {
          addMessageElement("assistant", stoppedMessage);
        }
        saveChats();
        renderHistory();
      } else {
        console.error("NEXUS API:", error);

        const message = error.status
          ? `HTTP ${error.status}: ${error.message}`
          : error.message || "Connection error";

        const diagnosticText = error.isClientTimeout
          ? (settings.developerMode
            ? [
                "",
                "",
                "**Developer Diagnostics**",
                "- Error Type: CLIENT_TIMEOUT",
                `- Timeout Duration: ${error.timeoutMs} ms`,
                `- Actual Latency: ${error.latencyMs} ms`,
                "- Provider: Unknown (server response not received)",
                "- Task Type: Not available",
                "- Note: Provider-side cause cannot be confirmed from this timeout."
              ].join("\n")
            : "")
          : formatErrorDiagnostics(error.serverData);

        const output =
          `माफ़ कीजिए, जवाब प्राप्त नहीं हो पाया।\n\n` +
          `**समस्या:** ${message}` +
          diagnosticText;

        const errorMetadata = settings.developerMode
          ? buildErrorDiagnostics(error.serverData)
          : null;

        const errorMessage = {
          role: "assistant",
          content: output,
          diagnostics: errorMetadata,
          time: Date.now()
        };

        item.messages.push(errorMessage);
        item.updatedAt = Date.now();

        if (activeChatId === item.id) {
          addMessageElement(
            "assistant",
            output,
            true,
            [],
            errorMetadata
          );
        }

        saveChats();
        renderHistory();
      }

    } finally {
      if (requestNumber === generationId) {
        activeRequestFiles = [];
        setGenerating(false);
      }
    }
  }

  /* ============================================================
     HISTORY
  ============================================================ */

  function renderHistory() {
    const target = $("historyList") || $("historyPanelContent");
    if (!target) return;

    target.innerHTML = "";

    const searchValue = ($("historySearch")?.value || "")
      .toLowerCase().trim();

    chats.forEach(item => {
      if (!item || typeof item !== "object") return;
      const safeTitle = cleanText(
        typeof item.title === "string" ? item.title : "नई बातचीत",
        70
      ) || "नई बातचीत";
      const safeMessages = Array.isArray(item.messages) ? item.messages : [];
      const matches = !searchValue ||
        safeTitle.toLowerCase().includes(searchValue) ||
        safeMessages.some(message =>
          String(message?.content || "")
            .toLowerCase()
            .includes(searchValue)
        );

      if (!matches) return;

      const row = document.createElement("div");
      row.className = "history-item";

      if (item.id === activeChatId) row.classList.add("active");

      const title = document.createElement("button");
      title.type = "button";
      title.className = "history-title";
      title.textContent = safeTitle;
      title.addEventListener("click", () => switchChat(item.id));

      const rename = document.createElement("button");
      rename.type = "button";
      rename.textContent = "✎";
      rename.title = "Rename chat";

      rename.addEventListener("click", () => {
        const value = prompt("Chat का नया नाम:", safeTitle);
        if (value !== null) renameChat(item.id, value);
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.title = "Delete chat";

      remove.addEventListener("click", () => {
        if (confirm("क्या यह chat delete करनी है?")) {
          deleteChat(item.id);
        }
      });

      row.append(title, rename, remove);
      target.appendChild(row);
    });

    installHistoryTools(target);
  }

  function installHistoryTools(target) {
    const parent = target.parentElement;
    if (!parent) return;

    let bar = $("nexusHistoryTools");

    if (!bar) {
      bar = document.createElement("div");
      bar.id = "nexusHistoryTools";
      bar.className = "nexus-tools-bar";

      const currentButton = document.createElement("button");
      currentButton.type = "button";
      currentButton.textContent = "Export Current Chat";
      currentButton.addEventListener("click", () => exportChat("markdown"));

      const jsonButton = document.createElement("button");
      jsonButton.type = "button";
      jsonButton.textContent = "Export JSON";
      jsonButton.addEventListener("click", () => exportChat("json"));

      const backupButton = document.createElement("button");
      backupButton.type = "button";
      backupButton.textContent = "Backup All Chats";
      backupButton.addEventListener("click", exportAllChats);

      bar.append(currentButton, jsonButton, backupButton);
    }

    if (bar.parentElement !== parent) {
      parent.insertBefore(bar, target);
    }
  }

  /* ============================================================
     DRAWER
  ============================================================ */

  function openDrawer() {
    $("drawer")?.classList.add("open");
    $("drawerOverlay")?.classList.add("show");
  }

  function closeDrawer() {
    $("drawer")?.classList.remove("open");
    $("drawerOverlay")?.classList.remove("show");
  }

  /* ============================================================
     DEVELOPER MODE SETTINGS
  ============================================================ */

  function installDeveloperModeControl() {
    const dialog = $("settingsDialog");
    const saveButton = $("saveSettingsBtn");

    if (!dialog || !saveButton || $("developerModeToggle")) return;

    const row = document.createElement("div");
    row.className = "nexus-developer-setting";

    const labelWrap = document.createElement("label");
    labelWrap.htmlFor = "developerModeToggle";

    const title = document.createElement("strong");
    title.textContent = "Developer Mode";

    const description = document.createElement("small");
    description.textContent =
      "System Diagnostics और technical details दिखाएँ";

    labelWrap.append(title, description);

    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.id = "developerModeToggle";
    toggle.checked = settings.developerMode;

    row.append(labelWrap, toggle);
    saveButton.parentElement?.before(row);
  }

  /* ============================================================
     SETTINGS
  ============================================================ */

  function openSettings() {
    const dialog = $("settingsDialog");

    installDeveloperModeControl();

    if ($("provider")) $("provider").value = settings.provider;
    if ($("accessCode")) $("accessCode").value = settings.accessCode;

    if ($("memoryToggle")) {
      $("memoryToggle").checked = settings.personalMemory !== false;
    }

    if ($("voiceResponseToggle")) {
      $("voiceResponseToggle").checked = settings.voiceResponse;
    }

    if ($("saveHistoryToggle")) {
      $("saveHistoryToggle").checked = settings.saveHistory;
    }

    if ($("developerModeToggle")) {
      $("developerModeToggle").checked = settings.developerMode;
    }

    if (dialog?.showModal) {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog?.classList.add("open");
    }
  }

  function saveSettingsFromUI() {
    const provider = $("provider")?.value;

    if (["hybrid", "gemini", "openai"].includes(provider)) {
      settings.provider = provider;
    }

    if ($("accessCode")) {
      const accessCode = $("accessCode").value.trim();

      if (!accessCode) {
        showToast("Chat, Search और Tasks चलाने के लिए Cloudflare Access Code जरूरी है।");
        return;
      }

      if (!/^[\x20-\x7E]+$/.test(accessCode)) {
        showToast(
          "Access Code में केवल English characters और symbols इस्तेमाल करें।"
        );
        return;
      }

      settings.accessCode = accessCode;
    }

    if ($("memoryToggle")) {
      settings.personalMemory = $("memoryToggle").checked;
    }

    if ($("voiceResponseToggle")) {
      settings.voiceResponse = $("voiceResponseToggle").checked;
    }

    if ($("saveHistoryToggle")) {
      settings.saveHistory = $("saveHistoryToggle").checked;
    }

    if ($("developerModeToggle")) {
      settings.developerMode = $("developerModeToggle").checked;
    }

    if (!saveSettings()) {
      showToast("Settings सुरक्षित नहीं हो सकीं। Storage खाली करके फिर कोशिश करें।");
      return;
    }

    if (!settings.saveHistory) {
      safeRemove(KEYS.chats);
      safeRemove(KEYS.active);
    } else {
      saveChats();
    }

    $("settingsDialog")?.close();

    refreshDiagnostics();

    showToast(
      settings.developerMode
        ? "Developer Mode चालू हो गया।"
        : "Settings सुरक्षित हो गईं।"
    );
  }

  /* ============================================================
     PERSONAL MEMORY
  ============================================================ */

  function openMemory() {
    const dialog = $("memoryDialog");

    if ($("memoryText")) $("memoryText").value = memory;

    if (dialog?.showModal) {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog?.classList.add("open");
    }
  }

  function saveMemoryFromUI() {
    const field = $("memoryText");
    if (!field) return;

    if (saveMemory(field.value)) {
      $("memoryDialog")?.close();
      showToast("Personal Memory सुरक्षित हो गई।");
    }
  }

  /* ============================================================
     VOICE INPUT
  ============================================================ */

  function initVoiceInput() {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    const voiceBtn = $("voiceBtn") || $("micBtn");
    if (!voiceBtn) return;

    if (!SpeechRecognition) {
      voiceBtn.addEventListener("click", () => {
        showToast("इस browser में voice input उपलब्ध नहीं है।");
      });
      return;
    }

    speechRecognition = new SpeechRecognition();
    speechRecognition.lang = "hi-IN";
    speechRecognition.continuous = false;
    speechRecognition.interimResults = true;

    speechRecognition.onresult = event => {
      let transcript = "";

      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }

      input.value = transcript;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };

    speechRecognition.onerror = () => {
      showToast("Voice input में समस्या आई।");
    };

    speechRecognition.onend = () => {
      voiceBtn.classList.remove("recording");
    };

    voiceBtn.addEventListener("click", () => {
      try {
        speechRecognition.start();
        voiceBtn.classList.add("recording");
      } catch (_) {
        voiceBtn.classList.remove("recording");
        showToast("Voice input शुरू नहीं हो पाया।");
      }
    });
  }

  /* ============================================================
     VOICE RESPONSE
  ============================================================ */

  function loadVoices() {
    if (!window.speechSynthesis) return;
    speechVoices = speechSynthesis.getVoices();
  }

  function speak(text) {
    if (!window.speechSynthesis) return;

    speechSynthesis.cancel();

    const clean = String(text || "")
      .replace(/```[\s\S]*?```/g, " code ")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/[*#`$]/g, "")
      .slice(0, 4000);

    const utterance = new SpeechSynthesisUtterance(clean);

    utterance.lang = "hi-IN";
    utterance.rate = 0.95;
    utterance.pitch = 1.05;

    const hindiVoice = speechVoices.find(voice =>
      voice.lang.toLowerCase().startsWith("hi")
    );

    if (hindiVoice) utterance.voice = hindiVoice;

    speechSynthesis.speak(utterance);
  }

  /* ============================================================
     CLIENT STATUS
  ============================================================ */

  function getClientStatus() {
    return {
      frontendVersion: VERSION,
      online: navigator.onLine,
      providerPreference: settings.provider,
      memoryEnabled: settings.personalMemory !== false,
      historyEnabled: settings.saveHistory,
      voiceResponse: settings.voiceResponse,
      developerMode: settings.developerMode,
      chatCount: chats.length,
      activeChat: activeChatId,
      pendingAttachments: pendingFiles.length,
      generating: isGenerating,
      lastRequest: lastRequestMetrics
    };
  }

  function showClientStatus() {
    const status = getClientStatus();

    const message = [
      `NEXUS Frontend: ${status.frontendVersion}`,
      `Network: ${status.online ? "Online" : "Offline"}`,
      `Provider preference: ${status.providerPreference}`,
      `Memory: ${status.memoryEnabled ? "Enabled" : "Disabled"}`,
      `History: ${status.historyEnabled ? "Enabled" : "Disabled"}`,
      `Developer Mode: ${status.developerMode ? "Enabled" : "Disabled"}`,
      `Chats: ${status.chatCount}`,
      `Pending files: ${status.pendingAttachments}`,
      `Generating: ${status.generating ? "Yes" : "No"}`,
      status.lastRequest
        ? `Last latency: ${status.lastRequest.latencyMs} ms`
        : "Last request: Not available"
    ].join("\n");

    showToast("Client diagnostics तैयार हैं।");
    copyText(message);
    return status;
  }

  function updateNetworkIndicator() {
    const online = navigator.onLine === true;
    const label = $("networkStatusLabel");
    const dot = $("networkStatusDot");

    if (label) label.textContent = online ? "Online" : "Offline";
    if (dot) {
      dot.classList.toggle("is-offline", !online);
      dot.setAttribute("aria-label", online ? "Network online" : "Network offline");
    }
  }

  window.addEventListener("online", () => {
    updateNetworkIndicator();
    showToast("Internet connection वापस आ गया।");
  });

  window.addEventListener("offline", () => {
    updateNetworkIndicator();
    showToast("Internet connection चला गया।");
  });

  /* ============================================================
     CLOUD TASK MANAGEMENT — D1
  ============================================================ */

  let cachedTasks = [];

  function taskHeaders(json = false) {
    const accessCode = String(settings.accessCode || "").trim();
    if (!accessCode) throw new Error("पहले Settings में अपना Access Code सेव करें।");
    const headers = { "X-Nexus-Access": accessCode };
    if (json) headers["Content-Type"] = "application/json";
    return headers;
  }

  async function taskRequest(path = "", options = {}) {
    const response = await fetch(`/api/tasks${path}`, {
      ...options,
      headers: { ...taskHeaders(Boolean(options.body)), ...(options.headers || {}) },
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
      const messages = {
        ACCESS_DENIED: "Access Code स्वीकार नहीं हुआ। Settings में सही Code सेव करें।",
        D1_DATABASE_NOT_CONFIGURED: "Cloudflare D1 Database binding उपलब्ध नहीं है।",
        INTERNAL_SERVER_ERROR: "Server पर समस्या आई। थोड़ी देर बाद कोशिश करें।"
      };
      throw new Error(messages[data.error] || data.error || `Request failed (${response.status})`);
    }
    return data;
  }

  function setTasksStatus(message, isError = false) {
    const node = $("tasksStatus");
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("error", isError);
  }

  function renderTasks(tasks = []) {
    const list = $("tasksList");
    if (!list) return;
    list.innerHTML = "";
    if (!tasks.length) {
      const empty = document.createElement("div");
      empty.className = "tasks-empty";
      empty.textContent = "अभी कोई Task सेव नहीं है। AI के जवाब के नीचे ‘Save as task’ दबाकर प्लान सेव करें।";
      list.appendChild(empty);
      return;
    }

    tasks.forEach(task => {
      const card = document.createElement("article");
      card.className = `task-card${task.status === "completed" ? " is-complete" : ""}`;
      const top = document.createElement("div");
      top.className = "task-card-top";
      const title = document.createElement("strong");
      title.textContent = task.title;
      const status = document.createElement("span");
      status.className = `task-status status-${task.status}`;
      status.textContent = ({pending:"Pending",in_progress:"In progress",completed:"Completed",paused:"Paused",failed:"Failed",cancelled:"Cancelled"})[task.status] || task.status;
      top.append(title, status);
      card.appendChild(top);

      if (task.description) {
        const description = document.createElement("p");
        description.className = "task-description";
        description.textContent = task.description;
        card.appendChild(description);
      }

      const controls = document.createElement("div");
      controls.className = "task-controls";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.textContent = task.status === "completed" ? "↶ Reopen" : "✓ Complete";
      toggle.addEventListener("click", async () => {
        toggle.disabled = true;
        try {
          await taskRequest("", { method: "PATCH", body: JSON.stringify({ id: task.id, status: task.status === "completed" ? "pending" : "completed" }) });
          await loadTasks();
        } catch (error) { showToast(error.message); toggle.disabled = false; }
      });
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "✎ Edit";
      edit.addEventListener("click", async () => {
        const nextTitle = prompt("Task का नया नाम:", task.title);
        if (nextTitle === null) return;
        const nextDescription = prompt("Description:", task.description || "");
        if (nextDescription === null) return;
        if (!nextTitle.trim()) return showToast("Task का नाम खाली नहीं हो सकता।");
        try {
          await taskRequest("", { method: "PATCH", body: JSON.stringify({ id: task.id, title: nextTitle.trim(), description: nextDescription }) });
          await loadTasks();
          showToast("Task अपडेट हो गया।");
        } catch (error) { showToast(error.message); }
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "task-delete";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        if (!confirm(`“${task.title}” हटाना चाहते हैं?`)) return;
        try {
          await taskRequest(`?id=${encodeURIComponent(task.id)}`, { method: "DELETE" });
          await loadTasks();
          showToast("Task delete हो गया।");
        } catch (error) { showToast(error.message); }
      });
      controls.append(toggle, edit, remove);
      card.appendChild(controls);
      list.appendChild(card);
    });
  }

  async function loadTasks() {
    setTasksStatus("Cloudflare D1 से Tasks लोड हो रहे हैं…");
    try {
      const data = await taskRequest();
      cachedTasks = Array.isArray(data.tasks) ? data.tasks : [];
      renderTasks(cachedTasks);
      setTasksStatus(`${cachedTasks.length} Task मिले · Cloud Database से synced`);
      return cachedTasks;
    } catch (error) {
      renderTasks([]);
      setTasksStatus(error.message, true);
      throw error;
    }
  }

  async function openTasks() {
    closeDrawer();
    const dialog = $("tasksDialog");
    if (dialog?.showModal && !dialog.open) dialog.showModal();
    try { await loadTasks(); } catch (_) {}
  }

  function taskTitleFromContent(content) {
    const first = String(content || "").split(/\n/).map(line => line.replace(/^\s*(#{1,6}|[-*•]|\d+[.)])\s*/, "").replace(/[*_`]/g, "").trim()).find(Boolean) || "AI Plan";
    return first.slice(0, 180) || "AI Plan";
  }

  async function saveAssistantResponseAsTask(content, button) {
    button.disabled = true;
    const original = button.textContent;
    button.textContent = "Saving…";
    try {
      const title = taskTitleFromContent(content);
      const data = await taskRequest("", { method: "POST", body: JSON.stringify({ action: "create", title, description: String(content || "").slice(0, 5000), priority: "medium" }) });
      button.textContent = "✓ Saved";
      showToast("आपका AI प्लान My Tasks में सेव हो गया।");
      if ($("tasksDialog")?.open) await loadTasks();
    } catch (error) {
      button.disabled = false;
      button.textContent = original;
      showToast(error.message);
    }
  }

  function addTaskManually() {
    const title = prompt("नया Task लिखें:");
    if (title === null) return;
    if (!title.trim()) return showToast("Task का नाम लिखें।");
    const description = prompt("विवरण (optional):", "") || "";
    taskRequest("", { method: "POST", body: JSON.stringify({ action: "create", title: title.trim(), description }) })
      .then(() => loadTasks())
      .then(() => showToast("Task सेव हो गया।"))
      .catch(error => showToast(error.message));
  }

  /* ============================================================
     EVENT LISTENERS
  ============================================================ */

  $("openTasksBtn")?.addEventListener("click", openTasks);
  $("closeTasksBtn")?.addEventListener("click", () => $("tasksDialog")?.close());
  $("refreshTasksBtn")?.addEventListener("click", () => loadTasks().catch(() => {}));
  $("addTaskBtn")?.addEventListener("click", addTaskManually);

  sendBtn.addEventListener("click", () => sendMessage());

  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  });

  $("newChatBtn")?.addEventListener("click", () => {
    if (isGenerating) stopGeneration();
    createNewChat();
    closeDrawer();
  });

  $("newChatDrawerBtn")?.addEventListener("click", () => {
    if (isGenerating) stopGeneration();
    createNewChat();
    closeDrawer();
  });

  $("openHistoryBtn")?.addEventListener("click", () => {
    closeDrawer();
    $("historyPanel")?.classList.add("open");
    renderHistory();
  });

  $("closeHistoryBtn")?.addEventListener("click", () => {
    $("historyPanel")?.classList.remove("open");
  });

  $("openIntelligenceBtn")?.addEventListener("click", () => {
    closeDrawer();

    const dialog = $("intelligenceDialog");

    if ($("coreProvider")) {
      $("coreProvider").textContent =
        settings.provider === "hybrid" ? "Hybrid AI" : settings.provider;
    }

    if ($("coreMemory")) {
      $("coreMemory").textContent =
        settings.personalMemory === false ? "Disabled" : "Enabled";
    }

    if ($("coreVoice")) {
      $("coreVoice").textContent =
        (window.SpeechRecognition || window.webkitSpeechRecognition)
          ? "Available"
          : "Unsupported";
    }

    if ($("coreChats")) {
      $("coreChats").textContent = String(chats.length);
    }

    if (dialog?.showModal) {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog?.classList.add("open");
    }
  });

  $("closeIntelligence")?.addEventListener("click", () => {
    $("intelligenceDialog")?.close();
  });

  $("menuBtn")?.addEventListener("click", openDrawer);
  $("closeDrawer")?.addEventListener("click", closeDrawer);
  $("drawerOverlay")?.addEventListener("click", closeDrawer);

  $("historyBtn")?.addEventListener("click", () => {
    $("historyPanel")?.classList.toggle("open");
    renderHistory();
  });

  $("historySearch")?.addEventListener("input", renderHistory);

  $("settingsBtn")?.addEventListener("click", openSettings);

  $("openSettingsBtn")?.addEventListener("click", () => {
    closeDrawer();
    openSettings();
  });

  $("saveSettingsBtn")?.addEventListener("click", saveSettingsFromUI);

  $("closeSettings")?.addEventListener("click", () => {
    $("settingsDialog")?.close();
  });

  $("closeMemoryBtn")?.addEventListener("click", () => {
    $("memoryDialog")?.close();
  });

  $("memoryBtn")?.addEventListener("click", openMemory);

  $("openMemoryBtn")?.addEventListener("click", () => {
    closeDrawer();
    openMemory();
  });

  $("saveMemoryBtn")?.addEventListener("click", saveMemoryFromUI);

  $("clearMemoryBtn")?.addEventListener("click", () => {
    if (!confirm("क्या Personal Memory साफ करनी है?")) return;

    saveMemory("");

    if ($("memoryText")) $("memoryText").value = "";

    showToast("Memory साफ हो गई।");
  });

  const fileInput = getFileInput();

  fileInput?.addEventListener("change", async event => {
    await handleFiles(event.target.files);
    event.target.value = "";
  });

  $("attachBtn")?.addEventListener("click", () => {
    fileInput?.click();
  });

  /* ============================================================
     STARTER PROMPTS
  ============================================================ */

  document.querySelectorAll(
    ".prompt-card, .suggestion-card, [data-prompt]"
  ).forEach(card => {
    card.addEventListener("click", () => {
      const prompt = card.dataset.prompt ||
        card.querySelector("h3, h4, p")?.textContent ||
        card.textContent;

      input.value = prompt.trim();
      input.focus();
    });
  });

  /* ============================================================
     PULL-UP NEW CHAT
  ============================================================ */

  let touchStartY = 0;
  let touchStartX = 0;

  document.addEventListener("touchstart", event => {
    const touch = event.changedTouches[0];
    touchStartY = touch.clientY;
    touchStartX = touch.clientX;
  }, { passive: true });

  document.addEventListener("touchend", event => {
    const touch = event.changedTouches[0];

    const deltaY = touchStartY - touch.clientY;
    const deltaX = Math.abs(touchStartX - touch.clientX);
    const target = event.target;

    if (target.closest(
      "input, textarea, button, dialog, .history-panel, .drawer"
    )) return;

    if (
      deltaY > 150 &&
      deltaX < 80 &&
      touchStartY > window.innerHeight * 0.65 &&
      !isGenerating
    ) {
      createNewChat();
    }
  }, { passive: true });

  /* ============================================================
     SERVICE WORKER
  ============================================================ */

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js")
        .catch(error => {
          console.warn("Service Worker registration failed:", error);
        });
    });
  }

  /* ============================================================
     KEYBOARD SHORTCUTS
  ============================================================ */

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeDrawer();

    const target = event.target;
    const isEditing = target instanceof HTMLElement && (
      target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
    );

    if (isEditing) return;

    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "k"
    ) {
      event.preventDefault();
      input.focus();
    }

    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "n"
    ) {
      event.preventDefault();
      if (!isGenerating) createNewChat();
    }
  });

  /* ============================================================
     INITIALIZATION
  ============================================================ */

  function initialize() {
    installDiagnosticsStyles();
    installDeveloperModeControl();
    updateNetworkIndicator();

    loadChats();
    renderChat();
    renderHistory();
    initVoiceInput();
    loadVoices();

    if (window.speechSynthesis) {
      speechSynthesis.onvoiceschanged = loadVoices;
    }

    console.info(`NEXUS AI Frontend ${VERSION} initialized.`);
    console.info("Client status:", getClientStatus());
  }

  initialize();

  /* ============================================================
     PUBLIC INTERFACE
  ============================================================ */

  window.Nexus = {
    version: VERSION,
    sendMessage,
    createNewChat,
    switchChat,
    deleteChat,
    renameChat,
    stopGeneration,
    openSettings,
    openMemory,
    saveMemory,
    speak,
    copyText,
    showToast,
    exportChat,
    exportAllChats,
    getClientStatus,
    showClientStatus,
    getDiagnostics: getClientStatus
  };

  window.Samantha = window.Nexus;

  window.addEventListener("beforeunload", clearTrackedURLs);

})();
