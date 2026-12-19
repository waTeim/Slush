'use strict';
const assert=require('node:assert/strict');
const {BOUND_X,BOUND_Z,newRound,step,runStart,throwAt,updateBalls,parcelPos,planePos,dash,DURATION,KING_GIFTS,level,elevation}=require('../src/play/physics.js');
let seed=218907;Math.random=()=>((seed=seed*16807%2147483647)/2147483647);
const idle={x:0,z:0};
function tick(g,n,move=idle){for(let i=0;i<n;i++)step(g,1/90,move)}
function practice(){
 const g=newRound();
 g.next=Infinity;g.people.length=1;g.world=[];
 return g
}
let g=newRound(),me=g.people[0];
assert.equal(g.people.length,7);assert.equal(g.world.length,302);
for(const p of [...g.people,...g.stars]){
 assert(g.world.every(o=>Math.hypot(o.x-p.x,o.z-p.z)>o.r+1))
}
g=practice();me=g.people[0];
for(const s of g.stars){
 me.x=s.x;me.z=s.z;tick(g,3);assert(s.taken)
}
assert.equal(g.found,5);assert.equal(me.points,75);assert.equal(g.peak,5);
for(const dodge of [false,true]){
 g=practice();me=g.people[0];me.mass=3;
 runStart(g);const drop=g.run.drops.find(d=>d.s===0);
 assert(drop&&!drop.power);
 const start=planePos(g.run,drop.release);
 assert.equal(parcelPos(g.run,drop).x,start.x);
 tick(g,205);tick(g,105,dodge?{x:0,z:-1}:idle);
 assert.equal(g.run.tagged,!dodge);
 assert(dodge?me.mass>3:me.mass<1.2);
 tick(g,150);assert.equal(g.evaded,dodge?1:0);
}
for(let j=0;j<2;j++){
 g=practice();g.number=j;runStart(g);
 const drops=g.run.drops,prize=drops.find(d=>d.power);
 assert.equal(drops.filter(d=>d.power).length,1);
 assert.equal(prize.power,j?'thunder':'turbo');
 me=g.people[0];me.x=32;tick(g,480);assert.equal(g.pickups.length,1);
 me.x=prize.x;me.z=prize.z;tick(g,1);
 assert.equal(me.power,prize.power);assert.equal(g.pickups.length,0);
 assert.equal(me.active,6);assert(me.mass>1.5);
}
for(const power of [null,'turbo','thunder']){
 g=practice();me=g.people[0];
 if(power){g.pickups.push({x:me.x,z:me.z,age:0,power});tick(g,1)}
 let shots=0;
 for(let i=0;i<180;i++){if(throwAt(g,me,{x:0,z:-16},true))shots++;tick(g,1)}
 assert.equal(shots,power==='turbo'?18:10);
 tick(g,360);assert.equal(me.power,null)
}
g=newRound();me=g.people[0];me.power='thunder';me.active=6;
for(let i=1;i<3;i++){g.people[i].x=(i-1)*2;g.people[i].z=-6}
throwAt(g,me,g.people[1]);for(let i=0;i<18;i++)updateBalls(g,1/90);assert.equal(me.points,2);
// A ramp on a ridge can already clear 20 m above sea level. Allow a
// midair shockwave too, checking the predicted apex rather than just y.
const rise=speed=>speed**2/(2*17);
const maxRampSpeed=8.35+4+3.4;
const maxApex=15+rise(maxRampSpeed)+rise(8.5);
for(let j=0;j<6;j++){
 const free=j>=4;
 g=newRound(undefined,undefined,free);me=g.people[0];
 for(let i=0;i<90*(DURATION+(free?80:0));i++){
  const input={x:Math.cos(i/(175+j*16)),z:Math.sin(i/251)};
  if(i%361===0)dash(g,input.x,input.z);
  step(g,1/90,input);
  for(const p of g.people){
   assert(Math.abs(p.x)<=BOUND_X&&Math.abs(p.z)<=BOUND_Z);
   assert(p.mass>=0&&p.mass<=5&&level(p)<=5);
   const floor=elevation(p.x,p.z);
   assert(Number.isFinite(p.speed)&&Number.isFinite(p.heading));
   if(p.air){
    assert(p.y>=floor-1e-6&&p.vy<=maxRampSpeed);
    assert(p.y+rise(Math.max(0,p.vy))<=maxApex)
   }else assert.equal(p.y,floor)
  }
  assert(g.balls.length<300&&g.tracks.length<400);
  // Sleigh presents and royal gifts can now land in the same round.
  const royal=g.pickups.filter(d=>d.royal).length;
  assert(g.pickups.length-royal<=2);
  assert(royal<=(g.kings?KING_GIFTS:0))
 }
 assert.equal(g.number,free?18:11);
 assert(me.points>0&&me.breaks>0&&g.peak>1);
}
console.log('Passed village layout, stars, parcel trajectories, dodging, both power-ups, fire rates, four 150-second rounds and two 230-second Free Roam runs.');
