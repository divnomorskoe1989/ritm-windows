// Maps, task links and planner live in one local backup. The editor runs in an isolated frame.
const mindUI=(()=>{
 const frame=$('mindFrame'), pane=$('mind'), maxSize=2000000;
 const source='/*MIND_SOURCE*/';
 const statusValues={none:null,true:true,false:false,computed:'computed'};
 const post=msg=>frame.contentWindow?.postMessage(msg,'*');
 const cmd=(cmd,value)=>post({type:'cmd',cmd,value});
 let ready=false,displayed='',chosen=[],linkSignature='',targetId='',waitingFor='',lastTree='',pending=false;
 let drafts=[],draftMap='',skipCount=0,expanded=0;
 const active=()=>!pane.hidden;
 const library=()=>db.mind?.maps||[];
 const findMap=id=>library().find(m=>m.id===id);
 const current=()=>findMap(db.mind?.current);
 // References stay on this PC. Never embed a Google attendee list or a calendar address in a map export.
 const refKey='ritm.google.mapRefs';
 let refs=[];
 try{
  const loaded=JSON.parse(localStorage.getItem(refKey));
  if(Array.isArray(loaded))refs=loaded.filter(r=>r?.mapRef&&typeof r.calendarId==='string'&&typeof r.gid==='string')
 }catch{}
 const refFor=(calendarId,gid)=>refs.find(r=>r.calendarId===calendarId&&r.gid===gid)?.mapRef;
 function storeRefs(){
  try{localStorage.setItem(refKey,JSON.stringify(refs));return true}
  catch{toast('Не удалось сохранить связь встречи с картой.');return false}
 }
 function unlink(t){
  refs=refs.filter(r=>r.calendarId!==t.calendarId||r.gid!==t.gid);
  for(const x of remote)if(x.calendarId===t.calendarId&&x.gid===t.gid)delete x.mapRef;
  storeRefs();refreshLinks()
 }
 const cloudRefs=m=>refs.filter(r=>r.mapRef.map===m.id);
 const associated=(m,node)=>db.tasks.find(t=>t.mapRef?.map===m.id&&t.mapRef.node===node)||cloudRefs(m).find(t=>t.mapRef.node===node);
 async function getMeeting(t){
  const c=googleCategories.find(x=>x.calendarId===t.calendarId);
  if(!c)throw Error('Подключите календарь этой встречи в настройках Google.');
  const reply=await googleRequest('gGet',{calendarId:c.calendarId,event:{id:t.gid}});
  if(!refs.includes(t))return;
  if(reply.missing)return null;
  if(reply.event?.id!==t.gid)throw Error('Не удалось получить встречу.');
  return googleTask(reply.event,c)
 }
 async function openRelated(t){
  if(!t.cloudRef)return edit(t);
  try{
   if(renaming.has(t))await renaming.get(t);
   if(!refs.includes(t)||current()?.id!==t.mapRef.map||!active())return;
   const item=await getMeeting(t);
   if(item===undefined||current()?.id!==t.mapRef.map||!active()||document.querySelector('dialog[open]'))return;
   if(!item){
    ask('Встреча не найдена в Google','Убрать ссылку на встречу с темы? Тема останется на карте.',()=>unlink(t));return
   }
   syncMeetings([item]);edit(item)
  }catch(e){toast(e.message)}
 }

 const related=m=>db.tasks.filter(t=>t.mapRef?.map===m.id);
 const word=(n,a,b,c)=>n%100>=11&&n%100<=14?c:n%10===1?a:n%10>=2&&n%10<=4?b:c;
 const taskWord=n=>word(n,'задачу','задачи','задач');
 const textOf=s=>String(s??'').replace(/<br\s*\/?>|<\/p>/gi,' ').replace(/<[^>]+>/g,'').replace(/&(?:lt|gt|amp|quot|apos|nbsp|#39);/g,x=>({'&lt;':'<','&gt;':'>','&amp;':'&','&quot;':'"','&apos;':"'",'&nbsp;':' ','&#39;':"'"}[x])).trim();
 function walk(n,f){f(n);for(const child of n.children||[])walk(child,f)}
 // Each editor snapshot replaces the root. Reuse its index for every card in the week.
 const indexes=new WeakMap();
 function nodeIndex(m){
  if(indexes.has(m.root))return indexes.get(m.root);
  const index=new Map();walk(m.root,n=>index.set(n.id,n));indexes.set(m.root,index);return index
 }
 function linkedMap(t){
  const ref=t?.mapRef,m=ref&&findMap(ref.map);
  return m&&nodeIndex(m).has(ref.node)?m:null
 }
 const topicTitle=n=>textOf(n.text).replace(/\s+/g,' ').slice(0,200).trim();
 function renameTopic(t,title){
  const m=linkedMap(t);if(!m)return;
  const n=nodeIndex(m).get(t.mapRef.node);
  if(topicTitle(n)===title)return;
  n.text=esc(title);m.updated=Date.now();
  if(active())showList()
 }
 // Keep Google's last known title separate from any local name chosen during planning.
 function syncMeetings(items){
  let changed=false;
  for(const item of items){
   if(!item.mapRef)continue;
   const ref=refs.find(r=>r.mapRef===item.mapRef);
   if(!ref||ref.title===item.title&&ref.date===item.date)continue;
   if(ref.title!==item.title&&!renaming.has(ref))renameTopic(item,item.title);
   ref.title=item.title;ref.date=item.date;changed=true
  }
  if(changed){save();storeRefs();refreshLinks()}
 }
 const renaming=new WeakMap();
 async function renameMeeting(ref,title){
  const m=linkedMap(ref),account=connectionId;
  const latest=()=>m&&m===linkedMap(ref)&&account===connectionId&&topicTitle(nodeIndex(m).get(ref.mapRef.node))===title;
  // Serialize quick edits (including Undo) so the second request uses the new etag.
  const job=Promise.resolve(renaming.get(ref)).then(async()=>{
   if(!latest())return;
   const t=await getMeeting(ref);
   if(!latest())return;
   if(!t)throw Error('Не удалось найти встречу в Google.');
   if(t.title===title){syncMeetings([t]);return}
   if(t.title!==ref.title||document.querySelector('dialog[open]')){
    syncMeetings([t]);throw Error('Откройте встречу и проверьте название.')
   }
   if(!movable(t))throw Error('У вас нет прав на изменение этой встречи.');
   if(!await meeting.changeEvent(t,{title}))toast('Название изменено только на карте.')
  }).catch(e=>toast('Тема сохранена. '+e.message));
  renaming.set(ref,job);
  await job;if(renaming.get(ref)===job)renaming.delete(ref)
 }
 function resolved(n){
  if(n.status==='computed')return (n.children||[]).every(child=>resolved(child)!==false);
  return n.status===true||n.status==='yes'?true:n.status===false||n.status==='no'?false:null
 }
 function links(m){
  const index=nodeIndex(m);
  return Object.fromEntries([...cloudRefs(m),...related(m)].map(t=>{
   const n=index.get(t.mapRef.node);
   return [t.mapRef.node,{done:t.cloudRef?resolved(n||{})===true:!!t.done,title:t.title,
    text:n?.text,meeting:!!(t.cloudRef||t.meeting),mode:n?.status==null?'none':'linked'}]
  }))
 }
 function checkedRoot(root,importing=false){
  let count=0;const ids=new Set();
  function visit(n,depth){
   if(!n||typeof n.text!=='string'||(n.children!==undefined&&!Array.isArray(n.children))||depth>80||++count>3500)throw Error('Неверный формат или слишком большая карта');
   if(typeof n.id!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(n.id)||ids.has(n.id)){
    if(!importing)throw Error('Повторяющийся идентификатор темы');
    n.id=uid()
   }
   ids.add(n.id);for(let c of n.children||[])visit(c,depth+1)
  }
  visit(root,0);return root
 }
 function checkBackup(x){
  if(x.mind===undefined)return;
  const ids=new Set();
  if(!Array.isArray(x.mind?.maps))throw Error('Не удалось прочитать карты');
  for(const m of x.mind.maps){
   if(!/^[a-f0-9]{32}$/.test(m.id)||ids.has(m.id)||typeof m.name!=='string'||!Number.isFinite(m.updated))throw Error('Ошибка в списке карт');
   ids.add(m.id);checkedRoot(m.root)
  }
  if(!ids.has(x.mind.current))x.mind.current=x.mind.maps[0]?.id||'';
  const pairs=new Set();
  for(let t of x.tasks)if(t.mapRef){
   const {map,node}=t.mapRef,k=map+'-'+node;
   if(!ids.has(map)||typeof node!=='string'||pairs.has(k))throw Error('Ошибка в привязке задач');
   pairs.add(k)
  }
 }
 function makeMap(name,root){return {id:uid(),name,updated:Date.now(),pinned:false,root:root||{id:uid(),layout:'map',text:esc(name),notes:''}}}
 function init(){
  if(!db.mind){
   const m=makeMap('Моя неделя');
   m.root.children=['Работа','Встречи','Личное','Идеи'].map((text,i)=>({text,notes:'',id:uid(),side:i<2?'right':'left',color:['#588ee1','#936ddc','#1ca488','#e19b46'][i]}));
   db.mind={maps:[m],current:m.id};save()
  }
  if(!frame.hasAttribute('srcdoc')){
   frame.srcdoc=new TextDecoder().decode(Uint8Array.from(atob(source),c=>c.charCodeAt(0)))
  }
 }
 function saved(ok){
  $('mapSave').textContent=ok?'Сохранено':'Не сохранено';
  $('mapSave').classList.toggle('warning',!ok)
 }
 function showList(){
  const q=$('mapSearch').value.toLocaleLowerCase().trim();
  const maps=library().filter(m=>{
   if(!q||m.name.toLocaleLowerCase().includes(q))return true;
   let match=false;walk(m.root,n=>{if(textOf(n.text).toLocaleLowerCase().includes(q))match=true});return match
  }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updated-a.updated);
  $('mapList').innerHTML=maps.map((m,i)=>{
   const n=nodeIndex(m).size,heading=i&&maps[i-1].pinned===m.pinned?'':'<h3>'+(m.pinned?'Закреплённые':'Недавние')+'</h3>';
   const d=new Date(m.updated),when=key(d)===today()?'Сегодня, '+hm(minutes(d)):fmt(key(d));
   return heading+'<div class="map-item row '+(m===current()?'on':'')+'" data-map="'+m.id+'"><button class="choose-map" title="'+esc(m.name)+'">'+icon(m.pinned?'pin':'mind')+'<span><b class="cut">'+esc(m.name)+'</b><small class="cut">'+n+' '+word(n,'тема','темы','тем')+' · '+when+'</small></span></button><button class="options icon" title="Действия с картой">'+icon('more')+'</button></div>'
  }).join('')||'<p>'+(q?'Ничего не найдено':'Здесь появятся ваши карты')+'</p>'
 }
 function updateToolbar(data={}){
  const n=chosen.length,one=n===1,rootOnly=one&&chosen[0].id===current()?.root.id;
  const matching=chosen.filter(x=>current()&&associated(current(),x.id));
  const openOnly=n===matching.length&&n>0;
  const record=one&&openOnly&&associated(current(),chosen[0].id);
  const action=openOnly?(one?'Открыть '+(record.meeting||record.cloudRef?'встречу':'задачу'):'Связанные записи'):'В календарь';
  $('mapPlan').disabled=!n;$('mapPlan').title=action;
  $('mapPlan').querySelector('span').textContent=action;
  $('mapPlan').querySelector('b').hidden=n<2;$('mapPlan').querySelector('b').textContent=n;
  $('scaleLabel').textContent=(data.zoom||100)+'%';
  $('topicNote').disabled=!one;$('topicColor').disabled=!n;
  $('topicColor').firstElementChild.style.backgroundColor=chosen[0]?.color||'#138b78';
  $('nodeStatus').disabled=!n;
  const statuses=new Set(chosen.map(t=>t.status==null?'none':String(t.status)));
  $('nodeStatus').value=statuses.size===1?[...statuses][0]:'mixed';
  for(let b of pane.querySelectorAll('[data-cmd]')){
   b.disabled=({undo:!data.canUndo,redo:!data.canRedo,child:n>1,sibling:!one||rootOnly,delete:!one||rootOnly,edit:!one})[b.dataset.cmd]||false
  }
  $('mapHint').innerHTML=n>1?'Выбрано тем · '+n+' &nbsp; <kbd>Esc</kbd> снять выделение':one?'<kbd>Tab</kbd> подтема &nbsp; <kbd>Enter</kbd> соседняя тема &nbsp; <kbd>Ctrl</kbd> выбор нескольких':'Удерживайте <kbd>Ctrl</kbd> и щёлкайте по темам для выбора нескольких'
 }
 function load(m,go=''){
  if(!m||!ready||!active())return;
  displayed=m.id;const l=links(m);linkSignature=JSON.stringify(l);lastTree=JSON.stringify(m.root);
  post({type:'load',mapId:m.id,map:{root:m.root},links:l});
  if(go)cmd('goto',go)
 }
 function display(go=''){
  const m=current();
  $('mapEmpty').hidden=!!m;$('board').hidden=!m;
  for(let x of ['mapName','mapMore','mapPlan','mapSave'])$(x).hidden=!m;
  $('mapName').firstElementChild.textContent=m?.name||'';
  showList();$('mapColors').hidden=true;
  if(!m){displayed='';chosen=[];return}
  if(!ready){waitingFor=go;return}
  if(displayed!==m.id){chosen=[];updateToolbar();load(m,go)}
  else{refreshLinks();cmd('center');if(go)cmd('goto',go)}
  frame.focus()
 }
 function enter(id,go){
  if(!initDone)return;
  closePanel();agenda=false;taskUI.layout(false);body.classList.add('mapping');pane.hidden=false;$('mindBtn').classList.add('active');
  $('calBtn').classList.remove('active');$('listBtn').classList.remove('active');
  init();if(id&&findMap(id)){db.mind.current=id;save();closePlan();$('mapSearch').value=''}
  display(go);saved(save());
  if(go){
   pane.classList.remove('peek');
   $('mapList').querySelector('.map-item.on')?.scrollIntoView({block:'nearest'});
   $('mapName').animate([{background:'var(--tint)'},{background:'transparent'}],{duration:1800})
  }
 }
 function leave(){
  if(!active())return;
  cmd('commit');$('mapMenu').hidden=true;pane.classList.remove('peek');body.classList.remove('mapping');pane.hidden=true;$('mindBtn').classList.remove('active');render();requestAnimationFrame(align)
 }
 function reset(){
  closePlan();displayed='';linkSignature='';chosen=[];lastTree='';waitingFor='';pending=false;
  if(active())leave()
 }
 function refreshLinks(){
  if(!db.mind)return;
  // Calendar changes take precedence. Propagate computed parents after their children.
  let changed=false;
  for(const m of library()){
   const tasks=related(m);if(!tasks.length)continue;
   const byNode=new Map(tasks.map(t=>[t.mapRef.node,t]));
   function sync(n){
    for(const c of n.children||[])sync(c);
    const t=byNode.get(n.id);if(!t)return;
    const value=resolved(n);
    if(value===!!t.done||(value===null&&!t.done&&t.mapRef.last===false))return;
    if(n.status==='computed'&&t.mapRef.last===!!t.done)setCompletion(t,value);
    else n.status=!!t.done;
    t.mapRef.last=!!t.done;changed=true
   }
   sync(m.root)
  }
  if(changed)save();
  const m=current();if(!active()||!m||!ready||displayed!==m.id)return;
  const l=links(m),str=JSON.stringify(l);
  if(str!==linkSignature){linkSignature=str;post({type:'links',links:l})}
 }
 function state(data){
  const m=current();
  if(!m||m.id!==data.mapId||displayed!==m.id||!data.map?.root)return;
  const tree=JSON.stringify(data.map.root);
  chosen=data.selected||[];
  if(tree!==lastTree){
   const old=nodeIndex(m);m.root=data.map.root;lastTree=tree;m.updated=Date.now();
   const index=nodeIndex(m);
   for(const t of related(m)){
    const n=index.get(t.mapRef.node),before=old.get(t.mapRef.node);
    if(!n)continue;
    if(!before||resolved(before)!==resolved(n)||before.status!==n.status){
      setCompletion(t,resolved(n)===true);t.mapRef.last=t.done
    }
   }
   // Only committed edits may rename calendar entries. Loading a map can also normalize HTML.
   const record=data.renamed&&associated(m,data.renamed),node=record&&index.get(data.renamed);
   const title=node&&topicTitle(node);
   if(title&&!record.cloudRef)record.title=title;
   const ok=save();saved(ok);if(!data.editing)showList();
   if(ok&&title){
    if(record.cloudRef)renameMeeting(record,title);
    else calendarLinks.after(record,!!calendarLinks.record(record))
    if(!active())render()
   }
   const l=links(m);if(linkSignature!==JSON.stringify(l)){linkSignature=JSON.stringify(l);post({type:'links',links:l,fromFrame:true})}
  }
  updateToolbar(data);
  if(pending&&!data.editing){pending=false;planSelection()}
 }
 window.addEventListener('message',e=>{
  if(e.source!==frame.contentWindow||!e.data||typeof e.data!=='object')return;
  const d=e.data;
  if(d.type==='ready'){ready=true;display(waitingFor);waitingFor='';return}
  if(d.mapId!==displayed||!current())return;
  if(d.type==='state')state(d);
  if(!active())return;
  if(d.type==='task'){let t=associated(current(),d.id);if(t)openRelated(t)}
  if(d.type==='download')download(current());
  if(d.type==='import')$('mapFile').click()
 });
 $('mindBtn').onclick=()=>active()?toggleLib():enter();
 function toggleLib(){
  if(innerWidth<840||innerWidth<=1230&&pane.classList.contains('planning')){pane.classList.remove('hide-lib');pane.classList.toggle('peek')}
  else pane.classList.toggle('hide-lib')
 }
 $('toggleLib').onclick=toggleLib;$('libShade').onclick=()=>pane.classList.remove('peek');
 $('mapSearch').oninput=showList;
 function selectMap(m){
  if(!m)return;
  if(m.id!==db.mind.current){closePlan();db.mind.current=m.id;saved(save())}
  pane.classList.remove('peek');display()
 }
 function addMap(m){
  library().unshift(m);
  if(!save()){library().shift();return}
  $('mapSearch').value='';selectMap(m)
 }
 function titleDialog(m){
  const d=$('mapTitleDlg');
  d.querySelector('h2').textContent=m?'Переименовать карту':'Новая карта';
  $('mapTitle').value=m?.name||'';$('mapTitleConfirm').textContent=m?'Сохранить':'Создать';
  $('mapTitleForm').onsubmit=e=>{
   e.preventDefault();const title=$('mapTitle').value.trim();if(!title)return $('mapTitle').focus();
   d.close();
   if(m){m.name=title;m.updated=Date.now();saved(save());display()}
   else addMap(makeMap(title))
  };d.showModal();$('mapTitle').select()
 }
 $('mapCreate').onclick=$('newMind').onclick=$('emptyCreate').onclick=()=>titleDialog();
 $('mapName').onclick=()=>titleDialog(current());
 function menu(m,button){
  targetId=m.id;const list=$('mapMenu');list.hidden=false;
  list.querySelector('[data-act=pin] span').textContent=m.pinned?'Открепить':'Закрепить';
  const r=button.getBoundingClientRect();list.style.left=clamp(r.left,5,innerWidth-list.offsetWidth-5)+'px';
  list.style.top=(r.bottom+list.offsetHeight+6<innerHeight?r.bottom+3:Math.max(3,r.top-list.offsetHeight))+'px'
 }
 $('mapMore').onclick=()=>menu(current(),$('mapMore'));
 $('mapList').onclick=e=>{
  const row=e.target.closest('[data-map]');if(!row)return;
  const m=findMap(row.dataset.map),btn=e.target.closest('.options');
  if(btn)menu(m,btn);else selectMap(m)
 };
 $('mapMenu').onclick=e=>{
  const m=findMap(targetId);if(!m)return;
  $('mapMenu').hidden=true;
  switch(e.target.closest('button')?.dataset.act){
   case 'rename':titleDialog(m);break;
   case 'pin':m.pinned=!m.pinned;saved(save());showList();break;
   case 'copy':addMap(makeMap((m.name+' — копия').slice(0,120),structuredClone(m.root)));break;
   case 'remove':removeDialog(m);break;
   case 'download':download(m);break
  }
 };
 function removeDialog(m){
  const list=related(m),unfinished=list.filter(t=>!t.done);
  $('deleteCaption').textContent='«'+m.name+'»'+(unfinished.length?' · Незавершённые задачи ('+unfinished.length+')':'');
  $('pendingTasks').innerHTML=unfinished.map(t=>'<div>'+esc(t.title)+'<small>'+fmt(t.date,{day:'numeric',month:'long',year:'numeric'})+(t.all?'':' · '+hm(t.start))+' · '+esc(catOf(t.cat).name)+'</small></div>').join('');
  $('deleteNote').textContent=unfinished.length?'Можно оставить эти задачи в календаре или переместить их в корзину. Выполненные задачи сохранятся.':list.length?'Все связанные задачи выполнены и останутся в календаре.':'Карта и её темы будут удалены с этого ПК.';
  if(cloudRefs(m).length)$('deleteNote').textContent+=' Встречи в Google останутся в календаре. Приглашения не отменяются.';
  $('removeTasks').hidden=!unfinished.length;$('keepTasks').textContent=unfinished.length?'Удалить только карту':'Удалить карту';
  function remove(also){
   const backup=structuredClone(db);
   if(also)taskUI.discard(unfinished);
   for(const t of db.trash||[])if(t.mapRef?.map===m.id)delete t.mapRef;
   for(const t of related(m))delete t.mapRef;
   db.mind.maps=library().filter(x=>x!==m);
   if(db.mind.current===m.id)db.mind.current=library()[0]?.id||'';
   if(!save()){db=backup;return}
   refs=refs.filter(t=>t.mapRef.map!==m.id);storeRefs();
   for(const t of remote)if(t.mapRef?.map===m.id)delete t.mapRef;
   $('removeMap').close();if(draftMap===m.id)closePlan();display();render();
   toast(also?'Карта удалена, незавершённые задачи в корзине':'Карта удалена')
  }
  $('keepTasks').onclick=()=>remove(false);$('removeTasks').onclick=()=>remove(true);
  $('removeMap').showModal()
 }
 function download(m){
  if(!m)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify({root:m.root},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=(m.name.replace(/[\\/:*?"<>|]/g,'-').slice(0,96)||'Карта')+'.mymind';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
 }
 $('mapImport').onclick=$('emptyLoad').onclick=()=>$('mapFile').click();
 $('mapFile').onchange=async e=>{
  const files=Array.from(e.target.files);e.target.value='';const bad=[];
  for(const f of files){
   try{
    if(f.size>maxSize)throw Error('Файл больше 2 МБ');
    const data=JSON.parse((await f.text()).replace(/^\uFEFF/,''));
    const root=checkedRoot(data.root,true);
    addMap(makeMap((f.name.replace(/\.(mymind|json)$/i,'')||textOf(root.text)||'Моя карта').slice(0,120),root))
   }catch(err){bad.push(f.name)}
  }
  if(bad.length)toast('Не удалось открыть '+bad.join(', ')+'. Нужен файл .mymind до 2 МБ.')
 };
 function titleHtml(t,prefix='',showLink=true){
  const title='<span class="btitle">'+prefix+esc(t.title)+'</span>';
  const m=showLink&&linkedMap(t);if(!m)return title;
  const label=esc('Показать тему на карте «'+m.name+'»');
  return '<span class="linked-title">'+title+'<button type="button" class="map-link" title="'+label+'" aria-label="'+label+'">'+icon('paired')+'</button></span>'
 }
 function openTopic(t){
  const m=linkedMap(t);
  if(m)enter(m.id,t.mapRef.node);
  else toast('Этой темы больше нет на карте.')
 }
 function taskOrigin(t){
  const m=linkedMap(t);
  $('originBar').hidden=!m;
  if(!m)return;
  $('backToMind').querySelector('span').textContent=m.name;
  $('backToMind').title='Показать тему на карте «'+m.name+'»';
  $('backToMind').onclick=()=>{$('edit').close();openTopic(t)};
  const title=topicTitle(nodeIndex(m).get(t.mapRef.node));
  const use=$('useTopicTitle');
  use.hidden=!t.google||!movable(t)||!title||title===t.title;
  use.title=title;
  use.onclick=()=>{$('name').value=title;$('name').dispatchEvent(new Event('input'));$('name').focus()};
  $('goToTask').onclick=()=>{$('edit').close();reveal(t)}
 }
 let target=null;
 function reveal(t){
  leave();closePanel();db.hidden=db.hidden.filter(k=>!calendarLinks.matches(t.cat,k));
  if(t.done)db.settings.completed=true;
  target={id:t.id,date:t.date};
  save();navigate(t.date)
 }
 function highlightCalendar(){
  // A meeting outside the previous week may only appear after the asynchronous Google read.
  if(!target)return;
  if(selected!==target.date||active()){target=null;return}
  const el=document.querySelector('.block[data-id="'+CSS.escape(target.id)+'"][data-start="'+target.date+'"]');
  if(!el)return;
  const first=!target.until;
  if(first)target.until=performance.now()+2200;
  const left=target.until-performance.now();
  if(left<=0){target=null;return}
  // The all-day row is rebuilt by a background read and loses its scroll position.
  if(first||el.closest('.allrow')){
   el.scrollIntoView({block:el.offsetHeight>$('timeline').clientHeight?'start':'center',inline:'nearest'});
   if(first)el.focus({preventScroll:true})
  }
  el.animate([{outline:'2px solid #007867',boxShadow:'0 0 0 4px #00786733'},
   {outline:'2px solid transparent',boxShadow:'0 0 0 4px transparent'}],{duration:2200,delay:left-2200,easing:'ease-in'})
 }

 pane.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=()=>{
  const action=b.dataset.cmd;
  if(action==='delete'&&chosen.length===1){
   const n=nodeIndex(current()).get(chosen[0].id);
   if(n?.children?.length){ask('Удалить ветку?','Вложенные темы исчезнут с карты. Задачи останутся в календаре.',()=>{frame.focus();cmd(action)});return}
  }
  frame.focus();cmd(action)
 });
 $('nodeStatus').onchange=e=>{if(Object.hasOwn(statusValues,e.target.value))cmd('status',statusValues[e.target.value]);frame.focus()};
 $('topicNote').onclick=()=>{if(chosen.length!==1)return;$('noteText').value=chosen[0].notes;$('topicNoteDlg').showModal()};
 $('topicNoteForm').onsubmit=e=>{e.preventDefault();cmd('notes',$('noteText').value);$('topicNoteDlg').close();frame.focus()};
 $('topicColor').onclick=()=>$('mapColors').hidden=!$('mapColors').hidden;
 $('mapColors').innerHTML=['#168775','#378bde','#8163d4','#e29036','#dc5c6e','#36ad64','#455463'].map(c=>'<button title="'+c+'" style="--c:'+c+'"></button>').join('');
 $('mapColors').onclick=e=>{if(e.target.title){cmd('color',e.target.title);$('mapColors').hidden=true;frame.focus()}};
 document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#mapMenu'))$('mapMenu').hidden=true;
  if(!e.target.closest('#topicColor,#mapColors'))$('mapColors').hidden=true
 });
 window.addEventListener('blur',()=>{$('mapMenu').hidden=true;$('mapColors').hidden=true});
 document.addEventListener('keydown',e=>{
  if(!active()||document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'){$('mapMenu').hidden=true;pane.classList.remove('peek');if(!$('plan').hidden)closePlan();else cmd('clear')}
  if(e.ctrlKey&&e.code==='KeyS'){e.preventDefault();download(current())}
  if(e.ctrlKey&&e.code==='KeyO'){e.preventDefault();$('mapFile').click()}
 });
 function closePlan(){
  drafts=[];draftMap='';skipCount=0;expanded=0;pending=false;
  $('plan').hidden=true;pane.classList.remove('planning');$('planRows').replaceChildren()
 }
 $('closePlan').onclick=closePlan;
 $('mapPlan').onclick=()=>{pending=true;cmd('commit')};
 function planSelection(){
  const m=current();if(!m)return;
  const nodes=chosen.filter(t=>t.text.trim()&&!associated(m,t.id));
  const linked=chosen.map(s=>associated(m,s.id)).filter(Boolean);
  if(!nodes.length){
   if(linked.length===1){openRelated(linked[0]);return}
   if(linked.length){showLinked(linked);return}
   toast('Сначала дайте темам названия');return
  }
  const prev=draftMap===m.id?drafts:[];
  let now=Math.min(1425,Math.ceil(minutes(new Date())/15)*15);
  let length=db.settings.length,cat=db.cats.find(c=>!db.hidden.includes(c.id))?.id||'c0';
  draftMap=m.id;skipCount=linked.length;expanded=0;
  drafts=nodes.map((n,i)=>{
   let prior=prev.find(x=>x.node===n.id);if(prior)return prior;
   let title=n.text.trim().replace(/\s+/g,' '),notes=n.notes;
   if(title.length>200){notes=title+'\n'+notes;title=title.slice(0,200)}
   return {node:n.id,gid:uid(),lastLocal:cat,meeting:false,guestEmails:'',videoUrl:'',videoKind:'',invitationText:'',title,notes:notes.slice(0,4000),cat,date:today(),until:today(),start:hm(now),end:hm(Math.min(1440,now+length)%1440),all:false,annual:false,done:n.resolvedStatus===true}
  });
  // Keep the first default slot today. Give other items consecutive times when they fit.
  let t=now;
  for(let i=0;i<drafts.length;i++){
   const x=drafts[i];if(!prev.includes(x)&&t<1440){x.start=hm(t);x.end=hm(Math.min(1440,t+length)%1440)}
   t+=length
  }
  showPlan();drawDrafts()
 }
 function showPlan(){
  pane.classList.remove('peek');pane.classList.add('planning');$('plan').hidden=false;
  requestAnimationFrame(()=>cmd('fit'));
  $('plan').querySelector('.batch').hidden=false;$('plan').querySelector('.plan-foot').hidden=false;$('plan').querySelector('h2').textContent='В календарь';
 }
 function showLinked(list){
  closePlan();showPlan();draftMap=current().id;
  $('plan').querySelector('.batch').hidden=true;$('plan').querySelector('.plan-foot').hidden=true;$('plan').querySelector('h2').textContent='Связанные записи';
  $('planRows').innerHTML=list.map((t,i)=>'<div class="plan-summary row"><button class="row" data-link="'+i+'"><i style="--c:'+catOf(t.cat).color+'"></i><span><b class="cut">'+esc(t.title)+'</b><small>'+fmt(t.date)+' · '+(t.meeting||t.cloudRef?'Встреча':t.done?'Готово':'Не готово')+'</small></span>'+icon('arrow')+'</button></div>').join('');
  $('planRows').querySelectorAll('[data-link]').forEach(b=>b.onclick=()=>{let t=list[b.dataset.link];closePlan();if(t)openRelated(t)})
 }
 function chip(x){
  const valid=s=>s&&key(dateObj(s))===s;
  return (x.meeting?'Встреча · ':'')+(valid(x.date)?(x.date===today()?'Сегодня':fmt(x.date)):'Дата')+' · '+(x.all?'Весь день':x.start+'–'+x.end)+' · '+catOf(x.cat).name
 }
 function drawDrafts(){
  if(!drafts.length)return closePlan();
  $('planRows').innerHTML=drafts.map((x,i)=>'<div class="planRow '+(expanded===i?'current':'')+'"><div class="plan-summary row"><button class="row" data-row="'+i+'"><i style="--c:'+catOf(x.cat).color+'"></i><span><b class="cut">'+esc(x.title)+'</b><small class="cut">'+esc(chip(x))+'</small></span>'+icon('chev')+'</button><button class="icon" data-remove="'+i+'" title="Исключить из переноса">'+icon('x')+'</button></div></div>').join('');
  if(expanded>=0)editDraft($('planRows').children[expanded],drafts[expanded]);
  $('createPlanned').textContent=drafts.some(x=>x.meeting)?'Создать в календаре · '+drafts.length:'Создать '+drafts.length+' '+taskWord(drafts.length);
  $('inOrder').disabled=drafts.length<2;setNote()
 }
 function setNote(msg=''){
  $('planStatus').textContent=msg||(skipCount?'Уже связаны с задачами и пропущены · '+skipCount:drafts.some(x=>isGoogle(x.cat))?'Встречи появятся в Google. Перед отправкой вы проверите каждое приглашение.':'Темы останутся на карте со ссылками на записи.');
  $('planStatus').classList.toggle('warning',!!msg)
 }
 function editDraft(row,x){
  const fields=document.createElement('div');fields.className='plan-fields';
  const google=isGoogle(x.cat),active=x.meeting;
  const switcher=$('modeTask').parentElement.cloneNode(true);
  for(const btn of switcher.children){
   const meet=btn.id==='modeMeeting';
   btn.removeAttribute('id');btn.dataset.kind=meet?'meeting':'task';btn.disabled=false;
   btn.setAttribute('aria-pressed',String(meet===active));
   btn.onclick=()=>{
    if(meet===x.meeting)return;
    x.meeting=meet;
    const c=writableGoogle().find(c=>c.id===x.lastCloud)||writableGoogle().find(c=>c.id==='google')||writableGoogle()[0];
    x.cat=meet&&c?c.id:x.lastLocal;
    if(isGoogle(x.cat))x.account=connectionId;
    drawDrafts()
   }
  }
  fields.append(switcher);
  // Clone the same date, time and title controls as the full editor, without IDs.
  for(const node of [$('name'),...document.querySelector('.editorBasics').children]){
   if(!node.matches('#name,.pairs,#hours,label')&&!node.querySelector('#all'))continue;
   const clone=node.cloneNode(true);clone.hidden=false;
   for(const el of [clone,...clone.querySelectorAll('[id]')]){
    const id=el.id;el.removeAttribute('id');
    if(id==='categoryCaption')el.textContent=active?'Календарь или список':'Категория';
    if(!el.matches('input,textarea,select'))continue;
    const k=({name:'title',category:'cat'})[id]||id;
    el.dataset.field=k;el.disabled=false;el.hidden=false;el.removeAttribute('autofocus');
    if(k==='title')el.placeholder=active?'Название встречи':'Название задачи';
    if(k==='cat'){
     const choices=active?categories().filter(c=>c.canWrite!==false):db.cats;
     el.replaceChildren(...choices.map(c=>new Option(c.name+(isGoogle(c.id)?' · Google':''),c.id)));
     if(!choices.some(c=>c.id===x.cat))el.append(new Option('Подключите календарь',x.cat))
    }
    if(el.type==='checkbox'){el.checked=x[k];el.parentElement.hidden=k==='annual'&&google}
    else el.value=x[k]
   }
   fields.appendChild(clone)
  }
  function input(k,caption,prototype,tag='textarea'){
   const label=document.createElement('label');label.textContent=caption;
   const el=prototype?$(prototype).cloneNode(true):document.createElement(tag);
   el.removeAttribute('id');el.dataset.field=k;el.disabled=false;el.hidden=false;el.readOnly=false;
   if(tag==='textarea')el.rows=2;
   if(k==='videoKind')el.querySelector('[value=meet]').disabled=!google;
   if(k==='notes')el.placeholder=active?'Останется на этом ПК':'Заметка к задаче';
   if(k==='invitationText')el.placeholder='О чём встреча';
   el.value=x[k]||'';label.append(el);fields.append(label);return el
  }
  if(active){
   if(google){
    const text=document.createElement('div');text.className='meetLabel';text.textContent='Что увидят гости';
    fields.append(text);
    input('guestEmails','Гости','guestEmails')
   }else if(!writableGoogle().length){
    const connect=document.createElement('button');connect.className='mapConnect';
    connect.textContent='Подключить Google Календарь';
    connect.onclick=()=>{
     $('google').addEventListener('close',()=>{
      if(!drafts.includes(x))return;
      const c=writableGoogle().find(c=>c.id==='google')||writableGoogle()[0];
      if(c){x.account=connectionId;x.cat=c.id;x.lastCloud=c.id;drawDrafts()}
     },{once:true});openGoogle()
    };
    fields.append(connect)
   }
   if(!google&&x.videoKind==='meet')x.videoKind='';
   input('videoKind','Видеосвязь','videoKind','select');
   if(x.videoKind==='url')input('videoUrl','Ссылка на встречу','videoUrl','input');
   if(google)input('invitationText','Текст приглашения','invitationText')
  }
  const autoSync=!active&&!x.annual&&calendarLinks.shouldAuto(x.cat);
  if(google||autoSync){
   const access=document.createElement('div');fields.append(access);
   const id=google?x.cat:calendarLinks.partner(x.cat);
   window.showCalendarAccess(access,calendarList.find(c=>c.cat===id))
  }
  if(autoSync){
   const hint=document.createElement('small');hint.className='pairMapHint';
   hint.textContent='Название и время разовой задачи синхронизируются с Google · '+catOf(calendarLinks.partner(x.cat)).name;fields.append(hint)
  }
  input('notes',active?'Личная заметка · только на этом ПК':'Заметка','notes');
  if(!google){
   const done=$('done').parentElement.cloneNode(true);done.hidden=false;
   const box=done.querySelector('input');box.removeAttribute('id');box.dataset.field='done';box.checked=x.done;box.disabled=false;fields.append(done)
  }
  row.appendChild(fields);
  const el=k=>fields.querySelector('[data-field='+k+']');
  el('start').closest('.pairs').hidden=x.all;
  function change(e){
   const k=e.target.dataset.field;if(!k)return;
   const duration=delta(x.date,x.until),span=minutesIn(x);
   x[k]=e.target.type==='checkbox'?e.target.checked:e.target.value;
   if(k==='cat'){
    if(isGoogle(x.cat)){x.lastCloud=x.cat;x.account=connectionId}else x.lastLocal=x.cat;
    return drawDrafts()
   }
   if(k==='videoKind'||k==='annual')return drawDrafts();
   if(k==='date'&&x.date&&x.date>='1900-01-01'&&x.date<='2199-12-31'){
    x.until=addDays(x.date,Number.isFinite(duration)&&duration>=0?duration:0);el('until').value=x.until
   }
   if(k==='start'&&x.start&&x.date===x.until){
    const value=parseTime(x.start)+(span>0?span:db.settings.length);
    x.end=hm(Math.min(1440,value)%1440);el('end').value=x.end
   }
   if(k==='all')el('start').closest('.pairs').hidden=x.all;
   row.querySelector('b').textContent=x.title;row.querySelector('i').style.setProperty('--c',catOf(x.cat).color);
   setNote()
  }
  fields.oninput=change;fields.onchange=change
 }

 $('planRows').onclick=e=>{
  const rm=e.target.closest('[data-remove]'),r=e.target.closest('[data-row]');if(!rm&&!r)return;
  if(r)expanded=expanded===+r.dataset.row?-1:+r.dataset.row;
  else{drafts.splice(+rm.dataset.remove,1);expanded=Math.min(drafts.length-1,Math.max(0,expanded))}
  drawDrafts();scrollDraft()
 };
 function scrollDraft(){let row=$('planRows').children[expanded];if(row)row.scrollIntoView({block:'nearest'})}
 function batchDate(date){
  for(const x of drafts){const days=delta(x.date,x.until);x.date=date;x.until=addDays(date,days>=0?days:0)}
  drawDrafts()
 }
 $('allToday').onclick=()=>batchDate(today());$('allTomorrow').onclick=()=>batchDate(addDays(today(),1));
 function minutesIn(x){
  if(x.all)return db.settings.length;
  const end=parseTime(x.end);
  return delta(x.date,x.until)*1440+(!end&&x.end&&x.date===x.until?1440:end)-parseTime(x.start)
 }
 $('inOrder').onclick=()=>{
  if(!drafts[0].date||!drafts[0].start)return setNote('Укажите начало первой задачи.');
  let day=drafts[0].date,time=parseTime(drafts[0].start);
  for(const x of drafts){
   const span=minutesIn(x);const duration=span>0?span:db.settings.length;
   x.date=day;x.start=hm(time);x.all=false;time+=duration;
   x.until=addDays(day,Math.floor((time-1)/1440));x.end=hm(time%1440);
   day=addDays(day,Math.floor(time/1440));time%=1440
  }
  drawDrafts();if(drafts.at(-1).until!==drafts[0].date)setNote('Часть задач приходится на другой день. Проверьте даты.')
 };
 function validateDraft(x){
  if(isGoogle(x.cat)){
   if(x.account!==connectionId||!writableGoogle().some(c=>c.id===x.cat))return ['cat','Подключение изменилось. Выберите календарь заново.'];
   if(!meeting.addresses(x.guestEmails))return ['guestEmails','Проверьте адреса гостей.'];
  }else if(!db.cats.some(c=>c.id===x.cat))return ['cat','Выберите доступный список.'];
  if(x.meeting&&x.videoKind==='url'&&!meeting.cleanUrl(x.videoUrl.trim()))return ['videoUrl','Укажите полную ссылку https://'];
  if(!x.title.trim())return ['title','Укажите название.'];
  for(const name of ['date','until'])if(!x[name]||x[name]<'1900-01-01'||x[name]>'2199-12-31')return [name,'Проверьте дату.'];
  if(x.until<x.date)return ['until','Дата окончания раньше начала.'];
  if(!x.all&&(!x.start||!x.end||minutesIn(x)<=0))return [!x.start?'start':'end','Укажите время окончания позже начала.'];
 }
 let committing=false;
 $('mapSending').oncancel=e=>e.preventDefault();
 $('createPlanned').onclick=async()=>{
  const m=current();if(committing||!m||m.id!==draftMap)return;
  const idx=nodeIndex(m),all=[];
  for(const [i,x] of drafts.entries()){
   const error=validateDraft(x);
   if(error){expanded=i;drawDrafts();scrollDraft();$('planRows').querySelector('[data-field='+error[0]+']')?.focus();return setNote(error[1])}
   if(!idx.has(x.node))return setNote('Тема «'+x.title+'» удалена с карты. Исключите её из переноса.');
   if(associated(m,x.node))continue;
   const data={id:x.gid,title:x.title.trim(),date:x.date,until:x.until,all:x.all,cat:x.cat,
    start:x.all?540:parseTime(x.start),end:x.all?570:(x.end==='00:00'&&x.date===x.until?1440:parseTime(x.end)),
    mapRef:{map:m.id,node:x.node,last:x.done}};
   all.push({x,data})
  }
  if(!all.length)return closePlan();
  committing=true;
  const created=[];
  let warning='';
  try{
   // Confirm the entire set before submitting the first invitation.
   for(const {x,data} of all)if(isGoogle(x.cat)&&x.guestEmails.trim()){
    if(!await meeting.preview(data,meeting.addresses(x.guestEmails),x.videoKind==='meet'?'Google Meet':x.videoKind==='url'?meeting.cleanUrl(x.videoUrl.trim()):'',x.invitationText.trim()))return;
   }
   if(all.some(a=>isGoogle(a.x.cat)))$('mapSending').showModal();
   for(const {x,data} of all){
    if(!isGoogle(x.cat))continue;
    const guests=meeting.addresses(x.guestEmails);
    const invitation={guests,inviteConfirmed:guests.length>0,meet:x.videoKind==='meet',invitationText:x.invitationText.trim(),
     meetingUrl:x.videoKind==='url'?meeting.cleanUrl(x.videoUrl.trim()):''};
    const t=await writeGoogle({...data,gid:x.gid,connectionId:x.account,invitation},true);
    t.mapRef=data.mapRef;
    refs.push({cloudRef:true,mapRef:data.mapRef,gid:t.gid,calendarId:t.calendarId,cat:t.cat,date:t.date,title:t.title,done:x.done});
    created.push(t);
    if(!storeRefs())warning='Не удалось сохранить связь с картой.';
    if(!meeting.saveNote(t,x.notes))warning='Личная заметка не сохранена.';
    if(invitation.meet)meeting.check(t)
   }
   const old=structuredClone(db),local=[];
   for(const {x,data} of all){
    if(isGoogle(x.cat))continue;
    const task={...data,notes:x.notes,meeting:x.meeting,annual:x.annual,
     meetingUrl:x.meeting&&x.videoKind==='url'?meeting.cleanUrl(x.videoUrl.trim()):''};
    setCompletion(task,x.done);
    const node=idx.get(x.node);
    if(node.status!=='computed'||resolved(node)!==task.done)node.status=task.done;
    db.tasks.push(task);local.push(task)
   }
   db.hidden=db.hidden.filter(c=>!all.some(({x})=>calendarLinks.matches(x.cat,c)));
   if(!save()){db=old;throw Error('Не удалось сохранить локальные задачи. Проверьте свободное место.')}
   created.push(...local);
   for(const t of local)calendarLinks.after(t,calendarLinks.shouldAuto(t.cat));
  }catch(e){
   drafts=drafts.filter(x=>!created.some(t=>t.mapRef.node===x.node));
   expanded=0;drawDrafts();refreshLinks();render();
   return setNote((created.length?'В Google уже создано встреч · '+created.length+'. ':'')+e.message)
  }finally{
   committing=false;if($('mapSending').open)$('mapSending').close()
  }
  const first=created.find(t=>t.mapRef.node===all[0].x.node);
  closePlan();refreshLinks();cmd('clear');render();
  clearTimeout(toastID);$('toast').hidden=false;$('toast').textContent='Создано в календаре · '+created.length+'. '+warning+' ';
  let go=document.createElement('button');go.textContent='Показать';go.style.color='#93f1db';go.onclick=()=>{$('toast').hidden=true;reveal(first)};
  $('toast').append(go);toastID=setTimeout(()=>$('toast').hidden=true,6500)
 };

 function forgetCalendar(calendarId){
  refs=refs.filter(t=>t.calendarId!==calendarId);storeRefs();refreshLinks()
 }
 return {forgetCalendar,get active(){return active()},leave,refreshLinks,taskOrigin,checkBackup,reset,refFor,unlink,
  linkedMap,titleHtml,openTopic,highlightCalendar,renameTopic,syncMeetings}
})();
