import {defineConfig,loadEnv} from 'vite';
import react from '@vitejs/plugin-react';
function unsafeKey(key=''){if(key.startsWith('sb_secret_'))return true;try{return JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='service_role'}catch{return false}}
export default defineConfig(({mode})=>{
 const env=loadEnv(mode,process.cwd(),'VITE_');
 if(unsafeKey(process.env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY))throw new Error('Refusing to build: supply a publishable or legacy anon key, never a secret/service-role key.');
 return {plugins:[react()],server:{proxy:{'/api':'http://127.0.0.1:3001'}},build:{rollupOptions:{output:{manualChunks:{charts:['recharts'],supabase:['@supabase/supabase-js']}}}}};
});
