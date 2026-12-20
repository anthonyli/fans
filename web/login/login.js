const form=document.querySelector('#auth'),input=document.querySelector('#key');
const message=document.querySelector('#error'),button=form.querySelector('button');

async function openDashboard(){
 // Start protected requests only after the browser has received the session cookie.
 const style=document.createElement('link');
 style.rel='stylesheet';
 style.href='/admin.css';
 style.media='print';
 const ready=new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=reject});
 document.head.append(style);
 const [admin,initial]=await Promise.all([
   import('/admin.js'),
   fetch('/api/admin/list',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout?.(15000)})
    .then(response=>{if(!response.ok)throw Error('List unavailable');return response.json()}),
   ready
 ]);
 if(document.hidden) return location.reload();
 const app=document.createElement('div');
 app.id='app';
 document.getElementById('login-style').remove();
 style.media='all';
 document.title='创作者后台 · ORIGIN';
 document.body.replaceChildren(app);
 admin.mount(app,initial);
}
form.onsubmit=async event=>{
 event.preventDefault();
 if(button.disabled)return;
 button.disabled=true;
 button.textContent='正在验证…';
 message.textContent='';
 const key=input.value.trim();
 input.value='';
 try{
   const result=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key}),signal:AbortSignal.timeout?.(15000)});
   if(result.ok){
     button.textContent='正在加载成员…';
     try{await openDashboard()}catch{location.reload()}
     return;
   }
   message.textContent=result.status===403?'密钥无效，请重新输入。':'暂时无法验证，请稍后再试。';
 }catch(error){message.textContent=error.name==='TimeoutError'?'登录请求超时，请刷新后重试。':'连接失败，请稍后再试。'}
 button.textContent='进入后台';
 button.disabled=false;
 input.focus();
};
