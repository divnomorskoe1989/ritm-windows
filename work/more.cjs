const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
const addr=require('url').pathToFileURL(require('path').resolve('app.html')).href;
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true});try{
const p=await browser.newPage({viewport:{width:853,height:780}});p.setDefaultTimeout(3000);
p.on('pageerror',e=>{console.error(e);process.exitCode=1});
const ev=fn=>p.evaluate(fn),click=s=>p.click(s),wait=()=>p.waitForTimeout(100);
const f=p.frameLocator('#mindFrame'),item=t=>f.locator('.content').filter({hasText:t}).first(),pick=async t=>{await item(t).locator('.text').click({modifiers:['Control']});await wait()};
await p.goto(addr);await click('#mindBtn');await item('Работа').waitFor();await wait();
await pick('Работа');await pick('Идеи');await click('#mapPlan');await wait();await p.screenshot({path:'narrow.png'});await click('#createPlanned');await wait();await item('Идеи').locator('.text').click();await wait();
await p.selectOption('#nodeStatus','true');await wait();await p.selectOption('#nodeStatus','none');await wait();
assert.equal(await ev(()=>db.tasks[1].done),false);assert.equal(await p.inputValue('#nodeStatus'),'none');
await click('#calBtn');await click('#mindBtn');await wait();assert.equal(await p.inputValue('#nodeStatus'),'none');
await item('Моя неделя').locator('.text').click();await wait();await p.selectOption('#nodeStatus','computed');await wait();await click('#mapPlan');await click('#createPlanned');await wait();assert.equal(await ev(()=>db.tasks[2].done),false);
await item('Работа').locator('.text').click();await wait();await p.selectOption('#nodeStatus','true');await wait();assert.equal(await ev(()=>db.tasks[2].done),true);
await click('#listBtn');await click('[data-view=done]');await p.locator('#agenda .item').filter({hasText:'Работа'}).locator('.check').click();assert.equal(await ev(()=>db.tasks[2].done),false);
await click('#mindBtn');await wait();await item('Моя неделя').locator('.text').click();await wait();assert.equal(await p.inputValue('#nodeStatus'),'computed');
console.log('no-status and derived status, change from calendar passed');
await ev(()=>{db.tasks.push({...db.tasks[0],id:uid(),title:'Другая задача',mapRef:undefined});save()});
await click('.map-item.on .options');await click('[data-act=remove]');await wait();assert.equal(await p.locator('#pendingTasks div').count(),3);await click('#removeTasks');assert.equal(await ev(()=>db.tasks.length),1);assert.equal(await ev(()=>db.tasks[0].title),'Другая задача');await p.reload();await click('#mindBtn');await p.waitForSelector('#mapEmpty:not([hidden])');await click('#emptyCreate');await p.fill('#mapTitle','Новый проект');await click('#mapTitleConfirm');await item('Новый проект').waitFor();
console.log('unrelated task retained and empty library recovery passed');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
