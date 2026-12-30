// One editor per calendar. Keep the account, calendar and revision from the moment it was opened.
const calendarSettings=(()=>{
 const dialog=document.createElement('dialog'),confirm=document.createElement('dialog');
 dialog.id='gcEditor';dialog.setAttribute('aria-labelledby','gcTitle');
 dialog.innerHTML=`
  <form id="gcForm" autocomplete="off">
   <div class="row gcHeader">
    <i id="gcDot"></i><div><small id="gcKind"></small><h2 id="gcTitle" class="cut"></h2></div>
    <button id="gcClose" type="button" class="icon push" title="Закрыть" aria-label="Закрыть">${icon('x')}</button>
   </div>
   <div id="gcBody">
    <div id="gcGrant" class="row"><p>Для изменения настроек в Google подтвердите доступ в браузере.</p>
     <button id="gcManage" type="button">Разрешить управление</button>
    </div>
    <div id="gcAccess"></div>
    <div id="gcColumns">
     <fieldset id="gcShared">
      <legend>Для всех с доступом</legend>
      <label>Название календаря<input id="gcSummary" maxlength="255" required></label>
      <label>Описание<textarea id="gcDescription" maxlength="4000" rows="2" placeholder="Добавить описание"></textarea></label>
      <label>Место<input id="gcLocation" maxlength="512" placeholder="Не указано"></label>
      <label>Часовой пояс<input id="gcZone" list="gcZones" maxlength="128" placeholder="Europe/Moscow" spellcheck="false"></label>
      <datalist id="gcZones"></datalist>
      <p id="gcLocked" hidden>Общие настройки может менять только владелец календаря.</p>
     </fieldset>
     <fieldset id="gcPersonal">
      <legend>Только для меня</legend>
      <label>Моё название в Google<input id="gcAlias" maxlength="255" aria-describedby="gcAliasHint"></label>
      <p id="gcAliasHint">Оставьте поле пустым, чтобы видеть общее название.</p>
      <div class="row gcPickerLine"><label for="gcColor">Цвет календаря</label>
       <div class="row push" id="gcPicker"><i></i><span id="gcHex"></span>${icon('edit')}<input id="gcColor" type="color"></div>
      </div>
      <div id="gcPalette" role="group" aria-label="Цвет календаря"></div>
      <label class="inline"><input id="gcSelected" type="checkbox">Показывать события в Google Календаре</label>
      <label class="inline" hidden><input id="gcHidden" type="checkbox">Скрыть из списка в Google Календаре</label>
     </fieldset>
    </div>
    <details id="gcReminders">
     <summary>Напоминания по умолчанию <span id="gcCount"></span></summary>
     <p>Для событий, которые используют настройки этого календаря. Укажите время до начала события.</p>
     <fieldset id="gcAlerts">
      <div id="gcRows"></div>
      <button id="gcAddReminder" type="button">${icon('plus')}Добавить напоминание</button>
     </fieldset>
    </details>
    <div class="row gcLink"><label for="gcLocal">Категория в «Ритме»</label><select id="gcLocal" class="push" aria-describedby="gcHint"></select></div>
    <p id="gcHint"></p>
   </div>
   <div id="gcNotice" class="row" hidden><p id="gcError" role="status"></p><button id="gcReload" type="button" hidden>Загрузить заново</button></div>
   <div class="row actions">
    <button id="gcHide" type="button" title="Прекратить синхронизацию на этом ПК">Убрать из «Ритма»</button>
    <button id="gcDelete" type="button" class="danger">${icon('trash')}Удалить в Google</button>
    <button id="gcUnsubscribe" type="button" class="danger" hidden>Отписаться в Google</button>
    <button id="gcCancel" type="button" class="push">Отмена</button>
    <button id="gcSave" type="submit" class="primary">Сохранить</button>
   </div>
  </form>`;
 confirm.id='gcConfirm';confirm.setAttribute('aria-labelledby','gcConfirmTitle');confirm.setAttribute('aria-describedby','gcWarning');
 confirm.innerHTML=`
  <h2 id="gcConfirmTitle"></h2><p id="gcWarning"></p>
  <label id="gcCheckLine"><span>Введите название <b id="gcExpected"></b></span><input id="gcCheck" autocomplete="off" spellcheck="false"></label>
  <div class="row actions"><button id="gcBack" class="push" type="button" autofocus>Назад</button>
   <button id="gcProceed" class="primary" type="button"></button></div>`;
 document.body.append(dialog,confirm);
 let calendar,account,initial,linked,busy=false;
 const colors=['#168b7a','#4abf80','#318de2','#7171dd','#b469dd','#e16f9d','#ee5a56','#f19d38','#d3c73c','#778492'];
 for(const hex of colors){
  const b=document.createElement('button');
  b.type='button';b.title=hex;b.style.setProperty('--gc',hex);
  b.onclick=()=>{$('gcColor').value=hex;colorPreview()};
  $('gcPalette').append(b)
 }
 function colorPreview(){
  const hex=$('gcColor').value;
  dialog.style.setProperty('--gcCurrent',hex);
  $('gcHex').textContent=hex.toUpperCase();
  for(const b of $('gcPalette').children)b.setAttribute('aria-pressed',String(b.title===hex))
 }
 $('gcColor').oninput=colorPreview;
 $('gcSelected').onchange=()=>{if($('gcSelected').checked)$('gcHidden').checked=false};
 $('gcHidden').onchange=()=>{if($('gcHidden').checked)$('gcSelected').checked=false};
 $('gcSummary').oninput=()=>{$('gcAlias').placeholder=$('gcSummary').value.trim();$('gcSummary').setCustomValidity('')};
 $('gcZone').oninput=()=>{$('gcZone').setCustomValidity('')};
 function alertCount(){
  const count=$('gcRows').children.length;
  $('gcCount').textContent=count||'Нет';
  $('gcAddReminder').hidden=count>=5
 }
 function addReminder(method='popup',minutes=10){
  const row=document.createElement('div');row.className='row gcAlert';
  row.innerHTML=`<select aria-label="Способ напоминания"><option value="popup">Уведомление</option><option value="email">Почта</option></select>
   <input type="number" aria-label="Время до начала" min="0" required>
   <select aria-label="Единицы времени"><option value="1">мин.</option><option value="60">ч.</option><option value="1440">дн.</option><option value="10080">нед.</option></select>
   <button type="button" class="icon danger" title="Убрать напоминание" aria-label="Убрать напоминание">${icon('x')}</button>`;
  const [delivery,value,unit,remove]=row.children;
  delivery.value=method;
  const step=minutes&&[10080,1440,60].find(n=>minutes%n===0)||1;
  unit.value=step;value.value=minutes/step;
  unit.onchange=()=>{value.max=40320/+unit.value};
  unit.onchange();
  remove.onclick=()=>{row.remove();alertCount()};
  $('gcRows').append(row);alertCount();return value
 }
 $('gcAddReminder').onclick=()=>addReminder().select();
 function read(){
  return {
   summary:$('gcSummary').value.trim(),summaryOverride:$('gcAlias').value.trim(),
   description:$('gcDescription').value,location:$('gcLocation').value.trim(),timeZone:$('gcZone').value.trim(),
   color:$('gcColor').value,selected:$('gcSelected').checked,
   ...(calendar.other?{hidden:$('gcHidden').checked}:{}),
   defaultReminders:Array.from($('gcRows').children,row=>{
    const [delivery,value,unit]=row.children;
    return {method:delivery.value,minutes:value.value===''?null:+value.value*+unit.value}
   })
  }
 }
 function diff(){
  return Object.fromEntries(Object.entries(read()).filter(([k,v])=>JSON.stringify(initial[k])!==JSON.stringify(v)))
 }
 // Saving personal settings must not detach a link when the calendar becomes read-only.
 const chosenLocal=()=>$('gcLocal').disabled?linked:$('gcLocal').value;
 const dirty=()=>linked!==chosenLocal()||Object.keys(diff()).length>0;
 function hint(){
  if($('gcLocal').disabled){
   $('gcHint').textContent=linked?'Привязка сохранена. Отправка задач приостановлена до получения прав на запись.':
    'Для привязки категории нужен доступ к созданию событий в этом календаре.';
   return
  }
  const choice=$('gcLocal').value;
  $('gcHint').textContent=choice?
   choice===linked?'Настройки отправки задач — в категории «Ритма».':
   'Новые разовые задачи будут отправляться в Google. Только название и время. Для прежних задач откройте категорию в «Ритме» и выберите «Перенести задачи».':
   linked?'После отвязки задачи и события останутся на месте.':'Выберите категорию, чтобы видеть её задачи и события календаря в одном фильтре.'
 }
 $('gcLocal').onchange=hint;
 function message(text='',reload=false){
  $('gcNotice').hidden=!text;
  $('gcNotice').classList.toggle('gcFailed',!busy);
  $('gcError').textContent=text;$('gcReload').hidden=!reload
 }
 function populate(c,expandAccess=false){
  calendar=structuredClone(c);
  sharing.mount(c,expandAccess);
  $('gcKind').textContent=c.other?'Другие календари · '+googleRoleLabel(c):c.primary?'Google Календарь · Основной':'Google Календарь';
  $('gcTitle').textContent=$('gcTitle').title=c.name;
  $('gcSummary').value=c.summary||c.name;
  $('gcAlias').value=c.summaryOverride||'';
  $('gcDescription').value=c.description||'';
  $('gcLocation').value=c.location||'';
  $('gcZone').value=c.timeZone||'';
  $('gcColor').value=c.color;
  $('gcHidden').parentElement.hidden=!c.other;
  $('gcHidden').checked=!!(c.other&&c.hidden);
  $('gcSelected').checked=!!c.selected&&!$('gcHidden').checked;
  if(!$('gcZones').children.length){
   const names=Intl.supportedValuesOf?.('timeZone')||[];
   const zones=new Set(['UTC',Intl.DateTimeFormat().resolvedOptions().timeZone,...names]);
   $('gcZones').replaceChildren(...Array.from(zones,zone=>new Option(zone,zone)))
  }
  $('gcSummary').oninput();$('gcZone').oninput();colorPreview();
  $('gcReminders').open=false;
  $('gcRows').replaceChildren();
  for(const r of c.defaultReminders||[])addReminder(r.method,r.minutes);
  alertCount();
  $('gcLocked').hidden=!c.other&&c.canEditShared!==false;
  $('gcGrant').hidden=canManage;
  $('gcShared').disabled=!canManage||c.other||c.canEditShared===false;
  $('gcPersonal').disabled=$('gcAlerts').disabled=!canManage;
  $('gcHide').hidden=c.other&&!googleCategories.some(x=>x.calendarId===c.id);
  $('gcDelete').hidden=c.primary||c.other||!c.canDelete;
  $('gcDelete').disabled=!canManage;
  $('gcDelete').title=canManage?'Удалить календарь и все его события':'Сначала разрешите управление в Google';
  $('gcUnsubscribe').hidden=!c.other||c.primary||!c.canUnsubscribe;
  $('gcUnsubscribe').disabled=!canManage;
  $('gcUnsubscribe').title=canManage?'Убрать подписку только из своего аккаунта':'Сначала разрешите управление в Google';
  linked=calendarLinks.localId(c.id)||'';
  $('gcLocal').disabled=c.other&&!c.canWrite;
  $('gcLocal').replaceChildren(new Option('Без привязки',''));
  for(const cat of db.cats){
   const occupied=calendarLinks.calendarId(cat.id);
   const other=occupied&&occupied!==c.id;
   const option=new Option(cat.name+(other?' · уже связана':''),cat.id);
   option.disabled=!!other;$('gcLocal').append(option)
  }
  $('gcLocal').value=linked;hint();
  initial=read();message();$('gcBody').scrollTop=0
 }
 function open(catId,expandAccess=false){
  if(dialog.open)return;
  const c=calendarList.find(x=>x.cat===catId);
  if(!c||!connectionId)return toast('Обновите список календарей Google.');
  account=connectionId;populate(c,expandAccess);dialog.showModal()
 }
 function current(checkRevision=true){
  const c=calendarList.find(x=>x.id===calendar.id&&x.cat===calendar.cat);
  if(!c||account!==connectionId)throw Error('Подключение или календарь изменились. Откройте настройки заново.');
  if(checkRevision&&calendar.etag!==c.etag)throw Error('Настройки календаря изменились в Google. Загрузите их заново.');
  return c
 }
 async function run(status,action){
  if(busy)return;
  busy=true;$('gcForm').inert=true;message(status);
  try{
   message(await action()||'')
  }catch(e){
   busy=false;
   message(e.message||'Не удалось выполнить операцию.',connectionId===account&&calendarList.some(c=>c.id===calendar.id))
  }finally{busy=false;$('gcForm').inert=false}
 }
 $('gcManage').onclick=()=>run('Подтвердите доступ в браузере…',async()=>{
  current(false);
  const chosen=$('gcLocal').value;
  if(!await manageGoogle())return 'Доступ к настройкам Google не предоставлен.';
  populate(current(false));
  if([...$('gcLocal').options].some(o=>!o.disabled&&o.value===chosen))$('gcLocal').value=chosen;
  hint()
 });
 $('gcAlerts').addEventListener('invalid',()=>{$('gcReminders').open=true},true);
 $('gcForm').onsubmit=e=>{
  e.preventDefault();
  const changes=diff(),chosen=chosenLocal();
  if('summary' in changes&&!changes.summary)return invalid('gcSummary','Введите название календаря');
  if('timeZone' in changes){
   try{new Intl.DateTimeFormat('ru',{timeZone:changes.timeZone})}
   catch{return invalid('gcZone','Выберите часовой пояс из списка')}
  }
  run('Сохраняем настройки…',async()=>{
   const remoteChanges=Object.keys(changes).length>0,localChanges=chosen!==linked;
   current(remoteChanges);
   if(localChanges&&linked!==(calendarLinks.localId(calendar.id)||''))throw Error('Привязка изменилась. Загрузите настройки заново.');
   if(remoteChanges){
    if(!canManage)throw Error('Для изменений в Google нужен доступ к управлению календарями.');
    await changeGoogleCalendar(calendar,changes)
   }
   if(localChanges){
    try{
     current(false);await calendarLinks.bind(chosen,calendar.id,true)
    }catch(error){
     if(!remoteChanges)throw error;
     initial=read();
     const latest=calendarList.find(c=>c.id===calendar.id&&c.cat===calendar.cat);
     if(latest&&account===connectionId)calendar=structuredClone(latest);
     throw Error('Настройки в Google сохранены. Не удалось изменить привязку. '+error.message)
    }
   }
   dialog.close()
  })
 };
 function confirmAction(action){
  if(busy||confirm.open)return;
  const deleting=action==='delete',unsubscribing=action==='unsubscribe',hiding=action==='hide',reloading=action==='reload';
  if(deleting&&(!canManage||calendar.primary||calendar.other||!calendar.canDelete))return;
  if(unsubscribing&&(!canManage||calendar.primary||!calendar.other||!calendar.canUnsubscribe))return;
  const name=calendar.name.trim();
  $('gcConfirmTitle').textContent=deleting?'Удалить календарь в Google?':unsubscribing?'Отписаться от календаря в Google?':hiding?'Убрать календарь из «Ритма»?':reloading?'Загрузить настройки заново?':'Отменить изменения?';
  $('gcWarning').textContent=(deleting?
   'Календарь «'+name+'» и все его события будут удалены в Google для всех пользователей. Это действие нельзя отменить. Локальные задачи останутся на ПК.':
   unsubscribing?'Календарь «'+name+'» исчезнет из вашего аккаунта Google на всех устройствах и из «Ритма». У остальных пользователей он останется. Локальные задачи сохранятся. Для повторной подписки может понадобиться ссылка или приглашение владельца.':
   hiding?'Синхронизация «'+name+'» на этом ПК прекратится. Календарь и события останутся в Google.':
   reloading?'Откроются последние загруженные настройки календаря.':'')+
   (dirty()?' Несохранённые изменения в этой форме будут потеряны.':'');
  $('gcCheckLine').hidden=!deleting;
  $('gcExpected').textContent='«'+name+'»';
  $('gcCheck').value='';
  const proceed=$('gcProceed');
  proceed.textContent=deleting?'Удалить в Google':unsubscribing?'Отписаться в Google':hiding?'Убрать из «Ритма»':reloading?'Загрузить':'Не сохранять';
  proceed.classList.toggle('gcRed',deleting||unsubscribing);proceed.disabled=deleting;
  $('gcCheck').oninput=()=>{proceed.disabled=!name||$('gcCheck').value.trim()!==name};
  proceed.onclick=()=>{
   const typed=$('gcCheck').value.trim();
   if(deleting&&(!name||name!==typed))return;
   confirm.close();
   if(action==='discard')return dialog.close();
   if(reloading)return run('Обновляем…',()=>populate(current(false)));
   run(deleting?'Удаляем календарь в Google…':unsubscribing?'Отменяем подписку в Google…':'Отключаем синхронизацию…',async()=>{
    const c=current(deleting||unsubscribing);
    if(deleting){
     if(!canManage||c.primary||c.other||!c.canDelete||c.name.trim()!==typed)throw Error('Календарь изменился. Проверьте его настройки.');
     await eraseGoogleCalendar(calendar,calendar.name)
    }else if(unsubscribing){
     if(!canManage||c.primary||!c.other||!c.canUnsubscribe||c.name.trim()!==name)throw Error('Подписка изменилась. Проверьте её настройки.');
     await unsubscribeGoogleCalendar(calendar)
    }else await hideGoogleCalendar(c);
    dialog.close()
   })
  };
  confirm.showModal();if(deleting)$('gcCheck').focus()
 }
 $('gcBack').onclick=()=>confirm.close();
 $('gcDelete').onclick=()=>confirmAction('delete');
 $('gcUnsubscribe').onclick=()=>confirmAction('unsubscribe');
 $('gcHide').onclick=()=>confirmAction('hide');
 $('gcReload').onclick=()=>confirmAction('reload');
 function close(){if(!busy&&!sharing.writing)dirty()?confirmAction('discard'):dialog.close()}
 $('gcCancel').onclick=$('gcClose').onclick=close;
 dialog.oncancel=e=>{e.preventDefault();close()};
 const newDialog=$('gcNew'),newForm=$('gcNewForm'),msg=$('gcNewMsg');
 let creating=false,createAccount='';
 function create(){
  if(!connected||!canManage)return openGoogle();
  if(gBusy||creating)return toast('Дождитесь окончания обновления Google.');
  createAccount=connectionId;
  newForm.reset();msg.hidden=true;$('gcCreate').disabled=false;
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  $('gcNewZone').value=zone;
  const choices=new Set([zone,'UTC',...(Intl.supportedValuesOf?.('timeZone')||[])]);
  $('gcNewZones').replaceChildren(...Array.from(choices,z=>new Option(z,z)));
  newDialog.showModal()
 }
 $('gcAdd').onclick=create;
 newDialog.oncancel=e=>{if(creating)e.preventDefault()};
 newForm.onsubmit=async e=>{
  e.preventDefault();
  if(creating||$('gcCreate').disabled)return;
  const summary=$('gcNewName').value.trim(),timeZone=$('gcNewZone').value.trim();
  function note(text,error=true){msg.textContent=text;msg.hidden=false;msg.classList.toggle('error',error)}
  if(!summary)return note('Введите название календаря.');
  if(calendarList.some(c=>[c.name,c.summary].some(v=>v.trim().toLowerCase()===summary.toLowerCase())))
   return note('Календарь с таким названием уже есть. Выберите другое, чтобы различать их.');
  try{new Intl.DateTimeFormat('ru',{timeZone})}catch{return note('Выберите часовой пояс из списка.')}
  if(!canManage||!connected||connectionId!==createAccount)return note('Аккаунт изменился. Откройте настройки заново.');
  if(gBusy)return note('Дождитесь окончания обновления Google.');
  const changes={summary,timeZone};
  if($('gcNewInfo').value.trim())changes.description=$('gcNewInfo').value.trim();
  if($('gcNewPlace').value.trim())changes.location=$('gcNewPlace').value.trim();
  creating=true;newForm.inert=true;note('Создаём календарь…',false);
  let confirmed=false,target;
  try{
   await calendarAction('Создаём календарь…',async()=>{
    const {createdId}=await googleRequest('gCalendarCreate',{changes});
    if(!createdId)throw Error('Google не вернул идентификатор календаря.');
    confirmed=true;
    await loadCalendars(true);
    target=calendarList.find(c=>c.id===createdId&&!c.primary);
    if(!target)throw Error('Календарь ещё не появился в списке.');
    await setEnabled(target,true)
   });
   newDialog.close();open(target.cat)
  }catch(error){
   // A timed-out POST may have succeeded. Refresh the catalogue before another attempt.
   $('gcCreate').disabled=true;
   note((confirmed?'Календарь создан. ':'Создание не подтверждено. ')+error.message+' Закройте форму и обновите список календарей Google.')
  }finally{creating=false;newForm.inert=false}
 };
 return {open,create}
})();
