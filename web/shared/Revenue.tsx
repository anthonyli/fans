import {useEffect,useState} from 'react'
import {ChevronLeft,ChevronRight} from 'lucide-react'
import sources from '../../shared/revenue.json'

export {sources}
export type Entry={day:string,source:keyof typeof sources,cents:number}
const periods={total:'累计收入',year:'今年收入',month:'本月收入',today:'今日收入'}
type Totals=Record<keyof typeof periods,number>
export type Report<T=Entry>={dividendYear?:number,date:string,totals:Totals,breakdown:Omit<Entry,'day'>[],items:T[],pages:number}
export const beijingDate=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10)
export const amount=(cents:number)=>(cents<0?'−':'')+'¥'+(Math.abs(cents)/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})

export function useReport<T extends Entry>(load:(page:number)=>Promise<Report<T>>,refresh=0){
 const [page,go]=useState(1)
 const [report,set]=useState<Report<T>>()
 const [error,fail]=useState('')
 const [revision,update]=useState(0)
 const reload=()=>update(n=>n+1)
 useEffect(()=>{
   let active=true
   fail('');set(undefined)
   load(page).then(result=>{
     if(!active)return
     if(page>Math.max(1,result.pages))go(Math.max(1,result.pages))
     else set(result)
   }).catch(()=>{if(active)fail('账本加载失败，请稍后重试。')})
   return ()=>{active=false}
 },[load,page,refresh,revision])
 const status=error?<p role="alert">{error} <button onClick={reload}>重新加载</button></p>:
   !report?<p role="status">正在加载账本…</p>:null
 const pager=report&&report.pages>1&&<div className="revenue-pages">
   <button aria-label="上一页" disabled={page===1} onClick={()=>go(page-1)}><ChevronLeft/></button>
   第 {page} / {report.pages} 页
   <button aria-label="下一页" disabled={page===report.pages} onClick={()=>go(page+1)}><ChevronRight/></button>
 </div>
 return {report,status,pager,reload,go}
}

export function TotalsRow({totals}:{totals:Totals}){
 return <dl className="revenue-totals">{(Object.keys(periods) as (keyof Totals)[]).map(key=>
   <div key={key}><dt>{periods[key]}</dt><dd>{amount(totals[key])}</dd></div>)}</dl>
}
