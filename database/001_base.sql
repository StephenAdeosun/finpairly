-- Fresh installs AND existing v2: retain the original data tables and keys.
begin;
create table if not exists public.finance_items (
 household uuid not null, kind text not null, item_key text not null, value jsonb not null,
 primary key(household,kind,item_key)
);
create table if not exists public.finance_members (user_id uuid primary key references auth.users(id), household uuid not null);
alter table public.finance_members enable row level security;
alter table public.finance_items enable row level security;
drop policy if exists own_membership on public.finance_members;
create policy own_membership on public.finance_members for select to authenticated using (user_id=auth.uid());
drop policy if exists household_access on public.finance_items;
create policy household_access on public.finance_items for all to authenticated
 using (household in (select household from public.finance_members where user_id=auth.uid()))
 with check (household in (select household from public.finance_members where user_id=auth.uid()));
revoke all on public.finance_members from anon, authenticated;
grant select on public.finance_members to authenticated;
revoke all on public.finance_items from anon, authenticated;
grant select,insert,update,delete on public.finance_items to authenticated;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='finance_items') then
  alter publication supabase_realtime add table public.finance_items;
 end if;
end $$;
commit;
