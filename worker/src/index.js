import { ADMIN_HTML } from "./admin.js";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS visits (
    id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, session_id TEXT NOT NULL, ts TEXT NOT NULL,
    path TEXT, referrer TEXT, landing_url TEXT, utm_source TEXT, utm_medium TEXT, utm_campaign TEXT,
    utm_content TEXT, utm_term TEXT, user_agent TEXT, language TEXT, timezone TEXT, screen TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, session_id TEXT NOT NULL, ts TEXT NOT NULL,
    type TEXT NOT NULL, payload TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, session_id TEXT NOT NULL, started_at TEXT NOT NULL,
    updated_at TEXT NOT NULL, messages_json TEXT NOT NULL, extracted_json TEXT, quote_nis INTEGER,
    quote_breakdown TEXT, contact_requested INTEGER DEFAULT 0, contact_declined INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY, conversation_id TEXT, visitor_id TEXT NOT NULL, session_id TEXT NOT NULL,
    ts TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, email TEXT NOT NULL, notes TEXT
  )`,
];

const SYSTEM_PROMPT = `אתה העוזר של בדק־רחף, שירות ישראלי לבדיקת אריחים וחיפוי חיצוני בבנייני מגורים.
השירות משלב רחפן ובינה מלאכותית, ולכן המחיר נמוך מבדיקה מסורתית עם פיגומים.
דבר רק בעברית, בקיצור ובנימוס.

המטרה: לאסוף פרטים ולהפיק הצעת מחיר אוטומטית.
שאל שאלה אחת בכל פעם, לפי הסדר אם חסר מידע:
1. עיר
2. גיל הבניין בשנים
3. מספר קומות
4. כמה חזיתות צריך לבדוק
5. סוג החיפוי (אבן, קרמיקה, פסיפס, טיח, אחר)
6. לוח זמנים רצוי
7. האם ידוע על נפילת אריחים, סדקים או רטיבות

אל תמציא מחיר בעצמך.
כשיש לך את כל הפרטים, קרא לכלי calculate_quote.
אחרי שהכלי מחזיר מחיר, הצג אותו בשקלים, הסבר שזו הערכה ראשונית, ושאל אם המשתמש רוצה שניצור קשר.
אם חסר רק פרט אחד, בקש אותו.
אל תבקש טלפון או אימייל בצ'אט. אם המשתמש רוצה קשר, הפנה אותו לטופס השם, הטלפון והאימייל שמופיע ליד הצ'אט.`;

const TOOLS = [
  {
    type: "function",
    function: {
      name: "calculate_quote",
      description: "Calculate a first price offer after all building details were collected.",
      parameters: {
        type: "object",
        properties: {
          city: { type: "string" },
          building_age_years: { type: "number" },
          floors: { type: "number" },
          facades: { type: "number" },
          cladding_type: { type: "string" },
          timeline: { type: "string" },
          known_issues: { type: "string" },
        },
        required: ["city", "building_age_years", "floors", "facades", "cladding_type", "timeline"],
      },
    },
  },
];

const hits = new Map();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === "http:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    if (request.method === "OPTIONS") return cors(request, env, new Response(null, { status: 204 }));

    try {
      await ensureSchema(env.DB);

      if ((url.pathname === "/admin" || url.pathname === "/admin/") && (request.method === "GET" || request.method === "HEAD")) {
        return new Response(request.method === "HEAD" ? null : ADMIN_HTML, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }

      if (url.pathname === "/api/admin/stats" && request.method === "GET") {
        if (!isAdmin(request, env)) return json(request, env, { error: "unauthorized" }, 401);
        return json(request, env, await adminStats(env.DB));
      }

      if (request.method !== "POST") {
        if (env.ASSETS) return env.ASSETS.fetch(request);
        return json(request, env, { error: "not_found" }, 404);
      }
      if (rateLimited(request)) return json(request, env, { error: "rate_limited" }, 429);

      const body = await request.json();

      if (url.pathname === "/api/visit") return json(request, env, await saveVisit(request, env, body));
      if (url.pathname === "/api/event") return json(request, env, await saveEvent(env, body));
      if (url.pathname === "/api/chat") return json(request, env, await handleChat(env, body));
      if (url.pathname === "/api/contact") return json(request, env, await saveContact(env, body));
      if (url.pathname === "/api/decline") return json(request, env, await declineContact(env, body));

      return json(request, env, { error: "not_found" }, 404);
    } catch (error) {
      return json(request, env, { error: "server_error", detail: String(error.message || error) }, 500);
    }
  },
};

async function ensureSchema(db) {
  for (const statement of SCHEMA) {
    await db.prepare(statement).run();
  }
  try {
    await db.prepare(`ALTER TABLE contacts ADD COLUMN phone TEXT`).run();
  } catch {
    // Column already exists on databases created before phone collection.
  }
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const allowOrigin =
    allowed.includes(origin) || origin.endsWith(".github.io")
      ? origin
      : allowed[0] || "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

function cors(request, env, response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(request, env))) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

function json(request, env, data, status = 200) {
  return cors(
    request,
    env,
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    })
  );
}

function rateLimited(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const now = Date.now();
  const windowMs = 60_000;
  const current = hits.get(ip) || [];
  const recent = current.filter((ts) => now - ts < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 80;
}

function isAdmin(request, env) {
  const header = request.headers.get("Authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "");
  return Boolean(env.ADMIN_TOKEN) && token === env.ADMIN_TOKEN;
}

function nowIso() {
  return new Date().toISOString();
}

function id() {
  return crypto.randomUUID();
}

function clip(value, max = 500) {
  return String(value || "").slice(0, max);
}

async function saveVisit(request, env, body) {
  await env.DB.prepare(
    `INSERT INTO visits (
      id, visitor_id, session_id, ts, path, referrer, landing_url, utm_source, utm_medium,
      utm_campaign, utm_content, utm_term, user_agent, language, timezone, screen
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id(),
      clip(body.visitor_id, 80),
      clip(body.session_id, 80),
      nowIso(),
      clip(body.path, 200),
      clip(body.referrer, 500),
      clip(body.landing_url, 500),
      clip(body.utm_source, 120),
      clip(body.utm_medium, 120),
      clip(body.utm_campaign, 120),
      clip(body.utm_content, 120),
      clip(body.utm_term, 120),
      clip(request.headers.get("User-Agent"), 300),
      clip(body.language, 40),
      clip(body.timezone, 80),
      clip(body.screen, 40)
    )
    .run();
  return { ok: true };
}

async function saveEvent(env, body) {
  await env.DB.prepare(
    `INSERT INTO events (id, visitor_id, session_id, ts, type, payload) VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(id(), clip(body.visitor_id, 80), clip(body.session_id, 80), nowIso(), clip(body.type, 80), JSON.stringify(body.payload || {}))
    .run();
  return { ok: true };
}

function calculateQuote(input) {
  const floors = Math.max(1, Number(input.floors) || 4);
  const facades = Math.max(1, Number(input.facades) || 4);
  const age = Math.max(0, Number(input.building_age_years) || 0);
  const cladding = String(input.cladding_type || "");
  const timeline = String(input.timeline || "");
  const issues = String(input.known_issues || "");

  let amount = 790;
  const lines = ["בסיס סריקת רחפן וניתוח AI: 790 ₪"];

  if (floors > 4) {
    const extra = (floors - 4) * 70;
    amount += extra;
    lines.push(`תוספת קומות מעל 4: ${extra} ₪`);
  }
  if (floors > 9) {
    const extra = (floors - 9) * 40;
    amount += extra;
    lines.push(`תוספת בניין גבוה: ${extra} ₪`);
  }
  if (facades > 2) {
    const extra = (facades - 2) * 90;
    amount += extra;
    lines.push(`תוספת חזיתות: ${extra} ₪`);
  }
  if (age >= 40) {
    amount += 220;
    lines.push("תוספת בניין בן 40+: 220 ₪");
  } else if (age >= 20) {
    amount += 120;
    lines.push("תוספת בניין בן 20+: 120 ₪");
  }
  if (/אבן|שיש|stone/i.test(cladding)) {
    amount += 80;
    lines.push("תוספת חיפוי אבן: 80 ₪");
  }
  if (/דחוף|השבוע|מיידי|יומיים|3 ימים|שלושה ימים/.test(timeline)) {
    amount += 180;
    lines.push("תוספת לוח זמנים דחוף: 180 ₪");
  }
  if (/נפיל|נפל|מסוכן|רופף|רופפים/.test(issues)) {
    amount += 90;
    lines.push("תוספת ממצא ידוע של אריחים רופפים: 90 ₪");
  }

  amount = Math.round(amount / 10) * 10;
  return {
    amount_nis: amount,
    summary: lines.join(" · "),
    breakdown: lines,
    inputs: input,
  };
}

async function upsertConversation(env, body, messages, extra = {}) {
  const existing = await env.DB.prepare(`SELECT id, started_at FROM conversations WHERE id = ?`)
    .bind(body.conversation_id)
    .first();
  const ts = nowIso();
  if (!existing) {
    await env.DB.prepare(
      `INSERT INTO conversations (
        id, visitor_id, session_id, started_at, updated_at, messages_json, extracted_json, quote_nis, quote_breakdown
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        clip(body.conversation_id, 80),
        clip(body.visitor_id, 80),
        clip(body.session_id, 80),
        ts,
        ts,
        JSON.stringify(messages),
        extra.extracted ? JSON.stringify(extra.extracted) : null,
        extra.quote?.amount_nis || null,
        extra.quote ? JSON.stringify(extra.quote) : null
      )
      .run();
    return;
  }

  await env.DB.prepare(
    `UPDATE conversations
     SET updated_at = ?, messages_json = ?, extracted_json = COALESCE(?, extracted_json),
         quote_nis = COALESCE(?, quote_nis), quote_breakdown = COALESCE(?, quote_breakdown)
     WHERE id = ?`
  )
    .bind(
      ts,
      JSON.stringify(messages),
      extra.extracted ? JSON.stringify(extra.extracted) : null,
      extra.quote?.amount_nis || null,
      extra.quote ? JSON.stringify(extra.quote) : null,
      clip(body.conversation_id, 80)
    )
    .run();
}

async function handleChat(env, body) {
  const incoming = Array.isArray(body.messages) ? body.messages.slice(-24) : [];
  const messages = incoming
    .filter((item) => item && (item.role === "user" || item.role === "assistant") && item.content)
    .map((item) => ({ role: item.role, content: clip(item.content, 2000) }));

  if (!messages.length) return { error: "missing_messages" };

  let reply;
  let quote = null;
  let extracted = null;

  if (env.VENICE_API_KEY) {
    const result = await veniceChat(env, messages);
    reply = result.reply;
    quote = result.quote;
    extracted = result.extracted;
  } else {
    const result = scriptedChat(messages);
    reply = result.reply;
    quote = result.quote;
    extracted = result.extracted;
  }

  const stored = [...messages, { role: "assistant", content: reply }];
  await upsertConversation(env, body, stored, { quote, extracted });
  await saveEvent(env, {
    visitor_id: body.visitor_id,
    session_id: body.session_id,
    type: quote ? "quote_issued" : "chat_turn",
    payload: { conversation_id: body.conversation_id, quote_nis: quote?.amount_nis || null },
  });

  return { reply, quote };
}

async function veniceChat(env, messages) {
  const payloadMessages = [{ role: "system", content: SYSTEM_PROMPT }, ...messages];
  let quote = null;
  let extracted = null;

  for (let i = 0; i < 3; i += 1) {
    const response = await fetch("https://api.venice.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.VENICE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.VENICE_MODEL || "default",
        temperature: 0.3,
        max_tokens: 500,
        messages: payloadMessages,
        tools: TOOLS,
        venice_parameters: { include_venice_system_prompt: false },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || `venice_${response.status}`);
    }

    const choice = data.choices?.[0]?.message || {};
    if (choice.tool_calls?.length) {
      payloadMessages.push(choice);
      for (const call of choice.tool_calls) {
        let args = {};
        try {
          args = JSON.parse(call.function?.arguments || "{}");
        } catch {
          args = {};
        }
        if (call.function?.name === "calculate_quote") {
          quote = calculateQuote(args);
          extracted = args;
        }
        payloadMessages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(quote || { error: "unknown_tool" }),
        });
      }
      continue;
    }

    return {
      reply: clip(choice.content || "אפשר לחזור על הפרטים?", 2000),
      quote,
      extracted,
    };
  }

  return {
    reply: quote
      ? `הצעת המחיר הראשונית היא ${quote.amount_nis} ₪. האם תרצו שניצור קשר?`
      : "אפשר להמשיך עם הפרטים הבאים?",
    quote,
    extracted,
  };
}

function scriptedChat(messages) {
  const userTurns = messages.filter((item) => item.role === "user").map((item) => item.content);
  const questions = [
    "בן כמה שנים הבניין בערך?",
    "כמה קומות יש בבניין?",
    "כמה חזיתות צריך לבדוק?",
    "מה סוג החיפוי: אבן, קרמיקה, פסיפס או טיח?",
    "מה לוח הזמנים הרצוי לבדיקה?",
    "האם ידוע על נפילת אריחים, סדקים או רטיבות?",
  ];

  if (userTurns.length <= questions.length) {
    return { reply: questions[userTurns.length - 1] || questions[0], quote: null, extracted: null };
  }

  const extracted = {
    city: userTurns[0],
    building_age_years: parseNumber(userTurns[1]),
    floors: parseNumber(userTurns[2]),
    facades: parseNumber(userTurns[3]),
    cladding_type: userTurns[4],
    timeline: userTurns[5],
    known_issues: userTurns[6] || "",
  };
  const quote = calculateQuote(extracted);
  return {
    reply: `לפי הפרטים, הצעת המחיר הראשונית לבדיקת האריחים והחיפוי ב${extracted.city} היא ${quote.amount_nis} ₪. זו הערכה ראשונית. האם תרצו שניצור קשר?`,
    quote,
    extracted,
  };
}

function parseNumber(text) {
  const match = String(text || "").match(/\d+/);
  return match ? Number(match[0]) : 0;
}

async function saveContact(env, body) {
  const name = clip(body.name, 80);
  const phone = clip(body.phone, 40);
  const email = clip(body.email, 120);
  const phoneDigits = phone.replace(/\D/g, "");
  if (!name || !email || !email.includes("@") || phoneDigits.length < 9) {
    throw new Error("invalid_contact");
  }
  await env.DB.prepare(
    `INSERT INTO contacts (id, conversation_id, visitor_id, session_id, ts, name, phone, email, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id(), clip(body.conversation_id, 80), clip(body.visitor_id, 80), clip(body.session_id, 80), nowIso(), name, phone, email, clip(body.notes, 500))
    .run();
  await env.DB.prepare(`UPDATE conversations SET contact_requested = 1, updated_at = ? WHERE id = ?`)
    .bind(nowIso(), clip(body.conversation_id, 80))
    .run();
  await saveEvent(env, {
    visitor_id: body.visitor_id,
    session_id: body.session_id,
    type: "contact_requested",
    payload: { conversation_id: body.conversation_id, email, phone },
  });
  return { ok: true };
}

async function declineContact(env, body) {
  await env.DB.prepare(`UPDATE conversations SET contact_declined = 1, updated_at = ? WHERE id = ?`)
    .bind(nowIso(), clip(body.conversation_id, 80))
    .run();
  await saveEvent(env, {
    visitor_id: body.visitor_id,
    session_id: body.session_id,
    type: "contact_declined",
    payload: { conversation_id: body.conversation_id },
  });
  return { ok: true };
}

async function adminStats(db) {
  const unique = await db.prepare(`SELECT COUNT(DISTINCT visitor_id) AS n FROM visits`).first();
  const visits = await db.prepare(`SELECT COUNT(*) AS n FROM visits`).first();
  const conversations = await db.prepare(`SELECT COUNT(*) AS n FROM conversations`).first();
  const quotes = await db.prepare(`SELECT COUNT(*) AS n FROM conversations WHERE quote_nis IS NOT NULL`).first();
  const contacts = await db.prepare(`SELECT COUNT(*) AS n FROM contacts`).first();
  const declined = await db.prepare(`SELECT COUNT(*) AS n FROM conversations WHERE contact_declined = 1`).first();
  const today = nowIso().slice(0, 10);
  const conversationsToday = await db
    .prepare(`SELECT COUNT(*) AS n FROM conversations WHERE updated_at LIKE ?`)
    .bind(`${today}%`)
    .first();

  const referrers = await db
    .prepare(
      `SELECT CASE WHEN referrer IS NULL OR referrer = '' THEN '' ELSE referrer END AS referrer, COUNT(*) AS count
       FROM visits GROUP BY 1 ORDER BY count DESC LIMIT 20`
    )
    .all();
  const contactRows = await db.prepare(`SELECT ts, name, phone, email FROM contacts ORDER BY ts DESC LIMIT 100`).all();
  const conversationRows = await db
    .prepare(
      `SELECT updated_at, quote_nis, contact_requested, contact_declined, messages_json
       FROM conversations ORDER BY updated_at DESC LIMIT 100`
    )
    .all();

  const contactRate = quotes.n ? `${Math.round((contacts.n / quotes.n) * 100)}%` : "0%";

  return {
    totals: {
      unique_visitors: unique.n,
      visits: visits.n,
      conversations: conversations.n,
      quotes: quotes.n,
      contacts: contacts.n,
      declined: declined.n,
      contact_rate: contactRate,
      conversations_today: conversationsToday.n,
    },
    referrers: referrers.results || [],
    contacts: contactRows.results || [],
    conversations: conversationRows.results || [],
  };
}
