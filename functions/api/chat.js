
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

function decodeAttachment(dataUrl) {
  const match = /^data:([^;,]+)?;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);

  if (!match) {
    throw new Error("Invalid attachment format.");
  }

  const mimeType = match[1] || "application/octet-stream";
  const binary = atob(match[2]);
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));

  return { mimeType, bytes, base64: match[2] };
}

function bytesToText(bytes) {
  return new TextDecoder("utf-8").decode(bytes);
}

export async function onRequestPost({ request, env }) {
  try {
    if (env.SAMANTHA_ACCESS_CODE) {
      const body = await request.json();

      if (body.accessCode !== env.SAMANTHA_ACCESS_CODE) {
        return json({ error: "Invalid access code." }, 401);
      }

      return await handleRequest(body, env);
    }

    const body = await request.json();
    return await handleRequest(body, env);

  } catch (error) {
    return json({
      error: error.message || "Internal server error."
    }, 500);
  }
}

async function handleRequest(body, env) {
  const provider = body.provider || "gemini";
  const message = String(body.message || "").trim();
  const history = Array.isArray(body.history)
  ? body.history.slice(-20)
  : [];
  const attachment = body.attachment;

  if (!message && !attachment) {
    return json({ error: "Please enter a message." }, 400);
  }

  let attachmentText = "";
  let imageData = null;

  if (attachment?.data) {
    const decoded = decodeAttachment(attachment.data);

    if (decoded.bytes.length > 250 * 1024) {
      return json({ error: "Attachment exceeds 250 KB." }, 413);
    }

    if (decoded.mimeType.startsWith("image/")) {
      imageData = decoded;
    } else {
      attachmentText =
        "\n\nAttached file: " + String(attachment.name || "file") +
        "\n" + bytesToText(decoded.bytes);
    }
  }

  
  const conversation = history
    .filter(item =>
      item &&
      ["user", "assistant"].includes(item.role) &&
      typeof item.content === "string"
    )
    .map(item => ({
      role: item.role,
      content: item.content.slice(0, 4000)
    }));

  const prompt = [
    "You are Samantha, a helpful and intelligent Hybrid AI personal assistant.",
    "Be friendly, accurate, clear and honest.",
    "Reply in the user's language.",
    "Use the conversation history to understand context.",
    "Never claim to remember information that is not in the supplied history.",
    "Never claim to perform actions you have not actually performed.",
    "",
    "Conversation history:",
    ...conversation.map(item =>
      (item.role === "user" ? "User: " : "Samantha: ") + item.content
    ),
    "",
    "Current user message:",
    message,
    attachmentText
  ].join("\n");


  if (provider === "gemini") {
    return await callGemini(prompt, imageData, env);
  }

  if (provider === "openai") {
    return await callOpenAI(prompt, imageData, env);
  }

  return json({ error: "Unsupported AI provider." }, 400);
}

async function callGemini(prompt, image, env) {
  if (!env.GEMINI_API_KEY) {
    return json({ error: "Gemini API key is not configured." }, 503);
  }

  const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const parts = [{ text: prompt }];

  if (image) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.base64
      }
    });
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048
        }
      })
    }
  );

  const result = await response.json();

  if (!response.ok) {
    return json({
      error: result.error?.message || "Gemini request failed."
    }, response.status);
  }

  const reply = result.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("");

  return json({ reply: reply || "No response received." });
}

async function callOpenAI(prompt, image, env) {
  if (!env.OPENAI_API_KEY) {
    return json({ error: "OpenAI API key is not configured." }, 503);
  }

  const baseUrl = (
    env.OPENAI_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");

  const model = env.OPENAI_MODEL || "gpt-4o-mini";

  let content = prompt;

  if (image) {
    content = [
      { type: "text", text: prompt },
      {
        type: "image_url",
        image_url: {
          url: `data:${image.mimeType};base64,${image.base64}`
        }
      }
    ];
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content }],
      temperature: 0.7,
      max_tokens: 2048
    })
  });

  const result = await response.json();

  if (!response.ok) {
    return json({
      error: result.error?.message || "OpenAI request failed."
    }, response.status);
  }

  const reply = result.choices?.[0]?.message?.content;

  return json({ reply: reply || "No response received." });
}
