// Google stores reminders on this user's copy of an event. Omit untouched overrides.
const meetingReminders=(()=>{
 const box=document.createElement('fieldset');
 box.id='meetingReminders';box.hidden=box.disabled=true;
 box.setAttribute('aria-labelledby','meetingReminderLabel');
 box.innerHTML=`
  <div class="mrHead">
   <label id="meetingReminderLabel" for="meetingReminderMode">Напомнить мне</label>
   <select id="meetingReminderMode" aria-describedby="meetingReminderHint">
    <option value="default">Как в календаре</option>
    <option value="custom">Своё время</option>
    <option value="none">Не напоминать</option>
   </select>
  </div>
  <div id="meetingReminderHint"></div>
  <fieldset id="meetingReminderCustom" aria-label="Напоминания до начала">
   <div id="meetingReminderRows"></div>
   <button id="meetingReminderAdd" type="button">${icon('plus')}Добавить напоминание</button>
  </fieldset>`;
 $('taskAccess').after(box);
 const mode=$('meetingReminderMode'),hint=$('meetingReminderHint'),custom=$('meetingReminderCustom'),
  rows=$('meetingReminderRows'),add=$('meetingReminderAdd');
 let allowed=false,initial='';
 const defaults=()=>calendarList.find(c=>c.cat===$('category').value)?.defaultReminders||[];
 const key=r=>r.method+'-'+r.minutes;
 const signature=r=>r.useDefault?'default':r.overrides.map(key).sort().join(',');
 function read(){
  if(mode.value==='default')return {useDefault:true};
  const overrides=mode.value==='none'?[]:Array.from(rows.children,row=>{
   const [method,n,unit]=row.children;
   return {method:method.value,minutes:n.valueAsNumber*Number(unit.value)}
  });
  return {useDefault:false,overrides}
 }
 function changed(){return !box.hidden&&signature(read())!==initial}
 function collect(){
  if(!changed())return;
  const value=read(),seen=new Set();
  for(const [index,r] of (value.overrides||[]).entries()){
   const input=rows.children[index].children[1];
   if(seen.has(key(r)))input.setCustomValidity('Такое напоминание уже есть. Укажите другое время или способ.');
   if(!input.reportValidity())return null;
   seen.add(key(r))
  }
  return value
 }
 function append({method,minutes}){
  const row=document.createElement('div');row.className='mrRow';
  row.innerHTML=`
   <select aria-label="Способ напоминания"><option value="popup">Уведомление</option><option value="email">Почта</option></select>
   <input type="number" aria-label="Время до начала" min="0" step="1" required>
   <select aria-label="Единицы времени"><option value="1">мин.</option><option value="60">ч.</option><option value="1440">дн.</option></select>
   <button type="button" class="icon danger" title="Убрать напоминание" aria-label="Убрать напоминание">${icon('x')}</button>`;
  const [delivery,n,unit,remove]=row.children;
  delivery.value=method;
  const step=minutes&&[1440,60].find(k=>minutes%k===0)||1;
  unit.value=step;n.value=minutes/step;
  const limit=()=>{n.max=40320/Number(unit.value)};
  limit();unit.onchange=limit;
  remove.onclick=()=>{
   row.remove();
   if(!rows.childElementCount)mode.value='none';
   refresh();
   (custom.hidden?mode:add).focus()
  };
  rows.append(row);return n
 }
 function describe({method,minutes:n}){
  const when=n===0?'в начале':n%1440===0?'за '+n/1440+' дн.':n%60===0?'за '+n/60+' ч.':'за '+n+' мин.';
  return (method==='email'?'Почта':'Уведомление')+' '+when
 }
 function display(){
  custom.hidden=custom.disabled=mode.value!=='custom';
  add.hidden=rows.childElementCount>=5;
  hint.textContent=mode.value==='default'?(defaults().map(describe).join(' · ')||'В календаре нет напоминаний.') :
   mode.value==='none'?'Только для вас. У гостей свои настройки.':'До начала встречи · 0 — в момент начала. Только для вас.'
 }
 function refresh(){
  for(const n of rows.querySelectorAll('input'))n.setCustomValidity('');
  display();meeting.refreshSave()
 }
 mode.onchange=()=>{
  if(mode.value==='custom'&&!rows.childElementCount){
   const values=defaults();
   if(values.length)values.forEach(append);
   else append({method:'popup',minutes:10})
  }
  refresh()
 };
 rows.oninput=refresh;
 add.onclick=()=>{
  if(rows.childElementCount>=5)return;
  const used=new Set(read().overrides.map(key));
  const minutes=[10,30,60,1440,5].find(n=>!used.has('popup-'+n));
  const n=append({method:'popup',minutes});
  refresh();n.select()
 };
 function init(t){
  box.disabled=box.hidden=true;
  allowed=!t?.google||!!t.canRemind;
  const original=t?.google?t.details?.reminders:null;
  const own=original?.overrides||[];
  mode.value=!original||original.useDefault?'default':own.length?'custom':'none';
  rows.replaceChildren();
  if(mode.value==='custom')own.forEach(append);
  initial=signature(read())
 }
 function show(g){
  box.disabled=box.hidden=!g||!allowed;
  if(!box.hidden)display()
 }
 return {init,show,changed,collect}
})();
