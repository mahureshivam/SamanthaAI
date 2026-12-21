
"use strict";

/* =========================================
   SAMANTHA AI ULTIMATE
   COMPLETE FRONTEND UPGRADE
   CHATGPT STYLE + ADVANCED MATHJAX FIX
========================================= */

const $ = id => document.getElementById(id);

const chat = $("chat");
const input = $("messageInput");
const sendBtn = $("sendBtn");
const welcome = $("welcome");

const KEYS = {
  chats: "sam_chats_v2",
  active: "sam_active_chat_v2",
  memory: "sam_personal_memory_v2",
  settings: "sam_settings_v2"
};

const DEFAULT_SETTINGS = {
  provider: localStorage.getItem("sam_provider") || "hybrid",
  accessCode: localStorage.getItem("sam_access") || "",
  memory: localStorage.getItem("sam_memory") !== "false",
  voiceResponse: false
};

const MAX_IMAGES = 10;
const MAX_IMAGE_DATA = 5200000;
const MAX_PDF_PAGES = 10;
const MAX_DOCUMENT_TEXT = 25000;

let chats = [];
let activeChatId = null;
let attachments = [];
let busy = false;
let recognition = null;

/* =========================================
   STORAGE
========================================= */

function loadJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error("Storage error:", error);
    alert("Storage full or unavailable.");
    return false;
  }
}

function createId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2, 9);
}

function getActiveChat() {
  return chats.find(item => item.id === activeChatId);
}

function updateStatus(message) {
  const status = $("status");
  if (status) status.textContent = message;
}

/* =========================================
   SETTINGS
========================================= */

let settings = {
  ...DEFAULT_SETTINGS,
  ...loadJSON(KEYS.settings, {})
};

function saveSettingsData() {
  saveJSON(KEYS.settings, settings);

  localStorage.setItem("sam_provider", settings.provider);
  localStorage.setItem("sam_access", settings.accessCode);
  localStorage.setItem("sam_memory", String(settings.memory));
}

function setToggle(id, value) {
  const element = $(id);
  if (!element) return;

  if (element.type === "checkbox") {
    element.checked = Boolean(value);
  } else {
    element.value = String(value);
  }
}

function getToggle(id, fallback = false) {
  const element = $(id);
  if (!element) return fallback;

  if (element.type === "checkbox") {
    return element.checked;
  }

  return element.value === "true";
}

/* =========================================
   CHAT STORAGE
========================================= */

function loadChats() {
  const stored = loadJSON(KEYS.chats, []);

  chats = Array.isArray(stored)
    ? stored.filter(item => item && item.id)
    : [];

  if (!chats.length) {
    const oldHistory = loadJSON("sam_history", []);

    if (Array.isArray(oldHistory) && oldHistory.length) {
      chats = [{
        id: createId(),
        title: "Previous Conversation",
        messages: oldHistory,
        updatedAt: Date.now()
      }];

      saveChats();
    }
  }

  chats.forEach(item => {
    if (!Array.isArray(item.messages)) item.messages = [];
    if (!item.title) item.title = "New Chat";
    if (!item.updatedAt) item.updatedAt = Date.now();
  });

  activeChatId = localStorage.getItem(KEYS.active);

  if (!chats.some(item => item.id === activeChatId)) {
    activeChatId = null;
  }
}

function saveChats() {
  return saveJSON(KEYS.chats, chats);
}

/* =========================================
   CHAT MANAGEMENT
========================================= */

function createNewChat() {
  window.speechSynthesis?.cancel();

  activeChatId = null;
  localStorage.removeItem(KEYS.active);

  if (chat) chat.innerHTML = "";
  if (welcome) welcome.style.display = "";

  clearAttachment();

  if (input) {
    input.value = "";
    input.style.height = "auto";
    input.focus();
  }

  closeDrawer();
  renderHistory();
}

function ensureChat() {
  let current = getActiveChat();

  if (!current) {
    current = {
      id: createId(),
      title: "New Chat",
      messages: [],
      updatedAt: Date.now()
    };

    chats.unshift(current);
    activeChatId = current.id;

    localStorage.setItem(KEYS.active, activeChatId);
  }

  return current;
}

function updateChatTitle(current, message) {
  if (current.messages.length <= 1) {
    current.title = String(message || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 42) || "New Chat";
  }
}

function addMessage(role, content, fileInfo = null) {
  const current = ensureChat();

  const message = {
    id: createId(),
    role,
    content: String(content || ""),
    time: Date.now()
  };

  if (fileInfo) message.attachment = fileInfo;

  current.messages.push(message);
  current.updatedAt = Date.now();

  if (role === "user") {
    updateChatTitle(current, content);
  }

  saveChats();
  renderMessage(message);
  renderHistory();

  return message;
}

/* =========================================
   SAFE HTML
========================================= */

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function safeLink(url) {
  try {
    const parsed = new URL(url);

    if (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:"
    ) {
      return parsed.href;
    }
  } catch {}

  return "";
}

/* =========================================
   ADVANCED MATHJAX RENDERING ENGINE
========================================= */

let mathJaxQueue = Promise.resolve();

async function waitForMathJax() {
  for (let i = 0; i < 100; i++) {
    if (
      window.MathJax &&
      typeof window.MathJax.typesetPromise === "function"
    ) {
      return true;
    }

    await new Promise(resolve => setTimeout(resolve, 50));
  }

  return false;
}

function typesetMath(element) {
  if (!element) return;

  mathJaxQueue = mathJaxQueue
    .then(async () => {
      const loaded = await waitForMathJax();

      if (!loaded) {
        console.warn("MathJax failed to load.");
        return;
      }

      if (window.MathJax.startup?.promise) {
        await window.MathJax.startup.promise;
      }

      if (typeof window.MathJax.typesetPromise === "function") {
        if (typeof window.MathJax.typesetClear === "function") {
          window.MathJax.typesetClear([element]);
        }

        await window.MathJax.typesetPromise([element]);
      }
    })
    .catch(error => {
      console.warn("MathJax rendering error:", error);
    });
}

/* =========================================
   INLINE MARKDOWN
========================================= */

function renderInlineMarkdown(source) {
  let text = escapeHTML(source);

  const codeItems = [];
  const mathItems = [];

  // Protect inline code
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const index = codeItems.length;
    codeItems.push("<code>" + code + "</code>");
    return "@@INLINE" + index + "@@";
  });

  // Protect LaTeX formulas
  const saveMath = math => {
    const index = mathItems.length;
    mathItems.push(math);
    return "@@MATH" + index + "@@";
  };

  // Display math and bracket formulas
  text = text.replace(
    /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/g,
    match => saveMath(match)
  );

  // Inline dollar formulas
  text = text.replace(
    /(^|[^$])\$([^$\n]+)\$(?!\$)/g,
    (match, prefix, formula) =>
      prefix + saveMath("$" + formula + "$")
  );

  // Safe links
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
    (_, label, url) => {
      const safe = safeLink(url);

      return safe
        ? `<a href="${escapeHTML(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : label;
    }
  );

  // Markdown formatting
  text = text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__(.+?)__/g, "<strong>$1</strong>");
  text = text.replace(/~~(.+?)~~/g, "<del>$1</del>");
  text = text.replace(/\*(.+?)\*/g, "<em>$1</em>");

  // Restore inline code
  text = text.replace(
    /@@INLINE(\d+)@@/g,
    (_, index) => codeItems[Number(index)] || ""
  );

  // Restore LaTeX
  text = text.replace(
    /@@MATH(\d+)@@/g,
    (_, index) => escapeHTML(mathItems[Number(index)] || "")
  );

  return text;
}

/* =========================================
   MARKDOWN BLOCK RENDERER
   MULTILINE MATH FIX
========================================= */

function renderMarkdown(source) {
  const lines = String(source || "")
    .replace(/\r\n/g, "\n")
    .split("\n");

  let html = "";
  let paragraph = [];
  let listType = null;
  let codeLines = [];
  let codeLanguage = "";
  let inCode = false;
  let inQuote = false;

  // Display math state
  let inMath = false;
  let mathLines = [];
  let mathClose = "";

  const flushParagraph = () => {
    if (!paragraph.length) return;

    html += "<p>" +
      renderInlineMarkdown(paragraph.join("\n")) +
      "</p>";

    paragraph = [];
  };

  const closeList = () => {
    if (listType) {
      html += `</${listType}>`;
      listType = null;
    }
  };

  const closeQuote = () => {
    if (inQuote) {
      html += "</blockquote>";
      inQuote = false;
    }
  };

  const closeBlocks = () => {
    flushParagraph();
    closeList();
    closeQuote();
  };

  // Detect closing delimiter inside an already-open block
  const isMathClosed = (line, delimiter) => {
    const trimmed = line.trim();

    if (delimiter === "$$") {
      return trimmed === "$$" || line.includes("$$");
    }

    return trimmed === "\\]" || line.includes("\\]");
  };

  // Detect opening and closing delimiter on the same line
  const hasInlineMathClose = (line, delimiter) => {
    const trimmed = line.trim();

    if (delimiter === "$$") {
      return trimmed.length > 2 &&
        trimmed.indexOf("$$", 2) !== -1;
    }

    return trimmed.length > 2 &&
      trimmed.indexOf("\\]", 2) !== -1;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Code block start/end
    if (!inMath && trimmed.startsWith("```")) {
      if (!inCode) {
        closeBlocks();
        inCode = true;
        codeLanguage = trimmed.slice(3).trim();
        codeLines = [];
      } else {
        const language = escapeHTML(codeLanguage);
        html += `<pre><code class="language-${language}">${escapeHTML(codeLines.join("\n"))}</code></pre>`;
        inCode = false;
        codeLanguage = "";
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    // Continue collecting multiline math
    if (inMath) {
      mathLines.push(line);

      if (isMathClosed(line, mathClose)) {
        html += '<div class="math-display">' +
          escapeHTML(mathLines.join("\n")) +
          "</div>";

        inMath = false;
        mathLines = [];
        mathClose = "";
      }

      continue;
    }

    // Detect display math
    if (
      trimmed === "$$" ||
      trimmed === "\\[" ||
      trimmed.startsWith("$$") ||
      trimmed.startsWith("\\[")
    ) {
      closeBlocks();

      mathClose = trimmed.startsWith("$$") ? "$$" : "\\]";
      mathLines = [line];

      if (hasInlineMathClose(trimmed, mathClose)) {
        html += '<div class="math-display">' +
          escapeHTML(line) +
          "</div>";

        mathLines = [];
        mathClose = "";
      } else {
        inMath = true;
      }

      continue;
    }

    if (!trimmed) {
      closeBlocks();
      continue;
    }

    // Headings
    const heading = line.match(/^(#{1,6})\s+(.+)$/);

    if (heading) {
      closeBlocks();
      const level = heading[1].length;

      html += `<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`;
      continue;
    }

    // Horizontal rule
    if (/^(\*\s*){3,}$|^(-\s*){3,}$|^_{3,}$/.test(trimmed)) {
      closeBlocks();
      html += "<hr>";
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      flushParagraph();
      closeList();

      if (!inQuote) {
        html += "<blockquote>";
        inQuote = true;
      }

      html += `<p>${renderInlineMarkdown(line.replace(/^\s*>\s?/, ""))}</p>`;
      continue;
    } else {
      closeQuote();
    }

    // Markdown table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1])
    ) {
      closeBlocks();

      const parseCells = row =>
        row.trim().replace(/^\|/, "").replace(/\|$/, "")
          .split("|").map(cell => cell.trim());

      const headers = parseCells(line);
      i++;

      html += '<div class="markdown-table-wrap"><table><thead><tr>';

      headers.forEach(cell => {
        html += `<th>${renderInlineMarkdown(cell)}</th>`;
      });

      html += "</tr></thead><tbody>";

      while (i + 1 < lines.length && lines[i + 1].includes("|")) {
        i++;
        const cells = parseCells(lines[i]);

        html += "<tr>";

        headers.forEach((_, index) => {
          html += `<td>${renderInlineMarkdown(cells[index] || "")}</td>`;
        });

        html += "</tr>";
      }

      html += "</tbody></table></div>";
      continue;
    }

    // Unordered list
    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);

    if (unordered) {
      flushParagraph();
      closeQuote();

      if (listType !== "ul") {
        closeList();
        html += "<ul>";
        listType = "ul";
      }

      html += `<li>${renderInlineMarkdown(unordered[1])}</li>`;
      continue;
    }

    // Ordered list
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);

    if (ordered) {
      flushParagraph();
      closeQuote();

      if (listType !== "ol") {
        closeList();
        html += "<ol>";
        listType = "ol";
      }

      html += `<li>${renderInlineMarkdown(ordered[1])}</li>`;
      continue;
    }

    closeList();
    paragraph.push(line);
  }

  closeBlocks();

  if (inCode) {
    html += `<pre><code>${escapeHTML(codeLines.join("\n"))}</code></pre>`;
  }

  // Recover unfinished math block
  if (inMath && mathLines.length) {
    html += '<div class="math-display">' +
      escapeHTML(mathLines.join("\n")) +
      "</div>";
  }

  return html;
}

/* =========================================
   MESSAGE DISPLAY
========================================= */

function renderMessage(message) {
  const wrapper = document.createElement("div");

  wrapper.className =
    "message " +
    (message.role === "user" ? "user" : "assistant");

  const content = document.createElement("div");
  content.className = "message-content";

  if (message.role === "assistant") {
    content.innerHTML = renderMarkdown(message.content);
  } else {
    content.textContent = message.content || "";
  }

  wrapper.appendChild(content);

  if (message.attachment) {
    const fileLabel = document.createElement("div");
    fileLabel.className = "message-attachment";

    const names = Array.isArray(message.attachment)
      ? message.attachment.map(item => item.name).join(", ")
      : message.attachment.name;

    fileLabel.textContent = "📎 " + names;
    wrapper.appendChild(fileLabel);
  }

  if (message.role === "assistant" && message.content) {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "message-action";
    copyButton.textContent = "📋 Copy";

    copyButton.addEventListener("click", async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(message.content);
        } else {
          const area = document.createElement("textarea");
          area.value = message.content;
          document.body.appendChild(area);
          area.select();
          document.execCommand("copy");
          area.remove();
        }

        copyButton.textContent = "✓ Copied";

        setTimeout(() => {
          copyButton.textContent = "📋 Copy";
        }, 1500);

      } catch {
        copyButton.textContent = "Copy unavailable";
      }
    });

    actions.appendChild(copyButton);
    wrapper.appendChild(actions);
  }

  if (chat) {
    chat.appendChild(wrapper);

    if (message.role === "assistant") {
      typesetMath(content);
    }

    chat.scrollTop = chat.scrollHeight;
  }
}

/* =========================================
   CHAT HISTORY OPEN / DELETE / RENAME
========================================= */

function openChat(id) {
  const selected = chats.find(item => item.id === id);
  if (!selected) return;

  window.speechSynthesis?.cancel();

  activeChatId = id;
  localStorage.setItem(KEYS.active, id);

  if (chat) chat.innerHTML = "";
  if (welcome) welcome.style.display = "none";

  selected.messages.forEach(renderMessage);
  closeDrawer();
}

function deleteChat(id) {
  if (busy) {
    alert("Please wait until the response finishes.");
    return;
  }

  chats = chats.filter(item => item.id !== id);
  saveChats();

  if (activeChatId === id) createNewChat();

  renderHistory();
}

function renameChat(id) {
  const item = chats.find(entry => entry.id === id);
  if (!item) return;

  const newTitle = prompt(
    "Enter a new conversation name:",
    item.title || "New Chat"
  );

  if (newTitle === null) return;

  const cleanTitle = newTitle.trim();

  if (!cleanTitle) {
    alert("Chat name cannot be empty.");
    return;
  }

  item.title = cleanTitle.slice(0, 60);
  item.updatedAt = Date.now();

  saveChats();
  renderHistory($("historySearch")?.value || "");
}

/* =========================================
   HISTORY UI
========================================= */

function renderHistory(filter = "") {
  const list = $("historyList");
  if (!list) return;

  list.innerHTML = "";

  const search = filter.toLowerCase().trim();

  const filtered = [...chats]
    .filter(item =>
      (item.title || "").toLowerCase().includes(search)
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);

  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.textContent = "No conversations found.";
    empty.style.color = "#929db5";
    empty.style.fontSize = "12px";
    list.appendChild(empty);
    return;
  }

  filtered.forEach(item => {
    const row = document.createElement("div");
    row.className = "history-row";

    const open = document.createElement("button");
    open.type = "button";
    open.className = "drawer-item history-open";
    open.textContent = "◷ " + (item.title || "New Chat");
    open.addEventListener("click", () => openChat(item.id));

    const rename = document.createElement("button");
    rename.type = "button";
    rename.className = "icon-button history-rename";
    rename.textContent = "✎";
    rename.title = "Rename";
    rename.addEventListener("click", () => renameChat(item.id));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon-button history-delete";
    remove.textContent = "×";
    remove.title = "Delete";

    remove.addEventListener("click", () => {
      if (confirm("Delete this conversation?")) {
        deleteChat(item.id);
      }
    });

    row.append(open, rename, remove);
    list.appendChild(row);
  });
}

/* =========================================
   DRAWER
========================================= */

function openDrawer() {
  $("sideDrawer")?.classList.add("open");
  $("drawerOverlay")?.classList.add("open");
  renderHistory();
}

function closeDrawer() {
  $("sideDrawer")?.classList.remove("open");
  $("drawerOverlay")?.classList.remove("open");
}

$("menuBtn")?.addEventListener("click", openDrawer);
$("closeDrawer")?.addEventListener("click", closeDrawer);
$("drawerOverlay")?.addEventListener("click", closeDrawer);
$("newChatBtn")?.addEventListener("click", createNewChat);

$("historyBtn")?.addEventListener("click", () => {
  const panel = $("historyPanel");
  if (!panel) return;

  panel.classList.toggle("open");
  panel.classList.toggle("active");

  renderHistory($("historySearch")?.value || "");

  panel.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
});

$("historySearch")?.addEventListener("input", event => {
  renderHistory(event.target.value);
});

/* =========================================
   SETTINGS DIALOG
========================================= */

function openSettings() {
  if ($("provider")) {
    $("provider").value = settings.provider;
  }

  if ($("accessCode")) {
    $("accessCode").value = settings.accessCode;
  }

  setToggle("memoryToggle", settings.memory);
  setToggle("voiceResponseToggle", settings.voiceResponse);

  closeDrawer();

  const dialog = $("settingsDialog");

  if (dialog?.showModal) {
    dialog.showModal();
  } else {
    dialog?.classList.add("open");
  }
}

$("settingsBtn")?.addEventListener("click", openSettings);

$("closeSettings")?.addEventListener("click", () => {
  const dialog = $("settingsDialog");

  if (dialog?.close) dialog.close();
  else dialog?.classList.remove("open");
});

$("saveSettings")?.addEventListener("click", () => {
  if ($("provider")) settings.provider = $("provider").value;

  if ($("accessCode")) {
    settings.accessCode = $("accessCode").value.trim();
  }

  settings.memory = getToggle("memoryToggle", settings.memory);

  settings.voiceResponse = getToggle(
    "voiceResponseToggle",
    settings.voiceResponse
  );

  saveSettingsData();

  const dialog = $("settingsDialog");

  if (dialog?.close) dialog.close();
  else dialog?.classList.remove("open");

  alert("Settings saved successfully.");
});

/* =========================================
   PERSONAL MEMORY
========================================= */

function getMemory() {
  return localStorage.getItem(KEYS.memory) || "";
}

function openMemory() {
  if ($("memoryText")) {
    $("memoryText").value = getMemory();
  }

  closeDrawer();

  const dialog = $("memoryDialog");

  if (dialog?.showModal) {
    dialog.showModal();
  } else {
    dialog?.classList.add("open");
  }
}

$("memoryBtn")?.addEventListener("click", openMemory);

$("closeMemory")?.addEventListener("click", () => {
  const dialog = $("memoryDialog");

  if (dialog?.close) dialog.close();
  else dialog?.classList.remove("open");
});

$("saveMemory")?.addEventListener("click", () => {
  try {
    localStorage.setItem(
      KEYS.memory,
      $("memoryText")?.value.trim() || ""
    );

    const dialog = $("memoryDialog");

    if (dialog?.close) dialog.close();
    else dialog?.classList.remove("open");

    alert("Personal memory saved.");
  } catch {
    alert("Could not save memory.");
  }
});

/* =========================================
   HINDI VOICE RESPONSE
========================================= */

function loadHindiVoice() {
  if (!("speechSynthesis" in window)) return null;

  const voices = window.speechSynthesis.getVoices();

  return voices.find(voice =>
    voice.lang &&
    voice.lang.toLowerCase().startsWith("hi")
  ) || null;
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = loadHindiVoice;
  loadHindiVoice();
}

function speakResponse(text) {
  if (!settings.voiceResponse) return;

  if (!("speechSynthesis" in window)) {
    alert("Voice output is not supported by this browser.");
    return;
  }

  const cleanText = String(text || "").slice(0, 5000);
  if (!cleanText.trim()) return;

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(cleanText);

  utterance.lang = "hi-IN";
  utterance.rate = 0.95;
  utterance.pitch = 1;
  utterance.volume = 1;

  const hindiVoice = loadHindiVoice();
  if (hindiVoice) utterance.voice = hindiVoice;

  utterance.onerror = event => {
    console.warn("Speech error:", event.error);
    updateStatus("Voice unavailable");
  };

  utterance.onstart = () => updateStatus("Samantha speaking...");
  utterance.onend = () => updateStatus("Hybrid AI Assistant");

  window.speechSynthesis.speak(utterance);
}

/* =========================================
   CAPABILITY CARDS
========================================= */

document.querySelectorAll(".capability-card").forEach(button => {
  button.addEventListener("click", () => {
    if (!input) return;

    input.value = button.dataset.prompt || "";

    if (welcome) welcome.style.display = "none";

    input.focus();
    input.dispatchEvent(new Event("input"));
  });
});

/* =========================================
   IMAGE COMPRESSION
========================================= */

async function compressImage(file) {
  let bitmap;

  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      "This image format cannot be opened. Please use JPG or PNG."
    );
  }

  try {
    const maxDimension = 1600;

    const scale = Math.min(
      1,
      maxDimension / Math.max(bitmap.width, bitmap.height)
    );

    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d", { alpha: false });

    if (!context) throw new Error("Image processor unavailable.");

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);

    let quality = 0.78;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);

    while (dataUrl.length > MAX_IMAGE_DATA && quality > 0.40) {
      quality -= 0.10;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }

    if (dataUrl.length > MAX_IMAGE_DATA) {
      throw new Error("Image is still too large after compression.");
    }

    return {
      name: file.name,
      type: "image",
      data: dataUrl
    };

  } finally {
    bitmap.close?.();
  }
}

/* =========================================
   PDF READER
========================================= */

async function readPDF(file) {
  if (!window.pdfjsLib) {
    throw new Error(
      "PDF reader unavailable. Refresh the app and try again."
    );
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const pdf = await pdfjsLib.getDocument({
    data: await file.arrayBuffer()
  }).promise;

  let extractedText = "";
  const pageCount = pdf.numPages;
  const pagesToRender = Math.min(pageCount, MAX_PDF_PAGES);

  let pageTextCount = 0;

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const pageData = await page.getTextContent();

    const pageText = pageData.items
      .map(item => item.str || "")
      .join(" ")
      .trim();

    if (pageText) {
      extractedText +=
        "\n\n--- PDF PAGE " + pageNumber + " ---\n" +
        pageText;

      pageTextCount += pageText.length;
    }
  }

  const scanned =
    pageTextCount < Math.max(50, pageCount * 30);

  const images = [];

  if (scanned) {
    updateStatus("Reading scanned PDF pages...");

    for (let pageNumber = 1; pageNumber <= pagesToRender; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const original = page.getViewport({ scale: 1 });

      const scale = Math.min(
        1.7,
        1400 / Math.max(original.width, original.height)
      );

      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);

      const context = canvas.getContext("2d");

      await page.render({
        canvasContext: context,
        viewport
      }).promise;

      let data = canvas.toDataURL("image/jpeg", 0.72);

      if (data.length > MAX_IMAGE_DATA) {
        data = canvas.toDataURL("image/jpeg", 0.48);
      }

      if (data.length > MAX_IMAGE_DATA) {
        throw new Error("PDF page " + pageNumber + " is too large.");
      }

      images.push({
        name: file.name + " - Page " + pageNumber,
        type: "image",
        data
      });

      canvas.width = 1;
      canvas.height = 1;
    }
  }

  if (pageCount > MAX_PDF_PAGES && scanned) {
    extractedText +=
      "\n\nOnly the first " + MAX_PDF_PAGES +
      " scanned pages were converted to images. " +
      "The PDF contains " + pageCount + " pages.";
  }

  return {
    text: extractedText,
    images,
    pageCount,
    scanned
  };
}

/* =========================================
   DOCUMENT READER
========================================= */

async function readDocument(file) {
  const name = file.name.toLowerCase();

  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    return readPDF(file);
  }

  if (
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    name.endsWith(".docx")
  ) {
    if (!window.mammoth) {
      throw new Error("DOCX reader unavailable. Refresh and retry.");
    }

    const result = await mammoth.extractRawText({
      arrayBuffer: await file.arrayBuffer()
    });

    return {
      text: result.value || "",
      images: [],
      scanned: false
    };
  }

  if (
    file.type.startsWith("text/") ||
    name.endsWith(".txt") ||
    name.endsWith(".csv")
  ) {
    return {
      text: await file.text(),
      images: [],
      scanned: false
    };
  }

  throw new Error("Unsupported file. Use JPG, PNG, PDF, DOCX or TXT.");
}

/* =========================================
   ATTACHMENT UI
========================================= */

function showAttachment() {
  const preview = $("attachmentPreview");
  if (!preview) return;

  preview.innerHTML = "";

  attachments.forEach((item, index) => {
    const tag = document.createElement("div");
    tag.className = "attachment-chip";

    const label = document.createElement("span");

    label.textContent =
      (item.type === "image" ? "🖼 " : "📎 ") +
      item.name;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";

    remove.addEventListener("click", () => {
      attachments.splice(index, 1);
      showAttachment();
    });

    tag.append(label, remove);
    preview.appendChild(tag);
  });
}

function clearAttachment() {
  attachments = [];

  if ($("attachmentPreview")) {
    $("attachmentPreview").innerHTML = "";
  }

  if ($("fileInput")) {
    $("fileInput").value = "";
  }
}

/* =========================================
   FILE PICKER
========================================= */

const fileInput = $("fileInput");

if (fileInput) {
  fileInput.multiple = true;
  fileInput.accept =
    "image/jpeg,image/png,image/webp,application/pdf,.pdf,.docx,.txt,.csv";
}

$("fileBtn")?.addEventListener("click", () => {
  if (busy) return;
  fileInput?.click();
});

fileInput?.addEventListener("change", async event => {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;

  try {
    const imageCount = attachments.filter(
      item => item.type === "image"
    ).length;

    if (files.length + attachments.length > 15) {
      throw new Error("Please select a maximum of 15 attachments.");
    }

    let currentImageCount = imageCount;

    for (const file of files) {
      if (file.size > 12 * 1024 * 1024) {
        throw new Error(file.name + " exceeds the 12 MB file limit.");
      }

      const name = file.name.toLowerCase();
      const isImage = file.type.startsWith("image/") ||
        /\.(jpg|jpeg|png|webp)$/i.test(name);

      if (isImage) {
        if (currentImageCount >= MAX_IMAGES) {
          throw new Error("Maximum 10 image pages are supported per request.");
        }

        updateStatus("Compressing image...");

        const image = await compressImage(file);
        attachments.push(image);
        currentImageCount++;

        showAttachment();
        continue;
      }

      updateStatus("Reading " + file.name + "...");

      const result = await readDocument(file);

      if (!result.text.trim() && !result.images.length) {
        throw new Error("No readable content found in " + file.name);
      }

      if (currentImageCount + result.images.length > MAX_IMAGES) {
        throw new Error(
          "Too many scanned PDF pages. Maximum 10 image pages per request."
        );
      }

      if (result.text.trim()) {
        attachments.push({
          name: file.name,
          type: "document",
          text: result.text.slice(0, MAX_DOCUMENT_TEXT)
        });
      }

      for (const image of result.images) {
        attachments.push(image);
        currentImageCount++;
      }

      showAttachment();
    }

    updateStatus("Hybrid AI Assistant");

  } catch (error) {
    console.error("Attachment error:", error);
    alert("File error: " + error.message);
    updateStatus("Hybrid AI Assistant");

  } finally {
    event.target.value = "";
  }
});

/* =========================================
   QUESTION PAPER PROMPT
========================================= */

function buildQuestionPrompt(userText, files) {
  const hasImages = files.some(item => item.type === "image");
  const hasDocuments = files.some(item => item.type === "document");

  if (!hasImages && !hasDocuments) return userText;

  let prompt = userText || "";

  prompt += `

ATTACHMENT ANALYSIS INSTRUCTIONS:

Carefully inspect all attached content.

If this is a question paper:
- Read questions in their original order.
- Preserve question numbers.
- Answer every readable question.
- Give complete step-by-step solutions where necessary.
- For MCQs, provide the correct option and explanation.
- For mathematics, show formulas and calculations.
- Use clear headings, lists and proper formatting.
- Do not skip readable questions.
- Mention unclear questions instead of guessing.
- If the response is too long, clearly mention the last completed question.

Answer naturally like an excellent teacher and helpful AI assistant.
`;

  if (hasImages) {
    prompt += "\nImages are attached. Carefully read their visible contents.\n";
  }

  if (hasDocuments) {
    prompt += "\nDocument text is included above. Analyze its contents carefully.\n";
  }

  return prompt;
}

/* =========================================
   SAFE ACCESS CODE
========================================= */

function getSafeAccessCode() {
  const code = String(settings.accessCode || "").trim();

  if (!/^[\x20-\x7E]*$/.test(code)) {
    throw new Error(
      "Access code must contain English letters, numbers and standard symbols only."
    );
  }

  if (!code) {
    throw new Error("Samantha access code is missing.");
  }

  return code;
}

/* =========================================
   AI CONNECTION
========================================= */

async function sendMessage() {
  if (busy || !input) return;

  const userText = input.value.trim();

  if (!userText && !attachments.length) return;

  if (!settings.accessCode) {
    alert("Please set your Samantha access code in Settings.");
    openSettings();
    return;
  }

  const currentFiles = attachments.map(item => ({ ...item }));

  const imageFiles = currentFiles.filter(
    item => item.type === "image"
  );

  const documentFiles = currentFiles.filter(
    item => item.type === "document"
  );

  let messageText = userText;

  if (documentFiles.length) {
    for (const document of documentFiles) {
      messageText +=
        "\n\nAttached document: " + document.name +
        "\n\nDocument content:\n" +
        document.text;
    }
  }

  messageText = buildQuestionPrompt(messageText, currentFiles);

  const fileInfo = currentFiles.map(item => ({
    name: item.name,
    type: item.type
  }));

  const displayText =
    userText ||
    "Please analyze the attached file(s): " +
    currentFiles.map(item => item.name).join(", ");

  input.value = "";
  input.style.height = "auto";

  if (welcome) welcome.style.display = "none";

  const current = ensureChat();

  addMessage(
    "user",
    displayText,
    fileInfo.length ? fileInfo : null
  );

  const conversation = current.messages
    .slice(-12)
    .map(message => ({
      role: message.role,
      content: message.content
    }));

  if (conversation.length) {
    conversation[conversation.length - 1].content =
      messageText.slice(0, 10000);
  }

  const memory = settings.memory ? getMemory() : "";

  busy = true;

  if (sendBtn) sendBtn.disabled = true;
  if (fileInput) fileInput.disabled = true;

  updateStatus(imageFiles.length ? "Analyzing images..." : "Thinking...");

  const typing = document.createElement("div");
  typing.className = "message assistant";

  const typingContent = document.createElement("div");
  typingContent.className = "message-content";
  typingContent.textContent = imageFiles.length
    ? "Samantha is reading your images..."
    : "Samantha is thinking...";

  typing.appendChild(typingContent);
  chat?.appendChild(typing);

  try {
    const accessCode = getSafeAccessCode();

    const payload = {
      messages: conversation,
      provider: settings.provider,
      memory
    };

    if (imageFiles.length) {
      payload.attachments = imageFiles.map(item => {
        const parts = item.data.split(",");

        if (parts.length !== 2) {
          throw new Error("Invalid image data.");
        }

        return {
          kind: "image",
          mimeType: "image/jpeg",
          data: parts[1]
        };
      });
    }

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Samantha-Access": accessCode
      },
      body: JSON.stringify(payload)
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("Server returned an invalid response.");
    }

    if (!response.ok) {
      throw new Error(
        data.error || "Server request failed (" + response.status + ")."
      );
    }

    if (!data.reply || typeof data.reply !== "string") {
      throw new Error("AI returned an empty response.");
    }

    typing.remove();

    addMessage("assistant", data.reply);
    speakResponse(data.reply);

  } catch (error) {
    typing.remove();

    console.error("Samantha API error:", error);

    addMessage(
      "assistant",
      "Connection error: " + error.message
    );

  } finally {
    clearAttachment();

    busy = false;

    if (sendBtn) sendBtn.disabled = false;
    if (fileInput) fileInput.disabled = false;

    updateStatus("Hybrid AI Assistant");

    input.focus();
  }
}

sendBtn?.addEventListener("click", sendMessage);

input?.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

input?.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
});

/* =========================================
   VOICE INPUT
========================================= */

$("voiceBtn")?.addEventListener("click", () => {
  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert("Voice input is not supported in this browser.");
    return;
  }

  if (recognition) {
    recognition.stop();
    return;
  }

  recognition = new SpeechRecognition();

  recognition.lang = "hi-IN";
  recognition.continuous = false;
  recognition.interimResults = true;

  let finalTranscript = "";

  recognition.onstart = () => updateStatus("Listening...");

  recognition.onresult = event => {
    let interim = "";

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;

      if (event.results[i].isFinal) {
        finalTranscript += transcript;
      } else {
        interim += transcript;
      }
    }

    const combined = [finalTranscript, interim]
      .filter(Boolean)
      .join(" ");

    if (combined) {
      input.value = combined;
      input.dispatchEvent(new Event("input"));
    }
  };

  recognition.onerror = event => {
    console.warn("Voice input error:", event.error);
    updateStatus("Voice input error");
  };

  recognition.onend = () => {
    recognition = null;
    updateStatus("Hybrid AI Assistant");
  };

  try {
    recognition.start();
  } catch (error) {
    recognition = null;
    alert("Could not start voice input: " + error.message);
  }
});

/* =========================================
   STOP SPEECH WHEN PAGE HIDDEN
========================================= */

document.addEventListener("visibilitychange", () => {
  if (document.hidden && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
});

/* =========================================
   SWIPE UP TO NEW CHAT
========================================= */

let touchStartY = 0;

document.addEventListener("touchstart", event => {
  if (event.touches.length !== 1) return;
  touchStartY = event.changedTouches[0].screenY;
}, { passive: true });

document.addEventListener("touchend", event => {
  if (event.changedTouches.length !== 1) return;

  const touchEndY = event.changedTouches[0].screenY;
  const distance = touchStartY - touchEndY;

  const nearBottom =
    window.innerHeight -
    event.changedTouches[0].clientY < 130;

  if (distance > 100 && nearBottom && !busy) {
    createNewChat();
  }
}, { passive: true });

/* =========================================
   INITIALIZE
========================================= */

loadChats();

if (activeChatId) {
  openChat(activeChatId);
} else if (welcome) {
  welcome.style.display = "";
}

renderHistory();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js")
      .catch(error => {
        console.warn("Service worker error:", error);
      });
  });
}

console.log(
  "Samantha AI Advanced Frontend with Advanced MathJax initialized."
);
