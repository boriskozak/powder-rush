"""The riders' skeleton as the head files need it, and a glTF writer that keeps face shapes."""
import json, struct, numpy as np
BONES=[('head',-1,(0,1.53,.015)),('neck',-1,(0,1.45,0)),('eyeL',0,None),('eyeR',0,None)]
HEAD=dict(hairC1=(0,1.52,-.115),hairC2=(0,1.40,-.165),hairC3=(0,1.27,-.175),hairL1=(.085,1.50,-.06),hairL2=(.12,1.385,-.03),hairL3=(.125,1.27,0),hairR1=(-.085,1.50,-.06),hairR2=(-.12,1.385,-.03),hairR3=(-.125,1.27,0))
TAIL=dict(hairC1=HEAD['hairC2'],hairC2=HEAD['hairC3'],hairC3=(0,1.13,-.17),hairL1=HEAD['hairL2'],hairL2=HEAD['hairL3'],hairL3=(.125,1.16,.02),hairR1=HEAD['hairR2'],hairR2=HEAD['hairR3'],hairR3=(-.125,1.16,.02))
for n in ('C','L','R'):
    for k in (1,2,3): BONES.append((f'hair{n}{k}',0 if k==1 else len(BONES)-1,HEAD[f'hair{n}{k}']))
IDX={b[0]:i for i,b in enumerate(BONES)}
def write(path,parts,centre):
    at={n:np.array(centre.get(n,h),float) for n,_,h in BONES}; buf=bytearray(); views=[]; acc=[]
    def add(a,ct,ty,norm=False,mm=False,target=34962):
        while len(buf)%4: buf.append(0)
        v=dict(buffer=0,byteOffset=len(buf),byteLength=a.nbytes)
        if target: v['target']=target
        if target==34962: v['byteStride']=a.strides[0]
        views.append(v); buf.extend(a.tobytes()); d=dict(bufferView=len(views)-1,componentType=ct,count=len(a),type=ty)
        if norm: d['normalized']=True
        if mm: d['min']=a.min(0).tolist()[:3]; d['max']=a.max(0).tolist()[:3]
        acc.append(d); return len(acc)-1
    pad=lambda a,t:np.c_[a,np.zeros(len(a))].astype(t)
    nodes=[dict(name=n,translation=(at[n]-(at[BONES[p][0]] if p>=0 else 0)).tolist()) for n,p,_ in BONES]
    for i,(n,p,_) in enumerate(BONES):
        if p>=0: nodes[p].setdefault('children',[]).append(i)
    ib=np.tile(np.eye(4,dtype=np.float32),(len(BONES),1,1))
    for i,b in enumerate(BONES): ib[i,3,:3]=-at[b[0]]
    ibm=add(ib.reshape(-1,16),5126,'MAT4',target=None); meshes=[]; mats=[]
    for k,(m,(I,W),S) in parts.items():
        a=dict(POSITION=add(m['P'].astype(np.float32),5126,'VEC3',mm=True),NORMAL=add(pad(np.round(m['N']*127),np.int8),5120,'VEC3',True),JOINTS_0=add(I,5121,'VEC4'),WEIGHTS_0=add(W,5121,'VEC4',True),TEXCOORD_0=add(m['UV'].astype(np.float32),5126,'VEC2'))
        pr=dict(attributes=a,indices=add(m['F'].astype(np.uint16).reshape(-1),5123,'SCALAR',target=34963),material=len(mats)); mesh=dict(name=k,primitives=[pr])
        if S: pr['targets']=[dict(POSITION=add(pad(np.round(d*32767),np.int16),5122,'VEC3',True,True),NORMAL=add(pad(np.clip(np.round(n*127),-127,127),np.int8),5120,'VEC3',True)) for d,n in S.values()]; mesh['extras']=dict(targetNames=list(S)); mesh['weights']=[0]*len(S)
        mats.append(dict(name=k)); meshes.append(mesh); nodes.append(dict(name=k+'_mesh',mesh=len(meshes)-1,skin=0))
    roots=[i for i,b in enumerate(BONES) if b[1]<0]+list(range(len(BONES),len(nodes))); nodes.append(dict(name='headset',children=roots))
    while len(buf)%4: buf.append(0)
    # morph accessors need bounds
    g=dict(asset=dict(version='2.0',generator='powder-rush heads; CC0 MakeHuman assets via VRM Avatar Maker'),extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'],scene=0,scenes=[dict(nodes=[len(nodes)-1])],nodes=nodes,meshes=meshes,materials=mats,skins=[dict(joints=list(range(len(BONES))),inverseBindMatrices=ibm)],accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(buf))])
    js=json.dumps(g,separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
    with open(path,'wb') as f: f.write(struct.pack('<III',0x46546C67,2,28+len(js)+len(buf))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(buf),0x4E4942)+bytes(buf))
