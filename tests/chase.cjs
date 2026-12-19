'use strict';
const assert=require('node:assert/strict');
const {newRound,step,follow,steer,CRUISE,REVERSE_SPEED,delta,BOUND_X,BOUND_Z,clearance,elevation}=require('../src/play/physics.js');
const dt=1/90;
assert.equal(BOUND_X*BOUND_Z/(72*60),2.25);
function stop(mass,ice=false,brake=false){
 const p=newRound().people[0];
 Object.assign(p,{speed:CRUISE,mass,x:ice?24:0,z:0});
 let t=0,dist=0;
 while(p.speed>0&&t<15){
  steer(p,dt,0,0,brake,0);
  t+=dt;dist+=p.speed*dt;
 }
 assert.equal(p.speed,0);return {t,dist}
}
const light=stop(.24),heavy=stop(5);
assert(light.t>1.9&&light.t<2.15&&light.dist>15&&light.dist<16);
assert(heavy.t>3.2&&heavy.dist>26&&heavy.dist<27);
assert(stop(5,true).dist>heavy.dist*3);
assert(stop(5,false,true).dist<heavy.dist*.3);
assert(stop(.24,true,true).dist<light.dist);
// Both gear changes pass through a full stop. The same mass and ice
// limits apply when turning in reverse, with the rear moving toward input.
function reverse(mass,ice){
 const p=newRound().people[0];
 Object.assign(p,{speed:CRUISE,mass,x:ice?24:0,z:0});
 let steps=0;
 while(p.speed>0&&steps++<200){
  steer(p,dt,0,0,true,0);
  assert(!p.reversing&&p.vz>=0)
 }
 assert.equal(p.speed,0);
 for(let i=0;i<90;i++)steer(p,dt,0,0,true,0);
 assert.equal(p.vz,-REVERSE_SPEED);assert.equal(p.heading,0);
 steer(p,dt,0,0,true,1);
 assert(p.vx>0&&p.vz<0);
 const arc=Math.abs(p.heading);
 for(let i=0;i<90&&p.speed>0;i++){
  steer(p,dt,0,1,false,0);
  assert(p.reversing&&p.vz<=0)
 }
 assert.equal(p.speed,0);
 steer(p,dt,0,1,false,0);assert(!p.reversing&&p.vz>0);
 return {arc,steps}
}
const backLight=reverse(.24,false),backHeavy=reverse(5,false),backIce=reverse(5,true);
assert(backLight.arc>backHeavy.arc&&backHeavy.arc>backIce.arc);
assert(backLight.steps<backHeavy.steps&&backHeavy.steps<backIce.steps);
{
 const g=newRound(),p=g.people[0];
 g.people.length=1;g.world=[];g.stars=[];g.next=Infinity;
 p.z=-BOUND_Z+1.5;
 for(let i=0;i<90;i++)step(g,dt,{x:0,z:0,brake:true,turn:0});
 assert(p.z>-BOUND_Z&&p.z<-BOUND_Z+1.5);
 assert.equal(p.heading,0);assert.equal(g.yaw,0);
}
// Back over a missed present. With no shots the locked tower still stops
// a reversing skater. With auto-fire the shower clears the same route.
for(const firing of [false,true]){
 const g=newRound(),p=g.people[0];
 g.people.length=1;g.stars=[];g.next=Infinity;
 p.mass=1;p.lamps=1;
 if(!firing)p.cool=Infinity;
 const gift={k:9,x:p.x,z:p.z-5,r:.82,down:0};
 const tower={k:2,x:p.x,z:p.z-13,r:2.56,need:5,down:0};
 g.world=[gift,tower];
 for(let i=0;i<200&&!p.crash;i++)step(g,dt,{x:0,z:0,brake:true,turn:0});
 assert.equal(g.gifts,1);assert(p.ultras>0);
 if(firing){
  assert(tower.down>0&&p.reversing&&p.speed>0);
  assert.equal(p.crash,0);assert.equal(g.snowfalls,1);
  continue
 }
 assert(p.crash>0);
 assert.equal(tower.down,0);assert.equal(p.speed,0);
 assert.equal(p.heading,0);assert.equal(g.yaw,0);
 assert(p.mass<2)
}
const arcs=[];
for(let mass=0;mass<=5;mass++){
 const p=newRound().people[0];Object.assign(p,{mass,speed:CRUISE,x:0,z:0});
 for(let i=0;i<30;i++)steer(p,dt,0,1,false,1);
 assert.equal(p.speed,CRUISE);assert(p.heading>0);
 if(mass)assert(p.heading<arcs[mass-1]);arcs.push(p.heading);
}
{
 // A downhill roll picks up speed on its own.
 const p=newRound().people[0];
 Object.assign(p,{x:0,z:38,speed:CRUISE});
 steer(p,dt,0,1,false,0);assert(p.speed>CRUISE);
}
{
 const g=newRound(),p=g.people[0];
 // Follow the shortest arc across wraparound, independently of aim.
 p.face=1.1;g.yaw=Math.PI-.035;p.heading=-Math.PI+.04;
 follow(g,dt);assert(g.yaw>Math.PI-.035);
 p.heading+=Math.PI-.08;
 for(let i=0;i<180;i++){
  const old=g.yaw;follow(g,dt);
  assert(Math.abs(old-g.yaw)<=3.15*dt+.00001)
 }
 assert(Math.abs(delta(p.heading,g.yaw))<.001);
}
{
 const g=newRound(),p=g.people[0];g.next=Infinity;g.people.length=1;
 let maxAir=0;
 // Starting straight ahead should clear the market and launch off the ridge.
 for(let i=0;i<434;i++){
  step(g,dt,{x:Math.sin(p.heading),z:Math.cos(p.heading),turn:0});
  maxAir=Math.max(maxAir,clearance(p));
  assert(Math.abs(p.x)<.0001);assert(Math.abs(g.yaw)<.0001);
  assert(Number.isFinite(g.floor+g.lift+g.pull));
  assert(Math.abs(g.floor-elevation(p.x,p.z))<=2.1)
 }
 assert.equal(p.jumps,1);assert(!p.air&&maxAir>6);assert(g.found===1);
}
console.log('Passed chase, turn radius, hill launch, wraparound, brakes and coasting.',{light,heavy});
