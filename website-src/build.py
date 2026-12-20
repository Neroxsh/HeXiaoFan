from pathlib import Path
from PIL import Image
import base64,io
s=Path('website-src/index.html').read_text('utf8')
for name in 'canteen foodrank diary fan-wave fan-map fan-write fan-love'.split():
 im=Image.open(Path('website-src' if name in ('diary','foodrank') else 'site/media')/(name+'.png'))
 im.thumbnail((670,1480))
 b=io.BytesIO();im.save(b,'WEBP',quality=89,method=5)
 s=s.replace('@'+name+'@','data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode())
Path('site/index.html').write_text(s,'utf8')

