import express from "express";
import { chromium } from "playwright";

const app = express();
app.use(express.json({ limit: "16kb" }));

const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.AUTOMATION_API_KEY;
const USERNAME = process.env.EXAROTON_USERNAME;
const PASSWORD = process.env.EXAROTON_PASSWORD;
const MAIN_SERVER_ID = "BvzZkSKb6FX3lEBZ";
const SERVER_ID = process.env.EXAROTON_SERVER_ID || MAIN_SERVER_ID;
const SERVER_URL = `https://exaroton.com/servers/${MAIN_SERVER_ID}/`;

let browser;
let context;
let page;
let state = USERNAME && PASSWORD ? "idle" : "not_configured";
let detail = USERNAME && PASSWORD ? "Worker готов; ожидает команду" : "Добавьте EXAROTON_USERNAME и EXAROTON_PASSWORD в Railway Variables этого Worker";
let lastCheckedAt = null;
let lastGenerationAt = null;
let generationInProgress = false;
let submittedGeneration = false;
const events = [];

function log(message, level = "info") {
  const entry = { at: new Date().toISOString(), message, level };
  events.push(entry);
  if (events.length > 80) events.shift();
  detail = message;
  console.log(`[${level.toUpperCase()}] ${message}`);
}
function authorized(req, res, next) {
  const value = req.get("authorization") || "";
  if (!API_KEY || value !== `Bearer ${API_KEY}`) return res.status(401).json({ error: "Unauthorized" });
  next();
}
function publicStatus() {
  return {
    state, detail, serverId: MAIN_SERVER_ID, lastCheckedAt, lastGenerationAt,
    generationInProgress, submittedGeneration, events: events.slice(-60)
  };
}
async function closeBrowser() {
  try { await context?.close(); } catch {}
  try { await browser?.close(); } catch {}
  context = undefined; browser = undefined; page = undefined;
}
async function ensureBrowser() {
  if (browser?.isConnected() && page && !page.isClosed()) return;
  await closeBrowser();
  log("Запускаю изолированный браузер Playwright");
  browser = await chromium.launch({ headless: true });
  context = await browser.newContext();
  page = await context.newPage();
  page.setDefaultTimeout(15000);
}
async function assertMainServer() {
  if (!page || page.isClosed() || !browser?.isConnected()) throw new Error("Нет активной браузерной сессии");
  const url = new URL(page.url());
  if (url.hostname !== "exaroton.com" || !url.pathname.startsWith(`/servers/${MAIN_SERVER_ID}/`)) {
    throw new Error("Защитная остановка: открыта не страница разрешённого основного сервера");
  }
}
async function loginToMainServer() {
  if (SERVER_ID !== MAIN_SERVER_ID) throw new Error("Защитная остановка: EXAROTON_SERVER_ID не совпадает с ID основного сервера");
  if (!USERNAME || !PASSWORD) throw new Error("Добавьте EXAROTON_USERNAME и EXAROTON_PASSWORD в Railway Variables этого отдельного Worker");
  await ensureBrowser();
  state = "logging_in";
  log("Открываю Exaroton для входа в отдельную учётную запись основного сервера");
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
    log("Exaroton запросил CAPTCHA. Остановился; требуется ручное действие.", "warning");
    throw new Error(detail);
  }
  if (/two.factor|authenticator|verification code|security code|подтверждени/i.test(bodyText) && !page.url().includes("/servers/")) {
    state = "needs_human";
    log("Exaroton запросил дополнительное подтверждение входа. Требуется участие пользователя.", "warning");
    throw new Error(detail);
  }

  log("Открываю строго заданный основной сервер");
  await page.goto(SERVER_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await assertMainServer();
  const serverText = (await page.locator("body").innerText().catch(() => "")).slice(0, 5000);
  if (/log ?in|sign ?in/i.test(serverText.slice(0, 500))) throw new Error("Сессия Exaroton не авторизована");
  state = "connected";
  lastCheckedAt = new Date().toISOString();
  log("Вход подтверждён; открыт основной сервер с проверенным ID");
}
async function uniqueButton(name) {
  const locator = page.getByRole("button", { name, exact: true });
  const count = await locator.count();
  if (count !== 1 || !(await locator.isVisible())) throw new Error(`Ожидалась ровно одна доступная кнопка: ${name}`);
  return locator;
}

app.get("/health", (_req, res) => res.json({ ok: true, target: "main", serverId: MAIN_SERVER_ID }));
app.get("/status", authorized, (_req, res) => res.json(publicStatus()));

async function runWorldGeneration() {
  submittedGeneration = false;
  try {
    if (SERVER_ID !== MAIN_SERVER_ID) throw new Error("ID сервера не совпадает с production allowlist; операция заблокирована");
    if (!page || !browser?.isConnected() || page.isClosed()) await loginToMainServer();
    state = "generating";
    log("Проверяю адрес страницы и целевой сервер");
    await page.goto(SERVER_URL, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await assertMainServer();

    log("Проверяю состояние сервера перед генерацией");
    const stopButton = page.getByRole("button", { name: /^stop$/i });
    if (await stopButton.count()) {
      if (await stopButton.first().isVisible()) {
        log("Сервер работает — отправляю команду остановки");
        await stopButton.first().click();
        const stopDialog = page.getByRole("dialog");
        if (await stopDialog.count() === 1) {
          const confirmStop = stopDialog.getByRole("button", { name: /^(stop|yes|confirm)$/i });
          if (await confirmStop.count() !== 1) throw new Error("Не удалось однозначно подтвердить остановку сервера");
          await confirmStop.click();
        }
        await page.getByRole("button", { name: /^start$/i }).waitFor({ state: "visible", timeout: 60000 });
        log("Сервер остановлен");
      }
    }
    await assertMainServer();
    const confirmedOffline = page.getByRole("button", { name: /^start$/i });
    if (await confirmedOffline.count() !== 1 || !(await confirmedOffline.isVisible())) {
      throw new Error("Не удалось подтвердить, что основной сервер остановлен. Генерация отменена.");
    }

    log("Открываю раздел Worlds");
    const worldsLink = await uniqueButton("Worlds").catch(async () => {
      const link = page.getByRole("link", { name: /^worlds?$/i });
      if (await link.count() !== 1 || !(await link.isVisible())) throw new Error("Не удалось однозначно найти раздел Worlds");
      return link;
    });
    await worldsLink.click();
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForTimeout(700);
    await assertMainServer();

    log("Открываю форму генерации нового мира");
    const generateEntry = page.getByRole("button", { name: /^generate$/i });
    if (await generateEntry.count() !== 1 || !(await generateEntry.isVisible())) throw new Error("Не удалось однозначно найти кнопку Generate");
    await generateEntry.click();

    const generationDialog = page.locator("dialog");
    if (await generationDialog.count() !== 1 || !(await generationDialog.isVisible())) {
      throw new Error("Не удалось определить единственное видимое окно генерации; генерация отменена");
    }
    const dialogText = (await generationDialog.innerText()).replace(/\s+/g, " ");
    if (!/\bhardcore\s*=\s*true\b/i.test(dialogText)) throw new Error("В окне генерации не подтверждено hardcore=true; генерация отменена");
    if (!/\blevel-seed\s*=\s*(?=\s|$)/i.test(dialogText)) throw new Error("Seed не пустой или не удалось подтвердить случайный seed; генерация отменена");
    if (!/\blevel-type\s*=\s*minecraft:normal\b/i.test(dialogText)) throw new Error("Не подтверждён ожидаемый тип мира Minecraft Java; генерация отменена");
    await assertMainServer();

    const confirmGenerate = generationDialog.getByRole("button", { name: /^generate$/i });
    if (await confirmGenerate.count() !== 1 || !(await confirmGenerate.isVisible()) || await confirmGenerate.isDisabled()) {
      throw new Error("Не найдена ровно одна доступная кнопка Generate; генерация отменена");
    }

    log("Проверки пройдены: Java, Hardcore включён, seed случайный. Отправляю Generate на основном сервере.", "warning");
    submittedGeneration = true;
    await confirmGenerate.click();
    await page.waitForTimeout(1600);
    log("Команда генерации отправлена. Проверяю страницу основного сервера");
    await page.goto(SERVER_URL, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await assertMainServer();

    log("Новый мир подготовлен. Запускаю основной сервер");
    const startButton = page.getByRole("button", { name: /^start$/i });
    if (await startButton.count() !== 1 || !(await startButton.isVisible())) {
      throw new Error("Generate отправлен, но кнопка Start не найдена. Повторную генерацию не запускаю.");
    }
    await startButton.click();
    const startDialog = page.getByRole("dialog");
    if (await startDialog.count() === 1) {
      const confirmStart = startDialog.getByRole("button", { name: /^start$/i });
      if (await confirmStart.count() !== 1) throw new Error("Не удалось однозначно подтвердить запуск сервера");
      await confirmStart.click();
    }
    log("Ожидаю переход сервера в состояние Online");
    await page.getByRole("button", { name: /^stop$/i }).waitFor({ state: "visible", timeout: 90000 });

    state = "connected";
    lastGenerationAt = new Date().toISOString();
    lastCheckedAt = lastGenerationAt;
    log("Готово: новый мир Java Hardcore создан, основной сервер запущен", "success");
  } catch (error) {
    state = state === "needs_human" ? "needs_human" : "generation_failed";
    const reason = error instanceof Error ? error.message : "World generation failed";
    log(submittedGeneration ? `Операция остановлена после отправки Generate. Мир мог быть изменён; автоматический повтор запрещён. Причина: ${reason}` : `Генерация отменена до отправки Generate: ${reason}`, "error");
  } finally {
    generationInProgress = false;
    await closeBrowser();
    log("Браузерная сессия закрыта. Worker готов перейти в режим сна после простоя");
  }
}

app.post("/generate", authorized, (_req, res) => {
  if (generationInProgress) return res.status(409).json({ error: "Генерация уже выполняется", ...publicStatus() });
  if (state === "needs_human") return res.status(409).json({ error: "Сначала требуется ручное действие в Exaroton", ...publicStatus() });
  if (SERVER_ID !== MAIN_SERVER_ID) return res.status(503).json({ error: "Основной сервер не прошёл проверку ID" });
  if (!USERNAME || !PASSWORD) return res.status(503).json({ error: "В Railway не настроены EXAROTON_USERNAME и EXAROTON_PASSWORD" });
  generationInProgress = true;
  submittedGeneration = false;
  state = "generating";
  log("Получена команда с production-панели. Начинаю проверку условий");
  res.status(202).json(publicStatus());
  void runWorldGeneration();
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Exaroton main-server worker listening on ${PORT}`);
});
