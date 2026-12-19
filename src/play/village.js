'use strict';
// The hosted game sends only the driving intent and button edges. All clients
// receive the same world, including the seat currently driving each head.
$('join').onclick=()=>preparePlay('village');
addEventListener('pagehide',()=>{if(villageLink)mode('title')});

function villageRoster(){
 return order().map(p=>lineHTML(driverName(g,p)+(p===localDriver(g)?' · You':p.human?' · Live':' · Bot'),
  p.points+' pts',p===localDriver(g)?'me':'')).join('')
}

function applyVillageFrame(data,fresh){
 const previous=g.time;
 g.time=data.time;
 const {people,world}=g;
 data.people.forEach((update,i)=>{
  const p=people[i];
  const from={x:p.x,y:p.y,z:p.z,heading:p.heading,face:p.face};
  Object.assign(p,update);
  p.host=people[update.host]||null;
  p.crew=update.crew?.map(j=>people[j])||null;
  // Smooth one frame of motion. Snap after a split, teleport or long gap.
  p.from=!fresh&&g.time-previous<.15&&distance(from,p)<2.5?from:null;
  if(!p.host&&!p.air&&p.speed>0&&g.time-previous>0){
   g.tracks.push({x:p.x,z:p.z,r:sizeOf(p),ice:p.ice,t:g.time,i})
  }
 });
 while(g.tracks.length&&g.time-g.tracks[0].t>2.6)g.tracks.shift();
 for(const o of world)o.down=o.frost=o.thaw=o.tremor=0;
 for(const [i,down,frost,thaw,tremor] of data.world)Object.assign(world[i],{down,frost,thaw,tremor});
 const aim=data.people[g.seat].aim;
 g.aim=people[aim]||world[aim-people.length]||null;
 g.balls=data.balls.map(([x,y,z,vx,vy,vz,r,i,shard,power])=>({x,y,z,vx,vy,vz,r,owner:people[i],shard,power}));
 g.stars.forEach((s,i)=>s.taken=data.stars[i]);
 g.found=data.stars.filter(Boolean).length;
 g.patches=data.patches;g.pickups=data.pickups;g.run=data.run;g.storm=data.storm;
 if(fresh)g.yaw=localBody(g).heading;
 if(state!=='play')return;
 for(const [seat,type,...args] of data.events){
  if(seat!==null&&seat!==g.seat)continue;
  const [kind,x,,z,val]=args;
  if(type==='visual'){
   if(seat===null&&!closeTo(g,x,z,55))continue;
   if(kind==='pull')val.target=people[val.target];
   if(kind==='flurry'&&val===g.seat)continue
  }
  if(type==='sound'&&kind==='boom'&&!closeTo(g,x,args[2],45))continue;
  if(type==='award'){
   const old=g.specials[kind];
   g.specials[kind]={time:g.time,hits:x+(old&&g.time-old.time<.65?old.hits:0)}
  }else playCue(g,type,...args)
 }
}

function joinVillage(){
 audioOn();
 let socket,heartbeat,seat,round,lastPacket=performance.now(),lastSent=0,lastInput='',lastRoster=0,data;
 let buttons={};
 function leave(){
  if(villageLink!==link)return;
  villageLink=null;
  clearInterval(heartbeat);
  socket?.close();
  $('break').title='Pause (Esc)';$('break').setAttribute('aria-label','Pause round')
 }
 function fail(full=false){
  if(villageLink!==link)return;
  leave();
  panel('disconnected','Public village',full?'Village full':round?'Connection lost':'Couldn’t connect',
   full?'<p>All seven snowmen have players. Try again when a seat opens up.</p>':
    '<p>Check your connection and try again. Solo and Free roam are still available.</p>','Try again')
 }
 function send(force=false){
  if(villageLink!==link||!data||socket.readyState!==WebSocket.OPEN||socket.bufferedAmount>1024)return;
  const now=performance.now();
  if(!force&&now-lastSent<32)return;
  const a=state==='play'?control():{};
  const payload=JSON.stringify({go:!!(a.x||a.z),turn:Math.round((a.turn||0)*100)/100,brake:!!a.brake,...buttons});
  if(!force&&payload===lastInput&&now-lastSent<350)return;
  socket.send(payload);
  lastInput=payload;lastSent=now;buttons={}
 }
 const link={
  leave,
  idle(){buttons={};send(true)},
  action(key){buttons[key]=true;send()},
  menu(){
   panel('paused','Public village · '+g.people.filter(human).length+'/7 online','Live standings',
    '<p>The round keeps going while this menu is open. Leave to hand your snowman back to a bot.</p>'+
    '<div id="liveRoster">'+villageRoster()+'</div>'+guide(),'Resume')
  },
  frame(dt){
   if(dashQueued){buttons.dash=true;dashQueued=false}
   send();
   const age=clamp((performance.now()-lastPacket)/1000,0,4/90),t=age*90/4;
   for(const p of g.people){
    if(!p.from)continue;
    const target=data.people[p.i],from=p.from;
    for(const k of ['x','y','z'])p[k]=from[k]+(target[k]-from[k])*t;
    for(const k of ['heading','face'])p[k]=from[k]+delta(target[k],from[k])*t
   }
   // Rewind each projectile to the same display time as its thrower.
   for(let i=0;i<g.balls.length;i++){
    const s=g.balls[i],pos=data.balls[i],lag=age-4/90;
    s.x=pos[0]+s.vx*lag;s.y=pos[1]+s.vy*lag;s.z=pos[2]+s.vz*lag
   }
   follow(g,dt)
  }
 };
 villageLink=link;
 panel('joining','Public village','Joining…','<p>Take over a bot, including its score and gifts. The next round starts automatically.</p>','');
 try{
  const url=new URL('/api/village',location.href);
  url.protocol=location.protocol==='https:'?'wss:':'ws:';
  socket=new WebSocket(url)
 }catch{fail();return}
 heartbeat=setInterval(()=>{
  if(performance.now()-lastPacket>8000){fail();return}
  send()
 },400);
 socket.onclose=e=>fail(e.code===4001);
 socket.onmessage=e=>{
  if(villageLink!==link)return;
  const next=JSON.parse(e.data);
  if(next.seat!==undefined){seat=next.seat;return}
  lastPacket=performance.now();data=next;
  const fresh=round!==data.round;
  if(fresh){
   round=data.round;
   g=newRound(sound,effect);g.seat=seat;g.online=true;
   currentCall=null;fx=[];waves=[];markTime=splat=0;noticeUntil=0;zoom=touchZoom;
   $('announce').textContent='';
   $('break').title='Village menu (Esc)';$('break').setAttribute('aria-label','Village menu');
   if(state==='joining'||state==='results')mode('play')
  }
  applyVillageFrame(data,fresh);
  if(data.remaining){
   if(state==='play'){
    const board=order(),winner=board[0],tie=winner.points===board[1].points;
    sound('over');
    panel('results','Public village',tie?'Draw!':winner===localDriver(g)?'You win!':driverName(g,winner)+' wins!',villageRoster(),'')
   }
   if(state==='results')setText('above','Next round in '+data.remaining+'s')
  }else if(fresh&&state==='play'){
   sound('start');callMove(g,'start');
   message(g,'You’re '+driverName(g,localDriver(g))+'  ·  '+g.people.filter(human).length+'/7 online',3)
  }
  if(state==='paused'&&lastPacket-lastRoster>500){
   lastRoster=lastPacket;
   setText('above','Public village · '+g.people.filter(human).length+'/7 online');
   $('liveRoster').innerHTML=villageRoster()
  }
  if(state==='map'){
   setText('above','Live · '+g.found+' of 5 stars collected');
   drawMap(g,$('overview'),true)
  }
 }
}
