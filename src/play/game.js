'use strict';

let villageLink=null; // Only the hosted page loads the multiplayer client.
let state='title',g=newRound(),last=0,acc=0,muted=false,ac=null,master=null,keys={},dashQueued=false;
let showPerf=false,fps=0,frames=0,counted=0,trackBest=0,drive=false;
const fieldTouches=new Map();
let pinch=null,touchZoom=1;
const game=$('game'),stick=$('stick'),joystick={x:0,z:0,id:null},pointer={x:0,y:0,active:false,touch:matchMedia('(pointer:coarse)').matches};
if(pointer.touch)game.classList.add('touch');
if(!document.fullscreenEnabled)$('expand').hidden=true;
// Voice clips and synthesized effects share one output. Filtered noise adds snow
// texture, and a shared compressor keeps overlapping knocks under control.
let noiseSource=null,lastBoom=-1,beatCount=0,effects=null,voiceGain=null;
let thunderGain=null,thunderClip=null,bellClip=null;
const stormSounds=new Set();
function audioOn(){
 if(!window.AudioContext)return;
 try{
  if(!ac){
   ac=new AudioContext();
   master=ac.createGain();
   const limit=ac.createDynamicsCompressor();
   limit.threshold.value=-12;limit.ratio.value=6;limit.knee.value=6;limit.attack.value=.003;limit.release.value=.14;
   master.connect(limit);limit.connect(ac.destination);
   master.gain.value=muted?0:1;
   effects=ac.createGain();effects.gain.value=.53;effects.connect(master);
   voiceGain=ac.createGain();voiceGain.gain.value=1;voiceGain.connect(master);
   thunderGain=ac.createGain();thunderGain.gain.value=.85;thunderGain.connect(master);
   noiseSource=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);
   const samples=noiseSource.getChannelData(0);
   for(let j=0;j<samples.length;j++)samples[j]=Math.random()*2-1;
  }
  if(ac.state==='suspended'||ac.state==='interrupted')ac.resume().catch(()=>{})
 }catch(e){ac=null}
}
function envelope(node,t,len,vol){
 const a=ac.createGain();a.gain.setValueAtTime(.0001,t);
 a.gain.exponentialRampToValueAtTime(vol,t+.005);
 a.gain.exponentialRampToValueAtTime(.0001,t+len);
 node.connect(a);a.connect(effects)
}
function note(freq,len,vol,type='sine',later=0,to=0){
 const t=ac.currentTime+later,o=ac.createOscillator();
 o.type=type;o.frequency.setValueAtTime(freq,t);
 if(to)o.frequency.exponentialRampToValueAtTime(to,t+len*.83);
 envelope(o,t,len,vol);o.start(t);o.stop(t+len+.02)
}
function hiss(lo,hi,len,gain,delay=0){
 const n=ac.createBufferSource(),f=ac.createBiquadFilter(),t=ac.currentTime+delay;
 n.buffer=noiseSource;f.type='bandpass';f.Q.value=.65;
 f.frequency.setValueAtTime(lo,t);f.frequency.exponentialRampToValueAtTime(hi,t+len*.8);
 n.connect(f);envelope(f,t,len,gain);n.start(t,Math.random()*.19);n.stop(t+len+.01)
}
function thump(vol=1,base=60,len=.27){
 note(210,len*.38,.4*vol,'triangle',0,base*1.5);
 note(base*2.2,len,.7*vol,'sine',.009,base*.72);
 note(base*3.2,len*.71,.21*vol,'triangle',.008,base*1.69);
 hiss(1850,140,.105,.28*vol)
}
// A close crack followed by rolling echoes. Split one noise stream into
// three bands so the boom still carries on speakers with little bass.
function makeThunder(context){
 const rate=24000,clip=context.createBuffer(1,rate*2.4,rate),pcm=clip.getChannelData(0);
 // Seconds, crack, midrange, rumble. The echoes get darker and farther apart.
 const peaks=[
  [0,0,0,0],[.002,.88,.8,.3],[.015,.16,.5,.62],[.021,.64,1,.74],
  [.052,.09,.64,1],[.078,.33,.89,.87],[.14,.05,.46,.78],[.23,0,.19,.48],
  [.29,.06,.51,.93],[.44,0,.14,.44],[.57,0,.28,.7],[.78,0,.08,.26],
  [.95,0,.16,.52],[1.28,0,.03,.16],[1.53,0,.1,.32],[1.85,0,.03,.09],
  [1.98,0,.04,.15],[2.4,0,0,0]
 ];
 let seed=121225,high=0,mid=0,low=0,bass=0,sub=0;
 for(let j=1;j<peaks.length;j++){
  const [start,a,b,c]=peaks[j-1],[end,x,y,z]=peaks[j];
  const first=Math.round(start*rate),last=Math.round(end*rate);
  for(let i=first;i<last;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const u=(i-first)/(last-first),noise=seed/2147483648-1;
   high+=.63*(noise-high);
   mid+=.12*(high-mid);
   low+=.046*(mid-low);
   bass+=.036*(low-bass);
   sub+=.009*(bass-sub);
   const crack=(high-mid)*(a+(x-a)*u);
   const boom=(mid-low)*(b+(y-b)*u)*1.65;
   const roll=(bass-sub)*(c+(z-c)*u)*7;
   pcm[i]=.94*Math.tanh(crack+boom+roll)
  }
 }
 return clip
}
// Loose bells on one strap strike at slightly different times. Each shake
// comes sooner and harder, peaking just after the announcer finishes.
function makeSleighBells(context){
 const rate=24000,clip=context.createBuffer(1,3*rate,rate),pcm=clip.getChannelData(0);
 const bells=[1318,1560,1791,2140,2496,2890];
 const shakes=[.06,.38,.66,.91,1.14,1.34,1.52,1.68,1.82,1.95,2.07,2.18,2.28,2.37];
 // Damped, inharmonic modes give each impact a bright metallic rattle.
 const modes=[[1,1,.075],[1.47,.65,.046],[2.71,.48,.027]];
 function ring(start,hz,volume,decay){
  const angle=TAU*hz/rate,fade=Math.exp(-1/(rate*decay));
  const a=2*fade*cos(angle),b=fade*fade,end=Math.min(pcm.length,start+Math.ceil(7*decay*rate));
  let last=0,sample=sin(angle)*volume;
  for(let j=start;j<end;j++){
   pcm[j]+=sample;
   const next=a*sample-b*last;last=sample;sample=next
  }
 }
 for(const [beat,time] of shakes.entries()){
  const strength=(.015+.062*(time/shakes[shakes.length-1])**2)*(beat%2?.82:1);
  for(const [i,hz] of bells.entries()){
   const start=Math.round(rate*(time+.024*(1+sin(beat*7+i*11))));
   const pitch=hz*(1+.009*sin(beat*5+i));
   for(const [ratio,level,decay] of modes)ring(start,pitch*ratio,strength*level,decay)
  }
 }
 return clip
}
function playStormSound(clip,output,rate=1){
 const source=ac.createBufferSource();
 source.buffer=clip;source.playbackRate.value=rate;
 source.connect(output);
 stormSounds.add(source);
 source.onended=()=>stormSounds.delete(source);
 source.start()
}
function stopStormSounds(){
 for(const source of stormSounds)source.stop();
 stormSounds.clear()
}
function jingle(n,delay=0,vol=.11){
 if(!ac||muted)return;
 for(const [h,v] of [[1,1],[2.01,.4],[3.78,.18]])note(n*h,.36,vol*v,'sine',delay)
}
function sound(kind,i){
 if(!ac||muted||ac.state!=='running')return;
 switch(kind){
  case 'pack':
   thump(.54,80+i*25,.15);hiss(1450,240,.16,.34);
   note([0,294,392,587][i],.155,.19,'triangle');break;
  case 'avalanche':
   thump(1.12,48,.46);hiss(2600,250,.64,.87);
   jingle(587,.045,.17);jingle(880,.142,.16);break;
  case 'gift':
   [523,659,784,1047,1319].forEach((n,i)=>{jingle(n,i*.057,.18);note(n*.5,.36,.22,'triangle',i*.057)});break;
  case 'lamp':jingle(659);jingle(988,.1);jingle(1319,.19);break;
  case 'lift':hiss(310,3100,.5,.43);note(190,.47,.22,'triangle',0,910);break;
  case 'landing':hiss(1800,135,.23,.54);thump(.7,73,.27);break;
  case 'level':jingle(392+i*60);jingle(784+i*75,.08);break;
  case 'star':thump(.8);[523,659,784,1047].forEach((n,i)=>jingle(n,i*.084,.18));break;
  case 'crash':thump(1.3,50,.55);hiss(2850,145,.54,.81);hiss(1240,340,.41,.5,.12);break;
  case 'catch':hiss(1480,310,.16,.41);note(190,.14,.19,'triangle',0,318);break;
  case 'bells':
   thump(.95,54,.56);hiss(200,3600,.67,.52);
   [392,587,784,988].forEach((v,i)=>jingle(v,i*.108,.17));break;
  case 'jingle':
   if(i%2===0)thump(.45,67,.17);
   jingle([1568,1976,1318,1976][i%4],0,.079);jingle(2650,.105,.047);break;
  case 'parcel':thump(.71,46,.47);hiss(1900,110,.27,.48);break;
  case 'ouch':thump(1,70,.38);note(344,.29,.37,'triangle',.01,54);break;
  case 'tag':hiss(4400,360,.16,.53);note(612,.14,.25,'triangle',0,227);break;
  case 'pop':thump(.81,51,.31);jingle(784);jingle(988,.07);jingle(1318,.15);break;
  case 'clear':jingle(1175,0,.09);jingle(1568,.14,.085);break;
  case 'merge':
   thump(.9,55,.2);note(196,.31,.19,'triangle',0,660);note(784,.32,.17,'triangle',0,660);jingle(988,.17);break;
  case 'split':
   thump(.65,80,.17);note(494,.27,.16,'triangle',0,156);note(494,.28,.17,'triangle',0,1175);break;
  case 'leap':thump(.85,50,.32);hiss(210,3450,.7,.6);note(98,.58,.27,'triangle',0,880);break;
  case 'king':
   thump(1,59,.55);
   // The bell envelope already leaves space for the voice. Keep it smooth
   // when the other effects return to full volume after the call.
   playStormSound(bellClip??=makeSleighBells(ac),master);break;
  case 'lightning':
   // Vary the pitch across the six bolts. Let the last one roll out longest.
   playStormSound(thunderClip??=makeThunder(ac),thunderGain,[1,.91,1.08,.95,1.04,.83][i]);break;
  case 'giant':thump(1.1,61,.38);hiss(4100,250,.34,.54);jingle(784,.05);jingle(1175,.13);break;
  case 'dash':hiss(300,5400,.45,.73);note(122,.3,.18,'triangle',0,840);break;
  case 'toss':
   thump(.69,88,.17);hiss(3200,370,.145,.45);note(580,.08,.15,'triangle',0,162);break;
  case 'land':jingle(784);jingle(1047,.11);jingle(1568,.21);break;
  case 'pickup':
   thump(1.24,i==='turbo'?70:46,.59);hiss(240,3200,.46,.74);
   for(const [j,hz] of (i==='turbo'?[98,147,196,294]:[196,147,98,49]).entries()){
    note(hz,.35,.39,'triangle',j*.087,hz*1.02);
    note(hz*2,.27,.13,'sawtooth',j*.087);
   }
   break;
  case 'turbo':
   thump(.69,76,.126);hiss(3250,680,.1,.5);
   note(184+(beatCount++%4)*69,.112,.178,'sawtooth',0,80);break;
  case 'ultra':
   thump(1,52,.36);jingle(784);jingle(1175,.06);jingle(1568,.12);break;
  case 'thunder':
   thump(.78,67,.26);hiss(2700,120,.215,.64);note(238,.24,.25,'triangle',0,64);break;
  case 'boom':
   if(ac.currentTime-lastBoom<.12)return;
   lastBoom=ac.currentTime;thump(1.13,46,.63);hiss(1960,135,.53,.78);note(159,.55,.34,'triangle',.024,63);break;
  case 'bounce':thump(.87,86,.3);note(178,.24,.27,'triangle',.02,718);break;
  case 'fade':note(379,.39,.18,'triangle',0,72);break;
  case 'start':thump(.77);jingle(392);jingle(587,.1);jingle(784,.2);break;
  case 'over':thump(1.04);[523,659,784,1047,1319].forEach((n,i)=>jingle(n,i*.11));break;
 }
}
function mute(){
 muted=!muted;if(muted){stopCall();stopStormSounds()}audioOn();if(master)master.gain.value=muted?0:1;
 $('voiceStatus').hidden=true;
 setText('voiceTest',muted?'Unmute & test':'Test voice');
 $('audioIcon').setAttribute('href',muted?'#quiet':'#sound');
 $('audio').setAttribute('aria-label',muted?'Enable sound':'Mute sound');
 if(!muted)jingle(784);
}
$('audio').onclick=mute;
$('voiceMode').onchange=()=>{
 stopCall();voiceMode=$('voiceMode').value;
 if(voiceMode==='device')japaneseVoice(); // Let the device load its voice list before testing.
 $('voiceStatus').hidden=true
};
function voiceStatus(text){
 setText('voiceStatus',text);$('voiceStatus').hidden=false
}
$('voiceTest').onclick=()=>{
 if(muted)mute();else audioOn();
 stopCall();
 announceMove({kind:'giant',time:g.time,duration:2.2},true)
};
async function full(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.fullscreenEnabled)await game.requestFullscreen()}
 catch(e){$('expand').hidden=true}
}
$('expand').onclick=full;
// Only a Play or Resume tap can start the sensors. Keep the clock stopped
// until permission and the initial neutral reading have both settled.
const motion=new TiltSteering(window),swipe=new SwipeSteering(),steering=$('steering');
const steeringOptions=['Auto','Swipe','Tilt','Stick'];
const swipeHint='Swipe ↑ to cruise · ← → to steer · ↓ to brake';
let steeringChoice='',activeSteering='',pendingPlay=null,steeringNotice='',noticeUntil=0;
function showControls(name){
 activeSteering=name;
 $('recenter').hidden=name!=='Tilt';
 $('swipeCue').hidden=name!=='Swipe';
 stick.hidden=name!=='Stick'
}
function chooseSteering(name){
 steeringChoice=name;noticeUntil=0;
 for(const option of steeringOptions)$('use'+option).ariaPressed=String(name===option);
 showControls(name==='Auto'?'Tilt':name)
}
if(pointer.touch){
 steering.hidden=false;
 $('useAuto').disabled=$('useTilt').disabled=!motion.available;
 chooseSteering(motion.available?'Auto':'Stick');
 for(const name of steeringOptions)$('use'+name).onclick=()=>chooseSteering(name);
 $('recenter').onclick=()=>{if(state==='play'&&motion.status==='on')motion.center()}
}
function enterPlay(free){
 if(free===null){audioOn();mode('play')}
 else if(free==='village')joinVillage();
 else begin(free)
}
function preparePlay(free=null){
 noticeUntil=0;
 const auto=steeringChoice==='Auto';
 if(!auto&&steeringChoice!=='Tilt'){enterPlay(free);return}
 showControls('Tilt');
 // Unlock the mixer while the Play or Resume gesture is still active.
 audioOn();
 pendingPlay=free;
 panel('setup',auto?'Auto steering':'Tilt steering','Hold steady',
  '<p>Hold your phone at a comfortable angle.</p>'+
  (auto?'<p>Upright or reclining? <strong>Swipe</strong> up to cruise. With the screen facing up, <strong>Tilt</strong> to steer.</p>':
  '<p><strong>Tilt forward</strong> to go, left or right to steer, and back to brake or reverse.</p>')+
  '<p id="motionStatus" role="status"></p>','Use stick');
 motion.start();
 setText('motionStatus',motion.status==='permission'?'Allow motion access to use tilt.':'Finding neutral…')
}
function useFallback(reason){
 motion.stop();chooseSteering('Stick');
 if(state==='setup')enterPlay(pendingPlay);
 if(reason){
  steeringNotice=reason+' · Use the stick';
  noticeUntil=g.time+4;
  $('announce').textContent=steeringNotice
 }
}
function updateTilt(dt){
 motion.update(dt);
 if(motion.status==='denied'||motion.status==='unavailable'){
  useFallback(motion.status==='denied'?'Motion access denied':'No tilt readings');
  return
 }
 // Judge the neutral grip only. A deep brake or a hard turn cannot switch modes.
 if(motion.status==='on'&&steeringChoice==='Auto'&&motion.neutral.upright){
  motion.stop();showControls('Swipe');
  if(state==='setup')enterPlay(pendingPlay);
  else resetKeys();
  steeringNotice=swipeHint;
  noticeUntil=g.time+5;
  $('announce').textContent=steeringNotice;
  return
 }
 if(state==='setup'){
  if(motion.status==='on')enterPlay(pendingPlay);
  else if(motion.status==='centering')setText('motionStatus','Finding neutral…');
  return
 }
 setText('tiltLabel',motion.status==='on'?'Recenter':'Hold still');
 $('tiltDot').style.transform='translate('+Math.round(motion.turn*18)+'px,'+Math.round(-motion.drive*18)+'px)'
}
function resetKeys(){
 drive=false;swipe.reset();
 keys={};joystick.x=joystick.z=0;joystick.id=null;stick.firstElementChild.style.transform='';
 pointer.active=false;dashQueued=false;fieldTouches.clear();pinch=null;
}
function mode(v){
 if(v==='title')villageLink?.leave();
 stopCall();stopStormSounds();
 if(pointer.touch){
  if(v!=='play'&&v!=='joining'&&v!=='results')motion.stop();
  if(v==='title')$('start').parentElement.before(steering);
  if(v==='paused'||v==='help')$('dialogTitle').after(steering);
  steering.hidden=v!=='help'&&v!=='paused'&&v!=='title'
 }
 state=v;game.dataset.mode=v;resetKeys();last=0;acc=0;
 if(villageLink&&v!=='play')villageLink.idle();
 $('veil').hidden=v==='play'||v==='title';
 if(v==='title')$('start').focus({preventScroll:true});
 if(v==='play')document.activeElement.blur();
 if(!($('veil').hidden))$($('continue').hidden?'home':'continue').focus({preventScroll:true});
}
function lineHTML(a,b,c=''){return '<div class="line '+c+'"><span>'+a+'</span><b>'+b+'</b></div>'}

function guide(){
 const rows=pointer.touch?[['Steer','Swipe, tilt or stick'],['Brake → reverse','Pull back and hold'],['Zoom','Pinch or spread'],['Ultra on / off','Tap Ultra'],['Dash','Lightning button'],['Map','Tap the map']]:
 [['Steer','Mouse left / right or A / D'],['Go','Point ahead or W / ↑'],['Brake → reverse','Hold below or S / ↓'],['Ultra on / off','Space or click Ultra'],['Dash','Right-click or Shift'],['Zoom','Scroll or + / −'],['Map / Pause','Tab / Esc']];
 const mobile=pointer.touch?
  (motion.available?'<p><strong>Auto</strong> checks your grip on Play or Resume. Upright or screen facing down? It picks Swipe. Otherwise it picks Tilt.</p>':'')+
  '<p><strong>Camera</strong> · Pinch two fingers together on the snow to pull back. Spread them apart to move closer.</p>'+
  '<p><strong>Swipe</strong> up anywhere on the snow to cruise. Flick sideways to turn or keep holding for a longer turn. Swipe down to brake, hold down to reverse or tap to coast.</p>'+
  (motion.available?'<p><strong>Tilt</strong> forward to go and sideways to turn. Tilt back to brake or reverse. Tap <strong>Recenter</strong> to reset your grip.</p>':'')+
  '<p><strong>Stick</strong> works at any angle. Drag to steer or pull back to brake.</p>':'';
 return mobile+'<p><strong>Auto-aim</strong> shoots obstacles in your path first, then rivals. Giant heads aim together. More heads mean a wider spread. Two hits let you smash through safely if you’re big enough. Three hits clear your path at any size.</p>'+
 '<p><strong>Bump into rivals to fuse!</strong> Stack up to seven heads, even giant on giant. Everyone steers. Equal opposite turns cancel. Pull in gifts and lamps, smash any building and split after '+CRASHES_TO_SPLIT+' crashes. New heads keep the crash count. Share pickups, keep your score.</p>'+
 '<p><strong>Hold your own arrow steady</strong> for one second to fire a free Wrecking Ball. Yours is the first arrow. The others can steer the opposite way. Dash becomes Giant Leap. Each rival launched earns every head +3.</p>'+
 '<p><strong>Blue gifts</strong> make you skate and throw faster for six seconds. If your rack is full, blue gifts trade one lamp for '+SHIELDS_PER_LAMP+' dash shields. Other gifts trade it for '+ULTRAS_PER_LAMP+' Blizzard shots.</p>'+
 '<p><strong>Turn on Ultra</strong> to spend one shield per dash and one Blizzard per throw. Shields make you invulnerable for the dash. Blizzards tag nearby rivals (+5 each) and start up to three showers. Switch off to save both.</p>'+
 '<p><strong>King of Christmas</strong> · Any giant with three or more heads for '+KING_CHARGE_TIME+' seconds summons a free storm. Even bots can do it! A split resets the countdown. Catch the falling presents (+5). Lightning launches rivals (+3) for eight seconds.</p>'+
 rows.map(a=>lineHTML(...a)).join('')+
 '<p>Collect stars (+15), lamps (+2) and street gifts (+5). Hits (+1) grow rivals. Three hits on scenery trigger a shower (+3), with +3 per fragment hit. Mint arrows launch you.</p>'
}
function panel(type,over,title,html,label){
 $('voiceControls').hidden=type!=='help'&&type!=='paused';
 $('voiceStatus').hidden=true;
 $('above').textContent=over;$('dialogTitle').textContent=title;$('description').innerHTML=html;
 $('continue').firstElementChild.textContent=label;
 $('home').firstElementChild.textContent=villageLink?'Leave village':type==='help'?'Back':'Title screen';
 $('continue').hidden=type==='results'||type==='joining';
 document.querySelector('.dialog').classList.toggle('mapPanel',type==='map');
 mode(type);$('veil').scrollTop=0;$('dialogBody').scrollTop=0;document.querySelector('.dialog').scrollTop=0;
}

function begin(free){
 currentCall=null;noticeUntil=0;
 $('announce').textContent='';
 audioOn();g=newRound(sound,effect,free);fx=[];waves=[];markTime=splat=0;sound('start');
 zoom=touchZoom;mode('play');
 g.call={kind:'start',time:0,duration:1};
 announceMove(g.call);camera(g);drawScene(g,pointer);hud()
}
$('start').onclick=()=>preparePlay(false);
$('roam').onclick=()=>preparePlay(true);
$('help').onclick=()=>panel('help','Village run','How to play',guide(),'Play 2:30');
$('home').onclick=()=>mode('title');
function pause(){
 if(state==='joining'||state==='disconnected'||state==='results'){mode('title');return}
 if(state==='play'&&villageLink){villageLink.menu();return}
 if(state==='play')panel('paused',g.free?'Free roam':'Village run','Paused',guide(),'Resume');
 else if(state==='paused'||state==='map')preparePlay();
 else if(state==='setup'){
  if(pendingPlay===null&&villageLink)villageLink.menu();
  else if(pendingPlay===null)panel('paused',g.free?'Free roam':'Village run','Paused',guide(),'Resume');
  else mode('title')
 }
}
function showMap(){
 if(state==='map'){preparePlay();return}
 if(state!=='play')return;
 panel('map',(villageLink?'Live · ':'')+g.found+' of 5 stars collected','Starfall Village',
  '<canvas id="overview" width="1080" height="900"></canvas><p>White marks you. Follow the ring to your next lamp or gift. Yellow dots are lamps, blue boxes boost speed and other boxes are regular gifts. Mint arrows are jumps.</p>','Resume');
 drawMap(g,$('overview'),true);
}
$('openMap').onclick=showMap;
$('break').onclick=pause;
$('continue').onclick=()=>{
 if(state==='disconnected'){preparePlay('village');return}
 if(state==='setup'){useFallback();return}
 preparePlay(state==='paused'||state==='map'?null:false)
};
function order(){return [...g.people].sort((a,b)=>b.points-a.points)}
function finish(){
 sound('over');const board=order(),me=g.people[0];
 const title=me.points<board[0].points?teams[board[0].i][0]+' wins!':board[1].points===me.points?'Draw!':'You win!';
 trackBest=Math.max(trackBest,me.points);
 const king=g.kings?'<p><strong>King of Christmas</strong> · Storms you cast '+me.kingCasts+' of '+g.kings+' · Royal gifts +'+me.kingGifts*5+' · Lightning +'+me.kingHits*3+'</p>':'';
 const scores=board.map(p=>lineHTML(teams[p.i][0],p.points+' pts',p.i?'':'me')).join('');
 panel('end','Time up',title,scores+king+'<p><strong>'+g.found+'/5 stars</strong> · '+g.gifts+' street gifts · '+me.lampsTaken+' lamps · '+me.ultrasFired+' Blizzards fired · '+me.shieldsUsed+' shielded dashes · '+me.ultras+' shots and '+me.shields+' shields saved · '+me.jumps+' jumps · '+me.merges+' merges · '+me.maxHeads+' peak heads · '+me.breaks+' objects smashed · '+g.snowfalls+' snow showers · '+g.tags+' snowball hits · '+g.spray+' fragment hits</p><p><strong>Giant Leap +'+(me.leapHits*3)+'</strong> · <strong>Wrecking Ball +'+(me.ballHits*3)+'</strong> from rival launches</p><p>Peak level '+g.peak+' · Session best '+trackBest+' pts</p>','Play again')
}
const moveKeys=['KeyW','KeyA','KeyS','KeyD','ArrowRight','ArrowLeft','ArrowUp','ArrowDown'];
function control(){
 const p=localBody(g);
 let turn=Number(!!(keys.KeyD||keys.ArrowRight))-Number(!!(keys.KeyA||keys.ArrowLeft))+joystick.x;
 let brake=!!(keys.KeyS||keys.ArrowDown||joystick.z<-.55);
 let go=!!(keys.KeyW||keys.ArrowUp||joystick.z>.1||abs(turn)>.06);
 // Allow the second finger to land before a touch overrides Tilt or Stick.
 const aiming=drive&&pointer.active&&(!fieldTouches.size||g.time>=pointer.aimAt);
 const mobile=activeSteering&&!aiming&&!moveKeys.some(code=>keys[code]);
 if(mobile&&activeSteering==='Swipe'){
  ({turn,brake,go}=swipe.read(p,g.time))
 }else if(mobile&&activeSteering==='Tilt'){
  turn=motion.turn;
  brake=motion.drive<0;
  go=motion.drive>0||turn!==0
 }else if(!brake&&!go&&aiming){
  const dir=pointerDirection(p,pointer);
  turn=dir.turn;brake=dir.brake;go=!dir.coasting
 }
 if(!go||brake)return {x:0,z:0,turn:brake?clamp(turn,-1,1):0,brake};
 return {x:sin(p.heading),z:cos(p.heading),turn:clamp(turn,-1,1),brake:false}
}
function changeZoom(step,base=zoom){zoom=clamp(base*step,.69,1.4)}
addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 const c=e.code;
 if(!e.repeat){
  if(c==='Escape'){if(state==='help')mode('title');else pause();return}
  if(c==='KeyM'){mute();return}
  if(c==='KeyF'){full();return}
  if(c==='KeyP'&&state==='play'){showPerf=!showPerf;return}
  if(c==='Tab'&&(state==='play'||state==='map')){e.preventDefault();showMap();return}
  if(c==='Enter'&&state==='title'&&document.activeElement===document.body){e.preventDefault();preparePlay(false);return}
 }
 if(state!=='play')return;
 if(['Space','ArrowRight','ArrowLeft','ArrowUp','ArrowDown','ShiftLeft','ShiftRight'].includes(c))e.preventDefault();
 if(c==='Space'&&!e.repeat)useReserve();
 if(c==='Equal'||c==='NumpadAdd')changeZoom(1.09);
 if(c==='Minus'||c==='NumpadSubtract')changeZoom(.92);
 if(moveKeys.includes(c)){drive=false;swipe.reset()}
 if(!e.repeat&&c.startsWith('Shift'))dashQueued=true;
 keys[c]=true;
});
addEventListener('keyup',e=>{keys[e.code]=false});
addEventListener('resize',()=>{
 resize();
 if(fieldTouches.size){fieldTouches.clear();pinch=null;pointer.active=drive=false}
 if(activeSteering==='Swipe')swipe.reset();
 // Resizing clears both canvases. Frozen screens need one repaint without a simulation tick.
 if(state==='paused'||state==='map'||state==='end'){
  drawScene(g,pointer);flakes(clock)
 }else if(state==='help')flakes(clock,true)
});
addEventListener('blur',()=>{if(state==='play')pause()});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&(state==='play'||state==='setup'))pause()
});
arena.oncontextmenu=e=>e.preventDefault();
arena.addEventListener('wheel',e=>{
 if(state==='play'){e.preventDefault();changeZoom(Math.exp(-clamp(e.deltaY,-100,100)*.0013))}
},{passive:false});
function point(e){
 pointer.x=e.clientX;pointer.y=e.clientY;pointer.active=true;
 drive=e.pointerType==='touch'||!moveKeys.some(code=>keys[code])
}
// Only contacts that start on the playfield participate. A thumb on Dash,
// the stick or another HUD button never counts as a zoom finger.
function fingerSpan(){
 const [a,b]=fieldTouches.values();
 return Math.max(12,hypot(a.x-b.x,a.y-b.y))
}
arena.onpointerdown=e=>{
 if(state!=='play')return;
 if(e.pointerType==='touch'){
  if(fieldTouches.size>=2)return;
  arena.setPointerCapture(e.pointerId);
  fieldTouches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(fieldTouches.size===2){
   pinch={span:fingerSpan(),zoom,second:e.pointerId,changed:false};
   pointer.active=drive=false;
   return
  }
  if(activeSteering==='Swipe'){
   pointer.active=drive=false;swipe.start(e.clientX,e.clientY);return
  }
  pointer.aimAt=g.time+.08
 }
 if(e.button===0)point(e);
 if(e.button===2){e.preventDefault();dashQueued=true}
};
arena.onpointermove=e=>{
 if(state!=='play')return;
 if(e.pointerType==='touch'){
  const finger=fieldTouches.get(e.pointerId);
  if(!finger)return;
  finger.x=e.clientX;finger.y=e.clientY;
  if(pinch){
   if(fieldTouches.size!==2)return;
   const span=fingerSpan();
   if(!pinch.changed){
    if(abs(span-pinch.span)<4)return;
    pinch.changed=true;swipe.endForZoom()
   }
   changeZoom(span/pinch.span,pinch.zoom);
   touchZoom=zoom;
   return
  }
  if(activeSteering==='Swipe')swipe.move(e.clientX,e.clientY,g.time);
  else point(e);
  return
 }
 if(e.movementX||e.movementY)point(e)
};
arena.onpointerleave=e=>{if(e.pointerType!=='touch')pointer.active=drive=false};
arena.onpointerup=arena.onpointercancel=arena.onlostpointercapture=e=>{
 if(e.pointerType!=='touch'||!fieldTouches.delete(e.pointerId))return;
 if(pinch){
  // A stray second tap during a held turn leaves the original drag alone.
  if(!pinch.changed&&e.pointerId===pinch.second&&swipe.held&&swipe.moved){
   pinch=null;return
  }
  // Consume both lifts. The trailing finger must not turn, brake or tap.
  if(!pinch.changed)swipe.endForZoom();
  if(!fieldTouches.size)pinch=null;
  return
 }
 if(activeSteering==='Swipe'){
  if(e.type==='pointerup')swipe.release(e.clientX,e.clientY,g.time);
  else swipe.reset()
 }
 pointer.active=drive=false
};
$('dash').onpointerdown=e=>{e.preventDefault();dashQueued=true};
function useReserve(){
 if(state!=='play')return;
 if(villageLink)villageLink.action('ultra');else toggleReserve(g)
}
$('reserve').onclick=useReserve;
stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);joystick.id=e.pointerId;stick.onpointermove(e)};
stick.onpointermove=e=>{
 if(e.pointerId!==joystick.id)return;const b=stick.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2,n=Math.max(34,hypot(x,y));
 joystick.x=x/n;joystick.z=-y/n;stick.firstElementChild.style.transform='translate('+joystick.x*34+'px,'+-joystick.z*34+'px)'
};
stick.onpointerup=stick.onpointercancel=e=>{if(e.pointerId===joystick.id){joystick.x=joystick.z=0;joystick.id=null;stick.firstElementChild.style.transform=''}};

function setText(id,value){const el=$(id);if(el.textContent!==String(value))el.textContent=value}
function crownHud(body){
 const crown=$('crown'),storm=g.storm;
 crown.hidden=!storm&&body.kingAt==null;
 crown.classList.toggle('reigning',!!storm);
 if(crown.hidden)return;
 const left=Math.max(0,(storm?storm.start+KING_TIME:body.kingAt)-g.time);
 const seconds=(Math.ceil(left*10-1e-8)/10).toFixed(1)+' s';
 crown.classList.toggle('imminent',!storm&&left<=3);
 setText('kingStatus',storm?seconds+' · '+storm.strikes+'/'+KING_STRIKES+' strikes':'Storm in '+seconds);
 $('kingTime').style.transform='scaleX('+clamp(storm?left/KING_TIME:1-left/KING_CHARGE_TIME)+')';
 if(storm&&g.announcedStorm!==storm.start){
  g.announcedStorm=storm.start;
  $('announce').textContent='King of Christmas! Eight seconds of snow, gifts and lightning.'
 }
}
function callHud(){
 const call=g.call,age=call&&g.time-call.time;
 const banner=$('moveCall');
 banner.hidden=!call||age>=call.duration;
 if(banner.hidden)return false;
 const [jp,,en,,second]=calls[call.kind];
 // Match the two beats in the recorded shouts, even on narrow phones.
 const caption=second&&age>=second.at?second:null;
 setText('callJP',caption?.jp??jp);setText('callEN',caption?.en??en);
 banner.style.setProperty('--accent',powers[call.kind]?.color||'#ffdc41');
 return true
}
function hud(){
 const rem=Math.max(0,Math.ceil(DURATION-g.time)),p=localDriver(g),body=localBody(g),ranking=order();
 if(activeSteering==='Swipe'){
  const moving=swipe.throttle==='cruise',braking=swipe.throttle==='brake';
  setText('swipeAction',moving?'Cruising':braking?(p.reversing?'Reverse':'Braking'):'↑ Swipe');
  setText('swipeTip',moving?'Tap to coast':braking?'↑ to cruise':'to cruise')
 }
 setText('timer',g.free?'Free roam':Math.floor(rem/60)+':'+String(rem%60).padStart(2,'0'));
 $('timer').classList.toggle('urgent',!g.free&&rem<11);
 $('timer').classList.toggle('free',g.free);
 setText('points',p.points);setText('status',['1ST','2ND','3RD','4TH','5TH','6TH','7TH'][ranking.filter(q=>q.points>p.points).length]);
 const rival=ranking.find(q=>q!==p);
 setText('leader',rival.points===0?'':driverName(g,rival).toUpperCase()+'  '+rival.points+' PTS');
 $('leader').hidden=!!body.crew;
 $('crew').hidden=!body.crew;
 if(body.crew){
  const crew=p.host?[p,...body.crew.filter(q=>q!==p)]:body.crew,n=crew.length;
  setText('crewName',n===2?'YOU + '+driverName(g,crew[1]).toUpperCase():n+' HEADS');
  setText('splitCount',body.crashesLeft===1?'1 CRASH LEFT':body.crashesLeft+' CRASHES LEFT');
  const votes=$('votes');
  if(votes.childElementCount!==n){
   votes.replaceChildren(...body.crew.map(()=>document.createElement('b')))
  }
  crew.forEach((driver,i)=>{
   const tile=votes.children[i],arrow=driver.direction||'·';
   if(tile.textContent!==arrow)tile.textContent=arrow;
   tile.style.setProperty('--head',teams[driver.i][3]);
   tile.setAttribute('aria-label',driverName(g,driver)+' '+arrow)
  });
  $('crew').classList.toggle('charging',p.ballCharge>0);
  $('ballFill').style.transform='scaleX('+p.ballCharge+')';
  setText('ballLabel',p.ballCharge===1?'BALL READY!':p.ballCharge?'WRECKING BALL '+Math.floor(p.ballCharge*100)+'%':'HOLD A DIRECTION')
 }
 const showCall=callHud();
 for(const kind of ['leap','giant','king']){
  const award=g.specials[kind],id=kind+'Score';
  $(id).hidden=!award||g.time-award.time>1.6;
  if(!$(id).hidden)setText(id,(kind==='king'?'LIGHTNING':kind==='leap'?'LEAP':'WRECKING BALL')+'  +'+award.hits*3)
 }
 setText('place',g.online?driverName(g,p)+' · '+g.people.filter(human).length+'/7 online':district(p).name);
 const mass=clamp(p.mass/4)*100;
 setText('level','LEVEL '+level(p));setText('pct',level(p)===5?'MAX':Math.floor(mass)+'%');
 $('fill').style.width=mass+'%';$('fill').style.background=level(p)===5?'#ffdb31':'';
 const height=clearance(p);
 const altitude=elevation(p.x,p.z);
 const surface=p.reversing?(p.ice?'REV · ICE':'REVERSE'):p.ice?'ICE':p.boost||overdrive(body)?'BOOST':altitude>.75?'↑ '+Math.round(altitude)+' m':'SNOW';
 setText('surface',(height>.42?'AIR '+height.toFixed(1)+' m':surface)+'  ·  '+p.speed.toFixed(1)+' m/s');
 $('surface').classList.toggle('slip',p.ice||height>.42||p.reversing);
 const capacity=lampCapacity(p),full=p.lamps===capacity;
 setText('lampCount',p.lamps+'/'+capacity);
 setText('ultraCount','×'+p.ultras);
 setText('shieldCount','×'+p.shields);
 setText('ultraKey','ULTRA · '+(p.armed?'ON':'OFF'));
 $('ammo').classList.toggle('stocked',p.ultras>0);
 $('shields').classList.toggle('stocked',p.shields>0);
 const shieldReady=p.armed&&p.shields>0;
 $('dash').classList.toggle('protected',shieldReady||p.shielded);
 $('meterDash').classList.toggle('leap',!!body.crew);
 const action=body.crew?'Leap':'Dash';
 if($('dash').ariaLabel!==action){
  $('dash').ariaLabel=action;$('dash').title=action+' (Shift)'
 }
 setText('dashKey',body.crew?'LEAP':shieldReady||p.shielded?'SHIELD':'DASH');
 const reserve=$('reserve');
 reserve.classList.toggle('loaded',hasReserve(p));
 reserve.classList.toggle('tripleDigits',p.ultras>=100||p.shields>=100);
 reserve.classList.toggle('full',full);
 if(reserve.ariaPressed!==String(p.armed))reserve.ariaPressed=String(p.armed);
 setText('found','★ '+g.found+' / 5');drawMap(g,$('mini'),false);
 $('power').hidden=!p.power;
 if(p.power){
  const effect=powers[p.power];
  $('power').style.setProperty('--energy',effect.color);
  setText('powerName',effect.title);setText('powerTip',effect.tip);
  setText('powerTime',p.active.toFixed(1)+'s');
  $('duration').style.transform='scaleX('+(p.active/POWER_TIME)+')'
 }
 $('dash').firstElementChild.style.display=p.dash?'none':'';setText('ready',p.dash?p.dash.toFixed(1):'');
 const run=!!(g.run&&g.run.drops.some(d=>!d.done));
 $('siren').classList.toggle('compact',!!(g.run&&g.run.t>1.25));
 $('siren').hidden=!run;
 if(run!==!!g.warn){g.warn=run;$('announce').textContent=run?'Sleigh run! Dodge coal and collect presents.':''}
 crownHud(body);
 let hint='';
 if(!run&&g.time<4.2)hint=activeSteering==='Swipe'?swipeHint:activeSteering==='Tilt'?'Tilt forward to go · Back to brake':pointer.touch?'Steer with the stick · Auto-fire is on':'Point ahead or hold W · Auto-fire is on';
 else if(!run&&g.time<13&&!p.armed)hint=hasReserve(p)?(pointer.touch?'Tap Ultra to use your reserve':'Space switches Ultra on'):(full?'Blue gifts give shields · Others give shots':'Fill your lamps, then grab a gift');
 else if(!run&&g.time<17&&g.pickups.some(a=>!a.royal&&distance(a,p)<22))hint='Grab the sleigh gift for a boost';
 else if(!run&&g.time<20)hint='Mint arrows launch you into the air';
 else if(!run&&g.time<26)hint=pointer.touch?'Tap the map to find lamps and gifts':'Tab shows stars, lamps and gifts';
 const notice=g.time<noticeUntil;
 setText('news',!showCall?(notice?steeringNotice:g.time<g.until?g.toast:''):'');
 setText('hint',notice||showCall||body.crew||g.time<g.until?'':hint);setText('fps',showPerf?Math.round(fps)+' FPS':'')
}
function animate(now){
 const dt=last?Math.min(.10,(now-last)/1000):0;last=now;
 if(state==='setup'){
  updateTilt(dt);requestAnimationFrame(animate);return
 }
 if(state==='play'&&activeSteering==='Tilt')updateTilt(dt);
 if(state==='title'||state==='play'){clock+=dt;flakes(clock,state==='title')}
 if(state==='play'){
  frames++;counted+=dt;if(counted>.5){fps=frames/counted;frames=0;counted=0}
  if(villageLink)villageLink.frame(dt);
  camera(g);
  if(!villageLink){
   if(dashQueued){const input=control();dash(g,input.x,input.z);dashQueued=false}
   acc+=dt;
   while(acc>=1/90&&(g.free||g.time<DURATION)){
    step(g,1/90,control());acc-=1/90
   }
  }
  announceMove(g.call);advanceFx(dt,g);drawScene(g,pointer);hud();
  if(!villageLink&&!g.free&&g.time>=DURATION)finish()
 }
 requestAnimationFrame(animate)
}
terrain();
requestAnimationFrame(animate);
