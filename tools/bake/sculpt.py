"""Signed-distance sculpting kit: primitives, meshing, ambient occlusion, skinning, GLB writer."""
import json, struct, numpy as np
from numba import njit, prange
from skimage.measure import marching_cubes
import fast_simplification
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

def segd(P,a,b):
    a=np.array(a);b=np.array(b);d=b-a;t=np.clip(((P-a)@d)/(d@d),0,1);return np.linalg.norm(P-a-t[:,None]*d,axis=1)
def skin(P,bones,R):
    BONES,TAIL,IDX=R['bones'],R['tail'],R['idx']
    D=np.stack([segd(P,BONES[IDX[b]][2],TAIL[b]) for b in bones],1)
    W=np.ones_like(D)
    if len(bones)>1:
        for i,b in enumerate(bones):
            if b.startswith('thigh') and 'spine' in bones: D[:,i]+=.012
            if b.startswith('shin') and 'footL' in bones: D[:,i]+=.0
        k=R.get('soft',{}).get(R['part'],.022 if bones[0]!='head' else .012)
        W=np.exp(-(D-D.min(1,keepdims=True))/k)
        for i,b in enumerate(bones):
            if b[-1] in 'LR' or b[-2:-1] in 'LR':
                s=1 if 'L' in b else -1; W[:,i]*=np.clip(P[:,0]*s/.05+.5,0,1)
    o=np.argsort(-W,axis=1)[:,:4]; w=np.take_along_axis(W,o,1)
    if w.shape[1]<4: w=np.pad(w,((0,0),(0,4-w.shape[1]))); o=np.pad(o,((0,0),(0,4-o.shape[1])))
    w/=w.sum(1,keepdims=True); ids=np.array([IDX[b] for b in bones])[o]; ids=np.where(w>0,ids,0)
    q=np.round(w*255).astype(int); q[:,0]+=255-q.sum(1)
    return ids.astype(np.uint8),q.astype(np.uint8)

def build(name,R):
    PARTS,FN,OCC=R['parts'],R['fn'],R['occ']; R['part']=name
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
    I,W=skin(V,bones,R)
    extra=R['paint'](name,V,N) if 'paint' in R else np.ones((len(V),2)); col=np.stack([np.clip(ao,.08,1),extra[:,2] if extra.shape[1]>2 else cav,extra[:,0],extra[:,1]],1)
    print(f'{name:9s} {len(V)} v {len(F)} t'); return V,N,F,I,W,(col*255).astype(np.uint8),None

def board(R):
    nu,nv=72,14; L=1.52; IDX=R['idx']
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

def write(path,meshes,R):
    BONES=R['bones']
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
    with open(path,'wb') as f:
        f.write(struct.pack('<III',0x46546C67,2,28+len(js)+len(bin_))); f.write(struct.pack('<II',len(js),0x4E4F534A)+js); f.write(struct.pack('<II',len(bin_),0x004E4942)+bytes(bin_))
    print(path,28+len(js)+len(bin_))
