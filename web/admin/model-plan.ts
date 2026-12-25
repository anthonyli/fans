import '../../shared/rewards.js'
type Entry={active:boolean,direct:boolean,units:number}
declare const demoRewards:{
 distribute:(pool:bigint,seats:number,entries:Entry[])=>{amounts:bigint[],reserve:bigint,publicShare:bigint,held:{seat:bigint}}
 promotionTenths:number
}

// Same realm, no waivers. Use the ledger's exact cent allocation.
export function modelPlan(pool:number,active:number,invited:number,promoted:number,limit:number){
 if(![pool,active,invited,promoted,limit].every(Number.isSafeInteger)||pool<1||pool>1e12||
   active<0||active>1000||invited<0||invited>limit||promoted<0||invited+promoted>active)throw RangeError('请检查人数与分红预算')
 const entries=Array.from({length:active},(_,i)=>({active:true,direct:i<invited,
  units:i<invited?100:i<invited+promoted?demoRewards.promotionTenths*10:0}))
 const {amounts,reserve,held,publicShare}=demoRewards.distribute(BigInt(pool),limit,entries)
 const group=(label:string,from:number,to:number)=>({label,count:to-from,amount:Number(amounts.slice(from,to).reduce((a,b)=>a+b,0n))})
 return {base:Math.floor(pool/5000),publicShare:Number(publicShare),held:Number(reserve),seatHeld:Number(held.seat),groups:[
  group('受邀成员',0,invited),group('晋升粉丝',invited,invited+promoted),group('基础粉丝',invited+promoted,active)
 ]}
}
