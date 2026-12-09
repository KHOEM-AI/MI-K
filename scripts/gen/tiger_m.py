import numpy as np, sys
from sdf import *
M=Model()
OR=(0.90,0.47,0.11); CR=(0.96,0.91,0.80); BLK=(0.02,0.02,0.02); PINK=(0.86,0.45,0.46); AMB=(0.90,0.66,0.10)
# Real tiger proportions (withers height ~1.0): chest-to-rump 1.3, narrow body, long powerful legs, big head
M.add(lambda P: ell(P,(0.0,0.74,0),(0.70,0.27,0.185)),0.0,OR)               # barrel
M.add(lambda P: ell(P,(0.40,0.72,0),(0.26,0.30,0.20)),0.18,OR)              # deep chest
M.add(lambda P: ell(P,(0.34,0.86,0),(0.27,0.20,0.16)),0.18,OR)              # shoulder blades / withers
M.add(lambda P: ell(P,(-0.46,0.77,0),(0.28,0.27,0.185)),0.18,OR)            # hips
M.add(lambda P: ell(P,(0.0,0.55,0),(0.58,0.12,0.15)),0.12,CR)               # white belly
# neck and head
limb(M,[(0.46,0.84,0),(0.76,0.93,0)],[0.23,0.20],OR,k=0.2)
M.add(lambda P: ell(P,(0.93,0.94,0),(0.21,0.19,0.195)),0.12,OR)             # skull
M.add(lambda P: ell(P,(1.10,0.87,0),(0.13,0.09,0.11)),0.08,CR)              # muzzle
M.add(lambda P: ell(P,(1.08,0.795,0),(0.12,0.035,0.085)),0.04,CR)           # chin
M.add(lambda P: ell(P,(1.225,0.885,0),(0.036,0.029,0.042)),0.02,PINK)       # nose
M.cut(lambda P: ell(P,(1.10,0.82,0),(0.16,0.005,0.085)),0.01)               # mouth line
for s in (1,-1):
    M.add(lambda P,s=s: ell(P,(0.88,0.84,s*0.15),(0.14,0.11,0.065)),0.1,CR)   # cheek ruff
    eye(M,(1.06,0.975,s*0.098),0.031,AMB,s)
    M.add(lambda P,s=s: ell(P,(1.06,1.015,s*0.10),(0.05,0.011,0.027),rotZ(-0.2)),0.0,BLK)  # brow
    M.add(lambda P,s=s: ell(P,(0.84,1.115,s*0.145),(0.075,0.075,0.032)),0.05,BLK)           # ear
    M.add(lambda P,s=s: ell(P,(0.865,1.11,s*0.157),(0.042,0.042,0.02)),0.0,CR)              # ear spot
# legs
for z in (0.14,-0.14):
    limb(M,[(0.40,0.70,z),(0.38,0.48,z),(0.42,0.13,z),(0.45,0.06,z)],[0.135,0.10,0.072,0.07],OR,k=0.13)
    M.add(lambda P,z=z: ell(P,(0.50,0.05,z),(0.115,0.052,0.088)),0.05,CR)
for z in (0.15,-0.15):
    M.add(lambda P,z=z: ell(P,(-0.46,0.58,z*1.15),(0.21,0.27,0.115)),0.15,OR)
    limb(M,[(-0.44,0.66,z),(-0.30,0.44,z),(-0.50,0.26,z),(-0.47,0.06,z)],[0.15,0.095,0.07,0.068],OR,k=0.13)
    M.add(lambda P,z=z: ell(P,(-0.43,0.05,z),(0.115,0.052,0.088)),0.05,CR)
# tail: thick, low, curved up at the tip, dark tip
tl=bez([(-0.68,0.80,0),(-1.0,0.78,0),(-1.2,0.60,0),(-1.18,0.34,0)],16)
M.add(lambda P: chain(P,tl,np.linspace(0.07,0.055,16)),0.1,OR)
M.add(lambda P: chain(P,tl[12:],np.linspace(0.057,0.055,4)),0.0,BLK)
def stripes(V,N,C,D):
    x,y,z=V[:,0],V[:,1],V[:,2]
    wob=0.9*np.sin(y*9+z*4)+0.5*np.sin(x*3+y*5)
    s=np.sin(x*18+wob)+0.4*np.sin(x*41+1.7*wob+z*3); m=np.clip((s-0.62)/0.22,0,1)
    upw=np.clip((N[:,1]+0.3)/0.7,0,1)*np.clip((y-0.45)/0.15,0,1)
    leg=np.clip((0.48-y)/0.04,0,1)*np.clip((np.sin(y*44+np.abs(z)*9)-0.15)/0.3,0,1)*(1-np.clip((0.10-y)/0.04,0,1))
    mask=np.clip(m*upw+leg*0.9,0,1)
    orange=1-np.clip((C[:,1]-0.55)/0.25,0,1); mask*=orange
    head=(x>0.78)&(x<1.25)
    hm=np.clip((np.sin(z*40+np.sin(x*7)*1.5)-0.35)/0.25,0,1)*np.clip((N[:,1]-0.15)/0.4,0,1)
    cheek=np.clip((np.sin(y*36+x*3)-0.3)/0.25,0,1)*np.clip((np.abs(N[:,2])-0.4)/0.3,0,1)*(x>0.8)*(x<1.08)
    mask=np.where(head,np.maximum(mask*0.5,np.maximum(hm,cheek*0.8)*orange),mask)
    out=C*(1-mask[:,None])+np.array(BLK)*mask[:,None]
    under=np.clip((-N[:,1]-0.1)/0.5,0,1)*(1-mask)*(y<0.62)
    out=out*(1-under[:,None])+np.array(CR)*under[:,None]
    cd=M.cutD[0]; mk=np.clip(1-np.abs(cd)/0.012,0,1)
    return out*(1-0.85*mk[:,None])
M.mods.append(stripes)
BOX=((-1.4,-0.02,-0.35),(1.4,1.25,0.35)); VS=0.0175; TAU=0.03
NAME="tiger"
if __name__=="__main__":
    n,v=M.mesh(BOX[0],BOX[1],VS,tau=TAU,path=sys.argv[1] if len(sys.argv)>1 else "tiger6.glb",name=NAME)
    print("tris",n,"verts",v)
