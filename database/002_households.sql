-- Run after 001. Existing v2 members and records are not changed.
begin;
create table if not exists public.finance_households (id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 80), created_at timestamptz not null default now());
insert into public.finance_households(id,name) select distinct household,'My household' from public.finance_members on conflict do nothing;
alter table public.finance_households enable row level security;
drop policy if exists own_household on public.finance_households;
create policy own_household on public.finance_households for select to authenticated using(id in(select household from public.finance_members where user_id=auth.uid()));
revoke all on public.finance_households from anon,authenticated;
grant select on public.finance_households to authenticated;
create table if not exists public.finance_invites (
 token uuid primary key default gen_random_uuid(), household uuid not null references public.finance_households(id),
 email text not null, created_by uuid not null references auth.users(id), expires_at timestamptz not null default now()+interval '48 hours', used_at timestamptz
);
alter table public.finance_invites enable row level security;
revoke all on public.finance_invites from anon,authenticated;
create or replace function public.finance_create_household(p_name text) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); hid uuid;
begin
 if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null and coalesce(is_anonymous,false)=false) then raise exception 'Verified email account required'; end if;
 if exists(select 1 from public.finance_members where user_id=uid) then raise exception 'Already assigned to a household'; end if;
 if length(trim(p_name)) not between 1 and 80 then raise exception 'Invalid household name'; end if;
 insert into public.finance_households(name) values(trim(p_name)) returning id into hid;
 insert into public.finance_members(user_id,household) values(uid,hid);
 return hid;
end $$;
create or replace function public.finance_invite(p_email text) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); hid uuid; code uuid;
begin
 select household into hid from public.finance_members where user_id=uid;
 if hid is null then raise exception 'Household membership required'; end if;
 if p_email is null or length(trim(p_email))>254 or position('@' in p_email)<2 then raise exception 'Invalid email'; end if;
 insert into public.finance_invites(household,email,created_by) values(hid,lower(trim(p_email)),uid) returning token into code;
 return code;
end $$;
create or replace function public.finance_join(p_token uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); actual_email text; invite public.finance_invites%rowtype;
begin
 select lower(email) into actual_email from auth.users where id=uid and email_confirmed_at is not null and coalesce(is_anonymous,false)=false;
 if actual_email is null then raise exception 'Verified email required'; end if;
 if exists(select 1 from public.finance_members where user_id=uid) then raise exception 'Already assigned to a household'; end if;
 select * into invite from public.finance_invites where token=p_token and used_at is null and expires_at>now() and email=actual_email for update;
 if not found then raise exception 'Invalid or expired invitation for this email'; end if;
 insert into public.finance_members(user_id,household) values(uid,invite.household);
 update public.finance_invites set used_at=now() where token=p_token;
 return invite.household;
end $$;
revoke all on function public.finance_create_household(text),public.finance_invite(text),public.finance_join(uuid) from public,anon,authenticated;
grant execute on function public.finance_create_household(text),public.finance_invite(text),public.finance_join(uuid) to authenticated;
-- Audit log stores identifiers and actions only (not previous financial amounts).
create table if not exists public.finance_audit (
 id bigint generated always as identity primary key, household uuid not null, actor uuid, kind text not null, item_key text not null, operation text not null, occurred_at timestamptz not null default now()
);
alter table public.finance_audit enable row level security;
drop policy if exists own_audit on public.finance_audit;
create policy own_audit on public.finance_audit for select to authenticated using(household in(select household from public.finance_members where user_id=auth.uid()));
revoke all on public.finance_audit from anon,authenticated;
grant select on public.finance_audit to authenticated;
create or replace function public.finance_log_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  insert into public.finance_audit(household,actor,kind,item_key,operation) values(old.household,auth.uid(),old.kind,old.item_key,tg_op);
  return old;
 end if;
 insert into public.finance_audit(household,actor,kind,item_key,operation) values(new.household,auth.uid(),new.kind,new.item_key,tg_op);
 return new;
end $$;
revoke all on function public.finance_log_change() from public,anon,authenticated;
drop trigger if exists finance_log_change on public.finance_items;
create trigger finance_log_change after insert or update or delete on public.finance_items for each row execute function public.finance_log_change();
commit;
