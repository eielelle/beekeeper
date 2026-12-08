-- Ensure one reaction per user per entity (allows switching reaction type).

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'reactions_org_id_entity_type_entity_id_user_id_reaction_key'
  ) then
    alter table public.reactions drop constraint reactions_org_id_entity_type_entity_id_user_id_reaction_key;
  end if;
end $$;

create unique index if not exists reactions_one_per_user_idx
  on public.reactions (org_id, entity_type, entity_id, user_id);
