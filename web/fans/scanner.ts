// A 16-digit Code 128 C symbol has 34 bars. Locate its white margins on
// each scan line, even if the photo includes extra space around the card.
function clearFrame(canvas:HTMLCanvasElement){
 const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
 const {width,height}=canvas;
 const image=ctx.getImageData(0,0,width,height);
 const pixels=image.data;
 for(let y=0;y<height;y++){
   const row=4*y*width;
   const bars=[];
   let dark=false;
   for(let x=0;x<width;x++){
     const pos=row+x*4;
     const next=(pixels[pos]+2*pixels[pos+1]+pixels[pos+2])<540;
     if(next!==dark)bars.push(x);
     dark=next;
   }
   if(dark)bars.push(width);
   for(let i=0;i+67<bars.length;i+=2){
     const left=bars[i],right=bars[i+67];
     const margin=(right-left)*0.05;
     if(left-(bars[i-1]??0)<margin||(bars[i+68]??width)-right<margin)continue;
     pixels.fill(255,row,row+left*4);
     pixels.fill(255,row+right*4,row+width*4);
     break;
   }
 }
 ctx.putImageData(image,0,0);
}
export async function scanImage(file:File){
 const image=new Image();
 image.src=URL.createObjectURL(file);
 try{
   await Promise.all([image.decode(),import('../../vendor/read-code128.min.js')]);
   const scale=Math.min(1,2000/Math.max(image.naturalWidth,image.naturalHeight));
   const w=Math.round(image.naturalWidth*scale),h=Math.round(image.naturalHeight*scale);
   const canvas=document.createElement('canvas');
   for(const rotate of [false,true]){
     canvas.width=rotate?h:w;canvas.height=rotate?w:h;
     const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
     if(rotate){ctx.translate(h,0);ctx.rotate(Math.PI/2)}
     ctx.drawImage(image,0,0,w,h);
     for(const trim of [false,true]){
       if(trim)clearFrame(canvas);
       try{
         const code=readCode128(canvas);
         if(/^\d{16}$/.test(code))return code
       }catch{ /* Try another crop or orientation. */ }
     }
   }
   throw new Error('No matching barcode');
 }catch{
   throw Error('未能识别条码，请保留两侧白边重拍，或输入 16 位数字。')
 }finally{URL.revokeObjectURL(image.src)}
}
