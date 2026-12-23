import { db, DEMO, TABLES } from "./data.js";

const app = document.getElementById("app");
let me = null, S = {}, draft = null, dirty = false, lastHash = location.hash, query = "";

/* ---------- допоміжне ---------- */
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ROLES = { admin: "Головний адмін", teacher: "Учитель", student: "Учень", pending: "Очікує" };
const staff = () => me.role === "admin" || me.role === "teacher";
const by = (t, id) => S[t].find(r => r.id === id);
const name = id => { const p = by("profiles", id); return p ? p.full_name || p.username : "—"; };
const lessonsOf = c => S.lessons.filter(l => l.course_id === c).sort((a, b) => a.position - b.position);
const students = () => S.profiles.filter(p => p.role === "student");
const doneSet = sid => new Set(S.progress.filter(p => p.student_id === sid).map(p => p.lesson_id + ":" + p.step_id));
function percent(sid, lessons) {
  const done = doneSet(sid);
  const all = lessons.flatMap(l => l.steps.map(s => l.id + ":" + s.id));
  const n = all.filter(k => done.has(k)).length;
  return { n, total: all.length, pct: all.length ? Math.round(n / all.length * 100) : 0 };
}
const bar = p => `<div class="bar"><i style="width:${p.pct}%"></i></div><small>${p.n} з ${p.total} кроків · ${p.pct}%</small>`;
const option = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
const btn = (act, label, data = "", cls = "") => `<button type="button" class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

/* Текст уроку: спершу екранування, потім лише **жирний**, `код` і списки */
function rich(text) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");
  let out = "", list = false;
  for (const line of String(text || "").split("\n")) {
    const item = line.startsWith("- ");
    if (item !== list) { out += item ? "<ul>" : "</ul>"; list = item; }
    out += item ? `<li>${inline(line.slice(2))}</li>` : `<p>${inline(line) || "&nbsp;"}</p>`;
  }
  return out + (list ? "</ul>" : "");
}
const BLOCKS = { text: "📄 Пояснення", code: "⌨️ Lua-код", image: "🖼 Скриншот", youtube: "▶️ YouTube", wordwall: "🎮 Wordwall", task: "⭐ Додаткове завдання", hint: "💡 Підказка", divider: "— Роздільник" };
function block(b) {
  const t = String(b.text || "").trim();
  if (b.type === "text") return `<div>${rich(t)}</div>`;
  if (b.type === "code") return `<pre><code>${esc(b.text)}</code></pre>`;
  if (b.type === "task") return `<div class="note task">⭐ ${rich(t)}</div>`;
  if (b.type === "hint") return `<details class="note"><summary>💡 Підказка</summary>${rich(t)}</details>`;
  if (b.type === "divider") return "<hr>";
  if (b.type === "image") return /^(https:\/\/|data:image\/)/.test(t) ? `<img src="${esc(t)}" alt="Скриншот до кроку">` : "";
  if (b.type === "youtube") {
    const id = t.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/)?.[1];
    return id ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="YouTube" allowfullscreen></iframe>` : "";
  }
  if (b.type === "wordwall") {
    const url = t.match(/https:\/\/wordwall\.net\/[^\s"'<>]*embed[^\s"'<>]*/)?.[0];
    return url ? `<iframe src="${esc(url)}" title="Wordwall" allowfullscreen></iframe>` : "";
  }
  return "";
}

/* ---------- каркас ---------- */
function shell(title, body) {
  const nav = [["", "🏠 Головна"]];
  if (staff()) nav.push(["courses", "📚 Курси"], ["groups", "👥 Групи"], ["users", me.role === "admin" ? "🛡 Користувачі" : "🎓 Учні"]);
  const cur = location.hash.slice(2).split("/")[0];
  return `<aside>
      <a class="brand" href="#/"><img src="assets/logo.svg" alt=""><span>Edu<b>Place</b></span></a>
      <nav>${nav.map(([h, l]) => `<a href="#/${h}" class="${cur === h ? "on" : ""}">${l}</a>`).join("")}</nav>
      <div class="who"><b>${esc(me.full_name || me.username)}</b><small>${ROLES[me.role]}</small>${btn("logout", "Вийти", "", "ghost")}</div>
    </aside>
    <main>${DEMO ? `<div class="demo">Демо-режим: дані зберігаються лише в цьому браузері. ${btn("reset", "Скинути демо", "", "small")}</div>` : ""}
      <h1>${esc(title)}</h1>${body}</main>`;
}

/* ---------- сторінки ---------- */
function home() {
  if (me.role === "student") {
    const cards = S.courses.map(c => `<a class="card" href="#/learn/${c.id}"><span class="emoji">${esc(c.emoji)}</span><h3>${esc(c.title)}</h3><p>${esc(c.description)}</p>${bar(percent(me.id, lessonsOf(c.id)))}</a>`).join("");
    return shell(`Привіт, ${me.full_name || me.username} ✦`, cards ? `<div class="grid">${cards}</div>` : `<p class="card">Тобі ще не відкрили жодного курсу. Звернися до вчителя.</p>`);
  }
  const stats = [["Курсів", S.courses.length], ["Активних груп", S.groups.filter(g => !g.archived).length], ["Учнів", students().length]];
  if (me.role === "admin") stats.push(["Учителів", S.profiles.filter(p => p.role === "teacher").length], ["Чекають на роль", S.profiles.filter(p => p.role === "pending").length]);
  return shell(me.role === "admin" ? "Панель головного адміна" : "Панель учителя",
    `<div class="grid stats">${stats.map(([l, v]) => `<div class="card"><small>${l}</small><strong>${v}</strong></div>`).join("")}</div>
     <p><a class="btn" href="#/courses">Відкрити курси →</a> <a class="btn ghost" href="#/users">Додати учня →</a></p>`);
}

function courses() {
  const cards = S.courses.map(c => `<a class="card" href="#/course/${c.id}"><span class="emoji">${esc(c.emoji)}</span><h3>${esc(c.title)}</h3>
    <p>${esc(c.description)}</p><span class="tag ${c.published ? "ok" : ""}">${c.published ? "Опубліковано" : "Чернетка"}</span>
    <small>${lessonsOf(c.id).length} уроків${me.role === "admin" ? " · " + esc(name(c.owner_id)) : ""}</small></a>`).join("");
  return shell("Курси", `<div class="grid">${cards}</div>
    <form class="card row" data-form="course"><h3>Новий курс</h3>
      <input name="emoji" value="📘" maxlength="4" class="tiny" aria-label="Значок">
      <input name="title" placeholder="Назва курсу" required>
      <input name="description" placeholder="Короткий опис">
      <button class="btn">+ Створити</button></form>
    <p><label class="btn ghost">⬆ Імпортувати курс (JSON)<input type="file" accept=".json" data-change="import" hidden></label></p>`);
}

function course(id) {
  const c = by("courses", id);
  if (!c) return shell("Курс не знайдено", "");
  const ls = lessonsOf(id);
  const rows = ls.map((l, i) => `<li><span><b>${i + 1}.</b> ${esc(l.title)} <span class="tag ${l.published ? "ok" : ""}">${l.published ? "Опубліковано" : "Чернетка"}</span></span>
    <span>${btn("move", "↑", `data-id="${l.id}" data-d="-1" aria-label="Вище"`, "small ghost")}${btn("move", "↓", `data-id="${l.id}" data-d="1" aria-label="Нижче"`, "small ghost")}
    <a class="btn small" href="#/lesson/${l.id}">Редагувати</a>${btn("del-lesson", "✕", `data-id="${l.id}" aria-label="Видалити"`, "small danger")}</span></li>`).join("");

  const grants = S.access.filter(a => a.course_id === id);
  const who = a => a.group_id ? "👥 " + (by("groups", a.group_id)?.name || "група") : "🎓 " + name(a.student_id);
  const targets = [...S.groups.filter(g => !g.archived).map(g => ["g:" + g.id, "Група: " + g.name]), ...students().map(s => ["s:" + s.id, "Учень: " + (s.full_name || s.username)])];

  const inCourse = students().filter(s => grants.some(a => a.student_id === s.id || S.group_members.some(m => m.group_id === a.group_id && m.student_id === s.id)));
  const progress = inCourse.map(s => {
    const open = Math.max(0, ...grants.filter(a => a.student_id === s.id || S.group_members.some(m => m.group_id === a.group_id && m.student_id === s.id)).map(a => a.lessons_open));
    return `<li><span>${esc(s.full_name || s.username)}</span><span class="grow">${bar(percent(s.id, ls.filter(l => l.published && l.position <= open)))}</span></li>`;
  }).join("");

  return shell(`${c.emoji} ${c.title}`, `
    <form class="card row" data-form="course-edit" data-id="${id}">
      <input name="emoji" value="${esc(c.emoji)}" maxlength="4" class="tiny" aria-label="Значок">
      <input name="title" value="${esc(c.title)}" required aria-label="Назва">
      <input name="description" value="${esc(c.description)}" aria-label="Опис">
      <button class="btn">Зберегти</button>
      ${btn("publish-course", c.published ? "Зняти з публікації" : "Опублікувати", `data-id="${id}"`, "ghost")}
      ${btn("export", "⬇ Експорт", `data-id="${id}"`, "ghost")}
      ${btn("del-course", "Видалити курс", `data-id="${id}"`, "danger")}
    </form>
    <section class="card"><h3>Уроки</h3><ul class="list">${rows || "<li>Ще немає уроків</li>"}</ul>
      <form class="row" data-form="lesson" data-id="${id}"><input name="title" placeholder="Назва уроку" required><button class="btn">+ Додати урок</button></form></section>
    <section class="card"><h3>Доступ до курсу</h3>
      <p class="muted">Учень бачить опубліковані уроки з 1-го до вказаного номера. Курс теж має бути опублікований.</p>
      <ul class="list">${grants.map(a => `<li><span>${esc(who(a))}</span><span>Відкрито уроків:
        <input type="number" class="tiny" min="0" max="${ls.length}" value="${a.lessons_open}" data-change="open" data-id="${a.id}" aria-label="Відкрито уроків">
        ${btn("del-access", "Забрати", `data-id="${a.id}"`, "small danger")}</span></li>`).join("")}</ul>
      <form class="row" data-form="access" data-id="${id}">
        <select name="target" required aria-label="Кому">${option("", "Кому відкрити…")}${targets.map(([v, l]) => option(v, l)).join("")}</select>
        <input name="open" type="number" class="tiny" min="1" max="${Math.max(1, ls.length)}" value="1" aria-label="Скільки уроків">
        <button class="btn">Відкрити доступ</button></form></section>
    <section class="card"><h3>Прогрес учнів</h3><ul class="list">${progress || "<li>Поки нікого</li>"}</ul></section>`);
}

function editor(id) {
  const l = by("lessons", id);
  if (!l) return shell("Урок не знайдено", "");
  if (draft?.id !== id) draft = structuredClone(l);
  const steps = draft.steps.map((s, i) => `<section class="card">
    <div class="row"><b>Крок ${i + 1}</b><input value="${esc(s.title)}" data-edit="step" data-s="${i}" aria-label="Назва кроку">
      ${btn("step-up", "↑", `data-s="${i}" aria-label="Вище"`, "small ghost")}${btn("step-del", "✕", `data-s="${i}" aria-label="Видалити крок"`, "small danger")}</div>
    ${s.blocks.map((b, j) => {
      const at = `data-s="${i}" data-b="${j}"`;
      const field = b.type === "divider" ? "<hr>"
        : ["text", "code", "task", "hint"].includes(b.type) ? `<textarea rows="${b.type === "code" ? 8 : 4}" class="${b.type === "code" ? "mono" : ""}" data-edit="block" ${at}>${esc(b.text)}</textarea>`
        : `<input value="${esc(b.text)}" placeholder="Посилання https://…" data-edit="block" ${at}>${b.type === "image" ? `<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-change="upload" ${at}>` : ""}`;
      return `<div class="blk"><div class="row between"><small>${BLOCKS[b.type]}</small><span>${btn("blk-up", "↑", at + ' aria-label="Вище"', "small ghost")}${btn("blk-del", "✕", at + ' aria-label="Видалити блок"', "small danger")}</span></div>${field}</div>`;
    }).join("")}
    <div class="row"><select data-new="${i}" aria-label="Тип блоку">${Object.entries(BLOCKS).map(([v, t]) => option(v, t)).join("")}</select>${btn("blk-add", "+ Додати блок", `data-s="${i}"`, "ghost")}</div>
  </section>`).join("");
  return shell("Редактор уроку", `
    <p><a href="#/course/${l.course_id}">← До курсу</a></p>
    <div class="card row"><input value="${esc(draft.title)}" data-edit="title" aria-label="Назва уроку">
      <label><input type="checkbox" data-change="pub" ${draft.published ? "checked" : ""}> Опубліковано</label>
      <a class="btn ghost" href="#/play/${id}/0">Перегляд як учень</a></div>
    <p class="muted">У тексті: **жирний**, \`код\`, рядок із «- » стає списком.</p>
    ${steps}
    <div class="row sticky">${btn("step-add", "+ Додати крок", "", "ghost")}${btn("save", "💾 Зберегти урок")}</div>`);
}

function learn(courseId) {
  const c = by("courses", courseId);
  if (!c) return shell("Курс недоступний", "");
  const done = doneSet(me.id);
  const rows = lessonsOf(courseId).map(l => {
    const next = Math.max(0, l.steps.findIndex(s => !done.has(l.id + ":" + s.id)));
    return `<a class="card" href="#/play/${l.id}/${next}"><small>Урок ${l.position}</small><h3>${esc(l.title)}</h3>${bar(percent(me.id, [l]))}</a>`;
  }).join("");
  return shell(`${c.emoji} ${c.title}`, `<div class="grid">${rows}</div>`);
}

function play(lessonId, index) {
  const l = staff() && draft?.id === lessonId ? draft : by("lessons", lessonId);
  if (!l) return shell("Урок ще закритий", `<p><a href="#/">← На головну</a></p>`);
  const i = Math.min(Math.max(+index || 0, 0), Math.max(0, l.steps.length - 1));
  const s = l.steps[i];
  const done = doneSet(me.id);
  const nav = l.steps.map((x, n) => `<a href="#/play/${lessonId}/${n}" class="chip ${n === i ? "on" : ""}">${done.has(lessonId + ":" + x.id) ? "✓ " : ""}${n + 1}. ${esc(x.title)}</a>`).join("");
  return shell(l.title, `
    <p><a href="${staff() ? "#/lesson/" + lessonId : "#/learn/" + l.course_id}">← Назад</a></p>
    <div class="chips">${nav}</div>
    ${s ? `<section class="card lesson"><h2>${esc(s.title)}</h2>${s.blocks.map(block).join("")}</section>
    <div class="row between">${i > 0 ? `<a class="btn ghost" href="#/play/${lessonId}/${i - 1}">← Попередній</a>` : "<span></span>"}
      ${me.role === "student" ? btn("done", done.has(lessonId + ":" + s.id) ? "✓ Виконано (скасувати)" : "Позначити виконаним", `data-l="${lessonId}" data-s="${esc(s.id)}"`) : ""}
      ${i < l.steps.length - 1 ? `<a class="btn ghost" href="#/play/${lessonId}/${i + 1}">Наступний →</a>` : "<span></span>"}</div>` : `<p class="card">У цьому уроці ще немає кроків.</p>`}`);
}

function groups() {
  const teachers = S.profiles.filter(p => p.role === "teacher" || p.role === "admin");
  const cards = [...S.groups].sort((a, b) => a.archived - b.archived).map(g => `<a class="card" href="#/group/${g.id}"><h3>👥 ${esc(g.name)}</h3>
    <small>${S.group_members.filter(m => m.group_id === g.id).length} учнів${me.role === "admin" ? " · " + esc(name(g.teacher_id)) : ""}</small>${g.archived ? '<span class="tag">Архів</span>' : ""}</a>`).join("");
  return shell("Групи", `<div class="grid">${cards}</div>
    <form class="card row" data-form="group"><input name="name" placeholder="Наприклад, Середа 16:00" required aria-label="Назва групи">
    ${me.role === "admin" ? `<select name="teacher" aria-label="Учитель">${teachers.map(t => option(t.id, t.full_name || t.username, me.id)).join("")}</select>` : ""}
    <button class="btn">+ Додати групу</button></form>`);
}

function group(id) {
  const g = by("groups", id);
  if (!g) return shell("Групу не знайдено", "");
  const members = S.group_members.filter(m => m.group_id === id);
  const free = students().filter(s => !members.some(m => m.student_id === s.id));
  return shell(g.name, `
    <form class="card row" data-form="rename" data-id="${id}"><input name="name" value="${esc(g.name)}" required aria-label="Назва"><button class="btn">Зберегти назву</button>
      ${btn("archive", g.archived ? "Повернути з архіву" : "📦 Архівувати", `data-id="${id}"`, "ghost")}
      ${members.length ? "" : btn("del-group", "Видалити порожню групу", `data-id="${id}"`, "danger")}</form>
    <section class="card"><h3>Учні групи</h3><ul class="list">${members.map(m => `<li><span>${esc(name(m.student_id))}</span>${btn("del-member", "Прибрати", `data-g="${id}" data-s="${m.student_id}"`, "small danger")}</li>`).join("") || "<li>Порожньо</li>"}</ul>
      <form class="row" data-form="member" data-id="${id}"><select name="student" required aria-label="Учень">${option("", "Обрати учня…")}${free.map(s => option(s.id, s.full_name || s.username)).join("")}</select><button class="btn">+ Додати в групу</button></form></section>
    <p class="muted">Доступ групи до уроків налаштовується на сторінці курсу.</p>`);
}

function userRows() {
  const list = S.profiles.filter(p => (me.role === "admin" || p.role === "student") && `${p.full_name} ${p.username}`.toLowerCase().includes(query.toLowerCase()));
  const teachers = S.profiles.filter(p => p.role === "teacher");
  return list.map(p => {
    const self = p.id === me.id, d = `data-id="${p.id}"`;
    const admin = me.role === "admin" && !self
      ? `<select data-change="role" ${d} aria-label="Роль">${Object.entries(ROLES).map(([v, t]) => option(v, t, p.role)).join("")}</select>
         ${p.role === "student" ? `<select data-change="teacher" ${d} aria-label="Учитель">${option("", "без учителя", p.teacher_id || "")}${teachers.map(t => option(t.id, t.full_name || t.username, p.teacher_id)).join("")}</select>` : ""}
         ${btn("block", p.active ? "Заблокувати" : "Розблокувати", d, "small ghost")}` : "";
    return `<li><span><b>${esc(p.full_name || p.username)}</b> <small>${esc(p.username)} · ${ROLES[p.role]}${p.active ? "" : " · заблокований"}</small></span>
      <span>${admin}${self ? "" : btn("password", "Пароль", d, "small ghost") + btn("del-user", "✕", d + ' aria-label="Видалити"', "small danger")}</span></li>`;
  }).join("") || "<li>Нікого не знайдено</li>";
}

function users() {
  const admin = me.role === "admin";
  return shell(admin ? "Користувачі" : "Мої учні", `
    <form class="card row" data-form="account"><h3>Новий акаунт</h3>
      <input name="full_name" placeholder="Ім'я" required aria-label="Ім'я">
      <input name="username" placeholder="Логін (латиницею)" required pattern="[A-Za-z0-9_\\-]{4,64}" title="4–64 символи: латиниця, цифри, _ або -" aria-label="Логін">
      <input name="password" type="password" placeholder="Пароль (від 8 символів)" minlength="8" required autocomplete="new-password" aria-label="Пароль">
      ${admin ? `<select name="role" aria-label="Роль">${option("student", "Учень")}${option("teacher", "Учитель")}</select>` : ""}
      <button class="btn">+ Створити</button></form>
    <section class="card"><input type="search" placeholder="Пошук за іменем або логіном" value="${esc(query)}" data-search aria-label="Пошук"><ul class="list" id="users">${userRows()}</ul></section>`);
}

/* ---------- вхід та маршрути ---------- */
function login() {
  if (!DEMO) {
    app.innerHTML = `<div class="login"><img src="assets/logo.svg" alt=""><h1>EduPlace</h1><p>Місце, де навчання стає ближчим.</p><div id="clerk"></div></div>`;
    db.mountSignIn(document.getElementById("clerk"));
    return;
  }
  app.innerHTML = `<div class="login"><img src="assets/logo.svg" alt=""><h1>EduPlace</h1><p>Демо: оберіть, ким увійти</p>
    ${[["admin", "🛡 Головний адмін"], ["teacher", "🧑‍🏫 Учитель"], ["student", "🎓 Учень"]].map(([id, l]) => btn("login", l, `data-id="${id}"`)).join("")}</div>`;
}

async function render() {
  if (!me) return login();
  if (me.role === "pending" || !me.active) {
    app.innerHTML = `<div class="login"><img src="assets/logo.svg" alt=""><h2>Акаунт ще не активований</h2><p>Попросіть адміністратора призначити вам роль.</p>${btn("logout", "Вийти")}</div>`;
    return;
  }
  const rows = await Promise.all(TABLES.map(t => db.all(t)));
  TABLES.forEach((t, i) => S[t] = rows[i]);
  const [page, id, extra] = location.hash.slice(2).split("/");
  const staffOnly = { courses, course, lesson: editor, groups, group, users };
  const open = { learn, play };
  const view = (staff() && staffOnly[page]) || open[page] || home;
  app.innerHTML = view(id, extra);
}

async function renumber(courseId) {
  const rows = (await db.all("lessons")).filter(l => l.course_id === courseId).sort((a, b) => a.position - b.position);
  for (const [i, l] of rows.entries()) if (l.position !== i + 1) await db.update("lessons", { id: l.id }, { position: i + 1 });
}
const swap = (arr, i) => { if (i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; };
const changed = () => { dirty = true; };

/* ---------- дії ---------- */
const actions = {
  async login(d) { db.loginAs(d.id); me = await db.me(); location.hash = "#/"; },
  async logout() { await db.signOut(); me = null; draft = null; dirty = false; },
  async reset() { if (confirm("Повернути початкові демо-дані?")) { db.reset(); draft = null; location.hash = "#/"; } },
  async "publish-course"(d) { await db.update("courses", { id: d.id }, { published: !by("courses", d.id).published }); },
  async "del-course"(d) { if (confirm("Видалити курс разом з уроками та прогресом?")) { await db.remove("courses", { id: d.id }); location.hash = "#/courses"; } },
  async "del-lesson"(d) { if (!confirm("Видалити урок?")) return; const c = by("lessons", d.id).course_id; await db.remove("lessons", { id: d.id }); await renumber(c); },
  async move(d) {
    const l = by("lessons", d.id), ls = lessonsOf(l.course_id), other = ls[ls.findIndex(x => x.id === l.id) + +d.d];
    if (!other) return;
    await db.update("lessons", { id: l.id }, { position: other.position });
    await db.update("lessons", { id: other.id }, { position: l.position });
  },
  async "del-access"(d) { await db.remove("access", { id: d.id }); },
  async archive(d) { await db.update("groups", { id: d.id }, { archived: !by("groups", d.id).archived }); },
  async "del-group"(d) { await db.remove("groups", { id: d.id }); location.hash = "#/groups"; },
  async "del-member"(d) { await db.remove("group_members", { group_id: d.g, student_id: d.s }); },
  async block(d) { await db.update("profiles", { id: d.id }, { active: !by("profiles", d.id).active }); },
  async password(d) {
    const password = prompt("Новий пароль (від 8 символів):");
    if (!password) return;
    await db.account({ action: "password", id: d.id, password });
    toast(DEMO ? "У демо паролі не зберігаються" : "Пароль змінено");
  },
  async "del-user"(d) { if (confirm("Видалити акаунт назавжди?")) await db.account({ action: "delete", id: d.id }); },
  async done(d) {
    const row = { student_id: me.id, lesson_id: d.l, step_id: d.s };
    if (doneSet(me.id).has(d.l + ":" + d.s)) await db.remove("progress", row); else await db.insert("progress", row);
  },
  async export(d) {
    const c = by("courses", d.id);
    const data = { title: c.title, emoji: c.emoji, description: c.description, lessons: lessonsOf(d.id).map(({ title, steps }) => ({ title, steps })) };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = "eduplace-course.json"; a.click(); URL.revokeObjectURL(a.href);
  },
  "step-add"() { draft.steps.push({ id: crypto.randomUUID(), title: "Новий крок", blocks: [{ type: "text", text: "" }] }); changed(); },
  "step-del"(d) { if (confirm("Видалити крок?")) { draft.steps.splice(+d.s, 1); changed(); } },
  "step-up"(d) { swap(draft.steps, +d.s); changed(); },
  "blk-add"(d) { draft.steps[d.s].blocks.push({ type: document.querySelector(`[data-new="${d.s}"]`).value, text: "" }); changed(); },
  "blk-del"(d) { draft.steps[d.s].blocks.splice(+d.b, 1); changed(); },
  "blk-up"(d) { swap(draft.steps[d.s].blocks, +d.b); changed(); },
  async save() {
    await db.update("lessons", { id: draft.id }, { title: draft.title, steps: draft.steps, published: draft.published });
    dirty = false; toast("Урок збережено");
  }
};

const forms = {
  async course(v) {
    const c = await db.insert("courses", { owner_id: me.id, title: v.title, emoji: v.emoji, description: v.description, published: false });
    location.hash = "#/course/" + c.id;
  },
  async "course-edit"(v, id) { await db.update("courses", { id }, v); toast("Збережено"); },
  async lesson(v, id) { await db.insert("lessons", { course_id: id, title: v.title, position: lessonsOf(id).length + 1, published: false, steps: [] }); },
  async access(v, id) {
    const [kind, target] = v.target.split(":");
    const key = { course_id: id, group_id: kind === "g" ? target : null, student_id: kind === "s" ? target : null };
    const old = S.access.find(a => a.course_id === id && a.group_id === key.group_id && a.student_id === key.student_id);
    if (old) await db.update("access", { id: old.id }, { lessons_open: +v.open });
    else await db.insert("access", { ...key, lessons_open: +v.open });
  },
  async group(v) { await db.insert("groups", { name: v.name, teacher_id: v.teacher || me.id, archived: false }); },
  async rename(v, id) { await db.update("groups", { id }, { name: v.name }); toast("Збережено"); },
  async member(v, id) { await db.insert("group_members", { group_id: id, student_id: v.student }); },
  async account(v) { await db.account({ action: "create", role: "student", ...v }); toast("Акаунт створено"); }
};

async function run(fn) {
  try { await fn(); } catch (e) { console.error(e); toast("Помилка: " + e.message); }
  await render().catch(e => toast("Помилка: " + e.message));
}

app.addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (b) run(() => actions[b.dataset.act](b.dataset));
});
app.addEventListener("submit", e => {
  const f = e.target.closest("[data-form]");
  if (!f) return;
  e.preventDefault();
  run(() => forms[f.dataset.form](Object.fromEntries(new FormData(f)), f.dataset.id));
});
app.addEventListener("input", e => {
  const t = e.target, d = t.dataset;
  if (d.search !== undefined) { query = t.value; document.getElementById("users").innerHTML = userRows(); }
  if (!d.edit) return;
  if (d.edit === "title") draft.title = t.value;
  if (d.edit === "step") draft.steps[d.s].title = t.value;
  if (d.edit === "block") draft.steps[d.s].blocks[d.b].text = t.value;
  changed();
});
app.addEventListener("change", e => {
  const t = e.target, d = t.dataset;
  const changes = {
    async open() { await db.update("access", { id: d.id }, { lessons_open: Math.max(0, +t.value) }); },
    async role() { await db.update("profiles", { id: d.id }, { role: t.value }); },
    async teacher() { await db.update("profiles", { id: d.id }, { teacher_id: t.value || null }); },
    pub() { draft.published = t.checked; changed(); },
    async upload() {
      const file = t.files[0];
      if (!file) return;
      if (file.size > (DEMO ? 1 : 10) * 1024 * 1024) throw new Error(DEMO ? "У демо картинка до 1 МБ" : "Картинка до 10 МБ");
      draft.steps[d.s].blocks[d.b].text = await db.upload(file); changed();
    },
    async import() {
      const data = JSON.parse(await t.files[0].text());
      if (!data.title || !Array.isArray(data.lessons)) throw new Error("Це не файл курсу EduPlace");
      const c = await db.insert("courses", { owner_id: me.id, title: data.title, emoji: data.emoji || "📘", description: data.description || "", published: false });
      for (const [i, l] of data.lessons.entries()) await db.insert("lessons", { course_id: c.id, position: i + 1, title: l.title, steps: l.steps || [], published: false });
      toast("Курс імпортовано як чернетку");
    }
  };
  if (changes[d.change]) run(changes[d.change]);
});

addEventListener("hashchange", () => {
  if (location.hash === lastHash) return;
  const target = location.hash.slice(2).split("/");
  const stays = draft && ["lesson", "play"].includes(target[0]) && target[1] === draft.id;
  if (dirty && !stays && !confirm("Є незбережені зміни в уроці. Вийти без збереження?")) { location.hash = lastHash; return; }
  if (!stays) { draft = null; dirty = false; }
  lastHash = location.hash; query = "";
  scrollTo(0, 0);
  run(() => {});
});
addEventListener("beforeunload", e => { if (dirty) e.preventDefault(); });

db.init().then(u => { me = u; return render(); })
  .catch(e => { console.error(e); app.innerHTML = `<p class="center">Помилка запуску: ${esc(e.message)}</p>`; });
