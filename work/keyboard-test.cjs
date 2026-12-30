const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const addr=require('url').pathToFileURL(require('path').resolve(__dirname,'app.html')).href;
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    for(const first of ['NumpadEnter','Enter']) {
      const other=first==='Enter'?'NumpadEnter':'Enter';
      const page=await browser.newPage({viewport:{width:1370,height:855}});
      page.setDefaultTimeout(4000);
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      await page.goto(addr);
      await page.click('#mindBtn');
      const map=page.frameLocator('#mindFrame'), keyboard=page.keyboard;
      const meetings=map.locator('.content').filter({hasText:'Встречи'}).first();
      const hold=async key=>{
        await keyboard.down(key);
        await keyboard.down(key);
        await keyboard.up(key);
      };
      async function check(count,editing) {
        assert.equal(await map.locator('.item').count(),count);
        assert.equal(await map.locator('[contenteditable=plaintext-only]:focus').count(),Number(editing));
      }
      await meetings.waitFor();
      await meetings.evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
      await meetings.click();
      assert.deepEqual(await map.locator('.item.picked .text').allTextContents(),['Встречи']);
      await check(5,false);
      await keyboard.press(first);
      await check(6,true);
      await keyboard.insertText('Раз');
      await hold(first);
      await check(6,false);
      await hold(first);
      await check(7,true);
      await keyboard.insertText('Два');
      await keyboard.press(other);
      await check(7,false);
      await keyboard.press(first);
      await check(8,true);
      await keyboard.insertText('Три');
      await hold('Tab');
      await check(9,true);
      await keyboard.insertText('Внутри');
      await keyboard.press(first);
      await check(9,false);
      await keyboard.press('Tab');
      await check(10,true);
      await keyboard.insertText('Ещё глубже');
      await keyboard.press(other);
      await check(10,false);
      await page.waitForFunction(()=>JSON.stringify(db.mind.maps[0].root).includes('Ещё глубже'));
      const nodes=await page.evaluate(()=>db.mind.maps[0].root.children);
      const start=nodes.findIndex(n=>n.text==='Встречи');
      assert.deepEqual(nodes.slice(start,start+4).map(n=>n.text),['Встречи','Раз','Два','Три']);
      const sub=nodes[start+3].children[0];
      assert.equal(sub.text,'Внутри');
      assert.equal(sub.children[0].text,'Ещё глубже');
      assert.deepEqual(errors,[]);
      console.log(first,'OK: sibling, finish, repeat, mixed Enter keys, Tab, hierarchy');
      await page.close();
    }
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
