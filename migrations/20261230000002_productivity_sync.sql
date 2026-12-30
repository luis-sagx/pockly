create table public.pockly_productivity_versions (
  owner_id text primary key references auth."user"(id) on delete cascade,
  revision integer not null check (revision > 0),
  mutation_id uuid not null,
  updated_at timestamptz not null default now()
);

create table public.pockly_tasks (
  owner_id text not null references public.pockly_productivity_versions(owner_id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  position integer not null check (position between 0 and 199),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null check (char_length(description) <= 4000),
  horizon text not null check (horizon in ('today', 'week', 'someday')),
  priority text not null check (priority in ('high', 'medium', 'low')),
  created_at bigint not null check (created_at between 0 and 8640000000000000),
  updated_at bigint not null check (updated_at between created_at and 8640000000000000),
  primary key (owner_id, id)
);

create table public.pockly_task_checklist_items (
  owner_id text not null,
  task_id text not null,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  position integer not null check (position between 0 and 49),
  text text not null check (char_length(btrim(text)) between 1 and 500),
  checked boolean not null,
  primary key (owner_id, task_id, id),
  foreign key (owner_id, task_id) references public.pockly_tasks(owner_id, id) on delete cascade
);

create table public.pockly_habits (
  owner_id text not null references public.pockly_productivity_versions(owner_id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at bigint not null check (created_at between 0 and 8640000000000000),
  archived boolean not null,
  sort_order integer not null check (sort_order >= 0),
  primary key (owner_id, id)
);

create table public.pockly_habit_logs (
  owner_id text not null,
  habit_id text not null,
  log_date date not null,
  primary key (owner_id, habit_id, log_date),
  foreign key (owner_id, habit_id) references public.pockly_habits(owner_id, id) on delete cascade
);

alter table public.pockly_productivity_versions enable row level security;
alter table public.pockly_tasks enable row level security;
alter table public.pockly_task_checklist_items enable row level security;
alter table public.pockly_habits enable row level security;
alter table public.pockly_habit_logs enable row level security;

create policy own_productivity_version on public.pockly_productivity_versions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_tasks on public.pockly_tasks for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_task_checklist on public.pockly_task_checklist_items for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_habits on public.pockly_habits for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_habit_logs on public.pockly_habit_logs for select to authenticated
  using (owner_id = (select auth.uid()));

grant select on public.pockly_productivity_versions, public.pockly_tasks,
  public.pockly_task_checklist_items, public.pockly_habits, public.pockly_habit_logs to authenticated;

-- One snapshot and its revision are read from the same database statement.
create function public.pockly_get_productivity() returns jsonb
language sql stable set search_path = ''
as $$
  with caller as (select auth.uid() as owner_id)
  select jsonb_build_object(
    'revision', coalesce(v.revision, 0),
    'updated_at', v.updated_at,
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'title', t.title, 'description', t.description,
        'horizon', t.horizon, 'priority', t.priority, 'createdAt', t.created_at, 'updatedAt', t.updated_at,
        'checklist', coalesce((
          select jsonb_agg(jsonb_build_object('id', c.id, 'text', c.text, 'checked', c.checked) order by c.position)
          from public.pockly_task_checklist_items as c where c.owner_id = caller.owner_id and c.task_id = t.id
        ), '[]'::jsonb)
      ) order by t.position)
      from public.pockly_tasks as t where t.owner_id = caller.owner_id
    ), '[]'::jsonb),
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id, 'name', h.name, 'color', h.color, 'createdAt', h.created_at,
        'archived', h.archived, 'sortOrder', h.sort_order
      ) order by h.sort_order, h.id)
      from public.pockly_habits as h where h.owner_id = caller.owner_id
    ), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object('habitId', l.habit_id, 'date', to_char(l.log_date, 'YYYY-MM-DD'))
        order by l.habit_id, l.log_date)
      from public.pockly_habit_logs as l where l.owner_id = caller.owner_id
    ), '[]'::jsonb)
  )
  from caller left join public.pockly_productivity_versions as v using (owner_id);
$$;

-- A snapshot contains only the tasks and habits a user explicitly opts to synchronize.
-- A collection revision prevents a stale device from resurrecting a deleted item.
create function public.pockly_save_productivity(
  p_expected_revision integer, p_mutation_id uuid, p_tasks jsonb, p_habits jsonb, p_logs jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor text := auth.uid();
  saved public.pockly_productivity_versions%rowtype;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_mutation_id is null or p_expected_revision is null or p_expected_revision < 0 then
    raise exception using errcode = '22023', message = 'INVALID_PRODUCTIVITY_MUTATION';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pockly_productivity:' || actor, 0));
  select * into saved from public.pockly_productivity_versions where owner_id = actor;
  if saved.mutation_id = p_mutation_id then
    return public.pockly_get_productivity();
  end if;
  if coalesce(saved.revision, 0) <> p_expected_revision then
    raise exception using errcode = 'PT409', message = 'PRODUCTIVITY_REVISION_CONFLICT';
  end if;

  if jsonb_typeof(p_tasks) is distinct from 'array' or jsonb_typeof(p_habits) is distinct from 'array'
      or jsonb_typeof(p_logs) is distinct from 'array'
      or pg_column_size(p_tasks) + pg_column_size(p_habits) + pg_column_size(p_logs) > 524288 then
    raise exception using errcode = '22023', message = 'INVALID_PRODUCTIVITY_SNAPSHOT';
  end if;
  if jsonb_array_length(p_tasks) > 200 or jsonb_array_length(p_habits) > 64 or jsonb_array_length(p_logs) > 5000 then
    raise exception using errcode = '22023', message = 'PRODUCTIVITY_LIMIT_REACHED';
  end if;

  insert into public.pockly_productivity_versions (owner_id, revision, mutation_id)
    values (actor, p_expected_revision + 1, p_mutation_id)
    on conflict (owner_id) do update set revision = excluded.revision, mutation_id = excluded.mutation_id,
      updated_at = now();

  delete from public.pockly_tasks where owner_id = actor;
  delete from public.pockly_habits where owner_id = actor;

  insert into public.pockly_tasks (owner_id, id, position, title, description, horizon, priority, created_at, updated_at)
    select actor, t.id, ordinality - 1, t.title, t.description, t.horizon, t.priority, t."createdAt", t."updatedAt"
    from jsonb_array_elements(p_tasks) with ordinality as input(value, ordinality)
    cross join lateral jsonb_to_record(input.value) as t(
      id text, title text, description text, horizon text, priority text, "createdAt" bigint, "updatedAt" bigint
    );

  insert into public.pockly_task_checklist_items (owner_id, task_id, id, position, text, checked)
    select actor, t.id, c.value->>'id', c.ordinality - 1, c.value->>'text', (c.value->>'checked')::boolean
    from jsonb_to_recordset(p_tasks) as t(id text, checklist jsonb)
    cross join lateral jsonb_array_elements(t.checklist) with ordinality as c(value, ordinality);

  insert into public.pockly_habits (owner_id, id, name, color, created_at, archived, sort_order)
    select actor, h.id, h.name, h.color, h."createdAt", h.archived, h."sortOrder"
    from jsonb_to_recordset(p_habits) as h(
      id text, name text, color text, "createdAt" bigint, archived boolean, "sortOrder" integer
    );

  insert into public.pockly_habit_logs (owner_id, habit_id, log_date)
    select actor, l."habitId", l."date"
    from jsonb_to_recordset(p_logs) as l("habitId" text, "date" date);

  return public.pockly_get_productivity();
end;
$$;

revoke all on function public.pockly_get_productivity() from public;
revoke all on function public.pockly_save_productivity(integer, uuid, jsonb, jsonb, jsonb) from public;
grant execute on function public.pockly_get_productivity() to authenticated;
grant execute on function public.pockly_save_productivity(integer, uuid, jsonb, jsonb, jsonb) to authenticated;
