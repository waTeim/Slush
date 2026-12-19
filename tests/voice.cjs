'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const read=name=>readFileSync(require.resolve('../src/play/'+name+'.js'),'utf8');
const source=read('announcer')+'\n'+read('voice');
const starts=[],sources=[];
let cancels=0,stops=0,mix=.53,thunder=.85,now=0;
const timers=new Set();
function advance(ms){
 const end=now+ms;
 for(;;){
  const next=[...timers].sort((a,b)=>a.at-b.at)[0];
  if(!next||next.at>end)break;
  timers.delete(next);now=next.at;next.fn()
 }
 now=end
}
const ac={
 state:'running',currentTime:0,
 createBuffer(channels,n,rate){
  const pcm=new Float32Array(n);
  return {getChannelData:()=>pcm,duration:n/rate}
 },
 createBufferSource(){
  return {connect(dest){assert.equal(dest,env.voiceGain)},start(){sources.push(this)},stop(){stops++}}
 }
};
const local={lang:'ja-JP',localService:true},speech={
 getVoices:()=>[{lang:'en',localService:true},{lang:'ja-JP',localService:false},local],
 speak(line){starts.push(line)},cancel(){cancels++}
};
let status='';
const env={state:'play',muted:false,ac,voiceGain:{},atob,voiceStatus(value){status=value},
 effects:{gain:{setTargetAtTime(value){mix=value}}},
 thunderGain:{gain:{setTargetAtTime(value){thunder=value}}},
 performance:{now:()=>now},
 setTimeout(fn,ms){const timer={fn,at:now+ms};timers.add(timer);return timer},
 clearTimeout(timer){timers.delete(timer)},
 window:{speechSynthesis:speech,SpeechSynthesisUtterance:class{constructor(text){this.text=text}}}
};
const {calls,announceMove,stopCall,setMode,announcerClips}=runInNewContext(source+
 '\n;({calls,announceMove,stopCall,announcerClips,setMode(value){voiceMode=value}})',env);
assert.equal(Object.keys(calls).length,14);
let time=0;
const fire=kind=>announceMove({kind,time:time+=2});
// With a Japanese system voice available, gameplay must still use the
// bundled PCM. Check each decoded clip against its actual source bytes.
assert.deepEqual(Object.keys(announcerClips).sort(),Object.keys(calls).sort());
const bank=new Map();
for(const kind of Object.keys(calls)){
 const call={kind,time:time+=2};
 ac.state=kind==='start'?'suspended':'running';
 announceMove(call);announceMove(call);
 assert.equal(starts.length,0);assert.equal(sources.length,bank.size+1);
 const src=sources.at(-1),clip=src.buffer,pcm=clip.getChannelData(0);
 const original=Buffer.from(announcerClips[kind],'base64');
 assert.equal(original.length,pcm.length*2);
 assert(pcm.every((x,i)=>x===original.readInt16LE(i*2)/32768));
 assert(clip.duration>.45&&clip.duration<=(['giant','king'].includes(kind)?2.2:1.32));
 assert(Math.sqrt(pcm.reduce((sum,x)=>sum+x*x,0)/pcm.length)>.12,kind);
 assert.equal(mix,kind==='king'?.05:.09);assert.equal(thunder,kind==='king'?.18:.32);
 src.onended();assert.equal(mix,.53);assert.equal(thunder,.85);
 bank.set(kind,clip)
}
assert.equal(new Set(Object.values(announcerClips)).size,14);
env.state='paused';
announceMove({kind:'giant',time,duration:2.2},true);
assert.equal(sources.at(-1).buffer,bank.get('giant'));
assert.match(status,/Announcer/);sources.at(-1).onended();
env.state='play';sources.length=0;
setMode('device');
function complete(line){
 line.onstart();advance(500);line.onend();
 assert.equal(mix,.53);assert.equal(timers.size,0)
}
for(const kind of Object.keys(calls)){
 const call={kind,time:time+=2},n=starts.length;
 announceMove(call);announceMove(call);
 assert.equal(starts.length,n+1);
 const line=starts.at(-1);
 assert.equal(line.voice,local);assert.equal(line.lang,'ja-JP');
 assert.equal(line.volume,1);assert.equal(mix,kind==='king'?.05:.09);
 if(kind==='giant')assert.equal(line.text,'リーローーイ！ジェンキーーンス！');
 else if(kind==='king')assert.equal(line.text,'せいやのおう、こうりん！');
 else if(kind==='start')assert.equal(line.text,'いくぞ！');
 else assert.match(line.text,/^[ぁ-ん]+！$/);
 complete(line)
}
fire('merge2');fire('merge3');assert.equal(cancels,1);
starts.at(-2).onerror();assert.equal(sources.length,0);
starts.at(-1).onerror();assert.equal(sources.length,1);
stopCall();assert.equal(stops,1);assert.equal(mix,.53);
// Missing start, late events, and silent early completion must produce
// just one fallback each, without leaving effects turned down.
fire('start');
const stalled=starts.at(-1);
advance(449);assert.equal(sources.length,1);
advance(1);assert.equal(sources.length,2);assert.equal(sources.at(-1).buffer,bank.get('start'));
stalled.onstart();stalled.onerror();stalled.onend();
assert.equal(mix,.09);assert.equal(sources.length,2);
sources.at(-1).onended();assert.equal(mix,.53);
fire('leap');starts.at(-1).onend();assert.equal(sources.length,3);
sources.at(-1).onended();
fire('leap');starts.at(-1).onstart();advance(20);starts.at(-1).onend();
assert.equal(sources.length,4);sources.at(-1).onended();
fire('turbo');starts.at(-1).onstart();advance(4000);assert.equal(mix,.53);
fire('leap');stopCall();advance(500);assert.equal(sources.length,4);
const count=starts.length;
env.muted=true;fire('leap');assert.equal(starts.length,count);
env.muted=false;env.state='paused';fire('giant');assert.equal(starts.length,count);
setMode('arcade');
announceMove({kind:'giant',time,duration:2.2},true);
assert.equal(starts.length,count);assert.equal(sources.length,5);
assert.match(status,/Arcade/);
stopCall();setMode('device');
env.state='play';
// Interrupt a fusion even if the shot fires on the same tick. Don't
// let the next fusion clip the second half of the shout.
announceMove({kind:'merge2',time});
announceMove({kind:'giant',time,duration:2.2});
const yell=starts.at(-1);
assert.equal(yell.text,'リーローーイ！ジェンキーーンス！');
announceMove({kind:'merge3',time:time+1});
assert.equal(starts.at(-1),yell);
announceMove({kind:'king',time:time+.1,duration:2.2});
const king=starts.at(-1);
assert.equal(king.text,'せいやのおう、こうりん！');
announceMove({kind:'giant',time:time+1.7,duration:2.2});
assert.equal(starts.at(-1),king);
complete(king);
env.window.speechSynthesis=undefined;
fire('leap');assert.equal(sources.at(-1).buffer,bank.get('leap'));sources.at(-1).onended();
setMode('arcade');
for(const kind of Object.keys(calls)){
 ac.state=kind==='start'?'suspended':'running';
 const before=sources.length;
 fire(kind);assert.equal(sources.length,before+1);
 const clip=sources.at(-1).buffer,pcm=clip.getChannelData(0);
 if(kind==='giant')assert(clip.duration>1.8&&clip.duration<2.2);
 else if(kind==='king')assert(clip.duration>1.4&&clip.duration<2.2);
 else assert(clip.duration>.4&&clip.duration<1.5);
 assert(pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
 assert(Math.sqrt(pcm.reduce((sum,x)=>sum+x*x,0)/pcm.length)>.08,kind);
 sources.at(-1).onended();assert.equal(mix,.53)
}
assert.equal(timers.size,0);
console.log('Passed all 14 bundled Japanese speech clips, device voice, mute, preview, interruption, stalled speech, effects mix and offline audio buffers.');
