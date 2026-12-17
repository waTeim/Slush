'use strict';
const assert=require('node:assert/strict');
const {newRound,steer,throwAt,updateBalls,step,canPack,elevation,CRUISE}=require('../src/play/physics.js');
const dt=1/90;
function scene(){
 const g=newRound(),p=g.people[0],other=g.people[1];
 const house={k:0,x:0,z:3,r:2.74,w:8.8,need:3,down:0,frost:0,thaw:0,tremor:0};
 g.world=[house];g.people.length=1;g.stars=[];g.next=Infinity;
 Object.assign(other,{x:0,z:12,y:elevation(0,12),mass:.2});
 // Isolate one projectile at a time, even when the roof remains in range.
 const tick=n=>{
  p.cool=Infinity;
  for(let i=0;i<n;i++)step(g,dt,{x:0,z:0});
  p.cool=0
 };
 const fire=(target=house,ground=false)=>{
  assert(throwAt(g,p,target,ground));tick(28)
 };
 return {g,p,other,house,fire,tick}
}
// A roof fills up, releases one burst, and can be used again after a pause.
{
 const {g,p,other,house,fire,tick}=scene();
 fire();assert.equal(house.frost,1);assert.equal(p.points,1);
 fire();assert.equal(house.frost,2);assert.equal(p.points,1);
 fire();assert.equal(house.frost,0);assert.equal(p.points,4);
 assert.equal(g.snowfalls,1);assert(house.thaw>0);assert.equal(house.down,0);
 assert.equal(g.balls.length,18);
 assert(g.balls.every(s=>s.shard&&s.owner===p));
 // Keep a rival stationary in the path of the shed snow.
 g.people.push(other);
 for(let i=0;i<130;i++)updateBalls(g,dt);
 assert(g.spray>0);assert.equal(p.points,4+3*g.spray);
 assert(other.mass>.2);assert.equal(g.tags,0);
 g.people.length=1;
 const points=p.points;
 fire();assert.equal(p.points,points);assert.equal(house.frost,0);
 tick(550);fire();assert.equal(house.frost,1);
 tick(730);assert.equal(house.frost,0);
 p.power='thunder';p.active=4;fire();assert.equal(g.snowfalls,2);
}
// Move two metres uphill. Now the slope catches the same fragments.
{
 const {g,other,fire}=scene();
 other.z=14;other.y=elevation(0,14);
 fire();fire();fire();g.people.push(other);
 for(let i=0;i<130;i++)updateBalls(g,dt);
 assert.equal(g.snowfalls,1);assert.equal(g.spray,0);assert.equal(other.mass,.2);
}
// Solid scenery catches a throw. Presents and lamps stay collectible.
for(const k of [0,9,11]){
 const {g,p,other,house}=scene();house.k=k;
 assert.equal(canPack(house),k===0);
 g.people.push(other);
 assert(throwAt(g,p,other));
 for(let i=0;i<100;i++)updateBalls(g,dt);
 assert.equal(house.frost,k===0?1:0);assert.equal(g.tags,k===0?0:1);
 assert.equal(house.down,0)
}
// Misses become temporary snow piles. Nearby misses add to the same pile.
{
 const {g,p,fire,tick}=scene();
 g.world=[];
 const spot={x:6,z:p.z};
 fire(spot,true);assert.equal(g.patches.length,1);
 const radius=g.patches[0].r;
 fire(spot,true);assert.equal(g.patches.length,1);assert(g.patches[0].r>radius);
 const start=p.mass;p.x=spot.x;tick(1);
 assert(p.mass>start);assert.equal(g.patches.length,0);
 p.x=0;fire(spot,true);tick(650);assert.equal(g.patches.length,0);
}
// Equal power for every skater at a fixed mass. Growth changes time to
// cruise and the turning radius, never the steady straight-line speed.
const times=[];
for(let mass=0;mass<=5;mass++){
 const ticks=newRound().people.map(p=>{
  Object.assign(p,{x:0,z:0,mass,speed:0,heading:0});
  let i=0;
  while(p.speed<CRUISE&&i<350){steer(p,dt,0,1);i++}
  assert.equal(p.speed,15.5);
  for(let j=0;j<15;j++)steer(p,dt,1,0);
  assert.equal(p.speed,CRUISE);assert(p.lean>0);
  return i
 });
 assert(ticks.every(n=>n===ticks[0]));
 if(mass)assert(ticks[0]>times[mass-1]);
 times.push(ticks[0])
}
console.log('Snow showers, scenery, powder and equal power passed. Seconds to cruise:',times.map(t=>(t*dt).toFixed(2)).join(', '));
