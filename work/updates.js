;(()=>{
 if(!bridge||window.__ritmSmoke)return;
 const auto=$('updateAuto'),notice=$('updateNotice'),dialog=$('releaseDialog');
 const dock=$('updateDock'),badge=$('updateBadge'),cache='available.'+$('updateVersion').textContent;
 const status=$('updateStatus'),progress=$('updateProgress'),button=$('updateCheck');
 const day=86400000;
 let release=null,installing=false,lastCheck=Number(read('checked')),hideTimer;
 function read(key){
  try{return localStorage.getItem('ritm.updates.'+key)}catch{return null}
 }
 function write(key,value){
  try{localStorage.setItem('ritm.updates.'+key,value);return true}catch{return false}
 }
 function show(node,message,error=false){
  node.textContent=message;
  node.classList.toggle('updateError',error)
 }
 function dismiss(){
  if(release)write('dismissed',release.version);
  notice.hidden=true;
  if(dialog.open)dialog.close()
 }
 function mark(version,prompt){
  dock.hidden=!auto.checked||!version;
  notice.hidden=dock.hidden||!prompt||version===read('dismissed');
  if(dock.hidden)return;
  badge.title='Доступен Ритм '+version+' · Что нового';
  badge.setAttribute('aria-label',badge.title);
  $('updateLabel').textContent='Ритм '+version;
  clearTimeout(hideTimer);
  if(!notice.hidden)hideTimer=setTimeout(()=>{
   if(!notice.matches(':hover,:focus-within'))notice.hidden=true
  },15000)
 }
 function details(){
  if(!release||dialog.open)return;
  notice.hidden=true;
  $('releaseTitle').textContent='Доступен Ритм '+release.version;
  $('updateNotes').textContent=release.notes||'';
  show(progress,'');
  dialog.showModal()
 }
 async function check(manual,fromBadge=false){
  if(button.disabled||dialog.open)return;
  button.disabled=badge.disabled=true;
  lastCheck=Date.now();
  write('checked',lastCheck);
  show(status,'Проверяем обновления…');
  notice.hidden=$('updateView').hidden=true;
  release=null;
  try{
   const r=await request('updateCheck');
   if(!r.ok||r.cmd!=='updateCheck')throw Error(r.error||'Не удалось проверить обновления.');
   write(cache,r.available?r.version:'');
   mark(r.available?r.version:'',!manual);
   if(!r.available){
    show(status,'Установлена последняя версия.');
    if(fromBadge)toast(status.textContent);
    return
   }
   release=r;
   $('updateView').hidden=false;
   show(status,'Доступна версия '+r.version+'.');
   if(manual&&(fromBadge||$('settings').open)&&!document.querySelector('dialog[open]:not(#settings)'))details();
  }catch(e){show(status,e.message,true);if(fromBadge)toast(e.message)}
  finally{button.disabled=badge.disabled=false}
 }
 function daily(){
  const age=Date.now()-lastCheck;
  if(initDone&&auto.checked&&!(age>=0&&age<day))check(false)
 }
 function busy(value){
  installing=$('updateLater').disabled=$('updateInstall').disabled=value
 }
 $('updateInstall').onclick=async()=>{
  if(!release||installing)return;
  // A restart would discard edits still open in the settings form.
  if($('settings').open&&Object.keys(defaults).some(k=>
    typeof defaults[k]==='boolean'?$(k).checked!==db.settings[k]:$(k).value!==String(db.settings[k]))){
   show(progress,'Сначала сохраните изменения в настройках.',true);
   return
  }
  busy(true);
  show(progress,'Загружаем обновление…');
  try{
   const r=await request('updateInstall',{version:release.version});
   if(!r.ok||r.cmd!=='updateInstall'||!r.installing)throw Error(r.error||'Не удалось установить обновление.');
   show(progress,'Перезапускаем «Ритм»…')
  }catch(e){busy(false);show(progress,e.message,true)}
 };
 $('updates').hidden=false;
 auto.checked=read('auto')!=='off';
 // Cache only the badge. Fetch fresh release metadata before installing after restart.
 function restoreBadge(){
  const version=read(cache)||'';
  mark(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)?version:'',false)
 }
 restoreBadge();
 auto.onchange=()=>{
  if(!write('auto',auto.checked?'on':'off'))show(status,'Не удалось запомнить настройку на этом ПК.',true);
  restoreBadge();
  if(auto.checked)daily()
 };
 badge.onclick=()=>release?details():check(true,true);
 dialog.oncancel=e=>{e.preventDefault();if(!installing)dismiss()};
 $('updateShow').onclick=$('updateView').onclick=details;
 $('updateDismiss').onclick=$('updateLater').onclick=dismiss;
 button.onclick=()=>check(true);
 setTimeout(daily,5000);
 setInterval(daily,60000)
})();
