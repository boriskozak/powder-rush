"""Sculpts the two kids from signed distance fields and skins them. Stylised characters, not likenesses.
Model space: board nose +X, chest faces +Z, up +Y (regular stance, left foot forward)."""
import sys, numpy as np
from sculpt import *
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


# Goggles are pushed up onto the helmet so faces show.
UP=np.radians(43.); CU,SU=np.cos(UP),np.sin(UP); GS=1.075
@njit(fastmath=True)
def worn(x,y,z):
    Y=(y-1.625)/GS; Z=(z-.012)/GS
    return x/GS, CU*Y-SU*Z+.013, SU*Y+CU*Z
@njit(fastmath=True)
def goggles(x,y,z):
    x,Y,Z=worn(x,y,z)
    sh=ell(x,Y,Z,.108,.150,.140)
    out=box(x,Y-.002+.20*x*x,0.,.090,.043,1.,.036); nose=np.sqrt(x*x+(Y+.052)**2)-.022
    m=smax(out,-nose,.012)
    fr=smax(abs(sh)-.0095,m,.008); fr=max(fr,-Z)
    ln=smax(sh-.004,m+.010,.004)
    return max(fr,-max(ln,-ell(x,Y,Z,.100,.142,.132))) if fr<.03 else fr
@njit(fastmath=True)
def lens(x,y,z):
    x,Y,Z=worn(x,y,z)
    sh=ell(x,Y,Z,.111,.152,.1435)
    out=box(x,Y-.002+.20*x*x,0.,.082,.035,1.,.030); nose=np.sqrt(x*x+(Y+.052)**2)-.029
    return max(smax(abs(sh)-.004,smax(out,-nose,.01),.004),-Z)
@njit(fastmath=True)
def strap(x,y,z):
    Y=y-1.612; Z=z-.012
    o=ell(x,Y-.012,Z,.1155,.131,.140)
    return smax(smax(abs(o)-.0035,abs(Y-.004-.62*(Z+.05))-.016,.003),Z-.075,.003)

EX,EY,EZ,ER=.0350,1.6040,.0835,.0235
@njit(fastmath=True)
def eyeball(x,y,z):
    return np.sqrt((abs(x)-EX)**2+(y-EY)**2+(z-EZ)**2)-ER
@njit(fastmath=True)
def eyes(x,y,z): return max(eyeball(x,y,z),.080-z)
@njit(fastmath=True)
def face(x,y,z):
    X=abs(x)
    d=ell(x,y-1.622,z-.012,.086,.100,.094)                        # skull
    d=smin(d,ell(x,y-1.563,z-.036,.062,.060,.066),.05)            # jaw
    d=smin(d,ell(X-.043,y-1.571,z-.072,.028,.026,.026),.026)      # round cheeks
    d=smin(d,ell(x,y-1.522,z-.072,.022,.017,.020),.026)           # chin
    d=smin(d,ell(x,y-1.580,z-.1115,.0105,.0095,.0115),.012)       # button nose
    d=smin(d,ell(x,y-1.596,z-.101,.0075,.020,.0085),.013)
    d=smin(d,ell(X-.0095,y-1.5765,z-.107,.0055,.005,.0065),.006)
    # brow ridge, then sockets with real lids
    d=smin(d,ell(X-.036,y-1.6385,z-.086,.026,.007,.012),.016)
    lid=np.sqrt((X-EX)**2+(y-EY)**2+(z-EZ)**2)-(ER+.0026); d=smin(d,lid,.007)
    u=(X-EX)/.0215; hi=.0150*(1-u*u)**1 if abs(u)<1 else -.01; lo=.0118*(1-u*u) if abs(u)<1 else -.01
    yy=y-EY-.10*(X-EX); op=max(yy-hi,-yy-lo); op=max(op,.088-z)
    d=smax(d,-op,.0022)
    # lips: a small curved smile
    my=1.5468+8.6*x*x; mz=z-.099
    d=smin(d,ell(x,y-my-.0042,mz+.0035+7.*x*x,.0215,.0042,.0075),.006); d=smin(d,ell(x,y-my+.0050,mz+.0030+7.*x*x,.0180,.0052,.0085),.006)
    d+=.0030*np.exp(-((y-my)/.0016)**2)*sst(.0290,.022,X)*sst(.07,.09,z)
    d+=.0018*np.exp(-((X-.0305)/.004)**2-((y-1.5550)/.005)**2)*sst(.07,.09,z)
    n,_=cone(x,y,z,0.,1.42,-.005,0.,1.55,.008,.050,.052); d=smin(d,n,.03)
    return d
@njit(fastmath=True)
def gaiter(x,y,z):
    r=np.sqrt((x/1.04)**2+(z-.004-(y-1.45)*.12)**2); t=abs(r-.066)-.0085
    d=smax(t,abs(y-1.462-.10*z)-.040,.012)
    return d-.0055*fold(y*1.4,x,0.,z,15.)
# Loose hair: clumps rooted under the helmet rim that fall behind the shoulders, with two locks in front.
@njit(fastmath=True)
def hair(x,y,z,wave):
    d=1.; N=23
    for i in range(N):
        t=(i-(N-1)/2)/((N-1)/2); a=t*2.05; h0=hsh(i,3,1+int(wave*3)); h1=hsh(i,7,2+int(wave*3)); h2=hsh(i,11,5)
        s=np.sin(a); c=-np.cos(a); back=.5+.5*np.cos(a)
        L=(.345+.05*h0 if wave<.5 else .250+.11*h0)*(1-.12*(1-back))
        px,py,pz=s*.090,1.575,.010+c*.100; r0=.021+.006*h1; best=1.
        for k in range(6):
            q=(k+1)/6.; e=sst(0.,.5,q); w=wave*.016*np.sin(q*8.5+h1*6.3)*q; w2=wave*.012*np.cos(q*7.+h2*6.3)*q
            nx=s*(.098+.020*e-.030*(1-back)*e)+w+(.012*(h2-.5))*q*(1+wave); ny=1.575-L*q; nz=.010+c*(.106+.050*e*back)+w2-(1-back)*.105*e
            m,_=cone(x,y,z,px,py,pz,nx,ny,nz,r0*(1-.80*((k/6.)**1.7)),r0*(1-.80*(q**1.7)))
            best=min(best,m); px,py,pz=nx,ny,nz
        d=smin(d,best,.010)
    # face-framing strands escape at the temples
    X=abs(x); side=1. if x>0 else -1.
    m1,_=cone(X+.005*np.sin(y*(20+22*wave)+side),y,z,.086,1.655,.060,.098,1.515,.074,.013,.0135); m2,_=cone(X+.007*np.sin(y*(20+22*wave)+side),y,z,.098,1.515,.074,.090,1.335,.128,.0135,.0040); d=smin(d,smin(m1,m2,.012),.008)
    if wave>.5:
        a_,_=cone(X,y,z,.050,1.668,.098,.079,1.600,.088,.0085,.010); b_,_=cone(X+.006*np.sin(y*48+side),y,z,.079,1.600,.088,.088,1.495,.070,.010,.0045); d=smin(d,smin(a_,b_,.01),.008)
        a_,_=cone(x+.004*np.sin(y*60),y,z,.020,1.672,.108,-.022,1.632,.112,.0075,.003); d=smin(d,a_,.006)
    else:
        a_,_=cone(X,y,z,.028,1.670,.106,.071,1.630,.094,.010,.0105); b_,_=cone(X,y,z,.071,1.630,.094,.090,1.480,.060,.0105,.0050); d=smin(d,smin(a_,b_,.012),.008)
    u=np.arctan2(x,z-.01)
    return d-.0022*np.sin(u*62+7*vn(x*12,y*9,z*12))-.0016*vn(x*190,y*11,z*190)
@njit(fastmath=True)
def hairA(x,y,z): return hair(x,y,z,0.)
@njit(fastmath=True)
def hairB(x,y,z): return hair(x,y,z,1.)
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
          face=face,eyes=eyes,gaiter=gaiter,hairA=hairA,hairB=hairB,bindings=bindings)
HB=['head','hairC1','hairC2','hairC3','hairL1','hairL2','hairL3','hairR1','hairR2','hairR3']
PARTS = { # bounds, voxel, target tris, bones
 'jacket':((-.70,.70),(.73,1.54),(-.24,.22),.0055,11000,['hips','spine','chest','neck','uparmL','foarmL','uparmR','foarmR','thighL','thighR']),
 'pants':((-.42,.42),(.09,1.02),(-.20,.24),.0055,7000,['hips','thighL','shinL','thighR','shinR']),
 'boots':((-.36,.36),(.03,.38),(-.12,.22),.0045,4400,['shinL','footL','shinR','footR']),
 'gloves':((-.76,.76),(.90,1.18),(-.06,.15),.004,4000,['handL','handR']),
 'helmet':((-.13,.13),(1.46,1.78),(-.15,.20),.003,5000,['head']),
 'goggles':((-.135,.135),(1.60,1.80),(-.04,.19),.0024,2800,['head']),
 'lens':((-.13,.13),(1.60,1.80),(-.04,.19),.0025,1300,['head']),
 'strap':((-.13,.13),(1.52,1.72),(-.15,.10),.0025,1800,['head']),
 'face':((-.1,.1),(1.44,1.73),(-.1,.14),.0016,9000,['head']),
 'eyes':((-.07,.07),(1.57,1.64),(.074,.112),.0016,900,['head']),
 'gaiter':((-.1,.1),(1.40,1.53),(-.1,.1),.004,2000,['chest','neck']),
 'hairA':((-.16,.16),(1.14,1.72),(-.23,.14),.0032,9000,HB),
 'hairB':((-.17,.17),(1.16,1.72),(-.23,.14),.0032,9000,HB),
 'bindings':((-.37,.37),(.0,.31),(-.12,.19),.0032,5600,['board']),
}
R=dict(bones=BONES,tail=TAIL,idx=IDX,parts=PARTS,fn=FN,occ=['jacket','pants','boots','gloves','helmet','goggles','face','gaiter'],soft=dict(hairA=.02,hairB=.02,gaiter=.03))
# faces, eyes and hair come from heads.py; the old ones stay above because the collar and helmet shading is measured against them
meshes={k:build(k,R) for k in PARTS if k not in ('face','eyes','hairA','hairB')}; meshes['board']=board(R)
write(f'{OUT}/rider.glb',meshes,R)
