import numpy as np, sys
from sdf import *
M=Model()
TAN=(0.70,0.51,0.32); CRM=(0.93,0.86,0.72); DK=(0.20,0.13,0.09); HORN=(0.90,0.85,0.72); PINK=(0.82,0.58,0.55); BLK=(0.02,0.02,0.02)
# zebu: barrel torso, big chest, hip bones, shoulder hump, throat dewlap
M.add(lambda P: ell(P,(0.0,0.84,0),(0.64,0.34,0.235)),0.0,TAN)
M.add(lambda P: ell(P,(0.38,0.80,0),(0.30,0.37,0.23)),0.2,TAN)
M.add(lambda P: ell(P,(-0.42,0.86,0),(0.30,0.33,0.235)),0.2,TAN)
M.add(lambda P: ell(P,(0.40,1.16,0),(0.21,0.18,0.15)),0.18,TAN)      # hump
M.add(lambda P: ell(P,(0.0,0.62,0),(0.55,0.14,0.22)),0.14,CRM)
M.add(lambda P: ell(P,(0.62,0.64,0),(0.22,0.22,0.09)),0.15,TAN)      # dewlap
# neck + long face
limb(M,[(0.55,0.94,0),(0.80,1.00,0)],[0.23,0.17],TAN,k=0.2)
M.add(lambda P: ell(P,(0.95,0.98,0),(0.17,0.18,0.13),rotZ(-0.45)),0.12,TAN)
M.add(lambda P: ell(P,(1.12,0.84,0),(0.20,0.11,0.105),rotZ(-0.6)),0.1,TAN)
M.add(lambda P: ell(P,(1.28,0.74,0),(0.075,0.09,0.10),rotZ(-0.6)),0.08,PINK)
M.add(lambda P: ell(P,(1.0,1.12,0),(0.10,0.10,0.07),rotZ(-0.45)),0.1,CRM)     # pale forehead
for s in (1,-1):
    M.add(lambda P,s=s: ell(P,(1.33,0.72,s*0.04),(0.02,0.02,0.02)),0.0,DK)    # nostrils
    eye(M,(1.04,1.04,s*0.13),0.04,(0.20,0.11,0.05),s)
    M.add(lambda P,s=s: ell(P,(0.86,1.07,s*0.24),(0.14,0.045,0.085),rotX(s*0.5)),0.05,TAN)   # big drooping ears
    hp=bez([(0.90,1.16,s*0.10),(0.84,1.28,s*0.28),(0.80,1.46,s*0.30)],10)
    M.add(lambda P,hp=hp: chain(P,hp,np.linspace(0.075,0.04,10)),0.04,HORN)
M.cut(lambda P: ell(P,(1.16,0.78,0),(0.2,0.006,0.1),rotZ(-0.6)),0.01)
# legs: slim, jointed, hooves
for z in (0.13,-0.13):
    limb(M,[(0.40,0.70,z),(0.38,0.44,z),(0.40,0.13,z),(0.41,0.06,z)],[0.10,0.078,0.056,0.054],TAN,k=0.12)
    M.add(lambda P,z=z: ell(P,(0.43,0.04,z),(0.07,0.045,0.065)),0.03,DK)
for z in (0.14,-0.14):
    limb(M,[(-0.42,0.74,z),(-0.30,0.46,z),(-0.50,0.28,z),(-0.46,0.07,z)],[0.14,0.09,0.062,0.054],TAN,k=0.12)
    M.add(lambda P,z=z: ell(P,(-0.44,0.04,z),(0.07,0.045,0.065)),0.03,DK)
# long tail with dark tuft
tl=bez([(-0.66,1.0,0),(-0.80,0.8,0),(-0.78,0.5,0),(-0.76,0.30,0)],12)
M.add(lambda P: chain(P,tl,np.linspace(0.05,0.035,12)),0.08,TAN)
M.add(lambda P: ell(P,(-0.76,0.22,0),(0.065,0.14,0.065)),0.0,DK)
def patches(V,N,C,D):
    x,y,z=V[:,0],V[:,1],V[:,2]
    n=np.sin(x*4.0+np.sin(y*3.1+z*2.0)*1.7)+np.sin(z*5.1-x*2.3+1.3)*0.8
    m=np.clip((n-1.0)/0.4,0,1)*(y>0.65)*(x<0.9)*(1-np.clip((C[:,1]-0.62)/0.15,0,1))
    out=C*(1-m[:,None])+np.array(CRM)*m[:,None]
    out=out*(0.9+0.1*(N[:,1]*0.5+0.5))[:,None]
    n2=0.02*np.sin(x*50+np.sin(y*30)*2)*np.sin(z*40+y*24)
    out=out*(1+n2[:,None])
    cd=M.cutD[0]; mk=np.clip(1-np.abs(cd)/0.012,0,1)
    return out*(1-0.8*mk[:,None])
M.mods.append(patches)
BOX=((-0.95,-0.02,-0.5),(1.5,1.6,0.5)); VS=0.0185; TAU=0.03
NAME="cow"
if __name__=="__main__":
    n,v=M.mesh(BOX[0],BOX[1],VS,tau=TAU,path=sys.argv[1] if len(sys.argv)>1 else "cow4.glb",name=NAME)
    print("tris",n,"verts",v)
