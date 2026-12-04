import numpy as np, sys
from sdf import *
M=Model()
OR=(0.90,0.47,0.11); CR=(0.96,0.91,0.80); BLK=(0.02,0.02,0.02); PINK=(0.86,0.45,0.46); AMB=(0.90,0.66,0.10)
# torso (long, deep chest), shoulder and hip masses, white belly
M.add(lambda P: ell(P,(0.0,0.78,0),(0.86,0.28,0.27)),0.0,OR)
M.add(lambda P: ell(P,(0.52,0.82,0),(0.36,0.33,0.29)),0.2,OR)
M.add(lambda P: ell(P,(-0.56,0.80,0),(0.38,0.31,0.28)),0.2,OR)
M.add(lambda P: ell(P,(0.0,0.60,0),(0.78,0.14,0.22)),0.14,CR)
# neck + head: broad skull, strong muzzle, cheek ruff
limb(M,[(0.80,0.88,0),(1.10,0.98,0)],[0.27,0.25],OR,k=0.2)
M.add(lambda P: ell(P,(1.28,1.01,0),(0.32,0.28,0.30)),0.14,OR)
M.add(lambda P: ell(P,(1.54,0.93,0),(0.18,0.13,0.16)),0.1,CR)
M.add(lambda P: ell(P,(1.48,0.83,0),(0.17,0.05,0.12)),0.05,CR)
M.add(lambda P: ell(P,(1.71,0.96,0),(0.047,0.038,0.054)),0.02,PINK)
M.cut(lambda P: ell(P,(1.52,0.875,0),(0.2,0.006,0.11)),0.01)
for s in (1,-1):
    M.add(lambda P,s=s: ell(P,(1.22,0.88,s*0.22),(0.19,0.14,0.10)),0.12,CR)                 # cheek ruff
    eye(M,(1.46,1.06,s*0.14),0.036,AMB,s)
    M.add(lambda P,s=s: ell(P,(1.43,1.09,s*0.14),(0.06,0.012,0.035),rotZ(-0.2)),0.0,BLK)      # brow
    M.add(lambda P,s=s: ell(P,(1.12,1.24,s*0.19),(0.10,0.10,0.045)),0.06,BLK)                 # ear (black back)
    M.add(lambda P,s=s: ell(P,(1.15,1.235,s*0.205),(0.058,0.058,0.03)),0.0,CR)                # white ear spot
# front legs (shoulder, elbow, wrist, paw)
for z in (0.17,-0.17):
    limb(M,[(0.55,0.74,z),(0.50,0.50,z),(0.56,0.15,z),(0.60,0.07,z)],[0.17,0.125,0.09,0.085],OR,k=0.14)
    M.add(lambda P,z=z: ell(P,(0.65,0.06,z),(0.15,0.065,0.11)),0.05,CR)
# hind legs with bent hock and big thigh
for z in (0.18,-0.18):
    M.add(lambda P,z=z: ell(P,(-0.58,0.64,z*1.2),(0.28,0.34,0.15)),0.16,OR)
    limb(M,[(-0.56,0.72,z),(-0.40,0.48,z),(-0.64,0.30,z),(-0.60,0.07,z)],[0.19,0.12,0.09,0.085],OR,k=0.14)
    M.add(lambda P,z=z: ell(P,(-0.55,0.06,z),(0.15,0.065,0.11)),0.05,CR)
# long thick tail with dark tip
tl=bez([(-0.95,0.84,0),(-1.32,0.88,0),(-1.55,0.72,0),(-1.48,0.44,0)],16)
M.add(lambda P: chain(P,tl,np.linspace(0.095,0.07,16)),0.1,OR)
M.add(lambda P: chain(P,tl[12:],np.linspace(0.073,0.07,4)),0.0,BLK)
def stripes(V,N,C,D):
    x,y,z=V[:,0],V[:,1],V[:,2]
    wob=0.9*np.sin(y*8+z*4)+0.5*np.sin(x*3+y*5)
    s=np.sin(x*16+wob)+0.4*np.sin(x*37+1.7*wob+z*3); m=np.clip((s-0.62)/0.22,0,1)
    upw=np.clip((N[:,1]+0.3)/0.7,0,1)*np.clip((y-0.52)/0.18,0,1)
    leg=np.clip((0.55-y)/0.04,0,1)*np.clip((np.sin(y*38+np.abs(z)*9)-0.15)/0.3,0,1)*(1-np.clip((0.11-y)/0.04,0,1))
    mask=np.clip(m*upw+leg*0.9,0,1)
    orange=1-np.clip((C[:,1]-0.55)/0.25,0,1); mask*=orange
    head=(x>1.1)&(x<1.7)
    hm=np.clip((np.sin(z*34+np.sin(x*6)*1.5)-0.35)/0.25,0,1)*np.clip((N[:,1]-0.15)/0.4,0,1)
    cheek=np.clip((np.sin(y*30+x*3)-0.3)/0.25,0,1)*np.clip((np.abs(N[:,2])-0.4)/0.3,0,1)*(x>1.12)*(x<1.5)
    mask=np.where(head,np.maximum(mask*0.5,np.maximum(hm,cheek*0.8)*orange),mask)
    out=C*(1-mask[:,None])+np.array(BLK)*mask[:,None]
    under=np.clip((-N[:,1]-0.1)/0.5,0,1)*(1-mask)*(y<0.72)
    out=out*(1-under[:,None])+np.array(CR)*under[:,None]
    cd=M.cutD[0]; mk=np.clip(1-np.abs(cd)/0.012,0,1)
    return out*(1-0.85*mk[:,None])
M.mods.append(stripes)
n,v=M.mesh((-1.95,-0.02,-0.45),(1.95,1.5,0.45),0.021,tau=0.03,path=sys.argv[1] if len(sys.argv)>1 else "tiger4.glb",name="tiger")
print("tris",n,"verts",v)
