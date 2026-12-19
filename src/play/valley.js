'use strict';
// Paint a seamless panoramic sky at a fixed angular scale. The mountain
// ridgeline turns with the world and stays at infinity when the skater moves.
const alpineSky=document.createElement('canvas');
function paintSky(){
 const width=alpineSky.width=6144,h=alpineSky.height=896,sky=alpineSky.getContext('2d');
 let n=1673;
 const rand=()=>((n=n*16807%2147483647)/2147483647);
 const gradient=sky.createLinearGradient(0,70,0,555);
 for(const [t,c] of [[0,'#120f4e'],[.38,'#143576'],[.63,'#087faf'],[.85,'#74ceec'],[1,'#e5c6f5']])gradient.addColorStop(t,c);
 sky.fillStyle=gradient;sky.fillRect(0,0,width,h);
 sky.globalCompositeOperation='screen';
 for(let j=0;j<2;j++){
  const band=sky.createLinearGradient(0,0,0,165);
  band.addColorStop(0,'#47d5ff00');band.addColorStop(.86,j?'#75ffd977':'#ae7cfe6b');
  band.addColorStop(.92,j?'#3fffe599':'#e998fa78');band.addColorStop(1,'#3eeeff00');
  for(let x=0;x<width;x+=2){
   const a=x*TAU/width;
   const y=309+j*53+sin(a*6+j)*52+cos(a*10+j*.5)*30+cos(a*18)*12;
   sky.save();sky.translate(x,y-165);sky.transform(1,0,-.28,1,0,0);
   sky.globalAlpha=(.3+.6*rand())*(.55+.43*cos(a*5+j));
   sky.fillStyle=band;sky.fillRect(0,0,2.2,165);sky.restore()
  }
 }
 for(let j=0;j<2650;j++){
  const x=rand()*width,y=rand()*463,r=rand()**4*1.65+.45;
  sky.fillStyle='rgba(236,255,255,'+(.32+rand()*.65)+')';
  sky.beginPath();sky.arc(x,y,r,0,TAU);sky.fill();
  if(j%25===0){sky.fillRect(x-.75,y-r*4,1.5,r*8);sky.fillRect(x-r*3,y-.75,r*6,1.5)}
 }
 const mx=width*.5-371,my=342;
 const moon=sky.createRadialGradient(mx,my,21,mx,my,104);
 moon.addColorStop(0,'#fffdeaa6');moon.addColorStop(1,'#ffffef00');sky.fillStyle=moon;sky.fillRect(mx-106,my-106,212,212);
 sky.fillStyle='#fffee4';sky.beginPath();sky.arc(mx,my,34,0,TAU);sky.fill();
 sky.globalCompositeOperation='source-over';
 function poly(pts,color){
  sky.fillStyle=color;sky.beginPath();
  for(let i=0;i<pts.length;i+=2)sky.lineTo(pts[i],pts[i+1]);
  sky.closePath();sky.fill()
 }
 for(let layer=0;layer<3;layer++){
  const step=[192,256,128][layer],color=['#7d8bd3','#566eb9','#788fca'][layer];
  const ridge=Array.from({length:width/step},(_,i)=>[i*step+rand()*38,427+layer*39-rand()*(layer===2?66:104)]);
  for(let i=-1;i<ridge.length+1;i++){
   let [x,y]=ridge[(i+ridge.length)%ridge.length];
   if(i<0)x-=width;if(i>=ridge.length)x+=width;
   const w=step*1.01,dy=563-y;
   poly([x-w,563,x-w*.53,y+dy*.44,x-w*.39,y+dy*.41,x,y,x+w*.29,y+dy*.32,x+w*.38,y+dy*.30,x+w,563],color);
   poly([x-w,563,x,y,x-w*.06,y+dy*.35,x-w*.23,y+dy*.45,x-w*.17,y+dy*.54,x-w*.6,563],layer===2?'#adc9ef':'#b7d4fb');
   poly([x-w*.45,y+dy*.425,x-w*.16,y+dy*.11,x-w*.1,y+dy*.14,x,y,x+w*.29,y+dy*.32,x+w*.38,y+dy*.30,x+w*.55,y+dy*.55,x+w*.21,y+dy*.39,x+w*.25,y+dy*.53,x+w*.07,y+dy*.25,x-w*.13,y+dy*.46,x-w*.1,y+dy*.26],layer===2?'#cbe5ff':'#ffeefe')
  }
 }
 const haze=sky.createLinearGradient(0,452,0,560);haze.addColorStop(0,'#adcffa00');haze.addColorStop(1,'#b9d4fa');
 sky.fillStyle=haze;sky.fillRect(0,452,width,h-452);
 // Distant ridges and frost-covered tree lines sit below the mountains,
 // visible from the jump crests and through gaps in the perimeter pines.
 for(let layer=0;layer<5;layer++){
  const edge=x=>{
   const a=x*TAU/width;
   return 534+layer*51+29*sin(7*a+layer*2.1)+17*cos(13*a+layer)+5*sin(35*a)
  };
  const mist=sky.createLinearGradient(0,edge(0)-30,0,620+layer*50);
  const tint=['#94acd9','#829ccb','#748dc3','#6685bd','#5676ad'][layer];
  mist.addColorStop(0,tint);mist.addColorStop(1,'#c8e7ff');
  sky.beginPath();sky.moveTo(0,h);
  for(let x=0;x<=width;x+=4)sky.lineTo(x,edge(x));
  sky.lineTo(width,h);sky.closePath();sky.fillStyle=mist;sky.fill();
  for(let x=0;x<width;x+=2+layer*.72){
   const y=edge(x),size=3+rand()*(6+layer*5);
   poly([x-size*.27,y+2,x,y-size,x+size*.27,y+2],tint);
   if(rand()<.07){
    sky.fillStyle='#ffefc7';sky.fillRect(x,y+rand()*14+5,2.1,1.55)
   }
  }
 }
}
function drawSky(){
 const s=cam.f*TAU/alpineSky.width,sw=s*alpineSky.width;
 let x=cam.mx-sw/2-cam.yaw*cam.f;x=(x%sw+sw)%sw-sw;
 for(;x<W;x+=sw)ctx.drawImage(alpineSky,x-.6,cam.horizon-544*s,sw+1.2,alpineSky.height*s);
 ctx.fillStyle='#b9d4fa';ctx.fillRect(0,cam.horizon+351*s,W,H)
}

// A static, textured height mesh shares its samples with the physics grid.
// Render the snow in one draw and overlay the original illustrated cast.
let paintSlope;
function initValley(){
 paintSky();
 const terrainCanvas=document.createElement('canvas');
 let gpu;
 try{gpu=makeTerrainGPU(terrainCanvas)}catch(e){console.warn('Using software terrain',e.message)}
 let cpu;
 paintSlope=()=>{
  drawSky();
  if(gpu&&gpu())return;
  cpu??=softwareTerrain();
  cpu()
 }
}
function makeTerrainGPU(canvas){
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,preserveDrawingBuffer:false});
 if(!gl)return null;
 const program=gl.createProgram();
 const shader=(type,src)=>{
  const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
  gl.attachShader(program,sh)
 };
 shader(gl.VERTEX_SHADER,`#version 300 es
 in vec4 point;
 uniform vec4 view, screen, projection;
 uniform float farDepth;
 uniform vec2 span;
 out vec2 uv;
 out float shade;
 out float distanceFromPlayer;
 void main(){
   vec2 v=point.xy-view.xy;
   float along=dot(v,view.zw);
   float across=dot(v,vec2(view.w,-view.z));
   float depth=projection.y+along;
   float height=along<0.?min(point.z,projection.w-along*.285):point.z;
   vec2 pixel=screen.zw*depth+projection.x*vec2(across,projection.z-height);
   vec2 clip=pixel/screen.xy*2.0-depth;
   // Map depths from 1 m to the moving far plane onto [-w, w].
   float clipZ=depth-2.0*(farDepth-depth)/(farDepth-1.0);
   gl_Position=vec4(clip.x,-clip.y,clipZ,depth);
   uv=vec2(.5)+point.xy/span*vec2(1.,-1.);
   shade=point.w;
   distanceFromPlayer=along;
 }`);
 shader(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 in vec2 uv;
 in float shade;
 in float distanceFromPlayer;
 uniform sampler2D snow;
 out vec4 color;
 void main(){
   vec3 c=texture(snow,uv).rgb+vec3(.84,.70,.37)*shade;
   float fog=smoothstep(17.,93.,distanceFromPlayer)*.87;
   color=vec4(mix(c,vec3(.72,.83,.98),fog),1.);
 }`);
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 const uniform=name=>gl.getUniformLocation(program,name);
 const view=uniform('view'),screen=uniform('screen'),projection=uniform('projection');
 const farDepth=uniform('farDepth');
 gl.uniform2f(uniform('span'),GW,GH);
 const data=new Float32Array((GW+1)*(GH+1)*4);
 const indices=new Uint16Array(GW*GH*6);
 let t=0,j=0;
 for(let b=0;b<=GH;b++)for(let a=0;a<=GW;a++){
  const x=a-GW/2,z=b-GH/2,y=elevation(x,z);
  const sx=(elevation(x+.6,z)-elevation(x-.6,z))/1.2,sz=(elevation(x,z+.6)-elevation(x,z-.6))/1.2;
  data[t++]=x;data[t++]=z;data[t++]=y;
  data[t++]=clamp(.39*sx-.47*sz-.31*(sx*sx+sz*sz)+.011*y,-.49,.36);
  if(a<GW&&b<GH){
   const i=a+b*(GW+1);
   indices[j++]=i;indices[j++]=i+1;indices[j++]=i+GW+1;
   indices[j++]=i+GW+1;indices[j++]=i+1;indices[j++]=i+GW+2
  }
 }
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 const loc=gl.getAttribLocation(program,'point');
 gl.vertexAttribPointer(loc,4,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(loc);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
 gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ground);
 gl.generateMipmap(gl.TEXTURE_2D);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
 if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,4);
 gl.enable(gl.DEPTH_TEST);
 canvas.addEventListener('webglcontextrestored',()=>{const draw=softwareTerrain();paintSlope=()=>{drawSky();draw()}});
 return ()=>{
  if(gl.isContextLost())return false;
  const down=Math.min(pixel,1.3,sqrt(1900000/(W*H)));
  const w=Math.round(W*down),h=Math.round(H*down);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h)}
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform4f(view,cam.x,cam.z,cam.fx,cam.fz);
  gl.uniform4f(screen,W,H,cam.mx,cam.horizon);
  gl.uniform4f(projection,cam.f,cam.back,cam.eye,cam.base);
  gl.uniform1f(farDepth,cam.far);
  gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
  ctx.drawImage(canvas,0,0,W,H);
  return true
 }
}

// Browsers without WebGL can still orbit. Fill vertical strips from near
// to far so closer snow banks hide the far side of each slope.
function softwareTerrain(){
 const canvas=document.createElement('canvas'),out=canvas.getContext('2d');
 const tex=G.getImageData(0,0,ground.width,ground.height).data;
 let buf;
 return ()=>{
  const ratio=Math.min(1,sqrt(820000/(W*H))),w=Math.round(W*ratio),h=Math.round(H*ratio);
  if(canvas.width!==w||canvas.height!==h||!buf){
   canvas.width=w;canvas.height=h;buf=out.createImageData(w,h)
  }
  const rgba=buf.data;rgba.fill(0);
  const f=cam.f*ratio,mid=cam.mx*ratio,sky=cam.horizon*ratio;
  const x0=cam.x-cam.back*cam.fx,z0=cam.z-cam.back*cam.fz;
  for(let i=0;i<w;i++){
   const side=(i-mid)/f,dx=cam.fx+side*cam.rx,dz=cam.fz+side*cam.rz;
   let top=h,last=h,prev=2;
   for(let d=2;d<cam.far;d+=Math.max(.21,d*.019)){
    const x=x0+d*dx,z=z0+d*dz;
    if(abs(x)>=GW/2||abs(z)>=GH/2){last=h;prev=d;continue}
    const y=onGround(x,z,d),row=sky+(cam.eye-y)*f/d;
    if(row<top&&row<last){
     const yx=elevation(x+.5,z)-elevation(x-.5,z),yz=elevation(x,z+.5)-elevation(x,z-.5);
     const shade=clamp(yx*.39-yz*.47-.31*(yx*yx+yz*yz)+.011*y,-.49,.36);
     const fog=clamp((d-cam.back-18)/90,0,.88);
     for(let py=Math.min(top,Math.floor(last))-1;py>=Math.max(0,Math.floor(row));py--){
      const v=d+(prev-d)*(py-row)/(last-row);
      const u=Math.floor((GW*.5+x0+v*dx)*scale),b=Math.floor((GH*.5-z0-v*dz)*scale);
      const n=(u+b*ground.width)*4,l=(py*w+i)*4;
      rgba[l]=(tex[n]+shade*211)*(1-fog)+fog*184;
      rgba[l+1]=(tex[n+1]+shade*179)*(1-fog)+fog*212;
      rgba[l+2]=(tex[n+2]+shade*94)*(1-fog)+fog*250;rgba[l+3]=255
     }
     top=Math.floor(row)
    }
    prev=d;last=row
   }
  }
  out.putImageData(buf,0,0);ctx.drawImage(canvas,0,0,W,H)
 }
}
