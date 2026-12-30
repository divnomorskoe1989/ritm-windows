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
      else{
       const ev=msg.event;
       r.event={id:ev.id,title:ev.title,start:ev.start,end:ev.end,allDay:ev.allDay,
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
  const screenshot=async (selector,name)=>{
   await page.locator(selector).waitFor();
   await page.evaluate(async sel=>{
    await document.fonts.ready;
    document.querySelector(sel).scrollTop=0;
   },selector);
   await page.locator(selector).screenshot({path:join(__dirname,name),animations:'disabled'});
  };
  const guests=['anna@example.test','pavel@example.test'];
  const invitation='Обсудим макеты и согласуем сроки запуска.';
  const privateText='Только для меня — сверить бюджет проекта.';
  const updated='Личная пометка — получить оценки до пятницы.';
  const manualUrl='https://video.example.test/room/plan';
  const startMeeting=async title=>{
   await click('#add');
   await page.locator('#modeTask').waitFor();
   assert.notEqual(await page.inputValue('#category'),'google');
   assert.equal(await page.isVisible('#guestEmails'),false);
   await page.fill('#taskGroup','Личная группа');
   await page.fill('#commentText','Личный комментарий');
   await click('#addComment');
   await click('#modeMeeting');
   assert.equal(await page.inputValue('#category'),'google');
   await page.fill('#name',title);
   await page.fill('#start','14:00');
   await page.fill('#end','14:45');
  };
  await page.goto(addr);
  await ready();
  await click('#add');
  await page.locator('#modeTask').waitFor();
  assert.equal(await page.isVisible('#guestEmails'),false);
  await click('#edit [data-close]');
  await click('#cloud');await click('#connect');await ready();
  await page.locator('.gChoice input').check();
  await click('#gApply');await ready();await hidden('#google');
  await startMeeting('Обсуждение запуска проекта');
  await page.fill('#guestEmails',guests.join(', '));
  await page.selectOption('#videoKind','meet');
  await page.fill('#invitationText',invitation);
  await page.fill('#privateNote',privateText);
  await screenshot('#edit','meeting-card.png');
  await click('#save');
  await screenshot('#inviteDialog','meeting-preview.png');
  const preview=await page.innerText('#inviteDialog');
  for(const guest of guests)assert.ok(preview.includes(guest));
  assert.ok(!preview.includes(privateText));
  assert.equal((await writes()).length,0);
  await click('#inviteDialog button[value=cancel]');
  await hidden('#inviteDialog');
  assert.equal((await writes()).length,0);
  assert.equal(await page.inputValue('#privateNote'),privateText);
  await click('#save');await click('#inviteSend');await hidden('#edit');
  const sent=await writes();
  assert.equal(sent.length,1);
  assert.equal(sent[0].calendarId,'owner@example.test');
  assert.equal(sent[0].create,true);
  const first=sent[0].event;
  assert.deepEqual(first.guests,guests);
  assert.equal(first.inviteConfirmed,true);
  assert.equal(first.meet,true);
  assert.equal(first.meetingUrl,'');
  assert.equal(first.invitationText,invitation);
  assert.ok(!JSON.stringify(sent).includes(privateText));
  assert.ok(!Object.hasOwn(first,'privateNote'));
  console.log('Meeting: task default, preview, cancellation, confirmation and Meet request OK');
  const reopen=async()=>{
   await page.reload();await ready();
   await page.waitForFunction(()=>remote.length===1);
   await page.evaluate(()=>edit(remote[0]));
   await page.locator('#existingUrl').waitFor();
   assert.equal(await page.inputValue('#existingUrl'),'https://meet.google.com/abc-defg-hij');
  };
  await reopen();
  assert.equal(await page.inputValue('#privateNote'),privateText);
  await page.fill('#privateNote',updated);
  await click('#save');await hidden('#edit');
  assert.equal((await writes()).length,1);
  await reopen();
  assert.equal(await page.inputValue('#privateNote'),updated);
  await click('#edit [data-close]');
  console.log('Meeting: private note persists across reloads and edits without a second write');
  await startMeeting('Групповой созвон');
  await page.selectOption('#videoKind','url');
  await page.fill('#videoUrl',manualUrl);
  await page.fill('#invitationText','Встречаемся по ссылке.');
  await page.fill('#guestEmails',guests[0]+', broken@@address');
  await click('#save');
  assert.equal(await page.isVisible('#inviteDialog'),false);
  assert.equal(await page.isVisible('#edit'),true);
  assert.equal((await writes()).length,1);
  await page.fill('#guestEmails',guests[0]);
  await click('#save');
  await page.locator('#inviteDialog').waitFor();
  assert.ok((await page.innerText('#inviteDialog')).includes(manualUrl));
  await click('#inviteSend');await hidden('#edit');
  const after=await writes();
  assert.equal(after.length,2);
  const second=after[1].event;
  assert.deepEqual(second.guests,[guests[0]]);
  assert.equal(second.meet,false);
  assert.equal(second.meetingUrl,manualUrl);
  assert.equal(second.inviteConfirmed,true);
  const all=await page.evaluate(()=>JSON.stringify(window.calls));
  for(const secret of [privateText,updated,"Личный комментарий","Личная группа"])assert.ok(!all.includes(secret));
  assert.deepEqual(errors,[]);
  console.log('Meeting: invalid recipient blocked, manual video link and note isolation OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
