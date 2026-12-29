# يشتق public/zain.ttf من ملف الخط الأصلي دون مس أي رسم:
# يوقف المد التلقائي فقط (lookup 12 في calt وrlig) لأنه يمد الكلمات ويُسقط نقاط بعض الحروف، ويُبقي وصل اللام ألف.
# pip install fonttools ثم: python scripts/font.py <الخط الأصلي> public/zain.ttf
import sys
from fontTools.ttLib import TTFont
f = TTFont(sys.argv[1])
for r in f['GSUB'].table.FeatureList.FeatureRecord:
    if r.FeatureTag == 'calt': r.Feature.LookupListIndex = []
    if r.FeatureTag == 'rlig': r.Feature.LookupListIndex = [6]
    r.Feature.LookupCount = len(r.Feature.LookupListIndex)
f.save(sys.argv[2])
