'use strict';
// Japanese caption, kana reading, English caption, robot beats and
// optional second caption. Long vowels take extra beats. "_" is a stop.
const leroyFirst='リーローーイ！',leroyLast='ジェンキーーンス';
const leroy=leroyFirst+leroyLast;
const calls={
 start:  ['行くぞ！','いくぞ',"Let's go",'i ku zo'],
 king:   ['聖夜の王…','せいやのおう、こうりん','The King of the Holy Night…','se e ya no o o _ _ _ ko o o ri n',
          {at:1.25,jp:'降臨！',en:'Descends!'}],
 giant:  [leroyFirst,leroy,'Wrecking Ball','ri i ro o o i _ je n ki i i n su',
          {at:.92,jp:leroyLast+'！'}],
 leap:   ['流星落とし！','りゅうせいおとし','Giant Leap','ryu u se e o to shi'],
 turbo:  ['神速！','しんそく','Overdrive','shi n so ku'],
 thunder:['雷神降臨！','らいじんこうりん','Thundersnow','ra i ji n ko o ri n'],
 ultra:  ['吹雪乱舞！','ふぶきらんぶ','Blizzard','fu bu ki ra n bu'],
 shield: ['氷の鎧！','こおりのよろい','Dash Shield','ko o ri no yo ro i']
};
for(const [i,[num,kana,beats]] of [
 ['二','に','ni'],['三','さん','sa n'],['四','よん','yo n'],
 ['五','ご','go'],['六','ろく','ro ku'],['七','なな','na na']
].entries()){
 calls['merge'+(i+2)]=[num+'体合体！',kana+'たいがったい',(i+2)+'-Head Fusion',beats+' ta i ga _ ta i']
}

// Small formant synthesizer for the fixed vocabulary. This path needs
// neither a speech service nor downloaded voices. It uses a separate
// noise generator so the callouts never change the game's random stream.
function robotCall(context,beats){
 const rate=22050,parts=beats.split(' '),step=Math.round(rate*.132);
 const out=context.createBuffer(1,step*parts.length+Math.round(.07*rate),rate);
 const pcm=out.getChannelData(0);
 const vowels={a:[820,1290,2700],i:[315,2330,3100],u:[365,1290,2330],
  e:[510,1960,2700],o:[515,930,2520],n:[250,1050,2100]};
 let phase=0,seed=19,prev=0;
 for(const [idx,part] of parts.entries()){
  if(part==='_')continue;
  const onset=part.slice(0,-1),v=part.slice(-1);
  const fric=['sh','s','f','h','j','z'].includes(onset);
  const voiced=['n','m','y','ry','r'].includes(onset);
  const lead=onset?Math.round(rate*(fric?.064:voiced?.035:.026)):0;
  const len=idx===parts.length-1?pcm.length-idx*step:step;
  const start=onset.includes('y')?vowels.i:voiced?vowels.n:vowels[v];
  const end=vowels[v];
  // Parallel resonators driven by a pulse train, with a little noise
  // for breath, frication and the release of stop consonants.
  const f1=[0,0],f2=[0,0],f3=[0,0];
  function resonate(pair,hz,r,input){
   const y=input+2*r*Math.cos(2*Math.PI*hz/rate)*pair[0]-r*r*pair[1];
   pair[1]=pair[0];pair[0]=y;
   return y*Math.sin(2*Math.PI*hz/rate)
  }
  for(let i=0;i<len;i++){
   seed=(1664525*seed+1013904223)>>>0;
   const noise=seed/2147483648-1,high=noise-prev;prev=noise;
   const t=i/len,progress=(idx+t)/parts.length;
   const hz=169+44*Math.sin(Math.PI*progress)+28*Math.sin(Math.PI*t)-38*progress;
   phase+=hz/rate;
   const pulse=phase>=1?1:0;
   if(pulse)phase--;
   const mix=Math.min(1,i/Math.max(1,lead));
   const form=k=>start[k]+(end[k]-start[k])*mix;
   const src=pulse+noise*.008;
   let val=resonate(f1,form(0),.985,src)+.65*resonate(f2,form(1),.979,src)+.32*resonate(f3,form(2),.966,src);
   if(v==='n')val*=.55;
   if(i<lead){
    if(fric)val=(onset==='h'||onset==='f'?noise:high)*.37*Math.sin(Math.PI*mix);
    else if(voiced)val*=onset.startsWith('r')&&mix<.45?.12:.64;
    else val=mix>.72?high*.5:['d','b','g'].includes(onset)?val*.13:0
   }
   const env=Math.min(1,i/55,(len-i)/140);
   pcm[idx*step+i]=.7*env*Math.tanh(val*.8)
  }
 }
 return out
}

function japaneseVoice(){
 try{
  return window.speechSynthesis?.getVoices().find(v=>v.localService&&/^ja([-_]|$)/i.test(v.lang))
 }catch{return null}
}
let currentCall=null,spokenCall=null,voiceMode='announcer';
// The same small PCM bank ships in the container and the standalone HTML.
// Decode on demand without waiting for a network request, a codec or a TTS voice.
const decodedCalls=new Map();
function announcerClip(context,kind){
 if(decodedCalls.has(kind))return decodedCalls.get(kind);
 if(typeof announcerClips==='undefined'||!announcerClips[kind])return null;
 const bytes=atob(announcerClips[kind]);
 const clip=context.createBuffer(1,bytes.length/2,announcerRate);
 const samples=clip.getChannelData(0);
 for(let i=0;i<samples.length;i++){
  const word=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);
  samples[i]=(word>=32768?word-65536:word)/32768
 }
 decodedCalls.set(kind,clip);
 return clip
}
const robotClips=new Map();
function mixForCall(kind){
 if(!effects)return;
 // Leave room for both halves of the King's line, including on Device.
 const fade=kind ? .012 : .09;
 const [fx,thunder]=kind==='king' ? [.05,.18] : kind ? [.09,.32] : [.53,.85];
 effects.gain.setTargetAtTime(fx,ac.currentTime,fade);
 thunderGain.gain.setTargetAtTime(thunder,ac.currentTime,fade)
}
function stopCall(){
 const active=spokenCall;
 if(!active)return;
 spokenCall=null;
 clearTimeout(active.timer);
 if(active.speech)active.speech.cancel();
 if(active.source)active.source.stop();
 mixForCall()
}
function announceMove(call,preview=false){
 if(!call||(!preview&&call===currentCall))return;
 if(!preview)currentCall=call;
 if(muted||(!preview&&state!=='play'))return;
 const [,reading,,beats]=calls[call.kind];
 const shout=call.kind==='giant'||call.kind==='king';
 if(spokenCall?.kind==='king'&&call.time-spokenCall.time<spokenCall.duration)return;
 if(spokenCall&&!shout&&spokenCall.kind!=='start'){
  const age=call.time-spokenCall.time;
  if(spokenCall.kind==='giant'&&age<spokenCall.duration)return;
  if(!call.kind.startsWith('merge')&&age<1.6)return
 }
 stopCall();
 const active=spokenCall={kind:call.kind,time:call.time,duration:call.duration};
 mixForCall(call.kind);
 function finish(){
  if(spokenCall!==active)return;
  clearTimeout(active.timer);
  spokenCall=null;mixForCall()
 }
 function playClip(){
  if(spokenCall!==active||active.source)return;
  clearTimeout(active.timer);
  if(active.speech){
   const speech=active.speech;
   active.speech=null;
   speech.cancel()
  }
  if(!ac||!voiceGain||ac.state==='closed'){
   if(preview)voiceStatus('Game audio is unavailable. Try Device.');
   finish();return
  }
  const clip=voiceMode==='arcade'?null:announcerClip(ac,call.kind);
  if(!clip&&!robotClips.has(beats))robotClips.set(beats,robotCall(ac,beats));
  const source=active.source=ac.createBufferSource();
  source.buffer=clip||robotClips.get(beats);source.connect(voiceGain);
  if(preview){
   voiceStatus((clip?'Announcer':'Arcade')+' · '+leroy+'！');
   active.timer=setTimeout(()=>{
    if(spokenCall===active&&ac.state!=='running')voiceStatus('Game audio is paused. Tap Test voice again.')
   },500)
  }
  // Scheduling during resume is safe. Dropping a suspended context's
  // first buffer would silence the opening line on phones.
  source.onended=finish;source.start()
 }
 const voice=voiceMode==='device'?japaneseVoice():null;
 if(!voice||!window.SpeechSynthesisUtterance){playClip();return}
 try{
  const line=active.line=new window.SpeechSynthesisUtterance(reading+'！');
  line.voice=voice;line.lang='ja-JP';line.rate=shout?.94:1.12;
  line.pitch=shout?1.22:1.13;line.volume=1;
  active.speech=window.speechSynthesis;
  if(preview)voiceStatus('Device · '+leroy+'！');
  // A speech request can be accepted but never start. Keep the
  // utterance alive and switch to the game mixer if that happens.
  function pending(){return spokenCall===active&&!!active.speech}
  line.onstart=()=>{
   if(!pending())return;
   clearTimeout(active.timer);
   active.started=performance.now();
   active.timer=setTimeout(()=>{if(pending())stopCall()},4000)
  };
  line.onend=()=>{
   if(!pending())return;
   if(active.started===undefined||performance.now()-active.started<100)playClip();
   else finish()
  };
  line.onerror=()=>{if(pending())playClip()};
  active.timer=setTimeout(()=>{if(pending())playClip()},450);
  active.speech.speak(line)
 }catch{playClip()}
}
