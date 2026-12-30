const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1290,height:910},offline:true});
  p.setDefaultTimeout(4500);
  const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const ev=fn=>p.evaluate(fn),click=s=>p.locator(s).click(),count=()=>ev(()=>writes.length);
  const settled=()=>p.waitForFunction(()=>$('gcEditor').open&&!$('sharePanel').hidden&&$('sharePanel').getAttribute('aria-busy')==='false');
  const ready=()=>p.waitForFunction(()=>initDone&&catalogReady&&!reading&&!gBusy);
  const preview=async name=>{if(process.argv.includes('--preview'))await p.screenshot({path:name+'.png'})};
  await p.addInitScript(()=>{
   if(window!==top)return;
   const self='owner@example.test';
   const cal={summary:'Рабочий календарь',name:'Рабочий календарь',etag:'v1',id:self,primary:true,canEditShared:true,color:'#168b7a',timeZone:'Europe/Moscow',selected:true};
   let reply,permitted=false;
   const rule=(type,value,role,locked=false)=>({id:type==='default'?'default':type+':'+value,etag:'old',type,value,role,locked});
   window.rules=[{...rule('user',self,'owner',true),self:true},rule('default','','reader'),rule('user','editor@example.test','writer'),rule('group','team@example.test','freeBusyReader')];
   window.writes=[];
   window.chrome.webview={
    addEventListener:(name,fn)=>reply=fn,
    postMessage:msg=>{
     if(!msg.cmd)return;
     const r={cmd:msg.cmd,requestId:msg.requestId,bundled:true,configured:true,connected:true,connectionId:'test1',canManage:true};
     if(msg.cmd==='gSharingConnect'){
      if(window.deny)r.error='Вход отменён';else permitted=true
     }
     r.canShare=permitted;
     if(msg.cmd==='gCalendars')r.calendars=[cal];
     if(msg.cmd==='gRead')r.events=[];
     if(msg.cmd==='gCalendarAccess'){
      if(window.noRead)r.error='Нет сети';
      r.rules=structuredClone(rules);r.editable=permitted;r.dataOwner=self
     }
     if(msg.cmd==='gAclWrite'){
      writes.push(msg);
      const old=rules.find(x=>x.id===msg.rule.id);
      if(!permitted||msg.connectionId!=='test1'||msg.calendarId!==self||!msg.confirmed||old?.locked)r.error='Недопустимый запрос';
      else if(window.failAt===writes.length)r.error='Права изменились';
      else if(window.lag){} // Accepted but not reflected on re-read.
      else if(msg.action==='add')rules.push(rule(msg.rule.type,msg.rule.value,msg.newRole));
      else if(old?.etag!==msg.rule.etag)r.error='Устарело';
      else if(msg.action==='remove')window.rules=rules.filter(x=>x!==old);
      else if(msg.action==='change'){old.role=msg.newRole;old.etag+='!'}
      else r.error='Неизвестный запрос'
     }
     setTimeout(()=>reply({data:r}),8)
    }
   }
  });
  await p.goto(addr);await ready();await click('#cloud');await click('#gAccessAll');await click('#gAuditRows .shareManage');await settled();
  assert(await p.isHidden('#shareForm'));assert(await p.isVisible('#shareAuth'));assert(await p.isHidden('#shareChoice'));
  await ev(()=>window.deny=true);await click('#shareAuth');await settled();assert.match(await p.innerText('#shareMsg'),/отменён/);
  await ev(()=>window.deny=false);await click('#shareAuth');await settled();assert(await p.isVisible('#shareForm'));
  assert.equal(await p.locator('#shareList article').first().locator('button,select').count(),0);
  assert.equal(await p.locator('#shareRole option').count(),5);
  const current=()=>p.inputValue('#shareVisibility');
  const choose=async value=>{await p.selectOption('#shareVisibility',value);await p.waitForSelector('#shareReview')};
  const confirm=async()=>{await click('#srApply');await p.waitForSelector('#shareReview',{state:'hidden'});await settled()};
  const capture=async name=>{if(process.argv.includes('--preview'))await p.locator('#gcEditor').screenshot({path:name+'.png'})};
  assert.equal(await current(),'reader');assert.equal(await p.locator('#shareList').getByText('Все в интернете').count(),0);
  await capture('share-panel');
  const email=async value=>{await p.fill('#shareMail',value);await click('#shareAdd')};
  await email('owner@example.test');assert(!await p.isVisible('#shareReview'));
  await email('editor@example.test');assert(!await p.isVisible('#shareReview'));
  await email('client@example.test');assert(await p.isVisible('#shareReview'));await click('#srCancel');assert.equal(await count(),0);
  await p.selectOption('#shareRole','reader');await click('#shareAdd');assert(!await p.isChecked('#srNotify'));await click('#srApply');await settled();
  assert.deepEqual(await ev(()=>[writes[0].notify,writes[0].action,writes[0].newRole]),[false,'add','reader']);
  const guest=p.locator('#shareList article').filter({hasText:'client@example.test'});
  await guest.locator('select').selectOption('owner');assert.match(await p.innerText('#srNote'),/менять права/);await click('#srCancel');
  assert.equal(await guest.locator('select').inputValue(),'reader');
  await guest.locator('select').selectOption('writer');await click('#srNotify');await click('#srApply');await settled();
  assert.equal(await guest.locator('select').inputValue(),'writer');assert.equal(await ev(()=>writes[1].notify),true);
  await guest.locator('select').selectOption('remove');await confirm();assert.equal(await guest.count(),0);
  await choose('named');assert.match(await p.innerText('#srNote'),/сохранятся/);await confirm();
  assert.equal(await current(),'named');assert.equal(await ev(()=>rules.length),3);
  assert.equal(await p.locator('#shareList button').count(),0);
  await choose('private');await preview('share-confirm');assert.equal(await p.locator('#srRows div').count(),2);await click('#srCancel');
  assert.equal(await count(),4);await ev(()=>window.failAt=6);
  await choose('private');await confirm();assert.match(await p.innerText('#shareMsg'),/1 из 2/);
  assert.equal(await current(),'named');await choose('private');await confirm();
  assert.equal(await current(),'private');assert.equal(await ev(()=>rules.length),1);
  await click('#gcClose');await p.waitForSelector('#gAuditRows [data-access=private]');await click('#gAudit .primary');await p.check('.gChoice input');await click('#gApply');await ready();
  const reopen=async()=>{
   if(await p.isVisible('#gcEditor')){await click('#gcClose');await p.waitForSelector('#gcEditor',{state:'hidden'})}
   await click('#cats [data-cat=google] .more');await settled();
   assert.equal(await p.locator('#gcAccess .shareManage,dialog#sharePanel').count(),0)
  };
  await reopen();
  await capture('share-private');
  assert(!await p.isVisible('#shareMail'));assert(await p.isVisible('#shareVisibility'));
  await click('#sharePeople summary');await p.fill('#shareMail','unfinished');
  assert(await ev(()=>$('gcForm').checkValidity()&&!$('sharePost').checkValidity()));
  await p.fill('#shareMail','');await click('#sharePeople summary');
  assert.deepEqual(await p.locator('#shareVisibility option').evaluateAll(ns=>ns.map(n=>n.value)),['private','freeBusyReader','reader']);
  const before=await count();
  await choose('reader');assert.match(await p.innerText('#srNote'),/Любой человек/);
  assert(await p.isHidden('#srSend'));await click('#srCancel');
  assert.equal(await current(),'private');assert.equal(await count(),before);
  await choose('freeBusyReader');await confirm();
  assert.equal(await current(),'freeBusyReader');
  await choose('reader');await confirm();assert.equal(await current(),'reader');
  for(const [w,action,role] of [[-2,'add','freeBusyReader'],[-1,'change','reader']]){
   const msg=await p.evaluate(w=>writes.at(w),w);
   assert.deepEqual([msg.action,msg.newRole,msg.rule.type,msg.publicConfirmed,msg.notify],[action,role,'default',true,false])
  }
  await choose('private');await click('#srCancel');assert.equal(await current(),'reader');
  await ev(()=>window.lag=true);
  await choose('private');await confirm();
  assert.match(await p.innerText('#shareMsg'),/Google по-прежнему показывает общий доступ/);
  assert.equal(await current(),'reader');
  await ev(()=>window.lag=false);
  await choose('private');await confirm();
  assert.deepEqual(await ev(()=>{const w=writes.at(-1);return [w.action,w.rule.id,w.rule.etag,w.notify,w.confirmed]}),['remove','default','old!',false,true]);
  assert.equal(await current(),'private');assert(await p.isHidden('#shareFoot'));
  await reopen();assert.equal(await current(),'private');
  await click('#sharePeople summary');
  await p.selectOption('#shareTarget','group');await email('project@example.test');await confirm();
  assert.equal(await current(),'named');assert.equal(await ev(()=>writes.at(-1).rule.type),'group');
  const project=p.locator('#shareList article').filter({hasText:'project@example.test'});
  await project.locator('select').selectOption('writer');await confirm();
  assert.equal(await project.locator('select').inputValue(),'writer');
  await ev(()=>rules.push({id:'domain:example.test',type:'domain',role:'reader',value:'example.test',locked:false,etag:'d'}));
  await reopen();await click('#sharePeople summary');assert.equal(await current(),'domain');
  await choose('reader');await confirm();await choose('domain');await confirm();
  assert.equal(await current(),'domain');assert.equal(await ev(()=>writes.at(-1).rule.type),'default');
  await choose('reader');await confirm();await choose('named');assert.equal(await p.locator('#srRows div').count(),2);await confirm();
  assert.equal(await current(),'named');assert.equal(await ev(()=>rules.length),2);assert.equal(await project.count(),1);
  await project.locator('select').selectOption('remove');await confirm();assert.equal(await current(),'private');
  await ev(()=>window.lag=true);await email('pending@example.test');await click('#srApply');await settled();
  assert.match(await p.innerText('#shareMsg'),/изменение пока не видно/);
  await ev(()=>rules.push({id:'group:family',type:'group',role:'owner',value:'family@families.google.com',locked:true,etag:'e'}));
  await click('#shareReload');await settled();
  assert(await p.locator('#shareVisibility option[value=private]').evaluate(option=>option.disabled));
  assert.equal(await p.locator('#shareList button, #shareList select').count(),0);
  await p.setViewportSize({width:340,height:655});
  assert(await ev(()=>['gcBody','sharePanel'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)));
  await p.setViewportSize({width:1290,height:910});
  await ev(()=>window.noRead=true);await reopen();assert(await p.isHidden('#shareForm'));assert.match(await p.innerText('#shareMsg'),/Нет сети/);
  assert.doesNotMatch(await ev(()=>JSON.stringify(localStorage)),/client@example.test|editor@example.test|team@example.test/);
  assert.deepEqual(errors,[]);console.log('Sharing: grant/denial, five roles, notification choice, add, change, revoke, public, private, groups and domain, partial failure, family lock, 340px and offline PASS')
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
