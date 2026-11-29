import numpy as np, sys
from sdf import *
M=Model()
OR=(0.93,0.45,0.06); CREAM=(0.96,0.90,0.78); BLK=(0.02,0.02,0.02); NOSE=(0.85,0.45,0.45); DK=(0.12,0.08,0.05)
# torso, chest, haunch blended into one body
M.add(lambda P: ell(P,(0.0,0.80,0),(0.80,0.40,0.34)),0.0,OR)
M.add(lambda P: ell(P,(0.50,0.78,0),(0.42,0.46,0.35)),0.25,OR)
M.add(lambda P: ell(P,(-0.48,0.80,0),(0.44,0.43,0.35)),0.25,OR)
M.add(lambda P: ell(P,(0.0,0.60,0),(0.68,0.22,0.30)),0.2,CREAM)
# neck + head
M.add(lambda P: cap(P,(0.78,0.86,0),(1.08,1.0,0),0.28,0.25),0.2,OR)
M.add(lambda P: ell(P,(1.26,1.04,0),(0.34,0.30,0.32)),0.2,OR)
M.add(lambda P: ell(P,(1.52,0.95,0),(0.20,0.15,0.18)),0.12,CREAM)
M.add(lambda P: ell(P,(1.46,0.86,0),(0.24,0.10,0.2)),0.08,CREAM)   # chin
M.add(lambda P: ell(P,(1.72,0.99,0),(0.05,0.04,0.06)),0.0,NOSE)
for s in (1,-1):
    M.add(lambda P,s=s: ell(P,(1.17,1.27,s*0.19),(0.085,0.09,0.05)),0.05,OR)      # ears
    M.add(lambda P,s=s: ell(P,(1.50,1.07,s*0.15),(0.055,0.04,0.035)),0.0,(0.92,0.80,0.25))  # eyes (amber)
    M.add(lambda P,s=s: ell(P,(1.53,1.075,s*0.16),(0.028,0.03,0.025)),0.0,BLK)
    M.add(lambda P,s=s: ell(P,(1.40,0.90,s*0.24),(0.14,0.11,0.07)),0.1,CREAM)     # cheek ruff
# legs and paws
for x,r0 in ((0.58,0.20),(-0.58,0.22)):
    for z in (0.20,-0.20):
        M.add(lambda P,x=x,z=z,r0=r0: cap(P,(x,0.66,z),(x,0.08,z*1.02),r0,0.12),0.18,OR)
        M.add(lambda P,x=x,z=z: ell(P,(x+0.05,0.06,z),(0.19,0.075,0.15)),0.1,CREAM)
# tail
tl=bez([(-0.95,0.84,0),(-1.35,0.9,0),(-1.65,0.62,0),(-1.6,0.34,0)],16)
M.add(lambda P: chain(P,tl,np.linspace(0.075,0.06,16)),0.1,OR)
M.add(lambda P: ell(P,(-1.59,0.32,0),(0.065,0.1,0.065)),0.0,BLK)
def stripes(V,N,C,D):
    x,y,z=V[:,0],V[:,1],V[:,2]
    wob=0.9*np.sin(y*9+z*4)+0.5*np.sin(x*3+y*5)
    s=np.sin(x*13+wob)
    m=np.clip((s-0.45)/0.25,0,1)
    # stripes fade towards the belly and legs, forks near the back
    upw=np.clip((N[:,1]+0.35)/0.7,0,1)*np.clip((y-0.50)/0.2,0,1)
    # bands on legs
    leg=np.clip((0.62-y)/0.05,0,1)*np.clip((np.sin(y*40+np.abs(z)*8)-0.2)/0.3,0,1)*(1-np.clip((0.12-y)/0.05,0,1))
    mask=np.clip(m*upw+leg*0.9,0,1)
    # only on orange areas
    orange=1-np.clip((C[:,1]-0.55)/0.25,0,1)
    mask*=orange
    # head: forehead lines + cheek bars
    head=(x>1.05)&(x<1.6)
    hm=np.clip((np.sin(z*34+np.sin(x*6)*1.5)-0.35)/0.25,0,1)*np.clip((N[:,1]-0.2)/0.4,0,1)
    mask=np.where(head,np.maximum(mask*0.6,hm*orange),mask)
    out=C*(1-mask[:,None])+np.array(BLK)*mask[:,None]
    # belly/underside cream
    under=np.clip((-N[:,1]-0.1)/0.5,0,1)*(1-mask)*(y<0.75)
    out=out*(1-under[:,None])+np.array(CREAM)*under[:,None]
    return out
M.mods.append(stripes)
n,v=M.mesh((-1.85,-0.03,-0.5),(1.85,1.45,0.5),0.022,tau=0.04,path=sys.argv[1] if len(sys.argv)>1 else "tiger2.glb",name="tiger")
print("tris",n,"verts",v)
