'use strict';
const assert=require('node:assert/strict');
const physics=require('../src/play/physics.js');
const {createVillage}=require('../server/village.cjs');
const {elevation,ULTRAS_PER_LAMP,DURATION}=physics;
const controls=Array.from({length:7},(_,id)=>({id:id+1,turn:0,go:false}));
function emptyField(finish){
 const room=createVillage(physics,finish),g=room.game;
 g.world=[];g.stars=[];g.next=Infinity;
 g.people.forEach((p,i)=>{
  const x=-75+i*25,z=-60;
  Object.assign(p,{x,z,y:elevation(x,z),cool:Infinity})
 });
 return room
}
function place(p,x,z){Object.assign(p,{x,z,y:elevation(x,z)})}

// A closer rival beside the road must not distract a skater from a house
// ahead. Both the aim ring and the cleared route come from the server.
{
 const room=emptyField(),g=room.game,[a,b]=g.people;
 place(a,0,-6);place(b,-6,-1);
 Object.assign(a,{speed:physics.CRUISE,cool:0,lamps:1});
 const house={x:0,z:12,k:0,r:2.74,need:3,frost:0,thaw:0,down:0};
 g.world=[house];
 const input=controls.slice();
 input[0]={...input[0],go:true};
 const first=room.advance(input);
 assert.equal(first.people[0].aim,g.people.length);
 let frame;
 for(let i=0;i<35;i++)frame=room.advance(input);
 assert.equal(g.snowfalls,1);assert.equal(a.breaks,1);
 assert(frame.world.some(([index,down])=>index===0&&down>0));
 assert(a.z>house.z+house.r);assert.equal(a.lamps,1);assert.equal(a.crash,0);
 assert.equal(frame.people[0].aim,b.i)
}

// Even with staggered cooldowns all three heads prioritize the house.
// The server sends the same aim marker but individually scattered shots.
{
 const room=emptyField(),g=room.game,[a,b,c,d,e]=g.people;
 let seed=218907;g.random=()=>((seed=seed*16807%2147483647)/2147483647);
 for(const p of [a,b,c]){
  place(p,0,0);p.speed=physics.CRUISE;p.cool=p.i*4/90
 }
 place(d,-10,0);place(e,13,0);
 g.world=[{x:0,z:14,k:0,r:2.74,need:3,down:0,thaw:0,frost:0}];
 const input=controls.map((ctrl,i)=>({...ctrl,go:i<3}));
 let frame;
 for(let i=0;i<3;i++)frame=room.advance(input);
 assert.deepEqual(frame.people.slice(0,3).map(p=>p.aim),Array(3).fill(g.people.length));
 assert.equal(frame.balls.length,3);
 assert.deepEqual(frame.balls.map(s=>s[7]),[0,1,2]);
 const offsets=frame.balls.map(([x,,z,vx,,vz])=>x+(14-z)*vx/vz);
 assert.equal(new Set(offsets.map(x=>x.toFixed(1))).size,3);
 for(let i=0;i<25;i++)frame=room.advance(input);
 assert(g.world[0].down>0);
 assert.equal(a.crashesLeft,physics.CRASHES_TO_SPLIT)
}

// Only live controls drive these two heads. The lower seat owns the body,
// but the higher seat can steer, charge and spend its own dash shield.
{
 const room=emptyField(),g=room.game,[,a,b]=g.people;
 place(a,0,0);place(b,0,0);
 const merged=room.advance(controls);
 assert.deepEqual(merged.people[1].crew,[1,2]);
 assert.equal(merged.people[2].host,1);
 assert(merged.events.some(([i,type,key])=>i===2&&type==='call'&&key==='merge2'));
 const input=controls.slice();
 input[1]={id:2,go:true,turn:-1};input[2]={id:3,go:true,turn:1};
 for(let i=0;i<24;i++)room.advance(input);
 assert.equal(a.heading,0);
 assert.equal(a.ballCharge,1);assert.equal(b.ballCharge,1);
 b.cool=0;
 assert(physics.throwAt(g,b,{x:b.x+8,z:b.z,k:2,down:0}));
 assert.equal(g.balls[0].power,'giant');
 assert.deepEqual(g.balls[0].crew,[a,b]);
 assert.equal(a.ballCharge,1);assert.equal(b.ballCharge,0);
 input[1]=controls[1];
 room.advance(input);
 assert(a.heading>0);
 a.shields=b.shields=1;
 input[2]={...input[2],ultra:true,dash:true};
 const leap=room.advance(input);
 assert(a.shielded&&b.shielded&&a.leaping);
 assert.equal(a.shields,1);assert.equal(b.shields,0);
 assert.doesNotThrow(()=>JSON.stringify(leap));
 input[2]=null;
 const takeover=room.advance(input);
 assert.equal(takeover.people[2].human,false);
 assert.equal(takeover.people[2].host,1);
 assert.equal(takeover.people[1].human,true);
 assert.equal(b.armed,false)
}

// All heads see the same deadline, even if a new driver becomes the host.
// Legacy button presses cannot bypass it. Each storm fires only once.
{
 const room=emptyField(),g=room.game,[a,b,c,d]=g.people;
 for(const p of [b,c,d])place(p,0,0);
 const input=controls.slice();
 input[2]={...input[2],king:true};
 const first=room.advance(input);
 assert.equal(first.storm,null);
 assert.equal(first.people[1].kingAt,10.011);
 assert.equal(first.people[2].host,1);
 for(const p of [a,b,c,d])Object.assign(p,{shields:1,ultras:2,lamps:1});
 for(let i=0;i<110;i++)room.advance(controls);
 place(a,0,0);
 let frame=room.advance(controls);
 assert.equal(frame.people[0].kingAt,first.people[1].kingAt);
 assert.equal(frame.people[1].host,0);
 assert.equal(frame.people[1].kingAt,null);
 while(frame.time<10)frame=room.advance(controls);
 assert.equal(frame.storm,null);
 frame=room.advance(controls);
 assert.equal(frame.storm.caster,0);
 assert.equal(frame.events.filter(([,type,key])=>type==='call'&&key==='king').length,1);
 assert.equal(g.storm.crew.length,4);assert.equal(g.kings,1);
 for(const p of [a,b,c,d])assert.deepEqual([p.shields,p.ultras,p.lamps],[1,2,1]);
 assert.doesNotThrow(()=>JSON.stringify(frame))
}
{
 // Two giants cannot start overlapping storms. The second can still
 // trigger once the first finishes, provided it hasn't split.
 const room=emptyField(),g=room.game;
 for(const p of g.people.slice(0,6))place(p,p.i<3?-50:50,0);
 for(let i=0;i<226;i++)room.advance(controls);
 assert.equal(g.kings,1);assert.equal(g.storm.caster,0);
 for(let i=0;i<180;i++)room.advance(controls);
 assert.equal(g.kings,2);assert.equal(g.storm.caster,3)
}
// All-bot giants get the same ten seconds. A seat changing hands in
// either direction preserves the deadline and the village-wide callout.
for(const change of ['bots','join','leave']){
 const room=emptyField(),g=room.game,[a,b,c]=g.people;
 let seed=42;g.random=()=>((seed=seed*16807%2147483647)/2147483647);
 for(const p of [a,b,c]){
  place(p,65,-80);Object.assign(p,{tx:65,tz:85,wait:50})
 }
 for(const p of g.people.slice(3))place(p,-85+(p.i-3)*15,-60);
 const input=controls.slice();
 input[0]=input[1]=null;
 if(change!=='leave')input[2]=null;
 const first=room.advance(input);
 assert.equal(first.people[0].kingAt,10.011);
 let frame=first;
 for(let i=1;i<225;i++){
  if(i===110)input[2]=change==='join'?controls[2]:null;
  frame=room.advance(input)
 }
 assert.equal(frame.people[0].kingAt,first.people[0].kingAt);
 assert.equal(frame.storm,null);
 frame=room.advance(input);
 assert.equal(frame.storm.caster,change==='join'?2:0);
 assert.deepEqual(g.storm.crew,[a,b,c]);
 assert.deepEqual(g.people.map(p=>p.kingCasts),[1,1,1,0,0,0,0]);
 for(const kind of ['call','sound']){
  assert.equal(frame.events.filter(([seat,type,key])=>seat===null&&type===kind&&key==='king').length,1)
 }
}

// A nonzero seat may collect the centre lamps, a sleigh drop and a star.
// Server-side robot rules must not arm that player's saved shots.
{
 const room=emptyField(),g=room.game,p=g.people[3];
 place(p,0,0);
 g.world=[{x:0,z:0,k:11,r:.5,down:0},{x:0,z:0,k:9,r:.5,down:0}];
 g.stars=[{x:0,z:0,taken:false,name:'Square'}];
 g.pickups=[{x:0,z:0,age:0,power:'turbo'}];
 const frame=room.advance(controls);
 assert.equal(frame.people[3].points,22);assert.equal(frame.people[0].points,0);
 assert.equal(p.ultras,ULTRAS_PER_LAMP);assert.equal(p.armed,false);
 assert.equal(p.power,'turbo');assert.equal(g.pickups.length,0);
 assert.equal(frame.people[3].human,true);
 assert(frame.events.some(([seat,type,key])=>seat===3&&type==='sound'&&key==='lamp'));
 assert(!frame.events.some(([seat,type,key])=>seat===0&&type==='sound'&&key==='lamp'))
}

// A late arrival inherits the seat's live points, including the previous
// player's points, but only earns their own contribution for the board.
{
 const batches=[],room=emptyField(scores=>batches.push(scores));
 const input=controls.slice(),p=room.game.people[5];
 p.points=100;
 input[5]={...input[5],name:'Ace'};
 room.advance(input);p.points+=40;
 input[5]=null;
 assert.equal(room.advance(input).people[5].nickname,'');
 p.points+=20;
 input[5]={...controls[5],id:44,name:'Pip'};
 assert.equal(room.advance(input).people[5].earned,0);
 p.points+=13;
 room.game.people[3].points=800; // guest
 let frame;
 for(let i=3;i<DURATION*90/4;i++)frame=room.advance(input);
 assert.equal(frame.time,DURATION);assert.equal(frame.remaining,8);
 assert.equal(frame.people[5].points,173);
 assert.equal(frame.people[5].earned,13);
 for(let i=0;i<179;i++)frame=room.advance(input);
 assert.equal(frame.remaining,1);assert.equal(frame.people[5].points,173);
 assert.deepEqual(batches,[[0,0,0,0,0,13,0]]);
 frame=room.advance(input);
 assert.equal(frame.round,2);assert.equal(frame.remaining,0);
 assert.equal(frame.people[5].nickname,'Pip');assert.equal(frame.people[5].earned,0);
 assert.equal(frame.people[5].points,0);assert(frame.people.every(p=>p.human))
}
console.log('Passed shared driving, individual charges, crew handoff, gifts, storm casting and automatic rematches.');
