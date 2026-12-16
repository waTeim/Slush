'use strict';
const assert=require('node:assert/strict');
const {newRound,step,steer,level,scaleOf,turnRate,frozen,throwAt,updateBalls,CRUISE,dash}=require('../src/play/physics.js');
const dt=1/90, north={x:0,z:1}, idle={x:0,z:0};
const tick=(g,n,move=idle)=>{for(let i=0;i<n;i++)step(g,dt,move)};
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
function empty(){
 const g=newRound();
 g.world=[];g.stars=[];g.next=Infinity;g.people.length=1;
 return g
}
// Snow affects the turning radius and stopping distance, never cruise speed.
function arc(mass,x){
 const p=newRound().people[0];Object.assign(p,{mass,x,z:0});
 for(let i=0;i<260;i++)steer(p,dt,0,1);
 near(p.speed,CRUISE);
 for(let i=0;i<15;i++){
  steer(p,dt,1,0);
  near(Math.hypot(p.vx,p.vz),CRUISE);
 }
 for(let i=0;i<20;i++)steer(p,dt,0,0);
 return p
}
const small=arc(0,0),big=arc(5,0),ice=arc(5,24);
assert(small.heading>big.heading&&big.heading>ice.heading);
assert(small.speed<big.speed&&big.speed<ice.speed);
assert(!small.ice&&ice.ice&&ice.drift>0);
assert.equal(level(big),5);
assert(scaleOf(big)>2*scaleOf(small));
assert(turnRate(ice,true)<turnRate(big,false));
assert(frozen(69,-54)&&!frozen(0,-6));
let g=empty(),p=g.people[0];tick(g,180);
near(p.z,-6.2);near(p.x,0);near(p.mass,.24);
tick(g,155,north);assert.equal(level(p),2);
dash(g,0,1);tick(g,15,north);assert(p.boost>0&&p.speed>CRUISE);
g=empty();p=g.people[0];p.x=69;p.z=-57;tick(g,90,north);
near(p.mass,.24);near(p.speed,CRUISE);
// A big throw scores exactly once, grows its target, and leaves the thrower big.
g=empty();p=g.people[0];p.mass=4;
const q=newRound().people[1];Object.assign(q,{x:p.x,z:p.z+9,mass:.8});
g.people.push(q);
assert(throwAt(g,p,q));assert(!throwAt(g,p,q));near(p.mass,4);
for(let i=0;i<90;i++)updateBalls(g,dt);
assert.equal(g.tags,1);assert.equal(p.points,1);assert.equal(level(q),2);
assert.equal(g.balls.length,0);
// Insufficient level bounces. With enough snow a collision breaks scenery,
// transfers shed mass to a radial volley, and credits the crashing skater.
for(const mass of [.2,4.8]){
 g=empty();p=g.people[0];p.mass=mass;p.speed=CRUISE;
 const o={x:0,z:p.z+1.9,r:1,need:3,down:0,k:0};g.world.push(o);
 tick(g,1,north);
 if(mass<1){assert.equal(o.down,0);assert(p.vz>0&&Math.cos(p.heading)<0);continue}
 assert(o.down>0);assert.equal(p.breaks,1);assert.equal(level(p),4);
 assert(g.balls.length>=28);
 near(p.mass+g.balls.reduce((n,b)=>n+b.snow,0),mass+CRUISE*dt*.053);
 const angles=new Set();
 for(const b of g.balls){
  assert(b.shard&&b.owner===p);
  angles.add(Math.floor((Math.atan2(b.vz,b.vx)+Math.PI)*4/Math.PI))
 }
 assert.equal(angles.size,8);
 Object.assign(q,{x:p.x,z:p.z+6,mass:0});g.people.push(q);
 for(let i=0;i<95;i++)updateBalls(g,dt);
 assert(g.spray>0&&q.mass>0);assert.equal(p.points,3*g.spray);assert.equal(g.tags,0);
 g.people.length=1;p.x=9;p.speed=0;tick(g,90*30);
 assert.equal(o.down,0);
}
console.log('Passed growth, steering, drift, constant speed, dash, feeding rivals, level gates, destruction, radial snow and fragment scoring.');
