-- Reactions for activity feed posts/comments entities (likes).

create table if not exists public.reactions (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  entity_type text not null,
  entity_id   text not null,
  user_id     uuid not null references public.users (id) on delete cascade,
  reaction    text not null default 'like',
  created_at  timestamptz not null default now(),
  unique (org_id, entity_type, entity_id, user_id)
);

create index if not exists reactions_entity_idx on public.reactions (org_id, entity_type, entity_id);
create index if not exists reactions_user_idx on public.reactions (user_id);

alter table public.reactions enable row level security;

drop policy if exists tenant_select on public.reactions;
create policy tenant_select on public.reactions
  for select to authenticated
  using (org_id = public.current_org_id() and public.has_permission('activity', 'view'));

drop policy if exists tenant_insert on public.reactions;
create policy tenant_insert on public.reactions
  for insert to authenticated
  with check (
    org_id = public.current_org_id()
    and user_id = auth.uid()
    and (public.has_permission('activity', 'create') or public.has_permission('activity', 'update') or public.has_permission('announcements', 'view'))
  );

drop policy if exists tenant_delete on public.reactions;
create policy tenant_delete on public.reactions
  for delete to authenticated
  using (
    org_id = public.current_org_id()
    and (user_id = auth.uid() or public.has_permission('activity', 'delete'))
  );
