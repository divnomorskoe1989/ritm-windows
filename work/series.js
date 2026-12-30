// A series is edited from its master, never by replaying the edit on every occurrence.
const seriesUI=(()=>{
 const bar=$('seriesBar'),dialog=$('cancelMeetingDialog'),cancel=$('cancelMeeting');
 const isRepeat=t=>!!(t?.seriesMaster||t?.details?.recurringEventId);
 const idOf=t=>({id:t.gid,etag:t.etag});
 const scope=t=>t?.following?'following':t?.seriesMaster?'all':'one';
 const split=t=>!!t?.following&&!t.series.first;
 const since=t=>fmt(t.date,{day:'numeric',month:'long',year:'numeric'})+(t.all?'':' в '+hm(t.start));
 function impact(t){
  if(!split(t))return '';
  const parts=[];
  if(t.series.exceptions)parts.push('Индивидуальные изменения встреч с этой даты будут сброшены ('+t.series.exceptions+').');
  if(t.series.cancelled)parts.push('Отменённые ранее встречи с этой даты могут появиться снова ('+t.series.cancelled+').');
  return parts.join(' ')
 }
 function rights(t){
  const c=destination(t,true);
  if(!c.canWrite||!t.canEditMeeting||t.details.attendeesOmitted||t.ritmTaskId)
   throw Error('Нет доступа к изменению встречи. Обновите календарь.');
  return c
 }
 function show(t){
  const repeated=isRepeat(t),master=!!t?.seriesMaster;
  bar.hidden=!repeated;
  $('seriesScope').hidden=!t?.canEditMeeting;
  $('oneEvent').setAttribute('aria-pressed',String(scope(t)==='one'));
  $('followingEvents').setAttribute('aria-pressed',String(scope(t)==='following'));
  $('allEvents').setAttribute('aria-pressed',String(scope(t)==='all'));
  $('eventFrom').textContent=split(t)?'Начало новой серии':master?'Начало серии':'Дата начала';
  $('eventTo').textContent=master?'Конец первой встречи':'Дата окончания';
  $('seriesInfo').textContent=split(t)?'С '+since(t)+' по исходному расписанию. Более ранние встречи сохранятся.':
    master?(t.following?'С '+since(t)+'. Это первая встреча. Действие затронет всю серию.':'Открыто расписание с первой даты. Правки затронут всю серию, включая прошедшие встречи.')+
    (t.series.exceptions?' Отдельно изменённые даты могут сохранить свои настройки.':''):
    t?.canEditMeeting?'Правки и отмена затронут только выбранную дату.':'Это отдельная дата серии.';
  const allow=t?.google&&t.canEditMeeting&&!t.details.attendeesOmitted&&!t.ritmTaskId;
  cancel.hidden=!allow||!repeated&&!meeting.participants().length;
  cancel.innerHTML=icon('x')+(split(t)?'Отменить с этой даты':master?'Отменить серию':'Отменить встречу');
  if(!cancel.hidden)$('del').hidden=true
 }
 function busy(flag){
  busyEditor(flag);$('taskform').inert=flag;
  $('edit').setAttribute('aria-busy',String(flag))
 }
 async function switchScope(target){
  const t=editing;
  if(!t?.canEditMeeting||!isRepeat(t)||target===scope(t)||$('taskform').inert)return;
  const instance=t.instance||t,following=target==='following';
  async function load(){
   if(editing!==t||!$('edit').open)return;
   if(target==='one'){edit(instance);return}
   let next;
   busy(true);$('seriesInfo').textContent='Загружаем расписание и проверяем гостей серии…';
   try{
    const c=rights(instance);
    const {series}=await googleRequest(following?'gFollowingPreview':'gSeriesPreview',{calendarId:c.calendarId,event:idOf(instance)});
    rights(instance);
    if(!series?.event?.canEditMeeting||series.event.id!==instance.details.recurringEventId||series.id!==series.event.id||
       following&&(typeof series.boundary!=='string'||!series.boundary||typeof series.first!=='boolean')||
       !series.event.details?.recurrence?.length||series.event.etag!==series.etag||!Array.isArray(series.guests))
      throw Error('Google не вернул данные серии. Откройте встречу заново.');
    const {event,...meta}=series;
    next={...googleTask(event,c),seriesMaster:true,following,series:meta,instance};
   }catch(e){show(t);ask('Не удалось открыть серию',e.message,()=>readGoogle())}
   finally{busy(false)}
   if(next&&editing===t&&$('edit').open)edit(next)
  }
  if(meeting.dirty(t))ask('Переключить область правки?', 'Несохранённые изменения в карточке будут сброшены.',load);
  else await load()
 }
 $('oneEvent').onclick=()=>switchScope('one');
 $('followingEvents').onclick=()=>switchScope('following');
 $('allEvents').onclick=()=>switchScope('all');
 function envelope(t){
  const {id,etag,versions,guests}=t.series;
  const request={...idOf(t.instance),series:{id,etag,versions},guests,seriesConfirmed:true};
  if(t.following){
   request.followingConfirmed=true;
   request.series.boundary=t.series.boundary
  }
  return request
 }
 async function confirm(t,emails){
  const master=t.seriesMaster,c=rights(t);
  $('cancelTitle').textContent=split(t)?'Отменить эту и все последующие встречи?':master?'Отменить всю серию?':isRepeat(t)?'Отменить только эту встречу?':'Отменить встречу?';
  const [name,time,calendar]=$('cancelSummary').children;
  name.textContent=t.title;
  time.textContent=(split(t)?'С '+since(t):(master?'Первая встреча · ':'')+meeting.period(t))+(t.all?'':' · '+Intl.DateTimeFormat().resolvedOptions().timeZone);
  calendar.textContent=c.name;
  $('cancelGuests').hidden=!emails.length;
  $('cancelGuests').firstElementChild.textContent='Уведомление об отмене · '+emails.length;
  $('cancelGuests').lastElementChild.textContent=emails.join('\n');
  const info=[];
  if(split(t))info.push('Начиная с этой даты встречи исчезнут из календаря. Более ранние встречи сохранятся. Для перенесённых встреч учитывается исходная дата.');
  else if(master)info.push('Из календаря исчезнут все даты серии, включая прошедшие и изменённые отдельно.');
  else if(isRepeat(t))info.push('Остальные встречи серии сохранятся.');
  if(emails.length)info.push('Google получит запрос отправить всем гостям письма об отмене.');
  else info.push('У этой '+(master?'серии':'встречи')+' нет гостей.');
  if(meeting.dirty(t))info.push('Несохранённые правки не применятся.');
  if(meeting.currentNote(split(t)?t.instance:t))info.push('Личная заметка выбранной встречи будет удалена.');
  if((split(t)?t.instance:t).mapRef)info.push('Тема останется на карте.');
  $('cancelImpact').textContent=info.join(' ');
  $('confirmCancelMeeting').textContent=emails.length?'Отменить и уведомить':split(t)?'Отменить с этой даты':master?'Отменить серию':'Отменить встречу';
  dialog.returnValue='back';
  return new Promise(resolve=>{
   dialog.addEventListener('close',()=>{
    for(const el of [name,time,calendar,$('cancelGuests').lastElementChild])el.textContent='';
    resolve(dialog.returnValue==='confirm')
   },{once:true});
   dialog.showModal()
  })
 }
 // Scope follows the original slot, even when an exception was moved across the cutoff.
 function cancelled(t,x){
  if(x.calendarId!==t.calendarId)return false;
  if(x.gid===t.gid)return !split(t);
  if(!t.seriesMaster||x.details?.recurringEventId!==t.gid)return false;
  if(!split(t)||x.gid===t.instance.gid)return true;
  const original=x.details.originalStartTime;
  if(t.all)return !!original?.date&&original.date>=t.date;
  return Date.parse(original?.dateTime)>=Date.parse(t.series.boundary)
 }
 cancel.onclick=async()=>{
  const t=editing;
  if(!t?.google||cancel.hidden||cancel.disabled||dialog.open)return;
  const recipients=t.seriesMaster?t.series.guests:meeting.participants();
  try{
   if(!await confirm(t,recipients)||editing!==t||!$('edit').open)return;
   const c=rights(t);
   busy(true);
   const payload=t.seriesMaster?envelope(t):{...idOf(t),guests:recipients};
   const cmd=t.following?'gCancelFollowing':t.seriesMaster?'gCancelSeries':recipients.length?'gCancelMeeting':'gDelete';
   const reply=await googleRequest(cmd,{calendarId:c.calendarId,event:{...payload,cancelConfirmed:true}});
   if(reply.cmd!==cmd)throw Error('Проверьте результат в Google Календаре.');
  }catch(e){
   ask('Не удалось подтвердить отмену',e.message,()=>readGoogle());return
  }finally{busy(false)}
  ++seq;
  const matches=x=>cancelled(t,x);
  const items=new Map([t,t.instance,...remote].filter(x=>x&&matches(x)).map(x=>[x.gid,x]));
  for(const entry of items.values()){
   if(entry.mapRef)mindUI.unlink(entry);
   meeting.saveNote(entry,'')
  }
  remote=remote.filter(x=>!matches(x));
  $('edit').close();render();readGoogle();
  toast((split(t)?'Встречи с '+since(t)+' отменены.':t.seriesMaster?'Серия отменена.':'Встреча отменена.')+(recipients.length?' Запрос на уведомление гостей передан Google.':''))
 };
 return {show,envelope,split,since,impact}
})();
