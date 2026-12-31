#!/usr/bin/env python3
"""python3 tools/build_tv_json.py trungviet.sqlite  ->  data/tv/*.json"""
import json, os, re, sqlite3, sys
db = sqlite3.connect(sys.argv[1])
TAGS = re.compile(r'</?(?:b|i|sub|subs|super|d-def)>')
shards = [{"d": {}, "t": {}} for _ in range(256)]
for table, key in (("dict", "d"), ("tc", "t")):
    for w, py, hv, df in db.execute(f"SELECT word,pinyin,hv,def FROM {table}"):
        shards[ord(w[0]) % 256][key][w] = [py, hv, TAGS.sub('', df.replace('<br>', '\n'))]
os.makedirs("data/tv", exist_ok=True)
def save(name, obj):
    with open(f"data/tv/{name}.json", "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
for i, s in enumerate(shards):
    save(i, s)
save("t2s", dict(db.execute("SELECT t,s FROM t2s")))
