// Standalone, offline browser test. No installed profile, credentials or calendar access.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const app=require('node:url').pathToFileURL(join(__dirname,'app.html')).href;

(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1360,height:1040},offline:true});
  const errors=[];
  await context.route(/^https?:/,route=>{errors.push('Unexpected network request');return route.abort()});
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.addInitScript(()=>{
   if(window!==top)return;
   const calendar={id:'owner@example.test',primary:true,name:'Рабочий календарь',color:'#397be4',
    accessRole:'owner',canWrite:true,canSync:true,defaultReminders:[{method:'popup',minutes:10}]};
   const connectionId='test-account';
   localStorage.setItem('ritm.google.selection',JSON.stringify({connectionId,selected:[{id:calendar.id,cat:'google'}]}));
   const host={email:calendar.id,displayName:'Ирина Волкова',self:true,organizer:true,responseStatus:'accepted'};
   const anna={email:'anna@example.test',displayName:'Анна Смирнова',responseStatus:'accepted'};
   const pavel={email:'pavel@example.test',displayName:'Павел Орлов',optional:true,responseStatus:'tentative'};
   function event(id,guests,own=true){
    const time=h=>{const d=new Date();d.setHours(h,0,0,0);return d.toISOString()};
    return {id,etag:'v1',title:'Планирование проекта',allDay:false,start:time(10),end:time(11),
     readOnly:true,canEditMeeting:own,canRemind:true,
     meetingUrl:'https://meet.google.com/abc-defg-hij',meetStatus:'success',
     invitationText:'Обсудим макеты и согласуем сроки запуска.',
     details:{organizer:own?host:{...anna,organizer:true},attendees:guests,
      eventType:'default',status:'confirmed',reminders:{useDefault:true}}};
   }
   const events=[event('group1',[host,anna,pavel]),event('solo1',[anna]),
    event('other1',[{...anna,organizer:true},{...host,organizer:false}],false)];
   let reply;
   window.calls=[];
   window.chrome.webview={
    addEventListener:(name,fn)=>reply=fn,
    postMessage:msg=>{
     window.calls.push(structuredClone(msg));
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,
      connected:true,connectionId,canContacts:true};
     if(msg.cmd==='gCalendars')r.calendars=[calendar];
     if(msg.cmd==='gPeopleSearch')r.people=[{name:'Олег Петров',email:'oleg@example.test'}];
     if(msg.cmd==='gRead')r.events=events;
     if(msg.cmd==='gGet')r.event=events.find(e=>e.id===msg.event.id);
     if(msg.cmd==='gReminders'){
      const ev=events.find(e=>e.id===msg.event.id);
      if(!ev||msg.event.etag!==ev.etag)r.error='Stale reminder';
      else{ev.details.reminders=msg.event.reminders;ev.etag+='+';r.event=ev}
     }
     if(msg.cmd==='gWrite'){
      const patch=msg.event,ev=events.find(e=>e.id===patch.id);
      if(!ev?.canEditMeeting||msg.create||msg.calendarId!==calendar.id||msg.connectionId!==connectionId||
        patch.etag!==ev.etag||!patch.meetingUpdate)r.error='Invalid update';
      else{
       if(patch.timeChanged)Object.assign(ev,{start:patch.start,end:patch.end,allDay:patch.allDay});
       if(patch.titleChanged)ev.title=patch.title;
       if(patch.reminders)ev.details.reminders=patch.reminders;
       if(patch.guests){
        const old=ev.details.attendees;
        ev.details.attendees=[...old.filter(g=>g.organizer),...patch.guests.map(email=>
         old.find(g=>g.email===email)||{email,responseStatus:'needsAction'})];
       }
       ev.etag+='+';
       r.event=ev;
      }
     }
     setTimeout(()=>reply({data:structuredClone(r)}),8);
    }
   };
  });
  const click=s=>page.locator(s).click();
  const hidden=s=>page.locator(s).waitFor({state:'hidden'});
  const mutations=()=>page.evaluate(()=>calls.filter(m=>['gWrite','gDelete','gReminders'].includes(m.cmd)));
  const open=async id=>{
   await page.evaluate(id=>edit(remote.find(t=>t.gid===id)),id);
   await page.locator('#edit').waitFor();
  };
  const capture=async (selector,name)=>{
   if(!process.argv.includes('--preview'))return;
   await page.locator(selector).evaluate(async el=>{
    await document.fonts.ready;
    (el.querySelector('.editorBody')||el).scrollTop=0;
   });
   await page.locator(selector).screenshot({path:join(__dirname,name+'.png'),animations:'disabled'});
  };
  const remove=page.locator('#eventPeople [data-remove-guest]');
  const removeFirst=async()=>{
   if(!await remove.first().isVisible())await click('#eventPeople details:not([open]) summary');
   await remove.first().click();
  };
  const saveForReview=async()=>{
   await click('#save');
   await page.locator('#updateDialog').waitFor();
   return page.innerText('#updateDialog');
  };
  const send=async()=>{await click('#confirmUpdate');await hidden('#updateDialog');await hidden('#edit')};
  const note='Сверить бюджет до звонка';
  await page.goto(app);
  await page.waitForFunction(()=>initDone&&catalogReady&&!gBusy&&!reading&&remote.length===3);
  await open('other1');
  assert.ok(await page.isHidden('#guestEmails'));
  assert.equal(await remove.count(),0);
  assert.ok(await page.isDisabled('#start'));
  await click('#edit [data-close]');

  await open('group1');
  assert.equal(await remove.count(),2,'The organizer must stay protected');
  assert.equal(await page.inputValue('#guestEmails'),'');
  await page.fill('#privateNote',note);
  await click('#save');await hidden('#edit');
  assert.deepEqual(await mutations(),[]);
  await open('group1');
  assert.equal(await page.inputValue('#privateNote'),note);
  await page.fill('#name','Обсуждение запуска проекта');
  await page.fill('#start','14:00');
  await page.fill('#end','14:45');
  await removeFirst();
  await page.fill('#guestEmails','Олег');
  await page.locator('#addressHints [role=option]').first().click();
  assert.match(await page.inputValue('#guestEmails'),/oleg@example\.test/);
  await page.locator('#guestEmails').blur();
  await capture('#edit','meeting-update');
  const review=await saveForReview();
  for(const s of ['anna@example.test','oleg@example.test','14:00','14:45'])assert.ok(review.includes(s),s);
  assert.ok(!review.includes(note));
  await capture('#updateDialog','meeting-confirm');
  await page.keyboard.press('Escape');
  await hidden('#updateDialog');
  assert.ok(await page.isVisible('#edit'));
  assert.deepEqual(await mutations(),[]);
  assert.equal(await page.inputValue('#start'),'14:00');
  assert.match(await page.inputValue('#guestEmails'),/oleg@example\.test/);
  assert.equal(await saveForReview(),review);
  await send();
  const writes=await mutations();
  assert.equal(writes.length,1);
  const {cmd,create,calendarId,event}=writes[0];
  assert.equal(cmd,'gWrite');assert.equal(create,false);assert.equal(calendarId,'owner@example.test');
  assert.equal(event.id,'group1');assert.equal(event.etag,'v1');
  for(const key of ['inviteConfirmed','meetingUpdate','titleChanged','timeChanged'])assert.equal(event[key],true,key);
  assert.equal(event.title,'Обсуждение запуска проекта');
  assert.deepEqual(event.guests.slice().sort(),['oleg@example.test','pavel@example.test']);
  for(const key of ['reminders','privateNote','invitationText','meetingUrl','meet'])assert.ok(!Object.hasOwn(event,key),key);
  await open('group1');
  assert.equal(await page.inputValue('#start'),'14:00');
  assert.equal(await page.inputValue('#end'),'14:45');
  assert.equal(await page.inputValue('#existingUrl'),'https://meet.google.com/abc-defg-hij');
  assert.equal(await page.inputValue('#privateNote'),note);
  await click('#edit [data-close]');
  await open('solo1');
  await removeFirst();
  assert.match(await saveForReview(),/anna@example\.test/);
  assert.equal((await mutations()).length,1);
  await send();
  const after=await mutations();
  assert.equal(after.length,2);
  const last=after[1].event;
  assert.equal(last.id,'solo1');assert.deepEqual(last.guests,[]);
  assert.equal(last.inviteConfirmed,true);assert.equal(last.meetingUpdate,true);
  assert.ok(!last.timeChanged&&!last.titleChanged);

  // Personal reminders must not notify guests, even on a meeting with participants.
  await open('group1');
  const mode='#meetingReminderMode',rows=page.locator('#meetingReminderRows .mrRow');
  assert.equal(await page.inputValue(mode),'default');
  await page.selectOption(mode,'custom');
  if(!await rows.count())await click('#meetingReminderAdd');
  const first=rows.first();
  await first.locator('select').first().selectOption('email');
  await first.locator('input').fill('2');
  await first.locator('select').last().selectOption('60');
  await click('#meetingReminderAdd');
  const second=rows.nth(1);
  await second.locator('select').first().selectOption('popup');
  await second.locator('input').fill('15');
  await second.locator('select').last().selectOption('1');
  await capture('#edit','meeting-reminders');
  await click('#save');await hidden('#edit');
  const final=await mutations();
  assert.equal(final.length,3);
  const reminder=final[2];
  assert.equal(reminder.cmd,'gWrite');assert.equal(reminder.create,false);
  assert.equal(reminder.event.etag,'v1+');
  assert.ok(!reminder.event.inviteConfirmed&&!reminder.event.timeChanged&&!reminder.event.titleChanged);
  assert.equal(reminder.event.reminders.useDefault,false);
  assert.deepEqual(reminder.event.reminders.overrides.sort((a,b)=>a.minutes-b.minutes),
   [{method:'popup',minutes:15},{method:'email',minutes:120}]);
  await open('group1');
  assert.equal(await page.inputValue(mode),'custom');
  assert.equal(await rows.count(),2);
  await click('#edit [data-close]');
  assert.ok(!await page.evaluate(note=>JSON.stringify(calls).includes(note),note));
  await open('other1');
  await page.selectOption(mode,'none');
  await click('#save');await hidden('#edit');
  const pref=(await mutations()).at(-1);
  assert.equal(pref.cmd,'gReminders');
  assert.deepEqual(pref.event,{id:'other1',etag:'v1',reminders:{useDefault:false,overrides:[]}});
  await open('other1');
  assert.equal(await page.inputValue(mode),'none');
  await click('#save');await hidden('#edit');
  assert.equal((await mutations()).length,4);
  await page.setViewportSize({width:365,height:715});
  await open('group1');
  await page.check('#all');
  await page.fill('#guestEmails','owner@example.test');
  await click('#save');
  assert.ok(await page.locator('#guestEmails').evaluate(el=>!el.validity.valid));
  await page.fill('#guestEmails','');
  await removeFirst();
  await click('#eventPeople .guestOut button.removeGuest');
  assert.equal(await page.locator('.guestOut').count(),0);
  assert.ok((await saveForReview()).includes('весь день'));
  assert.ok(await page.locator('#updateDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.keyboard.press('Escape');
  await hidden('#updateDialog');
  assert.ok(await page.locator('#edit .editorBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await click('#edit [data-close]');
  assert.equal((await mutations()).length,4);
  await page.setViewportSize({width:1360,height:1040});
  await page.evaluate(()=>$('timeline').scrollTop=db.zoom*7);
  const dest=await page.evaluate(()=>dates.find(d=>d!==today()));
  const column=await page.locator('.slot[data-date="'+dest+'"]').boundingBox();
  async function moveMeeting(id){
   const card=await page.locator('.block[data-id$=":'+id+'"]').boundingBox();
   await page.mouse.move(card.x+card.width/2,card.y+12);
   await page.mouse.down();
   await page.mouse.move(column.x+column.width/2,card.y+12,{steps:8});
   await page.mouse.up()
  }
  await moveMeeting('other1');
  assert.equal(await page.locator('dialog[open]').count(),0);
  await moveMeeting('group1');
  await page.locator('#updateDialog').waitFor();
  assert.match(await page.innerText('#updateGroups'),/oleg@example.test/);
  await page.keyboard.press('Escape');await hidden('#updateDialog');
  assert.equal((await mutations()).length,4);
  await moveMeeting('group1');
  await send();
  await page.waitForFunction(dest=>remote.find(t=>t.gid==='group1').date===dest,dest);
  const moved=(await mutations()).at(-1).event;
  assert.equal((await mutations()).length,5);
  assert.equal(moved.id,'group1');
  assert.equal(moved.etag,'v1++');
  assert.ok(moved.meetingUpdate&&moved.timeChanged&&moved.inviteConfirmed&&!moved.titleChanged);
  assert.deepEqual(moved.guests.sort(),['oleg@example.test','pavel@example.test']);
  assert.equal(Date.parse(moved.end)-Date.parse(moved.start),45*60000);
  assert.ok(!moved.reminders&&!moved.invitationText);
  assert.deepEqual(errors,[]);
  console.log('Meeting updates: organizer protection, local note, contact pick, preview, cancel, changes, last guest, guest-only view and personal reminders OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
