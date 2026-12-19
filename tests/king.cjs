'use strict';
const assert=require('node:assert/strict');
const {newRound,step,runStart,KING_CHARGE_TIME,DURATION}=require('../src/play/physics.js');
const ahead={x:0,z:1,turn:0};
function tick(g,n=1){for(let i=0;i<n;i++)step(g,1/90,ahead)}
const full={lamps:3,ultras:35,shields:5,armed:true};
function scene(heads=3,sound){
 const g=newRound(sound);
 g.world=[];g.stars=[];g.next=Infinity;g.people.length=heads;
 for(const q of g.people)Object.assign(q,{x:0,z:0,y:0,mass:5,cool:Infinity,tx:0,tz:100,wait:50});
 tick(g);
 Object.assign(g.people[0],full);
 return g
}
function reserves({lamps,ultras,shields,armed}){return {lamps,ultras,shields,armed}}
// Exercise the exact deadline at the game's 90 Hz simulation rate.
assert.equal(KING_CHARGE_TIME,10);
const due=90*KING_CHARGE_TIME;
for(const n of [1,2]){
 const g=scene(n);
 tick(g,due+1);
 assert.equal(g.people[0].kingAt,null);
 assert.equal(g.storm,null);assert.equal(g.kings,0)
}
for(let n=3;n<=7;n++){
 const g=scene(n),[p,...others]=g.people;
 assert.equal(p.crew.length,n);
 assert.equal(p.kingAt,g.time+10);
 for(const q of others)Object.assign(q,full);
 if(n===3)Object.assign(p,{lamps:0,ultras:0,shields:0,armed:false});
 const saved=g.people.map(reserves);
 tick(g,due-1);assert.equal(g.storm,null);
 tick(g);assert.equal(g.kings,1);assert.equal(g.call.kind,'king');
 assert.deepEqual(g.people.map(reserves),saved);
 assert.deepEqual(g.storm.crew,g.people);
 assert(g.people.every(q=>q.kingCasts===1));
 tick(g,due-1);assert.equal(g.kings,1);
 tick(g);assert.equal(g.kings,2)
}
{
 // A split on the final tick cancels the storm. Re-forming starts from zero.
 const g=scene(),p=g.people[0];
 tick(g,due-1);p.crashesLeft=0;tick(g);
 assert.equal(p.kingAt,null);assert.equal(g.kings,0);
 for(const q of g.people)Object.assign(q,{x:0,y:0,z:0,grace:0});
 tick(g);assert.equal(p.kingAt,g.time+10);
 tick(g,due-1);assert.equal(g.kings,0);
 tick(g);assert.equal(g.kings,1)
}
// The remaining checks start just before the deadline so the storm is
// centred on the original test position.
function trigger(g){
 g.people[0].kingAt=g.time+1/90;
 tick(g);assert(g.storm)
}
{
 const sounds=[],g=scene(7,key=>sounds.push(key)),p=g.people[0];
 trigger(g);const storm=g.storm;
 tick(g,90);assert.equal(storm.dropped,5);assert.equal(g.pickups.length,0);
 assert.equal(storm.strikes,1);assert(g.patches.length);
 tick(g,629);assert.equal(g.storm,storm);tick(g);assert.equal(g.storm,null);
 assert.equal(storm.dropped,24);assert.equal(storm.falling.length,0);
 assert.equal(storm.strikes,6);assert.equal(sounds.filter(k=>k==='lightning').length,6);
 assert.equal(p.kingHits,0);assert(p.kingGifts>0);assert(g.pickups.length>0);
 assert.equal(g.pickups.length+p.kingGifts,24);assert.equal(g.collected,0);
 for(const q of g.people){
  assert.equal(q.kingGifts,p.kingGifts);
  assert.equal(q.points,5*q.kingGifts)
 }
 p.crashesLeft=0;tick(g,720);assert.equal(g.pickups.length,0)
}
{
 // A solo player facing the other way sees a rival bot storm. Its first
 // present and lightning bolt both go forward from the giant.
 const sounds=[],g=newRound(key=>sounds.push(key)),idle={x:0,z:0,turn:0};
 g.people.length=4;g.world=[];g.stars=[];g.next=Infinity;g.yaw=Math.PI;
 const [me,...bots]=g.people;
 Object.assign(me,{x:0,z:22,heading:Math.PI,cool:Infinity});
 for(const q of bots)Object.assign(q,{x:0,z:0,tx:0,tz:75,wait:20,cool:Infinity});
 step(g,1/90,idle);
 const lead=bots[0];
 assert.equal(lead.kingAt,g.time+KING_CHARGE_TIME);
 lead.kingAt=g.time+1/90;
 step(g,1/90,idle);
 assert.equal(g.storm.caster,lead.i);assert.deepEqual(g.storm.crew,bots);
 assert.equal(g.call.kind,'king');assert(sounds.includes('king'));
 step(g,1/90,idle);
 assert(g.storm.falling[0].z>lead.z);
 for(let i=0;i<58;i++)step(g,1/90,idle);
 assert.equal(g.storm.strikes,1);assert(me.air);
 assert.equal(me.kingCasts,0);assert.equal(me.kingHits,0);assert(!g.specials.king);
 for(const q of bots){
  assert.equal(q.kingCasts,1);assert.equal(q.kingHits,1);assert.equal(q.points,3)
 }
}
{
 // The original crew keeps lightning credit after a split. An opposing
 // two-headed giant counts once, and our former co-drivers are immune.
 const g=scene(),p=g.people[0],original=g.people.slice();
 const rivals=newRound().people.slice(3,5);
 for(const q of rivals)Object.assign(q,{x:0,z:22,tx:0,tz:75,wait:5,cool:Infinity});
 g.people.push(...rivals);
 trigger(g);p.crashesLeft=0;tick(g);
 assert(!p.crew);assert.equal(rivals[0].crew.length,2);
 tick(g,59);assert.equal(g.storm.strikes,1);assert.equal(g.call.kind,'king');
 assert.equal(g.specials.king.hits,1);
 for(const q of original){
  assert.equal(q.kingHits,1);assert.equal(q.points,3);assert.equal(q.ballHits,0);
  assert.equal(q.leapHits,0)
 }
 for(const q of rivals){assert(q.air);assert.equal(q.kingHits,0)}
}
{
 // The sleigh and storm can start in either order. Never invite players
 // to collect a present on a marked coal landing site.
 for(const sleighFirst of [true,false]){
  const g=scene(),p=g.people[0];
  p.vz=4;
  if(sleighFirst)runStart(g);
  trigger(g);tick(g);
  if(!sleighFirst){p.vz=4;runStart(g)}
  for(const coal of g.run.drops.filter(d=>!d.power)){
   for(const gift of g.storm.falling)assert(Math.hypot(coal.x-gift.x,coal.z-gift.z)>=3.75)
  }
 }
}
{
 const g=scene();g.time=DURATION-1/90;g.people[0].kingAt=DURATION;
 tick(g);assert.equal(g.storm,null);assert.deepEqual(reserves(g.people[0]),full);
 g.free=true;tick(g);assert(g.storm)
}
console.log('Passed 10-second crown countdown, free activation, resets, gift rain, lightning, split, scoring and expiry checks.');
