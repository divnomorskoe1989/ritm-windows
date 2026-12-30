const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const p=await browser.newPage({viewport:{width:1250,height:940},offline:true});p.setDefaultTimeout(4500);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const ev=fn=>p.evaluate(fn),click=s=>p.locator(s).click(),closed=id=>p.waitForSelector('#'+id,{state:'hidden'});
  const ready=()=>p.waitForFunction(()=>initDone&&catalogReady&&!reading&&!gBusy);
  const option='#addressHints [role=option]',guest='#guestEmails';
  await p.addInitScript(()=>{
   if(window!==top)return;
   const self='owner@example.test';
   const base={id:self,primary:true,summary:'Основной',etag:'v1',name:'Основной',selected:true,timeZone:'Europe/Moscow',color:'#3874dd',canEditShared:true,accessRole:'owner',canWrite:true,canSync:true};
   window.calls=[];let reply,grant=false;
   window.chrome.webview={
    addEventListener:(name,fn)=>reply=fn,postMessage:msg=>{
     if(!msg.cmd)return;
     calls.push(msg);
     if(msg.cmd==='gContactsConnect')grant=true;
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,connected:true,connectionId:'test1',canManage:true,canShare:true,canContacts:grant};
     if(msg.cmd==='gCalendars')r.calendars=[base];
     if(msg.cmd==='gRead')r.events=[{id:'one',etag:'v1',title:'Проект',allDay:true,start:today(),end:addDays(today(),1),details:{organizer:{email:'team@example.test'}}}];
     if(msg.cmd==='gCalendarAccess')Object.assign(r,{dataOwner:self,editable:true,rules:[{id:self,type:'user',value:self,self:true,role:'owner'}]});
     if(msg.cmd==='gPeopleSearch')r.people=[{name:'Анна Воронова',email:'anna@example.test'},{name:'Андрей Петров',email:'andre@example.test'},{name:'Антон Щеглов',email:'anton@example.test'},{email:'anton@example.test'}];
     setTimeout(()=>reply({data:r}),msg.query==='zz'?600:8)
    }
   }
  });
  await p.goto(addr);await ready();await click('#cloud');await p.check('.gChoice input');await click('#gApply');await closed('google');
  await click('#add');await click('#modeMeeting');await p.fill(guest,'tea');await p.waitForSelector(option);await p.press(guest,'Escape');await closed('addressHints');assert(await p.isVisible('#edit'));
  assert(!await ev(()=>calls.some(c=>c.cmd==='gPeopleSearch')));await click('#edit [data-close]');
  await click('#cloud');await click('#gContacts');await ready();assert(await p.isHidden('#gContacts'));await click('#google [data-close]');
  await click('#add');await click('#modeMeeting');await p.fill('#name','Обсуждение проекта');await p.fill(guest,'Ан');await p.waitForSelector(option);
  assert.equal(await p.locator(option).count(),3);
  if(process.argv.includes('--preview'))await p.screenshot({path:'address-hints.png'});
  await p.press(guest,'ArrowDown');await p.press(guest,'Enter');assert.equal(await p.inputValue(guest),'andre@example.test, ');
  await p.fill(guest,'andre@example.test, ан');await p.waitForSelector(option);assert.equal(await p.locator(option).count(),2);
  await p.locator(option).first().click();assert.equal(await p.inputValue(guest),'andre@example.test, anna@example.test, ');
  await p.fill(guest,'zz');await p.waitForFunction(()=>calls.some(c=>c.query==='zz'));await p.fill(guest,'Антон');await p.waitForSelector(option);assert.equal(await p.locator(option).count(),1);
  await click('#edit [data-close]');await click('#cloud');await click('#gAccessAll');await click('#gAuditRows .shareManage');
  await p.fill('#shareMail','an');await p.waitForSelector(option);await p.locator(option).first().click();assert.equal(await p.inputValue('#shareMail'),'anna@example.test');assert(await p.isHidden('#shareReview'));
  await click('#gcClose');await click('#gAudit .primary');await click('#google [data-close]');
  await click('#mindBtn');const frame=p.frameLocator('#mindFrame');
  await frame.locator('.content').filter({hasText:'Работа'}).first().locator('.text').click();await click('#mapPlan');await click('#plan [data-kind=meeting]');
  const mapField='#plan [data-field=guestEmails]';await p.fill(mapField,'Анн');await p.waitForSelector(option);await p.press(mapField,'Enter');assert.equal(await p.inputValue(mapField),'anna@example.test, ');
  assert(!await ev(()=>calls.some(c=>['gWrite','gAclWrite'].includes(c.cmd))));
  assert.doesNotMatch(await ev(()=>JSON.stringify(localStorage)),/anna@example|andre@example/);
  assert.deepEqual(errors,[]);console.log('Contact autocomplete: local fallback, grants, keyboard, mouse, multiple, duplicate, stale, sharing and map OK')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
