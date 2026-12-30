
"use strict";

/* =========================================================
   NEXUS AI — TASK MANAGEMENT ENGINE
   Version: 7.0.0
   Cloudflare Pages Functions + D1
========================================================= */

const VERSION = "7.0.0";

const STATUSES = [
  "pending",
  "in_progress",
  "paused",
  "completed",
  "failed",
  "cancelled"
];

const PRIORITIES = ["low", "medium", "high", "urgent"];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function getOwner(request, env) {
  const expected = String(env.SAMANTHA_ACCESS_CODE || "").trim();
  const supplied =
    request.headers.get("X-Nexus-Access") ||
    request.headers.get("X-Samantha-Access") ||
    "";

  if (!expected || !supplied || !constantTimeEqual(supplied, expected)) {
    return null;
  }

  const bytes = new TextEncoder().encode(supplied);
  const hash = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}


function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  const size = Math.max(left.length, right.length);
  for (let i = 0; i < size; i++) {
    diff |= (left[i] || 0) ^ (right[i] || 0);
  }
  return diff === 0;
}

async function readBodyLimited(request, maxBytes) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    const error = new Error("REQUEST_TOO_LARGE");
    error.code = "REQUEST_TOO_LARGE";
    throw error;
  }
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        const error = new Error("REQUEST_TOO_LARGE");
        error.code = "REQUEST_TOO_LARGE";
        throw error;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function parseJsonBody(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function makeId() {
  return crypto.randomUUID();
}

function eventStatement(db, taskId, type, details = "") {
  return db.prepare(`
    INSERT INTO nexus_task_events
    (id, task_id, event_type, details)
    VALUES (?, ?, ?, ?)
  `).bind(makeId(), taskId, type, details);
}

async function getTask(db, ownerId, id) {
  return db.prepare(`
    SELECT *
    FROM nexus_tasks
    WHERE id = ? AND owner_id = ?
  `).bind(id, ownerId).first();
}

async function handleRequest(request, env) {
  if (!env.DB) {
    return json({
      success: false,
      error: "D1_DATABASE_NOT_CONFIGURED"
    }, 503);
  }

  const ownerId = await getOwner(request, env);

  if (!ownerId) {
    return json({
      success: false,
      error: "ACCESS_DENIED"
    }, 401);
  }

  const db = env.DB;
  const url = new URL(request.url);
  const method = request.method;

  if (!["GET", "POST", "PATCH", "DELETE"].includes(method)) {
    return json({ success: false, error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(contentLength) && contentLength > 64_000) {
    return json({ success: false, error: "REQUEST_TOO_LARGE" }, 413);
  }

  if (method !== "GET" && method !== "DELETE") {
    const contentType = request.headers.get("Content-Type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return json({ success: false, error: "JSON_REQUIRED" }, 415);
    }
  }

  if (method === "GET") {
    const id = url.searchParams.get("id");

    if (id) {
      const task = await getTask(db, ownerId, id);

      if (!task) {
        return json({ success: false, error: "TASK_NOT_FOUND" }, 404);
      }

      const steps = await db.prepare(`
        SELECT * FROM nexus_task_steps
        WHERE task_id = ?
        ORDER BY position ASC
      `).bind(id).all();

      return json({
        success: true,
        task,
        steps: steps.results || [],
        version: VERSION
      });
    }

    const status = url.searchParams.get("status");

    let query = `
      SELECT * FROM nexus_tasks
      WHERE owner_id = ?
    `;

    const bindings = [ownerId];

    if (status) {
      if (!STATUSES.includes(status)) {
        return json({ success: false, error: "INVALID_STATUS" }, 400);
      }

      query += " AND status = ?";
      bindings.push(status);
    }

    query += " ORDER BY created_at DESC LIMIT 100";

    const result = await db.prepare(query).bind(...bindings).all();

    return json({
      success: true,
      tasks: result.results || [],
      count: (result.results || []).length,
      version: VERSION
    });
  }

  if (method === "POST") {
    let body;
    try {
      body = parseJsonBody(await readBodyLimited(request, 64_000));
    } catch (error) {
      return json({
        success: false,
        error: error?.code === "REQUEST_TOO_LARGE"
          ? "REQUEST_TOO_LARGE"
          : "REQUEST_BODY_READ_FAILED"
      }, error?.code === "REQUEST_TOO_LARGE" ? 413 : 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ success: false, error: "INVALID_JSON" }, 400);
    }

    if (body.action !== undefined && typeof body.action !== "string") {
      return json({ success: false, error: "INVALID_ACTION" }, 400);
    }

    const action = body.action || "create";

    if (action === "create") {
      if (
        typeof body.title !== "string" ||
        (body.description !== undefined && typeof body.description !== "string") ||
        (body.priority !== undefined && typeof body.priority !== "string")
      ) {
        return json({ success: false, error: "INVALID_TASK_FIELDS" }, 400);
      }

      const title = body.title.trim();
      const description = (body.description || "").trim();
      const priority = body.priority || "medium";
      const dueAt = body.due_at === undefined ? null : body.due_at;

      if (dueAt !== null && (typeof dueAt !== "string" || dueAt.length > 64 || Number.isNaN(Date.parse(dueAt)))) {
        return json({ success: false, error: "INVALID_DUE_DATE" }, 400);
      }

      if (!title || title.length > 200) {
        return json({ success: false, error: "INVALID_TITLE" }, 400);
      }

      if (!PRIORITIES.includes(priority)) {
        return json({ success: false, error: "INVALID_PRIORITY" }, 400);
      }

      if (description.length > 5000) {
        return json({ success: false, error: "DESCRIPTION_TOO_LONG" }, 400);
      }

      const id = makeId();

      await db.batch([
        db.prepare(`
          INSERT INTO nexus_tasks
          (id, owner_id, title, description, priority, due_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).bind(id, ownerId, title, description, priority, dueAt),
        eventStatement(db, id, "created", title)
      ]);

      return json({
        success: true,
        message: "TASK_CREATED",
        task: await getTask(db, ownerId, id),
        version: VERSION
      }, 201);
    }

    if (typeof body.id !== "string" || !body.id.trim()) {
      return json({ success: false, error: "TASK_ID_REQUIRED" }, 400);
    }
    const id = body.id.trim();

    const task = await getTask(db, ownerId, id);

    if (!task) {
      return json({ success: false, error: "TASK_NOT_FOUND" }, 404);
    }

    const actions = {
      pause: "paused",
      resume: "in_progress",
      complete: "completed",
      cancel: "cancelled",
      start: "in_progress"
    };

    const newStatus = Object.prototype.hasOwnProperty.call(actions, action)
      ? actions[action]
      : null;

    if (!newStatus) {
      return json({ success: false, error: "INVALID_ACTION" }, 400);
    }

    await db.batch([
      db.prepare(`
        UPDATE nexus_tasks
        SET status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND owner_id = ?
      `).bind(newStatus, id, ownerId),
      eventStatement(db, id, action)
    ]);

    return json({
      success: true,
      message: "TASK_UPDATED",
      task: await getTask(db, ownerId, id),
      version: VERSION
    });
  }

  if (method === "PATCH") {
    let body;
    try {
      body = parseJsonBody(await readBodyLimited(request, 64_000));
    } catch (error) {
      return json({
        success: false,
        error: error?.code === "REQUEST_TOO_LARGE"
          ? "REQUEST_TOO_LARGE"
          : "REQUEST_BODY_READ_FAILED"
      }, error?.code === "REQUEST_TOO_LARGE" ? 413 : 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ success: false, error: "INVALID_JSON" }, 400);
    }

    if (typeof body.id !== "string" || !body.id.trim()) {
      return json({ success: false, error: "TASK_ID_REQUIRED" }, 400);
    }
    const id = body.id.trim();

    const task = await getTask(db, ownerId, id);

    if (!task) {
      return json({ success: false, error: "TASK_NOT_FOUND" }, 404);
    }

    const fields = [];
    const values = [];

    if (body.title !== undefined) {
      if (typeof body.title !== "string") {
        return json({ success: false, error: "INVALID_TITLE" }, 400);
      }
      const title = body.title.trim();
      if (!title || title.length > 200) {
        return json({ success: false, error: "INVALID_TITLE" }, 400);
      }
      fields.push("title = ?");
      values.push(title);
    }

    if (body.description !== undefined) {
      if (typeof body.description !== "string") {
        return json({ success: false, error: "INVALID_DESCRIPTION" }, 400);
      }
      const description = body.description;
      if (description.length > 5000) {
        return json({ success: false, error: "DESCRIPTION_TOO_LONG" }, 400);
      }
      fields.push("description = ?");
      values.push(description);
    }

    if (body.priority !== undefined) {
      if (!PRIORITIES.includes(body.priority)) {
        return json({ success: false, error: "INVALID_PRIORITY" }, 400);
      }
      fields.push("priority = ?");
      values.push(body.priority);
    }

    if (body.status !== undefined) {
      if (!STATUSES.includes(body.status)) {
        return json({ success: false, error: "INVALID_STATUS" }, 400);
      }
      fields.push("status = ?");
      values.push(body.status);
    }

    if (body.due_at !== undefined) {
      if (body.due_at !== null && (typeof body.due_at !== "string" || body.due_at.length > 64 || Number.isNaN(Date.parse(body.due_at)))) {
        return json({ success: false, error: "INVALID_DUE_DATE" }, 400);
      }
      fields.push("due_at = ?");
      values.push(body.due_at || null);
    }

    if (!fields.length) {
      return json({ success: false, error: "NO_VALID_FIELDS" }, 400);
    }

    fields.push("updated_at = CURRENT_TIMESTAMP");

    await db.batch([
      db.prepare(`
        UPDATE nexus_tasks
        SET ${fields.join(", ")}
        WHERE id = ? AND owner_id = ?
      `).bind(...values, id, ownerId),
      eventStatement(db, id, "updated")
    ]);

    return json({
      success: true,
      task: await getTask(db, ownerId, id),
      version: VERSION
    });
  }

  if (method === "DELETE") {
    const id = url.searchParams.get("id");

    if (!id) {
      return json({ success: false, error: "TASK_ID_REQUIRED" }, 400);
    }

    const task = await getTask(db, ownerId, id);

    if (!task) {
      return json({ success: false, error: "TASK_NOT_FOUND" }, 404);
    }

    await db.prepare(`
      DELETE FROM nexus_tasks
      WHERE id = ? AND owner_id = ?
    `).bind(id, ownerId).run();

    return json({
      success: true,
      message: "TASK_DELETED",
      version: VERSION
    });
  }

  return json({
    success: false,
    error: "METHOD_NOT_ALLOWED"
  }, 405);
}

export async function onRequest(context) {
  try {
    return await handleRequest(context.request, context.env);
  } catch (error) {
    return json({
      success: false,
      error: "INTERNAL_SERVER_ERROR"
    }, 500);
  }
}
