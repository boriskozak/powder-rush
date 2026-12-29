"""Bakes the mountain. Output: 16-bit height PNGs plus normal/mask maps.

World axes: +x across the slope, +z downhill, y up, metres.
Playable field: x -1200..1200, z 0..3200 at 2.5 m. Vista: 16 km square at ~15.6 m.
"""
import sys, numpy as np
from numba import njit, prange
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom, map_coordinates, maximum_filter

OUT = sys.argv[1]
rng = np.random.default_rng(77)
PERM = np.concatenate([rng.permutation(256)] * 2).astype(np.int64)

@njit(fastmath=True)
def grad(h, x, y):
    a = h * 0.02454369260617026
    return np.cos(a) * x + np.sin(a) * y

@njit(fastmath=True)
def noise(x, y):
    xi = int(np.floor(x)); yi = int(np.floor(y))
    xf = x - xi; yf = y - yi
    X = xi & 255; Y = yi & 255
    u = xf*xf*xf*(xf*(xf*6-15)+10); v = yf*yf*yf*(yf*(yf*6-15)+10)
    aa = PERM[PERM[X]+Y]; ab = PERM[PERM[X]+((Y+1)&255)]
    ba = PERM[PERM[(X+1)&255]+Y]; bb = PERM[PERM[(X+1)&255]+((Y+1)&255)]
    a = grad(aa,xf,yf)*(1-u)+grad(ba,xf-1,yf)*u
    b = grad(ab,xf,yf-1)*(1-u)+grad(bb,xf-1,yf-1)*u
    return (a*(1-v)+b*v)*1.5

@njit(parallel=True, fastmath=True)
def fbm(X, Z, f, octv, gain):
    out = np.zeros(X.shape, np.float32)
    for i in prange(X.shape[0]):
        for j in range(X.shape[1]):
            a = 1.0; s = 0.0; x = X[i,j]*f; y = Z[i,j]*f
            for o in range(octv):
                s += a*noise(x+o*17.3, y-o*9.1); a *= gain
                x, y = 1.6*x+1.2*y, -1.2*x+1.6*y
            out[i,j] = s
    return out

@njit(parallel=True, fastmath=True)
def ridged(X, Z, f, octv, gain):
    out = np.zeros(X.shape, np.float32)
    for i in prange(X.shape[0]):
        for j in range(X.shape[1]):
            a = 0.5; s = 0.0; w = 1.0; x = X[i,j]*f; y = Z[i,j]*f
            for o in range(octv):
                n = 1-abs(noise(x+o*31.7, y+o*11.9)); n = n*n*w
                w = min(1.0, max(0.0, n*1.8)); s += a*n; a *= gain
                x, y = 1.6*x+1.2*y, -1.2*x+1.6*y
            out[i,j] = s
    return out

@njit(fastmath=True)
def erode(h, n, seed, cell, rate, cap_k):
    np.random.seed(seed)
    H, W = h.shape
    for _ in range(n):
        x = np.random.random()*(W-3)+1; y = np.random.random()*(H-3)+1
        dx = 0.0; dy = 0.0; v = 1.0; water = 1.0; sed = 0.0
        for _s in range(70):
            xi = int(x); yi = int(y); u = x-xi; w = y-yi
            h00=h[yi,xi]; h10=h[yi,xi+1]; h01=h[yi+1,xi]; h11=h[yi+1,xi+1]
            gx = (h10-h00)*(1-w)+(h11-h01)*w; gy = (h01-h00)*(1-u)+(h11-h10)*u
            hh = h00*(1-u)*(1-w)+h10*u*(1-w)+h01*(1-u)*w+h11*u*w
            dx = dx*0.25-gx*0.75; dy = dy*0.25-gy*0.75
            L = np.sqrt(dx*dx+dy*dy)
            if L < 1e-6: break
            dx /= L; dy /= L
            nx = x+dx; ny = y+dy
            if nx < 1 or ny < 1 or nx >= W-2 or ny >= H-2: break
            a = int(nx); b = int(ny); p = nx-a; q = ny-b
            nh = h[b,a]*(1-p)*(1-q)+h[b,a+1]*p*(1-q)+h[b+1,a]*(1-p)*q+h[b+1,a+1]*p*q
            d = nh-hh
            cap = max(-d/cell, 0.02)*v*water*cap_k
            if sed > cap or d > 0:
                dep = min(d, sed) if d > 0 else (sed-cap)*0.25
                sed -= dep
                h[yi,xi]+=dep*(1-u)*(1-w); h[yi,xi+1]+=dep*u*(1-w)
                h[yi+1,xi]+=dep*(1-u)*w; h[yi+1,xi+1]+=dep*u*w
            else:
                er = min((cap-sed)*rate, -d)
                for jj in range(-2,3):
                    for ii in range(-2,3):
                        r = 1-np.sqrt((ii-u)**2+(jj-w)**2)/2.9
                        if r > 0 and 0<=yi+jj<H and 0<=xi+ii<W:
                            h[yi+jj,xi+ii] -= er*r*0.118
                sed += er
            v = min(np.sqrt(max(0.0, v*v-d/cell*0.6)), 3.0)+0.01
            water *= 0.975; x = nx; y = ny
    return h

def ss(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

# Downhill profile of the face: a steep bowl, a bench, a pitch, a second bench, run-out.
PZ = [-400,  0,  90, 380, 640, 860, 1130, 1420, 1640, 2000, 2300, 2650, 2950, 3200, 3700, 4600]
PY = [ 700, 905, 925, 790, 662, 590, 486, 352, 292, 172, 104, 40, 4, -45, -210, -520]

def base(X, Z):
    from scipy.interpolate import PchipInterpolator
    wx = fbm(X, Z, 1/900, 4, .5)*170; wz = fbm(X+5000, Z, 1/900, 4, .5)*170
    # far ranges
    r = ridged(X+wx*2, Z+wz*2, 1/3600, 9, .5)
    far = r*1500-900 + fbm(X, Z, 1/5200, 3, .5)*420
    d = np.hypot(X, (Z-1500)*0.72)
    far *= 1
    far += ss(3800, 7600, d)*330
    # the home mountain
    prof = PchipInterpolator(PZ, PY, extrapolate=True)(np.clip(Z + wz*.5*ss(200, 900, Z), -400, 4600)).astype(np.float32)
    back = ss(-1700, 60, Z)
    prof = np.where(Z < 60, 925*back-520*(1-back), prof)
    ax = np.abs(X + wx*.7*ss(150, 800, Z))
    summit = np.exp(-(np.hypot(X, Z-40)/300)**2)*42
    walls = ss(430, 900, ax)*(70+95*np.sin(np.clip(Z/3200, 0, 1)*np.pi))
    fall = ss(900, 2300, ax)*(prof+640)
    rough = ridged(X+wx, Z+wz, 1/520, 9, .52)
    play = 1-ss(330, 760, ax)
    # open bowls in the middle, craggy ribs at the sides
    home = prof + summit + walls - fall + (rough-.45)*(38*play + 230*(1-play))*ss(-300, 420, Z+ax*.6+0)
    home += (rough-.4)*150*ss(260, -260, Z)
    roll = fbm(X, Z, 1/210, 4, .45)*17*play*ss(120, 420, Z)*(1-ss(2700, 3050, Z)*.6)
    home += roll
    # two broken cliff bands to drop off
    for (cz, amp, hgt, sd) in ((1210, 60, 15, 3.1), (560, 45, 11, 8.7), (1880, 55, 12, 5.5)):
        edge = cz + fbm(X+sd*991, Z*0+sd*77, 1/260, 3, .5)*amp*1.6
        pres = ss(.02, .30, fbm(X+sd*311, Z*0+sd, 1/230, 2, .5))
        t = ss(-90, 0, Z-edge)*(1-ss(0, 6, Z-edge)) + 0
        home += t*hgt*pres
    m = ss(0, 1, 1-ss(1500, 3300, np.hypot(X, (Z-1500)*0.80)))
    return far*(1-m) + home*m

def grid(x0, x1, nx, z0, z1, nz):
    # texel centres sit at cell corners: sample i is x0 + i*(x1-x0)/nx
    x = x0+np.arange(nx)*(x1-x0)/nx; z = z0+np.arange(nz)*(z1-z0)/nz
    X, Z = np.meshgrid(x, z); return X.astype(np.float64), Z.astype(np.float64)

def snowpack(rock, cell, reach):
    """Snow fills hollows and gentle ground; steep, convex ground sheds it."""
    s = rock.copy()
    for k in range(reach):
        gy, gx = np.gradient(s, cell); sl = np.hypot(gx, gy)
        soft = gaussian_filter(s, 1.6)
        w = 1-ss(.72, 1.15, sl)
        s = s*(1-w)+np.maximum(soft, s*.35+soft*.65)*w
    return s

# ---------- vista ----------
VN = 1024; VS = 16000.0
VX, VZ = grid(-VS/2, VS/2, VN, 1600-VS/2, 1600+VS/2, VN)
v = base(VX, VZ).astype(np.float64)
v = erode(v, 420000, 3, VS/VN, .32, 5.0)
v = v*.75 + gaussian_filter(v, 1.2)*.25
print('vista', v.min(), v.max())

# ---------- playable ----------
NX, NZ, C = 960, 1280, 2.5
F = 2  # work at 1.25 m, ship heights at 2.5 m
X, Z = grid(-1200, 1200, NX*F, 0, 3200, NZ*F)
h = base(X, Z).astype(np.float64)
vi = map_coordinates(v, [(Z-(1600-VS/2))/(VS/VN), (X+VS/2)/(VS/VN)], order=3)
vb = map_coordinates(base(VX, VZ).astype(np.float64), [(Z-(1600-VS/2))/(VS/VN), (X+VS/2)/(VS/VN)], order=3)
low = h + (vi-vb)*.6
ax = np.abs(X); craggy = np.clip(ss(300, 700, ax)+ss(160, 0, Z), 0, 1)
h2 = zoom(low, .5, order=1)
h2 = erode(h2, 520000, 11, C, .30, 3.4)
rock = zoom(h2, 2, order=3)[:NZ*F, :NX*F]
rock += (ridged(X, Z, 1/46, 5, .55)-.4)*(1.0+6.5*craggy)
rock = erode(rock, 700000, 12, C/F, .22, 2.0)
snow = snowpack(rock, C/F, 26)
play = (1-ss(330, 640, ax))*ss(60, 200, Z)
smooth = gaussian_filter(snow, 5)
gy, gx = np.gradient(smooth, C/F); sl = np.hypot(gx, gy)
snow = snow*(1-play*.8*(1-ss(.75, 1.2, sl))) + smooth*play*.8*(1-ss(.75, 1.2, sl))
# start plateau
sd = np.hypot(X, (Z-95)*1.0); y0 = snow[int(95/1.25), int(1200/1.25)]
snow = snow*(ss(14, 60, sd)) + (y0 - (Z-95)*.10)*(1-ss(14, 60, sd))
# marry into the vista at the rim
rim = np.minimum.reduce([1200-ax, Z, 3200-Z]); e = ss(0, 170, rim)
snow = snow*e + vi*(1-e); rock = rock*e + vi*(1-e)

ship = snow[::F, ::F]
full = map_coordinates(ship, [np.arange(NZ*F)[:,None]/F*np.ones((1,NX*F)), np.arange(NX*F)[None]/F*np.ones((NZ*F,1))], order=3, mode='nearest')
gy, gx = np.gradient(snow, C/F); slope = np.hypot(gx, gy)
expo = rock - gaussian_filter(snow, 2)
rk = np.clip(ss(.82, 1.25, slope + np.clip(expo, -.3, .8)*.35 + fbm(X, Z, 1/19, 4, .6)*.22), 0, 1)
# sky visibility from a few blurred horizons
ao = np.ones_like(snow)
for s, k in ((3, .055), (9, .03), (28, .012), (70, .0055)):
    ao -= np.clip(gaussian_filter(snow, s)-snow, 0, None)*k
ao = np.clip(ao, .25, 1)
cur = np.clip((snow-gaussian_filter(snow, 6))*.5+.5, 0, 1)

def png16(a, lo, hi, p):
    q = np.clip((a-lo)/(hi-lo)*65535+.5, 0, 65535).astype(np.uint16); Image.fromarray(q).save(p, optimize=True)
png16(ship, -900, 1200, f'{OUT}/height.png')
vis = v.copy()
png16(vis[::2, ::2]*.5+gaussian_filter(vis, 1)[::2, ::2]*.5, -2200, 2600, f'{OUT}/vista.png')
def nrm(a, cell):
    gy, gx = np.gradient(a, cell); n = 1/np.sqrt(1+gx*gx+gy*gy); return -gx*n, n, -gy*n
def j(ch, p, q=90, sub=1):
    im = Image.fromarray((np.clip(np.dstack(ch), 0, 1)*255+.5).astype(np.uint8)); im = im.resize((im.width//sub, im.height//sub), Image.LANCZOS) if sub > 1 else im
    im.save(p, quality=q, subsampling=0)
nx, ny, nz = nrm(snow, C/F)
j((nx*.5+.5, nz*.5+.5, ao), f'{OUT}/normal.jpg', 88)
# mask: rock, curvature, slope
j((rk, cur, np.clip(slope/2, 0, 1)), f'{OUT}/mask.jpg', 86, F)
gyv, gxv = np.gradient(v, VS/VN); vs = np.hypot(gxv, gyv)
vao = np.clip(1-np.clip(gaussian_filter(v, 3)-v, 0, None)*.008-np.clip(gaussian_filter(v, 12)-v, 0, None)*.0022, .3, 1)
vx, vy, vz = nrm(v, VS/VN)
j((vx*.5+.5, vz*.5+.5, vao), f'{OUT}/vista_normal.jpg', 88)
print('play', ship.min(), ship.max(), 'centre profile', [round(float(ship[int(z/2.5), 480])) for z in range(0, 3200, 200)])
c = np.abs(X) < 350; print('mean slope deg', np.degrees(np.arctan(slope[c].mean())), 'rock share', rk[c].mean())
# preview hillshade
def shade(nx, ny, nz, m=None):
    L = np.array([-.62, .42, .35]); L /= np.linalg.norm(L)
    s = np.clip(nx*L[0]+ny*L[1]+nz*L[2], 0, 1); rgb = np.dstack([s*1.0+.12, s*.95+.16, s*.86+.25])
    if m is not None: rgb = rgb*(1-m[..., None]*.65)
    return (np.clip(rgb, 0, 1)*255).astype(np.uint8)
Image.fromarray(shade(nx, ny, nz, rk)).resize((960, 1280)).save('/tmp/play.png')
Image.fromarray(shade(vx, vy, vz)).save('/tmp/vista.png')
