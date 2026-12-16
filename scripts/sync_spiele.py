#!/usr/bin/env python3
"""Standalone mirror of an existing public football.de import JSON.
Configure HEIMSPIELPLANER_FEED_URL in GitHub Actions variables.
"""
import os, json, urllib.request
from pathlib import Path
url=os.environ.get('HEIMSPIELPLANER_FEED_URL','')
if not url.startswith('https://'):
    raise SystemExit('HEIMSPIELPLANER_FEED_URL fehlt: fuer direkten fussball.de Import das originale sync_fussball_de.py verwenden')
with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'VfR-Spielplaner'}),timeout=45) as response:
    data=json.load(response)
if not isinstance(data.get('games'),list) or not data['games']:
    raise SystemExit('Leere/ungueltige Importdaten')
Path('spiele-live.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('Spiele:',len(data['games']))
