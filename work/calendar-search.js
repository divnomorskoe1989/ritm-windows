// Search titles in a bounded window. The filter stays on this PC and the index lives only while the dialog is open.
(()=>{
 const dialog=$('eventSearch'),form=$('findForm'),rows=$('findRows'),status=$('findStatus'),query=$('findQuery');
 let serial=0;
 $('findEvents').onclick=()=>{
  $('findFrom').value=addDays(selected,-182);$('findTo').value=addDays(selected,182);
  status.textContent='По названию среди задач на ПК и событий подключённых календарей. Можно выбрать до года.';
  dialog.showModal();query.focus()
 };
 dialog.onclose=()=>{++serial;rows.replaceChildren();query.value='';form.inert=false};
 function show(matches){
  rows.replaceChildren();
  for(const t of matches){
   const b=document.createElement('button'),title=document.createElement('strong'),meta=document.createElement('small');
   b.type='button';title.textContent=t.title;
   const c=catOf(t.cat);
   meta.textContent=fmt(t.date,{day:'numeric',month:'short',year:'numeric'})+' · '+(t.all?'Весь день':hm(t.start))+' · '+c.name;
   b.style.setProperty('--gc',c.color);b.append(title,meta);
   b.onclick=async()=>{
    const id=++serial;
    let item=t;
    try{
     if(t.google){
      form.inert=true;status.textContent='Открываем событие…';
      const source=googleCategories.find(c=>c.id===t.cat&&c.calendarId===t.calendarId);
      if(!source||t.connectionId!==connectionId)throw Error('Подключение изменилось. Повторите поиск.');
      const r=await googleRequest('gGet',{calendarId:t.calendarId,event:{id:t.gid}});
      if(id!==serial)return;
      if(!r.event)throw Error('Запись больше недоступна. Повторите поиск.');
      item=googleTask(r.event,source)
     }
     dialog.close();navigate(item.date,true);
     if(!item.all)$('timeline').scrollTop=(item.start/60)*db.zoom-$('timeline').clientHeight*.3;
     edit(item)
    }catch(e){if(id===serial)status.textContent=e.message}
    finally{if(id===serial)form.inert=false}
   };
   rows.append(b)
  }
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  const id=++serial,from=$('findFrom').value,to=$('findTo').value;
  const norm=s=>s.toLowerCase().replace(/ё/g,'е');
  const words=norm(query.value.trim()).split(/\s+/);
  const match=t=>words.every(w=>norm(t.title).includes(w));
  rows.replaceChildren();
  if(!words[0]){status.textContent='Введите часть названия.';return}
  if(from>to||delta(from,to)>365){status.textContent='Выберите интервал от 1 до 366 дней.';return}
  const matches=db.tasks.filter(t=>!t.deleted&&t.date<=to&&t.until>=from&&match(t));
  let errors=0;
  const list=[...googleCategories];
  form.inert=true;
  try{
   for(const [i,c] of list.entries()){
    if(id!==serial)return;
    status.textContent='Поиск · '+(i+1)+' из '+list.length+' · '+c.name;
    try{
     const r=await googleRequest('gRead',{calendarId:c.calendarId,from:iso(from),to:iso(addDays(to,1)),titlesOnly:true});
     for(const ev of r.events){
      if(!match(ev))continue;
      const t=googleTask(ev,c);if(!calendarLinks.masked(t))matches.push(t)
     }
    }catch{errors++}
   }
   if(id!==serial)return;
   matches.sort((a,b)=>a.date.localeCompare(b.date)||a.start-b.start);
   show(matches.slice(0,200));
   status.textContent=(matches.length?'Найдено · '+matches.length+(matches.length>200?' · показаны первые 200':''):'Совпадений нет')+(errors?' · Недоступно календарей · '+errors:'')
  }finally{if(id===serial)form.inert=false}
 };
})();
