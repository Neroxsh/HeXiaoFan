from pathlib import Path
from PIL import Image
import cairosvg,io
root=Path(__file__).resolve().parents[1]; assets=root/'apps/miniprogram/assets'; design=root/'design'; pal={'ink':'#354b3e','green':'#71917a','deep':'#466b52','cream':'#f4edda','paper':'#fff9eb','peach':'#db9269','gold':'#e2b766','blue':'#9bb8bc','metal':'#c2ceca'}
I=pal['ink']; G=pal['green']; D=pal['deep']; C=pal['cream']; P=pal['paper']; O=pal['peach']; Y=pal['gold']; B=pal['blue']; M=pal['metal']
def r(x,y,w,h,fill,rx=0,stroke=I,sw=3):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
def p(d,fill='none',stroke=I,sw=3):return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"/>'
def e(x,y,rx,ry,f,stroke=I,sw=2.5):return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{f}" stroke="{stroke}" stroke-width="{sw}"/>'
def l(x,y,x2,y2,stroke=I,sw=3):return p(f'M{x} {y}L{x2} {y2}',stroke=stroke,sw=sw)
def group(s,t):return f'<g transform="{t}">{s}</g>'
def brackets():return ''.join(p(d,stroke=D,sw=6) for d in ['M74 127V88H116','M484 88H526V127','M74 293V332H116','M484 332H526V293'])
def food(x,y,k):
 s=''; colors=[Y,O,G,'#af704e'];
 for j in range(3):
  for i in range(4):
   xx=x+i*22+(j%2)*5;yy=y+j*17
   if k==0:s+=e(xx,yy,10,7,P,'#b7ab8e',1)
   elif k==2:s+=p(f'M{xx-8} {yy+5}q-6 -13 5 -17q15 2 8 13z',G,D,1.4)+l(xx,yy+7,xx+2,yy-5,D,1)
   else:s+=r(xx-8,yy-6,17,13,colors[k],4,'#935c43' if k==3 else '#b47a47',1.3)
 return s

def meal():
 s=r(123,73,354,272,M,26)+r(137,87,326,244,'#e5e9df',19)
 s+=r(150,100,154,103,P,13)+r(316,100,134,103,'#f2e3b9',13)+r(150,215,154,103,'#e0e9cf',13)+r(316,215,134,103,'#edcfb1',13)
 for x,y,k in [(179,128,0),(335,128,1),(178,243,2),(335,243,3)]:s+=food(x,y,k)
 s+=l(493,95,493,315,D,7)+l(506,95,506,315,D,7)
 return s+brackets()

def awning(x,y,w):
 s=''; step=w/7
 for i in range(7):
  xx=x+i*step;s+=p(f'M{xx} {y} h{step} l8 30 v12 q{-step/2} 15 {-step} 0 v-12z',G if i%2==0 else C,I,2)
 return s

def kiosk(kind='canteen',menu=False):
 s=r(104,73,392,270,C,5)+r(119,126,362,145,'#c7d8cf',3)+r(119,271,362,57,G,3)
 s+=r(104,68,392,57,D,4)
 if menu:
  s+=r(125,80,350,92,P,4)
  for x in [148,265,382]:
   for j in range(3):s+=l(x,99+j*23,x+54,99+j*23,D,4)+l(x+65,99+j*23,x+83,99+j*23,O,4)
 else:s+=awning(108,112,374)
 s+=l(300,176,300,267,I,3)
 if kind=='barber':
  s+=r(150,176,95,76,P,12)+e(193,218,24,27,B)+r(355,205,57,48,O,8)+r(365,189,37,29,O,8)+l(384,252,384,268,I,6)
  s+=r(468,150,19,82,P,8)
  for y in [164,191,218]:s+=p(f'M469 {y}l17 -11',stroke=O if y!=191 else D,sw=8)
 elif kind=='fruit':
  for i,col in enumerate([O,Y,G]):
   x=145+108*i;s+=r(x,227,90,34,'#bc9062',4)
   for j in range(5):s+=e(x+12+j*16,219-(j%2)*13,13,12,col)+l(x+12+j*16,207-(j%2)*13,x+17+j*16,202-(j%2)*13,D,2)
 elif kind=='store':
  for y in [186,218,250]:
   s+=l(142,y+12,452,y+12,I,3)
   for j in range(10):s+=r(148+j*30,y-10,18,21,[O,Y,G,B][j%4],2,I,1.5)
 else:
  for j in range(5):s+=r(139+j*66,239,59,23,M,4)+r(144+j*66,242,49,13,[Y,G,O,Y,G][j],3,I,1.4)
  s+=l(119,268,481,268,I,5)
 return s+(brackets() if menu else '')

def merchant():
 s=r(95,65,410,230,'#d4dfd7',3)+r(110,80,380,119,'#dce6e5',3)
 for x in [190,300,410]:s+=l(x,80,x,199,D,3)
 s+=r(95,195,410,12,M,2)
 # chairs and tables outside, then service counter recedes to upper right
 for x,y in [(150,151),(266,140),(380,154)]:s+=r(x,y,65,9,'#c5a274',3)+l(x+9,y+9,x+9,y+33)+l(x+55,y+9,x+55,y+33)+r(x-9,y+18,15,19,Y,3)
 s+=p('M72 265L340 182 530 248 268 346Z',M)+p('M72 265L268 346V385L72 307Z','#819b90')+p('M268 346L530 248V286L268 385Z',G)
 # six individual inset pans in perspective, contents clearly visible
 for j in range(2):
  for i in range(3):
   x=102+i*91+j*71;y=263-i*27+j*29
   s+=p(f'M{x} {y}l68 -21 48 18 -68 25Z','#e5e9df',I,2).replace('<path ',f'<path data-pan="{j*3+i+1}" ',1)
   s+=p(f'M{x+9} {y}l57 -17 31 13 -56 19Z',[O,G,Y,'#ad7651',G,Y][j*3+i],I,1.5)
   for n in range(4):s+=e(x+26+n*12,y-2-n*3,5,3,[Y,D,O,P][(i+j)%4],I,1)
 s+=r(414,208,66,14,P,3)+r(420,196,58,14,P,3)+r(426,184,52,14,P,3)
 return s+brackets()

def dish():
 s=e(300,235,185,118,P)+e(300,212,168,99,'#e4d6b4')+e(300,202,151,82,'#f3e9d4')
 for x,y,k in [(210,169,0),(292,146,2),(270,219,3)]:s+=food(x,y,k)
 s+=e(398,219,36,29,P)+e(398,219,19,17,Y,'#af884a',2)+p('M131 257Q300 380 469 257Q435 337 300 337Q165 337 131 257Z',P,I,3)+p('M172 300Q300 350 428 300',stroke=G,sw=6)
 return s

def check():
 s=r(170,68,260,286,'#cfaf7e',17)+r(186,86,228,251,P,7)+r(240,55,120,49,M,12)
 for j in range(3):
  y=135+j*65;s+=r(214,y,32,32,'#e6ecdd',4,D,3)+p(f'M221 {y+15}l8 8 17 -19',stroke=G,sw=5)+l(264,y+9,389,y+9,D,4)+l(264,y+24,358,y+24,'#b1b5a1',3)
 return s

def canteen():
 s=r(104,128,392,204,'#e6d4ae',3)+p('M81 132L300 58 519 132Z',G)+r(132,153,336,40,D,4)+r(130,206,340,104,'#c1d1c8',3)
 for x in [200,300,400]:s+=r(x,200,12,116,P,1)
 s+=r(86,330,428,12,'#c1a67b',2)
 return s

def profile():
 s=p('M0 296Q135 255 252 295T600 283V420H0Z','#dce4cb','none')
 s+=group(canteen(),'translate(185 15) scale(.74)')+group(dish(),'translate(43 173) scale(.38)')
 for x,y in [(75,75),(550,72)]:
  s+=p(f'M{x} {y}q-22 -30 -36 -10q12 21 36 10q17 -23 34 -13q-8 22 -34 13Z',G,D,1.8)
 return s

def make(name,body,bg,kind='both'):
 svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="420" viewBox="0 0 600 420"><rect width="600" height="420" fill="{bg}"/>{body}</svg>'
 if name=='guide-merchant':svg=svg.replace('<rect width="600"','<title>Serving counter, three-quarter perspective</title><desc>Six food pans on a stainless side shelf.</desc><rect width="600"',1)
 (design/(name+'.svg')).write_text(svg)
 raw=cairosvg.svg2png(bytestring=svg.encode());img=Image.open(io.BytesIO(raw)).convert('RGB')
 if kind=='png':img.save(assets/(name+'.png'),optimize=True)
 else:
  img.save(assets/(name+'.jpg'),quality=88,optimize=True);img.save(assets/(name+'.png'),optimize=True)
  if name.startswith('guide-') and name!='guide-review':img.save(assets/(name+'-wide.jpg'),quality=88,optimize=True)
make('guide-meal',meal(),C);make('guide-menu',kiosk(menu=True),C);make('guide-merchant',merchant(),C);make('guide-review',check(),C);make('placeholder-dish',dish(),C);make('placeholder-window',kiosk(),C);make('profile-cover',profile(),'#e7ebd9');make('flat-canteen',canteen(),'#e7eadb','png');make('flat-snack',kiosk(),'#f4e6ce','png');make('flat-fruit',kiosk('fruit'),'#f1ead3','png');make('flat-barber',kiosk('barber'),'#e4e9e2','png');make('flat-store',kiosk('store'),'#eee4d1','png')
