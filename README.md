# בדק־רחף

דף נחיתה בעברית לשירות בדיקת אריחים וחיפוי חיצוני בבנייני מגורים. השירות משלב רחפן ובינה מלאכותית, ומציע מחיר נמוך יותר בגלל עלות שטח נמוכה.

האתר עצמו סטטי ומתארח ב־GitHub Pages. הצ'אט, מפתח Venice AI, והסטטיסטיקות רצים ב־Cloudflare Worker כדי שהמפתח לא יהיה ציבורי.

שם המותג כרגע זמני: **בדק־רחף**.

## מה יש באתר

- דף נחיתה בעברית עם הסבר קצר על הרחפן וה־AI
- צ'אט שאוסף עיר, גיל בניין, קומות, חזיתות, סוג חיפוי, לוח זמנים ומפגעים ידועים
- הצעת מחיר אוטומטית, ואז שאלה אם ליצור קשר
- טופס שם, טלפון ואימייל אם הגולש רוצה שיחזרו אליו
- שמירת מבקרים, מפנה, פרמטרי קמפיין, ושיחה מלאה

## הרצה מקומית

```bash
npm run worker:install
cp worker/.dev.vars.example worker/.dev.vars
```

ערכו את `worker/.dev.vars`:

- `VENICE_API_KEY` — מפתח מ־[Venice API settings](https://venice.ai/settings/api)
- `ADMIN_TOKEN` — סיסמה ללוח הסטטיסטיקות

אם המפתח חסר, ה־Worker משתמש בשיחת דמה מקומית כדי שאפשר יהיה לבדוק את הזרימה.

```bash
npm run db:local
npm run dev
```

- האתר: http://127.0.0.1:5173
- הסטטיסטיקות: http://127.0.0.1:8787/admin

## העלאה לאוויר

### 1. GitHub Pages

1. צרו ריפו ב־GitHub בשם `arichim-inspect` ודחפו את הקוד.
2. ב־Settings → Pages בחרו GitHub Actions.
3. אחרי הדחיפה האתר יעלה ל־`https://yaronvel.github.io/arichim-inspect/`.
4. הדומיין הראשי של האתר הוא `https://arichim-inspect.com`.

### 2. Cloudflare Worker

```bash
cd worker
npx wrangler login
npx wrangler d1 create arichim-inspect
```

הדביקו את `database_id` שמתקבל אל `worker/wrangler.toml`.

```bash
npx wrangler d1 execute arichim-inspect --remote --file=schema.sql
npx wrangler secret put VENICE_API_KEY
npx wrangler secret put ADMIN_TOKEN
npx wrangler deploy
```

האתר וה־API רצים יחד על `https://arichim-inspect.com`. לוח הסטטיסטיקות: `https://arichim-inspect.com/admin`.

עדכנו את כתובת ה־Worker ב־`site/config.js`, ואת `ALLOWED_ORIGINS` ב־`wrangler.toml` אם כתובת האתר שונה.

## הערות

- אל תשימו את מפתח Venice בקבצי האתר או ב־GitHub.
- המחירים בקוד הם נוסחה ראשונית ואפשר לשנות אותם ב־`worker/src/index.js`.
- לפני עלייה אמיתית החליפו את שם המותג, פרטי הקשר, ונוסח מדיניות הפרטיות.
