import json, struct, numpy as np
class GLB:
    def __init__(s, srgb=False): s.prims=[]; s.mats=[]; s.srgb=srgb
    def mat(s, rgb, rough=0.6, metal=0.0, double=False, name=""):
        if s.srgb: rgb=tuple(float(c)**2.2 for c in rgb)
        s.mats.append({"name":name,"pbrMetallicRoughness":{"baseColorFactor":[*rgb,1],"metallicFactor":metal,"roughnessFactor":rough},"doubleSided":double}); return len(s.mats)-1
    def add(s, pos, idx, mat, col=None, name=""):
        pos=np.asarray(pos,np.float32); idx=np.asarray(idx,np.uint32).reshape(-1,3)
        nrm=np.zeros_like(pos)
        fn=np.cross(pos[idx[:,1]]-pos[idx[:,0]],pos[idx[:,2]]-pos[idx[:,0]])
        for k in range(3): np.add.at(nrm,idx[:,k],fn)
        nrm/= (np.linalg.norm(nrm,axis=1,keepdims=True)+1e-12)
        s.prims.append((pos,nrm.astype(np.float32),idx.astype(np.uint32),mat,None if col is None else (np.clip(np.asarray(col,np.float32),0,1)**(2.2 if s.srgb else 1.0)).astype(np.float32),name))
    def save(s, path, name="model"):
        bin_=bytearray(); bvs=[]; accs=[]; meshes=[]; nodes=[]
        def addbuf(arr,target):
            while len(bin_)%4: bin_.append(0)
            off=len(bin_); bin_.extend(arr.tobytes()); bvs.append({"buffer":0,"byteOffset":off,"byteLength":arr.nbytes,"target":target}); return len(bvs)-1
        def addacc(arr,bv,ct,typ,mm=False):
            a={"bufferView":bv,"componentType":ct,"count":len(arr),"type":typ}
            if mm: a["min"]=arr.min(0).tolist(); a["max"]=arr.max(0).tolist()
            accs.append(a); return len(accs)-1
        for pos,nrm,idx,mat,col,nm in s.prims:
            attrs={"POSITION":addacc(pos,addbuf(pos,34962),5126,"VEC3",True),"NORMAL":addacc(nrm,addbuf(nrm,34962),5126,"VEC3")}
            if col is not None:
                c8=np.zeros((len(col),4),np.uint8); c8[:,:3]=np.round(np.clip(col,0,1)*255); c8[:,3]=255
                attrs["COLOR_0"]=addacc(c8,addbuf(c8,34962),5121,"VEC4"); accs[-1]["normalized"]=True
            small=len(pos)<65535
            iv=idx.reshape(-1).astype(np.uint16 if small else np.uint32)
            ia=addacc(iv.reshape(-1,1),addbuf(iv,34963),5123 if small else 5125,"SCALAR")
            meshes.append({"name":nm,"primitives":[{"attributes":attrs,"indices":ia,"material":mat}]})
            nodes.append({"name":nm,"mesh":len(meshes)-1})
        root={"name":name,"children":list(range(len(nodes)))}; nodes.append(root)
        js={"asset":{"version":"2.0","generator":"MI-K generator"},"scene":0,"scenes":[{"nodes":[len(nodes)-1]}],"nodes":nodes,"meshes":meshes,"materials":s.mats,"accessors":accs,"bufferViews":bvs,"buffers":[{"byteLength":len(bin_)}]}
        j=json.dumps(js,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
        while len(bin_)%4: bin_.append(0)
        total=12+8+len(j)+8+len(bin_)
        open(path,'wb').write(struct.pack('<4sII',b'glTF',2,total)+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(bin_),b'BIN\0')+bytes(bin_))
