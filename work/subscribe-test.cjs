const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const p=await browser.newPage({viewport:{width:1350,height:940},offline:true});p.setDefaultTimeout(4500);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const ev=fn=>p.evaluate(fn),click=s=>p.locator(s).click(),closed=id=>p.waitForSelector('#'+id,{state:'hidden'});
  const ready=()=>p.waitForFunction(()=>initDone&&catalogReady&&!reading&&!gBusy);
  const preview=async name=>{if(process.argv.includes('--preview'))await p.screenshot({path:name+'.png'})};
  await p.addInitScript(()=>{
   if(window!==top)return;
   const self='owner@example.test';
   const base={summary:'Основной',etag:'v1',name:'Основной',selected:true,timeZone:'Europe/Moscow',color:'#3874dd',canEditShared:true,accessRole:'owner',canWrite:true,canSync:true};
   const sub=(id,name)=>({...base,id,name,summary:name,color:'#258989',accessRole:'reader',other:true,canEditShared:false,canUnsubscribe:true,canWrite:false});
   window.cal=[{...base,id:self,primary:true}];window.calls=[];
   const item=()=>({id:'ev1',title:'Проектная мастерская',allDay:true,start:today(),end:addDays(today(),1),invitationText:'Обсудим итоги года и соберём идеи для следующей встречи.',readOnly:true,details:{
    organizer:{displayName:'Мария Волкова',email:'host@example.test'},location:'Зал «Север», 2 этаж',htmlLink:'https://calendar.google.com/calendar/event?eid=test',
    attendees:[{displayName:'Иван Петров',email:'guest@example.test',responseStatus:'accepted'},{email:self,self:true,responseStatus:'tentative'}],
    attachments:[{title:'План работы',fileUrl:'https://example.test/plan'}],reminders:{overrides:[{method:'popup',minutes:15}]},status:'confirmed',eventType:'default'}});
   let reply;
   window.chrome.webview={
    addEventListener:(name,fn)=>reply=fn,postMessage:msg=>{
     if(!msg.cmd)return;
     calls.push(msg);
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,connected:true,connectionId:'test1',canManage:true,canShare:true,canReadOthers:true};
     if(msg.cmd==='gCalendars')r.calendars=structuredClone(cal);
     if(msg.cmd==='gCalendarPreview'){
      if(msg.calendarId==='none@example.test')r.error='Нет доступа';
      else Object.assign(r,{calendarId:msg.calendarId,name:'Клуб архитекторов',zone:'Europe/Moscow',etag:'ok'})
     }
     if(msg.cmd==='gCalendarSubscribe'){
      if(!msg.confirmed||msg.etag!=='ok'||msg.confirmName!=='Клуб архитекторов'||msg.connectionId!=='test1')r.error='Неверный запрос';
      else {cal.push(sub(msg.calendarId,msg.confirmName));r.calendarId=msg.calendarId;r.created=true}
     }
     if(msg.cmd==='gRead')r.events=msg.calendarId==='club@example.test'?[item()]:[];
     if(msg.cmd==='gGet')r.event=item();
     if(msg.cmd==='gFeedPage'&&msg.feed&&msg.confirmed)cal.push(sub('feed@example.test','Расписание'));
     setTimeout(()=>reply({data:r}),8)
    }
   }
  });
  await p.goto(addr);await ready();
  assert(await ev(()=>['club@example.test','https://calendar.google.com/calendar/u/0?cid='+btoa('club@example.test'),'https://calendar.google.com/calendar/embed?src=club%40example.test','https://calendar.google.com/calendar/ical/club%40example.test/public/basic.ics'].every(url=>parseSubscription(url).id==='club@example.test')));
  assert(await ev(()=>['https://calendar.google.com/calendar/event?eid=abc','http://test.example/sample.ics','https://calendar.google.com/calendar/ical/x/private-hash/basic.ics','https://calendar.google.com/calendar/embed?src=a&src=b','file:///c:/foo','https://localhost/a'].every(url=>{try{parseSubscription(url);return false}catch{return true}})));
  await click('#cloud');await click('#gOther');await click('#gByUrl');
  const check=async url=>{await p.fill('#subUrl',url);await click('#subNext')};
  await check('none@example.test');await p.waitForSelector('#subMessage.error');await check('https://calendar.google.com/calendar/u/0?cid=club%40example.test');
  await p.waitForSelector('#subInfo');await preview('subscribe');
  assert(!await ev(()=>calls.some(c=>c.cmd==='gCalendarSubscribe')));await click('#subForm [data-close]');await closed('subscribe');
  await click('#gByUrl');await check('club@example.test');await p.waitForSelector('#subInfo');await click('#subNext');await closed('subscribe');await ready();
  assert(await ev(()=>remote.length===1&&remote[0].details.organizer.email==='host@example.test'));
  await click('#gByUrl');await check('club@example.test');assert.match(await p.innerText('#subWhat'),/Уже есть/);await click('#subNext');await closed('subscribe');
  assert.equal(await ev(()=>calls.filter(c=>c.cmd==='gCalendarSubscribe').length),1);
  await click('#gByUrl');await check('webcal://example.test/calendar.ics?x=test');
  assert(!await ev(()=>calls.some(c=>c.cmd==='gFeedPage')));await click('#subNext');await p.waitForSelector('#subAlternate');await click('#subNext');await p.waitForSelector('#subOptions');await click('#subNext');await closed('subscribe');await ready();
  assert.equal(await ev(()=>googleCategories.length),2);assert.doesNotMatch(await ev(()=>JSON.stringify(localStorage)),/calendar.ics|host@example/);
  await p.fill('#gFind','архит');assert.equal(await p.locator('.gChoiceRow:visible').count(),1);await p.fill('#gFind','');await preview('subscriptions');
  await click('#gApply');await closed('google');await ready();
  await click('#findEvents');await p.fill('#findQuery','мастер');await click('#findForm button');await p.waitForSelector('#findRows button');await click('#findRows button');await p.waitForSelector('#eventPeople');
  assert.match(await p.innerText('.evHost'),/host@example.test/);assert(await p.isDisabled('#name'));
  const toggle='#eventPeople details:first-of-type summary';
  await click(toggle);assert(await p.isHidden('#eventPeople .evGuests'));await click(toggle);
  assert.match(await p.innerText('#eventPeople'),/guest@example.test/);await preview('event-details');
  await click('#inviteHeader .push');await p.waitForFunction(()=>calls.some(c=>c.cmd==='gOpenEvent'));
  assert.doesNotMatch(await ev(()=>JSON.stringify(backupData())),/host@example|guest@example|calendar.ics/);
  await p.keyboard.press('Escape');await closed('edit');await click('#add');assert(await p.isHidden('#eventPeople'));await p.keyboard.press('Escape');
  await p.setViewportSize({width:350,height:680});await click('#cloud');await click('#gOther');await click('#gByUrl');await check('club@example.test');
  assert(await ev(()=>['google','subscribe'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)));
  assert.deepEqual(errors,[]);console.log('Calendar links, preview, duplicate, iCal confirmation, search, organizer, guest details, backup isolation and 350px OK')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
