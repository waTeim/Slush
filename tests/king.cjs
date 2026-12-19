'use strict';
const assert=require('node:assert/strict');
const {newRound,step,runStart,kingNeeds,castKing,lampCapacity,DURATION}=require('../src/play/physics.js');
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
for(const [n,missing] of [[1,{}],[2,{}],[3,{lamps:2}],[3,{ultras:0}],[3,{shields:0}]]){
 const g=scene(n),p=g.people[0];
 Object.assign(p,missing);
 assert(kingNeeds(p));assert.equal(castKing(g),false);
 assert.equal(g.storm,null);assert.equal(g.kings,0);
 assert.deepEqual(reserves(p),{...full,...missing})
}
for(let n=3;n<=7;n++){
 const g=scene(n),[p,...others]=g.people;
 assert.equal(p.crew.length,n);
 for(const q of others)Object.assign(q,full);
 // One of each Ultra suffices. Rack size follows the caster's level.
 if(n===3)Object.assign(p,{mass:0,lamps:1,ultras:1,shields:1,armed:false});
 assert.equal(p.lamps,lampCapacity(p));
 assert.equal(kingNeeds(p),'');assert(castKing(g));
 assert.deepEqual(reserves(p),{lamps:0,ultras:0,shields:0,armed:false});
 for(const q of others)assert.deepEqual(reserves(q),full);
 assert.equal(g.call.kind,'king');assert.equal(g.kings,1);
 Object.assign(p,full);
 assert(!castKing(g));assert.deepEqual(reserves(p),full);assert.equal(g.kings,1)
}
{
 const sounds=[],g=scene(7,key=>sounds.push(key)),p=g.people[0];
 assert(castKing(g));const storm=g.storm;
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
 tick(g,720);assert.equal(g.pickups.length,0)
}
{
 // The original crew keeps lightning credit after a split. An opposing
 // two-headed giant counts once, and our former co-drivers are immune.
 const g=scene(),p=g.people[0],original=g.people.slice();
 const rivals=newRound().people.slice(3,5);
 for(const q of rivals)Object.assign(q,{x:0,z:22,tx:0,tz:75,wait:5,cool:Infinity});
 g.people.push(...rivals);
 assert(castKing(g));p.crashesLeft=0;tick(g);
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
  assert(castKing(g));tick(g);
  if(!sleighFirst){p.vz=4;runStart(g)}
  for(const coal of g.run.drops.filter(d=>!d.power)){
   for(const gift of g.storm.falling)assert(Math.hypot(coal.x-gift.x,coal.z-gift.z)>=3.75)
  }
 }
}
{
 const g=scene();g.time=DURATION;
 assert(!castKing(g));assert.deepEqual(reserves(g.people[0]),full);
 g.free=true;assert(castKing(g))
}
console.log('Passed King of Christmas charge, crew, gift rain, lightning, split, scoring and expiry checks.');
