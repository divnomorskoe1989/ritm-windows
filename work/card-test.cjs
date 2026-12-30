const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').join(__dirname,'app.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
 const p=await browser.newPage({viewport:{width:1270,height:840},offline:true});
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});p.setDefaultTimeout(4500);
 const click=s=>p.locator(s).click(),ev=fn=>p.evaluate(fn),fill=(id,v)=>p.fill('#'+id,v);
 await p.goto(addr);
 await ev(()=>{db.tags=['Дизайн','Обсудить','Финансы'];db.cats.push({id:'c1',name:'Проекты',color:'#318de2'});save();render()});
 await click('#add');await fill('name','Подготовить презентацию');
 await p.selectOption('#category','c1');
 await fill('taskGroup','Запуск проекта');
 await fill('notes','План встречи\nСогласовать сроки\nОбсудить бюджет');
 await ev(()=>$('notes').setSelectionRange(0,12));
 await click('#noteEditor [data-format=bold]');
 await ev(()=>$('notes').setSelectionRange(17,100));
 await click('#noteEditor [data-format=bullet]');
 await click('#noteEditor [data-format=preview]');
 assert.equal(await p.innerText('#nePreview strong'),'План встречи');
 assert.equal(await p.locator('#nePreview li').count(),2);
 await click('#addTaskItem');
 for(const item of ['Собрать примеры','Проверить цифры']){
  await fill('neAdd',item);await p.press('#neAdd','Enter')
 }
 await p.locator('.neItem input').first().check();
 await fill('commentText','Показать оба варианта обложки.');await p.press('#commentText','Control+Enter');
 await click('#tagChoices [data-pick="Дизайн"]');await fill('taskTags','Команда');await p.press('#taskTags','Enter');
 assert(await p.isVisible('#edit'));
 await click('#modeMeeting');
 assert((await p.inputValue('#privateNote')).includes('- [x] Собрать примеры'));
 assert.equal(await p.inputValue('#invitationText'),'');
 assert(!await p.isVisible('#comments'));
 await click('#modeTask');
 await click('#noteEditor [data-format=preview]');
 if(process.argv.includes('--preview'))await p.screenshot({path:'card-demo.png'});
 await click('#save');
 await p.reload();
 await ev(()=>edit(db.tasks[0]));
 assert.equal(await p.inputValue('#taskGroup'),'Запуск проекта');
 assert.equal(await p.locator('#knownGroups option').count(),1);
 assert.equal(await p.locator('#commentList article').count(),1);
 assert.deepEqual(await ev(()=>db.tasks[0].tags),['Дизайн','Команда']);
 assert.equal(await p.locator('.neItem input:checked').count(),1);
 await click('#focusNow');
 assert.equal(await p.locator('.fnItem input:checked').count(),1);
 await p.locator('.fnItem input').nth(1).check();
 await fill('fnText','Заметка изменена в фокусе');
 await click('#calBtn');
 await p.setViewportSize({width:760,height:520});
 await ev(()=>edit(db.tasks[0]));
 assert.equal(await p.inputValue('#notes'),'Заметка изменена в фокусе');
 assert.equal(await p.locator('.neItem input:checked').count(),2);
 assert(await ev(()=>['#edit','.cardGrid','.cardMeta'].every(s=>{const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1})));
 await click('#commentList button');await click('#save');
 assert.equal(await ev(()=>db.tasks[0].comments.length),0);
 await ev(()=>{delete db.tags;save()});await p.reload();await click('#add');
 assert.equal(await p.locator('#tagChoices [data-pick]').count(),2);
 assert.deepEqual(errors,[]);console.log('Card: checklist, preview, tags, comments, groups, meeting toggle, timer and reload OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
