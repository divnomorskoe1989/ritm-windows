// Task views share the calendar's records. Only discarded tasks live separately.
const taskUI=(()=>{
 Object.assign(paths,{
   inbox:'M3 13 6 5h12l3 8v6H3zM3 13h5l2 3h4l2-3h5',
   tag:'M4 4h8l9 9-8 8-9-9ZM8 8h.1',
   filter:'M3 5h18M3 11h12M3 17h7m8-5v8l3-3',
   week:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M10 13h4l-3 5',
   finished:'M4 4h16v16H4zM8 12l3 3 6-7',
   folder:'M3 6h7l2 2h9v11H3zM3 10h18'
 });
 const nav=$('taskNav'), area=$('agenda'), search=$('taskSearch');
 const lower=s=>s.toLocaleLowerCase('ru').trim(), present=(s,q)=>lower(s).includes(lower(q));
 const tags=()=>db.tags||[], filters=()=>db.filters||[], trash=()=>db.trash||[];
 const findTag=s=>tags().find(t=>lower(t)===lower(s));
 const normalize=s=>s.trim().replace(/^#+/,'').trim();
 const validTag=s=>typeof s==='string'&&s.trim().length>0&&s.length<=60&&!/[,;\r\n]/.test(s);
 const views={today:'Сегодня',week:'Следующие 7 дней',inbox:'Входящие',all:'Все задачи',late:'Просроченные',map:'Из карт',done:'Выполнено',trash:'Корзина'};
 let view='all';
 function validate(x,ok,id,ids){
  for(const field of ['trash','tags','filters']){
   if(x[field]===undefined)x[field]=[];
   ok(Array.isArray(x[field]));
  }
  ok(x.tags.every(validTag)&&new Set(x.tags.map(lower)).size===x.tags.length);
  // Early profiles sometimes carried labels only on the tasks themselves.
  const known=new Map(x.tags.map(s=>[lower(s),s])),keys=new Set();
  for(const t of [...x.tasks,...x.trash]){
   if(t.group!==undefined)ok(typeof t.group==='string'&&t.group.length<=60);
   if(t.comments!==undefined)ok(Array.isArray(t.comments)&&t.comments.every(c=>c&&Number.isFinite(c.at)&&typeof c.text==='string'&&c.text.length<=2000));
   if(t.tags!==undefined){
    ok(Array.isArray(t.tags)&&t.tags.every(validTag));
    t.tags=[...new Set(t.tags.map(s=>{
     const k=lower(s);
     if(!known.has(k)){known.set(k,s.trim());x.tags.push(s.trim())}
     return known.get(k)
    }))]
   }
   if(t.completedAt!==undefined)ok(t.done&&Number.isSafeInteger(t.completedAt)&&t.completedAt>=0&&t.completedAt<=8640000000000000)
  }
  for(const t of x.trash)ok(Number.isFinite(t.deletedAt));
  for(const f of x.filters){
   ok(id(f.id)&&!keys.has(f.id)&&typeof f.name==='string'&&typeof f.text==='string'&&
     ['','today','tomorrow','week','late'].includes(f.date)&&(f.cat===''||ids.has(f.cat))&&typeof f.tag==='string'&&(f.tag===''||known.has(lower(f.tag))));
   if(f.tag)f.tag=known.get(lower(f.tag));
   keys.add(f.id)
  }
 }
 function removeCategory(id){
  for(const t of [...db.tasks,...trash()])if(t.cat===id)t.cat='c0';
  for(const f of filters())if(f.cat===id)f.cat='c0';
 }
 function discard(items){
  const drop=new Set(items);
  const deletedAt=Date.now();
  db.trash=[...items.map(t=>({...t,deletedAt})),...trash()];
  db.tasks=db.tasks.filter(t=>!drop.has(t))
 }
 function restore(t){
  const original=structuredClone(db), ref=t.mapRef;
  function contains(n){return n.id===ref.node||n.children?.some(contains)}
  if(ref){
   const map=db.mind?.maps.find(m=>m.id===ref.map);
   if(!map||!contains(map.root)||db.tasks.some(x=>x.mapRef?.map===ref.map&&x.mapRef.node===ref.node))delete t.mapRef;
  }
  db.trash=trash().filter(x=>x!==t);delete t.deletedAt;db.tasks.push(t);
  db.hidden=db.hidden.filter(c=>c!==t.cat);
  if(!save()){db=original;return}
  render();toast(ref&&!t.mapRef?'Задача восстановлена без связи с темой':t.done?'Задача восстановлена в «Выполнено»':'Задача восстановлена в «'+catOf(t.cat).name+'»')
 }
 function click(e){
  const row=e.target.closest('[data-id]');if(!row)return;
  if(view!=='trash')return choose(e);
  const t=trash().find(t=>t.id===row.dataset.id);if(!t)return;
  if(e.target.closest('[data-restore]'))return restore(t);
  if(e.target.closest('[data-purge]'))ask('Удалить навсегда?',t.title+'\nВосстановить задачу из корзины будет нельзя.',()=>{
    const old=db.trash;db.trash=old.filter(x=>x!==t);if(!save())db.trash=old;render()
  })
 }
 // Keep draft tags out of the catalogue until the containing task is saved.
 const input=$('taskTags'),choices=$('tagChoices'),chips=document.createElement('div');
 chips.id='tagSelected';chips.setAttribute('role','group');chips.setAttribute('aria-label','Выбранные метки');
 choices.before(chips);
 input.placeholder='Найти или создать метку';
 input.setAttribute('aria-controls','tagChoices');
 input.setAttribute('aria-description','Enter добавляет метку, стрелки выбирают из списка');
 let picked=[],preview=false;
 function assignTags(t){
  if(!acceptTags(input.value))return false;
  db.tags=[...new Set([...tags(),...picked])];t.tags=picked.slice();return true
 }
 function acceptTags(text){
  const list=text.split(/[,;]+/).map(normalize).filter(Boolean);
  if(!list.every(validTag)){invalid('taskTags','В названии метки может быть до 60 символов');return false}
  for(const s of list)if(!picked.some(x=>lower(x)===lower(s)))picked.push(findTag(s)||s);
  return true
 }
 function tagChoices(){
  const query=preview?'':normalize(input.value);
  const available=tags().filter(t=>!picked.includes(t)&&present(t,query));
  const chip=(s,on)=>'<button type="button" data-pick="'+esc(s)+'" aria-pressed="'+on+'" title="'+esc((on?'Убрать метку «':'Добавить метку «')+s+'»')+'">'+
    (on?'':icon('tag'))+'<span class="cut">'+esc(s)+'</span>'+(on?icon('x'):'')+'</button>';
  // A new task from a tag filter shows its preset in the field until first focus.
  chips.innerHTML=preview?'':picked.map(s=>chip(s,true)).join('');
  choices.innerHTML=available.map(s=>chip(s,false)).join('');
  if(query&&!findTag(query)&&!picked.some(s=>lower(s)===lower(query))){
   const caption=/[,;]/.test(query)?'Добавить метки':'Создать «'+query+'»';
   choices.insertAdjacentHTML('beforeend','<button type="button" data-create-tag title="'+esc(caption)+'">'+icon('plus')+'<span class="cut">'+esc(caption)+'</span></button>')
  }
 }
 function clearQuery(){
  preview=false;input.value='';input.setCustomValidity('');tagChoices()
 }
 function commitQuery(){
  if(acceptTags(input.value)){clearQuery();input.focus()}
 }
 input.onfocus=()=>{if(preview)clearQuery()};
 input.oninput=()=>{
  preview=false;input.setCustomValidity('');
  const cut=Math.max(input.value.lastIndexOf(','),input.value.lastIndexOf(';'));
  if(cut>=0&&acceptTags(input.value.slice(0,cut)))input.value=input.value.slice(cut+1).trimStart();
  tagChoices()
 };
 input.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Enter'){e.preventDefault();e.stopPropagation();commitQuery()}
  if(e.key==='Escape'&&input.value){e.preventDefault();e.stopPropagation();clearQuery()}
  if(e.key==='Backspace'&&!input.value&&picked.length){e.preventDefault();picked.pop();tagChoices()}
  if(e.key==='ArrowDown'&&choices.firstElementChild){e.preventDefault();choices.firstElementChild.focus()}
 };
 choices.onkeydown=e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Escape'){
   e.preventDefault();e.stopPropagation();
   const next=e.key==='ArrowDown'?e.target.nextElementSibling:e.key==='ArrowUp'?e.target.previousElementSibling:null;
   (next||input).focus()
  }
 };
 chips.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  picked=picked.filter(s=>s!==b.dataset.pick);
  if(preview)clearQuery();else tagChoices();
  input.focus()
 };
 choices.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-create-tag'))return commitQuery();
  if(!picked.includes(b.dataset.pick))picked.push(b.dataset.pick);
  clearQuery();input.focus()
 };
 const custom=()=>filters().find(f=>view==='filter:'+f.id);
 function editor(t,x){
  let preset='';
  if(agenda&&!t){
   const f=custom();
   x.cat=view.startsWith('cat:')?view.slice(4):f?.cat||'c0';
   preset=view.startsWith('tag:')?view.slice(4):f?.tag||'';
  }
  picked=t?.tags?.slice()|| (preset?[preset]:[]);
  preview=!!preset;input.value=preset;input.setCustomValidity('');
  tagChoices()
 }
 function add(){
  if(view==='trash'||view==='done')return;
  const filter=custom();
  edit(null,addDays(today(),filter?.date==='tomorrow'?1:0));
  if(filter?.text){$('name').value=filter.text;$('name').select()}
 }
 $('quickTask').onclick=add;
 function reset(){view='all';search.value=''}
 function layout(on){
  body.classList.toggle('taskMode',on);
  $('listSearch').hidden=!on;
  $('quickTask').hidden=!on||['trash','done'].includes(view);
  $('add').hidden=on&&$('quickTask').hidden;
  if(!on){$('period').removeAttribute('title');area.replaceChildren()}
 }

 function select(key){
  view=key;search.value='';area.scrollTop=0;closePanel();render()
 }
 function manageTag(old=''){
  $('tagHeading').textContent=old?'Изменить метку':'Новая метка';
  const name=$('tagName');name.value=old;name.setCustomValidity('');name.oninput=()=>name.setCustomValidity('');
  $('removeTag').hidden=!old;
  function update(label){
   db.tags=old?tags().map(s=>s===old?label:s).filter(Boolean):[...tags(),label];
   if(old){
    for(const t of [...db.tasks,...trash()])if(t.tags)t.tags=t.tags.map(s=>s===old?label:s).filter(Boolean);
    for(const f of filters())if(f.tag===old)f.tag=label
   }
   $('tagDialog').close();save();select(label?'tag:'+label:'all')
  }
  $('tagForm').onsubmit=e=>{
   e.preventDefault();const label=normalize(name.value);
   if(!validTag(label))return invalid('tagName','Введите одну метку без запятых или точек с запятой');
   if(findTag(label)&&findTag(label)!==old)return invalid('tagName','Такая метка уже есть');
   update(label)
  };
  $('removeTag').onclick=()=>ask('Удалить метку «'+old+'»?','Она исчезнет из задач и условий фильтров. Сами задачи останутся.',()=>update(''));
  $('tagDialog').showModal()
 }
 function manageFilter(f){
  $('filterHeading').textContent=f?'Изменить фильтр':'Новый фильтр';
  const option=(v,text)=>'<option value="'+esc(v)+'">'+esc(text)+'</option>';
  $('filterCat').innerHTML=option('','Все списки')+db.cats.map(c=>option(c.id,c.name)).join('');
  $('filterTag').innerHTML=option('','Любая')+tags().map(t=>option(t,t)).join('');
  const fields={name:'filterName',date:'filterDate',cat:'filterCat',tag:'filterTag',text:'filterText'};
  for(const [k,id] of Object.entries(fields))$(id).value=f?.[k]||'';
  $('removeFilter').hidden=!f;
  $('removeFilter').onclick=()=>ask('Удалить фильтр?','Задачи останутся на месте.',()=>{
   db.filters=filters().filter(x=>x!==f);$('filterDialog').close();save();select('all')
  });
  $('filterName').setCustomValidity('');$('filterName').oninput=()=>$('filterName').setCustomValidity('');
  $('filterForm').onsubmit=e=>{
   e.preventDefault();const draft={id:f?.id||uid()};
   for(const [k,id] of Object.entries(fields))draft[k]=$(id).value.trim();
   if(!draft.name)return invalid('filterName','Введите название фильтра');
   if(f)Object.assign(f,draft);else db.filters=[...filters(),draft];
   $('filterDialog').close();save();select('filter:'+draft.id)
  };
  $('filterDialog').showModal()
 }
 nav.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.view)return select(b.dataset.view);
  const id=b.dataset.key;
  switch(b.dataset.manage){
   case 'subscribe':return subscriptions.open();
   case 'newCalendar':return calendarSettings.create();
   case 'cat':return isGoogle(id)?calendarSettings.open(id):openCat(id?catOf(id):null);
   case 'tag':return manageTag(id);
   case 'filter':return manageFilter(filters().find(f=>f.id===id))
  }
 };
 search.oninput=()=>{area.scrollTop=0;draw()};

 function draw(){
  const now=today(), next=addDays(now,1), end=addDays(now,6);
  const local=db.tasks.filter(t=>!t.done);
  const open=allTasks().filter(t=>!t.done),completed=db.tasks.filter(t=>t.done);
  const onDate=(t,date)=>{
   if(!date)return true;
   if(date==='late')return !t.google&&!t.annual&&t.until<now;
   const start=date==='tomorrow'?next:now;
   return occurrences(t,[start,date==='week'?end:start]).length>0
  };
  const lookup=new Map();
  function entry(key,title,symbol,rows,manage='',id='',color=''){
   lookup.set(key,{title,rows});
   const tools=manage?'<button class="taskMore icon" data-manage="'+manage+'" data-key="'+esc(id)+'" title="Изменить">'+icon('more')+'</button>':'';
   return '<div class="taskEntry row"><button data-view="'+esc(key)+'" title="'+esc(title)+'" aria-current="'+(view===key)+'">'+icon(symbol)+'<span class="cut">'+esc(title)+'</span>'+(color?'<i style="background:'+color+'"></i>':'')+'<small>'+(rows.length||'')+'</small></button>'+tools+'</div>'
  }
  const heading=(name,action,tooltip)=>'<div class="row taskGroup">'+name+'<button class="icon push" data-manage="'+action+'" title="'+tooltip+'">'+icon('plus')+'</button></div>';
  let html=entry('today',views.today,'calendar',open.filter(t=>onDate(t,'today')))+
    entry('week',views.week,'week',open.filter(t=>onDate(t,'week')))+
    entry('inbox',catOf('c0').name,'inbox',open.filter(t=>calendarLinks.matches(t.cat,'c0')),'cat','c0')+
    entry('all',views.all,'list',open);
  html+='<hr>'+heading('Списки','cat','Создать категорию');
  for(const c of db.cats.slice(1))html+=entry('cat:'+c.id,c.name,calendarLinks.calendarId(c.id)?'paired':'folder',open.filter(t=>calendarLinks.matches(t.cat,c.id)),'cat',c.id,c.color);
  if(googleCategories.some(c=>!c.other))html+=canManage?heading('Google Календарь','newCalendar','Создать календарь в Google'):'<div class="row taskGroup">Google Календарь</div>';
  for(const c of googleCategories){
   if(c===googleCategories.find(x=>x.other))html+=heading('Другие календари','subscribe','Добавить календарь по ссылке');
   html+=entry('cat:'+c.id,c.name,'cloud',open.filter(t=>calendarLinks.matches(t.cat,c.id)),'cat',c.id,c.color)
  }
  html+=heading('Метки','tag','Создать метку');
  for(const s of tags())html+=entry('tag:'+s,s,'tag',local.filter(t=>t.tags?.includes(s)),'tag',s);
  html+=heading('Фильтры','filter','Создать фильтр');
  for(const f of filters()){
   const rows=local.filter(t=>(!f.cat||t.cat===f.cat)&&(!f.tag||t.tags?.includes(f.tag))&&onDate(t,f.date)&&(!f.text||present(t.title+' '+(t.notes||''),f.text)));
   html+=entry('filter:'+f.id,f.name,'filter',rows,'filter',f.id)
  }
  html+=entry('late',views.late,'history',local.filter(t=>onDate(t,'late')))+entry('map',views.map,'mind',open.filter(mindUI.linkedMap));
  html+='<hr>'+entry('done',views.done,'finished',completed)+entry('trash',views.trash,'trash',trash());
  if(!lookup.has(view)){reset();return draw()}
  nav.innerHTML=html;
  const {title,rows}=lookup.get(view);
  $('period').textContent=title;$('period').title=title;
  const inTrash=view==='trash', archive=view==='done';
  const matches=rows.filter(t=>!search.value||present([t.title,t.notes,t.group,catOf(t.cat).name,...(t.tags||[])].join(' '),search.value));
  events=new Map(matches.map(t=>[t.id,t]));
  const scope=custom()?.date||view;
  function shown(t){
   if(!t.annual||!['today','week','tomorrow'].includes(scope))return t;
   const from=scope==='tomorrow'?next:now;
   return occurrences(t,[from,scope==='week'?end:from]).at(-1)||t
  }
  const ordered=matches.map(shown);
  if(!inTrash)ordered.sort((a,b)=>(archive?-1:1)*a.date.localeCompare(b.date)||a.start-b.start);
  const dateTitle=d=>d===now?'Сегодня':d===next?'Завтра':fmt(d,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  area.innerHTML=ordered.map((t,i)=>{
   const c=catOf(t.cat);
   const group=inTrash?key(new Date(t.deletedAt)):t.date;
   const previous=i>0?(inTrash?key(new Date(ordered[i-1].deletedAt)):ordered[i-1].date):'';
   const old=!inTrash&&!t.done&&!t.google&&t.until<now&&!t.annual;
   const header=group===previous?'':'<h3 class="'+(old?'past':'')+'">'+(inTrash?'Удалено · ':'')+dateTitle(group)+'</h3>';
   const action=inTrash?'<button class="restoreTask" data-restore title="Восстановить задачу">'+icon('undo')+'Восстановить</button><button class="danger icon" data-purge title="Удалить навсегда">'+icon('trash')+'</button>':'';
   const labels=(t.tags||[]).map(s=>'<span class="taskTag cut">'+esc(s)+'</span>').join('');
   const time=(inTrash?fmt(t.date)+' · ':'')+(t.all?'Весь день':hm(t.start)+' – '+hm(t.end))+(t.until>t.date?' · до '+fmt(t.until):'');
   return header+'<div class="row item '+(t.done?'done ':'')+(inTrash?'discarded':'')+'" '+(inTrash?'':'tabindex="0" role="button"')+' data-id="'+esc(t.id)+'" style="--label:'+c.color+'">'+(inTrash?'':t.google?icon('cloud'):check(t))+
    mindUI.titleHtml(t,'',!inTrash)+'<div class="taskLabels">'+labels+'</div><small class="inList cut">'+esc(c.name+(t.group?' · '+t.group:''))+'</small><small class="atTime '+(old?'past':'')+'">'+time+'</small>'+action+'</div>'
  }).join('')||'<div class="emptyTasks">'+icon(inTrash?'trash':archive?'finished':'list')+'<strong>'+(search.value?'Задачи не найдены':inTrash?'Корзина пуста':archive?'Здесь будут выполненные задачи':'Здесь пока нет задач')+'</strong></div>';
  $('summary').textContent='Задач в списке · '+ordered.length+(inTrash?'  ·  Локальные задачи хранятся до удаления вручную':connected&&!archive?'  ·  События Google за открытые в календаре даты':'')
 }
 return {layout,render:draw,validate,removeCategory,discard,editor,assignTags,add,click,reset,get list(){return view.startsWith('cat:')?view.slice(4):''}}
})();
