"""Read the original Source Data workbook without modifying it.

Run in the same directory as the downloaded workbook with Python 3 and openpyxl.
All figure measurements come from the workbook. The authors' methods and units
were cross-checked against the primary and supplementary figure legends.
"""
from collections import Counter,defaultdict
from statistics import median
import hashlib, json, pathlib, re
import openpyxl
from openpyxl.utils import get_column_letter
root=pathlib.Path(__file__).resolve().parent
src=root.parent/'docs'/'data'/'source.xlsx'
url='https://pmc-oa-opendata.s3.amazonaws.com/PMC10828502.1/'
supp=url+'41467_2024_44994_MOESM1_ESM.pdf'
workbook=openpyxl.load_workbook(src,data_only=True,read_only=True)
sheets={s.title[7:].replace(' ',''):s.title for s in workbook}
data={key:[[None]+list(row) for row in workbook[sheet].values] for key,sheet in sheets.items()}
for key in data: data[key].insert(0,[])
panels=[]
read=Counter()
def point(k,r,c):
    val=data[k][r][c]
    assert val is None or isinstance(val,(int,float)),(k,r,c,val)
    if val is not None: read[k,r,c]+=1
    return val
def make(k,title,unit,kind,method,note,groups,series,source_range,suffix='',**kw):
    pid=k+('-'+suffix if suffix else '')
    page={'S1':1,'S2':3,'S3':4,'S4':6,'S5':7,'S6':9}
    link=(supp+'#page='+str(page[k[:2]])) if k.startswith('S') else ('https://www.nature.com/articles/s41467-024-44994-w/figures/'+k[0])
    panels.append(dict(id=pid,figure=k,title=title,unit=unit,kind=kind,method=method,note=note,url=link,groups=groups,series=series,sheet=sheets[k],range=source_range,**kw))
    assert len(set(groups))==len(groups)
    assert len(set(s['name'] for s in series))==len(series)
    if kind!='box': assert all(len(s['values'])==len(groups) for s in series)
def rowSeries(k,rows,cols,labels=False):
    return [dict(name=data[k][r][2] if labels else f'Row {r}', values=[point(k,r,c) for c in cols]) for r in rows]
rm='Repeated-measures ANOVA with Dunnett’s post-test'
norm='Lesional samples are labelled L. NL marks the non-lesional baseline for comparison.'
for start,title,unit,note,suffix in [
    (10,'PASI relative to baseline','Baseline PASI (%)','For each patient, baseline is 100%. Lower scores indicate less severe psoriasis.',''),
    (4,'Original PASI scores','PASI score','Untransformed Psoriasis Area and Severity Index scores from the source workbook.','raw')]:
    rows=range(start+1,start+4)
    series=[dict(name=data['1B'][start][c],values=[point('1B',r,c) for r in rows]) for c in range(4,9)]
    make('1B',title,unit,'line','Longitudinal clinical scores for five patients',note,[data['1B'][r][3] for r in rows],series,f'C{start}:H{start+3}',suffix)
for k,h,title,unit,cols,suffix in [
    ('2C',6,'Proliferating keratinocytes','Keratinocytes (%)',[3,4,5,6],''),
    ('5C',5,'WNT5A+/IL24+ fibroblasts','Fibroblasts (%)',[4,5,6,3],''),
    ('S5G',5,'COMP+ fibroblasts','Fibroblasts (%)',[4,5,6,3],''),
    *[('S3H',h,f'{data["S3H"][h-1][2]} abundance','Dendritic cells (%)',[4,5,6,3],data["S3H"][h-1][2].replace(" ","-")) for h in [6,14,22,30]]]:
    make(k,title,unit,'line',rm,norm,[data[k][h][c] for c in cols],rowSeries(k,range(h+1,h+6),cols,True),f'B{h}:F{h+5}',suffix,reference='NL Day 0')
for k,heads,nrow,ncol,method,context in [
    ('5D',[6,14,22,30],[5]*4,4,'Friedman test with Dunn’s post-test','Fibroblast qPCR'),
    ('5E',[7,14,21],[4]*3,5,'Kruskal–Wallis test with Dunn’s post-test','Keratinocyte qPCR'),
    ('S6E',[5,12,19,25],[4,4,2,3],3,'ANOVA with Dunnett’s post-test','Keratinocyte qPCR')]:
    for h,n in zip(heads,nrow):
        gene=data[k][h-1][2]
        cols=range(2,ncol+2)
        groups=[data[k][h][c].replace('IL17A','IL-17A').replace('IL24','IL-24').replace('2ng','2 ng') for c in cols]
        note={'5D':'Expression measured in primary fibroblasts. Each condition has five observations.',
            '5E':'Unstim and Stim refer to supernatants from untreated or stimulated fibroblasts. The 2 ng IL-24 group has two observations and the others have four.',
            'S6E':f'Unstim and Stim refer to supernatants from untreated or stimulated fibroblasts. Each condition has {n} observations.'}[k]
        make(k,f'{gene} · {context}','Fold change','bar',method,note,groups,rowSeries(k,range(h+1,h+n+1),cols),f'B{h-1}:{get_column_letter(ncol+1)}{h+n}',gene,logSuggested=gene in ['IL24','CXCL8'])
k='5F'
rows=range(6,148)
assert [point(k,r,3) for r in rows]==list(range(1,143))
make(k,'Regulons in WNT5A+/IL24+ fibroblasts','Regulon specificity score','rank','SCENIC regulons ranked by specificity','The number in brackets gives the gene count for each regulon. Ranks run from 1 to 142.',[data[k][r][2] for r in rows],[dict(name='Specificity score',values=[point(k,r,4) for r in rows])],'B5:D147')
k='5G'
clusters=defaultdict(list)
for r in range(5,8142):clusters[data[k][r][2]].append(point(k,r,3))
groups=sorted(clusters,key=lambda c:median(clusters[c]))
make(k,'Fibroblast pseudotime','Monocle 3 pseudotime','box','Median, interquartile range and full range','The 8,137 lesional baseline cells are ordered along an inferred trajectory rooted in WNT5A+/IL24+ fibroblasts. Pseudotime does not measure days.',groups,[dict(name=g,values=clusters[g]) for g in groups],'B4:C8141')
unit='WNT5A+/IL24+ (%)'
for k,h,last,cols,title,measure,method,note in [
    ('6A',5,27,[3,4,5,2],'Guselkumab treatment',unit,'Mixed-effects ANOVA with Dunnett’s post-test','Deconvolution of GSE51440. The workbook contains 19 non-lesional baseline measurements, while the caption and the GEO record list 20. Every recorded value is shown.'),
    ('6B',5,18,[2,3,4,5],'Ixekizumab treatment',unit,'Two-sided paired t-test within each treatment arm','Deconvolution of GSE31652. The workbook, the printed plot and the GEO record all show seven placebo pairs and six 150 mg ixekizumab pairs. The caption lists the opposite counts, so it appears to have them swapped.'),
    ('6C',5,12,[2,3,4],'Topical glucocorticoid treatment',unit,rm,'Deconvolution of GSE114729. Baseline, remission and recurrence correspond to week 0, week 2 and treatment withdrawal.'),
    ('6D',6,9,[3,4,2],'WNT5A expression in COMP+ fibroblasts','WNT5A+ (%)',rm,'RNA in situ hybridization after risankizumab in three patients. Row numbers identify the workbook measurements. Five of the nine points printed in the article sit about 1 to 7 percentage points away from the workbook values shown here. The direction of change is the same. '+norm),
    ('S6C',4,18,[2,3,4],'WNT5A+/COMP+ spatial spots','Double-positive spots','ANOVA with Dunnett’s post-test','The workbook has 7 healthy, 14 lesional and 9 non-lesional measurements. The caption lists 3, 7 and 7 subjects and the printed plot shows one point for each. The workbook rows may include replicate sections, but they lack subject IDs and must not be treated as independent patients.')]:
    groups=[data[k][h][c].replace('150mg','150 mg') for c in cols]
    make(k,title,measure,'line' if k=='6D' else 'bar',method,note,groups,rowSeries(k,range(h+1,last+1),cols),f'B{h}:{get_column_letter(max(cols))}{last}')
for k,h,title,unit in [
    ('S1B',5,'Skin cell composition','Skin cells (%)'),
    ('S2B',4,'Keratinocyte populations','Keratinocytes (%)'),
    ('S3C',5,'Mast cell populations','Mast cells (%)'),
    ('S3E',5,'Lymphocyte populations','Lymphocytes (%)'),
    ('S3G',4,'Myeloid populations','Myeloid cells (%)'),
    ('S4B',5,'Vascular endothelial populations','Vascular endothelial cells (%)'),
    ('S4D',5,'Pericyte populations','Pericytes (%)'),
    ('S5B',5,'Fibroblast populations','Fibroblasts (%)')]:
    rows=[h+2,h+3,h+4,h+1]
    cols=range(3,len(data[k][h]))
    groups=['L Day 0','L Day 3','L Day 14','NL Day 0']
    series=[dict(name=' '.join(data[k][h][c].split()),values=[point(k,r,c) for r in rows]) for c in cols]
    assert all(abs(sum(s['values'][i] for s in series)-100)<0.00001 for i in range(4)),k
    make(k,title,unit,'stack','Cell proportions within each sample group','Percentages are pooled by sample group. Individual patient values are unavailable in this worksheet. '+norm,groups,series,f'B{h}:{get_column_letter(max(cols))}{h+4}')
all_values=Counter({(k,r,c):1 for k in data for r,row in enumerate(data[k]) for c,v in enumerate(row) if type(v) in [int,float]})
assert read==all_values, (read-all_values,all_values-read)
assert len(set(p['id'] for p in panels))==len(panels)
def sort_order(p):
    num=int(re.search(r'\d+',p['figure'])[0])
    return (p['figure'].startswith('S'),num,p['figure'])
panels.sort(key=sort_order)
for panel in panels: print(panel['id'], panel['title'], len(panel['series']), len(panel['groups']))
print('panels',len(panels),'sheets',len(sheets),'numeric fields',len(all_values))
(root/'panels.json').write_text(json.dumps(panels,ensure_ascii=False,separators=(',',':'),allow_nan=False))
print('sha256',hashlib.sha256(src.read_bytes()).hexdigest())
