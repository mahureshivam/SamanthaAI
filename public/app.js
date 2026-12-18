
const $ = (id) => document.getElementById(id);

const chat = $("chat");
const input = $("messageInput");
const sendBtn = $("sendBtn");
const welcome = $("welcome");

let attachment = null;
let busy = false;

const getSettings = () => ({
  provider: localStorage.getItem("sam_provider") || "gemini",
  accessCode: localStorage.getItem("sam_access") || "",
  memory: localStorage.getItem("sam_memory") !== "off"
});

function addMessage(role, content) {
  welcome.hidden = true;

  const item = document.createElement("article");
  item.className = `message ${role}`;

  const label = document.createElement("strong");
  label.textContent = role === "user" ? "You" : "Samantha";

  const body = document.createElement("div");
  body.className = "message-content";
  body.textContent = content;

  item.append(label, body);
  chat.appendChild(item);
  item.scrollIntoView({ behavior: "smooth", block: "end" });

  return item;
}

function remember(role, content) {
  const settings = getSettings();
  if (!settings.memory) return;

  try {
    const history = JSON.parse(
      localStorage.getItem("sam_history") || "[]"
    );

    history.push({ role, content, time: Date.now() });
    localStorage.setItem(
      "sam_history",
      JSON.stringify(history.slice(-40))
    );
  } catch (error) {
    console.warn("Local memory unavailable", error);
  }
}

function loadHistory() {
  try {
    const history = JSON.parse(
      localStorage.getItem("sam_history") || "[]"
    );

    history.forEach((message) => {
      addMessage(
        message.role === "user" ? "user" : "assistant",
        message.content
      );
    });
  } catch {
    localStorage.removeItem("sam_history");
  }
}
;
async function sendMessage() {
  const message = input.value.trim();

  if ((!message && !attachment) || busy) return;

  const settings = getSettings();

  const file = attachment;

  let history = [];

  try {
    history = JSON.parse(
      localStorage.getItem("sam_history") || "[]"
    )
      .filter(m =>
        m &&
        ["user", "assistant"].includes(m.role) &&
        typeof m.content === "string"
      )
      .slice(-23)
      .map(m => ({
        role: m.role,
        content: m.content
      }));
  } catch {
    history = [];
  }

  const currentMessage =
    message || "Please analyze this attachment.";

  input.value = "";
  attachment = null;
  $("attachmentPreview").textContent = "";
  $("status").textContent = "Thinking...";

  addMessage("user", currentMessage);
  remember("user", currentMessage);

  busy = true;
  sendBtn.disabled = true;

  const reply = addMessage("assistant", "Thinking...");

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Samantha-Access": settings.accessCode
      },
      body: JSON.stringify({
        messages: [
          ...history,
          {
            role: "user",
            content: currentMessage
          }
        ],
        provider: settings.provider
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Request failed");
    }

    const answer =
      data.reply || "I could not generate a response.";

    reply.querySelector(".message-content").textContent = answer;

    remember("assistant", answer);

  } catch (error) {
    reply.querySelector(".message-content").textContent =
      "Connection error: " + error.message +
      "\nPlease check your deployment and AI configuration.";

  } finally {
    busy = false;
    sendBtn.disabled = false;
    $("status").textContent = "Hybrid AI Assistant";
  }
}
sendBtn.addEventListener("click", sendMessage);

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

$("fileBtn").addEventListener("click", () => $("fileInput").click());

$("fileInput").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;

  if (file.size > 250 * 1024) {
    alert("File must be smaller than 250 KB.");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    attachment = {
      name: file.name,
      type: file.type || "text/plain",
      data: reader.result
    };

    $("attachmentPreview").textContent = "Attached: " + file.name;
  };

  reader.readAsDataURL(file);
});

$("settingsBtn").addEventListener("click", () => {
  const settings = getSettings();

  $("provider").value = settings.provider;
  $("accessCode").value = settings.accessCode;
  $("memoryToggle").value = settings.memory ? "on" : "off";

  $("settingsDialog").showModal();
});

$("closeSettings").addEventListener("click", () => {
  $("settingsDialog").close();
});

$("saveSettings").addEventListener("click", () => {
  localStorage.setItem("sam_provider", $("provider").value);
  localStorage.setItem("sam_access", $("accessCode").value);
  localStorage.setItem("sam_memory", $("memoryToggle").value);

  $("settingsDialog").close();
  alert("Settings saved.");
});

$("clearChat").addEventListener("click", () => {
  if (!confirm("Clear all saved conversation history?")) return;

  localStorage.removeItem("sam_history");
  chat.replaceChildren();
  welcome.hidden = false;
  $("settingsDialog").close();
});

$("voiceBtn").addEventListener("click", () => {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    alert("Voice recognition is not supported in this browser.");
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = "hi-IN";
  recognition.interimResults = false;

  recognition.onresult = (event) => {
    input.value += event.results[0][0].transcript;
  };

  recognition.onerror = () => {
    $("status").textContent = "Voice recognition unavailable";
  };

  recognition.start();
});

loadHistory();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(console.error);
  });
}
