#!/usr/bin/env python3
"""mevzuat.gov.tr'den güncel resmî metinleri indirir, dipnotları (küçük punto) ayıklar ve
tools/ozet_cikar.py'nin beklediği adlarla metne çevirir.

Kullanım: python3 tools/metin_hazirla.py <pdf_dizini> <metin_dizini>     (gerekenler: pymupdf, curl)
Sonra   : python3 tools/ozet_cikar.py <metin_dizini> && python3 build.py
"""
import collections, os, re, subprocess, sys
import pymupdf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# belge -> mevzuat.gov.tr numarası (tür.tertip.no); 7.* = kurum yönetmeliği
NO = {'k657':'1.5.657','k439':'1.5.439','k652':'4.5.652','k5302':'1.5.5302','k5393':'1.5.5393','k5216':'1.5.5216','k6328':'1.5.6328','k2575':'1.5.2575','k2576':'1.5.2576','kAy':'1.5.2709','k5378':'1.5.5378','k5442':'1.3.5442','k2577':'1.5.2577','kCBK':'19.5.1','k1739':'1.5.1739',
 'k222':'1.4.222','k5580':'1.5.5580','k573':'4.5.573','k2133':'1.3.2133','k3423':'1.3.3423','k7528':'1.5.7528','k2886':'1.5.2886',
 'k3628':'1.5.3628','k4483':'1.5.4483','k4734':'1.5.4734','k4735':'1.5.4735','k5018':'1.5.5018','yDMDY':'21.5.3935','yTesvik':'7.5.10707',
 'yDSIY':'7.5.38267','yKAKAY':'7.5.23698','yMEMY':'7.5.42375','yOOIK':'7.5.19942','yOAB':'7.5.15878','yOKY':'7.5.18812','yRPDHY':'7.5.34760',
 'ySEY':'7.5.23639','yTYEEY':'7.5.20040','yTKY':'7.5.40142','yEKYGY':'7.5.44989','yODY':'7.5.40317','yOEHY':'7.5.24736','yTMY':'21.5.9014'}
U = 'https://www.mevzuat.gov.tr/'

def indir(no, out):
    if os.path.exists(out): return
    urls = [U + 'MevzuatMetin/' + ('yonetmelik/' if no.startswith('7.') else '') + no + '.pdf']
    if no.startswith('7.'): urls.append(U + 'File/GeneratePdf?mevzuatNo=%s&mevzuatTur=KurumVeKurulusYonetmeligi&mevzuatTertip=5' % no.split('.')[2])
    for _ in range(4):
        for u in urls:
            subprocess.run(['curl', '-sSL', '-m', '90', '-A', 'Mozilla/5.0', '-o', out, u])
            if os.path.exists(out) and open(out, 'rb').read(5) == b'%PDF-': return
    if os.path.exists(out): os.remove(out)
    print('İNDİRİLEMEDİ', no)

def metin(pdf, esik=0.87):
    d = pymupdf.open(pdf); say = collections.Counter(); S = []
    for p in d:
        for b in p.get_text('dict')['blocks']:
            for l in b.get('lines', []):
                for s in l['spans']:
                    if s['text'].strip(): say[round(s['size'], 1)] += len(s['text'])
    govde = say.most_common(1)[0][0]
    for p in d:
        L = []
        for b in p.get_text('dict')['blocks']:
            for l in b.get('lines', []):
                t = ''.join(s['text'] for s in l['spans'] if s['size'] > govde * esik and not s['flags'] & 1)
                if t.strip(): L.append((l['bbox'][3], l['bbox'][0], t))
        # sayfa altı dipnotları gövdeyle aynı punto ise: küçük/üst simge rakamla başlayan künye satırından sayfa sonuna kadar atılır
        N = []
        for b in p.get_text('dict')['blocks']:
            for l in b.get('lines', []):
                sp = [s for s in l['spans'] if s['text'].strip()]
                if len(sp) > 1 and re.match(r'^\s*\d{1,3}\s*$', sp[0]['text']) and (sp[0]['size'] <= govde * esik or sp[0]['flags'] & 1) \
                   and re.match(r'\s*(\d{1,2}\s*/\s*\d{1,2}\s*/\s*\d{4}|Bu\s|Anayasa Mahkemesi|Söz konusu|.{0,80}tarihli)', ''.join(x['text'] for x in sp[1:])): N.append(l['bbox'][1])
        if N: L = [x for x in L if x[0] < min(N) + 1]
        L.sort(key=lambda x: (round(x[0]), x[1])); y = None
        for yy, x, t in L:
            if y is not None and abs(yy - y) < 3: S[-1] += ' ' + t
            else: S.append(t)
            y = yy
    return '\n'.join(re.sub(r'\s+', ' ', s).strip() for s in S)

def main():
    from ozet_cikar import DOC_FILES
    P, T = sys.argv[1], sys.argv[2]
    os.makedirs(P, exist_ok=True); os.makedirs(T, exist_ok=True)
    for k, (pre, ad) in DOC_FILES.items():
        f = os.path.join(P, NO[k] + '.pdf'); indir(NO[k], f)
        if os.path.exists(f): open(os.path.join(T, pre + '.txt'), 'w', encoding='utf-8').write(metin(f, 0.93 if NO[k].startswith('7.') else 0.87))
if __name__ == '__main__':
    main()
