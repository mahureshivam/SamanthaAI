
"use strict";

/* =========================================
   SAMANTHA AI ULTIMATE
   ADVANCED AGENT INTEGRATION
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
  } catch (error) {
    console.warn("Storage error:", error);
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(error);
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
  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }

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

  if (fileInfo) {
    message.attachment = {
      name: fileInfo.name,
      type: fileInfo.type
    };
  }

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

function renderMessage(message) {
  const wrapper = document.createElement("div");

  wrapper.className =
    "message " +
    (message.role === "user" ? "user" : "assistant");

  const content = document.createElement("div");
  content.className = "message-content";
  content.textContent = message.content || "";

  wrapper.appendChild(content);

  if (message.attachment) {
    const fileLabel = document.createElement("div");
    fileLabel.className = "message-attachment";
    fileLabel.textContent = "📎 " + message.attachment.name;
    wrapper.appendChild(fileLabel);
  }

  if (chat) {
    chat.appendChild(wrapper);
    chat.scrollTop = chat.scrollHeight;
  }
}

function openChat(id) {
  const selected = chats.find(item => item.id === id);
  if (!selected) return;

  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }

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

  if (activeChatId === id) {
    createNewChat();
  }

  renderHistory();
}

function renameChat(id) {
  const item = chats.find(chatItem => chatItem.id === id);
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
   HISTORY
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
  if ($("provider")) {
    settings.provider = $("provider").value;
  }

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
  } catch (error) {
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

  utterance.onstart = () => {
    updateStatus("Samantha speaking...");
  };

  utterance.onend = () => {
    updateStatus("Hybrid AI Assistant");
  };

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
   ATTACHMENTS
========================================= */

$("fileBtn")?.addEventListener("click", () => {
  $("fileInput")?.click();
});

$("fileInput")?.addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    if (file.size > 12 * 1024 * 1024) {
      throw new Error("Maximum file size is 12 MB.");
    }

    const name = file.name.toLowerCase();
    let extractedText = "";

    if (file.type === "application/pdf" || name.endsWith(".pdf")) {
      if (!window.pdfjsLib) {
        throw new Error("PDF reader unavailable. Refresh and retry.");
      }

      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

      const pdf = await pdfjsLib.getDocument({
        data: await file.arrayBuffer()
      }).promise;

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const pageData = await page.getTextContent();

        extractedText += pageData.items
          .map(item => item.str)
          .join(" ") + "\n";
      }

    } else if (
      file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      name.endsWith(".docx")
    ) {
      if (!window.mammoth) {
        throw new Error("DOCX reader unavailable. Refresh and retry.");
      }

      const result = await mammoth.extractRawText({
        arrayBuffer: await file.arrayBuffer()
      });

      extractedText = result.value;

    } else if (file.type.startsWith("image/")) {
      const dataUrl = await readFileAsDataURL(file);

      if (dataUrl.length > 5600000) {
        throw new Error("Image is too large. Choose a smaller image.");
      }

      attachment = {
        name: file.name,
        type: "image",
        data: dataUrl
      };

      showAttachment(file.name, "image");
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

    showAttachment(file.name, "document");

  } catch (error) {
    console.error(error);
    alert("File error: " + error.message);

  } finally {
    event.target.value = "";
  }
});

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(
      new Error("Could not read the file.")
    );

    reader.readAsDataURL(file);
  });
}

function showAttachment(name, type) {
  const preview = $("attachmentPreview");
  if (!preview) return;

  preview.innerHTML = "";

  const tag = document.createElement("div");
  tag.className = "attachment-chip";

  const label = document.createElement("span");
  label.textContent =
    (type === "image" ? "🖼 " : "📎 ") + name;

  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "×";
  remove.addEventListener("click", clearAttachment);

  tag.append(label, remove);
  preview.appendChild(tag);
}

function clearAttachment() {
  attachment = null;

  if ($("attachmentPreview")) {
    $("attachmentPreview").innerHTML = "";
  }

  if ($("fileInput")) {
    $("fileInput").value = "";
  }
}

/* =========================================
   AI CONNECTION + AGENT MODE
========================================= */

async function sendMessage() {
  if (busy || !input) return;

  let userText = input.value.trim();

  if (!userText && !attachment) return;

  /*
    /agent command activates Agent Engine.
    Example:
    /agent 25000 ka 18 percent calculate karo
  */

  const agentMode = /^\/agent(?:\s|$)/i.test(userText);

  if (agentMode) {
    userText = userText.replace(/^\/agent\s*/i, "").trim();

    if (!userText && !attachment) {
      alert("Agent Mode ke saath apna task bhi likho.");
      return;
    }

    if (attachment?.type === "image") {
      alert("Image analysis ke liye normal Chat Mode use karo. Agent image support abhi available nahi hai.");
      return;
    }
  }

  if (!settings.accessCode) {
    alert("Please set your Samantha access code in Settings.");
    openSettings();
    return;
  }

  const currentAttachment = attachment
    ? { ...attachment }
    : null;

  let messageText = userText;

  if (currentAttachment?.type === "document") {
    messageText +=
      "\n\nAttached document: " + currentAttachment.name +
      "\n\nDocument content:\n" + currentAttachment.text;
  }

  if (currentAttachment?.type === "image") {
    messageText +=
      "\n\nImage attached: " + currentAttachment.name +
      "\nPlease analyze the attached image.";
  }

  const fileInfo = currentAttachment
    ? {
        name: currentAttachment.name,
        type: currentAttachment.type
      }
    : null;

  input.value = "";
  input.style.height = "auto";

  if (welcome) welcome.style.display = "none";

  const current = ensureChat();

  addMessage(
    "user",
    (agentMode ? "/agent " : "") +
      (userText || "Please analyze this attachment: " + currentAttachment.name),
    fileInfo
  );

  const conversation = current.messages
    .slice(-20)
    .map(message => ({
      role: message.role,
      content: message.content.replace(/^\/agent\s*/i, "")
    }));

  if (conversation.length) {
    conversation[conversation.length - 1].content = messageText;
  }

  const memory = settings.memory ? getMemory() : "";

  busy = true;

  if (sendBtn) sendBtn.disabled = true;

  updateStatus(agentMode ? "Agent is planning..." : "Thinking...");

  const typing = document.createElement("div");
  typing.className = "message assistant";
  typing.textContent = agentMode
    ? "Samantha Agent is working..."
    : "Samantha is thinking...";

  chat?.appendChild(typing);

  try {
    const payload = {
      messages: conversation,
      provider: settings.provider,
      memory
    };

    if (currentAttachment?.type === "image") {
      const parts = currentAttachment.data.split(",");

      if (parts.length !== 2) {
        throw new Error("Invalid image data. Attach again.");
      }

      payload.attachment = {
        kind: "image",
        mimeType: currentAttachment.data
          .split(";")[0]
          .split(":")[1],
        data: parts[1]
      };
    }

    const endpoint = agentMode
      ? "/api/agent"
      : "/api/chat";

    const response = await fetch(endpoint, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "X-Samantha-Access": settings.accessCode
      },

      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error ||
        "Server request failed (" + response.status + ")."
      );
    }

    if (!data.reply || typeof data.reply !== "string") {
      throw new Error("AI returned an empty response.");
    }

    typing.remove();

    let finalReply = data.reply;

    if (agentMode && data.toolsUsed?.length) {
      const toolNames = data.toolsUsed
        .map(tool => tool.name)
        .filter(Boolean);

      finalReply +=
        "\n\n⚙️ Agent Tools Used: " +
        [...new Set(toolNames)].join(", ");
    }

    addMessage("assistant", finalReply);

    speakResponse(finalReply);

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
  input.style.height =
    Math.min(input.scrollHeight, 140) + "px";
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

  recognition.onstart = () => {
    updateStatus("Listening...");
  };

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

console.log("Samantha AI Advanced Agent Frontend initialized.");
