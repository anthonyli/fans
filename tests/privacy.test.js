import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../server/worker.js';

// Only the creator can identify a pending row by its internal barcode.
async function pendingCard(db,response,creator='personal'){
 assert.equal(response.status,201);
 const application=await response.json();
 assert.deepEqual(Object.keys(application).sort(),['receipt','status']);
 assert.equal(application.status,'pending');
 assert.match(application.receipt,/^\d{20}$/);
 return db.prepare('SELECT code FROM cards WHERE creator_id=? AND receipt=?').get(creator,application.receipt);
}

test('public cards, private amounts and independent creators',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(readFileSync(new URL('../migrations/0001_cards.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO creators VALUES ('second'); INSERT INTO cards(creator_id,number,code,salt,verifier) VALUES('personal',1000,'0000000000000001','salt','previous')");
 for(const file of readdirSync('migrations').sort().slice(1))db.exec(readFileSync('migrations/'+file,'utf8'));
 assert.equal(db.prepare('SELECT status FROM cards').get().status,'legacy');
 const DB={prepare:query=>({bind:(...args)=>({
  first:()=>db.prepare(query).get(...args),run:()=>db.prepare(query).run(...args),
  all:()=>({results:db.prepare(query).all(...args)})
 })}),batch:statements=>{
   db.exec('BEGIN');
   try{for(const stmt of statements)stmt.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }};
 const PIN_PEPPER=crypto.randomUUID();
 const post=(path,data,creator='personal')=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
 }),{CREATOR_ID:creator,DB,PIN_PEPPER});
 const admin=async(path,data={})=>worker.fetch(new Request('http://localhost/api/admin/'+path,{
   method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer test'},body:JSON.stringify(data)
 }),{CREATOR_ID:'personal',DB,PIN_PEPPER,ADMIN_TOKEN:'test'});
 assert.equal((await post('admin/list',{})).status,403);
 const invite=(await (await admin('invite',{label:'case'})).json()).token;
 assert.match(invite,/^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3}$/);
 assert.deepEqual(await (await post('invite',{invite})).json(),{ok:true,tier:'凝气'});
 assert.equal((await post('invite',{invite},'second')).status,404);
 const legacy=crypto.randomUUID();
 db.prepare("INSERT INTO invitations(creator_id,token,label) VALUES('personal',?,'legacy')").run(legacy);
 assert.equal((await post('invite',{invite:legacy})).status,200);
 db.prepare("INSERT INTO invitations(creator_id,token,label) VALUES('second',?,'case')").run(invite);
 const claim={number:520,pin:'012345',platform:'test',fan:'fan',channel:'wechat',contact:'fan_demo',agreed:true,invite};
 assert.equal((await post('cards',{...claim,invite:'invalid'})).status,403);
 assert.equal((await post('cards',{...claim,pin:'1234'})).status,400);
 for(const [change,expected] of [
   [{platform:'抖音',fan:'22xxx22',contact:'ssss'},/微信号需 6–20 位/],
   [{channel:'qq',contact:'01234'},/QQ 号/],
   [{channel:'email',contact:'abc'},/邮箱/],
   [{fan:'bad id'},/账号 ID/],
   [{agreed:false},/取关规则/]
 ]){
   const result=await post('cards',{...claim,...change});
   assert.equal(result.status,400);
   assert.match((await result.json()).message,expected);
 }
 const card=await pendingCard(db,await post('cards',claim));
 assert.match(card.code,/^\d{16}$/);
 assert.equal((await post('invite',{invite})).status,404);
 assert.equal((await post('cards',{...claim,number:501,fan:'another'})).status,409);
 assert.equal((await post('cards',claim)).status,409);
 assert.equal((await post('cards',claim,'second')).status,201);
 assert.equal((await post('public',card,'second')).status,404);
 const rename={code:card.code,previous:'case',label:'  新备注  '};
 assert.equal((await post('admin/member-label',rename)).status,403);
 for(const label of ['  ','\u200b','x'.repeat(81),null]){
   assert.equal((await admin('member-label',{...rename,label})).status,400);
 }
 const beforeRename=(await (await admin('list')).json()).members.find(m=>m.code===card.code);
 assert.deepEqual(await (await admin('member-label',rename)).json(),{label:'新备注'});
 assert.equal((await admin('member-label',{...rename,label:'过期修改'})).status,409);
 const afterRename=(await (await admin('list')).json()).members.find(m=>m.code===card.code);
 assert.deepEqual(afterRename,{...beforeRename,label:'新备注'});
 assert.equal(db.prepare("SELECT label FROM invitations WHERE creator_id='second' AND token=?").get(invite).label,'case');
 const query={code:card.code,pin:claim.pin};
 assert.equal((await post('statement',query,'second')).status,429);
 const pub=await post('public',card);
 assert.equal(pub.headers.get('cache-control'),'no-store');
 assert.equal(pub.status,403);
 assert.equal((await post('statement',card)).status,400);
 assert.equal((await post('statement',query)).status,403);
 const member={code:card.code,status:'active',identity_key:'member-520',initial:0,title:'test'};
 assert.equal((await admin('member',member)).status,200);
 const approved=await post('public',card);
 assert.deepEqual(Object.keys(await approved.json()).sort(),['contribution','number','status','tier','title']);
 const event={code:card.code,reason:'demo',score:100,event:'first'};
 assert.equal((await admin('score',event)).status,200);
 assert.equal((await admin('score',event)).status,409);
 const budget={year:2026,income:100000000,bps:3000};
 const preview=async()=> (await admin('preview',budget)).json();
 const missing=await preview();
 assert.equal(missing.reserve,17594000);
 assert.equal(missing.lines[0].amount,12406000);
 assert.equal(db.prepare('SELECT count(*) AS n FROM periods').get().n,0);
 await admin('limit',{seats:31});
 assert.equal((await admin('finalize',{...budget,snapshot:missing.snapshot})).status,409);
 await admin('limit',{seats:30});
 const fan=await pendingCard(db,await post('cards',{...claim,invite:'',fan:'public',number:521,contact:'public_demo'}));
 assert.equal((await admin('member-label',{...rename,code:fan.code,previous:'新备注'})).status,409);
 await admin('member',{...member,code:fan.code,identity_key:'member-521'});
 const old=await preview();
 const notes=async()=> (await (await admin('list')).json()).members.find(m=>m.code===fan.code);
 const unlabelled=await notes();
 assert.equal(unlabelled.label,'');
 const firstNote={code:fan.code,previous:'',label:'普通粉丝备注'};
 assert.equal((await admin('member-label',firstNote)).status,200);
 assert.deepEqual(await notes(),{...unlabelled,label:firstNote.label});
 assert.equal((await admin('member-label',firstNote)).status,409);
 const updated={...firstNote,previous:firstNote.label,label:'新粉丝备注'};
 assert.equal((await admin('member-label',updated)).status,200);
 assert.deepEqual(await notes(),{...unlabelled,label:updated.label});
 assert.deepEqual(await preview(),old);
 for(const path of ['public','statement']){
   const result=await post(path,{code:fan.code,pin:claim.pin});
   assert.equal(result.status,200);
   assert.doesNotMatch(await result.text(),/新粉丝备注|label/);
 }
 assert.deepEqual(old.summary.map(g=>[g.key,g.amount]),[['base',12000],['honor',12000000],['seat',400000]]);
 assert.equal(old.reserve,17588000);
 assert.equal(old.lines[0].units,350);
 assert.equal((await post('apply',{...query,reason:'test'})).status,200);
 const request=(await (await admin('list')).json()).waivers[0].request_id;
 await admin('waiver',{request,state:'approved',comment:'ok'});
 assert.equal((await admin('finalize',{...budget,snapshot:old.snapshot})).status,409);
 const plan=await preview();
 assert.equal(plan.lines[0].units,500);
 const close={...budget,snapshot:plan.snapshot};
 assert.equal((await admin('finalize',close)).status,200);
 assert.equal((await admin('finalize',close)).status,409);
 await admin('member',{...member,status:'left'});
 const noInvite=await (await admin('preview',{...budget,year:2027})).json();
 assert.equal(db.prepare('SELECT sum(reserve) AS n FROM periods').get().n,17588000);
 assert.equal(noInvite.reserve,29994000);
 assert.deepEqual(noInvite.lines.map(l=>l.amount),[0,6000]);
 const result=await post('statement',query);
 assert.equal(result.status,200);
 const statement=await result.json();
 assert.deepEqual([statement.amount,statement.budget,statement.portion,statement.audience],['¥124,060','¥300,000','50 / 50','invited']);
 const fanStatement=await (await post('statement',{code:fan.code,pin:query.pin})).json();
 assert.deepEqual([fanStatement.amount,fanStatement.portion,fanStatement.audience],['¥60','—','public']);
 // An admin grant changes future honor participation, never a closed year's bill.
 const upgrade={...member,code:fan.code,identity_key:'member-521',initial:2};
 assert.equal((await admin('member',upgrade)).status,200);
 const upgraded=await notes();
 assert.deepEqual([upgraded.kind,upgraded.tier,upgraded.score,upgraded.weight,upgraded.invited],['public','结丹',0,7,0]);
 const next=await (await admin('preview',{...budget,year:2027})).json();
 assert.deepEqual([next.lines[1].units,next.lines[1].honor,next.lines[1].seat],[70,12000000,0]);
 assert.equal(next.lines[1].basis,upgraded.weightBasis);
 assert.equal((await admin('finalize',{...budget,year:2027,snapshot:next.snapshot.replace('reserve-v2','reserve-v1')})).status,409);
 const prior=await (await post('statement',{code:fan.code,pin:query.pin})).json();
 assert.equal(prior.canApply,true);
 assert.deepEqual(prior.history,fanStatement.history);
 await admin('member',{...upgrade,initial:0});
 db.exec("UPDATE cards SET status='active' WHERE creator_id='personal' AND number=520; UPDATE cards SET status='left', initial=5 WHERE number=1000");
 const add=db.prepare("INSERT INTO cards(creator_id,code,number,salt,verifier,status,initial,identity_key) VALUES('personal',?,?,'s','v','active',?,?)");
 for(let i=1;i<1000;i++)if(i!==520&&i!==521)add.run(String(10000+i).padStart(16,'0'),i,(i%5)+1,'member-'+i);
 const full={year:2028,income:100000005,bps:3000};
 const split=await (await admin('preview',full)).json();
 assert.equal(split.lines.length,1000);
 assert.equal(split.reserve,11606001);
 assert.equal(split.lines.at(-1).amount,0);
 assert.equal((await admin('finalize',{...full,snapshot:split.snapshot})).status,200);
 assert.equal(db.prepare('SELECT sum(amount) as paid FROM payouts WHERE year=2028').get().paid+split.reserve,30000001);
 for(let i=0;i<5;i++){
   const res=await post('statement',{...query,pin:'111111'});
   assert.equal(res.status,403);
   assert.deepEqual(Object.keys(await res.json()),['message']);
 }
 assert.equal((await post('statement',query)).status,429);
 assert.equal((await post('public',card)).status,200);
 db.exec('UPDATE cards SET reset_at=0');
 assert.equal((await post('statement',query)).status,200);
});

test('proofs stay private, require active approval and credit the ledger exactly once',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 for(const file of readdirSync('migrations').sort())db.exec(readFileSync('migrations/'+file,'utf8'));
 db.exec("INSERT INTO creators(id) VALUES('other')");
 const env={PIN_PEPPER:crypto.randomUUID(),ADMIN_TOKEN:'test',DB:{prepare:q=>({bind:(...args)=>({
   first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args),all:()=>({results:db.prepare(q).all(...args)})
 })})}};
 const post=async(path,data={},admin=false,creator='personal')=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json',...(admin?{Authorization:'Bearer test'}:{})},body:JSON.stringify(data)
 }),{...env,CREATOR_ID:creator});
 const manage=(path,data)=>post('admin/'+path,data,true);
 const {token}=await (await manage('invite',{label:'proof'})).json();
 const pin='654321';
 const {code}=await pendingCard(db,await post('cards',{invite:token,number:77,pin,platform:'test',fan:'case',channel:'wechat',contact:'proofcase',agreed:true}));
 const image='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z';
 const data={code,pin,description:'private proof https://example.org/work'};
 assert.equal((await post('proofs',data)).status,403);
 assert.equal((await post('proof-history',{code,pin})).status,403);
 await manage('member',{code,initial:0,status:'active',identity_key:'proof-77',title:''});
 assert.equal((await post('proofs',{...data,pin:'000000'})).status,403);
 assert.equal((await post('proofs',{...data,description:'   '})).status,400);
 assert.equal((await post('proofs',{...data,description:'字'.repeat(401)})).status,400);
 assert.equal((await post('proofs',{...data,images:[image]})).status,400);
 assert.equal((await post('proofs',{...data,images:['data:image/svg+xml;base64,AA==']})).status,400);
 assert.equal((await post('proofs',{...data,images:Array(4).fill(image)})).status,400);
 assert.equal((await post('proofs',data)).status,201);
 assert.equal((await post('proofs',data)).status,409);
 assert.equal((await post('proof-history',{code})).status,400);
 const [entry]=await (await post('proof-history',{code,pin})).json();
 const request=entry.request_id;
 assert.equal(entry.state,'pending');
 assert.equal((await post('admin/proof-images',{request})).status,403);
 assert.equal((await post('admin/proof-images',{request},true,'other')).status,404);
 assert.equal(entry.description,data.description);
 assert.deepEqual(await (await manage('proof-images',{request})).json(),[]);
 assert.equal((await (await manage('list')).json()).proofs[0].has_images,0);
 await manage('member',{code,initial:0,status:'review',title:''});
 assert.equal((await manage('review-proof',{request,state:'approved',score:5})).status,409);
 assert.equal((await manage('review-proof',{request,state:'returned'})).status,400);
 assert.equal((await manage('review-proof',{request,state:'returned',comment:'more detail'})).status,200);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM points').get().n,0);
 await manage('member',{code,initial:0,status:'active',identity_key:'proof-77',title:''});
 const [again]=await (await post('proofs',data)).json();
 const decision={request:again.request_id,state:'approved',score:5,comment:'accepted'};
 const revision=()=>db.prepare("SELECT revision FROM creators WHERE id='personal'").get().revision;
 const before=revision();
 assert.equal((await manage('review-proof',{...decision,score:-5})).status,400);
 assert.equal((await manage('review-proof',decision)).status,200);
 assert.equal((await manage('review-proof',decision)).status,409);
 assert.equal(revision(),before+1);
 const card=await (await post('public',{code})).json();
 assert.equal(card.contribution,5);
 assert.doesNotMatch(JSON.stringify(card),/proof|accepted|jpeg/);
 const history=await (await post('proof-history',{code,pin})).json();
 assert.deepEqual(history.map(h=>h.state),['approved','returned']);
 assert.equal(history[0].score,5);
 assert.equal(history[1].comment,'more detail');
 assert.equal((await post('proofs',{...data,description:' '+data.description+' '})).status,409);
 db.prepare("INSERT INTO proofs(creator_id,request_id,code,description,images,fingerprint) VALUES('personal','legacy',?,'old proof',?,'old')").run(code,JSON.stringify([image]));
 const list=(await (await manage('list')).json()).proofs;
 assert.equal(list.find(p=>p.request_id==='legacy').has_images,1);
 assert.doesNotMatch(JSON.stringify(list),/data:image/);
 assert.deepEqual(await (await manage('proof-images',{request:'legacy'})).json(),[image]);
});

test('admin pages and APIs require owner access even from localhost',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 for(const file of readdirSync('migrations').sort())db.exec(readFileSync('migrations/'+file,'utf8'));
 const origin='http://127.0.0.1:8792',key=crypto.randomUUID();
 const env={CREATOR_ID:'personal',PIN_PEPPER:crypto.randomUUID(),ADMIN_TOKEN:key,LOCAL_ADMIN:'1',
   ASSETS:{fetch:req=>new Response(new URL(req.url).pathname)},
   DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})})}};
 const page=(path,cookie='')=>worker.fetch(new Request(origin+path,{headers:{cookie}}),env);
 const post=(action,body={},cookie='',source=origin)=>worker.fetch(new Request(origin+'/api/admin/'+action,{
   method:'POST',headers:{'Content-Type':'application/json',origin:source,cookie},body:JSON.stringify(body)
 }),env);
 for(const path of ['/admin','/admin/','/admin.html']){
   const res=await page(path);
   assert.match(res.headers.get('Cache-Control'),/no-store/);
   assert.match(res.headers.get('Content-Security-Policy'),/img-src 'self' data:/);
   assert.equal(await res.text(),'/login');
 }
 assert.equal((await page('/admin.js')).status,403);
 assert.equal((await page('/admin.css')).status,403);
 assert.match((await page('/login.js')).headers.get('cache-control'),/no-store/);
 assert.match((await page('/assets/index-Sk25_bT7.js')).headers.get('cache-control'),/immutable/);
 for(const path of ['/','/assets/index.js','/vendor/manrope-500.woff2']){
   assert.doesNotMatch((await page(path)).headers.get('cache-control')||'',/immutable/);
 }
 assert.equal((await page('/.dev.vars')).status,404);
 for(const path of ['/','/favicon.svg','/favicon.ico','/apple-touch-icon.png'])
   assert.equal(await (await page(path)).text(),path);
 assert.equal((await page('/private.svg')).status,404);
 for(const action of ['list','member','invite','score','proof-images','review-proof','finalize','pay'])
   assert.equal((await post(action)).status,403);
 assert.equal((await post('login',{key:'not-the-key'})).status,403);
 assert.equal((await post('login',{key},'','https://other.invalid')).status,403);
 async function login(){
   const res=await post('login',{key});
   assert.equal(res.status,200);
   const header=res.headers.get('Set-Cookie');
   assert.match(header,/HttpOnly; SameSite=Strict; Max-Age=1800/);
   assert.ok(!header.includes(key));
   return header.split(';')[0];
 }
 const first=await login();
 assert.equal(await (await page('/admin',first)).text(),'/admin');
 assert.equal((await page('/admin.js',first)).status,200);
 for(const path of ['/admin','/admin.js','/admin.css']){
   assert.match((await page(path,first)).headers.get('cache-control'),/private, no-store/);
 }
 assert.equal((await post('session',{},first)).status,200);
 assert.equal((await post('invite',{label:'first'},first,'https://other.invalid')).status,403);
 assert.equal((await post('invite',{label:'first'},first)).status,200);
 const second=await login();
 assert.equal((await post('session',{},first)).status,403);
 assert.equal((await post('logout',{},second)).status,200);
 assert.equal((await post('session',{},second)).status,403);
 const expired=await login();
 db.exec('UPDATE admin_sessions SET expires=0');
 assert.equal((await post('session',{},expired)).status,403);
 const rotated=await login();
 env.ADMIN_TOKEN=crypto.randomUUID();
 assert.equal((await post('session',{},rotated)).status,403);
 delete env.ADMIN_TOKEN;
 assert.equal((await post('login',{key})).status,403);
 assert.equal((await post('invite',{label:'second'})).status,403);
});

test('shared claims start as 凝气, special grants come only from the creator',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 for(const file of readdirSync('migrations').sort())db.exec(readFileSync('migrations/'+file,'utf8'));
 const env={CREATOR_ID:'personal',PIN_PEPPER:crypto.randomUUID(),ADMIN_TOKEN:'test',
   DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args),
     all:()=>({results:db.prepare(q).all(...args)})})})}};
 const post=(path,data={})=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json',...(path.startsWith('admin/')?{Authorization:'Bearer test'}:{})},body:JSON.stringify(data)
 }),env);
 const member=async n=>(await (await post('admin/list')).json()).members.find(m=>m.number===n);
 const applicant={pin:'167340',platform:'小红书',channel:'wechat',agreed:true,identity_key:'forged',
   kind:'colleague',initial:5,title:'fake',status:'active',score:999};
 const claim=(number,other={})=>post('cards',{...applicant,number,fan:'tester'+number,contact:'testfan'+number,...other});
 assert.equal((await claim(1)).status,201);
 assert.equal((await claim(2,{invite:''})).status,201);
 for(const n of [1,2]){
   const m=await member(n);
   assert.equal(m.identity_key,null);
   assert.deepEqual([m.kind,m.initial,m.title,m.status,m.tier,m.score],['public',0,'','pending','凝气',0]);
 }
 assert.equal((await claim(3,{fan:'TESTER1'})).status,409);
 assert.equal((await claim(3,{invite:'wrong'})).status,403);
 assert.equal((await claim(3,{invite:'x'.repeat(41)})).status,403);
 assert.equal((await post('admin/invite',{label:'bad',kind:'public'})).status,400);
 assert.equal((await post('admin/invite',{label:'bad',initial:6})).status,400);
 for(const [number,kind,initial,tier] of [[3,'colleague',2,'结丹'],[4,'contributor',4,'化神']]){
   const title='首期共创者',label='private memo';
   const {token}=await (await post('admin/invite',{kind,initial,title,label})).json();
   assert.deepEqual(await (await post('invite',{invite:token})).json(),{ok:true,tier});
   assert.equal((await claim(1,{invite:token,fan:'new',contact:'new_fan'})).status,409);
   const duplicate=await claim(number,{invite:token,platform:'抖音',contact:' TESTFAN1 '});
   assert.equal(duplicate.status,409);
   assert.match((await duplicate.json()).message,/联系方式已登记/);
   assert.equal((await claim(number,{invite:token})).status,201);
   const m=await member(number);
   assert.deepEqual([m.kind,m.initial,m.title,m.status,m.tier,m.label],[kind,initial,title,'pending',tier,label]);
   const code=m.code;
   assert.equal((await post('public',{code})).status,403);
   assert.equal((await post('admin/member',{code,status:'active',identity_key:'person-'+number,initial,title})).status,200);
   const pub=await (await post('public',{code})).json();
   assert.deepEqual(pub,{number,status:'active',tier,title,contribution:0});
   assert.equal((await claim(5,{invite:token})).status,409);
 }
 const online=await member(1),ordinary=await member(2);
 const wall=async(creator='personal')=>{
   const response=await worker.fetch(new Request('http://localhost/api/card-wall'),{...env,CREATOR_ID:creator});
   assert.equal(response.status,200);
   assert.equal(response.headers.get('cache-control'),'no-store');
   return response.json();
 };
 const fronts=[{number:1,tier:'凝气'},{number:2,tier:'凝气'},{number:3,tier:'结丹'},{number:4,tier:'化神'}];
 assert.deepEqual(await wall('other'),[]);
 assert.deepEqual(await wall(),fronts.slice(2));
 const budget={year:2028,income:100000000,bps:3000,inviteBps:10000};
 for(const m of [online,ordinary])await post('admin/member',{code:m.code,status:'active',identity_key:'person-'+m.number,initial:0,title:''});
 const preview=async()=> (await post('admin/preview',budget)).json();
 const before=await preview();
 assert.equal(before.lines[0].amount,6000);
 await post('admin/score',{code:online.code,score:10,reason:'反馈',event:'case'});
 assert.deepEqual(await wall(),[{number:1,tier:'结丹'},...fronts.slice(1)]);
 const after=await preview();
 assert.deepEqual(after.lines.map(l=>[l.audience,l.units]),[['invited',70],['public',10],['invited',100],['invited',500]]);
 assert.equal(after.lines[1].amount,6000);
 assert.equal(after.lines[0].honor+after.lines[2].honor+after.lines[3].honor,12000000);
 assert.equal(after.lines[0].seat,0);
 assert.equal(after.lines[2].seat,400000);
 assert.equal(after.reserve,before.reserve);
 assert.equal((await member(1)).kind,'public');
 assert.equal((await member(1)).audience,'invited');
 for(const [number,weight] of [[1,7],[2,7],[3,10],[4,10]]){
   const {code,identity_key,title}=await member(number);
   assert.equal((await post('admin/member',{code,status:'active',identity_key,title,initial:2})).status,200);
   const updated=await member(number);
   assert.deepEqual([updated.weight,updated.score],[weight,number===1?10:0]);
 }
 const adjusted=await preview();
 assert.deepEqual(adjusted.lines.map(l=>l.units),[70,70,100,100]);
 assert.deepEqual(adjusted.lines.map(l=>l.seat),[0,0,400000,400000]);
 assert.equal(adjusted.lines[1].basis,'手动升级 · 七折');
 // Both a public fan and an invited member have been granted 结丹. Points accumulate
 // independently. Reaching the same tier must not change the rate or grant source.
 for(const [number,grantedWeight] of [[2,7],[3,10]]){
   const {code}=await member(number);
   for(const [delta,total] of [[5,5],[5,10],[29,39],[1,40]]){
     const entry={code,score:delta,reason:'反馈',event:'grant-'+number+'-'+total};
     assert.equal((await post('admin/score',entry)).status,200);
     const m=await member(number);
     const tier=total<40?'结丹':'元婴',weight=total<40?grantedWeight:14;
     assert.deepEqual([m.initial,m.score,m.tier,m.weight],[2,total,tier,weight]);
     const card=await (await post('public',{code})).json();
     assert.deepEqual([card.contribution,card.tier],[total,tier]);
     assert.equal((await wall()).find(c=>c.number===number).tier,tier);
     const line=(await preview()).lines.find(l=>l.number===number);
     assert.deepEqual([line.units,line.seat],[weight*10,number===3?400000:0]);
   }
 }
 assert.equal((await post('admin/finalize',{...budget,snapshot:before.snapshot})).status,409);
});

test('同一创作者按账号、联系方式和审核身份查重，取关不释放绑定',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 for(const file of readdirSync('migrations').sort())db.exec(readFileSync('migrations/'+file,'utf8'));
 db.exec("INSERT INTO creators(id) VALUES('other')");
 const env={PIN_PEPPER:crypto.randomUUID(),ADMIN_TOKEN:'test',DB:{prepare:q=>({bind:(...args)=>({
   first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args),all:()=>({results:db.prepare(q).all(...args)})
 })})}};
 const post=(path,data={},creator='personal')=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json',...(path.startsWith('admin/')?{Authorization:'Bearer test'}:{})},body:JSON.stringify(data)
 }),{...env,CREATOR_ID:creator});
 const pin='412386';
 const claim=(number,overrides={},creator)=>post('cards',{number,platform:'Demo',fan:'user'+number,channel:'email',
   contact:'fan'+number+'@example.org',pin,agreed:true,...overrides},creator);
 const review=(code,identity_key,status='active',creator)=>post('admin/member',{code,status,identity_key,initial:0,title:''},creator);
 const {code}=await pendingCard(db,await claim(1));
 assert.equal((await claim(2,{platform:'demo',fan:' ＵＳＥＲ1 '})).status,409);
 assert.equal((await claim(2,{platform:'抖音',contact:' FAN1@Example.org '})).status,409);
 const concurrent=await Promise.all([claim(2,{channel:'qq',contact:'123456'}),claim(3,{channel:'qq',contact:'123456'})]);
 assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);
 const second=(await pendingCard(db,concurrent.find(r=>r.ok))).code;
 for(const key of [undefined,'  ','\u200b','x'.repeat(65)])assert.equal((await review(code,key)).status,400);
 assert.equal((await review(code,'M-001')).status,200);
 assert.equal((await review(code,'M-001')).status,200);
 const clash=await review(second,' ｍ- 001 ');
 assert.equal(clash.status,409);
 assert.match((await clash.json()).message,/#0001/);
 assert.equal((await post('public',{code:second})).status,403);
 const list=await (await post('admin/list')).json();
 assert.equal(list.members[0].identity_key,'M-001');
 assert.equal(list.members[1].identity_key,null);
 for(const path of ['public','statement'])assert.doesNotMatch(await (await post(path,{code,pin})).text(),/identity_key|M-001/);
 assert.equal((await review(code,undefined,'left')).status,200);
 assert.equal((await review(second,'M-001')).status,409);
 assert.equal((await claim(9,{contact:'fan1@example.org'})).status,409);
 assert.equal((await review(second,'M-002')).status,200);
 const other=await pendingCard(db,await claim(1,{},'other'),'other');
 assert.equal((await review(other.code,'M-001','active','other')).status,200);

 const wechat=(number,contact)=>claim(number,{channel:'wechat',contact});
 for(const invalid of ['12345678901','1380013800','91234567','+99912345678','+1 202 555 0123 ext 4','+44 20 7946 0018']){
   assert.equal((await wechat(10,invalid)).status,400,invalid);
 }
 for(const [number,input,normalized] of [
   [10,'138 0013 8000','+8613800138000'],
   [11,'+1 (202) 555-0123','+12025550123'],
   [12,'＋８５２ ９１２３ ４５６７','+85291234567']
 ]){
   const registered=await wechat(number,input);
   assert.equal(registered.status,201);
   const {code}=await pendingCard(db,registered);
   const {members}=await (await post('admin/list')).json();
   assert.equal(members.find(m=>m.code===code).contact,normalized);
   assert.ok(!(await (await post('public',{code})).text()).includes(normalized));
   const duplicate=await wechat(20,normalized);
   assert.equal(duplicate.status,409);
   assert.match((await duplicate.json()).message,/联系方式已登记/);
 }
});
