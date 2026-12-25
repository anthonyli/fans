import type {DrawPanel} from '../shared/draw'
import type {Audience} from '../shared/groups'
export {levels} from '../shared/editions'
export const kinds={public:'网上粉丝',contributor:'特别贡献者',colleague:'认证同事',legacy:'历史记录'}
export const states={pending:'待核验',legacy:'旧卡待核验',left:'已取关',review:'待复核',active:'已关注'}
export type Identity={label:string,kind:keyof typeof kinds,title:string,initial:number}
export type Invitation=Identity&{token:string}
export type Member=Identity&{issued:number,invited:number,audience:Audience,code:string,number:number,platform:string,fan:string,contact:string,channel:string,identity_key:string|null,status:keyof typeof states,tier:string,score:number,weight:number,weightBasis:string}
export type Review={code:string,request_id:string}
export type Proof=Review&{has_images:number,description:string,created:string,state:'pending'|'approved'|'returned',comment:string,score:number}
export type Waiver=Review&{tier:number,reason:string}
export type Year={year:number,seat_limit:number|null,reserve:number|null,pool:number,invite_pool:number|null}
export type Withdrawal=Review&({kind:'prize'}|{kind?:'annual',year:number})&{amount:number,state:'pending'|'approved',created:string}
export type Data={draw:DrawPanel,withdrawals:Withdrawal[],coffeeEnabled?:boolean,capacity:{seats:number,issued:number,ordinary:number},members:Member[],invitations:Invitation[],proofs:Proof[],waivers:Waiver[],years:Year[]}
export type Reload=()=>Promise<void>
export const num=(n:number)=>'#'+String(n).padStart(4,'0')
export const yuan=(n:number)=>'¥'+(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
export function leave(){
 document.body.replaceChildren()
 location.replace('/admin')
}
export async function call<T=unknown>(action:string,body:object={}):Promise<T>{
 const result=await fetch('/api/admin/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(result.status===403){leave();throw Error('请重新登录。')}
 const data=await result.json()
 if(!result.ok)throw Error(data.message||'请稍后重试。')
 return data
}
