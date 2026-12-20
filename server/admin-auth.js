import {fail,reply} from './ledger.js';

const lifetime=30*60;
const now=()=>Math.floor(Date.now()/1000);
const bytes=new TextEncoder();

async function digest(value){
 const hash=await crypto.subtle.digest('SHA-256',bytes.encode(value));
 return btoa(String.fromCharCode(...new Uint8Array(hash)));
}
async function correct(env,value){
 if(!env.ADMIN_TOKEN||typeof value!=='string'||!value||value.length>512)return false;
 return await digest(value)===await digest(env.ADMIN_TOKEN);
}
function cookie(url,session){
 return 'origin_admin='+session+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(session?lifetime:0)
   +(url.protocol==='https:'?'; Secure':'');
}
async function current(req,env){
 if(!env.ADMIN_TOKEN||!env.CREATOR_ID)return null;
 const session=req.headers.get('Cookie')?.match(/(?:^|;\s*)origin_admin=([a-f0-9-]{36})(?:;|$)/)?.[1];
 if(!session)return null;
 const hash=await digest(env.ADMIN_TOKEN+':'+session);
 return env.DB.prepare('SELECT digest,expires FROM admin_sessions WHERE creator_id=? AND digest=? AND expires>?')
   .bind(env.CREATOR_ID,hash,now()).first();
}

export async function adminApi(req,env,action,body,ledger){
 const url=new URL(req.url),origin=req.headers.get('Origin');
 const denied=()=>fail('请验证创作者权限。',403);
 if(action==='login'){
   if(origin!==url.origin||!await correct(env,body.key))return denied();
   const session=crypto.randomUUID();
   await env.DB.prepare(`INSERT INTO admin_sessions(creator_id,digest,expires) VALUES(?,?,?)
     ON CONFLICT(creator_id) DO UPDATE SET digest=excluded.digest,expires=excluded.expires`)
     .bind(env.CREATOR_ID,await digest(env.ADMIN_TOKEN+':'+session),now()+lifetime).run();
   const res=reply({ok:true});
   res.headers.set('Set-Cookie',cookie(url,session));
   return res;
 }
 // Existing authenticated scripts may still use the owner key directly.
 const authorization=req.headers.get('Authorization');
 if(authorization!==null){
   if(!authorization.startsWith('Bearer ')||!await correct(env,authorization.slice(7)))return denied();
   return ledger.admin(action,body);
 }
 if(origin!==url.origin)return denied();
 const session=await current(req,env);
 if(!session)return denied();
 if(action==='logout'){
   await env.DB.prepare('DELETE FROM admin_sessions WHERE creator_id=? AND digest=?')
     .bind(env.CREATOR_ID,session.digest).run();
   const res=reply({ok:true});
   res.headers.set('Set-Cookie',cookie(url,''));
   return res;
 }
 if(action==='session')return reply({remaining:session.expires-now()});
 return ledger.admin(action,body);
}

export async function serveSite(req,env,url){
 const path=url.pathname;
 // Only Vite's content-hashed public files can be reused across deployments.
 if(/^\/assets\/[\w.-]+-[\w-]{8}\.(?:js|css|woff2?|png)$/.test(path)){
   const asset=await env.ASSETS.fetch(req);
   if(asset.status!==200)return asset;
   const response=new Response(asset.body,asset);
   response.headers.set('Cache-Control','public, max-age=31536000, immutable');
   return response;
 }
 if(['/','/index.html','/favicon.ico','/favicon.svg','/apple-touch-icon.png'].includes(path)||
    /^\/(assets|vendor)\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(path))
   return env.ASSETS.fetch(req);
 const page=['/admin','/admin/','/admin.html'].includes(path);
 const privateFile=path==='/admin.js'||path==='/admin.css';
 if(!page&&!privateFile&&path!=='/login.js')return fail('未找到。',404);
 if(!['GET','HEAD'].includes(req.method))return fail('请求格式错误。',405);
 const allowed=path!=='/login.js'&&await current(req,env);
 if(!allowed&&privateFile)return fail('请验证创作者权限。',403);
 const target=page?(allowed?'/admin':'/login'):path;
 const asset=await env.ASSETS.fetch(new Request(new URL(target,url),{method:req.method}));
 const headers=new Headers(asset.headers);
 headers.set('Cache-Control','private, no-store');
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('X-Frame-Options','DENY');
 headers.set('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
 return new Response(asset.body,{status:asset.status,headers});
}
