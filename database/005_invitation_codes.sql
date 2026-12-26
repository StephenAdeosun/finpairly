begin;

alter table public.finance_invites add column if not exists code_hash text;
create unique index if not exists finance_invites_code_hash_unique
 on public.finance_invites(code_hash) where code_hash is not null;

update public.finance_invites
set used_at=now()
where code_hash is null and used_at is null;

create unique index if not exists finance_invites_one_pending_per_household_email
 on public.finance_invites(household,email) where used_at is null;

create or replace function public.finance_create_invite_code(p_email text,p_code_hash text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 hid uuid;
 normalized_email text:=lower(trim(p_email));
 invite_id uuid;
begin
 if not public.finance_verified_user() then raise exception 'Verified email required'; end if;
 select household into hid from public.finance_members where user_id=uid;
 if hid is null then raise exception 'Household membership required'; end if;
 if normalized_email is null or length(normalized_email)>254 or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid email'; end if;
 if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid invitation code'; end if;

 update public.finance_invites
 set used_at=now()
 where household=hid and email=normalized_email and used_at is null;

 insert into public.finance_invites(household,email,created_by,code_hash)
 values(hid,normalized_email,uid,p_code_hash)
 returning token into invite_id;
 return invite_id;
end $$;

create or replace function public.finance_invite_code_details(p_code_hash text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 actual_email text;
 invite record;
 member_household uuid;
 has_password boolean;
begin
 if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid invitation code'; end if;
 select lower(email) into actual_email
 from auth.users
 where id=uid and email_confirmed_at is not null and coalesce(is_anonymous,false)=false;
 if actual_email is null then raise exception 'Verified email required'; end if;

 select i.household,i.email,i.expires_at,h.name as household_name
 into invite
 from public.finance_invites i
 join public.finance_households h on h.id=i.household
 where i.code_hash=p_code_hash
  and lower(i.email)=actual_email
  and i.used_at is null
  and i.expires_at>now();
 if not found then raise exception 'Invitation code is invalid, expired, used, or belongs to a different email'; end if;

 select household into member_household from public.finance_members where user_id=uid;
 select coalesce(encrypted_password,'')<>'' into has_password from auth.users where id=uid;
 return jsonb_build_object(
  'householdName',invite.household_name,
  'email',invite.email,
  'expiresAt',invite.expires_at,
  'passwordRequired',not coalesce(has_password,false),
  'alreadyMember',coalesce(member_household=invite.household,false),
  'assignedElsewhere',coalesce(member_household<>invite.household,false)
 );
end $$;

create or replace function public.finance_join_with_invite_code(p_code_hash text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 actual_email text;
 invite public.finance_invites%rowtype;
begin
 if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid invitation code'; end if;
 select lower(email) into actual_email
 from auth.users
 where id=uid and email_confirmed_at is not null and coalesce(is_anonymous,false)=false;
 if actual_email is null then raise exception 'Verified email required'; end if;
 if exists(select 1 from public.finance_members where user_id=uid) then raise exception 'Already assigned to a household'; end if;

 select * into invite
 from public.finance_invites
 where code_hash=p_code_hash
  and email=actual_email
  and used_at is null
  and expires_at>now()
 for update;
 if not found then raise exception 'Invitation code is invalid, expired, used, or belongs to a different email'; end if;

 insert into public.finance_members(user_id,household) values(uid,invite.household);
 update public.finance_invites set used_at=now() where token=invite.token;
 return invite.household;
end $$;

create or replace function public.finance_revoke_invite_code(p_code_hash text) returns boolean
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 hid uuid;
begin
 if not public.finance_verified_user() then raise exception 'Verified email required'; end if;
 select household into hid from public.finance_members where user_id=uid;
 if hid is null then raise exception 'Household membership required'; end if;
 if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid invitation code'; end if;
 update public.finance_invites
 set used_at=now()
 where household=hid and code_hash=p_code_hash and used_at is null;
 return found;
end $$;

revoke all on function public.finance_invite(text),public.finance_join(uuid),public.finance_invitation_details(uuid) from public,anon,authenticated;
revoke all on function public.finance_create_invite_code(text,text),public.finance_invite_code_details(text),public.finance_join_with_invite_code(text),public.finance_revoke_invite_code(text) from public,anon,authenticated;
grant execute on function public.finance_create_invite_code(text,text),public.finance_invite_code_details(text),public.finance_join_with_invite_code(text),public.finance_revoke_invite_code(text) to authenticated;

commit;
