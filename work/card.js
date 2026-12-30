// Local card metadata is committed only on Save, never passed to writeGoogle.
const taskCard=(()=>{
 const group=$('taskGroup'),draft=$('commentText'),list=$('commentList');
 let comments=[];
 function groups(){
  const names=db.tasks.filter(t=>t.cat===$('category').value&&t.group).map(t=>t.group);
  $('knownGroups').replaceChildren(...[...new Set(names)].sort((a,b)=>a.localeCompare(b,'ru')).map(name=>new Option(name,name)));
 }
 function draw(){
  list.replaceChildren();
  comments.forEach(({text,at},i)=>{
   const row=document.createElement('article');
   row.innerHTML='<div class="row"><time></time><button type="button" class="icon danger push" title="Удалить комментарий" aria-label="Удалить комментарий">'+icon('x')+'</button></div><div></div>';
   row.querySelector('time').textContent=new Date(at).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'});
   row.lastElementChild.textContent=text;
   row.querySelector('button').onclick=()=>{comments.splice(i,1);draw()};
   list.append(row)
  })
 }
 function append(){
  const text=draft.value.trim();
  if(text)comments.push({at:Date.now(),text});
  draft.value='';$('addComment').disabled=true
 }
 $('addComment').onclick=()=>{append();draw();draft.focus()};
 draft.oninput=()=>{$('addComment').disabled=!draft.value.trim()};
 draft.onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();$('addComment').click()}};
 $('addTaskItem').onclick=()=>focusNotes.addItem();
 function open(t){
  group.value=t.group||'';comments=(t.comments||[]).slice();draft.value='';draft.oninput();draw();
  document.querySelector('.cardGrid').scrollTop=0
 }
 function save(t){
  append();t.group=group.value.trim();t.comments=comments.slice()
 }
 return {open,groups,save}
})();
