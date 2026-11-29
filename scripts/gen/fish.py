import numpy as np, sys
from glbw import GLB
L=1.0
def bh(t):  # half-height of the body at t (0 nose .. 1 tail stalk)
    prof=(t**0.7)*((1-t)**0.8)/(0.467**0.7*0.533**0.8)
    return max(0.5*L*0.40*prof, 0.03*L)
def bw(t): return bh(t)*0.55
def tx(t): return L*(0.5-t)
def body(seg=110, ring=24):
    P=[];C=[];I=[]
    for i in range(seg+1):
        t=i/seg
        for k in range(ring):
            a=2*np.pi*k/ring
            P.append([tx(t),bh(t)*np.sin(a),bw(t)*np.cos(a)])
            m=np.clip(0.5-0.5*np.sin(a),0,1)       # 0 back .. 1 belly
            base=np.array([0.97,0.40,0.04])*(1-m**2.2)+np.array([1.0,0.72,0.35])*(m**2.2)
            # clownfish bands: white with dark edges
            col=base
            for a0,a1 in ((0.20,0.27),(0.56,0.62)):
                if a0<=t<=a1: col=np.array([0.98,0.97,0.94])
                elif a0-0.012<=t<a0 or a1<t<=a1+0.012: col=np.array([0.05,0.04,0.04])
            C.append(col)
    for i in range(seg):
        for k in range(ring):
            a=i*ring+k;b=i*ring+(k+1)%ring;c=a+ring;d=b+ring; I+=[[a,c,b],[b,c,d]]
    n=len(P); P.append([L/2+0.012,0,0]); C.append([0.97,0.42,0.05])
    for k in range(ring): I.append([n,k,(k+1)%ring])
    return np.array(P),I,np.array(C)
def strip(xs,y0,ys,z=0.0,flip=False):
    P=[];I=[]
    for x,a,b in zip(xs,y0,ys): P+= [[x,a,z],[x,b,z]]
    for i in range(len(xs)-1):
        a=2*i; I+=[[a,a+2,a+1],[a+1,a+2,a+3]]
    return np.array(P),I
def fan(center,ring_pts,z=0.0):
    P=[[center[0],center[1],z]]+[[x,y,z] for x,y in ring_pts]; I=[[0,i,i+1] for i in range(1,len(ring_pts))]; return np.array(P),I
def sphere(c,r,n=12):
    P=[];I=[]
    for i in range(n+1):
        th=np.pi*i/n
        for j in range(n*2):
            ph=np.pi*j/n; P.append([c[0]+r*np.cos(th),c[1]+r*np.sin(th)*np.sin(ph),c[2]+r*np.sin(th)*np.cos(ph)])
    for i in range(n):
        for j in range(n*2):
            a=i*n*2+j;b=i*n*2+(j+1)%(n*2);c2=a+n*2;d=b+n*2; I+=[[a,b,c2],[b,d,c2]]
    return np.array(P),I
def make(path):
    g=GLB(srgb=True)
    bodyM=g.mat((1,1,1),0.38); fin=g.mat((0.98,0.45,0.07),0.6,double=True); dark=g.mat((0.02,0.02,0.03),0.15); white=g.mat((1,1,1),0.12)
    P,I,C=body(); g.add(P,I,bodyM,C,"body")
    # tail: crescent with a fork, smooth edges
    xT=tx(1.0)+0.01; up=[];
    for s in np.linspace(0,1,10): up.append((xT-0.23*s**0.9, 0.03+0.20*s**0.7))
    for s in np.linspace(0,1,6)[1:]: up.append((xT-0.23+0.10*s, 0.23*(1-s)**1.2))
    lo=[(x,-y) for x,y in up[::-1]]
    ring=up+lo[1:]
    P,I=fan((xT+0.02,0),ring); g.add(P,I,fin,None,"tail")
    # dorsal fin (swept back), base slightly inside the body
    xs=np.linspace(0.22,-0.26,16); ts=[(L/2-x)/L for x in xs]
    base=[bh(t)*0.8 for t in ts]; 
    def bump(x,x0,x1,hmax,skew=0.7):
        u=np.clip((x0-x)/(x0-x1),0,1); return hmax*np.sin(np.pi*u**skew)**0.9
    top=[b+bump(x,0.22,-0.26,0.20)+0.01 for x,b in zip(xs,base)]
    P,I=strip(xs,base,top); g.add(P,I,fin,None,"dorsal")
    # anal fin and a small pelvic fin
    xs2=np.linspace(-0.05,-0.30,10); b2=[-bh((L/2-x)/L)*0.8 for x in xs2]
    t2=[b-bump(x,-0.05,-0.30,0.12)-0.005 for x,b in zip(xs2,b2)]
    P,I=strip(xs2,b2,t2); g.add(P,I,fin,None,"anal")
    xs3=np.linspace(0.12,0.02,6); b3=[-bh((L/2-x)/L)*0.85 for x in xs3]
    t3=[b-bump(x,0.12,0.02,0.09,1.2)-0.005 for x,b in zip(xs3,b3)]
    P,I=strip(xs3,b3,t3); g.add(P,I,fin,None,"pelvic")
    # pectoral fins: rounded, lying against the flank, trailing edge flared outward
    loc=[(0,0.03),(-0.05,0.05),(-0.11,0.03),(-0.145,-0.02),(-0.12,-0.07),(-0.06,-0.075),(0,-0.035)]
    for s in (1,-1):
        th=0.42
        pts=[]
        for x,y in loc:
            xx=x*np.cos(th); zz=-x*np.sin(th)*s
            pts.append([0.20+xx,-0.02+y,s*bw(0.20)*0.95+zz])
        P=np.array([[0.20,-0.02,s*bw(0.20)*0.95]]+pts); Ii=[[0,i,i+1] for i in range(1,len(pts))]
        g.add(P,Ii,fin,None,"pectoral%d"%s)
    # eyes
    te=0.115
    for s in (1,-1):
        c=(tx(te),bh(te)*0.42,s*bw(te)*0.93)
        P,I=sphere(c,0.026); g.add(P,I,white,None,"eye%d"%s)
        P,I=sphere((c[0]+0.012,c[1]+0.002,c[2]+s*0.010),0.0155); g.add(P,I,dark,None,"pupil%d"%s)
    g.save(path,"fish")
make(sys.argv[1] if len(sys.argv)>1 else "fish2.glb")
