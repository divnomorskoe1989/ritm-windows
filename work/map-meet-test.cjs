const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const addr=require('node:url').pathToFileURL(join(__dirname,'app.html')).href;

(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1370,height:880},offline:true});
  const errors=[];
  await context.route(/^https?:/,route=>{errors.push('Unexpected network request');return route.abort()});
  const page=await context.newPage();
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   if(window!==top)return;
   const calendar={id:'owner@example.test',name:'Рабочий календарь',primary:true,color:'#318de2'};
   let reply;
   // Keep the mock server and request history across reloads, outside the app's localStorage.
   window.calls=JSON.parse(sessionStorage.getItem('mockCalls')||'[]');
   window.chrome.webview={
    addEventListener:(name,fn)=>reply=fn,
    postMessage:msg=>{
     window.calls.push(msg);
     sessionStorage.setItem('mockCalls',JSON.stringify(window.calls));
     if(msg.cmd==='gConnect')sessionStorage.setItem('mockAccount','account-one');
     const connectionId=sessionStorage.getItem('mockAccount')||'';
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,
       connected:!!connectionId,connectionId};
     if(msg.cmd==='gCalendars')r.calendars=[calendar];
     if(['gRead','gWrite','gGet'].includes(msg.cmd)){
      const events=JSON.parse(sessionStorage.getItem('mockEvents')||'[]');
      if(!connectionId||connectionId!==msg.connectionId||calendar.id!==msg.calendarId)r.error='Invalid destination';
      else if(msg.cmd==='gRead')r.events=events;
      else if(msg.cmd==='gGet')r.event=events.find(e=>e.id===msg.event.id);
      else if(!msg.create){
       const patch=msg.event,ev=events.find(e=>e.id===patch.id);
       if(!ev||patch.etag!==ev.etag||!patch.meetingUpdate||!patch.titleChanged||patch.timeChanged)r.error='Invalid title change';
       else{
        ev.title=patch.title;ev.etag+='+';r.event=ev;
        sessionStorage.setItem('mockEvents',JSON.stringify(events))
       }
      }else{
       const ev=msg.event;
       const host={email:calendar.id,self:true,organizer:true};
       r.event={id:ev.id,title:ev.title,start:ev.start,end:ev.end,allDay:ev.allDay,
        canEditMeeting:true,details:{organizer:host,attendees:[host,...ev.guests.map(email=>({email}))]},
        readOnly:true,etag:'v1',invitationText:ev.invitationText,guests:ev.guests,
        meetingUrl:ev.meet?'https://meet.google.com/abc-defg-hij':ev.meetingUrl,
        meetStatus:ev.meet?'success':''};
       sessionStorage.setItem('mockEvents',JSON.stringify([...events,r.event]));
      }
     }
     setTimeout(()=>reply({data:r}),5)
    }
   }
  });
  const click=s=>page.locator(s).click();
  const ready=()=>page.waitForFunction(()=>initDone&&!gBusy&&!reading);
  const writes=()=>page.evaluate(()=>window.calls.filter(x=>x.cmd==='gWrite'));
  const hidden=s=>page.locator(s).waitFor({state:'hidden'});
  const f=page.frameLocator('#mindFrame');
  const topic=(frame,label)=>frame.locator('.content').filter({hasText:label}).first();
  const field=k=>'#plan [data-field="'+k+'"]';
  const fill=(k,v)=>page.fill(field(k),v);
  const localTitle='Подготовить отчёт',localNotes='Собрать материалы';
  const remoteTitle='Презентация проекта',privateText='Сверить план с командой заранее';
  const guests=['anna@example.test','pavel@example.test'];
  const publicText='Покажем прототип и согласуем сроки.';
  const openMap=async p=>{
   await p.click('#mindBtn');
   const frame=p.frameLocator('#mindFrame');
   await topic(frame,'Работа').locator('.text').waitFor();
   await p.waitForTimeout(120);
   return frame;
  };
  await page.goto(addr);
  await ready();
  await click('#cloud');await click('#connect');await ready();
  await page.locator('.gChoice input').check();
  await click('#gApply');await ready();await hidden('#google');
  await openMap(page);
  for(const name of ['Работа','Встречи']){
   await topic(f,name).locator('.text').click({modifiers:['Control']});
   await page.waitForTimeout(100);
  }
  assert.equal(await page.textContent('#mapPlan b'),'2');
  await click('#mapPlan');
  assert.equal(await page.inputValue(field('title')),'Работа');
  await fill('title',localTitle);
  await fill('start','10:00');await fill('end','11:00');
  await fill('notes',localNotes);
  await click('#plan [data-row="1"]');
  assert.equal(await page.inputValue(field('title')),'Встречи');
  await click('#plan [data-kind="meeting"]');
  assert.equal(await page.inputValue(field('cat')),'google');
  await fill('title',remoteTitle);
  await fill('start','14:00');await fill('end','14:45');
  await fill('guestEmails',guests.join(', '));
  await page.selectOption(field('videoKind'),'meet');
  await fill('invitationText',publicText);
  await fill('notes',privateText);
  await page.evaluate(async()=>{
   await document.fonts.ready;
   const expanded=document.querySelector('#planRows .current');
   if(expanded)expanded.scrollIntoView({block:'start'});
  });
  await page.locator('#plan').screenshot({path:join(__dirname,'map-meet-plan.png'),animations:'disabled'});
  await click('#createPlanned');
  await page.locator('#inviteDialog').waitFor();
  const preview=await page.innerText('#inviteDialog');
  for(const email of guests)assert.ok(preview.includes(email));
  assert.ok(!preview.includes(privateText));
  assert.ok(!preview.includes(localNotes));
  await click('#inviteDialog button[value=cancel]');
  await hidden('#inviteDialog');
  assert.equal((await writes()).length,0);
  assert.deepEqual(await page.evaluate(()=>[db.tasks.length,remote.length]),[0,0]);
  assert.equal(await f.locator('.task-link').count(),0);
  await click('#createPlanned');await click('#inviteSend');
  await hidden('#plan');await ready();
  const saved=await writes();
  assert.equal(saved.length,1);
  const [send]=saved;
  assert.equal(send.create,true);
  assert.equal(send.calendarId,'owner@example.test');
  assert.equal(send.event.title,remoteTitle);
  assert.equal(send.event.meet,true);
  assert.equal(send.event.inviteConfirmed,true);
  assert.equal(send.event.invitationText,publicText);
  assert.deepEqual(send.event.guests,guests);
  const requests=await page.evaluate(()=>JSON.stringify(window.calls));
  for(const secret of [privateText,localTitle,localNotes])assert.ok(!requests.includes(secret));
  const result=await page.evaluate(()=>({tasks:db.tasks,remote}));
  assert.equal(result.tasks.length,1);
  assert.equal(result.tasks[0].title,localTitle);
  assert.equal(result.tasks[0].notes,localNotes);
  assert.equal(result.tasks[0].start,600);
  assert.ok(result.tasks[0].mapRef);
  assert.equal(result.remote.length,1);
  assert.equal(result.remote[0].title,remoteTitle);
  assert.equal(result.remote[0].start,840);
  console.log('Mixed map selection: cancellation, local task, Google invitation, private notes OK');

  await page.reload();await ready();await openMap(page);
  for(const name of ['Работа','Встречи'])await topic(f,name).locator('.task-link').waitFor();
  assert.equal(await f.locator('.task-link').count(),2);
  await topic(f,'Встречи').locator('.task-link').click();
  await page.locator('#edit[open]').waitFor();
  assert.equal(await page.inputValue('#name'),remoteTitle);
  assert.equal(await page.inputValue('#privateNote'),privateText);
  assert.equal(await page.inputValue('#existingUrl'),'https://meet.google.com/abc-defg-hij');
  await click('#backToMind');await hidden('#edit');
  await topic(f,'Встречи').locator('.task-link').waitFor();
  assert.equal((await writes()).length,1);
  console.log('Persisted map links, meeting editor and return to topic OK');

  const rename=async(before,after)=>{
   await topic(f,before).locator('.text').dblclick();
   await page.keyboard.insertText(after);await page.keyboard.press('Enter')
  };
  await rename('Встречи','Новая презентация');
  await page.locator('#updateDialog[open]').waitFor();
  assert.ok((await page.innerText('#updateGroups')).includes(guests[0]));
  assert.equal((await writes()).length,1);
  await page.keyboard.press('Escape');await hidden('#updateDialog');
  assert.equal((await writes()).length,1);
  await rename('Новая презентация','Итоги года');
  await click('#confirmUpdate');await hidden('#updateDialog');
  await page.waitForFunction(()=>remote.some(t=>t.title==='Итоги года'));
  const update=(await writes()).at(-1).event;
  assert.equal(update.inviteConfirmed,true);
  assert.deepEqual(update.guests,guests);
  assert.equal(update.title,'Итоги года');
  assert.equal(update.timeChanged,false);
  // The host can appear in the attendees array even when no guests are invited.
  await page.evaluate(async()=>{
   const events=JSON.parse(sessionStorage.getItem('mockEvents'));
   const ev=events[0];ev.details.attendees=[ev.details.organizer];
   ev.etag+='+';ev.title='Личные планы';
   sessionStorage.setItem('mockEvents',JSON.stringify(events));await readGoogle()
  });
  await topic(f,'Личные планы').locator('.task-link').waitFor();
  await rename('Личные планы','Планы на месяц');
  await page.waitForFunction(()=>remote.some(t=>t.title==='Планы на месяц'));
  const solo=(await writes()).at(-1).event;
  assert.equal(solo.inviteConfirmed,false);
  assert.deepEqual(solo.guests,[]);
  assert.equal(await page.locator('dialog[open]').count(),0);
  await topic(f,'Планы на месяц').locator('.task-link').click();
  await click('#goToTask');await ready();
  const block=page.locator('.block').filter({hasText:'Планы на месяц'});
  await block.locator('.map-link').click();
  await f.locator('.picked .content').filter({hasText:'Планы на месяц'}).waitFor();
  assert.equal(await page.textContent('#mapPlan span'),'Открыть встречу');
  assert.equal((await writes()).length,3);
  console.log('Google map rename, guest confirmation and cancellation, organizer alone, calendar backlink OK');

  // A separate offline browser profile with no WebView bridge or Google connection.
  const local=await browser.newPage({viewport:{width:1370,height:880},offline:true});
  local.setDefaultTimeout(4500);
  local.on('pageerror',e=>errors.push(e.message));
  await local.route(/^https?:/,route=>{errors.push('Unexpected request in local mode');return route.abort()});
  await local.goto(addr);
  await local.waitForFunction(()=>initDone&&!connected);
  const lf=await openMap(local);
  await topic(lf,'Встречи').locator('.text').click();
  await local.click('#mapPlan');
  await local.click('#plan [data-kind="meeting"]');
  assert.notEqual(await local.inputValue(field('cat')),'google');
  await local.fill(field('title'),'Встреча в офисе');
  await local.fill(field('notes'),'Подготовить переговорную');
  await local.click('#createPlanned');
  await local.locator('#plan').waitFor({state:'hidden'});
  await topic(lf,'Встречи').locator('.task-link').waitFor();
  const only=await local.evaluate(()=>db.tasks);
  assert.equal(only.length,1);
  assert.equal(only[0].meeting,true);
  assert.equal(only[0].title,'Встреча в офисе');
  assert.equal(only[0].notes,'Подготовить переговорную');
  assert.ok(only[0].mapRef);
  assert.deepEqual(errors,[]);
  console.log('Local meeting from a map without Google OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
