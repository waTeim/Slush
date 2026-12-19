'use strict';
(()=>{
 const modal=$('feedback'),report=$('report'),thanks=$('fbThanks'),status=$('fbStatus');
 const online=!!document.querySelector('meta[name="delivery"][content="online"]')&&/^https?:$/.test(location.protocol);
 const submit=$('fbSubmit'),copy=$('fbCopy'),share=$('shareGame'),text=$('fbText');
 const view=()=>villageLink?'Public village':state==='end'?'Timed round':state==='paused'?(g.free?'Free roam':'Timed round'):'Title screen';
 let busy=false,context='',draft='',requestId;
 // Plain HTTP on a LAN may lack crypto.randomUUID.
 function submissionID(){
  if(crypto.randomUUID)return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');
 }
 const close=()=>{if(!busy)modal.close()};
 // Let the dialog handle typing and Escape without triggering game shortcuts.
 modal.addEventListener('keydown',event=>event.stopPropagation());
 modal.querySelector('.fbClose').onclick=close;
 modal.oncancel=e=>{if(busy)e.preventDefault()};
 $('fbBack').onclick=close;
 const done=msg=>{
  report.reset();draft='';
  report.hidden=true;thanks.hidden=false;
  thanks.querySelector('p').textContent=msg;
  thanks.querySelector('h2').focus()
 };
 function openFeedback(){
  if(modal.open||busy)return;
  resetKeys();context=view();
  modal.querySelector('.context').textContent=context;
  report.hidden=false;thanks.hidden=true;status.textContent='';text.hidden=true;copy.hidden=true;
  report.querySelector('.privacy').textContent=online?
   'Your feedback goes privately to the game operator. Your answers, game mode and game version are sent when you submit. Please leave out personal details.':
   'This copy runs offline. Copy your answers and paste them into a message to whoever shared the game.';
  submit.firstElementChild.textContent=online?'Send feedback':'Copy feedback';
  modal.showModal();modal.scrollTop=0
 }
 document.querySelectorAll('[data-feedback]').forEach(button=>button.onclick=openFeedback);
 const answers=()=>{
  const data=new FormData(report);
  return {mode:context,replay:data.get('replay')||'',topic:data.get('topic')||'',note:String(data.get('note')||'').trim()}
 };
 async function copyNote(){
  const a=answers();
  const payload=[document.title+' · '+a.mode,a.replay&&'Play again? '+a.replay,a.topic,a.note].filter(Boolean).join('\n');
  try{
   await navigator.clipboard.writeText(payload);
   done('Copied. Paste your note into a message to the person who shared the game.')
  }catch{
   text.value=payload;text.hidden=false;text.focus();text.select();
   status.textContent='Select and copy the note below, then send it to the person who shared the game.'
  }
 }
 copy.onclick=copyNote;
 report.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const a=answers();status.textContent='';
  if(!a.replay&&!a.note){status.textContent='Choose an answer or leave a note first.';return}
  if(!online)return copyNote();
  const serialized=JSON.stringify(a);
  if(serialized!==draft){requestId=submissionID();draft=serialized}
  busy=true;submit.disabled=true;submit.firstElementChild.textContent='Sending…';
  report.querySelectorAll('input,select,textarea,.fbClose,#fbCopy').forEach(el=>el.disabled=true);
  try{
   const res=await fetch('/api/feedback',{method:'POST',headers:{'Content-Type':'application/json','X-Playtest':'v7'},body:JSON.stringify({...a,id:requestId}),credentials:'same-origin',signal:AbortSignal.timeout(10000)});
   if(res.status===429||res.status===503){
    status.textContent=res.status===429?'Please wait before sending again. You can also copy your note.':'Feedback is temporarily unavailable. Copy your note to keep it.';
    copy.hidden=false;
    return
   }
   if(!res.ok||(await res.json()).ok!==true)throw Error('Submission failed');
   done('Your feedback reached the creator’s inbox.')
  }catch{
   status.textContent='Couldn’t confirm delivery. Retry or copy your note and send it yourself.';
   copy.hidden=false
  }finally{
   busy=false;submit.disabled=false;submit.firstElementChild.textContent='Send feedback';
   report.querySelectorAll('input,select,textarea,.fbClose,#fbCopy').forEach(el=>el.disabled=false)
  }
 };
 if(online){
  share.hidden=false;
  let timer;
  share.onclick=async()=>{
   const url=location.origin+'/';
   try{await navigator.clipboard.writeText(url);share.textContent='Copied!'}
   catch{window.prompt('Copy this game link',url)}
   clearTimeout(timer);timer=setTimeout(()=>{share.textContent='Copy link'},1800)
  }
 }
})();
