'use strict';
const assert=require('node:assert/strict');
const {newRound,step,throwAt,updateBalls,toggleReserve,lampCapacity,nextPickup,
  elevation,crash,CRUISE,ULTRA_RADIUS,ULTRAS_PER_LAMP}=require('../src/play/physics.js');

const dt=1/90;
function practice(n=1){
 const g=newRound();
 g.people.length=n;g.world=[];g.stars=[];g.next=Infinity;
 return g
}
function tick(g,n=1){
 for(let i=0;i<n;i++)step(g,dt,{x:0,z:0})
}
function prop(g,k,x=g.people[0].x,z=g.people[0].z){
 const o={k,x,z,r:1,down:0,frost:0,thaw:0,tremor:0};
 g.world.push(o);return o
}

// A gift can itself raise the rack capacity. Charge against the incoming level.
for(const [mass,slots] of [[1.5,1],[3.5,2],[5,3]]){
 for(const full of [false,true]){
  const g=practice(),p=g.people[0];
  p.mass=mass;p.lamps=slots-Number(!full);
  assert.equal(lampCapacity(p),slots);
  const gift=prop(g,9);
  tick(g,2);
  assert.equal(p.ultras,full?ULTRAS_PER_LAMP:0);assert.equal(p.lamps,slots-1);
  assert.equal(p.armed,false);assert.equal(p.ultrasFired,0);
  assert(gift.down>0);assert.equal(g.gifts,1);assert.equal(p.points,5);
  assert.equal(lampCapacity(p),Math.min(3,slots+1))
 }
}
// The ring follows the recipe. The second gift comes from the sleigh and
// still grants its usual timed boost. Crashing loses lamps but keeps ammo.
{
 const g=practice(),p=g.people[0];
 p.mass=5;p.lamps=2;
 const lamp=prop(g,11,p.x+3.2),gift=prop(g,9,p.x+12);
 assert.equal(nextPickup(g,p),lamp);tick(g);
 assert.equal(p.lamps,3);assert.equal(nextPickup(g,p),gift);
 p.x=gift.x;tick(g);
 assert.equal(p.ultras,ULTRAS_PER_LAMP);assert.equal(p.lamps,2);assert.equal(nextPickup(g,p),null);
 prop(g,11);tick(g);
 const drop={x:p.x,z:p.z,age:0,power:'thunder'};
 g.pickups.push(drop);
 assert.equal(nextPickup(g,p),drop);tick(g);
 assert.equal(p.power,'thunder');assert.equal(p.ultras,2*ULTRAS_PER_LAMP);assert.equal(p.lamps,2);
 p.speed=CRUISE;crash(g,p,{k:0,need:3,x:p.x,z:p.z},1,0);
 assert.equal(p.lamps,0);assert.equal(p.ultras,2*ULTRAS_PER_LAMP);assert.equal(p.armed,false)
}
// All seven fire without input. Never burn an Ultra without a legal launch.
{
 const g=newRound(),p=g.people[0];
 tick(g);
 assert.equal(new Set(g.balls.map(s=>s.owner)).size,7);
 assert(g.people.every(q=>q.cool===p.cool));
 assert(g.balls.every(s=>!s.power));
 const alone=practice(),a=alone.people[0];
 toggleReserve(alone);assert.equal(a.armed,false);
 a.ultras=2;toggleReserve(alone);tick(alone,45);
 assert.equal(a.ultras,2);assert.equal(a.armed,true);
 const gift=prop(alone,9,9);
 assert(!throwAt(alone,a,gift));assert.equal(a.ultras,2);
 const tree=prop(alone,4,15);
 a.cool=.2;tick(alone);a.cool=0;a.boost=.2;tick(alone);
 assert.equal(a.ultras,2);a.boost=0;tick(alone);
 assert.equal(alone.aim,tree);assert.equal(a.ultras,1);assert(a.armed);
 assert.equal(alone.balls[0].power,'ultra');
 toggleReserve(alone);tick(alone,30);
 assert(alone.balls.some(s=>s.owner===a&&!s.power&&!s.shard));
 assert.equal(a.ultras,1);assert(!a.armed);
 // The first Blizzard hits while the second throw is still in flight.
 tick(alone,60);assert(tree.thaw>0);assert.equal(a.ultras,1);
 toggleReserve(alone);tree.thaw=0;tick(alone,30);
 assert.equal(a.ultras,0);assert.equal(a.ultrasFired,2);assert(!a.armed);
 a.lamps=lampCapacity(a);prop(alone,9);tick(alone,40);
 assert.equal(a.ultras,ULTRAS_PER_LAMP);assert(!a.armed)
}
// A single impact hits each nearby rival once, triggers the three closest
// available showers, and leaves distant scenery and collectibles untouched.
{
 const g=practice(4),[p,target,near,far]=g.people;
 for(const [q,x] of [[target,0],[near,7],[far,ULTRA_RADIUS+2]]){
  Object.assign(q,{x,z:2,y:elevation(x,2)})
 }
 const roofs=[3,5,7,9,16].map(x=>prop(g,0,-x,2));
 const gift=prop(g,9,2,2),lamp=prop(g,11,3,2),resting=prop(g,0,2,2);resting.thaw=1;
 p.ultras=1;toggleReserve(g);assert(throwAt(g,p,target));
 for(let i=0;i<40&&!g.snowfalls;i++)updateBalls(g,dt);
 assert.equal(g.tags,2);assert(target.hit&&near.hit&&!far.hit&&!p.hit);
 assert.equal(g.snowfalls,3);assert.equal(p.points,2*5+3*4);
 assert.deepEqual(roofs.map(o=>o.thaw>0),[true,true,true,false,false]);
 assert.equal(resting.thaw,1);assert.equal(gift.down+lamp.down+gift.frost+lamp.frost,0);
 assert(g.balls.every(s=>s.shard&&s.owner===p))
}
// In a crowded barrage, only the oldest loose snow should be trimmed.
{
 const g=practice(2),[p,q]=g.people;
 p.ultras=ULTRAS_PER_LAMP;toggleReserve(g);
 assert(throwAt(g,p,q));assert(throwAt(g,q,p));
 const [blizzard,normal]=g.balls;
 const fragments=Array.from({length:310},()=>({
  x:p.x,y:p.y+4,z:p.z,vx:0,vy:0,vz:0,r:.28,age:0,owner:p,shard:true,snow:.11
 }));
 g.balls.push(...fragments);updateBalls(g,dt);
 assert(g.balls.length<300);
 assert(g.balls.includes(blizzard)&&g.balls.includes(normal));
 assert(!g.balls.includes(fragments[0]));
 assert(g.balls.includes(fragments.at(-1)))
}
console.log('Passed automatic fire, lamp capacity, both gift types, inventory, switching and Blizzard barrages.');
