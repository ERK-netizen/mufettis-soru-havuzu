# Soru Havuzu — güncelleme rehberi (Claude oturumları için)

Bu depo, MEB Müfettiş Yardımcılığı soru havuzu uygulamasının tek kaynağıdır.

- `src/data.js` → SRC (kaynaklar) ve Q (sorular). Soru biçimi:
  `{b:"a|b|c|d",k:"Konu",q:"Soru",o:["A","B","C","D"],a:0,e:"Açıklama",d:"Madde atfı",s:"kaynakAnahtarı"}`
  Seçenekler uygulamada karıştırılır; `a` doğru seçeneğin dizindir. Konu sırası, konunun Q içinde ilk göründüğü yerdir.
- `src/app.js`, `src/head.html`, `src/kapsam.html` → uygulama kodu, görünüm, kapsam notu.
- `python3 build.py` → `web/index.html` (telefon uygulaması/PWA) ve `dist/artifact.html` (claude.ai artifact) üretir.

## Yeni soru ekleme akışı
1. `src/data.js` içine soruları ekle (gerekirse SRC'ye kaynak ekle). Aynı soru metni iki kez olmamalı.
2. `python3 build.py`
3. `git commit -am "…" && git push` → GitHub Actions `web/` klasörünü gh-pages'e yayınlar; telefondaki uygulama bir sonraki açılışta yeni soruları alır.
4. claude.ai artifact'ını da güncellemek için `dist/artifact.html` dosyasını artifact URL'siyle yayınla (https://claude.ai/artifact/UDMvNk2MS5grQAvkNjYhjm).

`android/` yalnızca uygulama kabuğudur (WebView). İçerik güncellemeleri için APK'yı yeniden derlemek gerekmez; APK yalnızca `android/**` değişince derlenir.

## Yanlış cevap dönütü — Konu özeti (23.10.2026)
Yanlış cevaplanan soruda "Konu özeti" paneli açılır; Tekrar sekmesindeki ve deneme/oturum sonucundaki "Yanlışlarımın konu özetleri" ekranı bunları dayanak başına toplar.
- **Mevzuat konuları:** sorunun `d` alanındaki madde (fıkra/bent), resmî metinden **birebir** gösterilir; kısa maddelerde madde tamamı + ilgili fıkra vurgulu, uzun maddelerde yalnız ilgili parça + "Maddenin tamamı".
- **Rehber konuları:** aynı başlıktaki/ünitedeki diğer soruların açıklamalarından, bu soruyla en çok kelime örtüşenler (yeni bilgi yazılmaz); Öğrenme Psikolojisi'nde ünite "Kritik bilgiler / Sık yapılan yanlışlar" rehberden birebir.
- Veri: `src/ozet.js` (`var OZET={r,s,m,u}`) — **elle düzenlenmez**; `tools/ozet_cikar.py` üretir. `build.py` onu otomatik katar.
- **Yeni soru eklerken:** `d` alanını mevcut kalıpla yaz (`<ÖNEK> md.<no>[/fıkra[-bent]]`, ör. `ÖEHY md.15/1-e`, `657 md.125/D-k`, `geçici md.3`, `Ek md.2`); önekler `tools/ozet_cikar.py` içindeki `PREFIXES` tablosundadır. Yeni bir mevzuat/yönetmelik konusu eklenirse `DOC_FILES` ve `PREFIXES`'e satır ekle.
- **Yeniden üretme:** proje PDF'lerini `pdftotext X.pdf` ile metne çevir (dosya adı öneki `DOC_FILES` ile uyumlu; 657 ve Ortaöğretim Yön. proje dokümanlarından), sonra `python3 tools/ozet_cikar.py <metin_dizini>` → `python3 build.py`.
- Çıkarılamayan dayanaklar (mülga/kaldırılmış maddeler, "künye", "tablo") için mevzuat paneli çıkmaz; rehber konularındaki gibi ilgili açıklamalar gösterilir, yoksa panel gösterilmez.

## Geri bildirim: tekrar edilmesi gereken konular (13.12.2026)
Tekrar sekmesinde ve oturum/deneme sonucunda yanlışlar ders (`k`) ve konu (madde başlığı; rehber konularında `d`) olarak listelenir. Konuya dokununca o konudaki yanlışlar yeniden sorulur.

## Soru kalite elemesi (13.12.2026)
"Konu Bazlı Soru Üretim Talimatı"na %50 ve üzeri uyumsuz 614 soru silindi (10.503 → 9.889). Silinenler geri eklenmemeli; yeni soru eklerken:
- 5 seçenek; doğru seçenek diğerlerinden belirgin uzun olmasın; çeldiriciler "yalnızca/hiçbir" gibi sözcüklerden belli olmasın; "Hepsi/Hiçbiri" seçeneği yok.
- Mevzuat sorusunun kökü kaynak adıyla başlasın; künye (kabul/yayım tarihi, Resmî Gazete sayısı, kısım başlığı) sorulmasın; mülga/iptal hükümden soru yazılmasın.
- Güncel kurum adları; aynı bilgi ikinci kez sorulmasın.

## Dört projeyle bütünleştirme (31.12.2026)
- `src/harita.js` → dört projenin konu haritası (Proje 1–4 Talimatı, 27.12.2026). Her sorunun `h` alanı birimini gösterir: proje no + başlık + birim (`1A6`, `2R1.3`, `2X4`). Yeni soruda `h` zorunludur.
- `i` alanı: kökü sonradan düzeltilen sorunun eski kimliği; kullanıcının ilerlemesi korunur. **Silinmez**; kökü düzelten her değişiklikte eski kimlik `i` olarak yazılır.
- Projelerden gelen sorular: `{b,k,q,o,a,e,d,s,h}` biçiminde `Q` dizisine eklenir. Kurallar: 5 seçenek; kök kaynağın adıyla başlar, madde numarası içermez; doğru seçenek en uzun çeldiricinin 1,5 katına ulaşmaz; geçici madde, künye, değişiklik tarihi, mülga hüküm sorulmaz; aynı bilgi ikinci kez sorulmaz.
- Metinleri yenileme: `python3 tools/metin_hazirla.py <pdf> <metin>` (mevzuat.gov.tr’den indirir, dipnotları ayıklar) → `python3 tools/ozet_cikar.py <metin>` → `python3 build.py`. Çalıştırınca “çözülemeyen” listesi kaldırılmış maddeyi gösterir.
- `arsiv/silinen-2026-12-31.json`: çıkarılan 1926 soru, gerekçesiyle. Geri almak için satır `Q` dizisine kopyalanır.
- Havuzda sorusu olmayan birimler: Genel Kültür (K1–K32), Özel Alan Z6–Z12, Rehberlik R1–R4 (yönetmelik sorularıyla karşılanıyor).

## Geçmiş analizi (01.01.2027)
- İlerleme sekmesi → "Deneme analizi" ve "Soru analizi"; Deneme sekmesinde geçmiş denemeye dokununca ayrıntısı açılır.
- Deneme kaydı (`S.exams`, en çok 60): `{t,n,ok,blank,dur,sec,ad,q:[[id,r,p]],k:{"b|ders":[doğru,yanlış,boş]},g}`. `g:1` → bu tarihten önce çözülmüş, ayrıntısı cevap zamanlarından geri çıkarılmış (`gecmisKur`). Günlük kayıt: `S.log`, başlangıcı `S.log0`.
- `src/eski.js`: havuzdan çıkarılan soruların kimlik → ders eşlemesi. **Havuzdan soru silince** commit'ten sonra `node tools/eski_kimlik.js` çalıştır, ardından `python3 build.py`.
- Tek deneme raporu (`denemeRapor`): yanlış ve boş soruların cevaplarıyla metin dökümü. APK 1.x köprüsü `window.SHApp` (`share`, `copy`, `surum`) varsa paylaşım menüsü açılır; yoksa pano kullanılır.
- `web/version.json` (build.py üretir): açık uygulama yeni sürümü görünce "Yeni sürüm hazır" çubuğunu gösterir.
