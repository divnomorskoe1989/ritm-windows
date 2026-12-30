// The grid and all-day row share one gesture, even when the pointer crosses between them.
function abortDrag(restore=true){
 if(!drag)return;
 const origin=drag.origin;
 clearTimeout(drag.weekTimer);
 drag.hint?.remove();
 cancelAnimationFrame(drag.frame);
 document.querySelectorAll('.dragSource').forEach(card=>card.classList.remove('dragSource'));
 clearDropTarget(drag);
 drag.preview?.remove();
 body.classList.remove('movingEvent');
 $('top').style.removeProperty('--dragRowHeight');
 drag=null;
 if(restore&&origin){
  navigate(origin.date);
  month=origin.month;drawMini();
  $('timeline').scrollTop=origin.scroll
 }
}
function clearDropTarget(d){
 if(!d.target)return;
 d.target.classList.remove('dropTarget');
 d.target.style.removeProperty('--dropColor')
}
(()=>{
 const grid=$('grid'),timeline=$('timeline');
 const at=(y,round=false)=>{
  const minutes=(y-grid.getBoundingClientRect().top)*60/db.zoom;
  return clamp((round?Math.round:Math.floor)(minutes/15)*15,0,round?1440:1425)
 };
 function begin(e){
  if(e.button!==0||drag||e.target.closest('.check,.map-link'))return;
  const col=e.target.closest('.slot,.allslot'),card=e.target.closest('.block');
  if(!col||!card&&(col.matches('.allslot')||e.pointerType==='touch'))return;
  const t=card&&events.get(card.dataset.id);
  drag={col,card,t,p:e.pointerId,x:e.clientX,y:e.clientY,scroll:timeline.scrollTop,
   color:card?.style.getPropertyValue('--c')||'var(--accent)',
   a:at(e.clientY),resize:!!e.target.closest('.handle'),moved:false};
  e.currentTarget.setPointerCapture(e.pointerId)
 }
 function placement(d,target,y){
  const t=d.t;
  if(!t||d.resize){
   const end=at(y,true),start=t?t.start:Math.min(d.a,end);
   return {date:d.col.dataset.date,until:d.col.dataset.date,start,
    end:t?Math.min(1440,Math.max(start+5,end)):Math.max(start+15,d.a,end)}
  }
  // Grab any visible part of a multi-day event, including a continuation.
  const day=target.dataset.date||target.dataset.day;
  const span=delta(t.date,t.until);
  const date=addDays(d.card.dataset.start,delta(d.col.dataset.date,day)),until=addDays(date,span);
  if(target.matches('.allslot'))return {date,until,all:true};
  if(!target.matches('.slot'))return {date,until};
  if(t.all){
   const start=Math.min(at(y),1440-db.settings.length);
   return {date,until,all:false,start,end:start+db.settings.length}
  }
  const dy=y-d.y+timeline.scrollTop-d.scroll;
  const shift=Math.round(dy*4/db.zoom)*15;
  // Keep the entire interval, including a midnight end represented as 24:00.
  const offset=span?shift:clamp(shift,-t.start,1440-t.end);
  const start=t.start+offset,end=t.end+offset;
  const from=Math.floor(start/1440),to=Math.floor((end-1)/1440);
  return {date:addDays(date,from),until:addDays(until,to),start:start-from*1440,end:end-to*1440}
 }
 // Keep pointer capture on the stable grid/header when their date cells are replaced.
 function redrawPreview(d){
  for(const card of document.querySelectorAll('.block[data-id]')){
   if(card.dataset.id===d.t.id&&card.dataset.start===d.card.dataset.start)card.classList.add('dragSource')
  }
  preview(d)
 }
 function turnWeek(d,direction){
  if(drag!==d||direction!==d.edge)return;
  const date=addDays(selected,direction*7);
  if(!d.origin){
   d.origin={date:selected,month,scroll:d.scroll};
   // A taller all-day row on another week must not shift the time under the pointer.
   $('top').style.setProperty('--dragRowHeight',document.querySelector('.allrow').getBoundingClientRect().height+'px')
  }
  d.edge=0;
  d.repeatDirection=direction;
  d.hint.remove();
  const loaded=navigate(date,false,d);
  redrawPreview(d);
  if(connected&&loaded)loaded.then(()=>{
   if(drag!==d||selected!==date)return;
   render(d);
   redrawPreview(d)
  })
 }
 function watchEdge(d,direction,box){
  if(d.edge===direction)return;
  clearTimeout(d.weekTimer);
  d.hint?.remove();
  d.edge=direction;
  const delay=direction===d.repeatDirection?1100:550;
  d.repeatDirection=0;
  if(!direction)return;
  const next=addDays(selected,direction*7);
  if(next<'1900-01-01'||next>'2199-12-31')return;
  const hint=d.hint=document.createElement('div');
  hint.className='weekHint';
  hint.style.setProperty('--c',d.color);
  hint.style.setProperty('--delay',delay+'ms');
  hint.style[direction>0?'right':'left']=(direction>0?innerWidth-box.right:box.left)+8+'px';
  hint.style.top=clamp(d.yNow-46,box.top,box.bottom-36)+'px';
  hint.textContent=direction>0?'Следующая неделя →':'← Предыдущая неделя';
  body.append(hint);
  d.weekTimer=setTimeout(()=>turnWeek(d,direction),delay)
 }
 function preview(d){
  const {xNow:x,yNow:y,t}=d;
  let hitX=x;
  if(t&&!d.resize&&db.view===7){
   const box=timeline.getBoundingClientRect(),first=grid.querySelector('.slot').getBoundingClientRect();
   const right=grid.getBoundingClientRect().right,margin=Math.min(28,first.width/4);
   const inside=y>=$('top').getBoundingClientRect().top&&y<box.bottom&&x>=box.left&&x<box.right;
   const edge=!inside?0:x<first.left+margin?-1:x>=right-margin?1:0;
   watchEdge(d,edge,box);
   // Include the hour labels and scrollbar in the reachable edges.
   if(edge)hitX=clamp(x,first.left+margin,right-margin)
  }
  const hit=document.elementFromPoint(hitX,y);
  let target=hit?.closest('.slot,.allslot,.day[data-day],#mini button[data-date]');
  if(!t||d.resize)target=target?.matches('.slot')?d.col:null;
  const change=target?placement(d,target,y):null;
  if(target&&target===d.target&&Object.keys(change).every(k=>d.change[k]===change[k]))return;
  clearDropTarget(d);
  d.target=target;
  d.preview?.remove();
  d.change=change;
  if(!target)return;
  const next={...t,...d.change};
  const time=next.all?'Весь день':hm(next.start)+' – '+hm(next.end);
  target.style.setProperty('--dropColor',d.color);
  target.classList.add('dropTarget');
  const ghost=d.preview||=document.createElement('div');
  ghost.className='ghost';
  ghost.removeAttribute('style');
  ghost.setAttribute('aria-hidden','true');
  ghost.style.setProperty('--c',d.color);
  ghost.textContent=t?t.title:'';
  const stamp=document.createElement('span');
  stamp.textContent=time;
  ghost.prepend(stamp);
  if(target.matches('.slot')){
   const day=target.dataset.date;
   const start=day===next.date?next.start:0,end=day===next.until?next.end:1440;
   const height=Math.max(20,(end-start)*db.zoom/60-2);
   if(height<36)stamp.style.display='inline-block';
   ghost.style.top='min('+start/14.4+'%, calc(100% - '+height+'px))';
   ghost.style.height=height+'px';
   target.append(ghost)
  }else if(target.matches('.allslot')){
   const rect=target.getBoundingClientRect(),row=target.parentElement.getBoundingClientRect();
   ghost.classList.add('wholeDay');
   stamp.remove();
   ghost.style.left=rect.left+3+'px';
   ghost.style.width=rect.width-6+'px';
   ghost.style.top=clamp(y-12,row.top+3,row.bottom-27)+'px';
   body.append(ghost)
  }else{
   const rect=target.getBoundingClientRect();
   ghost.classList.add('floating');
   stamp.textContent=fmt(next.date)+' · '+time;
   ghost.style.left=clamp(rect.left,0,window.innerWidth-180)+'px';
   ghost.style.top=clamp(y+14,0,window.innerHeight-48)+'px';
   ghost.style.height='auto';
   body.append(ghost)
  }
 }
 function scrollEdge(d){
  if(drag!==d)return;
  const box=timeline.getBoundingClientRect();
  const speed=Math.max(0,d.yNow-box.bottom+28)-Math.max(0,box.top+28-d.yNow);
  if(!speed||d.edge||!d.target?.matches('.slot')||Math.abs(d.yNow-d.y)<6){
   d.scrollAfter=0;return
  }
  // Crossing the top of the grid from the all-day row should not shift the target time.
  d.scrollAfter||=performance.now()+150;
  if(performance.now()<d.scrollAfter){
   d.frame=requestAnimationFrame(()=>scrollEdge(d));return
  }
  const before=timeline.scrollTop;
  timeline.scrollTop+=Math.sign(speed)*Math.ceil(Math.abs(speed)/4);
  if(before===timeline.scrollTop)return;
  preview(d);
  d.frame=requestAnimationFrame(()=>scrollEdge(d))
 }
 function move(e){
  const d=drag;
  if(!d||d.p!==e.pointerId)return;
  if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;
  d.moved=true;
  if(d.t&&!movable(d.t))return;
  d.card?.classList.add('dragSource');
  if(d.t&&!d.resize)body.classList.add('movingEvent');
  d.xNow=e.clientX;d.yNow=e.clientY;
  preview(d);
  cancelAnimationFrame(d.frame);
  d.frame=requestAnimationFrame(()=>scrollEdge(d))
 }
 function saveLocal(t,change){
  const original={...t};
  Object.assign(t,change);
  if(save())calendarLinks.after(t,!!calendarLinks.record(t));
  else Object.assign(t,original);
  render()
 }
 function moveAnnual(d){
  // The card can be a later occurrence. Keep the original first year of the series.
  const {t,change}=d;
  const years=Number(d.card.dataset.start.slice(0,4))-Number(t.date.slice(0,4));
  const date=(Number(change.date.slice(0,4))-years)+change.date.slice(4);
  if(key(dateObj(date))!==date)return toast('Такой даты нет в первом году серии. Выберите другой день.');
  const updated={...change,date,until:addDays(date,delta(change.date,change.until))};
  if(Object.keys(updated).every(k=>t[k]===updated[k]))return;
  ask('Перенести ежегодную задачу?',t.title+'\n'+meeting.period({...t,...change})+
   '\nИзменятся все повторения, включая прошедшие.',()=>saveLocal(t,updated))
 }
 async function finish(e){
  const d=drag;
  if(!d||d.p!==e.pointerId)return;
  move(e);
  abortDrag(!d.change);
  const {t,change}=d;
  if(!d.moved)return t?edit(t):edit(null,d.col.dataset.date,d.a);
  if(!change){
   if(t&&!movable(t))toast('Это событие доступно только для просмотра.');
   return
  }
  if(!t)return edit(null,change.date,change.start,change.end);
  if(t.annual)return moveAnnual(d);
  if(Object.keys(change).every(k=>t[k]===change[k]))return;
  if(t.google){
   try{await meeting.changeEvent(t,change)}catch(err){toast(err.message)}
   if(d.origin)readGoogle()
  }else saveLocal(t,change)
 }
 for(const root of [grid,$('top')]){
  root.onpointerdown=begin;
  root.onpointermove=move;
  root.onpointerup=finish;
  root.onpointercancel=root.onlostpointercapture=e=>{if(drag?.p===e.pointerId)abortDrag()}
 }
 grid.onclick=e=>{
  if(e.target.closest('.block'))return choose(e);
  if(e.pointerType==='touch'&&e.target.matches('.slot'))edit(null,e.target.dataset.date,at(e.clientY))
 };
 window.addEventListener('blur',abortDrag)
})();
