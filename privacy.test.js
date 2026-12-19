import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from './worker.js';

test('public cards, private amounts and independent creators',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec(readFileSync(new URL('./migrations/0001_cards.sql',import.meta.url),'utf8'));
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
 db.prepare("INSERT INTO invitations(creator_id,token,label) VALUES('second',?,'case')").run(invite);
 const claim={number:520,pin:'012345',platform:'test',fan:'fan',channel:'wechat',contact:'fan_demo',agreed:true,invite};
 assert.equal((await post('cards',{...claim,invite:''})).status,403);
 assert.equal((await post('cards',{...claim,pin:'1234'})).status,400);
 const card=await (await post('cards',claim)).json();
 assert.match(card.code,/^\d{16}$/);
 assert.equal((await post('cards',claim)).status,409);
 assert.equal((await post('cards',claim,'second')).status,201);
 assert.equal((await post('public',card,'second')).status,404);
 const query={code:card.code,pin:claim.pin};
 assert.equal((await post('statement',query,'second')).status,429);
 const pub=await post('public',card);
 assert.equal(pub.headers.get('cache-control'),'no-store');
 assert.deepEqual(Object.keys(await pub.json()).sort(),['contribution','number','status','tier','title']);
 assert.equal((await post('statement',card)).status,400);
 assert.equal((await post('statement',query)).status,403);
 const member={code:card.code,status:'active',initial:0,title:'test'};
 assert.equal((await admin('member',member)).status,200);
 const event={code:card.code,reason:'demo',score:100,event:'first'};
 assert.equal((await admin('score',event)).status,200);
 assert.equal((await admin('score',event)).status,409);
 const budget={year:2026,income:100000000,bps:3000};
 const preview=async()=> (await admin('preview',budget)).json();
 const old=await preview();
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
 assert.equal((await admin('preview',{...budget,year:2027})).status,400);
 const result=await post('statement',query);
 assert.equal(result.status,200);
 assert.equal((await result.json()).amount,'¥300,000');
 db.exec("UPDATE cards SET status='active' WHERE number=520; UPDATE cards SET status='left', initial=5 WHERE number=1000");
 const add=db.prepare("INSERT INTO cards(creator_id,code,number,salt,verifier,status,initial) VALUES('personal',?,?,'s','v','active',?)");
 for(let i=1;i<1000;i++)if(i!==520)add.run(String(10000+i).padStart(16,'0'),i,(i%5)+1);
 const full={year:2028,income:100000005,bps:3000};
 const split=await (await admin('preview',full)).json();
 assert.equal(split.lines.length,1000);
 assert.equal(split.lines.at(-1).amount,0);
 assert.equal((await admin('finalize',{...full,snapshot:split.snapshot})).status,200);
 assert.equal(db.prepare('SELECT sum(amount) as paid FROM payouts WHERE year=2028').get().paid,30000001);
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
 const {code}=await (await post('cards',{invite:token,number:77,pin,platform:'test',fan:'case',channel:'wechat',contact:'proofcase',agreed:true})).json();
 const image='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z';
 const data={code,pin,description:'private proof',images:[image]};
 assert.equal((await post('proofs',{...data,pin:'000000'})).status,403);
 assert.equal((await post('proofs',{...data,images:[]})).status,400);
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
 assert.deepEqual(await (await manage('proof-images',{request})).json(),[image]);
 assert.equal((await manage('review-proof',{request,state:'approved',score:5})).status,409);
 assert.equal((await manage('review-proof',{request,state:'returned'})).status,400);
 assert.equal((await manage('review-proof',{request,state:'returned',comment:'more detail'})).status,200);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM points').get().n,0);
 await manage('member',{code,initial:0,status:'active',title:''});
 const [again]=await (await post('proofs',{...data,description:'updated proof'})).json();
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
 assert.equal((await post('proofs',data)).status,409);
});
