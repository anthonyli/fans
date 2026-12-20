// Load before issuing a card so a failed download never consumes a number.
export async function ensureBarcode(){
 if(typeof JsBarcode==='function')return
 try{
  await import('../../vendor/JsBarcode.code128.min.js')
  if(typeof window.JsBarcode!=='function')throw Error()
 }catch{
  throw Error('条码组件加载失败，请刷新页面后重试。')
 }
}
