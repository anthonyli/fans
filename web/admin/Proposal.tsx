import {shares} from '../shared/groups'
import {useState} from 'react'
import {modelPlan} from "./model-plan"
import {yuan} from './model'

export function Proposal({limit}:{limit:number}){
 const [budget,setBudget]=useState('300000')
 const [active,setActive]=useState(1000)
 const [invited,setInvited]=useState(Math.min(10,limit))
 const [promoted,setPromoted]=useState(300)
 const direct=Math.min(active,invited)
 const upgraded=Math.min(active-direct,promoted)
 const cents=Math.round(Number(budget)*100)
 const plan=cents>0&&cents<=1e12?modelPlan(cents,active,direct,upgraded,limit):null
 const slider=(label:string,n:number,max:number,update:(n:number)=>void)=><label>
  <span>{label}<b>{n.toLocaleString()} 人</b></span>
  <input aria-label={label} type="range" min="0" max={max} step="1" disabled={!max} value={n} onChange={e=>update(+e.target.value)}/>
 </label>
 return <>
  <div className="title"><h1>分红方案试算</h1><p>试着拖动晋升人数，看看三类成员各能分多少。这里只用模拟人数，不会生成或修改账单。</p></div>
  <section className="trial ledger">
   <div className="trial-controls">
    <label>年度分红总额（元）<input type="number" required min=".01" max="10000000000" step=".01" value={budget} onChange={e=>setBudget(e.target.value)}/></label>
    {slider('已核验且关注的人数',active,1000,setActive)}
    {slider('其中受邀人数',direct,Math.min(active,limit),setInvited)}
    {slider('其中晋升人数',upgraded,active-direct,setPromoted)}
    <small>受邀上限 {limit} 人，可在「成员与邀请」调整。假设受邀成员和晋升粉丝同境界，权重分别为 10 和 7，未申请免折扣。</small>
   </div>
   {plan?<div className="trial-result" aria-live="polite">
    <p>每人每年的基础份额</p>
    <strong>{yuan(plan.base)}</strong>
    <p>按 1,000 席计算。年度预算不变，其他人晋升或取关都不会让这一份涨价。</p>
    <table><thead><tr><th>成员</th><th>人数</th><th>人均约</th><th>合计</th></tr></thead>
     <tbody>{plan.groups.map(g=><tr key={g.label}><th>{g.label}</th><td>{g.count}</td><td>{g.count?yuan(g.amount/g.count):'—'}</td><td>{yuan(g.amount)}</td></tr>)}</tbody>
    </table>
    <p className="reserve-line">预计进入公共奖池 <b>{yuan(plan.held)}</b></p><small>其中固定入池 {yuan(plan.publicShare)}，受邀专享结余 {yuan(plan.seatHeld)}，其他结余及尾差 {yuan(plan.held-plan.seatHeld-plan.publicShare)}。</small>
    <small>人均包含所有适用的分红，四舍五入到分。实际荣誉分红会随境界和组内权重变化。</small>
   </div>:<p className="alert">请填写 0.01 至 100 亿之间的分红总额。</p>}
  </section>
  <div className="trial-key">
   <div><h3>{shares.base}%　基础</h3><p>每席一份。受邀和晋升后仍然保留，空席和取关的份额转入公共奖池。</p></div>
   <div><h3>{shares.honor}%　荣誉</h3><p>网上粉丝手动升级或贡献晋升按七折。受邀成员在授予境界享全额，贡献晋升按七折。</p></div>
   <div><h3>{shares.seat}%　专享</h3><p>按受邀上限 {limit} 席核算。只有符合资格的受邀人领取，其余留在公共奖池。</p></div>
   <div><h3>{shares.public}%　公共奖池</h3><p>另加所有结余，分 8 周发放拼手气红包，每周抽 10 人。</p></div>
  </div>
 </>
}
