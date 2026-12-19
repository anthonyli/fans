const $=id=>document.getElementById(id);
const num=n=>'#'+String(n).padStart(4,'0');
const yuan=n=>'¥'+(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2});
const states={pending:'待核验',legacy:'旧卡待核验',left:'已取关',review:'待复核',active:'已关注'};
const levels=['初代成员','青铜','白银','黄金','钻石','创世'];
let data,token='',selected,preview;
function node(tag,content){
 const el=document.createElement(tag);el.textContent=content;return el;
}
function button(name,action){
 const btn=node('button',name);btn.type='button';btn.onclick=async()=>{
   btn.disabled=true;try{await action()}finally{btn.disabled=false}
 };return btn;
}
function row(id,...items){
 const el=node('div','');el.className='item';el.append(...items);$(id).append(el);return el;
}
function reset(id,list,empty='暂无记录'){$(id).textContent=list.length?'':empty}
function report(error){$('flash').textContent=error.message||'请刷新重试'}
window.onunhandledrejection=e=>report(e.reason);
async function call(action,body={}){
 $('flash').textContent='';
 const headers={'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 const res=await fetch('/api/admin/'+action,{method:'POST',headers,body:JSON.stringify(body)});
 const result=await res.json();
 if(res.status===403){$('auth').hidden=false;$('app').hidden=true}
 if(!res.ok)throw Error(result.message);
 return result;
}
function submit(id,run){
 $(id).onsubmit=async e=>{
   e.preventDefault();
   const btn=$(id).querySelector('button');
   if(btn.disabled)return;
   btn.disabled=true;
   try{await run()}catch(error){report(error)}finally{btn.disabled=false}
 };
}
function tab(name){
 for(const b of document.querySelectorAll('[data-page]')){
   $(b.dataset.page).hidden=b.dataset.page!==name;
   b.classList.toggle('on',b.dataset.page===name);
 }
}
for(const b of document.querySelectorAll('[data-page]'))b.onclick=()=>tab(b.dataset.page);
function inviteLink(code){
 $('link').hidden=false;
 $('link').value=location.origin+'/?invite='+encodeURIComponent(code);
 $('link').select();
}
submit('auth',async()=>{token=$('key').value;$('key').value='';await load()});
submit('invite',async()=>{
 const result=await call('invite',{label:$('label').value});
 $('label').value='';inviteLink(result.token);await load();
});
function people(){
 const list=data.members.filter(m=>[num(m.number),m.title,m.fan,m.label].join(' ').includes($('search').value.trim()));
 reset('people',list,'暂无成员，先生成邀请链接。');
 for(const m of list)row('people',button(num(m.number),()=>openMember(m.code)),node('span',m.fan||'未登记'),
   node('span',states[m.status]),node('span',m.tier+' · '+m.score+' 分'),node('b','权重 '+m.weight));
}
$('search').oninput=people;
async function openMember(code,scroll=true){
 const m=data.members.find(x=>x.code===code);if(!m)return;
 selected=code;tab('members');$('member').hidden=false;
 $('name').textContent=num(m.number)+' · '+m.tier+' · '+m.score+' 分';
 $('contact').textContent=[m.label||'旧版卡片',m.platform+' · '+m.fan,m.channel+' · '+m.contact].join('\n');
 $('initial').selectedIndex=m.initial;$('status').value=m.status==='legacy'?'pending':m.status;
 $('title').value=m.title;
 $('score').hidden=m.status!=='active';$('score').reset();
 $('events').replaceChildren();
 if(scroll)$('member').scrollIntoView({block:'start'});
 const events=await call('events',{code});
 if(code!==selected)return;
 reset('events',events,'暂无贡献记录');
 for(const e of events)row('events',node('small',e.created),node('span',e.reason),node('b','+'+e.score));
}
$('close').onclick=()=>{selected=null;$('member').hidden=true};
submit('edit',async()=>{
 await call('member',{code:selected,status:$('status').value,initial:$('initial').selectedIndex,title:$('title').value});
 await load();await openMember(selected,false);
});
submit('score',async()=>{
 await call('score',{code:selected,score:Number($('points').value),reason:$('reason').value,event:crypto.randomUUID()});
 await load();await openMember(selected,false);
});
function reviews(){
 reset('reviews',data.waivers,'暂无待审核申请');
 for(const w of data.waivers){
   const m=data.members.find(x=>x.code===w.code);
   const comment=node('input','');comment.placeholder='审核意见';comment.maxLength=300;
   const decide=async state=>{await call('waiver',{request:w.request_id,state,comment:comment.value});await load()};
   row('reviews',button(num(m.number),()=>openMember(w.code)),node('span',levels[w.tier]+' · '+w.reason),comment,
     button('批准免折扣',()=>decide('approved')),button('退回补充',()=>decide('returned')));
 }
}
function clearPreview(){
 preview=null;$('forecast').textContent='';$('lines').replaceChildren();$('finalize').hidden=true;
}
$('preview').oninput=clearPreview;
$('year').value=new Date().getFullYear();
submit('preview',async()=>{
 clearPreview();
 const params={year:Number($('year').value),income:Math.round(100*Number($('income').value)),bps:Math.round(100*Number($('bps').value))};
 const result=await call('preview',params);
 preview={...params,snapshot:result.snapshot};
 $('forecast').textContent=params.year+' 年 · 共 '+yuan(result.pool)+' · '+result.lines.filter(x=>x.amount>0).length+' 人可领';
 for(const l of result.lines)row('lines',node('b',num(l.number)),node('span',l.basis),node('span','权重 '+l.units/10),node('b',yuan(l.amount)));
 $('finalize').hidden=false;
});
$('finalize').onclick=async()=>{
 if(!preview||!confirm('确认锁定 '+$('forecast').textContent+'？此操作不会转账，已结算金额不能修改。'))return;
 const params=preview;clearPreview();await call('finalize',params);await load(params.year);
};
async function bills(){
 const year=Number($('period').value);
 if(!year){$('bills').textContent='暂无年度账单';return}
 const lines=await call('bills',{year});
 if(year!==Number($('period').value))return;
 const names={due:'待联系',contacted:'已联系',sent:'已转账',confirmed:'已确认'};
 const next={due:'contacted',contacted:'sent',sent:'confirmed'};
 reset('bills',lines);
 for(const l of lines){
   const m=data.members.find(x=>x.code===l.code);
   const item=row('bills',button(num(m.number),()=>openMember(l.code)),node('span',yuan(l.amount)),
     node('span',l.amount?names[l.state]:'无应付款'),node('small',l.sent_at||''));
   if(next[l.state]&&l.amount)item.append(button('登记'+names[next[l.state]],async()=>{
     if(!confirm(num(m.number)+' '+yuan(l.amount)+'，确认登记为'+names[next[l.state]]+'？'))return;
     await call('pay',{year,code:l.code,state:next[l.state]});await bills();
   }));
 }
}
$('period').onchange=bills;
async function load(year){
 data=await call('list');$('app').hidden=false;$('auth').hidden=true;
 $('summary').textContent='已选号 '+data.members.length+' / 1000　·　已关注 '+data.members.filter(m=>m.status==='active').length+'　·　待核验 '+data.members.filter(m=>!['active','left'].includes(m.status)).length;
 reset('invites',data.invitations);
 for(const i of data.invitations)row('invites',node('span',i.label),button('显示链接',()=>inviteLink(i.token)));
 people();reviews();proofReviews();clearPreview();
 $('period').replaceChildren(...data.years.map(y=>new Option(y.year+' 年 · '+yuan(y.pool),y.year)));
 if(year)$('period').value=year;
 await bills();
}
$('refresh').onclick=()=>{$('link').hidden=true;$('close').click();return load()};
load();

function proofReviews(){
 const pending=data.proofs.filter(entry=>entry.state==='pending');
 $('proofTab').textContent='贡献审核'+(pending.length?' · '+pending.length:'');
 reset('pendingProofs',pending,'暂无待审核证明');
 reset('pastProofs',data.proofs.filter(entry=>entry.state!=='pending'),'暂无审核记录');
 for(const entry of data.proofs){
   const member=data.members.find(m=>m.code===entry.code);
   const active=member.status==='active',waiting=entry.state==='pending';
   const article=node('article',''),head=node('div',''),images=node('div','');
   head.className='flex';
   head.append(button(num(member.number),()=>openMember(entry.code)),node('span',member.fan+' · '+states[member.status]),node('small',entry.created+' UTC'));
   const toggle=button('查看证明图片',async()=>{
     if(images.childElementCount){
       images.replaceChildren();toggle.textContent='查看证明图片';return;
     }
     const files=await call('proof-images',{request:entry.request_id});
     for(const url of files){
       const image=new Image();
       image.alt='贡献证明 '+(images.childElementCount+1);
       image.src=url;
       image.onclick=()=>image.classList.toggle('full');
       images.append(image);
     }
     toggle.textContent='收起图片';
   });
   article.append(head,node('p',entry.description),toggle,images);
   $(waiting?'pendingProofs':'pastProofs').append(article);
   if(!waiting){
     article.append(node('p',(entry.state==='approved'?'已通过 · +'+entry.score+' 分':'已退回')+'　'+(entry.comment||'')));
     continue;
   }
   if(!active)article.append(node('p','点击编号核实关注后才能给分。'));
   const controls=node('div',''),points=node('input',''),comment=node('input','');
   controls.className='flex';
   points.type='number';points.min=1;points.max=100000;points.placeholder='贡献分';
   points.setAttribute('aria-label','贡献分');points.style.width='114px';points.disabled=!active;
   comment.placeholder='审核意见，退回时必填';comment.maxLength=300;comment.className='grow';comment.setAttribute('aria-label','审核意见');
   async function decide(state){
     const score=Number(points.value);
     if(state==='approved'&&(!Number.isInteger(score)||score<1||score>100000))throw Error('请输入有效的贡献分。');
     if(state==='returned'&&!comment.value.trim())throw Error('请说明需要补充什么。');
     if(state==='approved'&&!confirm('确认给 '+num(member.number)+' 增加 '+score+' 分？'))return;
     await call('review-proof',{request:entry.request_id,state,score,comment:comment.value});
     await load();
   }
   const approve=button('通过并加分',()=>decide('approved'));
   approve.disabled=!active;approve.className='primary';
   controls.append(points,comment,approve,button('退回补充',()=>decide('returned')));
   article.append(controls);
 }
}
