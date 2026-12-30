// Suggestions are ephemeral. Never insert an address until the user explicitly picks it.
const addressHints=(()=>{
 const menu=document.createElement('div');
 menu.id='addressHints';menu.setAttribute('role','listbox');menu.setAttribute('aria-label','Подходящие адреса');
 menu.setAttribute('popover','manual');
 const selector='#guestEmails,[data-field="guestEmails"],#shareMail';
 let timer,version=0,field,items=[],cursor=-1,working=false,pending,choosing=false;
 const active=()=>menu.matches(':popover-open');
 const single=f=>f.id==='shareMail';
 const norm=s=>s.toLowerCase().replace(/ё/g,'е');
 const sep=/[,;\n]/;
 function part(f){
  const value=f.value,at=single(f)?value.length:f.selectionStart;
  let start=at,end=at;
  while(start&&!sep.test(value[start-1]))start--;
  while(end<value.length&&!sep.test(value[end]))end++;
  const raw=value.slice(start,end);
  return {value,start,end,word:raw.trim(),others:value.slice(0,start)+value.slice(end)}
 }
 function close(){
  ++version;clearTimeout(timer);pending=null;
  if(field){field.setAttribute('aria-expanded','false');field.removeAttribute('aria-activedescendant')}
  if(active())menu.hidePopover();
  menu.remove();menu.replaceChildren();items=[];cursor=-1;field=null
 }
 function valid(f,id){
  return id===version&&field===f&&f.isConnected&&document.activeElement===f&&f.closest('dialog[open],#plan:not([hidden])')&&f.getClientRects().length&&!f.disabled
 }
 function pick(person){
  const f=field;
  if(!f||!valid(f,version))return close();
  const {start,end,value}=part(f),multi=!single(f);
  const added=(multi&&start?' ':'')+person.email+(multi&&end===value.length?', ':'');
  const next=value.slice(0,start)+added+value.slice(end);
  if(f.maxLength>0&&next.length>f.maxLength){close();toast('В поле больше нет места.');return}
  close();choosing=true;
  try{
   f.value=next;f.setCustomValidity('');f.dispatchEvent(new Event('input',{bubbles:true}));
   if(multi)f.setSelectionRange(start+added.length,start+added.length)
  }finally{choosing=false}
 }
 function position(){
  if(!active()||!field)return;
  const r=field.getBoundingClientRect(),width=Math.min(innerWidth-20,Math.max(335,r.width));
  const below=innerHeight-r.bottom-15,above=r.top-15,up=below<230&&above>below;
  Object.assign(menu.style,{width:width+'px',left:Math.max(10,Math.min(innerWidth-10-width,r.left))+'px',
   top:up?'auto':(r.bottom+5)+'px',bottom:up?(innerHeight-r.top+5)+'px':'auto',
   maxHeight:Math.max(64,Math.min(295,up?above:below))+'px'})
 }
 function select(n){
  cursor=n;
  [...menu.children].forEach((el,i)=>el.setAttribute('aria-selected',String(i===n)));
  const current=menu.children[n];
  if(current){
   field.setAttribute('aria-activedescendant',current.id);
   if(current.offsetTop<menu.scrollTop)menu.scrollTop=current.offsetTop;
   else if(current.offsetTop+current.offsetHeight>menu.scrollTop+menu.clientHeight)menu.scrollTop=current.offsetTop+current.offsetHeight-menu.clientHeight
  }
 }
 function highlight(text,query){
  const el=document.createElement('span'),index=norm(text).indexOf(norm(query));
  if(index<0){el.textContent=text;return el}
  const mark=document.createElement('b');mark.textContent=text.slice(index,index+query.length);
  el.append(text.slice(0,index),mark,text.slice(index+query.length));return el
 }
 function paint(f,token,results,warning=''){
  const distinct=new Map(),skip=new Set((meeting.addresses(token.others)||[]).map(norm));
  if(f.id==='guestEmails')for(const email of meeting.existingGuests())skip.add(norm(email));
  for(const p of results){
   const email=p.email?.trim();
   if(!email||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)||/@(?:group\.calendar|resource\.calendar|families)\.google\.com$/i.test(email))continue;
   const key=norm(email);
   if(skip.has(key)||distinct.has(key)||key===norm(token.word))continue;
   const name=(p.name||p.displayName||'').trim();
   if(!norm(name+' '+email).includes(norm(token.word))&&!norm(token.word).split(/\s+/).every(w=>norm(name+' '+email).includes(w)))continue;
   distinct.set(key,{name,email})
  }
  const last=items[cursor]?.email;
  items=[...distinct.values()].slice(0,8);
  menu.replaceChildren();
  if(!items.length&&!warning){
   if(active())menu.hidePopover();f.setAttribute('aria-expanded','false');f.removeAttribute('aria-activedescendant');return
  }
  items.forEach((p,i)=>{
   const row=document.createElement('div'),avatar=document.createElement('i'),text=document.createElement('div');
   row.id='addressOption'+i;row.setAttribute('role','option');
   avatar.textContent=Array.from(p.name||p.email)[0].toUpperCase();
   avatar.style.background=['#167c70','#6854ac','#3372b4','#aa5323','#9b4874'][Array.from(p.email).reduce((n,c)=>n+c.charCodeAt(0),0)%5];
   text.append(highlight(p.name||p.email,token.word));
   if(p.name&&p.name!==p.email)text.append(highlight(p.email,token.word));
   row.append(avatar,text);row.onpointermove=()=>select(i);row.onclick=()=>pick(p);menu.append(row)
  });
  if(warning){const small=document.createElement('small');small.textContent=warning;menu.append(small)}
  if(!active()){(f.closest('dialog')||document.body).append(menu);menu.showPopover()}
  position();f.setAttribute('aria-expanded','true');
  select(items.length?Math.max(0,items.findIndex(p=>p.email===last)):-1)
 }
 menu.onmousedown=e=>e.preventDefault();
 async function lookup(job){
  if(working){pending=job;return}
  const {id,f,token,local,account}=job;
  if(!valid(f,id)||account!==connectionId)return;
  working=true;
  try{
   const r=await googleRequest('gPeopleSearch',{query:token.word});
   if(valid(f,id)&&account===connectionId)paint(f,token,[...(r.people||[]),...local],r.warning)
  }catch(e){if(valid(f,id)&&account===connectionId)paint(f,token,local,'Контакты Google недоступны. Можно ввести адрес вручную.')}
  finally{working=false;if(pending){const next=pending;pending=null;lookup(next)}}
 }
 function find(f){
  close();if(!connected||f.disabled||!f.closest('dialog[open],#plan:not([hidden])'))return;
  const token=part(f);
  if(!token.word||token.word.length>120||/[<>\x00-\x1f]/.test(token.word))return;
  const id=version,account=connectionId;field=f;
  f.setAttribute('aria-autocomplete','list');f.setAttribute('aria-controls',menu.id);
  const local=remote.flatMap(t=>[t.details?.organizer,...(t.details?.attendees||[])]).filter(p=>p?.email&&!p.resource);
  paint(f,token,local);
  if(canContacts)timer=setTimeout(()=>lookup({id,f,token,local,account}),230)
 }
 document.addEventListener('input',e=>{if(!choosing&&!e.isComposing&&e.target.matches(selector))find(e.target)});
 document.addEventListener('focusout',e=>{if(field===e.target)close()});
 document.addEventListener('pointerdown',e=>{if(field&&!menu.contains(e.target))close()},true);
 document.addEventListener('close',e=>{if(field&&e.target.contains(field))close()},true);
 document.addEventListener('scroll',e=>{if(active()&&e.target!==menu)position()},true);
 window.addEventListener('resize',position);
 document.addEventListener('keydown',e=>{
  if(!field||e.target!==field||e.isComposing)return;
  if(['Tab','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return close();
  if(!active())return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();return}
  if(!items.length||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.key==='Enter'){if(!e.repeat)pick(items[cursor])}
  else select((cursor+(e.key==='ArrowDown'?1:-1)+items.length)%items.length)
 },true);
 return {close}
})();
$('gContacts').onclick=()=>googleAction('Подтвердите чтение контактов в браузере…',async()=>{
 await googleRequest('gContactsConnect');
 if(!canContacts)throw Error('Google не дал разрешение на чтение контактов.')
});
