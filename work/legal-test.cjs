const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});
try{for(const width of [320,390,1280]){
const page=await browser.newPage({viewport:{width,height:850}});
let boot=require('url').pathToFileURL(path.resolve(__dirname,'site/index.html')).href;
await page.goto(boot);
for (let file of ['index','privacy']){
if(file==='privacy')await page.locator('a[href="privacy.html"]').first().click();
assert(page.url().endsWith(file+'.html'));
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelectorAll('h1').length===1&&[...document.images].every(i=>i.naturalWidth>0)&&document.styleSheets.length===1));
if(width===1280)await page.screenshot({path:'test-'+file+'.png'});
}
await page.locator('a[href="index.html"]').first().click();
assert(page.url()===boot);
await page.close();console.log(width+'px: OK');
}}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
