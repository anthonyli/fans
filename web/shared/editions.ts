// Names and thresholds are taken from the exact same rules as the Worker.
declare const __LEVELS__:Array<{name:string,min:number,weight:number}>
export const ranks=__LEVELS__
export const levels=ranks.map(r=>r.name)
export const indexFor=(name?:string)=>Math.max(0,levels.indexOf(name||''))

export const editions=[
 {ground:'#111216',sheen:'#666367',edge:'#e7ad61',light:'#ffedc1',shade:'#935626',stone:'#111320',rays:8,inner:91,short:209,outer:308},
 {ground:'#061e1c',sheen:'#357869',edge:'#9ddcbc',light:'#eaffdf',shade:'#397671',stone:'#38b89a',rays:4,inner:114,short:289,outer:289},
 {ground:'#3a1a07',sheen:'#bf7122',edge:'#ffc15b',light:'#fff6bc',shade:'#bf520d',stone:'#ffaf1d',rays:24,inner:152,short:221,outer:307},
 {ground:'#280814',sheen:'#9f2d40',edge:'#ffb6a3',light:'#fff1ce',shade:'#aa3546',stone:'#ea2543',rays:10,inner:145,short:228,outer:307},
 {ground:'#061735',sheen:'#376691',edge:'#a6dfff',light:'#e8ffff',shade:'#4a76b8',stone:'#64beff',rays:6,inner:120,short:296,outer:296},
 {ground:'#140b24',sheen:'#603c82',edge:'#f8c883',light:'#fff8d7',shade:'#9358a9',stone:'#c680ff',rays:12,inner:95,short:194,outer:318}
]
export function facetPoint(i:number,index:number):[number,number]{
 const d=editions[index],a=Math.PI*i/d.rays
 const r=i%2?d.inner:i%4?d.short:d.outer
 return [Math.cos(a)*r,Math.sin(a)*r]
}
export function metal(c:CanvasRenderingContext2D,index:number,x:number,y:number,w:number,h:number){
 const d=editions[index],g=c.createLinearGradient(x,y,x+w,y+h)
 ;[d.light,d.shade,d.edge,'#fffced',d.edge,d.shade,d.light].forEach((color,i)=>g.addColorStop(i/6,color))
 return g
}
export function filigree(c:CanvasRenderingContext2D,index:number,extruded:boolean){
 const d=editions[index],r=d.rays
 const metalInk=metal(c,index,-310,-280,620,480)
 c.strokeStyle=metalInk
 const circle=(radius:number,w:number)=>{
   c.beginPath();c.arc(0,0,radius,0,2*Math.PI);c.lineWidth=w;c.stroke()
 }
 c.save()
 c.globalAlpha=.42
 for(let i=0;i<Math.max(4,r);i++){
   c.rotate(2*Math.PI/r)
   for(let j=0;j<13;j++){
     c.beginPath()
     if(index===1)c.roundRect(-260+j*5,-260+j*5,520-j*10,520-j*10,16)
     if(index===2){c.moveTo(140,-44+j*6);c.quadraticCurveTo(285,14+j*4,409,j*3)}
     if(index===3)c.ellipse(165,0,237-j*3,120-j*6,Math.PI/10,0,Math.PI*2)
     if(index===4){c.moveTo(0,0);c.lineTo(392-j*5,0);c.lineTo(255-j*5,80);c.lineTo(0,0)}
     if(index===5)c.ellipse(0,0,395-j*3,132+j*4,0,0,Math.PI*2)
     c.lineWidth=j%4===0?2.7:1.2;c.stroke()
   }
 }
 c.restore()
 for(const a of [181,201,320,335,365,370,410])circle(a,a===365?4:1.5)
 c.save()
 for(let i=0;i<144;i++){
   c.beginPath();c.moveTo(341,0);c.lineTo(i%12===0?385:i%3===0?360:351,0)
   c.lineWidth=i%12===0?4:1.6;c.stroke();c.rotate(Math.PI/72)
 }
 c.restore()
 if(extruded)return
 circle(246,12);circle(261,3)
 for(let i=0;i<r*2;i++){
   const a=facetPoint(i,index),b=facetPoint(i+1,index)
   c.beginPath();c.moveTo(...a);c.lineTo(...b);c.lineTo(0,0);c.closePath()
   const g=c.createLinearGradient(0,0,...(i%2?b:a))
   g.addColorStop(0,i%2?d.shade:d.light);g.addColorStop(.64,i%2?d.ground:d.edge);g.addColorStop(1,i%2?d.edge:d.light)
   c.fillStyle=g;c.fill();c.lineWidth=2;c.stroke()
 }
 circle(58,10);circle(43,5)
 const jewel=c.createRadialGradient(-13,-14,1,0,0,39)
 jewel.addColorStop(0,'white');jewel.addColorStop(.32,d.stone);jewel.addColorStop(1,d.ground)
 c.fillStyle=jewel;c.beginPath();c.arc(0,0,39,0,Math.PI*2);c.fill()
}
