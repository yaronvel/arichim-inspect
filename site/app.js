const config = window.ARICHIM_CONFIG || {};
const apiBase = (config.apiBase || "").replace(/\/$/, "");

const chatLog = document.getElementById("chat-log");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const quoteBox = document.getElementById("quote-box");
const contactBox = document.getElementById("contact-box");
const contactForm = document.getElementById("contact-form");
const declineBtn = document.getElementById("decline-contact");

const state = {
  visitorId: getOrCreateId("arichim_visitor_id"),
  sessionId: getOrCreateId("arichim_session_id", true),
  conversationId: getOrCreateId("arichim_conversation_id", true),
  messages: [],
  busy: false,
  quote: null,
};

function getOrCreateId(key, sessionScoped) {
  const store = sessionScoped ? sessionStorage : localStorage;
  let value = store.getItem(key);
  if (!value) {
    value = crypto.randomUUID();
    store.setItem(key, value);
  }
  return value;
}

function utmParams() {
  const params = new URLSearchParams(location.search);
  return {
    utm_source: params.get("utm_source"),
    utm_medium: params.get("utm_medium"),
    utm_campaign: params.get("utm_campaign"),
    utm_content: params.get("utm_content"),
    utm_term: params.get("utm_term"),
  };
}

async function api(path, body) {
  const response = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "request_failed");
  }
  return data;
}

function addBubble(role, text) {
  const bubble = document.createElement("div");
  bubble.className = `bubble ${role === "user" ? "user" : "bot"}`;
  bubble.textContent = text;
  chatLog.appendChild(bubble);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function setBusy(busy) {
  state.busy = busy;
  chatInput.disabled = busy;
}

function showQuote(quote) {
  state.quote = quote;
  quoteBox.classList.remove("hidden");
  quoteBox.innerHTML = `<strong>הצעת מחיר ראשונית: ${quote.amount_nis.toLocaleString("he-IL")} ₪</strong><div class="muted">${quote.summary}</div>`;
  contactBox.classList.remove("hidden");
}

async function trackVisit() {
  try {
    await api("/api/visit", {
      visitor_id: state.visitorId,
      session_id: state.sessionId,
      path: location.pathname,
      referrer: document.referrer || "",
      landing_url: location.href,
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen: `${screen.width}x${screen.height}`,
      ...utmParams(),
    });
  } catch (error) {
    console.warn("visit tracking unavailable", error);
  }
}

async function sendMessage(text) {
  if (!text || state.busy) return;
  addBubble("user", text);
  state.messages.push({ role: "user", content: text });
  chatInput.value = "";
  setBusy(true);
  addBubble("bot", "בודק את הפרטים...");
  const pending = chatLog.lastElementChild;

  try {
    const data = await api("/api/chat", {
      visitor_id: state.visitorId,
      session_id: state.sessionId,
      conversation_id: state.conversationId,
      messages: state.messages,
    });
    pending.remove();
    addBubble("bot", data.reply);
    state.messages.push({ role: "assistant", content: data.reply });
    if (data.quote) showQuote(data.quote);
  } catch (error) {
    pending.remove();
    addBubble("bot", "לא הצלחתי להתחבר לשירות כרגע. נסו שוב בעוד רגע.");
  } finally {
    setBusy(false);
    chatInput.focus();
  }
}

chatForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(chatInput.value.trim());
});

contactForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(contactForm);
  try {
    await api("/api/contact", {
      visitor_id: state.visitorId,
      session_id: state.sessionId,
      conversation_id: state.conversationId,
      name: String(form.get("name") || "").trim(),
      phone: String(form.get("phone") || "").trim(),
      email: String(form.get("email") || "").trim(),
    });
    contactBox.innerHTML = "<strong>תודה. קיבלנו את הפרטים ונחזור אליכם.</strong>";
  } catch (error) {
    contactBox.insertAdjacentHTML("beforeend", "<p>השליחה נכשלה. נסו שוב.</p>");
  }
});

declineBtn?.addEventListener("click", async () => {
  try {
    await api("/api/decline", {
      visitor_id: state.visitorId,
      session_id: state.sessionId,
      conversation_id: state.conversationId,
    });
  } catch (error) {
    console.warn(error);
  }
  contactBox.innerHTML = "<strong>בסדר גמור. אפשר לחזור לצ'אט בכל שלב.</strong>";
});

async function bootChat() {
  addBubble("bot", "שלום, אני העוזר של בדק־רחף. אפשר לקבל הצעת מחיר אוטומטית לבדיקת אריחים וחיפוי חיצוני. באיזו עיר נמצא הבניין?");
  state.messages.push({
    role: "assistant",
    content: "שלום, אני העוזר של בדק־רחף. אפשר לקבל הצעת מחיר אוטומטית לבדיקת אריחים וחיפוי חיצוני. באיזו עיר נמצא הבניין?",
  });
}

trackVisit();
bootChat();
