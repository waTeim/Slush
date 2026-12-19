'use strict';

// Gestures are relative to the first finger, so either thumb can drive.
// Use round time for short flicks, even when the whole swipe fits between frames.
class SwipeSteering{
 constructor(){this.reset()}
 reset(){
  this.throttle='coast';this.turn=0;this.turnUntil=0;
  this.held=false;this.moved=false;this.downAt=null
 }
 start(x,y){
  this.x=x;this.y=y;this.held=true;this.moved=false;
  this.turn=0;this.downAt=null;this.wasCruising=this.throttle==='cruise'
 }
 endForZoom(){
  if(!this.held)return;
  // Discard any movement from the first finger landing ahead of the second.
  this.reset();
  if(this.wasCruising)this.throttle='cruise'
 }
 move(x,y,time){
  if(!this.held)return;
  const dx=x-this.x,dy=y-this.y;
  if(Math.hypot(dx,dy)<12){
   if(this.moved){this.throttle='coast';this.turn=0;this.downAt=null}
   return
  }
  this.moved=true;
  const down=dy>Math.abs(dx)*.55;
  this.downAt=down?(this.downAt??time):null;
  this.throttle=down?'brake':'cruise';
  const turn=Math.sign(dx)*clamp((Math.abs(dx)-10)/46);
  // Give a flick a short turn. A longer drag stops turning on release.
  if(Math.sign(turn)!==Math.sign(this.turn))this.turnUntil=time+.2;
  this.turn=turn
 }
 release(x,y,time){
  this.move(x,y,time);
  this.held=false;
  if(!this.moved)this.reset()
 }
 read(p,time){
  // A down flick brakes to a stop. Only holding the gesture can reverse.
  const stopping=p.speed>0&&!p.reversing;
  if(this.throttle==='brake'&&!this.held&&!stopping)this.reset();
  const reverse=this.held&&this.downAt!==null&&time-this.downAt>=.25;
  return {
   turn:this.held||time<this.turnUntil?this.turn:0,
   go:this.throttle==='cruise',
   brake:this.throttle==='brake'&&(stopping||reverse)
  }
 }
}
