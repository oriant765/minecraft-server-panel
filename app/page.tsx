"use client";

import { useCallback, useEffect, useState } from "react";

type WorkerStatus = {
  state?: string;
  detail?: string;
  serverId?: string;
  lastCheckedAt?: string | null;
  lastGenerationAt?: string | null;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store"
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed");
  return body as T;
}

const TEST_SERVER_ID = "w7JWUlYg9Luu5cCW";
const stateLabels: Record<string, string> = {
  idle: "Ожидает проверки",
  logging_in: "Выполняется вход…",
  connected: "Вход подтверждён",
  generating: "Создаётся новый мир…",
  generation_failed: "Ошибка генерации мира",
  login_failed: "Вход не подтверждён",
  needs_human: "Требуется действие пользователя",
  error: "Ошибка",
  not_configured: "Не настроен"
};

export default function Home() {
  const [worker, setWorker] = useState<WorkerStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loginBusy, setLoginBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [generateBusy, setGenerateBusy] = useState(false);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [diagnostic, setDiagnostic] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const status = await request<WorkerStatus>("/api/exaroton-browser/status");
      setWorker(status);
      setError("");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось связаться с Playwright Worker");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  async function refreshStatus() {
    setStatusBusy(true);
    setMessage("");
    const ok = await refresh();
    if (ok) setMessage("Статус Worker успешно обновлён.");
    finallyStatus();
  }

  function finallyStatus() {
    setStatusBusy(false);
  }

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function checkLogin() {
    setLoginBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request<WorkerStatus>("/api/exaroton-browser/login", { method: "POST" });
      setWorker(result);
      setMessage(result.detail || "Проверка завершена");
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Не удалось проверить вход";
      setError(reason);
      await refresh();
    } finally {
      setLoginBusy(false);
    }
  }

  async function inspectGenerationForm() {
    setInspectBusy(true);
    setError("");
    setMessage("");
    setDiagnostic("");
    try {
      const result = await request<{ ok?: boolean; diagnostic?: unknown; error?: string; submitted?: boolean }>(
        "/api/exaroton-browser/inspect",
        { method: "POST" }
      );
      setDiagnostic(JSON.stringify(result.diagnostic ?? result, null, 2));
      setMessage("Диагностика формы завершена. Кнопка подтверждения не нажималась, мир не изменялся.");
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Не удалось проверить форму генерации";
      setError(reason);
      await refresh();
    } finally {
      setInspectBusy(false);
    }
  }

  async function generateWorld() {
    setGenerateBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request<WorkerStatus & { hardcore?: boolean; seed?: string }>("/api/exaroton-browser/generate", { method: "POST" });
      setWorker(result);
      for (let attempt = 0; attempt < 120; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 3000));
        const status = await request<WorkerStatus>("/api/exaroton-browser/status");
        setWorker(status);
        if (status.state === "generation_failed" || status.state === "needs_human" || status.state === "error") {
          throw new Error(status.detail || "Не удалось создать мир");
        }
        if (status.state === "connected" && status.lastGenerationAt) {
          setMessage(status.detail || "Генерация завершена");
          return;
        }
      }
      throw new Error("Операция выполняется дольше ожидаемого. Проверьте статус Worker.");
    } catch (e) {
      const reason = e instanceof Error ? e.message : "Не удалось создать мир";
      setError(reason);
      await refresh();
    } finally {
      setGenerateBusy(false);
    }
  }

  const connected = worker?.state === "connected";
  const workerReady = Boolean(worker && !["not_configured"].includes(worker.state || ""));

  return (
    <main className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">EXAROTON TEST ENVIRONMENT</p>
          <h1>Проверка Playwright</h1>
          <p className="muted">Изолированная тестовая панель · основной сервер не используется</p>
        </div>
        <div className="header-actions">
          <span className="status"><i className={connected ? "online" : ""} />{connected ? "Авторизован" : "Тестовый режим"}</span>
        </div>
      </header>

      <section className="grid">
        <article className="panel wide">
          <p className="eyebrow">ЦЕЛЕВОЙ СЕРВЕР EXAROTON</p>
          <h2>Тестовый сервер</h2>
          <p className="muted">ID сервера: <strong>{TEST_SERVER_ID}</strong></p>
          <p className="hint">Эта сборка намеренно не обращается к API управления Minecraft-серверами, резервным копиям или консоли. Она проверяет только вход тестового аккаунта через Playwright и доступ к указанному тестовому серверу.</p>
          <div className="actions">
            <a className="button secondary" href={`https://exaroton.com/servers/${TEST_SERVER_ID}/`} target="_blank" rel="noreferrer">Открыть тестовый сервер Exaroton</a>
          </div>
        </article>

        <article className="panel">
          <p className="eyebrow">PLAYWRIGHT WORKER</p>
          <h2>{loading ? "Проверяем…" : workerReady ? "Доступен" : "Нет данных"}</h2>
          <p className="muted">Состояние: <strong>{stateLabels[worker?.state || ""] || worker?.state || "Неизвестно"}</strong></p>
          <p className="hint">{worker?.detail || (error ? "Worker пока не ответил." : "Ожидание ответа обработчика.")}</p>
          <button className="button secondary full" disabled={loading || statusBusy} onClick={() => void refreshStatus()}>{statusBusy ? "Обновляем…" : "Обновить статус"}</button>
        </article>

        <article className="panel">
          <p className="eyebrow">ПРОВЕРКА АВТОРИЗАЦИИ</p>
          <h2>{connected ? "Доступ подтверждён" : "Вход в Exaroton"}</h2>
          <p className="muted">Worker выполнит вход с учётными данными, заданными в Railway, и проверит открытие именно тестового сервера.</p>
          <button className="button primary full" disabled={loginBusy || generateBusy || !workerReady} onClick={() => void checkLogin()}>
            {loginBusy ? "Проверяем вход…" : "Проверить вход в Exaroton"}
          </button>
          <div className="divider" />
          <p className="eyebrow">ДИАГНОСТИКА ФОРМЫ</p>
          <p className="hint">Безопасно откроет форму генерации на тестовом сервере и прочитает структуру поля Hardcore и кнопок. Ничего не подтверждает и не меняет мир.</p>
          <button className="button secondary full" disabled={inspectBusy || loginBusy || generateBusy || !connected} onClick={() => void inspectGenerationForm()}>
            {inspectBusy ? "Проверяем форму…" : "Проверить форму генерации"}
          </button>
          {diagnostic && <pre className="hint" style={{ whiteSpace: "pre-wrap", overflowX: "auto", maxHeight: 360 }}>{diagnostic}</pre>}
          <div className="divider" />
          <p className="eyebrow">МИР JAVA HARDCORE</p>
          <p className="hint">Создаст новый мир со случайным seed, включит Hardcore и запустит тестовый сервер. Текущий мир тестового сервера будет заменён. Дополнительного подтверждения не будет.</p>
          <button className="button primary full" disabled={generateBusy || loginBusy || !connected} onClick={() => void generateWorld()}>
            {generateBusy ? "Создаём мир и запускаем сервер…" : "Создать новый Hardcore-мир"}
          </button>
          {worker?.lastCheckedAt && <p className="hint">Последняя успешная проверка: {new Date(worker.lastCheckedAt).toLocaleString()}</p>}
        </article>
      </section>

      {message && <p className="notice">{message}</p>}
      {error && <p className="error">{error}</p>}
      <footer>Изолированная тестовая панель Exaroton · операции только с тестовым миром</footer>
    </main>
  );
}
