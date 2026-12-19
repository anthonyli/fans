// Local demonstration only. These records never contain accounts or contact details.
const storageKey='fans:demo-cards:v2';
let cards=[],currentCard;
function readCards(){
 try{
   const saved=JSON.parse(localStorage.getItem(storageKey)||'[]');
   if(Array.isArray(saved))cards=saved.filter(c=>c&&Number.isInteger(c.number)&&c.number>=1&&c.number<=1000&&typeof c.code==='string'&&/^\d{16}$/.test(c.code));
 }catch{ /* In private browsing the card can still be used in this tab. */ }
}
readCards();
function barcodeOn(canvas,code){
 JsBarcode(canvas,code,{format:'CODE128C',width:6,height:200,background:'#fff',
   lineColor:'#10251f',margin:68,marginTop:36,marginBottom:22,fontSize:46,textMargin:18,
   text:code.match(/.{4}/g).join(' ')});
}
async function api(path,data){
 const response=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
 const result=await response.json();
 if(!response.ok)throw new Error(result.message||'查询失败');
 return result;
}
async function refreshNumbers(){
 try{
   const numbers=await api('numbers');
   taken.clear();
   numbers.forEach(n=>taken.add(n));
   available=list.filter(n=>!taken.has(n));
   byId('count').textContent='可选 '+available.length+' 个';
   byId('lucky').disabled=!available.length;
   if(step==='select')draw();
 }catch{hint('暂时无法读取号码，请刷新重试。',true)}
}
function issueCard(card){
 currentCard=card;
 cards=[card];
 try{localStorage.setItem(storageKey,JSON.stringify(cards))}catch{}
 barcodeOn(byId('barcode'),currentCard.code);
 byId('barcode').hidden=false;
 byId('cardActions').hidden=false;
 byId('choose').classList.remove('primary');
 byId('choose').style.width='100%';
}
function downloadCard(){
 if(!currentCard)return;
 const img=document.createElement('canvas');
 img.width=1080;img.height=880;
 const ctx=img.getContext('2d');
 ctx.fillStyle='#103d34';ctx.fillRect(0,0,img.width,img.height);
 ctx.strokeStyle='#cee8b530';ctx.lineWidth=2;
 for(let r=18;r<750;r+=18){
   ctx.beginPath();ctx.ellipse(1000,60,r,r*0.7,-0.7,0,2*Math.PI);ctx.stroke();
 }
 ctx.fillStyle='white';ctx.font='bold 46px sans-serif';ctx.fillText('初代同行者',72,106);
 ctx.fillStyle='#e0f4ad';ctx.font='italic 120px Georgia,serif';
 ctx.fillText('No. '+format(currentCard.number),65,284);
 const canvas=document.createElement('canvas');
 barcodeOn(canvas,currentCard.code);
 ctx.drawImage(canvas,(img.width-canvas.width)/2,365);
 ctx.fillStyle='white';ctx.font='32px sans-serif';
 ctx.fillText('我的收益  /  拍摄条形码或输入码下数字',72,807);
 ctx.font='28px sans-serif';ctx.textAlign='right';ctx.fillText('初代编号',1008,807);
 const link=document.createElement('a');
 link.download='初代同行者-'+format(currentCard.number)+'.png';
 link.href=img.toDataURL('image/png');link.click();
}
let revision=0,lockTimer;
function lock(){
 revision++;
 clearTimeout(lockTimer);
 byId('statement').hidden=true;
 byId('unlock').hidden=false;
 byId('apply').reset();
 byId('history').replaceChildren();
 for(const key of ['decision','billYear','billState','applyError'])byId(key).textContent='';
 byId('reveal').disabled=false;
 byId('pin').value='';
 byId('unlockError').textContent='';
 for(const id of ['estimate','basis','portion','budget'])byId(id).textContent='';
}
async function lookup(value){
 lock();
 const rev=revision;
 const code=value.replace(/[ -]/g,'');
 byId('result').hidden=true;
 if(!/^\d{16}$/.test(code)){
   byId('feedback').textContent='请输入条形码下方完整的 16 位查询码。';return;
 }
 try{
   const profile=await api('public',{code});
   if(rev!==revision)return;
   currentCard={code,number:profile.number};
   byId('feedback').textContent='';
   byId('queryCode').value='';
   byId('memberName').textContent='初代成员 #'+format(profile.number);
   byId('memberState').textContent=({active:'公开荣誉',left:'公开荣誉',review:'待复核'})[profile.status]||'待核验';
   byId('honor').textContent=profile.title||'—';
   byId('unlock').hidden=!['active','left'].includes(profile.status);
   byId('tier').textContent=profile.tier;
   byId('contribution').textContent=profile.contribution+' 分';
   byId('result').hidden=false;
   byId('result').scrollIntoView({block:'nearest'});
 }catch(e){if(rev===revision)byId('feedback').textContent=e.message}
}
byId('lock').onclick=lock;
byId('apply').onsubmit=async e=>{
 e.preventDefault();
 const rev=revision,pin=byId('confirm').value;
 byId('confirm').value='';
 try{
   await api('apply',{code:currentCard.code,pin,reason:byId('reason').value});
   if(rev!==revision)return;
   byId('decision').textContent='已提交，等待创作者审核。';
   byId('apply').hidden=true;
 }catch(err){if(rev===revision)byId('applyError').textContent=err.message}
};
byId('unlock').onsubmit=async event=>{
 event.preventDefault();
 const pin=byId('pin').value;
 if(!/^\d{6}$/.test(pin)){byId('unlockError').textContent='请输入六位数字。';return}
 if(!currentCard||byId('reveal').disabled)return;
 const rev=revision;
 byId('pin').value='';
 byId('reveal').disabled=true;
 try{
   const bill=await api('statement',{code:currentCard.code,pin});
   if(rev!==revision)return;
   const states={due:'待联系',contacted:'已联系',sent:'已转账',confirmed:'已确认'};
   const label=line=>line.amount?states[line.state]:'无应付款';
   byId('billYear').textContent=bill.year||'';
   byId('billState').textContent=bill.history.length?label(bill.history[0]):'等待创作者年度结算';
   byId('history').replaceChildren();
   for(const entry of bill.history){
     const row=document.createElement('div');row.className='row';
     row.textContent=entry.year+' 年 · '+label(entry)+' · ¥'+(entry.amount/100).toFixed(2);
     byId('history').append(row);
   }
   byId('decision').textContent=bill.waiver?'免折扣申请 · '+({pending:'待审核',returned:'已退回',approved:'已批准'})[bill.waiver.state]+' '+(bill.waiver.comment||''):'';
   byId('apply').hidden=!bill.canApply;
   byId('estimate').textContent=bill.amount;
   for(const key of ['basis','portion','budget'])byId(key).textContent=bill[key];
   byId('unlock').hidden=true;
   byId('statement').hidden=false;
   lockTimer=setTimeout(lock,60000);
   byId('result').scrollIntoView({block:'nearest'});
 }catch(e){if(rev===revision)byId('unlockError').textContent=e.message}
 finally{if(rev===revision)byId('reveal').disabled=false}
};
window.addEventListener('pagehide',lock);
document.addEventListener('visibilitychange',()=>{if(document.hidden)lock()});
// A 16-digit Code 128 C symbol has 34 bars. Locate its white margins on
// each scan line, even if the photo includes extra space around the card.
function clearFrame(canvas){
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const {width,height}=canvas;
 const image=ctx.getImageData(0,0,width,height);
 const pixels=image.data;
 for(let y=0;y<height;y++){
   const row=4*y*width;
   const bars=[];
   let dark=false;
   for(let x=0;x<width;x++){
     const pos=row+x*4;
     const next=(pixels[pos]+2*pixels[pos+1]+pixels[pos+2])<540;
     if(next!==dark)bars.push(x);
     dark=next;
   }
   if(dark)bars.push(width);
   for(let i=0;i+67<bars.length;i+=2){
     const left=bars[i],right=bars[i+67];
     const margin=(right-left)*0.05;
     if(left-(bars[i-1]??0)<margin||(bars[i+68]??width)-right<margin)continue;
     pixels.fill(255,row,row+left*4);
     pixels.fill(255,row+right*4,row+width*4);
     break;
   }
 }
 ctx.putImageData(image,0,0);
}
async function scanImage(input){
 const file=input.files[0];
 if(!file)return;
 input.value='';
 lock();
 byId('result').hidden=true;
 byId('feedback').textContent='正在本机识别…';
 const image=new Image();
 image.src=URL.createObjectURL(file);
 try{
   await image.decode();
   const scale=Math.min(1,2000/Math.max(image.naturalWidth,image.naturalHeight));
   const w=Math.round(image.naturalWidth*scale),h=Math.round(image.naturalHeight*scale);
   const canvas=document.createElement('canvas');
   for(const rotate of [false,true]){
     canvas.width=rotate?h:w;canvas.height=rotate?w:h;
     const ctx=canvas.getContext('2d',{willReadFrequently:true});
     if(rotate){ctx.translate(h,0);ctx.rotate(Math.PI/2)}
     ctx.drawImage(image,0,0,w,h);
     for(const trim of [false,true]){
       if(trim)clearFrame(canvas);
       try{
         const code=readCode128(canvas);
         if(/^\d{16}$/.test(code)){lookup(code);return}
       }catch{ /* Try another crop or orientation. */ }
     }
   }
   throw new Error('No matching barcode');
 }catch{
   byId('feedback').textContent='未识别出完整条码。请拍清整条条码及两侧白边，或手动输入数字。';
 }finally{URL.revokeObjectURL(image.src)}
}
function showView(){
 lock();
 const income=location.hash==='#income';
 byId('registration').hidden=income;
 byId('earnings').hidden=!income;
 byId('switchView').href=income?'#select':'#income';
 byId('switchView').textContent=income?'返回选号':'我的收益 →';
 document.title=income?'我的收益 · 初代同行者':'选一个初代编号 · 初代同行者';
 byId('result').hidden=true;
 byId('feedback').textContent='';
 byId('queryCode').value='';
 window.scrollTo(0,0);
 if(!income){
   if(step==='done')currentCard=cards.find(c=>c.number===selected);
   return;
 }
 readCards();
 byId('recent').hidden=!cards.length;
 if(cards.length)byId('recent').textContent='查询本机最近领取的 #'+format(cards[0].number);
 if(step==='done'&&currentCard)lookup(currentCard.code);
}
byId('openIncome').onclick=()=>{location.hash='income'};
byId('saveCard').onclick=byId('exportAgain').onclick=downloadCard;
byId('recent').onclick=()=>lookup(cards[0].code);

byId('queryForm').onsubmit=e=>{e.preventDefault();lookup(byId('queryCode').value)};
byId('queryCode').oninput=()=>{lock();byId('result').hidden=true;byId('feedback').textContent=''};
byId('photo').onclick=()=>byId('camera').click();
byId('fromFile').onclick=()=>byId('file').click();
for(const id of ['camera','file'])byId(id).onchange=()=>scanImage(byId(id));
window.addEventListener('hashchange',showView);
if(location.protocol!=='file:'){if(invite)refreshNumbers();showView()}
