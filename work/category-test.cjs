const {chromium}=require('playwright'),assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').resolve('app.html')).href;
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});try{
const p=await browser.newPage({viewport:{width:1350,height:850}});p.setDefaultTimeout(2800);
p.on('pageerror',e=>{console.log('ERROR',e);process.exitCode=1});
const ev=fn=>p.evaluate(fn),click=s=>p.click(s),input=(i,t)=>p.fill(i,t),get=()=>ev(()=>db.cats[1]);
await p.goto(addr);await click('#newCat');await input('#catName','Маркетинг');await click('#colors button:nth-child(3)');
assert.equal(await p.textContent('#catHex'),'#318DE2');assert.equal(await p.locator('#colors button:nth-child(3)').getAttribute('aria-pressed'),'true');
assert.equal(await p.locator('#dropCat').isVisible(),false);await p.locator('#cat').screenshot({path:'cat-test-new.png'});await click('#catForm .primary');
assert.equal((await get()).color,'#318de2');
await ev(()=>openCat(db.cats[1]));await p.locator('#cat').screenshot({path:'cat-test-edit.png'});
await ev(()=>{const input=document.querySelector('#color');input.value='#aabbcc';input.dispatchEvent(new Event('input',{bubbles:true}))});
assert.equal(await p.textContent('#catHex'),'#AABBCC');assert.equal(await p.locator('#colors [aria-pressed=true]').count(),0);
await click('#catForm .primary');assert.equal((await get()).color,'#aabbcc');
await ev(()=>openCat(db.cats[1]));await click('#dropCat');await p.locator('#ask').screenshot({path:'cat-test-confirm.png'});
assert.equal(await p.textContent('#yes'),'Удалить');
await click('#ask [data-close]');await p.waitForTimeout(100);assert.equal(await p.textContent('#yes'),'Продолжить');assert.equal((await get()).color,'#aabbcc');
await p.setViewportSize({width:328,height:600});await p.locator('#cat').screenshot({path:'cat-test-small.png'});
await click('#dropCat');await click('#yes');assert.equal(await get(),undefined);console.log('OK: create, preview, save, edit, custom color, cancel deletion, delete')
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
