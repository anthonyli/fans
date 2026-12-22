import {useEffect,useRef,useState} from 'react'
import {ArrowRight,UserPlus,Link2,Search,ChevronRight,ChevronLeft,ListFilter,Check,MailOpen,ContactRound,Plus,Settings2,Download,Eye,EyeOff} from 'lucide-react'
import {ensureBarcode} from '../shared/barcode'
import {renderCard,saveCard} from '../shared/engraving'
import {Data,Member,Invitation,Reload,kinds,levels,states,call,num} from './model'
import {Empty,Sheet,CopyField,Tier,Foil,useAction} from './Shared'

type Rejection=Pick<Member,'number'|'kind'|'label'|'platform'|'fan'|'contact'|'channel'>&{rejected_at:string}
const channels:Record<string,string>={wechat:'微信',qq:'QQ',email:'邮箱'}
function Rejections({close}:{close:()=>void}){
 const [page,setPage]=useState(0)
 const [result,setResult]=useState<{records:Rejection[],more:boolean}>()
 const {run,busy,notice}=useAction()
 function load(index:number){
   run(async()=>{
     const next=await call<{records:Rejection[],more:boolean}>('rejections',{page:index})
     setResult(next);setPage(index)
   })
 }
 useEffect(()=>load(0),[])
 return <Sheet title="拒绝记录" close={close}>
  <p>这里显示申请时的编号。拒绝后编号已释放，可能已由其他人使用。</p>
  {result?.records.map((r,i)=><div className="line" key={i}>
   <div><strong>{num(r.number)}</strong>　{r.platform} · {r.fan}
    <small>{kinds[r.kind]} {r.label}　{channels[r.channel]} {r.contact}</small>
    <small>{new Date(r.rejected_at.replace(' ','T')+'Z').toLocaleString('zh-CN')} 拒绝</small>
   </div>
  </div>)}
  {result&&!result.records.length&&<Empty title="暂无拒绝记录"/>}
  {(page>0||result?.more)&&<div className="pager">
   <button disabled={busy||!page} aria-label="上一页" onClick={()=>load(page-1)}><ChevronLeft/></button>
   第 {page+1} 页
   <button disabled={busy||!result?.more} aria-label="下一页" onClick={()=>load(page+1)}><ChevronRight/></button>
  </div>}
  {busy&&<p role="status">正在加载…</p>}{notice}
 </Sheet>
}

type Panel='rejections'|'limit'|'public'|'invite'|'history'
function Invitations({panel,data,reload,close}:{panel:Panel,data:Data,reload:Reload,close:()=>void}){
 const [issued,setIssued]=useState<Invitation>()
 const {run,busy,notice}=useAction()
 const {seats,issued:used,ordinary}=data.capacity
 const available=Math.max(0,Math.min(seats,1000-ordinary)-used)
 if(panel==='limit')return <Sheet title="受邀名额设置" close={close}>
   <p>特别贡献者和认证同事共用受邀名额。网上粉丝晋升不占名额。上限也决定每席的专享分红，空席金额留在备用奖池。</p>
   <dl><dt>已登记</dt><dd>{used-data.invitations.length} 人</dd><dt>已发出待领取</dt><dd>{data.invitations.length} 人</dd><dt>还能邀请</dt><dd>{available} 人</dd></dl>
   <form onSubmit={e=>{
     e.preventDefault()
     const seats=Number(new FormData(e.currentTarget).get('seats'))
     run(async()=>{await call('limit',{seats});await reload();close()})
   }}>
    <label>受邀人数上限<input name="seats" type="number" required min={used} max="1000" step="1" defaultValue={seats}/></label>
    <small>可设 {used} 至 1,000 人。调整不影响已结算的账单。发出邀请时预留一席，撤回未领取的邀请会释放名额。审核通过后永久占用，仍与普通粉丝共用 1,000 席。</small>
    <button className="primary" disabled={busy}>保存上限</button>
   </form>
   {notice}
  </Sheet>
 if(panel==='public')return <Sheet title="粉丝通用地址" close={close}>
   <p>把这个地址分享给网上粉丝。每个人都能直接选号，统一从凝气开始。</p>
   <CopyField label="通用领卡地址" value={location.origin+'/'}/>
   {['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&<p className="warning">当前为本地测试地址，仅这台电脑能打开。上线后再分享给粉丝。</p>}
  </Sheet>
 return <Sheet title={issued?'专属邀请已生成':panel==='history'?'未领取的邀请':'新建专属邀请'} close={close}>
  {issued?<>
    <div className="recipient"><MailOpen/><div><h3>{issued.label}</h3><p>{kinds[issued.kind]} · {levels[issued.initial]} {issued.title}</p></div></div>
    <p>邀请码和链接共用一个名额，任选一种私信发给本人。</p>
    <CopyField label="邀请码" value={issued.token}/>
    <CopyField label="专属链接" value={location.origin+'/?invite='+issued.token}/>
    <button className="secondary wide" onClick={()=>setIssued(undefined)}>{panel==='history'?'返回邀请列表':'继续创建邀请'}</button>
    <button className="subtle wide" disabled={busy} onClick={()=>{
      if(confirm('撤回这份未领取的邀请？原链接和邀请码将失效。'))
       run(async()=>{await call('revoke',{token:issued.token});await reload();setIssued(undefined)},'已撤回邀请并释放名额')
    }}>撤回邀请</button>
  </>:panel==='history'?<>
   <p>只显示尚未登记的邀请。点开可重新复制邀请码和链接。</p>
   {data.invitations.map(item=><button className="entry" key={item.token} onClick={()=>setIssued(item)}><span>{item.label}<small>{kinds[item.kind]} · {levels[item.initial]} {item.title}</small></span><ChevronRight/></button>)}
   {!data.invitations.length&&<Empty title="暂无未领取的邀请"/>}
  </>:<>
   <p>已使用 {used} / {seats} 个受邀名额。{available?'还可邀请 '+available+' 人，登记后仍需核验关注。':'名额已满，请调整受邀上限或撤回未领取的邀请。'}</p>
   <form onSubmit={e=>{
    e.preventDefault()
    const fields=new FormData(e.currentTarget)
    const input={kind:fields.get('kind') as Invitation['kind'],initial:Number(fields.get('initial')),label:String(fields.get('label')).trim(),title:String(fields.get('title')).trim()}
    run(async()=>{const {token}=await call<{token:string}>('invite',input);setIssued({...input,token});await reload()})
   }}>
    <fieldset><legend>邀请身份</legend><div className="switch">
     <label><input name="kind" type="radio" value="contributor" defaultChecked/><Check/>特别贡献者</label>
     <label><input name="kind" type="radio" value="colleague"/><Check/>认证同事</label>
    </div></fieldset>
    <Tier/>
    <label>受邀人备注<input name="label" required maxLength={80} placeholder="姓名或平台账号"/></label>
    <small>邀请身份和备注仅你可见。</small>
    <label>特别称号（选填）<input name="title" maxLength={40} placeholder="例如 首支视频剪辑师"/></label>
    <small>核验后公开展示，留空则不展示称号。</small>
    <button className="primary wide" disabled={busy||!available}>{busy?'正在生成…':'生成专属邀请'}<ArrowRight/></button>
   </form>
  </>}
  {notice}
 </Sheet>
}

export function Members({data,open,reload}:{data:Data,open:(code:string)=>void,reload:Reload}){
 const [panel,set]=useState<Panel>(),[filter,choose]=useState('all'),[q,search]=useState(''),[source,select]=useState(''),[page,go]=useState(0)
 const [refreshFailed,setRefreshFailed]=useState(false)
 useEffect(()=>setRefreshFailed(false),[data])
 function switchFilter(key:string){
   choose(key)
   go(0)
   setRefreshFailed(false)
   reload().catch(()=>setRefreshFailed(true))
 }
 const {members}=data
 const match=(m:Member,key:string)=>key==='all'||m.status===key||key==='pending'&&['review','legacy'].includes(m.status)
 const list=members.filter(m=>match(m,filter)&&(!source||m.kind===source)&&[num(m.number),m.title,m.fan,m.label,m.platform,m.identity_key].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 const limit=20,pages=Math.ceil(list.length/limit),index=Math.min(page,Math.max(0,pages-1))
 return <>
  <section className="showcase">
   <Foil/>
   <div className="welcome">
    <h1>我的同行者</h1>
    <div className="capacity">已登记 <strong>{members.length.toLocaleString()}</strong> / 1,000 席 <span/>
     <button className="quota" onClick={()=>set('limit')} aria-label="受邀名额设置"><Settings2/>受邀名额 {data.capacity.issued} / {data.capacity.seats}</button>
    </div>
    <div className="actions"><button className="primary" onClick={()=>set('invite')}><UserPlus/>专属邀请</button>
     <button className="secondary" onClick={()=>set('public')}><Link2/>通用地址</button>
     <button className="subtle" onClick={()=>set('history')}>未领取邀请 {data.invitations.length}<ChevronRight/></button>
    </div>
   </div>
  </section>
  <section className="directory">
   <div className="bar">
    <h2>成员名单</h2>
    <button className="subtle rejection-history" onClick={()=>set('rejections')}>拒绝记录<ChevronRight/></button>
    <div className="filters"><label><Search/><input type="search" aria-label="查成员" placeholder="编号、账号、备注或身份标识" value={q} onChange={e=>{search(e.target.value);go(0)}}/></label>
     <label><ListFilter/><select aria-label="成员来源" value={source} onChange={e=>{select(e.target.value);go(0)}}><option value="">全部来源</option>{Object.entries(kinds).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
    </div>
   </div>
   <div className="tabs">{Object.entries({all:'全部成员',pending:'待核验',active:'已关注',left:'已取关'}).map(([key,name])=>
    <button key={key} aria-pressed={filter===key} onClick={()=>switchFilter(key)}>{name}<span>{members.filter(m=>match(m,key)).length}</span></button>)}</div>
   {refreshFailed&&<p className="alert" role="alert">刷新失败，当前显示上次的名单。请再点一次标签重试。</p>}
   <div className="registry">
    <div className="member-row columns" aria-hidden="true">{['编号','粉丝账号','来源与备注','荣誉境界','贡献分','荣誉权重','核验状态',''].map(key=><span key={key}>{key}</span>)}</div>
    {list.slice(index*limit,index*limit+limit).map(m=><button className="member-row" key={m.code} onClick={()=>open(m.code)}>
     <b>{num(m.number)}</b><span className="handle">{m.fan||'未登记'}<small>{m.platform} {m.title}</small></span>
     <span>{kinds[m.kind]}{m.label&&<strong className="member-note">{m.label}</strong>}</span><span>{m.tier}</span><span>{m.score} 分</span><span>{m.audience==='invited'?m.weight:'—'}</span>
     {m.status==='active'&&!m.identity_key?<span className="state">待补身份标识</span>:<span className={'state '+m.status}>{states[m.status]}</span>}<ChevronRight/>
    </button>)}
    {!members.length?<div className="empty first"><ContactRound/><strong>等待第一位成员领卡</strong><p>分享通用地址，或为特别贡献者和同事创建专属邀请。</p></div>
     :!list.length&&<Empty title="没有符合条件的成员" hint="试试其他关键词或筛选条件。"/>}
   </div>
   {pages>1&&<div className="pager"><span>共 {list.length} 位成员</span><button disabled={!index} aria-label="上一页" onClick={()=>go(index-1)}><ChevronLeft/></button>{index+1} / {pages}<button disabled={index===pages-1} aria-label="下一页" onClick={()=>go(index+1)}><ChevronRight/></button></div>}
  </section>
  {panel==='rejections'?<Rejections close={()=>set(undefined)}/>:panel&&<Invitations panel={panel} data={data} close={()=>set(undefined)} reload={reload}/>}
 </>
}

function MemberCard({member:{number,code,tier}}:{member:Member}){
 const {run,busy,notice}=useAction()
 const preview=useRef<HTMLDivElement>(null)
 const [open,toggle]=useState(false)
 function show(action:'preview'|'jpg'|'png'){
  run(async()=>{
   const holder=preview.current!
   if(action==='preview'&&open){
    holder.replaceChildren()
    toggle(false)
    return
   }
   if(!/^\d{16}$/.test(code))throw Error('查询码不完整，无法生成条形码。')
   await ensureBarcode()
   const card={number,code,tier}
   if(action!=='preview')return saveCard(card,action)
   holder.replaceChildren(renderCard(card,.4))
   toggle(true)
  })
 }
 return <div className="card-download">
  <div className="pair">
   <button type="button" className="secondary" disabled={busy} aria-expanded={open} aria-controls="card-preview" onClick={()=>show('preview')}>
    {open?<><EyeOff/>收起预览</>:<><Eye/>预览双面卡</>}
   </button>
   <button type="button" className="secondary" disabled={busy} onClick={()=>show('jpg')}><Download/>下载 JPG</button>
  </div>
  <div id="card-preview" role="img" aria-label={num(number)+' '+tier+' 双面身份卡'} hidden={!open} ref={preview}/>
  {open&&<button type="button" className="subtle" disabled={busy} onClick={()=>show('png')}><Download/>下载高清原图 PNG</button>}
  <small>保留原编号和条形码，不含查询密码。请核对账号后私信发给本人。</small>
  {notice}
 </div>
}

function MemberHeading({member:m,reload}:{member:Member,reload:Reload}){
 const [editing,edit]=useState(false)
 const {run,busy,notice}=useAction()
 return <div className="recipient">
  <ContactRound/>
  <div className="member-heading">
   <h3>{num(m.number)}　{m.tier} · {m.score} 分</h3>
   <p>{kinds[m.kind]}　{m.label}
    {!editing&&<button type="button" className="subtle" onClick={()=>edit(true)}>{m.label?'修改备注':'添加备注'}</button>}
   </p>
   {editing&&<form onSubmit={e=>{
    e.preventDefault()
    const label=String(new FormData(e.currentTarget).get('label')).trim()
    if(label===m.label){edit(false);return}
    run(async()=>{
     await call('member-label',{code:m.code,previous:m.label,label})
     await reload()
     edit(false)
    })
   }}>
    <label>备注名称（仅后台可见）
     <input name="label" autoFocus required maxLength={80} defaultValue={m.label} disabled={busy}/>
    </label>
    <div className="pair">
     <button type="button" className="secondary" disabled={busy} onClick={()=>edit(false)}>取消</button>
     <button className="primary" disabled={busy}>保存备注</button>
    </div>
   </form>}
   {editing&&notice}
  </div>
 </div>
}

export function MemberEditor({member:m,reload}:{member:Member,reload:Reload}){
 const canReject=!m.issued&&['pending','review'].includes(m.status)
 const verified=['active','left'].includes(m.status)
 const [status,changeStatus]=useState<string>(m.status==='legacy'?'pending':m.status)
 const [events,set]=useState<{reason:string,score:number,created:string}[]>([])
 const {run,notice,busy}=useAction()
 useEffect(()=>{run(async()=>set(await call('events',{code:m.code})))},[m.code,m.score])
 return <>
  <MemberHeading key={m.label} member={m} reload={reload}/>
  <dl><dt>{m.platform||'平台账号'}</dt><dd>{m.fan||'待登记'}</dd><dt>{channels[m.channel]||'联系方式'}</dt><dd>{m.contact||'待登记'}</dd><dt>分红资格</dt><dd>{m.invited?'基础、荣誉、专享':m.audience==='invited'?'基础、荣誉':'基础'}</dd>
   <dt>荣誉权重</dt><dd>{m.audience==='invited'?<>{m.weight}{m.weightBasis&&<small>{m.weightBasis}</small>}</>:'—'}</dd>
  </dl>
  {verified?<MemberCard key={m.tier} member={m}/>:<div className="card-download">
   {canReject&&<button type="button" className="secondary reject" disabled={busy} onClick={()=>{
     if(!confirm('确认拒绝 '+num(m.number)+' 的申请？编号、平台账号和联系方式会立即释放。'+(m.invited?'本次邀请码也将失效。':'')+'后台保留拒绝记录，此操作无法撤销。'))return
     run(async()=>{
       await call('reject-member',{code:m.code})
       try{await reload()}catch{throw Error('已拒绝申请，名单刷新失败，请关闭档案并刷新。')}
     })
   }}>拒绝申请并释放编号</button>}
   <small>核验通过后才能预览和下载身份卡。</small>
  </div>}
  <form onSubmit={e=>{
   e.preventDefault()
   const form=new FormData(e.currentTarget)
   const identity_key=String(form.get('identity_key')||'').trim()
   if(m.identity_key&&identity_key!==m.identity_key&&!confirm('更改后原身份标识将解除绑定，确认已核实本人？'))return
   run(async()=>{
     await call('member',{code:m.code,status,identity_key,initial:Number(form.get('initial')),title:form.get('title')})
     await reload()
   },'成员资料已保存')
  }}>
   <div className="pair"><label>关注核验<select name="status" value={status} onChange={e=>changeStatus(e.target.value)}>{Object.entries(states).filter(([key])=>key!=='legacy'&&(key!=='left'||m.issued)).map(([key,name])=><option key={key} value={key}>{key==='active'&&canReject?'已关注（通过）':name}</option>)}</select></label>
    <label>手动授予境界<Tier value={m.initial}/></label></div>
   <small>贡献分照常累计，只有达到更高境界才会自动升级。{m.invited?'受邀成员按授予境界享全额权重，贡献晋升按七折。':'网上粉丝从筑基起参与荣誉分红，手动升级和贡献晋升都按七折。'}本级免折扣获批后按全额计算。</small>
   <label>唯一身份标识（仅后台可见）
    <input key={m.identity_key} name="identity_key" required={status==='active'||!!m.identity_key} maxLength={64}
     defaultValue={m.identity_key??''} autoComplete="off" placeholder="例如内部会员编号 M-1028" aria-describedby="identity-hint"/>
   </label>
   <small id="identity-hint">确认已关注时必填。同一人跨平台使用同一标识，请勿填写身份证号。</small>
   <label>特别称号（公开）<input name="title" defaultValue={m.title} maxLength={40}/></label>
   <button disabled={busy} className="primary wide">{canReject&&status==='active'?'通过审核并发卡':'保存资料'}</button>
  </form>
  {notice}
  <hr/><h3>贡献记录</h3>
  {m.status==='active'?<form onSubmit={e=>{
    e.preventDefault()
    const target=e.currentTarget,form=new FormData(target)
    run(async()=>{await call('score',{code:m.code,score:Number(form.get('score')),reason:form.get('reason'),event:crypto.randomUUID()});target.reset();await reload()},'已记录贡献')
  }}><label>新增贡献分<input name="score" type="number" min="1" max="100000" required/></label><label>成果或凭证<input name="reason" maxLength={120} required/></label>
   <small>同一成果只记一次，请勿重复录入已审核的贡献。</small>
   <button disabled={busy} className="secondary wide"><Plus/>记录贡献</button></form>:<p>确认关注后可新增贡献分。</p>}
  {events.map((e,i)=><div key={i} className="line"><span>{e.reason}<small>{e.created}</small></span><strong>+{e.score}</strong></div>)}
 </>
}
