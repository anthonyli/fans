const actions=['建议被采纳','解决用户问题','作品被采用','完成关键项目'];
const weights=[2,5,10,40];
const presets=[
 {id:37,counts:[0,0,2,2],role:'首支视频剪辑师',size:20},
 {id:999,counts:[0,0,0,1],role:'产品共创者',size:100},
 {id:206,counts:[0,2,0,0],role:'社区答疑者',size:300},
 {id:86,counts:[1,0,0,0],role:'',size:500},
 {id:1,counts:[0,0,0,0],role:'',size:80}
];
const serial=n=>String(n).padStart(4,'0');
const fmt=n=>n.toLocaleString('zh-CN');
function money(n){
 const rest=n%100n;
 return '¥'+fmt(n/100n)+(rest?'.'+String(rest).padStart(2,'0'):'');
}
function sampleMembers(){
 const members=new Array(1000);
 const copy=g=>({counts:g.counts.map(String),role:g.role,reason:'',extra:'0',
   prior:'0',initial:'0',follow:'active',requests:[],draft:'',comment:''});
 const rest=[];
 for(const g of presets){
   members[g.id-1]=copy(g);
   for(let n=1;n<g.size;n++)rest.push(copy(g));
 }
 // Distribute example contributions independently of the membership number.
 for(let k=0;k<1000;k++){
   const pos=k*137%1000;
   if(!members[pos])members[pos]=rest.pop();
 }
 members[36].prior='20';
 members[36].initial='2';
 members[998].initial='3';
 members[205].prior='5';
 members[85].initial='1';
 return members;
}
// Pay whole cents, then allocate leftover cents by largest remainder.
function allocate(pool,points,total){
 if(!total)return points.map(()=>0n);
 const sum=BigInt(total);
 const amounts=points.map(score=>pool*BigInt(score)/sum);
 const remainder=pool-amounts.reduce((a,b)=>a+b,0n);
 const order=points.map((score,i)=>({i,r:pool*BigInt(score)%sum}));
 order.sort((a,b)=>Number(b.r-a.r));
 for(let j=0;j<Number(remainder);j++)amounts[order[j].i]++;
 return amounts;
}
const levels=[
 {name:'初代成员',min:0,weight:0},
 {name:'青铜',min:1,weight:5},
 {name:'白银',min:10,weight:10},
 {name:'黄金',min:40,weight:20},
 {name:'钻石',min:100,weight:50},
 {name:'创世',min:200,weight:100}
];
function profile(member,w){
 const prior=Number(member.prior);
 const earned=w.reduce((sum,v,i)=>sum+v*Number(member.counts[i]),Number(member.extra));
 const tier=Math.max(Number(member.initial),levels.findLastIndex(level=>level.min<=prior+earned));
 const promoted=tier>Number(member.initial);
 const request=member.requests.findLast(item=>item.tier===tier);
 const approved=promoted&&request?.status==='approved';
 const left=member.follow==='left';
 const rate=left?0:promoted&&!approved?7:10;
 const origin=left?'已取关 · 不参与分配':!tier?'未评级':!promoted?'初始授予':approved?'晋升已免折扣':'贡献晋升 · 七折';
 // Integer tenths keep the largest-remainder allocation exact.
 return {tier,promoted,approved,request,prior,earned,rate,origin,units:levels[tier].weight*rate};
}

// Both views use the same sample population, weight rules and rounding.
function settle(members,values,pool){
 const profiles=members.map(a=>profile(a,values));
 const points=profiles.map(p=>p.units);
 const total=points.reduce((a,b)=>a+b,0);
 return {profiles,points,total,amounts:allocate(pool,points,total)};
}

// Share the allocation rules with the Worker.
if(typeof document==='undefined'){
 globalThis.demoRewards={settle,sampleMembers,weights,levels,money,fmt};
}
