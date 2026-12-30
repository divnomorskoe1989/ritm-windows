// Calendar management and account-scoped links. Calendar ids never go into the task export.
async function calendarAction(message,action){
 if(gBusy)throw Error('Дождитесь окончания обновления Google.');
 gBusy=message;gError='';cloudLabel();
 try{return await action()}
 catch(err){gError=err.message;throw err}
 finally{gBusy='';cloudLabel()}
}
async function manageGoogle(){
 return calendarAction('Подтвердите управление календарями в браузере…',async()=>{
  await googleRequest('gManageConnect');
  if(!connected||!canManage)throw Error('Google не предоставил доступ к управлению календарями.');
  await loadCalendars(true);
  return true
 })
}
const ensureCurrent=c=>{
 if(!connected||!c||c.account!==connectionId||!calendarList.some(x=>x.id===c.id&&x.cat===c.cat))
  throw Error('Календарь или подключение изменились. Откройте настройки заново.')
};
async function setEnabled(c,active){
 ensureCurrent(c);
 const previous=storedCalendars()||[];
 const selected=previous.filter(x=>x.id!==c.id);
 if(active)selected.push({id:c.id,cat:c.cat});
 localStorage.setItem(selectionKey,JSON.stringify({connectionId,selected}));
 const wanted=checkedCats();
 if(active)wanted.add(c.cat);else wanted.delete(c.cat);
 activateCalendars(calendarList.filter(x=>selected.some(y=>y.id===x.id)));
 drawChoices(wanted);cloudLabel();
 await readGoogle()
}
async function hideGoogleCalendar(c){
 await setEnabled(c,false)
}
async function calendarMutation(c,cmd,fields){
 ensureCurrent(c);
 if(!canManage||!c.etag)throw Error('Разрешите управление и обновите список календарей.');
 return calendarAction('Обновляем календарь Google…',async()=>{
  const {summary,description,location,timeZone}=c;
  try{
   await googleRequest(cmd,{calendarId:c.id,etag:c.etag,expected:{summary,description,location,timeZone},...fields})
  }catch(err){
   if(connectionId===c.account)await loadCalendars(true).catch(()=>{});
   throw err
  }
  if(cmd==='gCalendarDelete'||cmd==='gCalendarUnsubscribe'){
   calendarLinks.forget(c.id);
   mindUI.forgetCalendar(c.id);
   await setEnabled(c,false);
   calendarList=calendarList.filter(x=>x.id!==c.id);
   drawChoices(checkedCats())
  }
  try{await loadCalendars(true)}
  catch{throw Error('Google подтвердил изменение. Не удалось обновить список. Нажмите «Обновить» в интеграции Google.')}
 })
}
function changeGoogleCalendar(c,changes){
 return calendarMutation(c,'gCalendarUpdate',{changes})
}
async function unsubscribeGoogleCalendar(c){
 if(!c.other||c.primary||c.canDelete||!c.canUnsubscribe)throw Error('Это не подписка.');
 await calendarMutation(c,'gCalendarUnsubscribe',{confirmed:true,confirmName:c.name.trim()});
 if(calendarList.some(x=>x.id===c.id))throw Error('Google ещё показывает подписку. Обновите список перед повторной попыткой.');
 toast('Подписка удалена из вашего Google Календаря.')
}
async function eraseGoogleCalendar(c,confirmName){
 if(!c.canDelete||c.primary||confirmName!==c.name.trim())throw Error('Удаление этого календаря не подтверждено.');
 return calendarMutation(c,'gCalendarDelete',{confirmName})
}
const calendarLinks=(()=>{
 const key='ritm.google.links.v1',picker=$('pairSelect'),tools=$('pairTools');
 paths.paired='M9 15l6-6m-2-2 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0m0 2-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0';
 let state=null,original='',account='';
 function data(){
  if(!state||state.account!==connectionId){
   let stored;
   try{stored=JSON.parse(localStorage.getItem(key))}catch{}
   state=connectionId&&stored?.account===connectionId&&Array.isArray(stored.pairs)&&Array.isArray(stored.tasks)?stored:{account:connectionId,pairs:[],tasks:[]}
  }
  return state
 }
 function persist(next){
  if(!connectionId||next.account!==connectionId)throw Error('Подключение Google изменилось.');
  localStorage.setItem(key,JSON.stringify(next));state=next
 }
 function reset(){state=null;localStorage.removeItem(key)}
 const pair=id=>data().pairs.find(p=>p.local===id);
 const localId=cal=>data().pairs.find(p=>p.cal===cal)?.local||'';
 const calendarId=id=>pair(id)?.cal||'';
 function partner(id){
  if(isGoogle(id)){
   const c=googleCategories.find(x=>x.id===id);
   return c?localId(c.calendarId):''
  }
  const cal=calendarId(id);
  return cal?googleCategories.find(c=>c.calendarId===cal)?.id||'':''
 }
 const matches=(a,b)=>a===b||partner(a)===b;
 function heading(id){
  if(id===googleCategories.find(c=>c.other)?.id)return '<div class="pairHeading">'+icon('cloud')+'Другие календари<button data-subscribe type="button" class="icon push" aria-label="Добавить календарь по ссылке" title="Добавить календарь по ссылке">'+icon('plus')+'</button></div>';
  if(id===googleCategories[0]?.id)return '<div class="pairHeading">'+icon('cloud')+'Google Календарь'+(canManage?'<button class="icon push" type="button" data-new-calendar title="Создать календарь в Google" aria-label="Создать календарь в Google">'+icon('plus')+'</button>':'')+'</div>';
  if(googleCategories.length&&id==='c0')return '<div class="pairHeading">Ритм</div>';
  return ''
 }
 function badge(id){
  const other=partner(id);
  return other?'<span class="paired" title="'+esc('Связано с «'+catOf(other).name+'»')+'">'+icon('paired')+'</span>':''
 }
 function detachLocal(local){
  if(!calendarId(local))return;
  persist({...data(),pairs:data().pairs.filter(p=>p.local!==local)})
 }
 function forget(cal){
  persist({...data(),pairs:data().pairs.filter(p=>p.cal!==cal),tasks:data().tasks.filter(t=>t.cal!==cal)})
 }
 async function bind(local,cal,auto=true){
  const c=calendarList.find(x=>x.id===cal);ensureCurrent(c);
  if(local&&!c.canWrite)throw Error('Для привязки нужен календарь с правом записи.');
  if(local&&!db.cats.some(x=>x.id===local))throw Error('Категория больше недоступна.');
  if(local&&calendarId(local)&&calendarId(local)!==cal)throw Error('Категория уже связана с другим календарём.');
  const pairs=data().pairs.filter(p=>p.cal!==cal);
  if(local)pairs.push({local,cal,auto:localId(cal)===local?pair(local).auto:auto});
  persist({...data(),pairs});
  if(local){
   db.hidden=db.hidden.filter(id=>id!==local&&id!==c.cat);save();
   if(!googleCategories.some(x=>x.calendarId===cal))await setEnabled(c,true)
  }
  render()
 }
 function setup(c){
  original=c?.id||'';account=connectionId;
  $('pairing').hidden=!connected||!calendarList.length;
  picker.replaceChildren(new Option('Без привязки',''));
  const current=calendarId(original);
  for(const g of calendarList){
   const taken=localId(g.id),busy=taken&&taken!==original;
   const o=new Option(calendarLabel(g)+(!g.canWrite?' · только просмотр':busy?' · '+catOf(taken).name:''),g.id);
   o.disabled=!!busy||!g.canWrite;picker.add(o)
  }
  if(current&&!calendarList.some(g=>g.id===current)){
   const missing=new Option('Календарь недоступен',current);missing.disabled=true;picker.add(missing)
  }
  picker.value=current;
  picker.onchange=()=>{
   const selected=calendarList.find(g=>g.id===picker.value);
   tools.hidden=!selected||selected.id!==current;
   $('pairInfo').textContent=!selected?(current?'Отвязка сохранит задачи и события на своих местах.':'Выберите календарь, чтобы видеть его события вместе с задачами категории.'):'Новые задачи появятся в календаре как события. Передаются только название и время. Старые задачи можно выбрать после сохранения.';
   $('pairEdit').onclick=()=>{calendarSettings.open(selected.cat);$('gcEditor').addEventListener('close',()=>setup(c),{once:true})};
   configureTransfer(c,selected,current)
  };
  picker.onchange()
 }
 function apply(id){
  if(!connected||connectionId!==account||$('pairing').hidden)return;
  const cal=picker.value;
  if(cal&&!calendarList.some(g=>g.id===cal))return;
  if(cal&&!calendarList.find(g=>g.id===cal)?.canWrite)return;
  if(cal===calendarId(id))return setAuto(id);
  detachLocal(id);
  if(cal)bind(id,cal,$('pairAuto').checked).catch(e=>toast(e.message))
 }

 const auto=$('pairAuto'),transfer=$('pairTransfer'),single=$('syncOne');
 const activeCalendar=id=>writableGoogle().find(c=>c.calendarId===calendarId(id));
 function configureTransfer(c,g,current){
  auto.parentElement.hidden=!g?.canWrite;
  auto.checked=!!g&&(current!==g.id||!!pair(original)?.auto);
  window.showCalendarAccess($('pairAccess'),g);
  transfer.hidden=!g||g.id!==current||!activeCalendar(original);
  transfer.onclick=()=>openTransfer(c,g);
  if(g&&!g.canWrite)$('pairInfo').textContent='Отправка приостановлена. Календарь доступен только для просмотра.';
  else if(g&&g.id===current&&!activeCalendar(original))$('pairInfo').textContent='Синхронизация приостановлена. Включите календарь в интеграции Google.'
 }
 function setAuto(id){
  const p=pair(id);
  if(p&&p.auto!==auto.checked)persist({...data(),pairs:data().pairs.map(x=>x===p?{...p,auto:auto.checked}:x)})
 }
 const shape=({title,all,date,until,start,end})=>({title,all:!!all,date,until,start:all?540:start,end:all?570:end});
 const signature=t=>JSON.stringify(shape(t));
 const getTask=id=>db.tasks.find(t=>t.id===id);
 const record=t=>t&&data().tasks.find(r=>r.task===t.id&&r.cal===calendarId(t.cat)&&!t.annual);
 const eligible=t=>t&&!t.google&&!t.annual&&!t.meeting;
 const jobs=new Set();
 function masked(ev){
  const local=localId(ev.calendarId);
  if(!local)return false;
  const r=data().tasks.find(x=>x.cal===ev.calendarId&&x.gid===ev.gid&&x.tag===ev.ritmTaskId);
  const t=r&&getTask(r.task);
  return t?.cat===local&&eligible(t)
 }
 function field(t,reset=true){
  const id=$('category').value,dest=activeCalendar(id);
  const kind=$('edit').classList.contains('meetingEditor'),r=record(t);
  const linked=dest&&r&&t.cat===id;
  const visible=!!dest&&!kind&&!$('annual').checked;
  const access=$('taskAccess'),target=calendarList.find(c=>c.cat===id||visible&&c.id===dest.calendarId);
  access.hidden=!target;
  if(access.dataset.id!==(target?.id||'')){
   access.dataset.id=target?.id||'';
   window.showCalendarAccess(access,target)
  }
  $('syncLine').hidden=!visible;
  if(reset||single.dataset.cat!==id)single.checked=!!linked||(!t&&!!pair(id)?.auto);
  single.dataset.cat=id;single.disabled=!!linked;
  $('syncCaption').textContent=(linked?'Связано с «':'Создать событие в «')+(dest?.name||'')+'»';
  $('syncHelp').textContent=linked?(r.error||'Изменения названия и времени синхронизируются. При смене категории событие останется в Google.'):'В Google попадут только название и время. Изменения будут синхронизироваться в обе стороны.';
  if(!visible&&!kind&&r&&t.cat===id&&$('annual').checked){
   $('syncLine').hidden=false;single.disabled=true;single.checked=false;
   $('syncCaption').textContent='Повторяющаяся задача останется на ПК';
   $('syncHelp').textContent='Исходное событие в Google сохранится без изменений.'
  }
 }
 function replaceRecord(r,next){
  if(!data().tasks.includes(r))return;
  persist({...data(),tasks:next?data().tasks.map(x=>x===r?next:x):data().tasks.filter(x=>x!==r)})
 }
 function applyEvent(r,t,ev){
  if(!ev||ev.gid!==r.gid||ev.ritmTaskId!==r.tag)throw Error('Google вернул другое событие. Обновление остановлено.');
  if(r.base&&signature(t)!==r.base&&signature(t)!==signature(ev)&&signature(ev)!==r.base)
   throw Error('Запись изменена с обеих сторон. Проверьте версии в категории.');
  const modified=signature(t)!==signature(ev)&&(!r.base||signature(t)===r.base);
  const before=shape(t);
  if(modified)Object.assign(t,shape(ev));
  if(modified&&!save()){Object.assign(t,before);throw Error('Не удалось сохранить изменение на ПК.')}
  if(modified&&t.mapRef&&before.title!==t.title){mindUI.renameTopic(t,t.title);save()}
  const pending=signature(t)!==signature(ev);
  replaceRecord(r,{...r,etag:ev.etag,base:signature(ev),error:pending?'Изменения ещё не отправлены.':'',readOnly:ev.readOnly})
 }
 // Each event has its own random id and private marker. Never match by title or date.
 async function publish(t,force=false){
  const dest=activeCalendar(t.cat),cal=dest?.calendarId,account=connectionId;
  if(!dest||!eligible(t)||jobs.has(t.id)||!db.tasks.includes(t))return;
  const valid=()=>account===connectionId&&activeCalendar(t.cat)?.calendarId===cal&&db.tasks.includes(t);
  let r=record(t);
  if(r?.base===signature(t)&&!force)return;
  jobs.add(t.id);
  try{
   if(!r){
    r={task:t.id,cal,gid:uid(),tag:uid(),base:'',etag:'',error:'Отправка не завершена.'};
    persist({...data(),tasks:[...data().tasks,r]})
   }else if(!r.etag||force){
    const res=await googleRequest('gGet',{calendarId:cal,event:{id:r.gid}});
    if(!valid())return;
    if(res.event){
     if(res.event.ritmTaskId!==r.tag)throw Error('Нельзя изменить чужое событие.');
     if(signature(googleTask(res.event,dest))===signature(t)){
      applyEvent(r,t,googleTask(res.event,dest));return
     }
     if(!force)throw Error('Событие уже создано. Проверьте его перед обновлением.');
     r.etag=res.event.etag
    }else if(!res.missing)throw Error('Не удалось проверить событие в Google.');
    else if(r.etag)throw Error('В Google событие удалено. Сначала снимите связь с задачей.')
   }
   if(!valid())return;
   const event={id:r.gid,ritmTaskId:r.tag,etag:r.etag,title:t.title,allDay:!!t.all,
     start:t.all?t.date:iso(t.date,t.start),end:t.all?addDays(t.until,1):iso(t.until,t.end)};
   const res=await googleRequest('gWrite',{calendarId:cal,create:!r.etag,event});
   if(!valid())return;
   const ev=googleTask(res.event,dest);
   if(ev.gid!==r.gid||ev.ritmTaskId!==r.tag||!ev.etag)throw Error('Проверьте создание события в Google.');
   ++seq;
   replaceRecord(r,{...r,etag:ev.etag,base:signature(ev),error:signature(ev)===signature(t)?'':'Есть неотправленные изменения.'});
   remote=remote.filter(x=>x.calendarId!==cal||x.gid!==ev.gid);remote.push(ev)
  }catch(e){
   if(valid()&&r)replaceRecord(r,{...r,error:e.message});
   throw e
  }finally{jobs.delete(t.id);if(valid())render()}
 }
 function after(t,send){
  if(!send||!eligible(t)||!activeCalendar(t.cat))return;
  publish(t).catch(e=>toast('Сохранено на ПК. '+e.message))
 }
 function selected(t){return eligible(t)&&!$('syncLine').hidden&&single.checked&&!!activeCalendar(t.cat)}
 function shouldAuto(id){return !!pair(id)?.auto&&!!activeCalendar(id)}
 async function reconcile(fresh,successful,from,to,valid){
  const account=connectionId;
  for(const r of [...data().tasks]){
   if(!valid()||account!==connectionId)return;
   const t=getTask(r.task),dest=t&&activeCalendar(t.cat);
   if(!eligible(t)||dest?.calendarId!==r.cal||!successful.has(r.cal)||jobs.has(t.id))continue;
   let ev=fresh.find(v=>v.calendarId===r.cal&&v.gid===r.gid);
   if(!ev&&(!r.etag||iso(t.date,t.all?0:t.start)>=to||iso(t.until,t.all?1440:t.end)<=from))continue;
   if(drag||$('edit').open&&editing===t)continue;
   try{
    // Absence from the visible week can simply mean the event moved.
    if(!ev){
     const result=await googleRequest('gGet',{calendarId:r.cal,event:{id:r.gid}});
     if(!valid()||account!==connectionId)return;
     if(!data().tasks.includes(r)||jobs.has(t.id)||$('edit').open&&editing===t)continue;
     if(result.missing){
      replaceRecord(r,null);
      toast('Событие удалено в Google. Задача осталась на ПК.');continue
     }
     ev=googleTask(result.event,dest)
    }
    if(ev.etag!==r.etag||ev.ritmTaskId!==r.tag)applyEvent(r,t,ev)
   }catch(e){if(account===connectionId&&valid())replaceRecord(r,{...r,error:e.message})}
  }
 }
 function openTransfer(c,g){
  window.showCalendarAccess($('transferAccess'),g);
  const dialog=$('transfer'),rows=$('transferRows'),send=$('transferGo'),account=connectionId;
  let busy=false;
  $('transferInfo').textContent='Из «'+c.name+'» в Google · '+calendarLabel(g);
  $('transferReport').textContent='';
  function draw(){
   rows.replaceChildren();
   const tasks=db.tasks.filter(t=>t.cat===c.id&&eligible(t)&&!t.done).sort((a,b)=>a.date.localeCompare(b.date)||a.start-b.start);
   for(const t of tasks){
    const r=record(t),row=document.createElement('label');
    row.className='sendTask';
    const sent=r?.base===signature(t)&&!r.error;
    row.innerHTML='<input type="checkbox"><span><strong></strong><small></small></span>';
    row.firstChild.value=t.id;
    row.firstChild.disabled=!!sent||jobs.has(t.id);
    row.querySelector('strong').textContent=t.title;
    row.querySelector('small').textContent=fmt(t.date,{day:'numeric',month:'short',year:'numeric'})+' · '+(t.all?'Весь день':hm(t.start)+' – '+hm(t.end))+(sent?' · Связано':r?.error?' · '+r.error:'');
    if(r?.error){
     row.classList.add('sendError');
     row.querySelector('small').textContent+=' При повторе данные из «Ритма» могут заменить название и время в Google.'
    }
    rows.append(row)
   }
   if(!tasks.length)rows.textContent='Нет открытых разовых задач.';
   $('transferAll').checked=false;update()
  }
  const picked=()=>[...rows.querySelectorAll('input:checked')].map(el=>getTask(el.value)).filter(Boolean);
  function update(){const n=picked().length;send.disabled=!n;send.textContent=n?'Отправить · '+n:'Отправить'}
  $('transferAll').onchange=e=>{for(const box of rows.querySelectorAll('input:enabled'))if(!e.target.checked||!box.closest('.sendError'))box.checked=e.target.checked;update()};
  rows.onchange=update;
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  send.onclick=async()=>{
   if(busy||connectionId!==account||calendarId(c.id)!==g.id)return;
   const chosen=picked();let sent=0,errors=0;
   busy=true;dialog.querySelector('fieldset').disabled=true;send.disabled=$('transferCancel').disabled=true;
   try{
    for(const t of chosen){
     if(connectionId!==account||!activeCalendar(c.id)||calendarId(c.id)!==g.id)break;
     $('transferReport').textContent='Отправка · '+(sent+errors+1)+' из '+chosen.length;
     try{await publish(t,!!record(t)?.error);sent++}catch{errors++}
    }
    $('transferReport').textContent='Отправлено · '+sent+(errors?'   Не отправлено · '+errors:'')
   }finally{
    busy=false;dialog.querySelector('fieldset').disabled=false;$('transferCancel').disabled=false;draw()
   }
  };
  draw();dialog.showModal()
 }
 return {localId,calendarId,partner,matches,bind,heading,badge,setup,apply,detachLocal,reset,forget,field,selected,shouldAuto,record,after,reconcile,masked}
})();
