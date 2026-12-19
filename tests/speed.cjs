'use strict';
const assert=require('node:assert/strict');
const {newRound,step,runStart,dash,tag,throwAt,crash,toggleReserve,lampCapacity,
 SHIELDS_PER_LAMP,CRUISE,steer,elevation}=require('../src/play/physics.js');
const dt=1/90;
function solo(){
 const g=newRound();
 g.world=[];g.stars=[];g.next=Infinity;g.people.length=1;
 return g
}
function tick(g,n=1){
 for(let i=0;i<n;i++)step(g,dt,{x:0,z:0,turn:0})
}
function speedGift(g,sleigh){
 const p=g.people[0],gift={x:p.x,z:p.z,power:'turbo'};
 if(sleigh)g.pickups.push({...gift,age:0});
 else g.world.push({...gift,k:9,r:.82,down:0});
 tick(g)
}
// Both sources grant ordinary Overdrive with or without a conversion.
// Check the lamp capacity on arrival, even if growth unlocks a slot.
for(const sleigh of [false,true])for(const full of [false,true]){
 const g=solo(),p=g.people[0];
 p.mass=1.5;p.lamps=Number(full);p.ultras=4;
 speedGift(g,sleigh);
 assert.equal(p.power,'turbo');assert.equal(p.active,6);
 assert.equal(p.lamps,0);assert.equal(lampCapacity(p),2);
 assert.equal(p.ultras,4);assert.equal(p.shields,full?SHIELDS_PER_LAMP:0);
 assert(!p.armed&&!p.shielded);
 assert.equal(g.gifts,Number(!sleigh));assert.equal(g.collected,Number(sleigh));
 for(let i=0;i<180;i++)steer(p,dt,0,1);
 assert(p.speed>CRUISE);
 p.speed=0;tick(g,540);
 assert.equal(p.power,null);assert.equal(p.shields,full?SHIELDS_PER_LAMP:0);
 p.lamps=2;speedGift(g,!sleigh);
 assert.equal(p.lamps,1);assert.equal(p.shields,(1+Number(full))*SHIELDS_PER_LAMP);
 assert.equal(p.ultras,4);assert(!p.armed)
}
// Ordinary dash and an invalid attempt never spend a shield. Activating
// Ultra during a normal dash cannot upgrade it after launch.
{
 const g=solo(),p=g.people[0];
 p.shields=2;dash(g,0,1);toggleReserve(g);dash(g,0,1);
 assert(!p.shielded&&p.armed);assert.equal(p.shields,2);
 p.mass=4;p.lamps=2;
 crash(g,p,{k:0,need:3,x:p.x,z:p.z},0,-1);
 assert(p.mass<4);assert.equal(p.lamps,0);assert.equal(p.shields,2);
 tick(g,160);p.y=elevation(p.x,p.z)+1;
 dash(g,0,1);assert.equal(p.shields,2);assert.equal(p.shieldsUsed,0)
}
// The inventories share the switch but never spend each other.
for(const shotFirst of [false,true]){
 const g=solo(),p=g.people[0],q=newRound().people[1];
 p.shields=1;p.ultras=1;toggleReserve(g);
 if(shotFirst){
  assert(throwAt(g,p,q));assert.equal(p.ultras,0);
  assert(p.armed&&p.shields===1)
 }
 dash(g,0,1);
 assert(p.shielded);assert.equal(p.shields,0);assert.equal(p.shieldsUsed,1);
 assert.equal(p.armed,!shotFirst);assert.equal(p.ultras,Number(!shotFirst));
 if(!shotFirst){
  tick(g,28);assert(!p.shielded);
  assert(throwAt(g,p,q));assert.equal(p.ultras,0)
 }
 assert(!p.armed)
}
// A shield preserves mass, lamps and momentum on breakable impacts.
// Locked buildings stay solid. No impact spawns fragments from the skater.
for(const [k,need] of [[0,3],[4,2],[2,5]]){
 const g=solo(),p=g.people[0],q=newRound().people[1];
 p.mass=2.5;p.lamps=2;p.shields=1;toggleReserve(g);dash(g,0,1);
 const prop={k,need,x:p.x,z:p.z,down:0};
 crash(g,p,prop,0,-1);
 assert.equal(!!prop.down,need<=3);assert.equal(p.breaks,Number(need<=3));
 assert.equal(p.crash,0);assert.equal(p.lamps,2);assert.equal(p.mass,2.5);
 assert.equal(g.balls.length,0);assert.equal(p.heading===0,need<=3);
 for(const s of [{},{shard:true},{power:'ultra'},{power:'thunder'}])tag(g,p,{owner:q,snow:.5,...s});
 assert.equal(q.points,0);assert.equal(p.hit,0);assert.equal(p.mass,2.5);
 tick(g,27);assert(p.shielded);
 tick(g);assert(!p.shielded&&p.dash>0);
 tag(g,p,{owner:q,snow:.5});assert.equal(q.points,1);
 crash(g,p,{k:0,need:3,x:p.x,z:p.z},0,-1);
 assert(p.crash>0);assert.equal(p.lamps,0)
}
// A live shield also covers contact and falling coal.
{
 const g=solo(),p=g.people[0],q=newRound().people[1];
 p.mass=2;p.shields=1;p.lamps=2;toggleReserve(g);dash(g,0,1);
 Object.assign(q,{x:p.x+.1,z:p.z+.5,mass:5});g.people.push(q);
 runStart(g);
 const d=g.run.drops.find(a=>!a.power);
 d.x=p.x;d.z=p.z;g.run.t=d.release+d.fall-dt/2;
 tick(g);
 assert(d.done&&!g.run.tagged);assert.equal(p.heading,0);assert.equal(p.x,0);
 assert.equal(p.lamps,2);assert.equal(p.mass,2);assert.equal(p.crash,0)
}
console.log('Passed speed gifts, shared Ultra switch, shield costs, impact protection and expiry.');
