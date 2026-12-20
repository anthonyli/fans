import {editions,filigree,indexFor,levels,metal as tierMetal} from './editions'
export type Card={number:number,code:string,tier?:string}
export const serial=(n:number)=>String(n).padStart(4,'0')
export const W=1680,H=1040,CX=1170,CY=512
const tau=Math.PI*2
type C=CanvasRenderingContext2D
declare global{
 function JsBarcode(c:HTMLCanvasElement,s:string,opts:Record<string,unknown>):void
 function readCode128(c:HTMLCanvasElement):string
}
export function rand(seed:number){return ()=>{seed=Math.imul(1664525,seed)+1013904223|0;return (seed>>>0)/4294967296}}
function stroke(c:C,x:number,y:number,r:number,width:number,color:string|CanvasGradient){
 c.beginPath();c.arc(x,y,r,0,tau);c.strokeStyle=color;c.lineWidth=width;c.stroke()
}
function foil(c:C,x:number,y:number,w:number,h:number){
 const g=c.createLinearGradient(x,y,x+w,y+h)
 ;['#fff6d6','#a67541','#ebc991','#fff9dc','#c98f51','#896139','#fce9be'].forEach((color,i)=>g.addColorStop(i/6,color))
 return g
}
function mark(c:C,x:number,y:number,r:number){
 c.save();c.translate(x,y)
 const g=foil(c,-r,-r,r*2,r*2)
 for(let i=0;i<8;i++){
   c.beginPath();c.moveTo(0,-r*(i%2?.54:1));c.lineTo(r*.12,-r*.12);c.lineTo(0,0);c.lineTo(-r*.12,-r*.12);c.closePath();c.fillStyle=g;c.fill()
   c.rotate(tau/8)
 }
 c.restore()
}
export function starPoints(i:number):[number,number]{
 const angle=i*tau/16
 const r=i%2?91:i%4?209:308
 return [Math.cos(angle)*r,Math.sin(angle)*r]
}
function relief(c:C){
 const gold=foil(c,-310,-280,620,480)
 c.save()
 c.shadowColor='#000';c.shadowBlur=19;c.shadowOffsetY=11
 stroke(c,0,0,250,15,gold);stroke(c,0,0,216,5,gold)
 c.restore()
 for(let i=0;i<16;i++){
  const a=starPoints(i),b=starPoints(i+1)
  c.beginPath();c.moveTo(...a);c.lineTo(...b);c.lineTo(0,0);c.closePath()
  c.fillStyle=['#ffebbe','#74401e','#cb9148','#8c5622','#edc58b','#7b4a29','#fbd495','#ab6f39','#ffeed2','#ce944e','#fffbe0','#a36c30','#fce1a3','#72461f','#f6c179','#a56935'][i]
  c.fill();c.strokeStyle=gold;c.lineWidth=2;c.stroke()
 }
 stroke(c,0,0,42,9,gold);stroke(c,0,0,30,14,'#161517')
}
function dial(c:C,extruded:boolean){
 c.save();c.translate(CX,CY)
 const ring=foil(c,-400,-250,760,600)
 // Engine-turned rosette around a set of concentric watch scales.
 for(let i=0;i<160;i++){
  c.rotate(tau/160)
  c.beginPath();c.ellipse(172,0,162,55,0,0,tau)
  c.strokeStyle='rgba(235,198,139,.26)';c.lineWidth=1.15;c.stroke()
 }
 for(let i=0;i<120;i++){
   c.rotate(tau/120)
   c.beginPath();c.moveTo(125,0);c.lineTo(200,0)
   c.strokeStyle='rgba(225,184,120,.54)';c.lineWidth=1.45;c.stroke()
 }
 for(let i=0;i<240;i++){
   const h=i%20===0?25:i%5===0?16:7
   c.beginPath();c.moveTo(336,0);c.lineTo(336+h,0);c.strokeStyle=ring;c.lineWidth=i%5===0?2.8:1.4;c.stroke()
   c.rotate(tau/240)
 }
 for(const i of [150,158,203,210,231,265,271,328,365,373,414,446]){
  c.globalAlpha=i>410?.38:.82;stroke(c,0,0,i,i===373?3:1.6,ring)
 }
 c.globalAlpha=1
 for(let i=0;i<16;i++){
   if(i%4===0)mark(c,395,0,15)
   else{c.beginPath();c.arc(395,0,3.6,0,tau);c.fillStyle=ring;c.fill()}
   c.rotate(tau/16)
 }
 if(!extruded)relief(c)
 c.restore()
}
function type(c:C,msg:string,x:number,y:number,size:number,tracking:number,serif=false,index=0){
 c.font=(serif?'500 ':'600 ')+size+'px '+(serif?'"Cormorant Garamond", Georgia,serif':'Manrope, sans-serif')
 c.letterSpacing=tracking+'px'
 const w=c.measureText(msg).width
 c.fillStyle='#050505';c.fillText(msg,x+1,y+4)
 const g=c.createLinearGradient(x,y-size,x+w*.28,y)
 g.addColorStop(0,'#e4c28c');g.addColorStop(.26,'#fff9e1');g.addColorStop(.42,'#ebc389');g.addColorStop(.72,'#ffeacc');g.addColorStop(1,'#e5ba7e')
 c.fillStyle=index?tierMetal(c,index,x,y-size,w*.32,size):g;c.fillText(msg,x,y)
}
let metal:HTMLCanvasElement
function surface(){
 if(metal)return metal
 metal=document.createElement('canvas');metal.width=W;metal.height=H
 const c=metal.getContext('2d')!,rng=rand(4523),buf=c.createImageData(W,H)
 // The diagonal highlight depends on x + 11/20 y. Precompute its bands
 // and the separable radial falloff instead of three exponentials per pixel.
 const bands=Float32Array.from({length:W*20+H*11},(_,i)=>{
   const v=i/(20*W)
   return 47*Math.exp(-((v-.32)**2)/.041)+23*Math.exp(-((v-1.2)**2)/.034)
 })
 const falloff=Float32Array.from({length:W},(_,x)=>Math.exp(-((x-CX)**2)/200000))
 for(let y=0;y<H;y++){
  const brush=(rng()-.5)*7,shade=9*Math.exp(-((y-CY)**2)/200000)
  for(let x=0;x<W;x++){
   const s=18+brush+(rng()-.5)*19+bands[x*20+y*11]-shade*falloff[x]
   const i=(y*W+x)*4
   buf.data[i]=s;buf.data[i+1]=s+1;buf.data[i+2]=s+3;buf.data[i+3]=255
  }
 }
 c.putImageData(buf,0,0)
 return metal
}
export function face(num:number,back:boolean,code?:string,extruded=false,index=0,scale=1,sample=!code){
 const canvas=document.createElement('canvas');canvas.width=W*scale;canvas.height=H*scale
 const c=canvas.getContext('2d')!,rng=rand(9347)
 c.scale(scale,scale)
 const d=editions[index]
 c.beginPath();c.roundRect(0,0,W,H,75);c.clip();c.drawImage(surface(),0,0)
 if(index){
   const tint=c.createLinearGradient(0,0,W,H*.65)
   ;[d.ground,d.sheen,d.ground,d.ground,d.sheen,d.ground].forEach((color,i)=>tint.addColorStop(i/5,color))
   c.globalAlpha=.86;c.fillStyle=tint;c.fillRect(0,0,W,H);c.globalAlpha=1
   c.globalCompositeOperation='soft-light';c.drawImage(surface(),0,0);c.globalCompositeOperation='source-over'
 }
 const gold=index?tierMetal(c,index,0,0,W,H):foil(c,0,0,W,H)
 for(let i=0;i<4;i++){
  const inset=[4,12,28,36][i]
  c.beginPath();c.roundRect(inset,inset,W-inset*2,H-inset*2,75-inset)
  c.strokeStyle=i===1?'#101015':gold;c.lineWidth=[9,9,1.8,1][i];c.stroke()
 }
 c.save();c.beginPath();c.roundRect(40,40,W-80,H-80,35);c.clip()
 for(let i=0;i<80;i++){
   c.beginPath();c.moveTo(-120,840+i*5)
   c.bezierCurveTo(730,1150-i*11,1125,1190-i*2,1800,380+i*3)
   c.lineWidth=1.2;c.strokeStyle='rgba(211,181,132,'+(.12+i*.003)+')';c.stroke()
 }
 if(!back){
   for(let i=0;i<34;i++){
    c.beginPath();c.arc(CX,CY,470+i*13,0,tau);c.lineWidth=1.1;c.strokeStyle='rgba(218,193,142,.15)';c.stroke()
   }
   for(let i=0;i<300;i++){
    const x=650+rng()*1000,y=rng()*H
    if(i%24===0)mark(c,x,y,9)
    else{c.fillStyle='rgba(237,209,155,'+rng()*.65+')';c.fillRect(x,y,2,2)}
   }
   if(index){
     c.save();c.translate(CX,CY);filigree(c,index,extruded);c.restore()
   }else dial(c,extruded)
   mark(c,155,157,65)
   type(c,'ORIGIN',240,181,76,9,true,index)
   type(c,'REALM    /    '+['I','II','III','IV','V','VI'][index],110,342,42,7,true,index)
   type(c,levels[index],106,525,148,22,true,index)
   type(c,'Nº',110,770,65,3,true,index)
   if(num)stampNumber(c,num,index)
   if(sample)type(c,'样卡',670,782,40,5,true,index)
   type(c,'MEMBER EDITION',113,914,28,9)
   type(c,'LTD.   1000',1360,915,30,4)
 }else{
   mark(c,W/2,145,67);c.textAlign='center'
   type(c,'ORIGIN    /    '+levels[index]+'    /    '+serial(num),W/2,302,70,8,true,index)
   if(code){
    const bc=document.createElement('canvas')
    JsBarcode(bc,code,{format:'CODE128C',width:9,height:252,margin:100,marginTop:34,marginBottom:32,text:code.match(/.{4}/g)!.join(' '),fontSize:55,textMargin:16})
    c.drawImage(bc,(W-bc.width)/2,383)
   }else{
    c.fillStyle='#f6e4c3';c.font='500 64px "Songti SC",serif';c.letterSpacing='6px';c.fillText('谢谢你，在最初就选择同行。',840,537)
   }
   type(c,code?'MEMBER IDENTIFICATION':'THE FIRST THOUSAND',840,905,29,10)
 }
 c.restore()
 return canvas
}
function stampNumber(c:C,num:number,index:number){
 type(c,serial(num),224,793,181,6,true,index)
}
// A page of 40 cards needs at most six different engravings. Never cache backs.
const plates=new Map<number,HTMLCanvasElement>()
let plateFontsReady=false
export function thumbnail(num:number,index:number){
 const ready=document.fonts.status==='loaded'
 if(ready!==plateFontsReady){plates.clear();plateFontsReady=ready}
 let plate=plates.get(index)
 if(!plate){
   plate=face(0,false,undefined,false,index,.25,false)
   plates.set(index,plate)
 }
 const canvas=document.createElement('canvas')
 canvas.width=plate.width;canvas.height=plate.height
 const c=canvas.getContext('2d')!
 c.drawImage(plate,0,0)
 c.scale(.25,.25)
 stampNumber(c,num,index)
 return canvas
}
export function renderCard(card:Card,scale=1){
 const image=document.createElement('canvas');image.width=(W+140)*scale;image.height=(2*H+280)*scale
 const c=image.getContext('2d')!
 c.fillStyle='#0c0d10';c.fillRect(0,0,image.width,image.height)
 const index=indexFor(card.tier)
 for(const back of [false,true]){
  const side=face(card.number,back,card.code,false,index,scale)
  c.drawImage(side,70*scale,Math.round((back?H+138:70)*scale))
  side.width=0
 }
 c.textAlign='center';c.fillStyle='#dfcca7';c.font=34*scale+'px sans-serif';c.fillText('我的收益   /   识别条形码或输入码下数字',image.width/2,image.height-57*scale)
 return image
}
export function saveCard(card:Card,format:'png'|'jpg'='png'){
 const image=renderCard(card)
 const link=document.createElement('a')
 link.download='ORIGIN-'+levels[indexFor(card.tier)]+'-'+serial(card.number)+'.'+format
 link.href=format==='jpg'?image.toDataURL('image/jpeg',.92):image.toDataURL('image/png')
 image.width=0
 link.click()
}
