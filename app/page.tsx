"use client";
import { useState } from "react";
export default function Home() {
  const [command, setCommand] = useState("");
  return <main className="shell">
    <header className="topbar"><div><p className="eyebrow">EXAROTON CONTROL</p><h1>Minecraft Server</h1><p className="muted">oda67001.exaroton.me</p></div><span className="status">● Не подключён</span></header>
    <section className="grid">
      <article className="panel wide"><p className="eyebrow">СЕРВЕР</p><h2>Управление</h2><div className="actions"><button className="button primary" disabled>Запустить</button><button className="button danger" disabled>Остановить</button></div><div className="stats"><div><span className="muted">Игроки</span><strong>— / —</strong></div><div><span className="muted">Адрес</span><strong>oda67001.exaroton.me</strong></div></div><p className="hint">Подключение появится после настройки серверных секретов.</p></article>
      <article className="panel"><p className="eyebrow">РЕЗЕРВНЫЕ КОПИИ</p><h2>Backups</h2><p className="muted">Создание и восстановление резервных копий.</p><div className="actions"><button className="button primary" disabled>Создать копию</button><button className="button secondary" disabled>Обновить список</button></div><label className="field-label">Выбрать копию для восстановления</label><select disabled><option>Список пока недоступен</option></select><button className="button secondary full" disabled>Восстановить выбранную копию</button></article>
      <article className="panel warning"><p className="eyebrow">ОПАСНАЯ ОПЕРАЦИЯ</p><h2>Пересоздать миры</h2><p className="muted">Удаление текущих миров и данных игроков с генерацией новых миров и seed. Операция необратима.</p><label className="check"><input type="checkbox" disabled/> Я понимаю, что миры и данные игроков будут удалены</label><button className="button danger full" disabled>Пересоздать все миры</button><p className="hint">Перед запуском потребуется подтверждение и предложение создать резервную копию.</p></article>
      <article className="panel wide"><div className="section-heading"><div><p className="eyebrow">LIVE CONSOLE</p><h2>Консоль</h2></div><span className="muted">Вывод и команды</span></div><pre className="console">Ожидание подключения к серверу…</pre><form className="command-row" onSubmit={e=>{e.preventDefault();setCommand("");}}><input value={command} onChange={e=>setCommand(e.target.value)} placeholder="Введите команду сервера…" aria-label="Команда сервера"/><button className="button primary" disabled={!command.trim()}>Отправить</button></form></article>
    </section><footer>Один сервер · Защищённое серверное подключение</footer>
  </main>;
}
