import numpy as np, sys, importlib
sys.path.insert(0,'/home/claude/gen')
from quadrig import *
from sdf import bez
def pts(b,idx): return [tuple(b[i][:2]) for i in idx]
CFG={}
tl=bez([(-0.68,0.80,0),(-1.0,0.78,0),(-1.2,0.60,0),(-1.18,0.34,0)],16)
CFG["tiger"]=dict(P=dict(hips=(-0.40,0.77),spine1=(-0.02,0.78),chest=(0.36,0.82),neck1=(0.54,0.88),neck2=(0.70,0.92),head=(0.82,0.94),head_end=(1.20,0.88),
  tail=pts(tl,[0,4,8,12,15]),zf=0.14,zh=0.15,
  front=[(0.40,0.70),(0.38,0.48),(0.42,0.13),(0.45,0.06),(0.56,0.04)],hind=[(-0.44,0.66),(-0.30,0.44),(-0.50,0.26),(-0.47,0.06),(-0.37,0.04)]),
  sc=dict(body=0.22,neck=0.16,head=0.24,tail=0.075,fleg=[0.11,0.095,0.075,0.08,0.06],hleg=[0.14,0.10,0.08,0.08,0.06]))
tl=bez([(-0.58,0.86,0),(-0.84,0.96,0),(-1.0,0.86,0),(-1.03,0.68,0)],14)
CFG["dog"]=dict(P=dict(hips=(-0.36,0.80),spine1=(0.0,0.82),chest=(0.30,0.80),neck1=(0.50,0.93),neck2=(0.66,1.10),head=(0.80,1.20),head_end=(1.2,1.12),
  tail=pts(tl,[0,4,8,11,13]),zf=0.115,zh=0.125,
  front=[(0.30,0.72),(0.27,0.50),(0.30,0.14),(0.33,0.06),(0.43,0.04)],hind=[(-0.36,0.70),(-0.20,0.46),(-0.48,0.28),(-0.42,0.06),(-0.32,0.04)]),
  sc=dict(body=0.19,neck=0.14,head=0.22,tail=0.06,fleg=[0.09,0.075,0.06,0.065,0.05],hleg=[0.12,0.09,0.07,0.065,0.05]))
tl=bez([(-0.66,1.0,0),(-0.80,0.8,0),(-0.78,0.5,0),(-0.76,0.30,0)],12)
CFG["cow"]=dict(P=dict(hips=(-0.42,0.86),spine1=(0.0,0.86),chest=(0.38,0.84),neck1=(0.58,0.95),neck2=(0.76,1.0),head=(0.90,1.0),head_end=(1.28,0.76),
  tail=pts(tl,[0,3,6,9,11]),zf=0.13,zh=0.14,
  front=[(0.40,0.70),(0.38,0.44),(0.40,0.13),(0.41,0.06),(0.50,0.04)],hind=[(-0.42,0.74),(-0.30,0.46),(-0.50,0.28),(-0.46,0.07),(-0.36,0.04)]),
  sc=dict(body=0.22,neck=0.17,head=0.30,tail=0.055,fleg=[0.10,0.085,0.065,0.07,0.055],hleg=[0.13,0.10,0.075,0.07,0.055]))
JAW={"tiger":dict(P=(0.98,0.83),ym=lambda x:0.82+0*x,xh=0.97,tip=(1.20,0.80)),
     "dog":dict(P=(0.93,1.09),ym=lambda x:1.095+0*x,xh=0.92,tip=(1.18,1.05)),
     "cow":dict(P=(1.02,0.88),ym=lambda x:0.78-0.685*(x-1.16),xh=1.02,tip=(1.30,0.70))}
EAT={"tiger":1.0,"dog":1.25,"cow":1.7}
def build(name,vs_mult=1.0,out=None):
    m=importlib.import_module(name+"_m"); c=CFG[name]
    V,F,C=m.M.mesh(m.BOX[0],m.BOX[1],m.VS*vs_mult,tau=m.TAU,ret=True)
    shift=-float(V[:,1].min()); V=V.copy(); V[:,1]+=shift          # feet exactly on y=0
    jw=JAW[name]; P=dict(c["P"]); P["jaw"]=(jw["P"],)
    K=build_skeleton(P,c["sc"])
    for p in K.pos[1:]: p[1]+=shift
    K.tip[K.idx("jaw")]=np.array([jw["tip"][0],jw["tip"][1]+shift,0.0])
    jw2=dict(jw); jw2["ym"]=(lambda f: (lambda x: f(x)+shift))(jw["ym"])
    ji,w8=skin_weights(V,F,K,jaw=jw2)
    clips=make_clips(K,1.0,name,EAT[name])
    ground=float(V[:,1].min())
    for c in clips:                      # lift the hips whenever a paw would dip below the ground
        ch=c["chans"][("hips","translation")]
        for i,t in enumerate(c["times"]):
            P=skin_vertices(V,ji,w8,pose_matrices(K,c,float(t)))
            gap=ground-float(P[:,1].min()); cn=float(c["contact"][i])
            ch[i,1]+=cn*gap+(1-cn)*max(0.0,gap)
    if out: save_glb(out,V,F,C,K,ji,w8,clips,name)
    return V,F,C,K,ji,w8,clips
if __name__=="__main__":
    n=sys.argv[1]; mult=float(sys.argv[2]) if len(sys.argv)>2 else 1.0
    V,F,C,K,ji,w8,clips=build(n,mult,out=f"{n}_rig.glb")
    print(n,"verts",len(V),"tris",len(F),"joints",len(K.names),"clips",[c['name'] for c in clips])
