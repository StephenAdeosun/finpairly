-- FinPairly v4: additive validation; existing data and identifiers remain unchanged.
-- Run 001 and 002 first. Test on a clone and back up before migration.
begin;
create or replace function public.finance_valid_text(v text, maxlen integer) returns boolean
language sql immutable set search_path='' as $$ select coalesce(length(v) between 1 and maxlen and v=btrim(v) and v not in ('__proto__','prototype','constructor'),false) $$;
create or replace function public.finance_valid_date(v text) returns boolean
language plpgsql immutable set search_path='' as $$
begin
 return coalesce(v ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' and (v::date)::text=v,false);
exception when others then return false;
end $$;
create or replace function public.finance_valid_amount(v jsonb, minimum numeric) returns boolean
language plpgsql immutable set search_path='' as $$
declare n numeric;
begin
 if jsonb_typeof(v) is distinct from 'number' then return false; end if;
 n:=(v#>>'{}')::numeric;
 return n=trunc(n) and n between minimum and 100000000000;
exception when others then return false;
end $$;
create or replace function public.finance_valid_item(k text, itemkey text, v jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare j jsonb; period text; field text;
begin
 if not public.finance_valid_text(itemkey,350) then return false; end if;
 if k in ('tx','rule') then
  if not coalesce(jsonb_typeof(v)='object' and v->>'id'=itemkey and jsonb_typeof(v->'id')='string' and public.finance_valid_date(v->>'date') and v->>'type' in ('Income','Expense','Savings') and v->>'owner' in ('Joint','Husband','Wife') and jsonb_typeof(v->'category')='string' and public.finance_valid_text(v->>'category',100) and public.finance_valid_amount(v->'amount',1) and jsonb_typeof(v->'desc')='string' and length(v->>'desc')<=500,false) then return false; end if;
  foreach field in array array['account','destination','debt'] loop
   if v ? field and not coalesce(jsonb_typeof(v->field)='string' and (v->>field='' or public.finance_valid_text(v->>field,100)),false) then return false; end if;
  end loop;
  if coalesce(v->>'destination','')<>'' and not (v->>'type'='Savings' and coalesce(v->>'account','')<>'' and v->>'account'<>v->>'destination') then return false; end if;
  if coalesce(v->>'debt','')<>'' then
   if not (v->>'type'='Expense' and public.finance_valid_amount(v->'principal',0) and (v->>'principal')::numeric<=(v->>'amount')::numeric) then return false; end if;
  elsif v ? 'principal' and v->'principal' is distinct from '0'::jsonb then return false; end if;
  if v ? 'endDate' and not coalesce(k='rule' and jsonb_typeof(v->'endDate')='string' and (v->>'endDate'='' or (public.finance_valid_date(v->>'endDate') and v->>'endDate'>=v->>'date')),false) then return false; end if;
  if v ? 'paused' and not (k='rule' and jsonb_typeof(v->'paused')='boolean') then return false; end if;
  return true;
 elsif k='budget' then
  j:=itemkey::jsonb;period:=j->>0;
  return coalesce(jsonb_typeof(j)='array' and jsonb_array_length(j)=2 and jsonb_typeof(j->0)='string' and jsonb_typeof(j->1)='string' and period ~ '^(20[0-9]{2}-)?(0[1-9]|1[0-2])$' and public.finance_valid_text(j->>1,100) and public.finance_valid_amount(v,0),false);
 elsif k='goal' then
  return coalesce(public.finance_valid_text(itemkey,100) and jsonb_typeof(v)='object' and public.finance_valid_amount(v->'target',1) and (not (v ? 'deadline') or v->>'deadline'='' or public.finance_valid_date(v->>'deadline')),false);
 elsif k='category' then
  j:=itemkey::jsonb;return coalesce(jsonb_typeof(j)='array' and jsonb_array_length(j)=2 and j->>0 in ('Income','Expense','Savings') and jsonb_typeof(j->1)='string' and public.finance_valid_text(j->>1,100) and v='true'::jsonb,false);
 elsif k='account' or k='debt' then
  if not coalesce(jsonb_typeof(v)='object' and public.finance_valid_text(itemkey,100) and v->>'id'=itemkey and jsonb_typeof(v->'id')='string' and jsonb_typeof(v->'name')='string' and public.finance_valid_text(v->>'name',100) and public.finance_valid_date(v->>'date'),false) then return false; end if;
  if k='account' then return coalesce(v->>'type' in ('Current account','Savings account','Cash','Other') and public.finance_valid_amount(v->'opening',-100000000000),false); end if;
  return coalesce(public.finance_valid_amount(v->'opening',1) and (not(v ? 'deadline') or v->>'deadline'='' or (public.finance_valid_date(v->>'deadline') and v->>'deadline'>=v->>'date')),false);
 elsif k='transfer' then
  return coalesce(jsonb_typeof(v)='object' and v->>'id'=itemkey and public.finance_valid_date(v->>'date') and jsonb_typeof(v->'from')='string' and jsonb_typeof(v->'to')='string' and public.finance_valid_text(v->>'from',100) and public.finance_valid_text(v->>'to',100) and v->>'from'<>v->>'to' and public.finance_valid_amount(v->'amount',1) and jsonb_typeof(v->'desc')='string' and length(v->>'desc')<=500,false);
 end if;
 return false;
exception when others then return false;
end $$;
alter table public.finance_items drop constraint if exists finance_item_valid;
alter table public.finance_items add constraint finance_item_valid check(public.finance_valid_item(kind,item_key,value)) not valid;
-- New or modified rows must be valid. Use the query below to review pre-existing incompatible rows.
-- SELECT kind,item_key FROM public.finance_items WHERE NOT public.finance_valid_item(kind,item_key,value);
-- Once all existing records have been reviewed: ALTER TABLE public.finance_items VALIDATE CONSTRAINT finance_item_valid;
create or replace function public.finance_lock_item() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.household<>new.household or old.kind<>new.kind or old.item_key<>new.item_key) then raise exception 'Record identity is immutable'; end if;
 if tg_op='DELETE' then perform pg_advisory_xact_lock(hashtextextended(old.household::text,0)); return old; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.household::text,0)); return new;
end $$;
drop trigger if exists finance_lock_item on public.finance_items;
create trigger finance_lock_item before insert or update or delete on public.finance_items for each row execute function public.finance_lock_item();
create or replace function public.finance_link_guard() returns trigger language plpgsql set search_path='' as $$
declare h uuid; k text; keyid text; v jsonb; targetdate text; f text; targetkind text;
begin
 if tg_op='DELETE' then h:=old.household;k:=old.kind;keyid:=old.item_key; else h:=new.household;k:=new.kind;keyid:=new.item_key; end if;
 select value into v from public.finance_items where household=h and kind=k and item_key=keyid;
 if k in ('tx','rule','transfer') and v is not null then
  foreach f in array case when k='transfer' then array['from','to'] else array['account','destination','debt'] end loop
   if coalesce(v->>f,'')='' then continue; end if;
   targetkind:=case when f='debt' then 'debt' else 'account' end;
   select value->>'date' into targetdate from public.finance_items where household=h and kind=targetkind and item_key=v->>f;
   if targetdate is null or targetdate>v->>'date' then raise exception 'Linked account or debt missing or opening date follows entry'; end if;
  end loop;
 elsif k in ('account','debt') then
  if exists(select 1 from public.finance_items x where x.household=h and ((k='account' and ((x.kind in ('tx','rule') and (x.value->>'account'=keyid or x.value->>'destination'=keyid)) or (x.kind='transfer' and (x.value->>'from'=keyid or x.value->>'to'=keyid)))) or (k='debt' and x.kind in ('tx','rule') and x.value->>'debt'=keyid)) and (v is null or x.value->>'date'<v->>'date')) then raise exception 'Linked records must be reassigned before deletion or opening date change'; end if;
 end if;
 return null;
end $$;
drop trigger if exists finance_link_guard on public.finance_items;
create constraint trigger finance_link_guard after insert or update or delete on public.finance_items deferrable initially deferred for each row execute function public.finance_link_guard();
-- Enforce verified, non-anonymous accounts for direct RLS access, even if another
-- existing permissive policy grants access. This does not change member identities.
create or replace function public.finance_verified_user() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and coalesce(is_anonymous,false)=false)
$$;
revoke all on function public.finance_verified_user() from public,anon,authenticated;
grant execute on function public.finance_verified_user() to authenticated;
create or replace function public.finance_invite(p_email text) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); hid uuid; code uuid;
begin
 if not public.finance_verified_user() then raise exception 'Verified email required'; end if;
 select household into hid from public.finance_members where user_id=uid;
 if hid is null then raise exception 'Household membership required'; end if;
 if p_email is null or length(trim(p_email))>254 or position('@' in p_email)<2 then raise exception 'Invalid email'; end if;
 insert into public.finance_invites(household,email,created_by) values(hid,lower(trim(p_email)),uid) returning token into code;
 return code;
end $$;
do $$
declare t text;
begin
 foreach t in array array['finance_items','finance_members','finance_households','finance_audit'] loop
  execute format('drop policy if exists finance_verified_access on public.%I',t);
  execute format('create policy finance_verified_access on public.%I as restrictive for all to authenticated using (public.finance_verified_user()) with check (public.finance_verified_user())',t);
 end loop;
end $$;
commit;
