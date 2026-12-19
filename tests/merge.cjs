'use strict';
const assert=require('node:assert/strict');
const {newRound,step,ULTRAS_PER_LAMP,BALL_CHARGE_TIME,SHOCK_RADIUS,CRASHES_TO_SPLIT,MERGE_GRACE,CRUISE,steerTogether,dash,tag,
 throwAt,updateBalls,runStart,elevation,scaleOf,turnRate,steer,BOUND_X}=require('../src/play/physics.js');
const dt=1/90,idle={x:0,z:0,turn:0},ahead={x:0,z:1,turn:0};
const left={...ahead,turn:-1},right={...ahead,turn:1};
function tick(g,n=1,input=idle){for(let i=0;i<n;i++)step(g,dt,input)}
function setup(free=false){
 const g=newRound(undefined,undefined,free);
 g.random=()=>0; // Centre shots for deterministic hit and scoring checks.
 const [p,q,r]=g.people;
 g.world=[];g.stars=[];g.next=Infinity;g.people.length=2;
 Object.assign(p,{x:0,z:0,y:0,heading:0,speed:6});
 Object.assign(q,{x:0,z:1,y:0,heading:Math.PI,speed:6,tx:0,tz:-20,wait:10});
 return {g,p,q,r}
}
function joined(free=false){
 const pair=setup(free),{g,p,q}=pair;
 const original=scaleOf(p);
 tick(g,1,ahead);
 assert(p.crew?.[1]===q&&q.host===p);assert.equal(p.merges,1);
 assert.equal(p.crashesLeft,3);assert(scaleOf(p)>original);
 assert(p.speed<1e-6);assert.equal(g.balls.length,0);
 return pair
}
function samePose(p,q){
 for(const k of ['x','z','y','vx','vz','vy','speed','heading','reversing','air','boost','shielded'])assert.equal(p[k],q[k],k)
}
function hit(g){
 const p=g.people[0];
 p.speed=CRUISE;
 g.world=[{x:p.x,z:p.z+1,k:6,r:1,need:1,down:0}];
 tick(g,1,ahead);
 assert(g.world[0].down>0);
 g.world=[]
}
// Both heads use the larger physical footprint. Individual snow and
// rack levels still cap normally. Turning is harder even at the solo cap.
{
 const {g,p,q,r}=joined();
 r.mass=5;
 assert(scaleOf(p)>scaleOf(r));
 p.mass=5;q.mass=0;
 const smallPair=scaleOf(p);
 q.mass=5;
 assert(scaleOf(p)>smallPair&&scaleOf(p)>=scaleOf(r)*1.7);
 assert.equal(scaleOf(q),scaleOf(p));
 for(const ice of [false,true]){
  assert.equal(turnRate(p,ice),turnRate(q,ice));
  assert(turnRate(p,ice)<turnRate(r,ice))
 }
 p.heading=r.heading=0;
 Object.assign(r,{x:p.x,z:p.z});
 steerTogether(p,dt,[right,right]);steer(r,dt,0,1,false,1);
 assert(Math.abs(p.heading/r.heading-.75)<1e-8);
 p.crashesLeft=1;hit(g);
 assert(!p.crew&&!q.host);
 for(const driver of [p,q]){r.mass=driver.mass;assert.equal(scaleOf(driver),scaleOf(r))}
}
// Opposite turns cancel, aligned turns add, and either driver can steer.
{
 const {p}=joined();
 for(const [a,b,sign] of [[left,right,0],[left,left,-1],[right,right,1],
   [left,idle,-1],[idle,right,1],[ahead,left,-1],[right,ahead,1]]){
  p.heading=0;steerTogether(p,dt,[a,b]);assert.equal(Math.sign(p.heading),sign)
 }
}
// Both drivers keep voting throughout play. There is no split timer.
for(const free of [true,false]){
 const {g,p,q}=joined(free);
 Object.assign(q,{tx:100,tz:0,wait:100});
 tick(g,1,left);assert.equal(p.heading,0);
 tick(g,1,right);assert(p.heading>0);
 tick(g,800,ahead);samePose(p,q);assert(p.crew?.[1]===q);
 assert.equal(p.crashesLeft,CRASHES_TO_SPLIT);assert.equal(g.balls.length,0);
 assert.equal(p.points+q.points,0);
 tick(g,1,{...idle,brake:true});assert(p.speed<CRUISE)
}
// One body collects each object once for both drivers. Their reserves,
// launches, cooldowns and points remain distinct.
{
 const {g,p,q,r}=joined();
 p.points=11;q.points=23;p.lamps=1;q.shields=1;
 g.world=[{x:p.x,z:p.z,k:9,r:1,down:0}];tick(g);
 assert.equal(g.gifts,1);assert.equal(p.points,16);assert.equal(q.points,28);
 assert.equal(p.ultras,ULTRAS_PER_LAMP);assert.equal(q.ultras,0);assert.equal(q.shields,1);
 assert(!throwAt(g,p,q));assert(!throwAt(g,q,p));
 for(const owner of [q,p]){
  tag(g,p,{owner,snow:.2,power:'ultra'});tag(g,q,{owner,snow:.2,shard:true})
 }
 assert.equal(p.points,16);assert.equal(q.points,28);
 g.people.push(r);Object.assign(r,{x:0,z:12,y:0,cool:5});
 p.armed=true;tick(g);
 assert.equal(g.balls.length,2);assert.equal(new Set(g.balls.map(s=>s.owner)).size,2);
 assert.equal(p.ultras,ULTRAS_PER_LAMP-1);assert.equal(q.shields,1);
 for(let i=0;i<60;i++)updateBalls(g,dt);
 assert.equal(p.points,21);assert.equal(q.points,29);
 // An area hit on both heads scores once. There is only one physical target.
 g.balls=[{x:p.x,y:p.y+1,z:p.z,vx:0,vy:0,vz:0,r:.3,snow:.1,age:0,power:'ultra',owner:r}];
 updateBalls(g,dt);assert.equal(r.points,5);
 g.stars.push({x:p.x,z:p.z,name:'Test star',taken:false});tick(g);
 assert.equal(g.found,1);assert.equal(p.points,36);assert.equal(q.points,44)
}
// Scrapes and cooldown ticks don't count. The third separate crash
// breaks the pair apart and the grace period prevents immediate rejoining.
{
 const {g,p,q}=joined();
 assert.equal(CRASHES_TO_SPLIT,3);
 g.world=[{x:p.x,z:p.z+.2,k:2,r:1,need:5,down:0}];tick(g);
 assert.equal(p.crashesLeft,3);g.world=[];
 for(let i=2;i>=0;i--){
  hit(g);assert.equal(p.crashesLeft,i);
  if(i){
   assert(p.crew?.[1]===q);tick(g,40);
   samePose(p,q);assert.equal(p.crashesLeft,i)
  }
 }
 assert(!p.crew&&!q.host);assert(p.grace>0&&q.grace>0);
 assert(Math.hypot(p.x-q.x,p.z-q.z)>1);
 q.x=p.x;q.z=p.z;tick(g);
 assert(!p.crew&&!q.host);
 tick(g,Math.ceil(MERGE_GRACE/dt));
 // The post-crash slide can reach a ramp. Test the next contact with
 // both skaters on the ground, independent of which one jumped.
 for(const driver of [p,q])Object.assign(driver,{x:0,y:0,z:0,air:false,vy:0,speed:0});
 tick(g);
 assert(p.crew?.[1]===q);assert.equal(p.crashesLeft,3)
}
// A shield carried by either driver protects the whole body. A coal hit
// consumes one crash even if multiple parcels land during the same tick.
{
 const {g,p,q}=joined();
 q.armed=true;q.shields=1;dash(g,0,1,q);hit(g);samePose(p,q);
 assert.equal(p.crashesLeft,3);assert.equal(q.shields,0);assert.equal(p.shieldsUsed,0);
 // The giant is still above the coal at the old solo landing time.
 tick(g,35);assert(p.air&&p.leaping&&!p.shielded);
 for(let n=0;p.air&&n<180;n++)tick(g);
 assert(!p.air&&!p.leaping);runStart(g);
 const d=g.run.drops.find(a=>!a.power);
 d.x=p.x;d.z=p.z;g.run.drops=[d,{...d}];g.run.t=d.release+d.fall-dt/2;
 tick(g);assert.equal(p.crashesLeft,2);assert(g.run.tagged);samePose(p,q)
}
// A jump over a rival and a shielded dash are both clean escapes.
// Computer rivals can also form a pair while a shielded driver passes through.
{
 const {g,p,q,r}=setup();
 p.y=elevation(p.x,p.z)+6;p.air=true;tick(g);assert(!p.crew);
 p.air=false;p.y=0;p.shields=1;p.armed=true;dash(g,0,1);tick(g);assert(!p.crew);
 g.people.push(r);Object.assign(r,{x:q.x,z:q.z,y:q.y});
 tick(g);assert(q.crew?.[1]===r&&r.host===q);samePose(q,r);
 tick(g,40);assert(!p.crew);assert(q.crew?.[1]===r)
}
{
 const {g,p,q}=joined();
 p.x=BOUND_X-2;q.x=p.x;p.crashesLeft=1;hit(g);
 assert(!p.crew&&q.x<BOUND_X);assert(p.x<BOUND_X)
}
// A low-level solo bounces off a tower. The same hit while paired
// topples the tower and counts once toward the split.
for(const paired of [false,true]){
 const {g,p,q}=paired?joined():setup();
 if(!paired)g.people.length=1;
 const tower={x:p.x,z:p.z+1,k:2,r:1,need:5,down:0};
 p.speed=CRUISE;g.world=[tower];tick(g,1,ahead);
 assert.equal(!!tower.down,paired);assert.equal(p.breaks,Number(paired));
 if(paired){assert.equal(q.breaks,1);assert.equal(p.crashesLeft,2)}
}
// Magnetism reaches past the giant's own footprint, leaves distant
// pickups in place, and uses the usual rack rules before gift growth.
for(const paired of [false,true]){
 const {g,p,q}=paired?joined():setup();
 if(!paired)g.people.length=1;
 const pulls=[];
 g.visual=(kind,x,y,z,v)=>{if(kind==='pull')pulls.push(v)};
 const item=(x,k)=>({x,z:p.z,k,r:1,down:0});
 g.world=[item(6.5,11),{...item(-7,9),power:'turbo'},item(14,11)];
 g.pickups=[{x:8,z:p.z,age:0,power:'thunder'}];
 tick(g);
 assert.equal(g.gifts,Number(paired));assert.equal(g.collected,Number(paired));
 assert.equal(pulls.length,paired?3:0);
 assert.equal(g.world[2].down,0);assert.equal(g.world[0].x,6.5);
 if(paired){
  assert(pulls.every(v=>v.target===p));
  for(const driver of [p,q]){
   assert.equal(driver.shields,3);assert.equal(driver.power,'thunder');
   assert.equal(driver.points,7);assert.equal(driver.lampsTaken,1)
  }
 }
}
// Hold one arrow despite disagreement. The free ball waits for a
// target and remains friendly to both owners after they split.
{
 const {g,p,q,r}=joined();
 const half=Math.round(BALL_CHARGE_TIME/(2*dt));
 for(let i=0;i<half;i++)steerTogether(p,dt,[left,left]);
 assert(Math.abs(p.ballCharge-.5)<1e-8);
 // Changing direction restarts a partial charge. Releasing resets it.
 steerTogether(p,dt,[right,left]);assert.equal(p.ballCharge,dt/BALL_CHARGE_TIME);
 steerTogether(p,dt,[idle,right]);assert.equal(p.ballCharge,0);
 for(let i=0;i<half*2;i++)steerTogether(p,dt,[right,i%2?left:idle]);
 tick(g,2);assert.equal(p.ballCharge,1);assert.equal(g.balls.length,0);
 p.armed=true;p.ultras=5;q.cool=r.cool=10;
 Object.assign(r,{x:p.x,z:p.z+10,y:p.y,speed:0});g.people.push(r);
 tick(g);assert.equal(g.balls.length,1);
 const ball=g.balls[0];
 assert.equal(ball.power,'giant');assert.equal(ball.r,1.5);
 assert.equal(p.ultras,5);assert.equal(p.ballCharge,0);
 p.crashesLeft=1;hit(g);assert(!p.crew&&!q.host);
 g.balls=[ball];
 for(let i=0;i<60;i++)updateBalls(g,dt);
 assert(r.air&&r.vy>0);assert.equal(g.balls.length,0);
 assert.equal(g.specials.giant.hits,1);assert.equal(p.ballHits,1);assert.equal(q.ballHits,1);
 assert.equal(p.points,3);assert.equal(q.points,3)
}
// A giant shot clears the building ahead without costing a crash.
{
 const {g,p,q}=joined();
 p.ballCharge=1;q.cool=10;
 g.world=[{x:0,z:14,k:2,r:2,need:5,down:0}];
 tick(g);
 for(let i=0;i<60;i++)updateBalls(g,dt);
 assert.equal(g.snowfalls,1);assert(g.world[0].down>0);
 assert.equal(p.crashesLeft,3);assert.equal(p.breaks,1);assert.equal(q.breaks,1)
}
// The landing hits each nearby body once. It skips dashing rivals
// and anyone outside the blast. Solo dashes don't trigger it.
for(const paired of [false,true]){
 const {g,p,q,r}=paired?joined():setup();
 if(!paired)g.people.length=1;
 p.cool=q.cool=Infinity;
 // Launch down a flat lane clear of ramps.
 p.x=q.x=q.tx=20;p.z=q.z=-30;p.y=q.y=elevation(p.x,p.z);q.tz=75;
 const waves=[];
 g.visual=(kind,x,y,z,v)=>{if(kind==='wave'&&v==='leap')waves.push([x,z])};
 dash(g,0,1);
 assert.equal(p.leaping,paired);assert.equal(p.dash,paired?2.75:1.75);
 let peak=0;
 for(let i=0;i<200&&p.air;i++){
  peak=Math.max(peak,p.y);
  if(p.vy<0&&p.y-elevation(p.x,p.z)<.3&&g.people.length<=2){
   const [other,immune,far]=newRound().people.slice(3);
   for(const [target,offset] of [[r,8],[other,8],[immune,-5],[far,SHOCK_RADIUS+1]]){
    Object.assign(target,{x:p.x+offset,z:p.z,y:0,cool:Infinity,wait:10});
    g.people.push(target)
   }
   r.crew=[r,other];other.host=r;r.crashesLeft=3;
   immune.boost=.3;immune.shielded=true
  }
  tick(g,1,ahead)
 }
 assert(!p.air&&!p.leaping);
 assert.equal(waves.length,Number(paired));assert.equal(r.air,paired);
 if(paired){
  assert(peak>4.5);samePose(r,r.crew[1]);assert.equal(q.points,3);
  assert.equal(g.specials.leap.hits,1);assert.equal(p.leapHits,1);assert.equal(q.leapHits,1);
  assert(!g.people.at(-1).air&&!g.people.at(-2).air)
 }
 assert.equal(p.points,paired?3:0)
}
// Splitting in mid-leap cancels the landing and discards unfinished charge.
{
 const {g,p}=joined();p.crashesLeft=1;p.ballCharge=.6;
 dash(g,0,1);hit(g);
 assert(!p.crew&&!p.leaping);assert.equal(p.ballCharge,0)
}
console.log('Passed giant steering, smash, magnet, Wrecking Ball, leap, scoring and three-crash splits.');
