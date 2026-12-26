begin;

create or replace function public.finance_invitation_details(p_token uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 actual_email text;
 invite record;
 member_household uuid;
 has_password boolean;
begin
 select lower(email) into actual_email
 from auth.users
 where id=uid and email_confirmed_at is not null and coalesce(is_anonymous,false)=false;
 if actual_email is null then raise exception 'Verified email required'; end if;

 select i.household,i.email,i.expires_at,h.name as household_name
 into invite
 from public.finance_invites i
 join public.finance_households h on h.id=i.household
 where i.token=p_token
  and lower(i.email)=actual_email
  and i.used_at is null
  and i.expires_at>now();
 if not found then raise exception 'Invitation is invalid, expired, used, or belongs to a different email'; end if;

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

revoke all on function public.finance_invitation_details(uuid) from public,anon,authenticated;
grant execute on function public.finance_invitation_details(uuid) to authenticated;

commit;
