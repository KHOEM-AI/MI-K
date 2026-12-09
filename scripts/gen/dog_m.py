import numpy as np, sys
from sdf import *
M=Model()
GOLD=(0.76,0.54,0.27); LIGHT=(0.91,0.81,0.62); DG=(0.56,0.33,0.12); BLK=(0.02,0.02,0.02); TONG=(0.90,0.40,0.46); IRIS=(0.30,0.16,0.05)
# torso: deep chest, tucked waist, strong hips
M.add(lambda P: ell(P,(0.0,0.80,0),(0.56,0.225,0.150)),0.0,GOLD)
M.add(lambda P: ell(P,(0.30,0.74,0),(0.26,0.27,0.165)),0.2,GOLD)
M.add(lambda P: ell(P,(-0.36,0.80,0),(0.25,0.225,0.150)),0.2,GOLD)
M.add(lambda P: ell(P,(0.10,0.60,0),(0.40,0.10,0.12)),0.12,LIGHT)
M.add(lambda P: ell(P,(0.50,0.66,0),(0.11,0.20,0.12)),0.12,LIGHT)
# neck, head, muzzle
limb(M,[(0.46,0.90,0),(0.72,1.17,0)],[0.15,0.115],GOLD,k=0.18)
M.add(lambda P: ell(P,(0.88,1.23,0),(0.19,0.165,0.145)),0.12,GOLD)
M.add(lambda P: ell(P,(1.06,1.14,0),(0.17,0.08,0.09)),0.08,LIGHT)
M.add(lambda P: ell(P,(1.04,1.065,0),(0.15,0.04,0.075)),0.04,LIGHT)
M.add(lambda P: ell(P,(1.21,1.15,0),(0.048,0.036,0.055)),0.02,BLK)
M.add(lambda P: ell(P,(1.10,1.03,0),(0.075,0.014,0.04)),0.0,TONG)
M.cut(lambda P: ell(P,(1.07,1.095,0),(0.2,0.006,0.1)),0.01)   # mouth line
for s in (1,-1):
    eye(M,(1.0,1.25,s*0.108),0.047,IRIS,s)
    M.add(lambda P,s=s: ell(P,(1.0,1.31,s*0.11),(0.06,0.014,0.035),rotZ(-0.2)),0.0,DG)   # brow
    M.add(lambda P,s=s: ell(P,(0.82,1.10,s*0.175),(0.08,0.2,0.035),rotX(-s*0.32)),0.04,DG)  # floppy ears
# front legs: shoulder -> elbow -> wrist -> paw
for z in (0.115,-0.115):
    limb(M,[(0.30,0.72,z),(0.27,0.50,z),(0.30,0.14,z),(0.33,0.06,z)],[0.085,0.068,0.05,0.048],GOLD,k=0.12)
    M.add(lambda P,z=z: ell(P,(0.37,0.04,z),(0.10,0.042,0.066)),0.05,LIGHT)
    for t in (-0.03,0,0.03): M.add(lambda P,z=z,t=t: ell(P,(0.455,0.036,z+t),(0.02,0.022,0.02)),0.0,(0.25,0.18,0.12))
# hind legs: thigh -> stifle -> hock -> paw (bent like a real dog)
for z in (0.125,-0.125):
    M.add(lambda P,z=z: ell(P,(-0.34,0.60,z*1.15),(0.18,0.26,0.11)),0.15,GOLD)
    limb(M,[(-0.36,0.70,z),(-0.20,0.46,z),(-0.48,0.28,z),(-0.42,0.06,z)],[0.12,0.085,0.058,0.046],GOLD,k=0.12)
    M.add(lambda P,z=z: ell(P,(-0.38,0.04,z),(0.10,0.042,0.066)),0.05,LIGHT)
# tail
tl=bez([(-0.58,0.86,0),(-0.84,0.96,0),(-1.0,0.86,0),(-1.03,0.68,0)],14)
M.add(lambda P: chain(P,tl,np.linspace(0.07,0.03,14)),0.1,GOLD)
M.add(lambda P: chain(P,tl[9:],np.linspace(0.05,0.03,5)),0.0,LIGHT)
def fur(V,N,C,D):
    x,y,z=V[:,0],V[:,1],V[:,2]
    n=0.018*np.sin(x*60+np.sin(y*40)*2)*np.sin(z*50+y*30)
    up=N[:,1]*0.5+0.5
    out=C*(0.86+0.14*up[:,None])*(1+n[:,None])
    # mouth line + nostril darkening
    cd=M.cutD[0]; mk=np.clip(1-np.abs(cd)/0.012,0,1)
    return out*(1-0.8*mk[:,None])
M.mods.append(fur)
BOX=((-1.15,-0.02,-0.34),(1.32,1.45,0.34)); VS=0.0165; TAU=0.03
NAME="dog"
if __name__=="__main__":
    n,v=M.mesh(BOX[0],BOX[1],VS,tau=TAU,path=sys.argv[1] if len(sys.argv)>1 else "dog4.glb",name=NAME)
    print("tris",n,"verts",v)
