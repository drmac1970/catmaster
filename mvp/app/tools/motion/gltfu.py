import json,struct,numpy as np
from scipy.spatial.transform import Rotation as R
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class G:
    def __init__(s,p):
        b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+n])
        o=20+n; m=struct.unpack('<I',b[o:o+4])[0]; s.bin=b[o+8:o+8+m]
        s.nodes=s.j['nodes']; s.par={}
        for i,nd in enumerate(s.nodes):
            for c in nd.get('children',[]): s.par[c]=i
        s.byname={nd.get('name'):i for i,nd in enumerate(s.nodes)}
    def acc(s,i):
        a=s.j['accessors'][i]; bv=s.j['bufferViews'][a['bufferView']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0); nc=NC[a['type']]; dt=CT[a['componentType']]
        arr=np.frombuffer(s.bin,dtype=dt,count=a['count']*nc,offset=off).reshape(a['count'],nc).astype(np.float64)
        if a.get('normalized'): arr=arr/np.iinfo(dt).max
        return arr
    def local(s,i,trs=None):
        nd=s.nodes[i]
        t=np.array(nd.get('translation',[0,0,0]),float); r=np.array(nd.get('rotation',[0,0,0,1]),float); sc=np.array(nd.get('scale',[1,1,1]),float)
        if trs and i in trs:
            t=trs[i].get('t',t); r=trs[i].get('r',r); sc=trs[i].get('s',sc)
        if 'matrix' in nd and not trs: return np.array(nd['matrix']).reshape(4,4).T
        M=np.eye(4); M[:3,:3]=R.from_quat(r).as_matrix()*sc; M[:3,3]=t; return M
    def world(s,i,trs=None,cache=None):
        if cache is not None and i in cache: return cache[i]
        M=s.local(i,trs)
        if i in s.par: M=s.world(s.par[i],trs,cache)@M
        if cache is not None: cache[i]=M
        return M
