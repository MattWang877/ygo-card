"""依 data/cards.json 的順序產生英文資料（更新 cards.json 後要重跑）。

用法：python3 tools/update_en.py [已下載的 cardinfo.json]
輸出：data/enname.json（英文卡名）、data/entext.json（英文效果文），查不到的留空字串。
"""
import json, pathlib, sys, urllib.request

DATA = pathlib.Path(__file__).resolve().parent.parent / 'data'
API = 'https://db.ygoprodeck.com/api/v7/cardinfo.php?misc=yes'

if len(sys.argv) > 1:
    raw = pathlib.Path(sys.argv[1]).read_bytes()
else:
    raw = urllib.request.urlopen(urllib.request.Request(API, headers={'User-Agent': 'card-data-updater'}), timeout=120).read()

by_id = {}
for x in json.loads(raw)['data']:
    # 靈擺怪獸的下方效果欄只印怪獸效果
    entry = (x['name'].strip(), ' '.join((x.get('monster_desc') or x['desc']).split()))
    ids = [x['id']] + [i['id'] for i in x['card_images']] + [m.get('beta_id') for m in x.get('misc_info', [])]
    for i in ids:
        if i:
            by_id.setdefault(i, entry)

cards = json.loads((DATA / 'cards.json').read_text(encoding='utf-8'))
# 異圖卡的密碼可能查不到：借用日文名與效果都相同的卡
same = {}
for c in cards:
    if c[0] in by_id:
        same.setdefault((c[1], c[3]), by_id[c[0]])
rows = [by_id.get(c[0]) or same.get((c[1], c[3])) or ('', '') for c in cards]

for name, col in (('enname', 0), ('entext', 1)):
    (DATA / f'{name}.json').write_text(json.dumps([r[col] for r in rows], ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{sum(1 for r in rows if r[0])}/{len(cards)} 張有英文資料')
