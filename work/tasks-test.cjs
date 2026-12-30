const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {join} = require('node:path');

(async () => {
  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try {
    const page = await browser.newPage({viewport: {width: 1370, height: 900}});
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const click = selector => page.locator(selector).click();
    const view = name => click('#taskNav [data-view="' + name + '"]');
    const rows = page.locator('#agenda .item[data-id]');
    const expectRows = async (...ids) => {
      const actual = await rows.evaluateAll(items => items.map(el => el.dataset.id));
      assert.deepEqual(actual.sort(), ids.sort(), await page.locator('#period').innerText());
    };
    async function openList() {
      await page.waitForFunction(() => initDone);
      if (!await page.locator('#agenda').isVisible()) await click('#listBtn');
    }

    await page.goto(pathToFileURL(join(__dirname, 'app.html')).href);
    await page.waitForFunction(() => initDone);
    await page.evaluate(() => {
      if (db.tasks.length || db.cats.length !== 1) throw Error('Expected an empty test profile');
      db.cats.push({id:'c1', name:'Проекты', color:'#318de2'});
      const task = (id, offset, cat, done = false) => {
        const date = addDays(today(), offset);
        return {id, title:id, date, until:date, cat, done, all:false,
          start:540, end:570, annual:false, notes:''};
      };
      db.tasks.push(task('current',0,'c1'), task('tomorrow',1,'c0'),
        task('daySeven',6,'c1'), task('dayEight',7,'c0'), task('finished',0,'c0',true));
      save();
      render();
    });
    await openList();
    await view('today');
    await expectRows('current');
    await view('week');
    await expectRows('current', 'tomorrow', 'daySeven');
    await view('inbox');
    await expectRows('tomorrow', 'dayEight');
    await view('all');
    await expectRows('current', 'tomorrow', 'daySeven', 'dayEight');
    await view('done');
    await expectRows('finished');
    console.log('Today, seven-day boundaries, Inbox and archive OK');

    await view('inbox');
    await click('#add');
    await page.fill('#name', 'Обсудить план');
    await page.fill('#taskTags', 'Звонки, План');
    await click('#save');
    const task = await page.evaluate(() => db.tasks.find(t => t.title === 'Обсудить план'));
    assert.equal(task.cat, 'c0');
    assert.deepEqual([...task.tags].sort(), ['Звонки','План'].sort());
    const row = '#agenda .item[data-id="' + task.id + '"]';
    const tag = page.locator('#taskNav [data-view^="tag:"]').filter({hasText:'Звонки'});
    await tag.click();
    await expectRows(task.id);
    await click(row + ' .check');
    await view('done');
    await expectRows('finished', task.id);
    await click(row + ' .check');
    await expectRows('finished');
    await view('inbox');
    await expectRows('tomorrow', 'dayEight', task.id);
    console.log('Tag creation, filtering, completion and reopening OK');

    await page.locator(row).getByText(task.title, {exact:true}).click();
    await click('#del');
    await click('#yes');
    await expectRows('tomorrow', 'dayEight');
    assert.equal(await page.evaluate(() => db.trash.length), 1);
    assert.equal(await page.evaluate(id => db.tasks.some(t => t.id === id), task.id), false);
    await page.reload();
    await openList();
    await view('trash');
    await expectRows(task.id);
    await click(row + ' [data-restore]');
    assert.equal(await page.evaluate(() => db.trash.length), 0);
    await page.reload();
    await openList();
    await view('trash');
    await expectRows();
    await tag.click();
    await expectRows(task.id);
    const restored = await page.evaluate(id => db.tasks.find(t => t.id === id), task.id);
    for (const key of ['title','date','until','start','end','done','cat','tags'])
      assert.deepEqual(restored[key], task[key], 'Restored ' + key);
    assert.deepEqual(errors, []);
    console.log('Trash and restoration retain the task, category and tags after reload OK');
  } finally {
    await browser.close();
  }
})().catch(err => {console.error(err); process.exitCode = 1});
