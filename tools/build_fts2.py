import sqlite3,re,time,os
DB="web/data/islami.db"
con=sqlite3.connect(DB)
con.execute("PRAGMA journal_mode=OFF"); con.execute("PRAGMA synchronous=OFF")
con.execute("DROP TABLE IF EXISTS service_fts")
con.execute("CREATE VIRTUAL TABLE service_fts USING fts5(id UNINDEXED, body, tokenize=\"unicode61 remove_diacritics 2\")")
tag=re.compile(r'<[^>]*>')
t0=time.time(); n=0; batch=[]
for mid,c in con.execute("select MainID, Content from BookTOC_Services where IsLeaf=1"):
    b=re.sub(r'\s+',' ',tag.sub(' ', c or '')).strip()
    batch.append((mid,b)); n+=1
    if len(batch)>=2000:
        con.executemany("insert into service_fts(id,body) values (?,?)",batch); batch=[]
        if n%40000==0: print(n,round(time.time()-t0,1),flush=True)
if batch: con.executemany("insert into service_fts(id,body) values (?,?)",batch)
con.commit()
con.execute("INSERT INTO service_fts(service_fts) VALUES('optimize')")
con.commit()
print("done",n,round(time.time()-t0,1),"db",os.path.getsize(DB)//1048576,"MB")
