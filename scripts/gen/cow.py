import numpy as np, sys
from sdf import *
M=Model()
TAN=(0.78,0.57,0.34); CRM=(0.93,0.86,0.72); DK=(0.20,0.13,0.09); HORN=(0.92,0.88,0.76); PINK=(0.80,0.55,0.52); BLK=(0.02,0.02,0.02)
# body: barrel + hump + chest + hind quarters, one skin
M.add(lambda P: ell(P,(0.0,1.02,0),(0.95,0.50,0.42)),0.0,TAN)
M.add(lambda P: ell(P,(0.55,1.0,0),(0.45,0.52,0.40)),0.3,TAN)
M.add(lambda P: ell(P,(-0.55,1.02,0),(0.45,0.48,0.40)),0.3,TAN)
M.add(lambda P: ell(P,(0.42,1.46,0),(0.26,0.20,0.20)),0.25,TAN)        # zebu hump
M.add(lambda P: ell(P,(0.0,0.78,0),(0.8,0.22,0.34)),0.2,CRM)            # belly
M.add(lambda P: ell(P,(0.98,0.78,0),(0.26,0.26,0.22)),0.2,TAN)          # dewlap
# neck + head (head hangs a little forward-down)
M.add(lambda P: cap(P,(0.85,1.15,0),(1.2,1.20,0),0.32,0.25),0.2,TAN)
M.add(lambda P: ell(P,(1.38,1.14,0),(0.30,0.24,0.22),rotZ(-0.35)),0.15,TAN)
M.add(lambda P: ell(P,(1.60,0.98,0),(0.20,0.16,0.18),rotZ(-0.35)),0.12,PINK)
for s in (1,-1):
    M.add(lambda P,s=s: ell(P,(1.52,1.20,s*0.17),(0.045,0.045,0.035)),0.0,BLK)                   # eyes
    M.add(lambda P,s=s: ell(P,(1.26,1.26,s*0.33),(0.11,0.045,0.17),rotX(s*0.5)),0.06,TAN)       # ears
    M.add(lambda P,s=s: ell(P,(1.72,0.98,s*0.06),(0.03,0.03,0.03)),0.0,DK)                        # nostrils
    hp=bez([(1.26,1.36,s*0.14),(1.20,1.5,s*0.34),(1.18,1.68,s*0.34)],10)
    M.add(lambda P,hp=hp: chain(P,hp,np.linspace(0.075,0.04,10)),0.04,HORN)                      # horns
# legs and hooves
for x,r0 in ((0.62,0.14),(-0.62,0.17)):
    for z in (0.22,-0.22):
        M.add(lambda P,x=x,z=z,r0=r0: cap(P,(x,0.85,z),(x,0.10,z),r0,0.085),0.2,TAN)
        M.add(lambda P,x=x,z=z: ell(P,(x+0.02,0.05,z),(0.11,0.06,0.1)),0.06,DK)
# tail with tuft
tl=bez([(-1.0,1.2,0),(-1.18,0.95,0),(-1.12,0.6,0),(-1.1,0.35,0)],12)
M.add(lambda P: chain(P,tl,np.linspace(0.06,0.04,12)),0.08,TAN)
M.add(lambda P: ell(P,(-1.1,0.28,0),(0.07,0.15,0.07)),0.0,DK)
def patches(V,N,C,D):
    x,y,z=V[:,0],V[:,1],V[:,2]
    n=np.sin(x*4.2+np.sin(y*3.1+z*2.0)*1.7)+np.sin(z*5.1-x*2.3+1.3)*0.8
    m=np.clip((n-0.9)/0.4,0,1)*(y>0.7)*(x<1.05)
    cream=np.array(CRM)
    tan=1-np.clip((C[:,1]-0.62)/0.15,0,1)    # only on tan areas
    m=m*tan
    return C*(1-m[:,None])+cream*m[:,None]
M.mods.append(patches)
def shade(V,N,C,D): return C*(0.9+0.1*(N[:,1]*0.5+0.5))[:,None]
M.mods.append(shade)
n,v=M.mesh((-1.35,-0.03,-0.6),(1.95,1.8,0.6),0.024,tau=0.045,path=sys.argv[1] if len(sys.argv)>1 else "cow2.glb",name="cow")
print("tris",n,"verts",v)
