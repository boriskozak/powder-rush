"""Composes and renders the soundtrack: 16 bars, 118 bpm, A major, as four loopable stems. All synthesis is original.
Everything is circular (tails and reverb wrap round), so the loop has no seam."""
import sys, json, base64, subprocess, tempfile, os, numpy as np
OUT=sys.argv[1]; SR=44100; BPM=118; BAR=4; BARS=16; beat=60/BPM; N=int(round(BARS*BAR*beat*SR)); rng=np.random.default_rng(7)
hz=lambda m:440*2**((m-69)/12)
def place(buf,t,s,g=1.,pan=0.):
    i=int(t*SR)%N; idx=(i+np.arange(len(s)))%N; l,r=np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)
    np.add.at(buf[0],idx,s*g*l*1.414); np.add.at(buf[1],idx,s*g*r*1.414)
new=lambda:np.zeros((2,N))
def env(n,a,d,s,r,hold):
    t=np.arange(n)/SR; e=np.where(t<a,t/a,s+(1-s)*np.exp(-(t-a)/d)); return e*np.where(t>hold,np.exp(-(t-hold)/r),1)
def lp(x,f0,q=0.7,f1=None,tau=.1):
    """State-variable low-pass whose cutoff falls from f0 to f1."""
    from numba import njit
    global _lp
    try: _lp
    except NameError:
        @njit
        def _lp(x,f,q):
            o=np.empty_like(x); a=b=0.
            for i in range(len(x)):
                g=np.tan(np.pi*min(f[i],18000.)/44100.); h=1/(1+g/q+g*g); hp=(x[i]-(1/q+g)*a-b)*h; bp=g*hp+a; a=g*hp+bp; l=g*bp+b; b=g*bp+l; o[i]=l
            return o
    t=np.arange(len(x))/SR; f=np.full(len(x),float(f0)) if f1 is None else f1+(f0-f1)*np.exp(-t/tau); return _lp(x.astype(np.float64),f,q)
def saw(f,n,ph=0.):
    p=(np.arange(n)*f/SR+ph)%1; d=f/SR; y=2*p-1; m=p<d; t=p[m]/d; y[m]-=t+t-t*t-1; m=p>1-d; t=(p[m]-1)/d; y[m]-=t*t+t+t+1; return y
def fftfilt(buf,ir): return np.stack([np.fft.irfft(np.fft.rfft(b)*np.fft.rfft(np.pad(i,(0,N-len(i)))),N) for b,i in zip(buf,ir)])
def room(sec,dark):
    n=int(sec*2.2*SR); t=np.arange(n)/SR; o=[]
    for s in (1,2):
        w=np.random.default_rng(s).standard_normal(n)*np.exp(-t*6.9/sec); w=lp(w,dark); w[:int(.012*SR)]=0; o.append(w/np.sqrt((w**2).sum()))
    return np.stack(o)
HALL=room(1.9,5200); PLATE=room(.7,8000)
def hipass(b,f):
    F=np.fft.rfftfreq(N,1/SR); return np.fft.irfft(np.fft.rfft(b)*(F/f)**2/np.sqrt(1+(F/f)**4),N)

# --- drums
def kick():
    n=int(.42*SR); t=np.arange(n)/SR; f=47+115*np.exp(-t/.028); s=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t/.13); return np.tanh((s+.35*np.exp(-t/.004)*rng.standard_normal(n)*.4)*1.7)*.9
def snare():
    n=int(.34*SR); t=np.arange(n)/SR; w=rng.standard_normal(n); w=w-lp(w,1500); return (np.sin(2*np.pi*(188+70*np.exp(-t/.012))*t)*np.exp(-t/.07)*.55+w*np.exp(-t/.085)*.42+w*.3*sum(np.exp(-np.abs(t-d)/.0035)*(t>=d) for d in (.0,.011,.021)))
def hat(d):
    n=int(max(.05,d*4)*SR); t=np.arange(n)/SR; w=rng.standard_normal(n); m=sum(np.sign(np.sin(2*np.pi*f*t)) for f in (3271,4189,5333,6247,7901))/5; x=w*.6+m*.6; x=x-lp(x,7200); return x*np.exp(-t/d)
def tom(f):
    n=int(.4*SR); t=np.arange(n)/SR; return np.sin(2*np.pi*f*(t+.02*(1-np.exp(-t/.04))*2))*np.exp(-t/.14)
K,Sn=kick(),snare(); dr=new(); dv=new(); T=lambda bar,b:(bar*4+b)*beat
for bar in range(BARS):
    for b in ([0,1.75,2.5] if bar%2==0 else [0,.75,2.5,3.5]): place(dr,T(bar,b),K,1.)
    for b in (1,3): place(dr,T(bar,b),Sn,.72); place(dv,T(bar,b),Sn,.30)
    for i in range(8):
        sw=.0 if i%2==0 else .035; place(dr,T(bar,i*.5+sw),hat(.022 if i%4!=3 else .11),(.30 if i%2 else .20)*rng.uniform(.85,1.1),.28)
    for i in range(16): place(dr,T(bar,i*.25+(.03 if i%2 else 0)),hat(.012),.085*rng.uniform(.6,1.2),-.45)
    if bar%4==3:
        for j,(b,f) in enumerate(((3.25,190),(3.5,150),(3.75,112))): place(dr,T(bar,b),tom(f),.6,(-.4,.0,.4)[j])
for bar in (0,8):
    n=int(2.4*SR); t=np.arange(n)/SR; w=rng.standard_normal(n); w=w-lp(w,3800); place(dr,T(bar,0),w*np.exp(-t/.55),.15,.2); place(dr,T(bar,0),w[::-1]*np.exp(-(t[::-1])/.45)*(t<1.99*beat*2),0.0)
drums=dr+fftfilt(dv,PLATE)*.55

# --- harmony: Dmaj7 E C#m7 F#m7 | Dmaj7 E Amaj9 E/G#
CH=[(38,[57,61,66,69]),(40,[56,59,64,68]),(37,[56,59,64,68]),(42,[57,61,64,69]),(38,[57,61,66,69]),(40,[59,64,66,71]),(45,[59,61,64,68]),(44,[59,64,68,71])]
bs=new(); pd=new(); pl=new(); ar=new()
def bassn(m,d,acc):
    n=int((d+.12)*SR); f=hz(m); x=saw(f,n)*.6+np.sign(np.sin(2*np.pi*f*np.arange(n)/SR))*.25; x=lp(x,260+1500*acc,1.5,190,.10); return np.tanh((x*.8+np.sin(2*np.pi*f*np.arange(n)/SR)*.55)*1.3)*env(n,.004,.3,.7,.03,d)
BP=[(0,.62,0,1.),(.75,.2,0,.5),(1.5,.35,12,.8),(2,.2,0,.5),(2.5,.45,0,.9),(3.25,.2,7,.6),(3.5,.4,12,.7)]
for bar in range(BARS):
    r,vo=CH[bar%8]; nx=CH[(bar+1)%8][0]
    for b,d,iv,a in BP: place(bs,T(bar,b),bassn((nx-1 if nx>r else nx+1) if (b==3.5 and bar%2) else r+iv,d*beat,a),.62*(.8+.2*a))
    # pad: seven soft saws a voice, breathing with the kick
    n=int((4*beat+.5)*SR); t=np.arange(n)/SR; duck=1-.55*np.exp(-((t%(beat*2))/.16))
    for v in vo:
        for side in (-1,1):
            x=sum(saw(hz(v)*(1+c*.0016*side),n,rng.random()) for c in (-3,-1.2,.4,2.1,3.3))/5; x=lp(x,1250+500*np.sin(bar*.8)); place(pd,T(bar,0),x*env(n,.18,9,1,.16,4*beat)*duck,.115,side*.75)
    # muted funk guitar: plucked strings on the off beats
    for b,g,ln in ((.5,1,.11),(1.25,.55,.07),(1.5,1,.16),(2.75,.8,.09),(3.5,1,.16)):
        for j,v in enumerate(vo):
            f=hz(v+12); P=int(SR/f); m=int((ln+.35)*SR); y=np.empty(m); ring=rng.uniform(-1,1,P); ring=(ring+np.roll(ring,1)+np.roll(ring,2))/3
            for k in range(0,m,P): y[k:k+P]=ring[:max(0,min(P,m-k))]; ring=(.5*ring+.5*np.roll(ring,1))*.992
            place(pl,T(bar,b)+j*.006,y*np.exp(-np.maximum(0,np.arange(m)/SR-ln)/.03)*np.exp(-np.arange(m)/SR/.35),.20*g,(-.5,.5,-.25,.35)[j])
    # glass arpeggio over the second half
    seq=[vo[i%4]+12*(1+(i//4)%2) for i in (0,2,1,3,4,6,5,7,2,4,3,5,6,1,7,3)]
    for i,m in enumerate(seq):
        n=int(.9*SR); t=np.arange(n)/SR; f=hz(m+12); x=np.sin(2*np.pi*f*t+1.6*np.exp(-t/.10)*np.sin(2*np.pi*f*3.01*t))*np.exp(-t/.20)*np.minimum(1,t/.002); place(ar,T(bar,i*.25),x,.045*(1 if bar>=8 else .55)*(1.25 if i%4==0 else 1),np.sin(i*1.9)*.7)
harm=pd+fftfilt(pd,HALL)*.22+pl+fftfilt(pl,PLATE)*.25+ar+fftfilt(ar,HALL)*.9
harm=np.stack([hipass(c,150) for c in harm])

# --- lead: a whistled hook in two eight-bar phrases (bar, beat, length, note)
A5,B5,Cs6,D6,E6,Fs6,Gs5,Fs5,E5,Cs5,A6,Gs6=81,83,85,86,88,90,80,78,76,73,93,92
MEL=[(0,0,.75,Cs6),(0,.75,.75,D6),(0,1.5,1.5,Fs6),(0,3.25,.6,E6),(1,0,1.5,E6),(1,1.75,.5,D6),(1,2.25,.5,Cs6),(1,2.75,1.1,B5),(2,0,.75,Cs6),(2,.75,.75,D6),(2,1.5,1.25,E6),(2,3,.9,Gs5),(3,0,2.4,A5),(3,3,.45,A5),(3,3.5,.45,B5),
     (4,0,.75,Cs6),(4,.75,.75,D6),(4,1.5,1.5,Fs6),(4,3.25,.6,A6),(5,0,1.5,Gs6),(5,1.75,.5,Fs6),(5,2.25,.5,E6),(5,2.75,1.1,B5),(6,0,1,Cs6),(6,1,.5,B5),(6,1.5,2.2,A5),(7,1,.4,E5),(7,1.5,.4,Fs5),(7,2,.4,Gs5),(7,2.5,.9,B5),
     (8,0,.5,Fs6),(8,.75,.5,Fs6),(8,1.5,1.0,A6),(8,2.75,1.1,Fs6),(9,0,1.2,E6),(9,1.5,.5,Gs6),(9,2.25,1.4,E6),(10,0,.5,E6),(10,.75,.5,E6),(10,1.5,1.0,Gs6),(10,2.75,1.1,E6),(11,0,2.6,Cs6),(11,3,.9,E6),
     (12,0,.5,Fs6),(12,.75,.5,Fs6),(12,1.5,1.0,A6),(12,2.75,1.1,Fs6),(13,0,1.2,Gs6),(13,1.5,.5,Fs6),(13,2.25,1.4,E6),(14,0,3.2,Cs6),(15,1,.45,B5),(15,1.5,.45,Cs6),(15,2,1.6,B5)]
ld=new(); prev=None
for bar,b,d,m in MEL:
    n=int((d*beat+.25)*SR); t=np.arange(n)/SR; f0=hz(m-12); glide=(hz(prev-12)/f0-1)*np.exp(-t/.022) if prev else 0; vib=.0055*np.sin(2*np.pi*5.4*t)*np.clip((t-.16)/.25,0,1); ph=2*np.pi*np.cumsum(f0*(1+glide+vib))/SR
    x=np.sin(ph)+.32*np.sin(2*ph)+.16*np.sin(3*ph)+.05*np.sin(5*ph)+.05*lp(rng.standard_normal(n),5000); place(ld,T(bar,b),np.tanh(x*.9)*env(n,.018,.5,.75,.06,d*beat),.26,.0); prev=m
echo=sum(np.roll(ld[::-1] if k%2 else ld,int(beat*.75*k*SR),1)*.34**k for k in (1,2,3)); lead=ld+echo+fftfilt(ld+echo,HALL)*.32

stems=dict(drums=drums*.46,bass=bs*.62,chords=harm*1.35,lead=lead*.80); mix=sum(stems.values()); pk=np.abs(mix).max(); print('mix peak',pk,'rms',np.sqrt((mix**2).mean()))
for k,v in stems.items(): stems[k]=v/pk*.92; print(k,'rms %.3f peak %.3f'%(np.sqrt((stems[k]**2).mean()),np.abs(stems[k]).max()))
# Coded audio gains a few hidden samples at the front. Padding both ends with the loop itself makes any window of loop length seamless.
PAD=SR//2; out=dict(length=N/SR,pad=PAD/SR,bpm=BPM)
for k,v in stems.items():
    if k in('drums','bass'): v=v.mean(0,keepdims=True)
    w=np.concatenate([v[:,-PAD:],v,v[:,:PAD]],1); raw=(np.clip(w,-1,1)*32767).astype('<i2').T.tobytes(); f=tempfile.mktemp('.mp3')
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','s16le','-ar',str(SR),'-ac',str(len(v)),'-i','-','-b:a','96k' if len(v)==1 else '128k',f],input=raw,check=True); b=open(f,'rb').read(); os.unlink(f); out[k]=base64.b64encode(b).decode(); print(k,len(b))
json.dump([out],open(f'{OUT}/music.json','w'))
np.save('/tmp/mix.npy',(mix/pk*.92).astype(np.float32))
