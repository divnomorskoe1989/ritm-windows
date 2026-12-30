const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const p=await browser.newPage({viewport:{width:1250,height:940},offline:true});
  p.setDefaultTimeout(5000);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const ev=fn=>p.evaluate(fn),click=s=>p.locator(s).click();
  const ready=()=>p.waitForFunction(()=>initDone&&catalogReady&&!reading&&!gBusy);
  const closed=id=>p.waitForSelector('#'+id,{state:'hidden'});
  const preview=async name=>{if(process.argv.includes('--preview'))await p.screenshot({path:name+'.png'})};
  await p.addInitScript(()=>{
   if(window!==top)return;
   const self='owner@example.test';
   const base={summary:'Основной',etag:'v1',name:'Основной',selected:true,timeZone:'Europe/Moscow',color:'#3874dd',canEditShared:true,accessRole:'owner',canWrite:true,canSync:true};
   const sub=(id,name,color,accessRole='reader')=>({...base,id,name,summary:name,color,accessRole,other:true,canEditShared:false,canUnsubscribe:true});
   window.cal=[{...base,id:self,primary:true},sub('club','Клуб путешествий','#bb64c0'),sub('lab','Лаборатория','#258989'),{...sub('archive','Конференция','#778492'),hidden:true,selected:false}];
   window.calls=[];
   let reply;
   window.chrome.webview={
    addEventListener:(name,fn)=>reply=fn,
    postMessage:msg=>{
     if(!msg.cmd)return;
     calls.push(msg);
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,connected:true,connectionId:'test1',canManage:true,canShare:true};
     if(msg.cmd==='gOtherConnect'){if(window.deny)r.error='Вход отменён';else sessionStorage.read='yes'}
     if(msg.cmd==='gOtherWriteConnect')sessionStorage.write='yes';
     r.canReadOthers=!!sessionStorage.read;r.canWriteOthers=!!sessionStorage.write;
     const c=cal.find(x=>x.id===msg.calendarId);
     if(msg.cmd==='gCalendars')r.calendars=cal.map(c=>c.other?{...c,canSync:r.canReadOthers&&c.accessRole!=='freeBusyReader',canWrite:r.canWriteOthers&&c.accessRole==='writer'}:{...c});
     if(msg.cmd==='gCalendarAccess')r.error='Правила недоступны';
     if(msg.cmd==='gCalendarUpdate'){
      if(!c.other||c.etag!==msg.etag||Object.keys(msg.changes).some(k=>!['hidden','selected','summaryOverride','color','defaultReminders'].includes(k)))r.error='Нет прав';
      else{Object.assign(c,msg.changes);c.name=c.summaryOverride||c.summary;c.etag+='!'}
     }
     if(msg.cmd==='gCalendarUnsubscribe'){
      if(window.stale||!c.other||!msg.confirmed||c.name!==msg.confirmName||msg.etag!==c.etag)r.error='Подписка изменилась';
      else window.cal=cal.filter(x=>x!==c)
     }
     if(msg.cmd==='gRead')r.events=[{id:'one',etag:'v1',title:'Программа · '+c.name,allDay:true,start:today(),end:addDays(today(),1),readOnly:false}];
     setTimeout(()=>reply({data:r}),5)
    }
   }
  });
  await p.goto(addr);await ready();await click('#cloud');await click('#gOther');
  const sub=name=>p.locator('.gChoiceRow').filter({hasText:name});
  const settings=async name=>{await sub(name).locator('button').click();await p.waitForSelector('#gcEditor')};
  assert.equal(await p.locator('.gChoiceRow:visible').count(),3);assert(await sub('Лаборатория').locator('input').isDisabled());
  await ev(()=>window.deny=true);await click('#gOtherRead');await ready();assert.match(await p.innerText('#gMessage'),/отменён/);
  assert(!await ev(()=>calls.some(c=>c.cmd==='gRead')));
  await ev(()=>window.deny=false);await click('#gOtherRead');await ready();
  assert.deepEqual(await ev(()=>googleCategories.map(c=>c.calendarId)),['club','lab']);assert(await sub('Лаборатория').locator('input').isChecked());
  await preview('other-list');
  await settings('Лаборатория');assert(await p.isDisabled('#gcSummary'));assert(await p.isDisabled('#gcLocal'));assert(await p.isHidden('#gcDelete'));
  assert(await p.isVisible('#gcUnsubscribe'));assert(await p.isEnabled('#gcAlias'));await preview('other-panel');
  await p.fill('#gcAlias','Мой клуб');await click('#gcHidden');assert(!await p.isChecked('#gcSelected'));
  await click('#gcSave');await closed('gcEditor');await ready();
  assert.deepEqual(await ev(()=>calls.find(c=>c.cmd==='gCalendarUpdate').changes),{summaryOverride:'Мой клуб',selected:false,hidden:true});
  await click('#gApply');await closed('google');await ready();
  await p.reload();await ready();assert.equal(await ev(()=>remote.length),2);assert(await ev(()=>remote.every(t=>t.readOnly)));
  await click('#top .block >> nth=0');assert(await p.isDisabled('#name'));assert(await p.isHidden('#del'));await p.fill('#privateNote','Заметка на ПК');await click('#save');await closed('edit');
  assert(!await ev(()=>calls.some(c=>['gWrite','gDelete'].includes(c.cmd))));
  await click('#add');assert.equal(await p.locator('#category option[value^="google"]').count(),0);
  await click('#modeMeeting');assert(!await ev(()=>isGoogle($('category').value)));await p.keyboard.press('Escape');
  await click('#cloud');await click('#gOther');await settings('Лаборатория');
  await click('#gcUnsubscribe');assert.match(await p.innerText('#gcWarning'),/остальных/);await click('#gcBack');assert(!await ev(()=>calls.some(c=>c.cmd==='gCalendarUnsubscribe')));
  await ev(()=>window.stale=true);await click('#gcUnsubscribe');await click('#gcProceed');await p.waitForSelector('#gcReload');assert.equal(await ev(()=>remote.length),2);
  await ev(()=>window.stale=false);await click('#gcReload');await click('#gcProceed');await click('#gcUnsubscribe');await click('#gcProceed');await closed('gcEditor');await ready();
  assert.equal(await ev(()=>remote.length),1);assert(!await ev(()=>calls.some(c=>c.cmd==='gCalendarDelete')));assert(!await ev(()=>storedCalendars().some(c=>c.id==='lab')));
  await ev(()=>cal.find(c=>c.id==='club').accessRole='writer');await click('#gRefresh');await ready();assert.equal(await ev(()=>writableGoogle().length),0);
  await click('#gOtherWrite');await ready();assert.equal(await ev(()=>writableGoogle().length),1);
  await ev(()=>cal.find(c=>c.id==='club').accessRole='reader');await click('#gRefresh');await ready();assert(await ev(()=>remote.every(t=>t.readOnly)));
  await p.setViewportSize({width:350,height:680});await settings('Клуб');assert(await ev(()=>['gcEditor','gcBody','google'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)));
  await click('#gcHide');await click('#gcProceed');await closed('gcEditor');await ready();assert.equal(await ev(()=>remote.length),0);assert(await ev(()=>cal.some(c=>c.id==='club')));
  assert.deepEqual(errors,[]);console.log('Other calendars: grants, visible import, hidden opt-out, personal settings, local notes, blocked writes, unsubscribe conflict, cancel, reload, downgrade and local hide OK')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
