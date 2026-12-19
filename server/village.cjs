// Embedded by the Go listener. The worker owns no sockets and runs the same
// 90 Hz physics as solo play. stdin receives one array of controls per frame.
'use strict';
const ticksPerFrame=4, framesBetweenRounds=180; // eight seconds
const visibleFields=('x y z vx vy vz heading face lean roll wobble speed reversing drift air ice '+
 'arm armSpan hit mass lamps ultras shields points armed shielded power active dash boost '+
 'human direction ballCharge crashesLeft leaping kingAt').split(' ');
const roundNumber=n=>typeof n==='number'?Math.round(n*1000)/1000:n;

function snapshot(g,round,remaining,events){
 const world=[];
 g.world.forEach((o,i)=>{
  if(o.down||o.frost||o.thaw||o.tremor)world.push([i,roundNumber(o.down),o.frost,roundNumber(o.thaw),roundNumber(o.tremor)])
 });
 const people=g.people.map(p=>{
  const data={host:p.host?.i??null,crew:p.crew?.map(q=>q.i)??null,nickname:p.nickname};
  if(p.nickname)data.earned=p.points-p.inherited;
  for(const k of visibleFields)data[k]=roundNumber(p[k]);
  // Rounding up across an integer would show a level the server has not awarded.
  data.mass=Math.floor(p.mass*1000)/1000;
  if(p.aim)data.aim=p.aim.i??(g.people.length+g.world.indexOf(p.aim));
  return data
 });
 // Scenery positions and terrain are identical on every client. Only the
 // changed scenery and the visible parts of moving objects cross the wire.
 const balls=g.balls.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.r,s.owner.i,!!s.shard,s.power].map(roundNumber));
 const storm=g.storm&&{...g.storm,crew:undefined};
 return {round,remaining,time:roundNumber(g.time),people,world,balls,storm,run:g.run,
  stars:g.stars.map(s=>s.taken),pickups:g.pickups,patches:g.patches,events}
}

function createVillage(physics,finish){
 const {newRound,step,dash,toggleReserve,DURATION}=physics;
 let g,ticks=0,round=0,remaining=0,events=[];
 function emit(...args){events.push(args)}
 function reset(){
  g=newRound((...args)=>emit(null,'sound',...args),(kind,x,y,z,value)=>{
   if(kind==='pull')value={...value,target:value.target.i};
   emit(null,'visual',kind,x,y,z,value)
  });
  g.online=true;g.emit=emit;
  ticks=0;round++
 }
 reset();
 return {
  get game(){return g},
  advance(commands){
   events=[];
   if(remaining>0&&--remaining===0)reset();
   const inputs=commands.map((c,i)=>{
    const p=g.people[i];
    if(remaining)return null; // Freeze names with the final standings.
    if(p.controller!==c?.id){
     p.controller=c?.id;p.armed=false;p.ballCharge=0;p.wait=0;p.pickup=null;
     p.inherited=p.points
    }
    p.human=!!c;
    p.nickname=c?.name||'';
    if(!c)return null;
    const x=c.go?Math.sin(p.heading):0,z=c.go?Math.cos(p.heading):0;
    if(c.ultra)toggleReserve(g,p);
    if(c.dash)dash(g,x,z,p);
    return {x,z,turn:c.turn,brake:c.brake}
   });
   if(!remaining){
    for(let j=0;j<ticksPerFrame;j++)step(g,1/90,inputs);
    ticks+=ticksPerFrame;
    if(ticks>=DURATION*90){
     g.time=DURATION;remaining=framesBetweenRounds;
     finish?.(g.people.map(p=>p.nickname?p.points-p.inherited:0))
    }
   }
   return snapshot(g,round,Math.ceil(remaining*ticksPerFrame/90),events)
  }
 }
}

module.exports={createVillage};
if(!module.parent){
 const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
 const village=createVillage(require(process.argv[1]),send);
 const lines=require('node:readline').createInterface({input:process.stdin});
 lines.on('line',line=>send(village.advance(JSON.parse(line))))
}
