// Offline WebView bridge. All events, changes and delivery requests stay in this temporary profile.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const app=require('node:url').pathToFileURL(join(__dirname,'app.html')).href;

(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1360,height:1080},offline:true});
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
   const time=h=>{const d=new Date();d.setHours(h,0,0,0);return d.toISOString()};
   const base={allDay:false,start:time(10),end:time(11),readOnly:true,canEditMeeting:true,canRemind:true,
    details:{organizer:host,attendees:[host,anna],eventType:'default',status:'confirmed',reminders:{useDefault:true}}};
   let master,listener;
   let events=[{...base,id:'single',etag:'s1',title:'Обсуждение макетов'},
    {...base,id:'responses',etag:'r1',title:'Отчёты',details:{...base.details,attendees:[host,anna,pavel,
     {email:'no@example.test',responseStatus:'declined'},{email:'waiting@example.test',responseStatus:'needsAction'}]}},
    {...base,id:'invited',etag:'i1',title:'Приглашение',canEditMeeting:false,
     details:{...base.details,organizer:{...anna,organizer:true},attendees:[anna,{...host,organizer:false}],recurringEventId:'their-series'}}];
   const instance=()=>{
    const {recurrence,...details}=master.details;
    return {...master,id:'occurrence',etag:'occ-'+master.etag,details:{...details,recurringEventId:master.id,
     originalStartTime:{dateTime:master.start}}}
   };
   // A previous guest must not receive the new invitation. The selected date was
   // moved from Tuesday to Wednesday, so its original slot is the split boundary.
   const weekly=(stamp,i)=>{
    const d=new Date(stamp);d.setDate(d.getDate()+7*i);return d.toISOString()
   };
   const repeat=n=>['RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT='+n];
   const expand=n=>Array.from({length:n},(_,i)=>{
    const start=weekly(master.start,i);
    return {...instance(),id:master.id+'-'+i,start,end:weekly(master.end,i),
     details:{...instance().details,originalStartTime:{dateTime:start}}}
   });
   window.seedFollowing=()=>{
    const at=(day,hour)=>new Date(2027,0,day,hour).toISOString();
    master={...base,id:'weekly',etag:'w1',title:'Планирование команды',start:at(5,14),end:at(5,15),
     details:{...base.details,recurrence:repeat(4)}};
    const rows=expand(4);
    rows[0].details.attendees=[host,pavel];
    rows[1].start=at(13,14);rows[1].end=at(13,15);
    events.push(...rows)
   };
   window.calls=[];
   window.chrome.webview={
    addEventListener:(name,fn)=>listener=fn,
    postMessage:msg=>{
     window.calls.push(structuredClone(msg));
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,connected:true,connectionId};
     const event=msg.event;
     const current=events.find(e=>e.id===event?.id);
     if(msg.cmd==='gCalendars')r.calendars=[calendar];
     if(msg.cmd==='gRead')r.events=events;
     if(msg.cmd==='gGet')r.event=event.id===master?.id?master:current;
     if(msg.cmd==='gWrite'&&msg.create){
      master={...base,id:event.id,etag:'m1',title:event.title,start:event.start,end:event.end,
       invitationText:event.invitationText,details:{...base.details,recurrence:event.recurrence}};
      events.push(instance());r.event=master
     }
     if(['gFollowingPreview','gWriteFollowing','gCancelFollowing'].includes(msg.cmd)){
      const rows=events.filter(e=>e.details.recurringEventId===master.id);
      const index=rows.indexOf(current),left=rows.length-index;
      const boundary=current?.details.originalStartTime?.dateTime?.replace('.000Z','Z');
      if(index<0||!current.canEditMeeting||current.etag!==event.etag||msg.calendarId!==calendar.id||msg.connectionId!==connectionId)
       r.error='Invalid event or account';
      else if(msg.cmd==='gFollowingPreview'){
       const tail={...master,start:boundary,end:weekly(master.end,index),details:{...master.details,recurrence:repeat(left)}};
       r.series={event:tail,id:master.id,etag:master.etag,versions:'partial',guests:index?[anna.email]:[anna.email,pavel.email],
        first:index===0,exceptions:rows.slice(index).filter(e=>e.start!==e.details.originalStartTime.dateTime).length,
        cancelled:0,boundary}
      }else if(!event.followingConfirmed||event.series?.boundary!==boundary||event.series.id!==master.id||
       event.series.etag!==master.etag||event.series.versions!=='partial'){
       r.error='Invalid following range'
      }else{
       events=events.filter(e=>!rows.slice(index).includes(e));
       if(msg.cmd==='gWriteFollowing'){
        const x=msg.changes;
        master={...master,id:'tail',etag:'t1',start:x.start,end:x.end,title:x.title,
         details:{...master.details,recurrence:x.recurrence||repeat(left)}};
        const next=expand(left);
        // A date before the second split was moved beyond it. Keep its local note.
        next[0].start=weekly(master.start,3);next[0].end=weekly(master.end,3);
        events.push(...next);r.event=master
       }
      }
     }
     if(['gCancelMeeting','gSeriesPreview','gWriteSeries','gCancelSeries'].includes(msg.cmd)){
      if(!current?.canEditMeeting||current.etag!==event.etag||msg.calendarId!==calendar.id||msg.connectionId!==connectionId)
       r.error='Invalid event or account';
      else if(msg.cmd==='gSeriesPreview'){
       // Pavel is invited only to an exception, not the current meeting.
       r.series={id:master.id,etag:master.etag,versions:'hash',guests:[anna.email,pavel.email],exceptions:1,event:master};
      }else if(msg.cmd==='gCancelMeeting'){
       if(window.failOnce){window.failOnce=false;r.error='Тестовая ошибка отмены'}
       else events=events.filter(e=>e.id!==event.id)
      }else if(event.series?.id!==master.id||event.series.etag!==master.etag||event.series.versions!=='hash'||!event.seriesConfirmed){
       r.error='Invalid series version';
      }else if(msg.cmd==='gWriteSeries'){
       master.title=msg.changes.title;master.invitationText=msg.changes.invitationText;master.etag='m2';
       events=events.map(e=>e.id==='occurrence'?instance():e);
       r.event=master
      }else{
       events=events.filter(e=>e.details.recurringEventId!==master.id);master=null
      }
     }
     setTimeout(()=>listener({data:structuredClone(r)}),20)
    }
   }
  });
  const click=s=>page.locator(s).click();
  const hidden=s=>page.locator(s).waitFor({state:'hidden'});
  const visible=s=>page.locator(s).waitFor({state:'visible'});
  const calls=cmd=>page.evaluate(cmd=>window.calls.filter(m=>m.cmd===cmd),cmd);
  const open=async id=>{
   await page.waitForFunction(id=>!reading&&remote.some(t=>t.gid===id),id);
   await page.evaluate(id=>edit(remote.find(t=>t.gid===id)),id);
   await visible('#edit')
  };
  const capture=async (selector,name)=>{
   if(!process.argv.includes('--preview'))return;
   await page.locator(selector).evaluate(async el=>{
    await document.fonts.ready;
    (el.querySelector('.editorBody')||el).scrollTop=0;
   });
   await page.locator(selector).screenshot({path:join(__dirname,name+'.png'),animations:'disabled'})
  };
  const preview=async()=>{
   await click('#cancelMeeting');await visible('#cancelMeetingDialog');
   return page.innerText('#cancelMeetingDialog')
  };
  const all=async()=>{
   await click('#allEvents');await visible('#allEvents[aria-pressed=true]');await visible('#repeatFreq');
   assert.equal(await page.inputValue('#repeatFreq'),'WEEKLY');
   assert.equal(await page.inputValue('#repeatCount'),'4')
  };
  const anna='anna@example.test',pavel='pavel@example.test',draft='draft@example.test';
  await page.goto(app);
  await page.waitForFunction(()=>initDone&&catalogReady&&!gBusy&&!reading);
  await open('invited');
  for(const s of ['#cancelMeeting','#del','#allEvents','#followingEvents'])assert.ok(await page.isHidden(s),s);
  await click('#edit [data-close]');
  await open('responses');
  const summary=await page.innerText('#eventPeople .responseSummary');
  for(const label of ['Да','Нет','Возможно','Без ответа'])assert.ok(summary.includes(label),label);
  assert.equal((summary.match(/1/g)||[]).length,4,'Four different replies, excluding the organizer');
  await click('#edit [data-close]');
  for(const size of [5,20]){
   await page.evaluate(size=>{
    const t=structuredClone(remote.find(t=>t.gid==='responses'));
    t.title='Планирование команды';
    t.details.htmlLink='https://calendar.google.com/calendar/event?eid=sample';
    const names=['Анна Смирнова','Павел Орлов','Михаил Зотов','Вероника Соколова','Денис Климов','Надежда Морозова','Алёна Котова','Виктор Жуков','Лена Волкова','Вадим Кузнецов'];
    const list=Array.from({length:size},(_,i)=>({
     displayName:names[i]||'Участник '+(i+1),
     email:(['anna','pavel','mikhail','veronika','denis'][i]||'person'+(i+1))+'@example.test',
     responseStatus:['accepted','tentative','declined','needsAction'][i%4]
    }));
    list[1].comment='Уточню утром.';
    if(size===20)Object.assign(list[19],{displayName:'Гость с очень длинным именем '+ 'я'.repeat(65),
     email:'office'+ 'a'.repeat(55)+'@example.test',comment:'Комментарий '+ 'б'.repeat(250)});
    t.details.attendees=[t.details.organizer,...list];edit(t)
   },size);
   const count=()=>page.locator('.evGuests .evLine:visible').count();
   assert.equal(await count(),size);
   assert.equal(await page.isVisible('.evSearch'),size===20);
   await capture('#edit','guest-responses-'+size);
   await click('.responseSummary .needsAction');assert.equal(await count(),Math.floor(size/4));
   if(size===20){
    await page.fill('.evSearch','office');await page.keyboard.press('Enter');
    assert.equal(await count(),1);await click('.evLongComment summary');
    assert.ok(await page.isVisible('.evLongComment .evComment'));
    for(const [width,height] of [[1280,720],[820,690],[365,715],[320,600]]){
     await page.setViewportSize({width,height});
     for(const sel of ['#edit','#edit .editorBody','.evGuests','.evGuests .evLine:visible','.evGuests .evBody:visible']){
      assert.ok(await page.locator(sel).evaluate(el=>el.scrollWidth<=el.clientWidth+1),sel+' '+width)
     }
    }
    await page.setViewportSize({width:1360,height:1080});
    await page.fill('.evSearch','Анна');assert.equal(await count(),0);
    await click('.responseSummary .needsAction');assert.equal(await count(),1);
    await page.fill('.evSearch','');assert.equal(await count(),20);
    await preview();assert.equal(await page.locator('#cancelGuests>div').evaluate(el=>el.scrollHeight>el.clientHeight),true);
    await click('#cancelMeetingDialog [value=back]');await hidden('#cancelMeetingDialog');
   }
   await click('#edit [data-close]')
  }

  await click('#add');await click('#modeMeeting');
  await page.fill('#name','Планирование проекта');
  await page.fill('#start','14:00');await page.fill('#end','14:45');
  await page.fill('#guestEmails',anna);
  await page.selectOption('#repeatFreq','WEEKLY');
  await page.selectOption('#repeatEnd','count');await page.fill('#repeatCount','4');
  await click('#save');await click('#inviteSend');await hidden('#edit');
  const [created]=await calls('gWrite');
  assert.ok(created.create&&created.event.inviteConfirmed);
  assert.deepEqual(created.event.guests,[anna]);
  assert.equal(created.event.recurrence.length,1);
  assert.match(created.event.recurrence[0],/^RRULE:FREQ=WEEKLY;.*\bCOUNT=4(?:;|$)/);

  await open('occurrence');
  assert.ok(await page.isHidden('#repeatFreq'));
  const one=await preview();
  assert.ok(one.includes(anna)&&!one.includes(pavel));
  await page.keyboard.press('Escape');await hidden('#cancelMeetingDialog');
  await all();
  const [loaded]=await calls('gSeriesPreview');
  assert.equal(loaded.event.id,'occurrence');assert.equal(loaded.event.etag,'occ-m1');
  const title='Планирование команды',description='Обсудим приоритеты недели и сроки запуска.';
  await page.fill('#name',title);await page.fill('#invitationText',description);
  await capture('#edit','series-card');
  await click('#save');await visible('#updateDialog');
  assert.ok((await page.innerText('#updateDialog')).includes(description));
  await click('#confirmUpdate');await hidden('#edit');
  const [write]=await calls('gWriteSeries');
  assert.equal(write.event.id,'occurrence');assert.equal(write.event.etag,'occ-m1');
  assert.ok(write.event.seriesConfirmed&&write.changes.meetingUpdate&&write.changes.inviteConfirmed);
  assert.deepEqual(write.event.guests.slice().sort(),[anna,pavel]);
  assert.equal(write.changes.id,created.event.id);assert.equal(write.changes.etag,'m1');
  assert.equal(write.changes.title,title);assert.equal(write.changes.invitationText,description);
  assert.deepEqual(write.changes.guests,[anna],'An exception-only guest must stay off the master');

  await open('single');
  assert.ok(await page.isHidden('#del'));
  await page.fill('#guestEmails',draft);
  const single=await preview();
  assert.ok(single.includes(anna)&&!single.includes(draft));
  await click('#cancelMeetingDialog [value=back]');await hidden('#cancelMeetingDialog');
  assert.equal(await page.inputValue('#guestEmails'),draft);
  assert.deepEqual(await calls('gCancelMeeting'),[]);
  await page.evaluate(()=>window.failOnce=true);
  await preview();await click('#confirmCancelMeeting');await visible('#ask');
  await click('#ask [data-close]');await hidden('#ask');
  assert.ok(await page.evaluate(()=>remote.some(e=>e.gid==='single')));
  assert.equal(await page.inputValue('#guestEmails'),draft);
  await preview();await click('#confirmCancelMeeting');await hidden('#edit');
  const retries=await calls('gCancelMeeting');
  assert.equal(retries.length,2);
  for(const {event} of retries){
   assert.equal(event.id,'single');assert.equal(event.etag,'s1');
   assert.ok(event.cancelConfirmed&&!event.seriesConfirmed);
   assert.deepEqual(event.guests,[anna]);assert.ok(!JSON.stringify(event).includes(draft))
  }
  await page.waitForFunction(()=>!reading&&!remote.some(e=>e.gid==='single'));

  await open('occurrence');await all();
  assert.equal(await page.inputValue('#name'),title);
  const text=await preview();
  for(const s of [anna,pavel,title])assert.ok(text.includes(s),s);
  await capture('#cancelMeetingDialog','cancel-series');
  await page.keyboard.press('Escape');await hidden('#cancelMeetingDialog');
  assert.deepEqual(await calls('gCancelSeries'),[]);
  await page.setViewportSize({width:365,height:715});
  const fits=s=>page.locator(s).evaluate(el=>el.scrollWidth<=el.clientWidth+1);
  assert.ok(await fits('#edit .editorBody'));
  await preview();assert.ok(await fits('#cancelMeetingDialog'));
  await click('#confirmCancelMeeting');await hidden('#edit');
  const cancelled=await calls('gCancelSeries');
  assert.equal(cancelled.length,1);
  const {event}=cancelled[0];
  assert.equal(event.id,'occurrence');assert.equal(event.etag,'occ-m2');
  assert.ok(event.seriesConfirmed&&event.cancelConfirmed);
  assert.equal(event.series.id,created.event.id);assert.equal(event.series.etag,'m2');
  assert.equal(event.series.versions,'hash');assert.deepEqual(event.guests.slice().sort(),[anna,pavel]);
  await page.waitForFunction(()=>!reading&&remote.length===2&&remote.every(t=>['invited','responses'].includes(t.gid)));

  await page.setViewportSize({width:1360,height:1080});
  await page.evaluate(async()=>{window.seedFollowing();await readGoogle()});
  const following=async(date,count)=>{
   await click('#followingEvents');await visible('#followingEvents[aria-pressed=true]');
   assert.equal(await page.locator('#seriesScope [aria-pressed=true]').count(),1);
   assert.match(await page.innerText('#followingEvents'),/Эта и все последующие/i);
   assert.equal(await page.inputValue('#date'),date);
   assert.equal(await page.inputValue('#repeatCount'),String(count))
  };
  const readDate=id=>page.evaluate(id=>{
   const t=remote.find(t=>t.gid===id);
   return t&&[t.gid,t.title,t.date,t.start,t.end,meeting.currentNote(t)]
  },id);
  const before=await readDate('weekly-0');
  await open('weekly-0');await following('2027-01-05',4);
  assert.match(await page.innerText('#seriesInfo'),/всю серию/i);
  assert.match(await preview(),/всю серию/i);
  await page.keyboard.press('Escape');await hidden('#cancelMeetingDialog');
  await click('#edit [data-close]');
  await open('weekly-1');
  assert.equal(await page.inputValue('#date'),'2027-01-13');
  await following('2027-01-12',3);
  await all();assert.equal(await page.inputValue('#date'),'2027-01-05');
  await following('2027-01-12',3);
  await click('#oneEvent');await visible('#oneEvent[aria-pressed=true]');
  assert.equal(await page.inputValue('#date'),'2027-01-13');
  assert.ok(await page.isHidden('#repeatFreq'));
  await following('2027-01-12',3);
  const newTitle='Планирование команды и демо';
  await page.fill('#name',newTitle);await page.fill('#start','15:00');await page.fill('#end','16:00');
  await page.locator('#end').blur();
  await capture('#edit','following-card');
  await click('#save');await visible('#updateDialog');
  const notice=await page.innerText('#updateDialog');
  assert.match(notice,/последующ|следующ|далее/i);
  assert.ok(await page.isVisible('#updateSummary .scopeWarning'));
  assert.ok(notice.includes(anna)&&!notice.includes(pavel)&&notice.includes(newTitle));
  await capture('#updateDialog','update-following');
  assert.equal((await calls('gWriteFollowing')).length,0);
  await click('#updateDialog [value=cancel]');await hidden('#updateDialog');
  assert.equal(await page.inputValue('#name'),newTitle);
  assert.equal((await calls('gWriteFollowing')).length,0);
  await click('#save');await click('#confirmUpdate');await hidden('#edit');
  const [split]=await calls('gWriteFollowing');
  assert.equal(split.event.id,'weekly-1');assert.equal(split.event.etag,'occ-w1');
  assert.equal(split.event.series.id,'weekly');assert.equal(split.event.series.etag,'w1');
  assert.ok(split.event.followingConfirmed&&split.changes.inviteConfirmed&&split.changes.meetingUpdate);
  assert.equal(split.event.series.boundary,new Date(2027,0,12,14).toISOString().replace('.000Z','Z'));
  assert.deepEqual(split.event.guests,[anna]);assert.deepEqual(split.changes.guests,[anna]);
  assert.equal(split.changes.start,new Date(2027,0,12,15).toISOString());
  assert.equal(split.changes.title,newTitle);assert.equal(split.changes.id,'weekly');
  if(split.changes.recurrence)assert.match(split.changes.recurrence[0],/\bCOUNT=3(?:;|$)/);
  assert.deepEqual(await readDate('weekly-0'),before);
  assert.equal(await readDate('weekly-1'),undefined);
  assert.equal((await readDate('tail-2'))[1],newTitle);

  await page.evaluate(()=>meeting.saveNote(remote.find(t=>t.gid==='tail-0'),'Не стирать'));
  const moved=await readDate('tail-0');
  await open('tail-1');await following('2027-01-19',2);
  await page.fill('#guestEmails',draft);
  const impact=await preview();
  assert.match(impact,/последующ|следующ|далее/i);
  assert.ok(impact.includes(anna)&&!impact.includes(pavel)&&!impact.includes(draft)&&impact.includes('19'));
  await click('#cancelMeetingDialog [value=back]');await hidden('#cancelMeetingDialog');
  assert.deepEqual(await calls('gCancelFollowing'),[]);
  assert.equal(await page.inputValue('#guestEmails'),draft);
  await page.fill('#guestEmails','');
  await preview();await capture('#cancelMeetingDialog','cancel-following');
  await page.keyboard.press('Escape');await hidden('#cancelMeetingDialog');
  await page.setViewportSize({width:320,height:680});
  for(const s of ['#edit','#seriesBar','#seriesScope','#edit .editorBody'])assert.ok(await fits(s),s);
  await preview();assert.ok(await fits('#cancelMeetingDialog'));
  await click('#confirmCancelMeeting');await hidden('#edit');
  const [tailCancel]=await calls('gCancelFollowing');
  assert.equal(tailCancel.event.id,'tail-1');assert.equal(tailCancel.event.etag,'occ-t1');
  assert.equal(tailCancel.event.series.id,'tail');assert.equal(tailCancel.event.series.etag,'t1');
  assert.ok(tailCancel.event.followingConfirmed&&tailCancel.event.cancelConfirmed);
  assert.equal(tailCancel.event.series.boundary,new Date(2027,0,19,15).toISOString().replace('.000Z','Z'));
  assert.deepEqual(tailCancel.event.guests,[anna]);
  await page.waitForFunction(()=>!reading&&!remote.some(t=>t.gid==='tail-1'||t.gid==='tail-2'));
  assert.deepEqual(await readDate('weekly-0'),before);
  assert.deepEqual(await readDate('tail-0'),moved);
  assert.equal((await calls('gCancelFollowing')).length,1);
  assert.equal((await calls('gWriteFollowing')).length,1);
  assert.equal((await calls('gWriteSeries')).length,1);
  assert.equal((await calls('gCancelSeries')).length,1);
  assert.equal((await calls('gCancelMeeting')).length,2);
  assert.deepEqual(await calls('gDelete'),[]);
  assert.equal((await calls('gWrite')).length,1);
  assert.deepEqual(errors,[]);
  console.log('Series OK: weekly invitations, all scopes, split, time changes, cancellation, moved dates, notes, draft, retry, permissions and narrow layout');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
