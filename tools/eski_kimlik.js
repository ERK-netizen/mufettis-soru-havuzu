#!/usr/bin/env node
/* Havuzdan çıkarılmış soruların kimlik → ders eşlemesi (src/eski.js). Geçmiş deneme analizinde silinen sorular da dersine sayılsın diye.
   Kullanım: node tools/eski_kimlik.js   (git geçmişindeki tüm src/data.js sürümlerini tarar; mevcut eski.js'e ekler) */
const {execFileSync}=require('child_process'),fs=require('fs'),vm=require('vm'),path=require('path');
const R=path.join(__dirname,'..'),git=(...a)=>execFileSync('git',a,{cwd:R,maxBuffer:1<<28}).toString();
const hid=s=>{let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return (h>>>0).toString(36);};
function ids(src){const c={};vm.runInNewContext(src+'\n;this.R=Q;',c);const o={};c.R.forEach(x=>{let id=x.i||'k'+hid(x.q+'|'+x.o[x.a]);while(o[id])id+='x';o[id]=x.b+'|'+x.k;});return o;}
const cur=ids(fs.readFileSync(path.join(R,'src/data.js'),'utf8')),old={},f=path.join(R,'src/eski.js');
if(fs.existsSync(f)){const c={};vm.runInNewContext(fs.readFileSync(f,'utf8')+';this.E=ESKI;',c);for(const k in c.E)c.E[k].split(' ').forEach(i=>old[i]=k);}
for(const c of git('log','--format=%h','--','src/data.js').trim().split('\n')){let s;try{s=git('show',c+':src/data.js');}catch(e){continue;}let o;try{o=ids(s);}catch(e){console.log(c,'okunamadı');continue;}let n=0;for(const i in o)if(!cur[i]&&!old[i]){old[i]=o[i];n++;}console.log(c,Object.keys(o).length,'yeni',n);}
const g={};for(const i in old)if(!cur[i])(g[old[i]]=g[old[i]]||[]).push(i);
for(const k in g)g[k]=g[k].join(' ');
fs.writeFileSync(f,'/* tools/eski_kimlik.js üretir: havuzdan çıkarılan soruların kimlikleri, derse göre */\nvar ESKI='+JSON.stringify(g)+';\n');
console.log('çıkarılmış kimlik',Object.values(g).reduce((a,b)=>a+b.split(' ').length,0),fs.statSync(f).size,'bayt');
