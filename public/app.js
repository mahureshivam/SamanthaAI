"use strict";

/* =========================================
   SAMANTHA AI ULTIMATE
   Frontend Application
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

let chats = [];
let activeChatId = null;
let attachment = null;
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
  localStorage.setItem(key, JSON.stringify(value));
}

let settings = loadJSON(KEYS.settings, {
  provider: localStorage.getItem("sam_provider") || "hybrid",
  accessCode: localStorage.getItem("sam_access") || "",
  memory: localStorage.getItem("sam_memory") !== "false"
});

function saveSettingsData() {
  saveJSON(KEYS.settings, settings);

  localStorage.setItem("sam_provider", settings.provider);
  localStorage.setItem("sam_access", settings.accessCode);
  localStorage.setItem("sam_memory", String(settings.memory));
}

function loadChats() {
  chats = loadJSON(KEYS.chats, []);

  // Migrate older history if available.
  if (!chats.length) {
    const oldHistory = loadJSON("sam_history", []);

    if (oldHistory.length) {
      chats = [{
        id: createId(),
        title: "Previous Conversation",
        messages: oldHistory,
        updatedAt: Date.now()
      }];

      saveChats();
    }
  }

  activeChatId = localStorage.getItem(KEYS.active);

  if (!chats.some(c => c.id === activeChatId)) {
    activeChatId = chats[0]?.id || null;
  }

  if (activeChatId) {
    localStorage.setItem(KEYS.active, activeChatId);
  }
}

function saveChats() {
  saveJSON(KEYS.chats, chats);
}

function createId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8);
}

function getActiveChat() {
  return chats.find(c => c.id === activeChatId);
}

/* =========================================
   CHAT MANAGEMENT
========================================= */

function createNewChat() {
  activeChatId = null;
  localStorage.removeItem(KEYS.active);

  chat.innerHTML = "";
  welcome.style.display = "";

  clearAttachment();
  input.value = "";

  closeDrawer();
  input.focus();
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
    current.title = message.slice(0, 42) || "New Chat";
  }
}

function addMessage(role, content) {
  const current = ensureChat();

  const message = {
    role,
    content,
    time: Date.now()
  };

  current.messages.push(message);
  current.updatedAt = Date.now();

  if (role === "user") {
    updateChatTitle(current, content);
  }

  saveChats();
  renderMessage(message);

  return message;
}

function renderMessage(message) {
  const wrapper = document.createElement("div");
  wrapper.className = "message " +
    (message.role === "user" ? "user" : "assistant");

  const content = document.createElement("div");

  // Safe text rendering.
  content.textContent = message.content || "";

  wrapper.appendChild(content);
  chat.appendChild(wrapper);

  chat.scrollTop = chat.scrollHeight;
  wrapper.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function openChat(id) {
  const selected = chats.find(c => c.id === id);
  if (!selected) return;

  activeChatId = id;
  localStorage.setItem(KEYS.active, id);

  chat.innerHTML = "";
  welcome.style.display = "none";

  selected.messages.forEach(renderMessage);

  closeDrawer();
}

function deleteChat(id) {
  chats = chats.filter(c => c.id !== id);
  saveChats();

  if (activeChatId === id) {
    createNewChat();
  }

  renderHistory();
}

/* =========================================
   HISTORY
========================================= */

function renderHistory(filter = "") {
  const list = $("historyList");
  if (!list) return;

  list.innerHTML = "";

  const filtered = chats
    .filter(c => (c.title || "").toLowerCase().includes(filter.toLowerCase()))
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
    row.style.display = "flex";
    row.style.alignItems = "center";
    row.style.gap = "5px";
    row.style.marginBottom = "7px";

    const open = document.createElement("button");
    open.className = "drawer-item";
    open.style.flex = "1";
    open.textContent = "◷ " + (item.title || "New Chat");
    open.addEventListener("click", () => openChat(item.id));

    const remove = document.createElement("button");
    remove.className = "icon-button";
    remove.textContent = "×";
    remove.title = "Delete conversation";
    remove.addEventListener("click", () => {
      if (confirm("Delete this conversation?")) {
        deleteChat(item.id);
      }
    });

    row.append(open, remove);
    list.appendChild(row);
  });
}

/* =========================================
   DRAWER
========================================= */

function openDrawer() {
  $("sideDrawer").classList.add("open");
  $("drawerOverlay").classList.add("open");
  renderHistory();
}

function closeDrawer() {
  $("sideDrawer").classList.remove("open");
  $("drawerOverlay").classList.remove("open");
}

$("menuBtn").addEventListener("click", openDrawer);
$("closeDrawer").addEventListener("click", closeDrawer);
$("drawerOverlay").addEventListener("click", closeDrawer);

$("newChatBtn").addEventListener("click", createNewChat);

$("historyBtn").addEventListener("click", () => {
  $("historyPanel").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
  renderHistory();
});

$("historySearch").addEventListener("input", e => {
  renderHistory(e.target.value);
});

/* =========================================
   SETTINGS
========================================= */

function openSettings() {
  $("provider").value = settings.provider;
  $("accessCode").value = settings.accessCode;
  $("memoryToggle").value = String(settings.memory);

  closeDrawer();
  $("settingsDialog").showModal();
}

$("settingsBtn").addEventListener("click", openSettings);

$("closeSettings").addEventListener("click", () => {
  $("settingsDialog").close();
});

$("saveSettings").addEventListener("click", () => {
  settings.provider = $("provider").value;
  settings.accessCode = $("accessCode").value.trim();
  settings.memory = $("memoryToggle").value === "true";

  saveSettingsData();

  $("settingsDialog").close();
  alert("Settings saved successfully.");
});

/* =========================================
   PERSONAL MEMORY
========================================= */

function getMemory() {
  return localStorage.getItem(KEYS.memory) || "";
}

function openMemory() {
  $("memoryText").value = getMemory();

  closeDrawer();
  $("memoryDialog").showModal();
}

$("memoryBtn").addEventListener("click", openMemory);

$("closeMemory").addEventListener("click", () => {
  $("memoryDialog").close();
});

$("saveMemory").addEventListener("click", () => {
  localStorage.setItem(
    KEYS.memory,
    $("memoryText").value.trim()
  );

  $("memoryDialog").close();
  alert("Personal memory saved.");
});

/* =========================================
   CAPABILITY CARDS
========================================= */

document.querySelectorAll(".capability-card").forEach(button => {
  button.addEventListener("click", () => {
    input.value = button.dataset.prompt || "";
    welcome.style.display = "none";
    input.focus();
    input.dispatchEvent(new Event("input"));
  });
});

/* =========================================
   ATTACHMENTS
========================================= */

$("fileBtn").addEventListener("click", () => {
  $("fileInput").click();
});

$("fileInput").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;

  try {
    const name = file.name.toLowerCase();
    let extractedText = "";

    if (file.type === "application/pdf" || name.endsWith(".pdf")) {
      if (!window.pdfjsLib) {
        throw new Error("PDF reader could not load.");
      }

      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

      const buffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({
        data: buffer
      }).promise;

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const data = await page.getTextContent();

        extractedText += data.items
          .map(item => item.str)
          .join(" ") + "\n";
      }

    } else if (
      file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      name.endsWith(".docx")
    ) {
      if (!window.mammoth) {
        throw new Error("DOCX reader could not load.");
      }

      const buffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({
        arrayBuffer: buffer
      });

      extractedText = result.value;

    } else if (file.type.startsWith("image/")) {
      const dataUrl = await readFileAsDataURL(file);

      attachment = {
        name: file.name,
        type: "image",
        data: dataUrl
      };

      showAttachment(file.name);
      e.target.value = "";
      return;

    } else {
      extractedText = await file.text();
    }

    if (!extractedText.trim()) {
      throw new Error("No readable text found in this file.");
    }

    attachment = {
      name: file.name,
      type: "document",
      text: extractedText.slice(0, 30000)
    };

    showAttachment(file.name);

  } catch (error) {
    alert("File error: " + error.message);
  }

  e.target.value = "";
});

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read file."));

    reader.readAsDataURL(file);
  });
}

function showAttachment(name) {
  const preview = $("attachmentPreview");
  preview.innerHTML = "";

  const tag = document.createElement("div");
  tag.style.cssText =
    "padding:8px 12px;border:1px solid #34435c;border-radius:9px;font-size:12px;color:#dce7ff;";

  const label = document.createElement("span");
  label.textContent = "📎 " + name + " ";

  const remove = document.createElement("button");
  remove.textContent = "×";
  remove.style.cssText =
    "border:0;background:transparent;color:#fff;font-size:17px;margin-left:8px;";
  remove.addEventListener("click", clearAttachment);

  tag.append(label, remove);
  preview.appendChild(tag);
}

function clearAttachment() {
  attachment = null;
  $("attachmentPreview").innerHTML = "";
  $("fileInput").value = "";
}

/* =========================================
   AI CONNECTION
========================================= */

async function sendMessage() {
  if (busy) return;

  const userText = input.value.trim();

  if (!userText && !attachment) return;

  if (!settings.accessCode) {
    alert("Please set your Samantha access code in Settings first.");
    openSettings();
    return;
  }

  let messageText = userText;

  if (attachment?.type === "document") {
    messageText +=
      "\n\nAttached document: " + attachment.name +
      "\n\nDocument content:\n" + attachment.text;
  }

  if (attachment?.type === "image") {
    messageText +=
      "\n\nImage attached: " + attachment.name +
      "\nImage data is attached separately.";
  }

  const imageAttachment =
    attachment?.type === "image" ? attachment : null;

  input.value = "";
  welcome.style.display = "none";

  const current = ensureChat();

  addMessage("user", userText || (
    attachment ? "Please analyze this attachment: " + attachment.name : ""
  ));

  const conversation = current.messages
    .slice(-20)
    .map(m => ({
      role: m.role,
      content: m.content
    }));

  // Include the current attachment text in the request.
  if (conversation.length) {
    conversation[conversation.length - 1].content = messageText;
  }

  const memory = settings.memory ? getMemory() : "";

  busy = true;
  sendBtn.disabled = true;
  $("status").textContent = "Thinking...";

  const typing = document.createElement("div");
  typing.className = "message assistant";
  typing.textContent = "Samantha is thinking...";
  chat.appendChild(typing);

  try {
    const payload = {
      messages: conversation,
      provider: settings.provider,
      memory
    };

    if (imageAttachment) {
      payload.attachment = {
        kind: "image",
        mimeType: imageAttachment.data.split(";")[0].split(":")[1],
        data: imageAttachment.data.split(",")[1]
      };
    }

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Samantha-Access": settings.accessCode
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Server request failed.");
    }

    if (!data.reply) {
      throw new Error("The AI server returned an empty response.");
    }

    typing.remove();

    addMessage("assistant", data.reply);

    if (settings.memory) {
      saveChats();
    }

  } catch (error) {
    typing.remove();

    addMessage(
      "assistant",
      "Connection error: " + error.message +
      "\nPlease check your deployment and AI configuration."
    );

  } finally {
    clearAttachment();

    busy = false;
    sendBtn.disabled = false;
    $("status").textContent = "Hybrid AI Assistant";
    input.focus();
  }
}

sendBtn.addEventListener("click", sendMessage);

input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
});

/* =========================================
   VOICE INPUT
========================================= */

$("voiceBtn").addEventListener("click", () => {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert("Voice input is not supported in this browser.");
    return;
  }

  if (recognition) {
    recognition.stop();
    recognition = null;
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "hi-IN";
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    $("status").textContent = "Listening...";
  };

  recognition.onresult = event => {
    const transcript = event.results[0][0].transcript;
    input.value += (input.value ? " " : "") + transcript;
    input.dispatchEvent(new Event("input"));
  };

  recognition.onerror = event => {
    console.error("Voice error:", event.error);
  };

  recognition.onend = () => {
    recognition = null;
    $("status").textContent = "Hybrid AI Assistant";
  };

  recognition.start();
});

/* =========================================
   SWIPE UP TO NEW CHAT
========================================= */

let touchStartY = 0;

document.addEventListener("touchstart", event => {
  touchStartY = event.changedTouches[0].screenY;
}, { passive: true });

document.addEventListener("touchend", event => {
  const touchEndY = event.changedTouches[0].screenY;
  const distance = touchStartY - touchEndY;

  const nearBottom =
    window.innerHeight - event.changedTouches[0].clientY < 130;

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
} else {
  welcome.style.display = "";
}

renderHistory();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.warn("Service worker registration failed:", error);
    });
  });
}

console.log("Samantha AI initialized.");
