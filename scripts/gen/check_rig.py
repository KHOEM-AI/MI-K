import numpy as np, sys
sys.path.insert(0,'/home/claude/gen')
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
from rig_animals import build
from quadrig import pose_matrices, skin_vertices
def draw(ax,V,F,C,el,az,lim):
    t=V[F]; nrm=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); nrm/=np.linalg.norm(nrm,axis=1,keepdims=True)+1e-9
    sh=np.clip(nrm@np.array([.4,.8,.5])/np.linalg.norm([.4,.8,.5]),0,1)[:,None]*0.5+0.5
    fc=np.clip((C[F].mean(1)**(1/2.2)*0+np.clip(C[F].mean(1),0,1))*sh,0,1)
    pc=Poly3DCollection(t[:,:,[0,2,1]],facecolors=fc,edgecolors='none'); ax.add_collection3d(pc)
    (x0,x1),(y0,y1),(z0,z1)=lim
    ax.set_xlim(x0,x1); ax.set_ylim(z0,z1); ax.set_zlim(y0,y1); ax.set_box_aspect((x1-x0,z1-z0,y1-y0),zoom=1.3); ax.view_init(el,az); ax.set_axis_off()
def run(name,mult):
    V,F,C,K,ji,w8,clips=build(name,mult)
    byname={c["name"]:c for c in clips}
    lim=((V[:,0].min()-0.1,V[:,0].max()+0.1),(-0.02,V[:,1].max()+0.1),(-0.5,0.5))
    fig=plt.figure(figsize=(16,9),dpi=70)
    rows=[("Walk",[0.0,0.24,0.48,0.72],8,-90),("Run",[0.0,0.14,0.28,0.42],8,-90),("TurnHead",[1.25,3.75],55,-90)]
    for r,(cname,ts,el,az) in enumerate(rows):
        for i,t in enumerate(ts):
            ax=fig.add_subplot(3,4,r*4+i+1,projection='3d')
            P=skin_vertices(V,ji,w8,pose_matrices(K,byname[cname],t)); draw(ax,P,F,C,el,az,lim); ax.set_title(f"{cname} t={t}",fontsize=8)
    plt.tight_layout(); plt.savefig(f"/home/claude/rigcheck_{name}.png",bbox_inches='tight'); plt.close()
    # ground contact over every clip (feet must not sink)
    for c in clips:
        lo=9; 
        for t in np.linspace(0,c["times"][-1],25):
            P=skin_vertices(V,ji,w8,pose_matrices(K,c,t)); lo=min(lo,P[:,1].min())
        print(name,c["name"],"lowest y over the loop = %.3f (ground %.3f)"%(lo,V[:,1].min()))
if __name__=="__main__": run(sys.argv[1],float(sys.argv[2]) if len(sys.argv)>2 else 1.0)
