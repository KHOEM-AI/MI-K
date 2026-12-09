import numpy as np, json, struct
from scipy import sparse
# ---------------------------------------------------------------- quaternions
def qz(a): return np.array([0,0,np.sin(a/2),np.cos(a/2)])
def qy(a): return np.array([0,np.sin(a/2),0,np.cos(a/2)])
def qx(a): return np.array([np.sin(a/2),0,0,np.cos(a/2)])
def qmul(a,b):
    x1,y1,z1,w1=a; x2,y2,z2,w2=b
    return np.array([w1*x2+x1*w2+y1*z2-z1*y2, w1*y2-x1*z2+y1*w2+z1*x2, w1*z2+x1*y2-y1*x2+z1*w2, w1*w2-x1*x2-y1*y2-z1*z2])
QI=np.array([0,0,0,1.0])
def qmat(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
# ---------------------------------------------------------------- skeleton
class Skel:
    def __init__(s): s.names=[]; s.parent=[]; s.pos=[]; s.tip=[]; s.sigma=[]; s.side=[]
    def add(s,name,parent,pos,sigma,side=0):
        s.names.append(name); s.parent.append(None if parent is None else s.names.index(parent)); s.pos.append(np.array(pos,float)); s.sigma.append(sigma); s.side.append(side); return len(s.names)-1
    def idx(s,n): return s.names.index(n)
def build_skeleton(P,sc):
    """P: dict of joint positions (x,y); sc: dict of sigma scales. Left = +z."""
    K=Skel(); K.add("root",None,(0,0,0),0.01)
    def p3(p,z=0): return (p[0],p[1],z)
    K.add("hips","root",p3(P["hips"]),sc["body"]); K.add("spine1","hips",p3(P["spine1"]),sc["body"]); K.add("chest","spine1",p3(P["chest"]),sc["body"])
    K.add("neck1","chest",p3(P["neck1"]),sc["neck"]); K.add("neck2","neck1",p3(P["neck2"]),sc["neck"])
    K.add("head","neck2",p3(P["head"]),sc["head"]); K.add("head_end","head",p3(P["head_end"]),sc["head"]*0.6)
    if "jaw" in P: K.add("jaw","head",p3(P["jaw"][0]),0.0)
    prev="hips"
    for i,p in enumerate(P["tail"]):
        K.add(f"tail{i+1}",prev,p3(p),sc["tail"]); prev=f"tail{i+1}"
    for side,z0,tag in ((1,1,"L"),(-1,-1,"R")):
        zf=P["zf"]*z0; zh=P["zh"]*z0
        par="chest"
        for nm,p,sg in zip(("shoulder","elbow","wrist","paw","toe"),P["front"],sc["fleg"]):
            K.add(f"f{tag}_{nm}",par,p3(p,zf),sg,side); par=f"f{tag}_{nm}"
        par="hips"
        for nm,p,sg in zip(("hip","knee","hock","paw","toe"),P["hind"],sc["hleg"]):
            K.add(f"h{tag}_{nm}",par,p3(p,zh),sg,side); par=f"h{tag}_{nm}"
    # bone tips: first child for chains, extrapolated for leaves
    ch={}
    for i,pr in enumerate(K.parent):
        if pr is not None: ch.setdefault(pr,[]).append(i)
    for i in range(len(K.names)):
        c=ch.get(i,[])
        main=None
        for j in c:
            n=K.names[j]
            if not (n.startswith("fL_") or n.startswith("fR_") or n.startswith("hL_") or n.startswith("hR_") or n.startswith("tail") and not K.names[i].startswith("tail") and K.names[i]!="hips"):
                main=j; break
        if K.names[i]=="hips": main=K.idx("spine1")
        if K.names[i]=="chest": main=K.idx("neck1")
        if main is None and c: main=c[0]
        if K.names[i]=="head": main=K.idx("head_end")
        if main is not None: K.tip.append(K.pos[main].copy())
        else:
            d=K.pos[i]-K.pos[K.parent[i]]; d=d/(np.linalg.norm(d)+1e-9); K.tip.append(K.pos[i]+d*0.06)
    return K
# ---------------------------------------------------------------- skin weights
def seg_dist(V,a,b):
    ba=b-a; l2=float(ba@ba)+1e-12; h=np.clip(((V-a)@ba)/l2,0,1); return np.linalg.norm(V-(a+h[:,None]*ba),axis=1)
def skin_weights(V,faces,K,smooth=4,lam=0.5,jaw=None):
    N=len(V); J=len(K.names); W=np.zeros((N,J),np.float32)
    for j in range(1,J):
        if K.sigma[j]<=0: continue
        d=seg_dist(V,K.pos[j],K.tip[j]); w=np.exp(-(d/K.sigma[j])**2)
        if K.side[j]!=0: w*=np.clip((K.side[j]*V[:,2]+0.02)/0.06,0,1)
        W[:,j]=w
    # make sure every vertex is covered
    dead=W.sum(1)<1e-4
    if dead.any():
        D=np.stack([seg_dist(V[dead],K.pos[j],K.tip[j]) for j in range(1,J)],1); W[np.where(dead)[0],1+D.argmin(1)]=1
    W/=W.sum(1,keepdims=True)
    # Laplacian smoothing of weights over the mesh for soft joints
    e=np.concatenate([faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]]); A=sparse.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(N,N)).tocsr(); A=A+A.T; A.data[:]=1
    Dg=np.asarray(A.sum(1)).ravel(); A=sparse.diags(1/Dg)@A
    for _ in range(smooth): W=(1-lam)*W+lam*(A@W)
    if jaw is not None:                      # lower jaw: everything below the mouth line, in front of the hinge
        x,y=V[:,0],V[:,1]; ji_=K.idx("jaw")
        below=1/(1+np.exp(-(jaw["ym"](x)-y)/0.007)); inx=np.clip((x-jaw["xh"])/0.06,0,1); inx=inx*inx*(3-2*inx)
        wj=(below*inx*(y>jaw["ym"](x)-0.22)).astype(np.float32)
        W=W*(1-wj)[:,None]; W[:,ji_]=wj
    # top 4
    idx=np.argsort(-W,1)[:,:4]; w4=np.take_along_axis(W,idx,1); w4/=w4.sum(1,keepdims=True)
    w8=np.round(w4*255).astype(int); w8[np.arange(N),0]+=255-w8.sum(1)
    return idx.astype(np.uint8),w8.astype(np.uint8)
# ---------------------------------------------------------------- animation
def _legpose(ph,t,T,A,B,hind):
    phi=2*np.pi*(t/T+ph); sw=A*np.sin(phi); lift=max(0.0,np.cos(phi))
    if not hind: return sw,-B*lift,0.55*B*lift,0.15*B*lift
    return sw,-B*lift,1.0*B*lift,-0.1*B*lift
def clip(K,name,T,fn,n):
    """fn(t)-> dict joint->quat, plus optional ('hips_dy')."""
    times=np.linspace(0,T,n+1); chans={}; contact=[]
    base_h=K.pos[K.idx("hips")]-K.pos[0]
    for t in times:
        pose=fn(t); contact.append(pose.pop("contact",0.0))
        for j,q in pose.items():
            if j=="hips_dy": chans.setdefault(("hips","translation"),[]).append(base_h+np.array([0,q,0])); continue
            chans.setdefault((j,"rotation"),[]).append(q)
    return dict(name=name,times=times.astype(np.float32),contact=np.array(contact,float),chans={k:np.array(v,np.float32) for k,v in chans.items()})
def make_clips(K,scale=1.0,species="tiger",eat_sc=1.0):
    d=np.pi/180; out=[]
    legs={"fL":(0,False),"fR":(0,False),"hL":(0,True),"hR":(0,True)}
    # ---- Walk (lateral sequence, in place)
    def walk(t,T=0.95,A=22*d,B=40*d):
        ph={"hL":0.0,"fL":0.25,"hR":0.5,"fR":0.75}; pose={}
        for tag,(_,hind) in legs.items():
            sw,b1,b2,b3=_legpose(ph[tag],t,T,A if not hind else A*0.9,B,hind)
            if hind: pose[f"{tag}_hip"]=qz(sw); pose[f"{tag}_knee"]=qz(b1); pose[f"{tag}_hock"]=qz(b2); pose[f"{tag}_paw"]=qz(b3)
            else: pose[f"{tag}_shoulder"]=qz(sw); pose[f"{tag}_elbow"]=qz(b1); pose[f"{tag}_wrist"]=qz(b2); pose[f"{tag}_paw"]=qz(b3)
        w=2*np.pi*t/T
        pose["hips_dy"]=0.018*scale*np.cos(2*w)
        pose["spine1"]=qy(3*d*np.sin(w)); pose["neck1"]=qmul(qz(2*d*np.sin(2*w)),qy(-2*d*np.sin(w)))
        for i in range(1,5): pose[f"tail{i}"]=qy(7*d*np.sin(w-0.6*i))
        return pose
    out.append(clip(K,"Walk",0.95,walk,24))
    # ---- Run (gallop-like pairs, bigger swing, spine flex)
    def run(t,T=0.55,A=38*d,B=62*d):
        ph={"fL":0.0,"fR":0.08,"hL":0.5,"hR":0.58}; pose={}
        for tag,(_,hind) in legs.items():
            sw,b1,b2,b3=_legpose(ph[tag],t,T,A,B,hind)
            if hind: pose[f"{tag}_hip"]=qz(sw); pose[f"{tag}_knee"]=qz(b1); pose[f"{tag}_hock"]=qz(b2); pose[f"{tag}_paw"]=qz(b3)
            else: pose[f"{tag}_shoulder"]=qz(sw); pose[f"{tag}_elbow"]=qz(b1); pose[f"{tag}_wrist"]=qz(b2); pose[f"{tag}_paw"]=qz(b3)
        w=2*np.pi*t/T
        pose["hips_dy"]=0.05*scale*np.cos(w+0.4)
        pose["spine1"]=qz(7*d*np.sin(w+0.3)); pose["chest"]=qz(-4*d*np.sin(w+0.3)); pose["neck1"]=qz(5*d*np.sin(w+1.2))
        for i in range(1,5): pose[f"tail{i}"]=qz(8*d*np.sin(w-0.5*i))
        return pose
    out.append(clip(K,"Run",0.55,run,22))
    # ---- Idle / stop: breathing, tiny head and tail motion
    def idle(t,T=4.0):
        w=2*np.pi*t/T; pose={"spine1":qz(0.7*d*np.sin(2*w)),"chest":qz(0.9*d*np.sin(2*w)),"neck1":qy(4*d*np.sin(w)),"head":qy(3*d*np.sin(w+0.5))}
        pose["hips_dy"]=0.003*scale*np.sin(2*w)
        for i in range(1,5): pose[f"tail{i}"]=qy(9*d*np.sin(2*w-0.7*i))
        return pose
    out.append(clip(K,"Idle",4.0,idle,24))
    # ---- Turn head: look right, centre, left, centre
    def turn(t,T=5.0):
        w=2*np.pi*t/T; s=np.sin(w)
        return {"neck1":qmul(qy(28*d*s),qz(-4*d*abs(s))),"neck2":qy(18*d*s),"head":qmul(qy(14*d*s),qx(6*d*s)),"spine1":qy(2*d*s),"hips_dy":0.0}
    out.append(clip(K,"TurnHead",5.0,turn,40))
    return out+extra_clips(K,scale,species,eat_sc)
# ---------------------------------------------------------------- pose evaluation (for tests)
def pose_matrices(K,clipd,t):
    J=len(K.names); loc=[None]*J
    for j in range(J):
        tr=(K.pos[j]-(K.pos[K.parent[j]] if K.parent[j] is not None else 0)).copy(); q=QI
        for (jn,path),arr in clipd["chans"].items():
            if K.names[j]!=jn: continue
            tt=clipd["times"]; k=np.clip(np.searchsorted(tt,t,side="right")-1,0,len(tt)-2); f=(t-tt[k])/(tt[k+1]-tt[k])
            if path=="rotation":
                a,b=arr[k],arr[k+1]
                if a@b<0: b=-b
                q=a*(1-f)+b*f; q=q/np.linalg.norm(q)
            else: tr=arr[k]*(1-f)+arr[k+1]*f
        M=np.eye(4); M[:3,:3]=qmat(q); M[:3,3]=tr; loc[j]=M
    world=[None]*J
    for j in range(J):
        world[j]=loc[j] if K.parent[j] is None else world[K.parent[j]]@loc[j]
    inv=[np.eye(4) for _ in range(J)]
    for j in range(J): inv[j][:3,3]=-K.pos[j]
    return [world[j]@inv[j] for j in range(J)]
def skin_vertices(V,jidx,w8,mats):
    out=np.zeros_like(V,dtype=np.float64); Vh=np.c_[V,np.ones(len(V))]
    for k in range(4):
        M=np.stack([mats[j] for j in range(len(mats))])           # J,4,4
        Mk=M[jidx[:,k]]; p=np.einsum('nij,nj->ni',Mk,Vh)[:,:3]
        out+=p*(w8[:,k]/255.0)[:,None]
    return out
# ---------------------------------------------------------------- GLB writer (skinned + animated)
def save_glb(path,V,F,C,K,jidx,w8,clips,name,rough=0.8):
    V=np.asarray(V,np.float32); F=np.asarray(F,np.uint32)
    fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); nr=np.zeros_like(V)
    for k in range(3): np.add.at(nr,F[:,k],fn)
    nr=(nr/(np.linalg.norm(nr,axis=1,keepdims=True)+1e-12)).astype(np.float32)
    C=np.clip(C,0,1)**2.2
    c8=np.zeros((len(V),4),np.uint8); c8[:,:3]=np.round(C*255); c8[:,3]=255
    J=len(K.names); bin_=bytearray(); bvs=[]; accs=[]
    def buf(arr,target=None):
        while len(bin_)%4: bin_.append(0)
        off=len(bin_); bin_.extend(arr.tobytes()); d={"buffer":0,"byteOffset":off,"byteLength":arr.nbytes}
        if target: d["target"]=target
        bvs.append(d); return len(bvs)-1
    def acc(arr,bv,ct,typ,mm=False,norm=False):
        a={"bufferView":bv,"componentType":ct,"count":len(arr),"type":typ}
        if mm: a["min"]=arr.min(0).astype(float).tolist(); a["max"]=arr.max(0).astype(float).tolist()
        if norm: a["normalized"]=True
        accs.append(a); return len(accs)-1
    small=len(V)<65535; iv=F.reshape(-1).astype(np.uint16 if small else np.uint32)
    attrs={"POSITION":acc(V,buf(V,34962),5126,"VEC3",True),"NORMAL":acc(nr,buf(nr,34962),5126,"VEC3"),
           "COLOR_0":acc(c8,buf(c8,34962),5121,"VEC4",norm=True),
           "JOINTS_0":acc(jidx,buf(jidx,34962),5121,"VEC4"),"WEIGHTS_0":acc(w8,buf(w8,34962),5121,"VEC4",norm=True)}
    ia=acc(iv.reshape(-1,1),buf(iv,34963),5123 if small else 5125,"SCALAR")
    ibm=np.zeros((J,16),np.float32)
    for j in range(J):
        m=np.eye(4); m[:3,3]=-K.pos[j]; ibm[j]=m.T.reshape(-1)
    ibma=acc(ibm.reshape(-1,16),buf(ibm),5126,"MAT4")
    # nodes: 0 armature, 1 mesh, 2.. joints
    nodes=[{"name":"Armature","children":[2]},{"name":name,"mesh":0,"skin":0}]
    for j in range(J):
        tr=K.pos[j]-(K.pos[K.parent[j]] if K.parent[j] is not None else 0)
        n={"name":K.names[j],"translation":[float(x) for x in tr]}
        kids=[2+i for i in range(J) if K.parent[i]==j]
        if kids: n["children"]=kids
        nodes.append(n)
    anims=[]
    for c in clips:
        samplers=[];channels=[]
        tia=acc(c["times"].reshape(-1,1),buf(c["times"]),5126,"SCALAR"); accs[tia]["min"]=[float(c["times"][0])]; accs[tia]["max"]=[float(c["times"][-1])]
        for (jn,pth),arr in c["chans"].items():
            oa=acc(arr,buf(arr),5126,"VEC4" if pth=="rotation" else "VEC3")
            samplers.append({"input":tia,"output":oa,"interpolation":"LINEAR"})
            channels.append({"sampler":len(samplers)-1,"target":{"node":2+K.idx(jn),"path":pth}})
        anims.append({"name":c["name"],"samplers":samplers,"channels":channels})
    js={"asset":{"version":"2.0","generator":"MI-K quadruped rig"},"scene":0,"scenes":[{"nodes":[0,1]}],"nodes":nodes,
        "meshes":[{"name":name,"primitives":[{"attributes":attrs,"indices":ia,"material":0}]}],
        "materials":[{"name":name+"_fur","pbrMetallicRoughness":{"baseColorFactor":[1,1,1,1],"metallicFactor":0.0,"roughnessFactor":rough}}],
        "skins":[{"name":name+"_rig","inverseBindMatrices":ibma,"joints":[2+j for j in range(J)],"skeleton":2}],
        "animations":anims,"accessors":accs,"bufferViews":bvs,"buffers":[{"byteLength":len(bin_)}]}
    j=json.dumps(js,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
    while len(bin_)%4: bin_.append(0)
    tot=12+8+len(j)+8+len(bin_)
    open(path,'wb').write(struct.pack('<4sII',b'glTF',2,tot)+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(bin_),b'BIN\0')+bytes(bin_))

# ---------------------------------------------------------------- more clips
def _sm(x): x=min(1.0,max(0.0,x)); return x*x*(3-2*x)
def _ramp(t,a,b): return _sm((t-a)/(b-a))
def _pulse(t,a,b,c,d): return _ramp(t,a,b)*(1-_ramp(t,c,d))
def extra_clips(K,scale,species,eat_sc):
    d=np.pi/180; out=[]
    has_jaw="jaw" in K.names
    def crouch_pose(a,u):
        """a: crouch/launch amount (-1..1), u: tuck amount in the air (0..1)."""
        p={}
        for tag in ("fL","fR"):
            p[f"{tag}_shoulder"]=qz((25*max(a,0)-18*max(-a,0)+30*u)*d); p[f"{tag}_elbow"]=qz((-45*max(a,0)-70*u)*d); p[f"{tag}_wrist"]=qz((20*max(a,0)+40*u)*d)
        for tag in ("hL","hR"):
            p[f"{tag}_hip"]=qz((30*max(a,0)-35*max(-a,0)+25*u)*d); p[f"{tag}_knee"]=qz((-65*max(a,0)-70*u)*d); p[f"{tag}_hock"]=qz((60*max(a,0)+65*u)*d)
        return p
    def jump(t,T=1.4):
        a=_ramp(t,0.0,0.35)*1.0-_ramp(t,0.35,0.5)*1.5
        a=a if t<0.95 else 0.5*_ramp(t,0.95,1.1)*(1-_ramp(t,1.1,1.4))
        u=_pulse(t,0.45,0.6,0.85,1.0)
        p=crouch_pose(a,u)
        h=0.38*scale*np.sin(np.pi*np.clip((t-0.5)/0.5,0,1))
        p["hips_dy"]=h if 0.5<t<1.0 else 0.0
        p["spine1"]=qz((-5*max(a,0)+5*max(-a,0))*d); p["chest"]=qz((10*u+4*max(-a,0))*d); p["neck1"]=qz((-6*max(a,0)+8*u)*d)
        for i in range(1,5): p[f"tail{i}"]=qz((-10*u+6*max(a,0))*d)
        p["contact"]=1.0 if (t<=0.5 or t>=1.0) else 0.0
        return p
    out.append(clip(K,"Jump",1.4,jump,28))
    def look(t,T=6.0):
        w=2*np.pi*t/T; yaw=35*np.sin(w)+10*np.sin(2*w+1.0); pit=6*np.sin(2*w+0.4)
        return {"neck1":qmul(qy(0.45*yaw*d),qz(pit*d)),"neck2":qy(0.35*yaw*d),"head":qmul(qy(0.3*yaw*d),qx(4*np.sin(w)*d)),"spine1":qy(0.08*yaw*d),"hips_dy":0.0,"contact":1.0,
                "tail1":qy(10*d*np.sin(w+1.2)),"tail2":qy(12*d*np.sin(w+0.8)),"tail3":qy(14*d*np.sin(w+0.4))}
    out.append(clip(K,"LookAround",6.0,look,48))
    def eat(t,T=4.0):
        e=_pulse(t,0.0,0.9,3.1,4.0); chew=np.sin(2*np.pi*3*t/T)
        p={"neck1":qz(-38*eat_sc*e*d),"neck2":qz(-30*eat_sc*e*d),"head":qz((-22*eat_sc*e+2*e*chew)*d),"spine1":qz(-4*e*d),"hips_dy":0.0,"contact":1.0}
        p["fL_shoulder"]=qz(8*e*d); p["fR_shoulder"]=qz(8*e*d)
        if has_jaw: p["jaw"]=qz(-(6+5*chew)*d*e)
        return p
    out.append(clip(K,"Eat",4.0,eat,40))
    def sleep(t,T=6.0):
        w=2*np.pi*t/T; br=np.sin(w)
        p={"hips_dy":-0.2*scale,"contact":1.0}
        for tag in ("fL","fR"):
            p[f"{tag}_shoulder"]=qz(-32*d); p[f"{tag}_elbow"]=qz(125*d); p[f"{tag}_wrist"]=qz(-10*d)
        for tag in ("hL","hR"):
            p[f"{tag}_hip"]=qz(62*d); p[f"{tag}_knee"]=qz(-100*d); p[f"{tag}_hock"]=qz(85*d)
        p["spine1"]=qz((1.2*br)*d); p["chest"]=qz((1.6*br-6)*d); p["neck1"]=qmul(qz((-32+1.5*br)*d),qy(14*d)); p["neck2"]=qmul(qz(-24*d),qy(10*d)); p["head"]=qz(-14*d)
        for i in range(1,5): p[f"tail{i}"]=qy((18+4*np.sin(w+i))*d)
        return p
    out.append(clip(K,"Sleep",6.0,sleep,30))
    if species=="tiger" and has_jaw:
        def roar(t,T=3.2):
            e=_pulse(t,0.25,0.8,2.3,3.0); q=0.85+0.15*np.sin(2*np.pi*6*t/T)
            p={"neck1":qz(14*e*d),"neck2":qz(10*e*d),"head":qz(18*e*d),"chest":qz(4*e*d),"jaw":qz(-34*q*e*d),"hips_dy":0.004*np.sin(2*np.pi*8*t/T)*e,"contact":1.0}
            for tag in ("fL","fR"): p[f"{tag}_shoulder"]=qz(-6*e*d)
            return p
        out.append(clip(K,"Roar",3.2,roar,48))
    if species=="dog" and has_jaw:
        def bark(t,T=1.6):
            b=max(_pulse(t,0.15,0.25,0.35,0.45),_pulse(t,0.7,0.8,0.9,1.0))
            p={"neck1":qz(12*b*d),"neck2":qz(8*b*d),"head":qz(14*b*d),"jaw":qz(-24*b*d),"chest":qz(3*b*d),"hips_dy":-0.01*b,"contact":1.0}
            p["tail1"]=qy(20*np.sin(2*np.pi*4*t/T)*d); p["tail2"]=qy(24*np.sin(2*np.pi*4*t/T-0.5)*d); p["tail3"]=qy(28*np.sin(2*np.pi*4*t/T-1.0)*d)
            return p
        out.append(clip(K,"Bark",1.6,bark,32))
    if species=="cow" and has_jaw:
        def chew(t,T=3.0):
            w=2*np.pi*t/T*3
            p={"neck1":qz(-8*d),"neck2":qz(-6*d),"head":qz(-4*d),"jaw":qmul(qy(5*np.sin(w)*d),qz(-(5+5*(0.5+0.5*np.cos(w)))*d)),"hips_dy":0.0,"contact":1.0}
            p["tail2"]=qy(14*np.sin(2*np.pi*t/T)*d)
            return p
        out.append(clip(K,"Chew",3.0,chew,36))
    return out
