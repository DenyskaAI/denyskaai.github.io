// Створення, видалення акаунтів і зміна паролів. Секретний ключ Clerk живе ТІЛЬКИ тут.
import { createClerkClient, verifyToken } from "npm:@clerk/backend@2";
import { createClient } from "npm:@supabase/supabase-js@2";

const origin = Deno.env.get("SITE_ORIGIN") ?? "https://deagorn.github.io"; // origin сайту, без шляху
const secretKey = Deno.env.get("CLERK_SECRET_KEY")!;
const clerk = createClerkClient({ secretKey });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let caller: string;
  try {
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    caller = (await verifyToken(token, { secretKey, authorizedParties: [origin] })).sub;
  } catch {
    return reply({ error: "Увійдіть знову" }, 401);
  }
  try {
    const { data: me } = await db.from("profiles").select("role, active").eq("id", caller).single();
    if (!me?.active || !["admin", "teacher"].includes(me.role)) return reply({ error: "Немає прав" }, 403);
    const b = await req.json();

    if (b.action === "create") {
      const role = me.role === "admin" && b.role === "teacher" ? "teacher" : "student";
      const user = await clerk.users.createUser({ username: b.username, password: b.password, firstName: b.full_name });
      const { error } = await db.from("profiles").upsert({
        id: user.id, username: b.username, full_name: b.full_name, role,
        teacher_id: me.role === "teacher" ? caller : null,
      });
      if (error) { await clerk.users.deleteUser(user.id); throw error; }
      return reply({ id: user.id });
    }

    // Дії над наявним акаунтом: учитель може лише зі СВОЇМИ учнями
    const { data: target } = await db.from("profiles").select("role, teacher_id").eq("id", b.id).single();
    const mine = target?.role === "student" && target.teacher_id === caller;
    if (!target || b.id === caller || (me.role !== "admin" && !mine)) return reply({ error: "Немає прав" }, 403);

    if (b.action === "password") {
      await clerk.users.updateUser(b.id, { password: b.password, signOutOfOtherSessions: true });
    } else if (b.action === "delete") {
      await clerk.users.deleteUser(b.id);
      const { error } = await db.from("profiles").delete().eq("id", b.id);
      if (error) throw error;
    } else return reply({ error: "Невідома дія" }, 400);
    return reply({ ok: true });
  } catch (e) {
    const err = e as { errors?: { longMessage?: string; message: string }[]; message?: string };
    return reply({ error: err.errors?.[0]?.longMessage ?? err.errors?.[0]?.message ?? err.message ?? "Помилка" }, 400);
  }
});
