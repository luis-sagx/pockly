-- The catalog matches Flow's account favorites. Add new IDs here when exposing more tools.
alter table public.pockly_favorites add constraint pockly_favorites_known_tool
  check (tool_id in ('automations', 'board', 'habits', 'scratchpad', 'text-case', 'utils', 'resize-dimensions'));

alter table public.pockly_runs add constraint pockly_runs_supported_timestamp
  check (created_at >= '1970-01-01T00:00:00Z'::timestamptz
    and created_at < '2200-01-01T00:00:00Z'::timestamptz);
