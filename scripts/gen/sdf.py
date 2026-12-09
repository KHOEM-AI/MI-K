import numpy as np
from skimage import measure
from glbw import GLB
def rotY(a): c,s=np.cos(a),np.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rotZ(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def rotX(a): c,s=np.cos(a),np.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def ell(P,c,r,R=None):
    q=P-np.array(c,np.float32)
    if R is not None: q=q@np.asarray(R,np.float32)
    r=np.array(r,np.float32); k0=np.linalg.norm(q/r,axis=1); k1=np.linalg.norm(q/(r*r),axis=1)
    return k0*(k0-1)/np.maximum(k1,1e-6)
def cap(P,a,b,ra,rb=None):
    rb=ra if rb is None else rb
    a=np.array(a,np.float32); b=np.array(b,np.float32); ba=b-a; l2=float(ba@ba)+1e-9
    pa=P-a; h=np.clip((pa@ba)/l2,0,1)
    return np.linalg.norm(pa-h[:,None]*ba,axis=1)-(ra+(rb-ra)*h)
def chain(P,pts,radii):
    d=None
    for i in range(len(pts)-1):
        e=cap(P,pts[i],pts[i+1],radii[i],radii[i+1]); d=e if d is None else np.minimum(d,e)
    return d
def smin(a,b,k):
    h=np.clip(0.5+0.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def bez(pts,n):
    from math import comb
    pts=np.array(pts,float); t=np.linspace(0,1,n)[:,None]; m=len(pts)-1
    return sum(comb(m,i)*(1-t)**(m-i)*t**i*pts[i] for i in range(m+1))
class Model:
    """parts: list of (fn(P)->d, blend k, rgb color). Smooth union in order."""
    def __init__(s): s.parts=[]; s.mods=[]; s.cuts=[]; s.cutD=None; s.ao=0.6
    def add(s,fn,k,col): s.parts.append((fn,k,np.array(col,float)))
    def cut(s,fn,k=0.02): s.cuts.append((fn,k))
    def field(s,P):
        d=None
        for fn,k,_ in s.parts:
            e=fn(P); d=e if d is None else (smin(d,e,k) if k>0 else np.minimum(d,e))
        for fn,k in s.cuts:
            c=fn(P); d=-smin(-d,c,k) if k>0 else np.maximum(d,-c)
        return d
    def mesh(s,lo,hi,vs,tau=0.05,path="out.glb",name="model",rough=0.8,ret=False):
        lo=np.array(lo,np.float32); hi=np.array(hi,np.float32)
        ax=[np.arange(lo[i],hi[i],vs,dtype=np.float32) for i in range(3)]
        X,Y,Z=np.meshgrid(*ax,indexing='ij'); P=np.stack([X.ravel(),Y.ravel(),Z.ravel()],1)
        vol=np.empty(len(P),np.float32); ch=400000
        for i in range(0,len(P),ch): vol[i:i+ch]=s.field(P[i:i+ch])
        vol=vol.reshape(X.shape)
        verts,faces,_,_=measure.marching_cubes(vol,0.0,spacing=(vs,vs,vs))
        verts=verts+lo
        c=verts.mean(0)
        # make faces point outwards
        fn=np.cross(verts[faces[:,1]]-verts[faces[:,0]],verts[faces[:,2]]-verts[faces[:,0]])
        fc=verts[faces].mean(1)
        if np.mean(np.einsum('ij,ij->i',fn,fc-c))<0: faces=faces[:,::-1]
        # vertex normals for colour rules
        nr=np.zeros_like(verts); fn=np.cross(verts[faces[:,1]]-verts[faces[:,0]],verts[faces[:,2]]-verts[faces[:,0]])
        for k in range(3): np.add.at(nr,faces[:,k],fn)
        nr/=np.linalg.norm(nr,axis=1,keepdims=True)+1e-9
        # colours: soft nearest part
        D=np.stack([fn_(verts.astype(np.float32)) for fn_,_,_ in s.parts],1)
        w=np.exp(-(D-D.min(1,keepdims=True))/tau); w/=w.sum(1,keepdims=True)
        C=w@np.stack([p[2] for p in s.parts]); 
        s.cutD=[fn_(verts.astype(np.float32)) for fn_,_ in s.cuts]
        for m in s.mods: C=m(verts,nr,C,D)
        if s.ao>0:
            hs=[0.03,0.07,0.13,0.22,0.34]; ws=[1.0,0.8,0.6,0.45,0.3]; occ=np.zeros(len(verts)); tot=sum(h*w for h,w in zip(hs,ws))
            for h,w in zip(hs,ws):
                dd=s.field((verts+nr*h).astype(np.float32)); occ+=w*np.clip(h-dd,0,None)
            ao=np.clip(1-s.ao*occ/tot*2.2,0.0,1.0)
            C=C*(0.55+0.45*ao)[:,None]
        if ret: return verts.astype(np.float32),faces.astype(np.uint32),np.clip(C,0,1)
        g=GLB(srgb=True); mat=g.mat((1,1,1),rough)
        g.add(verts.astype(np.float32),faces.astype(np.uint32),mat,np.clip(C,0,1),name); g.save(path,name)
        return len(faces),len(verts)

def limb(M,pts,radii,col,k=0.1,kj=0.05):
    """Jointed limb: capsules between joints, blended; first segment melts into the body."""
    pts=[np.array(p,float) for p in pts]
    def fn(P):
        d=None
        for i in range(len(pts)-1):
            e=cap(P,pts[i],pts[i+1],radii[i],radii[i+1]); d=e if d is None else smin(d,e,kj)
        return d
    M.add(fn,k,col)
def eye(M,c,r,iris,s=1,look=(1,0,0)):
    """Eyeball + iris + pupil + highlight, so the face reads clearly."""
    c=np.array(c,float)
    M.add(lambda P: ell(P,c,(r,r,r*0.8)),0.0,(0.97,0.96,0.92))
    M.add(lambda P: ell(P,c+np.array([r*0.35,0,s*r*0.28]),(r*0.72,r*0.8,r*0.5)),0.0,iris)
    M.add(lambda P: ell(P,c+np.array([r*0.62,0.0,s*r*0.42]),(r*0.36,r*0.5,r*0.3)),0.0,(0.02,0.02,0.02))
    M.add(lambda P: ell(P,c+np.array([r*0.78,r*0.35,s*r*0.5]),(r*0.16,r*0.16,r*0.12)),0.0,(1,1,1))
