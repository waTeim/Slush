'use strict';
// Perspective renderer. The scene is in metres; round surfaces and
// jointed characters use projected silhouettes with hand-drawn cel shading.
const $=id=>document.getElementById(id),arena=$('arena'),ctx=arena.getContext('2d',{alpha:false});
const snow=$('snow'),air=snow.getContext('2d'),cover=$('cover'),bg=new Image(),atlas=new Image();
atlas.src=document.getElementById('villageAsset').src;
bg.src=document.getElementById('marketAsset').src;
let W=1,H=1,F=1,pixel=1,cam={},clock=0,zlist=[],fx=[],splat=0,markTime=0;
const ink='#101735',deep='#304478',gold='#ffcf45',white='#fff8eb';
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const snowflakes=Array.from({length:175},()=>[Math.random(),Math.random(),Math.random(),Math.random()*TAU]);
function resize(){
 W=innerWidth;H=innerHeight;pixel=Math.max(.75,Math.min(devicePixelRatio||1,1.8,sqrt(2800000/W/H)));
 for(const c of [arena,snow]){c.width=W*pixel;c.height=H*pixel;let o=c.getContext('2d');o.setTransform(pixel,0,0,pixel,0,0);o.lineJoin=o.lineCap='round'}
 F=Math.min(H/36,Math.max(H/50,W/40));
}
resize();
function flakes(t,menu=false){
 air.clearRect(0,0,W,H);if(reduce)return;
 for(let i=0;i<(menu?158:82);i++){
  const [x,y,z,o]=snowflakes[i],a=(x*W+(2+z*15)*t+sin(t*.74+o)*9+W)%(W+12)-6;
  const b=(y*H+(17+z*z*57)*t)%(H+14)-7;
  air.fillStyle='rgba(255,255,255,'+(.3+z*.52)+')';air.beginPath();air.arc(a,b,.48+z*z*(menu?2.3:1.55),0,TAU);air.fill();
 }
}
function fill(c,s,w){
 if(c){ctx.fillStyle=c;ctx.fill()}
 if(s&&w>0){ctx.lineWidth=w;ctx.strokeStyle=s;ctx.stroke()}
}
function oval(x,y,r,h,c,s,w=1,a=0){
 ctx.beginPath();ctx.ellipse(x,y,Math.max(0,r),Math.max(0,h),a,0,TAU);fill(c,s,w);
}
function dot(x,y,r,c,s,w){oval(x,y,r,r,c,s,w)}
function shape(coords,c,s,w=1,close=true){
 ctx.beginPath();ctx.moveTo(coords[0],coords[1]);for(let i=2;i<coords.length;i+=2)ctx.lineTo(coords[i],coords[i+1]);
 if(close)ctx.closePath();fill(c,s,w);
}
function line(x,y,u,v,c,w){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);fill(null,c,w)}
function grad(y,h,...colors){
 const gr=ctx.createLinearGradient(0,y,0,h);colors.forEach((c,i)=>gr.addColorStop(i/(colors.length-1),c));return gr
}
function glow(x,y,r,c){
 const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c);g.addColorStop(1,'rgba(255,177,58,0)');dot(x,y,r,g)
}
function star(x,y,r,n,c,s,w=1,a=-Math.PI/2){
 const xy=[];for(let i=0;i<2*n;i++){let rad=r*(i%2?.46:1),v=a+i*Math.PI/n;xy.push(x+rad*cos(v),y+rad*sin(v))}
 shape(xy,c,s,w)
}

// Orbit at the same damped bearing as the physical skater. Off-axis
// perspective keeps verticals upright and gives the road most of the view.
let zoom=1;
function pose(x,y,z){
 const dx=x-cam.x,dz=z-cam.z,d=cam.back+dx*cam.fx+dz*cam.fz;
 const k=cam.f/Math.max(1,d);
 return {x:cam.mx+(dx*cam.rx+dz*cam.rz)*k,y:cam.horizon+(cam.eye-y)*k,k,d}
}
function camera(g){
 const p=localBody(g),shake=reduce?0:splat*3;
 const f=Math.min(.93*H,Math.max(.7*H,W*.84));
 const floor=elevation(p.x,p.z);
 const horizon=H*(.233-.004*clamp(g.floor??floor,0,14))+cos(clock*81)*shake;
 const my=H*.696+cos(clock*81)*shake;
 // Keep airborne motion visible against the ground and ease over crests.
 const base=floor+clamp(((g.floor??floor)+(g.lift??floor))*.5-floor,-1.15,6.1);
 // Start 30% farther back. The player's zoom scales the follow distance,
 // including the extra room needed when several skaters merge.
 const distanceScale=1.3/zoom;
 let back=(20+(g.pull??.2))*distanceScale;
 if(p.crew){
  // Let each added head fill more of the frame. A fixed cap would
  // zoom out by exactly as much as the giant grows.
  const extra=p.crew.length-2,unit=scaleOf(p);
  const pixelsPerUnit=Math.min(H*(1/7+.005*extra),W*(.2+.01*extra));
  // At the closest zoom, still fit the crew and their hats on a leap.
  const fit=Math.max(f*unit/pixelsPerUnit,f*(p.y-base+headY(p)+1.05*unit)/(.63*H));
  back=Math.max(back,fit*Math.max(1,distanceScale))
 }
 // Widen the view as the sky darkens to frame the crown and incoming gifts.
 if(g.storm)back*=1+.22*stormLight(g);
 const k=f/back;
 // Keep terrain under the scenery drawn up to 97 m ahead of the player.
 cam={...basis(g.yaw),yaw:g.yaw,x:p.x,z:p.z,y:floor,f,back,far:back+100,k,base,
  mx:W*.5+sin(clock*92)*shake,my,horizon,eye:base+(my-horizon)/k}
}
function onGround(x,z,depth){
 const h=elevation(x,z);
 // Slice the back of a ridge away when the boom passes through it.
 return depth<cam.back?Math.min(h,cam.base+(cam.back-depth)*.285):h
}
// Return the highest ridge in front of a sprite in screen pixels. Clip the
// base of a distant tree while leaving its crown visible over the skyline.
function ridgeLine(p){
 if(p.d<cam.back+2)return Infinity;
 const slope=(p.x-cam.mx)/cam.f,dx=cam.fx+slope*cam.rx,dz=cam.fz+slope*cam.rz;
 const x=cam.x-cam.back*cam.fx,z=cam.z-cam.back*cam.fz;
 let bottom=H+200;
 for(let d=cam.back;d<p.d-1.1;d+=1.15){
  const h=elevation(x+dx*d,z+dz*d);
  bottom=Math.min(bottom,cam.horizon+(cam.eye-h)*cam.f/d)
 }
 return bottom
}
function inView(p,pad=2){
 const r=p.k*pad;
 return p.d>3&&p.x+r>=0&&p.x-r<W&&p.y+r>=0&&p.y-r<H
}
function queue(x,y,z,r,draw,off=0){
 const p=pose(x,y,z);if(!inView(p,r))return;
 const cut=ridgeLine(p);if(p.y-p.k*r>cut)return;
 zlist.push({d:p.d+off,draw,p,cut})
}
let seed=14256;
const random=()=>((seed=seed*16807%2147483647)/2147483647);
function floorShape(x,z,r){
 ctx.beginPath();
 const at=pose(x,elevation(x,z),z);
 if(!inView(at,r+1)||at.d<r+2||at.y>ridgeLine(at)+r*at.k*.24)return;
 for(let i=0;i<32;i++){
  const t=i*TAU/32,a=x+r*cos(t),b=z+r*sin(t),p=pose(a,elevation(a,b),b);
  ctx.lineTo(p.x,p.y)
 }
 ctx.closePath()
}
const ground=document.createElement('canvas'),G=ground.getContext('2d',{alpha:false});
const GW=2*BOUND_X+32,GH=2*BOUND_Z+28,scale=15;
// Paint snow, packed lanes, the river and individual ice scratches once.
function terrain(){
 ground.width=GW*scale;ground.height=GH*scale;
 G.setTransform(scale,0,0,-scale,ground.width/2,ground.height/2);G.lineCap='round';
 G.fillStyle='#9ebbe9';G.fillRect(-GW/2,-GH/2,GW,GH);
 function disc(x,z,w,h,c,a=0){
  G.beginPath();G.ellipse(x,z,w,h,a,0,TAU);G.fillStyle=c;G.fill()
 }
 function pool(x,z,w,color){
  const grad=G.createRadialGradient(x,z,0,x,z,w);grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');disc(x,z,w,w,grad)
 }
 const sheet=G.createLinearGradient(0,-BOUND_Z,0,BOUND_Z);
 sheet.addColorStop(0,'#bbd4fb');sheet.addColorStop(.45,'#a6bff3');sheet.addColorStop(1,'#839ee2');
 G.fillStyle=sheet;G.fillRect(-BOUND_X,-BOUND_Z,2*BOUND_X,2*BOUND_Z);
 for(const [i,s] of zones.entries())pool(s.x,s.z,66,['#cfdeff','#8de3ea','#b193dd','#64bbf3','#ffbddc'][i]);
 for(let i=0;i<1570;i++)pool((random()*2-1)*BOUND_X,(random()*2-1)*BOUND_Z,2+random()*8,i%3?'#ffffff54':'#586ed132');
 function path(a,b,col,w,off=0){
  const dx=b.x-a.x,dz=b.z-a.z,d=hypot(dx,dz);
  G.beginPath();G.moveTo(a.x+off*dz/d,a.z-off*dx/d);G.lineTo(b.x+off*dz/d,b.z-off*dx/d);G.strokeStyle=col;G.lineWidth=w;G.stroke()
 }
 for(const [w,col] of [[7.5,'#7182c163'],[7.18,'#e1efff'],[6.5,'#b5c8f2'],[5.6,'#d4dafa']])
 for(const [a,b] of roads)path(a,b,col,w*1.2);
 for(const [a,b] of roads){
  for(const d of [-2.57,2.57]){path(a,b,'#879acf83',.18,d);path(a,b,'#f9f8ffba',.1,d+.14)}
  for(let n=0;n<1;n+=.042){
   const x=a.x+(b.x-a.x)*n,z=a.z+(b.z-a.z)*n;
   for(let j=0;j<5;j++)disc(x+random()*3-1.5,z+random()*3-1.5,.13+random()*.44,.17,'#8fa0d739')
  }
 }
 for(const s of zones){
  disc(s.x,s.z,9.7,9.7,'#879ed22e');disc(s.x,s.z,9.42,9.42,'#e1ecff99');disc(s.x,s.z,9,9,'#aebded63');
  for(let i=0;i<44;i++){const a=i*TAU/44;disc(s.x+8.2*sin(a),s.z+8.2*cos(a),.43,.21,'#dee9ffce',-a)}
 }
 for(let i=0;i<15700;i++){
  const x=(random()*2-1)*BOUND_X,z=(random()*2-1)*BOUND_Z,r=random()**3*.85+.05;
  disc(x,z,r,.37*r,'#5c74c333');disc(x,z+.1*r,r*.92,.34*r,'#f1f6ff8c');
  if(i%9===0)disc(x+r,z-.24,r*.4,r*.2,'#f6f8ffa8')
 }
 function iceShape(d){
  G.beginPath();
  for(const s of [-1,1])for(let i=-380;i<=380;i++){const z=i*.25*s;G.lineTo(river(z)-s*(4.8+d),z)}
  G.closePath();
  for(const [x,z,w,h] of icePonds){G.moveTo(x+w+d,z);G.ellipse(x,z,w+d,h+d,0,0,-TAU,true)}
 }
 for(const [d,c] of [[.9,'#879bd7'],[.73,'#ffffff'],[.28,'#96c2ed'],[.09,'#567ac9']]){iceShape(d);G.fillStyle=c;G.fill()}
 G.save();iceShape(0);G.clip();
 const ice=G.createLinearGradient(-18,-50,29,30);
 for(const [n,c] of ['#3265b8','#61befb','#83e8f8','#467acf','#40afd9','#3d73cd'].entries())ice.addColorStop(n/5,c);
 G.fillStyle=ice;G.fillRect(-BOUND_X,-BOUND_Z,2*BOUND_X,2*BOUND_Z);
 for(let j=0;j<6000;j++){
  const x=random()*170-78,z=random()*180-90,r=random()**5*2+.08;
  disc(x,z,r,.055+r*.02,j%3?'#e2fffe69':'#2b68ad68',.41)
 }
 for(let j=0;j<180;j++){
  const x=random()*116-29,z=random()*180-90;
  G.beginPath();G.arc(x,z,2+random()*13,0,1+random()*2);G.strokeStyle='#ceffff56';G.lineWidth=.062;G.stroke()
 }
 G.restore();
 for(const [x,z,w,h] of icePonds){
  G.beginPath();G.ellipse(x,z,w-.13,h-.14,0,0,TAU);G.strokeStyle='#e1ffffa1';G.lineWidth=.23;G.stroke()
 }
 G.strokeStyle='#ffedb7';G.lineWidth=.21;G.strokeRect(-BOUND_X,-BOUND_Z,2*BOUND_X,2*BOUND_Z);
 bakeHills()
}
// The map, terrain mesh and collision surface use the same takeoff lanes.
const overhead=document.createElement('canvas');
function bakeHills(){
 for(const j of jumps){
  G.save();G.translate(j.x,j.z);G.rotate(Math.atan2(j.dz,j.dx));
  const pad=(x,y,w,h,c)=>{G.fillStyle=c;G.fillRect(x,y,w,h)};
  pad(-3.1,-2.85,6.2,5.7,'#4064ae70');
  pad(-3.1,-2.68,6.2,5.36,'#efffff');
  pad(-3,-2.54,6,5.08,'#167999');
  pad(-3,-2.18,6,4.36,'#22c8be');
  for(let i=-3;i<3;i+=.6)for(const s of [-1,1])pad(i,s*2.36-.17,.32,.34,'#dcffff');
  for(let i=-2.55;i<2;i+=1.8){
   G.beginPath();G.moveTo(i,-1.66);G.lineTo(i+1.02,0);G.lineTo(i,1.66);
   G.strokeStyle='#176184';G.lineWidth=.94;G.stroke();
   G.strokeStyle='#fffbd0';G.lineWidth=.61;G.stroke()
  }
  G.restore()
 }
 overhead.width=1080;overhead.height=900;
 overhead.getContext('2d').drawImage(ground,16*scale,14*scale,2*BOUND_X*scale,2*BOUND_Z*scale,0,0,1080,900);
 initValley()
}
const borders=[];
for(let i=-BOUND_X-8;i<BOUND_X+9;i+=3.75)for(let n of [-1,1])borders.push({x:i,z:n*(BOUND_Z+4+random()*4),k:4,w:7+random()*4});
for(let i=-BOUND_Z-2;i<BOUND_Z+3;i+=3.75)for(let n of [-1,1])borders.push({x:n*(BOUND_X+4+random()*3),z:i,k:4,w:7+random()*4});
function shadow(p,w,alpha=.32){
 if(inView(p,w/p.k)&&p.y<ridgeLine(p)+2)oval(p.x,p.y,w,w*clamp((cam.eye-cam.y)/p.d,.11,.64),'rgba(34,41,109,'+alpha+')')
}
function drawShadow(x,z,r,opacity=.29){const p=pose(x,elevation(x,z),z);shadow(p,r*p.k,opacity)}
const heights=[1,1,1.98,1,1.17,1.11,.90,1,1.08,.93,1.03,1.17];
const tiles=[[22,12,334,350],[382,4,332,355],[809,0,190,360],[1094,16,347,344],
 [30,366,301,352],[384,364,312,354],[722,380,345,319],[1094,360,338,349],
 [34,724,294,343],[367,752,327,302],[730,722,349,355],[1091,723,347,354]];
function frostMarks(o,x,y,w,h,selected){
 const k=w/o.w;
 // Persistent snow splats expand on impact, then slide off the roof.
 for(let i=0;i<o.frost;i++){
  const cx=x+w*(i===0?-.12:.13),cy=y-h*(i===0?.3:.49);
  const r=Math.min(w*.174,k*1.02)*(1+(reduce?0:o.tremor*1.7));
  ctx.save();ctx.translate(cx,cy);ctx.rotate(i===0?-.23:.21);
  ctx.beginPath();
  for(let t=0;t<40;t++){
   const a=t*TAU/40,v=r*(.8+.17*sin(6*a)+.115*cos(4*a));
   ctx.lineTo(cos(a)*v*1.2,sin(a)*v)
  }
  ctx.closePath();fill('#c4eaff','#3c679d',1.3);
  oval(0,-r*.16,r*.83,r*.56,'#fbffff');
  dot(r*.82,-r*.74,.17*r,'white','#84bafa',.8);
  dot(-r*.95,-r*.46,.13*r,'white','#84bafa',.8);
  ctx.restore()
 }
 if(!selected&&!o.frost)return;
 // Keep the meter on the visible part of tall buildings below the HUD.
 const r=clamp(k*.24,4,7),v=Math.max(y-h*.81-1.5*r,Math.min(118,y-h*.2));
 ctx.beginPath();ctx.roundRect(x-5.1*r,v-1.66*r,r*10.2,r*3.32,r*1.6);
 fill('#091a39f2',o.thaw?'#a7bcdc':selected?'#70f9ff':'#e5f7ff',1.5);
 if(o.thaw>0){
  const left=x-3.6*r;
  line(left,v,x+3.6*r,v,'#485572',r);
  line(left,v,left+7.2*r*(1-o.thaw/6),v,'#a8defa',r)
 }else for(let i=0;i<3;i++)dot(x+(i-1)*r*2.85,v,r*.91,i<o.frost?'#ffdc53':'#36527b',i<o.frost?'#fffae3':'#9fcef9',1.1)
}
function prop(o,p,g){
 const body=localBody(g);
 let k=o.k,w=o.w*p.k,h=w*heights[k],x=p.x,y=p.y;
 const near=p.d<cam.back+.35&&Math.abs(x-cam.mx)<w*.54+cam.k*(radius(body)+.65)&&y-h*.84<cam.my+cam.k*.65;
 if(o.down){
  if(k===11)return;
  oval(x,y,w*.35,w*.118,'#7477ac66');
  for(let i=0;i<7;i++){
   let a=i*7+o.x;
   const u=x+w*sin(a)*.31,v=y+w*cos(a)*.114;
   shape([u-w*.045,v,u+w*.05,v-w*.07,u+w*.076,v],i%2?'#6777aa':'#e0e8ff')
  }
  return
 }
 if(o.tremor>0&&!reduce){
  x+=p.k*o.tremor*.77*sin(55*o.tremor);y-=p.k*o.tremor*.95
 }
 const fog=clamp((p.d-cam.back-24)/72);
 const opacity=ctx.globalAlpha*(near?.13:1)*clamp((p.d/cam.back-.42)/.27)*(1-fog*.92);
 if(opacity<.034)return;
 ctx.save();ctx.globalAlpha=opacity;
 if(k===11||k===5||k===2||k===6)glow(x,y,w*(k===11?1.45:.93),'#ffdb7bba');
 ctx.translate(x,y);ctx.scale(o.flip||1,1);
 if(atlas.naturalWidth)ctx.drawImage(atlas,...tiles[k],-w*.5,-h*.84,w,h);
 else oval(0,-h*.27,w*.4,h*.45,'#167897',ink,1);
 if(k===5||k===2){
  const a=.24+.17*sin(clock*4+o.x);glow(0,-h*.72,w*.32,'rgba(255,238,120,'+a+')')
 }
 ctx.restore();
 if(near)return;
 if(o.need&&canPack(o)&&p.d<cam.back+40)frostMarks(o,x,y,w,h,g.aim===o);
 if(!o.need||distance(o,body)>o.r+5)return;
 const locked=!canSmash(body,o);
 const risk=solid(o)&&level(body)>1&&!body.shielded&&(locked||!softened(o));
 if(!risk&&!locked)return;
 const a=clamp(cam.k*.62,12,16);
 const ly=y-Math.min(h*.78,cam.k*3.65);
 if(abs(x-cam.mx)<cam.k*2.05&&abs(ly-cam.my+cam.k*1.2)<cam.k*2.3)return;
 const label=(locked?'L'+o.need:'')+(locked&&risk?'  ':'')+(risk?'−1':'');
 const badgeW=a*(locked&&risk?4.55:2.38);
 ctx.beginPath();ctx.roundRect(x-badgeW/2,ly-a*.86,badgeW,1.72*a,6);
 fill(risk?'#a11a36fa':'#162343ef',risk?'#ffdbaf':'#fff5cf',1.6);
 ctx.fillStyle=white;ctx.font='italic 900 '+a+'px Arial';ctx.textAlign='center';ctx.fillText(label,x,ly+a*.32);
}
function beacon(s){
 const floor=elevation(s.x,s.z),p=pose(s.x,floor,s.z),k=p.k;
 if(!inView(p,4))return;
 floorShape(s.x,s.z,2.5);fill(s.taken?'#40ffdb53':'#fcb62e50',s.taken?'#27bcb8':'#fff5b0',3);
 floorShape(s.x,s.z,2.22);fill(null,s.taken?'#f0fffe':'#d98731',1.4);
 if(s.taken)return;
 queue(s.x,floor+1.6,s.z,3,a=>{
  const x=a.x,y=a.y+sin(clock*3)*k*.23;
  glow(x,y,k*2.32,'#ffe56b');star(x,y,k*1.17,5,'#ffbf19',ink,2.8);
  star(x,y,k*.969,5,'#fff470','#fffcec',1.6);
  star(x-k*.27,y-k*.31,k*.43,4,'white');
  for(let i=0;i<6;i++){let v=clock*.91+i*TAU/6;star(x+k*1.51*sin(v),y+k*.62*cos(v),k*.16,4,'#fff8a2','#b9772a',.72)}
 })
}
function jumpFlags(){
 for(const j of jumps){
  const pt=pose(j.x,elevation(j.x,j.z),j.z);
  if(pt.x<-5*cam.k||pt.x>W+5*cam.k||pt.y<-5*cam.k||pt.y>H+6*cam.k)continue;
  for(const side of [-1,1]){
   const x=j.x+side*j.dz*3.06,z=j.z-side*j.dx*3.06,h=elevation(x,z);
   queue(x,h,z,3,p=>{
    const k=p.k,top=p.y-1.92*k;
    line(p.x,p.y,p.x,top,ink,.16*k);line(p.x,p.y,p.x,top,white,.085*k);
    for(let i=0;i<4;i++)line(p.x,p.y-k*(.14+.37*i),p.x,p.y-k*(.29+.37*i),'#ff3447',k*.083);
    const tip=p.x+k*side*(.94+.1*sin(clock*6+x));
    shape([p.x,top,tip,top+.3*k,p.x,top+.69*k],'#f53252',ink,k*.067);
    dot(p.x,top-.04*k,.12*k,gold,ink,.05*k)
   })
  }
 }
}
function speedBadge(x,y,r){
 ctx.save();ctx.translate(x,y);ctx.scale(r,r);
 dot(0,0,1,'#0a2c60','#75fffb',.13);
 for(const offset of [-.48,.08]){
  shape([offset-.21,-.5,offset+.15,-.5,offset+.52,0,offset+.15,.5,offset-.21,.5,offset+.13,0],'#94fffa')
 }
 ctx.restore()
}
function streetGift(o){
 if(o.down)return;
 const x=o.x,z=o.z,h=elevation(x,z),q=pose(x,h,z),speed=o.power==='turbo';
 if(!inView(q,4)||q.d>cam.back+64)return;
 floorShape(x,z,1.38+.11*sin(clock*3+x));fill('#22ffcd74','#f3ffec',2.2);
 floorShape(x,z,1.19);fill(null,'#078377',1.5);
 const y=h+.24+.17*sin(clock*3+x);
 queue(x,y,z,4,p=>{
  const k=p.k;
  ctx.save();ctx.globalAlpha=clamp((cam.back+64-p.d)/26);
  glow(p.x,p.y-.8*k,k*2.35,speed?'#68ffffcf':'#fff676cd');
  box(x,y,z,1.66,1.5,clock*.75+x,speed?'#2265ff':'#ffb619',speed?'#8effff':'#19ffe8');
  const v=p.y-2.4*k;
  const plus=(color,w)=>{line(p.x-.34*k,v,p.x+.34*k,v,color,w);line(p.x,v-.34*k,p.x,v+.34*k,color,w)};
  if(speed)speedBadge(p.x,v,clamp(.57*k,7,32));
  else{plus('#084664',.42*k);plus('#72ffcb',.24*k)}
  for(let i=0;i<5;i++){
   const a=clock*1.2+i*TAU/5;
   star(p.x+1.2*k*sin(a),p.y-.69*k+.86*k*cos(a),k*(.14+.04*sin(a*3)),4,'#fffec2','#e08e25',.84)
  }
  ctx.restore()
 })
}
// A dark, faceted lump with ember seams and an X. No bow or box silhouette.
function coal(q){
 const p=pose(q.x,q.y+.66,q.z),r=p.k*.69;
 glow(p.x,p.y,2*r,'#ff5616c4');
 ctx.save();ctx.translate(p.x,p.y);ctx.rotate(.45*sin(8*clock+q.x));
 ctx.scale(r,r);
 shape([-1,-.25,-.58,-.97,.36,-.87,.97,-.39,.82,.55,.14,1,-.85,.56],'#242038',ink,.13);
 shape([-.92,-.29,-.56,-.9,.31,-.8,-.2,-.41],'#72637d');
 shape([.19,.83,.79,.48,.88,-.34,.48,.16],'#ae2033');
 for(const d of [-1,1]){
  line(-.38,d*.38,.38,-d*.38,'#ff3838',.32);line(-.38,d*.38,.38,-d*.38,'#ffde65',.13)
 }
 ctx.restore()
}
function lampSprite(x,y,k,angle){
 if(!atlas.naturalWidth)return;
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);
 glow(0,-1.67*k,k*1.14,'#ffdf56d9');
 ctx.drawImage(atlas,...tiles[11],-k*1.04,-2.22*k,2.08*k,2.26*k);
 ctx.restore()
}
// The sky and bolt sit behind the buildings. Weather uses simulation time,
// so the lightning, presents and snow freeze together when paused.
function stormLight(g){
 const age=g.time-g.storm.start;
 return clamp(Math.min(age/.45,(KING_TIME-age)/.65))
}
function stormSky(g){
 const s=g.storm,light=stormLight(g),t=reduce?0:g.time-s.start;
 ctx.save();ctx.globalAlpha=light;
 const night=ctx.createLinearGradient(0,0,0,H);
 night.addColorStop(0,'#06052bfa');night.addColorStop(.19,'#241059d9');
 night.addColorStop(.42,'#271567a8');night.addColorStop(1,'#18205852');
 ctx.fillStyle=night;ctx.fillRect(0,0,W,H);
 // Layers of violet cloud with a ribbon of polar light beneath them.
 const w=Math.max(110,W/8);
 for(let row=0;row<2;row++){
  const rim=row?'#433895':'#57e0ed';
  for(let i=-1;i<=Math.ceil(W/w)+1;i++){
   const x=(i+row*.45)*w+sin(t*.48+i*3)*w*.23;
   const y=H*(.028+cos(i*7.6+t*.54)*.033-row*.06);
   const r=H*(.068+.023*sin(13*i+row));
   oval(x,y,w*.86,r,rim+'55');
   oval(x,y-H*.008,w*.91,r,row?'#0c0739':'#221455')
  }
 }
 const bolt=s.bolt,age=bolt?g.time-bolt.time:Infinity;
 if(age<.58){
  const at=pose(bolt.x,elevation(bolt.x,bolt.z)+.35,bolt.z);
  if(at.d>3&&at.x>-W*.25&&at.x<1.25*W){
   const sign=bolt.n%2?1:-1;
   ctx.globalAlpha=light*clamp(1-age/.58);
   ctx.lineJoin='round';
   const branch=(x,y,dx,dy,n,width)=>{
    ctx.beginPath();ctx.moveTo(x,y);
    for(let i=1;i<=n;i++){
     const u=i/n,jitter=sin((i+bolt.n)*87.3)*H*.033*(i===n?0:1);
     ctx.lineTo(x+u*dx+jitter*width,y+u*dy)
    }
    for(const [color,size] of [['#704dff89',18],['#41cfffaa',8],['#edffff',3]]){
     ctx.strokeStyle=color;ctx.lineWidth=width*size*clamp(H/720,.7,1.6);ctx.stroke()
    }
   };
   const dx=sign*Math.min(.16*W,H*.28);
   branch(at.x,at.y,dx,-at.y-8,16,1);
   branch(at.x+dx*.5,at.y*.5-4,-dx*.7,-at.y*.38,8,.55);
   if(!reduce)glow(at.x,at.y,Math.min(at.k*10,H*.23),'#beefffc9')
  }
 }
 ctx.restore()
}
function royalBox(q,angle){
 const a=pose(q.x,q.y+.75,q.z),blue=q.power==='turbo';
 glow(a.x,a.y,a.k*2.7,blue?'#66ffffcf':'#ffcb4dd9');
 box(q.x,q.y,q.z,1.95,1.78,angle,blue?'#2458fb':'#ed1649',blue?'#8ffaff':'#ffe460');
 star(a.x,a.y,a.k*.35,4,white)
}
function fallingGifts(g){
 const s=g.storm;
 for(const d of s.falling){
  const u=clamp((g.time-s.start-d.born)/d.fall);
  const q={...d,y:elevation(d.x,d.z)+.27+33*(1-u*u)};
  floorShape(q.x,q.z,1.65);fill('#ffde503d',gold,1.8);
  queue(q.x,q.y,q.z,2.6,a=>{
   if(!reduce){
    const h=5*a.k;
    ctx.fillStyle=grad(a.y-h,a.y,'#ffe88b00','#fff59cbb');
    ctx.fillRect(a.x-a.k*.34,a.y-h,a.k*.68,h)
   }
   royalBox(q,reduce?0:d.born+u*3)
  })
 }
}
function stormSnow(g){
 const t=reduce?0:g.time-g.storm.start;
 ctx.save();ctx.globalAlpha=stormLight(g);
 // Windblown snow in two depths. Reuse the existing flakes as seeds.
 for(let j=0;j<(reduce?1:2);j++){
  ctx.fillStyle=j?'#fbfcffdb':'#9bf6ff9e';
  ctx.beginPath();
  for(const [a,b,v,angle] of snowflakes){
   const x=((a+.37*j+t*(.07+.08*v)+sin(t*2+angle)*.024)%1+1)%1;
   const y=(b+.43*j+t*(.28+j*.15+.27*v))%1;
   const r=.75+v*1.4+j*.35;
   ctx.moveTo(x*W+r,y*H);
   ctx.ellipse(x*W,y*H,r,r*(reduce?1:1.7+j*.5),-.42,0,TAU)
  }
  ctx.fill()
 }
 ctx.restore()
}
function kingCrown(x,y,size){
 ctx.save();ctx.translate(x,y);ctx.scale(size,size);ctx.rotate(-.08);
 glow(0,0,1.7,'#ffe74bb8');
 shape([-.87,-.43,-.37,-.08,0,-.73,.37,-.08,.87,-.43,.66,.38,-.66,.38],gold,ink,.095);
 shape([-.69,.09,.69,.09,.63,.3,-.63,.3],'#ff8b20');
 line(-.65,.07,.65,.07,'#fffdba',.072);
 for(const side of [-1,1])dot(side*.86,-.45,.125,'#ffffbd',ink,.055);
 star(0,-.69,.25,4,white,'#de7d0d',.05);
 shape([0,-.19,.16,.05,0,.28,-.16,.05],'#ff1857',ink,.046);
 ctx.restore()
}
function world(g){
 paintSlope();
 if(g.storm)stormSky(g);
 for(const a of g.patches){
  const pt=pose(a.x,elevation(a.x,a.z),a.z);
  if(!inView(pt)||pt.y>ridgeLine(pt)+2)continue;
  const k=pt.k;
  const t=g.time-a.t,r=a.r*k*(reduce?1:1+.3*clamp(1-t*4));
  ctx.globalAlpha=clamp((7-t)*1.5);
  oval(pt.x,pt.y+r*.13,r*1.02,r*.55,'#4473aa75');
  oval(pt.x,pt.y,r,r*.56,'#a5e4ff','#6694d0',1);
  oval(pt.x-r*.11,pt.y-r*.17,r*.81,r*.5,'white');
  dot(pt.x+r*.75,pt.y-r*.13,r*.28,'#f5fcff');
  dot(pt.x-r*.99,pt.y-r*.44,r*.11,white);
  ctx.globalAlpha=1
 }
 for(const tr of g.tracks){
  const age=clamp(1-(g.time-tr.t)/2.6),a=pose(tr.x,elevation(tr.x,tr.z),tr.z);
  if(!inView(a,tr.r)||a.y>ridgeLine(a)+2)continue;
  const k=a.k;
  ctx.globalAlpha=.31*age;
  oval(a.x,a.y,tr.r*k*.83,tr.r*k*.51,tr.ice?'#ddffff':'#526fbc');
  ctx.globalAlpha=1
 }
 for(const group of [borders,g.world])for(const o of group){
  if(o.k===9){streetGift(o);continue}
  const y=elevation(o.x,o.z),a=pose(o.x,y,o.z),w=a.k*o.w;
  if(a.d<cam.back*.42||a.d>cam.back+97||a.x<-w||a.x>W+w||a.y<-w||a.y>H+w*2)continue;
  if(!o.down&&a.y<H+15&&a.y<ridgeLine(a)+3){
   oval(a.x+w*.16,a.y+w*.065,w*.54,w*.213,'#263c873e',null,0,-.1);
   oval(a.x,a.y,w*.435,w*.21,'#29367944')
  }
  queue(o.x,y,o.z,o.w*1.95,q=>prop(o,q,g))
 }
 jumpFlags();
 for(const s of g.stars)beacon(s)
}
// Perspective-projected parcel faces and crossed ribbons.
function box(x,y,z,w,h,a,color,ribbon){
 const b=basis(a),pt=(i,j,k)=>{let p=pose(x+w*(i*b.rx+k*b.fx),y+h*j,z+w*(i*b.rz+k*b.fz));return [p.x,p.y]};
 const p=pose(x,y,z);if(p.d<1.45)return;
 const polygon=(v,c,s)=>shape(v.flat(),c,s,Math.max(.75,p.k*.023));
 const i=-Math.sign(b.rx*cam.fx+b.rz*cam.fz)*.5,j=-Math.sign(b.fx*cam.fx+b.fz*cam.fz)*.5;
 for(const axis of [0,1]){
  const f=(u,v)=>axis?pt(u,v,j):pt(i,v,u);
  function side(l,r,d,t,c,s){polygon([f(l,d),f(r,d),f(r,t),f(l,t)],c,s)}
  side(-.5,.5,0,1,color,ink);side(-.5,.5,0,.78,axis?'#1a0b4f22':'#1a0b4f58');side(-.5,.5,.76,.81,'#190e3a8a');side(-.085,.085,0,1,ribbon);
 }
 {
  const lid=(l,r,d,t,c,s)=>polygon([pt(l,1,d),pt(r,1,d),pt(r,1,t),pt(l,1,t)],c,s);
  lid(-.5,.5,-.5,.5,color,ink);lid(-.08,.08,-.5,.5,ribbon);lid(-.5,.5,-.08,.08,ribbon)
 }
 const top=pose(x,y+h,z);
 for(const s of [-1,1])oval(top.x+s*.13*w*p.k,top.y-.07*p.k*w,.17*p.k*w,.081*p.k*w,ribbon,'#6e342b',.018*w*p.k,-s*.48)
}

function iceBall(x,y,r,edge=true){
 dot(x,y,r,'#7799da',edge?ink:null,r*.035);
 ctx.save();ctx.clip();
 dot(x-r*.14,y-r*.21,r*1.09,'#bdcefa');
 dot(x-r*.27,y-r*.42,r*1.12,'#f5f6ff');
 oval(x-r*.36,y-r*.57,r*.42,r*.24,'#fffefa',null,0,-.35);
 if(r>14){
  for(let i=1;i<16;i++){const a=i*34,b=.66+.2*sin(i*4);oval(x+b*r*sin(a),y+b*r*cos(a),.045*r,.018*r,i%3?'#758bc748':'#fff8ec',null,0,-a)}
 }
 ctx.restore();
}

// The scarf changes direction with the skater, with a travelling wave along its hem.
function scarf(x,y,w,dir,t,c,shadow,rush){
 const pts=[],height=[],N=22;
 for(let i=0;i<=N;i++){
  const f=i/N,flutter=sin(f*6-t*7)*.18*f+sin(f*8-t*4)*.085;
  pts.push([x+w*dir*(.15+(2.65+.65*rush)*f),y+w*(.06+flutter+.32*sin(f*4.4)-.15*f)]);
  height.push((.125+.05*f)*w)
 }
 function piece(a,b,lo,hi,color,stroke){
  let v=[];for(let i=a;i<=b;i++)v.push(pts[i][0],pts[i][1]+lo*height[i]);
  for(let i=b;i>=a;i--)v.push(pts[i][0],pts[i][1]+hi*height[i]);shape(v,color,stroke,w*.035)
 }
 piece(0,N,-1,1,shadow,ink);piece(0,N,-.92,.47,c);piece(17,18,-.91,.92,white);piece(19,20,-.92,.92,white);
}
function tuft(x,y,r,side,c,dark){
 const sign=side<0?-1:1;
 ctx.save();ctx.translate(x,y);ctx.scale(r*sign,r);
 for(let i=2;i>=0;i--){
  let u=-.52+i*.36,end=u+.33+.53*abs(side)+.26*i,h=1.82-.18*i;
  shape([u,-.78,u-.10,-1.12,end,-h,u+.46,-.78],dark,ink,.045);
  shape([u+.01,-.81,u-.07,-1.1,end-.05,-h+.05,u+.17,-1.1],c);
  shape([u+.14,-1.15,end-.038,-h+.035,u-.04,-1.1],white);
  line(u+.17,-1.09,u+.34,-.84,'#27a8ca',.035)
 }
 ctx.restore()
}
function head(p,center,side,facing,team){
 const [,c,d,hue,shade]=team;
 let x=center.x,y=center.y,r=center.k*.638*scaleOf(p);
 const tilt=clamp(-(p.vx*cam.rx+p.vz*cam.rz)*.024,-.3,.3);
 ctx.save();ctx.translate(x,y);ctx.rotate(tilt+(p.ice?sin(p.roll*.59)*.19:0));x=y=0;
 iceBall(x,y,r);
 if(p.i===3||p.i===6){
  ctx.beginPath();ctx.arc(0,-r*.14,r*1.01,Math.PI,TAU);ctx.closePath();fill(c,ink,r*.05);
  for(let i=-3;i<=3;i++)line(i*r*.23,-r*.28,i*r*.17,-r*.86,d,.023*r);
  oval(0,-r*.2,r*1.09,r*.19,hue,ink,r*.055);dot(.13*r,-1.2*r,.27*r,white,ink,.045*r)
 }else{
  ctx.beginPath();ctx.arc(0,0,r*1.02,Math.PI+.12,TAU-.12);fill(null,ink,r*.155);fill(null,'#65779b',r*.065);
  if(p.i===2||p.i===5)for(let v of [-1,1]){dot(v*r*.84,-r*.91,r*.48,d,ink,r*.042);dot(v*r*.82,-r*.96,r*.4,c);oval(v*r*.86,-r*1.1,r*.24,r*.095,white)}
  else tuft(0,0,r,side,hue,shade);
 }
 if(facing>-.05){
  ctx.save();ctx.translate(side*.45*r,.07*r);ctx.scale(r*(.8+facing*.2),r);
  ctx.beginPath();ctx.moveTo(-.86,-.31);ctx.quadraticCurveTo(.02,-.19,.86,-.31);ctx.quadraticCurveTo(.78,.49,0,.18);ctx.quadraticCurveTo(-.84,.45,-.86,-.31);fill('#17142f',ink,.064);
  for(const s of [-1,1]){
   if(p.hit>.25){line(s*.18,.01,s*.48,-.12,white,.08);line(s*.18,.01,s*.52,.15,white,.08)}
   else shape([s*.16,.06,s*.57,-.15,s*.48,.13,s*.32,.14],p.i===2?'#fff5d1':'#fff040');
  }
  shape([-.46,.35,.46,.33,.21,.64,-.16,.66],'#411735',ink,.056);
  shape([-.43,.36,.41,.35,.33,.46,-.34,.48],white);shape([-.12,.35,.02,.35,.01,.46,-.11,.46],ink);
  shape([-.15,.12,.11,.11,.1+side*.52,.32,-.09,.27],'#ff8e26','#83341a',.032);
  ctx.restore()
 }
 if(p.i!==3)for(let v of [-1,1]){
  if(side*v>.69)continue;
  let a=v*r*(.89-.32*abs(side)),w=r*(.25+.22*abs(side));
  oval(a,.035*r,w,.453*r,'#3f4c68',ink,r*.065);
  oval(a+v*.046*r,.023*r,w*.84,.365*r,ink,'#98b2c7',r*.035);
  oval(a+v*.062*r,.03*r,w*.55,.236*r,'#17305a',hue,r*.072);
  dot(a+v*.062*r,.03*r,r*.073,hue);
 }
 ctx.restore();
}
function character(p,g){
 const unit=scaleOf(p),team=teams[p.i],[,c,d,hue,shade]=team;
 const crew=p.crew,other=crew&&teams[crew[1].i];
 const r=sizeOf(p),yaw=p.face,b=basis(yaw),side=sin(yaw-g.yaw),face=-cos(yaw-g.yaw);
 const at=(u,v,z)=>{const h=local(p,b,u,z);return pose(h.x,v+p.y,h.z)};
 let y=headY(p)+p.wobble;
 let h=at(0,y,.03),center=at(0,r,0),neck=at(0,y-.52*unit,0);
 if(h.d<1.75)return;
 if(p.hit>.09)ctx.globalAlpha*=.72;
 // Near-zero grip makes the upper body rock and the arms windmill.
 const skid=reduce?0:p.drift;
 const rock=skid*sin(13*clock+p.i)*unit*h.k;
 const height=clearance(p),lift=clamp(height/2);
 const rush=reduce?0:clamp(p.speed/CRUISE,0,1.45);
 const lean=reduce?0:p.lean;
 const leanX=(cos(p.heading-g.yaw)*lean*.47+sin(p.heading-g.yaw)*rush*.13)*h.k*unit;
 const leanY=(sin(p.heading-g.yaw)*lean*.25+.1*rush*sin(p.roll*1.33))*h.k*unit;
 h.x+=leanX;h.y+=leanY;
 neck.x+=leanX*.67;neck.y+=leanY*.7;
 for(let i=0;i<p.lamps;i++){
  const side=i===0?-1:1;
  // Set the base in the snow and let each post wobble with the roll.
  const a=(i===2?1.91:.89)*side+.19*sin(p.roll*1.4+i*2);
  lampSprite(center.x+sin(a)*r*h.k*.9,center.y-cos(a)*r*h.k*.85,
    h.k*(1.21+.29*(unit-1)),a)
 }
 h.x+=rock*.44;neck.x+=rock*.21;
 if(r){
  const k=neck.k*unit;
  const trail=rush>.3?sin(p.heading-g.yaw):side;
  if(crew){
   scarf(neck.x-.36*k,neck.y,k*.6,-1,clock+p.i,c,d,rush);
   scarf(neck.x+.36*k,neck.y,k*.6,1,clock+crew[1].i,other[1],other[2],rush)
  }else scarf(neck.x,neck.y,k*.72,trail<-.24?1:-1,clock+p.i,c,d,rush);
  function arm(s){
   const driver=crew&&s===-1?crew[1]:p;
   const a=driver.arm>0?1-driver.arm/driver.armSpan:0;
   const load=crew||s===1?sin(a*Math.PI):0;
   const shoulder=at(s*.7*r,r*1.21,.05),elbow=at(s*(r+.21*unit),r*(.98+s*.11)+.13*sin(p.roll*.74),.06+.21*load);
   const hand=at(s*(r+unit*(.36-.29*load)),r*(s===1||crew?1.57:1.04)+.25*s+.14*sin(p.roll*.56)+load*.46,s===1?.26+load*.79:-.26);
   const m=hand.k*unit;
   hand.y+=m*(s*lean*.46+skid*(s*sin(clock*20)-.5)-lift*(.88+.26*s*sin(clock*15)));elbow.y+=m*skid*s*sin(clock*20)*.48;
   for(const [u,v] of [[shoulder,elbow],[elbow,hand]]){
    line(u.x,u.y,v.x,v.y,ink,m*.203);line(u.x,u.y,v.x,v.y,'#52637d',m*.121);line(u.x-.008*m,u.y-.027*m,v.x-.008*m,v.y-.027*m,'#b4c8df',.026*m)
   }
   dot(elbow.x,elbow.y,.13*m,'#243151',ink,.036*m);dot(elbow.x,elbow.y,.054*m,teams[driver.i][3]);
   if((s===1||crew)&&driver.cool<=.17){
    if(driver.power)glow(hand.x,hand.y-.2*m,.67*m,powers[driver.power].color);
    iceBall(hand.x,hand.y-.15*m,(driver.power==='thunder'?.36:.225)*m)
   }
   oval(hand.x,hand.y,.185*m,.149*m,'#3e5068',ink,.045*m);
   for(let i=-1;i<=1;i++)oval(hand.x+i*m*.088,hand.y-.03*m+abs(i)*.022*m,.052*m,.102*m,'#58637a',ink,.024*m,.2*i);
  }
  for(const s of [-1,1])if(side*s<-.04)arm(s);
  iceBall(center.x,center.y,r*center.k);
  if(face>.2)for(let j=0;j<2;j++){
   // Pin the buttons to the visible snowball, even on the largest body.
   const m=r*center.k;
   dot(center.x+side*m*.68,center.y+(.03+j*.42)*m,m*.105,'#263450',ink,.039*m)
  }
  if(crew){
   // The back row rises behind the front row. Keep the player's head
   // on the front left, with the same order and colours as the arrows.
   const n=crew.length,front=n===4?2:n===7?4:Math.min(n,3);
   const size=n===2?.82:n===3?.67:n===7?.48:.57;
   const step=size*1.43;
   for(let i=n-1;i>=0;i--){
    const driver=crew[i],colors=teams[driver.i],back=i>=front;
    const col=back?i-front:i,count=back?n-front:front;
    const u=col-(count-1)/2;
    const swivel=driver.face-g.yaw+driver.vote*.38;
    const bob=reduce?0:sin(p.roll*.9+driver.i)*.043;
    const x=h.x+k*(u*step+driver.vote*.04);
    const y=h.y+k*(bob+u*u*.065+(!back&&n>=4?.78:0));
    const collar=y+k*size*.54;
    line(neck.x,neck.y+(n>=4?.65*k:0),x,collar,ink,k*size*.38);
    line(neck.x,neck.y+(n>=4?.65*k:0),x,collar,colors[2],k*size*.28);
    head(driver,{x,y,k:h.k*size},sin(swivel),-cos(swivel),colors);
    oval(x,collar,k*size*.69,k*size*.19,colors[2],ink,k*size*.05,u*.18);
    oval(x,collar-k*size*.06,k*size*.66,k*size*.13,colors[1],ink,k*size*.034,u*.18)
   }
  }else{
   head(p,h,side,face,team);
   oval(neck.x,neck.y,.74*k,.19*k,d,ink,.042*k,-.07);
   oval(neck.x,neck.y-k*.056,.735*k,.13*k,c,ink,.027*k,.06);
   oval(neck.x-.52*k,neck.y+.025*k,.209*k,.159*k,c,ink,.032*k,-.46)
  }
  for(const s of [-1,1])if(side*s>=-.04)arm(s)
 }else head(p,h,side,face,team);
 ctx.globalAlpha=1;
 if(p.shielded){
  const mid=at(0,1.63*unit,0),rad=mid.k*unit*2.06;
  const shell=ctx.createRadialGradient(mid.x,mid.y,rad*.45,mid.x,mid.y,rad);
  shell.addColorStop(0,'#57ffff00');shell.addColorStop(.85,'#59efff51');shell.addColorStop(1,'#b5ffffbc');
  dot(mid.x,mid.y,rad,shell,'#4dfaff',clamp(rad*.04,2,5));
  ctx.beginPath();ctx.arc(mid.x,mid.y,rad*.92,3.65,4.62);fill(null,white,clamp(rad*.035,1,4))
 }
 if(p!==localBody(g)){
  const l=at(0,y+(crew?1.27:1.99)*unit+.42,0);
  if(g.aim===p){const rad=(unit*1.34-.46)*h.k;for(let i=0;i<4;i++){ctx.beginPath();ctx.arc(center.x,center.y,.46*h.k+rad,i*Math.PI/2+.48,i*Math.PI/2+1.09);fill(null,'#fff7b4',2.6)}}
  const a=clamp(l.k*.57,11,14);
  oval(l.x,l.y,a*1.14,a*.8,ink,hue,1.7);ctx.fillStyle=hue;
  ctx.textAlign='center';ctx.font='italic 900 '+a+'px Arial';ctx.fillText(crew?'×'+crew.length:'L'+level(p),l.x,l.y+a*.355);
  if(g.online){
   const live=members(p).filter(human);
   if(live.length){
    const names=live.map(q=>driverName(g,q)),full=names.join(' + ');
    const name=live.length>1&&ctx.measureText(full).width>Math.min(W*.7,360)?names[0]+' + '+(live.length-1):full;
    ctx.lineWidth=4;ctx.strokeStyle=ink;ctx.fillStyle='#91ffff';
    ctx.strokeText(name,l.x,l.y-a);ctx.fillText(name,l.x,l.y-a)
   }
  }
 }
}
// The sleigh and deer have a common flight path. Each hoof swings from a
// separate shoulder or hip with the opposite pair offset half a cycle.
function deer(x,y,u,dir,t,lead){
 ctx.save();ctx.translate(x,y);ctx.scale(u*dir,u);
 const fur='#b96130',nut='#6e321d',tan='#ffda90',edge='#281631';
 for(let j=0;j<4;j++){
  const front=j%2, a=t*10+(j===0||j===3?0:Math.PI);
  let sx=front?.44:-.48,sy=.09,tx=sx+.39*sin(a)+(front?.16:-.19),ty=.49+.17*cos(a);
  let ex=tx+.32*sin(a-.75)-(front?0:.15),ey=ty+.29+.1*sin(a);
  for(const [v,w] of [[edge,.175],[j>=2?fur:nut,.106]]){
   line(sx,sy,tx,ty,v,w);line(tx,ty,ex,ey,v,w*.83)
  }
  oval(ex,ey,.124,.092,edge,null,0,-.25)
 }
 oval(-.74,-.14,.205,.11,white,edge,.045,.49);
 oval(0,0,.775,.401,fur,edge,.053,-.025);
 oval(.02,.179,.52,.145,tan);
 line(.45,-.12,.76,-.61,edge,.47);line(.45,-.12,.76,-.61,fur,.37);
 for(let i=0;i<2;i++){
  const off=i*.32;
  for(const [col,w] of [[edge,.114],['#ffc762',.058]]){
   line(.64+off,-.86,.27+off,-1.40,col,w);line(.27+off,-1.4,.24+off,-1.63,col,w);line(.29+off,-1.38,.006+off,-1.47,col,w);line(.51+off,-1.08,.16+off,-1.15,col,w)
  }
 }
 oval(.51,-.86,.25,.116,fur,edge,.04,.47);
 oval(.86,-.799,.384,.361,fur,edge,.046);
 oval(1.13,-.65,.315,.18,tan,edge,.038);
 dot(.97,-.884,.097,white,edge,.032);dot(1,-.885,.059,edge);
 dot(1.42,-.703,.122,lead?'#ff342b':edge,edge,.027);
 if(lead)glow(1.42,-.7,.45,'#ff352a9e');
 line(.43,-.49,.86,-.24,'#ce173a',.117);dot(.764,-.205,.087,'#fff353',edge,.025);
 line(-.28,-.32,-.24,.3,edge,.146);line(-.28,-.32,-.24,.3,'#f62e48',.093);
 ctx.restore()
}
function sled(r){
 const a=planePos(r,r.t),b=r.b,s=r.sign;
 const pt=(u,h=0)=>{let v=local(a,b,u*s,.2*u);return pose(v.x,a.y+h,v.z)};
 const p=pt(0),q=pt(1),dir=Math.sign(q.x-p.x);
 if(p.d<2.2)return;
 for(let i=0;i<2;i++){
  let h=pt(3.85+i*3.17,.06+.153*sin(clock*10+i));
  if(h.d<2)continue;
  line(p.x,p.y,h.x,h.y,ink,.085*p.k);line(p.x,p.y,h.x,h.y,'#ffe053',.035*p.k);
  deer(h.x,h.y,h.k*1.25,dir,clock+i*.19,i===1)
 }
 ctx.save();ctx.translate(p.x,p.y);ctx.scale(dir*p.k*1.26,p.k*1.26);ctx.rotate(.055*sin(clock*4.3));
 for(let j=0;j<4;j++){
  line(-1.69,-.21+j*.16,-2.7-.41*sin(clock*35+j*4)-.19*j,-.21+j*.17,'#42f9ffb9',.076)
 }
 line(-1,-.15,-.88,.86,ink,.166);line(.82,-.15,.78,.86,ink,.166);
 line(-1.87,.86,1.35,.86,ink,.204);line(-1.87,.83,1.35,.83,gold,.122);line(1.35,.83,1.77,.52,gold,.13);
 for(let j=0;j<3;j++){
  ctx.save();ctx.translate(j*.75-.94,-.57+.2*sin(j*4));ctx.rotate(.2*(1-j));
  shape([-.43,-.43,.43,-.43,.43,.49,-.43,.49],['#17dbc4','#ff5c36','#b17bff'][j],ink,.054);line(0,-.38,0,.35,'#ffe682',.16);line(-.45,-.23,.45,-.23,'#ffe682',.13);
  ctx.restore()
 }
 shape([-2,-1.13,-1.07,-.345,.94,-.345,1.77,-.7,1.47,.14,.99,.58,-1.25,.58,-1.72,.26],'#ee2143',ink,.084);
 shape([-1.69,-.33,-1.02,.24,.9,.24,1.46,.08,1,.47,-1.23,.47,-1.68,.2],'#99133e');
 shape([-1.98,-1.11,-1.09,-.33,1,-.33,1.76,-.68],null,'#ffc936',.123,false);
 star(-.04,.044,.372,5,'#fff37b',ink,.043);oval(-1.7,.06,.22,.384,'#56f8ff',ink,.08);
 ctx.restore()
}
function bonusBox(q,angle,power){
 const pt=pose(q.x,q.y+.55,q.z),speed=power==='turbo';
 glow(pt.x,pt.y,pt.k*1.62,speed?'#68ffffcf':'#fff978ee');
 box(q.x,q.y,q.z,1.06,.99,angle,speed?'#2265ff':'#ffbf12',speed?'#8effff':'#19ffe8');
 if(!speed)star(pt.x,pt.y,pt.k*.34,5,'#fff69d','#78400a',pt.k*.036)
}
function bonusDrops(g){
 if(g.storm)fallingGifts(g);
 for(const d of g.pickups){
  const a=d.age*3;
  if(d.royal){
   const q={...d,y:elevation(d.x,d.z)+.27+(reduce?0:sin(a)*.14)};
   floorShape(d.x,d.z,1.65);fill('#ffdf4e75','#fffadd',2);
   queue(q.x,q.y,q.z,3,()=>royalBox(q,reduce?0:a*.43));
   continue
  }
  ctx.globalAlpha=clamp((15-d.age)*2);
  floorShape(d.x,d.z,1.45+.13*sin(a*2),40);fill('#ffef559a','#fffadd',3);
  ctx.globalAlpha=1;
  const q={...d,y:elevation(d.x,d.z)+.27+sin(a)*.135};
  queue(q.x,q.y,q.z,2,p=>{
   bonusBox(q,a*.62,d.power);
   const y=p.y-p.k*1.86;
   if(d.power==='turbo')speedBadge(p.x,y,clamp(.45*p.k,12,30));
   else star(p.x,y,clamp(.33*p.k,12,30),5,'#ffdc23',ink,2);
   for(let i=0;i<7;i++){
    const t=a+i*13;star(p.x+p.k*sin(t),p.y-p.k*(.7+.7*cos(t*1.3)),p.k*.13,4,white)
   }
  });

 }
}
function markings(g){
 const r=g.run;if(!r)return;
 const a=planePos(r,r.t);
 drawShadow(a.x,a.z,1.7,.32);
 for(const u of [3.4,6.18]){let q=local(a,r.b,u*r.sign,.2*u);drawShadow(q.x,q.z,1.065,.32)}
 for(const d of r.drops){
  if(d.done)continue;
  const left=d.release+d.fall-r.t;
  let alpha=clamp((r.t-.06)*2.8);
  ctx.globalAlpha=alpha;
  if(d.power){
   floorShape(d.x,d.z,1.48,40);fill('#ffe119aa','#fffb93',4);
   floorShape(d.x,d.z,1.28,40);fill('#ffbe164c','#723912',2);
   const h=pose(d.x,elevation(d.x,d.z)+.12,d.z);
   if(h.d>2&&h.y<=ridgeLine(h)+1){
    const size=clamp(h.k*.52,7,54);
    if(d.power==='turbo')speedBadge(h.x,h.y,size);
    else star(h.x,h.y,size,5,'#ffec48',ink,2.3)
   }
   ctx.globalAlpha=1;
   if(r.t>=d.release){
    const q=parcelPos(r,d);queue(q.x,q.y,q.z,1,()=>bonusBox(q,clock*3,d.power))
   }
   continue;
  }
  floorShape(d.x,d.z,1.625,40);
  fill(left<.58?'#f52039ab':'#ee132f52','#ff1844',3);
  floorShape(d.x,d.z,1.47,40);fill(null,'#fff4c2',1.65);
  floorShape(d.x,d.z,.18+1.28*clamp(left/1.6),32);fill('#ff22262e','#ffb43d',2);
  const h=pose(d.x,elevation(d.x,d.z)+.08,d.z),k=h.k;
  if(inView(h)&&h.y<=ridgeLine(h)+1)for(const s of [-1,1])line(h.x-.38*k,h.y-s*.32*k,h.x+.38*k,h.y+s*.32*k,'#fff2ce',.145*k);
  ctx.globalAlpha=1;
  if(r.t>=d.release){
   const q=parcelPos(r,d);queue(q.x,q.y,q.z,2,()=>coal(q))
  }
 }
 queue(a.x,a.y,a.z,12,()=>sled(r),-55);
}
let waves=[];
function effect(kind,x,y,z,val){
 if(kind==='pull'){
  if(!reduce)fx.push({kind,x,y,z,...val,ox:x,oy:y,oz:z,age:0,end:.3});
  return
 }
 if(kind==='avalanche'||kind==='flurry'){
  waves.push({x,z,c:'#7deeff',age:0,rad:5.2});
  if(kind==='avalanche'){
   markTime=.23;
   fx.push({text:'FLOOMP!  +3',shower:true,color:'#9ffff9',x,y:y+2,z,vx:0,vy:2.45,vz:0,age:0,end:.92})
  }
  for(let i=0;i<28;i++){
   const a=i*TAU/28,v=2+Math.random()*6;
   fx.push({kind,x,y,z,vx:v*sin(a),vz:v*cos(a),vy:1+Math.random()*5,
            c:'#fbfeff',r:.37+Math.random()*.57,age:0,end:.36+Math.random()*.38})
  }
  return
 }
 if(kind==='reward'||kind==='light'){
  const palette=['#ffe04f','#43ffe2','#fffada','#9effb6'];
  waves.push({x,z,c:'#59ffcd',age:0,rad:2.7});
  for(let i=0;i<(kind==='reward'?26:11);i++){
   const a=i*TAU/13,b=1.1+Math.random()*2.8;
   fx.push({kind,x,y,z,vx:sin(a)*b,vy:3+Math.random()*5,vz:cos(a)*b,r:.16+.16*Math.random(),
            c:palette[i%4],age:0,end:.55+Math.random()*.36})
  }
  return
 }
 if(kind==='lost'){
  fx.push({text:'−1 LV',color:'#ff9875',x,y,z,vx:0,vy:2.4,vz:0,age:0,end:.94});return
 }
 if(kind==='lamps'){
  for(let i=0;i<val;i++){
   const side=i===1?1:-1;
   fx.push({kind,x,y,z,vx:side*(i===2?2:5),vz:4*sin(i*2+1),vy:8+2*i,r:1,spin:side*9,age:0,end:1.6})
  }
  return
 }
 if(kind==='merge'||kind==='split'){
  waves.push({x,z,c:teams[val][3],age:0,rad:kind==='merge'?3.1:4.5});
 }
 if(kind==='landing'||kind==='launch')waves.push({x,z,c:'#b9fafa',age:0,rad:3.1});
 if(['wave','power','land','bounce'].includes(kind)){
  waves.push({x,z,c:kind==='land'?'#fff361':val==='star'?gold:powers[val].color,age:0,rad:val==='giant'||val==='leap'||val==='king'?SHOCK_RADIUS:val==='ultra'?ULTRA_RADIUS:kind==='wave'?3.6:2.6});
  if(kind==='wave')return;
 }

 if(kind==='hit'){splat=1;return}
 if(kind==='score'){markTime=.23;fx.push({text:'+'+val,x,y,z,vx:0,vy:1.5,vz:0,age:0,end:.69});return}
 if(kind==='level'){fx.push({text:'LV '+val,x,y,z,vx:0,vy:2,vz:0,age:0,end:.84});return}
 if(kind==='break'){
  waves.push({x,z,c:'#ffefc4',age:0,rad:4.3});
  for(let i=0;i<15;i++){
   const a=i*TAU/15,speed=Math.random()*7+2;
   fx.push({kind,x,y,z,vx:sin(a)*speed,vz:cos(a)*speed,vy:Math.random()*7+2,age:0,end:.84,
    c:val===8?'#16eaff':val===4||val===5?'#177464':i%2?'#8c4939':'#ffc43a',r:.22+Math.random()*.31})
  }
 }
 const big=kind==='coal'||kind==='break',n=big?28:kind==='trail'?1:kind==='dash'?18:13;
 for(let i=0;i<n;i++){
  const a=Math.random()*TAU,r=(.6+Math.random()*3.7)*(big?1.46:1);
  const c=kind==='power'||kind==='spark'?(val==='star'?gold:powers[val].color):big&&i%4===0?'#ff3447':(big||kind==='bonk')&&i%5===0?'#ffe544':'#fbfeff';
  fx.push({kind,x,y,z,vx:r*sin(a),vz:r*cos(a),vy:(big?9:5)*Math.random()+.55,age:0,end:.23+Math.random()*(big?.67:.38),r:(big?.28:.17)*(Math.random()+.28),c});
 }
 if(fx.length>600)fx.splice(0,fx.length-600)
}
function advanceFx(dt,g){
 waves=waves.filter(w=>(w.age+=dt)<.36);
 const me=localDriver(g);
 if(me.power==='turbo'&&Math.random()<dt*9)effect('spark',me.x-me.vx*.08,me.y+.4,me.z-me.vz*.08,me.power);
 splat=Math.max(0,splat-dt*2.35);markTime=Math.max(0,markTime-dt);
 for(let i=fx.length-1;i>=0;i--){
  const f=fx[i];f.age+=dt;
  if(f.kind==='pull'){
   if(f.age>=f.end){fx.splice(i,1);continue}
   const u=f.age/f.end,t=u*u,p=f.target;
   f.x=f.ox+(p.x-f.ox)*t;f.z=f.oz+(p.z-f.oz)*t;
   f.y=f.oy+(p.y+sizeOf(p)-f.oy)*t+2*sin(Math.PI*u);
   continue
  }
  f.x+=f.vx*dt;f.z+=f.vz*dt;f.y+=f.vy*dt;
  if(!f.text)f.vy-=dt*12.1;
  if(f.age>f.end||f.y<elevation(f.x,f.z)-.05)fx.splice(i,1)
 }
 for(let b of g.people)if(!b.host&&closeTo(g,b.x,b.z,35)&&hypot(b.vx,b.vz)>1&&Math.random()<dt*23)effect('trail',b.x-b.vx*.06,b.y+.16,b.z-b.vz*.06)
}

// Center the steering target on the character. Keep head and feet within
// the neutral zone at every growth level, including when zoomed in.
function pointerDirection(p,m){
 const unit=cam.k*scaleOf(p);
 const x=m.x-W*.5,dy=cam.my-unit-m.y;
 const turn=Math.sign(x)*clamp((abs(x)-W*.06)/(W*.345));
 const coasting=hypot(x/Math.max(W*.08,1.15*unit),dy/(1.4*unit))<=1;
 const brake=dy<-1.4*unit&&abs(x)<W*.28;
 return {x,z:dy,turn,coasting,brake}
}
function drawScene(g,pointer){
 camera(g);zlist=[];world(g);
 for(let p of g.people){
  if(p.host)continue;
  const h=clearance(p);
  drawShadow(p.x,p.z,radius(p)*1.12/(1+.06*h),.4/(1+.14*h))
 }
 const me=localBody(g);
 const at=pose(me.x,cam.y,me.z);
 floorShape(me.x,me.z,radius(me)+.34);fill(null,ink,5);
 fill(null,'#56f7ff',2.9);
 if(me.speed>.4){
  const a=me.reversing?me.heading+Math.PI:me.heading;
  if(!reduce&&me.speed>8){
   const k=at.k,r=radius(me);
   ctx.globalAlpha=clamp((me.speed-8)/6)*.89;
   for(const s of [-1,1])for(let i=0;i<3;i++){
    const lateral=s*(r+.18+i*.24),back=.4+i*.38+.26*sin(34*clock+i);
    const stroke=v=>{
     const pos=local(me,basis(a),lateral,-v);
     const q=pose(pos.x,Math.max(me.y,elevation(pos.x,pos.z))+.31+i*.12,pos.z);
     return [q.x,q.y]
    };
    const [x,y]=stroke(back),[u,v]=stroke(back+me.speed*(.11+.06*(i%2)));
    line(x,y,u,v,'#357ba6aa',3.6);line(x,y,u,v,i===0?'#9dffff':'#fff',2)
   }
   ctx.globalAlpha=1
  }
  const arrow=(d,s)=>{
   const u=local(me,basis(a),s,d),q=pose(u.x,elevation(u.x,u.z)+.1,u.z);
   return [q.x,q.y]
  };
  const d=radius(me)+.49;
  shape([...arrow(d,-.36),...arrow(d+.84,0),...arrow(d,.36)],'#57fbff',ink,1.6)
 }
 for(const w of waves){
  const a=w.age/.36;ctx.globalAlpha=1-a;
  floorShape(w.x,w.z,w.rad*(1-(1-a)**3),48);
  fill(w.c+'42',w.c,9-6*a);fill(null,'white',2);ctx.globalAlpha=1
 }
 bonusDrops(g);markings(g);
 for(let p of g.people){
  if(p.host)continue;
  const loc=pose(p.x,p.y+headY(p),p.z);
  if(p!==me&&loc.d<4.25)continue;
  queue(p.x,p.y,p.z,p.crew?3.8*scaleOf(p):7.2,()=>{
   if(p!==me&&loc.d<cam.back&&abs(loc.x-cam.mx)<(radius(p)+radius(me))*loc.k)ctx.globalAlpha=p.crew ? .24 : .48;
   character(p,g);ctx.globalAlpha=1
  },p!==me?-.19:-.4)
 }
 for(let s of g.balls){
  drawShadow(s.x,s.z,s.r);
  queue(s.x,s.y,s.z,Math.max(.46,s.r),p=>{
   let l=pose(s.x-s.vx*.045,s.y-s.vy*.045,s.z-s.vz*.045);
   line(l.x,l.y,p.x,p.y,s.shard?'#fffbd3':s.owner!==localDriver(g)?'#ff6359df':'#55fffaff',p.k*s.r*.84);
   if(s.power){
    const c=powers[s.power].color;
    let tail=pose(s.x-s.vx*.095,s.y-s.vy*.095,s.z-s.vz*.095);
    line(tail.x,tail.y,p.x,p.y,c+'90',p.k*(s.power==='turbo'?.25:.57));
    glow(p.x,p.y,p.k*(s.power==='giant'?2.6:s.power==='turbo'?.57:1.1),c)
   }
   const r=p.k*s.r;
   iceBall(p.x,p.y,r);
   if(s.power==='giant'){
    dot(p.x,p.y,r,null,powers.giant.color,Math.max(2,r*.11));
    star(p.x,p.y,r*.7,6,'#ffcb47','#b64824',1.5,reduce?0:clock*4)
   }else dot(p.x,p.y,r,null,s.shard?'#ffbf44':s.owner!==localDriver(g)?'#ff4835':'#175d99',1.45)
  });
 }
 for(const f of fx){
  if(f.kind==='lamps')drawShadow(f.x,f.z,.6,.24);
  queue(f.x,f.y,f.z,f.kind==='lamps'?3:1,p=>{
   const a=1-f.age/f.end;
   if(f.kind==='pull'){
    const k=.35+.65*a;
    glow(p.x,p.y,p.k*k*1.6,'#7affffbb');
    if(f.lamp)lampSprite(p.x,p.y,p.k*k,f.age*7);
    else box(f.x,f.y,f.z,k*1.5,k*1.35,clock*5,f.power==='turbo'?'#2265ff':'#ffb619','#19ffe8')
   }else if(f.kind==='lamps'){
    lampSprite(p.x,p.y,p.k,f.spin*f.age)
   }else if(f.text){
    const ty=f.shower?Math.max(p.y,148):p.y;
    ctx.font='italic 900 '+clamp(p.k*.75,17,31)+'px Arial';ctx.lineWidth=5;ctx.strokeStyle=ink;ctx.fillStyle=f.color||'#fff270';ctx.textAlign='center';ctx.strokeText(f.text,p.x,ty);ctx.fillText(f.text,p.x,ty);
   }else if(f.kind==='break'&&f.c!=='#fbfeff'){
     const w=f.r*p.k;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(f.age*9+f.vx);
     shape([-w,-w*.36,w,-w*.48,w*.53,w*.6,-w,w*.37],f.c,ink,1);ctx.restore()
   }else if(f.kind==='reward'||f.kind==='light'){
     const r=f.r*p.k*(.65+.65*a);
     star(p.x,p.y,r,4,f.c,'#167159',.9,clock*5)
   }else if(f.c!=='#fbfeff')star(p.x,p.y,f.r*p.k*a,5,f.c,ink,1,clock*9);
   else dot(p.x,p.y,f.r*p.k*a,'#fffefdcd','#acc8f4bb',.85)
  },f.text?-55:-.64)
 }

 zlist.sort((a,b)=>b.d-a.d);
 for(const o of zlist){
  const clip=o.cut<H&&o.cut<o.p.y-1.5;
  if(clip){ctx.save();ctx.beginPath();ctx.rect(0,0,W,Math.max(0,o.cut+2));ctx.clip()}
  o.draw(o.p);if(clip)ctx.restore()
 }
 const shade=ctx.createRadialGradient(W/2,H*.51,H*.22,W/2,H*.5,hypot(W,H)*.57);
 shade.addColorStop(0,'rgba(13,18,83,0)');shade.addColorStop(.73,'rgba(21,17,83,.038)');shade.addColorStop(1,'rgba(10,13,63,.34)');
 ctx.fillStyle=shade;ctx.fillRect(0,0,W,H);
 for(const s of g.stars){
  if(s.taken||distance(me,s)>37)continue;
  const p=pose(s.x,elevation(s.x,s.z)+1.2,s.z);
  if(p.d>2&&(p.x<5||p.x>W||p.y<0||p.y>H))star(clamp(p.x,21,W-21),clamp(p.y,92,H*.79),13,5,gold,ink,2)
 }
 if(splat>0){
  const gr=ctx.createRadialGradient(W/2,H/2,H*.25,W/2,H/2,hypot(W,H)/2);
  gr.addColorStop(0,'#ff304000');gr.addColorStop(1,'rgba(245,28,62,'+splat*.76+')');
  ctx.fillStyle=gr;ctx.fillRect(0,0,W,H)
 }

 if(g.storm){
  stormSnow(g);
  const king=g.people[g.storm.caster??0];
  const crown=pose(king.x,king.y+headY(king)+scaleOf(king)*(members(king).length>1?1.03:1.53),king.z);
  const size=clamp(crown.k*scaleOf(king)*.43,19,42);
  if(crown.d>1)kingCrown(crown.x,Math.max(size,crown.y),size)
 }
 if(pointer.active&&!pointer.touch){
  const x=pointer.x,y=pointer.y;
  dot(x,y,9,'#ffffff33',ink,4);dot(x,y,9,null,markTime?'#ffe445':'#fff',2);
  dot(x,y,2.1,ink);
  const dir=pointerDirection(me,pointer);
  if(drive&&!dir.coasting){
   const a=Math.atan2(dir.brake?-dir.z:-Math.max(1,dir.z),dir.turn*W*.38);
   ctx.save();ctx.translate(x,y);ctx.rotate(a);
   shape([12,-6,22,0,12,6],'#64fffb',ink,1.65);ctx.restore()
  }else{dot(x,y,12,null,'#70fff9',2)}
 }
}
function drawMap(g,canvas,large){
 const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 const X=x=>w*(x+BOUND_X)/(2*BOUND_X),Y=z=>h*(BOUND_Z-z)/(2*BOUND_Z);
 c.save();c.fillStyle='#193158';c.fillRect(0,0,w,h);
 c.drawImage(overhead,0,0,w,h);
 c.fillStyle='#0a194da3';c.fillRect(0,0,w,h);
 for(const o of g.world){
  if(o.down)continue;
  c.fillStyle=o.k===4||o.k===5?'#063742':'#293261';const a=o.r*w/(BOUND_X*2);
  c.fillRect(X(o.x)-a,Y(o.z)-a,a*2,a*2)
 }
 const k=w/300;
 for(const j of jumps){
  const x=X(j.x),y=Y(j.z);
  c.save();c.translate(x,y);c.rotate(Math.atan2(-j.dz,j.dx));
  c.beginPath();c.moveTo(-3*k,-4*k);c.lineTo(2*k,0);c.lineTo(-3*k,4*k);
  c.lineWidth=k*4;c.strokeStyle='#05223e';c.stroke();
  c.lineWidth=k*2;c.strokeStyle='#7affed';c.stroke();c.restore()
 }
 const me=localBody(g);
 const driver=localDriver(g),wantGift=driver.lamps===lampCapacity(driver);
 const next=nextPickup(g,driver);
 if(large)for(const o of g.world){
  if(o.down||(o.k!==9&&o.k!==11))continue;
  const x=X(o.x),y=Y(o.z);
  if(o.k===9){
   c.fillStyle=ink;c.fillRect(x-5*k,y-4*k,10*k,9*k);
   c.fillStyle=o.power==='turbo'?'#2089ff':'#ff773e';c.fillRect(x-4*k,y-3*k,8*k,7*k);
   c.fillRect(x-5*k,y-4*k,10*k,2*k);
   c.fillStyle='#5bfff7';c.fillRect(x-k,y-5*k,2*k,9*k)
  }else{
   c.beginPath();c.arc(x,y,3.2*k,0,TAU);c.fillStyle='#ffe352';c.fill();c.strokeStyle=ink;c.lineWidth=k;c.stroke()
  }
 }
 // North stays fixed. Show the actual camera bearing as a wedge.
 const a=g.yaw-Math.PI/2,half=Math.atan(W/(2*cam.f));
 c.beginPath();c.moveTo(X(me.x),Y(me.z));
 c.arc(X(me.x),Y(me.z),55*k,a-half,a+half);
 c.closePath();c.strokeStyle='#aaffffd9';c.fillStyle='#58f5ff45';c.lineWidth=2*k;c.fill();c.stroke();
 for(const s of g.stars){
  const x=X(s.x),y=Y(s.z);
  c.beginPath();
  for(let i=0;i<10;i++){const a=i*Math.PI/5,r=(i%2?.48:1)*13*k;c.lineTo(x+sin(a)*r,y-cos(a)*r)}
  c.closePath();c.strokeStyle=ink;c.lineWidth=k*3;c.stroke();c.fillStyle=s.taken?'#4beace':'#ffe052';c.fill();
 }
 for(const a of g.pickups){
  c.fillStyle=a.royal?'#ffdc46':a.power==='turbo'?'#2089ff':'#14ffee';c.fillRect(X(a.x)-k*5,Y(a.z)-k*5,10*k,10*k);
 }
 if(next){
  c.beginPath();c.arc(X(next.x),Y(next.z),(large?7:10)*k,0,TAU);
  c.strokeStyle=ink;c.lineWidth=k*(large?3:6);c.stroke();
  c.strokeStyle=next.power==='turbo'?'#58edff':wantGift?'#ff8f52':'#ffdf51';c.lineWidth=k*(large?1.6:4);c.stroke()
 }
 for(const p of [...g.people].reverse()){
  if(p.host)continue;
  const x=X(p.x),y=Y(p.z);
  c.beginPath();c.arc(x,y,(p!==me?4.1:8)*k,0,TAU);c.fillStyle=p!==me?teams[p.i][3]:'white';c.fill();
  c.strokeStyle=ink;c.lineWidth=k*2.4;c.stroke();
  if(p.crew){
   const arc=TAU/p.crew.length;
   p.crew.forEach((driver,i)=>{
    c.beginPath();c.moveTo(x,y);c.arc(x,y,(p!==me?5:8)*k,i*arc-Math.PI/2,(i+1)*arc-Math.PI/2);
    c.fillStyle=driver!==localDriver(g)?teams[driver.i][3]:'white';c.fill()
   })
  }
  if(g.online&&p!==me&&members(p).some(human)){
   c.beginPath();c.arc(x,y,k*7.5,0,TAU);c.strokeStyle='#7effff';c.lineWidth=k*2;c.stroke()
  }
  if(p===me){c.beginPath();c.arc(x,y,k*11,0,TAU);c.strokeStyle='#00fff0';c.lineWidth=k*2;c.stroke()}
 }
 if(large)for(const s of g.stars){
  const x=X(s.x),y=Y(s.z);
  const labelY=abs(x-X(me.x))<46*k&&abs(y+20*k-Y(me.z))<16*k?y-17*k:y+22*k;
  c.textAlign='center';c.font='900 '+k*8.5+'px Arial';c.strokeStyle='#0c1634';c.lineWidth=k*2.85;
  c.strokeText(s.name,x,labelY);c.fillStyle=white;c.fillText(s.name,x,labelY)
 }
 c.restore()
}
