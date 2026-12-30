create schema if not exists private;

create table public.pockly_profiles (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80)
);

create table public.pockly_preferences (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  language text not null default 'en' check (language in ('en', 'es')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark'))
);

create table public.pockly_favorites (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  tool_id text not null check (tool_id ~ '^[A-Za-z0-9_/-]{1,80}$'),
  primary key (owner_id, tool_id)
);

create table public.pockly_workflows (
  owner_id text not null references auth."user"(id) on delete cascade,
  id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  input_kind text not null check (input_kind in ('text', 'json', 'image')),
  template_category text check (template_category in ('images', 'development', 'text', 'data', 'productivity')),
  revision integer not null check (revision > 0),
  mutation_id uuid not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id)
);

-- Templates are workflows with a category and use the same normalized step records.
create table public.pockly_workflow_steps (
  owner_id text not null,
  workflow_id uuid not null,
  position smallint not null check (position between 0 and 23),
  tool text not null check (tool ~ '^[a-z][a-z0-9_.-]{0,79}$'),
  parameters jsonb not null check (jsonb_typeof(parameters) = 'object'),
  primary key (owner_id, workflow_id, position),
  foreign key (owner_id, workflow_id) references public.pockly_workflows(owner_id, id) on delete cascade
);

create table public.pockly_runs (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  id uuid not null,
  workflow_id uuid,
  status text not null check (status in ('completed', 'partial', 'failed', 'cancelled')),
  item_count smallint not null check (item_count between 1 and 100),
  succeeded_count smallint not null check (succeeded_count between 0 and item_count),
  duration_ms integer not null check (duration_ms between 0 and 86400000),
  created_at timestamptz not null default now(),
  primary key (owner_id, id),
  foreign key (owner_id, workflow_id) references public.pockly_workflows(owner_id, id) on delete set null (workflow_id)
);

create index pockly_runs_recent on public.pockly_runs (owner_id, created_at desc, id desc);

alter table public.pockly_profiles enable row level security;
alter table public.pockly_preferences enable row level security;
alter table public.pockly_favorites enable row level security;
alter table public.pockly_workflows enable row level security;
alter table public.pockly_workflow_steps enable row level security;
alter table public.pockly_runs enable row level security;

create policy own_profile on public.pockly_profiles for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_preferences on public.pockly_preferences for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_favorites on public.pockly_favorites for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_workflows on public.pockly_workflows for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_workflow_steps on public.pockly_workflow_steps for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_runs on public.pockly_runs for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

grant select, insert, update on public.pockly_profiles, public.pockly_preferences to authenticated;
grant select, insert, delete on public.pockly_favorites to authenticated;
grant select on public.pockly_workflows, public.pockly_workflow_steps to authenticated;
grant select, insert, delete on public.pockly_runs to authenticated;

-- Each actor writes their own workflow and ordered step collection in one transaction.
-- Keep table writes behind this function so every update uses a revision and mutation ID.
create function public.pockly_save_workflow(
  p_id uuid,
  p_expected_revision integer,
  p_mutation_id uuid,
  p_name text,
  p_input_kind text,
  p_steps jsonb,
  p_template_category text default null,
  p_delete boolean default false
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor text := auth.uid();
  saved public.pockly_workflows%rowtype;
  step jsonb;
  parameter record;
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  if p_id is null or p_mutation_id is null or p_delete is null
      or p_expected_revision is null or p_expected_revision < 0 then
    raise exception using errcode = '22023', message = 'INVALID_WORKFLOW_MUTATION';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pockly_workflows:' || actor, 0));
  select * into saved from public.pockly_workflows as w where w.owner_id = actor and w.id = p_id;

  if saved.mutation_id is distinct from p_mutation_id then
    if coalesce(saved.revision, 0) <> p_expected_revision
        or saved.deleted_at is not null or (saved.id is null and p_delete) then
      raise exception using errcode = 'PT409', message = 'WORKFLOW_REVISION_CONFLICT';
    end if;

    if p_delete then
      update public.pockly_workflows as w
        set revision = w.revision + 1, mutation_id = p_mutation_id, updated_at = now(), deleted_at = now()
        where w.owner_id = actor and w.id = p_id returning * into saved;
    else
      if jsonb_typeof(p_steps) is distinct from 'array' or pg_column_size(p_steps) > 32768 then
        raise exception using errcode = '22023', message = 'INVALID_STEPS';
      end if;
      if jsonb_array_length(p_steps) not between 1 and 24 then
        raise exception using errcode = '22023', message = 'INVALID_STEPS';
      end if;
      for step in select value from jsonb_array_elements(p_steps) loop
        if jsonb_typeof(step) is distinct from 'object' or step - array['tool', 'parameters'] <> '{}'::jsonb
            or jsonb_typeof(step->'tool') is distinct from 'string' or step->>'tool' !~ '^[a-z][a-z0-9_.-]{0,79}$'
            or jsonb_typeof(step->'parameters') is distinct from 'object' then
          raise exception using errcode = '22023', message = 'INVALID_STEP';
        end if;
        if (select count(*) from jsonb_object_keys(step->'parameters')) > 20 then
          raise exception using errcode = '22023', message = 'TOO_MANY_PARAMETERS';
        end if;
        for parameter in select key, value from jsonb_each(step->'parameters') loop
          if parameter.key !~ '^[A-Za-z][A-Za-z0-9_-]{0,63}$'
              or jsonb_typeof(parameter.value) not in ('boolean', 'number', 'string')
              or (jsonb_typeof(parameter.value) = 'string'
                  and parameter.value #>> '{}' !~ '^[A-Za-z0-9_#.%:+-]{1,64}$') then
            raise exception using errcode = '22023', message = 'INVALID_PARAMETER';
          end if;
        end loop;
      end loop;

      if saved.id is null and (select count(*) from public.pockly_workflows where owner_id = actor) >= 100 then
        raise exception using errcode = '22023', message = 'WORKFLOW_LIMIT_REACHED';
      end if;

      insert into public.pockly_workflows as w (owner_id, id, name, input_kind, template_category, revision, mutation_id)
        values (actor, p_id, btrim(p_name), p_input_kind, p_template_category, p_expected_revision + 1, p_mutation_id)
        on conflict (owner_id, id) do update set
          name = excluded.name, input_kind = excluded.input_kind, template_category = excluded.template_category,
          revision = excluded.revision, mutation_id = excluded.mutation_id, updated_at = now()
        returning w.* into saved;
    end if;

    delete from public.pockly_workflow_steps as s where s.owner_id = actor and s.workflow_id = p_id;
    if not p_delete then
      insert into public.pockly_workflow_steps (owner_id, workflow_id, position, tool, parameters)
        select actor, p_id, (ordinality - 1)::smallint, value->>'tool', value->'parameters'
        from jsonb_array_elements(p_steps) with ordinality;
    end if;
  end if;

  return jsonb_build_object('id', saved.id, 'revision', saved.revision, 'updated_at', saved.updated_at,
    'deleted_at', saved.deleted_at);
end;
$$;

revoke all on function public.pockly_save_workflow(uuid, integer, uuid, text, text, jsonb, text, boolean) from public;
grant execute on function public.pockly_save_workflow(uuid, integer, uuid, text, text, jsonb, text, boolean) to authenticated;

-- Keep history bounded per owner. Only aggregate counts and timings ever reach this table.
create or replace function private.pockly_trim_runs() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.owner_id <> (select auth.uid()) and current_user = 'authenticated' then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pockly_runs:' || new.owner_id, 0));
  delete from public.pockly_runs as r where r.owner_id = new.owner_id and r.id in (
    select previous.id from public.pockly_runs as previous where previous.owner_id = new.owner_id
    order by previous.created_at desc, previous.id desc offset 100
  );
  return null;
end;
$$;

create trigger pockly_trim_runs after insert on public.pockly_runs
  for each row execute function private.pockly_trim_runs();
