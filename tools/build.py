"""Create a single offline HTML document, without any player data."""
from pathlib import Path
import re,html
root=Path(__file__).resolve().parents[1]
dist=root/'dist'
def read(name):
    return (dist/name).read_text(encoding='utf8')
def script(match):
    code=read(match[1])
    assert '</script' not in code.lower()
    return '<script>\n'+code+'\n</script>'
s=re.sub(r'<script src="([\w.-]+\.js)\?v=\d+"></script>',script,read('index.html'))
s=re.sub(r'<link rel="stylesheet" href="([\w.-]+\.css)\?v=\d+">',lambda m:'<style>'+read(m[1])+'</style>',s)
for f in ['Open-Historia-LICENSE.txt','OpenCC-LICENSE.txt']:
    s=s.replace('href="'+f+'" target="_blank"','href="#" onclick="document.getElementById(&quot;'+f+'&quot;).showModal();return false"')
    s=s.replace('</body>','<dialog id="'+f+'"><form method="dialog"><button>关闭</button></form><pre style="white-space:pre-wrap">'+html.escape(read(f))+'</pre></dialog></body>')
assert '<script src=' not in s
(root/'metro-islands.html').write_text(s,encoding='utf8')

