import sources from '../shared/revenue.json' with {type:'json'}
import {sharedCoffee,coffeeAdmin} from './coffee.js'

const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10)
const validDate=day=>typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
 day<=today() && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day)
const positive=n=>Number.isSafeInteger(n)&&n>0

export function revenueActions({env,sql,reply,fail,coffeeEnabled}){
 // Use the same event dates as the public ledger, including refunds in a later year.
 const dividendTotal=year=>sql(`SELECT coalesce(sum(e.cents),0) AS cents
   FROM revenue_events e JOIN revenue r ON r.id=e.id AND r.creator_id=e.creator_id
   WHERE e.creator_id=? AND r.dividend=1 AND e.day>=? AND e.day<?`,
   year+'-01-01',(year+1)+'-01-01')

 async function list(page,admin){
   const size=12
   if(!positive(page)||!Number.isSafeInteger(page*size))return fail('页码无效。')
   const date=today()
   const [summary,details,dividends]=await env.DB.batch([
     env.DB.prepare(`SELECT source,sum(cents) AS total,
       sum(CASE WHEN day>=? THEN cents ELSE 0 END) AS year,
       sum(CASE WHEN day>=? THEN cents ELSE 0 END) AS month,
       sum(CASE WHEN day=? THEN cents ELSE 0 END) AS today,
       count(*) AS events,count(CASE WHEN cents>0 THEN 1 END) AS receipts
       FROM revenue_events WHERE creator_id=? GROUP BY source`)
       .bind(date.slice(0,4),date.slice(0,7),date,env.CREATOR_ID),
     sql(admin?`SELECT id,source,cents,paid_on AS day,note,booking_id,refunded_on,version,dividend
         FROM revenue WHERE creator_id=? ORDER BY paid_on DESC,id DESC LIMIT ? OFFSET ?`:
       `SELECT day,source,cents FROM revenue_events WHERE creator_id=? ORDER BY day DESC,id DESC,cents ASC LIMIT ? OFFSET ?`,
       size,(page-1)*size),
     ...(admin?[dividendTotal(Number(date.slice(0,4)))]:[])
   ])
   const totals={total:0,year:0,month:0,today:0}
   let count=0
   const breakdown=summary.results.map(row=>{
     for(const key in totals)totals[key]+=row[key]
     count+=admin?row.receipts:row.events
     return {source:row.source,cents:row.total}
   }).sort((a,b)=>b.cents-a.cents)
   const report={date,totals,breakdown,items:details.results,pages:Math.ceil(count/size)}
   if(admin){
     report.dividendYear=dividends.results[0].cents
     for(const item of report.items)item.dividend=!!item.dividend
   }
   return reply(report)
 }

 async function markBookings(items){
   if(!items.length)return
   const {results}=await sql(`SELECT booking_id,refunded_on FROM revenue WHERE creator_id=?
     AND booking_id IN (${items.map(()=>'?').join(',')})`,...items.map(item=>item.id)).all()
   for(const item of items){
     const row=results.find(r=>r.booking_id===item.id)
     if(row)item.payment=row.refunded_on?'refunded':'paid'
   }
 }

 async function receive(b){
   if(!coffeeEnabled)return fail('未开通预约管理。',404)
   if(!validDate(b.day)||!positive(b.id)||!positive(b.price)||typeof b.slot!=='string')return fail('请检查预约和到账日期。')
   const dividend=Number(b.dividend??true)
   const insert='INSERT INTO revenue(creator_id,source,paid_on,booking_id,cents,dividend) '
   const once=' ON CONFLICT(creator_id,booking_id) DO NOTHING RETURNING id'
   if(sharedCoffee(env)){
     return env.DB.prepare(insert+`SELECT creator_id,'coffee',?,id,price*100,? FROM bookings
       WHERE creator_id=? AND id=? AND slot=? AND status='confirmed' AND price=?`+once).bind(
       b.day,dividend,env.CREATOR_ID,b.id,b.slot,b.price).first()
   }
   // Local dev uses Coffee's separate database. Verify the displayed row with its owner.
   const response=await coffeeAdmin(env,{action:'bookings',status:'confirmed',page:b.page})
   if(!response.ok)return null
   const row=(await response.json()).items.find(item=>item.id===b.id&&item.slot===b.slot&&item.price===b.price)
   return row&&sql(insert+"VALUES (?,'coffee',?,?,?,?)"+once,b.day,row.id,row.price*100,dividend).first()
 }

 async function admin(action,b){
   if(action==='revenue')return list(b.page??1,true)
   if(action==='revenue-dividends'){
     if(!Number.isInteger(b.year)||b.year<2000||b.year>2199)return fail('请检查年度。')
     return reply(await dividendTotal(b.year).first())
   }
   const {id,version,source,day,cents,note='',dividend}=b
   if(dividend!==undefined&&typeof dividend!=='boolean')return fail('请选择是否计入分红。')
   const match=' WHERE creator_id=? AND id=? AND version=? RETURNING id'
   let saved
   if(action==='revenue-dividend'){
     if(!positive(id)||!positive(version)||typeof dividend!=='boolean')return fail('请检查收入记录。')
     saved=await env.DB.prepare('UPDATE revenue SET dividend=?,version=version+1'+match)
       .bind(Number(dividend),env.CREATOR_ID,id,version).first()
   }else if(action==='revenue-booking'){
     saved=await receive(b)
     if(saved instanceof Response)return saved
   }else if(action==='revenue-create'||action==='revenue-edit'){
     if(typeof source!=='string'||!Object.hasOwn(sources,source)||!validDate(day)||
       !positive(cents)||cents>99999999999||typeof note!=='string'||note.length>200)
       return fail('请检查来源、到账日期、金额和备注。')
     if(action==='revenue-create'){
       saved=await sql('INSERT INTO revenue(creator_id,source,paid_on,cents,note,dividend) VALUES(?,?,?,?,?,?) RETURNING id',
         source,day,cents,note.trim(),Number(dividend??true)).first()
     }else if(positive(id)&&positive(version)){
       saved=await env.DB.prepare(`UPDATE revenue SET source=?,paid_on=?,cents=?,note=?,dividend=coalesce(?,dividend),version=version+1
         WHERE creator_id=? AND id=? AND version=? AND (refunded_on IS NULL OR refunded_on>=?)
         AND (booking_id IS NULL OR (source=? AND cents=?)) RETURNING id`)
         .bind(source,day,cents,note.trim(),dividend===undefined?null:Number(dividend),env.CREATOR_ID,id,version,day,source,cents).first()
     }
   }else if(positive(id)&&positive(version)){
     if(action==='revenue-delete')saved=await sql('DELETE FROM revenue'+match,id,version).first()
     else if(action==='revenue-refund'){
       if(day!==null&&!validDate(day))return fail('退款日期不能晚于今天。')
       saved=await env.DB.prepare(`UPDATE revenue SET refunded_on=?,version=version+1
         WHERE creator_id=? AND id=? AND version=? AND (? IS NULL OR paid_on<=?) RETURNING id`)
         .bind(day,env.CREATOR_ID,id,version,day,day).first()
     }else return fail('未找到操作。',404)
   }else return fail('请检查收入记录。')
   return saved?reply({ok:true}):fail('记录已变更、已入账或日期有误，请刷新核对。',409)
 }
 return {publicList:page=>list(page,false),admin,markBookings,dividendTotal}
}
