// An explicit review is required for every mutation. Never persist ACLs or draft recipients.
const sharing=(()=>{
 const panel=$('sharePanel'),review=$('shareReview'),msg=$('shareMsg'),list=$('shareList');
 const role=$('shareRole'),mail=$('shareMail'),form=$('shareForm');
 const visibility=$('shareVisibility'),target=$('shareTarget');
 const grants={
  freeBusyReader:['Только занятость','Видно, когда вы заняты. Названия и подробности скрыты.'],
  reader:['Просмотр событий','Видны подробности обычных событий. У личных событий детали скрыты.'],
  writerWithoutPrivateAccess:['Правка открытых событий','Можно менять события. У личных событий детали скрыты.'],
  writer:['Редактирование','Можно добавлять, менять и удалять события, видеть личные события и список доступа.'],
  owner:['Управление','Можно редактировать все события и менять права других людей, в том числе открывать календарь для всех.']
 };
 const label=r=>grants[r]?.[0]||'Другие права';
 const options=()=>Object.entries(grants).map(([v,[s]])=>new Option(s,v));
 role.replaceChildren(...options());
 role.onchange=()=>$('shareHint').textContent=grants[role.value][1];
 mail.oninput=()=>mail.setCustomValidity('');
 target.onchange=()=>{
  mail.value='';mail.setCustomValidity('');
  mail.placeholder=target.value==='group'?'Почта группы':'Имя или почта'
 };
 const editor=$('gcEditor'),fold=$('sharePeople');
 $('gcAccess').after(panel);
 let calendar,snapshot,busy=false,dirty=false,writing=false,revision=0;
 const name=r=>r.type==='default'?'Все в интернете':({group:'Группа · ',domain:'Домен · '}[r.type]||'')+(r.value||'Неизвестный получатель');
 const safe=r=>r.locked===false&&!!r.id&&!!r.etag&&['user','domain','group','default'].includes(r.type);
 function notice(text='',error=false){
  msg.textContent=text;msg.hidden=!text;msg.classList.toggle('error',error);
  $('shareReload').hidden=!error;
  if(text&&writing)$('gcBody').scrollTop=0
 }
 function lock(value){
  busy=value;
  panel.querySelectorAll('button,select,input').forEach(el=>el.disabled=value);
  panel.setAttribute('aria-busy',String(value))
 }
 function writingAccess(flag){
  writing=flag;$('gcForm').inert=flag;
  if(flag)lock(true)
 }
 function resetForm(){
  target.value='user';target.onchange();role.value='reader';role.onchange()
 }
 function item(owner,r){
  const row=document.createElement('article'),who=document.createElement('span'),rights=document.createElement('small');
  who.textContent=owner||name(r);row.append(who);
  const can=snapshot.editable&&!owner&&safe(r);
  const canEdit=can&&['user','group'].includes(r.type)&&grants[r.role];
  if(canEdit){
   const picker=document.createElement('select');
   picker.setAttribute('aria-label','Права · '+name(r));picker.replaceChildren(...options(),new Option('Убрать доступ','remove'));picker.value=r.role;
   picker.onchange=()=>{
    const choice=picker.value;picker.value=r.role;
    if(choice==='remove')preview('remove',[r]);
    else if(choice!==r.role)preview('change',[r],choice)
   };
   row.append(picker)
  }else{
   rights.textContent=owner?r:label(r.role);row.append(rights)
  }
  if(can&&!canEdit&&(r.type!=='domain'||snapshot.publicRule||snapshot.others.filter(x=>x.type==='domain').length>1)){
   const remove=document.createElement('button');remove.type='button';remove.textContent='Убрать';
   remove.setAttribute('aria-label','Убрать доступ · '+name(r));
   remove.onclick=()=>preview('remove',[r]);row.append(remove)
  }else if(!owner&&r.type==='group'&&/@families\.google\.com$/i.test(r.value)){
   const hint=document.createElement('small');hint.textContent='Состав семьи меняется в аккаунте Google.';who.append(hint)
  }
  list.append(row)
 }
 // Only offer narrower scopes that correspond to distinct sets of existing grants.
 // The menu always shows the last confirmed state while the review is open.
 function visibilityMenu({editable,others,publicRule,ownerElsewhere}){
  const domains=others.filter(r=>r.type==='domain');
  const broad=others.filter(r=>r.type==='default'||r.type==='domain');
  const named=others.length>broad.length;
  const current=publicRule?publicRule.role:domains.length?'domain':named?'named':'private';
  const allowed=editable&&!ownerElsewhere&&(!publicRule||safe(publicRule));
  $('shareChoice').hidden=!allowed;$('shareState').hidden=allowed;
  visibility.replaceChildren();
  if(!allowed)return;
  const add=(text,value,enabled=true)=>{
   const option=new Option(text,value);option.disabled=!enabled;visibility.add(option)
  };
  add('Только я','private',others.every(safe));
  if(named)add('Только добавленные','named',broad.every(safe));
  if(domains.length)add(named?'Домен и добавленные':'Все в домене','domain');
  add('Все в интернете · занятость','freeBusyReader');
  add('Все в интернете · события','reader');
  if(publicRule&&!['freeBusyReader','reader'].includes(current))add('Все в интернете · '+label(current),current,false);
  visibility.value=current;
  visibility.onchange=()=>{
   const next=visibility.value;visibility.value=current;
   if(next===current||busy)return;
   if(next==='private')preview('private',others);
   else if(next==='named')preview('named',broad);
   else if(next==='domain'&&publicRule)preview('remove',[publicRule]);
   else if(next==='freeBusyReader'||next==='reader')
    preview(publicRule?'change':'add',[publicRule||{type:'default',value:''}],next)
  }
 }
 function display(data){
  snapshot=data;
  const {editable,others,kind,publicRule,description,ownerElsewhere,dataOwner}=data;
  $('shareBanner').hidden=list.hidden=false;
  $('shareBanner').dataset.kind=kind;
  $('shareState').textContent={public:'Публичный календарь',shared:'Общий календарь',private:'Приватный календарь'}[kind];
  $('shareExplain').textContent=kind==='private'?'Гости по-прежнему видят встречи, на которые их пригласили.':
   kind==='shared'?'Доступ к календарю есть у тех, кто перечислен ниже.':description;
  visibilityMenu(data);
  $('shareGrant').hidden=canShare||!data.known;
  form.hidden=!editable;
  list.replaceChildren();item('Вы',data.known?'Владелец':'Управление');
  if(ownerElsewhere&&!others.some(r=>r.type==='user'&&r.value===dataOwner))item(dataOwner,'Владелец');
  for(const r of others)if(r!==publicRule||$('shareChoice').hidden)item('',r);
  list.hidden=editable&&list.childElementCount===1;
  fold.hidden=!editable&&list.hidden;
  const count=others.filter(r=>r!==publicRule).length;
  $('shareCount').textContent=count||'';
  const family=others.some(r=>!safe(r)&&r.type==='group'&&/@families\.google\.com$/i.test(r.value));
  $('shareFoot').hidden=!family;
  $('shareFoot').textContent=family?'Системный доступ семьи можно изменить только в Google.':''
 }
 async function refresh(success='',failed=false,verify=null){
  const rev=++revision,c=calendar;
  snapshot=null;lock(true);
  for(const id of ['shareGrant','shareBanner','sharePeople','shareForm','shareList','shareFoot'])$(id).hidden=true;
  notice('Проверяем права в Google…');
  try{
   ensureCurrent(c);
   const result=await googleRequest('gCalendarAccess',{calendarId:c.id});
   if(!editor.open||revision!==rev)return;
   ensureCurrent(c);
   const data=calendarAccessData(c,result);
   display(data);
   if(!failed&&success==='private'&&data.kind!=='private')notice('Google по-прежнему показывает общий доступ. Проверьте оставшиеся правила.',true);
   else if(!failed&&verify&&!verify(data))notice('Google принял запрос, но изменение пока не видно. Обновите список перед повторной попыткой.',true);
   else if(!failed&&!data.editable&&canShare)notice('Редактирование этого календаря недоступно. Проверьте, что вы его владелец.',true);
   else notice(success==='private'?'Google подтвердил приватный доступ.':success,failed)
  }catch(e){
   if(revision===rev)notice((failed?success+' ':'')+'Не удалось проверить доступ. '+e.message+' Нажмите «Обновить».',true)
  }finally{if(revision===rev)lock(false)}
 }
 function clear(){
  ++revision;
  if(dirty&&calendar?.account===connectionId){
   const hosts=[$('pairAccess'),$('taskAccess'),$('transferAccess'),...$('gAuditRows').children];
   for(const host of new Set(hosts)){
    if(host?.closest('dialog[open]')&&host.firstChild?.calendarKey===calendar.id)
     window.showCalendarAccess(host,calendar,host.parentElement===$('gAuditRows'))
   }
  }
  snapshot=calendar=null;dirty=false;visibility.onchange=null;list.replaceChildren();resetForm();notice();
  panel.hidden=true
 }
 function mount(c,expand){
  clear();
  const host=$('gcAccess');
  host.hidden=!c.other&&canManage&&(canShare||expand);
  if(!host.hidden){
   window.showCalendarAccess(host,c);return
  }
  calendar=c;
  host.replaceChildren();panel.hidden=false;fold.open=expand;
  refresh()
 }
 $('shareReload').onclick=()=>refresh();
 editor.addEventListener('close',()=>{if(!editor.open)clear()});
 async function authorize(){
  return calendarAction('Подтвердите изменение прав доступа в браузере…',async()=>{
   await googleRequest('gSharingConnect');
   if(!connected||!canShare)throw Error('Разрешение Google не получено. Прежнее подключение сохранено.')
  })
 }
 $('shareAuth').onclick=async()=>{
  if(busy)return;
  writingAccess(true);notice('Подтвердите разрешение в браузере…');
  try{ensureCurrent(calendar);await authorize();dirty=true;await refresh()}
  catch(e){notice(e.message,true);lock(false)}
  finally{writingAccess(false)}
 };
 $('gSharing').onclick=()=>authorize().catch(()=>{});
 $('sharePost').onsubmit=e=>{
  e.preventDefault();if(!snapshot?.editable||busy)return;
  const value=mail.value.trim(),id=value.toLowerCase();
  const me=calendarList.find(c=>c.primary)?.id?.toLowerCase();
  if(!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(value))return invalid('shareMail','Введите один полный адрес электронной почты.');
  if(id===me||id===calendar.id.toLowerCase()||/@(group\.calendar|families)\.google\.com$/i.test(id))
   return invalid('shareMail','Укажите адрес другого человека.');
  if(snapshot.others.some(r=>r.value?.toLowerCase()===id))return invalid('shareMail','Доступ уже есть. Выберите права в строке этого адреса.');
  preview('add',[{type:target.value,value}],role.value)
 };
 function preview(mode,rules,newRole=''){
  if(busy||!snapshot?.editable||!rules.length||review.open)return;
  const all=mode==='private',named=mode==='named',revoke=mode==='remove'||all||named;
  if(mode!=='add'&&rules.some(r=>!safe(r)||!snapshot.others.includes(r)))return;
  const publish=!revoke&&rules[0].type==='default';
  const action=all?'Сделать приватным':named?'Оставить доступ только добавленным':
   publish?(mode==='add'?'Открыть доступ всем в интернете':'Изменить публичный доступ'):
   revoke?(rules[0].type==='default'?'Закрыть публичный доступ':'Убрать доступ'):mode==='add'?'Дать доступ':'Изменить права';
  $('srTitle').textContent=action+'?';$('srCalendar').textContent=calendarLabel(calendar)+' · '+(calendar.primary?'основной календарь':'дополнительный календарь');
  const box=$('srRows');box.replaceChildren();
  for(const r of rules){
   const row=document.createElement('div'),detail=document.createElement('small');
   row.textContent=name(r);detail.textContent=(r.role?label(r.role)+' → ':'')+(revoke?'Доступ снят':label(newRole));
   row.append(detail);box.append(row)
  }
  $('srNote').textContent=all?'У всех перечисленных получателей доступ будет снят. Вы останетесь владельцем. Гости встреч сохранят приглашения.':
   named?'Доступ для перечисленных получателей будет закрыт. Права добавленных людей и групп сохранятся.':
   revoke?'Другие правила доступа и приглашения на встречи сохранятся.':
   publish?(newRole==='reader'?'Любой человек в интернете сможет видеть подробности обычных событий. У личных событий детали скрыты.':'Любой человек в интернете сможет видеть, когда вы заняты. Названия и подробности событий скрыты.')+' Для просмотра не потребуется вход в Google.':
   (rules[0].type==='group'?'Права получат все участники группы. ':'')+grants[newRole][1];
  $('srSend').hidden=revoke||publish;$('srNotify').checked=false;
  const go=$('srApply');go.textContent=publish?'Подтвердить доступ':named?'Оставить добавленных':action;go.classList.toggle('risk',publish||revoke||newRole==='owner');
  go.onclick=()=>{
   if(!review.open||busy)return;
   const notify=!revoke&&!publish&&$('srNotify').checked;
   review.close();apply(mode,rules,newRole,notify)
  };
  review.showModal()
 }
 review.onclose=()=>{if(!review.open){$('srRows').replaceChildren();$('srApply').onclick=null}};
 async function apply(mode,rules,newRole,notify){
  if(busy||!snapshot?.editable||!canShare)return;
  writingAccess(true);dirty=true;
  const action=mode==='private'||mode==='named'?'remove':mode;
  const publish=action!=='remove'&&rules[0].type==='default';
  let completed=0,error='';
  try{
   await calendarAction('Обновляем права в Google…',async()=>{
    for(const rule of rules){
     ensureCurrent(calendar);
     notice('Сохраняем в Google · '+(completed+1)+' из '+rules.length);
     await googleRequest('gAclWrite',{calendarId:calendar.id,action,rule,newRole,notify,confirmed:true,publicConfirmed:publish});
     ++completed
    }
   });
   if(mode==='add'&&!publish)resetForm()
  }catch(e){
   error=(rules.length>1?'Подтверждено изменений · '+completed+' из '+rules.length+'. ':'')+e.message
  }
  const first=rules[0];
  const unpublish=mode==='remove'&&first.type==='default';
  const verify=({others,kind,publicRule})=>{
   if(mode==='private')return kind==='private';
   if(mode==='named')return others.every(r=>r.type==='group'||r.type==='user');
   if(publish)return publicRule?.role===newRole;
   if(unpublish)return !publicRule;
   if(mode==='add')return others.some(r=>r.type===first.type&&r.value?.toLowerCase()===first.value.toLowerCase()&&r.role===newRole);
   if(mode==='change')return others.some(r=>r.id===first.id&&r.role===newRole);
   return !others.some(r=>r.id===first.id||(r.type===first.type&&r.value===first.value))
  };
  const result=mode==='private'?'private':mode==='named'?'Доступ оставлен только добавленным людям и группам.':unpublish?'Публичный доступ закрыт.':'Google подтвердил изменение доступа.';
  try{await refresh(error||result,!!error,verify)}
  finally{writingAccess(false)}
 }
 return {mount,get writing(){return writing}}
})();
