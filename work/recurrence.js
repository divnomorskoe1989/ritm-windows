// Edit only the subset we can round-trip. Keep other Google rules intact until explicitly replaced.
const recurrenceUI=(()=>{
 const box=document.createElement('fieldset');
 box.id='recurrenceBox';box.hidden=box.disabled=true;
 box.setAttribute('aria-labelledby','repeatLabel');
 box.innerHTML='<div class="repeatHead">'+
  '<label id="repeatLabel" for="repeatFreq">Повторять</label>'+
  '<select id="repeatFreq" aria-describedby="repeatHint">'+
   '<option value="">Не повторять</option><option value="keep">Как в Google</option>'+
   '<option value="DAILY">Ежедневно</option><option value="WEEKLY">Еженедельно</option>'+
   '<option value="MONTHLY">Ежемесячно</option><option value="YEARLY">Ежегодно</option>'+
  '</select></div>'+
  '<fieldset id="repeatOptions" aria-label="Расписание серии">'+
   '<div class="repeatLine"><label for="repeatInterval">Интервал</label>'+
    '<input type="number" id="repeatInterval" min="1" max="365" step="1" required aria-describedby="repeatUnit">'+
    '<span id="repeatUnit"></span></div>'+
   '<div id="repeatDays" role="group" aria-label="Дни недели"></div>'+
   '<div class="repeatEndLine"><label for="repeatEnd">Окончание</label>'+
    '<select id="repeatEnd"><option value="never">Бессрочно</option><option value="count">По числу встреч</option>'+
     '<option value="until">По дате</option></select>'+
    '<input type="number" id="repeatCount" aria-label="Всего встреч, включая первую" min="1" max="730" step="1" required>'+
    '<input type="date" id="repeatUntil" aria-label="Повторять по дату включительно" max="2199-12-31" required>'+
   '</div></fieldset>'+
  '<div id="repeatHint" aria-live="polite"></div>'+
  '<small id="repeatWarning" role="alert"></small>';
 $('hours').after(box);
 const freq=$('repeatFreq'),interval=$('repeatInterval'),end=$('repeatEnd'),count=$('repeatCount'),until=$('repeatUntil');
 const date=$('date'),all=$('all'),days=$('repeatDays'),hint=$('repeatHint'),warning=$('repeatWarning');
 const codes=['MO','TU','WE','TH','FR','SA','SU'],labels=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
 const units={DAILY:['день','дня','дней'],WEEKLY:['неделя','недели','недель'],
  MONTHLY:['месяц','месяца','месяцев'],YEARLY:['год','года','лет']};
 const plural=new Intl.PluralRules('ru');
 const word=(n,forms)=>forms[({one:0,few:1})[plural.select(n)]??2];
 const startDay=()=>codes[weekday(date.value)];
 const mark=()=>{for(const b of days.children)b.setAttribute('aria-pressed',String(selected.has(b.dataset.day)))};
 let selected=new Set(),followStart=true,allowed=false,baseline='',original=[],complex=false,originalAll=false;
 codes.forEach((code,i)=>{
  const b=document.createElement('button');b.type='button';b.dataset.day=code;b.textContent=labels[i];
  b.onclick=()=>{
   if(selected.has(code))selected.delete(code);else selected.add(code);
   followStart=false;refresh()
  };
  days.append(b)
 });
 const dayString=d=>d.replace(/-/g,'');
 function encodeUntil(d){
  if(!d)return '';
  if(all.checked)return dayString(d);
  return new Date(d+'T23:59:59').toISOString().replace(/[-:]/g,'').replace('.000Z','Z')
 }
 function decodeUntil(value){
  if(!/^\d{8}(?:T\d{6}Z)?$/.test(value))return '';
  const d=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8);
  if(!Number.isFinite(dateObj(d).getTime())||key(dateObj(d))!==d)return '';
  if(value.length===8)return d;
  const time=new Date(d+value.slice(8,11)+':'+value.slice(11,13)+':'+value.slice(13));
  return Number.isFinite(time.getTime())?key(time):''
 }
 function unpack(raw){
  const parts={};
  if(!raw?.startsWith('RRULE:'))return parts;
  for(const entry of raw.slice(6).split(';')){
   const [key,value]=entry.split('=');
   if(!/^[A-Z]+$/.test(key)||!value||key in parts||entry!==key+'='+value)return {};
   parts[key]=value
  }
  return parts
 }
 function supported(r){
  if(original.length!==1||!Object.hasOwn(units,r.FREQ)||
     Object.keys(r).some(k=>!['FREQ','INTERVAL','BYDAY','COUNT','UNTIL'].includes(k)))return false;
  if(r.INTERVAL&&(!/^[1-9]\d*$/.test(r.INTERVAL)||+r.INTERVAL>365))return false;
  if(r.COUNT&&(r.UNTIL||!/^[1-9]\d*$/.test(r.COUNT)||+r.COUNT>730))return false;
  if(r.UNTIL){
   const last=decodeUntil(r.UNTIL);
   if(!last||last>'2199-12-31'||last<date.value||originalAll!==(r.UNTIL.length===8))return false
  }
  return !r.BYDAY||r.FREQ==='WEEKLY'&&r.BYDAY.split(',').every(d=>codes.includes(d))&&r.BYDAY.split(',').includes(startDay())
 }
 function describeDays(list){
  return list.map(code=>{
   const i=codes.indexOf(code.slice(-2));
   const prefix=code.slice(0,-2);
   return i<0?code:(prefix==='-1'?'последний ':prefix?prefix+'-й ':'')+labels[i].toLowerCase()
  }).join(', ')
 }
 function summary(){
  if(box.hidden||!freq.value)return '';
  const keep=freq.value==='keep';
  const r=keep?unpack(original.find(s=>s.startsWith('RRULE:'))):unpack(rule());
  const n=Number(r.INTERVAL||1);
  const freqLabel=[...freq.options].find(o=>o.value===r.FREQ)?.textContent||'Правило Google';
  const parts=[n===1||!Number.isFinite(n)||!Object.hasOwn(units,r.FREQ)?freqLabel:'Интервал '+n+' '+word(n,units[r.FREQ])];
  if(r.BYMONTH)parts.push('месяцы '+r.BYMONTH);
  if(r.BYDAY)parts.push(describeDays(r.BYDAY.split(',')));
  if(r.BYSETPOS)parts.push(r.BYSETPOS==='-1'?'последнее совпадение':'позиции '+r.BYSETPOS);
  if(r.BYMONTHDAY)parts.push('числа месяца '+r.BYMONTHDAY);
  if(!keep&&date.value){
   if(r.FREQ==='MONTHLY')parts.push(+date.value.slice(-2)+'-го числа');
   if(r.FREQ==='YEARLY')parts.push(fmt(date.value,{day:'numeric',month:'long'}))
  }
  if(r.COUNT&&Number.isFinite(+r.COUNT))parts.push('всего '+r.COUNT+' '+word(+r.COUNT,['встреча','встречи','встреч']));
  else if(r.UNTIL&&decodeUntil(r.UNTIL))parts.push('по '+fmt(decodeUntil(r.UNTIL),{day:'numeric',month:'long',year:'numeric'}));
  else if(!keep&&end.value==='never')parts.push('без окончания');
  if(keep&&original.some(s=>s.startsWith('EXDATE')))parts.push('есть исключения');
  if(keep&&original.some(s=>s.startsWith('RDATE')))parts.push('есть дополнительные даты');
  return parts.join(' · ')
 }
 function rule(){
  if(!freq.value||freq.value==='keep')return freq.value;
  let r='RRULE:FREQ='+freq.value+';INTERVAL='+interval.valueAsNumber;
  if(freq.value==='WEEKLY')r+=';BYDAY='+codes.filter(d=>selected.has(d)).join(',');
  if(end.value==='count')r+=';COUNT='+count.valueAsNumber;
  if(end.value==='until')r+=';UNTIL='+encodeUntil(until.value);
  return r
 }
 function changed(){return !box.hidden&&rule()!==baseline}
 function problem(){
  if(freq.value==='keep'&&all.checked!==originalAll&&original.some(s=>s.includes('UNTIL=')))
   return 'Выберите новое правило повторения или верните прежний тип времени.';
  if(freq.value==='WEEKLY'&&date.value&&!selected.has(startDay()))
   return 'Отметьте день начала серии ('+labels[codes.indexOf(startDay())]+') или измените дату начала.';
  return ''
 }
 function display(){
  const visible=!!freq.value&&freq.value!=='keep';
  $('repeatOptions').hidden=$('repeatOptions').disabled=!visible;
  count.hidden=count.disabled=end.value!=='count';
  until.hidden=until.disabled=end.value!=='until';
  until.min=date.value;
  days.hidden=freq.value!=='WEEKLY';
  if(followStart&&date.value)selected=new Set([startDay()]);
  mark();
  if(visible)$('repeatUnit').textContent=word(interval.valueAsNumber,units[freq.value]);
  const extra=[];
  if(complex)extra.push(visible?'Новое расписание заменит сложное правило Google.':'Выберите другой вариант только для замены правила Google.');
  if(freq.value==='MONTHLY'&&+date.value.slice(-2)>28)extra.push('Месяцы без этого числа будут пропущены.');
  if(freq.value==='YEARLY'&&date.value.endsWith('-02-29'))extra.push('Только в високосные годы.');
  hint.textContent=[summary(),...extra].filter(Boolean).join('. ');
  hint.hidden=!hint.textContent;
  warning.textContent=problem();warning.hidden=!warning.textContent
 }
 function refresh(){display();meeting.refreshSave()}
 box.oninput=refresh;
 box.onchange=refresh;
 date.addEventListener('input',()=>{if(!box.hidden)refresh()});
 all.addEventListener('change',()=>{if(!box.hidden)refresh()});
 function init(t){
  box.disabled=box.hidden=true;
  allowed=!t?.google||!!t.canEditMeeting&&!t.details?.recurringEventId;
  originalAll=all.checked;
  original=t?.details?.recurrence||[];
  const master=!!t?.seriesMaster||original.length>0;
  const r=unpack(original[0]);
  complex=master&&!supported(r);
  const emptyOpt=freq.querySelector('option[value=""]'),keepOpt=freq.querySelector('option[value="keep"]');
  emptyOpt.hidden=emptyOpt.disabled=master;
  keepOpt.hidden=keepOpt.disabled=!complex;
  freq.value=complex?'keep':master?r.FREQ:'';
  interval.value=complex?1:r.INTERVAL||1;
  followStart=complex||!r.BYDAY;
  selected=new Set(followStart?[startDay()]:r.BYDAY.split(','));
  end.value=complex?'never':r.COUNT?'count':r.UNTIL?'until':'never';
  count.value=complex?8:r.COUNT||8;
  until.value=!complex&&r.UNTIL?decodeUntil(r.UNTIL):date.value?addDays(date.value,28):'';
  baseline=rule()
 }
 function show(g){
  box.disabled=box.hidden=!g||!allowed;
  if(!box.hidden)display()
 }
 function collect(){
  if(box.hidden)return;
  if(problem()){
   display();
   (freq.value==='WEEKLY'?days.querySelector('[data-day="'+startDay()+'"]'):freq).focus();
   return null
  }
  if(!changed())return;
  for(const field of [interval,count,until])if(!field.reportValidity())return null;
  return [rule()]
 }
 return {init,show,collect,changed,summary}
})();
