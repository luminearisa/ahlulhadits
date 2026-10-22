#!/usr/bin/env python3
import sqlite3, re, html, time, sys
DB='/home/userland/islami/web/data/islami.db'
con=sqlite3.connect(DB)
con.execute('PRAGMA journal_mode=OFF')
con.execute('PRAGMA synchronous=OFF')
con.execute('PRAGMA cache_size=-300000')
DIA=re.compile(r'[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]')
def norm(s):
    s=html.unescape(s or '')
    s=s.translate(str.maketrans({'أ':'ا','إ':'ا','آ':'ا','ٱ':'ا','ى':'ي','ئ':'ي','ؤ':'و','ة':'ه'}))
    s=DIA.sub('',s)
    s=re.sub(r'[^\w\u0600-\u06FF]+',' ',s)
    return re.sub(r'\s+',' ',s).strip()
def matn(s):
    for tag in ('سند','راوي','صيغة_تحديث','رقم_حديث','هامش','FootNote','Margin','تكشيف','رقم_الفقرة'):
        s=re.sub(r'<'+tag+r'\b[^>]*>.*?</'+tag+r'>',' ',s or '',flags=re.S)
    s=re.sub(r'<[^>]+>',' ',s or '')
    return norm(s)
for t in ('hadith_fts','service_fts','matn_fts'):
    con.execute(f'DROP TABLE IF EXISTS {t}')
con.execute('CREATE VIRTUAL TABLE hadith_fts USING fts5(id UNINDEXED, body, tokenize="unicode61 remove_diacritics 2")')
con.execute('CREATE VIRTUAL TABLE service_fts USING fts5(id UNINDEXED, body, tokenize="unicode61 remove_diacritics 2")')
con.execute('CREATE VIRTUAL TABLE matn_fts USING fts5(id UNINDEXED, body, tokenize="unicode61 remove_diacritics 2")')
t0=time.time()
q=con.execute('select MainID id, Tarf tarf, Content content from BookTOC_Hadith')
buf=[]; nb=0
for id,tarf,content in q:
    body=norm((tarf or '')+' '+(content or ''))
    m=matn(content) or norm(tarf)
    buf.append((id,body,m))
    if len(buf)>=4000:
        con.executemany('insert into hadith_fts(id,body) values (?,?)',[(x[0],x[1]) for x in buf])
        con.executemany('insert into matn_fts(id,body) values (?,?)',[(x[0],x[2]) for x in buf])
        nb+=len(buf); buf=[]
        print('hadith',nb,round(time.time()-t0,1),flush=True)
if buf:
    con.executemany('insert into hadith_fts(id,body) values (?,?)',[(x[0],x[1]) for x in buf])
    con.executemany('insert into matn_fts(id,body) values (?,?)',[(x[0],x[2]) for x in buf])
    nb+=len(buf)
con.commit(); print('hadith done',nb,round(time.time()-t0,1),flush=True)
t1=time.time(); buf=[]; ns=0
for id,content in con.execute('select MainID id, Content content from BookTOC_Services'):
    buf.append((id,norm(content)))
    if len(buf)>=4000:
        con.executemany('insert into service_fts(id,body) values (?,?)',buf); ns+=len(buf); buf=[]
        print('service',ns,round(time.time()-t1,1),flush=True)
if buf:
    con.executemany('insert into service_fts(id,body) values (?,?)',buf); ns+=len(buf)
con.commit()
con.execute('INSERT INTO hadith_fts(hadith_fts) VALUES("optimize")')
con.execute('INSERT INTO service_fts(service_fts) VALUES("optimize")')
con.execute('INSERT INTO matn_fts(matn_fts) VALUES("optimize")')
con.commit(); con.close()
print('DONE',nb,ns,'total',round(time.time()-t0,1))
