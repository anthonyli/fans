export const weekSeconds=7*86400
export const localInput=(time:number)=>new Date((time+28800)*1000).toISOString().slice(0,16)
export const drawTime=(time:number)=>localInput(time).replace('T',' ')+' 周'+'日一二三四五六'[new Date((time+28800)*1000).getUTCDay()]
export const prizeLabels={pending:'提现待审核',approved:'已通过，待转账',sent:'提现已完成',returned:'已退回余额',converted:'已兑换贡献分'}
export type PrizeAction={amount:number,state:keyof typeof prizeLabels,comment:string|null,created:string,sent_at:string|null}
export type Wallet={balance:number,version:number,actions:PrizeAction[],packets:{starts:number,week:number,drawn:number|null,amount:number,best:number}[]}
export type Round={starts:number,week:number,budget:number,joined:number}
export type Overview={current:(Round&{now:number})|null,history:{starts:number,week:number,winners:number,best:number|null}[]}
export type DrawPanel={
 credited:number,reserved:number,paid:number,available:number,now:number,
 rounds:(Round&{drawn:number|null,eligible:number|null,paid:number,winners:number,best:number|null,prizes:{code:string,amount:number,best:number}[]})[],
 actions:(PrizeAction&{code:string})[]
}
