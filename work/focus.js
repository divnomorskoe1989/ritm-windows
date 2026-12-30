const focusView=(()=>{
 const board=$('focusBoard'),picker=$('fcPicker'),config=$('fcConfig'),list=$('fcList');
 const periods=['work','rest','long','cycle'],names={work:'Фокус',rest:'Короткий перерыв',long:'Длинный перерыв'};
 const active=()=>!board.hidden;
 const all=()=>allTasks().filter(t=>!list.value||calendarLinks.matches(t.cat,list.value));
 const options=()=>'<option value="">Все списки</option>'+categories().map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name+(isGoogle(c.id)?' · Google':''))+'</option>').join('');
 let day=false,lastText='',totalMs=0,oldLists='',selection='';
 $('focusDay').querySelector('.fdJump').before(list);
 $('fcTicks').innerHTML=arr(60).map(i=>'<path transform="rotate('+i*6+' 180 180)" d="M180 21v'+(i%5?5:10)+'" stroke="'+(i%5?'#d8e6e3':'#94b9b1')+'" stroke-width="1.5" stroke-linecap="round"/>').join('');
 function open(){
  if(!active()){
   board.hidden=false;body.classList.add('focusing');
   $('calBtn').classList.remove('active');$('listBtn').classList.remove('active');
   if(agenda)selection=taskUI.list;
   oldLists='';day=!focusClock.state().taskId;
   readGoogle();
  }
  $('pomBtn').classList.add('active');refresh()
 }
 function close(){
  board.hidden=true;body.classList.remove('focusing');$('pomBtn').classList.remove('active');
  $('focusNotes').hidden=true;focusNotes.render(null);readGoogle()
 }
 function tab(showDay){
  day=showDay;
  refresh()
 }
 function select(id){
  if(id&&!allTasks().some(t=>t.id===id)){toast('Эта задача больше недоступна');return}
  if(picker.open)picker.close();
  focusClock.select(id)
 }
 function pick(){
  $('fcPickList').innerHTML=options();$('fcPickList').value=list.value;
  $('fcSearch').value='';drawPicker();picker.showModal();$('fcSearch').focus()
 }
 function drawPicker(){
  const q=$('fcSearch').value.toLocaleLowerCase('ru').trim(),cat=$('fcPickList').value;
  const now=Date.now(),a=today(),b=key(new Date(now+86400000)),cur=focusClock.state().taskId;
  const groups=[[],[],[],[]];
  for(const t of allTasks()){
   if(cat&&!calendarLinks.matches(t.cat,cat)||!t.title.toLocaleLowerCase('ru').includes(q))continue;
   const hit=occurrences(t,[a,b])[0];
   if(t.done){
    if(t.completedAt?key(new Date(t.completedAt))===a:hit&&hit.date<=a)groups[2].push(t)
   }else if(hit&&hit.date<=a)groups[0].push(hit);
   else if(hit&&(hit.all||new Date(hit.date+'T00:00:00').setMinutes(hit.start)<now+86400000))groups[1].push(hit);
   else if(q||cat)groups[3].push(t)
  }
  $('fcOptions').innerHTML=groups.map((g,i)=>!g.length?'':'<h3>'+['Сегодня','В ближайшие 24 часа · завтра','Выполнено сегодня','Другие даты'][i]+'</h3>'+g.sort((x,y)=>x.date.localeCompare(y.date)||Number(y.all)-Number(x.all)||x.start-y.start).map(t=>{
   const info=(i>1?fmt(t.date)+' · ':'')+(t.all?'Весь день':hm(t.start));
   return '<button data-choice="'+esc(t.id)+'" aria-pressed="'+(cur===t.id)+'"><i style="--fcColor:'+catOf(t.cat).color+'"></i><span>'+esc(t.title)+'</span><small>'+info+'</small></button>'
  }).join('')).join('')||'<p>Нет задач. Попробуйте другой список или поиск.</p>'
 }
 function filter(value){selection=value;list.value=value;refresh()}
 list.onchange=()=>filter(list.value);
 $('fcSearch').oninput=drawPicker;$('fcPickList').onchange=drawPicker;
 $('fcOptions').onclick=e=>{let b=e.target.closest('button[data-choice]');if(!b)return;filter($('fcPickList').value);select(b.dataset.choice);tab(false)};
 $('fcNone').onclick=()=>{select('');tab(true)};
 $('fcTaskTab').onclick=()=>tab(false);$('fcDayTab').onclick=()=>tab(true);
 $('fcChoose').onclick=pick;
 $('fcToggle').onclick=()=>focusClock.toggle();
 $('fcStop').onclick=()=>focusClock.stop();
 $('fcNext').onclick=()=>focusClock.skip();
 function configure(phase){
  for(const k of periods)$('fc-'+k).value=db.settings[k];
  $('fcWarn').hidden=true;config.showModal();$('fc-'+phase).focus();$('fc-'+phase).select()
 }
 $('fcForm').onsubmit=e=>{
  e.preventDefault();
  if(focusClock.configure(Object.fromEntries(periods.map(k=>[k,+$('fc-'+k).value]))))config.close();
  else{$('fcWarn').textContent='Укажите длительность больше уже прошедшего времени.';$('fcWarn').hidden=false}
 };
 $('fcQuick').onclick=e=>{const b=e.target.closest('[data-period]');if(b)configure(b.dataset.period)};
 $('fcSettings').onclick=$('fcDial').onclick=()=>configure(focusClock.state().phase);
 function paintClock(){
  if(!active())return;
  const s=focusClock.state(),secs=Math.ceil(s.ms/1000),time=pad(Math.floor(secs/60))+':'+pad(secs%60);
  $('fcRing').style.strokeDashoffset=String(100*(1-s.ms/s.total));
  if(lastText===time)return;
  lastText=time;$('fcTime').textContent=time;$('fcTime').classList.toggle('wide',time.length>5);
  const spent=Math.floor((totalMs+s.segmentMs)/1000);
  $('fcSpent').textContent=(spent>=3600?Math.floor(spent/3600)+' ч ':'')+Math.floor(spent/60)%60+' мин '+pad(spent%60)+' с'
 }
 function refresh(){
  if(!active())return;
  const s=focusClock.state(), t=allTasks().find(t=>t.id===s.taskId);
  const cats=options();
  if(oldLists!==cats){list.innerHTML=oldLists=cats;list.value=categories().some(c=>c.id===selection)?selection:''}
  $('fcTaskTab').setAttribute('aria-pressed',!day);$('fcDayTab').setAttribute('aria-pressed',day);
  $('focusNotes').hidden=day;$('focusDay').hidden=!day;
  const choose=$('fcChoose');
  choose.querySelector('.cut').textContent=t?.title||s.title||'Выбрать задачу';
  choose.title=t?.title||s.title||'Выбрать задачу';
  choose.style.setProperty('--fcColor',t?catOf(t.cat).color:'var(--accent)');
  $('fcPhase').textContent=s.paused?'Пауза · '+names[s.phase].toLowerCase():names[s.phase];
  $('fcToggle').innerHTML=icon(s.running?'pause':'play')+(s.running?'Пауза':s.paused?'Продолжить':s.phase==='work'?'Начать фокус':'Начать перерыв');
  $('fcStop').disabled=!s.running&&!s.paused;
  $('fcDots').innerHTML=arr(db.settings.cycle).map(i=>'<i class="'+(i<s.count?'filled':'')+'"></i>').join('');
  for(const b of $('fcQuick').children){
   b.querySelector('b').textContent=db.settings[b.dataset.period]+' мин';
   b.setAttribute('aria-pressed',s.phase===b.dataset.period)
  }
  const totals=focusClock.taskTotals(s.taskId);
  totalMs=totals.ms-s.segmentMs;
  $('fcStats').hidden=day||!t;
  $('fcCount').textContent=totals.pomos+' помодоро';
  $('fcStats').title='Завершённые интервалы с этой задачей и фактическое время работы за все дни';
  lastText='';paintClock();
  if(day)focusDay.render(all(),s.taskId);
  focusNotes.render(t||null)
 }
 document.addEventListener('keydown',e=>{
  if(!active()||document.querySelector('dialog[open]')||e.target.matches('input,textarea,select,[contenteditable]'))return;
  if(e.key==='Escape')$('calBtn').click();
  if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();focusClock.toggle()}
 });
 setInterval(()=>{if(active()&&day)focusDay.render(all(),focusClock.state().taskId)},30000);
 return {get active(){return active()},open,close,refresh,paintClock,pick,select,tab}
})();
