const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
 const p=await browser.newPage({viewport:{width:1380,height:1010},offline:true});
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});p.setDefaultTimeout(4500);
 const click=s=>p.locator(s).click(),ev=fn=>p.evaluate(fn),fill=(id,v)=>p.fill('#'+id,v);
 const ready=()=>p.waitForFunction(()=>initDone&&catalogReady&&!reading&&!gBusy);
 const closed=id=>p.waitForSelector('#'+id,{state:'hidden'});
 await p.addInitScript(()=>{
  if(window!==top)return;
  const self='owner@example.test';
  const base={summary:'Основной',etag:'v1',name:'Основной',selected:true,timeZone:'Europe/Moscow',color:'#3874dd',canEditShared:true};
  window.cal=JSON.parse(sessionStorage.cal||'null')||[{...base,id:self,primary:true},{...base,id:'work@group.calendar.google.com',summary:'Бизнес',name:'Бизнес',description:'План работы команды',location:'Москва',color:'#168b7a',canDelete:true,defaultReminders:[{method:'popup',minutes:15}]},{...base,id:'cards@example.test',summary:'Trello',name:'Trello',canDelete:true}];
  window.calls=[];window.eventsMock=JSON.parse(sessionStorage.eventsMock||'[]');
  let reply;
  window.chrome.webview={
   addEventListener:(name,fn)=>reply=fn,
   postMessage:msg=>{
    if(!msg.cmd)return;
    window.calls.push(msg);
    if(msg.cmd==='gManageConnect')sessionStorage.manage='1';
    const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,connected:true,connectionId:'test1',canManage:!!sessionStorage.manage};
    const c=cal.find(x=>x.id===msg.calendarId);
    if(msg.cmd==='gCalendars')r.calendars=structuredClone(cal);
    if(msg.cmd==='gCalendarAccess'){
     r.rules=[{type:'user',value:self,role:'owner',self:true}];r.dataOwner=self;
     if(!c.primary)r.rules.push({type:'user',value:c.id,role:'owner'});
     if(window.otherOwner)r.rules.push({type:'user',value:'other@group.calendar.google.com',role:'owner'});
     if(!c.primary&&!window.onlySelf)r.rules.push({type:'group',value:'team@example.test',role:'reader'},{type:'user',value:'editor@example.test',role:'writer'},{type:'domain',value:'example.test',role:'freeBusyReader'});
     if(c.name==='Trello')r.rules.push({type:'default',role:'reader'});
     if(window.emptyACL)r.rules=[];
     if(window.failACL)r.error='Нет доступа'
    }
    if(msg.cmd==='gCalendarCreate'){
     if(!r.canManage||!msg.changes.summary)r.error='Не разрешено';
     else{r.createdId='added@group.calendar.google.com';cal.push({...base,...msg.changes,id:r.createdId,name:msg.changes.summary,canDelete:true})}
    }
    if(msg.cmd==='gCalendarUpdate'){
     if(!c||!r.canManage||msg.etag!==c.etag)r.error='Конфликт';
     else{Object.assign(c,msg.changes);c.name=c.summaryOverride||c.summary;c.etag+='!'}
    }
    if(msg.cmd==='gCalendarDelete'){
     if(c.primary||msg.confirmName!==c.name||!r.canManage)r.error='Нельзя удалить';
     else window.cal=cal.filter(x=>x!==c)
    }
    if(msg.cmd==='gRead')r.events=eventsMock.filter(x=>x.calendarId===c.id&&!x.outside).map(x=>({...x}));
    if(msg.cmd==='gGet'){
     r.event=eventsMock.find(x=>x.id===msg.event.id&&x.calendarId===c.id);
     if(!r.event)r.missing=true
    }
    if(msg.cmd==='gWrite'){
     const prev=eventsMock.find(x=>x.id===msg.event.id);
     if(!c||c.id!=='work@group.calendar.google.com'||!!prev===msg.create||prev&&prev.etag!==msg.event.etag)r.error='Конфликт';
     else {
      r.event={...msg.event,calendarId:c.id,etag:(msg.event.etag||'')+'v'};
      window.eventsMock=[...eventsMock.filter(x=>x!==prev),r.event]
     }
    }
    sessionStorage.eventsMock=JSON.stringify(eventsMock);sessionStorage.cal=JSON.stringify(cal);
    setTimeout(()=>reply({data:r}),5)
   }
  }
 });
 await p.goto(addr);await ready();
 await ev(()=>{
  db.cats.push({id:'c1',name:'Мой бизнес',color:'#259b88'});
  db.tasks.push({id:'old',cat:'c1',title:'Прежняя задача',notes:'Закрытый текст',date:today(),until:today(),start:700,end:730,all:false,done:false});
  save();render()
 });
 await click('#cloud');await p.locator('.gChoice input').nth(0).check();await p.locator('.gChoice input').nth(1).check();await p.locator('.gChoice input').nth(2).check();await click('#gApply');await closed('google');
 const more=async id=>{const sel='#cats [data-cat="'+id+'"]';await p.hover(sel);await click(sel+' .more');};
 const [primary,work,trello]=await ev(()=>googleCategories.map(x=>x.id));
 const duplicate=await ev(()=>{
  const prev=calendarList[1].name;
  calendarList[1].name=calendarList[0].name;
  const labels=calendarList.slice(0,2).map(calendarLabel);
  calendarList[1].name=prev;return labels
 });
 assert.deepEqual(duplicate,['Основной · Основной','Дополнительный · Основной']);
 await more(work);
 assert(!await p.isVisible('#google'));assert(await p.isDisabled('#gcSummary'));assert(await p.isVisible('#gcManage'));
 await click('#gcManage');await ready();await p.waitForSelector('#gcAccess [data-access=shared]');
 await click('#gcAccess summary');
 assert.match(await p.innerText('#gcAccess'),/team@example.test/);assert.match(await p.innerText('#gcAccess'),/Только занятость/);
 await p.selectOption('#gcLocal','c1');
 if(process.argv.includes('--preview'))await p.screenshot({path:'gc-sharing.png'});
 await fill('gcSummary','Команда');await click('#gcPalette button:nth-child(4)');await click('#gcReminders summary');await click('#gcAddReminder');
 await click('#gcSave');await closed('gcEditor');await ready();
 const change=await ev(()=>calls.find(x=>x.cmd==='gCalendarUpdate'));
 assert.equal(change.calendarId,'work@group.calendar.google.com');assert.equal(change.changes.summary,'Команда');assert.equal(change.changes.defaultReminders.length,2);
 assert.deepEqual(Object.keys(change.changes).sort(),['color','defaultReminders','summary']);
 assert.equal(await ev(()=>calendarLinks.calendarId('c1')),'work@group.calendar.google.com');assert.equal(await ev(()=>eventsMock.length),0);
 await ev(()=>window.onlySelf=true);await more(work);await p.waitForSelector('#gcAccess [data-access=private]');await click('#gcCancel');
 await ev(()=>window.otherOwner=true);await more(work);await p.waitForSelector('#gcAccess [data-access=shared]');await click('#gcAccess summary');
 assert.match(await p.innerText('#gcAccess'),/other@group/);assert.doesNotMatch(await p.innerText('#gcAccess'),/work@group/);await click('#gcCancel');
 await ev(()=>{window.onlySelf=false;window.otherOwner=false});await click('#cloud');await click('#gAccessAll');
 await p.waitForSelector('#gAuditRows [data-access=public]');assert.equal(await p.locator('#gAuditRows details').count(),3);
 assert.match(await p.innerText('#gAuditRows'),/team@example.test/);assert.doesNotMatch(await p.innerText('#gAuditRows'),/work@group/);
 await click('#gAudit .primary');await closed('gAudit');await click('#google [data-close]');
 await more(primary);await p.waitForSelector('#gcAccess [data-access=private]');assert(!await p.isVisible('#gcDelete'));await click('#gcCancel');
 await more(trello);await p.waitForSelector('#gcAccess [data-access=public][open]');assert.match(await p.innerText('#gcAccess'),/подробности обычных событий/);await click('#gcDelete');
 await fill('gcCheck','Неверное имя');assert(await p.isDisabled('#gcProceed'));await click('#gcBack');await click('#gcCancel');
 await ev(()=>window.emptyACL=true);await more(primary);await p.waitForFunction(()=>$('gcAccess').innerText.includes('не проверен'));await click('#gcCancel');await ev(()=>window.emptyACL=false);
 await ev(()=>window.failACL=true);await more(work);await p.waitForSelector('#gcAccess [data-access=""] p',{state:'attached'});await p.waitForFunction(()=>$('gcAccess').innerText.includes('не проверен'));
 await click('#gcCancel');await ev(()=>window.failACL=false);
 await click('#add');await fill('name','Подготовить договор');await p.selectOption('#category','c1');assert(await p.isChecked('#syncOne'));
 await p.waitForSelector('#taskAccess [data-access=shared]');await click('#taskAccess summary');assert.match(await p.innerText('#taskAccess'),/editor@example.test/);
 await p.selectOption('#category',primary);await p.waitForSelector('#taskAccess [data-access=private]');await click('#modeTask');assert.equal(await p.inputValue('#category'),'c1');await p.waitForSelector('#taskAccess [data-access=shared]');
 await fill('notes','Личная заметка');await fill('commentText','Только для меня');await fill('taskTags','метка');await click('#save');
 await p.waitForFunction(()=>eventsMock.length===1&&calendarLinks.record(db.tasks[1])?.etag);
 assert.equal(await ev(()=>allTasks().length),2);
 assert.doesNotMatch(await ev(()=>JSON.stringify(calls.filter(x=>x.cmd==='gWrite'))),/заметка|метка|Только для меня/);
 await ev(()=>{eventsMock[0].title='Изменено в Google';eventsMock[0].etag='v2';return readGoogle()});
 assert.equal(await ev(()=>db.tasks[1].title),'Изменено в Google');
 assert.equal(await ev(()=>db.tasks[1].notes),'Личная заметка');
 await ev(()=>edit(db.tasks[1]));await fill('name','Изменено в Ритме');await click('#save');
 await p.waitForFunction(()=>eventsMock[0].title==='Изменено в Ритме');await ready();
 await p.reload();await ready();assert.equal(await ev(()=>allTasks().length),2);
 await more('c1');await p.waitForSelector('#pairAccess [data-access=shared]');
 if(process.argv.includes('--preview'))await p.screenshot({path:'gc-link.png'});
 assert(await p.isChecked('#pairAuto'));await click('#pairTransfer');assert.equal(await p.locator('#transferRows input:enabled').count(),1);
 await click('#transferAll');await click('#transferGo');await p.waitForFunction(()=>$('transferReport').textContent.includes('Отправлено · 1'));
 assert.equal(await ev(()=>eventsMock.length),2);await click('#transferCancel');await click('#catForm .primary');
 await ev(()=>{eventsMock[0].outside=true;eventsMock[0].title='Переезд';eventsMock[0].etag='v4';return readGoogle()});
 assert.equal(await ev(()=>db.tasks[1].title),'Переезд');
 await click('#listBtn');await p.hover('[data-view="cat:'+work+'"]');await click('[data-manage="cat"][data-key="'+work+'"]');await p.waitForSelector('#gcEditor');
 assert.equal(await p.inputValue('#gcLocal'),'c1');await click('#gcCancel');await click('#calBtn');
 await more(trello);await click('#gcDelete');await fill('gcCheck','Trello');await click('#gcProceed');await closed('gcEditor');
 assert.equal(await ev(()=>cal.length),2);assert.equal(await ev(()=>db.tasks.length),2);
 await more(work);await click('#gcHide');await click('#gcProceed');await closed('gcEditor');
 assert.equal(await ev(()=>cal.length),2);assert.equal(await ev(()=>googleCategories.length),1);
 assert.equal(await ev(()=>calls.filter(x=>x.cmd==='gCalendarDelete').length),1);
 assert.doesNotMatch(await ev(()=>JSON.stringify(backupData())),/example.test|ritmTaskId|calendarId/);
 await click('#cats [data-new-calendar]');await fill('gcNewName','Команда');await click('#gcCreate');
 assert.match(await p.innerText('#gcNewMsg'),/уже есть/);await click('#gcNew .actions [data-close]');
 assert(!await ev(()=>calls.some(c=>c.cmd==='gCalendarCreate')));
 await click('#cloud');await click('#gcAdd');await fill('gcNewName','Консультации');await fill('gcNewInfo','План встреч');
 await fill('gcNewZone','Europe/Moscow');
 if(process.argv.includes('--preview'))await p.screenshot({path:'gc-create.png'});
 await click('#gcCreate');await closed('gcNew');await ready();await p.waitForSelector('#gcEditor');
 assert.equal(await p.inputValue('#gcSummary'),'Консультации');assert.equal(await p.inputValue('#gcDescription'),'План встреч');
 assert.equal(await ev(()=>googleCategories.filter(c=>c.name==='Консультации').length),1);
 assert.equal(await ev(()=>calls.filter(c=>c.cmd==='gCalendarCreate').length),1);
 await click('#gcCancel');await click('#google [data-close]');await click('#listBtn');await click('[data-manage="newCalendar"]');await p.waitForSelector('#gcNew');
 assert.deepEqual(errors,[]);console.log('Calendar settings, read-only sharing, pairing, preview, scoped sync, moving events, disconnect and delete OK')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
