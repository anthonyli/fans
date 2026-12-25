const actions=['建议被采纳','解决用户问题','作品被采用','完成关键项目'];
const weights=[2,5,10,40];
const presets=[
 {id:37,counts:[0,0,2,2],role:'首支视频剪辑师',size:20},
 {id:999,counts:[0,0,0,1],role:'产品共创者',size:9},
 {id:206,counts:[0,2,0,0],role:'社区答疑者',size:71},
 {id:86,counts:[1,0,0,0],role:'',size:100},
 {id:1,counts:[0,0,0,0],role:'',size:800}
];
const serial=n=>String(n).padStart(4,'0');
const fmt=n=>n.toLocaleString('zh-CN');
function money(n){
 const rest=n%100n;
 return '¥'+fmt(n/100n)+(rest?'.'+String(rest).padStart(2,'0'):'');
}
function sampleMembers(){
 const members=new Array(1000);
 const copy=g=>({invited:g.id===37||g.id===999,counts:g.counts.map(String),role:g.role,reason:'',extra:'0',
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
 members[85].invited=true;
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
const promotionTenths=7;
const shares={base:20,honor:30,seat:30,public:20};
const levels=[
 {name:'凝气',min:0,weight:1},
 {name:'筑基',min:1,weight:5},
 {name:'结丹',min:10,weight:10},
 {name:'元婴',min:40,weight:20},
 {name:'化神',min:100,weight:50},
 {name:'问鼎',min:200,weight:100}
];
function tierFor(initial,score){
 return Math.max(Number(initial),levels.findLastIndex(level=>level.min<=score));
}
function profile(member,w){
 const prior=Number(member.prior);
 const earned=w.reduce((sum,v,i)=>sum+v*Number(member.counts[i]),Number(member.extra));
 const tier=tierFor(member.initial,prior+earned);
 // A manual grant sets a floor for everyone. Only an invite grants full weight at that floor.
 const fromScore=tier>Number(member.initial);
 const promoted=fromScore||(!member.invited&&tier>0);
 const request=member.requests.findLast(item=>item.tier===tier);
 const approved=promoted&&request?.status==='approved';
 const left=member.follow==='left';
 const rate=left?0:promoted&&!approved?promotionTenths:10;
 const origin=left?'已取关 · 不参与分配':!tier?'凝气 · 基础权重'
   :!promoted?'受邀授予 · 全额':approved?'晋升已免折扣'
   :fromScore?'贡献晋升 · 七折':'手动升级 · 七折';
 // Integer tenths keep the largest-remainder allocation exact.
 // Origin is immutable. A promotion changes the pool, never the invitation record.
 const audience=member.invited||promoted?'invited':'public';
 return {audience,tier,promoted,approved,request,prior,earned,rate,origin,units:levels[tier].weight*rate};
}

// Both views use the same sample population, weight rules and rounding.
function settle(members,values,pool){
 const profiles=members.map(a=>profile(a,values));
 const points=profiles.map(p=>p.units);
 const total=points.reduce((a,b)=>a+b,0);
 return {profiles,points,total,amounts:allocate(pool,points,total)};
}

// Keep fixed-seat amounts independent of how many seats are occupied.
// Only the honor component has a variable denominator. All values are cents.
function distribute(pool,seats,entries){
 if(!Number.isInteger(seats)||seats<0||seats>1000||entries.length>1000||pool<0n)throw RangeError('请检查人数和预算');
 const budget=Object.fromEntries(Object.entries(shares).map(([key,pct])=>[key,pool*BigInt(pct)/100n]));
 const baseEach=budget.base/1000n;
 const seatEach=seats?budget.seat/BigInt(seats):0n;
 const honorPool=budget.honor;
 const scores=entries.map(e=>e.units);
 const total=scores.reduce((a,b)=>a+b,0);
 const honors=allocate(honorPool,scores,total);
 const counts={base:0,honor:0,seat:0};
 const paid={base:0n,honor:0n,seat:0n};
 const parts=entries.map(({active,direct,units},i)=>{
   const base=active?baseEach:0n,seat=active&&direct?seatEach:0n,honor=honors[i];
   if(active)counts.base++;
   if(active&&direct)counts.seat++;
   if(units)counts.honor++;
   paid.base+=base;paid.honor+=honor;paid.seat+=seat;
   return {base,honor,seat};
 });
 if(counts.seat>seats)throw RangeError('受邀人数超过上限');
 const held=Object.fromEntries(Object.keys(paid).map(key=>[key,budget[key]-paid[key]]));
 const reserve=pool-paid.base-paid.honor-paid.seat;
 return {parts,counts,paid,held,reserve,publicShare:budget.public,total,honorPool,scores,amounts:parts.map(({base,honor,seat})=>base+honor+seat)};
}
function settleGroups(members,values,pool,seats=30){
 const profiles=members.map(m=>profile(m,values));
 const result=distribute(pool,seats,profiles.map((p,i)=>({
   active:p.rate>0,direct:!!members[i].invited,units:p.audience==='invited'?p.units:0
 })));
 return {...result,profiles};
}

globalThis.demoRewards={shares,distribute,settle,settleGroups,sampleMembers,weights,levels,tierFor,money,fmt,promotionTenths};
