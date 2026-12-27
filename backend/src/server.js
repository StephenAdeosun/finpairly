import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import {rateLimit} from 'express-rate-limit';
import {createClient} from '@supabase/supabase-js';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {generateInvitationCode,hashInvitationCode} from './invitation-codes.js';
import {validateItem,model,dueEntries,totals,validDate,ITEM_KINDS,checkLinks,mergeItems} from '../../shared/finance.js';
const {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, FRONTEND_ORIGIN, RESEND_API_KEY, INVITATION_FROM_EMAIL, PUBLIC_APP_URL, PORT=3001}=process.env;
if(SUPABASE_PUBLISHABLE_KEY){let role;try{role=JSON.parse(Buffer.from(SUPABASE_PUBLISHABLE_KEY.split('.')[1],'base64url')).role}catch{}if(SUPABASE_PUBLISHABLE_KEY.startsWith('sb_secret_')||role==='service_role')throw Error('Refusing privileged Supabase key. Use a publishable or legacy anon key.')}
const trustProxyHops=Number(process.env.TRUST_PROXY_HOPS||0);
if(!Number.isInteger(trustProxyHops)||trustProxyHops<0)throw Error('TRUST_PROXY_HOPS must be a non-negative integer.');
const app=express();app.set('trust proxy',trustProxyHops);app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:{directives:{connectSrc:["'self'",...(SUPABASE_URL?[SUPABASE_URL,SUPABASE_URL.replace('https:','wss:')]:[])],imgSrc:["'self'","data:"],styleSrc:["'self'","'unsafe-inline'"]}}}));
if(FRONTEND_ORIGIN)app.use(cors({origin:FRONTEND_ORIGIN}));
app.use(express.json({limit:'2mb'}));
app.use('/api',rateLimit({windowMs:60000,limit:180,standardHeaders:'draft-7',legacyHeaders:false}));
const invitationEmailLimit=rateLimit({windowMs:60*60*1000,limit:8,standardHeaders:'draft-7',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:'Too many invitations sent. Wait before trying again.'})});
const invitationCodeLimit=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:'draft-7',legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:'Too many code attempts. Wait before trying again.'})});
app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
app.get('/api/health',(_req,res)=>res.json({ok:true,configured:!!(SUPABASE_URL&&SUPABASE_PUBLISHABLE_KEY)}));
const fail=(status,message,expose=false)=>Object.assign(Error(message),{status,expose});
const check=(r)=>{if(r.error)throw fail(400,r.error.message);return r.data};
function invitationEmailConfig(){
 if(!RESEND_API_KEY||!INVITATION_FROM_EMAIL||!PUBLIC_APP_URL)throw fail(503,'Invitation email is not configured. Set the Resend API key, sender address, and public app URL.');
 let appUrl;
 try{appUrl=new URL(PUBLIC_APP_URL)}catch{throw fail(503,'PUBLIC_APP_URL must be a valid HTTPS URL.')}
 if(appUrl.protocol!=='https:'&&!(appUrl.protocol==='http:'&&appUrl.hostname==='localhost'))throw fail(503,'PUBLIC_APP_URL must use HTTPS except for localhost development.');
 return {origin:appUrl.origin};
}
async function sendInvitationCodeEmail(email,code,{origin}){
 const message='Your FinPairly household invitation code is '+code+'. Sign in or create a FinPairly account with this email address, then choose Join household and enter the code. It expires in 48 hours and works once. Sending a new invitation invalidates this code.';
 let response;
 try{
  response=await fetch('https://api.resend.com/emails',{
   method:'POST',
   headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json'},
   signal:AbortSignal.timeout(10000),
   body:JSON.stringify({
    from:INVITATION_FROM_EMAIL,
    to:[email],
    subject:'Your FinPairly household invitation code',
    text:message+'\n\nOpen FinPairly: '+origin,
    html:'<p>Your FinPairly household invitation code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:3px">'+code+'</p><p>Sign in or create a FinPairly account with this email address, then choose <strong>Join household</strong> and enter the code.</p><p>This code expires in 48 hours and works once. Sending a new invitation invalidates this code.</p><p><a href="'+origin+'">Open FinPairly</a></p>'
   })
  });
 }catch(error){
  console.error('Resend invitation request failed:',{code:error.code||error.name});
  throw Error('The invitation email provider could not be reached. Please try again.');
 }
 if(!response.ok){
  console.error('Resend rejected invitation email:',{status:response.status});
  throw Error('Resend rejected the invitation email. Check the API key, verified sender, and recipient, then try again.');
 }
}
app.use('/api',async(req,res,next)=>{
 if(!SUPABASE_URL||!SUPABASE_PUBLISHABLE_KEY)return next(fail(503,'Backend is not configured. Set Supabase environment variables.'));
 const token=req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];if(!token)return next(fail(401,'Sign in first.'));
 try{
  const client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:'Bearer '+token}}});
  const {data,error}=await client.auth.getUser(token);
  if(error||!data.user||data.user.is_anonymous||!data.user.email_confirmed_at)throw fail(401,'Verified email sign-in required.');
  req.db=client;req.user=data.user;
  const member=check(await client.from('finance_members').select('household').eq('user_id',data.user.id).maybeSingle());
  req.household=member?.household||null;next();
 }catch(e){next(e)}
});
const requireHousehold=(req)=>{if(!req.household)throw fail(403,'Create or join a household first.');return req.household};
async function getItems(req){const h=requireHousehold(req);let out=[];for(let offset=0;offset<100000;offset+=500){let rows=check(await req.db.from('finance_items').select('kind,item_key,value').eq('household',h).order('kind').order('item_key').range(offset,offset+499));out.push(...rows);if(rows.length<500)return out}throw fail(413,'Workspace exceeds the supported record count.')}
app.get('/api/workspace',async(req,res)=>{if(!req.household)return res.json({household:null,items:[],email:req.user.email});let household=check(await req.db.from('finance_households').select('id,name').eq('id',req.household).single());res.json({household,items:await getItems(req),email:req.user.email})});
app.post('/api/households',async(req,res)=>{const name=String(req.body.name||'').trim();if(!name||name.length>80)throw fail(400,'Enter a household name (1–80 characters).');res.json({id:check(await req.db.rpc('finance_create_household',{p_name:name}))})});
app.post('/api/invitations',invitationEmailLimit,async(req,res)=>{
 requireHousehold(req);
 const email=String(req.body?.email||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw fail(400,'Invalid email.');
 const emailConfig=invitationEmailConfig(),code=generateInvitationCode(),codeHash=hashInvitationCode(code);
 check(await req.db.rpc('finance_create_invite_code',{p_email:email,p_code_hash:codeHash}));
 try{await sendInvitationCodeEmail(email,code,emailConfig)}
 catch(error){
  const revoked=await req.db.rpc('finance_revoke_invite_code',{p_code_hash:codeHash});
  if(revoked.error||revoked.data!==true){
   console.error('Failed invitation code could not be invalidated:',{code:revoked.error?.code});
   throw fail(500,'Invitation email failed and the code could not be invalidated. Contact support.');
  }
  throw fail(502,error.message,true);
 }
 res.json({sent:true});
});
app.get('/api/invitations/status',async(req,res)=>{
 requireHousehold(req);
 res.json(check(await req.db.rpc('finance_household_access_list')));
});
app.post('/api/invitations/preview',invitationCodeLimit,async(req,res)=>{
 let codeHash;
 try{codeHash=hashInvitationCode(req.body?.code)}catch(error){throw fail(400,error.message)}
 res.json({invitation:check(await req.db.rpc('finance_invite_code_details',{p_code_hash:codeHash}))});
});
app.post('/api/join',invitationCodeLimit,async(req,res)=>{
 let codeHash;
 try{codeHash=hashInvitationCode(req.body?.code)}catch(error){throw fail(400,error.message)}
 res.json({id:check(await req.db.rpc('finance_join_with_invite_code',{p_code_hash:codeHash}))});
});
app.put('/api/items',async(req,res)=>{const h=requireHousehold(req);const items=Array.isArray(req.body.items)?req.body.items:[req.body];if(!items.length||items.length>1000)throw fail(400,'One to 1,000 records per request.');let rows;try{const checked=items.map(validateItem),merged=mergeItems(await getItems(req),checked);for(const row of checked)checkLinks(row,merged);rows=checked.map(x=>({...x,household:h}))}catch(e){throw fail(400,e.message)}check(await req.db.from('finance_items').upsert(rows,{onConflict:'household,kind,item_key'}));res.json({saved:rows.length})});
app.delete('/api/items',async(req,res)=>{const h=requireHousehold(req);const {kind,item_key}=req.body;if(!ITEM_KINDS.includes(kind)||typeof item_key!=='string'||item_key.length>350)throw fail(400,'Invalid record key.');if(kind==='account'||kind==='debt'){const d=model(await getItems(req));if(kind==='account'&&([...d.tx,...d.rules].some(t=>t.account===item_key||t.destination===item_key)||d.transfers.some(t=>t.from===item_key||t.to===item_key)))throw fail(409,'Remove or reassign linked entries first.');if(kind==='debt'&&[...d.tx,...d.rules].some(t=>t.debt===item_key))throw fail(409,'Unlink repayments first.');}check(await req.db.from('finance_items').delete().eq('household',h).eq('kind',kind).eq('item_key',item_key));res.json({ok:true})});
app.post('/api/recurring/post',async(req,res)=>{const h=requireHousehold(req),{through}=req.body;if(!validDate(through))throw fail(400,'Invalid posting date.');const all=await getItems(req),d=model(all),pending=dueEntries(d.rules,d.tx,through);if(pending.length>1000)throw fail(400,'Post a smaller date range.');for(const t of pending)try{checkLinks({kind:'tx',value:t},all)}catch(e){throw fail(400,e.message)}if(pending.length)check(await req.db.from('finance_items').upsert(pending.map(t=>({...validateItem({kind:'tx',item_key:t.id,value:t}),household:h})),{onConflict:'household,kind,item_key',ignoreDuplicates:true}));res.json({scheduled:pending.length})});
app.get('/api/summary',async(req,res)=>{const year=String(req.query.year||'2027');if(!/^20\d\d$/.test(year))throw fail(400,'Invalid year.');res.json(totals(model(await getItems(req)).tx.filter(t=>t.date.startsWith(year+'-'))))});
app.get('/api/audit',async(req,res)=>{const h=requireHousehold(req);res.json(check(await req.db.from('finance_audit').select('actor,kind,item_key,operation,occurred_at').eq('household',h).order('occurred_at',{ascending:false}).limit(50)))});
app.use('/api',(_req,res)=>res.status(404).json({error:'API route not found.'}));
const dist=fileURLToPath(new URL('../../frontend/dist/',import.meta.url));
if(existsSync(dist)){app.use(express.static(dist));app.get(/.*/,(_req,res)=>res.sendFile(path.join(dist,'index.html')))}
app.use((err,_req,res,_next)=>{const status=err.status||500;if(status>=500&&!err.expose)console.error('API request failed:',{name:err.name,code:err.code});res.status(status).json({error:err.expose?err.message:status>=500?'Server temporarily unavailable.':err.message})});
app.listen(Number(PORT),()=>console.log('FinPairly listening on port '+PORT));
