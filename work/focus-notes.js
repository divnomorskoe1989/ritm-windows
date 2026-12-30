// The task editor uses one plain-text notes field. Keep each original line in
// place so ticking an item never rewrites adjacent text, spacing or line endings.
const focusNotes=(()=>{
 const root=$('focusNotes');
 root.innerHTML='<div id="fnEmpty">'+icon('note')+'<strong>Нет выбранной задачи</strong><button type="button" id="fnPick">Выбрать задачу</button></div>'+
  '<div id="fnBody" hidden><div class="fnHeading"><input type="checkbox" id="fnDone"><h2 id="fnTitle"></h2></div>'+
  '<label for="fnText" id="fnLabel">Заметка</label><div id="fnEditor"><textarea rows="3" id="fnText" placeholder="Добавить заметку"></textarea></div></div>';
 const done=$('fnDone');
 let task=null,identity='';
 Object.assign(paths,{
  bold:'M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z',
  italic:'M10 4h9M5 20h9M14.5 4l-5 16',
  bullet:'M8 6h13M8 12h13M8 18h13M3 6h.7M3 12h.7M3 18h.7',
  number:'M9 7h12M9 17h12M3 5l1-1v6M2 15a2 2 0 1 1 3.5 1L2 20h4',
  checklist:'M9 5H4v15h15v-7M9 11l4 4 8-10',
  preview:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
 });
 const tools=[['bold','Жирный (Ctrl+B)'],['italic','Курсив (Ctrl+I)'],['bullet','Маркированный список'],['number','Нумерованный список'],['check','Чек-лист'],['preview','Предпросмотр']];
 function paintPreview(target,source){
  target.replaceChildren();
  let list;
  for(const s of source.split('\n')){
   const m=s.match(/^\s*(?:([-*])|(\d+)\.)\s+(.*)$/),tag=m&&(m[1]?'UL':'OL');
   const row=document.createElement(m?'li':'div');
   if(m){
    if(list?.tagName!==tag){
     list=document.createElement(tag);if(m[2])list.start=Number(m[2]);
     target.append(list)
    }
    list.append(row)
   }else{list=null;target.append(row)}
   const value=m?m[3]:s;
   let start=0;
   for(const hit of value.matchAll(/(\*{1,3})([^*]+)\1/g)){
    const el=document.createElement(hit[1].length===1?'em':'strong');
    const body=hit[1].length===3?el.appendChild(document.createElement('em')):el;
    body.textContent=hit[2];row.append(value.slice(start,hit.index),el);
    start=hit.index+hit[0].length
   }
   row.append(value.slice(start))
  }
 }
 function line(value,separator){
  const m=value.match(/^([ \t]*(?:[-*][ \t]+)?)(\[[ xX]\]|☐|☑)([ \t]*)(.*)$/s);
  return m?{before:m[1],mark:m[2],space:m[3],text:m[4],separator}:{text:value,separator}
 }
 function read(){
  return task.google?meeting.currentNote(task):task.notes||''
 }
 function persist(next){
  if(!task)return false;
  if(task.google)return meeting.saveNote(task,next);
  const old=task.notes;
  task.notes=next;
  if(save())return true;
  task.notes=old;return false
 }
 function component(text,prefix,persist){
 const host=text.parentElement,by=s=>$(prefix+s);
 host.classList.add('noteSurface');
 host.insertAdjacentHTML('beforeend','<div class="noteBox"><div class="noteBar" role="group" aria-label="Форматирование">'+
   tools.map(([k,label])=>'<button type="button" title="'+label+'" aria-label="'+label+'" data-format="'+k+'">'+icon(k==='check'?'checklist':k)+'</button>').join('')+'</div>'+
   '<div class="notePreview" id="'+prefix+'Preview" hidden></div></div>'+
   '<div class="fnGroup"><strong>Чек-лист</strong><span id="'+prefix+'Count"></span></div><div id="'+prefix+'List"></div>'+
   '<div class="fnNew"><button type="button" id="'+prefix+'Plus" title="Добавить пункт" aria-label="Добавить пункт">'+icon('plus')+'</button>'+
   '<input id="'+prefix+'Add" type="text" placeholder="Добавить пункт" aria-label="Новый пункт" autocomplete="off"></div>');
 const add=by('Add'),list=by('List'),preview=by('Preview'),bar=host.querySelector('.noteBar');
 preview.before(text);
 let raw='',lines=[],eol='\n';
 function write(){
  const next=lines.map((l,i)=>(i?l.separator:'')+(l.mark?l.before+l.mark+l.space:'')+l.text).join('');
  if(next===raw)return true;
  if(next.length>Math.max(4000,raw.length)){
   toast('В заметке и чек-листе вместе может быть до 4000 символов.');
  }else if(persist(next)){raw=next;return true}
  load();
  return false
 }
 function load(){
  const parts=raw.split(/(\r\n?|\n)/);
  eol=parts[1]||'\n';
  lines=[];
  if(raw)for(let i=0;i<parts.length;i+=2)lines.push(line(parts[i],parts[i-1]||eol));
  text.value=lines.filter(x=>!x.mark).map(x=>x.text).join('\n');
  drawList()
 }
 const checked=l=>l.mark==='☑'||/^\[x\]$/i.test(l.mark);
 function count(){
  const items=lines.filter(l=>l.mark);
  by('Count').textContent=items.length?items.filter(checked).length+' из '+items.length:'';
  host.classList.toggle('hasItems',items.length>0)
 }
 function drawList(added){
  if(!added)list.replaceChildren();
  for(const item of added?[added]:lines.filter(l=>l.mark)){
   const row=document.createElement('div');
   row.className=prefix+'Item noteLine';
   row.innerHTML='<input type="checkbox"><textarea rows="1" aria-label="Текст пункта" placeholder="Текст пункта"></textarea>'+
    '<button type="button" class="icon" title="Удалить пункт" aria-label="Удалить пункт">'+icon('x')+'</button>';
   const [box,field,remove]=row.children;
   box.checked=checked(item);
   field.value=item.text;
   function label(){box.setAttribute('aria-label',(box.checked?'Снять отметку — ':'Отметить — ')+(item.text||'пункт'))}
   label();
   box.onchange=()=>{
    item.mark=item.mark.startsWith('[')?(box.checked?'[x]':'[ ]'):(box.checked?'☑':'☐');
    if(write()){label();count()}
   };
   field.oninput=()=>{
    if(field.value.includes('\n'))field.value=field.value.replace(/\n/g,' ');
    item.text=field.value;
    if(write())label()
   };
   field.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();add.focus()}
   };
   remove.onclick=()=>{
    lines.splice(lines.indexOf(item),1);
    if(write()){row.remove();count()}
   };
   list.append(row)
  }
  count()
 }
 function syncText(){
  const next=text.value?text.value.split('\n'):[],plain=lines.filter(l=>!l.mark);
  // Match unchanged lines on both sides of an edit before inserting/removing rows.
  let a=0,b=plain.length,c=next.length;
  while(a<b&&a<c&&plain[a].text===next[a])a++;
  while(b>a&&c>a&&plain[b-1].text===next[c-1]){b--;c--}
  while(a<b&&a<c){plain[a].text=next[a];a++}
  if(a<b){
   const removed=new Set(plain.slice(a,b));
   lines=lines.filter(l=>!removed.has(l))
  }else if(a<c){
   const at=a?lines.indexOf(plain[a-1])+1:0;
   lines.splice(at,0,...next.slice(a,c).map(value=>({text:value,separator:eol})))
  }
  return write()
 }
 text.oninput=syncText;
 // Interpret newly pasted checklist syntax only after typing has finished.
 text.onblur=()=>{if(lines.some(l=>!l.mark&&line(l.text,eol).mark))load()};
 function append(){
  if(!add.value.trim())return;
  const item=line(add.value,eol);
  lines.push(item.mark?item:line('- [ ] '+add.value,eol));
  if(write()){drawList(lines.at(-1));add.value=''}
 }
 add.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();append()}};
 add.onblur=append;
 by('Plus').onclick=()=>{append();add.focus()};
 function addItem(){
  host.classList.add('adding');
  add.focus()
 }
 function togglePreview(on){
  text.hidden=on;preview.hidden=!on;
  bar.querySelector('[data-format=preview]').setAttribute('aria-pressed',String(on));
  if(on)paintPreview(preview,text.value)
 }
 function replace(start,end,value,from,to=from){
  text.setRangeText(value,start,end,'end');
  if(syncText()){text.focus();text.setSelectionRange(from,to)}
 }
 function format(k){
  if(k==='preview'){
   if(text.hidden){togglePreview(false);text.focus()}
   else{if(document.activeElement===text)text.blur();togglePreview(true)}
   return
  }
  if(text.hidden)togglePreview(false);
  const a=text.selectionStart,b=text.selectionEnd,v=text.value;
  if(k==='bold'||k==='italic'){
   const mark=k==='bold'?'**':'*',n=mark.length,s=v.slice(a,b);
   const framed=a>=n&&v.slice(a-n,a)===mark&&v.slice(b,b+n)===mark;
   const boldOnly=n===1&&v.slice(Math.max(0,a-2),a)==='**'&&v[a-3]!=='*';
   if(framed&&!boldOnly)
    return replace(a-n,b+n,s,a-n,b-n);
   return replace(a,b,mark+s+mark,a+n,b+n)
  }
  if(k==='check'&&a===b)return addItem();
  const start=v.lastIndexOf('\n',a-1)+1,stop=v.indexOf('\n',b>a?b-1:b);
  const end=stop<0?v.length:stop;
  const values=v.slice(start,end).split('\n');
  const remove=k==='bullet'?values.every(s=>/^[-*] /.test(s)):k==='number'&&values.every(s=>/^\d+\. /.test(s));
  const out=values.map((s,i)=>(remove?'':k==='bullet'?'- ':k==='number'?(i+1)+'. ':'- [ ] ')+s.replace(/^(?:[-*]|\d+\.) /,'')).join('\n');
  replace(start,end,out,a===b?start+out.length:start,start+out.length);
  if(k==='check'){load();addItem()}
 }
 bar.onmousedown=e=>e.preventDefault();
 bar.onclick=e=>{const k=e.target.closest('button')?.dataset.format;if(k)format(k)};
 text.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.ctrlKey&&['KeyB','KeyI'].includes(e.code)){
   e.preventDefault();format(e.code==='KeyB'?'bold':'italic');return
  }
  if(e.key!=='Enter'||e.shiftKey||e.ctrlKey||e.altKey||text.selectionStart!==text.selectionEnd)return;
  const a=text.selectionStart,v=text.value,start=v.lastIndexOf('\n',a-1)+1;
  const m=v.slice(start,a).match(/^([ \t]*)(?:([-*])|(\d+)\.)[ \t]+(.*)$/);
  if(!m)return;
  e.preventDefault();
  if(!m[4].trim()&&(!v[a]||v[a]==='\n'))return replace(start,a,'',start);
  if(line(v.slice(start,a),eol).mark){load();addItem();return}
  const next='\n'+m[1]+(m[2]||(+m[3]+1)+'.')+' ';
  replace(a,a,next,a+next.length)
 };
 return {addItem,value:()=>raw,open(value){
  raw=value;add.value='';host.classList.remove('adding');togglePreview(false);load()
 }}
 }
 const panel=component($('fnText'),'fn',persist),editor=component($('notes'),'ne',()=>true);
 $('fnPick').onclick=()=>focusView.pick();
 done.onchange=()=>{
  if(!task||task.google)return;
  const old=task.done,at=task.completedAt;
  setCompletion(task,done.checked);
  if(!save()){
   task.done=old;
   if(at===undefined)delete task.completedAt;else task.completedAt=at;
   done.checked=!!old;return
  }
  render()
 };
 function show(t){
  const id=!t?'':t.google?JSON.stringify([t.calendarId,t.gid]):t.id;
  const changed=id!==identity;
  if(changed){
   root.scrollTop=0;identity=id
  }
  task=t;
  $('fnEmpty').hidden=!!t;$('fnBody').hidden=!t;
  if(!t){
   if(changed){panel.open('');$('fnTitle').textContent=''}
   return
  }
  $('fnTitle').textContent=t.title;
  done.hidden=!!t.google;done.checked=!!t.done;
  done.title=t.done?'Вернуть в работу':'Завершить задачу';
  done.setAttribute('aria-label',done.title);
  $('fnLabel').textContent=t.google||t.meeting?'Личная заметка · только на этом ПК':'Заметка';
  const value=read();
  if(changed||value!==panel.value())panel.open(value)
 }
 return {render:show,openEditor:()=>editor.open($('notes').value),editorValue:editor.value,addItem:editor.addItem}
})();
