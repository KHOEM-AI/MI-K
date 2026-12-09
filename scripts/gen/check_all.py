import numpy as np, sys
sys.path.insert(0,'/home/claude/gen')
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from check_rig import draw
from rig_animals import build, JAW
from quadrig import pose_matrices, skin_vertices
MULT={"tiger":1.2,"dog":1.15,"cow":1.2}
SPECIAL={"tiger":("Roar",1.5),"dog":("Bark",0.2),"cow":("Chew",0.5)}
res={}
for name in ("tiger","dog","cow"):
    V,F,C,K,ji,w8,clips=build(name,MULT[name]); res[name]=(V,F,C,K,ji,w8,clips)
    by={c["name"]:c for c in clips}; sp,spt=SPECIAL[name]
    lim=((V[:,0].min()-0.1,V[:,0].max()+0.1),(-0.02,V[:,1].max()+0.25),(-0.5,0.5))
    cells=[("Jump",0.30),("Jump",0.50),("Jump",0.75),("Jump",1.10),("Eat",2.0),("Sleep",1.5),(sp,spt),("LookAround",1.5)]
    fig=plt.figure(figsize=(16,7),dpi=70)
    for k,(cn,t) in enumerate(cells):
        ax=fig.add_subplot(2,4,k+1,projection='3d'); P=skin_vertices(V,ji,w8,pose_matrices(K,by[cn],t))
        el,az=(55,-90) if cn=="LookAround" else (8,-90); draw(ax,P,F,C,el,az,lim); ax.set_title(f"{name}: {cn} t={t}",fontsize=8)
    plt.tight_layout(); plt.savefig(f"/home/claude/clips_{name}.png",bbox_inches='tight'); plt.close()
    for c in clips:
        lo=9
        for t in np.linspace(0,float(c["times"][-1]),60): lo=min(lo,skin_vertices(V,ji,w8,pose_matrices(K,c,t))[:,1].min())
        P0=skin_vertices(V,ji,w8,pose_matrices(K,c,0.0)); P1=skin_vertices(V,ji,w8,pose_matrices(K,c,float(c["times"][-1])))
        print(f"{name:5s} {c['name']:10s} {c['times'][-1]:.2f}s  lowest y {lo:+.3f}  loop seam {np.abs(P0-P1).max():.0e}")
# four-angle static sheet (bind pose)
fig=plt.figure(figsize=(16,10),dpi=70)
for r,name in enumerate(("tiger","dog","cow")):
    V,F,C,K,ji,w8,clips=res[name]
    ext=lambda i:(V[:,i].min()-0.05,V[:,i].max()+0.05)
    for k,(lab,el,az) in enumerate((("front",8,0),("side",8,-90),("rear",8,180),("3/4",16,-35))):
        ax=fig.add_subplot(3,4,r*4+k+1,projection='3d'); draw(ax,V,F,C,el,az,(ext(0),ext(1),ext(2))); ax.set_title(f"{name} {lab}",fontsize=8)
plt.tight_layout(); plt.savefig("/home/claude/views4.png",bbox_inches='tight'); plt.close()
