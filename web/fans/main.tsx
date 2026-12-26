import {CardAccess} from './CardAccess'
import {WeeklyDraw,WeeklyDrawPage,PrizeWallet} from './WeeklyDraw'
import type {Wallet} from '../shared/draw'
import {type PayoutStatus,canWithdraw,payoutLabel} from '../shared/payout'
import {amount} from '../shared/Revenue'
import {PublicLedger} from './PublicLedger'
import {type Audience,groupNames,shares} from '../shared/groups'
import {useState,useEffect,useRef,FormEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {Gift,Coffee,ArrowRight,ArrowLeft,ChevronLeft,ChevronRight,Download,ScanLine,Camera,Image as Picture,FileText,Shuffle,LockKeyhole,Search,EyeOff,Check,ChevronDown,X,ShieldCheck} from 'lucide-react'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/latin-600.css'
import {Atmosphere,Showcase} from './Showcase'
import {Card,saveCard,serial} from '../shared/engraving'
import {ensureBarcode} from '../shared/barcode'
import {scanImage} from './scanner'
import {Proofs} from './Proofs'
import {Footer} from './Footer'
import {Gallery} from './Gallery'
import {CardWall,warmWall} from './CardWall'
import {indexFor} from '../shared/editions'
import './style.css'
import '../shared/revenue.css'
import {RewardRules} from './RewardRules'

function invitation(value:string){
 let code=value.trim()
 if(/^https?:\/\//i.test(code)){
   try{code=new URL(code).searchParams.get('invite')||''}catch{return ''}
 }
 const raw=code.replace(/[\s-]/g,'')
 if(/^[A-Z2-9]{16}$/i.test(raw))return raw.toUpperCase().match(/.{4}/g)!.join('-')
 if(/^[a-f0-9]{32}$/i.test(raw))return raw.toLowerCase().replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5')
 return ''
}
const incoming=new URL(location.href).searchParams.get('invite')||''

const receiptKey='fans:application'
function lastReceipt(){
 try{
   const value=localStorage.getItem(receiptKey)||''
   if(/^\d{20}$/.test(value))return value
 }catch{}
}
const recentKey='fans:demo-cards:v2'
function recent():Card|undefined{
 try{
   const [first]=JSON.parse(localStorage.getItem(recentKey)||'[]')
   if(first&&Number.isInteger(first.number)&&/^\d{16}$/.test(first.code))return first
 }catch{}
}
type Account=Card&{title:string,tier:string,status:string,contribution:number}
type Payout=PayoutStatus&{base_amount:number|null,honor_amount:number|null,seat_amount:number|null}
type Bill={wallet:Wallet,tier:string,contribution:number,audience?:Audience|null,year?:number,amount:string,portion:string,basis:string,budget:string,history:Payout[],canApply:boolean,waiver?:{state:string,comment:string}}
async function api<T>(path:string,data?:object):Promise<T>{
 const result=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{signal:AbortSignal.timeout?.(10000)})
 const body=await result.json()
 if(!result.ok)throw Error(body.message||'操作未完成，请重试。')
 return body
}
function errorText(e:unknown){return e instanceof Error?e.message:'网络异常，请重试。'}
function Mark(){return <svg viewBox="0 0 52 52" aria-hidden="true" className="mark">
 <circle cx="26" cy="26" r="19" fill="none" stroke="currentColor" strokeWidth=".85"/>
 {Array.from({length:8},(_,i)=><g key={i} transform={'rotate('+45*i+' 26 26)'}><path d={i%2?'M26 10L30 22L26 26Z':'M26 0L30 22L26 26Z'}/><path d={i%2?'M26 10L22 22L26 26Z':'M26 0L22 22L26 26Z'} opacity=".48"/></g>)}
 </svg>}
function Notice({text}:{text:string}){return text?<p role="alert" className="error">{text}</p>:null}
const intro=<><h2>同行计划</h2>
 <p>感谢最早关注我的 1,000 位朋友。在首页点「领取身份卡」就能选号，网上粉丝统一从凝气开始。收到专属邀请的朋友请先使用邀请链接或邀请码。</p>
 <h3>一人一号</h3><p>从 0001 到 1000 里任选一个空号。提交后暂留编号。用编号和查询密码可查进度，申请码请留作备用。核验通过后到「我的收益」领取身份卡，未通过则释放编号。卡册只展示编号和境界。号码大小不会影响荣誉和回馈。</p>
 <h3>如何记录贡献</h3><p>打开「贡献证明」，识别你的身份卡，写下你做了什么，可附作品链接。创作者审核通过后计分。</p><h3>长期贡献与年度回馈</h3><p>保持关注并通过核验就能参与。基础分红占 {shares.base}%，荣誉分红占 {shares.honor}%，受邀专享占 {shares.seat}%。另有 {shares.public}% 和所有结余进入公共奖池，活动期间每周抽取拼手气红包。网上粉丝从筑基起参与荣誉分红，手动升级和贡献晋升都按同级七折计算荣誉权重，特殊贡献可申请免折扣。每年以实际结算为准，不承诺固定收益。取关即放弃收益。</p>
 <h3>可以分享的身份卡</h3><p>条形码可查荣誉和贡献，在「我的收益」输入查询密码后可查看账单、申请提现。审核通过后我会单独联系你核对并转账，不会索要支付密码或验证码。</p></>

function Pick({num,onSelect,next,tier,claim}:{num:number,onSelect:(n:number)=>void,next:()=>void,tier:string,claim:()=>void}){
 const [taken,setTaken]=useState<Set<number>|null>(null),[page,setPage]=useState(Math.floor((num-1)/20))
 const [q,setQ]=useState(''),[error,setError]=useState('')
 useEffect(()=>{api<number[]>('numbers').then(t=>setTaken(new Set(t))).catch(()=>setError('暂时无法获取号码，请刷新重试。'))},[])
 function select(n:number){
   if(!Number.isInteger(n)||n<1||n>1000)return setError('请选择 0001 至 1000 之间的号码。')
   setPage(Math.floor((n-1)/20))
   if(taken?.has(n))return setError(serial(n)+' 已被选走，请换一个。')
   onSelect(n);setError('');setQ('')
 }
 const valid=taken&&!taken.has(num)
 const random=()=>{const free=Array.from({length:1000},(_,i)=>i+1).filter(n=>!taken?.has(n));if(free.length)select(free[Math.floor(Math.random()*free.length)])}
 return <>
  <h2>挑选你的编号</h2>
  <p>{tier?'专属邀请 · 授予境界为'+tier+'。':'从凝气境开始。'}选好编号后，填写资料完成登记。</p>
  <form className="inline" onSubmit={e=>{e.preventDefault();select(Number(q))}}>
    <label className="find"><input aria-label="查找编号" id="search" placeholder="输入幸运数字" inputMode="numeric" maxLength={4} value={q} onChange={e=>{setQ(e.target.value.replace(/\D/g,''));setError('')}}/><button aria-label="查找"><Search/></button></label>
    <button className="outline" type="button" onClick={random}><Shuffle/>随机</button>
  </form>
  <div className="numbers">{Array.from({length:20},(_,i)=>page*20+i+1).map(n=>
    <button key={n} className={valid&&n===num?'chosen':''} disabled={!taken||taken.has(n)} aria-pressed={n===num} onClick={()=>select(n)}>{serial(n)}</button>)}</div>
  <div className="pagination"><button aria-label="上一组" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft/></button>
  <label><select aria-label="选择号码区间" value={page} onChange={e=>setPage(+e.target.value)}>{Array.from({length:50},(_,i)=><option key={i} value={i}>{serial(i*20+1)} — {serial(i*20+20)}</option>)}</select><ChevronDown/></label>
  <button aria-label="下一组" disabled={page===49} onClick={()=>setPage(page+1)}><ChevronRight/></button></div>
  <Notice text={error}/>
  <button id="choose" className="primary wide" disabled={!valid||!!error} onClick={next}>{taken?.size===1000?'编号已领完':valid?'选用 '+serial(num):'请选择空号'}<ArrowRight/></button>
  {!tier&&<button className="text" onClick={claim}>输入专属邀请码<ArrowRight/></button>}
 </>
}
function Register({number,finish,invite,tier}:{number:number,invite:string,tier:string,finish:(receipt:string)=>void}){
 const [platform,setPlatform]=useState(''),[channel,setChannel]=useState('wechat'),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return
  const form=new FormData(e.currentTarget)
  const get=(key:string)=>String(form.get(key)||'').trim()
  const pin=get('pin'),fan=get('fan')
  if(platform==='B站'&&!/^[1-9]\d*$/.test(fan))return setError('请输入 B 站主页的数字 UID。')
  if(!/^\d{6}$/.test(pin)||get('again')!==pin)return setError('请两次输入相同的 6 位数字。')
  setBusy(true);setError('')
  try{
    const {receipt}=await api<{receipt:string}>('cards',{number,invite,platform:platform==='其他'?get('other'):platform,fan,channel,contact:get('contact'),pin,agreed:form.has('agree')})
    try{localStorage.setItem(receiptKey,receipt)}catch{}
    finish(receipt)
  }catch(e){setError(errorText(e));setBusy(false)}
 }
 return <form onSubmit={submit} autoComplete="off" className="register">
  <h2>登记身份 · {serial(number)}</h2>
  <p>{tier?'专属邀请 · '+tier:'起始境界 · 凝气'}。每人限领一张，平台账号和联系方式均不可重复。审核通过后才能领卡，编号和境界将公开展示。</p>
  <label>关注平台与账号 ID</label>
  <div className="fields">
   <select required id="platform" aria-label="关注平台" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">选平台</option>{['抖音','小红书','B站','视频号','微博','快手','知乎','其他'].map(p=><option key={p}>{p}</option>)}</select>
   <input name="fan" id="fan" aria-label="粉丝账号" key={platform} required maxLength={128} placeholder={platform==='B站'?'数字 UID':'你的账号 ID'}/>
  </div>
  {platform==='其他'&&<input name="other" required aria-label="其他平台名称" placeholder="平台名称" maxLength={40}/>}
  <label htmlFor="account">单独联系你的方式</label>
  <div className="fields">
   <select aria-label="联系方式" value={channel} onChange={e=>{setChannel(e.target.value);setError('')}}><option value="wechat">微信</option><option value="email">邮箱</option><option value="qq">QQ 号</option></select>
   <input key={channel} name="contact" id="account" type={channel==='email'?'email':'text'} required placeholder={channel==='wechat'?'微信号或手机号':channel==='qq'?'5–12 位数字':'你的邮箱地址'} aria-describedby={channel==='wechat'?'wechatHint':undefined} maxLength={254}/>
  </div>
  {channel==='wechat'&&<small id="wechatHint">手机号需能搜到你的微信。中国大陆以外的号码请加区号，如 +852。</small>}
  <label htmlFor="newPin">设置独立的六位查询密码</label>
  <div className="fields equal">{['pin','again'].map((name,i)=><input key={name} name={name} id={i?'againPin':'newPin'} placeholder={i?'确认密码':'6 位数字'} aria-label={i?'确认密码':'查询密码'} type="password" inputMode="numeric" required maxLength={6} autoComplete="new-password"/>)}</div>
  <small>条码可分享，金额用密码查询。请勿使用支付密码。</small>
  <label className="check"><input type="checkbox" name="agree" id="agree" required/>我已了解，取关即放弃收益，结算时不参与分配。</label>
  <Notice text={error}/><button className="primary wide" disabled={busy}>{busy?'正在提交…':'提交申请'}<ArrowRight/></button>
 </form>
}

function AccountView({profile,openProofs,update,initial}:{profile:Account,openProofs:()=>void,update:(a:Account)=>void,initial?:Bill}){
 const [joined,markJoined]=useState<number>()
 const [withdrawYear,chooseYear]=useState<number>(),[bill,setBill]=useState<Bill|undefined>(initial),[error,setError]=useState(''),[waiting,setWaiting]=useState(false)
 const version=useRef(0),joinBox=useRef<HTMLDivElement>(null),unlockForm=useRef<HTMLFormElement>(null)
 function lock(){version.current++;joinBox.current?.querySelector('form')?.reset();unlockForm.current?.reset();markJoined(undefined);chooseYear(undefined);setBill(undefined);setError('');setWaiting(false)}
 useEffect(()=>{
  const hide=()=>{if(document.hidden)lock()}
  window.addEventListener('pagehide',lock);document.addEventListener('visibilitychange',hide)
  return ()=>{window.removeEventListener('pagehide',lock);document.removeEventListener('visibilitychange',hide);version.current++}
 },[])
 useEffect(()=>{if(bill){const t=setTimeout(lock,60000);return ()=>clearTimeout(t)}},[bill])
 async function unlock(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(waiting)return
  const data=new FormData(e.currentTarget),reason=data.get('reason'),rev=version.current
  const year=data.get('year'),credentials={code:profile.code,pin:data.get('pin')}
  const input=e.currentTarget.elements.namedItem('pin') as HTMLInputElement
  input.value=''
  setWaiting(true);setError('')
  try{
    if(data.has('starts')){
      const {starts}=await api<{starts:number}>('draw-join',{...credentials,starts:Number(data.get('starts')),confirmExisting:true})
      if(version.current===rev)markJoined(starts)
      return
    }
    const prize=data.get('prize')
    const result=prize?await api<Bill>('prize-'+prize,{...credentials,version:Number(data.get('version')),
        amount:prize==='convert'?Number(data.get('points'))*100:Number(data.get('balance'))})
      :year?await api<Bill>('withdraw',{...credentials,year:Number(year)})
      :reason?await api<Bill>('apply',{...credentials,reason}):await api<Bill>('statement',credentials)
    if(version.current===rev){
      setBill(result);chooseYear(undefined)
      update({...profile,tier:result.tier,contribution:result.contribution})
    }
  }catch(e){if(version.current===rev)setError(errorText(e))}
  finally{if(version.current===rev)setWaiting(false)}
 }
 const password=(id:string)=><input type="password" name="pin" id={id} placeholder="6 位查询密码" aria-label="查询密码" required pattern="[0-9]{6}" inputMode="numeric" maxLength={6} autoComplete="off"/>
 const access={submit:unlock,waiting,password,active:profile.status==='active'}
 return <>
  <h2>身份卡 · {serial(profile.number)}</h2>
  <div className="facts"><div>当前境界<b>{profile.tier}</b></div><div>累计贡献<b>{profile.contribution} 分</b></div>{profile.title&&<div>特别称号<b>{profile.title}</b></div>}</div>
  <div ref={joinBox}><WeeklyDraw api={api} access={access} wallet={bill?.wallet} joined={joined}/></div>
  <Notice text={error}/>
  {!bill?<form ref={unlockForm} onSubmit={unlock} className="unlock">
   <div className="inline">{password('pin')}<button className="primary" id="reveal" disabled={waiting}><LockKeyhole/>查看金额</button></div>
   <small>连续输错 5 次，暂停查询 15 分钟。</small>
  </form>:<section className="bill">
   <div className="between"><span>我的收益</span><button type="button" id="lock" onClick={lock}><EyeOff/>隐藏金额</button></div>
   <PrizeWallet key={bill.wallet.version} wallet={bill.wallet} access={access}/>
   <small>{bill.year?bill.year+' 年度回馈':'年度回馈'}</small>
   <strong id="estimate">{bill.amount}</strong>
   <div aria-live="polite">{bill.history.filter((line,i)=>i===0||line.state==='due'&&line.amount>0).map(line=>
    <div key={line.year} className="withdrawal">
     <div className="between"><span>{line.year===bill.year?'':line.year+' 年 · '+amount(line.amount)+' · '}{payoutLabel(line)}</span>
      {canWithdraw(line)&&withdrawYear!==line.year&&<button className="primary" disabled={waiting} onClick={()=>{chooseYear(line.year);setError('')}}>
       {line.withdrawal==='returned'?'重新申请':'申请提现'}</button>}
     </div>
     {line.withdrawal_comment&&<small>退回原因　{line.withdrawal_comment}</small>}
     {line.withdrawal==='approved'&&line.state==='due'&&<small>我会通过登记的联系方式与你核对，再手动转账。</small>}
     {withdrawYear===line.year&&canWithdraw(line)&&<form onSubmit={unlock}>
      <input type="hidden" name="year" value={line.year}/>
      <p>申请提取 {line.year} 年全部回馈 {amount(line.amount)}。审核通过后，我会联系你核对并转账。</p>
      <div className="inline">{password('withdraw-pin')}<button disabled={waiting} className="primary">确认提现</button></div>
      <button type="button" className="text" disabled={waiting} onClick={()=>{chooseYear(undefined);setError('')}}>取消</button>
     </form>}
    </div>)}</div>
   {bill.year&&<details><summary>分配与转账记录</summary>
     {bill.history[0]?.base_amount!=null?<p>{bill.basis}{bill.audience==='invited'&&' · 荣誉权重 '+bill.portion}</p>:<p>{bill.basis} · 个人权重 / {bill.audience?'组内':'全员'}权重　{bill.portion}<br/>{bill.audience?groupNames[bill.audience]+'预算':'年度回馈池'}　{bill.budget}</p>}
    {bill.history.map(line=><div key={line.year}><div className="between">{line.year} 年 · {payoutLabel(line)}<b>{amount(line.amount)}</b></div>
     {line.base_amount!=null&&<small>基础 ¥{(line.base_amount/100).toFixed(2)} · 荣誉 ¥{(line.honor_amount!/100).toFixed(2)} · 专享 ¥{(line.seat_amount!/100).toFixed(2)}</small>}</div>)}
   </details>}
   {bill.waiver&&<p>免折扣申请 · {({approved:'已通过',returned:'已退回',pending:'待审核'} as Record<string,string>)[bill.waiver.state]} {bill.waiver.comment}</p>}
   {bill.canApply&&<details><summary>申请本等级免折扣</summary><form id="apply" onSubmit={unlock}>
    <input name="reason" id="reason" required maxLength={400} placeholder="特殊贡献与凭证" aria-label="特殊贡献与凭证"/>
    <div className="inline">{password('confirm')}<button className="outline" disabled={waiting}>提交申请</button></div></form></details>}
  </section>}
  <button className="outline wide proof-action" onClick={openProofs}><FileText/>{profile.status==='left'?'查看贡献证明':'提交贡献证明'}</button>
  <button className="text" onClick={()=>saveCard(profile)}><Download/>保存身份卡</button>
 </>
}
type Application={receipt:string,number?:number,status:'pending'|'rejected'}
function rememberCard({number,code}:Account){
 try{localStorage.setItem(recentKey,JSON.stringify([{number,code}]))}catch{}
}
async function checkApplication(receipt:string,show:(p:Account)=>void,update:(a:Application)=>void,current=()=>true){
 const result=await api<Account|Pick<Application,'status'>>('application',{receipt})
 if(!current())return
 if(!('code' in result))return update({receipt,status:result.status})
 await ensureBarcode()
 if(!current())return
 rememberCard(result)
 try{
   if(lastReceipt()===receipt)localStorage.removeItem(receiptKey)
 }catch{}
 show(result)
}

function ApplicationView({application,show,retry}:{application:Application,show:(p:Account)=>void,retry:()=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 const [copied,setCopied]=useState(false),[rejected,setRejected]=useState(application.status==='rejected')
 const {receipt}=application
 if(rejected)return <>
  <h2>申请未通过</h2>
  <p>原编号已释放。请核对平台账号和联系方式后重新申请。若使用专属邀请，请联系创作者获取新邀请码。</p>
  <button className="primary wide" onClick={retry}>重新选号<ArrowRight/></button>
 </>
 return <>
  <h2>申请已提交</h2>
  {application.number&&<p>记住编号 <b>#{serial(application.number)}</b>。在「我的收益」输入编号和 6 位查询密码，就能查进度和领卡。</p>}
  <p>请把申请码复制留作备用，勿转发。若申请未通过，编号会释放，仍可凭申请码查结果。</p>
  <label htmlFor="receipt">备用申请码</label>
  <div className="inline receipt"><input id="receipt" readOnly value={receipt} onClick={e=>e.currentTarget.select()}/>
   <button className="outline" onClick={async()=>{
    try{await navigator.clipboard.writeText(receipt);setCopied(true)}
    catch{setMessage('请点击申请码，手动复制。')}
   }}>{copied?'已复制':'复制'}</button>
  </div>
  <button className="primary wide" disabled={busy} onClick={async()=>{
    setBusy(true);setMessage('');setError('')
    try{await checkApplication(receipt,show,a=>{
      if(a.status==='rejected')setRejected(true)
      else setMessage('仍在等待创作者审核，请稍后再查。')
    })}catch(e){setError(errorText(e))}finally{setBusy(false)}
  }}>{busy?'正在查询…':'查询进度并领卡'}<ArrowRight/></button>
  <small role="status">{message}</small><Notice text={error}/>
 </>
}

function Lookup({show,upload,update}:{show:(p:Account,bill?:Bill)=>void,upload:boolean,update:(a:Application)=>void}){
 const [pending,setPending]=useState(''),[other,toggle]=useState(false)
 const version=useRef(0)
 useEffect(()=>()=>{version.current++},[])
 const [q,setQ]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const stored=recent(),receipt=lastReceipt()
 async function find(source:File|string){
  if(busy)return
  const id=++version.current,current=()=>version.current===id
  setBusy(true);setError('')
  try{
   const code=typeof source==='string'?source.replace(/[ -]/g,''):await scanImage(source)
   if(!current())return
   if(!upload&&/^\d{20}$/.test(code))return await checkApplication(code,show,update,current)
   if(!/^\d{16}$/.test(code))throw Error(upload?'请输入条码下方的 16 位数字。':'请输入 20 位申请码或 16 位查询码。')
   const [profile]=await Promise.all([api<Account>('public',{code}),ensureBarcode()])
   if(current())show({...profile,code})
  }catch(e){if(current())setError(errorText(e))}finally{if(current())setBusy(false)}
 }
 return <>
  <h2>{upload?'提交贡献证明':'我的身份卡'}</h2>
  {!other?<>
  <p>{upload?'输入编号和查询密码，再填写贡献说明。':'输入编号和查询密码就能查进度。审核通过后，可直接查看收益、保存身份卡。'}</p>
  <CardAccess action={upload?'验证身份卡':'查询申请与收益'} initial={stored?.number} submit={async(credentials,current)=>{
   setPending('')
   const result=upload?await api<Account|{status:'pending'}>('by-number',credentials)
     :await api<(Bill&{card:Account})|{status:'pending'}>('statement',credentials)
   if(!current())return
   if(!('card' in result)&&!('code' in result)){
     setPending('编号 #'+('number' in credentials?credentials.number.padStart(4,'0'):'')+' 的申请正在审核中。通过后用相同编号和密码领卡。')
     return
   }
   await ensureBarcode()
   if(!current())return
   if('card' in result){rememberCard(result.card);show(result.card,result)}
   else show(result)
  }}/>
  {pending&&<p role="status">{pending}</p>}
  <small>连续输错 5 次，暂停查询 15 分钟。</small>
  </>:<>
  <p>{upload?'输入 16 位查询码或识别条码。':'申请码可查审核结果、领卡。已领卡可用查询码或扫码，查看金额还需查询密码。'}</p>
  {!upload&&receipt&&<button className="recent" disabled={busy} onClick={()=>find(receipt)}>最近申请 · 查询进度并领卡<ArrowRight/></button>}
  {stored&&<button id="recent" onClick={()=>find(stored.code)} className="recent" disabled={busy}>最近领取 · {serial(stored.number)}<ArrowRight/></button>}
  <form className="inline" onSubmit={e=>{e.preventDefault();find(q)}}><input id="queryCode" placeholder={upload?'16 位查询码':'20 位申请码或 16 位查询码'} aria-label={upload?'查询码':'申请码或查询码'} inputMode="numeric" value={q} onChange={e=>setQ(e.target.value)}/><button className="primary" disabled={busy}>{busy?'查询中':'查询'}<ArrowRight/></button></form>
  <div className="inline">{[true,false].map(cam=><label key={String(cam)} className="outline file">{cam?<Camera/>:<Picture/>}{cam?'拍摄条码':'从相册识别'}<input id={cam?'camera':'file'} type="file" disabled={busy} accept="image/*" capture={cam?'environment':undefined} onChange={e=>{const f=e.target.files?.[0];if(f)find(f);e.target.value=''}}/></label>)}</div>
  <Notice text={error}/><small><ShieldCheck/>图片仅在本机识别，不上传、不保存。识别后只发送 16 位查询码。</small>
  </>}
  <button className="text other-access" onClick={()=>{
    version.current++;toggle(!other);setBusy(false);setError('');setPending('')
  }}>{other?'用身份卡编号和密码':upload?'使用查询码或扫码':'使用申请码、查询码或扫码'}<ArrowRight/></button>
 </>
}

type View='draw'|'ledger'|'wall'|'proof'|'welcome'|'pick'|'register'|'application'|'income'|'profile'
function publicView():View{
 if(location.hash==='#draw')return 'draw'
 if(location.hash==='#ledger')return 'ledger'
 if(location.hash==='#pick'&&!incoming)return 'pick'
 return location.hash==='#numbers'?'wall':location.hash==='#proof'?'proof':location.hash==='#income'?'income':'welcome'
}
const coffeeUrl=import.meta.env.VITE_COFFEE_URL ||
 (['localhost','127.0.0.1'].includes(location.hostname)?'http://127.0.0.1:8793/':'')

function App(){
 const [view,setView]=useState<View>(publicView)
 // Pass a freshly authenticated statement to AccountView once. Only it owns
 // the private data after mounting, so its hide/timeout rules still apply.
 const firstBill=useRef<Bill|undefined>(undefined)
 useEffect(()=>{firstBill.current=undefined},[view])
 useEffect(()=>{
   const navigate=()=>{
     setView(publicView())
     if(location.hash!=='#rules')window.scrollTo(0,0)
   }
   window.addEventListener('hashchange',navigate)
   return ()=>window.removeEventListener('hashchange',navigate)
 },[])
 const [number,select]=useState(1),[application,setApplication]=useState<Application>(),[profile,setProfile]=useState<Account>()
 const [invite,setInvite]=useState(''),[value,setValue]=useState(incoming)
 const [tier,setTier]=useState('')
 const [sample,preview]=useState(0)
 const [checking,setChecking]=useState(false),[inviteError,setInviteError]=useState('')
 const claimDialog=useRef<HTMLDialogElement>(null)
 const [upload,setUpload]=useState(false)
 const [privacy,setPrivacy]=useState(false)
 const info=useRef<HTMLDialogElement>(null)
 function showInfo(privacy:boolean){
  setPrivacy(privacy)
  info.current?.showModal()
 }
 const proof=view==='profile'?profile:undefined
 const home=view==='welcome',wall=view==='wall',ledger=view==='ledger'
 const publicNav=home||wall||ledger
 useEffect(()=>{
   if(home)warmWall(api)
 },[home])
 function move(to:View){
  setUpload(false);setProfile(undefined);setView(to)
  history.replaceState(null,'',location.pathname+location.search+(to==='proof'?'#proof':['income','profile','application'].includes(to)?'#income':''))
  window.scrollTo(0,0)
 }
 function askCode(){
  setInviteError('')
  claimDialog.current?.showModal()
 }
 async function claim(raw:string){
  if(checking)return
  const token=invitation(raw)
  setChecking(true);setInviteError('')
  try{
    if(!token)throw Error('请填写完整的邀请码或邀请链接。')
    const result=await api<{tier:string}>('invite',{invite:token})
    setTier(result.tier)
    setInvite(token);setValue(token)
    claimDialog.current?.close()
    move('pick')
  }catch(error){
    setInviteError(errorText(error))
    if(!claimDialog.current?.open)claimDialog.current?.showModal()
  }finally{setChecking(false)}
 }
 function show(account:Account,bill?:Bill){firstBill.current=bill;move('profile');setProfile(account);setUpload(view==='proof')}
 function openProofs(){
   if(proof)setUpload(true)
   else move('proof')
 }
 function check(a:Application){setApplication(a);move('application')}
 const back=()=>move(view==='register'?'pick':view==='profile'?'income':'welcome')
 return <div className={'app '+view}>
  <Atmosphere/>
  <header>
   <button className="brand" aria-label="ORIGIN 首页" onClick={()=>move('welcome')}><Mark/>ORIGIN</button>
   <nav aria-label="主导航">
    {publicNav&&<a href="#numbers" aria-current={wall?'page':undefined} onPointerEnter={()=>warmWall(api)} onFocus={()=>warmWall(api)}>已发身份卡</a>}
    {publicNav&&<a href="#ledger" aria-current={ledger?'page':undefined}>公开账本</a>}
    {wall||ledger?<a href="#rules">分红规则</a>:home?<button onClick={()=>{
     const rules=document.getElementById('rules')
     rules?.focus({preventScroll:true})
     rules?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
   }}>分红规则</button>:<button onClick={()=>showInfo(false)}>计划说明</button>}<button onClick={openProofs}>贡献证明</button><button className="my" onClick={()=>move('income')}><ScanLine/>我的收益</button></nav>
  </header>
  {view==='draw'?<WeeklyDrawPage api={api} recentNumber={recent()?.number} back={()=>move('welcome')}/>:ledger?<PublicLedger api={api} back={()=>move('welcome')}/>:wall?<CardWall api={api} back={()=>move('welcome')}/>:<main>
   <div className="display">
    {view!=='application'&&<Showcase index={home?sample:indexFor(proof?.tier||(view==='pick'||view==='register'?tier:''))} number={proof?.number||(view==='pick'||view==='register'?number:1)} code={proof?.code}/>}
   </div>
   <div className="copy">
    {!home&&<button className="back" onClick={back}><ArrowLeft/>{view==='register'?'重新选号':view==='profile'?'切换身份卡':'返回'}</button>}
    <div key={view} className="step">
    {home&&<>
     <h1>致最早的你</h1>
     <div className="signature"><i/>THE FIRST THOUSAND</div>
     <p>谢谢你，在最开始的时候就来了。<br/>这张身份卡，献给最早同行的 1,000 人。</p>
     <div className="home-actions">
      <button className="primary hero" disabled={checking} onClick={()=>invite||incoming?claim(invite||incoming):move('pick')}>{checking?'正在验证…':'领取身份卡'}<ArrowRight/></button>
      {coffeeUrl&&<a href={coffeeUrl} className="coffee" target="_blank" rel="noopener noreferrer"><Coffee aria-hidden="true"/>约桑木喝咖啡</a>}
     </div>
     <div className="invitation">{invite||incoming?'已带入专属邀请，验证后即可选号。':<>有专属邀请？<button onClick={askCode}>输入专属邀请码</button></>}</div>
     <a className="weekly-entry" href="#draw"><Gift/>每周红包 · 周日 19:00 开奖<ArrowRight/></a>
    </>}
    {view==='pick'&&<Pick tier={tier} claim={askCode} num={number} onSelect={select} next={()=>move('register')}/>}
    {view==='register'&&<Register invite={invite} tier={tier} number={number} finish={receipt=>{
      setInvite('');setValue('');setTier('')
      const url=new URL(location.href);url.searchParams.delete('invite');history.replaceState(null,'',url)
      check({receipt,number,status:'pending'})
    }}/>}
    {view==='application'&&application&&<ApplicationView application={application} show={show} retry={()=>move('pick')}/>}
    {(view==='income'||view==='proof')&&<Lookup show={show} upload={view==='proof'} update={check}/>}
    {view==='profile'&&profile&&<AccountView key={profile.code} profile={profile} initial={firstBill.current} update={setProfile} openProofs={openProofs}/>}
    </div>
   </div>
  </main>}
  {home&&<><Gallery index={sample} preview={preview}/><RewardRules/></>}
  <Footer home={publicNav} showInfo={showInfo}/>
  {upload&&proof&&<Proofs number={proof.number} code={proof.code} status={proof.status} close={()=>setUpload(false)} api={api}/>}
  <dialog ref={claimDialog} className="claim-dialog" aria-labelledby="claim-title" onCancel={e=>{if(checking)e.preventDefault()}}>
   <button className="close" disabled={checking} aria-label="关闭" onClick={()=>claimDialog.current?.close()}><X/></button>
   <h2 id="claim-title">专属邀请</h2>
   <p>请输入创作者私信发给你的邀请码，也可以直接粘贴邀请链接。</p>
   <form onSubmit={e=>{e.preventDefault();claim(value)}}>
    <label htmlFor="inviteCode">邀请码</label>
    <input id="inviteCode" value={value} required maxLength={512} autoComplete="off" spellCheck={false} disabled={checking} onChange={e=>{setValue(e.target.value);setInviteError('')}} placeholder="输入邀请码或粘贴邀请链接"/>
    <Notice text={inviteError}/>
    <button className="primary wide" disabled={checking}>{checking?'正在验证…':'验证并选号'}<ArrowRight/></button>
   </form>
   <button className="text" disabled={checking} onClick={()=>{claimDialog.current?.close();move('income')}}>查询申请或查看身份卡<ArrowRight/></button>
  </dialog>
  <dialog ref={info}><button aria-label="关闭" className="close" onClick={()=>info.current?.close()}><X/></button>{privacy?<><h2>领取与隐私</h2><p>首页点「领取身份卡」即可选号，网上粉丝统一从凝气开始。收到专属邀请的朋友请先使用邀请码或专属链接。在「我的收益」用编号和查询密码查进度，请留好备用申请码。拒绝后释放编号，创作者保留拒绝记录。每人限领一张。平台账号和联系方式各限登记一次，创作者核验后会登记仅后台可见的身份标识。</p><h3>访问首页时</h3><p>正式站首页使用百度统计了解访问情况。通过专属邀请链接进入时不加载统计脚本。</p><h3>提交贡献证明时</h3><p>贡献说明仅供本人和创作者查看，请勿填写无关个人信息。提交后可凭查询密码查看审核进度。</p><h3>分享身份卡时</h3><p>别人可以查看你的编号、称号和贡献分。你的联系方式、社交账号和查询密码不会出现在卡片上。</p><h3>查看收益时</h3><p>到「我的收益」输入卡片编号和 6 位查询密码，也可用原申请码或扫描条码。金额会在一分钟后隐藏。参加每周红包时，手气最佳的身份卡编号将公开，个人红包金额只对本人和创作者可见。</p></>:intro}<button className="outline wide" onClick={()=>info.current?.close()}><Check/>我知道了</button></dialog>
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
