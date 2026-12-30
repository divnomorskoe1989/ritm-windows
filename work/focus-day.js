// The focus calendar follows the clock, independent of the dates in the main view.
const focusDay=(()=>{
 const root=$('focusDay'), minute=60000, step=80/60, gap=30;
 const clock=ts=>hm(minutes(new Date(ts)));
 const local=(date,m)=>new Date(date+'T00:00:00').setMinutes(m);
 const opened={past:false,done:false,all:true};
 let lastId='',lastDay='',lastHTML='';
 root.innerHTML='<div class="fdHeading"><strong>Ближайшие 24 часа</strong><button type="button" class="fdJump" title="К текущему времени">Сейчас</button></div>'+
  '<div class="fdGroups"></div><div class="fdScroll" tabindex="0" aria-label="Расписание на ближайшие 24 часа"><div class="fdTrack"></div></div>';
 const groups=root.querySelector('.fdGroups'), scroller=root.querySelector('.fdScroll'), track=root.querySelector('.fdTrack');
 root.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  if(btn.classList.contains('fdJump'))scroller.scrollTo({top:0,left:0,behavior:'smooth'});
  else if(btn.dataset.fdId)focusView.select(btn.dataset.fdId);
 });
 groups.addEventListener('toggle',e=>{
  const name=e.target.dataset.fdGroup;
  if(name&&groups.contains(e.target))opened[name]=e.target.open;
 },true);

 // Assign lanes by visible height so even a one-minute event has a real click target.
 function lanes(items){
  items.sort((a,b)=>a.top-b.top||a.bottom-b.bottom);
  let ends=[],start=0;
  function finish(i){for(let j=start;j<i;j++)items[j].cols=ends.length;start=i;ends=[]}
  items.forEach((v,i)=>{
   if(ends.length&&ends.every(n=>n<=v.top))finish(i);
   let col=ends.findIndex(n=>n<=v.top);
   if(col<0)col=ends.length;
   v.col=col;
   ends[col]=v.bottom
  });
  finish(items.length)
 }
 function render(tasks,taskId){
  const now=Math.floor(Date.now()/minute)*minute, end=now+1440*minute;
  const date=key(new Date(now)), last=key(new Date(end-1)), midnight=local(addDays(date,1),0), first=local(date,0);
  const changed=taskId!==lastId;
  const extra=midnight<end?gap:0;
  const y=ts=>24+(ts-now)/minute*step+(ts>=midnight?extra:0);
  const past=[],done=[],all=[],items=[];
  for(const t of tasks){
   const spans=occurrences(t,[date,last]);
   if(t.done){
    if(Number.isFinite(t.completedAt)?key(new Date(t.completedAt))===date:spans.some(x=>x.date<=date&&x.until>=date))
     done.push({t,time:t.completedAt?clock(t.completedAt):'',at:t.completedAt||0});
    continue
   }
   for(const x of spans){
    if(x.all){all.push({t:x,time:x.date>date?'Завтра':'Сегодня',at:x.date});continue}
    const a=local(x.date,x.start), b=local(x.until,x.end);
    if(a>=end||b<=first)continue;
    if(b<=now){if(!x.google)past.push({t:x,time:clock(a),at:a});continue}
    const top=y(Math.max(a,now)),bottom=Math.max(top+27,y(Math.min(b,end)));
    items.push({t:x,top,bottom,time:clock(a)+' – '+clock(b)})
   }
  }
  lanes(items);
  const button=(v,css,style='')=>{
   const {t,time}=v,selected=t.id===taskId,label=t.title+(time?' · '+time:'');
   return '<button type="button" class="'+css+'" data-fd-id="'+esc(t.id)+'" aria-pressed="'+selected+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" style="'+style+'">'+
    '<span class="cut">'+esc(t.title)+'</span>'+(time?'<small>'+time+'</small>':'')+'</button>'
  };
  function fold(key,title,list){
   if(!list.length)return '';
   const active=list.some(v=>v.t.id===taskId);
   if(changed&&active)opened[key]=true;
   return '<details data-fd-group="'+key+'"'+(opened[key]?' open':'')+'><summary'+(active?' class="fdChosen"':'')+'>'+icon('chev')+title+' <span>'+list.length+'</span></summary>'+
    list.map(v=>button(v,'fdRow')).join('')+'</details>'
  }
  const rows=fold('past','Ранее сегодня',past.sort((a,b)=>a.at-b.at))+
   fold('done','Выполнено сегодня',done.sort((a,b)=>b.at-a.at))+
   fold('all','Весь день',all.sort((a,b)=>a.at.localeCompare(b.at)));
  if(rows!==lastHTML){
   const old=groups.scrollTop,focused=groups.contains(document.activeElement)?document.activeElement:null;
   const group=focused?.parentElement?.dataset.fdGroup;
   groups.innerHTML=lastHTML=rows;
   if(focused)groups.querySelector(focused.dataset.fdId?'[data-fd-id="'+CSS.escape(focused.dataset.fdId)+'"]':'details[data-fd-group="'+group+'"] summary')?.focus({preventScroll:true});
   groups.scrollTop=old
  }
  const lines=[];
  for(let ts=now+(60-new Date(now).getMinutes())*minute;ts<end;ts+=(60-new Date(ts).getMinutes())*minute){
   if(new Date(ts).getMinutes()!==0)continue;
   if(ts===midnight){
    lines.push('<div class="fdMidnight" style="top:'+(y(ts)-gap)+'px">Завтра</div>')
   }
   lines.push('<div class="fdHour" style="top:'+y(ts)+'px">'+(y(ts)-24>=19&&y(end)-y(ts)>=19?'<span>'+clock(ts)+'</span>':'')+'</div>')
  }
  const blocks=items.map(v=>{
   const w=100/v.cols,h=v.bottom-v.top-3;
   return button(v,'fdEvent'+(h<44?' fdShort':h>=61?' fdTall':''),'top:'+v.top+'px;height:'+h+'px;width:calc('+w+'% - 3px);left:'+(v.col*w)+'%')
  }).join('');
  const old=track.querySelector(':focus')?.dataset.fdId;
  const prevTop=scroller.scrollTop,prevLeft=scroller.scrollLeft;
  const widest=items.reduce((m,t)=>Math.max(m,t.cols),1);
  track.style.minWidth=widest*92+'px';
  track.style.height=items.reduce((height,v)=>Math.max(height,v.bottom+10),y(end)+20)+'px';
  track.innerHTML=lines.join('')+blocks+'<div class="fdNow"><span>'+clock(now)+'</span></div>'+
   '<div class="fdHour fdEnd" style="top:'+y(end)+'px"><span>'+clock(end)+'</span></div>';
  if(old)track.querySelector('[data-fd-id="'+CSS.escape(old)+'"]')?.focus({preventScroll:true});
  scroller.scrollTop=date===lastDay?prevTop:0;
  scroller.scrollLeft=prevLeft;
  lastId=taskId;lastDay=date
 }
 return {render}
})();
