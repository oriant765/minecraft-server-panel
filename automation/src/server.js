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
let generationInProgress = false;
let lastGenerationAt = null;

function authorized(req, res, next) {
  const value = req.get("authorization") || "";
  if (!API_KEY || value !== `Bearer ${API_KEY}`) return res.status(401).json({ error: "Unauthorized" });
  next();
}
function publicStatus() {
  return { state, detail, serverId: TEST_SERVER_ID, lastCheckedAt, lastGenerationAt, generationInProgress };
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
async function loginToTestServer() {
  if (!USERNAME || !PASSWORD) throw new Error("EXAROTON_USERNAME and EXAROTON_PASSWORD must be configured in Railway variables");
  await ensureBrowser();
  await page.goto("https://exaroton.com/", { waitUntil: "domcontentloaded" });

  if (!page.url().includes("login")) {
    const loginLink = page.getByRole("link", { name: /log ?in|sign ?in|войти/i }).first();
    if (await loginLink.count()) await loginLink.click();
  }
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  const passwordInput = page.locator('input[type="password"]').first();
  if (await passwordInput.count()) {
    await passwordInput.waitFor({ state: "visible", timeout: 20000 });
    const textInputs = page.locator('input:not([type="hidden"]):not([type="password"])');
    if (!(await textInputs.count())) throw new Error("Не найдено поле логина Exaroton");
    await textInputs.first().fill(USERNAME);
    await passwordInput.fill(PASSWORD);
    const submit = page.locator('button[type="submit"], input[type="submit"]').first();
    if (await submit.count()) await submit.click();
    else await passwordInput.press("Enter");
    await page.waitForTimeout(2500);
  }

  const bodyText = (await page.locator("body").innerText().catch(() => "")).slice(0, 5000);
  if (/captcha|verify you are human|robot check/i.test(bodyText)) {
    state = "needs_human";
    detail = "Exaroton запросил CAPTCHA или проверку человека. Автоматизация остановлена.";
    throw new Error(detail);
  }
  if (/two.factor|authenticator|verification code|security code|подтверждени/i.test(bodyText) && !page.url().includes("/servers/")) {
    state = "needs_human";
    detail = "Exaroton запросил дополнительное подтверждение входа. Требуется участие пользователя.";
    throw new Error(detail);
  }

  await page.goto(TEST_SERVER_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  if (!page.url().includes(`/servers/${TEST_SERVER_ID}/`)) {
    throw new Error("Не удалось подтвердить открытие строго тестового сервера");
  }
  const serverText = (await page.locator("body").innerText().catch(() => "")).slice(0, 5000);
  if (/log ?in|sign ?in/i.test(serverText.slice(0, 500))) throw new Error("Сессия Exaroton не авторизована");
  state = "connected";
  detail = "Вход подтверждён; открыт только тестовый сервер";
  lastCheckedAt = new Date().toISOString();
}
async function assertTestServer() {
  if (!page || page.isClosed() || !browser?.isConnected()) throw new Error("Нет активной браузерной сессии. Сначала выполните проверку входа.");
  const url = new URL(page.url());
  if (url.hostname !== "exaroton.com" || !url.pathname.startsWith(`/servers/${TEST_SERVER_ID}/`)) {
    throw new Error("Защитная остановка: текущая страница не принадлежит разрешённому тестовому серверу");
  }
}
async function uniqueButton(name) {
  const locator = page.getByRole("button", { name, exact: true });
  const count = await locator.count();
  if (count !== 1 || !(await locator.isVisible())) throw new Error(`Ожидалась ровно одна доступная кнопка: ${name}`);
  return locator;
}

app.get("/health", (_req, res) => res.json({ ok: true }));
app.get("/status", authorized, (_req, res) => res.json(publicStatus()));

app.post("/login", authorized, async (_req, res) => {
  if (state === "logging_in" || generationInProgress) return res.status(409).json({ error: "Другая операция уже выполняется" });
  state = "logging_in";
  detail = "Открываю Exaroton";
  try {
    await loginToTestServer();
    return res.json(publicStatus());
  } catch (error) {
    if (state !== "needs_human") {
      state = "error";
      detail = error instanceof Error ? error.message : "Browser automation failed";
      await closeBrowser();
    }
    return res.status(502).json({ error: detail, ...publicStatus() });
  }
});

/**
 * Destructive operation, deliberately scoped to the isolated test server ID.
 * No confirmation dialog is shown: a direct POST to this protected route
 * generates a fresh Java Hardcore world and starts the test server.
 */
async function runWorldGeneration() {
  try {
    if (!page || !browser?.isConnected() || page.isClosed()) await loginToTestServer();
    await page.goto(TEST_SERVER_URL, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    await assertTestServer();

    // Do not generate while the server is running; stop it first and verify offline state.
    const stopButton = page.getByRole("button", { name: /^stop$/i });
    if (await stopButton.count()) {
      if (await stopButton.first().isVisible()) {
        await stopButton.first().click();
        const stopDialog = page.getByRole("dialog");
        if (await stopDialog.count() === 1) {
          const confirmStop = stopDialog.getByRole("button", { name: /^(stop|yes|confirm)$/i });
          if (await confirmStop.count() !== 1) throw new Error("Не удалось однозначно подтвердить остановку тестового сервера");
          await confirmStop.click();
        }
        await page.getByRole("button", { name: /^start$/i }).waitFor({ state: "visible", timeout: 60000 });
      }
    }
    await assertTestServer();
    const confirmedOffline = page.getByRole("button", { name: /^start$/i });
    if (await confirmedOffline.count() !== 1 || !(await confirmedOffline.isVisible())) {
      throw new Error("Не удалось подтвердить, что тестовый сервер остановлен. Генерация отменена.");
    }

    const worldsLink = page.getByRole("link", { name: /^worlds?$/i });
    if (await worldsLink.count() !== 1) throw new Error("Не удалось однозначно найти раздел Worlds тестового сервера");
    await worldsLink.click();
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForTimeout(700);
    await assertTestServer();

    const generateEntry = page.getByRole("button", { name: /^generate$/i });
    if (await generateEntry.count() !== 1) throw new Error("Не удалось однозначно найти кнопку Generate на странице Worlds");
    await generateEntry.click();

    // Exaroton UI may be localized (e.g. "Хардкор") and its custom toggle
    // is not always associated with an accessible label. Prefer the stable
    // form field name shown by the page (hardcore=true), then fall back to
    // localized accessible labels. Never click an ambiguous control.
    let hardcore = page.locator('input[name="hardcore"]');
    let hardcoreCount = await hardcore.count();
    if (hardcoreCount !== 1) {
      hardcore = page.getByLabel(/hardcore|хардкор/i);
      hardcoreCount = await hardcore.count();
    }
    if (hardcoreCount !== 1) {
      throw new Error(`Не найден единственный переключатель Hardcore (поле hardcore или подпись Hardcore/Хардкор); найдено: ${hardcoreCount}. Генерация отменена.`);
    }
    if (!(await hardcore.isChecked())) await hardcore.check();
    if (!(await hardcore.isChecked())) throw new Error("Не удалось подтвердить включённый Hardcore");

    const seed = page.getByLabel(/seed/i);
    if (await seed.count() > 1) throw new Error("Найдено несколько полей Seed; генерация отменена");
    if (await seed.count() === 1) await seed.fill("");
    if (!(await hardcore.isChecked())) throw new Error("Не удалось подтвердить включённый Hardcore");
    await assertTestServer();

    // Scope the destructive confirmation to the active generation form.
    // The Worlds page itself can retain a second visible Generate button.
    // Never choose between page-level buttons by position or visibility alone.
    const generationForm = hardcore.locator("xpath=ancestor::form[1]");
    if (await generationForm.count() !== 1) {
      throw new Error("Не удалось однозначно определить форму генерации по полю Hardcore; генерация отменена");
    }
    const confirmGenerate = generationForm.getByRole("button", { name: /^generate$/i });
    if (await confirmGenerate.count() !== 1 || !(await confirmGenerate.isVisible())) {
      throw new Error("В форме генерации не найдена ровно одна видимая кнопка подтверждения Generate; генерация отменена");
    }
    await confirmGenerate.click();
    await page.waitForTimeout(1500);
    await page.goto(TEST_SERVER_URL, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    await assertTestServer();

    const startButton = page.getByRole("button", { name: /^start$/i });
    if (await startButton.count() !== 1 || !(await startButton.isVisible())) {
      throw new Error("Новый мир поставлен в очередь, но безопасно подтвердить кнопку Start не удалось. Сервер оставлен без запуска.");
    }
    await startButton.click();
    const startDialog = page.getByRole("dialog");
    if (await startDialog.count() === 1) {
      const confirmStart = startDialog.getByRole("button", { name: /^start$/i });
      if (await confirmStart.count() !== 1) throw new Error("Не удалось однозначно подтвердить запуск тестового сервера");
      await confirmStart.click();
    }
    await page.getByRole("button", { name: /^stop$/i }).waitFor({ state: "visible", timeout: 90000 });

    state = "connected";
    detail = "Новый мир Java Hardcore создан; тестовый сервер запущен";
    lastGenerationAt = new Date().toISOString();
    lastCheckedAt = lastGenerationAt;
  } catch (error) {
    state = state === "needs_human" ? state : "generation_failed";
    detail = error instanceof Error ? error.message : "World generation failed";
  } finally {
    generationInProgress = false;
  }
}

app.post("/generate", authorized, (_req, res) => {
  if (generationInProgress || state === "logging_in") return res.status(409).json({ error: "Другая операция уже выполняется" });
  generationInProgress = true;
  state = "generating";
  detail = "Подготовка нового мира Java Hardcore на тестовом сервере";
  res.status(202).json(publicStatus());
  void runWorldGeneration();
});

app.post("/logout", authorized, async (_req, res) => {
  if (generationInProgress) return res.status(409).json({ error: "Нельзя закрыть браузер во время генерации мира" });
  await closeBrowser();
  state = "idle";
  detail = "Браузерная сессия закрыта";
  res.json(publicStatus());
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Exaroton browser worker listening on ${PORT}`);
});
