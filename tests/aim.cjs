'use strict';
const assert=require('node:assert/strict');
const {newRound,step,CRUISE,elevation,crash,throwAt,updateBalls}=require('../src/play/physics.js');
const dt=1/90,go={x:0,z:1,turn:0};
function house(x,z,extra={}){
 return {x,z,k:0,r:2.74,need:3,down:0,thaw:0,frost:0,melt:8,...extra}
}
function scene(...objects){
 const g=newRound(),[p,rival]=g.people;
 g.people.length=2;g.world=objects;g.stars=[];g.next=Infinity;
 Object.assign(p,{x:0,z:0,y:elevation(0,0),speed:CRUISE});
 Object.assign(rival,{x:-6,z:2,tx:-20,tz:2,wait:5,cool:Infinity});
 return {g,p,rival}
}

// Order by first contact, even when the wider object has a farther centre.
{
 const tree=house(-1.8,13,{k:4,r:1}),wide=house(2,14);
 const {g}=scene(tree,wide);
 step(g,dt,go);assert.equal(g.aim,wide)
}
// The same lane is clear at a small size but clips the house after growth.
{
 const edge=house(4.2,12),{g,p,rival}=scene(edge);
 step(g,dt,go);assert.equal(g.aim,rival);
 p.mass=5;p.cool=0;step(g,dt,go);assert.equal(g.aim,edge)
}
// Pass over low scenery, ignore collectibles, and keep the old rival and
// scenery preferences when the path is clear.
{
 const side=house(7,8),low=house(0,8,{k:8});
 const {g,p,rival}=scene(side,house(0,-7),house(0,30),house(0,8,{k:9}),
  house(0,12,{k:11}),house(0,11,{down:8}),house(0,14,{thaw:2}),low);
 Object.assign(p,{air:true,y:10,vy:1});
 step(g,dt,go);assert.equal(g.aim,rival);
 g.people.length=1;g.world=[side];p.cool=0;step(g,dt,go);assert.equal(g.aim,side)
}
// A Blizzard can shower multiple roofs. Only the one in our path falls.
{
 const ahead=house(0,14),side=house(7,12),{g,p}=scene(ahead,side);
 g.people.length=1;p.armed=true;p.ultras=1;
 assert(throwAt(g,p,ahead));
 for(let i=0;i<50;i++)updateBalls(g,dt);
 assert(ahead.down>0);assert.equal(side.down,0);assert(side.thaw>0);
 assert.equal(g.snowfalls,2);assert.equal(p.breaks,1);assert.equal(p.ultras,0)
}
// Two hits let a large enough body finish the job cleanly. The ordinary
// size gate and the cost of hitting a once-packed house still apply.
for(const [mass,hits,safe] of [[3,2,true],[1.5,2,false],[3,1,false]]){
 const o=house(0,3,{frost:hits}),{g,p}=scene(o);
 Object.assign(p,{mass,lamps:1});
 crash(g,p,o,0,-1);
 assert.equal(!!o.down,mass>=2);assert.equal(p.crash===0,safe);
 assert.equal(p.mass===mass,safe);assert.equal(p.lamps===1,safe)
}
// A clean smash protects every head and leaves the giant's crash count alone.
{
 const {g,p,rival}=scene();
 Object.assign(rival,{x:p.x,z:p.z,y:p.y,speed:CRUISE});
 step(g,dt,go);
 assert.equal(rival.host,p);
 const count=p.crashesLeft,weight=[p.mass,rival.mass];
 p.lamps=rival.lamps=1;
 const tower=house(0,5,{k:2,need:5,frost:2});
 crash(g,p,tower,0,-1);
 assert(tower.down>0);assert.equal(p.crashesLeft,count);
 assert.deepEqual([p.mass,rival.mass],weight);
 assert.equal(p.lamps+rival.lamps,2);assert.equal(p.breaks+rival.breaks,2)
}
console.log('Passed route targeting, body width, jump clearance, off-route showers and two-hit smashes.');
