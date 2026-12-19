'use strict';

let state='title',g=newRound(),last=0,acc=0,muted=false,ac=null,master=null,keys={},dashQueued=false;
let showPerf=false,fps=0,frames=0,counted=0,trackBest=0,drive=false,heldId=null;
const game=$('game'),stick=$('stick'),joystick={x:0,z:0,id:null},pointer={x:0,y:0,active:false,touch:matchMedia('(pointer:coarse)').matches};
if(pointer.touch)game.classList.add('touch');
if(!document.fullscreenEnabled)$('expand').hidden=true;
// Voice clips and synthesized effects share one output. Filtered noise adds snow
// texture, and a shared compressor keeps overlapping knocks under control.
let noiseSource=null,lastBoom=-1,beatCount=0,effects=null,voiceGain=null;
let thunderGain=null,thunderClip=null;
const activeThunder=new Set();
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
function playThunder(strike){
 const source=ac.createBufferSource();
 if(!thunderClip)thunderClip=makeThunder(ac);
 source.buffer=thunderClip;
 // Vary the pitch across the six bolts. Let the last one roll out longest.
 source.playbackRate.value=[1,.91,1.08,.95,1.04,.83][strike]??1;
 source.connect(thunderGain);
 activeThunder.add(source);
 source.onended=()=>activeThunder.delete(source);
 source.start()
}
function stopThunder(){
 for(const source of activeThunder)source.stop();
 activeThunder.clear()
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
  case 'crown':jingle(1047);jingle(1568,.08);jingle(2093,.16);break;
  case 'king':
   thump(1,59,.55);
   [523,659,784,1047,1319,1568].forEach((n,i)=>jingle(n,i*.09,.18));break;
  case 'lightning':playThunder(i);break;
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
 muted=!muted;if(muted){stopCall();stopThunder()}audioOn();if(master)master.gain.value=muted?0:1;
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
function resetKeys(){
 drive=false;
 keys={};joystick.x=joystick.z=0;joystick.id=null;stick.firstElementChild.style.transform='';
 pointer.active=false;dashQueued=false;heldId=null;
}
function mode(v){
 stopCall();stopThunder();
 state=v;game.dataset.mode=v;resetKeys();last=0;acc=0;
 $('veil').hidden=v==='play'||v==='title';
 if(v==='title')$('start').focus({preventScroll:true});
 if(v==='play')document.activeElement.blur();
 if(!($('veil').hidden))$('continue').focus({preventScroll:true});
}
function lineHTML(a,b,c=''){return '<div class="line '+c+'"><span>'+a+'</span><b>'+b+'</b></div>'}

function guide(){
 const rows=pointer.touch?[['Steer','Left stick'],['Brake → reverse','Hold stick back'],['Ultra on / off','Tap Ultra'],['Dash','Lightning button'],['Map','Tap the map']]:
 [['Steer','Mouse left / right or A / D'],['Go','Point ahead or W / ↑'],['Brake → reverse','Hold below or S / ↓'],['Ultra on / off','Space or click Ultra'],['Dash','Right-click or Shift'],['Zoom','Scroll or + / −'],['Map / Pause','Tab / Esc']];
 return '<p><strong>Everyone aims and fires automatically.</strong> Steer for stars (+15), lamps (+2) and street gifts (+5).</p>'+
 '<p><strong>Bump into rivals to fuse!</strong> Stack up to seven heads, even giant on giant. Everyone steers. Equal opposite turns cancel. Pull in gifts and lamps, smash any building and split after '+CRASHES_TO_SPLIT+' crashes. New heads keep the crash count. Share pickups, keep your score.</p>'+
 '<p><strong>Hold your own arrow steady</strong> for one second to fire a free Wrecking Ball. Yours is the first arrow. The others can steer the opposite way. Dash becomes Giant Leap. Each rival launched earns every head +3.</p>'+
 '<p><strong>Blue gifts</strong> make you skate and throw faster for six seconds. If your rack is full, blue gifts trade one lamp for '+SHIELDS_PER_LAMP+' dash shields. Other gifts trade it for '+ULTRAS_PER_LAMP+' Blizzard shots.</p>'+
 '<p><strong>Turn on Ultra</strong> to spend one shield per dash and one Blizzard per throw. Shields make you invulnerable for the dash. Blizzards tag nearby rivals (+5 each) and start up to three showers. Switch off to save both.</p>'+
 '<p><strong>King of Christmas</strong> · Fuse at least three heads, fill your lamps and save a Blizzard shot and a dash shield. Press K or tap the gold crown to spend all your lamps, shots and shields. Catch the falling presents (+5). Lightning launches rivals (+3) for eight seconds.</p>'+
 rows.map(a=>lineHTML(...a)).join('')+
 '<p>Hits (+1) grow rivals. Three hits on scenery trigger a shower (+3), with +3 per fragment hit. Mint arrows launch you.</p>'
}
function panel(type,over,title,html,label){
 $('voiceControls').hidden=type!=='help'&&type!=='paused';
 $('voiceStatus').hidden=true;
 $('above').textContent=over;$('dialogTitle').textContent=title;$('description').innerHTML=html;
 $('continue').firstElementChild.textContent=label;
 $('home').firstElementChild.textContent=type==='help'?'Back':'Title screen';
 document.querySelector('.dialog').classList.toggle('mapPanel',type==='map');
 mode(type);$('veil').scrollTop=0;document.querySelector('.dialog').scrollTop=0;
}

function begin(free){
 currentCall=null;
 $('announce').textContent='';
 audioOn();g=newRound(sound,effect,free);fx=[];waves=[];markTime=splat=0;sound('start');
 zoom=1;mode('play');
 // Speak in the Play button's own gesture, before the first animation frame.
 g.call={kind:'start',time:0,duration:1};
 announceMove(g.call);camera(g);drawScene(g,pointer);hud()
}
$('start').onclick=()=>begin(false);
$('roam').onclick=()=>begin(true);
$('help').onclick=()=>panel('help','Village run','How to play',guide(),'Play 2:30');
$('home').onclick=()=>mode('title');
function pause(){
 if(state==='play')panel('paused',g.free?'Free roam':'Village run','Paused',guide(),'Resume');
 else if(state==='paused'||state==='map')mode('play')
}
function showMap(){
 if(state==='map'){mode('play');return}
 if(state!=='play')return;
 panel('map',g.found+' of 5 stars collected','Starfall Village',
  '<canvas id="overview" width="1080" height="900"></canvas><p>White marks you. Follow the ring to your next lamp or gift. Yellow dots are lamps, blue boxes boost speed and other boxes are regular gifts. Mint arrows are jumps.</p>','Resume');
 drawMap(g,$('overview'),true);
}
$('openMap').onclick=showMap;
$('break').onclick=pause;
$('continue').onclick=()=>{if(state==='paused'||state==='map'){audioOn();mode('play')}else begin(false)};
function order(){return [...g.people].sort((a,b)=>b.points-a.points)}
function finish(){
 sound('over');const board=order(),me=g.people[0];
 const title=me.points<board[0].points?teams[board[0].i][0]+' wins!':board[1].points===me.points?'Draw!':'You win!';
 trackBest=Math.max(trackBest,me.points);
 const king=g.kings?'<p><strong>King of Christmas ×'+g.kings+'</strong> · Royal gifts +'+me.kingGifts*5+' · Lightning +'+me.kingHits*3+'</p>':'';
 const scores=board.map(p=>lineHTML(teams[p.i][0],p.points+' pts',p.i?'':'me')).join('');
 panel('end','Time up',title,scores+king+'<p><strong>'+g.found+'/5 stars</strong> · '+g.gifts+' street gifts · '+me.lampsTaken+' lamps · '+me.ultrasFired+' Blizzards fired · '+me.shieldsUsed+' shielded dashes · '+me.ultras+' shots and '+me.shields+' shields saved · '+me.jumps+' jumps · '+me.merges+' merges · '+me.maxHeads+' peak heads · '+me.breaks+' objects smashed · '+g.snowfalls+' snow showers · '+g.tags+' snowball hits · '+g.spray+' fragment hits</p><p><strong>Giant Leap +'+(me.leapHits*3)+'</strong> · <strong>Wrecking Ball +'+(me.ballHits*3)+'</strong> from rival launches</p><p>Peak level '+g.peak+' · Session best '+trackBest+' pts</p>','Play again')
}
const moveKeys=['KeyW','KeyA','KeyS','KeyD','ArrowRight','ArrowLeft','ArrowUp','ArrowDown'];
function control(){
 const p=g.people[0];
 let turn=Number(!!(keys.KeyD||keys.ArrowRight))-Number(!!(keys.KeyA||keys.ArrowLeft))+joystick.x;
 let brake=!!(keys.KeyS||keys.ArrowDown||joystick.z<-.55);
 let go=!!(keys.KeyW||keys.ArrowUp||joystick.z>.1||abs(turn)>.06);
 if(!brake&&!go&&drive&&pointer.active){
  const dir=pointerDirection(p,pointer);
  turn=dir.turn;brake=dir.brake;go=!dir.coasting
 }
 if(!go||brake)return {x:0,z:0,turn:brake?clamp(turn,-1,1):0,brake};
 return {x:sin(p.heading),z:cos(p.heading),turn:clamp(turn,-1,1),brake:false}
}
function changeZoom(step){zoom=clamp(zoom*step,.69,1.4)}
addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 const c=e.code;
 if(!e.repeat){
  if(c==='Escape'){if(state==='help')mode('title');else pause();return}
  if(c==='KeyM'){mute();return}
  if(c==='KeyF'){full();return}
  if(c==='KeyP'&&state==='play'){showPerf=!showPerf;return}
  if(c==='Tab'&&(state==='play'||state==='map')){e.preventDefault();showMap();return}
  if(c==='Enter'&&state==='title'&&document.activeElement===document.body){e.preventDefault();begin(false);return}
 }
 if(state!=='play')return;
 if(['Space','ArrowRight','ArrowLeft','ArrowUp','ArrowDown','ShiftLeft','ShiftRight'].includes(c))e.preventDefault();
 if(c==='Space'&&!e.repeat)toggleReserve(g);
 if(c==='KeyK'&&!e.repeat)useCrown();
 if(c==='Equal'||c==='NumpadAdd')changeZoom(1.09);
 if(c==='Minus'||c==='NumpadSubtract')changeZoom(.92);
 if(moveKeys.includes(c))drive=false;
 if(!e.repeat&&c.startsWith('Shift'))dashQueued=true;
 keys[c]=true;
});
addEventListener('keyup',e=>{keys[e.code]=false});
addEventListener('resize',()=>{
 resize();
 // Resizing clears both canvases. Frozen screens need one repaint without a simulation tick.
 if(state==='paused'||state==='map'||state==='end'){
  drawScene(g,pointer);flakes(clock)
 }else if(state==='help')flakes(clock,true)
});
addEventListener('blur',()=>{if(state==='play')pause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='play')pause()});
arena.oncontextmenu=e=>e.preventDefault();
arena.addEventListener('wheel',e=>{
 if(state==='play'){e.preventDefault();changeZoom(Math.exp(-clamp(e.deltaY,-100,100)*.0013))}
},{passive:false});
function point(e){
 pointer.x=e.clientX;pointer.y=e.clientY;pointer.active=true;
 drive=e.pointerType==='touch'||!moveKeys.some(code=>keys[code])
}
arena.onpointerdown=e=>{
 if(state!=='play')return;
 if(e.pointerType==='touch'){heldId=e.pointerId;arena.setPointerCapture(e.pointerId)}
 if(e.button===0)point(e);
 if(e.button===2){e.preventDefault();dashQueued=true}
};
arena.onpointermove=e=>{
 if(state!=='play')return;
 if(e.pointerType==='touch'){if(e.pointerId===heldId)point(e);return}
 if(e.movementX||e.movementY)point(e)
};
arena.onpointerleave=()=>{pointer.active=drive=false};
arena.onpointerup=arena.onpointercancel=e=>{if(e.pointerType==='touch'&&e.pointerId===heldId){pointer.active=drive=false;heldId=null}};
$('dash').onpointerdown=e=>{e.preventDefault();dashQueued=true};
$('reserve').onclick=()=>{if(state==='play')toggleReserve(g)};
function useCrown(){
 if(state==='play'&&castKing(g)){
  $('announce').textContent='King of Christmas! Eight seconds of snow, gifts and lightning.';
  announceMove(g.call)
 }
}
$('crown').onclick=useCrown;
stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);joystick.id=e.pointerId;stick.onpointermove(e)};
stick.onpointermove=e=>{
 if(e.pointerId!==joystick.id)return;const b=stick.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2,n=Math.max(34,hypot(x,y));
 joystick.x=x/n;joystick.z=-y/n;stick.firstElementChild.style.transform='translate('+joystick.x*34+'px,'+-joystick.z*34+'px)'
};
stick.onpointerup=stick.onpointercancel=e=>{if(e.pointerId===joystick.id){joystick.x=joystick.z=0;joystick.id=null;stick.firstElementChild.style.transform=''}};

function setText(id,value){const el=$(id);if(el.textContent!==String(value))el.textContent=value}
function crownHud(p){
 const button=$('crown'),s=g.storm;
 button.hidden=!s&&!(p.crew?.length>=3)&&!(p.ultras&&p.shields);
 const need=button.hidden||s?'':kingNeeds(p),ready=!button.hidden&&!s&&!need;
 if(ready&&button.disabled){
  g.sound('crown');
  $('announce').textContent='King of Christmas ready. '+(pointer.touch?'Tap the crown.':'Press K.')
 }else if(!ready&&!button.disabled&&!s&&!g.warn)$('announce').textContent='';
 button.disabled=!ready;
 button.classList.toggle('reigning',!!s);
 if(button.hidden)return;
 const remaining=s?Math.max(0,KING_TIME-(g.time-s.start)):0;
 setText('kingStatus',s?remaining.toFixed(1)+' s · '+s.strikes+'/'+KING_STRIKES+' strikes':
  need?'Need '+need:pointer.touch?'Tap to unleash':'K · Unleash');
 if(s)$('kingTime').style.transform='scaleX('+remaining/KING_TIME+')'
}
function hud(){
 const rem=Math.max(0,Math.ceil(DURATION-g.time)),p=g.people[0],ranking=order();
 setText('timer',g.free?'Free roam':Math.floor(rem/60)+':'+String(rem%60).padStart(2,'0'));
 $('timer').classList.toggle('urgent',!g.free&&rem<11);
 $('timer').classList.toggle('free',g.free);
 setText('points',p.points);setText('status',['1ST','2ND','3RD','4TH','5TH','6TH','7TH'][ranking.filter(q=>q.points>p.points).length]);
 const rival=ranking.find(q=>q.i);
 setText('leader',rival.points===0?'':teams[rival.i][0].toUpperCase()+'  '+rival.points+' PTS');
 $('leader').hidden=!!p.crew;
 crownHud(p);
 $('crew').hidden=!p.crew;
 if(p.crew){
  const n=p.crew.length;
  setText('crewName',n===2?'YOU + '+teams[p.crew[1].i][0].toUpperCase():n+' HEADS');
  setText('splitCount',p.crashesLeft===1?'1 CRASH LEFT':p.crashesLeft+' CRASHES LEFT');
  const votes=$('votes');
  if(votes.childElementCount!==n){
   votes.replaceChildren(...p.crew.map(()=>document.createElement('b')))
  }
  p.crew.forEach((driver,i)=>{
   const tile=votes.children[i],arrow=driver.direction||'·';
   if(tile.textContent!==arrow)tile.textContent=arrow;
   tile.style.setProperty('--head',teams[driver.i][3]);
   tile.setAttribute('aria-label',teams[driver.i][0]+' '+arrow)
  });
  $('crew').classList.toggle('charging',p.ballCharge>0);
  $('ballFill').style.transform='scaleX('+p.ballCharge+')';
  setText('ballLabel',p.ballCharge===1?'BALL READY!':p.ballCharge?'WRECKING BALL '+Math.floor(p.ballCharge*100)+'%':'HOLD A DIRECTION')
 }
 const showCall=g.call&&g.time-g.call.time<g.call.duration;
 $('moveCall').hidden=!showCall;
 if(showCall){
  const [jp,,en]=calls[g.call.kind];
  // Two beats keep the shout readable even on narrow phones.
  const title=g.call.kind==='giant'?jp.split('！')[g.time-g.call.time<.92?0:1]:jp;
  setText('callJP',title+'！');setText('callEN',en);
  $('moveCall').style.setProperty('--accent',powers[g.call.kind]?.color||'#ffdc41')
 }
 for(const kind of ['leap','giant','king']){
  const award=g.specials[kind],id=kind+'Score';
  $(id).hidden=!award||g.time-award.time>1.6;
  if(!$(id).hidden)setText(id,(kind==='king'?'LIGHTNING':kind==='leap'?'LEAP':'WRECKING BALL')+'  +'+award.hits*3)
 }
 setText('place',district(p).name);
 const mass=clamp(p.mass/4)*100;
 setText('level','LEVEL '+level(p));setText('pct',level(p)===5?'MAX':Math.floor(mass)+'%');
 $('fill').style.width=mass+'%';$('fill').style.background=level(p)===5?'#ffdb31':'';
 const height=clearance(p);
 const altitude=elevation(p.x,p.z);
 const surface=p.reversing?(p.ice?'REV · ICE':'REVERSE'):p.ice?'ICE':p.boost||overdrive(p)?'BOOST':altitude>.75?'↑ '+Math.round(altitude)+' m':'SNOW';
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
 $('meterDash').classList.toggle('leap',!!p.crew);
 const action=p.crew?'Leap':'Dash';
 if($('dash').ariaLabel!==action){
  $('dash').ariaLabel=action;$('dash').title=action+' (Shift)'
 }
 setText('dashKey',p.crew?'LEAP':shieldReady||p.shielded?'SHIELD':'DASH');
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
 let hint='';
 if(!run&&g.time<4.2)hint=pointer.touch?'Steer with the stick · Auto-fire is on':'Point ahead or hold W · Auto-fire is on';
 else if(!run&&g.time<13&&!p.armed)hint=hasReserve(p)?(pointer.touch?'Tap Ultra to use your reserve':'Space switches Ultra on'):(full?'Blue gifts give shields · Others give shots':'Fill your lamps, then grab a gift');
 else if(!run&&g.time<17&&g.pickups.some(a=>!a.royal&&distance(a,p)<22))hint='Grab the sleigh gift for a boost';
 else if(!run&&g.time<20)hint='Mint arrows launch you into the air';
 else if(!run&&g.time<26)hint=pointer.touch?'Tap the map to find lamps and gifts':'Tab shows stars, lamps and gifts';
 setText('news',!showCall&&g.time<g.until?g.toast:'');
 setText('hint',showCall||p.crew||g.time<g.until?'':hint);setText('fps',showPerf?Math.round(fps)+' FPS':'')
}
function animate(now){
 const dt=last?Math.min(.10,(now-last)/1000):0;last=now;
 if(state==='title'||state==='play'){clock+=dt;flakes(clock,state==='title')}
 if(state==='play'){
  frames++;counted+=dt;if(counted>.5){fps=frames/counted;frames=0;counted=0}
  camera(g);
  const input=control();
  if(dashQueued){dash(g,input.x,input.z);dashQueued=false}
  acc+=dt;
  while(acc>=1/90&&(g.free||g.time<DURATION)){
   step(g,1/90,input);acc-=1/90
  }
  announceMove(g.call);advanceFx(dt,g);drawScene(g,pointer);hud();
  if(!g.free&&g.time>=DURATION)finish()
 }
 requestAnimationFrame(animate)
}
terrain();
requestAnimationFrame(animate);
