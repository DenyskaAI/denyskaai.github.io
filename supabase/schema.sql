-- EduPlace: уже застосовано до проєкту Supabase (залишено для довідки / нового проєкту).
create table public.profiles (
  id text primary key,                       -- Clerk User ID
  username text not null default '',
  full_name text not null default '',
  role text not null default 'pending' check (role in ('admin','teacher','student','pending')),
  teacher_id text references public.profiles(id) on delete set null,
  active boolean not null default true
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id text references public.profiles(id) on delete set null,
  title text not null, emoji text not null default '📘', description text not null default '',
  published boolean not null default false
);
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  position int not null, title text not null,
  steps jsonb not null default '[]', published boolean not null default false
);
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  teacher_id text references public.profiles(id) on delete set null,
  archived boolean not null default false
);
create table public.group_members (
  group_id uuid references public.groups(id) on delete cascade,
  student_id text references public.profiles(id) on delete cascade,
  primary key (group_id, student_id)
);
create table public.access (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  student_id text references public.profiles(id) on delete cascade,
  lessons_open int not null default 1 check (lessons_open >= 0),
  check ((group_id is null) <> (student_id is null)),
  unique (course_id, group_id), unique (course_id, student_id)
);
create table public.progress (
  student_id text references public.profiles(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  step_id text not null,
  primary key (student_id, lesson_id, step_id)
);

create function public.uid() returns text language sql stable as $$ select auth.jwt()->>'sub' $$;
create function public.my_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = uid() and active $$;
create function public.manages_course(c uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(my_role() = 'admin' or (my_role() = 'teacher' and exists(select 1 from courses where id = c and owner_id = uid())), false) $$;
create function public.manages_group(g uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(my_role() = 'admin' or (my_role() = 'teacher' and exists(select 1 from groups where id = g and teacher_id = uid())), false) $$;
create function public.my_student(s text) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((my_role() = 'admin' and exists(select 1 from profiles where id = s and role = 'student'))
   or (my_role() = 'teacher' and exists(select 1 from profiles where id = s and role = 'student' and teacher_id = uid())), false) $$;
create function public.open_lessons(c uuid) returns int language sql stable security definer set search_path = public as
$$ select coalesce(max(a.lessons_open), 0) from access a
   where a.course_id = c and my_role() = 'student'
     and (a.student_id = uid() or a.group_id in (select group_id from group_members where student_id = uid())) $$;
create function public.can_study(l uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from lessons x join courses c on c.id = x.course_id
   where x.id = l and x.published and c.published and x.position <= open_lessons(c.id)) $$;
create function public.manages_lesson(l uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from lessons where id = l and manages_course(course_id)) $$;

create function public.ensure_profile(p_username text, p_name text) returns void
language sql security definer set search_path = public as
$$ insert into profiles (id, username, full_name) select uid(), left(p_username, 100), left(p_name, 100)
   where uid() is not null on conflict (id) do nothing $$;

create function public.on_teacher_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.teacher_id is not null and old.teacher_id is distinct from new.teacher_id then
    delete from group_members where student_id = new.id and group_id in (select id from groups where teacher_id = old.teacher_id);
    delete from access where student_id = new.id and course_id in (select id from courses where owner_id = old.teacher_id);
  end if;
  return new;
end $$;
create trigger teacher_change after update of teacher_id on public.profiles for each row execute function public.on_teacher_change();

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.access enable row level security;
alter table public.progress enable row level security;

create policy p_read on public.profiles for select to authenticated using
  (id = uid() or my_role() = 'admin' or (my_role() = 'teacher' and teacher_id = uid()));
create policy p_admin on public.profiles for update to authenticated
  using (my_role() = 'admin' and id <> uid()) with check (my_role() = 'admin' and id <> uid());

create policy c_read on public.courses for select to authenticated using
  (my_role() = 'admin' or (my_role() = 'teacher' and owner_id = uid()) or (published and open_lessons(id) > 0));
create policy c_add on public.courses for insert to authenticated with check
  (my_role() = 'admin' or (my_role() = 'teacher' and owner_id = uid()));
create policy c_edit on public.courses for update to authenticated using
  (my_role() = 'admin' or (my_role() = 'teacher' and owner_id = uid()))
  with check (my_role() = 'admin' or (my_role() = 'teacher' and owner_id = uid()));
create policy c_del on public.courses for delete to authenticated using
  (my_role() = 'admin' or (my_role() = 'teacher' and owner_id = uid()));

create policy l_read on public.lessons for select to authenticated using
  (manages_course(course_id) or (published and position <= open_lessons(course_id)
    and exists(select 1 from courses c where c.id = course_id and c.published)));
create policy l_add on public.lessons for insert to authenticated with check (manages_course(course_id));
create policy l_edit on public.lessons for update to authenticated using (manages_course(course_id)) with check (manages_course(course_id));
create policy l_del on public.lessons for delete to authenticated using (manages_course(course_id));

create policy g_all on public.groups for all to authenticated
  using (my_role() = 'admin' or (my_role() = 'teacher' and teacher_id = uid()))
  with check (my_role() = 'admin' or (my_role() = 'teacher' and teacher_id = uid()));

create policy m_read on public.group_members for select to authenticated using (manages_group(group_id));
create policy m_add on public.group_members for insert to authenticated with check (manages_group(group_id) and my_student(student_id));
create policy m_del on public.group_members for delete to authenticated using (manages_group(group_id));

create policy a_read on public.access for select to authenticated using (manages_course(course_id));
create policy a_add on public.access for insert to authenticated with check
  (manages_course(course_id) and (manages_group(group_id) or my_student(student_id)));
create policy a_edit on public.access for update to authenticated using (manages_course(course_id))
  with check (manages_course(course_id) and (manages_group(group_id) or my_student(student_id)));
create policy a_del on public.access for delete to authenticated using (manages_course(course_id));

create policy pr_read on public.progress for select to authenticated using
  ((student_id = uid() and my_role() = 'student') or manages_lesson(lesson_id));
create policy pr_add on public.progress for insert to authenticated with check (student_id = uid() and can_study(lesson_id));
create policy pr_del on public.progress for delete to authenticated using (student_id = uid() and can_study(lesson_id));

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('course-images', 'course-images', true, 10485760, array['image/png','image/jpeg','image/webp','image/gif']);
create policy img_add on storage.objects for insert to authenticated with check
  (bucket_id = 'course-images' and public.my_role() in ('admin','teacher') and (storage.foldername(name))[1] = public.uid());

-- Службові функції недоступні без входу
alter function public.uid() set search_path = public;
revoke execute on function public.ensure_profile(text, text), public.can_study(uuid), public.manages_course(uuid), public.manages_group(uuid),
  public.manages_lesson(uuid), public.my_role(), public.my_student(text), public.open_lessons(uuid), public.uid() from public, anon;
grant execute on function public.ensure_profile(text, text), public.can_study(uuid), public.manages_course(uuid), public.manages_group(uuid),
  public.manages_lesson(uuid), public.my_role(), public.my_student(text), public.open_lessons(uuid), public.uid() to authenticated, service_role;
revoke execute on function public.on_teacher_change() from public, anon, authenticated;
