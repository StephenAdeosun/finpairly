import {createClient} from '@supabase/supabase-js';
export const configured=Boolean(import.meta.env.VITE_SUPABASE_URL&&import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
export const supabase=configured?createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY):null;
export async function api(path,method='GET',body){
 const {data:{session}}=await supabase.auth.getSession();
 if(!session)throw Error('Your session has expired. Sign in again.');
 const r=await fetch((import.meta.env.VITE_API_URL||'')+'/api'+path,{method,headers:{Authorization:'Bearer '+session.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const result=await r.json().catch(()=>({error:'API returned an unexpected response.'}));
 if(!r.ok)throw Error(result.error||'Request failed.');
 return result;
}
