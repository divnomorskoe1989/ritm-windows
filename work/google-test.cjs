const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1370,height:910}});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{if(window!==top)return;
   let listener;
   window.calls=[];
   const calendars=[
    {id:'first@example.test',primary:true,name:'Персональный',color:'#3366ff'},
    {id:'work@example.test',primary:false,name:'Работа & <дела>',color:'#889922'},
    {id:'skip@example.test',primary:false,name:'Третий',color:'#ee33bb'}
   ];
   window.chrome.webview={
    addEventListener:(name,fn)=>listener=fn,
    postMessage:msg=>{
     window.calls.push(msg);
     let connectionId=sessionStorage.getItem('account')||'';
     if(msg.cmd==='gConnect'&&!window.cancelAuth)connectionId=sessionStorage.getItem('next')||'first';
     if(msg.cmd==='gDisconnect')connectionId='';
     sessionStorage.setItem('account',connectionId);
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,connected:!!connectionId,connectionId};
     r.personalAvailable=!!window.personal;
     r.personalActive=connectionId==='private';
     if(msg.cmd==='gConnect'&&window.cancelAuth)r.error='Вход отменён';
     if(msg.cmd==='gCalendars')r.calendars=calendars;
     if(['gRead','gDelete','gWrite'].includes(msg.cmd)){
      const c=calendars.find(x=>x.id===msg.calendarId);
      if(!c||!connectionId||connectionId!==msg.connectionId)r.error='Invalid calendar or connection';
      else if(msg.cmd==='gRead'){
       const item={id:'same',etag:'e1',title:c.name+' — встреча',allDay:true,start:today(),end:addDays(today(),1)};
       r.events=JSON.parse(sessionStorage.getItem(c.id))||[item];
      }else if(msg.cmd==='gWrite'){
       r.event={...msg.event,etag:'e2'};
       sessionStorage.setItem(c.id,JSON.stringify([r.event]));
      }else sessionStorage.setItem(c.id,'[]')
     }
     setTimeout(()=>listener({data:r}),msg.cmd==='gRead'&&window.delay?450:5)
    }
   }
  });
  const click=s=>page.locator(s).click();
  const ready=()=>page.waitForFunction(()=>initDone&&!gBusy&&!reading);
  const commands=cmd=>page.evaluate(cmd=>window.calls.filter(x=>x.cmd===cmd),cmd);
  await page.goto(addr);
  await ready();
  await click('#prefs');await click('#gSettings');await click('#connect');await ready();
  assert.equal((await commands('gConfigure')).length,0);
  assert.equal((await commands('gRead')).length,0);
  assert.equal(await page.locator('.gChoice').count(),3);
  assert.equal(await page.locator('.gChoice input').nth(0).isChecked(),true);
  await page.locator('.gChoice input').nth(1).check();
  await click('#gApply');await ready();await click('#settings [data-close]');
  assert.deepEqual((await commands('gRead')).map(x=>x.calendarId),['first@example.test','work@example.test']);
  const [a,b]=await page.evaluate(()=>remote);
  assert.notEqual(a.id,b.id);assert.equal(a.cat,'google');assert.match(b.cat,/^google_[0-9a-f]{32}$/);
  assert.equal(await page.evaluate(()=>catOf(remote[1].cat).color),'#889922');
  const row='#top .block[data-id="'+b.id+'"]';
  await click(row);await page.fill('#name','Рабочая запись');await click('#save');
  await page.waitForSelector('#edit',{state:'hidden'});
  const writes=await commands('gWrite');
  assert.equal(writes.length,1);assert.equal(writes[0].calendarId,'work@example.test');
  assert.equal(writes[0].connectionId,'first');assert.equal(writes[0].create,false);
  assert.equal(await page.evaluate(()=>remote.find(x=>x.cat==='google').title),a.title);
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(backupData())),/example.test|Рабочая запись|google_/);
  await page.reload();await ready();
  assert.equal(await page.locator(row).innerText(),'Рабочая запись');
  assert.equal((await commands('gRead')).length,2);
  await click(row);await click('#del');await click('#yes');await page.locator('#edit').waitFor({state:'hidden'});await ready();
  assert.equal((await commands('gDelete'))[0].calendarId,'work@example.test');
  assert.equal(await page.evaluate(()=>remote.length),1);
  await page.evaluate(()=>{window.delay=true;readGoogle()});
  await click('#cloud');await click('#disconnect');await click('#yes');
  await page.waitForFunction(()=>!connected&&!gBusy);
  await page.evaluate(()=>sessionStorage.setItem('next','second'));
  await click('#cloud');await click('#connect');await ready();
  assert.equal(await page.evaluate(()=>remote.length),0);
  assert.equal(await page.evaluate(()=>googleCategories.length),0);
  assert.equal(await page.locator('.gChoice input').nth(1).isChecked(),false);
  assert.equal(await page.evaluate(()=>connectionId),'second');
  assert.equal(await page.isVisible('#gPersonal'),false);
  await page.locator('.gChoice input').nth(1).check();
  await click('#gApply');await ready();
  const saved=await page.evaluate(()=>storedCalendars());
  await page.evaluate(async()=>{window.personal=true;window.cancelAuth=true;sessionStorage.setItem('next','private');await googleRequest('gStatus')});
  await click('#cloud');await click('#gPersonal');await ready();
  assert.equal(await page.evaluate(()=>connectionId),'second');
  assert.deepEqual(await page.evaluate(()=>storedCalendars()),saved);
  await page.evaluate(()=>window.cancelAuth=false);
  await click('#gPersonal');await ready();
  assert.equal(await page.evaluate(()=>connectionId),'private');
  assert.equal(await page.isVisible('#gPersonal'),false);
  assert.deepEqual(await page.evaluate(()=>storedCalendars()),saved);
  assert.equal(await page.locator('.gChoice input:checked').count(),2);
  await page.reload();await ready();
  assert.equal(await page.evaluate(()=>googleCategories.length),2);
  const setup=await browser.newPage();
  setup.setDefaultTimeout(4000);
  setup.on('pageerror',e=>errors.push(e.message));
  await setup.addInitScript(()=>{
   if(window!==top)return;
   let reply,configured=false;
   window.messages=[];
   window.chrome.webview={
    addEventListener:(name,fn)=>reply=fn,
    postMessage:({cmd,requestId})=>{
     window.messages.push(cmd);
     if(cmd==='gConfigure')configured=true;
     setTimeout(()=>reply({data:{cmd,requestId,configured,bundled:false,connected:false,connectionId:''}}),5)
    }
   }
  });
  await setup.goto(addr);
  await setup.click('#cloud');
  await setup.click('#gSetup summary');
  assert.equal(await setup.isVisible('#connect'),false);
  await setup.click('#gConfigure');
  await setup.waitForSelector('#connect');
  assert.equal(await setup.isVisible('#gSetup'),false);
  assert.deepEqual(await setup.evaluate(()=>window.messages),['seed','gStatus','gConfigure']);
  assert.deepEqual(errors,[]);
  console.log('Google: login, selective reads, duplicate event IDs, scoped edit/delete, backup isolation, reload and account switch passed');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
