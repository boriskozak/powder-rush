"""Sculpts the dog crew: George (cream and gold, wavy coat, feathered ears, plumed tail), Ruby (black dachshund), Mo (shaggy white dog with black ears).
Model space: nose toward +X (board nose), up +Y, all four paws on the deck."""
import sys, numpy as np
from sculpt import *
OUT=sys.argv[1]; WHO=sys.argv[2:] or ['george','ruby','mo']

# joints: shoulder, elbow, wrist, paw / hip, knee, hock, paw (left side, +z)
# head=(skull x, skull y, scale, tilt, muzzle length, muzzle width, muzzle depth, skull width, ear length); everything on the head is sculpted in "centimetres" from the skull centre
D=dict(
 george=dict(F=[(.195,.385,.062),(.128,.262,.076),(.168,.112,.070),(.192,.036,.070)],H=[(-.215,.390,.055),(-.128,.262,.078),(-.262,.142,.070),(-.232,.036,.070)],fr=(.050,.040,.0255,.034),hr=(.078,.050,.0245,.033),
   chest=(.105,.372,.172,.132,.098),rump=(-.205,.398,.108,.092,.084),loin=((.02,.390),(-.17,.408),.102,.090),keel=(.232,.352,.052,.078,.060),belly=(-.01,.335,.14,.07,.075),withers=(.095,.455,.10,.045,.045),neck=((.165,.420),(.292,.572),.100,.071),
   head=(.332,.622,.0126,-.10,.90,1.16,1.10,1.09,.92),tail=[(-.290,.440),(-.378,.462),(-.455,.512),(-.505,.590)],tr=(.040,.030),fur=.030,shag=.4,vest=.022),
 ruby=dict(F=[(.205,.178,.052),(.165,.122,.062),(.196,.070,.058),(.214,.032,.058)],H=[(-.225,.182,.046),(-.180,.126,.064),(-.258,.080,.057),(-.236,.032,.057)],fr=(.042,.033,.0225,.027),hr=(.058,.040,.0215,.026),
   chest=(.130,.184,.165,.098,.090),rump=(-.205,.192,.112,.088,.086),loin=((.05,.184),(-.17,.192),.093,.088),keel=(.258,.172,.048,.060,.050),belly=(-.030,.160,.215,.092,.102),withers=(.110,.240,.11,.030,.040),neck=((.200,.225),(.300,.335),.080,.060),
   head=(.330,.368,.0101,-.10,1.0,.98,1.04,1.0,1.16),tail=[(-.300,.215),(-.375,.220),(-.450,.245),(-.515,.285)],tr=(.028,.009),fur=.006,shag=0.,vest=.009),
 mo=dict(F=[(.175,.340,.060),(.120,.230,.072),(.158,.108,.066),(.180,.036,.066)],H=[(-.180,.345,.055),(-.110,.232,.075),(-.228,.126,.067),(-.200,.036,.067)],fr=(.052,.042,.034,.038),hr=(.074,.050,.034,.038),
   chest=(.095,.335,.155,.122,.100),rump=(-.165,.352,.110,.098,.090),loin=((.02,.345),(-.14,.352),.095,.088),keel=(.205,.325,.050,.070,.060),belly=(-.01,.300,.13,.07,.08),withers=(.09,.41,.09,.04,.045),neck=((.150,.385),(.255,.505),.096,.074),
   head=(.300,.548,.0114,-.10,.97,.84,.90,.96,.42),tail=[(-.250,.395),(-.305,.425),(-.345,.465),(-.372,.515)],tr=(.034,.020),fur=.034,shag=1.,vest=.030),
)

def make(n):
    p=D[n]; F=np.array(p['F']); H=np.array(p['H']); fr=np.array(p['fr']); hr=np.array(p['hr']); ch=np.array(p['chest']); ru=np.array(p['rump']); ke=np.array(p['keel']); be=np.array(p['belly']); wi=np.array(p['withers'])
    lo_=np.array([*p['loin'][0],*p['loin'][1],*p['loin'][2:]]); nk=np.array([*p['neck'][0],*p['neck'][1],*p['neck'][2:]]); tl=np.array(p['tail']); tr=np.array(p['tr']); shag=p['shag']; gap=p['vest']; k=ch[4]/.098
    hX,hY,S,tilt,ml,mw,md,sw,el=p['head']; top=4.3 if shag>.5 else 2.1; flare=1.9 if shag>.5 else 0.; only=1. if shag>0 else 0.; ca,sa=np.cos(tilt),np.sin(tilt)
    def world(X,Y,Z=0.): return np.array([hX+(X*ca-Y*sa)*S,hY+(X*sa+Y*ca)*S,Z*S])
    mx=5.+9.*ml                                                   # tip of the muzzle
    EY=(5.05,1.20,3.10*sw); ER=1.08; GZ=np.array([.80,.06,.60]); GZ/=np.linalg.norm(GZ)
    ey=np.array([*world(*EY),ER*S]); no=np.array([*world(mx+.35,-.35*md)[:2],1.75*S*mw]); sk=np.array([hX,hY,6.2*S,4.9*S,6.*S])
    e0,e1,e2=world(-1.6,top-.3,5.3*sw),world(-.6,(top-5.*el)*.45,6.4*sw+flare),world(.9,-5.0*el,6.5*sw+flare); ea=np.array([e0,e1,e2])
    @njit(fastmath=True)
    def paw(x,y,Z,px,py,pz,r):
        q=ell(x-px+.10*r,y-py+.02*r,Z-pz,r*1.02,r*.62,r*.86)
        for i in range(4):
            u=(i-1.5); f=1.-abs(u)*.16; a=ell(x-px-r*(.62*f+.02),y-py+.20*r,Z-pz-u*r*.46,r*.52,r*.40,r*.255); q=smin(q,a,.10*r)
            c,_=cone(x,y,Z,px+r*(1.02*f+.02),py-.16*r,pz+u*r*.47,px+r*(1.26*f+.02),py-.44*r,pz+u*r*.48,r*.085,r*.035); q=min(q,c)
        return q
    @njit(fastmath=True)
    def body(x,y,z):
        Z=abs(z)
        d=ell(x-ch[0],y-ch[1],z,ch[2],ch[3],ch[4]); d=smin(d,ell(x-ru[0],y-ru[1],z,ru[2],ru[3],ru[4]),.07*k)
        m,_=cone(x,y,z*.98,lo_[0],lo_[1],0.,lo_[2],lo_[3],0.,lo_[4],lo_[5]); d=smin(d,m,.06*k); d=smin(d,ell(x-be[0],y-be[1],z,be[2],be[3],be[4]),.05*k)
        d=smin(d,ell(x-ke[0],y-ke[1],z,ke[2],ke[3],ke[4]),.06*k); d=smin(d,ell(x-wi[0],y-wi[1],z,wi[2],wi[3],wi[4]),.05*k)
        a,_=cone(x,y*1.,z*1.08,nk[0],nk[1],0.,nk[2],nk[3],0.,nk[4],nk[5]); d=smin(d,a,.10*k)
        # shoulder blade and upper arm lie flat on the ribs
        a,_=cone(x,y,Z,wi[0]-.005,wi[1]-.02*k,ch[4]*.52,F[0,0],F[0,1],F[0,2],.040*k,fr[0]*1.02); d=smin(d,a,.045*k)
        a,_=cone(x,y,Z,F[0,0],F[0,1],F[0,2],F[1,0],F[1,1],F[1,2],fr[0],fr[1]); l=a
        a,t=cone(x,y,Z*1.10,F[1,0],F[1,1],F[1,2]*1.10,F[2,0],F[2,1],F[2,2]*1.10,fr[1]*.94,fr[2]); l=smin(l,a-.0035*k*np.sin(np.pi*t),.030*k)
        l=smin(l,ell(x-F[1,0]+.020*k,y-F[1,1]-.004,Z-F[1,2],fr[1]*.62,fr[1]*.60,fr[1]*.5),.020*k)      # point of the elbow
        l=smin(l,ell(x-F[2,0]-.002,y-F[2,1],Z-F[2,2],fr[2]*1.10,fr[2]*.95,fr[2]*1.10),.012*k)           # wrist
        a,_=cone(x,y,Z,F[2,0],F[2,1],F[2,2],F[3,0]-.35*fr[3],F[3,1]+.010,F[3,2],fr[2]*.94,fr[2]*.98); l=smin(l,a,.014*k)
        l=smin(l,paw(x,y,Z,F[3,0],F[3,1]-.004,F[3,2],fr[3]),.012*k); d=smin(d,l,.040*k)
        # hind: broad flat thigh, sharp hock, straight rear pastern
        a=ell((x-(H[0,0]*.55+H[1,0]*.45)),(y-(H[0,1]*.6+H[1,1]*.4)),Z-H[0,2]-.012*k,hr[0]*1.05,hr[0]*1.45,hr[0]*.62); l=a
        a,_=cone(x,y,Z,H[0,0],H[0,1],H[0,2],H[1,0],H[1,1],H[1,2],hr[0]*.80,hr[1]); l=smin(l,a,.03*k)
        a,_=cone(x,y,Z,H[1,0],H[1,1],H[1,2],H[2,0],H[2,1],H[2,2],hr[1]*.92,hr[2]); l=smin(l,a,.040*k)
        a,_=cone(x,y,Z,H[1,0]*.35+H[0,0]*.65-.020*k,H[1,1],H[1,2],H[2,0]-.006*k,H[2,1]+.012*k,H[2,2],hr[1]*.62,hr[2]*.62); l=smin(l,a,.030*k)  # calf and tendon
        a,_=cone(x,y,Z,H[2,0],H[2,1],H[2,2],H[3,0]-.35*hr[3],H[3,1]+.010,H[3,2],hr[2],hr[2]*.95); l=smin(l,a,.014*k)
        l=smin(l,paw(x,y,Z,H[3,0],H[3,1]-.004,H[3,2],hr[3]),.012*k); d=smin(d,l,.045*k)
        d=smax(d,.0135-y,.004)
        t=1.
        for i in range(3):
            r0=tr[0]+(tr[1]-tr[0])*i/3; r1=tr[0]+(tr[1]-tr[0])*(i+1)/3; a,_=cone(x,y,z,tl[i,0],tl[i,1],0.,tl[i+1,0],tl[i+1,1],0.,r0,r1); t=smin(t,a,.018)
        return smin(d,t,.05*k)
    @njit(fastmath=True)
    def loc(x,y): 
        a=(x-hX)/S; b=(y-hY)/S; return a*ca+b*sa,b*ca-a*sa
    @njit(fastmath=True)
    def lid(X,Y,Z):
        a=X-EY[0]; b=Y-EY[1]; c=Z-EY[2]; w=a*GZ[0]+b*GZ[1]+c*GZ[2]; v=b-w*GZ[1]; u=-a*GZ[2]+c*GZ[0]
        # almond: outer corner sits a touch higher, upper lid flatter than the lower
        v+=.10*u; return (np.sqrt((u/1.12)**2+(v/(.84 if v>0 else .70))**2)-1.)*.70,w
    @njit(fastmath=True)
    def jawy(X): return -4.75*md-.155*max(X-4.2,0.)
    @njit(fastmath=True)
    def headL(X,Y,z):
        Z=abs(z)
        d=ell(X+.4,Y-.1,z,6.4,4.75,5.7*sw); d=smin(d,ell(X-2.6,Y-1.35,z,4.0,3.15,4.5*sw),2.0)            # skull, forehead
        d=smin(d,ell(X-1.9,Y+2.1,Z-3.3*sw,4.4,3.1,2.5*sw),2.2)                                           # cheek muscle
        d=smin(d,ell(X+3.2,Y+2.6,z,4.6,4.2,4.8*sw),2.5)                                                   # back of the jaw into the neck
        t=clamp((X-4.)/(mx-4.),0.,1.); cy=(-1.75-.45*t)*md; hh=(2.95-.55*t)*md; hw=(3.35-.75*t)*mw
        q=((abs((Y-cy)/hh))**2.8+(abs(z/hw))**2.8)**(1/2.8); m=(q-1.)*min(hh,hw); 
        ov=mx-.55-.055*(Y-cy)**2-.075*z*z; m=smax(m,X-ov,1.3); m=smax(m,3.-X,1.); d=smin(d,m,1.9)
        d=smin(d,ell(X-mx+2.9*ml,Y+3.45*md,Z-1.75*mw,3.3*ml,1.95*md,1.35*mw),1.0)                       # flews
        d=smin(d,ell(X-mx+1.5,Y+2.3*md,Z-1.2*mw,1.9,1.75*md,1.35*mw),.9)                                 # whisker pads
        d=smin(d,ell(X-3.7,Y-2.85,Z-2.7*sw,1.8,.75,1.6),1.8)                                           # brows
        d+=.34*np.exp(-(z/.75)**2)*sst(7.2,4.6,X)*sst(.2,1.8,Y)                                           # furrow between the eyes
        d+=.30*np.exp(-(z/.28)**2)*sst(mx-1.6,mx-.4,X)*sst(-.8,-1.8,Y)                                    # split under the nose
        jy=jawy(X); jt=clamp((X-1.)/(mx-3.4),0.,1.); j=((abs((Y-jy)/(1.30-.35*jt)))**2.4+(abs(z/((2.55-.95*jt)*mw)))**2.4)**(1/2.4)-1.; j=j*1.0
        j=smax(j,X-(mx-1.9-.10*z*z),.8); j=smax(j,-1.-X,1.); d=smin(d,j,.28+1.5*sst(5.2,3.2,X))
        d=smin(d,np.sqrt((X-EY[0]+.10)**2+(Y-EY[1])**2+(Z-EY[2])**2)-ER*1.30,.75)
        o,w=lid(X,Y,Z)
        if w>-.2: d=smax(d,-o,.16)
        return d
    @njit(fastmath=True)
    def head(x,y,z):
        X,Y=loc(x,y); return headL(X,Y,z/S)*S
    @njit(fastmath=True)
    def coat(x,y,z):
        d=smin(body(x,y,z),head(x,y,z),.035*k)
        return d-(.004*k*vn(x*26,y*26,z*26) if shag>.5 else .0015*k*vn(x*20,y*20,z*20))
    @njit(fastmath=True)
    def ears(x,y,z):
        X,Y=loc(x,y); Z=abs(z)/S; ty=(top-Y)/(top+5.6*el); t=clamp(ty,0.,1.)
        mid=-2.0+3.0*t*t+.6*t; W=(2.85+.85*np.sin(np.pi*min(t*1.25,1.)))*(1.-.62*t**2.4); q=np.sqrt((X-mid)**2+(max(ty-.86,0.)*13.)**2+(max(-ty+.05,0.)*14.)**2)-W
        c=(4.9+1.35*sst(0.,.30,t)-.45*sst(.45,1.,t))*sw+flare*sst(0.,.6,t); f=(X-mid)/max(W,.2); c-=.42*f*f+.22*f*(1.-t); th=.30+.16*(1.-t)
        return smax(q,(abs(Z-c)-th)*.80,.40)*S*.9
    @njit(fastmath=True)
    def eyes(x,y,z): return max(np.sqrt((x-ey[0])**2+(y-ey[1])**2+(abs(z)-ey[2])**2)-ey[3],ey[0]-.35*ey[3]-x)
    @njit(fastmath=True)
    def nose(x,y,z):
        X,Y=loc(x,y); X-=mx+.05; Y+=.45*md; z/=S; Z=abs(z)
        d=ell(X,Y-.15,z,1.25,1.25*md,1.95*mw); d=smin(d,ell(X-.35,Y+.05,Z-.95*mw,1.0,1.0*md,.95*mw),.5); d=smin(d,ell(X+.7,Y-.75*md,z,1.3,.55,1.5*mw),.6)
        a=np.sqrt((X-1.35)**2+((Y+.02)*1.0)**2+(Z-.88*mw)**2)-.43; b,_=cone(X,Y,Z,1.0,-.12,1.15*mw,.55,-.42,1.95*mw,.27,.10); d=smax(d,-min(a,b),.16)
        d=smax(d,-(np.sqrt((X-1.6)**2+z*z*7.)-.42) if Y<.1 else -1.,.14); return d*S
    @njit(fastmath=True)
    def tongue(x,y,z):
        X,Y=loc(x,y); z=z/S-.15; tx=mx-2.3; ty=jawy(tx)+1.30; by=jawy(5.)+1.45
        pa=abs((Y-by)-(ty-by)*(X-5.)/(tx-5.)-.12*z*z)-.30; a=max(max(abs(z)-1.45*mw,4.6-X),X-tx-.2); a=smax(a,pa,.3)
        u=X-tx; q=np.sqrt(u*u+(Y-ty+1.1)**2); b=smax(abs(q-1.1)-.28,max(-u,ty-1.1-Y),.2); b=smax(b,abs(z)-1.45*mw,.3)
        c=smax(abs(u-1.1-.06*z*z)-.27,max(Y-ty+1.1,np.sqrt(max(ty-2.6-Y,0.)**2+z*z)-1.42*mw),.3)
        return (min(a,min(b,c))+.10*np.exp(-(z/.20)**2))*S*.9
    @njit(fastmath=True)
    def bandana(x,y,z):
        ax=nk[2]-nk[0]; ay=nk[3]-nk[1]; L=np.sqrt(ax*ax+ay*ay); t=((x-nk[0])*ax+(y-nk[1])*ay)/L/L; off=((x-nk[0])*ay-(y-nk[1])*ax)/L  # off>0 toward the throat
        sh=abs(coat(x,y,z)-gap*.80)-.0045*k-.0035*k*fold(t*L*1.3,x*.4,0.,z,26./k)
        band=abs(t-.50)-.13
        tri=max(max((.60-t)*0.-1.,-(t+.42-abs(z)*3.2/k*.36)),t-.50); tri=max(tri*.20,.02*k-off)+only; band+=only*.045
        return smax(sh,min(band*L,tri),.006*k)
    @njit(fastmath=True)
    def vest(x,y,z):
        x0=ch[0]-ch[2]*1.30; x1=ch[0]+ch[2]*.10; low=ch[1]-ch[3]*.55
        sh=abs(body(x,y,z)-gap*.72)-.0045*k-.0025*k*fold(x*1.1,y*.5,0.,z,16./k)
        r=max(max(x0-x+.10*(y-ch[1]),x-x1-.18*(y-ch[1])),low-y); strap=max(abs(x-ch[0]+ch[2]*.62)-.017*k,y-ch[1])
        return smax(sh,max(min(r,strap),x0-.02*k-x),.006*k)
    FN=dict(coat=coat,ears=ears,eyes=eyes,nose=nose,tongue=tongue,bandana=bandana,vest=vest)
    h=(sk[0]-.05*k,sk[1]-.02*k,0.); nk1=((nk[0]+nk[2])/2,(nk[1]+nk[3])/2,0.)
    B=[('hips',-1,(ru[0],ru[1],0.)),('spine',0,((ru[0]+ch[0])/2,(ru[1]+ch[1])/2,0.)),('chest',1,(ch[0]-.02*k,ch[1],0.)),('neck',2,(nk[0],nk[1],0.)),('head',3,(nk[2],nk[3],0.))]
    for s,g in (('L',1),('R',-1)): B+=[('ear1'+s,4,(ea[0,0],ea[0,1],g*ea[0,2])),('ear2'+s,len(B),(ea[1,0],ea[1,1],g*ea[1,2]))]
    b0=len(B); B+=[('tail1',0,(tl[0,0],tl[0,1],0.)),('tail2',b0,(tl[1,0],tl[1,1],0.)),('tail3',b0+1,(tl[2,0],tl[2,1],0.))]
    for s,g in (('L',1),('R',-1)):
        b=len(B); B+=[('up'+s,2,(F[0,0],F[0,1],g*F[0,2])),('lo'+s,b,(F[1,0],F[1,1],g*F[1,2])),('paw'+s,b+1,(F[2,0],F[2,1],g*F[2,2]))]
    for s,g in (('L',1),('R',-1)):
        b=len(B); B+=[('thigh'+s,0,(H[0,0],H[0,1],g*H[0,2])),('shin'+s,b,(H[1,0],H[1,1],g*H[1,2])),('hock'+s,b+1,(H[2,0],H[2,1],g*H[2,2]))]
    B.append(('board',-1,(0.,0.,0.))); IDX={b[0]:i for i,b in enumerate(B)}; P={b[0]:b[2] for b in B}
    T=dict(hips=P['spine'],spine=P['chest'],chest=(nk[0],nk[1],0.),neck=P['head'],head=(no[0],no[1],0.),tail1=P['tail2'],tail2=P['tail3'],tail3=(tl[3,0],tl[3,1],0.),board=(0,.01,0))
    for s,g in (('L',1),('R',-1)): T.update({'ear1'+s:P['ear2'+s],'ear2'+s:(ea[2,0],ea[2,1],g*ea[2,2]),'up'+s:P['lo'+s],'lo'+s:P['paw'+s],'paw'+s:(F[3,0],F[3,1],g*F[3,2]),'thigh'+s:P['shin'+s],'shin'+s:P['hock'+s],'hock'+s:(H[3,0],H[3,1],g*H[3,2])})
    core=['hips','spine','chest','neck','head','tail1','tail2','tail3']+[a+s for a in ('up','lo','paw','thigh','shin','hock') for s in 'LR']
    lo=(tl[:,0].min()-.06,no[0]+.03); hi=max(sk[1]+sk[3],tl[:,1].max())+.05; w=max(ch[4],ru[4],be[4],F[:,2].max()+fr[0],H[:,2].max()+hr[1])+.03
    vx=.0034 if n!='ruby' else .0027; e=ey[3]; r=no[2]
    PARTS=dict(coat=(lo,(.006,hi),(-w,w),vx,(9000 if shag>.5 else 11000),core),ears=((ea[:,0].min()-.06,ea[:,0].max()+.07),(ea[2,1]-.05,ea[0,1]+.05),(-ea[2,2]-.05,ea[2,2]+.05),.0026,2200,['head','ear1L','ear2L','ear1R','ear2R']),
      eyes=((ey[0]-e,ey[0]+e*1.2),(ey[1]-e*1.2,ey[1]+e*1.2),(-ey[2]-e*1.2,ey[2]+e*1.2),e/11,700,['head']),nose=((no[0]-r*2.2,no[0]+r*1.6),(no[1]-r*1.4,no[1]+r*1.4),(-r*1.7,r*1.7),r/13,1200,['head']),
      tongue=((no[0]-11*S,no[0]+2*S),(no[1]-11*S,no[1]-1*S),(-2.4*S,2.8*S),.0016,900,['head']),
      bandana=((ch[0]-ch[2],nk[2]+.10*k),(ch[1]-ch[3]*.6,nk[3]+.05*k),(-w-gap-.03,w+gap+.03),(.0030 if n!='ruby' else .0023),6000,['chest','neck']),vest=((ch[0]-ch[2]*1.7,ch[0]+ch[2]*.6),(ch[1]-ch[3]*1.6,ch[1]+ch[3]*1.6),(-w,w),.0040 if n!='ruby' else .003,3400,['hips','spine','chest']))
    def paint(name,V,N):
        o=np.ones((len(V),2)); x,y,z=V.T
        if name=='coat':
            ss=lambda a,b,v: (lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
            X=((x-hX)*ca+(y-hY)*sa)/S; Y=((y-hY)*ca-(x-hX)*sa)/S; Zz=np.abs(z)/S; onh=(X>-5)&(y>nk[3]-.09*k)
            muzz=ss(3.5,8.5,X)*onh; f=1-muzz*(.72 if not shag else .50); f*=1-(.35 if not shag else .72)*ss(-3.5,1.5,X)*onh
            f*=.22+.78*ss(F[3,1]+.01,F[2,1]+.03*k,y)
            o3=np.array([lid(a,b,c)[0] for a,b,c in zip(X,Y,Zz)]); de=np.sqrt((x-ey[0])**2+(y-ey[1])**2+(abs(z)-ey[2])**2)/S; near=de<2.4
            f*=np.where(near,ss(.05,.75,o3),1); f*=ss(.9,2.0,np.sqrt((x-no[0])**2+(y-no[1])**2+z**2)/S/mw)
            f*=ss(-.001,.010*k,np.abs(evalp(bandana,V+N*gap*.5)))*.9+.1
            jy=-4.75*md-.155*np.maximum(X-4.2,0); lipz=(X>4.2)&(X<mx+1)&onh; gapm=np.where(lipz,np.exp(-((Y-(jy+1.25))/.42)**2),0); inner=np.where(lipz&(Zz<2.0*mw)&(Y<-3.4*md)&(Y>jy+.3)&((N[:,1]>.3)|(N[:,1]<-.3)),1.,0)
            dark=np.clip(np.maximum(np.where(near,1-ss(.0,.42,o3),0),np.maximum(gapm*.9,inner)),0,1); dark=np.maximum(dark,(1-ss(.9,1.5,np.sqrt((x-no[0])**2+(y-no[1])**2+z**2)/S/mw)))
            for q,rr in ((F[3],fr[3]),(H[3],hr[3])): dark=np.maximum(dark,((x-q[0])>rr*1.24)&(y<q[1]-.10*rr)&(np.abs(np.abs(z)-q[2])<rr*1.1))   # claws
            f*=1-dark
            if shag: ed=evalp(ears,V+N*.012); f*=.25+.75*ss(.000,.022,ed)
            if 0<shag<=.5: tq=ss(H[0,0]-.03,H[0,0]-.10,x)*ss(H[1,1],H[0,1],y); f*=1+.9*tq; f*=1+.5*ss(H[0,0]-.10,H[0,0]-.16,x); f*=1+.45*ss(F[1,1]+.06,F[1,1],y)*ss(.0,-.6,N[:,0]); f*=1-.45*ss(F[2,1]+.03,F[3,1]+.02,y)
            if shag: f*=1+.35*ss(.0,.10,ch[1]-y)*(np.abs(x)<.3); f*=1+.30*ss(ch[0]+.05,ke[0],x)*(y<nk[3])
            pale=ss(.1,-.9,N[:,1])*.75*(y<ch[1]+.05)+ss(-1.5,-4.,Y)*onh*.55+ss(ch[0]+.06*k,ke[0]+ke[2],x)*(y<nk[3])*.45+ss(F[2,1],F[3,1],y)*.35+ss(H[0,0]+.02,H[0,0]-.09*k,x)*(y<H[0,1])*.4
            o=np.stack([np.clip(f*.74,0,1),np.clip(pale,0,1),dark],1)
        if name=='ears': o=np.stack([((.62 if shag>.5 else .56+.42*np.clip((e0[1]-y)/(e0[1]-e2[1]),0,1)) if shag else .50)*np.ones(len(V)),np.zeros(len(V)),np.zeros(len(V))],1)
        return o
    R=dict(bones=B,tail=T,idx=IDX,parts=PARTS,fn=FN,occ=['coat','ears','vest','bandana'],paint=paint,soft=dict(coat=.020*k,vest=.03,bandana=.03,ears=.014))
    PARTS.pop('vest'); R['occ']=['coat','ears','bandana']; print(n,'eyeAt',[round(float(q),4) for q in ey]); meshes={q:build(q,R) for q in PARTS}; meshes['board']=board(R); write(f'{OUT}/{n}.glb',meshes,R)
for n in WHO: make(n)
