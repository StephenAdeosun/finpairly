begin;

create or replace function public.finance_household_access_list() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 hid uuid;
begin
 if uid is null then raise exception 'Authentication required'; end if;
 select household into hid from public.finance_members where user_id=uid;
 if hid is null then raise exception 'Household membership required'; end if;

 return jsonb_build_object(
  'members',
  coalesce((
   select jsonb_agg(jsonb_build_object(
    'email',u.email,
    'status','Member',
    'joinedAt',(
     select max(i.used_at) from public.finance_invites i
     where i.household=hid and lower(i.email)=lower(u.email) and i.used_at is not null
    )
   ) order by lower(u.email))
   from public.finance_members m
   join auth.users u on u.id=m.user_id
   where m.household=hid
  ),'[]'::jsonb),
  'invitations',
  coalesce((
   select jsonb_agg(jsonb_build_object(
    'email',i.email,
    'status',case
     when i.used_at is not null then 'Joined'
     when i.expires_at<=now() then 'Expired'
     else 'Pending'
    end,
    'createdAt',i.expires_at - interval '48 hours',
    'expiresAt',i.expires_at,
    'joinedAt',i.used_at
   ) order by i.expires_at desc)
   from public.finance_invites i
   where i.household=hid
  ),'[]'::jsonb)
 );
end $$;

revoke all on function public.finance_household_access_list() from public,anon,authenticated;
grant execute on function public.finance_household_access_list() to authenticated;

commit;
