export const ADMIN_HTML = `<!DOCTYPE html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>סטטיסטיקות | בדק־רחף</title>
    <link href="https://fonts.googleapis.com/css2?family=Assistant:wght@400;700&family=Frank+Ruhl+Libre:wght@700&display=swap" rel="stylesheet" />
    <style>
      body { margin: 0; font-family: Assistant, sans-serif; background: #f6f1e8; color: #1b1713; }
      .wrap { width: min(1180px, calc(100% - 32px)); margin: 32px auto 60px; }
      h1,h2 { font-family: "Frank Ruhl Libre", serif; }
      .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 18px 0 28px; }
      .stat, .panel { background: white; border-radius: 18px; padding: 16px; border: 1px solid rgba(27,23,19,.12); }
      .stat b { display: block; font-size: 1.8rem; font-family: "Frank Ruhl Libre", serif; }
      .panel { overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; background: white; }
      th, td { text-align: right; padding: 10px 12px; border-bottom: 1px solid rgba(27,23,19,.12); vertical-align: top; overflow-wrap: anywhere; }
      input, button { font: inherit; padding: 10px 12px; border-radius: 999px; border: 1px solid rgba(27,23,19,.12); }
      button { background: #c2562a; color: white; border: 0; cursor: pointer; }
      .convo { white-space: pre-wrap; color: #5f564c; font-size: .92rem; }
      .hidden { display: none; }
      @media (max-width: 900px) { .stats { grid-template-columns: 1fr 1fr; } }
    </style>
  </head>
  <body>
    <div class="wrap">
      <h1>לוח סטטיסטיקות</h1>
      <form id="login" class="panel">
        <p>הזינו את סיסמת המנהל כדי לראות מבקרים, מקורות הגעה ושיחות מלאות.</p>
        <input id="token" type="password" placeholder="ADMIN_TOKEN" />
        <button type="submit">כניסה</button>
      </form>
      <div id="app" class="hidden">
        <div class="stats" id="stats"></div>
        <div class="panel">
          <h2>מקורות הגעה</h2>
          <table><thead><tr><th>מקור</th><th>ביקורים</th></tr></thead><tbody id="refs"></tbody></table>
        </div>
        <div class="panel" style="margin-top:16px">
          <h2>פניות ליצירת קשר</h2>
          <table><thead><tr><th>זמן</th><th>שם</th><th>טלפון</th><th>אימייל</th></tr></thead><tbody id="contacts"></tbody></table>
        </div>
        <div class="panel" style="margin-top:16px">
          <h2>שיחות צ'אט</h2>
          <table><thead><tr><th>עודכן</th><th>מחיר</th><th>קשר</th><th>שיחה</th></tr></thead><tbody id="convos"></tbody></table>
        </div>
      </div>
    </div>
    <script>
      const login = document.getElementById("login");
      const app = document.getElementById("app");
      login.addEventListener("submit", async (event) => {
        event.preventDefault();
        const token = document.getElementById("token").value;
        const res = await fetch("/api/admin/stats", { headers: { Authorization: "Bearer " + token } });
        if (!res.ok) { alert("סיסמה שגויה"); return; }
        const data = await res.json();
        sessionStorage.setItem("admin_token", token);
        login.classList.add("hidden");
        app.classList.remove("hidden");
        document.getElementById("stats").innerHTML = [
          ["מבקרים ייחודיים", data.totals.unique_visitors],
          ["ביקורים", data.totals.visits],
          ["שיחות", data.totals.conversations],
          ["הצעות מחיר", data.totals.quotes],
          ["ביקשו קשר", data.totals.contacts],
          ["סירבו לקשר", data.totals.declined],
          ["שיעור פנייה", data.totals.contact_rate],
          ["שיחות היום", data.totals.conversations_today],
        ].map(([label, value]) => '<div class="stat"><span>' + label + '</span><b>' + value + '</b></div>').join("");
        document.getElementById("refs").innerHTML = data.referrers.map((row) => "<tr><td>" + (row.referrer || "ישיר / לא ידוע") + "</td><td>" + row.count + "</td></tr>").join("");
        document.getElementById("contacts").innerHTML = data.contacts.map((row) => "<tr><td>" + row.ts + "</td><td>" + row.name + "</td><td>" + (row.phone || "") + "</td><td>" + row.email + "</td></tr>").join("");
        document.getElementById("convos").innerHTML = data.conversations.map((row) => {
          const messages = JSON.parse(row.messages_json || "[]").map((m) => (m.role === "user" ? "גולש: " : "עוזר: ") + m.content).join("\\n");
          return "<tr><td>" + row.updated_at + "</td><td>" + (row.quote_nis || "") + "</td><td>" + (row.contact_requested ? "כן" : row.contact_declined ? "לא" : "") + "</td><td class='convo'>" + messages + "</td></tr>";
        }).join("");
      });
    </script>
  </body>
</html>`;
