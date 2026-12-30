const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
 const p=await browser.newPage({viewport:{width:1300,height:795}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(3600);
 const click=s=>p.locator(s).click(),ev=fn=>p.evaluate(fn),fill=(id,v)=>p.fill('#'+id,v);
 await p.addInitScript(()=>{const RealDate=Date;window.now=new Date(2026,11,29,10,5,0).getTime();window.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[window.now]))}static now(){return window.now}}});
 await p.addInitScript(()=>{
  const start=AudioBufferSourceNode.prototype.start;
  window.started=[];window.offsets=[];
  AudioBufferSourceNode.prototype.start=function(...args){
   window.offsets.push(args[1]);window.started.push([this.loop,Math.round(this.buffer.duration*100)/100,this.buffer.getChannelData(0).some(v=>Math.abs(v)>.001)]);
   return start.apply(this,args)
  };
 });
 const waitForSound=n=>p.waitForFunction(count=>window.started.length>=count,n);
 await p.goto(addr);
 await ev(()=>{
  const a=key(new Date(Date.now())),b=addDays(a,1);
  db.tasks=[['a','Обсудить план запуска',600,660],['b','Подготовить презентацию',675,750],['c','Встреча с командой',780,825],['d','Проверить макеты',900,960],['e','Уточнить сроки',555,585],['f','Отправить смету',615,680]].map(([id,title,start,end],i)=>({id,title,date:i>=4?b:a,until:i>=4?b:a,cat:i===1?'c1':'c0',notes:i===1?'Показать два варианта обложки и обновлённый план проекта.\n- [x] Согласовать структуру\n- [ ] Добавить примеры':'',all:false,done:false,start,end}));
  db.cats[0].name='Проекты';db.cats.push({id:'c1',name:'Дизайн',color:'#9b71cf'});
  db.settings.sound=false;save();render()
 });
 await click('#pomBtn');await click('#fcDayTab');
 await click('#fcSound');await click('#fsWork');await click('[data-ambient="rain"]');await click('[data-alarm="gong"]');
 await click('#fsRest');await click('[data-ambient="surf"]');await click('[data-alarm="bell"]');
 if(process.argv.includes('--preview'))await p.screenshot({path:'focus-sounds.png'});
 await click('#fsSave');
 assert.deepEqual(await ev(()=>window.started),[]);
 assert.equal(await p.locator('.fdEvent').count(),5);
 await click('[data-fd-id="a"]');assert.equal(await ev(()=>db.timer.deadline),0);
 await click('#fcToggle');await waitForSound(1);await ev(()=>{window.now+=120000;renderTimer()});
 await click('[data-fd-id="b"]');
 assert.equal(await p.innerText('#fcTime'),'13:00');
 assert.equal(await ev(()=>focusClock.taskTotals('a').ms),120000);
 await ev(()=>{window.now+=60000;renderTimer()});
 await click('#fcToggle');await click('#fcTaskTab');
 assert.deepEqual(await ev(()=>window.started),[[true,180,true]]);
 assert.equal(await ev(()=>$('fcSound').classList.contains('fsOn')),false);
 assert.equal(await p.inputValue('#fnText'),'Показать два варианта обложки и обновлённый план проекта.');
 await fill('fnAdd','Проверить цифры');await p.press('#fnAdd','Enter');
 await p.locator('.fnItem input').nth(1).click();
 await fill('fnText','Подготовить два варианта обложки и обновлённый план проекта.');
 await click('#fcChoose');await p.fill('#fcSearch','Обсудить');await click('[data-choice="a"]');
 assert.equal(await p.innerText('#fcTime'),'12:00');
 assert.equal(await ev(()=>db.timer.paused),true);
 await click('#fcDayTab');await click('[data-fd-id="b"]');
 assert.equal(await p.getAttribute('[data-fd-id="b"]','aria-pressed'),'true');
 if(process.argv.includes('--preview'))await p.screenshot({path:'focus-calendar.png'});
 await click('#fcTaskTab');
 assert.equal(await p.locator('.fnItem').count(),3);
 assert.equal(await p.locator('.fnItem input:checked').count(),2);
 if(process.argv.includes('--preview'))await p.screenshot({path:'focus-task.png'});
 await click('#fcDial');await fill('fc-work','2');await click('#fcForm .primary');assert(await p.isVisible('#fcWarn'));
 await fill('fc-work','10'); await fill('fc-rest','3'); await fill('fc-long','12');await fill('fc-cycle','2');await click('#fcForm .primary');
 assert.equal(await p.innerText('#fcTime'),'07:00');
 await click('#fcToggle');await ev(()=>{window.now+=420000;renderTimer()});
 assert.deepEqual(await ev(()=>window.started.at(-1)),[false,3.8,true]);
 assert.equal(await ev(()=>$('fcSound').classList.contains('fsOn')),false);
 assert.deepEqual(await ev(()=>[db.timer.phase,db.timer.deadline,db.timer.total,focusClock.taskTotals('a'),focusClock.taskTotals('b')]),['rest',0,180000,{ms:120000,pomos:1},{ms:480000,pomos:1}]);
 await click('#fcToggle');await waitForSound(4);await ev(()=>{window.now+=180000;renderTimer()});
 assert.deepEqual(await ev(()=>window.started.slice(-2)),[[true,180,true],[false,2.15,true]]);
 assert.equal(await ev(()=>$('fcSound').classList.contains('fsOn')),false);
 assert.deepEqual(await ev(()=>[db.timer.phase,db.timer.deadline]),['work',0]);
 await click('#fcToggle');await ev(()=>{window.now+=600000;renderTimer()});
 assert.deepEqual(await ev(()=>[db.timer.phase,db.timer.deadline,db.timer.total]),['long',0,720000]);
 await click('#fnDone');await click('#fcDayTab');assert.equal(await p.locator('details[data-fd-group="done"] [data-fd-id="b"]').count(),1);
 await click('#calBtn');assert(await p.isVisible('#timeline'));
 await p.reload();await click('#pomBtn');await click('#fcTaskTab');
 assert.deepEqual(await ev(()=>[db.settings.focusAmbient,db.settings.restAmbient,db.settings.focusAlarm,db.settings.restAlarm]),['rain','surf','gong','bell']);
 assert.equal(await p.locator('.fnItem input:checked').count(),2);
 assert.equal(await p.innerText('#fcCount'),'2 помодоро');
 await click('#fcSound');
 await click('#fsWork');
 for(const [name,duration] of [['city',172],['hang',165]]){
  await click('[data-ambient="'+name+'"]');
  if(name==='hang'&&process.argv.includes('--preview'))await p.screenshot({path:'focus-sounds.png'});
  const before=await ev(()=>window.started.length);
  await click('#fsAmbientPreview');await waitForSound(before+1);
  const [loop,seconds,sound]=await ev(()=>window.started.at(-1));
  assert(!loop&&sound&&Math.abs(seconds-duration)<.03,JSON.stringify([loop,seconds,sound]));
  assert.equal(await ev(()=>window.offsets.at(-1)),0);
 }
 await click('#fsSave');
 await ev(()=>{db.timer=null;renderTimer()});
 await click('#fcToggle');await waitForSound(3);
 assert.equal(await ev(()=>window.started.at(-1)[0]),true);
 await ev(()=>{window.now+=192000;renderTimer()});
 await click('#fcToggle');await click('#fcToggle');await waitForSound(4);
 assert(Math.abs(await ev(()=>window.offsets.at(-1))-27)<.04);
 await click('#fcToggle');
 await ev(()=>{db.settings.focusAmbient='street';save()});
 await p.reload();await click('#pomBtn');await click('#fcSound');await click('#fsWork');
 assert.equal(await p.getAttribute('[data-ambient="hang"]','aria-pressed'),'true');
 await click('[data-ambient="city"]');
 await ev(()=>{$('fsAmbientPreview').click();$('fsAmbientPreview').click()});
 await click('[data-ambient="hang"]');await click('#fsAmbientPreview');await waitForSound(1);
 assert.equal(await ev(()=>window.started.length),1);
 await click('#fsCancel');
 await p.setViewportSize({width:750,height:490});await click('#fcDayTab');
 assert(await ev(()=>document.querySelector('.fcCenter').scrollWidth<=document.querySelector('.fcCenter').clientWidth));
 if(process.argv.includes('--preview'))await p.screenshot({path:'focus-small.png'});
 await click('#listBtn');assert(await p.isVisible('#agenda'));await click('#pomBtn');await click('#mindBtn');assert(await ev(()=>mindUI.active));
 assert.deepEqual(errors,[]);console.log('Focus: switching, pause, interval editing, day limits, manual breaks, notes, checklist, counters, navigation and reload OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
