#!/usr/bin/env python3
"""Safe, free GitHub Actions import bridge to an existing public Heimspielplaner JSON feed.
Requires HEIMSPIELPLANER_FEED_URL configured as GitHub repository variable.
"""
import json, os, sys, urllib.request
from pathlib import Path
url=os.environ.get('HEIMSPIELPLANER_FEED_URL','').strip()
if not url.startswith('https://'):
    sys.exit('HEIMSPIELPLANER_FEED_URL must be a public HTTPS URL to spiele-live.json')
req=urllib.request.Request(url,headers={'User-Agent':'VfR-Spielplaner-Import/1.0'})
with urllib.request.urlopen(req,timeout=45) as response:
    if response.status != 200:sys.exit('HTTP status '+str(response.status))
    raw=response.read(4_000_001)
if len(raw)>4_000_000:sys.exit('Source exceeds 4 MB')
obj=json.loads(raw)
games=obj.get('games')
if not isinstance(games,list) or not games:sys.exit('No games in source; existing file preserved')
if not all(isinstance(g,dict) and g.get('id') and g.get('date') and g.get('time') for g in games):sys.exit('Invalid games; existing file preserved')
p=Path('spiele-live.json')
if p.exists():
    old=json.loads(p.read_text(encoding='utf-8')).get('games',[])
    if old and len(games)<len(old)*.6:sys.exit('Suspiciously incomplete import; existing file preserved')
p.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('Imported',len(games),'games from existing Heimspielplaner')
