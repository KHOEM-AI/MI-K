import numpy as np, sys
from sdf import *
M=Model()
GRAY=(0.46,0.45,0.45); DARK=(0.33,0.32,0.32); BELLY=(0.57,0.53,0.50); IVORY=(0.96,0.92,0.82); BLACK=(0.03,0.03,0.04); PINK=(0.66,0.48,0.46)
# body: one barrel-shaped torso + shoulder/hip masses, blended
M.add(lambda P: ell(P,(0,1.95,0),(1.55,1.08,0.98)),0.0,GRAY)
M.add(lambda P: ell(P,(-0.15,1.55,0),(1.25,0.75,0.88)),0.35,BELLY)
M.add(lambda P: ell(P,(0.85,2.05,0),(0.8,0.95,0.85)),0.35,GRAY)     # shoulders
# head with twin forehead domes
M.add(lambda P: ell(P,(1.6,2.3,0),(0.78,0.82,0.64)),0.35,GRAY)
M.add(lambda P: ell(P,(1.5,2.82,0.22),(0.40,0.34,0.30)),0.25,GRAY)
M.add(lambda P: ell(P,(1.5,2.82,-0.22),(0.40,0.34,0.30)),0.25,GRAY)
M.add(lambda P: ell(P,(1.95,1.95,0),(0.42,0.5,0.46)),0.3,GRAY)      # cheek/mouth mass
# legs: thick pillars that melt into the body, with flat wide feet
for lx in (1.0,-1.0):
    for lz in (0.58,-0.58):
        M.add(lambda P,lx=lx,lz=lz: cap(P,(lx,1.7,lz),(lx,0.22,lz),0.47,0.33),0.4,GRAY)
        M.add(lambda P,lx=lx,lz=lz: ell(P,(lx+0.04,0.13,lz),(0.40,0.16,0.40)),0.12,DARK)
        for k in (-0.2,0.0,0.2):
            M.add(lambda P,lx=lx,lz=lz,k=k: ell(P,(lx+0.40,0.14,lz+k),(0.07,0.07,0.08)),0.0,(0.82,0.76,0.66))
# trunk
tp=bez([(2.1,2.2,0),(2.55,1.7,0),(2.7,0.85,0),(2.35,0.28,0),(1.95,0.32,0),(1.8,0.78,0)],36)
tr=np.linspace(0.30,0.09,36)
def trunk(P):
    d=None
    for i in range(len(tp)-1):
        r0=tr[i]*(1+0.05*np.sin(i*2.6)); r1=tr[i+1]*(1+0.05*np.sin((i+1)*2.6))
        e=cap(P,tp[i],tp[i+1],r0,r1); d=e if d is None else np.minimum(d,e)
    return d
M.add(trunk,0.25,GRAY)
# ears: broad thin flaps lying back, bent outwards
for s in (1,-1):
    M.add(lambda P,s=s: ell(P,(1.18,2.42,s*0.82),(0.52,0.78,0.085),rotY(s*0.42)),0.18,GRAY)
# tusks
for s in (1,-1):
    tt=bez([(2.0,1.9,s*0.3),(2.4,1.45,s*0.42),(2.8,1.4,s*0.46),(3.0,1.75,s*0.42)],14)
    M.add(lambda P,tt=tt: chain(P,tt,np.linspace(0.11,0.055,14)),0.0,IVORY)
# tail
tl=bez([(-1.5,2.35,0),(-1.75,2.0,0),(-1.8,1.5,0),(-1.72,0.95,0)],10)
M.add(lambda P: chain(P,tl,np.linspace(0.08,0.045,10)),0.12,DARK)
M.add(lambda P: ell(P,(-1.72,0.86,0),(0.07,0.18,0.07)),0.0,BLACK)
# eyes
for s in (1,-1): M.add(lambda P,s=s: ell(P,(2.02,2.5,s*0.56),(0.06,0.06,0.05)),0.0,BLACK)
# colour rules: darker back / lighter underside, ear inner pink, wrinkle noise
def shade(V,N,C,D):
    up=N[:,1]*0.5+0.5
    C=C*(0.88+0.12*up[:,None])
    n=0.04*np.sin(V[:,0]*9+np.sin(V[:,1]*7)*2)*np.sin(V[:,2]*8+V[:,1]*5)
    return C*(1+n[:,None])
M.mods.append(shade)
n,v=M.mesh((-2.0,-0.05,-1.35),(3.25,3.5,1.35),0.05,tau=0.06,path=sys.argv[1] if len(sys.argv)>1 else "el2.glb",name="elephant")
print("tris",n,"verts",v)
