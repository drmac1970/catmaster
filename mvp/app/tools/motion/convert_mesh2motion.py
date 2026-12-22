# CR-0014：Mesh2Motion（CC0）人形動作 GLB → CatMaster 通用人形動作片段 JSON（cm-humanoid-motion v1）
# 儲存「相對來源靜止姿勢的世界旋轉差 D」與「來源靜止骨方向」，執行期再依每隻 VRM 的靜止骨架重定向。
import sys,json,math,os
from gltfu import *
SRC={'hips':'pelvis','spine':'spine_01','spine_02':'spine_02','spine_03':'spine_03','neck':'neck_01','head':'head',
 'leftShoulder':'clavicle_l','leftUpperArm':'upperarm_l','leftLowerArm':'lowerarm_l','leftHand':'hand_l',
 'rightShoulder':'clavicle_r','rightUpperArm':'upperarm_r','rightLowerArm':'lowerarm_r','rightHand':'hand_r',
 'leftUpperLeg':'thigh_l','leftLowerLeg':'calf_l','leftFoot':'foot_l','leftToes':'ball_l',
 'rightUpperLeg':'thigh_r','rightLowerLeg':'calf_r','rightFoot':'foot_r','rightToes':'ball_r'}
for side,s in (('left','l'),('right','r')):
    for f,F in (('thumb','Thumb'),('index','Index'),('middle','Middle'),('ring','Ring'),('pinky','Little')):
        names=['Metacarpal','Proximal','Distal'] if f=='thumb' else ['Proximal','Intermediate','Distal']
        for k,nm in enumerate(names): SRC[side+F+nm]=f'{f}_0{k+1}_{s}'
CHILD={'pelvis':'spine_01','spine_01':'spine_02','spine_02':'spine_03','spine_03':'neck_01','neck_01':'head','head':'head_leaf',
 'upperarm_l':'lowerarm_l','lowerarm_l':'hand_l','hand_l':'middle_01_l','upperarm_r':'lowerarm_r','lowerarm_r':'hand_r','hand_r':'middle_01_r',
 'clavicle_l':'upperarm_l','clavicle_r':'upperarm_r','thigh_l':'calf_l','calf_l':'foot_l','foot_l':'ball_l','thigh_r':'calf_r','calf_r':'foot_r','foot_r':'ball_r'}
def sample(g,anim,t):
    trs={}
    for ch in anim['channels']:
        smp=anim['samplers'][ch['sampler']]; tt=g.acc(smp['input'])[:,0]; vv=g.acc(smp['output'])
        node=ch['target']['node']; path=ch['target']['path']
        if smp.get('interpolation','LINEAR')=='CUBICSPLINE': vv=vv.reshape(len(tt),3,-1)[:,1]
        if t<=tt[0]: v=vv[0]
        elif t>=tt[-1]: v=vv[-1]
        else:
            i=np.searchsorted(tt,t)-1; a=(t-tt[i])/(tt[i+1]-tt[i])
            if smp.get('interpolation')=='STEP': a=0
            if path=='rotation':
                q0=vv[i]/np.linalg.norm(vv[i]); q1=vv[i+1]/np.linalg.norm(vv[i+1])
                if np.dot(q0,q1)<0: q1=-q1
                v=q0*(1-a)+q1*a; v/=np.linalg.norm(v)
            else: v=vv[i]*(1-a)+vv[i+1]*a
        trs.setdefault(node,{})[{'translation':'t','rotation':'r','scale':'s'}[path]]=np.array(v)
    return trs
def rot(W): 
    m=W[:3,:3]; return m/np.linalg.norm(m,axis=0)
def convert(path,fps=30,loop=True,inplace=True):
    g=G(path); anim=g.j['animations'][0]
    dur=max(g.acc(s['input'])[-1,0] for s in anim['samplers'])
    rest=G(REST)  # 用 Mesh2Motion human/skeleton.glb 的靜止 T 姿勢當基準
    R0={};P0={};DIR={}
    for hb,sn in SRC.items():
        i=rest.byname[sn]; W=rest.world(i); R0[hb]=R.from_matrix(rot(W)); P0[hb]=W[:3,3]
        c=CHILD.get(sn)
        if c: d=rest.world(rest.byname[c])[:3,3]-W[:3,3]; DIR[hb]=list(np.round(d/np.linalg.norm(d),5))
    legS=P0['hips'][1]-0.5*(P0['leftFoot'][1]+P0['rightFoot'][1])
    n=max(2,int(round(dur*fps))+1); tracks={hb:[] for hb in SRC}; hipsP=[]
    for f in range(n):
        t=min(dur,f/fps); trs=sample(g,anim,t); cache={}
        for hb,sn in SRC.items():
            i=g.byname[sn]; W=g.world(i,trs,cache)
            D=R.from_matrix(rot(W))*R0[hb].inv(); q=D.as_quat()
            if tracks[hb] and np.dot(q,tracks[hb][-1])<0: q=-q
            tracks[hb].append(q)
            if hb=='hips': hipsP.append((W[:3,3]-P0['hips'])/legS)
    hipsP=np.array(hipsP)
    if inplace: hipsP[:,0]-=np.linspace(hipsP[0,0],hipsP[-1,0],n); hipsP[:,2]-=np.linspace(hipsP[0,2],hipsP[-1,2],n)
    out={'format':'cm-humanoid-motion','version':1,'source':'Mesh2Motion human/'+os.path.basename(path),'license':'CC0-1.0','fps':fps,'frames':n,'duration':round(float(dur),4),
         'restDir':DIR,'bones':{hb:[round(float(x),4) for q in tr for x in q] for hb,tr in tracks.items()},'hips':[round(float(x),4) for p in hipsP for x in p]}
    return out
REST=None
if __name__=='__main__':
    import argparse; ap=argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--fps',type=int,default=30); ap.add_argument('--once',action='store_true'); ap.add_argument('--skeleton',required=True)
    a=ap.parse_args(); REST=a.skeleton; o=convert(a.src,a.fps); o['loop']=not a.once
    json.dump(o,open(a.out,'w'),separators=(',',':')); print(a.out, o['frames'], o['duration'], os.path.getsize(a.out))
