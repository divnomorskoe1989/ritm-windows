const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').resolve('app.html')).href;
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});try{
const p=await browser.newPage({viewport:{width:1250,height:800}});p.setDefaultTimeout(2800);
p.on('pageerror',e=>{console.log('ERROR',e);process.exitCode=1});
const click=s=>p.locator(s).first().click(), ev=f=>p.evaluate(f);
await p.goto(addr);
await ev(()=>{
 db.cats.push(...['Работа','Путешествия','Проекты','Дом и семья','Спорт','Личное','Учёба'].map((name,i)=>({name,id:'cat'+i,color:['#e66c60','#107d70','#e9a43c','#7f6bca','#5198e2','#476bac','#ad52bf'][i]})));
 db.tags=['Звонки','Важное'];
 db.tasks=['Купить билеты на поезд','Обсудить план на неделю','Тренировка','Созвон с дизайнером','Продлить абонемент','Согласовать смету','Купить лампу','Заказать такси','Подготовить черновик статьи','Забронировать столик на пятницу','Обновить расписание'].map((title,i)=>{
 const start=540+30*i,date=addDays(today(),Math.trunc(i/3));
 return {title,cat:['cat1','c0','cat4','cat0','cat4','cat2','cat3','c0','cat0','cat5','cat6'][i],id:uid(),date,until:date,start,end:start+30,all:false,done:false,tags:i===1?db.tags:i===3?['Звонки']:[]}
 });save();render()
});
await click('#listBtn');await click('#taskNav .taskGroup button[data-manage=filter]');
await p.fill('#filterName','Звонки на неделе');await p.selectOption('#filterDate','week');await p.selectOption('#filterTag','Звонки');await click('#filterForm .primary');assert.equal(await p.locator('#agenda .item').count(),2);
await click('#quickTask');assert.equal(await p.inputValue('#taskTags'),'Звонки');await click('#edit [data-close]');
await click('[data-view=all]');await p.screenshot({path:'list-preview.png'});
await p.fill('#taskSearch','поезд');assert.equal(await p.locator('#agenda .item').count(),1);
await p.fill('#taskSearch','');
await p.locator('[data-view="tag:Звонки"]').hover();await click('[data-manage=tag][data-key="Звонки"]');await p.fill('#tagName','Встречи');await click('#tagForm .primary');
await p.reload();await click('#listBtn');await click('[data-view^="filter:"]');assert.equal(await p.locator('#agenda .item').count(),2);
assert.equal(await ev(()=>db.filters[0].tag),'Встречи');
await click('#agenda .item');await click('#del');await click('#yes');await click('[data-view=trash]');await click('[data-purge]');await click('#ask [data-close]');assert.equal(await ev(()=>db.trash.length),1);
await click('[data-purge]');await click('#yes');assert.equal(await ev(()=>db.trash.length),0);
await click('[data-view=all]');await click('#mindBtn');await click('#calBtn');assert.equal(await p.isVisible('#taskNav'),false);
await p.setViewportSize({width:840,height:630});await click('#listBtn');await click('[data-view=week]');assert.equal(await p.isVisible('#taskNav'),false);await p.screenshot({path:'list-small.png'});
console.log('Custom filter, search, tag rename, purge/cancel, switching and narrow layout OK')
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
