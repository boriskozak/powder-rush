"""Paints the tileable detail maps and the conifer branch sheet (all original, procedural)."""
import sys, numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, sobel
OUT=sys.argv[1]; rng=np.random.default_rng(5)
def spec(n,beta,aniso=(1,1),lo=1,hi=None,seed=0):
    r=np.random.default_rng(seed); f=np.fft.fft2(r.standard_normal((n,n)))
    y=np.fft.fftfreq(n)[:,None]*n*aniso[1]; x=np.fft.fftfreq(n)[None]*n*aniso[0]; k=np.hypot(x,y); k[0,0]=1
    a=k**(-beta/2); a[k<lo]=0
    if hi: a*=np.exp(-(k/hi)**2)
    a[0,0]=0; o=np.real(np.fft.ifft2(f*a)); return (o-o.mean())/o.std()
def nm(h,s):
    gx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; gy=(np.roll(h,-1,0)-np.roll(h,1,0))*s; n=1/np.sqrt(1+gx*gx+gy*gy); return -gx*n*.5+.5,-gy*n*.5+.5
def save(ch,p,q=90): Image.fromarray((np.clip(np.dstack(ch),0,1)*255+.5).astype(np.uint8)).save(p,quality=q,subsampling=0)
N=512
# snow: RG grain normal, B grain height. soft clumps + fine crystals
h=spec(N,2.4,lo=5,hi=60,seed=1)*.6+spec(N,.8,lo=30,hi=170,seed=2)*.32
a,b=nm(h,.30); save((a,b,h*.16+.5),f'{OUT}/snow.jpg',88)
# wind: sastrugi, long scallops across the wind with sharp lee edges
w=spec(N,2.6,aniso=(1,3.2),lo=4,hi=40,seed=3); w2=spec(N,2.2,aniso=(1,2.2),lo=12,hi=70,seed=4)
s=np.maximum(w,-.2)+.45*np.abs(w2); s=gaussian_filter(s,1,mode='wrap'); a,b=nm(s,1.1); save((a,b,s*.18+.35),f'{OUT}/wind.jpg',88)
# rock: strata + cracks. RG normal, B tone
st=spec(N,2.2,aniso=(.35,1.6),lo=2,seed=6); cr=-np.abs(spec(N,2.4,lo=3,seed=7))**.55; fi=spec(N,1.5,lo=20,seed=8)
r=np.round(st*2.2+spec(N,2,seed=9)*.4)/2.2*.6+st*.4+cr*.95+fi*.16; r=gaussian_filter(r,.6,mode='wrap')
a,b=nm(r,.75); save((a,b,(r-r.min())/(r.max()-r.min())),f'{OUT}/rock.jpg',88)
# general noise: 4 independent octaves sets
save((spec(N,2.6,lo=2,seed=20)*.17+.5,spec(N,1.9,lo=6,seed=21)*.17+.5,spec(N,3.0,lo=1,seed=22)*.17+.5),f'{OUT}/noise.jpg',90)

# conifer branch: seen from above, stem runs +x from left edge. RGBA, snow painted in alpha-weighted white
S=2; W,H=512*S,256*S
col=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(col); snowm=Image.new('L',(W,H),0); ds=ImageDraw.Draw(snowm)
def needles(x0,y0,x1,y1,l0,l1,dens,shade):
    L=np.hypot(x1-x0,y1-y0); n=int(L*dens); ang=np.arctan2(y1-y0,x1-x0)
    for i in range(n):
        t=rng.random(); s=rng.choice((-1,1)); l=(l0*(1-t)+l1*t)*rng.uniform(.7,1.15); a=ang+s*rng.uniform(.45,1.05)
        x=x0+(x1-x0)*t; y=y0+(y1-y0)*t; v=shade*rng.uniform(.55,1.25); c=(int(30*v),int(60*v),int(40*v),255)
        d.line((x,y,x+np.cos(a)*l,y+np.sin(a)*l),fill=c,width=int(rng.choice((2,3,3))))
def twig(x0,y0,ang,L,depth):
    x1=x0+np.cos(ang)*L; y1=y0+np.sin(ang)*L
    if depth>0:
        n=int(L/ (26*S if depth==2 else 15*S))
        for i in range(n):
            t=(i+.6)/n; s=1 if i%2 else -1; l=L*(.46 if depth==2 else .40)*(1-t*.72)*rng.uniform(.8,1.1)
            twig(x0+(x1-x0)*t,y0+(y1-y0)*t,ang+s*rng.uniform(.68,.92),l,depth-1)
    needles(x0,y0,x1,y1,11*S,8*S,.95/S*1.5,1.0 if depth<2 else .85)
    d.line((x0,y0,x1,y1),fill=(58,44,34,255),width=int((1+depth*1.4)*S))
twig(4*S,H/2,0,W*.95,2)
A=np.asarray(col).astype(float); al=A[...,3]/255
blob=gaussian_filter(al,7*S); nz=np.kron(rng.random((H//8,W//8)),np.ones((8,8))); nz=gaussian_filter(nz,5*S); nz=(nz-nz.mean())/nz.std()
sn=np.clip((blob-.62)*2.4+nz*.55,0,1); sn=gaussian_filter(sn,1.5*S)*np.clip(al+gaussian_filter(al,2*S)*1.6-.3,0,1)
tex=rng.random((H,W)); tex=gaussian_filter(tex,1.4); tex=(tex-tex.mean())/tex.std()
wh=np.dstack([np.full_like(al,v) for v in (232,238,248)])*(1+tex[...,None]*.03)
rgb=A[...,:3]; bg=np.dstack([gaussian_filter(rgb[...,i]*al,9)/(gaussian_filter(al,9)+1e-3) for i in range(3)]); rgb=np.where(al[...,None]>0,rgb,np.clip(bg,14,90))
out=rgb*(1-sn[...,None])+wh*sn[...,None]; a2=np.clip(np.maximum(al,sn*1.1),0,1)
im=Image.fromarray((np.dstack([out,a2*255])).clip(0,255).astype(np.uint8)).resize((512,256),Image.LANCZOS); im.save(f'{OUT}/branch.png',optimize=True)
bg=Image.new('RGBA',im.size,(120,140,170,255)); bg.alpha_composite(im); bg.save('/tmp/branch.png')
