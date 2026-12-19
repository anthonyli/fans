import * as T from 'three'
import {editions,facetPoint} from '../shared/editions'
import {face,CX,CY,W,H} from '../shared/engraving'

const pi=Math.PI
// A softbox studio generated in linear color. The polished facets reflect the
// long light panels while the brushed faces catch a softer travelling highlight.
function studioMap(){
 const w=512,h=256, pixels=new Float32Array(w*h*4)
 const spot=(v:number,p:number,s:number)=>Math.exp(-(((v-p)/s)**2))
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const u=x/w,v=y/h,a=4*(x+w*y)
   let lum=.07+.54*v+.2*Math.sin(24*u)
   lum+=spot(v,.73,.10)*3.5+spot(v,.31,.018)*4.5
   for(let k=0;k<5;k++)lum+=spot(u,.05+.224*k,k%2?.017:.042)*spot(v,.57,.32)*6
   pixels[a]=lum;pixels[a+1]=lum*.98;pixels[a+2]=lum*.92;pixels[a+3]=1
 }
 const texture=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.FloatType)
 texture.mapping=T.EquirectangularReflectionMapping;texture.needsUpdate=true
 return texture
}
function bezel(parent:T.Group,index:number){
 const d=editions[index]
 const m=new T.Group()
 m.position.set(CX-W/2,H/2-CY,15)
 parent.add(m)
 const gold=new T.MeshStandardMaterial({color:d.edge,roughness:.22,metalness:1})
 const light=new T.MeshStandardMaterial({color:d.light,roughness:.18,metalness:1})
 const dark=new T.MeshStandardMaterial({color:d.shade,roughness:.26,metalness:1})
 const loop=(r:number,width:number,z:number,mat:T.Material)=>{
   const mesh=new T.Mesh(new T.TorusGeometry(r,width,10,180),mat)
   mesh.position.z=z;m.add(mesh)
 }
 loop(249,10,9,gold);loop(261,2.5,7,light);loop(215,4,6,light);loop(323,2.5,3,gold)
 const triangles=new T.BufferGeometry(),p:number[]=[],tint:number[]=[]
 for(let i=0;i<d.rays*2;i++){
  const [x,y]=facetPoint(i,index),[j,k]=facetPoint(i+1,index)
  p.push(x,y,i%2?18:26,j,k,i%2?26:18,0,0,97)
  const darkSide=i%2===1
  const color=new T.Color(darkSide?d.edge:d.light).toArray()
  for(const intensity of darkSide?[.38,.95,.29]:[1.3,.37,1.45])tint.push(...color.map(v=>v*intensity))
 }
 triangles.setAttribute('position',new T.Float32BufferAttribute(p,3));triangles.computeVertexNormals()
 triangles.setAttribute('color',new T.Float32BufferAttribute(tint,3))
 const star=new T.Mesh(triangles,new T.MeshStandardMaterial({vertexColors:true,roughness:.24,metalness:.97}));m.add(star)
 const ticks=new T.InstancedMesh(new T.BoxGeometry(10,4,8),gold,72)
 const pose=new T.Matrix4()
 for(let i=0;i<72;i++){
   const angle=i*pi/36
   pose.makeRotationZ(angle).setPosition(283*Math.cos(angle),283*Math.sin(angle),5)
   ticks.setMatrixAt(i,pose)
   ticks.setColorAt(i,new T.Color(i%3===0?0xffffff:d.shade))
 }
 m.add(ticks)
 loop(293,2,6,light)
 loop(71,4,81,dark);loop(58,6,88,light)
 const outline=new T.LineSegments(new T.EdgesGeometry(triangles),new T.LineBasicMaterial({color:d.light,transparent:true,opacity:.75}))
 m.add(outline)
 loop(39,7,91,light)
 const jewel=new T.Mesh(new T.IcosahedronGeometry(35,0),new T.MeshStandardMaterial({color:d.stone,roughness:.10,metalness:.86,flatShading:true}))
 jewel.position.z=104;m.add(jewel)
 for(let i=0;i<8;i++){
  const angle=i*pi/4
  const stud=new T.Mesh(new T.OctahedronGeometry(i%2?7:10),light)
  stud.position.set(346*Math.cos(angle),346*Math.sin(angle),8);m.add(stud)
 }
 return m
}
function dispose(group:T.Group){
 group.traverse(obj=>{
   if(obj instanceof T.Mesh||obj instanceof T.LineSegments){
     if(obj instanceof T.InstancedMesh)obj.dispose()
     obj.geometry.dispose()
     for(const mat of [obj.material].flat())mat.dispose()
   }
 })
}
export function makeStudio(canvas:HTMLCanvasElement){
 const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'})
 renderer.setPixelRatio(Math.min(devicePixelRatio,2))
 renderer.toneMapping=T.ACESFilmicToneMapping
 const scene=new T.Scene(),group=new T.Group()
 scene.add(group)
 const env=studioMap()
 scene.environment=env
 scene.environmentIntensity=.70
 const camera=new T.PerspectiveCamera(28,1,10,10000)
 const outline=new T.Shape()
 const x=W/2,y=H/2,r=75
 outline.moveTo(-x+r,-y);outline.lineTo(x-r,-y);outline.absarc(x-r,-y+r,r,-pi/2,0,false)
 outline.lineTo(x,y-r);outline.absarc(x-r,y-r,r,0,pi/2,false)
 outline.lineTo(-x+r,y);outline.absarc(-x+r,y-r,r,pi/2,pi,false)
 outline.lineTo(-x,-y+r);outline.absarc(-x+r,-y+r,r,pi,1.5*pi,false)
 const base=new T.ExtrudeGeometry(outline,{depth:14,bevelThickness:7,bevelSize:6,bevelSegments:4,curveSegments:12})
 base.translate(0,0,-7)
 const rim=new T.MeshStandardMaterial({color:0xf4c78d,metalness:1,roughness:.23})
 group.add(new T.Mesh(base,rim))
 const faces=[false,true].map(back=>{
   const geo=new T.ShapeGeometry(outline,18)
   const uv=geo.attributes.uv
   for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/W+.5,uv.getY(i)/H+.5)
   const mat=new T.ShaderMaterial({
     uniforms:{printMap:{value:null},shine:{value:0}},
     vertexShader:`varying vec2 pt;void main(){pt=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`uniform sampler2D printMap; uniform float shine; varying vec2 pt;
       void main(){
         vec3 ink=texture2D(printMap,pt).rgb;
         float x=pt.x-pt.y*.36-shine;
         float broad=exp(-26.*x*x);
         float edge=exp(-180.*x*x);
         float line=exp(-1200.*(x-.08)*(x-.08));
         vec3 light=vec3(1.,.92,.77);
         gl_FragColor=vec4(ink*(1.+broad*.45)+(broad*.048+edge*.042+line*.015)*light,1.);
       }`
   })
   const mesh=new T.Mesh(geo,mat);mesh.position.z=back?-14.2:14.2
   if(back)mesh.rotation.y=pi
   group.add(mesh)
   return mat
 })
 let emblem:T.Group|undefined,lastIndex=-1
 function size(){
   const w=canvas.clientWidth,h=canvas.clientHeight
   if(!w||!h)return
   renderer.setSize(w,h,false);camera.aspect=w/h
   camera.position.z=Math.max(1260,1950/camera.aspect)/2/Math.tan(14*pi/180)
   camera.updateProjectionMatrix()
 }
 size()
 return {
   size,
   update(n:number,code?:string,index=0){
     if(index!==lastIndex){
       if(emblem){group.remove(emblem);dispose(emblem)}
       emblem=bezel(group,index);lastIndex=index;rim.color.set(editions[index].edge)
     }
     faces.forEach((mat,i)=>{
       const tex=new T.CanvasTexture(face(n,i===1,code,true,index))
       tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())
       mat.uniforms.printMap.value?.dispose();mat.uniforms.printMap.value=tex
     })
   },
   render(rx:number,ry:number,rz:number,shine:number){
     group.rotation.set(rx,ry,rz,'ZXY')
     faces.forEach(mat=>mat.uniforms.shine.value=shine)
     renderer.render(scene,camera)
   },
   destroy(){
     dispose(group)
     for(const mat of faces)mat.uniforms.printMap.value?.dispose()
     env.dispose();renderer.dispose()
   }
 }
}
