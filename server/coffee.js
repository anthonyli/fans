import coffee from 'coffee/worker.js'
import {manageBookings} from 'coffee/booking-admin.js'

// The shared table belongs to this single personal site. Local dev uses a service binding.
export function sharedCoffee(env){
 return env.COFFEE_SHARED==='1' && env.CREATOR_ID==='personal' && env.COFFEE_OWNER_ID==='personal'
}

export function coffeeAdmin(env,input){
 if(sharedCoffee(env))return manageBookings(env.DB,input)
 return env.COFFEE_ADMIN.fetch('https://coffee.internal/',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)
 })
}

export async function serveCoffee(req,env,url){
 if(!sharedCoffee(env))return new Response('Not found',{status:404})
 if(url.pathname==='/coffee')return Response.redirect(new URL('/coffee/',url),308)
 if(url.pathname.startsWith('/coffee/api/')){
   const target=new URL(url)
   target.pathname=url.pathname.slice('/coffee'.length)
   return coffee.fetch(new Request(target,req),env)
 }
 if(!['GET','HEAD'].includes(req.method) ||
    !/^\/coffee\/(app\.js|history\.js|style\.css|icon\.svg|wechat\.png)?$/.test(url.pathname))
   return new Response('Not found',{status:404})
 const asset=await env.ASSETS.fetch(req)
 const response=new Response(asset.body,asset)
 response.headers.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 response.headers.set('Referrer-Policy','no-referrer')
 response.headers.set('X-Content-Type-Options','nosniff')
 response.headers.set('Cache-Control','no-cache')
 return response
}
