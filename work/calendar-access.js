function calendarAccessData(c,{rules,dataOwner,editable}){
  if(!Array.isArray(rules))throw Error('Google не вернул правила доступа.');
  const labels={freeBusyReader:'Только занятость',reader:'Просмотр событий',writerWithoutPrivateAccess:'Правка открытых событий',writer:'Редактирование',owner:'Управление'};
  const primary=calendarList.find(x=>x.primary)?.id?.toLowerCase();
  const isMe=s=>!!primary&&s?.toLowerCase()===primary;
  // A secondary calendar can be listed as its own ACL owner. Exact match only:
  // another calendar, group or delegated manager must still be shown.
  const calendarSelf=r=>!c.primary&&r.type==='user'&&r.role==='owner'&&
   c.id.endsWith('@group.calendar.google.com')&&r.value?.toLowerCase()===c.id.toLowerCase();
  const others=rules.filter(r=>r.role!=='none'&&!calendarSelf(r)&&!(r.type==='user'&&(r.self||isMe(r.value))));
  const ownerElsewhere=dataOwner&&!isMe(dataOwner)&&!c.primary;
  const publicRule=others.find(r=>r.type==='default'),hasGroup=others.some(r=>r.type==='group');
  const shared=others.length||ownerElsewhere;
  const known=primary&&(c.primary||isMe(dataOwner))&&rules.some(r=>r.type==='user'&&r.role==='owner'&&(r.self||isMe(r.value)));
  if(!shared&&!known)throw Error('Google не подтвердил владельца календаря.');
  const notice=publicRule?(publicRule.role==='freeBusyReader'?'Все в интернете видят время занятости.':'Все в интернете могут видеть подробности обычных событий.'):'Права на календарь целиком. У отдельных событий могут быть свои гости.';
  const kind=publicRule?'public':shared?'shared':'private';
  const description=shared?notice:'По правилам календаря доступ есть только у вас. Гости отдельных встреч видят приглашения.';
  others.sort((a,b)=>['default','domain','group','user'].indexOf(a.type)-['default','domain','group','user'].indexOf(b.type));
  return {labels,others,ownerElsewhere,dataOwner,kind,description,hasGroup,publicRule,isMe,known,editable:!!(canShare&&editable&&known)}
}
// Show the calendar's ACL on demand. No sharing data is written to storage.
window.showCalendarAccess=async function(host,c,overview=false){
 const section=document.createElement('details'),head=document.createElement('summary'),body=document.createElement('div');
 host.replaceChildren();if(!c)return;
 const account=connectionId;
 section.className='accessView';section.calendarKey=c.id;
 section.append(head,body);host.append(section);
 const current=()=>account===connectionId&&host.firstChild===section;
 function status(text,description,kind=''){
  section.dataset.access=kind;
  head.textContent=(overview?c.name+(c.primary?' (основной)':''):'Кто видит календарь')+' · '+text;
  if(overview||kind==='public')section.open=['shared','public'].includes(kind);
  body.replaceChildren();
  if(description&&!(overview&&kind==='shared')){const p=document.createElement('p');p.textContent=description;body.append(p)}
 }
 function line(name,role){
  const row=document.createElement('div'),label=document.createElement('span'),access=document.createElement('small');
  label.textContent=name;access.textContent=role;row.append(label,access);body.append(row)
 }
 if(c.other&&!['owner','writer'].includes(c.accessRole)){
  section.dataset.access='subscription';head.textContent=(overview?calendarLabel(c):'Ваши права')+' · '+googleRoleLabel(c);
  const p=document.createElement('p');
  p.textContent='Ваши права не позволяют видеть список участников. Личные настройки действуют только для вас.';
  body.append(p);return
 }
 if(!canManage){
  status('Доступ не проверен','Для просмотра списка подтвердите разрешения в настройках Google-календаря.');return
 }
 status('Проверяем…');
 try{
  ensureCurrent(c);
  const {rules,dataOwner}=await googleRequest('gCalendarAccess',{calendarId:c.id});
  if(!current())return;
  const {labels,others,ownerElsewhere,kind,description,hasGroup,isMe}=calendarAccessData(c,{rules,dataOwner});
  status({private:'Приватный',shared:'Общий',public:'Публичный'}[kind],description,kind);
  if(!c.other&&(overview||host.id==='gcAccess')){
   const button=document.createElement('button');
   button.type='button';button.className='shareManage';button.textContent='Управлять доступом';
   button.setAttribute('aria-label','Управлять доступом · '+calendarLabel(c));
   button.onclick=()=>overview?calendarSettings.open(c.cat,true):sharing.mount(c,true);host.append(button)
  }
  line('Вы',c.other?googleRoleLabel(c):c.primary||isMe(dataOwner)?'Владелец':'Управление');
  if(ownerElsewhere&&!others.some(r=>r.type==='user'&&r.value===dataOwner))line(dataOwner,'Владелец');
  for(const r of others){
   const prefix={domain:'Домен · ',group:'Группа · ',user:''}[r.type]||'';
   line(r.type==='default'?'Все в интернете':prefix+(r.value||'Неизвестный получатель'),r.type==='user'&&r.value===dataOwner?'Владелец':labels[r.role]||'Другие права')
  }
  if(hasGroup){const p=document.createElement('p');p.textContent='Для групп показан адрес группы. Состав участников Google Календарь не раскрывает.';body.append(p)}
 }catch(e){
  if(current()){
   status('Доступ не проверен',e.message);
   const button=document.createElement('button');button.type='button';button.textContent='Повторить';
   button.onclick=()=>window.showCalendarAccess(host,c,overview);body.append(button)
  }
 }
};

$('gAccessAll').onclick=async()=>{
 const dialog=$('gAudit'),rows=$('gAuditRows'),progress=$('gAuditStatus');
 if(dialog.open||gBusy||!canManage||!connected)return;
 const list=calendarList.slice(),account=connectionId;
 const hosts=list.map(()=>document.createElement('div'));
 rows.replaceChildren(...hosts);
 progress.textContent='Запрашиваем правила доступа…';
 dialog.onclose=()=>rows.replaceChildren();
 dialog.showModal();
 for(const [i,c] of list.entries()){
  if(!dialog.open||!hosts[i].isConnected||connectionId!==account)return;
  progress.textContent='Проверяем календарь '+(i+1)+' из '+list.length;
  await window.showCalendarAccess(hosts[i],c,true)
 }
 if(dialog.open&&connectionId===account)progress.textContent='Календарей в списке · '+list.length
};
