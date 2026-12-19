// The client redraws screenshots as JPEG. Do not accept arbitrary file URLs or SVG.
function validImage(value){
 if(typeof value!=='string'||value.length>300000||!value.startsWith('data:image/jpeg;base64,'))return false;
 const body=value.slice(23);
 if(body.length%4||/[^a-zA-Z0-9+/=]/.test(body))return false;
 try{
   const data=atob(body);
   if(!data.startsWith('\xff\xd8\xff')||!data.endsWith('\xff\xd9'))return false;
   const word=i=>data.charCodeAt(i)*256+data.charCodeAt(i+1);
   let frame=false;
   for(let i=2;i+4<data.length;){
     if(data.charCodeAt(i)!==255)return false;
     const tag=data.charCodeAt(i+1),size=word(i+2);
     if(size<2||i+size+2>=data.length)return false;
     if(tag===192||tag===194){
       const h=word(i+5),w=word(i+7);
       if(size<8||!w||!h||w>1800||h>1800)return false;
       frame=true;
     }
     if(tag===218)return frame;
     i+=size+2;
   }
 }catch{return false}
 return false;
}
export function proofActions({id,db,sql,rows,reply,fail,text}){
 const fields='request_id,description,created,state,score,comment,decided';
 const history=async code=>rows('SELECT '+fields+' FROM proofs WHERE creator_id=? AND code=? ORDER BY rowid DESC LIMIT 30',code);
 async function member(code,body){
   if(!body)return reply(await history(code));
   const description=text(body.description,400),images=body.images;
   if(!description||!Array.isArray(images)||!images.length||images.length>3||!images.every(validImage))
     return fail('请填写贡献说明并上传 1 至 3 张有效图片。');
   const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
     new TextEncoder().encode(JSON.stringify([...images].sort()))))).join('.');
   const saved=await sql(`INSERT INTO proofs(creator_id,request_id,code,description,images,fingerprint)
     SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM cards WHERE creator_id=? AND code=? AND status IN ('active','pending','review'))
     AND (SELECT count(*) FROM proofs WHERE creator_id=? AND code=? AND state='pending')<5
     ON CONFLICT DO NOTHING RETURNING request_id`,crypto.randomUUID(),code,description,JSON.stringify(images),fingerprint,id,code,id,code).first();
   if(!saved)return fail('请检查是否已提交同一组图片、已有 5 条待审记录或当前身份不可提交。',409);
   return reply(await history(code),201);
 }
 async function admin(action,b){
   const request=text(b.request,40);
   if(!request)return fail('请选择一条贡献证明。');
   if(action==='proof-images'){
     const record=await sql('SELECT images FROM proofs WHERE creator_id=? AND request_id=?',request).first();
     return record?reply(JSON.parse(record.images)):fail('未找到证明。',404);
   }
   const approved=b.state==='approved',comment=text(b.comment,300);
   if(!approved&&(b.state!=='returned'||!comment))return fail('退回时请说明需要补充什么。');
   if(approved&&(!Number.isInteger(b.score)||b.score<1||b.score>100000))return fail('请填写 1 至 100000 的整数分值。');
   const saved=await db.prepare(`UPDATE proofs SET state=?,score=?,comment=?,decided=CURRENT_TIMESTAMP
     WHERE creator_id=? AND request_id=? AND state='pending'
     AND (?='returned' OR EXISTS(SELECT 1 FROM cards c WHERE c.creator_id=proofs.creator_id AND c.code=proofs.code AND c.status='active'))
     RETURNING request_id`).bind(b.state,approved?b.score:null,comment,id,request,b.state).first();
   return saved?reply({ok:true}):fail('请先核实成员仍在关注，并确认这条证明尚未处理。',409);
 }
 return {member,admin,list:()=>rows('SELECT code,'+fields+' FROM proofs WHERE creator_id=? ORDER BY (state=\'pending\') DESC,rowid DESC')};
}
