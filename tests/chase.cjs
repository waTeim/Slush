'use strict';
const assert=require('node:assert/strict');
const {newRound,step,follow,steer,CRUISE,delta,BOUND_X,BOUND_Z,clearance,elevation}=require('../src/play/physics.js');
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
