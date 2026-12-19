'use strict';

// Project gravity onto the visible edges, independent of compass heading.
// Positive axes mean the right or top edge has dipped toward the ground.
function screenTilt(beta,gamma,angle){
 const rad=Math.PI/180,b=beta*rad,c=gamma*rad,a=angle*rad;
 const x=Math.cos(b)*Math.sin(c),y=-Math.sin(b),up=Math.cos(b)*Math.cos(c);
 const right=x*Math.cos(a)-y*Math.sin(a),top=x*Math.sin(a)+y*Math.cos(a);
 // Remove roll from pitch so a hard turn won't also apply the brake.
 // Near vertical, blend back to the signed normal and limit roll sensitivity.
 const flat=Math.min(1,Math.max(0,2*up));
 const normal=up+flat*(Math.hypot(right,up)-up);
 // Use the same upright threshold for Auto in portrait and landscape.
 return {roll:Math.atan2(right,Math.max(.5,up))/rad,pitch:Math.atan2(top,normal)/rad,
  upright:up<=Math.cos(65*rad)}
}

function tiltAxis(degrees,limit){
 const amount=Math.abs(degrees);
 return amount<=3?0:Math.sign(degrees)*Math.min(1,(amount-3)/(limit-3))
}

class TiltSteering{
 constructor(host){
  this.host=host;
  this.available=!!host.DeviceOrientationEvent&&host.isSecureContext!==false;
  this.status='off';this.granted=false;this.attempt=0;
  this.turn=this.drive=0;
  this.receive=({beta,gamma})=>{
   if(!Number.isFinite(beta)||!Number.isFinite(gamma)||Math.abs(beta)>180||Math.abs(gamma)>90)return;
   const now=host.performance.now();
   if(this.angle!==this.screenAngle())this.center(true);
   if(!this.last)this.readyAt=now+220;
   this.last=screenTilt(beta,gamma,this.angle);
   this.lastAt=now
  }
 }
 screenAngle(){
  return this.host.screen?.orientation?.angle??this.host.orientation??0
 }
 stop(status='off'){
  this.attempt++;
  this.host.removeEventListener('deviceorientation',this.receive);
  this.status=status;this.neutral=this.last=null;
  this.turn=this.drive=this.roll=this.pitch=0
 }
 // Call directly from the tap. A late permission response must not restart
 // the sensor after the player has switched to the stick or left the round.
 async start(){
  this.stop();
  if(!this.available){this.status='unavailable';return}
  const attempt=this.attempt,api=this.host.DeviceOrientationEvent;
  this.status='permission';
  try{
   if(!this.granted&&typeof api.requestPermission==='function'){
    const result=await api.requestPermission();
    if(attempt!==this.attempt)return;
    if(result!=='granted'){this.stop('denied');return}
    this.granted=true
   }
   this.center();
   this.host.addEventListener('deviceorientation',this.receive)
  }catch{
   if(attempt===this.attempt)this.stop('unavailable')
  }
 }
 center(rotating=false){
  const now=this.host.performance.now();
  this.angle=this.screenAngle();
  this.status='centering';
  this.turn=this.drive=this.roll=this.pitch=0;
  // Allow the rotation to settle. On a manual tap a stationary phone
  // may have sent just one recent event, which is already usable.
  if(rotating||now-this.lastAt>500)this.last=null;
  this.readyAt=now+220;
  this.settleUntil=now+(rotating?500:0);
  this.timeout=now+2500
 }
 update(dt){
  if(this.status!=='centering'&&this.status!=='on')return;
  const now=this.host.performance.now();
  if(this.screenAngle()!==this.angle)this.center(true);
  if(this.status==='centering'){
   if(this.last&&now>=this.readyAt&&now>=this.settleUntil){
    this.neutral=this.last;this.status='on'
   }else if(now>=this.timeout)this.stop('unavailable');
   return
  }
  // Browsers can suppress events while still. Don't drop an idle phone,
  // but never keep driving indefinitely on a lost stream.
  if(now-this.lastAt>2500&&(this.turn||this.drive)){this.stop('unavailable');return}
  // Limit roll before smoothing so leaning past full lock doesn't add
  // delay when straightening out. Match the village's 1% steering steps.
  const fullTurn=15,roll=clamp(this.last.roll-this.neutral.roll,-fullTurn,fullTurn);
  this.roll+=(roll-this.roll)*(1-Math.exp(-dt/.040));
  this.turn=Math.round(100*tiltAxis(this.roll,fullTurn))/100;
  // Keep the original forward and brake response independent of steering.
  const pitch=(this.last.pitch-this.neutral.pitch+540)%360-180;
  this.pitch+=(pitch-this.pitch)*(1-Math.exp(-dt/.065));
  this.drive=tiltAxis(this.pitch,25)
 }
}
