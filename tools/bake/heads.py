"""Turns the avatar maker's exports (tools/bake/avatars.mjs) into heads that fit the game's helmet, skeleton and hair springs.
python3 heads.py <dir with the .glb files> <assets-src> <public/textures> [names]"""
import sys, io, json, struct, numpy as np
from PIL import Image, ImageFilter
import rider_bones as RB
SRC, OUT, TEX = sys.argv[1:4]
EYE_Y = 1.604; EYE_Z = .1015       # where the pupils sit in the rider's own space
# scale: grown heads are bigger to begin with. lo: how far down the hair hangs. beard: colour and strength.
PEOPLE = dict(cleo=dict(scale=1.19,skin=(234,184,147),wave=0.,lo=1.15,hair='long01'), lila=dict(scale=1.19,skin=(221,166,126),wave=1.,lo=1.20,hair='long01'),
  hillary=dict(scale=1.12,skin=(236,190,160),wave=.45,lo=1.335,hair='long01'), boris=dict(scale=1.0,skin=(232,172,142),wave=0.,lo=None,hair='short01',tex='hair_short',beard=((142,96,60),.70)))
SHAPES = dict(blink=[('eyeBlinkLeft',1),('eyeBlinkRight',1)], smile=[('mouthSmileLeft',1),('mouthSmileRight',1),('cheekSquintLeft',.6),('cheekSquintRight',.6),('eyeSquintLeft',.3),('eyeSquintRight',.3)],
  open=[('aa_02',.8)], worry=[('browInnerUp',1),('mouthFrownLeft',.5),('mouthFrownRight',.5),('eyeWideLeft',.8),('eyeWideRight',.8)])
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))

class Glb:
    def __init__(s,path):
        b=open(path,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+n]); s.b=b[28+n:]
    def acc(s,i):
        a=s.j['accessors'][i]; t={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1',5122:'<i2',5120:'i1'}[a['componentType']]; c={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        out=np.zeros((a['count'],c),t)
        if 'bufferView' in a: v=s.j['bufferViews'][a['bufferView']]; out=np.frombuffer(s.b,t,a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c).copy()
        if 'sparse' in a:
            q=a['sparse']; g=lambda k,ty,c:np.frombuffer(s.b,ty,q['count']*c,s.j['bufferViews'][q[k]['bufferView']].get('byteOffset',0)+q[k].get('byteOffset',0)).reshape(-1,c)
            out[g('indices',{5125:'<u4',5123:'<u2',5121:'u1'}[q['indices']['componentType']],1)[:,0]]=g('values',t,c)
        return out
    def mesh(s,test):
        m=next(m for m in s.j['meshes'] if test(m['name'])); p=m['primitives'][0]; A=p['attributes']; names=(m.get('extras') or {}).get('targetNames') or (p.get('extras') or {}).get('targetNames') or []
        im=s.j['materials'][p['material']]['pbrMetallicRoughness'].get('baseColorTexture'); im=im and s.j['bufferViews'][s.j['images'][s.j['textures'][im['index']]['source']]['bufferView']]
        return dict(P=s.acc(A['POSITION']).astype(float),N=s.acc(A['NORMAL']).astype(float),UV=s.acc(A['TEXCOORD_0']).astype(float),F=s.acc(p['indices']).reshape(-1,3).astype(int),
          T={n:s.acc(t['POSITION']).astype(float) for n,t in zip(names,p.get('targets',[]))}, img=im and Image.open(io.BytesIO(s.b[im.get('byteOffset',0):im.get('byteOffset',0)+im['byteLength']])))

def cut(m,keep):
    F=m['F'][keep[m['F']].all(1)]; ids=np.unique(F); r=-np.ones(len(m['P']),int); r[ids]=np.arange(len(ids))
    return {**m,'P':m['P'][ids],'N':m['N'][ids],'UV':m['UV'][ids],'F':r[F],'T':{k:v[ids] for k,v in m['T'].items()}}
def normals(P,F,weld):
    n=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); a=np.zeros((weld.max()+1,3))
    for k in range(3): np.add.at(a,weld[F[:,k]],n)
    a/=np.linalg.norm(a,axis=1,keepdims=True)+1e-12; return a[weld]
def shapes(m):
    _,w=np.unique(np.round(m['P']*1e5).astype(int),axis=0,return_inverse=True); w=w.reshape(-1); base=normals(m['P'],m['F'],w); out={}
    for k,mix in SHAPES.items():
        d=sum((m['T'][n]*a for n,a in mix if n in m['T']),np.zeros_like(m['P'])); out[k]=(d,normals(m['P']+d,m['F'],w)-base)
    return out
def crop(img,uv,size,pad=.004):
    lo=np.clip(uv.min(0)-pad,0,1); hi=np.clip(uv.max(0)+pad,0,1); W,H=img.size
    return img.crop((int(lo[0]*W),int(lo[1]*H),int(np.ceil(hi[0]*W)),int(np.ceil(hi[1]*H)))).resize(size,Image.LANCZOS),(uv-lo)/(hi-lo)
def bones1(n,name): i=np.zeros((n,4),np.uint8); i[:,0]=RB.IDX[name]; w=np.zeros((n,4),np.uint8); w[:,0]=255; return i,w
def top4(W):
    o=np.argsort(-W,axis=1)[:,:4]; w=np.take_along_axis(W,o,1); w=np.round(w/w.sum(1,keepdims=True)*255).astype(int); w[:,0]+=255-w.sum(1); return o.astype(np.uint8),w.astype(np.uint8)
def segd(P,a,b): a=np.array(a);d=np.array(b)-a; t=np.clip(((P-a)@d)/(d@d),0,1); return np.linalg.norm(P-a-t[:,None]*d,axis=1)

for kid in sys.argv[4:] or PEOPLE:
    who=PEOPLE[kid]; SCALE=who['scale']
    g=Glb(f'{SRC}/{kid}.glb'); eyes=g.mesh(lambda n:n=='eyes'); c=eyes['P']; ey=(c[:,1].max()+c[:,1].min())/2; ez=c[:,2].max()
    def fit(m):
        m['P']=np.c_[m['P'][:,0]*SCALE,(m['P'][:,1]-ey)*SCALE+EYE_Y,(m['P'][:,2]-ez)*SCALE+EYE_Z]; m['T']={k:v*SCALE for k,v in m['T'].items()}; return m
    fit(eyes); body=fit(g.mesh(lambda n:n=='body')); P=body['P']; skin=cut(body,(P[:,1]>1.405)&(np.abs(P[:,0])<.115)); parts={}
    # skin: head bone, easing into the neck under the gaiter
    sk=skin['P']; h=sst(1.46,1.53,sk[:,1]+.35*np.maximum(0,sk[:,2]-.03)); W=np.zeros((len(sk),len(RB.BONES))); W[:,RB.IDX['head']]=h; W[:,RB.IDX['neck']]=1-h+1e-6
    img,uv=crop(skin['img'].convert('RGB'),skin['UV'],(1024,1024)); a=np.asarray(img).astype(float)
    if 'beard' in who: mk=np.asarray(crop(Image.open(f'{SRC}/beard.png').convert('L').resize(skin['img'].size,Image.LANCZOS),skin['UV'],(1024,1024))[0]).astype(float)/255
    face=(sk[:,2]>.05)&(sk[:,1]>1.55)&(sk[:,1]<1.59)&(np.abs(sk[:,0])>.03); q=(uv[face]*1023).astype(int); mean=a[q[:,1],q[:,0]].mean(0); a=a*(np.array(who['skin'])/mean)[None,None]
    if 'beard' in who:
        soft=lambda m,r:np.asarray(Image.fromarray(np.clip(m*255,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(float)/255
        c,k=who['beard']; area=np.clip(soft(mk,9)*1.7,0,1); grain=np.random.default_rng(7).random(mk.shape); hairs=np.clip((soft(grain,1.1)-.5)*7+.62,0,1); m=(area*k*(.45+.55*hairs))[...,None]; a=a*(1-m)+np.array(c)*(.75+.5*soft(grain,.8))[...,None]*m
    Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(f'{TEX}/{kid}_skin.webp',quality=84); skin['UV']=uv; parts['skin']=(skin,top4(W),shapes(skin))
    print(kid,'skin',len(sk),len(skin['F']),'skull x',np.abs(sk[(sk[:,1]>1.62)]).max(0).round(3),'z',sk[sk[:,1]>1.6][:,2].min().round(3),sk[sk[:,1]>1.64][:,2].max().round(3),'top',sk[:,1].max().round(3),'chin',mean.round())
    # eyes turn on bones of their own
    img,uv=crop(eyes['img'].convert('RGB'),eyes['UV'],(512,256) if np.ptp(eyes['UV'][:,0])>1.5*np.ptp(eyes['UV'][:,1]) else (512,512)); img.save(f'{TEX}/{kid}_eyes.webp',quality=88); eyes['UV']=uv
    L=eyes['P'][:,0]>0; i=np.zeros((len(L),4),np.uint8); i[:,0]=np.where(L,RB.IDX['eyeL'],RB.IDX['eyeR']); w=np.zeros_like(i); w[:,0]=255; parts['eyes']=(eyes,(i,w),None)
    centre={s:[float(eyes['P'][m][:,0].mean()),float(EYE_Y),float(eyes['P'][m][:,2].min())-.004] for s,m in (('eyeL',L),('eyeR',~L))}
    # lashes (upper lid only, the lower ones read as make-up) and brows
    la=fit(g.mesh(lambda n:n.startswith('eyelash'))); la=cut(la,la['P'][:,1]>EYE_Y-.0045); br=fit(g.mesh(lambda n:n.startswith('eyebrow')))
    for n,m,size in (('lashes',la,(256,128)),('brows',br,(256,128))):
        img,uv=crop(m['img'].convert('RGBA'),m['UV'],size); al=img.split()[3]; Image.merge('RGBA',(al,al,al,al)).save(f'{TEX}/{kid}_{n}.webp',quality=90); m['UV']=uv; parts[n]=(m,bones1(len(m['P']),'head'),shapes(m))
    # teeth and tongue share a part; u says which
    t1=fit(g.mesh(lambda n:n.startswith('teeth'))); t2=fit(g.mesh(lambda n:n.startswith('tongue'))); n1=len(t1['P']); print('  teeth y',t1['P'][:,1].mean().round(4),'chin',sk[(np.abs(sk[:,0])<.03)&(sk[:,2]>EYE_Z-.02)][:,1].min().round(4),'nose',sk[sk[:,2].argmax()].round(4)); t1['P'][:,0]*=.92; t1['P'][:,2]-=.0075; t1['P'][:,1]-=.0015; t2['P'][:,2]-=.012
    m=dict(P=np.r_[t1['P'],t2['P']],N=np.r_[t1['N'],t2['N']],F=np.r_[t1['F'],t2['F']+n1],UV=np.r_[np.zeros((n1,2)),np.ones((len(t2['P']),2))],T={k:np.r_[t1['T'].get(k,np.zeros_like(t1['P'])),t2['T'].get(k,np.zeros_like(t2['P']))] for k in set(t1['T'])|set(t2['T'])}); parts['mouth']=(m,bones1(len(m['P']),'head'),shapes(m))
    # hair: whatever would poke through the helmet is pressed inside it, the rest hangs from the hair bones
    hr=fit(g.mesh(lambda n:n==who['hair'])); p=hr['P']; ctr=np.array([0,1.625,.012]); rad=np.array([.0945,.112,.117]); r=np.linalg.norm((p-ctr)/rad,axis=1); inside=sst(1.545,1.60,p[:,1]); lim=np.where(r>.985,.985/np.maximum(r,1e-6),1); p=ctr+(p-ctr)*(1+(lim-1)*inside)[:,None]
    W=np.zeros((len(p),len(RB.BONES))); W[:,RB.IDX['head']]=1
    if who['lo']:
        drop=1-sst(1.42,1.60,p[:,1]); wv=who['wave']; ph=np.arctan2(p[:,0],p[:,2])*5
        p[:,0]+=wv*drop*.011*np.sin(p[:,1]*46+ph); p[:,2]+=wv*drop*.009*np.cos(p[:,1]*41+ph*1.7); lo=who['lo']; y0=p[:,1].min(); p[:,1]=np.where(p[:,1]<1.5,1.5-(1.5-p[:,1])*(1.5-lo)/(1.5-y0),p[:,1])
        # clear the hood and the collar, then spread over the back
        out_=(1-sst(1.47,1.54,p[:,1]))*(p[:,2]<.0); need=.178+.030*np.exp(-((p[:,1]-1.40)/.07)**2)-.9*p[:,0]**2; d0=(p[:,2]-p[:,2][p[:,1]<1.45].min())*.35; p[:,2]=np.where(p[:,2]<0,p[:,2]*(1-out_)+out_*(-need+np.minimum(d0,.045)),p[:,2]); p[:,0]*=(1+.25*out_)*(1-.62*sst(1.36,lo-.02,p[:,1])); p[:,1]-=.035*(1-sst(lo,lo+.10,p[:,1]))*np.cos(p[:,0]*52+wv)
        W=np.zeros((len(p),len(RB.BONES))); hang=1-sst(1.47,1.545,p[:,1])
        for n in ('C','L','R'):
            for k in (1,2,3): W[:,RB.IDX[f'hair{n}{k}']]=hang*(1/(segd(p,RB.HEAD[f'hair{n}{k}'],RB.HEAD.get(f'hair{n}{k+1}',RB.TAIL[f'hair{n}{k}']))+.012)**4)
        s=W.sum(1,keepdims=True)+1e-9; W=W/s*hang[:,None]; W[:,RB.IDX['head']]=1-hang+1e-6
    hr['P']=p
    img,uv=crop(hr['img'].convert('RGBA'),hr['UV'],(1024,1024)); q=np.asarray(img).astype(float); lum=q[...,:3].mean(2); al=q[...,3]; lum=np.clip(lum/ (lum[al>128].mean())*128,0,255); Image.fromarray(np.dstack([lum,lum,lum,al]).astype(np.uint8)).save(f'{TEX}/{who.get("tex","hair")}.webp',quality=82,alpha_quality=85)
    hr['UV']=uv; _,wd=np.unique(np.round(hr['P']*1e5).astype(int),axis=0,return_inverse=True); hr['N']=normals(hr['P'],hr['F'],wd.reshape(-1)); parts['hair']=(hr,top4(W),None)
    RB.write(f'{OUT}/{kid}.glb',parts,centre); print({k:len(v[0]['F']) for k,v in parts.items()})
