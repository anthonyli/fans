export function proofActions({id,db,sql,rows,reply,fail,text}){
 const fields='request_id,description,created,state,score,comment,decided';
 const history=async code=>rows('SELECT '+fields+' FROM proofs WHERE creator_id=? AND code=? ORDER BY rowid DESC LIMIT 30',code);
 async function member(code,body){
   if(!body)return reply(await history(code));
   if(Object.hasOwn(body,'images'))return fail('贡献证明仅支持文字，请刷新后重新提交。');
   const description=text(body.description,400);
   if(!description)return fail('请填写 1 到 400 字的贡献说明。');
   const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
     new TextEncoder().encode(description)))).join('.');
   const saved=await sql(`INSERT INTO proofs(creator_id,request_id,code,description,images,fingerprint)
     SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM cards WHERE creator_id=? AND code=? AND status IN ('active','pending','review'))
     AND (SELECT count(*) FROM proofs WHERE creator_id=? AND code=? AND state='pending')<5
     ON CONFLICT DO NOTHING RETURNING request_id`,crypto.randomUUID(),code,description,'[]',fingerprint,id,code,id,code).first();
   if(!saved)return fail('请检查是否已提交相同的贡献说明、已有 5 条待审记录或当前身份不可提交。',409);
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
 return {member,admin,list:()=>rows("SELECT code,images!='[]' AS has_images,"+fields+' FROM proofs WHERE creator_id=? ORDER BY (state=\'pending\') DESC,rowid DESC')};
}
