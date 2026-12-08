import express from "express";
import { chromium } from "playwright";

const app = express();
app.use(express.json({ limit: "16kb" }));

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.AUTOMATION_API_KEY;
const USERNAME = process.env.EXAROTON_USERNAME;
const PASSWORD = process.env.EXAROTON_PASSWORD;
const TEST_SERVER_ID = "w7JWUlYg9Luu5cCW";
const TEST_SERVER_URL = `https://exaroton.com/servers/${TEST_SERVER_ID}/`;

let browser;
let context;
let page;
let state = "idle";
let detail = "Браузер ещё не запускался";
let lastCheckedAt = null;

function authorized(req, res, next) {
  const value = req.get("authorization") || "";
  if (!API_KEY || value !== `Bearer ${API_KEY}`) return res.status(401).json({ error: "Unauthorized" });
  next();
}
function publicStatus() {
  return { state, detail, serverId: TEST_SERVER_ID, lastCheckedAt };
}
async function closeBrowser() {
  try { await context?.close(); } catch {}
  try { await browser?.close(); } catch {}
  context = undefined; browser = undefined; page = undefined;
}
async function ensureBrowser() {
  if (browser?.isConnected() && page && !page.isClosed()) return;
  await closeBrowser();
  browser = await chromium.launch({ headless: true });
  context = await browser.newContext();
  page = await context.newPage();
  page.setDefaultTimeout(12000);
}

app.get("/health", (_req, res) => res.json({ ok: true }));
app.get("/status", authorized, (_req, res) => res.json(publicStatus()));

app.post("/login", authorized, async (_req, res) => {
  if (!USERNAME || !PASSWORD) return res.status(503).json({ error: "EXAROTON_USERNAME and EXAROTON_PASSWORD must be configured in Railway variables" });
  if (state === "logging_in") return res.status(409).json({ error: "Login is already running" });

  state = "logging_in";
  detail = "Открываю Exaroton";
  try {
    await ensureBrowser();
    await page.goto("https://exaroton.com/", { waitUntil: "domcontentloaded" });

    if (!page.url().includes("login")) {
      const loginLink = page.getByRole("link", { name: /log ?in|sign ?in|войти/i }).first();
      if (await loginLink.count()) await loginLink.click();
    }
    await page.waitForLoadState("domcontentloaded").catch(() => {});

    const passwordInput = page.locator('input[type="password"]').first();
    await passwordInput.waitFor({ state: "visible", timeout: 20000 });
    const textInputs = page.locator('input:not([type="hidden"]):not([type="password"])');
    const count = await textInputs.count();
    if (!count) throw new Error("Не найдено поле логина Exaroton");
    await textInputs.first().fill(USERNAME);
    await passwordInput.fill(PASSWORD);

    const submit = page.locator('button[type="submit"], input[type="submit"]').first();
    if (await submit.count()) await submit.click();
    else await passwordInput.press("Enter");

    await page.waitForTimeout(2500);
    const currentUrl = page.url();
    const bodyText = (await page.locator("body").innerText().catch(() => "")).slice(0, 5000);
    if (/captcha|verify you are human|robot check/i.test(bodyText)) {
      state = "needs_human";
      detail = "Exaroton запросил CAPTCHA или проверку человека. Автоматизация остановлена.";
      return res.status(409).json({ error: detail, ...publicStatus() });
    }
    if (/two.factor|authenticator|verification code|security code|подтверждени/i.test(bodyText) && !currentUrl.includes("/servers/")) {
      state = "needs_human";
      detail = "Exaroton запросил дополнительное подтверждение входа. Требуется участие пользователя.";
      return res.status(409).json({ error: detail, ...publicStatus() });
    }

    await page.goto(TEST_SERVER_URL, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    const finalUrl = page.url();
    const finalText = (await page.locator("body").innerText().catch(() => "")).slice(0, 5000);
    if (!finalUrl.includes(`/servers/${TEST_SERVER_ID}/`) || /log ?in|sign ?in/i.test(finalText.slice(0, 500))) {
      state = "login_failed";
      detail = "Не удалось подтвердить вход и доступ к тестовому серверу";
      return res.status(401).json({ error: detail, ...publicStatus() });
    }

    state = "connected";
    detail = "Вход подтверждён; открыт только тестовый сервер";
    lastCheckedAt = new Date().toISOString();
    return res.json(publicStatus());
  } catch (error) {
    state = "error";
    detail = error instanceof Error ? error.message : "Browser automation failed";
    await closeBrowser();
    return res.status(502).json({ error: detail, ...publicStatus() });
  }
});

app.post("/logout", authorized, async (_req, res) => {
  await closeBrowser();
  state = "idle";
  detail = "Браузерная сессия закрыта";
  res.json(publicStatus());
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Exaroton browser worker listening on ${PORT}`);
});
