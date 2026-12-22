import {ArrowLeft} from 'lucide-react'
import {amount,Report,sources,TotalsRow,useReport} from '../shared/Revenue'
import {useCallback} from 'react'

export function PublicLedger({api,back}:{api:<T>(path:string)=>Promise<T>,back:()=>void}){
 const load=useCallback((page:number)=>api<Report>('revenue?page='+page),[api])
 const {report,status,pager}=useReport(load)
 return <main className="public-ledger">
   <button className="back" onClick={back}><ArrowLeft/>返回首页</button>
   <h1>桑木的公开账本</h1>
   <p>这里记录我的自媒体收入，按北京时间统计，已扣除退款。粉丝分红另行结算。</p>
   {status}
   {report&&<>
     <TotalsRow totals={report.totals}/>
     {!report.items.length?<p className="ledger-empty">还没有公开的收入记录。</p>:
       <div className="ledger-columns">
         <section>
           <h2>收入明细</h2>
           <table>
             <thead><tr><th>日期</th><th>收入来源</th><th>金额</th></tr></thead>
             <tbody>{report.items.map(({day,source,cents},i)=><tr key={i}>
               <td>{day}</td><td>{sources[source]}{cents<0&&'退款'}</td>
               <td className={cents<0?'refund':''}>{cents>0&&'+'}{amount(cents)}</td>
             </tr>)}</tbody>
           </table>
           {pager}
         </section>
         <section>
           <h2>各来源累计收入</h2>
           {report.breakdown.map(({source,cents})=><div className="source-amount" key={source}>
             <div className="between"><span>{sources[source]}</span>{amount(cents)}</div>
             <div className="source-track"><div style={{width:(report.totals.total?100*cents/report.totals.total:0)+'%'}}/></div>
           </div>)}
         </section>
       </div>}
   </>}
 </main>
}
