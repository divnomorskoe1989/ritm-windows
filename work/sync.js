const pending=new Map(), selectionKey='ritm.google.selection';
let canContacts=false,canReadOthers=false,canWriteOthers=false,showOther=false;
let seq=0,reading=0,connectionId='',configured=false,bundled=false;
let googleCategories=[],calendarList=[],gBusy='',catalogReady=false;
let personalAvailable=false,personalActive=false,canManage=false,canShare=false;
function backupData(){
 const data=structuredClone(db);
 data.hidden=data.hidden.filter(id=>!isGoogle(id));
 for(const item of [data.timer,...data.log]){
  if(item?.taskId?.startsWith('g_')){item.taskId='';item.title=''}
 }
 return data
}
function request(cmd,fields={}){
 return new Promise((resolve,reject)=>{
  if(!bridge)return reject(new Error('Эта функция доступна в приложении для Windows.'));
  const requestId=cmd==='seed'?'seed':uid(),timer=setTimeout(()=>{pending.delete(requestId);reject(new Error('Истекло время ожидания. Проверьте подключение.'))},['gConnect','gManageConnect','gSharingConnect','gContactsConnect','gOtherConnect','gOtherWriteConnect','gConfigure','updateInstall'].includes(cmd)?300000:85000);
  pending.set(requestId,r=>{clearTimeout(timer);resolve(r)});
  try{bridge.postMessage({cmd,requestId,...fields})}catch(err){pending.delete(requestId);clearTimeout(timer);reject(err)}
 })
}
bridge?.addEventListener('message',e=>{let k=e.data.cmd==='seed'?'seed':e.data.requestId;pending.get(k)?.(e.data);pending.delete(k)});
function clearGoogle(next){
 ++seq;
 connectionId=next;connected=!!next;
 addressHints.close();showOther=false;remote=[];googleCategories=[];calendarList=[];catalogReady=false;
 $('gCalendarList').replaceChildren();
 if(initDone)render()
}
async function googleRequest(cmd,fields={}){
 const before=connectionId;
 const r=await request(cmd,{...fields,connectionId:before});
 if(before!==connectionId)throw Error('Подключение Google изменилось. Обновите календарь.');
 configured=!!r.configured;bundled=!!r.bundled;
 canContacts=!!r.canContacts;canReadOthers=!!r.canReadOthers;canWriteOthers=!!r.canWriteOthers;
 canShare=!!r.canShare;canManage=!!r.canManage;personalAvailable=!!r.personalAvailable;personalActive=!!r.personalActive;
 const next=r.connected&&typeof r.connectionId==='string'?r.connectionId:'';
 if(next!==before){
  clearGoogle(next);
  if(!['gConnect','gStatus','gDisconnect'].includes(cmd)){
   gError='Подключение Google изменилось. Выберите календари заново.';cloudLabel();throw Error(gError)
  }
 }
 if(r.error)throw Error(r.error);
 return r
}
function cloudLabel(){
 $('cloud').classList.toggle('connected',connected);$('cloud').classList.toggle('error',!!gError);
 $('cloud').title=gError||('Google Календарь'+(personalActive?' · личный доступ':connected?' · подключён':''));
 $('gMode').textContent=personalActive?'Личный доступ · подключён':!connected&&personalAvailable?'Личный вход · только для владельца':'Интеграции';
 $('gSwitch').hidden=!connected||!personalAvailable||personalActive;
 $('gPersonal').disabled=!!gBusy;
 $('gPanel').hidden=!connected;
 $('gcAdd').hidden=!connected||!canManage;$('gcAdd').disabled=!!gBusy;
 $('gAccessAll').hidden=!canManage||!calendarList.length;$('gAccessAll').disabled=!!gBusy;
 $('gSharing').hidden=!canManage||canShare;$('gSharing').disabled=!!gBusy;
 $('gContacts').hidden=canContacts;$('gContacts').disabled=!!gBusy;
 $('gPeopleInfo').textContent=canContacts?'Google Контакты подключены. Подсказки по имени и почте включены.':'Для подсказок при вводе гостей и выдаче доступа. Читаются имена и адреса, без писем.';
 $('gManage').hidden=canManage;$('gManage').disabled=!!gBusy;
 $('gManageInfo').textContent=canShare?'Управление календарями и правами доступа разрешено.':canManage?'Управление календарями разрешено. Общий доступ пока можно только просматривать.':'Для настроек календарей и просмотра общего доступа подтвердите разрешения в Google.';
 $('gSetup').hidden=connected||configured||bundled||!bridge;
 $('gIntro').hidden=$('connect').hidden=connected||!configured||!bridge;
 for(const id of ['connect','gConfigure','gRefresh','disconnect','gApply'])$(id).disabled=!!gBusy;
 $('gApply').disabled=!!gBusy||!catalogReady;
 for(const id of ['gOtherRead','gOtherWrite','gByUrl'])$(id).disabled=!!gBusy;
 $('gCalendarList').querySelectorAll('button').forEach(el=>el.disabled=!!gBusy);
 $('gCalendarList').querySelectorAll('input').forEach(el=>el.disabled=!!gBusy||el.dataset.blocked==='true');
 $('gMessage').classList.toggle('error',!!gError&&!gBusy);
 $('gMessage').textContent=gBusy||gError||(!bridge?'Подключение доступно в приложении для Windows.':!connected?'':!calendarList.length?'Доступных календарей нет. Нажмите «Обновить».':googleCategories.length?'Обновление каждую минуту. Организатор может менять время и состав гостей.':'Отметьте календари и нажмите «Сохранить».')
}
const writableGoogle=()=>googleCategories.filter(c=>c.canWrite);
const isEditor=c=>['owner','writer','writerWithoutPrivateAccess'].includes(c.accessRole);
function googleRoleLabel(c){
 return ({freeBusyReader:'Только занятость',reader:'Только просмотр',writerWithoutPrivateAccess:'Правка открытых событий',writer:'Редактирование',owner:c.other?'Управление':'Владелец'})[c.accessRole]||'Просмотр'
}
function selectGroup(other){
 const subs=calendarList.filter(c=>c.other);
 showOther=other;
 const query=$('gFind').value.trim().toLowerCase();
 $('gGroups').hidden=!!query;
 $('gOwn').textContent='Мои · '+(calendarList.length-subs.length);
 $('gOther').textContent='Другие · '+subs.length;
 $('gOwn').setAttribute('aria-pressed',String(!showOther));
 $('gOther').setAttribute('aria-pressed',String(showOther));
 let count=0;
 for(const [i,row] of [...$('gCalendarList').children].entries()){
  const c=calendarList[i];
  row.hidden=query?![c.name,c.summary,c.id].some(t=>t.toLowerCase().includes(query)):c.other!==showOther;
  if(!row.hidden)count++
 }
 $('gNoMatch').hidden=!!count;
 $('gNoMatch').textContent=query?'Нет календаря с таким названием. Попробуйте другое название или ID.':showOther?'Здесь будут ваши подписки. Добавьте первую по ссылке.':'Обновите список календарей.';
 $('gCalendarList').scrollTop=0;
 $('gOtherInfo').hidden=!showOther||!!query||!subs.length;
 $('gChoiceHint').hidden=showOther||!!query;
 const read=!canReadOthers&&subs.some(c=>c.accessRole!=='freeBusyReader');
 const write=canReadOthers&&!canWriteOthers&&subs.some(isEditor);
 $('gOtherRead').hidden=!read;$('gOtherWrite').hidden=!write;
 $('gOtherHint').textContent=read?'Разрешите чтение событий в Google. «Ритм» подключит видимые календари с галочкой в Google. Скрытые останутся выключены.':
 write?'Сейчас события доступны для просмотра. Можно разрешить изменения там, где владелец дал вам права редактора.':
 'Галочки включают события в «Ритме». В меню ••• можно изменить личные настройки или отписаться в Google.'
}
$('gOwn').onclick=()=>selectGroup(false);
$('gOther').onclick=()=>selectGroup(true);
async function grantOthers(write){
 const previous=canReadOthers;
 await googleAction('Подтвердите доступ в браузере…',async()=>{
  await googleRequest(write?'gOtherWriteConnect':'gOtherConnect');
  if(!connected||!canReadOthers||(write&&!canWriteOthers))throw Error('Разрешение Google не получено.');
  await loadCalendars(true,null,!previous);
  if(!gError&&!$('google').open)toast(write?'Права на редактирование обновлены':'События подключены. Выбор можно изменить галочками.')
 })
}
$('gOtherRead').onclick=()=>grantOthers(false);
$('gOtherWrite').onclick=()=>grantOthers(true);
function drawChoices(draft){
 const container=$('gCalendarList');container.replaceChildren();
 for(const c of calendarList){
  const row=document.createElement('label');row.className='gChoice';
  row.innerHTML='<input type="checkbox"><i></i><span class="cut"></span>'+(c.primary?'<small>Основной</small>':'');
  row.firstChild.value=c.cat;row.firstChild.checked=draft.has(c.cat)&&c.canSync;
  row.firstChild.dataset.blocked=String(!c.canSync);row.firstChild.disabled=!c.canSync||!!gBusy;
  if(!c.canSync)row.firstChild.title=c.accessRole==='freeBusyReader'?'Детали событий недоступны':'Сначала разрешите чтение событий';
  row.querySelector('i').style.setProperty('--gc',c.color);
  row.querySelector('span').textContent=row.title=c.name;
  const wrapper=document.createElement('div'),menu=document.createElement('button');
  wrapper.dataset.other=String(c.other);wrapper.dataset.hidden=String(c.hidden);
  if(c.other||c.hidden){
   const text=document.createElement('span'),info=document.createElement('small');
   text.className='gSub';info.textContent=(c.other&&isEditor(c)&&!c.canWrite?'Просмотр · можно запросить правку':googleRoleLabel(c))+(c.hidden?' · Скрыт в Google':'');
   text.append(row.querySelector('.cut'),info);row.append(text)
  }
  wrapper.className='row gChoiceRow';menu.type='button';menu.className='icon';menu.title='Настройки календаря «'+c.name+'»';
  menu.innerHTML=icon('more');menu.onclick=()=>calendarSettings.open(c.cat);
  wrapper.append(row,menu);container.append(wrapper)
 }
 selectGroup(showOther)
}
function checkedCats(){return new Set([...$('gCalendarList').querySelectorAll('input:checked')].map(el=>el.value))}
// Preserve actual Google names for API updates and deletion confirmation.
function calendarLabel(c){
 const same=calendarList.filter(g=>g.name===c.name);
 if(same.length<2)return c.name;
 const secondary=same.filter(g=>!g.primary);
 const prefix=c.primary?'Основной':secondary.length===1?'Дополнительный':'Доп. '+(secondary.findIndex(g=>g.id===c.id)+1);
 return prefix+' · '+c.name
}
function activateCalendars(list){
 ++seq;
 googleCategories=list.filter(c=>c.canSync).map(c=>({id:c.cat,name:calendarLabel(c),color:c.color,calendarId:c.id,canWrite:c.canWrite,other:c.other,accessRole:c.accessRole}));
 for(const t of remote)if(!googleCategories.find(c=>c.id===t.cat)?.canWrite){t.readOnly=true;t.canEditMeeting=t.canRemind=false}
 remote=remote.filter(t=>list.some(c=>c.cat===t.cat&&c.id===t.calendarId));
 render()
}
function storedCalendars(){
 try{
  const entry=JSON.parse(localStorage.getItem(selectionKey));
  if(entry?.connectionId===connectionId&&Array.isArray(entry.selected))return entry.selected
 }catch{}
 return null
}
async function loadCalendars(preserve=false,previous=null,importOther=false){
 const draft=preserve&&catalogReady?checkedCats():null;
 const result=await googleRequest('gCalendars');
 let selected=storedCalendars();
 const used=new Set();
 if(!selected&&personalActive&&previous?.primary&&previous.selected&&
    result.calendars.some(c=>c.primary&&c.id===previous.primary)){
  selected=previous.selected.filter(s=>result.calendars.some(c=>c.id===s.id));
  localStorage.setItem(selectionKey,JSON.stringify({connectionId,selected}))
 }
 const known=new Map([...(selected||[]),...calendarList].map(c=>[c.id,c.cat]));
 const rows=[];
 for(const c of result.calendars){
  if(!c||!c.id||typeof c.id!=='string'||rows.some(x=>x.id===c.id))continue;
  const previous=known.get(c.id);
  const cat=c.primary?'google':/^google_[a-f0-9]{32}$/.test(previous)&&!used.has(previous)?previous:'google_'+uid();
  if(used.has(cat))continue;
  used.add(cat);
  const other=!!c.other&&!c.primary,accessRole=c.accessRole||'owner';
  const canSync=other?canReadOthers&&c.canSync===true&&accessRole!=='freeBusyReader':c.canSync!==false;
  const canWrite=other?canSync&&canWriteOthers&&c.canWrite===true&&isEditor(c):c.canWrite!==false;
  rows.push({other,accessRole,hidden:!!c.hidden,canSync,canWrite,canUnsubscribe:other&&!!c.canUnsubscribe,id:c.id,cat,primary:!!c.primary,account:connectionId,
   name:String(c.name||'Google Календарь'),summary:String(c.summary||c.name||''),summaryOverride:c.summaryOverride||'',
   timeZone:c.timeZone||'',location:c.location||'',description:c.description||'',selected:!!c.selected,
   defaultReminders:Array.isArray(c.defaultReminders)?c.defaultReminders:[],canEditShared:!other&&c.canEditShared!==false,canDelete:!other&&!!c.canDelete&&!c.primary,etag:c.etag||'',color:/^#[0-9a-f]{6}$/i.test(c.color)?c.color:'#397be4'})
 }
 rows.sort((a,b)=>Number(a.other)-Number(b.other)||(a.other?Number(a.hidden)-Number(b.hidden):0));
 if(importOther){
  selected=[...(selected||[])];
  for(const c of rows.filter(x=>x.other&&x.canSync&&x.selected&&!x.hidden)){
   if(!selected.some(s=>s.id===c.id))selected.push({id:c.id,cat:c.cat});
   draft?.add(c.cat)
  }
  localStorage.setItem(selectionKey,JSON.stringify({connectionId,selected}))
 }
 calendarList=rows;catalogReady=true;catalogUpdated=Date.now();
 const enabled=rows.filter(c=>selected?.some(s=>s.id===c.id));
 activateCalendars(enabled);
 drawChoices(draft||new Set((selected?enabled:rows.filter(c=>c.primary)).map(c=>c.cat)));
 await readGoogle()
}
async function googleAction(text,action){
 if(gBusy)return;
 gBusy=text;gError='';cloudLabel();
 try{await action()}catch(e){gError=e.message}finally{gBusy='';cloudLabel()}
}
function openGoogle(){
 $('gFind').value='';
 if(!gBusy&&connected)drawChoices(new Set(googleCategories.map(c=>c.id)));
 cloudLabel();$('google').showModal()
}
$('gManage').onclick=()=>manageGoogle().catch(()=>{});
$('cloud').onclick=$('gSettings').onclick=openGoogle;
$('gConfigure').onclick=()=>googleAction('Выберите файл клиента…',()=>googleRequest('gConfigure'));
$('gPersonal').onclick=$('connect').onclick=()=>googleAction('Завершите вход в браузере…',async()=>{
 const previous=connected&&personalAvailable&&!personalActive?{primary:calendarList.find(c=>c.primary)?.id,selected:storedCalendars()}:null;
 await googleRequest('gConnect');
 if(!connected)throw Error('Не удалось подключить Google Календарь.');
 gBusy='Загружаем календари…';cloudLabel();await loadCalendars(false,previous);
 if(!$('google').open)toast(googleCategories.length?'Google подключён. Выбор календарей сохранён.':'Google подключён. Выберите календари в настройках.')
});
$('gRefresh').onclick=()=>googleAction('Обновляем календари…',()=>loadCalendars(true));
$('gApply').onclick=()=>googleAction('Сохраняем выбор…',async()=>{
 const checks=checkedCats(),selected=calendarList.filter(c=>c.canSync&&checks.has(c.cat));
 try{localStorage.setItem(selectionKey,JSON.stringify({connectionId,selected:selected.map(({id,cat})=>({id,cat}))}))}
 catch{throw Error('Не удалось сохранить выбор календарей.')}
 const linked=new Set(selected.map(c=>calendarLinks.localId(c.id)));
 db.hidden=db.hidden.filter(cat=>!isGoogle(cat)&&!linked.has(cat));save();
 activateCalendars(selected);
 await readGoogle();
 if(!gError){$('google').close();toast(selected.length?'Календари обновлены':'Синхронизация календарей приостановлена')}
});
$('disconnect').onclick=()=>ask('Отключить Google Календарь?','События останутся в Google. Для полного отзыва доступа откройте настройки аккаунта Google.',()=>googleAction('Отключаем Google…',async()=>{
 ++seq;
 await googleRequest('gDisconnect');
 if(connected)throw Error('Не удалось отключить Google.');
 localStorage.removeItem(selectionKey);calendarLinks.reset();
 db.hidden=db.hidden.filter(id=>!isGoogle(id));save();$('google').close()
}));
function googleTask(ev,c){
 let a=new Date(ev.start),b=new Date(ev.end),date=ev.allDay?ev.start:key(a),until=ev.allDay?addDays(ev.end,-1):key(b),end=ev.allDay?570:minutes(b);
 if(!ev.allDay&&end===0&&date<until){end=1440;until=addDays(until,-1)}
 return {canEditMeeting:!!c.canWrite&&!!ev.canEditMeeting,canRemind:!!c.canWrite&&!!ev.canRemind,details:ev.details||{},ritmTaskId:ev.ritmTaskId||'',mapRef:mindUI.refFor(c.calendarId,ev.id),invitationText:ev.invitationText||'',meetingUrl:ev.meetingUrl||'',meetStatus:ev.meetStatus||'',id:'g_'+c.id+':'+ev.id,gid:ev.id,title:ev.title||'Без названия',google:true,cat:c.id,calendarId:c.calendarId,connectionId,date,until,start:ev.allDay?540:minutes(a),end,all:ev.allDay,etag:ev.etag,readOnly:!c.canWrite||!!ev.readOnly,notes:''}
}
function iso(d,m=0){let a=new Date(d+'T00:00:00');a.setMinutes(m);return a.toISOString()}
async function readGoogle(){
 if(!connected||!googleCategories.length)return;
 const n=++seq,from=iso(focusView.active?today():dates[0]),to=focusView.active?new Date(Date.now()+86400000).toISOString():iso(addDays(dates.at(-1),1));
 const fresh=[],errors=[],successful=new Set();
 reading++;
 try{
  for(const c of googleCategories){
   try{
    const r=await googleRequest('gRead',{from,to,calendarId:c.calendarId});
    if(n!==seq)return;
    fresh.push(...r.events.map(ev=>googleTask(ev,c)));successful.add(c.calendarId)
   }catch(e){
    if(n!==seq)return;
    errors.push(c.name+': '+e.message);
    fresh.push(...remote.filter(t=>t.cat===c.id))
   }
  }
  if(n!==seq)return;
  await calendarLinks.reconcile(fresh,successful,from,to,()=>n===seq);
  if(n!==seq)return;
  gError=errors.join('\n');remote=fresh;cloudLabel();
  mindUI.syncMeetings(fresh.filter(t=>successful.has(t.calendarId)));
  if(!drag)render()
 }finally{reading--}
}
function destination(t,read=false){
 const c=googleCategories.find(x=>x.id===t.cat);
 if(!connected||!c||t.connectionId!==connectionId||(t.calendarId&&t.calendarId!==c.calendarId))
  throw Error('Календарь изменился. Откройте событие заново.');
 if(!read&&(!c.canWrite||t.readOnly&&!(t.update&&t.canEditMeeting||t.personalReminders&&t.canRemind)))throw Error('Это событие доступно только для просмотра.');
 return c
}
async function writeGoogle(t,create){
 const c=destination(t);
 const event={id:t.gid,etag:t.etag,title:t.title,allDay:t.all,start:t.all?t.date:iso(t.date,t.start),end:t.all?addDays(t.until,1):iso(t.until,t.end)};
 if(create&&t.invitation)Object.assign(event,t.invitation);
 if(!create&&t.update)Object.assign(event,t.update);
 const r=t.seriesRequest
  ?await googleRequest(t.seriesRequest.followingConfirmed?'gWriteFollowing':'gWriteSeries',{calendarId:c.calendarId,event:t.seriesRequest,changes:event})
  :t.personalReminders
  ?await googleRequest('gReminders',{calendarId:c.calendarId,event:{id:t.gid,etag:t.etag,reminders:t.personalReminders}})
  :await googleRequest('gWrite',{calendarId:c.calendarId,create,event});
 destination(t);
 ++seq;const x=googleTask(r.event,c);
 mindUI.syncMeetings([x]);
 if(t.seriesRequest||event.recurrence||x.details.recurrence?.length){
  // Only render instances, never insert a second block for the parent.
  await readGoogle();return x
 }
 remote=[...remote.filter(t=>t.id!==x.id),x];render();return x
}
async function deleteGoogle(t){
 const c=destination(t);
 await googleRequest('gDelete',{calendarId:c.calendarId,event:{id:t.gid,etag:t.etag}});
 if(t.mapRef)mindUI.unlink(t);
 ++seq;remote=remote.filter(x=>x.id!==t.id);readGoogle()
}

let lastDate=today();
async function boot(){
 try{
  const raw=localStorage.getItem(storageKey);
  if(raw)db=validate(JSON.parse(raw));
  else if(bridge){let r=await request('seed');if(r.error)throw Error(r.error);if(r.data)db=validate({...empty(),tasks:r.data.tasks,cats:r.data.cats})}
 }catch(e){$('question').textContent='Не удалось открыть данные';$('detail').textContent='Локальная копия оставлена без изменений. '+e.message;$('yes').hidden=true;$('ask').querySelector('[data-close]').hidden=true;$('ask').oncancel=e=>e.preventDefault();$('ask').showModal();return}
 render();center();save();initDone=true;
 if(bridge)await googleAction('Проверяем подключение…',async()=>{await googleRequest('gStatus');if(connected)await loadCalendars()})
}
setInterval(()=>{if(!initDone||drag)return;if(today()!==lastDate){if(selected===lastDate)navigate(today(),true);else render();lastDate=today()}timeMark()},10000);
// Also refresh calendar names, colours and permissions while the app stays open.
let catalogUpdated=0;
setInterval(()=>{
 if(!initDone||!connected||gBusy||reading||drag||document.querySelector('dialog[open]'))return;
 if(Date.now()-catalogUpdated>=300000)googleAction('Обновляем календари…',()=>loadCalendars());
 else readGoogle()
},60000);
boot();
