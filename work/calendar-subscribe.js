// Normalise locally. Only a Google calendar id goes to the API. External webcal feeds
// stay in the form until the user explicitly chooses to open Google's subscription page.
function parseSubscription(raw){
 const value=raw.trim(),bad='Вставьте ссылку на календарь, его идентификатор или адрес электронной почты.';
 if(!value||value.length>4000||/[\s\\<>"\x00-\x1f]/.test(value))throw Error(bad);
 function identifier(id){
  if(!id||!/^[^@\s:\/?&<>";,\\]{1,768}@[A-Za-z0-9._-]+\.[A-Za-z0-9-]+$/.test(id))throw Error(bad);
  return {id}
 }
 if(!value.includes('://'))return identifier(value);
 let u;
 try{u=new URL(value.replace(/^webcal:\/\//i,'https://'))}catch{throw Error(bad)}
 if(u.protocol!=='https:'||u.port||u.username||u.password)throw Error('Нужна защищённая ссылка https:// или webcal:// без логина и пароля.');
 const host=u.hostname.toLowerCase(),path=u.pathname;
 if(['calendar.google.com','www.google.com','google.com'].includes(host)){
  if(!path.startsWith('/calendar/')&&!['/calendar','/'].includes(path))throw Error(bad);
  if(u.searchParams.has('eid')||/\/event(?:edit)?(?:\/|$)/i.test(path)||u.searchParams.get('action')==='TEMPLATE')throw Error('Это ссылка на отдельное событие. Нужна ссылка на весь календарь.');
  const ical=path.match(/^\/calendar\/ical\/([^/]+)\/public\/(?:basic|full)\.ics$/i);
  if(ical)return identifier(decodeURIComponent(ical[1]));
  if(/\/private-/i.test(path))throw Error('Это секретная ссылка. Используйте идентификатор календаря или его общедоступный адрес.');
  const values=[...u.searchParams.getAll('cid'),...u.searchParams.getAll('src')];
  if(values.length!==1)throw Error('Нужна ссылка на один календарь с параметром cid или src.');
  let id=values[0].replaceAll(' ','+');
  if(/^webcal:\/\//i.test(id))return parseSubscription(id);
  if(!id.includes('@')){
   try{id=atob(id.replace(/-/g,'+').replace(/_/g,'/'))}catch{throw Error(bad)}
  }
  return identifier(id)
 }
 if(!host.includes('.')||/(\.local|\.localhost|\d)$/.test(host)||u.hash||path==='/'&&!u.search)throw Error('Нужен адрес общедоступного календаря iCal.');
 return {feed:u.href,host}
}
const subscriptions=(()=>{
 const dialog=$('subscribe'),form=$('subForm'),input=$('subUrl'),next=$('subNext'),info=$('subInfo'),msg=$('subMessage');
 let account='',busy=false,plan=null,prior;
 const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
 const byId=id=>calendarList.find(c=>same(c.id,id));
 function notice(text='',error=false){
  msg.textContent=text;msg.hidden=!text;msg.classList.toggle('error',error)
 }
 function reset(){
  plan=null;info.hidden=true;notice();next.textContent='Проверить';
  $('subAlternate').hidden=$('subOptions').hidden=true;$('subOptions').replaceChildren()
 }
 function open(){
  if(!connected||gBusy||dialog.open)return toast('Дождитесь подключения к Google.');
  account=connectionId;input.value='';reset();dialog.showModal();input.focus()
 }
 function verify(){if(!connected||account!==connectionId)throw Error('Подключение изменилось. Откройте форму заново.')}
 function show(name,description,button){
  $('subName').textContent=name;$('subWhat').textContent=description;
  info.hidden=false;next.textContent=button
 }
 function existing(c){
  plan={id:c.id,existing:true};
  const active=googleCategories.some(x=>x.calendarId===c.id);
  show(c.name,'Уже есть в Google · '+googleRoleLabel(c)+(c.hidden?' · скрыт в Google':'')+'. '+(active?'События уже подключены.':c.canSync?'Можно включить события только на этом ПК.':'Проверьте разрешение на просмотр событий.'),active||!c.canSync?'Показать в списке':'Включить в «Ритме»')
 }
 async function preview(){
  const item=parseSubscription(input.value);
  if(item.feed){
   plan=item;
   show('Календарь iCal · '+item.host,'Для подписки на всех устройствах подтвердите добавление в браузере в том же аккаунте. Ссылка будет передана Google и может сохраниться в истории браузера. Используйте только публичный адрес.','Продолжить в Google');
   return
  }
  const found=byId(item.id);if(found)return existing(found);
  if(!canManage){
   plan={grant:true};show('Нужно разрешение Google','Чтобы подписаться, разрешите «Ритму» управлять списком календарей.','Разрешить в Google');return
  }
  notice('Проверяем календарь в Google…');
  const data=await googleRequest('gCalendarPreview',{calendarId:item.id});
  verify();notice();
  if(data.existing||byId(data.calendarId)){
   if(!byId(data.calendarId))await loadCalendars(true);
   const c=byId(data.calendarId);if(!c)throw Error('Обновите список календарей.');return existing(c)
  }
  plan={id:data.calendarId,name:data.name,etag:data.etag};
  show(data.name,[data.calendarId,data.zone].filter(Boolean).join(' · ')+'\nКалендарь появится в вашем аккаунте Google на всех устройствах. '+(canReadOthers?'Доступные события загрузятся в «Ритм».':'Для загрузки событий потребуется отдельное разрешение.'),'Подписаться')
 }
 async function finish(id){
  verify();const c=byId(id);
  if(!c)throw Error('Календарь ещё не появился. Обновите список перед повторной попыткой.');
  if(c.canSync&&!googleCategories.some(x=>x.calendarId===c.id))await setEnabled(c,true);
  verify();dialog.close();
  if(!$('google').open)openGoogle();
  $('gFind').value='';selectGroup(c.other);
  const target=[...$('gCalendarList').querySelectorAll('input')].find(x=>x.value===c.cat)?.closest('.gChoiceRow');
  target?.scrollIntoView({block:'nearest'});target?.querySelector('button').focus();
  if(!gError)toast(c.canSync?'Календарь подключён':'Календарь в списке. Проверьте права на чтение событий.')
 }
 async function detect(){
  notice('Обновляем список календарей…');await loadCalendars(true);verify();
  const added=calendarList.filter(c=>c.other&&!prior.has(c.id));
  if(!added.length){notice('Новой подписки пока нет. Проверьте аккаунт и подтверждение в Google. Если ссылка не открылась, воспользуйтесь формой «Добавить по URL».',true);return}
  notice();
  const pick=$('subOptions');pick.replaceChildren(...added.map(c=>new Option(calendarLabel(c),c.id)));pick.hidden=false;
  plan={pick:true};$('subAlternate').hidden=true;
  show('Новые подписки в Google','Выберите добавленный календарь для «Ритма».','Показать в «Ритме»')
 }
 async function submit(){
  verify();notice();
  if(!plan)return preview();
  if(plan.grant){await manageGoogle();verify();reset();return preview()}
  if(plan.wait)return detect();
  if(plan.pick)return finish($('subOptions').value);
  if(plan.existing)return finish(plan.id);
  if(plan.feed){
   prior=new Set(calendarList.map(c=>c.id));
   await googleRequest('gFeedPage',{feed:plan.feed,confirmed:true});
   plan={wait:true};$('subAlternate').hidden=false;
   show('Подтвердите подписку в Google','Вернитесь сюда после добавления календаря в браузере и обновите список.','Обновить список');return
  }
  const {id,etag,name}=plan;
  notice('Добавляем календарь в Google…');
  const result=await googleRequest('gCalendarSubscribe',{calendarId:id,etag,confirmName:name,confirmed:true});
  verify();plan={id:result.calendarId,existing:true};
  next.textContent='Обновить список';
  await loadCalendars(true);await finish(result.calendarId)
 }
 async function run(action){
  if(busy)return;
  busy=true;form.inert=true;
  try{await action()}catch(e){
   if(!plan?.wait&&!plan?.pick)reset();
   notice(e.message,true)
  }finally{busy=false;form.inert=false}
 }
 $('subAlternate').onclick=()=>run(async()=>{
  verify();await googleRequest('gFeedPage',{confirmed:true});
  notice('Вставьте адрес в поле «URL календаря» в браузере, добавьте его и вернитесь к списку.')
 });
 input.oninput=reset;
 form.onsubmit=e=>{e.preventDefault();run(submit)};
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=()=>{input.value='';prior=null;reset();$('subName').textContent=$('subWhat').textContent=''};
 $('gByUrl').onclick=open;
 $('gFind').oninput=()=>selectGroup(showOther);
 return {open}
})();
