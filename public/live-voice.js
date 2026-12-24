
"use strict";

/* =====================================================
   NEXUS AI — LIVE VOICE ENGINE
   Version: 1.0.0
   Provider: Google Gemini 4 Live
   Free-tier legacy BidiGenerateContent
   Hindi + English + Hinglish
===================================================== */

(() => {
  const MODEL = "models/gemini-4-live";
  const TOKEN_URL = "/api/voice-token";
  const WS_URL =
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

  const $ = (id) => document.getElementById(id);

  const dialog = $("liveVoiceDialog");
  const orb = $("liveVoiceOrb");
  const status = $("liveVoiceStatus");
  const transcript = $("liveVoiceTranscript");

  const startBtn = $("liveVoiceStartBtn");
  const muteBtn = $("liveVoiceMuteBtn");
  const endBtn = $("liveVoiceEndBtn");
  const closeBtn = $("liveVoiceCloseBtn");

  if (
    !dialog || !orb || !status || !transcript ||
    !startBtn || !muteBtn || !endBtn || !closeBtn
  ) {
    console.warn("NEXUS Live Voice: Required HTML elements missing.");
    return;
  }

  let socket = null;
  let mediaStream = null;
  let audioContext = null;
  let microphoneSource = null;
  let processor = null;
  let muted = false;
  let connected = false;
  let setupReady = false;
  let starting = false;
  let nextPlaybackTime = 0;
  let playbackSources = [];
  let currentTranscript = "";
  let sessionNumber = 0;

  function setStatus(message, state = "") {
    status.textContent = message;
    orb.classList.remove(
      "is-listening",
      "is-speaking",
      "is-error"
    );

    if (state) {
      orb.classList.add("is-" + state);
    }
  }

  function showTranscript(message) {
    transcript.textContent = message;
    transcript.scrollTop = transcript.scrollHeight;
  }

  function addTranscript(label, text) {
    if (!text) return;

    const line = label + ": " + text;
    const previous = transcript.textContent || "";

    if (
      previous.includes("आपकी बातचीत यहाँ दिखाई देगी") ||
      previous.includes("Your conversation will appear here")
    ) {
      showTranscript(line);
    } else {
      showTranscript(previous + "\n\n" + line);
    }
  }

  function getAccessCode() {
    try {
      const settings = JSON.parse(
        localStorage.getItem("sam_settings_v2") || "{}"
      );

      return (
        settings.accessCode ||
        localStorage.getItem("sam_access") ||
        ""
      );
    } catch {
      return localStorage.getItem("sam_access") || "";
    }
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
  }

  function bytesToBase64(bytes) {
    let binary = "";
    const chunkSize = 0x8000;

    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(
        ...bytes.subarray(i, i + chunkSize)
      );
    }

    return btoa(binary);
  }

  function floatToPCM16(floatData) {
    const pcm = new Int16Array(floatData.length);

    for (let i = 0; i < floatData.length; i++) {
      const sample = Math.max(-1, Math.min(1, floatData[i]));

      pcm[i] = sample < 0
        ? sample * 32768
        : sample * 32767;
    }

    return pcm;
  }

  function resampleTo16k(input, inputRate) {
    if (inputRate === 16000) {
      return input;
    }

    const ratio = inputRate / 16000;
    const outputLength = Math.floor(input.length / ratio);
    const output = new Float32Array(outputLength);

    for (let i = 0; i < outputLength; i++) {
      const position = i * ratio;
      const left = Math.floor(position);
      const right = Math.min(left + 1, input.length - 1);
      const fraction = position - left;

      output[i] =
        input[left] * (1 - fraction) +
        input[right] * fraction;
    }

    return output;
  }

  function sendMessage(data) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    socket.send(JSON.stringify(data));
    return true;
  }

  async function getEphemeralToken() {
    const accessCode = getAccessCode();

    if (!accessCode) {
      throw new Error(
        "Settings में अपना NEXUS Access Code पहले सेव करें।"
      );
    }

    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Nexus-Access": accessCode
      },
      body: JSON.stringify({ purpose: "live-voice" })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success || !data.token) {
      throw new Error(
        data.details ||
        data.error ||
        "Live Voice token प्राप्त नहीं हुआ।"
      );
    }

    return data.token;
  }

  function stopPlayback() {
    playbackSources.forEach((source) => {
      try {
        source.stop();
      } catch {}
    });

    playbackSources = [];
    nextPlaybackTime = 0;
  }

  function playPCM(base64) {
    if (!audioContext || !base64) return;

    try {
      const bytes = base64ToBytes(base64);

      if (bytes.length <= 4) return;

      const pcm = new Int16Array(
        bytes.buffer,
        bytes.byteOffset,
        Math.floor(bytes.byteLength / 2)
      );

      const samples = new Float32Array(pcm.length);

      for (let i = 0; i < pcm.length; i++) {
        samples[i] = pcm[i] / 32768;
      }

      const buffer = audioContext.createBuffer(
        1,
        samples.length,
        24000
      );

      buffer.copyToChannel(samples, 0);

      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);

      const now = audioContext.currentTime;

      if (nextPlaybackTime < now) {
        nextPlaybackTime = now + 0.04;
      }

      source.start(nextPlaybackTime);
      nextPlaybackTime += buffer.duration;

      playbackSources.push(source);

      source.onended = () => {
        playbackSources = playbackSources.filter(
          (item) => item !== source
        );

        if (
          playbackSources.length === 0 &&
          connected
        ) {
          setStatus("आपकी बात सुन रही हूँ...", "listening");
        }
      };

      setStatus("NEXUS बोल रहा है...", "speaking");
    } catch (error) {
      console.error("Audio playback error:", error);
    }
  }

  function handleServerMessage(event) {
    let message;

    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }

    if (message.setupComplete) {
      setupReady = true;
      setStatus("कनेक्ट हो गया — बोलना शुरू करें", "listening");
      startMicrophone();
      return;
    }

    if (message.error) {
      const errorText =
        message.error.message || "Google Live API error";

      setStatus(errorText, "error");
      console.error("NEXUS Live Voice:", message.error);
      return;
    }

    const server = message.serverContent;

    if (!server) return;

    if (server.interrupted) {
      stopPlayback();
      setStatus("आपकी बात सुन रही हूँ...", "listening");
    }

    if (server.inputTranscription?.text) {
      currentTranscript = server.inputTranscription.text;
      addTranscript("आप", currentTranscript);
    }

    if (server.outputTranscription?.text) {
      addTranscript("NEXUS", server.outputTranscription.text);
    }

    const parts = server.modelTurn?.parts || [];

    for (const part of parts) {
      if (
        part.inlineData?.data &&
        part.inlineData.mimeType?.startsWith("audio/")
      ) {
        playPCM(part.inlineData.data);
      }
    }

    if (server.turnComplete && playbackSources.length === 0) {
      setStatus("आपकी बात सुन रही हूँ...", "listening");
    }
  }

  function startMicrophone() {
    if (
      !mediaStream ||
      !audioContext ||
      !setupReady ||
      processor
    ) {
      return;
    }

    microphoneSource =
      audioContext.createMediaStreamSource(mediaStream);

    processor = audioContext.createScriptProcessor(
      4096,
      1,
      1
    );

    processor.onaudioprocess = (event) => {
      if (
        muted ||
        !connected ||
        !setupReady ||
        !socket ||
        socket.readyState !== WebSocket.OPEN
      ) {
        return;
      }

      const input = event.inputBuffer.getChannelData(0);
      const resampled = resampleTo16k(
        input,
        audioContext.sampleRate
      );

      const pcm = floatToPCM16(resampled);

      sendMessage({
        realtimeInput: {
          mediaChunks: [{
            mimeType: "audio/pcm;rate=16000",
            data: bytesToBase64(
              new Uint8Array(pcm.buffer)
            )
          }]
        }
      });
    };

    microphoneSource.connect(processor);
    processor.connect(audioContext.destination);
  }

  function stopMicrophone() {
    if (processor) {
      processor.disconnect();
      processor.onaudioprocess = null;
      processor = null;
    }

    if (microphoneSource) {
      microphoneSource.disconnect();
      microphoneSource = null;
    }
  }

  async function startSession() {
    if (starting || connected) return;

    starting = true;
    sessionNumber++;

    const thisSession = sessionNumber;

    startBtn.disabled = true;
    setStatus("सुरक्षित कनेक्शन तैयार हो रहा है...");

    showTranscript("आपकी बातचीत यहाँ दिखाई देगी।");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "इस browser में microphone access उपलब्ध नहीं है। HTTPS पर खोलें।"
        );
      }

      const accessCode = getAccessCode();

      if (!accessCode) {
        throw new Error(
          "पहले Settings में NEXUS Access Code सेव करें।"
        );
      }

      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      if (thisSession !== sessionNumber) return;

      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      audioContext = new AudioContextClass();

      await audioContext.resume();

      const token = await getEphemeralToken();

      if (thisSession !== sessionNumber) return;

      setStatus("Google Live से कनेक्ट हो रहा है...");

      socket = new WebSocket(
        WS_URL + "?access_token=" + encodeURIComponent(token)
      );

      socket.onopen = () => {
        if (thisSession !== sessionNumber) return;

        sendMessage({
          setup: {
            model: MODEL,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: "Aoede"
                  }
                }
              }
            },
            systemInstruction: {
              parts: [{
                text:
                  "You are NEXUS AI, a natural Hindi-first personal voice assistant. " +
                  "Speak naturally in Hindi, English, or Hinglish according to the user's language. " +
                  "Use a warm, friendly, feminine-sounding voice. " +
                  "Keep replies conversational and concise. " +
                  "Understand interruptions and allow natural turn-taking. " +
                  "Do not claim to access the user's app memory or chat history unless provided."
              }]
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {}
          }
        });
      };

      socket.onmessage = handleServerMessage;

      socket.onerror = () => {
        setStatus("Voice connection में समस्या आई।", "error");
      };

      socket.onclose = (event) => {
        if (thisSession !== sessionNumber) return;

        connected = false;
        setupReady = false;

        if (event.code !== 1000) {
          setStatus(
            "कनेक्शन बंद हुआ (" + event.code + ")",
            "error"
          );
        }

        cleanupMedia();
        startBtn.disabled = false;
      };

      connected = true;
      muteBtn.disabled = false;
      endBtn.disabled = false;

    } catch (error) {
      console.error("NEXUS Live Voice start error:", error);

      setStatus(
        error.message || "Live Voice शुरू नहीं हो पाया।",
        "error"
      );

      cleanupMedia();
      startBtn.disabled = false;
    } finally {
      starting = false;
    }
  }

  function cleanupMedia() {
    stopMicrophone();
    stopPlayback();

    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }

    if (audioContext) {
      audioContext.close().catch(() => {});
      audioContext = null;
    }

    connected = false;
    setupReady = false;
    muted = false;

    muteBtn.disabled = true;
    endBtn.disabled = true;
    muteBtn.textContent = "माइक बंद करें";
  }

  function endSession() {
    sessionNumber++;

    const oldSocket = socket;
    socket = null;

    if (oldSocket) {
      oldSocket.onclose = null;
      oldSocket.onmessage = null;
      oldSocket.onerror = null;

      if (
        oldSocket.readyState === WebSocket.OPEN ||
        oldSocket.readyState === WebSocket.CONNECTING
      ) {
        oldSocket.close(1000, "User ended session");
      }
    }

    cleanupMedia();

    startBtn.disabled = false;
    setStatus("Voice conversation समाप्त हुई।");
  }

  function toggleMute() {
    if (!mediaStream || !connected) return;

    muted = !muted;

    mediaStream.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });

    muteBtn.textContent = muted
      ? "माइक चालू करें"
      : "माइक बंद करें";

    setStatus(
      muted ? "माइक बंद है।" : "आपकी बात सुन रही हूँ...",
      muted ? "" : "listening"
    );
  }

  function openDialog() {
    if (!dialog.open) {
      dialog.showModal();
    }
  }

  function closeDialog() {
    endSession();

    if (dialog.open) {
      dialog.close();
    }
  }

  $("liveVoiceBtn")?.addEventListener("click", openDialog);
  $("drawerLiveVoiceBtn")?.addEventListener("click", () => {
    $("drawer")?.classList.remove("open");
    $("drawerOverlay")?.classList.remove("show");
    openDialog();
  });

  startBtn.addEventListener("click", startSession);
  muteBtn.addEventListener("click", toggleMute);
  endBtn.addEventListener("click", endSession);
  closeBtn.addEventListener("click", closeDialog);

  dialog.addEventListener("cancel", () => {
    endSession();
  });

  dialog.addEventListener("close", () => {
    endSession();
  });

  muteBtn.disabled = true;
  endBtn.disabled = true;

  setStatus("Live Voice शुरू करने के लिए Start दबाएँ।");

  window.NexusLiveVoice = {
    start: startSession,
    end: endSession,
    open: openDialog,
    close: closeDialog
  };

  console.log("NEXUS Live Voice Engine 1.0.0 loaded.");
})();
