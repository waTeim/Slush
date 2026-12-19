'use strict';
const assert=require('node:assert/strict');
const physics=require('../src/play/physics.js');
const {createVillage}=require('../server/village.cjs');
const {elevation,lampCapacity,ULTRAS_PER_LAMP,DURATION}=physics;
const controls=Array.from({length:7},(_,id)=>({id:id+1,turn:0,go:false}));
function emptyField(){
 const room=createVillage(physics),g=room.game;
 g.world=[];g.stars=[];g.next=Infinity;
 g.people.forEach((p,i)=>{
  const x=-75+i*25,z=-60;
  Object.assign(p,{x,z,y:elevation(x,z),cool:Infinity})
 });
 return room
}
function place(p,x,z){Object.assign(p,{x,z,y:elevation(x,z)})}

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

// The third head can summon a storm. Only that driver pays for it.
{
 const room=emptyField(),g=room.game,[a,b,c]=g.people;
 for(const p of [a,b,c])place(p,0,0);
 room.advance(controls);
 for(const p of [a,b,c])Object.assign(p,{shields:1,ultras:2,lamps:lampCapacity(p)});
 const input=controls.slice();
 input[2]={...input[2],king:true};
 const data=room.advance(input);
 assert.equal(data.storm.caster,2);
 assert.equal(g.storm.crew.length,3);
 assert.equal(a.shields,1);assert.equal(b.ultras,2);
 assert.equal(c.shields+c.lamps+c.ultras,0);
 assert.doesNotThrow(()=>JSON.stringify(data))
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

// Run through a boundary without a wall-clock wait. Standings freeze, then
// the same connections start with a fresh shared score and inventory.
{
 const room=emptyField();
 room.game.people[5].points=173;
 let frame;
 for(let i=0;i<DURATION*90/4;i++)frame=room.advance(controls);
 assert.equal(frame.time,DURATION);assert.equal(frame.remaining,8);
 assert.equal(frame.people[5].points,173);
 for(let i=0;i<179;i++)frame=room.advance(controls);
 assert.equal(frame.remaining,1);assert.equal(frame.people[5].points,173);
 frame=room.advance(controls);
 assert.equal(frame.round,2);assert.equal(frame.remaining,0);
 assert.equal(frame.people[5].points,0);assert(frame.people.every(p=>p.human))
}
console.log('Passed shared driving, individual charges, crew handoff, gifts, storm casting and automatic rematches.');
