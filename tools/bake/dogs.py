"""Sculpts the dog crew: George (tan Labrador), Ruby (black dachshund), Mo (shaggy white dog with black ears).
Model space: nose toward +X (board nose), up +Y, all four paws on the deck."""
import sys, numpy as np
from sculpt import *
OUT=sys.argv[1]; WHO=sys.argv[2:] or ['george','ruby','mo']

# joints: shoulder, elbow, wrist, paw / hip, knee, hock, paw (left side, +z)
D=dict(
 george=dict(F=[(.20,.40,.070),(.150,.27,.074),(.195,.115,.067),(.215,.034,.067)],H=[(-.20,.40,.062),(-.130,.255,.080),(-.268,.140,.071),(-.228,.034,.071)],fr=(.052,.036,.027,.036),hr=(.080,.050,.026,.036),
   chest=(.135,.395,.150,.128,.100),rump=(-.175,.415,.125,.108,.092),waist=.094,neck=((.170,.455),(.300,.600),.092,.070),
   skull=(.335,.640,.086,.074,.073),muz=((.375,.622),(.468,.606),.047,.038),jaw=((.365,.583),(.448,.566),.025,.019),nose=(.503,.622,.017),eye=(.4035,.660,.0345,.0150),
   ear=((.318,.698,.052),(.330,.660,.088),(.352,.580,.090)),earw=(.030,.044,.024),tail=[(-.275,.450),(-.385,.440),(-.485,.490),(-.555,.565)],tr=(.034,.013),fur=.012,shag=0.,vest=.012),
 ruby=dict(F=[(.205,.170,.050),(.176,.115,.056),(.202,.066,.052),(.222,.033,.052)],H=[(-.235,.178,.046),(-.196,.118,.058),(-.268,.075,.052),(-.240,.033,.052)],fr=(.036,.027,.021,.026),hr=(.052,.034,.021,.026),
   chest=(.150,.185,.150,.080,.066),rump=(-.205,.187,.110,.071,.061),waist=.064,neck=((.200,.215),(.305,.330),.060,.047),
   skull=(.335,.356,.068,.052,.050),muz=((.370,.345),(.468,.326),.031,.0215),jaw=((.360,.316),(.452,.300),.017,.0125),nose=(.489,.338,.0125),eye=(.3870,.3690,.0265,.0118),
   ear=((.318,.392,.036),(.326,.350,.066),(.338,.262,.068)),earw=(.022,.037,.024),tail=[(-.300,.200),(-.400,.205),(-.500,.240),(-.590,.300)],tr=(.018,.006),fur=.006,shag=0.,vest=.009),
 mo=dict(F=[(.180,.350,.066),(.140,.235,.070),(.175,.110,.064),(.192,.036,.064)],H=[(-.180,.350,.060),(-.115,.225,.074),(-.235,.125,.067),(-.200,.036,.067)],fr=(.052,.040,.036,.042),hr=(.074,.050,.036,.042),
   chest=(.120,.350,.140,.120,.100),rump=(-.150,.360,.120,.108,.096),waist=.098,neck=((.150,.410),(.265,.530),.090,.074),
   skull=(.300,.575,.084,.078,.080),muz=((.335,.548),(.410,.535),.050,.041),jaw=((.330,.512),(.396,.496),.027,.022),nose=(.449,.553,.0165),eye=(.3680,.5900,.0355,.0145),
   ear=((.282,.632,.056),(.290,.596,.100),(.306,.505,.108)),earw=(.030,.044,.028),tail=[(-.245,.400),(-.320,.470),(-.345,.560),(-.290,.630)],tr=(.036,.020),fur=.040,shag=1.,vest=.030),
)

def make(n):
    p=D[n]; F=np.array(p['F']); H=np.array(p['H']); fr=np.array(p['fr']); hr=np.array(p['hr']); ch=np.array(p['chest']); ru=np.array(p['rump']); wa=p['waist']
    nk=np.array([*p['neck'][0],*p['neck'][1],*p['neck'][2:]]); sk=np.array(p['skull']); mz=np.array([*p['muz'][0],*p['muz'][1],*p['muz'][2:]]); jw=np.array([*p['jaw'][0],*p['jaw'][1],*p['jaw'][2:]])
    no=np.array(p['nose']); ey=np.array(p['eye']); ea=np.array(p['ear']); ew=np.array(p['earw']); tl=np.array(p['tail']); tr=np.array(p['tr']); shag=p['shag']; gap=p['vest']; k=wa/.094
    @njit(fastmath=True)
    def body(x,y,z):
        Z=abs(z)
        d=ell(x-ch[0],y-ch[1],z,ch[2],ch[3],ch[4]); d=smin(d,ell(x-ru[0],y-ru[1],z,ru[2],ru[3],ru[4]),.06*k)
        m,_=cone(x,y,z,ch[0],ch[1]+.012*k,0.,ru[0],ru[1],0.,wa,wa*.93); d=smin(d,m,.05*k)
        a,_=cone(x,y,z,nk[0],nk[1],0.,nk[2],nk[3],0.,nk[4],nk[5]); d=smin(d,a,.07*k)
        # front legs
        a,_=cone(x,y,Z,F[0,0],F[0,1],F[0,2],F[1,0],F[1,1],F[1,2],fr[0],fr[1]); l=a
        a,_=cone(x,y,Z,F[1,0],F[1,1],F[1,2],F[2,0],F[2,1],F[2,2],fr[1]*.92,fr[2]); l=smin(l,a,.03*k)
        a,_=cone(x,y,Z,F[2,0],F[2,1],F[2,2],F[3,0]-.012,F[3,1]+.012,F[3,2],fr[2],fr[2]*1.05); l=smin(l,a,.02*k)
        q=ell(x-F[3,0]-.004,y-F[3,1]+.004,Z-F[3,2],fr[3]*1.22,fr[3]*.62,fr[3]*.95); 
        if x>F[3,0]: q+=.0045*k*(.5+.5*np.cos((Z-F[3,2])/fr[3]*8.6))*sst(F[3,0],F[3,0]+fr[3],x)
        l=smin(l,q,.018*k); d=smin(d,l,.045*k)
        # hind legs: big thigh, back-set hock
        a,_=cone(x,y,Z,H[0,0],H[0,1],H[0,2],H[1,0],H[1,1],H[1,2],hr[0],hr[1]); l=a
        a,_=cone(x,y,Z,H[1,0],H[1,1],H[1,2],H[2,0],H[2,1],H[2,2],hr[1]*.92,hr[2]); l=smin(l,a,.035*k)
        a,_=cone(x,y,Z,H[2,0],H[2,1],H[2,2],H[3,0]-.010,H[3,1]+.012,H[3,2],hr[2],hr[2]*1.02); l=smin(l,a,.018*k)
        q=ell(x-H[3,0]-.004,y-H[3,1]+.004,Z-H[3,2],hr[3]*1.22,hr[3]*.62,hr[3]*.95)
        if x>H[3,0]: q+=.0045*k*(.5+.5*np.cos((Z-H[3,2])/hr[3]*8.6))*sst(H[3,0],H[3,0]+hr[3],x)
        l=smin(l,q,.018*k); d=smin(d,l,.04*k)
        d=smax(d,.0145-y,.006)
        # tail
        t=1.
        for i in range(3):
            r0=tr[0]+(tr[1]-tr[0])*i/3; r1=tr[0]+(tr[1]-tr[0])*(i+1)/3; a,_=cone(x,y,z,tl[i,0],tl[i,1],0.,tl[i+1,0],tl[i+1,1],0.,r0,r1); t=smin(t,a,.015)
        return smin(d,t,.03*k)
    @njit(fastmath=True)
    def head(x,y,z):
        Z=abs(z); s=sk[3]/.074
        d=ell(x-sk[0],y-sk[1],z,sk[2],sk[3],sk[4])
        m,_=cone(x,y,z*.92,mz[0],mz[1],0.,mz[2],mz[3],0.,mz[4],mz[5]); d=smin(d,m,.030*s)
        d=smin(d,ell(x-mz[2]-.002,y-mz[3]+.010*s,Z-.017*s,.034*s,.022*s,.020*s),.014*s)   # soft flews
        d=smin(d,ell(x-ey[0]+.012*s,y-ey[1]-.020*s,Z-ey[2]*.92,.020*s,.011*s,.017*s),.016*s) # brows
        j,_=cone(x,y,z,jw[0],jw[1],0.,jw[2],jw[3],0.,jw[4],jw[5])
        # a happy, slightly open mouth
        my=(mz[1]+(mz[3]-mz[1])*(x-mz[0])/(mz[2]-mz[0]))-mz[5]*.98
        d=smax(d,(my-y)*1.0 if x>mz[0]+.018*s else -1.,.006*s) if x>mz[0]-.02 else d
        d=smin(d,j,.010*s)
        e=np.sqrt((x-ey[0])**2+(y-ey[1])**2+(Z-ey[2])**2)-ey[3]*1.16; d=smin(d,e,.007*s)
        o=np.sqrt((x-ey[0]-ey[3]*.95)**2+((y-ey[1]+.0010)*1.12)**2+(Z-ey[2]-ey[3]*.28)**2)-ey[3]*1.02; d=smax(d,-o,.0025*s)
        return d
    @njit(fastmath=True)
    def coat(x,y,z):
        d=smin(body(x,y,z),head(x,y,z),.035*k)
        return d-(.004*k*vn(x*26,y*26,z*26) if shag>.5 else .0015*k*vn(x*20,y*20,z*20))
    @njit(fastmath=True)
    def ears(x,y,z):
        Z=abs(z)
        a,t=cone(x,y,Z,ea[0,0],ea[0,1],ea[0,2],ea[1,0],ea[1,1],ea[1,2],ew[0],ew[1]); b,t2=cone(x,y,Z,ea[1,0],ea[1,1],ea[1,2],ea[2,0],ea[2,1],ea[2,2],ew[1],ew[2])
        d=smin(a,b,.02*k)
        # flatten into a leaf that hugs the cheek
        u=sst(ea[0,1],ea[1,1],y); c=ea[0,2]+(ea[1,2]-ea[0,2])*u; 
        if y<ea[1,1]: c=ea[1,2]+(ea[2,2]-ea[1,2])*clamp((ea[1,1]-y)/(ea[1,1]-ea[2,1]),0.,1.)
        th=.0085*k+.004*k*u-.0; c+=.010*k*np.cos((x-ea[1,0])/ew[1]*1.4)-.006*k
        return smax(d,abs(Z-c)*(.86)-th,.009*k)
    @njit(fastmath=True)
    def eyes(x,y,z): return max(np.sqrt((x-ey[0])**2+(y-ey[1])**2+(abs(z)-ey[2])**2)-ey[3],ey[0]-.35*ey[3]-x)
    @njit(fastmath=True)
    def nose(x,y,z):
        r=no[2]; X=x-no[0]+r*.45; Y=y-no[1]
        d=ell(X,Y,z,r*.95,r*.80,r*1.12); d=smin(d,ell(X-.002,Y-r*.35,z,r*.8,r*.40,r*1.0),r*.4)
        n=np.sqrt((X-r*.72)**2+(Y+r*.05)**2+(abs(z)-r*.52)**2)-r*.27; d=smax(d,-n,r*.14)
        return smax(d,-(np.sqrt((X-r*.95)**2+z*z*6)+.0-r*.10),r*.08) if Y<0 else d
    @njit(fastmath=True)
    def tongue(x,y,z):
        s=sk[3]/.074; bx=jw[0]+.03*s; by=jw[1]+jw[4]*.62; tx=jw[2]-.004*s; ty=jw[3]+jw[5]*.92
        a,_=cone(x,y,z*.62,bx,by,0.,tx,ty,0.,.0125*s,.0125*s); b,_=cone(x,y,(z-.006*s)*.62,tx,ty,0.,tx+.019*s,ty-.044*s,.004*s,.0125*s,.0105*s)
        pa=abs((y-by)-(ty-by)*(x-bx)/(tx-bx))-.0036*s
        d=smin(smax(a,pa,.004*s) if x<tx+.004 else a+.02,smax(b,abs((x-tx)-(ty-y)*.42-.004*s)-.0040*s,.004*s),.010*s)
        return d+.0018*s*np.exp(-(z/(.0022*s))**2)
    @njit(fastmath=True)
    def bandana(x,y,z):
        ax=nk[2]-nk[0]; ay=nk[3]-nk[1]; L=np.sqrt(ax*ax+ay*ay); t=((x-nk[0])*ax+(y-nk[1])*ay)/L/L; off=((x-nk[0])*ay-(y-nk[1])*ax)/L  # off>0 toward the throat
        sh=abs(coat(x,y,z)-gap*.80)-.0045*k-.0035*k*fold(t*L*1.3,x*.4,0.,z,26./k)
        band=abs(t-.50)-.13
        tri=max(max((.60-t)*0.-1.,-(t+.42-abs(z)*3.2/k*.36)),t-.50); tri=max(tri*.20,.02*k-off)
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
    T=dict(hips=P['spine'],spine=P['chest'],chest=(nk[0],nk[1],0.),neck=P['head'],head=(mz[2],mz[3],0.),tail1=P['tail2'],tail2=P['tail3'],tail3=(tl[3,0],tl[3,1],0.),board=(0,.01,0))
    for s,g in (('L',1),('R',-1)): T.update({'ear1'+s:P['ear2'+s],'ear2'+s:(ea[2,0],ea[2,1],g*ea[2,2]),'up'+s:P['lo'+s],'lo'+s:P['paw'+s],'paw'+s:(F[3,0],F[3,1],g*F[3,2]),'thigh'+s:P['shin'+s],'shin'+s:P['hock'+s],'hock'+s:(H[3,0],H[3,1],g*H[3,2])})
    core=['hips','spine','chest','neck','head','tail1','tail2','tail3']+[a+s for a in ('up','lo','paw','thigh','shin','hock') for s in 'LR']
    lo=(tl[:,0].min()-.06,no[0]+.03); hi=max(sk[1]+sk[3],tl[:,1].max())+.05; w=max(ch[4],ru[4],F[:,2].max()+fr[0],H[:,2].max()+hr[1])+.03
    vx=.0042 if n!='ruby' else .0032; e=ey[3]; r=no[2]
    PARTS=dict(coat=(lo,(.008,hi),(-w,w),vx,8500,core),ears=((ea[:,0].min()-.07,ea[:,0].max()+.07),(ea[2,1]-.05,ea[0,1]+.05),(-ea[2,2]-.05,ea[2,2]+.05),.0026,2200,['head','ear1L','ear2L','ear1R','ear2R']),
      eyes=((ey[0]-e,ey[0]+e*1.2),(ey[1]-e*1.2,ey[1]+e*1.2),(-ey[2]-e*1.2,ey[2]+e*1.2),e/11,700,['head']),nose=((no[0]-r*2,no[0]+r*1.3),(no[1]-r*1.4,no[1]+r*1.4),(-r*1.5,r*1.5),r/11,900,['head']),
      tongue=((jw[0]-.01,jw[2]+.05),(jw[3]-.07,jw[1]+.04),(-.03,.035),.0018,900,['head']),
      bandana=((ch[0]-ch[2],nk[2]+.10*k),(ch[1]-ch[3]*.6,nk[3]+.05*k),(-w,w),.0036 if n!='ruby' else .0028,3000,['chest','neck']),vest=((ch[0]-ch[2]*1.7,ch[0]+ch[2]*.6),(ch[1]-ch[3]*1.6,ch[1]+ch[3]*1.6),(-w,w),.0040 if n!='ruby' else .003,3400,['hips','spine','chest']))
    def paint(name,V,N):
        o=np.ones((len(V),2)); x,y,z=V.T
        if name=='coat':
            ss=lambda a,b,v: (lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
            f=np.ones(len(V)); hx=ss(mz[0]-.01*k,mz[2],x)*(y>sk[1]-sk[3]*1.7); f*=1-hx*(.80 if not shag else .35)
            f*=.25+.75*ss(F[3,1],F[3,1]+.07*k,y)                                       # tidy paws
            de=np.sqrt((x-ey[0])**2+(y-ey[1])**2+(abs(z)-ey[2])**2); f*=ss(ey[3]*1.15,ey[3]*(2.6 if not shag else 2.2),de)
            f*=ss(no[2]*1.0,no[2]*2.2,np.sqrt((x-no[0])**2+(y-no[1])**2+z**2))
            f*=ss(-.001,.014*k,np.abs(evalp(vest,V+N*gap*.5)))*.9+.1; f*=ss(-.001,.010*k,np.abs(evalp(bandana,V+N*gap*.5)))*.9+.1
            if shag: f*=1+.35*ss(.0,.10,ch[1]-y)*(np.abs(x)<.3)
            f*=1-.55*((y<jw[1]+.01)&(x>jw[0])&(y>jw[3]-.04))
            pale=ss(.2,-.9,N[:,1])*.7+ss(sk[1]-.02*k,sk[1]-.06*k,y)*(x>sk[0])*.5+ss(ch[0],ch[0]+ch[2],x)*(y<nk[3])*.35
            o[:,0]=np.clip(f*.74,0,1); o[:,1]=np.clip(pale,0,1)
        if name=='ears': o[:,0]=.55*np.clip((ea[0,1]+.02-y)/.05,.3,1); o[:,1]=0
        return o
    R=dict(bones=B,tail=T,idx=IDX,parts=PARTS,fn=FN,occ=['coat','ears','vest','bandana'],paint=paint,soft=dict(coat=.020*k,vest=.03,bandana=.03,ears=.014))
    meshes={q:build(q,R) for q in PARTS}; meshes['board']=board(R); write(f'{OUT}/{n}.glb',meshes,R)
for n in WHO: make(n)
