"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

type Server = { id: string; name: string; address: string; motd?: string; status: number; players?: { count: number; max: number; list?: string[] }; software?: { name: string; version: string } | null };
type Backup = { id: string; name: string; type: string; status: string; created: number | null; size: number | null };
type WorkerEvent = { at: string; message: string; level?: string };
type WorkerStatus = { state?: string; detail?: string; serverId?: string; lastCheckedAt?: string | null; lastGenerationAt?: string | null; generationInProgress?: boolean; events?: WorkerEvent[] };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Request failed");
  return body as T;
}
const statusText: Record<number, string> = { 0: "Выключен", 1: "Онлайн", 2: "Запускается", 3: "Останавливается", 4: "Перезапускается", 5: "Сохраняется", 6: "Загружается", 7: "Аварийно остановлен", 8: "Ожидает", 9: "Переносится", 10: "Подготавливается" };
const workerLabels: Record<string, string> = { idle: "Ожидает", logging_in: "Вход в Exaroton", connected: "Готов", generating: "Выполняет операцию", generation_failed: "Ошибка", needs_human: "Нужно действие пользователя", not_configured: "Не настроен" };

export default function Home() {
  const [server, setServer] = useState<Server | null>(null);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [backupRunning, setBackupRunning] = useState(false);
  const [selectedBackup, setSelectedBackup] = useState("");
  const [logs, setLogs] = useState("");
  const [command, setCommand] = useState("");
  const [busy, setBusy] = useState(false);
  const [generationBusy, setGenerationBusy] = useState(false);
  const [worker, setWorker] = useState<WorkerStatus | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refreshWorker = useCallback(async () => {
    try {
      const status = await request<WorkerStatus>("/api/world-generation/status");
      setWorker(status);
    } catch (e) {
      setWorker({ state: "not_configured", detail: e instanceof Error ? e.message : "Worker недоступен" });
    }
  }, []);

  const refresh = useCallback(async (includeConsole = true) => {
    const results = await Promise.allSettled([
      request<{server: Server}>("/api/server"),
      request<{items: Backup[]; running: boolean}>("/api/backups"),
      includeConsole ? request<{content: string}>("/api/console") : Promise.resolve({ content: "" })
    ]);
    if (results[0].status === "fulfilled") setServer(results[0].value.server);
    else setError(results[0].reason instanceof Error ? results[0].reason.message : "Не удалось получить статус сервера");
    if (results[1].status === "fulfilled") { setBackups(results[1].value.items ?? []); setBackupRunning(Boolean(results[1].value.running)); }
    if (includeConsole && results[2].status === "fulfilled") setLogs(results[2].value.content || "Нет вывода консоли.");
  }, []);

  useEffect(() => {
    void refresh(false);
    const timer = window.setInterval(() => { void refresh(true); }, 12000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function perform(action: string, body: Record<string, unknown> = {}) {
    setBusy(true); setError(""); setMessage("");
    try { const result = await request<{message?:string}>(action, {method:"POST", body:JSON.stringify(body)}); setMessage(result.message || "Операция отправлена."); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Операция не выполнена"); }
    finally { setBusy(false); }
  }

  async function submitCommand(event: FormEvent) {
    event.preventDefault();
    if (!command.trim()) return;
    const value = command.trim(); setCommand("");
    await perform("/api/console", {command:value});
  }

  async function generateWorld() {
    setGenerationBusy(true); setError(""); setMessage("");
    try {
      const result = await request<WorkerStatus>("/api/world-generation/generate", { method: "POST" });
      setWorker(result);
      setMessage("Команда передана Worker. Следите за журналом ниже.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось запустить генерацию");
      await refreshWorker();
    } finally {
      setGenerationBusy(false);
    }
  }

  const online = server?.status === 1;
  const workerRunning = Boolean(worker?.generationInProgress || worker?.state === "generating" || generationBusy);
  const workerEvents = worker?.events ?? [];

  useEffect(() => {
    if (!workerRunning) return;
    const timer = window.setInterval(() => { void refreshWorker(); }, 2000);
    return () => window.clearInterval(timer);
  }, [workerRunning, refreshWorker]);
  return <main className="shell">
    <header className="topbar">
      <div><p className="eyebrow">EXAROTON CONTROL</p><h1>Minecraft Server</h1><p className="muted">oda67001.exaroton.me</p></div>
      <div className="header-actions"><span className="status"><i className={online ? "online" : ""}/>{server ? statusText[server.status] ?? "Неизвестно" : "Нет связи"}</span></div>
    </header>
    <section className="grid">
      <article className="panel wide">
        <div className="section-heading"><div><p className="eyebrow">СЕРВЕР</p><h2>{server?.name ?? "Подключение…"}</h2></div><span className="server-icon">M</span></div>
        <div className="actions">
          <button className="button primary" disabled={busy || !server || ![0,7].includes(server.status)} onClick={()=>void perform("/api/server/action",{action:"start"})}>Запустить</button>
          <button className="button danger" disabled={busy || !server || server.status !== 1} onClick={()=>void perform("/api/server/action",{action:"stop"})}>Остановить</button>
          <button className="button secondary" disabled={busy} onClick={()=>void refresh()}>Обновить</button>
        </div>
        <div className="stats">
          <div><span className="muted">Игроки онлайн</span><strong>{server?.players ? `${server.players.count} / ${server.players.max}` : "—"}</strong></div>
          <div><span className="muted">Версия</span><strong>{server?.software ? `${server.software.name} ${server.software.version}` : "—"}</strong></div>
          <div><span className="muted">Адрес</span><strong>oda67001.exaroton.me</strong></div>
        </div>
      </article>
      <article className="panel">
        <p className="eyebrow">РЕЗЕРВНЫЕ КОПИИ</p><h2>Backups</h2>
        <p className="muted">{backupRunning ? "Сейчас выполняется операция с резервной копией." : "Создание и восстановление резервных копий."}</p>
        <div className="actions"><button className="button primary" disabled={busy || backupRunning} onClick={()=>void perform("/api/backups")}>Создать копию</button></div>
        <label className="field-label" htmlFor="backup">Выбрать копию для восстановления</label>
        <select id="backup" value={selectedBackup} onChange={e=>setSelectedBackup(e.target.value)}>
          <option value="">Выберите резервную копию</option>
          {backups.map(b=><option key={b.id} value={b.id}>{b.name} · {b.status} · {b.created ? new Date(b.created*1000).toLocaleString() : "дата неизвестна"}</option>)}
        </select>
        <button className="button secondary full" disabled={busy || backupRunning || !selectedBackup || !server || ![0,7].includes(server.status)} onClick={()=>{if(window.confirm("Восстановление заменит текущие файлы сервера. Продолжить?")) void perform("/api/backups/restore",{backupId:selectedBackup});}}>Восстановить выбранную копию</button>
        <p className="hint">После запуска восстановления не включайте сервер, пока Exaroton не завершит операцию.</p>
      </article>
      <article className="panel warning">
        <p className="eyebrow">ОПАСНАЯ ОПЕРАЦИЯ · ОСНОВНОЙ СЕРВЕР</p><h2>Новый мир Java Hardcore</h2>
        <p className="muted">Одно нажатие: остановка сервера (если запущен), генерация нового мира со случайным seed и включённым Hardcore, затем запуск сервера. Текущий мир будет заменён.</p>
        <button className="button danger full" disabled={workerRunning || worker?.state === "needs_human" || worker?.state === "not_configured"} onClick={()=>void generateWorld()}>
          {workerRunning ? "Worker выполняет операцию…" : "Создать новый мир и запустить сервер"}
        </button>
        <p className="hint">Дополнительного подтверждения не будет. Если Exaroton запросит CAPTCHA или код безопасности, Worker остановится и попросит ручное действие.</p>
        <div className="worker-head">
          <div><p className="eyebrow">PLAYWRIGHT WORKER</p><strong>{workerLabels[worker?.state || ""] || worker?.state || "Подключение…"}</strong></div>
          <span className={workerRunning ? "worker-pulse active" : "worker-pulse"} />
        </div>
        <p className="hint">{worker?.detail || "Ожидаю состояние Worker…"}</p>
        <div className="worker-log" aria-live="polite">
          {workerEvents.length ? workerEvents.map((event, index) => <div className={`worker-log-line ${event.level || "info"}`} key={`${event.at}-${index}`}>
            <time>{new Date(event.at).toLocaleTimeString()}</time><span>{event.message}</span>
          </div>) : <p className="hint">Журнал пока пуст. После нажатия кнопки здесь появятся этапы работы.</p>}
        </div>
        {worker?.lastGenerationAt && <p className="hint">Последняя успешная генерация: {new Date(worker.lastGenerationAt).toLocaleString()}</p>}
      </article>
      <article className="panel wide">
        <div className="section-heading"><div><p className="eyebrow">SERVER CONSOLE</p><h2>Консоль</h2></div><span className="muted">Обновление примерно каждые 12 секунд</span></div>
        <pre className="console">{logs}</pre>
        <form className="command-row" onSubmit={submitCommand}>
          <input value={command} onChange={e=>setCommand(e.target.value)} placeholder="Введите команду сервера…" aria-label="Команда сервера"/>
          <button className="button primary" disabled={busy || !command.trim()}>Отправить</button>
        </form>
      </article>
    </section>
    {message && <p className="notice">{message}</p>}
    {error && <p className="error">{error}</p>}
    <footer>Управление сервером Exaroton</footer>
  </main>;
}
