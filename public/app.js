
"use strict";

/* =========================================================
   NEXUS AI — PERSONAL INTELLIGENCE
   Frontend Engine | Hindi First | Hybrid AI
   Compatible with existing Samantha HTML structure
========================================================= */

(() => {
  /* -------------------- CONFIG -------------------- */

  const VERSION = "3.1.0";
  const API_URL = "/api/chat";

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
    requestTimeout: 60000
  };

  const KEYS = {
    chats: "sam_chats_v2",
    active: "sam_active_chat_v2",
    memory: "sam_personal_memory_v2",
    settings: "sam_settings_v2",
    legacyProvider: "sam_provider",
    legacyAccess: "sam_access",
    legacyMemory: "sam_memory",
    legacyHistory: "sam_history"
  };

  const DEFAULT_SETTINGS = {
    provider: "hybrid",
    accessCode: "",
    saveHistory: true,
    voiceResponse: false,
    personalMemory: true
  };

  const $ = id => document.getElementById(id);

  const chat = $("chat");
  const input = $("messageInput");
  const sendBtn = $("sendBtn");
  const welcome = $("welcome");

  if (!chat || !input || !sendBtn) {
    console.error("Samantha: Required chat elements are missing.");
    return;
  }

  /* -------------------- STATE -------------------- */

  let chats = [];
  let activeChatId = null;
  let settings = loadSettings();
  let memory = loadMemory();

  let pendingFiles = [];
  let isGenerating = false;
  let activeController = null;
  let speechRecognition = null;
  let speechVoices = [];
  let generationId = 0;

  let mathQueue = Promise.resolve();

  /* -------------------- STORAGE -------------------- */

  function safeRead(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      console.warn("Storage read error:", key, error);
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn("Storage write error:", error);
      showToast("Storage भर गया है। कुछ पुरानी chats हटाएँ।");
      return false;
    }
  }

  function loadSettings() {
    const saved = safeRead(KEYS.settings, {});

    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      accessCode:
        saved.accessCode ||
        localStorage.getItem(KEYS.legacyAccess) ||
        "",
      provider: ["hybrid", "gemini", "openai"].includes(saved.provider)
        ? saved.provider
        : "hybrid"
    };
  }

  function loadMemory() {
    const saved = localStorage.getItem(KEYS.memory);

    return saved ||
      localStorage.getItem(KEYS.legacyMemory) ||
      "";
  }

  function saveSettings() {
    settings.provider = ["hybrid", "gemini", "openai"].includes(
      settings.provider
    ) ? settings.provider : "hybrid";

    safeWrite(KEYS.settings, settings);

    try {
      localStorage.setItem(KEYS.legacyProvider, settings.provider);
      localStorage.setItem(KEYS.legacyAccess, settings.accessCode || "");
    } catch (error) {
      console.warn(error);
    }

    showToast("Settings सुरक्षित हो गईं।");
  }

  function saveMemory(value) {
    memory = String(value || "").slice(0, 6000);

    try {
      localStorage.setItem(KEYS.memory, memory);
      localStorage.setItem(KEYS.legacyMemory, memory);
    } catch (error) {
      showToast("Memory save नहीं हो पाई।");
    }
  }

  function loadChats() {
    const stored = safeRead(KEYS.chats, []);

    chats = Array.isArray(stored)
      ? stored.filter(item =>
          item &&
          typeof item.id === "string" &&
          Array.isArray(item.messages)
        )
      : [];

    chats = chats.slice(0, LIMITS.historyChats);

    activeChatId = localStorage.getItem(KEYS.active);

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
      const messages = item.messages.slice(-LIMITS.historyMessages);

      item.messages = messages.map(message => ({
        role: message.role,
        content: String(message.content || "").slice(0, LIMITS.message),
        displayText: message.displayText
          ? String(message.displayText).slice(0, LIMITS.message)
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
    } catch (error) {
      console.warn(error);
    }
  }

  /* -------------------- CHAT MANAGEMENT -------------------- */

  function makeId() {
    return Date.now().toString(36) +
      Math.random().toString(36).slice(2, 9);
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
    saveChats();

    if (render) {
      renderChat();
      renderHistory();
      input.focus();
    }

    return item;
  }

  function getActiveChat() {
    return chats.find(item => item.id === activeChatId);
  }

  function switchChat(id) {
    if (!chats.some(item => item.id === id)) return;

    activeChatId = id;
    pendingFiles = [];

    saveChats();
    renderChat();
    renderHistory();
    closeDrawer();
  }

  function deleteChat(id) {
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
    const item = chats.find(chatItem => chatItem.id === id);
    if (!item) return;

    item.title = String(title || "").trim().slice(0, 70) ||
      "नई बातचीत";

    saveChats();
    renderHistory();
  }

  function updateChatTitle(item) {
    if (!item || item.messages.length !== 1) return;

    const first = item.messages[0];

    if (first.role === "user") {
      item.title = String(first.displayText || first.content)
        .replace(/\s+/g, " ")
        .slice(0, 45) || "नई बातचीत";
    }
  }

  /* -------------------- SAFE MARKDOWN -------------------- */

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function safeURL(url) {
    try {
      const parsed = new URL(url);

      if (["https:", "http:", "mailto:"].includes(parsed.protocol)) {
        return escapeHTML(parsed.href);
      }
    } catch (error) {
      return "";
    }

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

    value = value.replace(
      /@@INLINECODE(\d+)@@/g,
      (_, index) => codeBlocks[Number(index)] || ""
    );

    return value;
  }

  function renderMarkdown(source) {
    let text = String(source || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n");

    const blocks = [];

    text = text.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
      const index = blocks.push(
        `<pre class="code-block"><code class="language-${escapeHTML(lang || "text")}">${escapeHTML(code)}</code></pre>`
      ) - 1;

      return `@@BLOCK${index}@@`;
    });

    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
      const index = blocks.push(
        `<div class="math-display">\\[${escapeHTML(math)}\\]</div>`
      ) - 1;

      return `@@BLOCK${index}@@`;
    });

    text = text.replace(
      /(^|\n)(\|.+\|\n\|[\s|:-]+\|(?:\n\|.*\|)*)/g,
      (_, prefix, table) => {
        const rows = table.trim().split("\n");
        const cells = rows.map(row =>
          row.split("|").slice(1, -1).map(cell => cell.trim())
        );

        if (cells.length < 2) return prefix + table;

        const headers = cells[0];
        const body = cells.slice(2);

        const html = `
          <div class="table-scroll">
            <table class="markdown-table">
              <thead><tr>${headers.map(cell =>
                `<th>${renderInline(cell)}</th>`
              ).join("")}</tr></thead>
              <tbody>${body.map(row =>
                `<tr>${row.map(cell =>
                  `<td>${renderInline(cell)}</td>`
                ).join("")}</tr>`
              ).join("")}</tbody>
            </table>
          </div>`;

        const index = blocks.push(html) - 1;
        return prefix + `@@BLOCK${index}@@`;
      }
    );

    const lines = text.split("\n");
    const output = [];

    let inList = false;
    let listType = "";
    let inQuote = false;

    function closeList() {
      if (inList) {
        output.push(listType === "ol" ? "</ol>" : "</ul>");
        inList = false;
      }
    }

    function closeQuote() {
      if (inQuote) {
        output.push("</blockquote>");
        inQuote = false;
      }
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

        output.push(`<p>${renderInline(trimmed.replace(/^>\s?/, ""))}</p>`);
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

    let html = output.join("\n");

    html = html.replace(
      /@@BLOCK(\d+)@@/g,
      (_, index) => blocks[Number(index)] || ""
    );

    return html;
  }

  /* -------------------- MESSAGE RENDERING -------------------- */

  function renderChat() {
    const item = getActiveChat();
    if (!item) return;

    chat.innerHTML = "";

    if (welcome) {
      welcome.hidden = item.messages.length > 0;
      welcome.style.display = item.messages.length > 0 ? "none" : "";
    }

    item.messages.forEach(message => {
      addMessageElement(message.role, message.displayText || message.content, false);
    });

    scrollToBottom();
    typesetMath(chat);
  }

  function addMessageElement(role, content, shouldScroll = true, imageFiles = []) {
    const wrapper = document.createElement("div");
    wrapper.className = `message ${role === "user" ? "user-message" : "assistant-message"}`;

    const bubble = document.createElement("div");
    bubble.className = "message-content";

    if (role === "user") {
      if (content) {
        const textNode = document.createElement("div");
        textNode.className = "user-message-text";
        textNode.textContent = String(content || "");
        bubble.appendChild(textNode);
      }
      if (imageFiles.length) {
        const gallery = document.createElement("div");
        gallery.className = "sent-image-gallery";
        imageFiles.forEach(file => {
          try {
            const image = document.createElement("img");
            image.src = URL.createObjectURL(file);
            image.alt = file.name || "Attached image";
            image.loading = "lazy";
            image.addEventListener("click", () => {
              const viewer = document.createElement("div");
              viewer.className = "image-lightbox";
              const close = document.createElement("button");
              close.type = "button";
              close.setAttribute("aria-label", "Close image");
              close.textContent = "×";
              const large = document.createElement("img");
              large.alt = image.alt;
              large.src = image.src;
              viewer.append(close, large);
              viewer.addEventListener("click", () => viewer.remove());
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
      actions.className = "message-actions";

      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "message-copy";
      copy.textContent = "कॉपी करें";

      copy.addEventListener("click", () => {
        copyText(content);
      });

      actions.appendChild(copy);
      wrapper.appendChild(actions);
    }

    chat.appendChild(wrapper);

    if (shouldScroll) scrollToBottom();

    if (role !== "user") typesetMath(wrapper);

    return wrapper;
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      chat.scrollTop = chat.scrollHeight;
    });
  }

  function typesetMath(element) {
    if (!window.MathJax || !window.MathJax.typesetPromise) return;

    mathQueue = mathQueue
      .then(() => window.MathJax.typesetPromise([element]))
      .catch(error => console.warn("MathJax error:", error));

    return mathQueue;
  }

  /* -------------------- TOAST -------------------- */

  let toastTimer;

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

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(String(text || ""));
      showToast("कॉपी हो गया।");
    } catch (error) {
      const area = document.createElement("textarea");
      area.value = String(text || "");
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
      showToast("कॉपी हो गया।");
    }
  }

  /* -------------------- ATTACHMENTS -------------------- */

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

      const composer = input.closest(".composer") ||
        input.parentElement;

      composer?.insertBefore(area, input);
    }

    area.innerHTML = "";

    pendingFiles.forEach((file, index) => {
      const item = document.createElement("div");
      item.className = "attachment-item";

      if (file.type === "image" && file.file) {
        const thumb = document.createElement("img");
        thumb.className = "attachment-thumb";
        thumb.alt = file.name;
        thumb.src = URL.createObjectURL(file.file);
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

  async function compressImage(file) {
    let source = file;

    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        const maxDimension = 1800;

        const scale = Math.min(
          1,
          maxDimension / Math.max(bitmap.width, bitmap.height)
        );

        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);

        const context = canvas.getContext("2d");
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

        bitmap.close();

        source = await new Promise(resolve => {
          canvas.toBlob(resolve, "image/jpeg", 0.82);
        });

        if (!source) throw new Error("Image compression failed.");
      } catch (error) {
        console.warn("Image compression:", error);
        source = file;
      }
    }

    if (source.size > LIMITS.imageSize) {
      throw new Error(`${file.name}: Image 5.2 MB से बड़ी है।`);
    }

    const data = await readAsDataURL(source);
    const base64 = data.split(",")[1];

    if (!base64) throw new Error("Image पढ़ी नहीं जा सकी।");

    return {
      kind: "image",
      name: file.name,
      mimeType: "image/jpeg",
      data: base64,
      size: source.size
    };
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

  async function extractPDF(file) {
    if (!window.pdfjsLib) {
      throw new Error("PDF reader उपलब्ध नहीं है।");
    }

    const buffer = await file.arrayBuffer();

    const pdf = await window.pdfjsLib.getDocument({
      data: new Uint8Array(buffer)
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

      const pageText = content.items
        .map(item => item.str || "")
        .join(" ");

      result += `\n\n[Page ${pageNumber}]\n${pageText}`;

      if (result.length > LIMITS.pdfText) {
        result = result.slice(0, LIMITS.pdfText);
        truncated = true;
        break;
      }
    }

    if (!result.trim()) {
      result = "[PDF में extract किया जा सकने वाला text नहीं मिला। यह scanned PDF हो सकती है.]";
    }

    if (truncated) {
      result += "\n\n[सूचना: PDF का कुछ हिस्सा सीमा के कारण नहीं पढ़ा गया.]";
    }

    return result;
  }

  async function extractDocument(file) {
    const extension = file.name.split(".").pop().toLowerCase();

    if (extension === "pdf") {
      return extractPDF(file);
    }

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

    throw new Error(`${file.name}: यह file format समर्थित नहीं है।`);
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

  async function prepareAttachments() {
    const result = [];
    const documents = [];
    let totalImageBytes = 0;

    for (const item of pendingFiles) {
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

      result.push(image);
    }

    return {
      images: result,
      documentText: documents.join("\n").slice(0, LIMITS.totalContext)
    };
  }

  /* -------------------- STOP GENERATION -------------------- */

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

    button.addEventListener("click", stopGeneration);

    return button;
  }

  const stopBtn = createStopButton();

  function setGenerating(value) {
    isGenerating = value;

    sendBtn.disabled = value;
    input.disabled = value;

    stopBtn.style.display = value ? "inline-block" : "none";

    if (!value) {
      input.disabled = false;
      sendBtn.disabled = false;
      input.focus();
    }
  }

  function stopGeneration() {
    if (!activeController) return;

    generationId++;
    activeController.abort();
    activeController = null;

    setGenerating(false);
    showToast("Generation रोक दी गई।");
  }

  /* -------------------- API ENGINE -------------------- */

  function buildConversation(item) {
    return item.messages
      .slice(-LIMITS.apiMessages)
      .map(message => ({
        role: message.role,
        content: String(message.content || "")
          .slice(0, LIMITS.message)
      }));
  }

  async function callAPI(messages, attachments, requestNumber) {
    const controller = new AbortController();
    activeController = controller;

    const timeout = setTimeout(() => {
      controller.abort();
    }, LIMITS.requestTimeout);

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Samantha-Access": settings.accessCode || ""
        },
        body: JSON.stringify({
          provider: settings.provider,
          messages,
          memory: settings.personalMemory === false ? "" : (memory || ""),
          attachments
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        let message = `Server error (${response.status})`;

        try {
          const data = await response.json();
          if (data && typeof data.error === "string") {
            message = data.error.slice(0, 300);
          }
        } catch (_) {}

        throw new Error(message);
      }

      const data = await response.json();

      if (requestNumber !== generationId) {
        throw new DOMException("Request cancelled", "AbortError");
      }

      if (!data || typeof data.reply !== "string") {
        throw new Error("AI से सही response नहीं मिला।");
      }

      return data;
    } finally {
      clearTimeout(timeout);

      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  /* -------------------- SEND MESSAGE -------------------- */

  async function sendMessage(customText) {
    if (isGenerating) return;

    const messageText = String(
      customText !== undefined ? customText : input.value
    ).trim();

    if (!messageText && !pendingFiles.length) return;

    if (messageText.length > LIMITS.message) {
      showToast("Message बहुत लंबा है। अधिकतम 10,000 characters।");
      return;
    }

    const item = getActiveChat() || createNewChat(false);

    const userDisplay = messageText ||
      pendingFiles.map(file => file.name).join(", ");

    const userMessage = {
      role: "user",
      content: messageText,
      displayText: userDisplay,
      time: Date.now()
    };

    item.messages.push(userMessage);
    updateChatTitle(item);

    const sentImageFiles = pendingFiles
      .filter(file => file.type === "image")
      .map(file => file.file);
    addMessageElement("user", messageText, true, sentImageFiles);

    if (welcome) welcome.style.display = "none";

    input.value = "";
    input.style.height = "";

    const filesToProcess = [...pendingFiles];
    pendingFiles = [];
    showAttachments();

    saveChats();
    renderHistory();

    setGenerating(true);

    const requestNumber = ++generationId;

    const placeholder = document.createElement("div");
    placeholder.className = "message assistant-message";
    placeholder.innerHTML = `
      <div class="message-content">
        <span class="sam-thinking">Nexus सोच रहा है...</span>
      </div>
    `;

    chat.appendChild(placeholder);
    scrollToBottom();

    try {
      pendingFiles = filesToProcess;

      const prepared = await prepareAttachments();

      pendingFiles = [];

      let conversation = buildConversation(item);

      if (prepared.documentText) {
        const last = conversation[conversation.length - 1];

        if (last && last.role === "user") {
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

      const reply = data.reply.trim();

      placeholder.remove();

      item.messages.push({
        role: "assistant",
        content: reply,
        time: Date.now()
      });

      item.updatedAt = Date.now();

      addMessageElement("assistant", reply);

      saveChats();
      renderHistory();

      if (settings.voiceResponse) {
        speak(reply);
      }

    } catch (error) {
      placeholder.remove();

      if (error.name === "AbortError") {
        if (requestNumber === generationId) {
          addMessageElement(
            "assistant",
            "माफ़ कीजिए, अनुरोध रोक दिया गया या समय सीमा समाप्त हो गई। कृपया फिर कोशिश करें।"
          );
        }
      } else {
        console.error("Samantha API:", error);

        addMessageElement(
          "assistant",
          `माफ़ कीजिए, अभी जवाब प्राप्त नहीं हो पाया।\n\n**समस्या:** ${error.message || "Connection error"}`
        );
      }

    } finally {
      if (requestNumber === generationId) {
        setGenerating(false);
      }
    }
  }

  /* -------------------- HISTORY UI -------------------- */

  function renderHistory() {
    const list = $("historyList");
    const panel = $("historyPanelContent");

    const target = list || panel;

    if (!target) return;

    target.innerHTML = "";

    const searchValue = ($("historySearch")?.value || "")
      .toLowerCase();

    chats.forEach(item => {
      if (!item.title.toLowerCase().includes(searchValue)) return;

      const row = document.createElement("div");
      row.className = "history-item";

      if (item.id === activeChatId) {
        row.classList.add("active");
      }

      const title = document.createElement("button");
      title.type = "button";
      title.className = "history-title";
      title.textContent = item.title;

      title.addEventListener("click", () => switchChat(item.id));

      const rename = document.createElement("button");
      rename.type = "button";
      rename.textContent = "✎";
      rename.title = "Rename chat";

      rename.addEventListener("click", () => {
        const value = prompt("Chat का नया नाम:", item.title);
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
  }

  /* -------------------- DRAWER -------------------- */

  function openDrawer() {
    $("drawer")?.classList.add("open");
    $("drawerOverlay")?.classList.add("show");
  }

  function closeDrawer() {
    $("drawer")?.classList.remove("open");
    $("drawerOverlay")?.classList.remove("show");
  }

  /* -------------------- SETTINGS -------------------- */

  function openSettings() {
    const dialog = $("settingsDialog");

    if ($("provider")) $("provider").value = settings.provider;
    if ($("accessCode")) $("accessCode").value = settings.accessCode;

    if ($("memoryToggle")) {
      $("memoryToggle").checked = settings.personalMemory !== false;
    }

    if ($("voiceResponseToggle")) {
      $("voiceResponseToggle").checked = settings.voiceResponse;
    }

    if (dialog?.showModal) dialog.showModal();
    else dialog?.classList.add("open");
  }

  function saveSettingsFromUI() {
    const provider = $("provider")?.value;

    if (provider && ["hybrid", "gemini", "openai"].includes(provider)) {
      settings.provider = provider;
    }

    if ($("accessCode")) {
      settings.accessCode = $("accessCode").value.trim();
    }

    if ($("memoryToggle")) {
      settings.personalMemory = $("memoryToggle").checked;
    }

    if ($("voiceResponseToggle")) {
      settings.voiceResponse = $("voiceResponseToggle").checked;
    }

    saveSettings();

    if (!settings.saveHistory) {
      try {
        localStorage.removeItem(KEYS.chats);
      } catch (_) {}
    } else {
      saveChats();
    }

    $("settingsDialog")?.close();
  }

  /* -------------------- PERSONAL MEMORY -------------------- */

  function openMemory() {
    const dialog = $("memoryDialog");

    const field = $("memoryText");

    if (field) field.value = memory;

    if (dialog?.showModal) dialog.showModal();
    else dialog?.classList.add("open");
  }

  function saveMemoryFromUI() {
    const field = $("memoryText");

    if (!field) return;

    saveMemory(field.value);

    $("memoryDialog")?.close();
    showToast("Personal Memory सुरक्षित हो गई।");
  }

  /* -------------------- VOICE INPUT -------------------- */

  function initVoiceInput() {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    const voiceBtn = $("voiceBtn") ||
      $("micBtn");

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

      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }

      input.value = transcript;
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
        speechRecognition.stop();
        voiceBtn.classList.remove("recording");
      }
    });
  }

  /* -------------------- VOICE RESPONSE -------------------- */

  function loadVoices() {
    if (!window.speechSynthesis) return;

    speechVoices = speechSynthesis.getVoices();
  }

  function speak(text) {
    if (!window.speechSynthesis) return;

    speechSynthesis.cancel();

    const cleanText = String(text || "")
      .replace(/```[\s\S]*?```/g, " code ")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/[*#`$]/g, "")
      .slice(0, 4000);

    const utterance = new SpeechSynthesisUtterance(cleanText);

    utterance.lang = "hi-IN";
    utterance.rate = 0.95;
    utterance.pitch = 1.05;

    const hindiVoice = speechVoices.find(voice =>
      voice.lang.toLowerCase().startsWith("hi")
    );

    if (hindiVoice) utterance.voice = hindiVoice;

    speechSynthesis.speak(utterance);
  }

  /* -------------------- INPUT EVENTS -------------------- */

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
    if ($("coreProvider")) $("coreProvider").textContent = settings.provider === "hybrid" ? "Hybrid AI" : settings.provider;
    if ($("coreMemory")) $("coreMemory").textContent = settings.personalMemory === false ? "Disabled" : "Enabled";
    if ($("coreVoice")) $("coreVoice").textContent = (window.SpeechRecognition || window.webkitSpeechRecognition) ? "Available" : "Unsupported";
    if ($("coreChats")) $("coreChats").textContent = String(chats.length);
    if (dialog?.showModal) dialog.showModal();
  });
  $("closeIntelligence")?.addEventListener("click", () => $("intelligenceDialog")?.close());

  $("menuBtn")?.addEventListener("click", openDrawer);
  $("closeDrawer")?.addEventListener("click", closeDrawer);
  $("drawerOverlay")?.addEventListener("click", closeDrawer);

  $("historyBtn")?.addEventListener("click", () => {
    const panel = $("historyPanel");
    panel?.classList.toggle("open");
    renderHistory();
  });

  $("historySearch")?.addEventListener("input", renderHistory);

  $("settingsBtn")?.addEventListener("click", openSettings);
  $("openSettingsBtn")?.addEventListener("click", openSettings);

  $("saveSettingsBtn")?.addEventListener("click", saveSettingsFromUI);
  $("closeSettings")?.addEventListener("click", () => $("settingsDialog")?.close());
  $("closeMemoryBtn")?.addEventListener("click", () => $("memoryDialog")?.close());

  $("memoryBtn")?.addEventListener("click", openMemory);
  $("openMemoryBtn")?.addEventListener("click", openMemory);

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

  /* -------------------- STARTER PROMPTS -------------------- */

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

  /* -------------------- PULL-UP NEW CHAT -------------------- */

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

    if (target.closest("input, textarea, button, dialog, .historyPanel, .drawer")) {
      return;
    }

    if (
      deltaY > 150 &&
      deltaX < 80 &&
      touchStartY > window.innerHeight * 0.65 &&
      !isGenerating
    ) {
      createNewChat();
    }
  }, { passive: true });

  /* -------------------- SERVICE WORKER -------------------- */

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js")
        .catch(error => {
          console.warn("Service Worker registration failed:", error);
        });
    });
  }

  /* -------------------- KEYBOARD SHORTCUTS -------------------- */

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeDrawer();
    }

    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "k"
    ) {
      event.preventDefault();
      input.focus();
    }
  });

  /* -------------------- INITIALIZATION -------------------- */

  function initialize() {
    loadChats();
    renderChat();
    renderHistory();
    initVoiceInput();
    loadVoices();

    if (window.speechSynthesis) {
      speechSynthesis.onvoiceschanged = loadVoices;
    }

    console.info(
      `NEXUS AI Frontend ${VERSION} initialized successfully.`
    );
  }

  initialize();

  /* -------------------- PUBLIC INTERFACE -------------------- */

  window.Samantha = {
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
    showToast
  };

})();
