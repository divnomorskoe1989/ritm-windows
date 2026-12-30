// Confirm changes to shared fields before sending updates to attendees.
const meeting=(()=>{
 const guests=$('guestEmails'), kind=$('videoKind'), url=$('videoUrl');
 const cleanUrl=value=>{
  if(!value||!/^(https:\/\/)[^\s\\]+$/i.test(value))return '';
  try{const u=new URL(value);return u.hostname&&!u.username&&!u.password?u.href:''}catch{return ''}
 };
 // Event fields belong to the Google view only. Keep names, addresses and links out of the draft.
 const element=(tag,cls='',text='')=>{
  const el=document.createElement(tag);el.className=cls;el.textContent=text;return el
 };
 const people=element('section','evDetails'),more=element('section','evDetails');
 people.id='eventPeople';more.id='eventMore';people.hidden=more.hidden=true;
 $('inviteHint').after(people);$('taskAccess').after(more);
 function copyAction(row,text,label){
  const btn=element('button','icon evCopy');btn.type='button';
  btn.setAttribute('aria-label',btn.title=label);btn.innerHTML=icon('copy');
  btn.onclick=async()=>{
   try{
    await navigator.clipboard.writeText(text);
    btn.innerHTML=icon('check');btn.title='Скопировано';
    setTimeout(()=>{btn.innerHTML=icon('copy');btn.title=label},1700)
   }catch{
    let field=row.querySelector('.evClipboard');
    if(!field){
     field=element('input','evClipboard');field.readOnly=true;field.value=text;
     field.setAttribute('aria-label','Нажмите Ctrl+C для копирования');row.append(field)
    }
    field.select()
   }
  };
  row.append(btn)
 }
 function detail(box,title,value,copy='',sub=''){
  if(!value)return;
  const row=element('div','evLine'),body=element('div','evBody');
  if(title)body.append(element('small','',title));
  body.append(element('bdi','',value));
  if(sub)body.append(element('small','',sub));
  row.append(body);if(copy)copyAction(row,copy,'Копировать · '+(title||value));
  box.append(row);return row
 }
 function fold(box,title){
  const section=element('details'),body=element('div','evFold');
  section.append(element('summary','',title),body);box.append(section);return body
 }
 function isMe(p){
  // Google "self" refers to the current calendar, which may be someone else's subscription.
  const primary=calendarList.find(c=>c.primary)?.id?.toLowerCase();
  return primary&&(p.email?.toLowerCase()===primary||p.self&&editing.calendarId?.toLowerCase()===primary)
 }
 function person(box,title,p){
  if(!p)return;
  const email=p.email||'',name=p.displayName||'';
  const me=isMe(p);
  const row=detail(box,title,name||email||(me?'Вы':'Адрес скрыт'),email,name&&email&&name!==email?email:'');
  if(me&&(name||email))row.querySelector('bdi').append(element('span','evSelf','Вы'));
  return row
 }
 const response={accepted:'Участвует',declined:'Не участвует',tentative:'Возможно',needsAction:'Нет ответа'};
 // Keep proposed removals separate from the server snapshot until the dialog is confirmed.
 const removed=new Set();
 const keyOf=email=>(email||'').trim().toLowerCase();
 function protectedGuest(p,d){
  return p.self||p.organizer||!p.email||keyOf(p.email)===keyOf(d.organizer?.email)
 }
 function participants(t=editing){
  const d=t.details;
  return (d.attendees||[]).filter(p=>!protectedGuest(p,d)).map(p=>p.email)
 }
 function existingGuests(){
  if(!editing?.canEditMeeting)return [];
  const d=editing.details;
  return [d.organizer?.email,...(d.attendees||[]).map(p=>p.email)].filter(Boolean)
 }
 function removalAction(row,p){
  const btn=element('button','icon removeGuest');btn.type='button';
  const email=keyOf(p.email);
  const paint=()=>{
   const out=removed.has(email);
   row.classList.toggle('guestOut',out);
   btn.setAttribute('aria-label',btn.title=(out?'Вернуть гостя · ':'Убрать гостя · ')+p.email);
   btn.classList.toggle('icon',!out);
   if(out){btn.textContent='Вернуть';btn.removeAttribute('data-remove-guest')}
   else{btn.innerHTML=icon('x');btn.dataset.removeGuest=''}
  };
  btn.onclick=()=>{
   if(removed.has(email))removed.delete(email);else removed.add(email);
   guests.setCustomValidity('');paint();refreshSave()
  };
  paint();row.append(btn)
 }
 // Textareas normalize CRLF on input. Never rewrite a rich Google description on that basis.
 const invitationValue=text=>(text||'').replace(/\r\n?/g,'\n').trimEnd();
 const changedInvitation=t=>invitationValue($('invitationText').value)!==invitationValue(t.invitationText);
 function dirty(t,includeNote=true){
  return removed.size>0||!!guests.value.trim()||meetingReminders.changed()||recurrenceUI.changed()||
   includeNote&&$('privateNote').value!==currentNote(t)||changedInvitation(t)||$('name').value!==t.title||
   $('date').value!==t.date||$('until').value!==t.until||$('all').checked!==t.all||
   !t.all&&($('start').value!==hm(t.start)||$('end').value!==hm(t.end%1440))
 }
 function refreshSave(){
  if(!$('edit').open&&!editing?.google)return;
  if(!editing?.google){
   $('save').textContent=active&&isGoogle($('category').value)&&guests.value.trim()?'Проверить приглашение':'Сохранить';
   return
  }
  const t=editing;
  const shared=t.canEditMeeting&&(t.seriesMaster&&dirty(t,false)||recurrenceUI.changed()||guests.value.trim()||removed.size||participants().length&&(
   changedInvitation(t)||$('name').value.trim()!==t.title.trim()||$('date').value!==t.date||$('until').value!==t.until||
   $('all').checked!==t.all||!t.all&&($('start').value!==hm(t.start)||$('end').value!==hm(t.end%1440))));
  $('save').textContent=shared?'Проверить изменения':t.readOnly&&!t.canEditMeeting&&!meetingReminders.changed()?'Сохранить заметку':'Сохранить'
 }
 for(const id of ['name','date','until','start','end'])$(id).addEventListener('input',refreshSave);
 $('invitationText').oninput=()=>{$('invitationText').setCustomValidity('');refreshSave()};
 function period(t){
  const day=d=>fmt(d,{day:'numeric',month:'long',year:'numeric'});
  return day(t.date)+(t.all?'':' · '+hm(t.start))+(t.date!==t.until?' — '+day(t.until):'')+
   (t.all?' · весь день':(t.date===t.until?' – ':' · ')+hm(t.end))
 }
 function confirmChanges(x,update,added,dropped,kept,original=editing){
  const dialog=$('updateDialog'),summary=$('updateSummary'),groups=$('updateGroups');
  summary.replaceChildren();groups.replaceChildren();
  const split=seriesUI.split(original),whole=original.seriesMaster&&!split;
  const notify=!!(added.length||dropped.length||kept.length||original.series?.guests.length);
  $('updateTitle').textContent=split?'Изменить эту и все последующие встречи?':whole?'Изменить всю серию?':notify?'Отправить изменения?':'Создать серию встреч?';
  $('confirmUpdate').textContent=notify?'Сохранить и отправить':split?'Изменить с этой даты':whole?'Изменить серию':'Создать серию';
  dialog.querySelector('p').textContent=(whole?'Изменятся и прошедшие даты. Отдельно изменённые встречи могут сохранить свои настройки. ':'')+
   (notify?(split?'Гостям могут прийти отдельные письма об изменении прежней серии и приглашении в новую. ':'Google отправит уведомления гостям. ')+'Личную заметку и напоминания они не увидят.':'Гостей нет. Письма отправляться не будут.');
  if(split){
   summary.append(element('small','','С '+seriesUI.since(original)+' по исходному расписанию. Более ранние встречи сохранятся.'));
   summary.append(element('strong','','Продолжение станет отдельной серией.'));
   const impact=seriesUI.impact(original);
   if(impact)summary.append(element('small','scopeWarning',impact));
   if(original.series.newMeet)summary.append(element('small','scopeWarning','Для продолжения Google создаст новую ссылку Meet.'));
  }
  if(update.titleChanged)summary.append(element('del','',original.title));
  summary.append(element('strong','',x.title));
  if(update.timeChanged)summary.append(element('del','',period(original)));
  summary.append(element('span','',period(x)+(x.all?'':' · '+Intl.DateTimeFormat().resolvedOptions().timeZone)));
  summary.append(element('small','',catOf(x.cat).name+(original.details.recurringEventId?' · Только эта встреча серии':'')));
  if(original.seriesMaster||update.recurrence)summary.append(element('strong','',recurrenceUI.summary()||(split?'С выбранной даты':'Вся серия')));
  if(update.invitationText!==undefined){
   const text=element('div','',update.invitationText||'Описание будет удалено');
   text.id='updateInvitation';
   Object.assign(text.style,{whiteSpace:'pre-wrap',maxHeight:'16vh',overflow:'auto'});
   summary.append(element('small','','Текст приглашения'),text);
   if(original.details.richDescription&&update.invitationText)summary.append(element('small','','Форматирование и встроенные ссылки будут заменены обычным текстом.'));
  }
  const others=(original.series?.guests||[]).filter(mail=>![...added,...kept,...dropped].some(s=>keyOf(s)===keyOf(mail)));
  for(const [label,addresses,cls] of [['Гости отдельных дат',others,'kept'],['Приглашение',added,'new'],[split?'Приглашение в новую серию':'Обновление',kept,'kept'],[split?'Без приглашения в новую серию':'Отмена участия',dropped,'out']]){
   if(!addresses.length)continue;
   const box=element('section',cls);
   box.append(element('strong','',label+' · '+addresses.length),element('div','',addresses.join('\n')));
   groups.append(box)
  }
  dialog.returnValue='cancel';
  return new Promise(resolve=>{
   dialog.addEventListener('close',()=>{
    summary.replaceChildren();groups.replaceChildren();resolve(dialog.returnValue==='send')
   },{once:true});
   dialog.showModal()
  })
 }
 async function changeEvent(t,change){
  const next={...t,...change};
  const timeChanged=['date','until','start','end','all'].some(k=>next[k]!==t[k]);
  if(timeChanged&&!next.all&&(!validClockTime(next.date,next.start)||!validClockTime(next.until,next.end)))
   throw Error('Такого времени нет из-за перевода часов. Выберите другое время.');
  if(t.canEditMeeting){
   const guests=participants(t);
   next.update={meetingUpdate:true,titleChanged:next.title!==t.title,timeChanged,guests,inviteConfirmed:false};
   if(guests.length){
    if(!await confirmChanges(next,next.update,[],[],guests,t))return false;
    next.update.inviteConfirmed=true
   }
  }
  await writeGoogle(next,false);
  if(next.update?.inviteConfirmed)toast('Встреча изменена. Запрос на рассылку передан Google.');
  return true
 }
 function validClockTime(date,value){return minutes(new Date(iso(date,value)))===value%1440}
 async function revise(x){
  const t=editing,base={gid:t.gid,calendarId:t.calendarId,canEditMeeting:t.canEditMeeting,canRemind:t.canRemind,readOnly:t.readOnly};
  const reminders=meetingReminders.collect();
  if(reminders===null)return null;
  const titleChanged=x.title!==t.title.trim(),timeChanged=['date','until','all'].some(k=>x[k]!==t[k])||
   !x.all&&(x.start!==t.start||x.end!==t.end);
  if(!t.canEditMeeting){
   if(reminders)return {...base,personalReminders:reminders};
   return t.readOnly||!titleChanged&&!timeChanged?{localOnly:true}:base
  }
  if(timeChanged&&!x.all){
   for(const [date,value,field] of [[x.date,x.start,'start'],[x.until,x.end,'end']]){
    if(!validClockTime(date,value)){
     invalid(field,'Такого времени нет из-за перевода часов. Выберите другое время.');return null
    }
   }
  }
  const entered=addresses(guests.value);
  if(!entered){invalid('guestEmails','Проверьте адреса гостей. Разделяйте их запятыми.');return null}
  const before=participants(),old=new Set(before.map(keyOf)),incoming=new Set(entered.map(keyOf));
  const locked=[t.details.organizer?.email,...(t.details.attendees||[]).filter(p=>protectedGuest(p,t.details)).map(p=>p.email)].filter(Boolean);
  if(locked.some(email=>incoming.has(keyOf(email)))){
   invalid('guestEmails','Организатор и этот календарь уже участвуют во встрече.');return null
  }
  if(entered.some(email=>removed.has(keyOf(email)))){
   invalid('guestEmails','Этот гость отмечен для удаления. Уберите адрес из поля и нажмите «Вернуть» в списке.');return null
  }
  const added=entered.filter(email=>!old.has(keyOf(email)));
  const out=email=>removed.has(keyOf(email));
  const dropped=before.filter(out),kept=before.filter(email=>!out(email));
  const list=[...kept,...added];
  if(list.length+(t.details.attendees||[]).length-before.length>200){
   invalid('guestEmails','Можно указать до 200 участников вместе с организатором.');return null
  }
  const repeat=recurrenceUI.collect();
  if(repeat===null)return null;
  const descriptionChanged=changedInvitation(t);
  const shared=!!(added.length||dropped.length||titleChanged||timeChanged||descriptionChanged||repeat);
  if(!shared&&!reminders)return {localOnly:true};
  const update={meetingUpdate:true,titleChanged,timeChanged,guests:list,inviteConfirmed:false};
  if(t.seriesMaster)base.seriesRequest=seriesUI.envelope(t);
  if(repeat||t.seriesMaster)update.timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  if(repeat)update.recurrence=repeat;
  if(descriptionChanged){
   update.invitationText=invitationValue($('invitationText').value);
   if(update.invitationText.length>3000){
    invalid('invitationText','Сократите текст приглашения до 3000 символов.');return null
   }
  }
  if(reminders)update.reminders=reminders;
  if(seriesUI.split(t)||shared&&(before.length||added.length||t.seriesMaster||repeat)){
   if(!await confirmChanges(x,update,added,dropped,kept))return null;
   update.inviteConfirmed=!!(before.length||added.length||t.series?.guests.length)
  }
  return {...base,update}
 }

 function guestFilters(who,rows){
  const summary=element('div','responseSummary'),empty=element('div','evEmpty','Совпадений нет');
  summary.setAttribute('role','group');summary.setAttribute('aria-label','Фильтр по ответу');
  const search=element('input','evSearch');
  search.type='search';search.autocomplete='off';search.placeholder='Поиск по имени или почте';
  search.setAttribute('aria-label','Найти участника по имени или почте');
  search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
  let filter='';
  function apply(){
   const query=search.value.trim().toLowerCase();
   let count=0;
   for(const {row,text,reply} of rows){
    row.hidden=!!(filter&&reply!==filter)||!text.includes(query);
    if(!row.hidden)count++
   }
   for(const button of summary.children)button.setAttribute('aria-pressed',String(filter===button.className));
   empty.hidden=count>0;
   who.scrollTop=0
  }
  for(const [code,label] of Object.entries({accepted:'Да',declined:'Нет',tentative:'Возможно',needsAction:'Без ответа'})){
   const n=rows.filter(x=>x.reply===code).length;
   if(!n)continue;
   const button=element('button',code,label+' · '+n);
   button.type='button';button.title='Отфильтровать гостей по ответу. Повторное нажатие сбросит фильтр.';
   button.onclick=()=>{filter=filter===code?'':code;apply()};
   summary.append(button)
  }
  if(summary.childElementCount)who.before(summary);
  if(rows.length>=8){search.oninput=apply;who.before(search)}
  empty.setAttribute('role','status');who.append(empty);apply()
 }
 function eventPeople(d){
  if(d.organizer)person(people,'Организатор',d.organizer).classList.add('evHost');
  else detail(people,'Организатор','Google не указал организатора');
  if(d.creator&&(!d.organizer||!d.creator.email||d.creator.email!==d.organizer.email))
   person(people,'Создатель',d.creator);
  const guests=(d.attendees||[]).filter(p=>!editing.canEditMeeting||!protectedGuest(p,d)),me=guests.find(isMe);
  if(guests.length||d.attendeesOmitted){
   const who=fold(people,'Участники'+(guests.length?' · '+guests.length+(d.attendeesOmitted?'+':''):'')+(me&&response[me.responseStatus]?' · '+({accepted:'Вы участвуете',declined:'Вы не участвуете',tentative:'Возможно',needsAction:'Вы пока не ответили'})[me.responseStatus]:''));
   who.parentElement.open=true;
   who.classList.add('evGuests');
   const rows=[];
   if(d.attendeesOmitted)who.append(element('small','','Google показал не всех участников.'));
   for(const p of guests){
    const organizer=p.organizer||d.organizer?.email&&keyOf(p.email)===keyOf(d.organizer.email);
    const reply=organizer||p.resource?'':p.responseStatus||'needsAction';
    const state=[organizer?'Организатор':p.resource?'Ресурс':response[reply]||'Ответ неизвестен',p.optional?'Необязательно':'',p.additionalGuests?'+'+p.additionalGuests:''].filter(Boolean).join(' · ');
    const row=person(who,state,p);
    row.dataset.reply=reply;
    rows.push({row,reply,text:[p.displayName,p.email].join(' ').toLowerCase()});
    if(editing.canEditMeeting)removalAction(row,p);
    if(p.comment){
     const comment=element('span','evComment',p.comment);
     if(p.comment.length>100||p.comment.includes('\n')){
      const box=element('details','evLongComment');
      box.append(element('summary','','Комментарий гостя'),comment);
      row.querySelector('.evBody').append(box)
     }else row.querySelector('.evBody').append(comment)
    }
   }
   if(rows.length)guestFilters(who,rows)
  }
  const location=d.location;
  if(location&&(!cleanUrl(location)||cleanUrl(location)!==cleanUrl(editing.meetingUrl)))detail(people,'Место',location,location);
  const points=d.conferenceData?.entryPoints||[],links=[];
  for(const ep of points){
   const link=cleanUrl(ep.uri);
   if(link&&link===cleanUrl(editing.meetingUrl))continue;
   if(link||ep.label)links.push([({phone:'Телефон',sip:'SIP',video:'Видеосвязь'})[ep.entryPointType]||'Подключение',ep.label||link,link||ep.label])
  }
  if(links.length){
   const group=fold(people,'Подключение · '+links.length);
   for(const args of links)detail(group,...args)
  }
  if(d.attachments?.length){
   const files=fold(people,'Вложения · '+d.attachments.length);
   for(const file of d.attachments){
    const link=cleanUrl(file.fileUrl);
    detail(files,'',file.title||'Вложение',link,link?new URL(link).hostname:'Нет ссылки')
   }
  }
 }
 function reminder(r){
  const n=r.minutes;
  const when=!n?'В начале':n%1440===0?'За '+(n/1440)+' дн.':n%60===0?'За '+(n/60)+' ч.':'За '+n+' мин.';
  return when+' · '+(r.method==='email'?'Почта':'Уведомление')
 }
 function eventInfo(d){
  const defaults=calendarList.find(c=>c.id===editing.calendarId)?.defaultReminders;
  const alerts=d.reminders?.useDefault?defaults:d.reminders?.overrides;
  if(d.reminders&&!editing.canRemind)detail(more,'Напоминания'+(d.reminders.useDefault?' · из календаря':''),alerts?.length?alerts.map(reminder).join('\n'):alerts||!d.reminders.useDefault?'Нет':'По умолчанию');
  const info=fold(more,'Сведения о событии');
  const types={default:'Событие',birthday:'День рождения',focusTime:'Время для концентрации',fromGmail:'Из Gmail',outOfOffice:'Нет на месте',workingLocation:'Место работы'};
  detail(info,'Тип',d.birthdayProperties?.customTypeName||types[d.eventType]);
  detail(info,'Статус',({tentative:'Предварительно',confirmed:'Подтверждено',cancelled:'Отменено'})[d.status]);
  detail(info,'Видимость',({private:'Личное',public:'Общедоступное',confidential:'Конфиденциальное',default:'Как в календаре'})[d.visibility||'default']);
  detail(info,'Занятость',d.transparency==='transparent'?'Свободен':'Занят');
  const zones=[...new Set([d.start?.timeZone,d.end?.timeZone].filter(Boolean))];
  if(zones.length)detail(info,'Часовой пояс события',zones.join(' → '));
  if(d.endTimeUnspecified)detail(info,'Окончание','Время не указано');
  if(d.recurringEventId||d.recurrence?.length)detail(info,'Повторение',d.recurrence?.join('\n')||'Часть серии');
  if(d.originalStartTime){
   const start=d.originalStartTime;
   detail(info,'Исходное начало',start.date?fmt(start.date,{dateStyle:'long'}):localDateTime(start.dateTime))
  }
  detail(info,'Видеосвязь',d.conferenceData?.conferenceSolution?.name);
  const work=d.workingLocationProperties;
  if(work)detail(info,'Место работы',work.officeLocation?.label||work.customLocation?.label||(work.type==='homeOffice'?'Дома':'Офис'));
  const special=d.focusTimeProperties||d.outOfOfficeProperties;
  if(special){
   detail(info,'Автоотказ',({declineNone:'Отключён',declineAllConflictingInvitations:'Все пересекающиеся приглашения',declineOnlyNewConflictingInvitations:'Только новые пересекающиеся приглашения'})[special.autoDeclineMode]);
   detail(info,'Ответ при отказе',special.declineMessage);
   detail(info,'Статус в чате',({available:'В сети',doNotDisturb:'Не беспокоить'})[special.chatStatus])
  }
  if(d.attendees?.length||d.attendeesOmitted){
   const rules=[['guestsCanInviteOthers','Приглашать других'],['guestsCanModify','Изменять событие'],['guestsCanSeeOtherGuests','Видеть других гостей']];
   detail(info,'Права гостей',rules.filter(([key])=>typeof d[key]==='boolean').map(([key,title])=>title+' · '+(d[key]?'да':'нет')).join('\n'))
  }
  const link=cleanUrl(d.source?.url);
  detail(info,'Источник',d.source?.title||link,link);
  detail(info,'Создано',localDateTime(d.created));detail(info,'Обновлено',localDateTime(d.updated))
 }
 function localDateTime(text){
  return Number.isFinite(Date.parse(text))?new Date(text).toLocaleString('ru',{dateStyle:'medium',timeStyle:'short'}):''
 }
 function showEvent(d){
  $('edit').classList.toggle('eventView',!!d);
  people.hidden=more.hidden=!d;people.replaceChildren();more.replaceChildren();
  $('inviteHint').hidden=!!d;
  $('invTextLabel').querySelector('small')?.remove();
  $('invitationText').setCustomValidity('');
  if(!d)return;
  eventPeople(d);eventInfo(d);
  $('invTextLabel').hidden=!editing.canEditMeeting&&!editing.invitationText;
  if(editing.canEditMeeting&&d.richDescription){
   const hint=element('small','','Если изменить описание, форматирование и встроенные ссылки заменятся обычным текстом.');
   hint.style.color='#8c5518';
   $('invTextLabel').append(hint)
  }
  const link=cleanUrl(d.htmlLink);
  if(!link)return;
  const row=$('inviteHeader');
  row.textContent='Событие Google';
  const u=new URL(link);
  if(u.origin==='https://calendar.google.com'||u.origin==='https://www.google.com'&&u.pathname.startsWith('/calendar/')){
   const open=element('button','push','Открыть в Google');open.type='button';
   open.onclick=async()=>{
    open.disabled=true;
    try{await googleRequest('gOpenEvent',{url:link})}
    catch{open.textContent='Скопируйте ссылку'}
    finally{open.disabled=false}
   };
   row.append(open);
   if(d.attendees?.length){
    const proposals=element('button','evProposals','Предложения нового времени — в Google');
    proposals.type='button';proposals.onclick=()=>open.click();people.append(proposals)
   }
  }
  copyAction(row,link,'Копировать ссылку на событие')
 }
 let createId='',active=false,localCat='',cloudCat='';
 function noteKey(t){return 'ritm.private.'+JSON.stringify([t.calendarId,t.gid])}
 function currentNote(t){return localStorage.getItem(noteKey(t))||''}
 function saveNote(t,value=$('privateNote').value){
  try{
   if(value)localStorage.setItem(noteKey(t),value);else localStorage.removeItem(noteKey(t));
   return true
  }catch{toast('Не удалось сохранить личную заметку на ПК.');return false}
 }
 function init(t){
  meetingReminders.init(t);recurrenceUI.init(t);removed.clear();seriesUI.show(t);
  $('edit').querySelector('.editorBody').scrollTop=0;
  const cat=$('category').value;
  active=!!t?.meeting||isGoogle(cat);
  localCat=isGoogle(cat)?'c0':cat;cloudCat=isGoogle(cat)?cat:'';
  $('privateNote').value=t?.google?(localStorage.getItem(noteKey(t))||''):t?.notes||'';
  $('localOnly').querySelector('small').textContent=seriesUI.split(t)?'Только на этом ПК. Без правок в Google заметка останется у исходной серии.':'Только на этом ПК';
  $('invitationText').value=t?.invitationText||'';
  if(t?.meetingUrl&&!t.google){kind.value='url';url.value=t.meetingUrl}
 }
 function category(){
  const target=$('category').value;
  if(isGoogle(target)){
   cloudCat=target;
   if(!active)$('privateNote').value=focusNotes.editorValue();
   active=true
  }else localCat=target;
 }
 $('modeMeeting').onclick=()=>{
  if(active)return;
  $('privateNote').value=focusNotes.editorValue();active=true;
  const c=writableGoogle().find(x=>x.id===cloudCat)||writableGoogle().find(x=>x.id==='google')||writableGoogle()[0];
  if(c)$('category').value=c.id;
  category();fields()
 };
 $('modeTask').onclick=()=>{
  if(!active||editing?.google)return;
  $('notes').value=$('privateNote').value;focusNotes.openEditor();active=false;
  $('category').value=localCat;fields()
 };
 $('linkCalendar').onclick=()=>{
  $('google').addEventListener('close',()=>{
   if(!$('edit').open||!writableGoogle().length)return;
   const dest=writableGoogle().find(c=>c.id==='google')||writableGoogle()[0];
   $('category').replaceChildren(...categories().filter(c=>c.canWrite!==false).map(c=>new Option(c.name,c.id)));
   $('category').value=dest.id;editorConnection=connectionId;category();fields()
  },{once:true});
  openGoogle()
 };
 function local(x){
  x.meeting=active;
  x.meetingUrl=active&&kind.value==='url'?cleanUrl(url.value.trim()):'';
  if(active){
   if(kind.value==='url'&&!x.meetingUrl){invalid('videoUrl','Укажите ссылку https://');return false}
   x.notes=$('privateNote').value;
  }
  return true
 }
 function clear(){
  showEvent(null);$('inviteHeader').replaceChildren();
  guests.value='';kind.value='';url.value='';$('invitationText').value='';$('privateNote').value='';createId=uid();
  guests.setCustomValidity('');url.setCustomValidity('');
  $('existingUrl').value='';$('videoPanel').hidden=true
 }
 function show(g){
  const creating=active&&!editing?.google;
  $('edit').classList.toggle('meetingEditor',active);
  $('modeMeeting').setAttribute('aria-pressed',String(active));$('modeTask').setAttribute('aria-pressed',String(!active));
  $('modeTask').disabled=!!editing?.google;
  $('meetingOptions').hidden=$('localOnly').hidden=!active;
  $('categoryCaption').textContent=active?'Календарь или список':'Категория';
  $('name').placeholder=active?'Название встречи':'Название задачи';$('name').setAttribute('aria-label',$('name').placeholder);
  $('noteEditor').hidden=active;$('tagBox').hidden=g;
  const changing=!!editing?.canEditMeeting;
  $('guestLabel').textContent=changing?'Добавить гостей':'Гости';
  $('guestCaption').hidden=!g;guests.disabled=!g||!(creating||changing);
  kind.parentElement.hidden=!creating;
  meetingReminders.show(g);recurrenceUI.show(g);
  if(!g||!creating)guests.setCustomValidity('');
  $('linkCalendar').hidden=g||!!writableGoogle().length;
  $('inviteHeader').textContent=!g?'На этом ПК':creating?'Что увидят гости':'В Google Календаре';
  $('inviteHint').textContent=!g?(writableGoogle().length?'Для отправки приглашений выберите календарь Google вместо локального списка.':'Для приглашений и Google Meet подключите свой календарь. Без подключения встреча сохранится на ПК.'):creating?'Название, дата, время, ссылка и текст приглашения.':'Описание и ссылку можно изменить в Google Календаре.';
  $('invTextLabel').hidden=!g;$('invitationText').readOnly=!creating&&!changing;
  $('invitationText').placeholder=creating||changing?'Например, обсудим план и сроки проекта':'Без описания';
  $('save').textContent=editing?.readOnly?'Сохранить заметку':creating&&g&&guests.value.trim()?'Проверить приглашение':'Сохранить';
  $('focusNow').hidden=active;
  if(editing?.readOnly)$('save').disabled=false;
  kind.querySelector('[value=meet]').disabled=!g;
  if(!g&&kind.value==='meet')kind.value='';
  if(g&&!editing)$('remoteInfo').hidden=true;
  $('guestPanel').hidden=!creating&&!changing;
  url.parentElement.hidden=!creating||kind.value!=='url';
  kind.disabled=!creating;
  url.disabled=url.parentElement.hidden;
  $('videoPanel').hidden=!g||!editing?.google||(!editing.meetingUrl&&!editing.meetStatus);
  showEvent(g&&editing?.google&&editing.details);
  if(editing?.google)refreshSave();
  if(!$('videoPanel').hidden){
   const link=cleanUrl(editing.meetingUrl);
   $('existingUrl').value=link;
   $('videoLinkRow').hidden=!link;
   $('videoInfo').textContent=link?'Ссылка на встречу':editing.meetStatus==='failure'?'Google не создал ссылку Meet. Проверьте встречу в календаре Google.':'Google готовит ссылку Meet. Откройте событие позже.'
  }
 }
 $('copyVideo').onclick=async()=>{
  const text=$('existingUrl').value;
  try{await navigator.clipboard.writeText(text);$('videoInfo').textContent='Ссылка скопирована'}
  catch{$('existingUrl').select();$('videoInfo').textContent='Нажмите Ctrl+C для копирования'}
 };
 guests.oninput=()=>{guests.setCustomValidity('');refreshSave()};
 url.oninput=()=>url.setCustomValidity('');
 kind.onchange=()=>{url.setCustomValidity('');fields()};
 function preview(x,list,link,description=$('invitationText').value.trim()){
  return new Promise(resolve=>{
   const dialog=$('inviteDialog');
   const when=fmt(x.date,{day:'numeric',month:'long',year:'numeric'})+(x.all?' · весь день':' · '+hm(x.start))+
    (x.date!==x.until?' — '+fmt(x.until,{day:'numeric',month:'long',year:'numeric'}):'')+(x.all?'':' – '+hm(x.end));
   $('inviteName').textContent=x.title;
   $('inviteText').textContent=description||'Без описания';
   $('inviteWhen').textContent=when+(x.all?'':' · '+Intl.DateTimeFormat().resolvedOptions().timeZone);
   $('inviteFrom').textContent=catOf(x.cat).name+($('edit').open&&recurrenceUI.summary()?' · '+recurrenceUI.summary():'');
   $('inviteRecipients').textContent=list.join('\n');
   $('inviteMeeting').textContent=link||'Без видеосвязи';
   dialog.returnValue='cancel';
   dialog.addEventListener('close',()=>resolve(dialog.returnValue==='send'),{once:true});
   dialog.showModal();
  })
 }
 function addresses(value){
  const rows=value.split(/[,;\n]+/).map(s=>s.trim()).filter(Boolean);
  const addresses=new Map();
  for(let item of rows){
   const email=item.match(/^[^<>]*<([^<>]+)>$/)?.[1]?.trim()||item;
   if(!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email)||email.length>254){
    return null
   }
   addresses.set(email.toLowerCase(),email)
  }
  return [...addresses.values()]
 }
 async function collect(x){
  const list=addresses(guests.value),meet=kind.value==='meet',manual=kind.value==='url';
  if(!list){invalid('guestEmails','Проверьте адреса гостей. Разделяйте их запятыми.');return null}
  const link=manual?cleanUrl(url.value.trim()):'';
  if(manual&&!link){invalid('videoUrl','Вставьте полную ссылку, начинающуюся с https://');return null}
  const reminders=meetingReminders.collect();
  if(reminders===null)return null;
  const repeat=recurrenceUI.collect();
  if(repeat===null)return null;
  if(list.length&&!await preview(x,list,meet?'Google Meet':link))return null;
  return {gid:createId,invitation:{...(repeat?{recurrence:repeat,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}:{}),...(reminders?{reminders}:{}),invitationText:$('invitationText').value.trim(),guests:list,inviteConfirmed:list.length>0,meet,meetingUrl:link}}
 }
 async function check(t){
  if(!t.google)return;
  if(t.meetStatus==='pending'&&!t.meetingUrl){
   toast('Встреча сохранена. Google готовит ссылку Meet.');
   for(const delay of [1800,3500,6500]){
    await new Promise(resolve=>setTimeout(resolve,delay));
    try{
     const c=destination(t,true);
     const r=await googleRequest('gGet',{calendarId:c.calendarId,event:{id:t.gid}});
     if(r.missing||!r.event)return;
     destination(t,true);
     const item=remote.find(y=>y.id===t.id);
     if(!item)return;
     item.meetingUrl=r.event.meetingUrl||'';item.meetStatus=r.event.meetStatus||'';
     // A newer attendee list must not replace the version being edited.
     if(r.event.details&&r.event.etag===item.etag)item.details=r.event.details;
     if(editing?.id===item.id&&$('edit').open){editing.meetingUrl=item.meetingUrl;editing.meetStatus=item.meetStatus;show(true)}
     t=item;
     if(item.meetingUrl||item.meetStatus==='failure')break;
    }catch{return}
   }
  }
  if(t.meetStatus==='failure')toast('Событие сохранено, но Google не создал ссылку Meet. Проверьте встречу в Google.')
 }
 $('edit').addEventListener('close',()=>{if($('edit').open)return;clear();for(const id of ['inviteText','inviteMeeting','inviteRecipients','inviteFrom','inviteName','inviteWhen'])$(id).textContent=''});
 return {cleanUrl,preview,addresses,dirty,period,participants,existingGuests,revise,changeEvent,refreshSave,clear,init,category,local,currentNote,saveNote,show,collect,check}
})();
