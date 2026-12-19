const backend='https://fans-personal.anthonyli1021.workers.dev'
export default {
 async fetch(request) {
   const url=new URL(request.url)
   if(!['fans.sangmu.me','sangmu-fans.pages.dev'].includes(url.hostname))return new Response('Not found',{status:404})
   const origin=request.headers.get('origin')
   if(origin&&origin!==url.origin&&request.method!=='GET'&&request.method!=='HEAD')
     return new Response('Forbidden',{status:403})
   const target=new URL(backend)
   target.pathname=url.pathname
   target.search=url.search
   const upstream=new Request(target.toString(),request)
   upstream.headers.delete('host')
   if(origin===url.origin)upstream.headers.set('origin',backend)
   return fetch(upstream,{redirect:'manual'})
 }
}
