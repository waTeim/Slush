'use strict';
// The hosted game sends only the driving intent and button edges. All clients
// receive the same world, including the seat currently driving each head.
const nickname=$('nickname'),scoresDialog=$('scores');
let savedName='',edited=false;
nickname.oninput=()=>{edited=true;setText('nameStatus','')};
nickname.onkeydown=e=>{
 e.stopPropagation();
 if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('join').click()}
};
$('join').onclick=()=>{
 nickname.blur();
 setText('nameStatus','');
 preparePlay('village')
};
addEventListener('pagehide',()=>{if(villageLink)mode('title')});

async function readScores(){
 const response=await fetch('/api/leaderboard',{cache:'no-store'});
 if(!response.ok)throw new Error('Leaderboard unavailable');
 return response.json()
}
// Never replace what someone typed while the first request was in flight.
readScores().then(({me})=>{
 if(!edited)nickname.value=savedName=me.name
}).catch(()=>{}); // Guests and local games still work without the board.

scoresDialog.onkeydown=e=>e.stopPropagation();
$('closeScores').onclick=()=>scoresDialog.close();
$('showScores').onclick=async()=>{
 const rows=$('scoreRows'),personal=$('personalBest');
 rows.textContent='Loading…';personal.textContent='';
 scoresDialog.showModal();scoresDialog.scrollTop=0;
 try{
  const {top,me,best}=await readScores();
  if(me.name)personal.textContent=me.name+' · All-time best '+best+(me.rank?' · #'+me.rank+' this week · '+me.score+' pts':'');
  rows.textContent=top.length?'':'No scores yet. Set the first one!';
  for(const {rank,name,score} of top){
   const row=document.createElement('div');
   row.className=name===me.name?'line me':'line';
   for(const [tag,value] of [['strong','#'+rank],['span',name],['b',score+' pts']]){
    const el=document.createElement(tag);el.textContent=value;row.append(el)
   }
   rows.append(row)
  }
 }catch{rows.textContent='Leaderboard unavailable. You can still play as a guest.'}
};

async function roundBest(p){
 const note=$('roundBest');
 if(!note)return;
 note.textContent='You earned '+p.earned+' pts';
 try{
  const {me,best}=await readScores();
  if(me.name!==p.nickname)return;
  if(me.rank)note.textContent+=' · #'+me.rank+' this week';
  note.textContent+=' · All-time best '+best
 }catch{note.textContent+=' · Leaderboard unavailable'}
}

function villageRoster(showYou=true){
 return order().map(p=>{
  const you=showYou&&p===localDriver(g);
  const name=driverName(g,p).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return lineHTML(name+(you?' · You':p.human?' · Live':' · Bot'),p.points+' pts',you?'me':'')
 }).join('')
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

async function joinVillage(){
 audioOn();
 const name=nickname.value.trim();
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
 function nameError(message){
  if(villageLink!==link)return;
  mode('title');
  setText('nameStatus',message);
  nickname.focus()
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
 panel('joining','Public village','Joining…','<p>Take over a bot and its gifts. Only points you earn count toward the weekly board.</p>','');
 if(name&&name!==savedName){
  try{
   const response=await fetch('/api/leaderboard',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name}),signal:AbortSignal.timeout(8000)});
   if(!response.ok)return nameError(response.status===400||response.status===409?await response.text():
    'Can’t save that nickname right now. Leave it blank to play as a guest.');
   if(villageLink!==link)return;
   savedName=nickname.value=name
  }catch{return nameError('Couldn’t save your name. Leave it blank to play as a guest.')}
 }
 try{
  const url=new URL('/api/village',location.href);
  if(name)url.searchParams.set('named','1');
  url.protocol=location.protocol==='https:'?'wss:':'ws:';
  lastPacket=performance.now();
  socket=new WebSocket(url)
 }catch{fail();return}
 heartbeat=setInterval(()=>{
  if(performance.now()-lastPacket>8000){fail();return}
  send()
 },400);
 socket.onclose=e=>{
  if(villageLink!==link)return;
  if(e.code===4002){
   savedName='';
   return nameError('Your nickname needs cookies. Leave it blank to play as a guest.')
  }
  if(e.code===4003)return nameError('Already playing in another tab. Leave your name blank to join as a guest.');
  fail(e.code===4001)
 };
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
    const board=order(),winner=board[0],tie=winner.points===board[1].points,me=localDriver(g);
    const ranked=!fresh&&me.nickname;
    sound('over');
    panel('results','Public village',fresh?'Next round soon':tie?'Draw!':winner===me?'You win!':driverName(g,winner)+' wins!',
     (ranked?'<div id="roundBest"></div>':'')+villageRoster(!fresh),'');
    if(ranked)roundBest(me)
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
