const fs=require('node:fs'),read=f=>fs.readFileSync(f,'utf8');
require('./mind/build.cjs');
const source = fs.readFileSync('mind/frame.html').toString('base64');
const version = read('desktop/Ritm.cs').match(/AssemblyVersion\("(\d+\.\d+\.\d+)\.\d+"\)/);
if(!version)throw Error('Missing assembly version');
const out=read('layout.html')
 .replace('<!--VERSION-->',version[1])
 .replace('<!--FOCUS-->',()=>read('focus.html'))
 .replace('<!--GOOGLE-->',()=>read('google-dialog.html')+read('calendar-sharing.html'))
 .replace('<!--TASKS-->',()=>read('tasks-dialogs.html'))
 .replace('<!--MAP-->',()=>read('map-view.html'))
 .replace('/*STYLE*/',()=>['style','maps','tasks','google','focus','focus-day','focus-notes','focus-sound','card','calendar-links','calendar-settings','calendar-sharing','event-details','meeting-reminders','recurrence','series','updates'].map(n=>read(n+'.css')).join('\n'))
 .replace('/*JS*/',()=>['app.js','calendar-drag.js','timer.js','maps.js','tasks.js','category-ui.js','meeting.js','meeting-reminders.js','recurrence.js','series.js','focus-notes.js','focus-day.js','focus.js','focus-sound.js','card.js','calendar-links.js','calendar-access.js','calendar-settings.js','calendar-sharing.js','calendar-subscribe.js','calendar-search.js','people.js','sync.js','updates.js'].map(read).join('\n').replace('/*MIND_SOURCE*/',()=>source)
    .replace('/*RECORDINGS*/{}',()=>JSON.stringify(Object.fromEntries(['city','hang'].map(f=>[f,fs.readFileSync(f+'.ogg').toString('base64')])))))
 .replace('</body>',()=>'<!--\n'+read('mind/LICENSE.txt')+'\n-->\n</body>');
fs.writeFileSync('app.html',out);
