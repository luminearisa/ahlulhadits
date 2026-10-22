import sqlite3,re,time,os
DB="web/data/islami.db"
con=sqlite3.connect(DB)
con.execute("PRAGMA journal_mode=OFF"); con.execute("PRAGMA synchronous=OFF")
con.execute("DROP TABLE IF EXISTS hadith_fts")
con.execute("CREATE VIRTUAL TABLE hadith_fts USING fts5(id UNINDEXED, body, tokenize=\"unicode61 remove_diacritics 2\")")
tag=re.compile(r'<[^>]*>')
t0=time.time(); n=0; batch=[]
cur=con.execute("select MainID, Content from BookTOC_Hadith")
for mid,c in cur:
    b=tag.sub(' ', c or '')
    b=re.sub(r'\s+',' ',b).strip()
    batch.append((mid,b)); n+=1
    if len(batch)>=2000:
        con.executemany("insert into hadith_fts(id,body) values (?,?)",batch); batch=[]
        if n%20000==0: print(n,round(time.time()-t0,1),flush=True)
if batch: con.executemany("insert into hadith_fts(id,body) values (?,?)",batch)
con.commit()
con.execute("INSERT INTO hadith_fts(hadith_fts) VALUES('optimize')")
con.commit()
print("done",n,round(time.time()-t0,1),"db",os.path.getsize(DB)//1048576,"MB")
con.close()
