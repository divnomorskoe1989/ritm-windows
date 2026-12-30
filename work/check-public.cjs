'use strict';
// Scan only the publication list. Do not print matched content to CI logs.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
process.chdir(path.join(__dirname,'..'));
const files=fs.readFileSync('.gitignore','utf8').split(/\r?\n/)
 .filter(line=>line.startsWith('!/')&&!line.endsWith('/')).map(line=>line.slice(2));
const media=new Set(['work/city.ogg','work/hang.ogg','work/site/icon.png']);
const blocked=[
 /[a-z]:[\\/]+Users[\\/]+[^\\/\s"']+/i,
 /[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com/i,
 /GOCSPX-[a-z0-9_-]{10,}|AIza[\w-]{30,}|ya29\.[\w.-]{15,}|1\/\/[a-z0-9_-]{35,}/i,
 /(?:github_pat_|gh[pousr]_|sk-)[a-zA-Z0-9_-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
 /["'](?:client_secret|access_token|refresh_token|private_key|api_key)["']\s*[:=]\s*["'][^"']{8,}/i,
 /https?:\/\/[^/\s"']+:[^/\s"']+@/i
];
function fail(file,why){throw Error(file+': '+why)}
if(fs.existsSync('.git')){
 const tracked=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\0').filter(Boolean);
 for(const file of tracked)if(!files.includes(file))fail(file,'outside publication list');
}
for(const file of files){
 if(!/^[a-zA-Z0-9_./-]+$/.test(file)||file.includes('..')||file.startsWith('/')||
    (!media.has(file)&&!['.gitattributes','.gitignore','work/.gitignore','.github/workflows/release.yml'].includes(file)
     && !/\.(?:md|py|cjs|js|css|html|ps1|cs|manifest|txt)$/.test(file)))
    fail(file,'unexpected file type');
 if(!fs.lstatSync(file).isFile()||fs.realpathSync.native(file)!==path.join(fs.realpathSync.native('.'),...file.split('/')))
    fail(file,'expected an ordinary source file');
 if(media.has(file))continue;
 const text=fs.readFileSync(file,'utf8');
 if(text.includes('\0')||blocked.some(pattern=>pattern.test(text)))fail(file,'possible credential, binary or local path');
 for(const match of text.matchAll(/[\w.%+-]+@([\w.-]+\.[a-z]{2,})/gi)){
   if(!['example.test','example.invalid','group.calendar.google.com','families.google.com'].includes(match[1].toLowerCase()))
    fail(file,'review email address');
 }
 if(file.endsWith('.md'))for(const [,link] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)){
   if(!link.startsWith('https://')&&!files.includes(path.posix.join(path.posix.dirname(file),link)))
     fail(file,'link outside publication list');
 }
}
if(process.argv.includes('--files'))process.stdout.write(JSON.stringify(files));
else console.log(files.length+' publication files checked');
