// The parent handles files, tasks and persistence. The sandbox only draws and edits a map.
const palette = ['#378bde','#16a488','#9866dc','#e59a38','#dc6b89','#5d79bf'];
let mapId, links = {}, picked = new Set(), multiple = false, multiSelecting = false;
let drag = null, suppressClick = false, sent = false, waitingForSize = false;
let renamed, pendingTarget, highlight;
const send = data => parent.postMessage({...data,mapId}, '*');
const validColor = value => /^#[0-9a-f]{3,4}(?:[0-9a-f]{2}){0,2}$/i.test(value) && [4,5,7,9].includes(value.length);
function plain(str) {
  // Native files store rich-text HTML. Strip tags without parsing any live HTML.
  return String(str ?? '').replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi,'')
    .replace(/&(amp|quot|apos|lt|gt|nbsp|#x[0-9a-f]+|#\d+);/gi, (_,name)=>{
      if(name[0]!=='#')return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[name.toLowerCase()];
      const code=name[1].toLowerCase()==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
      return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';
    });
}
function encoded(s) {return String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r?\n/g,'<br>')}
function clean(data,root=false) {
  const x = {text:encoded(plain(data.text)),notes:encoded(plain(data.notes))};
  if(typeof data.id==='string' && data.id) x.id=data.id;
  for(const key of ['color','textColor']) if(typeof data[key]==='string' && validColor(data[key])) x[key]=data[key];
  if(root || repo2.has(data.layout)) x.layout=repo2.has(data.layout)?data.layout:'map';
  if(repo3.has(data.shape)) x.shape=data.shape;
  if(['left','right'].includes(data.side)) x.side=data.side;
  if(typeof data.icon==='string' && /^fa-[a-z0-9-]+$/.test(data.icon))x.icon=data.icon;
  if(typeof data.value==='number'||['min','max','avg','sum'].includes(data.value))x.value=data.value;
  if(['yes','no','computed',true,false].includes(data.status))x.status=data.status;
  if(data.collapsed&&!root)x.collapsed=true;
  if(data.children?.length)x.children=data.children.map(n=>clean(n));
  return x;
}
function walk(item, callback) {
  callback(item);
  item.children?.forEach(child=>walk(child,callback));
}
function applyLinks(item, syncText=false){
  // Children first so that computed parents see their latest values.
  item.children.forEach(child=>applyLinks(child,syncText));
  const info=Object.hasOwn(links,item.id)?links[item.id]:null;
  if(syncText && typeof info?.text==='string') {
    const text=encoded(plain(info.text));
    // Keep an active draft and use the incoming title if the edit is cancelled.
    if(editing && currentItem===item)item.originalText=text;
    else if(item.text!==text)item.text=text;
  }
  if(typeof info?.done!=='boolean')return;
  if(info.mode==='none'&&!info.done){if(item.status!==null)item.status=null}
  else if(item.status===null||item.resolvedStatus!==info.done)item.status=info.done;
}
function decorate(item) {
  const {dom,id}=item;
  dom.node.dataset.id=id;
  dom.node.classList.toggle('picked',picked.has(item));
  dom.node.style.setProperty('--branch',item.resolvedColor);
  dom.content.dataset.id=id;
  if(item.isRoot) {
    const source=item.resolvedColor.slice(1);
    const rgb=source.length<6 ? source.split('').map(c=>c+c).join('') : source;
    const c=[0,2,4].map(i=>parseInt(rgb.slice(i,i+2),16));
    dom.content.style.color=(c[0]*299+c[1]*587+c[2]*114)>151000 ? '#142d33':'#fff';
  }
  dom.notes.title=plain(item.notes);
  const info=Object.hasOwn(links,id)?links[id]:null;
  if(!info) {
    if(dom.task){dom.task.remove(); dom.task=null}
    return;
  }
  if(!dom.task) {
    dom.task=node('button',{className:'task-link',type:'button'});
    const svg=node2('svg',{width:15,height:15,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linejoin':'round','stroke-linecap':'round'});
    dom.symbol=node2('path');
    svg.append(dom.symbol);
    dom.task.append(svg);
    dom.content.append(dom.task);
  }
  dom.symbol.setAttribute('d','M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M8 15h3');
  dom.task.classList.toggle('done',!!info.done);
  dom.task.title=(info.meeting?'Открыть встречу':'Открыть задачу')+' · '+String(info.title??'')+(info.done?' · Выполнено':'');
  dom.task.setAttribute('aria-label',dom.task.title);
}
function report() {
  sent=false;
  if(!currentMap) return;
  const selected=[...picked].filter(i=>i.map===currentMap).map(i=>({id:i.id,text:plain(i.text),notes:plain(i.notes),color:i.resolvedColor,status:i.status,resolvedStatus:i.resolvedStatus}));
  const map=currentMap.toJSON();
  // Don't rename a linked calendar entry for every keystroke or an abandoned edit.
  if(editing && Object.hasOwn(links,currentItem.id)){
    walk(map.root,n=>{if(n.id===currentItem.id)n.text=currentItem.originalText});
  }
  send({type:'state',map,selected,...(renamed?{renamed}:{}),canUndo:canBack(),canRedo:canForward(),editing,zoom:Math.round(currentMap.fontSize*100/15)});
  renamed=undefined;
}
function schedule(){
  if(sent)return;
  sent=true;
  queueMicrotask(()=>{if(sent)report()});
}
function selection(items=[],multi=false) {
  picked.forEach(i=>i.dom.node.classList.remove('picked'));
  picked=new Set(items);
  multiple=multi;
  picked.forEach(i=>i.dom.node.classList.add('picked'));
  schedule();
}
function selectOnly(item){selection([item])}
function toggle(item) {
  commit();
  const next=multiple?[...picked]:[];
  const idx=next.indexOf(item);
  if(idx===-1)next.push(item);else next.splice(idx,1);
  multiSelecting=true;
  try {selectItem(next.at(-1)||item)}finally{multiSelecting=false}
  selection(next,true);
}
function commit(cancel=false) {
  if(!editing) return;
  const item=currentItem, result=stopEditing();
  if(!cancel && plain(result).trim() && result!==item.text) {
    renamed=item.id;
    const change=new SetText(item,result);
    if(!item.text && actions[index-1] instanceof InsertNewItem && actions[index-1].item===item) {
      // A freshly typed branch is one undo step.
      change.do();
    } else action(change);
  }
  if(!item.text&&!item.isRoot&&!item.children.length) {
    if(actions[index-1] instanceof InsertNewItem && actions[index-1].item===item){
      back();
      actions.splice(index);
    }else action(new RemoveItem(item));
  }
  schedule();
}
function edit() {
  if(editing)return;
  selectOnly(currentItem);
  startEditing();
  const range=new Range(),selection=getSelection();
  range.selectNodeContents(currentItem.dom.text);
  selection.removeAllRanges();
  selection.addRange(range);
  schedule();
}
function atAnchor(item,fn) {
  const el=item?.dom.content, old=el?.getBoundingClientRect();
  fn();
  if(!el?.isConnected || !old.width) return;
  const rect=el.getBoundingClientRect();
  currentMap.moveBy([Math.round(old.left-rect.left+(old.width-rect.width)/2),Math.round(old.top-rect.top+(old.height-rect.height)/2)]);
}
function add(child) {
  let prev=currentItem;
  const parentItem=child||prev.isRoot?prev:prev.parent;
  let insertion=new InsertNewItem(parentItem,child||prev.isRoot?undefined:parentItem.children.indexOf(prev)+1);
  if(!child&&!prev.isRoot) insertion.item.side=prev.side;
  atAnchor(prev,()=>action(insertion));
  currentMap.ensureItemVisibility(currentItem);
  edit();
}
function fit() {
  let map=currentMap;
  if(!window.innerWidth||!window.innerHeight) {waitingForSize=true;return}
  waitingForSize=false;
  map.fontSize=15;
  for(;;) {
    map.node.style.fontSize=map.fontSize+'px';map.update();
    const [w,h]=map.root.size;
    if((w<=window.innerWidth-65 && h<=window.innerHeight-(innerWidth<430?220:150)) || map.fontSize<=6)break;
    map.fontSize-=1.5;
  }
  map.center();
}
function goto(id) {
  if(!innerWidth||!innerHeight){pendingTarget=id;return}
  let found;
  walk(currentMap.root,i=>{if(i.id===id)found=i});
  if(!found)return;
  let ancestor=found.parent;
  while(ancestor instanceof Item){
    if(ancestor.collapsed)ancestor.collapsed=false;
    ancestor=ancestor.parent;
  }
  selectItem(found);
  // Fit can reduce a dense map to 40%. Make the target readable again.
  if(currentMap.fontSize<12)currentMap.adjustFontSize((12-currentMap.fontSize)/1.5);
  const el=found.dom.content;
  const scale=Math.min((innerWidth-32)/el.offsetWidth, (innerHeight-120)/el.offsetHeight);
  if(scale<1)currentMap.adjustFontSize(Math.floor(currentMap.fontSize*(scale-1)/1.5));
  const [w,h]=currentMap.root.size;
  if(w>innerWidth-50 || h>innerHeight-(innerWidth<430?220:150)){
    const r=el.getBoundingClientRect();
    currentMap.moveBy([Math.round((innerWidth-r.width)/2-r.left),Math.round((innerHeight-r.height)/2-r.top)]);
  }else currentMap.center();
  highlight?.cancel();
  highlight=el.animate([
    {boxShadow:'0 0 0 10px #00a88e52',offset:.25},
    {boxShadow:'0 0 0 6px #00786710'}
  ],{duration:1800,easing:'ease-out'});
}
function cmd(name,value) {
  if(!currentMap)return;
  if(name==='edit' && editing)return;
  if(!['zoomIn','zoomOut','fit','center'].includes(name))commit();
  const i=currentItem;
  switch(name) {
    case 'child': add(true);break;
    case 'sibling': add(false);break;
    case 'edit':edit();break;
    case 'delete':if(!i.isRoot&&picked.has(i))action(new RemoveItem(i));break;
    case 'undo':case 'redo':{
      const step=actions[name==='undo'?index-1:index];
      if(step instanceof SetText)renamed=step.item.id;
      if(step)name==='undo'?back():forward();
      break;
    }
    case 'center':currentMap.center();break;
    case 'zoomIn':case 'zoomOut':
      atAnchor(i,()=>currentMap.adjustFontSize(name==='zoomIn'?1:-1));currentMap.ensureItemVisibility(i);break;
    case 'fit':fit();break;
    case 'clear':selection();break;
    case 'color':
      if(value===''||typeof value==='string'&&validColor(value)) {
        const batch=[...picked].map(n=>new SetColor(n,value));
        if(batch.length)action(new Multi(batch));
      }break;
    case 'status':{
      if([true,false,null,'computed'].includes(value)){
        const edits=[...picked].filter(n=>n.status!==value).map(n=>new SetStatus(n,value));
        if(edits.length)action(new Multi(edits));
      }
      break;
    }
    case 'notes':{
      const before=i.notes,after=encoded(value);
      if(before!==after)action({do(){i.notes=after;i.update()},undo(){i.notes=before;i.update()}});
      break;
    }
    case 'goto':goto(value);break;
    case 'collapse':if(!i.isRoot&&i.children.length)i.collapsed=!i.collapsed;break;
  }
  schedule();
}
subscribe('item-change',schedule);
window.addEventListener('message',e=>{
  if(e.source!==parent||!e.data||typeof e.data!=='object')return;
  const d=e.data;
  if(d.type==='load'){
    if(editing)stopEditing();
    renamed=pendingTarget=undefined;
    selection();
    links=d.links||{};
    mapId=d.mapId;
    const instance=Map2.fromJSON({root:clean(d.map.root,true)});
    applyLinks(instance.root);
    showMap(instance);
    selection();
    fit();
    report();
  }else if(d.type==='links'&&currentMap) {
    if(JSON.stringify(links)===JSON.stringify(d.links||{}))return;
    links=d.links||{};
    atAnchor(currentItem,()=>{applyLinks(currentMap.root,!d.fromFrame); currentMap.update()});
  }else if(d.type==='cmd')cmd(d.cmd,d.value);
});
new ResizeObserver(()=>{
  if(!currentMap||!innerWidth||!innerHeight)return;
  if(waitingForSize)fit();
  else {
    currentMap.update();
    const [w,h]=currentMap.root.size;
    if(w<innerWidth-50&&h<innerHeight-(innerWidth<430?220:150))currentMap.center();
    else currentMap.ensureItemVisibility(currentItem);
  }
  if(pendingTarget){goto(pendingTarget);pendingTarget=undefined}
}).observe(document.documentElement);

port2=port3;
port3.addEventListener('contextmenu',e=>{if(!editing)e.preventDefault()});
port3.addEventListener('dragover',e=>e.preventDefault());
port3.addEventListener('drop',e=>e.preventDefault());
port3.addEventListener('wheel',e=>{
  if(!currentMap||!e.deltaY)return;
  e.preventDefault();
  cmd(e.deltaY<0?'zoomIn':'zoomOut');
},{passive:false});
port3.addEventListener('pointerdown',e=>{
  if(!currentMap||e.button!==0)return;
  suppressClick=false;
  const item=currentMap.getItemFor(e.target);
  if(editing && item===currentItem && e.target.closest('.text'))return;
  commit();
  if(e.target.closest('.task-link,.toggle')||e.ctrlKey||e.metaKey)return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,item};
});
window.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(!suppressClick&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
  suppressClick=true;
  port3.setPointerCapture(e.pointerId);
  let delta=[e.clientX-drag.x,e.clientY-drag.y];
  drag.x=e.clientX;drag.y=e.clientY;
  if(!drag.item||drag.item.isRoot) {
    port3.style.cursor='grabbing';
    currentMap.moveBy(delta);
  } else {
    if(!current.ghost){
      current.item=drag.item;
      current.previousDragState=null;
      buildGhost(drag.item);
      current.ghost.style.fontSize=currentMap.fontSize+'px';
    }
    moveGhost(delta);
    visualizeDragState(computeDragState());
  }
});
function stopDrag(e) {
  if(!drag||e.pointerId!==drag.id)return;
  if(current.ghost) {
    if(e.type==='pointerup'){
      const state=computeDragState();
      if(state.result==='append'&&state.target.collapsed)state.target.collapsed=false;
      finishDragDrop(state);
    }else visualizeDragState(null);
    current.ghost.remove();current.ghost=current.item=null;
    currentMap.update();
  }
  drag=null;
  port3.style.cursor='';
}
window.addEventListener('pointerup',stopDrag);
window.addEventListener('pointercancel',stopDrag);
port3.addEventListener('click',e=>{
  if(!currentMap||suppressClick||e.target.closest('.toggle'))return;
  const i=currentMap.getItemFor(e.target);
  if(!i){selection();return}
  if(e.target.closest('.task-link')){
    commit();
    if(sent)report();
    send({type:'task',id:i.id});
    return;
  }
  if(e.ctrlKey||e.metaKey){toggle(i);return}
  if(editing&&i===currentItem)return;
  selectItem(i);
});
port3.addEventListener('dblclick',e=>{
  if(!currentMap||e.ctrlKey||e.metaKey||e.target.closest('.task-link,.toggle'))return;
  if(currentMap.getItemFor(e.target))edit();
});
function copyText(e) {
  if(editing||!picked.size)return;
  e.preventDefault();
  e.clipboardData.setData('text/plain',[...picked].map(t=>plain(t.text)).join('\n'));
}
window.addEventListener('copy',copyText);
window.addEventListener('paste',e=>{
  if(!currentMap)return;
  const text=e.clipboardData.getData('text/plain');
  e.preventDefault();
  if(!text)return;
  if(editing)document.execCommand('insertText',false,text);
  else {
    const target=currentItem;
    const items=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,200);
    if(!items.length)return;
    target.collapsed=false;
    action(new Multi(items.map(s=>new AppendItem(target,Item.fromJSON({text:encoded(s)})))));
  }
});
window.addEventListener('keydown',e=>{
  if(!currentMap||e.isComposing||e.keyCode===229)return;
  const mod=e.ctrlKey||e.metaKey;
  function handle(fn){e.preventDefault();fn()}
  // Both physical Enter keys have the same meaning. A second press is
  // required to create a sibling after committing the current title.
  const enter=e.key==='Enter'||e.code==='Enter'||e.code==='NumpadEnter';
  if((enter||e.code==='Space') && e.target.closest?.('.task-link'))return;
  if(enter&&!mod&&!e.altKey&&!e.shiftKey){
    e.preventDefault();
    if(!e.repeat){
      if(editing)commit();
      else cmd('sibling');
    }
    return;
  }
  if(e.key==='Tab'||e.code==='Tab'){
    e.preventDefault();
    if(!e.repeat)cmd('child');
    return;
  }
  if(mod&&(e.code==='KeyS'||e.code==='KeyO'))return handle(()=>{
    commit();report();send({type:e.code==='KeyS'?'download':'import'});
  });
  if(editing) {
    if(e.key==='Escape')handle(()=>commit(true));
    return;
  }
  if(mod){
    if(e.code==='KeyZ')handle(()=>cmd(e.shiftKey?'redo':'undo'));
    if(e.code==='KeyY')handle(()=>cmd('redo'));
    if(e.code==='KeyA')handle(()=>{const nodes=[];walk(currentMap.root,i=>nodes.push(i));selection(nodes,true)});
    if(e.code==='Equal'||e.code==='NumpadAdd')handle(()=>cmd('zoomIn'));
    if(e.code==='Minus'||e.code==='NumpadSubtract')handle(()=>cmd('zoomOut'));
    if(e.code==='Digit0')handle(fit);
    return;
  }
  const commands={Insert:'child',Delete:'delete',Backspace:'delete',F2:'edit',Space:'edit',Escape:'clear',Home:'fit',Slash:'collapse'};
  const dirs={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'top',ArrowDown:'bottom'};
  if(Object.hasOwn(commands,e.code))handle(()=>cmd(commands[e.code]));
  else if(Object.hasOwn(dirs,e.code))handle(()=>selectItem(currentItem.resolvedLayout.pick(currentItem,dirs[e.code])));
  else if(e.key.length===1&&!e.altKey){
    handle(()=>{edit();document.execCommand('insertText',false,e.key)});
  }
});
send({type:'ready'});
