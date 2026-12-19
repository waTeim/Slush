'use strict';
// Coordinates are metres. +Y is up and the camera initially looks toward +Z.
const TAU=2*Math.PI, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)), {sin,cos,hypot,sqrt,abs}=Math;
const BOUND_X=108, BOUND_Z=90, DURATION=150, MAX_SNOW=5, CRUISE=15.5, REVERSE_SPEED=5.5, TURBO_SPEED=21, DASH_SPEED=25;
// Both intervals are whole ticks at 90 Hz. One conversion still
// supplies three seconds of continuous fire at the normal rate.
const BASE_RATE=5, BASE_DELAY=1/BASE_RATE, TURBO_DELAY=1/9, POWER_TIME=6;
const ULTRA_RADIUS=12, ULTRAS_PER_LAMP=3*BASE_RATE, SHIELDS_PER_LAMP=3, PICKUP_ASSIST=.85;
const PROJECTILE_LIMIT=300;
const CRASHES_TO_SPLIT=3, MERGE_GRACE=1.5, MERGED_TURN=.75;
const SCALE_PER_EXTRA_HEAD=.8;
const MAGNET_REACH=4.5, BALL_CHARGE_TIME=1, SHOCK_RADIUS=12, LEAP_SPEED=13;
const KING_CHARGE_TIME=10, KING_TIME=8, KING_GIFTS=24, KING_STRIKES=6;
const powers={
 king:{title:'King of Christmas',color:'#ffdb55'},
 leap:{title:'Giant Leap',color:'#53f9ff'},
 giant:{title:'Wrecking Ball',color:'#ff9652'},
 ultra:{title:'Blizzard',color:'#ffdb42'},
 turbo:{title:'Overdrive',tip:'Rapid throws + wild drift',color:'#63fff7'},
 thunder:{title:'Thundersnow',tip:'Giant snowballs + shockwaves',color:'#ffb5ff'}
};
const teams=[
 ['You','#ff3837','#ab122e','#39e7fa','#007bb9'],
 ['Bumble','#ffcf32','#dc5b12','#ffb81c','#bd5030'],
 ['Fizz','#ff58a8','#ac1a7d','#ff76db','#bd2487'],
 ['Pickle','#9df44b','#3f9949','#b1f83b','#53a638'],
 ['Riot','#966aff','#49309e','#dda5ff','#701ac1'],
 ['Ember','#ff7935','#d63418','#ff9f5b','#dd1e23'],
 ['Mint','#24dfae','#0c858c','#27ffb7','#0a9a82']
];

const zones=[
 {x:0,z:3,name:'Starfall Square',color:'#ffcd54'},
 {x:-46,z:36,name:'Aurora Pines',color:'#65fce4'},
 {x:46,z:36,name:'The Gearworks',color:'#cd86ff'},
 {x:46,z:-36,name:'Mirror Lake',color:'#5adeff'},
 {x:-46,z:-36,name:'Peppermint Row',color:'#ff86b2'}
];
// Space out the four destinations and run a second pair of passes
// through the middle. The original crossroads still starts at the square.
for(const s of zones.slice(1)){s.x*=1.5;s.z*=1.5}
const routes=[[0,1],[0,2],[0,3],[0,4],[1,2],[2,3],[3,4],[4,1]];
const roads=routes.map(([a,b])=>[zones[a],zones[b]]);
roads.push([{x:0,z:-54},{x:0,z:54}],[{x:-69,z:3},{x:69,z:3}]);
const icePonds=[[69,-54,26,20],[-57,46.5,15,12],[-33,-6,13.5,9],[31.5,12,13.5,16.5]];
function river(z){return 24+sin(z*.052)*8.5+4.5*sin(z*.106)}
function frozen(x,z){
 if(abs(x-river(z))<4.8)return true;
 for(const p of icePonds)if(((x-p[0])/p[2])**2+((z-p[1])/p[3])**2<1)return true;
 return false;
}
// Ground coordinates are X and Z. World Y measures height in metres.
// The skaters, projectiles, shadows and the terrain painter all sample the
// same quarter-metre height field. Snow banks taper away before the ice.
const jumps=[
 [.6,-30,0,-1],[-34.5,28.5,-69,51],[51,40.7,69,51],
 [-45,-34.2,-69,-57],[-69,0,0,1],[69,9,0,1],[-10,54,1,0],[-21,-54,-1,0],
 [0,33,0,1],[57,3,-1,0],[-57,3,1,0],[0,-58,0,-1]
].map(([x,z,a,b])=>({x,z,dx:a/hypot(a,b),dz:b/hypot(a,b)}));
const banks=[
 [-36,28,24,22,10.5],[-69,1,30,27,12.7],[-45,-36,28,24,10.8],
 [-19,-58,29,23,8.4],[-12,57,30,24,10.3],[51,39,22,26,9.8],
 [72,8,31,33,13.4],[0,-30,19,24,8.5],[-91,66,19,20,11.8],
 [92,-71,17,17,7],[84,69,23,19,12.3],[-91,-66,20,23,10],
 [0,32,24,23,10.7],[43,1,20,26,8.8],[-45,2,20,19,7],
 [-47,75,30,16,8.1],[36,-65,21,25,11.3],[0,79,28,15,7.4],
 [-3,-78,25,15,7.8],[93,-12,19,27,10.2],[-85,-28,19,25,7.9]
];
const GRID=4,STRIDE=BOUND_X*2*GRID+1,ROWS=BOUND_Z*2*GRID+1;
const elevations=new Float32Array(STRIDE*ROWS);
function buildRelief(){
 for(const [x,z,rx,rz,h] of banks.concat(jumps.map(j=>[j.x,j.z,7.5,7.5,1.35]))){
  for(let iz=Math.max(0,Math.floor((z-rz+BOUND_Z)*GRID));iz<ROWS&&iz<=(z+rz+BOUND_Z)*GRID;iz++){
   for(let ix=Math.max(0,Math.floor((x-rx+BOUND_X)*GRID));ix<STRIDE&&ix<=(x+rx+BOUND_X)*GRID;ix++){
    const u=(ix/GRID-BOUND_X-x)/rx,v=(iz/GRID-BOUND_Z-z)/rz;
    const n=1-u*u-v*v;
    if(n>0)elevations[iz*STRIDE+ix]+=h*n*n
   }
  }
 }
 for(let iz=0;iz<ROWS;iz++)for(let ix=0;ix<STRIDE;ix++){
  const i=iz*STRIDE+ix;
  if(!elevations[i])continue;
  const x=ix/GRID-BOUND_X,z=iz/GRID-BOUND_Z;
  let margin=Math.min(BOUND_X-abs(x),BOUND_Z-abs(z),abs(x-river(z))-4.8);
  for(const [a,b,w,h] of icePonds)margin=Math.min(margin,(hypot((x-a)/w,(z-b)/h)-1)*Math.min(w,h));
  const t=clamp((margin-.45)/12);
  elevations[i]*=t*t*(3-2*t)
 }
}
buildRelief();
function elevation(x,z){
 if(abs(x)>=BOUND_X||abs(z)>=BOUND_Z)return 0;
 const u=(x+BOUND_X)*GRID,v=(z+BOUND_Z)*GRID,ix=Math.floor(u),iz=Math.floor(v);
 const i=ix+iz*STRIDE,a=u-ix,b=v-iz,e=elevations;
 return (1-b)*(e[i]*(1-a)+e[i+1]*a)+b*(e[i+STRIDE]*(1-a)+e[i+STRIDE+1]*a)
}
function clearance(p){return Math.max(0,p.y-elevation(p.x,p.z))}
function launch(p,up){
 p.y=Math.max(p.y,elevation(p.x,p.z));p.vy=Math.max(up,p.vy);p.air=true
}
function vertical(g,p,dt){
 const floor=elevation(p.x,p.z);
 if(p.air){
  p.y+=dt*(p.vy-8.5*dt);p.vy-=17*dt;
  if(p.y>floor)return;
  if(p.leaping){
   p.leaping=false;
   if(p.crew)shockwave(g,p.crew,p,'leap')
  }else if(p.vy<-5&&closeTo(g,p.x,p.z)){
   g.visual('landing',p.x,floor+.18,p.z,p.i);
   cue(g,members(p),'sound','landing')
  }
  p.vy=0;p.air=false
 }
 p.y=floor;
 if(p.speed<6||p.jumpLock)return;
 for(const j of jumps){
  const dx=p.x-j.x,dz=p.z-j.z;
  if(abs(dx)>3.2||abs(dz)>3.2||abs(dx*j.dz-dz*j.dx)>2.9||abs(dx*j.dx+dz*j.dz)>.74)continue;
  // Carry some uphill velocity off the lip even on a reverse approach.
  const rise=elevation(p.x+sin(p.heading)*3,p.z+cos(p.heading)*3)-floor;
  launch(p,8.35+Math.min(4,p.speed*.19)+clamp(rise*2,0,3.4));
  p.jumpLock=1.45;p.jumps++;
  g.visual('launch',p.x,p.y+.2,p.z,p.i);
  cue(g,members(p),'sound','lift');
  break
 }
}
function distance(a,b){return hypot(a.x-b.x,a.z-b.z)}
function district(pos){return zones.reduce((a,b)=>distance(pos,a)<distance(pos,b)?a:b)}
function level(p){return Math.min(5,1+Math.floor(p.mass))}
function lampCapacity(p){return 1+Math.floor((level(p)-1)/2)}
// A giant has one physical body. Its first skater owns the flat list
// of drivers. Joining another giant never creates nested hosts.
function members(p){
 const body=p.host||p;
 return body.crew||[body]
}
function totalSnow(p){
 let sum=0;
 for(const driver of p.crew)sum+=driver.mass;
 return sum
}
function weight(p){return p.crew?Math.min(MAX_SNOW,totalSnow(p)):p.mass}
function scaleOf(p){
 const body=p.host||p;
 if(!body.crew)return 1+.235*body.mass;
 // Extra heads keep adding bulk even when the crew has maxed out its snow.
 return 2.6+SCALE_PER_EXTRA_HEAD*(body.crew.length-2)+.125*Math.min(2*MAX_SNOW,totalSnow(body))
}
function overdrive(p){return p.crew?p.crew.some(q=>q.power==='turbo'):p.power==='turbo'}
function sizeOf(p){return .91*scaleOf(p)}
function headY(p){return ((p.host||p).crew?.length>=4?2.58:2.04)*scaleOf(p)}
function radius(p){return sizeOf(p)}
function turnRate(p,ice,wheel=false){
 const body=p.host||p,mass=weight(body);
 const grip=6.4/(1+.59*mass)*(ice?.29:1)*(overdrive(body)?.77:1)*(body.air?.33:1);
 const limit=wheel?Math.min(grip,2.56/(1+.132*mass)*(body.air?.42:1)):grip;
 return limit*(body.crew?MERGED_TURN/(1+.055*(body.crew.length-2)):1)
}
function grow(g,p,amount){
 const old=level(p);p.mass=Math.min(MAX_SNOW,p.mass+amount);
 if(p.i===0)g.peak=Math.max(g.peak,level(p));
 if(!p.host&&level(p)>old){
  g.visual('level',p.x,p.y+headY(p)+1.5,p.z,level(p));
  cue(g,p,'sound','level',level(p))
 }
}
function body(i,x,z){
 return {i,x,z,vx:0,vz:0,y:elevation(x,z),vy:0,air:false,jumpLock:0,jumps:0,lamps:0,lampsTaken:0,ultras:0,ultrasFired:0,shields:0,shieldsUsed:0,shielded:false,armed:false,
 mass:.24,points:0,hit:0,cool:0,arm:0,dash:0,boost:0,
 crew:null,host:null,kingAt:null,crashesLeft:0,grace:0,merges:0,maxHeads:1,ballCharge:0,leaping:false,
 direction:'',vote:0,leapHits:0,ballHits:0,kingCasts:0,kingHits:0,kingGifts:0,
 speed:0,reversing:false,lean:0,heading:0,crash:0,breaks:0,chain:0,ice:false,drift:0,skid:0,roll:0,wobble:0,wait:0,tx:x,tz:z,face:i?Math.PI:0,armSpan:.32,power:null,active:0};
}
function basis(yaw){return {rx:cos(yaw),rz:-sin(yaw),fx:sin(yaw),fz:cos(yaw)}}
function local(p,b,x,z){return {x:p.x+b.rx*x+b.fx*z,z:p.z+b.rz*x+b.fz*z}}
function delta(a,b){return Math.atan2(sin(a-b),cos(a-b))}

// A fixed road network makes the landmarks learnable. Keep the center of each
// path clear of buildings but scatter lighter breakables across its edges.
const props=[
 // visual width, collision radius, minimum level to break
 [8.8,2.74,3],[8.6,2.65,3],[8.5,2.56,5],[10.8,3.3,4],
 [5.34,1.12,2],[6.9,1.73,2],[5.12,1.61,1],[9.25,2.8,3],
 [4.42,1.18,1],[2.55,.82,1],[5.2,1.47,2],[2.15,.46,1]
];
function village(){
 const list=[];
 let seed=5427;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 function add(k,x,z,s=1){
  const [w,r,need]=props[k];
  list.push({k,x,z,w:w*s,r:r*s,need,down:0,frost:0,thaw:0,tremor:0,flip:rand()>.5?1:-1});
 }
 // Landmarks, market stalls and street furniture.
 for(const a of [
  [2,10,23,1.12],[5,-8.4,18,1.47],[0,-20,8],[1,20,8],[6,-10.4,.4],[6,10.4,.4],
  [1,-17,-5],[0,17,-5],[6,-7,-17],[4,8.5,-17],[9,-6.7,-7],[9,7,-6],
  [11,-5.9,3.5],[11,6,3.5],[11,-5.5,10],[11,5.5,10],[10,-26,10],[9,-2.9,15.6],[9,3.2,24],[4,7,31,1.28],[4,-7.9,33,1.22],
  [5,-47,45,1.7],[0,-56,36],[4,-36,42],[4,-53,30],[8,-46,27],
  [3,45,46,1.5],[3,56,36],[10,40,25],[10,54,29],[10,35,43],
  [8,46,-27,1.65],[8,35,-39],[8,54,-44],[8,58,-29],[5,52,-22],
  [7,-53,-23,1.28],[7,-57,-35],[7,-37,-43],[6,-36,-36],[5,-54,-44]
 ]){
  // The architecture keeps its size as each district moves out.
  if(Math.abs(a[1])>=35){a[1]+=Math.sign(a[1])*23;a[2]+=Math.sign(a[2])*18}
  add(...a)
 }
 for(let i=0;i<5800&&list.length<302;i++){
  const x=rand()*206-103,z=rand()*170-85,p={x,z},zone=district(p);
  if(distance(p,zone)<14||hypot(x,z)<24||frozen(x,z))continue;
  const choices=[[6,1,0,9,4,11],[4,4,4,8,0,5],[3,10,10,11,1,6],[8,4,4,0,11],[7,7,6,9,5,4]][zones.indexOf(zone)];
  const k=choices[Math.floor(rand()*choices.length)],s=.78+rand()*.42,r=props[k][1]*s;
  const hard=k!==9&&k!==11;
  if(list.some(q=>distance(p,q)<q.r+r+(hard&&q.k!==9&&q.k!==11?5.3:3.4)))continue;
  if(!hard&&list.filter(o=>o.k===k).length>=(k===9?38:65))continue;
  if(hard&&jumps.some(j=>distance(p,j)<r+5.5))continue;
  if(roads.some(([A,B])=>{
   const dx=B.x-A.x,dz=B.z-A.z;
   const t=clamp(((x-A.x)*dx+(z-A.z)*dz)/(dx*dx+dz*dz));
   return hypot(x-A.x-t*dx,z-A.z-t*dz)<r+(hard?5.2:1.8)
  }))continue;
  add(k,x,z,s);
 }
 // Fixed gift types let players learn a route without moving any landmarks.
 list.filter(o=>o.k===9).forEach((o,i)=>{if(i%4===3)o.power='turbo'});
 return list
}
function newRound(sound=()=>{},visual=()=>{},free=false){
 const g={time:0,free,number:0,next:4.2,yaw:0,run:null,storm:null,kings:0,world:village(),
  people:[[0,-6.2],[-9,5.5],[10,6],[6,15],[-62,52],[63,-49],[-67,-51]].map((a,i)=>body(i,...a)),
  stars:zones.map(a=>({...a,taken:false})),found:0,peak:1,balls:[],sound,visual,random:Math.random,
  call:null,callTimes:{},specials:{},aim:null,tags:0,spray:0,snowfalls:0,patches:[],evaded:0,pickups:[],gifts:0,collected:0,tracks:[],toast:'',until:0};
 return g
}
function message(g,s,dur=1.5){g.toast=s;g.until=g.time+dur}
// Solo always drives seat zero. In the village a driver's inventory and
// score travel with their head, while the camera follows the shared body.
function localDriver(g){return g.people[g.seat??0]}
function localBody(g){const p=localDriver(g);return p.host||p}
function human(p){return p.human??(p.i===0)}
function driverName(g,p){
 if(g.online&&p.human&&p.nickname)return p.nickname;
 return g.online&&!p.i?'Frost':teams[p.i][0]
}
function closeTo(g,x,z,d=33){
 if(g.emit)return true; // Each receiver culls the shared effects around its own camera.
 const p=localBody(g);return hypot(p.x-x,p.z-z)<d
}
// Personal feedback is addressed to a driver or a crew at event time.
// A shot can still land after its original crew has split.
function cue(g,who,type,...args){
 const drivers=Array.isArray(who)?who:[who];
 for(const p of drivers){
  if(!human(p))continue;
  if(g.emit)g.emit(p.i,type,...args);
  else playCue(g,type,...args)
 }
}
function playCue(g,type,...args){
 if(type==='call')callMove(g,...args);
 else if(type==='message')message(g,...args);
 else if(type==='visual')g.visual(...args);
 else g.sound(...args)
}
// Only the local player's moves get a callout. Collapse a volley into
// one call, and let a larger fusion supersede the previous head count.
function callMove(g,kind){
 const fusion=kind.startsWith('merge'),shout=kind==='giant';
 const cooldown=fusion?1.25:kind==='ultra'||shout?4:2.2;
 if(g.time-(g.callTimes[kind]??-Infinity)<cooldown)return;
 // The ultimate gets its whole line, even if a Wrecking Ball fires.
 if(kind!=='king'&&g.call&&g.call.kind!=='start'){
  const age=g.time-g.call.time;
  if((g.call.kind==='giant'||g.call.kind==='king')&&age<g.call.duration)return;
  if(age<.85&&!shout&&!fusion&&kind!=='leap'&&kind!=='shield')return
 }
 g.call={kind,time:g.time,duration:shout||kind==='king'?2.2:1.32};
 g.callTimes[kind]=g.time
}
function hasReserve(p){return p.ultras>0||p.shields>0}
// The countdown belongs to a giant, not a particular head. Resolve it
// after collisions so a split on the final tick cancels the countdown.
function updateCrown(g){
 if(!g.free&&g.time+1e-9>=DURATION)return;
 let ready=null;
 for(const body of g.people){
  if(!body.crew)continue;
  if(body.crew.length<3){body.kingAt=null;continue}
  body.kingAt??=g.time+KING_CHARGE_TIME;
  // One sky per village. A second giant keeps its place while it stays fused.
  if(body.kingAt<=g.time+1e-9&&(!ready||body.kingAt<ready.kingAt))ready=body
 }
 if(!ready||g.storm)return;
 ready.kingAt=g.time+KING_CHARGE_TIME;
 // Follow the first human or the lead bot. The original crew keeps
 // the cast and lightning credit even if the giant splits.
 const p=ready.crew.find(human)??ready;
 g.storm={start:g.time,caster:p.i,crew:ready.crew.slice(),falling:[],dropped:0,strikes:0,bolt:null};
 for(const driver of ready.crew)driver.kingCasts++;
 g.kings++;
 if(g.emit)g.emit(null,'call','king');else callMove(g,'king');
 g.sound('king');
 g.visual('wave',p.x,.1,p.z,'king')
}
function dash(g,dx,dz,driver=g.people[0]){
 const p=driver.host||driver;
 if(p.dash>0||clearance(p)>.5)return;
 if(hypot(dx,dz)>.1&&p.speed<1)p.heading=Math.atan2(dx,dz);
 p.leaping=!!p.crew;
 p.reversing=false;p.speed=DASH_SPEED;p.dash=p.leaping?2.75:1.75;p.boost=.31;
 launch(p,p.leaping?LEAP_SPEED:2.3);
 if(p.leaping)for(const driver of p.crew)driver.jumps++;
 // Commit only on a successful launch. Switching Ultra mid-dash cannot
 // start or cancel a shield, even when this was the last charge.
 p.shielded=driver.armed&&driver.shields>0;
 if(p.shielded){
  driver.shields--;driver.shieldsUsed++;
  if(!hasReserve(driver))driver.armed=false;
  cue(g,driver,'message','Invulnerable dash  ·  '+driver.shields+' left',.85)
 }
 if(p.crew)syncCrew(p);
 cue(g,members(p),'sound',p.leaping?'leap':'dash');
 if(p.leaping||p.shielded)cue(g,members(p),'call',p.leaping?'leap':'shield')
 if(closeTo(g,p.x,p.z))g.visual('dash',p.x,p.y+.25,p.z,p.i)
}
// The same thrust and power limits apply to every skater. Limit launch
// force at low speeds, then spend a fixed amount of kinetic energy per tick.
function accelerate(speed,mass,dt){
 const inertia=1+.45*mass;
 return Math.min(speed+32*dt/inertia,sqrt(speed*speed+2*170*dt/inertia))
}
// Drive relative to the skater. A delayed camera can never steer the
// skater back toward the previous heading as it catches up after a turn.
function follow(g,dt){
 const p=localBody(g),h=elevation(p.x,p.z);
 const gap=delta(p.heading,g.yaw);
 g.yaw+=clamp(gap*(1-Math.exp(-6.6*dt)),-3.15*dt,3.15*dt);
 const rise=clamp(h-(g.floor??h),-2.1,2.1);
 g.floor=h-rise*Math.exp(-9*dt);
 const aim=h+clearance(p)*.86;
 g.lift=aim+((g.lift??aim)-aim)*Math.exp(-8*dt);
 const back=weight(p)*.76+p.speed*.085+(p.crew?4:0);
 g.pull=back+((g.pull??back)-back)*Math.exp(-3.1*dt)
}
function steer(p,dt,x,z,brake=false,turnStick=null){
 p.ice=frozen(p.x,p.z);
 // Speed stays a magnitude for growth, collisions and the camera. Change
 // direction only at rest, so pulling back first applies the usual brake.
 const forward=!brake&&hypot(x,z)>.05;
 if(!p.speed&&!p.air)p.reversing=brake;
 const stopping=p.reversing?forward:brake;
 const moving=(forward||brake)&&!stopping;
 const direction=p.reversing?-1:1;
 const desired=forward?Math.atan2(x,z):p.heading;
 const wheel=turnStick!==null;
 const gap=wheel?direction*turnStick:delta(desired,p.heading);
 const slip=p.ice?clamp((moving?abs(gap):1.2)-.24)*clamp(p.speed/CRUISE):0;
 p.drift+=(slip-p.drift)*Math.min(1,dt*8);
 const mass=weight(p),top=p.reversing?REVERSE_SPEED:overdrive(p)?TURBO_SPEED:CRUISE;
 const goal=p.boost?DASH_SPEED:p.air?p.speed:moving?top:0;
 if(moving){
  const turn=turnRate(p,p.ice,wheel)*dt;
  if(wheel)p.heading+=gap*turn;
  else if(p.speed<.35)p.heading=desired;
  else p.heading+=clamp(gap,-turn,turn)
 }
 // Turn the whole velocity vector. Mass affects acceleration, steering
 // and coasting distance but never cuts speed just for changing direction.
 if(goal>p.speed)p.speed=Math.min(goal,accelerate(p.speed,mass,dt));
 else{
  const drag=stopping?(p.ice?16:31):p.ice?2.45:8;
  p.speed=Math.max(goal,p.speed-dt*drag/(1+.15*mass))
 }
 // Freewheel down a grade. Scrubbing speed is a deliberate input.
 if(!p.air&&!p.reversing&&!stopping&&!p.ice&&p.speed>1&&p.speed<top+4){
  const downhill=elevation(p.x,p.z)-elevation(p.x+sin(p.heading),p.z+cos(p.heading));
  p.speed=Math.min(top+4,p.speed+dt*12*clamp(downhill-.05))
 }
 p.vx=sin(p.heading)*p.speed*direction;p.vz=cos(p.heading)*p.speed*direction;
 const bend=clamp(gap*1.38,-1,1)*clamp(p.speed/CRUISE);
 p.lean+=(bend-p.lean)*Math.min(1,dt*9);
 if(p.arm<.01)p.face+=delta(p.heading,p.face)*Math.min(1,dt*10);
}
function bounce(p,nx,nz){
 const dp=sin(p.heading)*nx+cos(p.heading)*nz;
 // Backing into a wall should stop the skater without spinning the camera.
 if(p.reversing){
  if(dp>0)p.speed=p.vx=p.vz=0;
  return
 }
 if(dp<0)p.heading=Math.atan2(sin(p.heading)-2*dp*nx,cos(p.heading)-2*dp*nz);
}
function burst(g,p,shed=p.mass*.87){
 const excess=p.mass;
 p.mass-=shed;
 if(shed<.004)return 0;
 const n=8+Math.floor(excess*4.7),start=p.heading+.07;
 for(let i=0;i<n;i++){
  const a=start+i*TAU/n,dx=sin(a),dz=cos(a),v=10+excess*1.08+1.3*cos(i*7);
  g.balls.push({x:p.x+dx*.5,y:p.y+1.06+.09*excess,z:p.z+dz*.5,
   vx:dx*v,vz:dz*v,vy:4.4+.5*sin(i*5),age:0,owner:p,shard:true,
   snow:shed/n,r:.19+.023*excess,power:null})
 }
 return n
}
// Leave the four starting lamps and the first gifts for the player.
function availableTo(p,o){
 if(p.crew?p.crew.some(human):human(p))return true;
 return o.k===11?abs(o.x)>=7||abs(o.z)>=11:o.k===9&&hypot(o.x,o.z)>=25
}
function nextPickup(g,p,range=Infinity){
 const gift=p.lamps===lampCapacity(p);
 let nearest=null;
 for(const o of g.world){
  if(o.down||o.k!==(gift?9:11)||!availableTo(p,o))continue;
  const d=distance(p,o);
  if(d<range){nearest=o;range=d}
 }
 if(gift&&human(p))for(const drop of g.pickups){
  const d=distance(p,drop);
  if(d<range){nearest=drop;range=d}
 }
 return nearest
}
// Test the rack on arrival, before the gift's growth can unlock another slot.
function giftReward(g,p,power){
 let reward='';
 if(p.lamps===lampCapacity(p)){
  p.lamps--;
  if(power==='turbo'){
   p.shields+=SHIELDS_PER_LAMP;
   reward='+'+SHIELDS_PER_LAMP+' dash shields'
  }else{
   p.ultras+=ULTRAS_PER_LAMP;
   reward='+'+ULTRAS_PER_LAMP+' Blizzard shots'
  }
  reward+='  ·  −1 lamp'
 }
 if(power){
  p.power=power;p.active=POWER_TIME;p.cool=0;
  cue(g,p,'sound','pickup',power);cue(g,p,'call',power)
  if(!p.host&&closeTo(g,p.x,p.z))g.visual('power',p.x,p.y+.25,p.z,power)
 }
 return reward
}
function toggleReserve(g,p=localDriver(g)){
 if(!hasReserve(p)){
  cue(g,p,'message',p.lamps===lampCapacity(p)?'Blue gift for shields  ·  Other gifts for shots':'Fill your lamps, then grab a gift');
  return
 }
 p.armed=!p.armed;
 const ready=p.shields?(p.ultras?'Blizzards + dash shields':'Dash shields'):'Blizzard shots';
 cue(g,p,'message',p.armed?'Ultra on  ·  '+ready:'Ultra off  ·  Reserve saved',1.2)
}
function present(g,p,o){
 if(!human(p)&&p.lamps<lampCapacity(p)&&!p.host&&!p.crew)return;
 const reward=giftReward(g,p,o.power),full=level(p)===5;
 o.down=24;p.points+=5;
 grow(g,p,1);
 if(!human(p))return;
 g.gifts++;
 cue(g,p,'visual','reward',o.x,elevation(o.x,o.z)+.55,o.z);
 if(!o.power)cue(g,p,'sound','gift');
 const bonus=o.power?powers[o.power].title:full?'Max snow':'+1 level';
 cue(g,p,'message',(reward||bonus)+'  ·  +5 pts',1.65)
}
function lamp(g,p,o){
 o.down=24;p.lampsTaken++;p.points+=2;
 grow(g,p,.24);
 p.lamps=Math.min(p.lamps+1,lampCapacity(p));
 if(!p.host&&closeTo(g,p.x,p.z))g.visual('light',o.x,elevation(o.x,o.z)+1.4,o.z);
 if(human(p)){
  cue(g,p,'sound','lamp');
  cue(g,p,'message',p.lamps===lampCapacity(p)?'Full!  Blue gifts give shields  ·  Others give shots':'Lamp collected!   +2 pts',1.38)
 }
}
function shedLamps(g,p){
 if(p.lamps&&closeTo(g,p.x,p.z))g.visual('lamps',p.x,p.y+sizeOf(p),p.z,p.lamps);
 p.lamps=0
}
function solid(o){return o.k<=3||o.k===7||o.k===10}
// Hard impacts lose a level. Lighter obstacles only knock loose progress
// within a level. Each driver pays the cost against their own snow.
function snowAfterImpact(p,heavy){
 const base=level(p)-1,extra=p.mass-base;
 return heavy&&base>0?base-1+Math.min(.72,extra):base+.35*extra
}
// The crash cooldown groups repeated contact with the same obstacle.
function registerCrash(p,cooldown){
 p.crash=cooldown;
 if(p.crew)p.crashesLeft--
}
function canSmash(p,o){return !!p.crew||level(p)>=o.need}
function softened(o){return o.frost>=2}
function smash(g,p,o){
 o.down=29;o.frost=o.thaw=o.tremor=0;
 for(const driver of members(p))driver.breaks++;
 if(closeTo(g,o.x,o.z))g.visual('break',o.x,elevation(o.x,o.z)+.6,o.z,o.k)
}
function crash(g,p,o,nx,nz){
 const heavy=solid(o),before=level(p),canBreak=canSmash(p,o);
 // Check impact speed before a reversing skater stops against the wall.
 if(p.crash>0||p.speed<2.7){bounce(p,nx,nz);return}
 if(!canBreak)bounce(p,nx,nz);
 if(!canBreak&&(!heavy||before===1||p.shielded)){
  cue(g,members(p),'message','Level '+o.need+' to smash',1);cue(g,members(p),'sound','bounce')
  return
 }
 if(canBreak){
  // Two hits soften the obstacle for a skater already big enough to smash it.
  const safe=softened(o);
  smash(g,p,o);
  if(safe)return
 }
 // Ordinary dashes already evade projectiles and coal. A shield also
 // absorbs the whole impact, without bypassing the level gate above.
 if(p.shielded)return;
 const strength=p.mass,remaining=snowAfterImpact(p,heavy);
 if(p.crew)for(const driver of p.crew){
  if(driver===p)continue;
  if(heavy)driver.lamps=0;
  driver.mass=snowAfterImpact(driver,heavy)
 }
 registerCrash(p,heavy?.65:.26);
 if(heavy){shedLamps(g,p);launch(p,canBreak?6.8:5.4)}
 else launch(p,3.6);
 const count=burst(g,p,Math.max(0,strength-remaining));
 if(members(p).some(human)){
  cue(g,members(p),'sound',canBreak?'crash':'bounce',strength);
  if(heavy&&before>1){
   cue(g,members(p),'visual','lost',p.x,p.y+headY(p)+1.8,p.z);
   cue(g,members(p),'message',(canBreak?'Smash!':'Bonk!')+'   −1 level   ·   '+count+' fragments',1.55)
  }else if(count)cue(g,members(p),'message','Snowburst!   '+count+' pieces',1)
 }
}
// The shared body is one target for direct hits and area effects. A
// throw from either head must clear the whole body before hitting a rival.
function canHit(owner,target){
 return !target.host&&target!==(owner.host||owner)&&!target.boost
}
function tag(g,p,s){
 const owner=s.owner;if(!canHit(owner,p))return;
 const pts=s.power==='ultra'?5:s.shard?3:1;
 owner.points+=pts;owner.chain++;p.hit=.15;
 for(const driver of members(p))grow(g,driver,s.snow);
 if(closeTo(g,p.x,p.z))g.visual('bonk',p.x,p.y+headY(p),p.z,p.i);
 if(human(owner)){
  if(s.shard)g.spray++;else g.tags++;
  cue(g,owner,'visual','score',p.x,p.y+headY(p)+1.2,p.z,pts);
  cue(g,owner,'sound',s.shard?'pop':'tag')
 }
 cue(g,members(p),'sound','catch')
}
function throwAt(g,p,q,ground=false){
 if(p.cool>0||p.boost>0||(q.host||q)===(p.host||p))return false;
 const scenery=q.k!==undefined;
 if(scenery&&!canPack(q))return false;
 // A full charge replaces the next legal throw with a free giant shot.
 // Keep its original owners even if they split before the ball lands.
 const crew=(p.host||p).crew;
 const giant=crew&&p.ballCharge>=1&&!ground;
 const ultra=!giant&&p.armed&&p.ultras>0&&!ground;
 const power=giant?'giant':ultra?'ultra':p.power,speed=p.power==='turbo'?35:28;
 // Each head throws from its own position across the shared body.
 const offset=giant||!crew?0:(2*crew.indexOf(p)/(crew.length-1)-1)*.57*scaleOf(p);
 const x=p.x+cos(p.heading)*offset,z=p.z-sin(p.heading)*offset,y=p.y+headY(p)*.85;
 const t=clamp(distance(q,p)/speed,.12,1.35),lead=ground?0:.75;
 const tx=q.x+(q.vx||0)*t*lead,tz=q.z+(q.vz||0)*t*lead;
 const flight=clamp(hypot(tx-x,tz-z)/speed,.12,1.36);
 const atTarget=elevation(tx,tz);
 const inAir=ground||scenery?0:Math.max(0,clearance(q)+q.vy*flight-8.5*flight*flight);
 const ty=atTarget+(scenery?Math.min(4.8,heightOf(q)*.61):ground?.05:headY(q)*.7+inAir);
 let vx=(tx-x)/flight,vz=(tz-z)/flight;
 const vy=(ty-y+6.5*flight*flight)/flight;
 if(crew&&!ground){
  // Box–Muller gives each throw an independent Gaussian yaw around its
  // lead angle. Rotate horizontally to keep speed and flight arc intact.
  const sigma=(crew.length+1)*Math.PI/180; // 3° for a pair, +1° per additional head.
  const normal=sqrt(-2*Math.log1p(-g.random()))*cos(TAU*g.random());
  const angle=normal*sigma,c=cos(angle),s=sin(angle);
  [vx,vz]=[vx*c+vz*s,vz*c-vx*s]
 }
 const snow=(.28+.045*p.mass)*(ultra?2:power==='thunder'?1.5:1);
 const r=giant?1.5:(ultra?.72:power==='thunder'?.54:.235)*(.95+.125*p.mass);
 const shot={x,y,z,vx,vy,vz,age:0,owner:p,power,r,snow};
 g.balls.push(shot);
 if(giant){
  shot.crew=crew;p.ballCharge=0;
  cue(g,crew,'call','giant')
 }
 if(ultra){
  cue(g,p,'call','ultra');
  p.ultras--;p.ultrasFired++;
  if(!p.ultras){
   if(!hasReserve(p))p.armed=false;
   cue(g,p,'message',p.armed?'Barrage over  ·  Dash shields on':'Barrage over  ·  Back to snowballs',1.2)
  }
 }
 p.cool=p.power==='turbo'?TURBO_DELAY:BASE_DELAY;
 p.face=Math.atan2(vx,vz);p.armSpan=p.cool;p.arm=p.armSpan;
 cue(g,giant?crew:p,'sound',power||'toss');
 return true
}
// Look a little over a second ahead, with room for three throws and their
// flight time. Use the full width of a giant, including for its passengers.
function firingPath(p){
 const bearing=p.reversing?p.heading+Math.PI:p.heading;
 return {dx:sin(bearing),dz:cos(bearing),r:radius(p),reach:clamp(p.speed*1.25,10,24)}
}
function contactDistance(p,o,path){
 if(!p.speed)return Infinity;
 const x=o.x-p.x,z=o.z-p.z;
 const ahead=x*path.dx+z*path.dz,side=x*path.dz-z*path.dx,r=path.r+o.r;
 if(ahead<=0||abs(side)>=r)return Infinity;
 // First contact with the near edge, not the centre of the building.
 const gap=Math.max(0,ahead-sqrt(r*r-side*side));
 if(gap>path.reach)return Infinity;
 if(p.air){
  const t=gap/p.speed;
  if(p.y+p.vy*t-8.5*t*t>elevation(o.x,o.z)+heightOf(o))return Infinity
 }
 return gap
}
function autoFire(g,p){
 if(p.cool||p.boost)return;
 const path=firingPath(p),{dx,dz}=path;
 let rival=null,best=Infinity;
 for(const q of g.people){
  if(!canHit(p,q))continue;
  const d=distance(p,q);
  if(d>32)continue;
  const cost=d-.35*((q.x-p.x)*dx+(q.z-p.z)*dz);
  if(cost<best){rival=q;best=cost}
 }
 let obstacle=null,first=Infinity,scenery=null;
 for(const o of g.world){
  if(!canPack(o)||o.thaw||abs(o.x-p.x)>32||abs(o.z-p.z)>32)continue;
  const d2=(o.x-p.x)**2+(o.z-p.z)**2;
  if(d2>32*32)continue;
  const gap=contactDistance(p,o,path);
  if(gap<first){first=gap;obstacle=o}
  if(rival||obstacle)continue;
  const cost=sqrt(d2)-.35*((o.x-p.x)*dx+(o.z-p.z)*dz)-3*(o.frost||0);
  if(cost<best){scenery=o;best=cost}
 }
 const target=obstacle||rival||scenery;
 if(g.online)p.aim=target;
 else if(!p.i)g.aim=target;
 if(!target)return;
 if(!human(p)&&p.ultras&&target.i!==undefined)p.armed=true;
 throwAt(g,p,target)
}

function intent(g,p,dt,input){
 if(human(p))return g.online?input[p.i]:input;
 p.wait-=dt;
 // Chase a nearby human outside this body. Seat zero can be a bot too.
 let me=g.people[0];
 if(g.online){
  let nearest=Infinity;
  for(const q of g.people){
   if(!human(q)||(q.host||q)===(p.host||p))continue;
   const d=distance(p,q);
   if(d<nearest){nearest=d;me=q.host||q}
  }
  if(nearest===Infinity)me=p
 }
 const dist=distance(me,p);
 // Pickle and Riot plan routes using the same nearby pickups as the map.
 // The first two rivals chase the player. The others patrol the towns.
 if((p.i===3||p.i===4)&&(p.wait<0||p.pickup?.down)){
  p.pickup=nextPickup(g,p,45);
  if(p.pickup){p.tx=p.pickup.x;p.tz=p.pickup.z;p.wait=.45}
 }
 if(p.wait<0||hypot(p.tx-p.x,p.tz-p.z)<1.45){
  const a=g.random()*TAU,r=6+11*g.random();
  // A co-driver can't chase their own body. Pick a route of their own.
  const goal=p!==me&&p.host!==me&&(dist<24||p.i<=2)?me:zones[(p.i+Math.floor(g.time/42))%5];
  p.tx=clamp(goal.x+sin(a)*r,-101,101);p.tz=clamp(goal.z+cos(a)*r,-83,83);
  p.wait=1.3+g.random()*2.3
 }
 // A giant with a human head leaves the Dash button in human hands.
 const leap=p.crew&&!p.crew.some(human)&&dist>30&&dist<44;
 const dodge=!p.crew&&!p.host&&p.shields&&dist<10&&dist>3;
 if((leap||dodge)&&!p.dash&&!p.air&&
    (me.x-p.x)*sin(p.heading)+(me.z-p.z)*cos(p.heading)>.8*dist){
  if(p.shields)p.armed=true;
  dash(g,p.tx-p.x,p.tz-p.z,p)
 }
 return {x:p.tx-p.x,z:p.tz-p.z}
}
// Express each driver's aim as a signed turn on the same steering wheel.
// Opposite votes cancel. An idle driver lets the other take the wheel.
function steeringDirection(input,vote){
 if(!input.brake&&hypot(input.x,input.z)<=.05)return '';
 if(input.brake)return '↓';
 return vote<-.15?'←':vote>.15?'→':'↑'
}
function steerTogether(p,dt,inputs){
 let sum=0,votes=0,brake=false;
 for(let i=0;i<p.crew.length;i++){
  const q=p.crew[i],input=inputs[i],previous=q.direction;
  const aim=input.x||input.z?delta(Math.atan2(input.x,input.z),p.heading):0;
  q.vote=clamp(input.turn??aim,-1,1);
  q.direction=steeringDirection(input,q.vote);
  // Each human can charge a shot with their own arrow, even if everyone
  // else turns the other way. Bot-only giants retain one charging head.
  if((human(q)||(!i&&!p.crew.some(human)))&&q.ballCharge<1){
   if(q.direction!==previous)q.ballCharge=0;
   if(q.direction)q.ballCharge+=dt/BALL_CHARGE_TIME;
   if(q.ballCharge>=1-1e-9)q.ballCharge=1
  }
  if(q.direction){sum+=q.vote;votes++}
  brake||=!!input.brake;
  if(i&&q.arm<.01)q.face+=delta(p.heading,q.face)*Math.min(1,dt*10)
 }
 steer(p,dt,0,votes,brake,sum/Math.max(1,votes))
}
function syncCrew(p){
 for(let i=1;i<p.crew.length;i++){
  const q=p.crew[i];
  q.x=p.x;q.y=p.y;q.z=p.z;q.vx=p.vx;q.vy=p.vy;q.vz=p.vz;
  q.heading=p.heading;q.speed=p.speed;q.reversing=p.reversing;
  q.air=p.air;q.ice=p.ice;q.roll=p.roll;q.jumpLock=p.jumpLock;
  q.boost=p.boost;q.dash=p.dash;q.shielded=p.shielded;q.crash=p.crash
 }
}
function merge(g,p,q){
 const a=members(p),b=members(q),crew=a.concat(b);
 // Average momentum by head count. Carry forward the more damaged
 // body's crash budget so recruiting another head never repairs a giant.
 const share=b.length/crew.length;
 for(const k of ['x','z','vx','vz','vy'])p[k]+=(q[k]-p[k])*share;
 p.speed=hypot(p.vx,p.vz);
 if(p.speed>.01)p.heading=Math.atan2(p.vx,p.vz)+(p.reversing?Math.PI:0);
 p.air||=q.air;p.leaping||=q.leaping;
 p.y=Math.max(elevation(p.x,p.z),p.y,q.y);
 for(const k of ['boost','dash','jumpLock','crash'])p[k]=Math.max(p[k],q[k]);
 p.crashesLeft=Math.min(p.crashesLeft||CRASHES_TO_SPLIT,q.crashesLeft||CRASHES_TO_SPLIT);
 // A newly joined lower-numbered seat can become the host. Carry the
 // earlier countdown across the handoff without adding the timers together.
 if(q.kingAt!==null&&(p.kingAt===null||q.kingAt<p.kingAt))p.kingAt=q.kingAt;
 q.kingAt=null;
 // Always replace the array. In-flight shots retain their original crew.
 p.crew=crew;
 for(const driver of crew){
  const keepCharge=(driver===p||human(driver))&&(a.includes(driver)?a:b).length>1;
  if(driver!==p){
   driver.host=p;driver.crew=null;driver.crashesLeft=0;driver.leaping=false
  }
  driver.merges++;driver.maxHeads=Math.max(driver.maxHeads,crew.length);
  if(!keepCharge){driver.vote=0;driver.direction='';driver.ballCharge=0}
 }
 syncCrew(p);
 if(closeTo(g,p.x,p.z))g.visual('merge',p.x,p.y+sizeOf(p),p.z,q.i);
 if(!p.i)g.aim=null;
 cue(g,crew,'sound','merge');cue(g,crew,'call','merge'+crew.length)
}
function split(g,p){
 const crew=p.crew;
 syncCrew(p);
 p.crew=null;p.kingAt=null;p.crashesLeft=0;p.ballCharge=0;p.leaping=false;
 for(const q of crew){
  q.host=null;q.ballCharge=0;q.grace=MERGE_GRACE;q.direction='';q.vote=0
 }
 // Fan out from the original driver. Try wider rings at a wall or
 // in a crowd, checking every previously placed skater.
 for(let i=1;i<crew.length;i++){
  const q=crew[i],r=radius(q),gap=radius(p)+r+.45;
  const start=p.heading+Math.PI/2+TAU*(i-1)/(crew.length-1);
  place:for(let ring=0;ring<7;ring++)for(let j=0;j<16;j++){
   const angle=start+Math.ceil(j/2)*(j%2?1:-1)*TAU/16;
   const pos={x:p.x+(gap+ring*2)*sin(angle),z:p.z+(gap+ring*2)*cos(angle)};
   if(abs(pos.x)+r>BOUND_X||abs(pos.z)+r>BOUND_Z)continue;
   if(crew.some((other,k)=>k<i&&distance(pos,other)<r+radius(other)+.2))continue;
   if(g.world.some(o=>canPack(o)&&distance(pos,o)<r+o.r))continue;
   q.x=pos.x;q.z=pos.z;break place
  }
  const floor=elevation(q.x,q.z);
  q.y=q.air?Math.max(q.y,floor):floor;q.wait=0
 }
 if(closeTo(g,p.x,p.z))g.visual('split',p.x,p.y+sizeOf(p),p.z,crew[1].i);
 cue(g,crew,'sound','split');cue(g,crew,'message','Back in control!',1.1)
}
// Reserve the pickup immediately and animate it flying to the giant.
// Leave the spawn point in place for the map and the next respawn.
function pickupReach(p){return radius(p)+PICKUP_ASSIST+(p.crew?MAGNET_REACH:0)}
function pullPickup(g,p,o){
 if(!p.crew||distance(p,o)<=radius(p)||!closeTo(g,p.x,p.z))return;
 g.visual('pull',o.x,elevation(o.x,o.z)+.5,o.z,{target:p,lamp:o.k===11,power:o.power})
}
function ram(g,p){
 const r=radius(p),reachForGifts=pickupReach(p);
 if(abs(p.x)+r>BOUND_X){
  const d=Math.sign(p.x);p.x=d*(BOUND_X-r);bounce(p,-d,0)
 }
 if(abs(p.z)+r>BOUND_Z){
  const d=Math.sign(p.z);p.z=d*(BOUND_Z-r);bounce(p,0,-d)
 }
 for(const o of g.world){
  const reach=o.r+(o.k===9||o.k===11?reachForGifts:r);
  if(o.down||abs(o.x-p.x)>reach||abs(o.z-p.z)>reach)continue;
  const d=distance(o,p);if(d>=reach)continue;
  const feet=clearance(p);
  if(o.k===9||o.k===11){
   if(feet<(o.k===9?1.45:2.5)&&availableTo(p,o)){
    pullPickup(g,p,o);
    const collect=o.k===9?present:lamp;
    for(const driver of members(p))collect(g,driver,o)
   }
   continue
  }
  const obstacleHeight=heightOf(o);
  if(feet>.25&&p.y>elevation(o.x,o.z)+obstacleHeight)continue;
  const nx=d?(p.x-o.x)/d:1,nz=d?(p.z-o.z)/d:0;
  crash(g,p,o,nx,nz);
  if(!o.down){p.x=o.x+nx*(radius(p)+o.r+.025);p.z=o.z+nz*(radius(p)+o.r+.025)}
 }
}
// Collision heights are independent of the camera. Gift boxes and lamps
// stay available to collect, even when a shot crosses their footprint.
const objectHeights=[5.5,5.5,13,8.5,3.9,5.2,3.1,5.5,2.7,0,4,0];
function heightOf(o){return objectHeights[o.k]*(o.w?o.w/props[o.k][0]:1)}
function canPack(o){return !o.down&&o.k!==9&&o.k!==11}
function sceneryHit(g,s){
 if(s.shard)return null;
 for(const o of g.world){
  const reach=o.r+s.r;
  if(!canPack(o)||abs(o.x-s.x)>reach||abs(o.z-s.z)>reach)continue;
  if((o.x-s.x)**2+(o.z-s.z)**2>reach*reach)continue;
  const y=elevation(o.x,o.z);
  if(s.y+s.r>=y&&s.y-s.r<=y+heightOf(o))return o
 }
 return null
}
function packSnow(g,o,s){
 const player=s.owner,nearby=closeTo(g,o.x,o.z,38);
 const floor=elevation(o.x,o.z);
 const top=floor+Math.min(5.4,heightOf(o)*.7);
 o.tremor=.16;
 if(o.thaw>0)return;
 const first=!o.frost;
 o.frost=Math.min(3,(o.frost||0)+(s.power==='thunder'||s.power==='ultra'||s.power==='giant'?3:1));
 o.melt=8;
 if(first){
  player.points++;
  cue(g,player,'visual','score',o.x,top+1.25,o.z,1)
 }
 cue(g,player,'sound','pack',o.frost);
 if(o.frost<3)return;
 // A short rest between releases makes sweeping different targets worthwhile.
 o.frost=0;o.thaw=6;o.tremor=.36;
 player.points+=3;
 if(human(player)){
  g.snowfalls++;cue(g,player,'sound','avalanche');
  cue(g,player,'visual','avalanche',o.x,top,o.z);
  if(g.emit)g.visual('flurry',o.x,top,o.z,player.i);
 }else if(nearby)g.visual('flurry',o.x,top,o.z);
 // Only clear the shooter's route. A shower off to the side still leaves
 // the scenery in place, even when caught in a Blizzard's blast.
 const body=player.host||player;
 if(contactDistance(body,o,firingPath(body))<Infinity)smash(g,body,o);
 const n=solid(o)?18:12;
 const origin=Math.atan2(s.vx,s.vz);
 for(let i=0;i<n;i++){
  const a=origin+TAU*i/n,dx=sin(a),dz=cos(a),v=8.8+1.5*sin(i*8);
  g.balls.push({x:o.x+dx*o.r*.8,z:o.z+dz*o.r*.8,y:top,
   vx:dx*v,vz:dz*v,vy:1.75+sin(i*3.4),age:0,owner:player,
   snow:.11,r:.28,shard:true,power:null})
 }
}
function leavePowder(g,s){
 if(!human(s.owner)||s.shard||abs(s.x)>BOUND_X||abs(s.z)>BOUND_Z)return;
 const last=g.patches.find(a=>distance(a,s)<.82);
 if(last){last.t=g.time;last.r=Math.min(1.28,last.r+.15);return}
 g.patches.push({x:s.x,z:s.z,t:g.time,r:.78});
 if(g.patches.length>48)g.patches.shift()
}
function collectPowder(g){
 for(let j=g.patches.length-1;j>=0;j--){
  const a=g.patches[j];
  if(g.time-a.t>7){g.patches.splice(j,1);continue}
  for(const p of g.people){
   if(p.host||p.air||distance(a,p)>radius(p)+a.r*.8)continue;
   const crew=members(p);
   if(crew.every(q=>q.mass>=MAX_SNOW))continue;
   for(const driver of crew)grow(g,driver,.19*a.r);
   if(closeTo(g,a.x,a.z))g.visual('puff',a.x,elevation(a.x,a.z)+.13,a.z);
   g.patches.splice(j,1);break
  }
 }
}
// A Blizzard tags the whole group and shakes up to three nearby objects.
// Each shower uses the ordinary thaw delay, scoring and fragment physics.
function blizzard(g,s,hit){
 for(const q of g.people)if(q===hit||distance(q,s)<=ULTRA_RADIUS)tag(g,q,s);
 const nearby=g.world.filter(o=>canPack(o)&&!o.thaw&&distance(o,s)<=ULTRA_RADIUS);
 nearby.sort((a,b)=>distance(a,s)-distance(b,s));
 for(const o of nearby.slice(0,3))packSnow(g,o,s);
 if(closeTo(g,s.x,s.z,45)){
  g.visual('wave',s.x,.1,s.z,'ultra');g.sound('boom',s.x,s.z)
 }
}
// Score one launch per opposing body. Credits stay with the drivers
// who triggered the move, even across a split or another merge.
function shockwave(g,crew,center,kind){
 let hits=0;
 for(const target of g.people){
  if(target.host||target.boost||distance(target,center)>SHOCK_RADIUS)continue;
  if(crew.some(driver=>(driver.host||driver)===target))continue;
  launch(target,8.5);target.hit=.15;hits++;
  if(target.crew)syncCrew(target)
 }
 if(hits){
  for(const driver of crew){
   driver.points+=3*hits;
   if(kind==='king')driver.kingHits+=hits;
   else if(kind==='leap')driver.leapHits+=hits;else driver.ballHits+=hits
  }
  if(g.emit){
   for(const driver of crew)if(human(driver))g.emit(driver.i,'award',kind,hits)
  }else if(!crew[0].i){
   const old=g.specials[kind];
   g.specials[kind]={time:g.time,hits:hits+(old&&g.time-old.time<.65?old.hits:0)}
  }
 }
 if(kind==='king'||closeTo(g,center.x,center.z,45)){
  g.visual('wave',center.x,.1,center.z,kind);
  if(kind==='king')g.sound('lightning',center.n);else g.sound('boom',center.x,center.z)
 }
}
// A falling parcel keeps its landing spot even when the player turns.
// Try adjacent lanes to avoid buildings and marked coal landing zones.
function stormSpot(g,p,b,side,ahead){
 for(const dz of [0,6,-6,12,-12])for(const dx of [0,5,-5,10,-10]){
  const spot=local(p,b,side+dx,ahead+dz);
  spot.x=clamp(spot.x,2-BOUND_X,BOUND_X-2);
  spot.z=clamp(spot.z,2-BOUND_Z,BOUND_Z-2);
  if(g.run?.drops.some(d=>!d.power&&!d.done&&distance(d,spot)<3.75))continue;
  if(!g.world.some(o=>canPack(o)&&distance(o,spot)<o.r+1))return spot
 }
 return {x:p.x,z:p.z}
}
function kingStorm(g){
 const s=g.storm,t=g.time-s.start+1e-9,p=g.people[s.caster];
 // The solo camera only follows the local skater. Rival storms follow
 // their own caster's heading for both presents and lightning.
 const b=basis(!g.online&&human(p)?g.yaw:p.heading);
 while(s.dropped<KING_GIFTS&&t>=s.dropped*.25){
  const i=s.dropped++,lane=[-1,1,0,1,-1,0][i%6];
  const spot=stormSpot(g,p,b,lane*(8+i%5*2)+sin(i*7)*2,12+i*8%21);
  s.falling.push({...spot,born:i*.25,fall:1.25+.1*(i%4),power:i%3===1?'turbo':null})
 }
 for(let i=s.falling.length-1;i>=0;i--){
  const d=s.falling[i];
  if(t<d.born+d.fall)continue;
  s.falling.splice(i,1);
  g.pickups.push({x:d.x,z:d.z,age:0,power:d.power,royal:true});
  g.visual('land',d.x,elevation(d.x,d.z),d.z,'king')
 }
 if(s.strikes<KING_STRIKES&&t>=.65+s.strikes*1.2){
  const n=s.strikes++;
  // With seven heads together there are no rivals. Strike the ground
  // instead so the lightning still leaves fresh powder along the route.
  const rivals=g.people.filter(q=>{
   if(q.host||q.boost||s.crew.some(r=>(r.host||r)===q))return false;
   const x=q.x-p.x,z=q.z-p.z,forward=x*b.fx+z*b.fz;
   return forward>3&&forward<38&&abs(x*b.rx+z*b.rz)<9+forward*.55
  });
  const {x,z}=rivals.length?rivals[n%rivals.length]:stormSpot(g,p,b,(n%2?1:-1)*(9+n%3*3),16+n%3*5);
  s.bolt={x,z,n,time:g.time};
  shockwave(g,s.crew,s.bolt,'king');
  g.visual('flurry',x,elevation(x,z)+.3,z);
  for(let i=0;i<6;i++){
   const a=i*TAU/6;
   leavePowder(g,{owner:p,x:x+4*cos(a),z:z+4*sin(a)})
  }
 }
 if(t>=KING_TIME)g.storm=null
}
function updateBalls(g,dt){
 for(let i=g.balls.length-1;i>=0;i--){
  const s=g.balls[i];
  s.x+=s.vx*dt;s.y+=s.vy*dt-6.5*dt*dt;s.z+=s.vz*dt;s.vy-=13*dt;s.age+=dt;
  let hit=null;
  for(const p of g.people){
   if(!canHit(s.owner,p)||s.crew?.some(driver=>(driver.host||driver)===p))continue;
   if(distance(p,s)<radius(p)+s.r&&s.y>p.y-s.r&&s.y<p.y+headY(p)+scaleOf(p)*.73+s.r){
    hit=p;break
   }
  }
  const o=hit?null:sceneryHit(g,s);
  const landed=s.y<elevation(s.x,s.z)+(s.power==='giant'?s.r:.08);
  if(hit||o||landed||abs(s.x)>BOUND_X+2||abs(s.z)>BOUND_Z+2||s.age>2.3){
   if(s.power==='giant'){
    if(o)packSnow(g,o,s);
    shockwave(g,s.crew,s,'giant')
   }else if(s.power==='ultra')blizzard(g,s,hit);
   else{
    if(o)packSnow(g,o,s);
    else if(landed&&!hit)leavePowder(g,s);
    if(s.power==='thunder'){
     for(const q of g.people)if(q===hit||Math.hypot(q.x-s.x,q.z-s.z,Math.max(0,q.y-s.y))<3.6)tag(g,q,s);
     g.visual('wave',s.x,.1,s.z,'thunder');g.sound('boom',s.x,s.z)
    }else if(hit)tag(g,hit,s)
   }
   if(!s.shard&&closeTo(g,s.x,s.z))g.visual('puff',s.x,Math.max(0,s.y),s.z,s.owner.i);
   g.balls.splice(i,1)
  }
 }
 // Overlapping barrages can trigger many showers in one tick. Retire the
 // oldest fragments first, keeping every skater's aimed shots in flight.
 let excess=g.balls.length-(PROJECTILE_LIMIT-1);
 if(excess>0)g.balls=g.balls.filter(s=>{
  if(!s.shard||excess<=0)return true;
  excess--;
  return false
 })
}
function runStart(g){
 const players=g.people.filter(human);
 const p=players[g.number%players.length]||g.people[0],sign=g.number%2?-1:1,b=basis(g.online?p.heading:g.yaw),line=.18*sign;
 // Cross in front of a moving skater. Lock the warning line when the bells
 // start so a change of direction can still evade the entire pass.
 const n={x:clamp(p.x+clamp(p.vx*2.9,-46,46),-BOUND_X+6,BOUND_X-6),
          z:clamp(p.z+clamp(p.vz*2.9,-46,46),-BOUND_Z+6,BOUND_Z-6)};
 const drops=[];
 for(let i=-8;i<=8;i++){
  const s=2.62*i,q=local(n,b,s,s*line);
  if(abs(q.x)>BOUND_X-1||abs(q.z)>BOUND_Z-1)continue;
  drops.push({...q,s,release:2.37+sign*s/17,fall:1.04,done:false})
 }
 const valid=drops.filter(q=>q.s!==0&&!g.world.some(o=>!o.down&&distance(q,o)<o.r+1.2));
 const good=(valid.length?valid:drops).slice().sort((a,b)=>abs(a.s-sign*5.24)-abs(b.s-sign*5.24))[0];
 good.power=g.number%2?'thunder':'turbo';
 // Reserve a landing zone for every present, including any still on
 // the ground from the last pass. Never paint danger over a reward.
 const safe=[good,...g.pickups,...(g.storm?.falling??[]),...g.world.filter(o=>o.k===9&&!o.down)];
 for(let i=drops.length-1;i>=0;i--){
  if(drops[i]!==good&&safe.some(gift=>distance(gift,drops[i])<3.75))drops.splice(i,1)
 }
 const altitude=Math.max(...drops.map(d=>elevation(d.x,d.z)),elevation(p.x,p.z)-1);

 g.run={n,sign,line,b,drops,altitude,t:0,beat:-1,tagged:false};
 g.number++;g.next=g.time+13;g.sound('bells')
}
function planePos(r,t){
 const s=(t-2.37)*17*r.sign;
 return {...local(r.n,r.b,s,3.9+s*r.line),s,y:r.altitude+7.2+.48*cos(t*3.1)+s*s*.0016}
}
function parcelPos(r,d){
 const a=planePos(r,d.release),t=clamp((r.t-d.release)/d.fall);
 return {x:a.x+(d.x-a.x)*t,z:a.z+(d.z-a.z)*t,y:a.y*(1-t*t)+(elevation(d.x,d.z)+.20)*t*t}
}
function sleigh(g,dt){
 if(g.time>=g.next&&(g.free||g.time<DURATION-5)&&!g.run)runStart(g);
 const r=g.run;
 if(r){
  r.t+=dt;const beat=Math.floor(r.t*3.4);
  if(beat!==r.beat&&beat<12){r.beat=beat;g.sound('jingle',beat)}
  for(const d of r.drops){
   if(d.done||r.t<d.release+d.fall)continue;
   d.done=true;
   if(d.power){
    g.pickups.push({x:d.x,z:d.z,power:d.power,age:0});
    g.sound('land');g.visual('land',d.x,elevation(d.x,d.z)+.15,d.z,d.power);continue
   }
   g.visual('coal',d.x,elevation(d.x,d.z)+.25,d.z);if(closeTo(g,d.x,d.z,24))g.sound('parcel');
   for(const p of g.people){
    if(p.host||distance(p,d)>1.5+radius(p)*.62||p.boost||p.crash||clearance(p)>1.4)continue;
    if(p.crew)for(const driver of p.crew)if(driver!==p){driver.lamps=0;driver.mass*=.34}
    shedLamps(g,p);p.mass*=.34;launch(p,8.5);registerCrash(p,.46);p.reversing=false;p.speed=16.5;
    p.heading=Math.atan2(p.x-d.x,p.z-d.z-.01);
    if(members(p).some(human)){cue(g,members(p),'sound','ouch');cue(g,members(p),'visual','hit');r.tagged=true;cue(g,members(p),'message','Sleigh hit!   Snow scattered',1.1)}
   }
  }
  if(r.t>5){if(!r.tagged){g.evaded++;g.sound('clear')}g.run=null}
 }
 for(let i=g.pickups.length-1;i>=0;i--){
  const drop=g.pickups[i];drop.age+=dt;
  const player=g.people.find(q=>!q.host&&members(q).some(human)&&distance(drop,q)<pickupReach(q)+1.3&&clearance(q)<1.6);
  if(player){
   pullPickup(g,player,drop);
   const reward=giftReward(g,player,drop.power);
   for(const driver of members(player)){
    if(driver!==player)giftReward(g,driver,drop.power);
    if(drop.royal){driver.kingGifts++;driver.points+=5}
    grow(g,driver,drop.royal?1:1.55)
   }
   if(!drop.royal)g.collected++;
   g.visual('reward',drop.x,elevation(drop.x,drop.z)+.6,drop.z);
   if(drop.royal){
    if(!drop.power)cue(g,members(player),'sound','gift');
    cue(g,members(player),'message',(reward||'Royal gift')+'  +5',1.1)
   }else cue(g,members(player),'message',reward||'Gift!   '+powers[drop.power].title,1.55);
   g.pickups.splice(i,1)
  }else if(drop.age>(drop.royal?8:15))g.pickups.splice(i,1)
 }
}
function step(g,dt,input){
 g.time+=dt;
 for(const o of g.world){
  if(o.tremor>0)o.tremor=Math.max(0,o.tremor-dt);
  if(o.thaw>0)o.thaw=Math.max(0,o.thaw-dt);
  if(o.frost&&(o.melt-=dt)<=0)o.frost=0;
  if(!o.down)continue;
  o.down=Math.max(0,o.down-dt);
  if(!o.down&&(g.people.some(q=>distance(q,o)<o.r+radius(q)+1.5)||
     (o.k===9&&g.run?.drops.some(d=>!d.done&&distance(d,o)<3.75))))o.down=2
 }
 for(const p of g.people){
  for(const key of ['boost','dash','arm','hit','cool','crash','active','skid','jumpLock','grace'])p[key]=p[key]<=dt+1e-9?0:p[key]-dt;
  if(!p.boost)p.shielded=false;
  if(p.power&&!p.active){p.power=null;cue(g,p,'sound','fade')}
 }
 for(const p of g.people){
  if(p.host)continue;
  if(p.crew)steerTogether(p,dt,p.crew.map(q=>intent(g,q,dt,input)));
  else{
   const a=intent(g,p,dt,input);
   steer(p,dt,a.x,a.z,a.brake,a.turn)
  }
  p.x+=dt*p.vx;p.z+=dt*p.vz;vertical(g,p,dt);
  const len=dt*p.speed;
  p.roll+=p.reversing?-len:len;p.wobble=.028*sin(g.time*5+p.i);
  if(!p.air&&!p.ice&&len>0){
   for(const driver of members(p))grow(g,driver,len*.053)
  }
  if(!p.air&&p.skid<=0&&len>0&&closeTo(g,p.x,p.z,39)){
   p.skid=.059;
   g.tracks.push({x:p.x,z:p.z,r:sizeOf(p),ice:p.ice,t:g.time,i:p.i})
  }
 }
 for(let i=1;i<g.people.length;i++)for(let j=0;j<i;j++){
  const a=g.people[i],p=g.people[j];
  if(p.host||a.host||p.shielded||a.shielded||p.grace||a.grace)continue;
  if(distance(a,p)>=radius(a)+radius(p)||a.y>p.y+headY(p)||p.y>a.y+headY(a))continue;
  merge(g,p,a)
 }
 for(const p of g.people){
  if(p.host)continue;
  ram(g,p);
  const floor=elevation(p.x,p.z);
  if(!p.air||p.y<floor)p.y=floor;
  if(p.crew)syncCrew(p)
 }
 for(const s of g.stars){
  if(s.taken)continue;
  const me=g.people.find(q=>!q.host&&members(q).some(human)&&distance(q,s)<radius(q)+1.42);
  if(me){
   s.taken=true;g.found++;
   for(const driver of members(me)){driver.points+=15;grow(g,driver,.85)}
   cue(g,members(me),'message',g.found===5?'All five stars!   +15':s.name+'   +15',2.4);
   g.visual('power',s.x,elevation(s.x,s.z)+1,s.z,'star');cue(g,members(me),'sound','star')
  }
 }
 while(g.tracks.length&&g.time-g.tracks[0].t>2.6)g.tracks.shift();
 for(const p of g.people)autoFire(g,p);
 collectPowder(g);updateBalls(g,dt);
 if(g.storm)kingStorm(g);
 sleigh(g,dt);
 // Finish all contacts before separating, including sleigh impacts.
 for(const p of g.people)if(p.crew){
  if(!p.crashesLeft)split(g,p);
  else if(p.crash)syncCrew(p)
 }
 updateCrown(g);
 follow(g,dt)
}
if(typeof module!=='undefined')module.exports={members,KING_CHARGE_TIME,KING_TIME,KING_GIFTS,KING_STRIKES,BALL_CHARGE_TIME,SHOCK_RADIUS,CRASHES_TO_SPLIT,MERGE_GRACE,steerTogether,nextPickup,lampCapacity,toggleReserve,ULTRAS_PER_LAMP,SHIELDS_PER_LAMP,ULTRA_RADIUS,BOUND_X,BOUND_Z,basis,delta,local,roads,follow,newRound,step,runStart,throwAt,dash,steer,turnRate,tag,burst,crash,level,scaleOf,frozen,parcelPos,planePos,updateBalls,grow,accelerate,CRUISE,REVERSE_SPEED,DURATION,elevation,clearance,jumps,solid,canPack,heightOf};
