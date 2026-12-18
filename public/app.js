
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

let chats = [];
let activeChatId = null;
let attachment = null;
let busy = false;
let recognition = null;

const makeId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

const settings = {
  provider: "gemini",
  accessCode: "",
  saveHistory: true,
  voiceResponse: false
};

// SETTINGS
function loadSettings() {
  try {
    Object.assign(
      settings,
      JSON.parse(localStorage.getItem(KEYS.settings) || "{}")
    );
  } catch {}
}

function saveSettings() {
  try {
    localStorage.setItem(KEYS.settings, JSON.stringify(settings));
    localStorage.setItem("sam_provider", settings.provider);
    localStorage.setItem("sam_access", settings.accessCode);
    localStorage.setItem("sam_memory", settings.saveHistory ? "on" : "off");
  } catch {
    alert("Settings could not be saved.");
  }
}

// PERSONAL MEMORY
function getMemory() {
  return localStorage.getItem(KEYS.memory) || "";
}

function saveMemory(value) {
  try {
    localStorage.setItem(KEYS.memory, value.trim());
    return true;
  } catch {
    return false;
  }
}

function loadMemoryEditor() {
  const field = $("personalMemory") || $("memoryText");
  if (field) field.value = getMemory();
}

function saveMemoryEditor() {
  const field = $("personalMemory") || $("memoryText");
  if (!field) return;

  if (!saveMemory(field.value)) {
    alert("Memory could not be saved.");
    return;
  }

  alert("Personal Memory saved.");
}

function clearMemory() {
  if (!confirm("Clear all Personal Memory?")) return;

  localStorage.removeItem(KEYS.memory);
  loadMemoryEditor();
  alert("Personal Memory cleared.");
}

function rememberCommand(message) {
  const value = message.replace(/^\/remember\s*/i, "").trim();
  if (!value) return false;

  const existing = getMemory();
  const updated = [existing, value].filter(Boolean).join("\n");

  if (!saveMemory(updated)) {
    addMessage("assistant", "I could not save that memory.");
    return true;
  }

  addMessage("assistant", "I've saved this in your Personal Memory.");
  return true;
}

// CHAT HISTORY
function saveChats() {
  if (!settings.saveHistory) return;

  try {
    localStorage.setItem(KEYS.chats, JSON.stringify(chats));
    localStorage.setItem(KEYS.active, activeChatId || "");
  } catch {
    alert("Storage is full. Please delete old conversations.");
  }
}

function closeDialog(id) {
  const el = $(id);
  if (el?.open) el.close();
}

function newChat() {
  const item = {
    id: makeId(),
    title: "New Chat",
    updatedAt: Date.now(),
    messages: []
  };

  chats.unshift(item);
  activeChatId = item.id;

  saveChats();
  renderChat();
  renderHistory();
  closeDialog("historyDialog");

  if (input) input.value = "";
  clearAttachment();
}

function migrateHistory() {
  try {
    const old = JSON.parse(localStorage.getItem("sam_history") || "[]");

    if (!Array.isArray(old) || !old.length) return;

    const messages = old
      .filter(m =>
        m &&
        ["user", "assistant"].includes(m.role) &&
        typeof m.content === "string"
      )
      .slice(-100);

    if (messages.length) {
      chats.push({
        id: makeId(),
        title: "Previous Conversation",
        updatedAt: Date.now(),
        messages
      });
    }

    localStorage.removeItem("sam_history");
  } catch (error) {
    console.warn("History migration failed", error);
  }
}

function loadChats() {
  if (!settings.saveHistory) {
    chats = [];
    newChat();
    return;
  }

  try {
    const saved = JSON.parse(localStorage.getItem(KEYS.chats) || "null");

    if (Array.isArray(saved)) {
      chats = saved.filter(c =>
        c &&
        typeof c.id === "string" &&
        Array.isArray(c.messages)
      );
    }

    if (!chats.length) migrateHistory();

    const oldActive = localStorage.getItem(KEYS.active);

    activeChatId = chats.some(c => c.id === oldActive)
      ? oldActive
      : chats[0]?.id || null;

    if (!activeChatId) {
      newChat();
      return;
    }

    renderChat();
    saveChats();
  } catch (error) {
    console.warn("History loading failed", error);
    chats = [];
    newChat();
  }
}

function activeChat() {
  return chats.find(c => c.id === activeChatId);
}

function renderChat() {
  if (!chat) return;

  chat.replaceChildren();

  const current = activeChat();
  const messages = current?.messages || [];

  if (welcome) welcome.hidden = messages.length > 0;

  messages.forEach(m => addMessage(m.role, m.content, false));
}

function addMessage(role, content, scroll = true) {
  if (!chat) return null;

  if (welcome) welcome.hidden = true;

  const article = document.createElement("article");
  article.className = `message ${role}`;

  const label = document.createElement("strong");
  label.textContent = role === "user" ? "You" : "Samantha";

  const body = document.createElement("div");
  body.className = "message-content";
  body.textContent = content;

  article.append(label, body);
  chat.appendChild(article);

  if (scroll) {
    article.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  return article;
}

function saveMessage(role, content) {
  const current = activeChat();
  if (!current) return;

  current.messages.push({
    role,
    content,
    time: Date.now()
  });

  current.updatedAt = Date.now();

  if (role === "user" && current.title === "New Chat") {
    current.title = content.slice(0, 45) || "New Chat";
  }

  chats.sort((a, b) => b.updatedAt - a.updatedAt);
  saveChats();
}

function openChat(id) {
  if (!chats.some(c => c.id === id)) return;

  activeChatId = id;
  saveChats();
  renderChat();
  closeDialog("historyDialog");
}

function deleteChat(id) {
  if (!confirm("Delete this conversation?")) return;

  chats = chats.filter(c => c.id !== id);

  if (activeChatId === id) {
    activeChatId = chats[0]?.id || null;
  }

  if (!activeChatId) {
    newChat();
  } else {
    saveChats();
    renderChat();
  }

  renderHistory();
}

function renameChat(id) {
  const current = chats.find(c => c.id === id);
  if (!current) return;

  const title = prompt("Enter conversation title:", current.title);
  if (!title?.trim()) return;

  current.title = title.trim().slice(0, 70);
  saveChats();
  renderHistory();
}

// HISTORY SEARCH
function renderHistory() {
  const list = $("historyList");
  if (!list) return;

  list.replaceChildren();

  const search = ($("historySearch")?.value || "")
    .trim()
    .toLowerCase();

  const filtered = chats.filter(item =>
    (item.title || "New Chat").toLowerCase().includes(search) ||
    item.messages.some(m =>
      (m.content || "").toLowerCase().includes(search)
    )
  );

  if (!filtered.length) {
    list.textContent = search
      ? "No matching conversations found."
      : "No conversations yet.";
    return;
  }

  filtered.forEach(item => {
    const row = document.createElement("div");
    row.className = "history-item";

    const open = document.createElement("button");
    open.type = "button";
    open.textContent = item.title || "New Chat";
    open.addEventListener("click", () => openChat(item.id));

    const rename = document.createElement("button");
    rename.type = "button";
    rename.textContent = "Rename";
    rename.addEventListener("click", () => renameChat(item.id));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => deleteChat(item.id));

    row.append(open, rename, remove);
    list.appendChild(row);
  });
}

// OPEN PERSONAL MEMORY FROM MENU
function openPersonalMemory() {
  closeDialog("historyDialog");
  openSettings();

  const field = $("personalMemory") || $("memoryText");

  if (field) {
    setTimeout(() => field.focus(), 100);
  }
}

// FILE EXTRACTION
function showAttachment(name) {
  const preview = $("attachmentPreview");
  if (preview) preview.textContent = "Attached: " + name;
}

function clearAttachment() {
  attachment = null;

  const preview = $("attachmentPreview");
  if (preview) preview.textContent = "";

  const fileInput = $("fileInput");
  if (fileInput) fileInput.value = "";
}

async function readPDF(file) {
  const pdfjs = await import(
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs"
  );

  pdfjs.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buffer }).promise;

  let result = "";

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    const pageText = content.items
      .map(item => item.str || "")
      .join(" ");

    result += `\n\n--- Page ${pageNumber} ---\n${pageText}`;

    if (result.length > 100000) {
      throw new Error("PDF text is too large. Please use a smaller PDF.");
    }
  }

  return result;
}

async function readDOCX(file) {
  const mammoth = await import(
    "https://cdn.jsdelivr.net/npm/mammoth@1.9.0/+esm"
  );

  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });

  return result.value;
}

async function readAttachment(file) {
  const name = file.name.toLowerCase();

  if (file.type.startsWith("image/")) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error("Supported images: JPG, PNG and WEBP.");
    }

    if (file.size > 4 * 1024 * 1024) {
      throw new Error("Image must be smaller than 4 MB.");
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Image reading failed."));
      reader.readAsDataURL(file);
    });

    attachment = {
      kind: "image",
      name: file.name,
      mimeType: file.type,
      data: String(dataUrl).split(",")[1]
    };

    showAttachment(file.name);
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Document must be smaller than 10 MB.");
  }

  let extracted = "";

  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    extracted = await readPDF(file);
  } else if (name.endsWith(".docx")) {
    extracted = await readDOCX(file);
  } else if (
    /\.(txt|md|csv|json|html|log|xml)$/i.test(name) ||
    file.type.startsWith("text/")
  ) {
    extracted = await file.text();
  } else {
    throw new Error(
      "Supported formats: PDF, DOCX, TXT, MD, CSV, JSON, HTML, XML and LOG."
    );
  }

  if (!extracted.trim()) {
    throw new Error("No readable text found in this document.");
  }

  attachment = {
    kind: "text",
    name: file.name,
    content: extracted.slice(0, 100000)
  };

  showAttachment(file.name);
}

// SEND MESSAGE
async function sendMessage() {
  if (busy) return;

  const typed = input?.value.trim() || "";

  if (!typed && !attachment) return;

  const current = activeChat();
  if (!current) return;

  if (typed.toLowerCase().startsWith("/remember")) {
    const command = typed;
    input.value = "";
    addMessage("user", command);
    saveMessage("user", command);
    rememberCommand(command);
    return;
  }

  const file = attachment;
  let message = typed || "Please analyze the attached file.";

  if (file?.kind === "text") {
    message +=
      "\n\nDocument: " + file.name +
      "\n\nExtracted document content:\n" + file.content;
  }

  const previous = current.messages
    .filter(m => ["user", "assistant"].includes(m.role))
    .slice(-23)
    .map(m => ({ role: m.role, content: m.content }));

  input.value = "";
  clearAttachment();

  busy = true;
  if (sendBtn) sendBtn.disabled = true;

  const status = $("status");
  if (status) status.textContent = "Samantha is thinking...";

  addMessage("user", message);
  saveMessage("user", message);

  const replyElement = addMessage("assistant", "Thinking...");

  try {
    const body = {
      messages: [
        ...previous,
        { role: "user", content: message }
      ],
      provider: settings.provider,
      memory: getMemory()
    };

    if (file?.kind === "image") {
      body.attachment = {
        kind: "image",
        mimeType: file.mimeType,
        data: file.data
      };
    }

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Samantha-Access": settings.accessCode
      },
      body: JSON.stringify(body)
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("Server returned an invalid response.");
    }

    if (!response.ok) {
      throw new Error(data.error || `Server error ${response.status}`);
    }

    const answer = data.reply || "I could not generate a response.";

    if (replyElement) {
      replyElement.querySelector(".message-content").textContent = answer;
    }

    saveMessage("assistant", answer);

    if (settings.voiceResponse && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();

      const speech = new SpeechSynthesisUtterance(answer);
      speech.lang = "hi-IN";
      window.speechSynthesis.speak(speech);
    }

  } catch (error) {
    replyElement?.remove();

    addMessage(
      "assistant",
      "Connection error: " + error.message +
      "\nPlease check your deployment, access code and AI configuration."
    );

    if (status) status.textContent = "Connection error";

  } finally {
    busy = false;
    if (sendBtn) sendBtn.disabled = false;

    if (status) status.textContent = "Hybrid AI Assistant";
  }
}

// SETTINGS
function openSettings() {
  if ($("provider")) $("provider").value = settings.provider;
  if ($("accessCode")) $("accessCode").value = settings.accessCode;

  if ($("memoryToggle")) {
    $("memoryToggle").value = settings.saveHistory ? "on" : "off";
  }

  const voice = $("voiceResponseToggle");
  if (voice) voice.checked = settings.voiceResponse;

  loadMemoryEditor();
  $("settingsDialog")?.showModal();
}

function saveSettingsForm() {
  if ($("provider")) settings.provider = $("provider").value;
  if ($("accessCode")) settings.accessCode = $("accessCode").value;

  if ($("memoryToggle")) {
    settings.saveHistory = $("memoryToggle").value !== "off";
  }

  const voice = $("voiceResponseToggle");
  if (voice) settings.voiceResponse = voice.checked;

  saveSettings();

  if (!settings.saveHistory) {
    localStorage.removeItem(KEYS.chats);
    localStorage.removeItem(KEYS.active);
    chats = [];
    activeChatId = null;
    newChat();
  }

  closeDialog("settingsDialog");
  alert("Settings saved.");
}

// CAPABILITY CARDS
document.querySelectorAll(".capability-card").forEach(card => {
  card.addEventListener("click", () => {
    const prompt = card.dataset.prompt || "";

    if (card.textContent.toLowerCase().includes("voice assistant")) {
      $("voiceBtn")?.click();
      return;
    }

    if (!input) return;

    input.value = prompt;
    input.focus();
  });
});

// SWIPE UP TO START NEW CHAT
const composer = document.querySelector(".composer");

let swipeStartY = 0;
let swipeStartX = 0;

composer?.addEventListener("touchstart", event => {
  const touch = event.touches[0];
  const rect = composer.getBoundingClientRect();

  // Gesture starts only near the top edge of the composer.
  if (touch.clientY - rect.top > 35) {
    swipeStartY = 0;
    return;
  }

  swipeStartY = touch.clientY;
  swipeStartX = touch.clientX;
}, { passive: true });

composer?.addEventListener("touchend", event => {
  if (!swipeStartY) return;

  const touch = event.changedTouches[0];
  const deltaY = swipeStartY - touch.clientY;
  const deltaX = Math.abs(swipeStartX - touch.clientX);

  swipeStartY = 0;

  if (deltaY > 85 && deltaX < 65) {
    if (!busy) newChat();
  }
}, { passive: true });

// EVENT LISTENERS
sendBtn?.addEventListener("click", sendMessage);

input?.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

$("fileBtn")?.addEventListener("click", () => $("fileInput")?.click());

$("fileInput")?.addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const preview = $("attachmentPreview");
    if (preview) preview.textContent = "Reading " + file.name + "...";

    await readAttachment(file);
  } catch (error) {
    clearAttachment();
    alert(error.message);
  }
});

$("settingsBtn")?.addEventListener("click", () => {
  closeDialog("historyDialog");
  openSettings();
});

$("closeSettings")?.addEventListener("click", () => {
  closeDialog("settingsDialog");
});

$("saveSettings")?.addEventListener("click", saveSettingsForm);

$("historyBtn")?.addEventListener("click", () => {
  renderHistory();
  $("historyDialog")?.showModal();
});

$("closeHistory")?.addEventListener("click", () => {
  closeDialog("historyDialog");
});

$("newChatBtn")?.addEventListener("click", newChat);
$("historyNewChat")?.addEventListener("click", newChat);

$("historySearch")?.addEventListener("input", renderHistory);

$("drawerMemoryBtn")?.addEventListener("click", openPersonalMemory);

$("saveMemory")?.addEventListener("click", saveMemoryEditor);
$("savePersonalMemory")?.addEventListener("click", saveMemoryEditor);
$("clearMemory")?.addEventListener("click", clearMemory);
$("clearPersonalMemory")?.addEventListener("click", clearMemory);

$("clearChat")?.addEventListener("click", () => {
  const current = activeChat();
  if (!current || !confirm("Clear this conversation?")) return;

  current.messages = [];
  current.title = "New Chat";
  current.updatedAt = Date.now();

  saveChats();
  renderChat();
  closeDialog("settingsDialog");
});

$("deleteAllChats")?.addEventListener("click", () => {
  if (!confirm("Delete all saved conversations?")) return;

  chats = [];
  activeChatId = null;

  localStorage.removeItem(KEYS.chats);
  localStorage.removeItem(KEYS.active);

  newChat();
  renderHistory();
});

// VOICE INPUT
$("voiceBtn")?.addEventListener("click", () => {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert("Voice recognition is not supported in this browser.");
    return;
  }

  if (recognition) {
    recognition.stop();
    recognition = null;
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "hi-IN";
  recognition.interimResults = false;
  recognition.continuous = false;

  recognition.onstart = () => {
    if ($("status")) $("status").textContent = "Listening...";
  };

  recognition.onresult = event => {
    input.value += event.results[0][0].transcript;
  };

  recognition.onerror = () => {
    if ($("status")) $("status").textContent = "Voice input unavailable";
  };

  recognition.onend = () => {
    recognition = null;
    if ($("status")) $("status").textContent = "Hybrid AI Assistant";
  };

  recognition.start();
});

// START APP
loadSettings();
loadChats();
loadMemoryEditor();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(console.error);
  });
}
