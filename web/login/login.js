const form=document.querySelector('#auth'),input=document.querySelector('#key');
const message=document.querySelector('#error'),button=form.querySelector('button');
form.onsubmit=async event=>{
 event.preventDefault();
 if(button.disabled)return;
 button.disabled=true;
 message.textContent='';
 const key=input.value.trim();
 input.value='';
 try{
   const result=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});
   if(result.ok){location.reload();return}
   message.textContent=result.status===403?'密钥无效，请重新输入。':'暂时无法验证，请稍后再试。';
 }catch{message.textContent='连接失败，请稍后再试。'}
 button.disabled=false;
 input.focus();
};
