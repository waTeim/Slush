'use strict';
const assert=require('node:assert/strict');
const {newRound,step,ULTRAS_PER_LAMP,scaleOf,turnRate,steerTogether,throwAt,
 updateBalls,tag,dash,elevation,BOUND_X,BOUND_Z,MERGE_GRACE,CRUISE}=require('../src/play/physics.js');
const dt=1/90,right={x:0,z:1,turn:1},left={x:0,z:1,turn:-1},idle={x:0,z:0};
function place(p,x=0,z=0){
 Object.assign(p,{x,z,y:elevation(x,z),heading:0,tx:x+10,tz:z+10,wait:30,speed:0,
  air:false,vy:0,vx:0,vz:0,cool:Infinity,boost:0,shielded:false,crash:0})
}
function round(n){
 const g=newRound();
 g.people.length=n;g.world=[];g.stars=[];g.next=Infinity;
 for(const p of g.people)place(p);
 return g
}
function checkCrew(p,n){
 assert.equal(p.crew.length,n);
 assert.equal(new Set(p.crew).size,n);
 assert.equal(p.crew[0],p);
 for(const q of p.crew){
  if(q!==p){assert.equal(q.host,p);assert.equal(q.crew,null)}
  for(const k of ['x','z','y','heading','vx','vz','vy'])assert.equal(q[k],p[k],k);
  assert.equal(scaleOf(q),scaleOf(p))
 }
}
// One new head can join on each successive collision. A partial charge
// and previous damage persist. Each member can steer the shared body.
{
 const g=round(7),[p,...others]=g.people;
 others.forEach((d,i)=>place(d,10*(i+1),20));
 for(const [i,d] of others.entries()){
  const size=scaleOf(p),rate=turnRate(p,false);
  place(d,p.x,p.z);step(g,dt,left);
  checkCrew(p,i+2);
  assert(scaleOf(p)>size&&turnRate(p,false)<rate);
  assert.equal(g.call.kind,'merge'+(i+2));
  assert.equal(p.maxHeads,i+2);
  if(i){assert.equal(p.crashesLeft,2);assert(Math.abs(p.ballCharge-i*dt)<1e-8)}
  else p.crashesLeft=2
 }
 for(let i=0;i<7;i++){
  p.heading=0;
  steerTogether(p,dt,p.crew.map((_,j)=>j===i?left:idle));assert(p.heading<0)
 }
 // All six rivals drag us right. Our own left input still charges
 // and launches a free Wrecking Ball against scenery.
 p.heading=0;
 const against=p.crew.map((_,i)=>i?right:left);
 for(let k=0;k<89;k++)steerTogether(p,dt,against);
 assert(p.heading>0&&p.ballCharge<1);
 steerTogether(p,dt,against);assert.equal(p.ballCharge,1);
 p.cool=0;
 assert(throwAt(g,p,{x:p.x,z:p.z+12,k:2,r:2,down:0}));
 assert.equal(g.balls[0].power,'giant');assert.equal(p.ballCharge,0);
 assert.equal(g.call.kind,'giant');
 const shout=g.call;
 g.balls=[];p.cool=Infinity;
 // Pickups feed every driver once, without pooling their resources.
 g.world=[{x:p.x,z:p.z,k:11,r:1,down:0},{x:p.x,z:p.z,k:9,r:1,down:0}];
 step(g,dt,idle);
 assert.equal(g.gifts,1);
 for(const d of g.people){assert.equal(d.points,7);assert.equal(d.ultras,ULTRAS_PER_LAMP);assert.equal(d.lampsTaken,1)}
 p.crew[6].armed=true;p.crew[6].shields=1;
 dash(g,0,1,p.crew[6]);assert.equal(p.crew[6].shields,0);
 assert.equal(g.call,shout);
 assert(g.people.every(q=>q.shielded&&q.air&&q.jumps===1));
 // The last impact releases everyone in bounds, including at a corner.
 for(const q of g.people){q.mass=5;place(q,BOUND_X-5,BOUND_Z-5)}
 p.crashesLeft=1;p.speed=CRUISE;
 g.world=[{x:p.x-1,z:p.z-1,k:6,r:1,need:1,down:0}];step(g,dt,right);
 for(const q of g.people){
  assert(!q.host&&!q.crew&&!q.leaping&&!q.ballCharge&&q.grace===MERGE_GRACE);
  assert(Math.abs(q.x)+.91*scaleOf(q)<=BOUND_X&&Math.abs(q.z)+.91*scaleOf(q)<=BOUND_Z);
  for(const r of g.people)if(r!==q)assert(Math.hypot(q.x-r.x,q.z-r.z)>.91*(scaleOf(q)+scaleOf(r)))
 }
}
// Two giants combine in one contact. The incoming crew's launch remains
// live, and its lower crash count survives the change of host.
{
 const g=round(5),[p,q,r,s,t]=g.people;
 for(const d of [r,s,t])place(d,20);
 step(g,dt,idle);checkCrew(p,2);checkCrew(r,3);
 r.crashesLeft=1;dash(g,0,1,r);r.x=p.x;r.z=p.z;r.y=p.y;
 step(g,dt,idle);checkCrew(p,5);
 assert(p.leaping&&p.crashesLeft===1);
 for(const a of g.people)for(const b of g.people){
  a.cool=0;assert(!throwAt(g,a,b));tag(g,a,{owner:b,snow:.1})
 }
 assert(g.people.every(q=>!q.points));
}
// A shot launched by three heads passes through a new teammate, awards
// only the original three, and reports two launches as a single +6.
{
 const g=round(6),[p,q,r,newcomer,u,v]=g.people;
 g.random=()=>0; // Centre the Wrecking Ball on the intended impact point.
 place(newcomer,-20);place(u,0,13);place(v,7,13);
 step(g,dt,idle);checkCrew(p,3);
 p.cool=0;p.ballCharge=1;g.time=3;
 assert(throwAt(g,p,u));assert.equal(g.call.kind,'giant');
 place(newcomer,p.x,p.z);step(g,dt,idle);checkCrew(p,4);
 assert.equal(g.call.kind,'giant');
 for(let k=0;k<75;k++)updateBalls(g,dt);
 assert.equal(g.specials.giant.hits,2);assert(u.air&&v.air&&!newcomer.air);
 for(const d of [p,q,r]){assert.equal(d.points,6);assert.equal(d.ballHits,2)}
 assert.equal(newcomer.points,0)
}
// A game event selects one reading even when several shots fire.
for(const power of ['thunder','turbo']){
 const g=round(1),p=g.people[0];
 g.pickups=[{x:p.x,z:p.z,age:0,power}];step(g,dt,idle);
 assert.equal(g.call.kind,power)
}
{
 const g=round(2),[p,q]=g.people;place(q,0,14);
 p.armed=true;p.ultras=9;p.cool=0;p.shields=1;
 assert(throwAt(g,p,q));assert.equal(g.call.kind,'ultra');
 const first=g.call;g.time+=.35;p.cool=0;
 assert(throwAt(g,p,q));assert.equal(g.call,first);
 dash(g,0,1);assert.equal(g.call.kind,'shield')
}
console.log('Passed 2–7 heads, group collisions, independent Wrecking Ball charging, shared rewards, split spacing and launch credit.');
