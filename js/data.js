import { CONFIG } from "./config.js";

// ?demo у адресі вмикає демо без Clerk і Supabase (дані лише в цьому браузері)
export const DEMO = new URLSearchParams(location.search).has("demo") || !CONFIG.CLERK_PUBLISHABLE_KEY || !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;
export const TABLES = ["profiles", "courses", "lessons", "groups", "group_members", "access", "progress"];
const uid = () => crypto.randomUUID();

/* ---------- ДЕМО ---------- */
function seed() {
  const p = (id, username, full_name, role, teacher_id = null) => ({ id, username, full_name, role, teacher_id, active: true });
  return {
    profiles: [p("admin", "admin", "Головний Адмін", "admin"), p("teacher", "olena", "Олена Вчитель", "teacher"),
      p("student", "denys", "Денис", "student", "teacher"), p("student2", "yehor", "Єгор", "student", "teacher")],
    courses: [{ id: "c1", owner_id: "teacher", title: "Roblox: Tower Defense", emoji: "🏰", description: "Створюємо власну гру крок за кроком.", published: true }],
    lessons: [1, 2, 3].map(n => ({
      id: "l" + n, course_id: "c1", position: n, published: true,
      title: ["Дизайн карти", "Хвилі та вороги", "Рух по точках"][n - 1],
      steps: [
        { id: "s1", title: "Підготовка", blocks: [{ type: "text", text: "**Твоя задача:** відкрий Roblox Studio.\n- створи новий проєкт\n- назви його `TowerDefense`" }, { type: "hint", text: "Обери шаблон Baseplate." }] },
        { id: "s2", title: "Пишемо код", blocks: [{ type: "code", text: 'local Players = game:GetService("Players")\nprint("Привіт, EduPlace!")' }] }
      ]
    })),
    groups: [{ id: "g1", name: "3 група", teacher_id: "teacher", archived: false }],
    group_members: [{ group_id: "g1", student_id: "student" }, { group_id: "g1", student_id: "student2" }],
    access: [{ id: "a1", course_id: "c1", group_id: "g1", student_id: null, lessons_open: 2 }],
    progress: [{ student_id: "student", lesson_id: "l1", step_id: "s1" }]
  };
}

function demoDb() {
  const KEY = "eduplace-demo-v1";
  let mem;
  try { mem = JSON.parse(localStorage.getItem(KEY)); } catch {}
  mem ||= seed();
  let current = "";
  try { current = sessionStorage.getItem("eduplace-user") || ""; } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch {} };
  const hit = (row, match) => Object.entries(match).every(([k, v]) => row[k] === v);
  const me = () => mem.profiles.find(p => p.id === current && p.active) || null;

  function visible(t) {
    const u = me(), rows = mem[t];
    if (!u) return [];
    if (u.role === "admin") return rows;
    if (u.role === "teacher") {
      const courses = mem.courses.filter(c => c.owner_id === u.id).map(c => c.id);
      const groups = mem.groups.filter(g => g.teacher_id === u.id).map(g => g.id);
      const lessons = mem.lessons.filter(l => courses.includes(l.course_id)).map(l => l.id);
      return rows.filter({
        profiles: r => r.id === u.id || r.teacher_id === u.id,
        courses: r => courses.includes(r.id), lessons: r => courses.includes(r.course_id),
        groups: r => groups.includes(r.id), group_members: r => groups.includes(r.group_id),
        access: r => courses.includes(r.course_id), progress: r => lessons.includes(r.lesson_id)
      }[t]);
    }
    const mine = mem.group_members.filter(m => m.student_id === u.id).map(m => m.group_id);
    const open = c => Math.max(0, ...mem.access.filter(a => a.course_id === c && (a.student_id === u.id || mine.includes(a.group_id))).map(a => a.lessons_open));
    const courses = mem.courses.filter(c => c.published && open(c.id) > 0);
    return rows.filter({
      profiles: r => r.id === u.id,
      courses: r => courses.includes(r),
      lessons: r => r.published && courses.some(c => c.id === r.course_id) && r.position <= open(r.course_id),
      progress: r => r.student_id === u.id,
      groups: () => false, group_members: () => false, access: () => false
    }[t]);
  }

  return {
    async init() { return me(); },
    loginAs(id) { current = id; try { sessionStorage.setItem("eduplace-user", id); } catch {} },
    async signOut() { this.loginAs(""); },
    reset() { mem = seed(); save(); },
    async me() { return me(); },
    async all(t) { return structuredClone(visible(t)); },
    async insert(t, row) {
      const r = { ...row };
      if (!["group_members", "progress"].includes(t)) r.id ||= uid();
      mem[t].push(r); save(); return r;
    },
    async update(t, match, patch) { mem[t].filter(r => hit(r, match)).forEach(r => Object.assign(r, patch)); save(); },
    async remove(t, match) {
      const gone = mem[t].filter(r => hit(r, match));
      mem[t] = mem[t].filter(r => !gone.includes(r));
      for (const r of gone) {
        if (t === "courses") for (const l of mem.lessons.filter(l => l.course_id === r.id)) await this.remove("lessons", { id: l.id });
        if (t === "courses") mem.access = mem.access.filter(a => a.course_id !== r.id);
        if (t === "lessons") mem.progress = mem.progress.filter(p => p.lesson_id !== r.id);
        if (t === "groups") {
          mem.group_members = mem.group_members.filter(m => m.group_id !== r.id);
          mem.access = mem.access.filter(a => a.group_id !== r.id);
        }
      }
      save();
    },
    async account(a) {
      if (a.action === "create") {
        if (mem.profiles.some(p => p.username === a.username)) throw new Error("Такий логін уже є");
        await this.insert("profiles", { username: a.username, full_name: a.full_name, role: a.role,
          teacher_id: me().role === "teacher" ? current : (a.teacher_id || null), active: true });
      }
      if (a.action === "delete") {
        mem.profiles = mem.profiles.filter(p => p.id !== a.id);
        for (const t of ["group_members", "access", "progress"]) mem[t] = mem[t].filter(r => r.student_id !== a.id);
        save();
      }
    },
    async upload(file) {
      return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
    }
  };
}

/* ---------- СПРАВЖНІЙ РЕЖИМ: Clerk + Supabase ---------- */
function script(src, attrs = {}) {
  return new Promise((ok, no) => {
    const s = document.createElement("script");
    Object.assign(s, { src, async: false, crossOrigin: "anonymous", onload: ok, onerror: () => no(new Error("Не вдалося завантажити " + src)) });
    for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
    document.head.appendChild(s);
  });
}

function liveDb() {
  let sb, clerk;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  return {
    async init() {
      const key = CONFIG.CLERK_PUBLISHABLE_KEY;
      const domain = atob(key.split("_")[2]).slice(0, -1);
      await script(`https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js`);
      await script(`https://${domain}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, { "data-clerk-publishable-key": key });
      const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
      clerk = window.Clerk;
      await clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor }, appearance: { variables: { colorPrimary: "#0d9488" } } });
      sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { accessToken: async () => clerk.session?.getToken() ?? null });
      if (!clerk.user) { clerk.addListener(({ user }) => { if (user) location.reload(); }); return null; }
      check(await sb.rpc("ensure_profile", {
        p_username: clerk.user.username || "",
        p_name: clerk.user.fullName || clerk.user.username || ""
      }));
      return this.me();
    },
    mountSignIn(el) {
      const back = location.origin + location.pathname; // повертаємо на сторінку сайту, а не в корінь домену
      clerk.mountSignIn(el, { fallbackRedirectUrl: back, signUpFallbackRedirectUrl: back });
    },
    async signOut() { await clerk.signOut(); location.hash = ""; location.reload(); },
    async me() { return check(await sb.from("profiles").select("*").eq("id", clerk.user.id).single()); },
    async all(t) {
      const out = [], order = { group_members: ["group_id", "student_id"], progress: ["student_id", "lesson_id", "step_id"] }[t] || ["id"];
      for (let from = 0; ; from += 1000) {
        let q = sb.from(t).select("*");
        order.forEach(c => { q = q.order(c); });
        const rows = check(await q.range(from, from + 999));
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
    async insert(t, row) { return check(await sb.from(t).insert(row).select().single()); },
    async update(t, match, patch) {
      if (!check(await sb.from(t).update(patch).match(match).select()).length) throw new Error("Немає прав на зміну");
    },
    async remove(t, match) {
      if (!check(await sb.from(t).delete().match(match).select()).length) throw new Error("Не вдалося видалити");
    },
    async account(body) {
      const { data, error } = await sb.functions.invoke("accounts", { body });
      if (error) {
        const info = await error.context?.json?.().catch(() => null);
        throw new Error(info?.error || error.message);
      }
      return data;
    },
    async upload(file) {
      const path = `${clerk.user.id}/${uid()}.${file.name.split(".").pop().toLowerCase()}`;
      check(await sb.storage.from("course-images").upload(path, file));
      return sb.storage.from("course-images").getPublicUrl(path).data.publicUrl;
    }
  };
}

export const db = DEMO ? demoDb() : liveDb();
