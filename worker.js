import {createLedger,reply,fail,text} from './ledger.js';
const utf8=new TextEncoder();
const localHost=host=>['localhost','127.0.0.1','[::1]'].includes(host);
const pinValid=pin=>typeof pin==='string'&&/^\d{6}$/.test(pin);
async function verifyPin(env,code,salt,pin,expected){
 const secret=await crypto.subtle.importKey('raw',utf8.encode(env.PIN_PEPPER),
   {name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const base=await crypto.subtle.importKey('raw',utf8.encode(pin),'PBKDF2',false,['deriveBits']);
 const digest=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',
   salt:utf8.encode(JSON.stringify([env.CREATOR_ID,code,salt])),iterations:100000},base,256);
 if(expected)return crypto.subtle.verify('HMAC',secret,Uint8Array.from(atob(expected),c=>c.charCodeAt(0)),digest);
 return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',secret,digest))));
}
async function api(req,env,path){
 const id=env.CREATOR_ID;
 const sql=q=>env.DB.prepare(q);
 if(!id||!env.PIN_PEPPER)return fail('本地服务未配置。',503);
 if(path==='/api/numbers'&&req.method==='GET'){
   const {results}=await sql('SELECT number FROM cards WHERE creator_id=?').bind(id).all();
   return reply(results.map(row=>row.number));
 }
 if(req.method!=='POST'||req.headers.get('content-type')!=='application/json')return fail('请求格式错误。');
 const origin=req.headers.get('origin');
 if(origin&&origin!==new URL(req.url).origin)return fail('请求来源不匹配。',403);
 if(path==='/api/proofs'&&Number(req.headers.get('Content-Length'))>930000)return fail('图片过大，请缩小后重试。',413);
 const body=await req.json().catch(()=>null);
 if(!body)return fail('请检查输入。');
 const {code,number,pin}=body;
 const ledger=createLedger(env);
 if(path.startsWith('/api/admin/')){
   const local=env.LOCAL_ADMIN==='1'&&localHost(new URL(req.url).hostname)&&origin===new URL(req.url).origin;
   if(!local&&(!env.ADMIN_TOKEN||req.headers.get('Authorization')!=='Bearer '+env.ADMIN_TOKEN))return fail('请验证创作者权限。',403);
   return ledger.admin(path.slice('/api/admin/'.length),body);
 }
 if(path==='/api/cards'){
   if(!Number.isInteger(number)||number<1||number>1000||!pinValid(pin))return fail('请检查编号和六位查询密码。');
   const platform=text(body.platform,40),fan=text(body.fan,128),channel=body.channel,contact=text(body.contact,254),invite=text(body.invite,40);
   const validContact={email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/,wechat:/^[a-zA-Z][a-zA-Z0-9_-]{5,19}$/,qq:/^[1-9]\d{4,11}$/};
   if(!platform||!fan||/\s/.test(fan)||!Object.hasOwn(validContact,channel)||!validContact[channel].test(contact)||body.agreed!==true)return fail('请核对账号、联系方式和取关规则。');
   if(!invite||!await sql('SELECT 1 FROM invitations WHERE creator_id=? AND token=?').bind(id,invite).first())return fail('请使用创作者发给你的专属邀请链接。',403);
   const barcode=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>String(n%100).padStart(2,'0')).join('');
   const salt=crypto.randomUUID();
   const verifier=await verifyPin(env,barcode,salt,pin);
   const created=await sql(`INSERT INTO cards(creator_id,code,number,salt,verifier,platform,fan,channel,contact,invite,status,joined_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,'pending',CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING RETURNING number`)
      .bind(id,barcode,number,salt,verifier,platform,fan,channel,contact,invite).first();
   if(!created)return fail('编号、账号或邀请已使用。请检查后重选，已领卡请直接查询。',409);
   return reply({number,code:barcode},201);
 }
 if(typeof code!=='string'||!/^\d{16}$/.test(code))return fail('请提供 16 位条码。');
 if(path==='/api/public')return ledger.publicCard(code);
 if(!['/api/statement','/api/apply','/api/proofs','/api/proof-history'].includes(path))return fail('未找到。',404);
 if(!pinValid(pin))return fail('请输入六位查询密码。');
 // Reserve a try atomically before verification so concurrent requests share the limit.
 const now=Math.floor(Date.now()/1000);
 const card=await sql(`UPDATE cards SET
   attempts=CASE WHEN reset_at<=? THEN 1 ELSE attempts+1 END,
   reset_at=CASE WHEN reset_at<=? THEN ? ELSE reset_at END
   WHERE creator_id=? AND code=? AND (reset_at<=? OR attempts<5)
   RETURNING number,verifier,salt`).bind(now,now,now+900,id,code,now).first();
 if(!card)return fail('暂时无法查询，请检查卡片或 15 分钟后再试。',429);
 if(!await verifyPin(env,code,card.salt,pin,card.verifier))return fail('查询密码不正确。',403);
 await sql('UPDATE cards SET attempts=0,reset_at=0 WHERE creator_id=? AND code=?').bind(id,code).run();
 if(path==='/api/proofs'||path==='/api/proof-history')return ledger.proofs.member(code,path==='/api/proofs'?body:null);
 return ledger.privateCard(code,path==='/api/apply'?(body.reason??''):undefined);
}
export default {
 async fetch(req,env){
   const url=new URL(req.url);
   if(!localHost(url.hostname)&&env.ALLOW_REMOTE!=='1')return fail('仅限本地。',403);
   if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
   try{return await api(req,env,url.pathname)}
   catch{return fail('服务暂时不可用，请稍后再试。',503)}
 }
};
