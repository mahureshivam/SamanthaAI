
"use strict";

/* =========================================================
   NEXUS AI — LIVE VOICE ENGINE V2.0
   Google Gemini Live | Hindi + English + Hinglish
   Secure Ephemeral Token | Mobile Audio Support
========================================================= */

(() => {
  const VERSION = "2.0.0";
  const MODEL = "models/gemini-live-1";
  const TOKEN_URL = "/api/voice-token";

  const WS_URL =
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

  const SYSTEM_INSTRUCTION =
    "You are NEXUS AI, a natural Hindi-first personal voice assistant. " +
    "Speak naturally in Hindi, English, or Hinglish according to the user's language. " +
    "Use a warm, friendly, feminine-sounding voice. " +
    "Keep replies conversational and concise. " +
    "Understand interruptions and allow natural turn-taking. " +
    "Do not claim to access the user's app memory or chat history unless provided.";

  const $ = id => document.getElementById(id);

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
    console.error("NEXUS Live Voice: Required elements missing.");
    return;
  }

  let socket = null;
  let mediaStream = null;
  let audioContext = null;
  let microphoneSource = null;
  let processor = null;
  let silentGain = null;

  let connected = false;
  let setupReady = false;
  let muted = false;
  let starting = false;

  let nextPlaybackTime = 0;
  let playbackSources = [];

  let sessionNumber = 0;
  let connectionTimer = null;

  let userText = "";
  let nexusText = "";

  /* ---------------- STATUS ---------------- */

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

  function renderTranscript() {
    const lines = [];

    if (userText.trim()) {
      lines.push("आप: " + userText.trim());
    }

    if (nexusText.trim()) {
      lines.push("NEXUS: " + nexusText.trim());
    }

    showTranscript(
      lines.join("\n\n") ||
      "आपकी बातचीत यहाँ दिखाई देगी।"
    );
  }

  function addUserText(value) {
    userText += value;
    renderTranscript();
  }

  function addNexusText(value) {
    nexusText += value;
    renderTranscript();
  }

  /* ---------------- ACCESS CODE ---------------- */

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

  /* ---------------- BASE64 ---------------- */

  function bytesToBase64(bytes) {
    let binary = "";
    const size = 0x8000;

    for (let i = 0; i < bytes.length; i += size) {
      binary += String.fromCharCode(
        ...bytes.subarray(i, i + size)
      );
    }

    return btoa(binary);
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
  }

  /* ---------------- PCM CONVERSION ---------------- */

  function floatToPCM16(input) {
    const output = new Int16Array(input.length);

    for (let i = 0; i < input.length; i++) {
      const sample = Math.max(-1, Math.min(1, input[i]));

      output[i] = sample < 0
        ? sample * 32768
        : sample * 32767;
    }

    return output;
  }

  function resampleTo16k(input, inputRate) {
    if (inputRate === 16000) {
      return input;
    }

    const ratio = inputRate / 16000;
    const length = Math.floor(input.length / ratio);

    const output = new Float32Array(length);

    for (let i = 0; i < length; i++) {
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

  /* ---------------- WEBSOCKET ---------------- */

  function sendMessage(data) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    try {
      socket.send(JSON.stringify(data));
      return true;
    } catch (error) {
      console.error("NEXUS send error:", error);
      return false;
    }
  }

  async function getEphemeralToken() {
    const accessCode = getAccessCode();

    if (!accessCode) {
      throw new Error(
        "Settings में NEXUS Access Code सेव नहीं है।"
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let response;
    try {
      response = await fetch(TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Nexus-Access": accessCode
        },
        body: JSON.stringify({
          purpose: "live-voice"
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success || !data.token) {
      throw new Error(
        data.details ||
        data.error ||
        "Google Live Token प्राप्त नहीं हुआ।"
      );
    }

    console.log(
      "NEXUS Token API:",
      data.provider,
      data.model
    );

    return data.token;
  }

  /* ---------------- AUDIO PLAYBACK ---------------- */

  function stopPlayback() {
    playbackSources.forEach(source => {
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

      if (bytes.length < 2 || bytes.length % 2 !== 0) {
        return;
      }

      const pcm = new Int16Array(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength / 2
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
        nextPlaybackTime = now + 0.03;
      }

      source.start(nextPlaybackTime);

      nextPlaybackTime += buffer.duration;

      playbackSources.push(source);

      source.onended = () => {
        playbackSources = playbackSources.filter(
          item => item !== source
        );

        if (playbackSources.length === 0 && connected) {
          setStatus(
            "आपकी बात सुन रही हूँ...",
            muted ? "" : "listening"
          );
        }
      };

      setStatus("NEXUS बोल रहा है...", "speaking");

    } catch (error) {
      console.error("NEXUS playback error:", error);
      setStatus("Audio Playback Error: " + error.message, "error");
    }
  }

  /* ---------------- SERVER MESSAGES ---------------- */

  function handleServerMessage(event) {
    let message;

    try {
      message = JSON.parse(event.data);
    } catch (error) {
      console.warn("Unrecognized Google message:", event.data);
      return;
    }

    console.debug("NEXUS Google event received.");

    if (message.error) {
      console.error("Google Live Error:", {
        code: message.error.code || "UNKNOWN",
        status: message.error.status || ""
      });
      endSession();
      setStatus("Google Live सेवा में त्रुटि हुई। कृपया दोबारा कोशिश करें।", "error");
      return;
    }

    if (message.setupComplete) {
      clearTimeout(connectionTimer);
      connectionTimer = null;

      setupReady = true;
      connected = true;

      setStatus(
        "कनेक्शन सफल — अब बोलिए...",
        "listening"
      );

      console.log("NEXUS Live Setup Successful.");

      startMicrophone();
      return;
    }

    if (message.goAway) {
      console.warn("Google Live session ending soon:", message.goAway);
      setStatus("Voice Session समाप्त होने वाली है...");
      return;
    }

    const server = message.serverContent;

    if (!server) return;

    if (server.interrupted) {
      stopPlayback();

      setStatus(
        "आपकी बात सुन रही हूँ...",
        muted ? "" : "listening"
      );
    }

    if (server.inputTranscription?.text) {
      addUserText(server.inputTranscription.text);
    }

    if (server.outputTranscription?.text) {
      addNexusText(server.outputTranscription.text);
    }

    const parts = server.modelTurn?.parts || [];

    for (const part of parts) {
      const audio = part.inlineData || part.inline_data;

      if (audio?.data) {
        playPCM(audio.data);
      }
    }

    if (server.turnComplete) {
      console.log("NEXUS response turn complete.");

      if (playbackSources.length === 0) {
        setStatus(
          "आपकी बात सुन रही हूँ...",
          muted ? "" : "listening"
        );
      }
    }
  }

  /* ---------------- MICROPHONE ---------------- */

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

    silentGain = audioContext.createGain();
    silentGain.gain.value = 0;

    processor.onaudioprocess = event => {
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

      const base64 = bytesToBase64(
        new Uint8Array(pcm.buffer)
      );

      sendMessage({
        realtimeInput: {
          mediaChunks: [{
            mimeType: "audio/pcm;rate=16000",
            data: base64
          }]
        }
      });
    };

    microphoneSource.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(audioContext.destination);

    console.log(
      "NEXUS microphone active:",
      audioContext.sampleRate
    );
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

    if (silentGain) {
      silentGain.disconnect();
      silentGain = null;
    }
  }

  /* ---------------- CLEANUP ---------------- */

  function cleanupMedia() {
    clearTimeout(connectionTimer);
    connectionTimer = null;

    stopMicrophone();
    stopPlayback();

    if (mediaStream) {
      mediaStream.getTracks().forEach(track => track.stop());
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

  /* ---------------- SESSION START ---------------- */

  async function startSession() {
    if (starting || connected) return;

    starting = true;
    sessionNumber++;

    const thisSession = sessionNumber;

    startBtn.disabled = true;
    muteBtn.disabled = true;
    endBtn.disabled = true;

    userText = "";
    nexusText = "";

    showTranscript("सुरक्षित कनेक्शन तैयार हो रहा है...");

    setStatus("Microphone तैयार हो रहा है...");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Microphone उपलब्ध नहीं है। HTTPS और Microphone Permission जाँचें।"
        );
      }

      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error("इस Browser में AudioContext उपलब्ध नहीं है।");
      }

      /* Microphone permission */

      const acquiredStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      if (thisSession !== sessionNumber) {
        acquiredStream.getTracks().forEach(track => track.stop());
        return;
      }

      mediaStream = acquiredStream;

      /* Audio context */

      audioContext = new AudioContextClass({
        sampleRate: 24000
      });

      await audioContext.resume();

      if (audioContext.state !== "running") {
        throw new Error("Mobile AudioContext शुरू नहीं हुआ।");
      }

      setStatus("Google Live Token प्राप्त हो रहा है...");

      const token = await getEphemeralToken();

      if (thisSession !== sessionNumber) return;

      setStatus("Google Live से कनेक्ट हो रहा है...");

      const url =
        WS_URL + "?access_token=" + encodeURIComponent(token);

      socket = new WebSocket(url);

      connectionTimer = setTimeout(() => {
        if (!setupReady && thisSession === sessionNumber) {
          endSession();
          setStatus(
            "Google Live कनेक्शन Timeout हुआ। कृपया दोबारा कोशिश करें।",
            "error"
          );
        }
      }, 20000);

      socket.onopen = () => {
        if (thisSession !== sessionNumber) return;

        console.log("NEXUS WebSocket Open.");

        setStatus("Google Setup स्वीकार होने की प्रतीक्षा...");

        /*
          Must match the token's bidiGenerateContentSetup.
        */

        const setupSent = sendMessage({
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
                text: SYSTEM_INSTRUCTION
              }]
            },

            inputAudioTranscription: {},
            outputAudioTranscription: {}
          }
        });

        if (!setupSent) {
          throw new Error("Google Setup Message भेजा नहीं जा सका।");
        }


      };

      socket.onmessage = event => {
        if (thisSession !== sessionNumber) return;
        handleServerMessage(event);
      };

      socket.onerror = event => {
        console.error("NEXUS WebSocket Error:", event);

        setStatus(
          "WebSocket Error: Google Live Connection विफल।",
          "error"
        );
      };

      socket.onclose = event => {
        if (thisSession !== sessionNumber) return;

        console.error("NEXUS WebSocket Closed:", {
          code: event.code,
          reason: event.reason,
          wasClean: event.wasClean
        });

        const wasConnected = setupReady;

        cleanupMedia();

        startBtn.disabled = false;

        if (event.code !== 1000) {
          setStatus(
            "Connection Closed: " +
            event.code +
            (event.reason ? " — " + event.reason : ""),
            "error"
          );
        } else if (wasConnected) {
          setStatus("Voice Conversation समाप्त हुई।");
        }
      };

      /*
        Do not mark connected here.
        Wait for Google's setupComplete event.
      */

    } catch (error) {
      console.error("NEXUS Live Start Error:", error);

      if (thisSession === sessionNumber) {
        setStatus(
          error.message || "Live Voice शुरू नहीं हो पाया।",
          "error"
        );

        const oldSocket = socket;
        socket = null;

        if (oldSocket) {
          oldSocket.onclose = null;
          oldSocket.onmessage = null;
          oldSocket.onerror = null;

          try {
            oldSocket.close();
          } catch {}
        }

        cleanupMedia();
        startBtn.disabled = false;
      }

    } finally {
      if (thisSession === sessionNumber) {
        starting = false;
      }
    }
  }

  /* ---------------- SESSION END ---------------- */

  function endSession() {
    sessionNumber++;

    clearTimeout(connectionTimer);
    connectionTimer = null;

    const oldSocket = socket;
    socket = null;

    if (oldSocket) {
      oldSocket.onclose = null;
      oldSocket.onmessage = null;
      oldSocket.onerror = null;

      try {
        if (
          oldSocket.readyState === WebSocket.OPEN ||
          oldSocket.readyState === WebSocket.CONNECTING
        ) {
          oldSocket.close(1000, "User ended session");
        }
      } catch {}
    }

    cleanupMedia();

    starting = false;
    startBtn.disabled = false;

    setStatus("Voice Conversation समाप्त हुई।");

    console.log("NEXUS Live Session Ended.");
  }

  /* ---------------- MUTE ---------------- */

  function toggleMute() {
    if (!mediaStream || !connected) return;

    muted = !muted;

    mediaStream.getAudioTracks().forEach(track => {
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

  /* ---------------- DIALOG ---------------- */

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

  $("liveVoiceBtn")?.addEventListener(
    "click",
    openDialog
  );

  $("drawerLiveVoiceBtn")?.addEventListener("click", () => {
    $("drawer")?.classList.remove("open");
    $("drawerOverlay")?.classList.remove("show");

    openDialog();
  });

  startBtn.addEventListener("click", startSession);
  muteBtn.addEventListener("click", toggleMute);
  endBtn.addEventListener("click", endSession);
  closeBtn.addEventListener("click", closeDialog);

  dialog.addEventListener("cancel", endSession);
  dialog.addEventListener("close", endSession);

  muteBtn.disabled = true;
  endBtn.disabled = true;

  setStatus("Live Voice शुरू करने के लिए Start दबाएँ।");

  window.NexusLiveVoice = {
    version: VERSION,
    start: startSession,
    end: endSession,
    open: openDialog,
    close: closeDialog
  };

  console.log("NEXUS Live Voice Engine " + VERSION + " loaded.");

})();
