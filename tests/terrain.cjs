'use strict';
const assert=require('node:assert/strict');
const {BOUND_X,BOUND_Z,newRound,step,runStart,level,crash,elevation,frozen,clearance,jumps,parcelPos,updateBalls,throwAt,CRUISE}=require('../src/play/physics.js');
const dt=1/90,still={x:0,z:0};
const tick=(g,n,input=still)=>{while(n-->0)step(g,dt,input)};
function solo(){
 const sounds=[],effects=[];
 const g=newRound((k)=>sounds.push(k),(k)=>effects.push(k),true);
 g.next=Infinity;g.world=[];g.stars=[];g.people.length=1;
 return {g,p:g.people[0],sounds,effects}
}
function prop(k,p,need=1){return {k,x:p.x,z:p.z,r:1,need,down:0}}
// Gifts have no break effect or explosion, even at maximum size. A pickup
// won't award points twice or regrow under a stationary character.
for(const mass of [0,1.8,3.8,5]){
 const {g,p,sounds,effects}=solo();
 p.mass=mass;const gift=prop(9,p);g.world.push(gift);
 tick(g,5);
 assert.equal(p.mass,Math.min(mass+1,5));assert.equal(p.points,5);
 assert.equal(p.breaks,0);assert.equal(g.balls.length,0);
 assert(sounds.includes('gift')&&effects.includes('reward'));
 assert(!sounds.includes('crash')&&!effects.includes('break'));
 tick(g,25*90);assert(gift.down>0);p.x+=8;tick(g,3*90);assert.equal(gift.down,0)
}
for(const [mass,capacity] of [[0,1],[2,2],[4,3]]){
 const {g,p,effects}=solo();p.mass=mass;
 for(let i=0;i<3;i++){g.world.push(prop(11,p));tick(g,1)}
 assert.equal(p.lamps,capacity);assert.equal(p.points,6);assert.equal(p.lampsTaken,3);
 assert.equal(p.breaks,0);assert(p.mass>mass);
 p.speed=CRUISE;const house=prop(0,p,3),before=level(p);
 crash(g,p,house,0,-1);
 assert.equal(level(p),Math.max(1,before-1));
 if(before>1){assert.equal(p.lamps,0);assert(effects.includes('lamps'));assert(p.air)}
}
// Solid objects always cost one level when struck at speed. Small scenery
// bursts only the portion above the most recent level boundary.
for(const k of [0,1,2,3,4,5,6,7,8,10])for(const mass of [1,1.95,2.13,3.66,4.4,5]){
 const {g,p}=solo();
 p.speed=CRUISE;p.mass=mass;p.lamps=1;
 const before=level(p),hard=[0,1,2,3,7,10].includes(k);
 crash(g,p,prop(k,p,k===2?5:1),0,-1);
 assert.equal(level(p),before-Number(hard));assert.equal(p.lamps,hard?0:1);
 assert(Math.abs(p.mass+g.balls.reduce((n,b)=>n+b.snow,0)-mass)<1e-6);
 assert(hard?g.balls.length>0:true);
 const m=p.mass;crash(g,p,prop(k,p),0,-1);assert.equal(m,p.mass);
}
// All slopes are bounded and all ice remains flat, even around steep banks.
let peak=0;
for(let x=-BOUND_X;x<BOUND_X;x+=.25)for(let z=-BOUND_Z;z<BOUND_Z;z+=.25){
 const h=elevation(x,z);
 assert(h>=0&&Number.isFinite(h));peak=Math.max(peak,h);
 assert(Math.hypot(elevation(x,z+.25)-h,elevation(x+.25,z)-h)<.25*1.65);
 if(frozen(x,z))assert.equal(h,0)
}
assert(peak>14&&peak<15);assert.equal(jumps.length,12);
let peaks=[];
for(const j of jumps){
 const {g,p,effects}=solo();
 p.x=j.x-j.dx*5;p.z=j.z-j.dz*5;p.y=elevation(p.x,p.z);
 let high=0,airMass,takeoff;
 for(let n=0;n<245;n++){
  tick(g,1,{x:j.dx,z:j.dz});
  if(p.air){airMass??=p.mass;takeoff??=p.speed;assert.equal(p.mass,airMass);assert(takeoff>10&&takeoff<=CRUISE);assert.equal(p.speed,takeoff)}
  high=Math.max(high,clearance(p));
  assert(p.y>=elevation(p.x,p.z))
 }
 assert(!p.air&&p.jumps===1&&high>3&&effects.includes('landing'));peaks.push(+high.toFixed(2))
}
// Shots strike rising ground. Airborne snowmen clear low obstacles and coal.
{
 const {g,p}=solo();p.x=.6;p.z=-8;p.y=elevation(p.x,p.z);
 assert(throwAt(g,p,{x:.6,z:-39},true));
 const ball=g.balls[0];while(g.balls.length)updateBalls(g,dt);
 assert(ball.z>-30&&ball.y<=elevation(ball.x,ball.z)+.08);
 p.y+=4;p.air=true;p.speed=CRUISE;p.mass=3;
 const stall=prop(6,p);g.world.push(stall);tick(g,1,{x:0,z:1});
 assert(!stall.down&&p.mass===3);
}
for(const j of jumps){
 const {g,p}=solo();p.x=j.x;p.z=j.z;p.y=elevation(j.x,j.z);
 const present=prop(9,p);g.world.push(present);runStart(g);
 const r=g.run,prize=r.drops.find(d=>d.power);assert(prize);
 for(const d of r.drops){
  if(!d.power)for(const safe of [prize,present])assert(Math.hypot(d.x-safe.x,d.z-safe.z)>=3.75);
  r.t=d.release+d.fall;
  assert(Math.abs(parcelPos(r,d).y-elevation(d.x,d.z)-.2)<1e-6);
 }
}
{
 const {g,p}=solo();p.mass=2;runStart(g);
 const d=g.run.drops.find(a=>!a.power);g.run.t=d.release+d.fall-dt/2;
 Object.assign(p,{x:d.x,z:d.z,y:elevation(d.x,d.z)+3,air:true});
 tick(g,1);assert.equal(p.mass,2);assert.equal(g.run.tagged,false)
}
console.log('Passed gifts, lamps, heavy/light impacts, height map, projectile ground collisions, safe gift zones and all jumps. Peak heights over ground in metres:',peaks);
