export type PayoutStatus={
 year:number,amount:number,state:'due'|'contacted'|'sent'|'confirmed',
 withdrawal:'pending'|'approved'|'returned'|null,withdrawal_comment:string|null
}
export function canWithdraw(p:PayoutStatus){
 return p.amount>0&&p.state==='due'&&(!p.withdrawal||p.withdrawal==='returned')
}
export function payoutLabel(p:PayoutStatus){
 if(!p.amount)return '无应付款'
 if(p.state==='sent'&&p.withdrawal==='approved')return '提现已完成'
 if(p.state!=='due')return {contacted:'已联系',sent:'已转账',confirmed:'已确认'}[p.state]
 return p.withdrawal?{pending:'提现待审核',approved:'已通过，待转账',returned:'提现已退回'}[p.withdrawal]:'可提现'
}
