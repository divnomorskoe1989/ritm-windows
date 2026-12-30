const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
const addr=require('url').pathToFileURL(require('path').resolve('app.html')).href;
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true});try{
const p=await browser.newPage({viewport:{width:1370,height:855}});p.setDefaultTimeout(2800);
p.on('pageerror',e=>{console.log('ERROR',e);process.exitCode=1});
p.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,200))});
const ev=fn=>p.evaluate(fn),click=s=>p.click(s),input=(i,t)=>p.fill(i,t),get=()=>ev(()=>db.tasks),wait=()=>p.waitForTimeout(100);
const f=p.frameLocator('#mindFrame'),item=t=>f.locator('.content').filter({hasText:t}).first(),pick=async t=>{await item(t).locator('.text').click({modifiers:['Control']});await wait()};
const shot=async n=>p.screenshot({path:n+'.png'}),menu=async n=>{await click('.map-item.on .options');await click('[data-act='+n+']')};
const field=k=>'[data-field="'+k+'"]';
try{
await p.goto(addr);await click('#mindBtn');await item('Работа').waitFor();await wait();await shot('first-map');
await pick('Работа');await pick('Встречи');assert.equal(await p.textContent('#mapPlan b'),'2');await click('#mapPlan');await p.waitForSelector('#plan:not([hidden])');
await input(field('title'),'Подготовить отчёт');await input(field('start'),'10:00');await input(field('end'),'11:15');await input(field('notes'),'Материалы');await click('#inOrder');await click('[data-row="1"]');await wait();await shot('plan-map');
assert.equal(await p.inputValue(field('start')),'11:15');await input(field('date'),'2028-01-21');await click(field('all'));await click('#createPlanned');await wait();
let a=await get();assert.equal(a.length,2);assert.equal(a[0].start,600);assert.equal(a[0].end,675);assert.equal(a[0].notes,'Материалы');assert.equal(a[1].date,'2028-01-21');assert.equal(a[1].until,'2028-01-21');assert.equal(a[1].all,true);
assert.equal(await f.locator('.task-link').count(),2);await item('Работа').locator('button').click();assert.equal(await p.inputValue('#name'),'Подготовить отчёт');await click('#goToTask');await click('.slot .check');await wait();
assert.equal((await get())[0].done,true);await click('#mindBtn');await wait();await item('Работа').locator('.task-link.done').waitFor();
await item('Встречи').locator('.text').click();await wait();await p.selectOption('#nodeStatus','true');await wait();assert.equal((await get())[1].done,true);
await p.selectOption('#nodeStatus','false');await wait();assert.equal((await get())[1].done,false);
await click('#mapPlan');await p.waitForSelector('#edit[open]');await click('#backToMind');await wait();assert.equal((await get()).length,2);
console.log('Ctrl selection, separate drafts, scheduling, links, status both ways passed');
await menu('remove');assert.equal(await p.locator('#pendingTasks div').count(),1);await shot('remove-map');await click('#removeMap [autofocus]');assert.equal((await get()).length,2);
await menu('copy');assert.equal(await p.locator('.map-item').count(),2);await wait();assert.equal(await f.locator('.task-link').count(),0);
await menu('rename');await input('#mapTitle','Мозговой штурм');await click('#mapTitleConfirm');await menu('pin');
await input('#mapSearch','штурм');assert.equal(await p.locator('.map-item').count(),1);await input('#mapSearch','');await click('#newMind');await input('#mapTitle','Проект');await click('#mapTitleConfirm');await wait();await item('Проект').locator('.text').click();
await p.keyboard.press('Tab');await p.keyboard.insertText('Тест задачи');await p.keyboard.press('Enter');await wait();
await p.reload();await click('#mindBtn');await item('Тест задачи').waitFor();assert.equal(await p.locator('.map-item').count(),3);
const down=p.waitForEvent('download');await menu('download');const d=await down;assert.ok(d.suggestedFilename().endsWith('.mymind'));await p.setInputFiles('#mapFile',{name:'Загрузка.mymind',mimeType:'application/json',buffer:fs.readFileSync(await d.path())});await wait();assert.equal(await p.locator('.map-item').count(),4);await item('Тест задачи').waitFor();
console.log('map create, copy, rename, search, pin, autosave, .mymind roundtrip passed');
await p.locator('.choose-map').filter({hasText:'Моя неделя'}).click();await wait();await menu('remove');
const original=await ev(()=>structuredClone(db));await click('#removeTasks');await wait();assert.equal((await get()).length,1);assert.ok((await get())[0].done);assert.ok(!(await get())[0].mapRef);
assert.ok(await ev(()=>db.trash.length===1&&!db.trash[0].mapRef));
await click('#listBtn');await click('[data-view="trash"]');await click('[data-restore]');assert.equal((await get()).length,2);
assert.ok(await ev(()=>db.trash.length===0&&db.tasks.every(t=>!t.mapRef)));
await p.evaluate(old=>localStorage.setItem('ritm.1',JSON.stringify(old)),original);await p.reload();await click('#mindBtn');await wait();await menu('remove');await click('#keepTasks');assert.equal((await get()).length,2);assert.ok((await get()).every(x=>!x.mapRef));console.log('cancel, delete unfinished only, keep all passed');
// Start on another map with the same topic IDs. Only the original contains a live link.
await ev(()=>{
 const branch={id:'branch',text:'Этапы',collapsed:true,children:[{id:'target',text:'Согласовать'}]};
 const root={id:'root',text:'Запуск',layout:'map',children:Array.from({length:35},(_,i)=>({id:'s'+i,text:'Согласовать'})).concat(branch)};
 const map={id:uid(),name:'План запуска',updated:Date.now(),root};
 const copy={...structuredClone(map),name:'Копия',id:uid()};
 db.mind={current:copy.id,maps:[copy,map]};
 const t={title:'Согласовать',date:today(),until:today(),start:605,end:620,cat:'c0',done:false,all:false};
 db.tasks=[{...t,id:'local',mapRef:{map:map.id,node:'target',last:false}},
  {...t,id:'meeting',meeting:true,all:true,mapRef:{map:map.id,node:'s0',last:false}},
  {...t,id:'other',start:650,end:680}];save()
});
await p.reload();
const linked='.block[data-id=local]',target=f.locator('.picked .content').filter({hasText:'Согласовать'});
assert.equal(await p.locator('.block .map-link').count(),2);
await click(linked+' .map-link');await target.waitFor();
assert.equal(await target.getAttribute('data-id'),'target');
assert.equal(await p.textContent('#mapName span'),'План запуска');
assert.ok(await target.evaluate(el=>el.getAnimations().length>0));
assert.ok(await ev(()=>!drag&&!editing&&!$('edit').open));
await target.locator('.task-link').click();
await input('#name','Обзор <A> & "B"');await click('#save');
const selected=f.locator('.content[data-id=target]');
await selected.getByText('Обзор <A> & "B"',{exact:true}).waitFor();
await selected.locator('.text').dblclick();await p.keyboard.insertText('Черновик');await p.keyboard.press('Escape');
await wait();assert.equal((await get())[0].title,'Обзор <A> & "B"');
await selected.locator('.text').dblclick();await p.keyboard.insertText('Запустить');await p.keyboard.press('Enter');
await p.waitForFunction(()=>db.tasks[0].title==='Запустить');
await p.keyboard.press('Control+z');await p.waitForFunction(()=>db.tasks[0].title==='Обзор <A> & "B"');
await p.keyboard.press('Control+y');await p.waitForFunction(()=>db.tasks[0].title==='Запустить');
await selected.locator('.task-link').click();await click('#goToTask');
assert.ok(await p.locator(linked).evaluate(el=>el.getAnimations().length>0));
await click('.allslot .map-link');await f.locator('.picked .content[data-id=s0]').waitFor();
assert.equal(await p.textContent('#mapPlan span'),'Открыть встречу');
await click('#mapPlan');await input('#name','Показ макетов');await click('#save');
const meeting=f.locator('.content[data-id=s0]');
await meeting.getByText('Показ макетов',{exact:true}).waitFor();
await meeting.locator('.text').dblclick();await p.keyboard.insertText('Показ проекта');
await click('#calBtn');await p.locator('.allslot .btitle').filter({hasText:'Показ проекта'}).waitFor();
assert.equal((await get())[1].meeting,true);
await click('#listBtn');await click('[data-view=map]');
assert.equal(await p.locator('#agenda .map-link').count(),2);
await click('#agenda [data-id=local] .map-link');
await f.locator('.picked .content[data-id=target]').waitFor();
await p.keyboard.press('Delete');await selected.waitFor({state:'hidden'});
await click('#calBtn');assert.equal(await p.locator(linked+' .map-link').count(),0);
assert.equal((await get())[0].title,'Запустить');
console.log('Direct links, collapsed branch, duplicate names, title sync, undo and stale link OK');
}catch(e){await shot('failed');throw e}
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
