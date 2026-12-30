const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const src=[read('my-mind.js'),read('bridge.js')].join('\n');
if(/<\/script/i.test(src))throw Error('Inline script end');
const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>My Mind</title><style>'+read('frame.css')+'</style></head><body><main></main><script>/*\n'+read('LICENSE.txt')+'\n*/\n"use strict";(()=>{\n'+src+'\n})();</script></body></html>';
fs.writeFileSync(path.join(__dirname,'frame.html'),html);
