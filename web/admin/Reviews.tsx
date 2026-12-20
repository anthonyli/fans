import {useState} from 'react'
import {Images} from 'lucide-react'
import {Data,Proof,Member,Waiver,kinds,levels,call,states,num,Reload} from './model'
import {useAction,Empty} from './Shared'

type Props={member:Member,open:(code:string)=>void,reload:Reload}
function Item({entry,member,open,reload}:Props&{entry:Proof|Waiver}){
 const {busy,notice,run}=useAction()
 const [images,set]=useState<string[]>([]),[score,points]=useState(''),[comment,write]=useState('')
 const proof='description' in entry?entry:null
 const active=member.status==='active',request=entry.request_id
 function decide(state:'approved'|'returned'){
  run(async()=>{
   if(proof&&state==='approved'){
     if(!Number.isInteger(+score)||+score<1||+score>100000)throw Error('请填写 1 到 100000 的整数分值。')
     if(!confirm('确认给 '+num(member.number)+' 增加 '+score+' 分？'))return
   }
   if((!proof||state==='returned')&&!comment.trim())throw Error('请填写审核意见。')
   await call(proof?'review-proof':'waiver',{request,state,score:+score,comment})
   await reload()
  })
 }
 return <article>
  <div className="byline"><button className="subtle" onClick={()=>open(member.code)}>{num(member.number)}　{member.fan}</button>
   <span className={'state '+member.status}>{states[member.status]}</span>
   {proof&&<small>{proof.created} UTC</small>}</div>
  {member.label&&<div className="member-note">{kinds[member.kind]} · {member.label}</div>}
  <p>{'reason' in entry?levels[entry.tier]+' · '+entry.reason:entry.description}</p>
  {!!proof?.has_images&&<button className="secondary" disabled={busy} onClick={()=>images.length?set([]):run(async()=>set(await call('proof-images',{request})))}><Images/>{images.length?'收起图片':'查看证明图片'}</button>}
  {images.map((image,i)=><button key={i} className="proof-image" onClick={e=>e.currentTarget.classList.toggle('zoom')}><img src={image} alt={'贡献证明 '+(i+1)}/></button>)}
  {proof&&proof.state!=='pending'?<p>{proof.state==='approved'?'已通过 · +'+proof.score+' 分':'已退回'}　{proof.comment}</p>:<>
   {proof&&!active&&<p className="warning">先点击成员编号核实关注，再给分。</p>}
   <div className="review-form">
    {proof&&<input aria-label="贡献分" placeholder="贡献分" type="number" min="1" max="100000" disabled={!active} value={score} onChange={e=>points(e.target.value)}/>}
    <input aria-label="审核意见" placeholder={proof?'审核意见，退回时必填':'审核意见'} value={comment} maxLength={300} onChange={e=>write(e.target.value)}/>
    <button className="secondary" disabled={busy} onClick={()=>decide('returned')}>退回补充</button>
    <button className="primary" disabled={busy||!!proof&&!active} onClick={()=>decide('approved')}>{proof?'通过并加分':'批准免折扣'}</button>
   </div>
  </>}
  {notice}
 </article>
}
export function Reviews({data,waiver,open,reload}:{data:Data,waiver:boolean,open:Props['open'],reload:Reload}){
 const [past,change]=useState(false)
 const pending=data.proofs.filter(p=>p.state==='pending')
 const items=waiver?data.waivers:past?data.proofs.filter(p=>p.state!=='pending'):pending
 const members=new Map(data.members.map(m=>[m.code,m]))
 return <>
  <div className="title"><h1>{waiver?'免折扣申请':'贡献审核'}</h1>
   <p>{waiver?'批准后，成员在当前晋升等级按完整权重参与分配。已结算的账单保持不变。':'建议被采纳 2 分，解决问题 5 分，作品被采用 10 分，完成关键项目 40 分。同一成果只记一次。'}</p></div>
  {!waiver&&<div className="tabs"><button aria-pressed={!past} onClick={()=>change(false)}>待审核 <span>{pending.length}</span></button>
   <button aria-pressed={past} onClick={()=>change(true)}>审核记录 <span>{data.proofs.length-pending.length}</span></button></div>}
  <section className="ledger">
   {items.map(entry=><Item key={entry.request_id} entry={entry} member={members.get(entry.code)!} open={open} reload={reload}/>)}
   {!items.length&&<Empty title={waiver?'暂无待审核的免折扣申请':past?'暂无审核记录':'暂无待审核的贡献证明'} hint={waiver?'晋升成员在个人账单中提交申请后，会显示在这里。':past?'已通过和退回的证明会保留在这里。':'成员提交贡献说明后，会显示在这里。'}/>}
  </section>
 </>
}
