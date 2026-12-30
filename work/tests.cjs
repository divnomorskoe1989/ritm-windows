const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
const addr=require('url').pathToFileURL(require('path').resolve('app.html')).href;
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true});try{
const p=await browser.newPage({viewport:{width:1350,height:850}});p.setDefaultTimeout(2800);
p.on('pageerror',e=>{console.log('ERROR',e);process.exitCode=1});
const ev=fn=>p.evaluate(fn),click=s=>p.click(s),input=(i,t)=>p.fill(i,t),get=()=>ev(()=>db.tasks[0]);
await p.goto(addr);await ev(()=>$('timeline').scrollTop=7*db.zoom);
let c=await p.locator('.slot').first().boundingBox(),x=c.x+32,y=c.y+9*60+2;
async function drag(x,y,x2,y2){await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x2,y2,{steps:10});await p.mouse.up()}
await drag(x,y,x,y+60);assert.equal(await p.inputValue('#start'),'09:00');assert.equal(await p.inputValue('#end'),'10:00');
await input('#name','Проверка <script>');await click('#save');assert.equal((await get()).start,540);await drag(x,y+15,x+c.width,y+45);assert.equal((await get()).start,570);assert.equal((await get()).date,await ev(()=>dates[1]));
let h=await p.locator('.handle').boundingBox();await drag(h.x+9,h.y+3,h.x+9,h.y+33);assert.equal((await get()).end,660);
await click('.check');assert.equal((await get()).done,true);await click('.check');await click('.block');assert.ok(await ev(()=>$('edit').open));await click('#focusNow');assert.ok(await ev(()=>db.timer.deadline>Date.now()));await click('#fcToggle');assert.ok(await ev(()=>db.timer.paused));await p.reload();assert.equal((await get()).start,570);assert.ok(await ev(()=>db.timer.paused));console.log('drag, move, resize, completion, editor, focus, pause and reload OK');
await click('#next');assert.ok(await ev(()=>dates[0]===addDays(monday(today()),7)));await click('#today');assert.ok(await ev(()=>dates[0]===monday(today())&&weekday(dates[6])===6));await p.selectOption('#modes','1');assert.equal(await p.locator('.slot').count(),1);await p.selectOption('#modes','7');
await click('#newCat');await input('#catName','Тест');await click('#colors button:nth-child(3)');await click('#catForm .primary');await click('.allslot');await input('#name','Каждый год');await click('#annual');await p.selectOption('#category',{label:'Тест'});await click('#save');assert.equal(await p.locator('.allslot .block').count(),1);
await click('.category:nth-child(2) button:first-child');assert.equal(await p.locator('.allslot .block').count(),0);await click('#showAll');await ev(()=>navigate((+db.tasks[1].date.slice(0,4)+1)+db.tasks[1].date.slice(4)));assert.equal(await p.locator('.allslot .block').count(),1);await click('#today');await click('#listBtn');assert.equal(await p.locator('#agenda .item').count(),2);await click('#calBtn');
await click('#prefs');await input('#work','20');await p.selectOption('#first','mon');await click('#config .primary');assert.equal(await ev(()=>db.timer.total),1200000);assert.ok(await ev(()=>weekday(dates[0])===0));console.log('date navigation, all-day, annual, categories, list and settings OK');
await click('#prefs');let dl=p.waitForEvent('download');await click('#export');let file=await (await dl).path();await click('#config [data-close]');await click('.allslot .block');await click('#del');await click('#yes');assert.equal(await ev(()=>db.tasks.length),1);await click('#prefs');await p.setInputFiles('#restore',file);await click('#yes');assert.equal(await ev(()=>db.tasks.length),2);console.log('delete + backup restore OK');
await ev(()=>{db.timer.paused=false;db.timer.deadline=Date.now()-1;renderTimer()});assert.equal(await ev(()=>db.log.length),1);assert.equal(await ev(()=>db.timer.phase),'rest');
// Exercise the actual pointer handlers across the Dec/Jan week, including a legacy profile.
await p.clock.setFixedTime(new Date(2026,11,30,10));
await ev(()=>{
 const data=empty();
 data.settings.first='rolling';
 data.cats.push({id:'red',name:'Работа',color:'#e04b39'});
 data.tasks=[
  {id:'plan',title:'План на день',cat:'red',date:'2026-12-30',until:'2026-12-30',all:true,start:540,end:570},
  {id:'trip',title:'Командировка',cat:'c0',date:'2026-12-28',until:'2026-12-29',all:true,start:540,end:570},
  {id:'call',title:'Видеозвонок',cat:'c0',date:'2026-12-29',until:'2026-12-29',all:false,start:637,end:702}
 ];
 localStorage.setItem(storageKey,JSON.stringify(data))
});
await p.reload();
const week=['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03'];
const days=()=>p.locator('.head .day').evaluateAll(nodes=>nodes.map(el=>el.dataset.day));
assert.deepEqual(await days(),week);
await click('#next');assert.equal((await days())[0],'2027-01-04');
await click('#prev');assert.deepEqual(await days(),week);
await click('#mini [data-date="2027-01-03"]');assert.deepEqual(await days(),week);
await click('#today');await p.selectOption('#modes','5');assert.deepEqual(await days(),week.slice(2));
await p.selectOption('#modes','1');assert.deepEqual(await days(),[week[2]]);
await p.selectOption('#modes','7');assert.deepEqual(await days(),week);
const box=selector=>p.locator(selector).boundingBox();
const card=id=>box('.block[data-id="'+id+'"]');
const drop=async (from,to,dy=0)=>drag(from.x+36,from.y+9,to.x+to.width/2,from.y+9+dy);
const friday=await box('.allslot[data-date="2027-01-01"]');
async function checkColor(color){
 const actual=await ev(()=>{
  const ghost=document.querySelector('.ghost'),target=document.querySelector('.dropTarget');
  const expected=document.createElement('div');
  expected.style.backgroundColor='color-mix(in srgb,'+drag.card.style.getPropertyValue('--c')+' 14%,white)';
  document.body.append(expected);
  const matches=getComputedStyle(target).backgroundColor===getComputedStyle(expected).backgroundColor;
  expected.remove();
  return [ghost.style.getPropertyValue('--c'),target.style.getPropertyValue('--dropColor'),matches]
 });
 assert.deepEqual(actual,[color,color,true])
}
const topCard=await card('plan');
await p.mouse.move(topCard.x+42,topCard.y+10);await p.mouse.down();
await p.mouse.move(friday.x+45,friday.y+10,{steps:10});
await checkColor('#e04b39');
if(process.argv.includes('--preview'))await p.screenshot({path:'drag-all-day.png'});
await p.mouse.up();
assert.equal((await get()).date,week[4]);
assert.equal(await ev(()=>$('edit').open),false);
await drop(await box('.allslot[data-date="2026-12-29"] .block'),friday);
assert.deepEqual(await ev(()=>[db.tasks[1].date,db.tasks[1].until]),week.slice(3,5));
const call=await card('call'),cx=call.x+40,cy=call.y+12,fx=friday.x+friday.width/2;
await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(fx,cy,{steps:10});
assert.match(await p.innerText('.dropTarget .ghost'),/10:37 – 11:42.*Видеозвонок/s);
await checkColor('#637ee4');
if(process.argv.includes('--preview'))await p.screenshot({path:'drag-preview.png'});
await p.keyboard.press('Escape');await p.mouse.up();
await drag(cx,cy,20,20);
assert.equal(await ev(()=>db.tasks[2].date),week[1]);
assert.equal(await p.locator('.ghost,.dragSource,.dropTarget,dialog[open]').count(),0);
await drag(cx,cy,fx,cy);
await p.reload();
assert.deepEqual(await ev(()=>{const t=db.tasks[2];return [t.date,t.until,t.start,t.end]}),[week[4],week[4],637,702]);
const plan=await card('plan'),mondaySlot=await box('.slot[data-date="2026-12-28"]');
await p.mouse.move(plan.x+35,plan.y+8);await p.mouse.down();
await p.mouse.move(mondaySlot.x+50,mondaySlot.y+601,{steps:10});
await checkColor('#e04b39');
if(process.argv.includes('--preview'))await p.screenshot({path:'drag-from-top.png'});
await p.mouse.up();
assert.deepEqual(await ev(()=>{const t=db.tasks[0];return [t.date,t.all,t.start,t.end]}),[week[0],false,600,630]);
const timed=await card('plan');
await drag(timed.x+40,timed.y+9,fx,friday.y+10);
assert.deepEqual(await ev(()=>[db.tasks[0].date,db.tasks[0].all]),[week[4],true]);
await ev(()=>{
 db.tasks.push({...db.tasks[0],id:'annual',annual:true,date:'2021-12-30',until:'2021-12-30'});
 render()
});
await drop(await card('annual'),friday);
await click('#ask [data-close]');
assert.equal(await ev(()=>db.tasks.at(-1).date),'2021-12-30');
await drop(await card('annual'),friday);await click('#yes');
assert.equal(await ev(()=>db.tasks.at(-1).date),'2022-01-01');
const miniDay=await box('#mini [data-date="2027-01-06"]');
const last=await card('call');
await drag(last.x+36,last.y+8,miniDay.x+10,miniDay.y+10);
assert.deepEqual(await ev(()=>[db.tasks[2].date,db.tasks[2].start,db.tasks[2].end]),['2027-01-06',637,702]);
// Keep the pointer down while the original cell is replaced, including across New Year.
const timeline=await box('#timeline'),right=timeline.x+timeline.width-2,left=timeline.x+3;
const edge=async (id,to)=>{
 const b=await card(id),y=b.y+10;
 await p.mouse.move(b.x+35,y);await p.mouse.down();
 await p.mouse.move(to,y,{steps:10});
 return y
};
const weekStarts=date=>p.waitForFunction(date=>dates[0]===date,date);
const topY=await edge('plan',right);
await p.locator('.weekHint').waitFor();
await weekStarts('2027-01-04');
assert.equal(await ev(()=>db.tasks[0].date),week[4]);
await p.mouse.move(mondaySlot.x+50,topY);
await checkColor('#e04b39');
await p.mouse.up();
assert.deepEqual(await ev(()=>[db.tasks[0].date,db.tasks[0].all]),['2027-01-04',true]);
const callY=await edge('call',left);
await weekStarts(week[0]);
await p.mouse.move(fx,callY);
await checkColor('#637ee4');
await p.mouse.up();
assert.deepEqual(await ev(()=>[db.tasks[2].date,db.tasks[2].start,db.tasks[2].end]),[week[4],637,702]);
await edge('call',right);
await weekStarts('2027-01-04');
await weekStarts('2027-01-11');
await p.keyboard.press('Escape');await p.mouse.up();
assert.deepEqual(await days(),week);
assert.equal(await ev(()=>db.tasks[2].date),week[4]);
assert.equal(await p.locator('.weekHint,.dragSource,.dropTarget,.ghost,dialog[open]').count(),0);
const anchor=await edge('call',right);
await p.mouse.move(fx,anchor);
await p.waitForTimeout(650);
assert.deepEqual(await days(),week);
await p.mouse.up();
console.log('Drag across weeks: forward, backward, repeat, hold cancellation and Escape OK');
await click('#prefs');await p.selectOption('#first','rolling');await click('#config .primary');await p.reload();
assert.equal((await days())[0],week[2]);
console.log('Monday week, profile migration, year boundary, drag feedback, cancellation, all-day and multi-day moves OK');
const q=await browser.newPage();q.setDefaultTimeout(3500);q.on('pageerror',e=>{console.error(e);process.exitCode=1});await q.addInitScript(()=>{if(window!==top)return;
 localStorage.setItem('ritm.google.selection', JSON.stringify({connectionId:'test',selected:[{id:'owner',cat:'google'}]}));
 let rows=[],listener;window.chrome.webview={addEventListener:(k,fn)=>listener=fn,postMessage:o=>setTimeout(()=>{
 let r={cmd:o.cmd,requestId:o.requestId,connected:true,connectionId:'test',configured:true,bundled:true};if(o.cmd==='gCalendars')r.calendars=[{id:'owner',name:'Основной',primary:true,color:'#449911'}];if(o.cmd==='gRead')r.events=rows;if(o.cmd==='gWrite'){if(o.create){rows.push({...o.event,etag:'1'})}else{if(o.event.etag!==rows[0].etag)r.error='Конфликт';else rows[0]={...o.event,etag:'2'}}r.event=rows[0]}if(o.cmd==='gDelete')rows=[];listener({data:r});},5)};
});
await q.goto(addr);await q.waitForSelector('#cloud.connected');await q.click('.allslot');await q.fill('#name','Проверка');await q.selectOption('#category','google');await q.click('#save');await q.click('.allslot .block');await q.fill('#name','Правка');await q.click('#save');await q.waitForSelector('#edit',{state:'hidden'});assert.equal(await q.evaluate(()=>remote[0].title),'Правка');
const googleDay=await q.locator('.allslot .block').boundingBox();
const googleDest=await q.locator('.allslot').last().boundingBox();
await q.mouse.move(googleDay.x+40,googleDay.y+10);await q.mouse.down();
await q.mouse.move(googleDest.x+40,googleDest.y+10,{steps:10});await q.mouse.up();
await q.waitForFunction(()=>remote[0].date===dates[6]&&remote[0].until===dates[6]&&remote[0].all);
const googleWeek=await q.evaluate(()=>addDays(dates[0],7));
await q.mouse.move(googleDest.x+40,googleDest.y+10);await q.mouse.down();
await q.mouse.move(q.viewportSize().width-3,googleDest.y+10,{steps:6});
await q.waitForFunction(day=>dates[0]===day&&!reading,googleWeek);
await q.mouse.move(googleDay.x+40,googleDay.y+10);await q.mouse.up();
await q.waitForFunction(day=>!reading&&remote[0]?.date===day&&remote[0].all,googleWeek);
await q.evaluate(()=>remote[0].etag='old');await q.click('.allslot .block');await q.fill('#name','Конфликт версий');await q.click('#save');await q.waitForSelector('#ask');await q.click('#yes');await q.click('#taskform [data-close]');await q.click('.allslot .block');await q.click('#del');await q.click('#yes');await q.waitForSelector('.allslot .block',{state:'detached'});console.log('Google UI simulation read/write/edit/conflict/delete OK');
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
