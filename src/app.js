/* ================= uygulama ================= */
(function(){
"use strict";
var SECS=["a","b","c","d"], LET=["A","B","C","D","E"];
var SEC_SHORT={a:"a) Genel",b:"b) MEB",c:"c) Mali-Adli",d:"ç) Diğer"};
var LS_KEY="mufyrd_app_v3", LS_SES="mufyrd_ses_v3", LS_OLD="mufyrd_havuz_v2";

/* --- kararlı soru kimlikleri --- */
function hid(s){var h=5381;for(var i=0;i<s.length;i++){h=((h<<5)+h+s.charCodeAt(i))|0;}return (h>>>0).toString(36);}
var BYID={};
Q.forEach(function(x,i){var id=x.i||"k"+hid(x.q+"|"+x.o[x.a]);while(BYID[id])id+="x";x.id=id;x.n=i;BYID[id]=x;});
var KONU={};SECS.forEach(function(b){KONU[b]=[];});
Q.forEach(function(x){if(KONU[x.b].indexOf(x.k)<0)KONU[x.b].push(x.k);});

/* --- durum --- */
function now(){return Date.now();}
function lsGet(k){try{var r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch(e){return null;}}
function lsSet(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}
var S=lsGet(LS_KEY);
if(!S||!S.ans){
  S={ans:{},mark:{},exams:[]};
  var old=lsGet(LS_OLD);
  if(old&&old.res){var t=now();Object.keys(old.res).forEach(function(k){var i=parseInt(k.slice(1),10)-1;var x=Q[i];if(x){var r=old.res[k]===1?1:0;S.ans[x.id]={r:r,n:1,w:r?0:1,t:t};}});}
}
S.mark=S.mark||{};S.exams=S.exams||[];S.log=S.log||{};
var EXMAX=60;
var SES=lsGet(LS_SES);
if(SES&&(!SES.ids||!SES.ids.every(function(id){return BYID[id];})))SES=null;

function save(){lsSet(LS_KEY,S);scheduleSync();}
function saveSes(){lsSet(LS_SES,SES);}
function isMarked(id){return (S.mark[id]||0)>0;}
function record(x,ok){var a=S.ans[x.id]||{n:0,w:0};a.n++;if(!ok)a.w++;a.r=ok?1:0;a.t=now();S.ans[x.id]=a;var g=gunKey(a.t),l=S.log[g]=S.log[g]||[0,0];l[0]++;if(ok)l[1]++;}

/* --- Geçmiş analizi: deneme ayrıntısı + günlük kayıt ---
   Deneme kaydı: {t,n,ok,blank,dur,sec, ad, q:[[id,r,p]], k:{"b|ders":[doğru,yanlış,boş]}, g}
   r: 1 doğru, 0 yanlış, -1 boş · p: seçilen seçeneğin dizini (bilinmiyorsa yok) · g:1 → eski kayıttan geri çıkarıldı.
   S.log: {"YYYY-AA-GG":[cevap, doğru]} · S.log0: günlük kaydın başladığı an (öncesi son cevap tarihlerinden kurulur). */
var ESK={};
if(typeof ESKI!=='undefined')Object.keys(ESKI).forEach(function(k){ESKI[k].split(' ').forEach(function(i){ESK[i]=k;});});
function dersKey(id){var x=BYID[id];return x?x.b+'|'+x.k:(ESK[id]||null);}
function gunKey(t){var d=new Date(t);return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}
function dersTopla(q){var k={};q.forEach(function(a){var d=dersKey(a[0]);if(!d)return;var o=k[d]=k[d]||[0,0,0];o[a[1]===1?0:(a[1]===0?1:2)]++;});return k;}
/* Eski denemelerde yalnız toplamlar saklanmıştı. Deneme bitince bütün cevaplar aynı anda kaydedildiğinden,
   cevap zamanı deneme bitişiyle çakışan sorular o denemenindir. Sonradan yeniden çözülenler geri bulunamaz. */
function gecmisKur(ses){
  var ch=false;
  S.exams.forEach(function(e){
    if(e.q)return;
    var q=[];
    if(ses&&ses.kind==='exam'&&ses.done&&ses.ids&&ses.ids.length===e.n&&Math.abs((e.t-e.dur)-ses.start)<2000){
      ses.ids.forEach(function(id){var p=ses.picks[id],x=BYID[id],a=S.ans[id];
        if(p==null)q.push([id,-1]);else if(x)q.push([id,p===x.a?1:0,p]);else if(a)q.push([id,a.r?1:0]);});
      e.ad=ses.title;
    }else Object.keys(S.ans).forEach(function(id){var a=S.ans[id];if(a.t>=e.t&&a.t-e.t<1000)q.push([id,a.r?1:0]);});
    e.q=q;e.k=dersTopla(q);e.g=1;ch=true;
  });
  if(!S.log0){
    S.log=S.log||{};
    Object.keys(S.ans).forEach(function(id){var a=S.ans[id];if(!a.t)return;var g=gunKey(a.t),o=S.log[g]=S.log[g]||[0,0];o[0]++;if(a.r)o[1]++;});
    S.log0=now();ch=true;
  }
  return ch;
}
if(gecmisKur(lsGet(LS_SES)))lsSet(LS_KEY,S);

/* --- hesap eşitleme (db) --- */
var syncEl=document.getElementById("sync"), DB=null, REF=null, syncTimer=null, writing=false, dirty=false;
function syncState(cls,txt){syncEl.className="sync "+cls;syncEl.textContent=txt;}
function merge(R){
  if(!R)return false;var ch=false;
  if((R.resetAt||0)>(S.resetAt||0)){S.resetAt=R.resetAt;Object.keys(S.ans).forEach(function(id){if((S.ans[id].t||0)<R.resetAt)delete S.ans[id];});S.exams=S.exams.filter(function(e){return e.t>R.resetAt;});Object.keys(S.log).forEach(function(g){if(g<gunKey(R.resetAt))delete S.log[g];});ch=true;}
  var cut=S.resetAt||0;
  Object.keys(R.ans||{}).forEach(function(id){var a=R.ans[id],b=S.ans[id];if(BYID[id]&&(a.t||0)>cut&&(!b||(a.t||0)>(b.t||0))){S.ans[id]=a;ch=true;}});
  Object.keys(R.mark||{}).forEach(function(id){var a=R.mark[id],b=S.mark[id]||0;if(Math.abs(a)>Math.abs(b)){S.mark[id]=a;ch=true;}});
  Object.keys(R.log||{}).forEach(function(g){var a=R.log[g],b=S.log[g];if((!cut||g>=gunKey(cut))&&(!b||a[0]>b[0])){S.log[g]=a.slice();ch=true;}});
  if(R.log0&&R.log0<(S.log0||Infinity))S.log0=R.log0;
  var seen={};S.exams.forEach(function(e){seen[e.t]=1;});
  (R.exams||[]).forEach(function(e){if(!seen[e.t]&&e.t>cut){S.exams.push(e);ch=true;}});
  S.exams.sort(function(p,q){return q.t-p.t;});S.exams=S.exams.slice(0,EXMAX);
  if(gecmisKur())ch=true;
  return ch;
}
function scheduleSync(){if(!REF)return;dirty=true;clearTimeout(syncTimer);syncTimer=setTimeout(pushSync,1200);}
function pushSync(){
  if(!REF||writing||!dirty)return;writing=true;dirty=false;syncState("busy","Eşitleniyor");
  REF.set({ans:S.ans,mark:S.mark,exams:S.exams,log:S.log,log0:S.log0||0,resetAt:S.resetAt||0,u:now()}).then(function(){writing=false;syncState("on","Hesapta kayıtlı");if(dirty)pushSync();},
    function(e){writing=false;syncState("err","Bu cihazda");if(e&&e.code==="unavailable"){dirty=true;setTimeout(pushSync,3000+Math.random()*2000);}});
}
(async function(){
  try{
    if(!window.claude||!window.claude.use){syncState("","Bu cihazda");return;}
    var db=await window.claude.use("db"), user=await window.claude.use("user");
    if(!db||!user){syncState("","Bu cihazda");return;}
    var uid=await user.id();if(!uid){syncState("","Bu cihazda");return;}
    DB=db;REF=db.doc("data/users/"+uid+"/havuz");
    syncState("busy","Eşitleniyor");
    var snap=await REF.get();
    var remote=snap.exists?snap.data():null;
    var changed=merge(remote);
    lsSet(LS_KEY,S);
    var needPush=!remote||JSON.stringify([remote.ans,remote.mark,(remote.exams||[]).length,remote.log||{},remote.resetAt||0])!==JSON.stringify([S.ans,S.mark,S.exams.length,S.log,S.resetAt||0]);
    if(needPush){dirty=true;pushSync();}else syncState("on","Hesapta kayıtlı");
    if(changed)refresh();
    REF.onSnapshot(function(sn){if(sn.metadata&&sn.metadata.hasPendingWrites)return;if(sn.exists&&merge(sn.data())){lsSet(LS_KEY,S);refresh();}},function(){syncState("err","Bu cihazda");});
  }catch(e){syncState("err","Bu cihazda");}
})();

/* --- Claude'a açıklatma (sample) --- */
var SAMPLE=null;
(async function(){try{if(window.claude&&window.claude.use){SAMPLE=await window.claude.use("sample");if(SAMPLE&&route.screen==="play")refresh();}}catch(e){SAMPLE=null;}})();
var askState={};

/* --- yardımcılar --- */
function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function qhtml(s){return esc(s).replace(/&lt;br&gt;/g,"<br>");}
function shuffle(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t;}return a;}
function pct(a,b){return b?Math.round(a/b*100):0;}
function fmtDate(t){var d=new Date(t);return d.toLocaleDateString("tr-TR",{day:"numeric",month:"short"})+" "+d.toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"});}
function fmtDur(ms){var s=Math.round(ms/1000),m=Math.floor(s/60);return (m>=60?Math.floor(m/60)+" sa ":"")+(m%60)+" dk "+(s%60)+" sn";}
function statsOf(list){var n=list.length,seen=0,ok=0;list.forEach(function(x){var a=S.ans[x.id];if(a){seen++;if(a.r)ok++;}});return {n:n,seen:seen,ok:ok,bad:seen-ok};}
function meter(st){return "<span class=\"meter\"><i class=\"g\" style=\"width:"+pct(st.ok,st.n)+"%\"></i><i class=\"r\" style=\"width:"+pct(st.bad,st.n)+"%\"></i></span>";}
function wrongList(){return Q.filter(function(x){var a=S.ans[x.id];return a&&a.r===0;});}
function markList(){return Q.filter(function(x){return isMarked(x.id);});}
function newList(){return Q.filter(function(x){return !S.ans[x.id];});}

/* --- Konu özeti (yanlış cevap dönütü) ---
   Mevzuat konularında: sorunun dayanak maddesi resmî metinden birebir (OZET, tools/ozet_cikar.py üretir).
   Rehber konularında: aynı başlıktaki diğer soruların açıklamaları (+ Öğrenme Psikolojisi'nde ünite "kritik bilgiler"). Yeni bilgi uydurulmaz. */
var PEER=null,UNITS=null,OZC={};
function tokSet(x){
  if(x._t)return x._t;var t={};
  (x.q.replace(/<br>/g," ")+" "+x.o[x.a]+" "+x.e).toLowerCase().replace(/i̇/g,"i").replace(/[a-zçğıöşü]{5,}/g,function(w){t[w.slice(0,5)]=1;return w;});
  x._t=t;return t;
}
function unitKey(d){
  var m=/Ü(\d+)|Ünite (\d+)/.exec(d);if(m)return "Ü"+(m[1]||m[2]);
  m=/Bölüm (\d+)|Ders notu (\d+)|Tablo (\d+)/.exec(d);if(m)return "B"+(m[1]||m[2]||m[3]);
  return null;
}
function ozRelevant(x,pool,min){
  var tx=tokSet(x),seen={},out=[];
  pool.forEach(function(y){
    if(y===x||!y.e||seen[y.e])return;seen[y.e]=1;
    var ty=tokSet(y),sc=0;for(var k in ty)if(tx[k])sc++;
    if(sc>=min)out.push({e:y.e,sc:sc});
  });
  out.sort(function(a,b){return b.sc-a.sc;});
  return out.slice(0,5).map(function(o){return o.e;});
}
/* aynı başlıktaki ve (yetmezse) aynı ünitedeki sorulardan, bu soruyla en çok ilgili açıklamalar */
function ozPeers(x){
  if(OZC[x.id])return OZC[x.id];
  if(!PEER){PEER={};UNITS={};Q.forEach(function(y){var k=y.k+"|"+y.d;(PEER[k]=PEER[k]||[]).push(y);var u=unitKey(y.d);if(u)(UNITS[y.k+"|"+u]=UNITS[y.k+"|"+u]||[]).push(y);});}
  var exact=ozRelevant(x,PEER[x.k+"|"+x.d]||[],2),unit=[];
  if(exact.length<3){var u=unitKey(x.d);if(u)unit=ozRelevant(x,UNITS[x.k+"|"+u]||[],3).filter(function(e){return exact.indexOf(e)<0;}).slice(0,5-exact.length);}
  return OZC[x.id]={exact:exact,unit:unit};
}
function ozKey(x){return x.k+"|"+x.d;}
function ozMevzuat(x){
  if(typeof OZET==="undefined"||!OZET.r)return null;
  var ks=OZET.r[ozKey(x)];if(!ks)return null;
  var out=ks.map(function(sk){
    var S=OZET.s[sk],p=sk.split("#"),M=OZET.m[p[0]+"#"+p[1]];if(!S||!M)return null;
    var ix=S.i||M.p.map(function(_,i){return i;}),hl={};(S.h||[]).forEach(function(i){hl[i]=1;});
    return {a:S.a,t:M.t,ix:ix,hl:hl,all:M.p,f:S.i?M.p:null,c:M.c};
  }).filter(Boolean);
  return out.length?out:null;
}
function ozUnit(x){
  if(typeof OZET==="undefined"||!OZET.u||x.s!=="pOgr")return null;
  var m=/Ü(\d+)|Ünite (\d+)/.exec(x.d);if(!m)return null;
  return OZET.u[m[1]||m[2]]||null;
}
function ozHas(x){if(ozMevzuat(x)||ozUnit(x))return true;var p=ozPeers(x);return p.exact.length+p.unit.length>0;}
function ozParas(a,ix,hl){return (ix||a.map(function(_,i){return i;})).map(function(i){return "<p"+(hl&&hl[i]?" class=\"hl\"":"")+">"+esc(a[i])+"</p>";}).join("");}
function ozBody(x){
  var m=ozMevzuat(x),h="";
  if(m){
    m.forEach(function(o){
      h+="<div class=\"oz\"><div class=\"oz-h\"><span class=\"madde\">"+esc(o.a)+"</span>"+(o.t?"<b>"+esc(o.t)+"</b>":"")+"</div>"+ozParas(o.all,o.ix,o.hl)+(o.c&&!o.f?"<p class=\"lead\">Madde çok uzun olduğundan metin kısaltılmıştır.</p>":"")
        +(o.f?"<details class=\"oz-more\"><summary>Maddenin tamamı</summary>"+ozParas(o.f,null,o.hl)+(o.c?"<p class=\"lead\">Madde çok uzun olduğundan metin kısaltılmıştır.</p>":"")+"</details>":"")+"</div>";
    });
    return h+"<p class=\"oz-note\">Resmî metinden birebir alınmıştır; değişiklik künyeleri çıkarılmıştır.</p>";
  }
  h+="<div class=\"oz\"><div class=\"oz-h\"><span class=\"madde\">"+esc(x.d)+"</span></div>";
  var u=ozUnit(x);
  if(u){
    if(u.k&&u.k.length)h+="<p class=\"oz-sub\">Kritik bilgiler</p><ul>"+u.k.map(function(t){return "<li>"+esc(t)+"</li>";}).join("")+"</ul>";
    if(u.y&&u.y.length)h+="<p class=\"oz-sub\">Sık yapılan yanlışlar</p><ul>"+u.y.map(function(t){return "<li>"+esc(t)+"</li>";}).join("")+"</ul>";
  }
  var pe=ozPeers(x);
  if(pe.exact.length)h+="<p class=\"oz-sub\">Aynı başlıktaki ilgili açıklamalar</p><ul>"+pe.exact.map(function(t){return "<li>"+esc(t)+"</li>";}).join("")+"</ul>";
  if(pe.unit.length)h+="<p class=\"oz-sub\">Aynı ünitedeki ilgili açıklamalar</p><ul>"+pe.unit.map(function(t){return "<li>"+esc(t)+"</li>";}).join("")+"</ul>";
  return h+"</div>"+(u?"<p class=\"oz-note\">Ünite notları ilgili rehberden birebir alınmıştır.</p>":"");
}
function ozTitle(x){return ozMevzuat(x)?"Konu özeti · ilgili madde":"Konu özeti · kavram notu";}
/* Yanlış cevaplanan sorulardan benzersiz konu özetleri (aynı dayanak bir kez) */
function ozGroups(list){
  var map={},order=[];
  list.forEach(function(x){
    if(!ozHas(x))return;
    var m=ozMevzuat(x),key=m?m.map(function(o){return o.a;}).join("+"):ozKey(x);
    if(!map[key]){map[key]={x:x,n:0,key:key};order.push(key);}
    map[key].n++;
  });
  return order.map(function(k){return map[k];}).sort(function(a,b){return b.n-a.n;});
}

/* --- Geri bildirim: tekrar edilmesi gereken ders ve konular (yanlışlardan) --- */
var GB=[],UNITAD=null;
function konuAd(x){
  var m=ozMevzuat(x);
  if(m){
    var t=[];
    m.forEach(function(o){var s=(o.t||"").replace(/\s*:\s*\d+$/,"").trim();
      if(s&&s.charAt(0)!==s.charAt(0).toLocaleLowerCase("tr-TR")&&t.indexOf(s)<0)t.push(s);});
    if(t.length)return {ad:t.slice(0,2).join(" · ")+(t.length>2?" …":""),ref:x.d};
    return {ad:x.d,ref:""};
  }
  var d=x.d.indexOf(x.k+" · ")===0?x.d.slice(x.k.length+3):x.d,u=/^Ünite (\d+)$/.exec(d);
  if(u){
    if(!UNITAD){UNITAD={};Q.forEach(function(y){var r=/ · Ü(\d+) (.+)$/.exec(y.d);if(r&&!UNITAD[y.k+"|"+r[1]])UNITAD[y.k+"|"+r[1]]="Ü"+r[1]+" "+r[2];});}
    d=UNITAD[x.k+"|"+u[1]]||d;
  }
  return {ad:d,ref:""};
}
function geriBildirim(list){
  var map={},dersler=[],konuSay=0;GB=[];
  list.forEach(function(x){
    var g=map[x.b+"|"+x.k];
    if(!g){g=map[x.b+"|"+x.k]={ad:x.k,n:0,map:Object.create(null),konular:[]};dersler.push(g);}
    g.n++;
    var a=konuAd(x),t=g.map[a.ad];
    if(!t){t=g.map[a.ad]={ad:a.ad,refs:[],ids:[]};g.konular.push(t);konuSay++;}
    t.ids.push(x.id);if(a.ref&&t.refs.indexOf(a.ref)<0)t.refs.push(a.ref);
  });
  var h="<div class=\"group\"><h3>Geri bildirim</h3>";
  if(!list.length)return h+"<p class=\"lead\">Yanlış cevapladığın soru olduğunda tekrar edilmesi gereken dersler ve konular burada listelenir.</p></div>";
  h+="<h2>Tekrar edilmesi gereken konular</h2><p class=\"lead\">"+dersler.length+" ders, "+konuSay+" konu, "+list.length+" yanlış soru. Konuya dokununca o konudaki yanlışlar yeniden sorulur.</p>";
  dersler.sort(function(p,q){return q.n-p.n;}).forEach(function(g,i){
    h+="<details class=\"gbd\""+(i===0?" open":"")+"><summary><span>"+esc(g.ad)+"</span><b>"+g.n+" yanlış</b></summary>";
    g.konular.sort(function(p,q){return q.ids.length-p.ids.length;}).forEach(function(t){
      var ref=t.refs.slice(0,3).join(", ")+(t.refs.length>3?" …":"");
      h+="<button class=\"row\" data-gb=\""+GB.length+"\"><span class=\"t\">"+esc(t.ad)+"</span><span class=\"n\">"+t.ids.length+"</span>"+(ref?"<span class=\"s\">"+esc(ref)+"</span>":"")+"</button>";
      GB.push(t);
    });
    h+="</details>";
  });
  return h+"</div>";
}

/* --- Konu haritası: dört projenin soru birimleri (HARITA, src/harita.js; sorunun birimi h alanında) --- */
var HB={},HM={};
Q.forEach(function(x){if(x.h)(HB[x.h]=HB[x.h]||[]).push(x);});
HARITA.b.forEach(function(t){t.id=t.p+t.c;HM[t.id]=t;});
/* Proje 4'ün rehberlik/özel eğitim birimleri havuzda yönetmelik sorularıyla karşılanır */
var HALT={"4R1":["2R5.1","2R5.2"],"4R2":["2R5.4"],"4R3":["2R5.3"],"4R4":["2X3"]};
function birimSoru(id){var l=HB[id]||[];(HALT[id]||[]).forEach(function(a){l=l.concat(HB[a]||[]);});return l;}
/* Proje talimatının “deneme k” kuralı: her başlıkta k, k+4, k+8 … numaralı birimlerden birer soru */
function drawProje(k){
  var out=[],used={},eksik={};
  function pick(l){
    l=l.filter(function(x){return !used[x.id];});if(!l.length)return null;
    var y=l.filter(function(x){return !S.ans[x.id];}),w=l.filter(function(x){var a=S.ans[x.id];return a&&a.r===0;});
    var x=shuffle(y.length?y:(w.length?w:l))[0];used[x.id]=1;return x;
  }
  HARITA.b.forEach(function(t){
    var N=t.u.length;
    for(var j=0;j<t.n;j++){
      var i=t.n*4===N?(k-1)%4+4*j:(k-1+4*j)%N,x=null;
      for(var s=0;s<N&&!x;s++)x=pick(birimSoru(t.id+((i+s)%N+1)));
      if(x)out.push(x);else eksik[t.p]=(eksik[t.p]||0)+1;
    }
  });
  Object.keys(eksik).forEach(function(p){
    var l=[];HARITA.b.forEach(function(t){if(t.p===+p&&t.n)t.u.forEach(function(_,i){l=l.concat(HB[t.id+(i+1)]||[]);});});
    for(var j=0;j<eksik[p];j++){var x=pick(l);if(x)out.push(x);}
  });
  return out;
}
function renderHarita(){
  ttl.textContent="Konu haritası";
  var p=ui.prj||1,h="<div class=\"seg\" role=\"group\" aria-label=\"Proje\">"+[1,2,3,4].map(function(n){return "<button data-prj=\""+n+"\" aria-pressed=\""+(p===n)+"\">Proje "+n+"</button>";}).join("")+"</div>";
  h+="<p class=\"lead\"><b>"+esc(HARITA.g[p])+"</b> projesindeki soru birimleri. Birime dokununca yalnız o birimin soruları gelir. ✗ işaretli noktalar müfettiş sınavlarında çıkmıştır.</p>";
  HARITA.b.filter(function(t){return t.p===p;}).forEach(function(t){
    var all=[];t.u.forEach(function(_,i){all=all.concat(birimSoru(t.id+(i+1)));});
    h+="<details class=\"gbd\"><summary><span>"+esc(t.ad)+"</span><b>"+all.length+" soru</b></summary>";
    t.u.forEach(function(u,i){
      var id=t.id+(i+1),l=birimSoru(id),st=statsOf(l);
      h+="<button class=\"row\" data-birim=\""+id+"\""+(l.length?"":" disabled style=\"opacity:.5\"")+"><span class=\"t\">"+(u[0]?"<b>"+(/^Ek/.test(u[0])?"":"m.")+esc(u[0].replace(/,/g,", "))+"</b> · ":"")+esc(u[1])+"</span><span class=\"n\">"+l.length+"</span>"
        +(l.length?meter(st):"")+"<span class=\"s\">"+(l.length?st.seen+"/"+st.n+" çözüldü":"Havuzda henüz soru yok")+(u[2]?" · ✗ "+esc(u[2]):"")+"</span></button>";
    });
    h+="</details>";
  });
  return h;
}

/* --- yönlendirme --- */
var view=document.getElementById("view"), ttl=document.getElementById("ttl"), backBtn=document.getElementById("back");
var route={tab:"study",screen:"home"};
var ui={sec:"all",filter:"all",order:"seq",examN:40,confirmReset:false,result:null,ozetFrom:"review",ozetN:25};
var tabs=[].slice.call(document.querySelectorAll(".tabbar button"));
tabs.forEach(function(b){b.onclick=function(){go(b.getAttribute("data-tab"),"home");};});
backBtn.onclick=function(){
  if(route.screen==="ozet"&&ui.ozetFrom==="result"&&ui.result){route.screen="result";refresh();view.scrollTop=0;return;}
  if(route.screen==="deneme"&&ui.dnFrom==="analiz"){route.screen="analiz";refresh();view.scrollTop=ui.anY||0;return;}
  if(route.screen==="play"&&SES&&SES.kind==="exam"&&!SES.done){go("exam","home");return;}
  go(route.tab,"home");
};
function go(tab,screen){route.tab=tab;route.screen=screen||"home";ui.confirmReset=false;refresh();view.scrollTop=0;}
function refresh(){
  tabs.forEach(function(b){if(b.getAttribute("data-tab")===route.tab)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
  var w=wrongList().length,rd=document.getElementById("revDot");if(w)rd.setAttribute("data-n",w>99?"99+":w);else rd.removeAttribute("data-n");
  backBtn.hidden=route.screen==="home";
  var h="";
  if(route.screen==="play")h=renderPlay();
  else if(route.screen==="result")h=renderResult();
  else if(route.screen==="ozet")h=renderOzet();
  else if(route.screen==="harita")h=renderHarita();
  else if(route.screen==="analiz")h=renderAnaliz();
  else if(route.screen==="deneme")h=renderDeneme();
  else if(route.tab==="study")h=renderStudy();
  else if(route.tab==="exam")h=renderExam();
  else if(route.tab==="review")h=renderReview();
  else if(route.tab==="stats")h=renderStats();
  else h=renderInfo();
  view.innerHTML="<div class=\"col gut page\">"+h+"</div>";
  bind();
}

/* --- oturum başlatma --- */
function startSession(kind,title,list,opts){
  opts=opts||{};
  if(!list.length)return;
  var ids=list.map(function(x){return x.id;});
  if(opts.shuffle)ids=shuffle(ids);
  var orders={};list.forEach(function(x){var ix=x.o.map(function(_,i){return i;});orders[x.id]=x.f?ix:shuffle(ix);});
  SES={kind:kind,title:title,ids:ids,i:0,picks:{},orders:orders,start:now(),done:false};
  saveSes();route.tab=kind==="exam"?"exam":(kind==="review"?"review":"study");route.screen="play";askState={};refresh();view.scrollTop=0;
}
function studyPool(){
  return Q.filter(function(x){
    if(ui.sec!=="all"&&x.b!==ui.sec)return false;
    var a=S.ans[x.id];
    if(ui.filter==="new"&&a)return false;
    if(ui.filter==="wrong"&&!(a&&a.r===0))return false;
    if(ui.filter==="mark"&&!isMarked(x.id))return false;
    return true;});
}

/* --- Çalış --- */
function renderStudy(){
  ttl.textContent="Soru Havuzu";
  var h="";
  if(SES&&!SES.done&&SES.kind!=="exam"&&SES.i<SES.ids.length){
    h+="<button class=\"resume\" data-act=\"resume\"><small>Kaldığın yerden devam</small><b>"+esc(SES.title)+"</b><span>Soru "+(SES.i+1)+" / "+SES.ids.length+"</span></button>";
  }
  var secs=[["all","Tümü"]].concat(SECS.map(function(b){return [b,SEC_SHORT[b]];}));
  h+="<div class=\"seg\" role=\"group\" aria-label=\"Bölüm\">"+secs.map(function(s){return "<button data-sec=\""+s[0]+"\" aria-pressed=\""+(ui.sec===s[0])+"\">"+s[1]+"</button>";}).join("")+"</div>";
  var fl=[["all","Tümü"],["new","Çözmediklerim"],["wrong","Yanlışlarım"],["mark","İşaretliler"]];
  h+="<div class=\"chips\">"+fl.map(function(f){return "<button class=\"chip\" data-filter=\""+f[0]+"\" aria-pressed=\""+(ui.filter===f[0])+"\">"+f[1]+"</button>";}).join("")
    +"<button class=\"chip\" data-order aria-pressed=\""+(ui.order==="rand")+"\">Karışık sıra</button></div>";
  h+="<button class=\"btn block\" data-act=\"harita\">Konu haritası (4 proje)</button>";
  var pool=studyPool();
  h+="<button class=\"btn primary block\" data-act=\"startAll\""+(pool.length?"":" disabled")+">"+(pool.length?pool.length+" soruyla başla":"Bu seçimde soru yok")+"</button>";
  var secList=ui.sec==="all"?SECS:[ui.sec];
  secList.forEach(function(b){
    h+="<div class=\"group\"><h3>"+esc(BOL[b])+"</h3><div class=\"list\">";
    KONU[b].forEach(function(k){
      var all=Q.filter(function(x){return x.b===b&&x.k===k;}),st=statsOf(all);
      var inPool=pool.filter(function(x){return x.b===b&&x.k===k;}).length;
      h+="<button class=\"row\" data-konu=\""+esc(b+"|"+k)+"\""+(inPool?"":" disabled style=\"opacity:.45\"")+"><span class=\"t\">"+esc(k)+"</span><span class=\"n\">"+inPool+"</span>"
        +meter(st)+"<span class=\"s\">"+st.seen+"/"+st.n+" çözüldü"+(st.seen?" · %"+pct(st.ok,st.seen)+" doğru":"")+"</span></button>";
    });
    h+="</div></div>";
  });
  return h;
}

/* --- Soru ekranı --- */
function curQ(){return SES?BYID[SES.ids[SES.i]]:null;}
/* seçenek gerekçeleri (w alanı: o ile aynı sırada; w[a] boş) */
function whyList(x,ord,pick){
  if(!x.w)return "";
  var h="<div class=\"whys\"><span class=\"wt\">Seçeneklerin değerlendirmesi</span><ul>";
  ord.forEach(function(oi,pos){
    var r=oi===x.a;
    h+="<li class=\""+(r?"ok":(oi===pick?"no pk":"no"))+"\"><b>"+LET[pos]+")</b> "+(r?"<em>Doğru.</em> Gerekçe yukarıda.":esc(x.w[oi]||""))+"</li>";
  });
  return h+"</ul></div>";
}
function renderPlay(){
  if(!SES){route.screen="home";return renderStudy();}
  var x=curQ(),exam=SES.kind==="exam",pick=SES.picks[x.id],ord=SES.orders[x.id],reveal=!exam&&pick!=null;
  ttl.textContent=SES.title;
  var a=S.ans[x.id];
  var h="<div class=\"qhead\"><div class=\"qmeta\"><span class=\"no\">"+(SES.i+1)+" / "+SES.ids.length+"</span><span>"+esc(SEC_SHORT[x.b])+"</span><span>"+esc(x.k)+"</span>"
    +(a&&a.r===0&&!reveal?"<span class=\"flag\">Daha önce yanlış</span>":"")
    +(exam?"<span class=\"timer\" id=\"timer\"></span>":"")+"</div>"
    +"<div class=\"progress\"><i style=\"width:"+pct(SES.i+1,SES.ids.length)+"%\"></i></div></div>";
  h+="<article class=\"sheet\" id=\"card\"><p class=\"q\">"+qhtml(x.q)+"</p><ul class=\"opts\">";
  ord.forEach(function(oi,pos){
    var cls="opt";
    if(reveal){if(oi===x.a)cls+=" right";else if(oi===pick)cls+=" wrong";}
    else if(pick===oi)cls+=" sel";
    h+="<li><button class=\""+cls+"\" data-oi=\""+oi+"\""+(reveal?" disabled":"")+"><span class=\"L\">"+LET[pos]+"</span><span>"+esc(x.o[oi])+"</span></button></li>";
  });
  h+="</ul>";
  if(reveal){
    var ok=pick===x.a,s=SRC[x.s];
    h+="<div class=\"explain\"><div class=\"verdict "+(ok?"ok":"no")+"\">"+(ok?"Doğru.":"Yanlış. Doğru cevap "+LET[ord.indexOf(x.a)]+".")+"</div><p>"+esc(x.e)+"</p>"
      +whyList(x,ord,pick)
      +"<div class=\"ref\"><span class=\"madde\">"+esc(x.d)+"</span><span class=\"vb "+s.v+"\">"+VLAB[s.v]+"</span></div>"
      +"<div class=\"src\">Kaynak: "+(s.u?"<a href=\""+esc(s.u)+"\" target=\"_blank\" rel=\"noopener\">"+esc(s.t)+"</a>":esc(s.t))+"</div>";
    if(!ok&&ozHas(x))h+="<details class=\"ozet\" open><summary>"+ozTitle(x)+"</summary>"+ozBody(x)+"</details>";
    if(SAMPLE){
      var as=askState[x.id];
      h+="<div class=\"ask\">";
      if(as&&as.text)h+="<div class=\"askbox\"><span class=\"who\">Claude'un açıklaması</span><span id=\"askText\">"+esc(as.text)+"</span></div>";
      if(as&&as.err)h+="<p class=\"lead\">"+esc(as.err)+"</p>";
      if(!as||(!as.busy&&!as.text))h+="<button class=\"linkbtn\" data-act=\"ask\">Claude'a daha ayrıntılı açıklat</button>";
      if(as&&as.busy&&!as.text)h+="<p class=\"lead\" id=\"askText\">Claude düşünüyor…</p>";
      h+="</div>";
    }
    h+="</div>";
  }
  h+="</article>";
  var last=SES.i===SES.ids.length-1;
  h+="<div class=\"actionbar\"><button class=\"mark\" data-act=\"mark\" aria-label=\"Soruyu işaretle\" aria-pressed=\""+isMarked(x.id)+"\"><svg viewBox=\"0 0 24 24\" fill=\""+(isMarked(x.id)?"currentColor":"none")+"\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linejoin=\"round\"><path d=\"M6 3h12v18l-6-4-6 4z\"/></svg></button>"
    +"<button class=\"btn\" data-act=\"prev\""+(SES.i===0?" disabled":"")+">Önceki</button>";
  if(exam&&last)h+="<button class=\"btn primary\" data-act=\"finish\">Bitir</button>";
  else if(!exam&&last&&reveal)h+="<button class=\"btn primary\" data-act=\"finish\">Bitir</button>";
  else h+="<button class=\"btn primary\" data-act=\"next\""+(last?" disabled":"")+">Sonraki</button>";
  h+="</div><p class=\"hint\">Kartı sağa-sola kaydırarak da geçebilirsin.</p>";
  return h;
}
function answer(oi){
  var x=curQ();if(!x)return;
  if(SES.kind==="exam"){SES.picks[x.id]=oi;saveSes();refresh();return;}
  if(SES.picks[x.id]!=null)return;
  SES.picks[x.id]=oi;record(x,oi===x.a);save();saveSes();refresh();
}
function move(d){if(!SES)return;var n=SES.i+d;if(n<0||n>=SES.ids.length)return;SES.i=n;saveSes();refresh();view.scrollTop=0;}
function finish(){
  if(!SES)return;
  var exam=SES.kind==="exam",res={kind:SES.kind,title:SES.title,t:now(),dur:now()-SES.start,n:SES.ids.length,ok:0,blank:0,sec:{},wrong:[]},det=[];
  SES.ids.forEach(function(id){
    var x=BYID[id],p=SES.picks[id];
    if(!res.sec[x.b])res.sec[x.b]=[0,0];res.sec[x.b][1]++;
    if(p==null){res.blank++;det.push([id,-1]);return;}
    var ok=p===x.a;if(ok){res.ok++;res.sec[x.b][0]++;}else res.wrong.push(id);
    det.push([id,ok?1:0,p]);
    if(exam)record(x,ok);
  });
  if(exam){S.exams.unshift({t:res.t,n:res.n,ok:res.ok,blank:res.blank,dur:res.dur,sec:res.sec,ad:res.title,q:det,k:dersTopla(det)});S.exams=S.exams.slice(0,EXMAX);}
  save();SES.done=true;saveSes();ui.result=res;route.screen="result";refresh();view.scrollTop=0;
}
function renderResult(){
  var r=ui.result;if(!r){route.screen="home";return route.tab==="exam"?renderExam():renderStudy();}
  ttl.textContent=r.kind==="exam"?"Deneme sonucu":"Oturum sonucu";
  var net=r.ok-(r.n-r.ok-r.blank)/4;
  var h="<div class=\"card\"><h3>"+esc(r.title)+"</h3><div class=\"score\">"+r.ok+"<small> / "+r.n+" doğru · %"+pct(r.ok,r.n)+"</small></div>"
    +"<p class=\"lead\">"+(r.n-r.ok-r.blank)+" yanlış, "+r.blank+" boş · süre "+fmtDur(r.dur)+(r.kind==="exam"?" · net (4 yanlış 1 doğruyu götürür varsayımıyla) "+f2(net):"")+"</p></div>";
  h+="<div class=\"card tbl\"><table><thead><tr><th>Bölüm</th><th class=\"num\">Doğru</th><th class=\"num\">%</th></tr></thead><tbody>";
  SECS.forEach(function(b){var s=r.sec[b];if(s)h+="<tr><td>"+esc(BOL[b])+"</td><td class=\"num\">"+s[0]+" / "+s[1]+"</td><td class=\"num\">"+pct(s[0],s[1])+"</td></tr>";});
  h+="</tbody></table></div>";
  if(r.wrong.length){
    h+=geriBildirim(r.wrong.map(function(id){return BYID[id];}));
    h+="<div class=\"group\"><h3>Yanlış cevaplanan sorular</h3><ul class=\"wrongs\">";
    r.wrong.slice(0,40).forEach(function(id){var x=BYID[id];h+="<li><span>"+qhtml(x.q)+"</span><span class=\"ans\">"+esc(x.o[x.a])+"</span><span class=\"src\">"+esc(x.d)+"</span></li>";});
    var rw=r.wrong.map(function(id){return BYID[id];}),ng=ozGroups(rw).length;
    h+="</ul><button class=\"btn primary block\" data-act=\"redoWrong\">Bu yanlışları tekrar çöz</button>"
      +(ng?"<button class=\"btn block\" data-act=\"ozetResult\">Yanlışların konu özeti ("+ng+")</button>":"")+"</div>";
  }
  if(r.kind==="exam")h+="<button class=\"btn primary block\" data-act=\"sonDeneme\">Bu denemenin ayrıntılı analizi</button><button class=\"btn block\" data-act=\"anDeneme\">Bütün denemelerin analizi</button>";
  h+="<button class=\"btn block\" data-act=\"home\">Tamam</button>";
  return h;
}

/* --- Konu özetleri ekranı (yanlışlardan) --- */
function ozetList(){
  if(ui.ozetFrom==="result"&&ui.result)return ui.result.wrong.map(function(id){return BYID[id];});
  return wrongList();
}
function renderOzet(){
  var fromRes=ui.ozetFrom==="result"&&ui.result;
  ttl.textContent="Konu özetleri";
  var g=ozGroups(ozetList());
  if(!g.length)return "<p class=\"empty\">Konu özeti gösterilecek yanlış soru yok.</p>";
  var h="<p class=\"lead\">"+(fromRes?"Bu oturumda":"Şu an")+" yanlış olan sorular dayanak maddelerine ve kavramlarına göre toplandı; en çok yanlış yaptığın konu en üstte. Madde metinleri resmî metinden birebir alınmıştır.</p>";
  g.slice(0,ui.ozetN).forEach(function(o){
    var x=o.x;
    h+="<article class=\"card ozcard\"><div class=\"qmeta\"><span>"+esc(SEC_SHORT[x.b])+"</span><span>"+esc(x.k)+"</span><span class=\"flag\">"+o.n+" yanlış soru</span></div>"+ozBody(x)+"</article>";
  });
  if(g.length>ui.ozetN)h+="<button class=\"btn block\" data-act=\"ozetMore\">Daha fazla göster ("+(g.length-ui.ozetN)+")</button>";
  return h;
}

/* --- Deneme --- */
function drawExam(n){
  var per=Math.floor(n/4),out=[];
  SECS.forEach(function(b){out=out.concat(shuffle(Q.filter(function(x){return x.b===b;})).slice(0,per));});
  var rest=shuffle(Q.filter(function(x){return out.indexOf(x)<0;}));
  while(out.length<n&&rest.length)out.push(rest.pop());
  return out;
}
function dEk(n){var s=n%10;return s===0?(n%100===10||n%100===30?"u":n%100===40||n%100===60||n%100===90?"ı":n%100===20||n%100===50?"yi":"i"):{1:"i",2:"yi",3:"ü",4:"ü",5:"i",6:"yı",7:"yi",8:"i",9:"u"}[s];}
function renderExam(){
  ttl.textContent="Deneme sınavı";
  var h="";
  if(SES&&SES.kind==="exam"&&!SES.done){
    var answered=Object.keys(SES.picks).length;
    h+="<button class=\"resume\" data-act=\"resume\"><small>Devam eden deneme</small><b>"+esc(SES.title)+"</b><span>"+answered+" / "+SES.ids.length+" işaretlendi · başlangıç "+fmtDate(SES.start)+"</span></button>";
  }
  if(S.exams.length){var sd=S.exams[0];h+="<button class=\"resume\" data-deneme=\""+sd.t+"\"><small>Son deneme</small><b>"+esc(denemeAd(sd))+" · "+f2(net(sd))+" net</b><span>"+fmtDate(sd.t)+" · ayrıntılı analizi aç</span></button>";}
  var pk=S.pd||1;
  h+="<div class=\"card\"><h2>Proje denemesi</h2><p class=\"lead\">100 soru; dağılım dört projedeki sınav paylarıyla aynıdır. Deneme 1–4 haritadaki birimleri sırayla dolaşır, sonraki denemeler turu yeni sorularla yineler. Havuzda Genel Kültür sorusu olmadığından o 8 soruluk pay Diğer Konular'dan tamamlanır.</p>"
    +"<div class=\"seg\" role=\"group\" aria-label=\"Deneme numarası\">"+[0,1,2,3].map(function(d){var n=pk+d;return "<button data-pd=\""+n+"\" aria-pressed=\""+((ui.pd||pk)===n)+"\">"+n+"</button>";}).join("")+"</div>"
    +"<button class=\"btn primary block\" data-act=\"startProje\">Deneme "+(ui.pd||pk)+"’"+dEk(ui.pd||pk)+" başlat</button></div>";
  h+="<div class=\"card\"><h2>Rastgele deneme</h2><p class=\"lead\">Sorular dört bölümden eşit sayıda (%25) rastgele seçilir. Cevaplar sonda gösterilir; boş bırakılan sorular yanlış sayılmaz.</p>"
    +"<div class=\"seg\" role=\"group\" aria-label=\"Soru sayısı\">"+[20,40,80,100].map(function(n){return "<button data-examn=\""+n+"\" aria-pressed=\""+(ui.examN===n)+"\">"+n+" soru</button>";}).join("")+"</div>"
    +"<button class=\"btn primary block\" data-act=\"startExam\">Denemeyi başlat</button></div>";
  if(S.exams.length){
    h+='<div class="group"><h3>Önceki denemeler</h3><button class="btn block" data-act="anDeneme">Deneme analizi</button>'+denemeSatir(S.exams.slice(0,12))+'</div>';
  }
  return h;
}

/* --- Analiz ekranları (İlerleme › Deneme analizi / Soru analizi) --- */
function f1(x){return x.toFixed(1).replace('.',',');}
function f2(x){return x.toFixed(2).replace('.',',').replace(/,?0+$/,'');}
function isr(x){return (x>0?'+':(x<0?'−':''))+f1(Math.abs(x));}
function yanlisSay(e){return e.n-e.ok-e.blank;}
function net(e){return e.ok-yanlisSay(e)/4;}
function net100(l){var n=0,t=0;l.forEach(function(e){t+=net(e);n+=e.n;});return n?t/n*100:0;}
function denemeAd(e){return e.ad||(e.n+' soruluk deneme');}
function dersAd(k){return k.slice(2);}
function meter3(o){var n=o[0]+o[1]+o[2];return '<span class="meter"><i class="g" style="width:'+(o[0]/n*100)+'%"></i><i class="r" style="width:'+(o[1]/n*100)+'%"></i></span>';}
function karo(b,l,s){return '<div class="tile stat"><span class="big">'+b+'</span><span class="lab">'+l+'</span><span class="sub">'+s+'</span></div>';}
function bolumTopla(l){var o={};l.forEach(function(e){SECS.forEach(function(b){var s=e.sec&&e.sec[b];if(s){o[b]=o[b]||[0,0];o[b][0]+=s[0];o[b][1]+=s[1];}});});return o;}
function dersBirlestir(l){var o={};l.forEach(function(e){Object.keys(e.k||{}).forEach(function(k){var a=e.k[k],c=o[k]=o[k]||[0,0,0];for(var i=0;i<3;i++)c[i]+=a[i];});});return o;}
function kayipSirala(o){return Object.keys(o).map(function(k){var a=o[k];return {k:k,a:a,n:a[0]+a[1]+a[2],kayip:a[1]+a[2]};}).sort(function(p,q){return q.kayip-p.kayip||q.kayip/q.n-p.kayip/p.n;});}
function denemeYanlis(l){var s={},o=[];l.forEach(function(e){(e.q||[]).forEach(function(a){if(a[1]===0&&!s[a[0]]&&BYID[a[0]]){s[a[0]]=1;o.push(BYID[a[0]]);}});});return o;}
/* geri çıkarılan denemelerde konusu bilinmeyen soru sayıları */
function eksikSay(e){var c=[0,0,0];(e.q||[]).forEach(function(a){if(dersKey(a[0]))c[a[1]===1?0:(a[1]===0?1:2)]++;});return {d:Math.max(0,e.ok-c[0]),y:Math.max(0,yanlisSay(e)-c[1]),b:Math.max(0,e.blank-c[2])};}
function eksikNot(l){
  var d=0,y=0,b=0,n=0;l.forEach(function(e){var x=eksikSay(e);d+=x.d;y+=x.y;b+=x.b;n+=e.n;});
  if(!(d+y+b))return '';
  return '<p class="lead">'+n+' sorunun '+(d+y+b)+' tanesinin dersi bilinmiyor ('+d+' doğru, '+y+' yanlış, '+b+' boş): bu denemeler ayrıntı saklanmadan önce çözüldü; sonradan yeniden cevaplanan ve boş bırakılan sorular geri bulunamadı. Bölüm sonuçları ve net tamdır.</p>';
}
function dersListe(l,max){
  var s=kayipSirala(dersBirlestir(l)).filter(function(o){return o.kayip;}),h='';
  if(!s.length)return '';
  AD=[];
  s.slice(0,max||99).forEach(function(o){
    var ids=denemeYanlis(l).filter(function(x){return x.b+'|'+x.k===o.k;});
    h+='<button class="row" data-ad="'+AD.length+'"'+(ids.length?'':' disabled')+'><span class="t">'+esc(dersAd(o.k))+'</span><span class="n">%'+pct(o.a[0],o.n)+'</span>'+meter3(o.a)+'<span class="s">'+o.a[0]+' doğru, '+o.a[1]+' yanlış'+(o.a[2]?', '+o.a[2]+' boş':'')+' · '+o.n+' soru</span></button>';
    AD.push({ad:dersAd(o.k),l:ids});
  });
  return '<div class="list">'+h+'</div>'+(max&&s.length>max?'<button class="btn block" data-act="adHepsi">Bütün dersleri göster ('+s.length+')</button>':'');
}
var AD=[];
function netGrafik(l){
  var s=l.slice(0,12).reverse();if(s.length<2)return '';
  var W=Math.max(280,Math.min(view.clientWidth||360,760)-66),H=170,L=28,R=34,T=16,B=24,
    v=s.map(function(e){return net100([e]);}),lo=Math.min(0,Math.floor(Math.min.apply(null,v)/25)*25),
    X=function(i){return L+(W-L-R)*i/(s.length-1);},Y=function(y){return T+(H-T-B)*(100-y)/(100-lo);},h='';
  for(var g=lo;g<=100;g+=25)h+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(g)+'" y2="'+Y(g)+'" class="gr"/><text x="'+(L-6)+'" y="'+(Y(g)+3.5)+'" text-anchor="end">'+g+'</text>';
  h+='<polyline class="ln" points="'+v.map(function(y,i){return X(i).toFixed(1)+','+Y(y).toFixed(1);}).join(' ')+'"/>';
  s.forEach(function(e,i){h+='<g data-deneme="'+e.t+'" role="button" tabindex="0" aria-label="'+esc(fmtDate(e.t))+', 100 üzerinden net '+f1(v[i])+'"><circle class="hit" cx="'+X(i)+'" cy="'+Y(v[i])+'" r="15"/><circle class="pt" cx="'+X(i)+'" cy="'+Y(v[i])+'" r="4.5"/><title>'+esc(denemeAd(e)+' · '+fmtDate(e.t))+' · net '+f1(v[i])+'</title></g>';});
  h+='<text class="vl" x="'+(X(s.length-1)+8)+'" y="'+(Y(v[v.length-1])+4)+'">'+f1(v[v.length-1])+'</text>';
  var kd=function(t){return new Date(t).toLocaleDateString('tr-TR',{day:'numeric',month:'short'});};
  h+='<text x="'+L+'" y="'+(H-6)+'">'+kd(s[0].t)+'</text><text x="'+(W-R)+'" y="'+(H-6)+'" text-anchor="end">'+kd(s[s.length-1].t)+'</text>';
  return '<div class="card"><h3>Net gidişi (100 soru üzerinden)</h3><svg class="gfx" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Denemelerin 100 soru üzerinden neti">'+h+'</svg><p class="lead">'+(l.length>12?'Son 12 deneme. ':'')+'Noktaya dokununca o deneme açılır.</p></div>';
}
function denemeYorum(l){
  var o=[],a,b;
  if(l.length>=6){a=net100(l.slice(0,3));b=net100(l.slice(3));o.push('Son 3 denemede net '+f1(a)+', öncekilerde '+f1(b)+' (100 soru üzerinden '+isr(a-b)+').');}
  else if(l.length>1){a=net100([l[0]]);b=net100(l.slice(1));o.push('Son denemede net '+f1(a)+', öncekilerin ortalaması '+f1(b)+' (100 soru üzerinden '+isr(a-b)+').');}
  var s=bolumTopla(l),z=SECS.filter(function(x){return s[x]&&s[x][1]>=5;}).sort(function(p,q){return s[p][0]/s[p][1]-s[q][0]/s[q][1];});
  if(z.length>1){var w=z[0],g=z[z.length-1];if(pct(s[w][0],s[w][1])!==pct(s[g][0],s[g][1]))o.push('En zayıf bölüm '+BOL[w]+' (%'+pct(s[w][0],s[w][1])+'), en güçlü bölüm '+BOL[g]+' (%'+pct(s[g][0],s[g][1])+').');}
  var k=kayipSirala(dersBirlestir(l)).filter(function(x){return x.kayip;}),t=k.reduce(function(n,x){return n+x.kayip;},0);
  if(k.length>2)o.push('Dersi bilinen '+t+' kayıp sorunun '+k.slice(0,3).reduce(function(n,x){return n+x.kayip;},0)+' tanesi üç dersten: '+k.slice(0,3).map(function(x){return dersAd(x.k)+' ('+x.kayip+')';}).join(', ')+'.');
  var y=0,bs=0;l.forEach(function(e){y+=yanlisSay(e);bs+=e.blank;});
  var tt=turTopla(l),tz=Object.keys(tt).filter(function(x){return tt[x][0]+tt[x][1]+tt[x][2]>=5;}).sort(function(p,q){var a=tt[p],b=tt[q];return a[0]/(a[0]+a[1]+a[2])-b[0]/(b[0]+b[1]+b[2]);});
  if(tz.length>1){var ta=tt[tz[0]];o.push('En zayıf soru türü: '+TUR[tz[0]]+' ('+(ta[0]+ta[1]+ta[2])+' soruda '+ta[0]+' doğru).');}
  if(y)o.push(y+' yanlış, doğrulardan '+f2(y/4)+' net götürdü'+(bs?'; '+bs+' soru boş kaldı.':'; boş soru yok.'));
  return '<div class="card"><h3>Değerlendirme</h3><ul class="yorum">'+o.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul></div>';
}
function bolumTablo(l,karsi){
  var s=bolumTopla(l),k=karsi&&karsi.length?bolumTopla(karsi):null,h='<div class="card tbl"><h3>Bölümler</h3><table><thead><tr><th>Bölüm</th><th class="num">Doğru</th><th class="num">%</th>'+(k?'<th class="num">Diğerleri %</th>':'')+'</tr></thead><tbody>';
  SECS.forEach(function(b){if(s[b])h+='<tr><td>'+esc(BOL[b])+'</td><td class="num">'+s[b][0]+' / '+s[b][1]+'</td><td class="num">'+pct(s[b][0],s[b][1])+'</td>'+(k?'<td class="num">'+(k[b]?pct(k[b][0],k[b][1]):'–')+'</td>':'')+'</tr>';});
  return h+'</tbody></table></div>';
}
function denemeSatir(l){return '<div class="list">'+l.map(function(e){return '<button class="row" data-deneme="'+e.t+'"><span class="t">'+esc(denemeAd(e))+'</span><span class="n">'+f2(net(e))+' net</span>'+meter3([e.ok,yanlisSay(e),e.blank])+'<span class="s">'+fmtDate(e.t)+' · '+e.ok+' doğru, '+yanlisSay(e)+' yanlış, '+e.blank+' boş · '+Math.round(e.dur/60000)+' dk</span></button>';}).join('')+'</div>';}
function anSeg(){return '<div class="seg" role="group" aria-label="Analiz türü">'+[['deneme','Denemeler'],['soru','Sorular']].map(function(s){return '<button data-an="'+s[0]+'" aria-pressed="'+((ui.an||'deneme')===s[0])+'">'+s[1]+'</button>';}).join('')+'</div>';}
function raporKart(){return paylasKart('rapor','Bütün denemelerin ve soruların özeti metin olarak gider; çalışma planı çıkarttırabilirsin.');}
function renderAnaliz(){
  ttl.textContent='Geçmiş analizi';
  return anSeg()+((ui.an||'deneme')==='soru'?soruAnaliz():denemeAnaliz());
}
function denemeAnaliz(){
  var l=S.exams;
  if(!l.length)return '<p class="empty">Henüz bitirilmiş deneme yok. Bitirdiğin her deneme burada ders ve konu düzeyinde çözümlenir.</p>';
  var n=0,d=0,sure=0,en=l[0];l.forEach(function(e){n+=e.n;d+=e.ok;sure+=e.dur;if(net100([e])>net100([en]))en=e;});
  var h='<div class="tiles">'+karo(l.length,'Deneme',n+' soru')+karo(f1(net100(l)),'Ortalama net','100 soru üzerinden · doğru %'+pct(d,n))
    +karo(f1(net100([en])),'En iyi net',fmtDate(en.t))+karo(Math.round(sure/n/1000)+' sn','Soru başına süre','Bütün denemeler')+'</div>';
  h+=denemeYorum(l)+netGrafik(l)+bolumTablo(l)+turTablo(l);
  var dl=dersListe(l,ui.adAll?0:10),en2=eksikNot(l);
  if(dl||en2)h+='<div class="group"><h3>Derslere göre kayıp</h3>'+(dl?'<p class="lead">En çok soru kaybettiğin ders üstte. Derse dokununca denemelerde yanlış yaptığın sorular yeniden sorulur.</p>'+dl:'')+en2+'</div>';
  var y=denemeYanlis(l),hala=y.filter(function(x){var a=S.ans[x.id];return !a||a.r===0;});
  if(hala.length)h+='<p class="lead">Aşağıda, denemelerde yanlış yapıp henüz doğru cevaplamadığın sorular konularına göre sıralanır.</p>'+geriBildirim(hala);
  h+='<div class="group"><h3>Bütün denemeler</h3>'+denemeSatir(l)+'</div>'+raporKart();
  return h;
}
/* Soru türü: kök ve seçenek biçiminden; her soru tek türe girer */
var TUR={sayi:'Süre, sayı ve oran',olumsuz:'Olumsuz kök (değildir, yanlıştır)',vaka:'Vaka ve öncüllü (I, II, III)',duz:'Doğrudan bilgi'};
var RE_OL=/(değildir|yanlıştır|yoktur|söylenemez|almaz|bulunmaz|olamaz|sayılmaz|beklenmez|girmez|edilemez|verilemez|yapılamaz|gerekmez|uygulanmaz|olmayan[ıi]?|almayan|bulunmayan|sayılmayan|girmeyen|yanlış olan[ıi]?|değil)(?=[\s?.]|$)/,
  RE_SA=/\d|(^|\s)(iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|yarısı|üçte|dörtte)(?=\s|$|[,'’])/i;
function soruTur(x){
  var s=x.q.replace(/<br>/g,' ');
  if(x.o.filter(function(o){return o.length<60&&RE_SA.test(o);}).length>=4)return 'sayi';
  if(RE_OL.test(s.slice(-90)))return 'olumsuz';
  return s.length>230?'vaka':'duz';
}
function turTopla(l){var o={};l.forEach(function(e){(e.q||[]).forEach(function(a){var x=BYID[a[0]];if(!x)return;var t=soruTur(x),c=o[t]=o[t]||[0,0,0];c[a[1]===1?0:(a[1]===0?1:2)]++;});});return o;}
function turTablo(l){
  var o=turTopla(l),k=Object.keys(TUR).filter(function(t){return o[t];});if(!k.length)return '';
  return '<div class="card tbl"><h3>Soru türleri</h3><table><thead><tr><th>Tür</th><th class="num">Doğru</th><th class="num">Yanlış</th><th class="num">Boş</th><th class="num">%</th></tr></thead><tbody>'+k.map(function(t){var c=o[t];return '<tr><td>'+TUR[t]+'</td><td class="num">'+c[0]+'</td><td class="num">'+c[1]+'</td><td class="num">'+c[2]+'</td><td class="num">'+pct(c[0],c[0]+c[1]+c[2])+'</td></tr>';}).join('')+'</tbody></table></div>';
}
/* Tek denemenin Claude'a verilecek ayrıntılı dökümü */
function denemeRapor(e){
  var r=['DENEME RAPORU · '+denemeAd(e)+' · '+fmtDate(e.t),''],dg=S.exams.filter(function(x){return x!==e;});
  r.push(e.ok+' doğru, '+yanlisSay(e)+' yanlış, '+e.blank+' boş / '+e.n+' soru · net '+f2(net(e))+' · süre '+fmtDur(e.dur));
  if(dg.length)r.push('100 üzerinden net '+f1(net100([e]))+'; diğer '+dg.length+' denemede '+f1(net100(dg)));
  r.push('','BÖLÜMLER');SECS.forEach(function(b){var s=e.sec&&e.sec[b];if(s)r.push('- '+BOL[b]+': '+s[0]+'/'+s[1]);});
  r.push('','DERSLER (doğru/yanlış/boş)');kayipSirala(e.k||{}).forEach(function(o){r.push('- '+dersAd(o.k)+': '+o.a.join('/'));});
  var z=eksikSay(e);if(z.d+z.y+z.b)r.push('(Dersi bilinmeyen: '+z.d+' doğru, '+z.y+' yanlış, '+z.b+' boş.)');
  var t=turTopla([e]);r.push('','SORU TÜRLERİ (doğru/yanlış/boş)');Object.keys(TUR).forEach(function(k){if(t[k])r.push('- '+TUR[k]+': '+t[k].join('/'));});
  [[0,'YANLIŞLAR'],[-1,'BOŞLAR']].forEach(function(g){
    var q=(e.q||[]).filter(function(a){return a[1]===g[0]&&BYID[a[0]];});if(!q.length)return;
    r.push('',g[1]+' ('+q.length+')');
    q.forEach(function(a,i){var x=BYID[a[0]],s=x.q.replace(/<br>/g,' ');
      r.push((i+1)+'. ['+x.k+' › '+birimAd(x.h)+'] '+(s.length>420?s.slice(0,420)+'…':s));
      if(a[1]===0&&a[2]!=null&&x.o[a[2]]!=null)r.push('   Cevabım: '+x.o[a[2]]);
      r.push('   Doğru: '+x.o[x.a]+' · '+x.d);});
  });
  return r.join('\n');
}
/* Android kabuğu (SHApp) varsa paylaşım menüsü; yoksa pano */
function paylasKart(act,ac){var n=!!(window.SHApp&&window.SHApp.share);return '<div class="card"><h3>Claude’a gönder</h3><p class="lead">'+ac+'</p>'+(n?'<button class="btn primary" data-act="'+act+'" data-yol="p">Claude’a gönder</button>':'')+'<button class="btn" data-act="'+act+'">Raporu kopyala</button><textarea id="rpTxt" rows="5" hidden readonly aria-label="Rapor metni"></textarea><p class="lead" id="rpMsg" role="status"></p></div>';}
function metinVer(t,el){
  var m=document.getElementById('rpMsg'),ta=document.getElementById('rpTxt'),A=window.SHApp;
  function ok(){m.textContent='Rapor panoya kopyalandı. Claude sohbetine yapıştır.';}
  function man(){ta.hidden=false;ta.value=t;ta.focus();ta.select();var k=false;try{k=document.execCommand('copy');}catch(e){}if(k)ok();else m.textContent='Kutudaki metni elle kopyala.';}
  try{
    if(A&&el&&el.getAttribute('data-yol')==='p'){A.share(t);m.textContent='Açılan menüden Claude’u seç.';return;}
    if(A&&A.copy){A.copy(t);ok();return;}
  }catch(e){}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(ok,man);else man();
}
function curDeneme(){return S.exams.filter(function(e){return e.t===ui.dn;})[0];}
function renderDeneme(){
  var e=curDeneme();if(!e){route.screen='analiz';return renderAnaliz();}
  ttl.textContent=denemeAd(e);
  var dg=S.exams.filter(function(x){return x!==e;}),y=yanlisSay(e);
  var h='<div class="card"><h3>'+fmtDate(e.t)+'</h3><div class="score">'+f2(net(e))+'<small> net · '+e.ok+' / '+e.n+' doğru</small></div>'+meter3([e.ok,y,e.blank])
    +'<p class="lead">'+y+' yanlış, '+e.blank+' boş · süre '+fmtDur(e.dur)+' · soru başına '+Math.round(e.dur/e.n/1000)+' sn'+(dg.length?' · 100 üzerinden net '+f1(net100([e]))+', diğer denemelerde '+f1(net100(dg)):'')+'. Net, 4 yanlış 1 doğruyu götürür varsayımıyla hesaplandı.</p></div>';
  h+=paylasKart('dnRapor','Bu denemenin sonucu, yanlış ve boş soruların cevaplarıyla birlikte metin olarak gider; yanlışlarını tek tek çözümletebilirsin.');
  h+=denemeYorum([e])+bolumTablo([e],dg)+turTablo([e]);
  var dl=dersListe([e],ui.adAll?0:10),en=eksikNot([e]);
  if(dl||en)h+='<div class="group"><h3>Derslere göre kayıp</h3>'+dl+en+'</div>';
  var yl=denemeYanlis([e]);
  if(yl.length)h+=geriBildirim(yl);
  [[0,'Yanlış cevaplanan sorular'],[-1,'Boş bırakılan sorular']].forEach(function(g){
    var q=(e.q||[]).filter(function(a){return a[1]===g[0];}),v=q.filter(function(a){return BYID[a[0]];});
    if(!q.length)return;
    h+='<details class="gbd"><summary><span>'+g[1]+'</span><b>'+q.length+' soru</b></summary><ul class="wrongs ic">'+v.map(function(a){var x=BYID[a[0]];
      return '<li><span>'+qhtml(x.q)+'</span>'+(a[1]===0&&a[2]!=null&&x.o[a[2]]!=null?'<span class="sen">Senin cevabın: '+esc(x.o[a[2]])+'</span>':'')+'<span class="ans">Doğru: '+esc(x.o[x.a])+'</span><span class="src">'+esc(x.k)+' · '+esc(x.d)+'</span></li>';}).join('')+'</ul>'
      +(q.length>v.length?'<p class="lead ic">'+(q.length-v.length)+' soru havuzdan çıkarıldığı için metni gösterilemiyor.</p>':'')+'</details>';
  });
  var bl=(e.q||[]).filter(function(a){return a[1]===-1&&BYID[a[0]];}).length;
  if(yl.length)h+='<button class="btn primary block" data-act="dnYanlis">Bu denemenin yanlışlarını çöz ('+yl.length+')</button>';
  if(bl)h+='<button class="btn block" data-act="dnBos">Boş bıraktıklarını çöz ('+bl+')</button>';
  return h;
}
function birimAd(h){var m=/^(.+?)(\d+)$/.exec(h||''),t=m&&HM[m[1]],u=t&&t.u[+m[2]-1];return u?((u[0]?(/^Ek/.test(u[0])?'':'m.')+u[0].replace(/,/g,', ')+' · ':'')+u[1]):'Diğer';}
function gunGrafik(){
  var g=[],mx=0,d=new Date();d.setHours(12,0,0,0);
  for(var i=13;i>=0;i--){var t=new Date(d);t.setDate(d.getDate()-i);var v=(S.log||{})[gunKey(t.getTime())]||[0,0];g.push({t:t,v:v});mx=Math.max(mx,v[0]);}
  var tn=g.reduce(function(n,x){return n+x.v[0];},0),td=g.reduce(function(n,x){return n+x.v[1];},0),ak=g.filter(function(x){return x.v[0];}).length;
  var h='<div class="card"><h3>Son 14 gün</h3>';
  if(!tn)return h+'<p class="lead">Son 14 günde cevaplanan soru yok.</p></div>';
  h+='<div class="gun" role="group" aria-label="Günlere göre cevaplanan soru">'+g.map(function(x){var y=x.v[0]-x.v[1],ad=x.t.toLocaleDateString('tr-TR',{day:'numeric',month:'long'})+': '+x.v[0]+' cevap, '+x.v[1]+' doğru, '+y+' yanlış';
    return '<button data-gun="'+esc(ad)+'" title="'+esc(ad)+'" aria-label="'+esc(ad)+'"><span class="sut">'+(y?'<i class="r" style="height:'+(y/mx*100)+'%"></i>':'')+(x.v[1]?'<i class="g" style="height:'+(x.v[1]/mx*100)+'%"></i>':'')+'</span><small>'+x.t.getDate()+'</small></button>';}).join('')+'</div>'
    +'<div class="lej"><span><i class="g"></i>Doğru</span><span><i class="r"></i>Yanlış</span></div>'
    +'<p class="lead" id="gunMsg" role="status">'+ak+' günde '+tn+' cevap, %'+pct(td,tn)+' doğru. En yoğun gün '+mx+' cevap. Güne dokununca sayısı görünür.</p>';
  if(S.log0&&g[0].t.getTime()<S.log0)h+='<p class="lead">'+new Date(S.log0).toLocaleDateString('tr-TR',{day:'numeric',month:'long'})+' öncesinde yalnız her sorunun son cevabı sayılır.</p>';
  return h+'</div>';
}
function soruAnaliz(){
  var p=ui.sp||0,cut=p?now()-p*864e5:0,l=Q.filter(function(x){var a=S.ans[x.id];return a&&(a.t||0)>=cut;});
  var h='<div class="chips">'+[[0,'Tümü'],[30,'Son 30 gün'],[7,'Son 7 gün']].map(function(s){return '<button class="chip" data-sp="'+s[0]+'" aria-pressed="'+(p===s[0])+'">'+s[1]+'</button>';}).join('')+'</div>';
  if(!l.length)return h+'<p class="empty">Bu dönemde cevaplanan soru yok.</p>';
  var st=statsOf(l),top=0,yt=0,duz=[],inat=[];
  l.forEach(function(x){var a=S.ans[x.id];top+=a.n;yt+=a.w;if(a.r&&a.w)duz.push(x);if(!a.r&&a.w>1)inat.push(x);});
  AS={duz:duz,inat:inat};
  h+='<div class="tiles">'+karo(st.seen,'Çözülen soru',Q.length+' soruluk havuzdan')+karo('%'+pct(st.ok,st.seen),'Güncel başarı',st.ok+' doğru, '+st.bad+' yanlış (son cevap)')
    +'<button class="tile mark" data-act="asDuz"'+(duz.length?'':' disabled')+'><span class="big">'+duz.length+'</span><span class="lab">Düzelttiğin</span><span class="sub">Önce yanlış, son cevap doğru</span></button>'
    +'<button class="tile bad" data-act="asInat"'+(inat.length?'':' disabled')+'><span class="big">'+inat.length+'</span><span class="lab">Yinelenen yanlış</span><span class="sub">En az iki kez yanlış, hâlâ yanlış</span></button></div>';
  h+='<p class="lead">Bu sorulara toplam '+top+' cevap verdin; %'+pct(top-yt,top)+' doğru.</p>'+gunGrafik();
  var m={};l.forEach(function(x){var k=x.b+'|'+x.k;(m[k]=m[k]||[]).push(x);});
  var dl=Object.keys(m).map(function(k){return {k:k,l:m[k],s:statsOf(m[k])};}).sort(function(a,b){return (a.s.seen<5)-(b.s.seen<5)||a.s.ok/a.s.seen-b.s.ok/b.s.seen||b.s.seen-a.s.seen;});
  h+='<div class="group"><h3>Ders ve konu başarısı</h3><p class="lead">Başarısı en düşük ders üstte; 5’ten az soru çözdüğün dersler sonda. Dersi açınca konular, konuya dokununca o konunun soruları gelir.</p>';
  dl.forEach(function(o){
    var u={};o.l.forEach(function(x){(u[x.h]=u[x.h]||[]).push(x);});
    h+='<details class="gbd an"><summary><span>'+esc(dersAd(o.k))+'<small>'+o.s.ok+' doğru, '+o.s.bad+' yanlış</small></span><b>%'+pct(o.s.ok,o.s.seen)+'</b></summary>'
      +Object.keys(u).map(function(k){return {k:k,s:statsOf(u[k])};}).sort(function(a,b){return b.s.bad-a.s.bad||b.s.seen-a.s.seen;}).map(function(r){
        return '<button class="row" data-birim="'+r.k+'"><span class="t">'+esc(birimAd(r.k))+'</span><span class="n">%'+pct(r.s.ok,r.s.seen)+'</span>'+meter3([r.s.ok,r.s.bad,0])+'<span class="s">'+r.s.ok+' doğru, '+r.s.bad+' yanlış</span></button>';}).join('')+'</details>';
  });
  h+='</div>';
  var zor=l.filter(function(x){return S.ans[x.id].w>1;}).sort(function(a,b){return S.ans[b.id].w-S.ans[a.id].w||S.ans[a.id].r-S.ans[b.id].r;}).slice(0,15);
  if(zor.length)h+='<details class="gbd"><summary><span>En çok yanıldığın sorular</span><b>'+zor.length+' soru</b></summary><ul class="wrongs ic">'+zor.map(function(x){var a=S.ans[x.id];return '<li><span>'+qhtml(x.q)+'</span><span class="sen">'+a.n+' cevapta '+a.w+' yanlış · son cevap '+(a.r?'doğru':'yanlış')+'</span><span class="ans">Doğru: '+esc(x.o[x.a])+'</span><span class="src">'+esc(x.k)+' · '+esc(x.d)+'</span></li>';}).join('')+'</ul></details>';
  var sil=Object.keys(S.ans).filter(function(id){return !BYID[id];}).length;
  if(sil)h+='<p class="lead">Havuzdan sonradan çıkarılan sorulara verdiğin '+sil+' cevap bu sekmede sayılmaz.</p>';
  return h+raporKart();
}
var AS={duz:[],inat:[]};
function raporMetni(){
  var l=S.exams,r=['SORU HAVUZU ANALİZ RAPORU · '+fmtDate(now()),''],s;
  r.push('DENEMELER ('+l.length+')');
  l.forEach(function(e){r.push(fmtDate(e.t)+' · '+denemeAd(e)+' · '+e.ok+'D '+yanlisSay(e)+'Y '+e.blank+'B · net '+f2(net(e))+' · '+Math.round(e.dur/60000)+' dk · '+SECS.filter(function(b){return e.sec&&e.sec[b];}).map(function(b){return SEC_SHORT[b]+' '+e.sec[b][0]+'/'+e.sec[b][1];}).join(', '));});
  if(l.length){r.push('','Denemelerde ders kaybı (doğru/yanlış/boş):');kayipSirala(dersBirlestir(l)).forEach(function(o){r.push('- '+dersAd(o.k)+': '+o.a.join('/'));});
    var z=0;l.forEach(function(e){var x=eksikSay(e);z+=x.d+x.y+x.b;});if(z)r.push('(Dersi bilinmeyen '+z+' soru dahil değil.)');}
  s=statsOf(Q);r.push('','TÜM SORULAR (son cevaba göre): '+s.seen+' çözüldü, '+s.ok+' doğru, '+s.bad+' yanlış');
  SECS.forEach(function(b){KONU[b].forEach(function(k){var t=statsOf(Q.filter(function(x){return x.b===b&&x.k===k;}));if(t.seen)r.push('- '+k+': '+t.ok+'/'+t.seen+' (%'+pct(t.ok,t.seen)+')');});});
  var g={};wrongList().forEach(function(x){var a=x.k+' › '+birimAd(x.h);g[a]=(g[a]||0)+1;});
  var gl=Object.keys(g).sort(function(a,b){return g[b]-g[a];}).slice(0,25);
  if(gl.length){r.push('','EN ÇOK YANLIŞ OLAN KONULAR:');gl.forEach(function(a){r.push('- '+a+': '+g[a]);});}
  return r.join('\n');
}
/* --- Tekrar --- */
function weakKonu(){
  var out=[];SECS.forEach(function(b){KONU[b].forEach(function(k){var l=Q.filter(function(x){return x.b===b&&x.k===k;}),s=statsOf(l);if(s.seen>=3)out.push({b:b,k:k,st:s,acc:s.ok/s.seen});});});
  return out.filter(function(o){return o.acc<0.8;}).sort(function(p,q){return p.acc-q.acc;}).slice(0,6);
}
function renderReview(){
  ttl.textContent="Tekrar";
  var w=wrongList(),m=markList(),nw=newList();
  var h="<p class=\"lead\">Son cevabı yanlış olan sorular burada toplanır; doğru cevapladığında listeden çıkar.</p><div class=\"tiles\">"
    +"<button class=\"tile bad\" data-act=\"revWrong\""+(w.length?"":" disabled")+"><span class=\"big\">"+w.length+"</span><span class=\"lab\">Yanlışlarım</span><span class=\"sub\">Karışık sırayla tekrar</span></button>"
    +"<button class=\"tile mark\" data-act=\"revMark\""+(m.length?"":" disabled")+"><span class=\"big\">"+m.length+"</span><span class=\"lab\">İşaretlediklerim</span><span class=\"sub\">Kitap simgesiyle işaretlenenler</span></button>"
    +"<button class=\"tile new\" data-act=\"revNew\""+(nw.length?"":" disabled")+"><span class=\"big\">"+nw.length+"</span><span class=\"lab\">Hiç çözmediklerim</span><span class=\"sub\">Rastgele 20 soru</span></button></div>";
  var og=ozGroups(w).length;
  h+="<button class=\"btn block\" data-act=\"ozetAll\""+(og?"":" disabled")+">Yanlışlarımın konu özetleri"+(og?" ("+og+")":"")+"</button>";
  h+=geriBildirim(w);
  var wk=weakKonu();
  h+="<div class=\"group\"><h3>Zayıf konular</h3>";
  if(wk.length){h+="<div class=\"list\">";wk.forEach(function(o){h+="<button class=\"row\" data-weak=\""+esc(o.b+"|"+o.k)+"\"><span class=\"t\">"+esc(o.k)+"</span><span class=\"n\">%"+Math.round(o.acc*100)+"</span>"+meter(o.st)+"<span class=\"s\">"+o.st.seen+" soruda "+o.st.ok+" doğru</span></button>";});h+="</div>";}
  else h+="<p class=\"lead\">En az üç soru çözdüğün konularda başarı %80'in altına düşerse burada listelenir.</p>";
  h+="</div>";
  return h;
}

/* --- İlerleme --- */
function renderStats(){
  ttl.textContent="İlerleme";
  var all=statsOf(Q);
  var h="<div class=\"card\"><h3>Genel durum</h3><div class=\"score\">"+all.seen+"<small> / "+all.n+" soru çözüldü</small></div><p class=\"lead\">Son cevaplara göre "+all.ok+" doğru, "+all.bad+" yanlış"+(all.seen?" · başarı %"+pct(all.ok,all.seen):"")+"</p>"+meter(all)+"</div>";
  h+='<div class="iki"><button class="btn primary" data-act="anDeneme">Deneme analizi</button><button class="btn primary" data-act="anSoru">Soru analizi</button></div>';
  h+="<div class=\"card\"><h3>Bölümler</h3><div class=\"bars\">";
  SECS.forEach(function(b){var s=statsOf(Q.filter(function(x){return x.b===b;}));h+="<div class=\"b\"><div><b>"+esc(BOL[b])+"</b><span>"+s.seen+"/"+s.n+(s.seen?" · %"+pct(s.ok,s.seen):"")+"</span></div>"+meter(s)+"</div>";});
  h+="</div></div>";
  h+="<div class=\"card tbl\"><h3>Konular</h3><table><thead><tr><th>Konu</th><th class=\"num\">Çözülen</th><th class=\"num\">Başarı</th></tr></thead><tbody>";
  SECS.forEach(function(b){KONU[b].forEach(function(k){var s=statsOf(Q.filter(function(x){return x.b===b&&x.k===k;}));h+="<tr><td>"+esc(k)+"</td><td class=\"num\">"+s.seen+" / "+s.n+"</td><td class=\"num\">"+(s.seen?"%"+pct(s.ok,s.seen):"–")+"</td></tr>";});});
  h+="</tbody></table></div>";
  h+="<div class=\"card\"><h3>İlerlemeyi sıfırla</h3><p class=\"lead\">Tüm cevaplar, işaretler ve deneme geçmişi silinir. Hesaba bağlıysan diğer cihazlarda da silinir.</p>";
  if(ui.confirmReset)h+="<div class=\"confirm\"><span>Emin misin?</span><button class=\"btn danger\" data-act=\"resetYes\">Evet, sıfırla</button><button class=\"btn\" data-act=\"resetNo\">Vazgeç</button></div>";
  else h+="<button class=\"btn danger\" data-act=\"reset\">Sıfırla</button>";
  h+="</div>";
  return h;
}

/* --- Bilgi --- */
var DL=null;
(async function(){try{if(window.claude&&window.claude.use){DL=await window.claude.use("downloads");if(DL&&route.tab==="info")refresh();}}catch(e){DL=null;}})();
function renderInfo(){
  ttl.textContent="Bilgi";
  var BI=window.BUILD_INFO||{};
  if(BI.web){
    var h="<div class=\"card prose\"><h2>Uygulama</h2><p>Son içerik güncellemesi: <b>"+esc(BI.tarih||"")+"</b> · "+(BI.soru||Q.length)+" soru."+(window.SHApp&&window.SHApp.surum?" APK sürümü "+esc(window.SHApp.surum())+".":"")+"</p><p>Uygulama her açılışta internet varsa yeni soruları kendiliğinden alır; internet yoksa son indirilen sürümle çalışır.</p></div>";
    h+="<div class=\"card prose\"><h2>İlerleme yedeği</h2><p>Cevapların, işaretlerin ve deneme geçmişin yalnızca bu telefonda tutulur. Uygulamayı silmeden önce yedeği kopyalayıp bir yere (ör. kendine mesaj) yapıştır; geri yüklemek için aşağıdaki kutuya yapıştırıp yükle.</p>"
      +"<button class=\"btn\" data-act=\"bkCopy\">Yedeği kopyala</button><textarea id=\"bkTxt\" rows=\"3\" style=\"width:100%;margin-top:10px;font:12px/1.4 monospace\" placeholder=\"Yedek metnini buraya yapıştır\"></textarea><button class=\"btn\" data-act=\"bkLoad\" style=\"margin-top:8px\">Yedeği yükle</button><p class=\"lead\" id=\"bkMsg\"></p></div>";
  } else {
  var h="<div class=\"card prose\"><h2>Telefona uygulama gibi ekle</h2>"
    +"<p><b>iPhone (Safari):</b></p><ol><li>Bu sayfayı Safari'de aç.</li><li>Alttaki Paylaş düğmesine dokun.</li><li>“Ana Ekrana Ekle”yi seç.</li></ol>"
    +"<p><b>Android (Chrome):</b></p><ol><li>Bu sayfayı Chrome'da aç.</li><li>Sağ üstteki üç noktaya dokun.</li><li>“Ana ekrana ekle”yi seç.</li></ol>"
    +"<p>Simge, her zaman aynı bağlantıyı açar; havuz güncellendiğinde yeni sorular otomatik gelir.</p></div>";
  h+="<div class=\"card prose\"><h2>İlerlemenin kaydı</h2><p>Hesabına girişliyken cevapların, işaretlerin ve deneme geçmişin hesabında saklanır; telefonda kaldığın yerden bilgisayarda devam edebilirsin. Üstteki etiket “Hesapta kayıtlı” yazıyorsa eşitleme açıktır, “Bu cihazda” yazıyorsa kayıt yalnızca bu tarayıcıdadır.</p></div>";
  h+="<div class=\"card prose\"><h2>İnternetsiz kopya</h2><p>Sayfanın tek dosyalık kopyasını telefona veya bilgisayara kaydedebilirsin. Kopya internet olmadan açılır; ancak ilerlemesi yalnızca o dosyanın açıldığı tarayıcıda tutulur ve havuz güncellemelerini almaz.</p>"
    +(DL?"<button class=\"btn\" data-act=\"download\">Kopyayı indir</button><p class=\"lead\" id=\"dlMsg\"></p>":"<p class=\"lead\">Bu görünümde dosya indirme kullanılamıyor.</p>")+"</div>";
  }
  h+="<div class=\"card prose\"><h2>Kapsam ve doğrulama</h2>"+document.getElementById("kapsamTpl").innerHTML+"</div>";
  h+="<div class=\"card prose\"><h2>Kaynaklar</h2><ul class=\"srclist\">"+Object.keys(SRC).map(function(k){var s=SRC[k];return "<li><span class=\"vb "+s.v+"\">"+VLAB[s.v]+"</span> "+(s.u?"<a href=\""+esc(s.u)+"\" target=\"_blank\" rel=\"noopener\">"+esc(s.t)+"</a>":esc(s.t))+"</li>";}).join("")+"</ul></div>";
  h+="<p class=\"lead\" style=\"text-align:center\">"+Q.length+" soru · 4 bölüm · "+SECS.reduce(function(n,b){return n+KONU[b].length;},0)+" konu</p>";
  return h;
}

/* --- olay bağlama --- */
var timerInt=null;
function bind(){
  clearInterval(timerInt);
  view.querySelectorAll("[data-sec]").forEach(function(b){b.onclick=function(){ui.sec=b.getAttribute("data-sec");refresh();};});
  view.querySelectorAll("[data-filter]").forEach(function(b){b.onclick=function(){ui.filter=b.getAttribute("data-filter");refresh();};});
  view.querySelectorAll("[data-order]").forEach(function(b){b.onclick=function(){ui.order=ui.order==="rand"?"seq":"rand";refresh();};});
  view.querySelectorAll("[data-examn]").forEach(function(b){b.onclick=function(){ui.examN=+b.getAttribute("data-examn");refresh();};});
  view.querySelectorAll("[data-konu]").forEach(function(b){b.onclick=function(){var p=b.getAttribute("data-konu").split("|"),bb=p[0],k=p.slice(1).join("|");
    startSession("study",k,studyPool().filter(function(x){return x.b===bb&&x.k===k;}),{shuffle:ui.order==="rand"});};});
  view.querySelectorAll("[data-prj]").forEach(function(b){b.onclick=function(){ui.prj=+b.getAttribute("data-prj");refresh();view.scrollTop=0;};});
  view.querySelectorAll("[data-pd]").forEach(function(b){b.onclick=function(){ui.pd=+b.getAttribute("data-pd");refresh();};});
  view.querySelectorAll("[data-birim]").forEach(function(b){b.onclick=function(){var id=b.getAttribute("data-birim"),m=/^(.+?)(\d+)$/.exec(id),t=HM[m[1]];
    startSession("study",t.ad+" · "+t.u[+m[2]-1][1].split(/[:;,]/)[0],birimSoru(id),{shuffle:true});};});
  view.querySelectorAll("[data-gb]").forEach(function(b){b.onclick=function(){var t=GB[+b.getAttribute("data-gb")];ui.result=null;
    startSession("review",t.ad+" · tekrar",t.ids.map(function(id){return BYID[id];}),{shuffle:true});};});
  view.querySelectorAll("[data-an]").forEach(function(b){b.onclick=function(){ui.an=b.getAttribute("data-an");refresh();view.scrollTop=0;};});
  view.querySelectorAll("[data-sp]").forEach(function(b){b.onclick=function(){ui.sp=+b.getAttribute("data-sp");refresh();};});
  view.querySelectorAll("[data-gun]").forEach(function(b){b.onclick=function(){document.getElementById("gunMsg").textContent=b.getAttribute("data-gun")+".";};});
  view.querySelectorAll("[data-ad]").forEach(function(b){b.onclick=function(){var o=AD[+b.getAttribute("data-ad")];ui.result=null;startSession("review",o.ad+" · deneme yanlışları",o.l,{shuffle:true});};});
  view.querySelectorAll("[data-deneme]").forEach(function(b){var f=function(){ui.dn=+b.getAttribute("data-deneme");ui.dnFrom=route.screen==="analiz"?"analiz":"";ui.anY=view.scrollTop;route.screen="deneme";refresh();view.scrollTop=0;};b.onclick=f;
    if(b.tagName!=="BUTTON")b.onkeydown=function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();f();}};});
  view.querySelectorAll("[data-weak]").forEach(function(b){b.onclick=function(){var p=b.getAttribute("data-weak").split("|"),bb=p[0],k=p.slice(1).join("|");
    startSession("review",k+" · tekrar",Q.filter(function(x){return x.b===bb&&x.k===k;}),{shuffle:true});};});
  view.querySelectorAll(".opt[data-oi]").forEach(function(b){b.onclick=function(){answer(+b.getAttribute("data-oi"));};});
  view.querySelectorAll("[data-act]").forEach(function(b){b.onclick=function(){act(b.getAttribute("data-act"),b);};});
  var card=document.getElementById("card");
  if(card){var sx=null,sy=null;
    card.addEventListener("touchstart",function(e){var t=e.touches[0];sx=t.clientX;sy=t.clientY;},{passive:true});
    card.addEventListener("touchend",function(e){if(sx==null)return;var t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;sx=null;
      if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5)move(dx<0?1:-1);},{passive:true});}
  var tm=document.getElementById("timer");
  if(tm&&SES){var upd=function(){tm.textContent=fmtDur(now()-SES.start);};upd();timerInt=setInterval(upd,1000);}
}
function act(a,el){
  if(a==="resume"){route.screen="play";askState={};refresh();view.scrollTop=0;}
  else if(a==="startAll"){var t=ui.sec==="all"?"Tüm bölümler":BOL[ui.sec];startSession("study",t,studyPool(),{shuffle:ui.order==="rand"});}
  else if(a==="startExam"){startSession("exam",ui.examN+" soruluk deneme",drawExam(ui.examN),{shuffle:true});}
  else if(a==="startProje"){var pn=ui.pd||S.pd||1;S.pd=pn+1;ui.pd=null;save();startSession("exam","Proje denemesi "+pn,drawProje(pn),{shuffle:false});}
  else if(a==="harita"){route.screen="harita";refresh();view.scrollTop=0;}
  else if(a==="anDeneme"||a==="anSoru"){ui.an=a==="anSoru"?"soru":"deneme";route.tab="stats";route.screen="analiz";refresh();view.scrollTop=0;}
  else if(a==="asDuz")startSession("review","Düzelttiklerim",AS.duz,{shuffle:true});
  else if(a==="asInat")startSession("review","Yinelenen yanlışlar",AS.inat,{shuffle:true});
  else if(a==="dnYanlis")startSession("review","Deneme yanlışları",denemeYanlis([curDeneme()]),{shuffle:true});
  else if(a==="dnBos")startSession("review","Boş bıraktıklarım",curDeneme().q.filter(function(q){return q[1]===-1&&BYID[q[0]];}).map(function(q){return BYID[q[0]];}),{shuffle:true});
  else if(a==="adHepsi"){ui.adAll=true;var sy=view.scrollTop;refresh();view.scrollTop=sy;}
  else if(a==="rapor")metinVer(raporMetni(),el);
  else if(a==="dnRapor")metinVer(denemeRapor(curDeneme()),el);
  else if(a==="sonDeneme"){ui.dn=ui.result.t;ui.dnFrom="";ui.adAll=false;route.screen="deneme";refresh();view.scrollTop=0;}

  else if(a==="prev")move(-1);
  else if(a==="next")move(1);
  else if(a==="finish")finish();
  else if(a==="mark"){var x=curQ();S.mark[x.id]=isMarked(x.id)?-now():now();save();refresh();}
  else if(a==="home"){ui.result=null;SES=null;saveSes();go(route.tab,"home");}
  else if(a==="redoWrong"){var r=ui.result;ui.result=null;startSession("review","Oturum yanlışları",r.wrong.map(function(id){return BYID[id];}),{shuffle:true});}
  else if(a==="ozetAll"){ui.ozetFrom="review";ui.ozetN=25;route.tab="review";route.screen="ozet";refresh();view.scrollTop=0;}
  else if(a==="ozetResult"){ui.ozetFrom="result";ui.ozetN=25;route.screen="ozet";refresh();view.scrollTop=0;}
  else if(a==="ozetMore"){ui.ozetN+=25;refresh();}
  else if(a==="revWrong")startSession("review","Yanlışlarım",wrongList(),{shuffle:true});
  else if(a==="revMark")startSession("review","İşaretlediklerim",markList(),{shuffle:false});
  else if(a==="revNew")startSession("review","Yeni sorular",shuffle(newList()).slice(0,20),{shuffle:false});
  else if(a==="reset"){ui.confirmReset=true;refresh();}
  else if(a==="resetNo"){ui.confirmReset=false;refresh();}
  else if(a==="resetYes"){var t=now();Object.keys(S.mark).forEach(function(id){S.mark[id]=-t;});S.ans={};S.exams=[];S.log={};S.log0=t;S.resetAt=t;SES=null;saveSes();ui.confirmReset=false;
    if(REF){dirty=true;clearTimeout(syncTimer);pushSync();}lsSet(LS_KEY,S);refresh();}
  else if(a==="ask")askClaude();
  else if(a==="download")downloadCopy();
  else if(a==="bkCopy")bkCopy();
  else if(a==="bkLoad")bkLoad();
}
function askClaude(){
  var x=curQ();if(!x||!SAMPLE)return;
  var pick=SES.picks[x.id];
  var st=askState[x.id]={busy:true,text:""};refresh();
  var prompt="Sen MEB Müfettiş Yardımcılığı sınavına hazırlanan bir adaya mevzuat öğreten bir eğitmensin. Aşağıdaki çoktan seçmeli soruyu Türkçe, en fazla 150 kelimeyle açıkla.\n"
    +"Kurallar: Doğru cevabın neden doğru olduğunu ve adayın seçtiği yanlış seçeneğin (varsa) neden yanlış olduğunu açıkla. Yalnızca aşağıda verilen dayanak madde ve açıklamaya dayan; madde numarası, süre, oran veya tutar uydurma. Emin olmadığın bir ayrıntıyı söyleme. Sonuna hatırlamayı kolaylaştıran tek cümlelik bir ipucu ekle. Başlık veya madde imi kullanma.\n\n"
    +"Konu: "+x.k+"\nSoru: "+x.q.replace(/<br>/g," ")+"\nSeçenekler:\n"+x.o.map(function(o,i){return "- "+o+(i===x.a?" (doğru cevap)":"")+(i===pick&&i!==x.a?" (adayın seçtiği)":"");}).join("\n")
    +"\nDayanak: "+x.d+"\nHavuzdaki açıklama: "+x.e+(x.w?"\nYanlış seçeneklerin gerekçeleri: "+x.o.map(function(o,i){return i===x.a?"":"\n- "+o+": "+x.w[i];}).join(""):"");
  SAMPLE(prompt,{onText:function(u){st.text=u.text;var el=document.getElementById("askText");if(el&&curQ()===x&&el.parentNode.className==="askbox")el.textContent=u.text;else if(curQ()===x)refresh();}})
    .then(function(r){st.busy=false;st.text=r.text;if(curQ()===x)refresh();},
      function(e){st.busy=false;if(e&&e.text)st.text=e.text;
        if(e&&(e.code==="not_granted"||e.code==="sampling_disabled")){SAMPLE=null;}
        else if(e&&e.code!=="cancelled")st.err=e.code==="rate_limited"?"Şu anda çok fazla istek var; biraz sonra tekrar dene.":"Açıklama alınamadı; daha sonra tekrar dene.";
        if(curQ()===x)refresh();});
}
function bkCopy(){var o={v:1,app:lsGet("mufyrd_app_v3"),ses:lsGet("mufyrd_ses_v3")};var t="SH1:"+btoa(unescape(encodeURIComponent(JSON.stringify(o))));var m=document.getElementById("bkMsg"),ta=document.getElementById("bkTxt");
  function man(x){if(ta){ta.value=t;ta.select();}if(m)m.textContent=x;}
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(function(){if(m)m.textContent="Yedek panoya kopyalandı.";},function(){man("Kopyalanamadı; kutudaki metni elle kopyala.");});}else man("Kutudaki metni elle kopyala.");}
function bkLoad(){var ta=document.getElementById("bkTxt"),m=document.getElementById("bkMsg");try{var t=(ta.value||"").trim();if(t.indexOf("SH1:")!==0)throw 0;var o=JSON.parse(decodeURIComponent(escape(atob(t.slice(4)))));if(!o||o.v!==1)throw 0;if(o.app)lsSet("mufyrd_app_v3",o.app);if(o.ses)lsSet("mufyrd_ses_v3",o.ses);if(m)m.textContent="Yedek yüklendi, uygulama yenileniyor…";setTimeout(function(){location.reload();},600);}catch(e){if(m)m.textContent="Geçersiz yedek metni.";}}
function downloadCopy(){
  var msg=document.getElementById("dlMsg");
  var html="<!doctype html>\n"+document.documentElement.outerHTML.replace(/<main class="view" id="view">[\s\S]*?<\/main>/,"<main class=\"view\" id=\"view\"><div class=\"col gut page\"><p class=\"empty\">Yükleniyor…</p></div></main>");
  DL.save({filename:"mufettis-soru-havuzu.html",data:html}).then(function(){if(msg)msg.textContent="Kaydedildi.";},function(e){if(msg)msg.textContent=e&&e.code==="cancelled"?"":"Kopya kaydedilemedi.";});
}
document.addEventListener("keydown",function(e){
  if(route.screen!=="play"||e.target.tagName==="INPUT")return;
  var k=e.key.toUpperCase(),i=LET.indexOf(k);if(i<0&&"12345".indexOf(e.key)>=0&&e.key.length===1)i=+e.key-1;
  var x=curQ();if(i>=0&&x){answer(SES.orders[x.id][i]);}
  else if(e.key==="ArrowRight")move(1);else if(e.key==="ArrowLeft")move(-1);
});
refresh();
/* --- yeni sürüm bildirimi (telefon uygulaması) --- */
(function(){
  var BI=window.BUILD_INFO||{};if(!BI.web||location.protocol.indexOf("http")!==0||!window.fetch)return;
  var son=0;
  function bak(){if(document.hidden||now()-son<60000)return;son=now();
    fetch("version.json?t="+now(),{cache:"no-store"}).then(function(r){return r.ok?r.json():null;}).then(function(v){
      var b=document.getElementById("yeni");if(b&&v&&v.tarih&&v.tarih!==BI.tarih)b.hidden=false;}).catch(function(){});}
  var b=document.getElementById("yeni");if(b)b.onclick=function(){location.reload();};
  document.addEventListener("visibilitychange",bak);setTimeout(bak,3000);
})();
})();

