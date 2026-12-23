"""Build only the public static assets in a new empty directory."""
import json, re, shutil, sys
from pathlib import Path
BASE=Path(__file__).resolve().parents[1]
OUT=Path(sys.argv[1]).resolve()
OUT.mkdir(parents=True,exist_ok=True)
if any(OUT.iterdir()):raise SystemExit('Use an empty output directory.')
cfg=json.loads((BASE/'.hf/space.json').read_text(encoding='utf8'))
for source,dest in cfg['files'].items():
 p=BASE/source
 if p.is_symlink() or BASE not in p.resolve().parents or not p.is_file():raise ValueError(source)
 q=OUT/dest
 if OUT not in q.resolve().parents:raise ValueError(dest)
 q.parent.mkdir(parents=True,exist_ok=True)
 shutil.copyfile(p,q)
page=OUT/'index.html'
html=page.read_text(encoding='utf8')
# The GitHub Pages endpoint only accepts the original site.
target=re.compile(r'<script src="pulse[.]js[^"]*"></script>')
if not target.search(html):raise ValueError('Check the metro metrics integration')
html=target.sub('''<button id="localMetrics" style="display:none">统计</button>
<script src="counts.js"></script><script>
const Pulse={menu:()=>btn('试玩统计 · 本机','Pulse.settings()','light wide'),settings:()=>document.getElementById('localMetrics').click(),invite:()=>''};
</script>''',html)

page.write_text(html,encoding='utf8',newline='\n')
if cfg['check'] not in html:raise ValueError('Missing application or consent UI')
for f in OUT.rglob('*'):
 if f.is_dir():continue
 if f.name.startswith('.') or f.suffix.lower() not in ['.css','.js','.html','.png','.md','.txt','.json','.webmanifest','.wasm','.zip'] and f.name!='LICENSE':
  raise ValueError(f.name)
 if f.suffix in ['.html','.js','.md','.txt','.css','.json']:
  data=f.read_text(encoding='utf8')
  if re.search(r'(?:gh[pousr]_[A-Za-z0-9]{30,}|hf_[A-Za-z0-9]{30,}|github_pat_[\w]{35,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|[A-Za-z]:\\Users\\|[A-Za-z]:\\MovedFromC\\)',data):raise ValueError('Review '+f.name)
print('Static Space verified:',cfg['slug'],sum(f.is_file() for f in OUT.rglob('*')),'files')
