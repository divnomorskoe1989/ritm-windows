'use strict';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), uid=()=>crypto.randomUUID().replaceAll('-',''),pad=n=>String(n).padStart(2,'0');
const key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()), today=()=>key(new Date()), dateObj=s=>new Date(s+'T12:00:00'), addDays=(s,n)=>{let d=dateObj(s);d.setDate(d.getDate()+n);return key(d)},weekday=s=>(dateObj(s).getDay()+6)%7, monday=s=>addDays(s,-weekday(s)), monthStart=s=>s.slice(0,7)+'-01',delta=(a,b)=>Math.round((dateObj(b)-dateObj(a))/86400000);
const minutes=d=>d.getHours()*60+d.getMinutes(),hm=m=>pad(Math.floor(m/60))+':'+pad(m%60),parseTime=s=>Number(s.slice(0,2))*60+Number(s.slice(3)),clamp=(v,a,b)=>Math.max(a,Math.min(v,b)),arr=n=>Array.from({length:n},(_,i)=>i);
const months='Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь'.split(' '),weekdays='Пн Вт Ср Чт Пт Сб Вс'.split(' '), fmt=(s,opt={day:'numeric',month:'short'})=>dateObj(s).toLocaleDateString('ru',opt), label=s=>months[dateObj(s).getMonth()]+' '+s.slice(0,4);
const paths={skip:'M5 5l11 7-11 7zM19 5v14',calendar:'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',list:'M9 6h12M9 12h12M9 18h12M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2',timer:'M12 5a8 8 0 1 0 .1 0M10 2h4M18 7l2-2M12 13l3-4',cloud:'M7 18h11a4 4 0 0 0 .3-8A7 7 0 0 0 5 9.5 4.4 4.4 0 0 0 7 18Z',plus:'M5 12h14M12 5v14',minus:'M5 12h14',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',x:'M6 6l12 12M6 18L18 6',down:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',tune:'M3 7h3m4 0h11M3 17h11m4 0h3M8 4v6m8 4v6',settings:'M10 3h4l.6 2 2 .9 2-.7 2 3.5-1.6 1.6v3.4l1.6 1.6-2 3.5-2-.7-2 .9-.6 2h-4l-.6-2-2-.9-2 .7-2-3.5L5 13.7v-3.4L3.4 8.7l2-3.5 2 .7 2-.9zM12 9a3 3 0 1 0 .01 0',menu:'M3 4h18v16H3zM10 4v16',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',play:'M7 4l12 8-12 8z',pause:'M8 5v14m8-14v14',reset:'M4 10A8.3 8.3 0 1 1 5 17M4 4v6h6',history:'M4 10A8.3 8.3 0 1 1 5 17M4 4v6h6M12 8v5l3 2',check:'M5 12l5 5 9-10'};
Object.assign(paths,{
 repeat:'M20 8l-4-4m4 4l-4 4m4-4H7a4 4 0 0 0-4 4m1 4l4 4m-4-4l4-4m-4 4h13a4 4 0 0 0 4-4',
 mind:'M3 9h6v6H3zM15 3h6v5h-6zM15 16h6v5h-6zM9 12h3m3-6.5h-1a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1',
 search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 15l5 6',
 upload:'M4 16v4h16v-4M12 15V3m-5 5 5-5 5 5',
 more:'M5 11a1 1 0 1 0 .1 0M12 11a1 1 0 1 0 .1 0M19 11a1 1 0 1 0 .1 0',
 undo:'M9 4 3 10l6 6M3 10h11q6 0 6 6v3',redo:'M15 4l6 6-6 6m6-6H10q-6 0-6 6v3',
 branch:'M3 5h8v6H3zM7 11v5a2 2 0 0 0 2 2h3M17 11v10m-5-5h10',
 sibling:'M4 4h16v6H4zM4 16h5m8-5v10m-5-5h10',
 edit:'M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',note:'M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8m-8 4h4',
 fit:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',pin:'M9 3h6l-1 7 4 4v1H6v-1l4-4zM12 15v6',copy:'M8 8h12v13H8zM4 16V4h11',
 arrow:'M4 12h16m-6-6 6 6-6 6',chev:'M6 9l6 6 6-6'
});
function icon(s){return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="'+(s==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(s==='check'||s==='pause'?2.8:1.75)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[s]+'"/></svg>'}
document.querySelectorAll('[data-i]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.i)));
document.querySelector('.sig').append(document.querySelector('.brand svg'));
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
let toastID;
function toast(message){clearTimeout(toastID);$('toast').textContent=message;$('toast').hidden=false;toastID=setTimeout(()=>$('toast').hidden=true,4200)}
function ask(title,body,callback){$('question').textContent=title;$('detail').textContent=body;$('yes').onclick=()=>{$('ask').close();callback()};$('ask').showModal()}
const defaults={first:'mon',length:30,completed:true,work:15,rest:5,long:15,cycle:4,sound:true};
const empty=()=>({version:1,tasks:[],cats:[{id:'c0',name:'Входящие',color:'#637ee4'}],log:[],timer:null,settings:{...defaults},hidden:[],zoom:60,view:7});
const storageKey='ritm.1',bridge=window.chrome?.webview;
let db=empty(),remote=[],connected=false,gError='',agenda=false,selected=today(),month=monthStart(selected),dates=[],events=new Map(),initDone=false,drag=null;
function save(){try{localStorage.setItem(storageKey,JSON.stringify(db));return true}catch{toast('Не удалось сохранить данные. Выгрузите копию в настройках.');return false}}
const isGoogle=id=>typeof id==='string'&&(id==='google'||id.startsWith('google_'));
const categories=()=>[...db.cats,...googleCategories],catOf=id=>categories().find(c=>c.id===id)||db.cats[0], visible=t=>!db.hidden.includes(t.cat)&&(!t.done||db.settings.completed), allTasks=()=>[...db.tasks,...remote.filter(t=>!calendarLinks.masked(t))];
function makeDates(){const start=db.view===7&&db.settings.first==='mon'?monday(selected):selected;return arr(db.view).map(i=>addDays(start,i))}
function navigate(s,scroll=false,activeDrag=null){
 if(s<'1900-01-01'||s>'2199-12-31')return;
 selected=s;month=monthStart(s);agenda=false;render(activeDrag);if(scroll)center();return readGoogle();
}
function center(){let m=dates.includes(today())?minutes(new Date()):660;$('timeline').scrollTop=(m/60)*db.zoom-$('timeline').clientHeight*.34}
function dateChange(n){navigate(addDays(selected,n*db.view))}
$('prev').onclick=()=>dateChange(-1);$('next').onclick=()=>dateChange(1);$('today').onclick=()=>navigate(today(),true);
$('modes').onchange=()=>{db.view=+$('modes').value;save();navigate(selected)};
function shift(n){let d=dateObj(month);d.setMonth(d.getMonth()+n);if(d.getFullYear()<1900||d.getFullYear()>2199)return;month=key(d);drawMini()}
$('prior').onclick=()=>shift(-1);$('nextM').onclick=()=>shift(1);
function zoom(n){const time=$('timeline').scrollTop/db.zoom; db.zoom=clamp(db.zoom+n,40,120);save();render();$('timeline').scrollTop=time*db.zoom}
$('zoomIn').onclick=()=>zoom(10);$('zoomOut').onclick=()=>zoom(-10);
const narrow=()=>window.innerWidth<=1050, body=document.body;
function closePanel(){body.classList.remove('open','compact');$('pomBtn').classList.remove('active')}
function showSide(){body.classList.remove('closed');body.classList.add('open');$('side').scrollTop=0}
function openFocus(){if(mindUI.active)mindUI.leave();closePanel();focusView.open()}
$('closeSide').onclick=$('shade').onclick=closePanel;
$('pomBtn').onclick=$('tiny').onclick=openFocus;
for(const id of ['calBtn','listBtn','mindBtn'])$(id).addEventListener('click',e=>{
 if(!focusView.active)return;
 focusView.close();
 if(id==='calBtn'){e.stopImmediatePropagation();agenda=false;render();requestAnimationFrame(align)}
},true);
$('expand').onclick=()=>{closePanel();showSide()};
$('calBtn').onclick=()=>{if(mindUI.active){mindUI.leave();agenda=false;render();return}if(agenda){agenda=false;render();closePanel()}else if(body.classList.contains('compact'))closePanel();else if(narrow()){if(body.classList.contains('open'))closePanel();else showSide()}else body.classList.toggle('closed')};
$('listBtn').onclick=()=>{closePanel();if(mindUI.active)mindUI.leave();
 if(!agenda)$('side').scrollTop=0;
 agenda=true;body.classList.remove('closed');render();if(narrow())showSide()};
function drawMini(){
 $('monthName').textContent=label(month);let d=monday(month),end=dates.at(-1),busy=new Set(allTasks().filter(visible).map(t=>t.date));
 $('mini').innerHTML=weekdays.map(v=>'<span>'+v+'</span>').join('')+arr(42).map(i=>{let s=addDays(d,i);return '<button data-date="'+s+'" title="'+fmt(s)+'" class="'+[monthStart(s)!==month?'other':'',dates.includes(s)?'range':'',s===dates[0]?'first':'',s===end?'last':'',s===today()?'now':'',busy.has(s)?'busy':''].join(' ')+'">'+Number(s.slice(-2))+'</button>'}).join('')
}
$('mini').onclick=e=>{let d=e.target.dataset.date;if(d){navigate(d);if(narrow())closePanel()}};
function drawCats(){
 const counts=new Map();
 for(const t of allTasks())if(!t.done)counts.set(t.cat,(counts.get(t.cat)||0)+1);
 $('cats').innerHTML=categories().map(c=>{let off=db.hidden.includes(c.id);return calendarLinks.heading(c.id)+'<div class="row category '+(off?'off':'')+'" data-cat="'+c.id+'"><button title="'+esc(c.name)+'" aria-pressed="'+!off+'"><i class="swatch" style="--c:'+c.color+'"></i><span class="cut">'+esc(c.name)+'</span>'+calendarLinks.badge(c.id)+'</button><button class="more" title="'+(isGoogle(c.id)?'Настройки календаря Google':'Изменить категорию')+'">•••</button><small>'+((counts.get(c.id)||0)+(counts.get(calendarLinks.partner(c.id))||0))+'</small></div>'}).join('')
}
$('cats').onclick=e=>{if(e.target.closest('[data-subscribe]'))return subscriptions.open();if(e.target.closest('[data-new-calendar]'))return calendarSettings.create();let row=e.target.closest('[data-cat]');if(!row)return;let id=row.dataset.cat;if(e.target.closest('.more'))return isGoogle(id)?calendarSettings.open(id):openCat(catOf(id));const pair=[id,calendarLinks.partner(id)].filter(Boolean);db.hidden=db.hidden.includes(id)?db.hidden.filter(i=>!pair.includes(i)):[...new Set([...db.hidden,...pair])];save();render()};
$('showAll').onclick=()=>{db.hidden=[];save();render()};
$('newCat').onclick=()=>openCat(null);
function openCat(c){
 calendarLinks.setup(c);
 $('catName').value=c?.name||'';$('color').value=c?.color||'#168b7a';$('dropCat').hidden=!c||c.id==='c0';
 $('colors').innerHTML=['#168b7a','#4abf80','#318de2','#7171dd','#b469dd','#e16f9d','#ee5a56','#f19d38','#d3c73c','#778492'].map(x=>'<button type="button" title="'+x+'" style="--c:'+x+'"></button>').join('');
 $('colors').onclick=e=>{if(e.target.title)$('color').value=e.target.title};
 $('dropCat').onclick=()=>ask('Удалить категорию?','Её задачи переместятся во «Входящие». Календарь Google и его события сохранятся.',()=>{calendarLinks.detachLocal(c.id);taskUI.removeCategory(c.id);db.cats=db.cats.filter(x=>x!==c);db.hidden=db.hidden.filter(x=>x!==c.id);finish()});
 function finish(){save();$('cat').close();render()}
 $('catForm').onsubmit=e=>{e.preventDefault();let name=$('catName').value.trim();if(!name)return $('catName').focus();let row=c||{id:uid()};Object.assign(row,{name,color:$('color').value});if(!c)db.cats.push(row);calendarLinks.apply(row.id);finish()};$('cat').showModal()
}
function occurrences(t,datesInView=dates){
 const dates=datesInView;
 let found=[t];if(t.annual){for(let year=+dates[0].slice(0,4)-1;year<=+dates.at(-1).slice(0,4);year++){let date=year+t.date.slice(4);if(date>t.date&&key(dateObj(date))===date)found.push({...t,date,until:addDays(date,delta(t.date,t.until)),instance:true})}}
 return found.filter(x=>x.date<=dates.at(-1)&&x.until>=dates[0])
}
function check(t){return t.google?'':'<button class="check" title="'+(t.done?'Вернуть в работу':'Завершить задачу')+'">'+(t.done?icon('check'):'')+'</button>'}
function movable(t){return !t.readOnly||t.canEditMeeting}
function block(t,style='',height=24){
 const color=catOf(t.cat).color,time=t.all?'Весь день':hm(t.a)+' – '+hm(t.b),small=height<38;
 const repeat=t.details?.recurringEventId?'<span class="repeatMark" title="Повторяющаяся встреча" aria-label="Повторяющаяся встреча">'+icon('repeat')+'</span>':'';
 return '<div class="block '+(small?'short ':'')+(movable(t)?'':'fixed ')+(t.done?'done':'')+'" tabindex="0" role="button" data-id="'+esc(t.id)+'" data-start="'+esc(t.date)+'" title="'+esc(t.title+' · '+time+' · '+catOf(t.cat).name)+'" style="--lines:'+Math.max(1,Math.floor((height-21)/16))+';--c:'+color+';'+style+'">'+check(t)+mindUI.titleHtml(t,repeat)+(!small?'<small>'+time+'</small>':'')+(!t.all&&movable(t)&&t.date===t.until?'<div class="handle"></div>':'')+'</div>'
}
function layout(ts){
 ts.sort((a,b)=>a.a-b.a||b.b-a.b);let groups=[],end=-1;
 for(let t of ts){if(t.a>=end)groups.push([]);groups.at(-1).push(t);end=Math.max(end,t.visualEnd)}
 return groups.map(g=>{let lanes=[];for(let t of g){let i=lanes.findIndex(x=>x<=t.a);t.lane=i<0?lanes.length:i;lanes[t.lane]=t.visualEnd}
 return g.map(t=>{let w=100/lanes.length,h=Math.max(19,(t.b-t.a)*db.zoom/60-2);return block(t,'top:'+t.a/14.4+'%;left:calc('+t.lane*w+'% + 2px);width:calc('+w+'% - 4px);height:'+h+'px',h)}).join('')}).join('')
}
function render(activeDrag=null){
 if(drag&&drag!==activeDrag)abortDrag(false);
 dates=makeDates();$('modes').value=db.view;const day=dates[0],last=dates.at(-1);
 const firstYear=day.slice(0,4),lastYear=last.slice(0,4);
 $('period').textContent=agenda?'Все задачи':monthStart(day)===monthStart(last)?label(day):
  fmt(day)+(firstYear===lastYear?'':' '+firstYear)+' – '+fmt(last)+' '+lastYear;
 $('top').hidden=$('timeline').hidden=agenda;$('agenda').hidden=!agenda;$('calBtn').classList.toggle('active',!agenda&&!mindUI.active&&!focusView.active);$('listBtn').classList.toggle('active',agenda&&!mindUI.active&&!focusView.active);mindUI.refreshLinks();
 $('findEvents').hidden=$('modes').hidden=agenda;document.querySelector('.nav').hidden=agenda;
 $('zoomIn').hidden=$('zoomOut').hidden=agenda;$('help').hidden=agenda;$('zoomIn').disabled=db.zoom===120;$('zoomOut').disabled=db.zoom===40;
 drawCats();drawMini();renderTimer();
 taskUI.layout(agenda);
 if(agenda){taskUI.render();return}
 let ts=allTasks().filter(visible);events=new Map(ts.map(t=>[t.id,t]));

 ts=ts.flatMap(t=>occurrences(t));
 document.documentElement.style.setProperty('--hour',db.zoom+'px');document.documentElement.style.setProperty('--cols',db.view);
 const dc=d=>d===today()?'isToday':weekday(d)>=5?'endwk':'';
 $('summary').textContent='Выполнено '+ts.filter(t=>t.done&&!t.google).length+' из '+ts.filter(t=>!t.google).length;
 let zone=-new Date().getTimezoneOffset()/60;
 $('top').innerHTML='<div class="grid head"><div class="glabel">UTC'+(zone>=0?'+':'')+zone+'</div>'+dates.map(d=>'<button class="day '+dc(d)+'" data-day="'+d+'" title="'+fmt(d)+' · открыть день">'+weekdays[weekday(d)]+'<b>'+Number(d.slice(-2))+'</b></button>').join('')+'</div><div class="grid allrow"><div class="glabel">Весь день</div>'+dates.map(d=>'<div class="allslot '+dc(d)+'" data-date="'+d+'" title="Задача на весь день">'+ts.filter(t=>t.all&&t.date<=d&&d<=t.until).map(t=>block(t)).join('')+'</div>').join('')+'</div>';
 $('grid').innerHTML='<div class="hours">'+arr(23).map(i=>'<span style="top:'+(i+1)*100/24+'%">'+pad(i+1)+':00</span>').join('')+'</div>'+dates.map(d=>{
 let a=ts.filter(t=>!t.all&&t.date<=d&&d<=t.until).map(t=>({...t,a:t.date===d?t.start:0,b:t.until===d?t.end:1440})).filter(t=>t.b>t.a);
 a.forEach(t=>t.visualEnd=Math.max(t.b,t.a+20*60/db.zoom));
 return '<div class="slot '+dc(d)+'" data-date="'+d+'">'+layout(a)+'</div>'
 }).join('');align();timeMark();mindUI.highlightCalendar()
}
function align(){if(agenda)return;$('top').style.paddingRight=($('timeline').offsetWidth-$('timeline').clientWidth)+'px';timeMark()}
function timeMark(){document.querySelectorAll('.timeLine,.timeText').forEach(e=>e.remove());let col=$('grid').querySelector('.isToday');if(!col||agenda)return;let n=minutes(new Date()),pos=n/14.4+'%';$('grid').insertAdjacentHTML('beforeend','<div class="timeLine" style="top:'+pos+';left:'+col.offsetLeft+'px;width:'+col.offsetWidth+'px"></div><div class="timeText" style="top:'+pos+'">'+hm(n)+'</div>')}
window.addEventListener('resize',align);

function setCompletion(t,done){
 // Keep the original finish time when editing, including older tasks with no recorded time.
 if(done&&!t.done)t.completedAt=Date.now();
 if(!done)delete t.completedAt;
 t.done=!!done
}
function choose(e){
 const block=e.target.closest('[data-id]');if(!block)return false;const t=events.get(block.dataset.id);if(!t)return true;
 if(e.target.closest('.map-link')){mindUI.openTopic(t);return true}
 if(e.target.closest('.check')){setCompletion(t,!t.done);save();render()}else edit(t);
 return true
}
$('top').onclick=e=>{if(choose(e))return;let b=e.target.closest('.day');if(b){db.view=1;save();navigate(b.dataset.day);return}let c=e.target.closest('.allslot');if(c)edit(null,c.dataset.date,540,570,true)};
$('agenda').onclick=e=>taskUI.click(e);
$('add').onclick=()=>agenda?taskUI.add():edit();
let editing=null,editorConnection='';
function edit(t=null,date=selected,a,b,all=false){
 delete $('taskAccess').dataset.id;
 meeting.clear();editing=t;editorConnection=connectionId;mindUI.taskOrigin(t);let start=a??(date===today()?Math.min(1425,Math.ceil(minutes(new Date())/15)*15):540);
 let x=t||{date,until:date,start,end:b??Math.min(1440,start+db.settings.length),all,title:'',cat:db.cats.find(c=>!db.hidden.includes(c.id))?.id||'c0',notes:''};
 for(let field of ['name','until','start','end'])$(field).setCustomValidity('');
 $('editorName').textContent=t?(t.google?'Событие Google':'Задача'):'Новая задача';
 $('category').innerHTML=categories().filter(c=>t?.google?c.id===t.cat:c.canWrite!==false).map(c=>'<option value="'+c.id+'">'+esc(c.name+(isGoogle(c.id)?' · Google':''))+'</option>').join('');
 taskUI.editor(t,x);$('category').value=x.cat;$('date').value=x.date;$('until').value=x.until;$('start').value=hm(x.start);$('end').value=hm(x.end%1440);
 $('all').checked=x.all;$('annual').checked=!!x.annual;$('name').value=x.title;$('notes').value=x.google?'':x.notes||'';focusNotes.openEditor();taskCard.open(x);$('done').checked=!!x.done;
 $('del').hidden=!t||t.readOnly;for(let i of ['name','date','until','start','end','all','category','save'])$(i).disabled=!!x.readOnly&&!x.canEditMeeting;
 $('category').disabled=!!x.google;$('hours').hidden=x.all;meeting.init(t);fields();calendarLinks.field(t);$('edit').showModal();$(t?.readOnly&&!t.canEditMeeting?'privateNote':'name').focus()
}
function fields(){
 let g=isGoogle($('category').value);$('remoteInfo').hidden=!g;
 $('remoteInfo').textContent=seriesUI.split(editing)?['При правке Google создаст отдельную серию с выбранной даты. Это касается и напоминаний.',seriesUI.impact(editing)].filter(Boolean).join(' '):
  editing?.seriesMaster?'Время первой встречи задаёт расписание серии.':editing?.canEditMeeting?(editing.details.recurringEventId?'Изменится только эта встреча серии.':'Перед отправкой гостям вы увидите изменения.'):editing?.readOnly?(editing.canRemind?'Менять встречу может организатор. Напоминания и заметка доступны только вам.':'Только просмотр. Эта встреча защищена от изменений.'):editing&&!editing.google?'Создастся копия названия и времени в Google. Исходная задача останется на ПК.':'Изменения сохранятся в выбранном календаре Google.';
 for(let i of ['done','annual'])$(i).parentElement.hidden=g;$('noteEditor').hidden=g;$('tagBox').hidden=g;$('taskTags').disabled=g;$('focusNow').hidden=g&&!!editing?.readOnly;
 $('hours').hidden=$('all').checked;$('start').required=$('end').required=!$('all').checked;meeting.show(g);taskCard.groups();calendarLinks.field(editing,false);
}
$('category').onchange=()=>{meeting.category();fields()};$('all').onchange=fields;$('annual').onchange=fields;
$('date').onchange=()=>{let date=$('date').value;if(date)$('until').value=addDays(date,editing?delta(editing.date,editing.until):0)};
$('start').onchange=()=>{if(!$('start').value||$('date').value!==$('until').value)return;let start=parseTime($('start').value),length=editing&&editing.date===editing.until&&editing.end>editing.start?editing.end-editing.start:db.settings.length;$('end').value=hm(Math.min(1440,start+length)%1440)};
for(const i of ['name','date','until','start','end','all','category'])$(i).oninput=()=>{for(const j of ['name','until','start','end'])$(j).setCustomValidity('')};
function invalid(id,msg){$(id).setCustomValidity(msg);$(id).reportValidity()}
function busyEditor(flag){for(let id of ['del','save','focusNow','cancelMeeting','oneEvent','followingEvents','allEvents'])$(id).disabled=flag;$('edit').querySelector('[data-close]').disabled=flag}
$('edit').oncancel=e=>{if($('taskform').inert||$('save').disabled)e.preventDefault()};
$('taskform').onsubmit=async e=>{
 e.preventDefault();if($('save').disabled)return;
 if(editing?.google&&editing.readOnly&&!editing.canEditMeeting&&!editing.canRemind){if(meeting.saveNote(editing))$('edit').close();return}let title=$('name').value.trim(),date=$('date').value,until=$('until').value,all=$('all').checked,cat=$('category').value;
 let start=parseTime($('start').value),end=parseTime($('end').value);if(all){start=540;end=570}else if(!end&&date===until)end=1440;
 if(!title)return invalid('name','Введите название');if(until<date)return invalid('until','Дата окончания раньше начала');if(!all&&date===until&&start>=end)return invalid('end','Окончание должно быть позже начала');
 let x={id:editing?.id||uid(),title,date,until,start,end,all,cat,notes:isGoogle(cat)?'':focusNotes.editorValue(),annual:$('annual').checked};
 if(isGoogle(cat)){
   const extra=editing?.google?await meeting.revise(x):await meeting.collect(x);
   if(!extra)return;
   if(extra.localOnly){
     if(meeting.saveNote(editing))$('edit').close();
     return
   }
   const note=$('privateNote').value;
   busyEditor(true);$('taskform').inert=true;
   try{x=await writeGoogle({...x,...extra,connectionId:editorConnection,etag:editing?.etag},!editing?.google)}
   catch(err){ask('Не удалось подтвердить сохранение',err.message,()=>readGoogle());return}
   finally{$('taskform').inert=false;busyEditor(false)}
   const wroteNote=meeting.saveNote(x,note);
   if(wroteNote&&extra.invitation?.guests.length)toast('Встреча создана. Google получил запрос на отправку приглашений.');
   if(wroteNote&&extra.update?.inviteConfirmed)toast('Встреча изменена. Запрос на рассылку передан Google.');
   else if(wroteNote&&(extra.personalReminders||extra.update?.reminders))toast('Напоминания сохранены в Google Календаре.');
   if(wroteNote&&!extra.update?.inviteConfirmed&&(extra.seriesRequest||extra.invitation?.recurrence||extra.update?.recurrence)&&!extra.invitation?.guests?.length)toast('Серия сохранена в Google Календаре.');
   if(extra.invitation?.meet)meeting.check(x)
 }else {
   if(!meeting.local(x)||!taskUI.assignTags(x))return;
   taskCard.save(x);
   setCompletion(editing||x,$('done').checked);
   if(editing){
    if(editing.title!==x.title)mindUI.renameTopic(editing,x.title);
    Object.assign(editing,x)
   }else db.tasks.push(x)
 }
 const hiddenPair=calendarLinks.partner(cat);
 db.hidden=db.hidden.filter(i=>i!==cat&&i!==hiddenPair);$('edit').close();
 if(save()&&!x.google)calendarLinks.after(editing||x,calendarLinks.selected(x));
 if(!agenda&&!dates.includes(date)&&!editing?.annual&&!editing?.seriesMaster)navigate(date);else render();
 if(!agenda&&!all&&!editing?.annual&&!editing?.seriesMaster){let el=$('timeline'),y=start*db.zoom/60;if(y<el.scrollTop||y>el.scrollTop+el.clientHeight-45)el.scrollTop=Math.max(0,y-el.clientHeight*.3)}
 if(e.submitter===$('focusNow'))startFocus(x.id)
};
$('del').onclick=()=>{let t=editing;if(!t)return;ask(t.google?'Удалить из Google?':'Переместить в корзину?',t.title+(calendarLinks.record(t)?'\nСобытие в Google останется в календаре.':''),async()=>{
 if(t.google){busyEditor(true);try{await deleteGoogle(t);meeting.saveNote(t,'')}catch(e){ask('Не удалось удалить',e.message,()=>readGoogle());return}finally{busyEditor(false)}}else {
  const prior={tasks:db.tasks,trash:db.trash};
  taskUI.discard([t]);
  if(!save()){Object.assign(db,prior);ask('Не удалось переместить задачу','Задача осталась на месте. Сохраните резервную копию в настройках.',()=>{});return}
 }
 $('edit').close();render();if(!t.google)toast('Задача перемещена в корзину')
})};
function settings(){
 for(let [k,v] of Object.entries(defaults))$(k)[typeof v==='boolean'?'checked':'value']=db.settings[k];$('settings').showModal()
}
$('prefs').onclick=settings;$('tune').onclick=()=>{settings();$('work').select()};
$('config').onsubmit=e=>{e.preventDefault();for(let [k,v] of Object.entries(defaults))db.settings[k]=typeof v==='boolean'?$(k).checked:typeof v==='number'?+$(k).value:$(k).value;
 db.settings.weekStartChosen=true;
 $('settings').close();save();render();readGoogle();if(db.timer?.deadline)toast('Длительность изменится при паузе или после завершения этапа')};
$('export').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(backupData())],{type:'application/json'}));a.download='Ritm-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)};
function validate(x){
 const ok=v=>{if(!v)throw Error('Неверный формат копии.')},id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]+$/.test(v),validDate=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&key(dateObj(s))===s,range=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 ok(x.version===1&&Array.isArray(x.tasks)&&Array.isArray(x.cats)&&x.cats[0].id==='c0'&&Array.isArray(x.log)&&Array.isArray(x.hidden)&&[1,5,7].includes(x.view)&&range(x.zoom,40,120));
 const ids=new Set();for(let c of x.cats){ok(id(c.id)&&!isGoogle(c.id)&&!ids.has(c.id)&&typeof c.name==='string'&&/^#[a-f0-9]{6}$/i.test(c.color));ids.add(c.id)}
 taskUI.validate(x,ok,id,ids);let keys=new Set();for(let t of [...x.tasks,...x.trash]){ok(!t.google&&id(t.id)&&!keys.has(t.id)&&typeof t.title==='string'&&ids.has(t.cat)&&validDate(t.date)&&validDate(t.until)&&t.date<=t.until&&range(t.start,0,1439)&&range(t.end,0,1440));keys.add(t.id)}
 for(let [k,v] of Object.entries(defaults)){let u=x.settings[k];ok(typeof u===typeof v&&(typeof v!=='number'||range(u,+$(k).min,+$(k).max)))}
 ok(['mon','rolling'].includes(x.settings.first));
 // Older profiles saved the rolling default even when the user never opened settings.
 if(!x.settings.weekStartChosen)x.settings.first=defaults.first;
 for(let l of x.log)ok(Number.isFinite(l.at)&&Number.isFinite(l.minutes)&&typeof l.title==='string');
 if(x.timer){let t=x.timer;ok(['work','rest','long'].includes(t.phase)&&[t.total,t.left,t.deadline,t.count].every(Number.isFinite)&&typeof t.taskId==='string'&&typeof t.title==='string')}
 mindUI.checkBackup(x);return x
}
$('import').onclick=()=>$('restore').click();
$('restore').onchange=async e=>{let file=e.target.files[0];e.target.value='';if(!file)return;
 try{let x=validate(JSON.parse(await file.text()));ask('Восстановить копию?','Текущие локальные данные будут заменены. Задач в копии — '+x.tasks.length+'. События Google не изменятся.',()=>{mindUI.reset();taskUI.reset();calendarLinks.reset();db=x;$('settings').close();save();navigate(today(),true)})}
 catch{ask('Не удалось прочитать копию','Выберите файл JSON, сохранённый в настройках «Ритма».',()=>{})}};
document.addEventListener('keydown',e=>{if(mindUI.active||focusView.active||document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select,textarea'))return;
 if(drag){if(e.key==='Escape')abortDrag();return}
 if(e.key==='Escape'){closePanel();return}
 if(e.key==='Enter'&&e.target.dataset.id)return e.target.click();
 if(e.code==='KeyN')$('add').click();if(e.code==='KeyT')navigate(today(),true);
 if(e.key==='ArrowLeft'||e.key==='ArrowRight')dateChange(e.key==='ArrowLeft'?-1:1);
 if(['1','2'].includes(e.key)){db.view=e.key==='1'?1:7;save();navigate(selected)}
});
