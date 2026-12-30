const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(require('node:path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:940}});
  const errors=[];
  p.setDefaultTimeout(4500);
  p.on('pageerror',e=>errors.push(e.message));
  await p.clock.install();
  await p.addInitScript(()=>{
   if(window!==top)return;
   window.__ritmSmoke=sessionStorage.smoke==='true';
   window.checks=0;
   window.installs=[];
   window.answer={ok:true,available:true,version:'2.0.0',notes:'<b>Новый выпуск</b>\n'+'Я'.repeat(160)};
   let message;
   window.chrome.webview={
    addEventListener:(event,handler)=>message=handler,
    postMessage:msg=>{
     const send=result=>message({data:{...msg,...result}});
     if(msg.cmd==='updateCheck'){
      checks++;
      send(answer)
     }else if(msg.cmd==='updateInstall'){
      installs.push(msg.version);
      window.finishInstall=send
     }else send({connected:false})
    }
   }
  });
  const ev=fn=>p.evaluate(fn),click=s=>p.click(s);
  async function ready(){
   await p.waitForFunction(()=>initDone);
   await p.clock.fastForward(6000)
  }
  await p.goto(url);
  await ready();
  // The calendar has a separate confirmation dialog for meeting updates.
  assert.equal(await p.locator('#updateDialog').count(),1);
  assert.equal(await p.locator('#updateTitle').count(),1);
  await p.waitForSelector('#updateNotice');
  for(const width of [1280,320]){
   await p.setViewportSize({width,height:640});
   const cloud=await p.locator('#cloud').boundingBox(),badge=await p.locator('#updateBadge').boundingBox();
   const note=await p.locator('#updateNotice').boundingBox();
   assert(cloud.x===badge.x&&badge.y+badge.height<cloud.y);
   assert(note.x>badge.x+badge.width&&note.x+note.width<=width&&note.y+note.height<cloud.y);
  }
  await p.setViewportSize({width:1280,height:940});
  assert.equal(await ev(()=>checks),1);
  assert.equal(await ev(()=>installs.length),0);
  await click('#updateDismiss');
  assert(await p.isVisible('#updateBadge'));
  assert(await p.isHidden('#updateNotice'));
  await p.reload();
  await ready();
  assert.equal(await ev(()=>checks),0);
  assert(await p.isVisible('#updateBadge'));
  await p.clock.fastForward(86400000);
  assert.equal(await ev(()=>checks),1);
  assert(await p.isHidden('#updateNotice'));
  await click('#updateBadge');
  assert(await p.isVisible('#releaseDialog'));
  assert.equal(await ev(()=>installs.length),0);
  await click('#updateLater');
  await click('#prefs');
  await p.uncheck('#updateAuto');
  assert(await p.isHidden('#updateDock'));
  await p.reload();
  await ready();
  await p.clock.fastForward(86400000);
  assert.equal(await ev(()=>checks),0);
  await click('#prefs');
  assert(!await p.isChecked('#updateAuto'));
  await ev(()=>answer={ok:false,error:'Нет сети'});
  await click('#updateCheck');
  assert.equal(await p.textContent('#updateStatus'),'Нет сети');
  await ev(()=>answer={ok:true,available:false});
  await click('#updateCheck');
  assert.match(await p.textContent('#updateStatus'),/последняя/);
  await p.reload();
  await ready();
  await click('#prefs');
  await p.fill('#work','25');
  await p.setViewportSize({width:320,height:540});
  await click('#updateCheck');
  await p.waitForSelector('#releaseDialog[open]');
  assert(!await p.locator('#updateNotes b').count());
  assert.match(await p.textContent('#updateNotes'),/^<b>/);
  assert(await ev(()=>['settings','releaseDialog','updateNotes'].every(k=>$(k).scrollWidth<=$(k).clientWidth)));
  await click('#updateInstall');
  assert.match(await p.textContent('#updateProgress'),/сохраните/);
  assert.equal(await ev(()=>installs.length),0);
  await click('#updateLater');
  await click('#config .primary');
  await ev(()=>$('prefs').click());
  await click('#updateView');
  await click('#updateInstall');
  await p.keyboard.press('Escape');
  assert(await p.isVisible('#releaseDialog'));
  assert(await p.isDisabled('#updateInstall'));
  assert(await p.isDisabled('#updateLater'));
  await ev(()=>finishInstall({ok:false,error:'Ошибка загрузки'}));
  assert.equal(await p.textContent('#updateProgress'),'Ошибка загрузки');
  assert(!await p.isDisabled('#updateLater'));
  await click('#updateInstall');
  await ev(()=>finishInstall({ok:true,installing:true}));
  assert.deepEqual(await ev(()=>installs),['2.0.0','2.0.0']);
  assert.match(await p.textContent('#updateProgress'),/Перезапускаем/);
  await ev(()=>{sessionStorage.smoke='true';localStorage.clear()});
  await p.reload();
  await ready();
  assert.equal(await ev(()=>checks),0);
  assert.deepEqual(errors,[]);
  console.log('Update checks, preferences, confirmation, errors, narrow layout and smoke OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
