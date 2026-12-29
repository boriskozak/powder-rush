"""Sculpts the rider from signed distance fields, skins it, writes public/models/rider.glb.
Model space: board nose +X, chest faces +Z, up +Y (regular stance, left foot forward)."""
import sys, json, struct, numpy as np
from numba import njit, prange
from skimage.measure import marching_cubes
import fast_simplification
OUT = sys.argv[1]

BONES = [ # name, parent, head
 ('hips',-1,(0,.95,-.02)),('spine',0,(0,1.06,-.02)),('chest',1,(0,1.22,-.015)),('neck',2,(0,1.45,0)),('head',3,(0,1.53,.015)),
 ('uparmL',2,(.17,1.40,-.01)),('foarmL',5,(.40,1.215,-.02)),('handL',6,(.60,1.065,.025)),
 ('uparmR',2,(-.17,1.40,-.01)),('foarmR',8,(-.40,1.215,-.02)),('handR',9,(-.60,1.065,.025)),
 ('thighL',0,(.095,.90,-.02)),('shinL',11,(.25,.51,.07)),('footL',12,(.27,.135,-.015)),
 ('thighR',0,(-.095,.90,-.02)),('shinR',14,(-.25,.51,.07)),('footR',15,(-.27,.135,-.015)),
 ('hairC1',4,(0,1.52,-.115)),('hairC2',17,(0,1.40,-.165)),('hairC3',18,(0,1.27,-.175)),
 ('hairL1',4,(.085,1.50,-.06)),('hairL2',20,(.12,1.385,-.03)),('hairL3',21,(.125,1.27,.0)),
 ('hairR1',4,(-.085,1.50,-.06)),('hairR2',23,(-.12,1.385,-.03)),('hairR3',24,(-.125,1.27,.0)),
 ('board',-1,(0,0,0))]
IDX = {b[0]:i for i,b in enumerate(BONES)}
TAIL = {'hips':(0,1.05,-.02),'spine':(0,1.2,-.015),'chest':(0,1.42,0),'neck':(0,1.52,.01),'head':(0,1.7,.02),
 'handL':(.69,1.0,.05),'handR':(-.69,1.0,.05),'footL':(.27,.06,.12),'footR':(-.27,.06,.12),
 'hairC3':(0,1.13,-.17),'hairL3':(.125,1.16,.02),'hairR3':(-.125,1.16,.02),
 'uparmL':(.40,1.215,-.02),'foarmL':(.60,1.065,.025),'uparmR':(-.40,1.215,-.02),'foarmR':(-.60,1.065,.025),
 'thighL':(.25,.51,.07),'shinL':(.27,.135,-.015),'thighR':(-.25,.51,.07),'shinR':(-.27,.135,-.015),
 'hairC1':(0,1.40,-.165),'hairC2':(0,1.27,-.175),'hairL1':(.12,1.385,-.03),'hairL2':(.125,1.27,0),
 'hairR1':(-.12,1.385,-.03),'hairR2':(-.125,1.27,0),'board':(0,.01,0)}

J = dict(inline='always', fastmath=True)
@njit(**J)
def clamp(x,a,b): return a if x<a else (b if x>b else x)
@njit(**J)
def sst(a,b,x):
    t=clamp((x-a)/(b-a),0.,1.); return t*t*(3-2*t)
@njit(**J)
def smin(a,b,k):
    h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25
@njit(**J)
def smax(a,b,k): return -smin(-a,-b,k)
@njit(**J)
def hsh(i,j,k):
    n=(i*374761393+j*668265263+k*2147483647)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff
    return ((n^(n>>16))&0xffff)/65535.
@njit(fastmath=True)
def vn(x,y,z):
    i=int(np.floor(x)); j=int(np.floor(y)); k=int(np.floor(z)); u=x-i; v=y-j; w=z-k
    u=u*u*(3-2*u); v=v*v*(3-2*v); w=w*w*(3-2*w)
    def L(jj,kk): return hsh(i,jj,kk)*(1-u)+hsh(i+1,jj,kk)*u
    return ((L(j,k)*(1-v)+L(j+1,k)*v)*(1-w)+(L(j,k+1)*(1-v)+L(j+1,k+1)*v)*w)*2-1
@njit(**J)
def cone(x,y,z,ax,ay,az,bx,by,bz,ra,rb):
    px=x-ax;py=y-ay;pz=z-az;dx=bx-ax;dy=by-ay;dz=bz-az
    t=clamp((px*dx+py*dy+pz*dz)/(dx*dx+dy*dy+dz*dz),0.,1.)
    q=np.sqrt((px-dx*t)**2+(py-dy*t)**2+(pz-dz*t)**2)
    return q-(ra+(rb-ra)*t), t
@njit(**J)
def ell(x,y,z,a,b,c):
    k0=np.sqrt((x/a)**2+(y/b)**2+(z/c)**2); k1=np.sqrt((x/a/a)**2+(y/b/b)**2+(z/c/c)**2)
    return k0*(k0-1)/max(k1,1e-6)
@njit(**J)
def box(x,y,z,a,b,c,r):
    qx=abs(x)-a+r;qy=abs(y)-b+r;qz=abs(z)-c+r
    return np.sqrt(max(qx,0.)**2+max(qy,0.)**2+max(qz,0.)**2)+min(max(qx,qy,qz),0.)-r
@njit(**J)
def fold(along,ax,ay,az,f):
    n=vn(ax*f+3.1,along*f*2.6+vn(ax*9,ay*9,az*9)*1.1,az*f+ay*2)
    r=1-abs(n); return r*r*r

@njit(fastmath=True)
def jacket(x,y,z):
    s=1. if x>0 else -1.; X=abs(x)
    a=.150+.030*sst(1.12,1.36,y)+.066*sst(1.06,.79,y); a-=.075*sst(1.37,1.47,y)
    b=.112+.018*sst(1.05,1.25,y)+.060*sst(1.06,.79,y); b-=.045*sst(1.36,1.47,y)
    zc=-.012+.012*sst(1.1,1.3,y)
    r=np.sqrt((x/a)**2+((z-zc)/b)**2); th=np.arctan2(x,z)
    t=(r-1)*min(a,b)*1.08
    t=smax(t,y-1.455,.05); t=smax(t,(.770+.018*np.cos(th*2))-y,.022)
    u,tu=cone(X,y,z,.150,1.385,-.01,.40,1.215,-.02,.080,.066)
    f,tf=cone(X,y,z,.40,1.215,-.02,.592,1.071,.023,.066,.057)
    f=smax(f,((X-.592)*.80-(y-1.071)*.60),.012)
    arm=smin(u,f,.03)
    d=smin(t,arm,.075)
    # folds gather at elbow, armpit, waist and above the hem
    ge=np.exp(-((X-.40)/.085)**2)*.9+.28*sst(.2,.3,X)
    gt=(.35+.65*np.exp(-((y-1.03)/.11)**2))*(1-sst(.17,.26,X))
    along=X*.8-y*.6
    w=fold(along,x*.6,y*.6,z,13.)*ge + fold(y*.9+.25*X,x,0.,z,8.5)*gt
    d-= .0125*w-.004
    d-= .0035*vn(x*14,y*14,z*14)
    # hood rolled behind the neck, tall collar
    h,_=cone(X,y,z,0.,1.415,-.135,.085,1.445,-.070,.052,.040); h+=.006*vn(x*22,y*22,z*22)
    d=smin(d,h,.028)
    col=abs(np.sqrt((x/1.05)**2+(z-.005)**2)-.076)-.010; col=smax(col,y-1.505-.02*z*4,.012); col=smax(col,1.40-y,.01)
    d=smin(d,col,.018)
    # zip, storm flap, pockets, cuff tabs, hem
    if z>0:
        d+=.006*np.exp(-(x/.0045)**2)*sst(.80,.83,y)
        d-=.004*(sst(.020,.014,abs(x-.012)))*sst(1.5,1.45,y)
        px=X-.085; pk=box(px*.95+(y-.95)*.25,y-.945,0.,.040,.050,1.,.012); d-=.0065*sst(.004,-.004,pk); d+=.004*np.exp(-(pk/.004)**2)
        pc=box(x-.080,y-1.255,0.,.036,.028,1.,.008); d-=.005*sst(.004,-.004,pc)
    d+=.0035*np.exp(-((y-.817)/.0045)**2)*(1-sst(.23,.27,X))
    q=along-(.592*.8-1.071*.6)
    d+=.004*np.exp(-((q+.052)/.005)**2)*sst(.45,.5,X)
    # open hem and cuffs
    inner=(np.sqrt((x/(a-.014))**2+((z-zc)/(b-.014))**2)-1)*min(a,b); d=smax(d,-smax(inner,y-.85,.02),.006)
    ic,_=cone(X,y,z,.55,1.103,.013,.66,1.02,.04,.046,.046); d=smax(d,-ic,.006)
    return d

@njit(fastmath=True)
def pants(x,y,z):
    X=abs(x)
    t,tt=cone(X,y,z,.095,.90,-.02,.25,.51,.07,.090,.083)
    s,ts=cone(X,y,z,.25,.51,.07,.27,.15,-.012,.083,.092)
    leg=smin(t,s,.035)
    p=ell(x,y-.905,z+.022,.156,.125,.124)
    d=smin(leg,p,.06)
    d=smax(d,.115-y+.0*z,.012); d=max(d,y-1.0)
    gk=np.exp(-((y-.49)/.10)**2); gc=np.exp(-((y-.2)/.075)**2); gh=np.exp(-((y-.78)/.07)**2)
    d-=.0165*fold(y,x*.7,0.,z,11.)*(gk*.9+gc+.3+gh*.5)-.005
    d-=.004*vn(x*13,y*13,z*13)
    # side cargo pocket and seam
    if X>.2:
        pk=box(z-.025,y-.665,0.,.052,.062,1.,.01); d-=.008*sst(.004,-.004,pk); d+=.004*np.exp(-(pk/.004)**2)
        d-=.004*sst(.003,-.003,box(z-.025,y-.705,0.,.055,.02,1.,.005))
    d+=.0035*np.exp(-((y-.155)/.0045)**2)
    ic,_=cone(X,y,z,.27,.05,-.01,.268,.17,-.008,.080,.080); d=smax(d,-ic,.006)
    return d

@njit(fastmath=True)
def boots(x,y,z):
    X=abs(x)-.27
    leg,_=cone(X,y,z,0.,.10,-.018,0.,.30,-.006,.060,.066)
    foot=ell(X,y-.075,z-.055,.058,.062,.135); toe=ell(X,y-.082,z-.115,.053,.045,.075); heel=ell(X,y-.085,z+.035,.052,.06,.062)
    d=smin(smin(leg,foot,.05),smin(toe,heel,.05),.04)
    d=smax(d,.048-y,.008)
    d+=.004*np.exp(-((y-.074)/.0035)**2)          # sole line
    if z>.0:
        d-=.007*sst(.022,.016,abs(X))*sst(.09,.11,y)  # tongue
        d+=.0028*np.sin(y*230)*sst(.026,.018,abs(X))*sst(.11,.13,y)
        r=np.sqrt(X*X+(y-.205)**2); d-=.010*sst(.017,.012,r)
    d+=.0025*np.exp(-((y-.16+z*.35)/.004)**2)
    return d

@njit(fastmath=True)
def gloves(x,y,z):
    X=abs(x)
    c,_=cone(X,y,z,.545,1.106,.012,.612,1.055,.028,.044,.045)
    p,_=cone(X,y,z,.625,1.045,.032,.672,1.008,.050,.040,.040)
    f,_=cone(X,y,z,.668,1.010,.050,.700,.965,.082,.037,.029)
    th,_=cone(X,y,z,.628,1.035,.062,.655,1.012,.100,.021,.017)
    d=smin(smin(c,p,.02),smin(f,th,.022),.028)
    al=X*.8-y*.6
    d+=.0045*np.exp(-((al+.123)/.004)**2)
    # finger channels
    q=(X*.6+y*.8); d+=.0045*sst(.655,.69,X)*(.5+.5*np.cos((q-1.2)*330))
    d-=.0025*fold(al,x,y,z,24.)
    return d

@njit(fastmath=True)
def helmet(x,y,z):
    Y=y-1.625; Z=z-.012
    o=ell(x,Y,Z,.111,.128,.135); d=max(o,-ell(x,Y+.006,Z,.095,.113,.118))
    # face opening, rim line slopes to the ears
    cut=smax(.045-Z-Y*.05,Y-.040,.02)
    d=smax(d,-cut,.012)
    d=smax(d,-(Y+.055+.030*sst(.05,-.02,Z)),.012)
    # brim
    br=ell(x,Y-.047,Z-.118,.088,.0075,.034); d=smin(d,br,.012)
    # vents and centre ridge
    for i in range(3):
        cx=.026+.028*i; vv=box(abs(x)-cx,Z-.018+.012*i,0.,.0055,.036-.006*i,1.,.005)
        if Y>.05: d=smax(d,-max(vv,-(o+.010)),.005)
    d-=.004*sst(.012,.004,abs(x))*sst(.03,.08,Y)
    # soft ear pads
    e=ell(abs(x)-.093,Y+.070,Z-.012,.021,.055,.040); d=min(d,e)
    return d

@njit(fastmath=True)
def goggles(x,y,z):
    Y=y-1.612; Z=z-.012
    sh=ell(x,Y,Z,.108,.150,.140)
    out=box(x,Y-.002+.20*x*x,0.,.090,.043,1.,.036); nose=np.sqrt(x*x+(Y+.052)**2)-.022
    m=smax(out,-nose,.012)
    fr=smax(abs(sh)-.0095,m,.008); fr=max(fr,-Z)
    ln=smax(sh-.004,m+.010,.004)
    return max(fr,-max(ln,-ell(x,Y,Z,.100,.142,.132))) if fr<.03 else fr
@njit(fastmath=True)
def lens(x,y,z):
    Y=y-1.612; Z=z-.012
    sh=ell(x,Y,Z,.111,.152,.1435)
    out=box(x,Y-.002+.20*x*x,0.,.082,.035,1.,.030); nose=np.sqrt(x*x+(Y+.052)**2)-.029
    return max(smax(abs(sh)-.004,smax(out,-nose,.01),.004),-Z)
@njit(fastmath=True)
def strap(x,y,z):
    Y=y-1.612; Z=z-.012
    o=ell(x,Y-.012,Z,.1145,.130,.139)
    return smax(smax(abs(o)-.0035,abs(Y-.004+.03*(.06-Z)*2.2)-.017,.003),Z-.075,.003)
@njit(fastmath=True)
def face(x,y,z):
    d=ell(x,y-1.612,z-.018,.082,.108,.098)
    d=smin(d,ell(x,y-1.585,z-.112,.013,.020,.018),.02)
    d=smin(d,ell(abs(x)-.040,y-1.578,z-.075,.030,.026,.030),.03)
    return d
@njit(fastmath=True)
def gaiter(x,y,z):
    n,_=cone(x,y,z,0.,1.44,-.005,0.,1.53,.015,.070,.068)
    f=ell(x,y-1.548,z-.036,.076,.052,.088)
    d=smin(n,f,.035); d=smax(d,y-1.578-(z-.06)*.10,.008); d=max(d,1.42-y)
    return d-.0045*fold(y,x,0.,z,20.)
@njit(fastmath=True)
def braid(x,y,z):
    d=1.; N=15
    for i in range(N):
        t=i/(N-1.); s=1. if i%2 else -1.
        yy=1.525-.33*t; zz=-.112-.062*sst(0.,.45,t)+.006*t; r=.024*(1-.35*t)
        c=np.cos(.62*s); sn=np.sin(.62*s); X=x-s*.0105*(1-.3*t); Y=y-yy; u=c*X+sn*Y; v=-sn*X+c*Y
        d=smin(d,ell(u,v,z-zz,r*.78,r*1.35,r*.80),.005)
    e,_=cone(x,y,z,0.,1.185,-.168,0.,1.115,-.165,.012,.020)
    d=smin(d,e,.008)
    return d-.0014*np.sin((x*.8+z*.3)*900+y*60)
@njit(fastmath=True)
def pigtails(x,y,z):
    X=abs(x); w=.008*np.sin(y*46+1)
    a,_=cone(X+w,y,z,.080,1.51,-.055,.118,1.385,-.030,.026,.033)
    b,_=cone(X+w,y,z,.118,1.385,-.030,.125,1.17,.022,.033,.010)
    d=smin(a,b,.02)
    return d-.0045*vn(x*170,y*13,z*170)-.002*vn(x*330,y*20,z*330)
@njit(fastmath=True)
def bindings(x,y,z):
    X=abs(x)-.27
    base=box(X,y-.030,z-.035,.050,.014,.125,.010)
    # highback wraps the calf
    c=np.sqrt((X/1.0)**2+(z+.0-(y-.1)*-.02)**2)
    hb=smax(abs(c-.079)-.0055,smax(z+.030,abs(y-.165)-.125+.6*X*X*8,.02),.008)
    heel=smax(abs(np.sqrt(X*X+(z+.005)**2)-.082)-.007,smax(z-.015,abs(y-.062)-.022,.01),.006)
    # straps
    r=np.sqrt((X/.066)**2+((y-.055)/.078)**2)
    a=smax(abs(r-1)*.062-.006,smax(abs(z-.048-(y-.09)*-.35)-.022,.03-y,.006),.006)
    r2=np.sqrt((X/.062)**2+((y-.055)/.052)**2)
    b=smax(abs(r2-1)*.045-.0055,smax(abs(z-.150)-.017,.03-y,.006),.006)
    bk=box(X-.058,y-.105,z-.045,.010,.011,.022,.004)
    side=box(abs(X)-.054,y-.05,z-.05,.006,.022,.095,.005)
    return min(min(base,hb),min(min(a,b),min(min(bk,side),heel)))

FN = dict(jacket=jacket,pants=pants,boots=boots,gloves=gloves,helmet=helmet,goggles=goggles,lens=lens,strap=strap,
          face=face,gaiter=gaiter,braid=braid,pigtails=pigtails,bindings=bindings)
@njit(parallel=True)
def evalg(f, xs, ys, zs):
    o=np.empty((len(xs),len(ys),len(zs)),np.float32)
    for i in prange(len(xs)):
        for j in range(len(ys)):
            for k in range(len(zs)): o[i,j,k]=f(xs[i],ys[j],zs[k])
    return o
@njit(parallel=True)
def evalp(f, P):
    o=np.empty(len(P))
    for i in prange(len(P)): o[i]=f(P[i,0],P[i,1],P[i,2])
    return o

PARTS = { # bounds, voxel, target tris, bones
 'jacket':((-.70,.70),(.73,1.54),(-.24,.22),.0055,17000,['hips','spine','chest','neck','uparmL','foarmL','uparmR','foarmR','thighL','thighR']),
 'pants':((-.42,.42),(.09,1.02),(-.20,.24),.0055,11000,['hips','thighL','shinL','thighR','shinR']),
 'boots':((-.36,.36),(.03,.38),(-.12,.22),.0045,6000,['shinL','footL','shinR','footR']),
 'gloves':((-.76,.76),(.90,1.18),(-.06,.15),.004,6000,['handL','handR']),
 'helmet':((-.13,.13),(1.46,1.78),(-.15,.20),.003,7000,['head']),
 'goggles':((-.13,.13),(1.54,1.68),(-.01,.18),.0022,3200,['head']),
 'lens':((-.12,.12),(1.55,1.67),(0,.18),.0025,1500,['head']),
 'strap':((-.13,.13),(1.56,1.67),(-.15,.10),.0025,2200,['head']),
 'face':((-.1,.1),(1.48,1.74),(-.1,.15),.004,1800,['head']),
 'gaiter':((-.1,.1),(1.40,1.60),(-.1,.15),.004,2600,['chest','neck','head']),
 'braid':((-.06,.06),(1.08,1.57),(-.22,-.06),.003,6000,['head','hairC1','hairC2','hairC3']),
 'pigtails':((-.18,.18),(1.13,1.56),(-.12,.07),.0032,5000,['head','hairL1','hairL2','hairL3','hairR1','hairR2','hairR3']),
 'bindings':((-.37,.37),(.0,.31),(-.12,.19),.0032,9000,['board']),
}
def segd(P,a,b):
    a=np.array(a);b=np.array(b);d=b-a;t=np.clip(((P-a)@d)/(d@d),0,1);return np.linalg.norm(P-a-t[:,None]*d,axis=1)
def skin(P,bones):
    D=np.stack([segd(P,BONES[IDX[b]][2],TAIL[b]) for b in bones],1)
    W=np.ones_like(D)
    if len(bones)>1:
        for i,b in enumerate(bones):
            if b.startswith('thigh') and 'spine' in bones: D[:,i]+=.012
            if b.startswith('shin') and 'footL' in bones: D[:,i]+=.0
        k=.022 if bones[0]!='head' else .012
        W=np.exp(-(D-D.min(1,keepdims=True))/k)
        for i,b in enumerate(bones):
            if b[-1] in 'LR' or b[-2:-1] in 'LR':
                s=1 if 'L' in b else -1; W[:,i]*=np.clip(P[:,0]*s/.05+.5,0,1)
    o=np.argsort(-W,axis=1)[:,:4]; w=np.take_along_axis(W,o,1)
    if w.shape[1]<4: w=np.pad(w,((0,0),(0,4-w.shape[1]))); o=np.pad(o,((0,0),(0,4-o.shape[1])))
    w/=w.sum(1,keepdims=True); ids=np.array([IDX[b] for b in bones])[o]; ids=np.where(w>0,ids,0)
    q=np.round(w*255).astype(int); q[:,0]+=255-q.sum(1)
    return ids.astype(np.uint8),q.astype(np.uint8)

OCC=['jacket','pants','boots','gloves','helmet','goggles','face','gaiter']
def build(name):
    bx,by,bz,vx,tris,bones=PARTS[name]; f=FN[name]
    xs,ys,zs=[np.arange(b[0],b[1]+vx,vx) for b in (bx,by,bz)]
    G=evalg(f,xs,ys,zs); V,F,_,_=marching_cubes(G,0,spacing=(vx,)*3); V=V+np.array([bx[0],by[0],bz[0]])
    if len(F)>tris: V,F=fast_simplification.simplify(V.astype(np.float32),F.astype(np.uint32),target_reduction=1-tris/len(F),agg=4)
    V=V.astype(np.float64); e=.0016
    N=np.stack([evalp(f,V+np.eye(3)[i]*e)-evalp(f,V-np.eye(3)[i]*e) for i in range(3)],1); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-9
    fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    if (fn*N[F[:,0]]).sum()<0: F=F[:,::-1]
    ao=np.ones(len(V))
    for st in (.012,.03,.06,.11):
        P=V+N*st; d=np.min([evalp(FN[o],P) for o in OCC],0); ao-=np.clip(st-d,0,st)/st*.22
    cav=np.clip(.5+evalp(f,V+N*.007)*0+(evalp(f,V+N*.008)-.008)*60,0,1)
    I,W=skin(V,bones)
    col=np.stack([np.clip(ao,.08,1),cav,np.ones(len(V)),np.ones(len(V))],1)
    print(f'{name:9s} {len(V)} v {len(F)} t'); return V,N,F,I,W,(col*255).astype(np.uint8),None

def board():
    nu,nv=72,14; L=1.52
    def prof(u):
        x=(u-.5)*L; a=abs(x); w=.1225+.021*(min(a,.56)/.56)**2
        if a>.56: q=(a-.56)/(L/2-.56); w=.1435*np.sqrt(max(0,1-q**2.6))
        y=.004*(1-min(a/.5,1)**2)+.105*max(0,(a-.55)/.21)**1.75
        return x,y,w
    V=[];UV=[];F=[]
    for side in (1,0):
        o=len(V)
        for i in range(nu+1):
            # cluster rows toward the tips
            t=i/nu; u=t+.07*np.sin(2*np.pi*t)*-1*.5; x,y,w=prof(u)
            for j_ in range(nv+1):
                v=j_/nv*2-1; V.append((x,y+(.0125 if side else 0)-(.0025*abs(v)**8 if side else 0),v*w)); UV.append((u,(v*w)/.29+.5))
        for i in range(nu):
            for j_ in range(nv):
                a=o+i*(nv+1)+j_; b=a+nv+1
                F+= [(a,a+1,b),(b,a+1,b+1)] if side else [(a,b,a+1),(b,b+1,a+1)]
    # sidewall
    top=lambda i,j_:i*(nv+1)+j_; off=(nu+1)*(nv+1); ring=[(i,0) for i in range(nu+1)]+[(i,nv) for i in range(nu,-1,-1)]
    o=len(V); n=len(ring)
    for (i,j_) in ring: V.append(V[top(i,j_)]);UV.append((-1,0)); V.append(V[off+top(i,j_)]);UV.append((-1,0))
    for k in range(n-1): a=o+2*k; F+=[(a,a+1,a+2),(a+2,a+1,a+3)]
    V=np.array(V,float);F=np.array(F); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    # enforce outward winding on each shell
    for s,e_,ax in ((0,2*nu*nv,1),(2*nu*nv,4*nu*nv,-1)):
        if fn[s:e_,1].sum()*ax<0: F[s:e_]=F[s:e_][:,::-1]
    w=F[4*nu*nv:]; cc=V[w].mean(1); out=np.cross(V[w[:,1]]-V[w[:,0]],V[w[:,2]]-V[w[:,0]])
    if (out[:,2]*cc[:,2]).sum()<0: F[4*nu*nv:]=w[:,::-1]
    N=np.zeros_like(V); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    for k in range(3): np.add.at(N,F[:,k],fn)
    N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
    n=len(V); I=np.zeros((n,4),np.uint8); I[:,0]=IDX['board']; W=np.zeros((n,4),np.uint8); W[:,0]=255
    return V,N,F,I,W,np.full((n,4),255,np.uint8),np.array(UV,np.float32)

meshes={k:build(k) for k in PARTS}; meshes['board']=board()
bin_=bytearray(); views=[]; acc=[]
def add(a,ct,ty,target=None,mm=False,norm=False):
    while len(bin_)%4: bin_.append(0)
    b=a.tobytes(); st=a.strides[0] if a.ndim>1 and target==34962 else None
    v=dict(buffer=0,byteOffset=len(bin_),byteLength=len(b))
    if target: v['target']=target
    if st: v['byteStride']=st
    views.append(v); bin_.extend(b); d=dict(bufferView=len(views)-1,componentType=ct,count=len(a),type=ty)
    if mm: d['min']=a.min(0).tolist(); d['max']=a.max(0).tolist()
    if norm: d['normalized']=True
    acc.append(d); return len(acc)-1
nodes=[]
for i,(n,p,h) in enumerate(BONES):
    t=np.array(h)-(np.array(BONES[p][2]) if p>=0 else 0); nodes.append(dict(name=n,translation=[float(q) for q in t]))
for i,(n,p,h) in enumerate(BONES):
    if p>=0: nodes[p].setdefault('children',[]).append(i)
ib=np.tile(np.eye(4,dtype=np.float32),(len(BONES),1,1))
for i,(n,p,h) in enumerate(BONES): ib[i,3,:3]=-np.array(h)
ibm=add(ib.reshape(-1,16),5126,'MAT4')
gm=[];mats=[]
for k,(V,N,F,I,W,C,UV) in meshes.items():
    n8=np.zeros((len(V),4),np.int8); n8[:,:3]=np.round(N*127)
    at=dict(POSITION=add(V.astype(np.float32),5126,'VEC3',34962,True),NORMAL=add(n8,5120,'VEC3',34962,norm=True),
      JOINTS_0=add(I,5121,'VEC4',34962),WEIGHTS_0=add(W,5121,'VEC4',34962,norm=True),COLOR_0=add(C,5121,'VEC4',34962,norm=True))
    if UV is not None: at['TEXCOORD_0']=add(UV,5126,'VEC2',34962)
    ix=add(F.astype(np.uint16).reshape(-1) if len(V)<65536 else F.astype(np.uint32).reshape(-1),5123 if len(V)<65536 else 5125,'SCALAR',34963)
    mats.append(dict(name=k)); gm.append(dict(name=k,primitives=[dict(attributes=at,indices=ix,material=len(mats)-1)]))
    nodes.append(dict(name=k+'_mesh',mesh=len(gm)-1,skin=0))
root=[i for i,b in enumerate(BONES) if b[1]<0]+list(range(len(BONES),len(nodes)))
nodes.append(dict(name='rider',children=root))
g=dict(asset=dict(version='2.0',generator='powder-rush sculptor'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],
 scene=0,scenes=[dict(nodes=[len(nodes)-1])],nodes=nodes,meshes=gm,materials=mats,skins=[dict(joints=list(range(len(BONES))),inverseBindMatrices=ibm)],
 accessors=acc,bufferViews=views,buffers=[dict(byteLength=0)])
while len(bin_)%4: bin_.append(0)
g['buffers'][0]['byteLength']=len(bin_)
js=json.dumps(g,separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
with open(f'{OUT}/rider.glb','wb') as f:
    f.write(struct.pack('<III',0x46546C67,2,28+len(js)+len(bin_))); f.write(struct.pack('<II',len(js),0x4E4F534A)+js); f.write(struct.pack('<II',len(bin_),0x004E4942)+bytes(bin_))
print('glb',28+len(js)+len(bin_))
