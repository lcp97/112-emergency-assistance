"""Le prese delle mani: per ogni oggetto cerca il polso e i 21 angoli delle dita che lo toccano davvero, senza entrarci.

La mano è quella del gioco (public/mondo/mani.glb, con le sue ossa e la sua pelle); gli oggetti sono quelli di sala.glb,
trasformati in campi di distanza. Il risultato va in data/prese.json, che src/mondo/mani.ts riproduce.
Va rilanciato se cambia la mano o se un oggetto cambia forma o posto. Alcuni minuti in tutto.

  pip install numpy scipy libigl
  python3 blender/prese.py            tutte
  python3 blender/prese.py tazza      solo quella
"""
import json, os, struct, sys
import igl, numpy as np
from scipy.spatial.transform import Rotation as Ro
from scipy.optimize import least_squares
REPO=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','')
def glb(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; return json.loads(b[20:20+n]), b[20+n+8:]
T={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}; N={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def acc(j,b,i):
    a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; t=np.dtype(T[a['componentType']]); k=N[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); s=v.get('byteStride') or t.itemsize*k
    r=np.lib.stride_tricks.as_strided(np.frombuffer(b,np.uint8)[o:o+s*(a['count']-1)+t.itemsize*k],(a['count'],t.itemsize*k),(s,1)).copy().view(t).reshape(a['count'],k)
    if a.get('normalized'): r=r.astype(np.float32)/np.iinfo(t).max
    return r
def qm(q):
    x,y,z,w=q; return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def rot(ax,a):
    """ax (3,), a (B,) radianti -> (B,3,3)"""
    a=np.asarray(a,float); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); s,c=np.sin(a)[...,None,None],np.cos(a)[...,None,None]
    return np.eye(3)+s*K+(1-c)*(K@K)
nn=lambda v: v/np.linalg.norm(v)
DITA=('index','middle','ring','pinky')
class Mano:
    def __init__(s,l,f=REPO+'public/mondo/mani.glb'):
        j,b=glb(f); s.l=l; sk=j['skins'][0]; nomi=[j['nodes'][i]['name'] for i in sk['joints']]
        ib=acc(j,b,sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1); testa={n:np.linalg.inv(m)[:3,3] for n,m in zip(nomi,ib)}
        s.p0={n[:-2]:testa[n] for n in nomi if n.endswith('_'+l)}
        pr=j['meshes'][0]['primitives'][0]; at=pr['attributes']; P=acc(j,b,at['POSITION']).astype(float); J=acc(j,b,at['JOINTS_0']).astype(int); W=acc(j,b,at['WEIGHTS_0']).astype(float); F=acc(j,b,pr['indices']).reshape(-1,3).astype(int); Nr=acc(j,b,at['NORMAL']).astype(float)
        ok=(P[:,0]>0)==(l=='l'); s.nomi=[n for n in nomi if n.endswith('_'+l)]; ix={nomi.index(n):k for k,n in enumerate(s.nomi)}
        s.B=['hand']+[f'{d}_0{i}' for d in DITA+('thumb',) for i in (1,2,3)]
        M=np.zeros((len(P),len(s.B)))
        fuori=np.zeros(len(P))
        for c in range(4):
            for k in range(len(P)):
                n=nomi[J[k,c]]
                if n[:-2] in s.B: M[k,s.B.index(n[:-2])]+=W[k,c]
                else: fuori[k]+=W[k,c]
        ok&=fuori<0.35; M/=np.maximum(1e-6,M.sum(1,keepdims=True))
        # vertici doppi delle cuciture fuse
        q,inv=np.unique(np.round(P,5),axis=0,return_inverse=True); inv=inv.ravel(); primo=np.full(len(q),-1); 
        for i in range(len(P)-1,-1,-1): primo[inv[i]]=i
        buoni=[i for i in primo if ok[i]]; nuovo=np.full(len(P),-1); nuovo[buoni]=range(len(buoni))
        F=nuovo[primo[inv[F]]]; s.F=F[(F>=0).all(1)]; s.V=P[buoni]; s.W=M[buoni]; s.N=Nr[buoni]
        s.osso=s.W.argmax(1); p=s.p0; seg=1 if l=='l' else -1; s.seg=seg
        s.D0=nn(p['middle_01']-p['hand']); s.N0=nn(np.cross(s.D0,p['index_01']-p['pinky_01'])); s.N0*= -1 if s.N0[1]>0 else 1
        s.asse=nn(np.cross(s.D0,s.N0)); s.T=nn(p['thumb_02']-p['thumb_01']); S=nn(p['pinky_01']-p['index_01'])
        s.assi=[nn(np.cross(nn(p[f'{d}_02']-p[f'{d}_01']),s.N0)) for d in DITA]; s.opp=nn(np.cross(s.T,s.N0)); s.add=nn(np.cross(s.T,nn(S))); s.chiude=nn(np.cross(s.T,S+s.N0*0.35)); s.T2=s.T
        s.H0=np.stack([s.D0,s.N0,np.cross(s.D0,s.N0)],1)
        s.regioni()
    def fk(s,x):
        """x (B,27): polso xyz, vettore di rotazione, 21 angoli in gradi -> rotazioni (B,16,3,3), teste (B,16,3)"""
        x=np.atleast_2d(x); n=len(x); th=np.linalg.norm(x[:,3:6],axis=1); R=np.stack([rot(nn(r) if t>1e-9 else np.array([1.,0,0]),t) for r,t in zip(x[:,3:6],th)])
        a=np.radians(x[:,6:]); G=np.zeros((n,16,3,3)); O=np.zeros((n,16,3)); G[:,0]=R; O[:,0]=x[:,:3]; p=s.p0
        for j,d in enumerate(DITA):
            w=R@rot(s.N0,a[:,4*j]*s.seg); prima,op='hand',0
            for i in range(3):
                k=1+3*j+i; w=w@rot(s.assi[j],a[:,4*j+1+i]); n_=f'{d}_0{i+1}'
                O[:,k]=O[:,op]+np.einsum('bij,j->bi',G[:,op],p[n_]-p[prima]); G[:,k]=w; prima,op=n_,k
        t=a[:,16:]; w=R@rot(s.opp,t[:,0])@rot(s.add,t[:,1])@rot(s.T,t[:,2]*s.seg)
        O[:,13]=O[:,0]+np.einsum('bij,j->bi',R,p['thumb_01']-p['hand']); G[:,13]=w
        for i in (1,2):
            w=w@rot(s.chiude,t[:,2+i]); O[:,13+i]=O[:,12+i]+np.einsum('bij,j->bi',G[:,12+i],p[f'thumb_0{i+1}']-p[f'thumb_0{i}']); G[:,13+i]=w
        return G,O
    def pelle(s,x,sel=slice(None)):
        G,O=s.fk(x); c=np.stack([s.p0[b] for b in s.B]); t=O-np.einsum('bkij,kj->bki',G,c); W=s.W[sel]
        A=np.einsum('vk,bkij->bvij',W,G); return np.einsum('bvij,vj->bvi',A,s.V[sel])+np.einsum('vk,bki->bvi',W,t)
    def normali(s,x,sel):
        G,O=s.fk(x); return np.einsum('vk,bkij,vj->bvi',s.W[sel],G,s.N[sel])
    def regioni(s):
        """polpastrelli, seconde e prime falangi lato palmo, palmo, eminenza"""
        s.reg={}
        for d in DITA+('thumb',):
            for i in (1,2,3):
                k=s.B.index(f'{d}_0{i}'); c=s.p0[f'{d}_0{i}']; f=s.p0[f'{d}_0{i+1}']-c if i<3 else (c-s.p0[f'{d}_02'])*0.95
                L=np.linalg.norm(f); u=f/L; t=(s.V-c)@u/L
                if d=='thumb': u2=nn(np.cross(s.chiude,s.T)); giu=nn(u2-u*(u2@u))
                else: giu=nn(s.N0-u*(s.N0@u))
                m=(s.osso==k)&(s.N@giu>0.75)&(t>(0.35 if i==3 else 0.2))&(t<(0.95 if i==3 else 0.8)); s.reg[f'{d}{i}']=np.nonzero(m)[0]
                if i==3: s.reg[d+'P']=np.nonzero((s.osso==k)&(t>.55)&(s.N@giu>-.15))[0]
        h=s.osso==0; z=(s.V-s.p0['hand'])@s.D0/np.linalg.norm(s.p0['middle_01']-s.p0['hand']); m=h&(s.N@s.N0>0.6); s.reg['palmo']=np.nonzero(m&(z>0.45)&(z<1.0))[0]; s.reg['tallone']=np.nonzero(m&(z>0.05)&(z<0.35))[0]
        # fianco radiale dell'indice, dove poggia il pollice o la penna
        R=nn(s.p0['index_01']-s.p0['pinky_01']); k=s.B.index('index_03'); s.reg['fianco_indice']=np.nonzero((s.osso==k)&(s.N@R>0.7))[0]; k=s.B.index('middle_03'); s.reg['fianco_medio']=np.nonzero((s.osso==k)&(s.N@R>0.5))[0]
    def pos(s,polso,dita,palmo,ang):
        x=nn(np.array(dita,float)); y=np.array(palmo,float); y=nn(y-x*(x@y)); M=np.stack([x,y,np.cross(x,y)],1)@s.H0.T
        return np.concatenate([polso,Ro.from_matrix(M).as_rotvec(),ang])
_sala=None
def nodo(*nomi,taglia=None):
    """Triangoli dei nodi nel mondo, a casa loro."""
    global _sala
    if _sala is None: _sala=glb(REPO+'public/mondo/sala.glb')
    j,b=_sala; VV,FF,o=[],[],0
    for nd in j['nodes']:
        if nd.get('name') in nomi and 'mesh' in nd:
            for p in j['meshes'][nd['mesh']]['primitives']:
                P=acc(j,b,p['attributes']['POSITION']).astype(float)*np.array(nd.get('scale',[1,1,1])); P=P@qm(nd.get('rotation',[0,0,0,1])).T+np.array(nd.get('translation',[0,0,0])); F=acc(j,b,p['indices']).reshape(-1,3).astype(int)
                VV.append(P); FF.append(F+o); o+=len(P)
    V,F=np.concatenate(VV),np.concatenate(FF)
    if taglia is not None:
        lo,hi=map(np.array,taglia); m=((V[F]>=lo)&(V[F]<=hi)).all(2).any(1); F=F[m]
    q,i=np.unique(np.round(V,5),axis=0,return_inverse=True); F=i.ravel()[F]; F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])]
    u,k=np.unique(F,return_inverse=True); return q[u],k.reshape(-1,3)
class Campo:
    """Distanza con segno (negativa dentro) su una griglia, letta in modo trilineare."""
    def __init__(s,V,F,passo=0.0015,bordo=0.03):
        s.V,s.Fc=V,F; s.o=V.min(0)-bordo; s.h=passo; s.n=np.ceil((V.max(0)+bordo-s.o)/passo).astype(int)+1
        g=np.stack(np.meshgrid(*[np.arange(k) for k in s.n],indexing='ij'),-1).reshape(-1,3)*passo+s.o
        D=igl.signed_distance(g,V,F,sign_type=igl.SIGNED_DISTANCE_TYPE_FAST_WINDING_NUMBER)[0]; s.D=D.reshape(s.n)
    def __call__(s,p):
        q=(p-s.o)/s.h; dentro=((q>=0)&(q<=s.n-1.001)).all(-1); c=np.clip(q,0,s.n-1.001); i=c.astype(int); f=c-i; r=0
        for a in (0,1):
            for b in (0,1):
                for d in (0,1):
                    r=r+np.where(a,f[...,0],1-f[...,0])*np.where(b,f[...,1],1-f[...,1])*np.where(d,f[...,2],1-f[...,2])*s.D[i[...,0]+a,i[...,1]+b,i[...,2]+d]
        return r+np.linalg.norm(q-c,axis=-1)*s.h
LIM=np.array([r for q in ([-14,8],[-8,8],[-8,14],[-6,24]) for r in (q,[-12,92],[0,108],[0,75])]+[[-25,55],[-25,40],[-25,40],[-12,60],[-15,80]],float)
RIL=np.array([[0,12,18,8]]*4,float).ravel().tolist()+[14,0,0,10,12]
CHIUSE=(-4,-1,4,12)
def ang(f,pollice):
    """f: quattro terne (mcp,pip,dip) o quaterne con apertura davanti"""
    o=[]
    for t,b in zip(f,CHIUSE): o+= list(t) if len(t)==4 else [b,*t]
    return np.array(o+list(pollice),float)
def _risolvi(m,x0,campi,contatti,piani=(),punti=(),soft=0.0008,sp=0.012,sr=0.22,sa=22,giri=60,fissa=(),v=1,vicini=True,peso_p=1.0):
    """contatti: {regione: peso} da portare a distanza zero dalla superficie; punti: [(regione, xyz, peso)]; piani: [(normale, quota)]"""
    rng=np.random.default_rng(1); tutti=np.arange(len(m.V)); sel=tutti[(m.W[:,0]<2)]; sel=np.sort(rng.choice(sel,min(1500,len(sel)),False))
    regs={k:m.reg[k] for k in {*contatti,*[p[0] for p in punti]}}; extra=np.unique(np.concatenate([sel,*[r for r in regs.values()],np.zeros(0,int)])).astype(int); dove={k:np.searchsorted(extra,r) for k,r in regs.items()}
    s=np.array([sp]*3+[sr]*3+[sa*0.35 if i%4==0 and i<16 else sa for i in range(21)]); libera=np.ones(27,bool); libera[list(fissa)]=False; L=np.nonzero(libera)[0]
    dita=[(1+3*j,2+3*j,3+3*j) for j in range(5)]; raggi=[0.0078,0.0082,0.0078,0.0068,0.0095]
    def f(x):
        x=np.atleast_2d(x); P=m.pelle(x,extra); o=[]; d=np.full(P.shape[:2],1.0)
        for c in campi: d=np.minimum(d,c(P))
        for n,q in piani: d=np.minimum(d,P@np.array(n,float)-q)
        o.append(np.minimum(0,d+soft)*1000*1.1*peso_p)
        for k,w in contatti.items():
            r=d[:,dove[k]]; r=np.sort(r,1)[:,:4].mean(1); o.append((np.maximum(0,r+soft*0.6)*1000*2.0*w)[:,None])
        for k,xyz,w in punti:
            c=np.nan_to_num(P[:,dove[k]].mean(1)-np.array(xyz,float)); o.append(c*1000*w)
        a=x[:,6:]; o.append((x-x0)/s*1.0)
        o.append((np.minimum(0,a-LIM[:,0])+np.maximum(0,a-LIM[:,1]))*1.0)
        o.append(np.stack([(a[:,4*j+3]-0.55*a[:,4*j+2])/14 for j in range(4)],1))
        if vicini:
            G,O=m.fk(x); punta=lambda j:O[:,3+3*j]+np.einsum('bij,j->bi',G[:,3+3*j],nn(m.p0[m.B[3+3*j]]-m.p0[m.B[2+3*j]])*0.018)
            C=[[O[:,1+3*j],O[:,2+3*j],O[:,3+3*j],punta(j)] for j in range(5)]
            def seg(a,b,c,d):
                t=np.linspace(0,1,7)[None,:,None]; A=a[:,None]+(b-a)[:,None]*t; B=c[:,None]+(d-c)[:,None]*t; return np.linalg.norm(A[:,:,None]-B[:,None],axis=-1).min((1,2))
            z=[]
            for p,q in ((0,1),(1,2),(2,3)):
                for i in (1,2): z.append(np.minimum(0,seg(C[p][i],C[p][i+1],C[q][i],C[q][i+1])-(raggi[p]+raggi[q])*0.93))
            for q in range(4):
                for i in (0,1,2):
                    for k in (1,2): z.append(np.minimum(0,seg(C[4][k],C[4][k+1],C[q][i],C[q][i+1])-(raggi[4]+raggi[q])*0.93))
            o.append(np.stack(z,1)*1000*0.8)
        return np.concatenate(o,1)
    passo=np.array([2e-4]*3+[2e-3]*3+[0.3]*21)
    def pieno(y): x=x0.copy(); x[L]=y*s[L]+x0[L]; return x
    def F(y): return f(pieno(y))[0]
    def Jc(y):
        x=pieno(y); X=np.repeat(x[None],2*len(L),0)
        for i,k in enumerate(L): X[2*i,k]+=passo[k]; X[2*i+1,k]-=passo[k]
        R=f(X); return np.stack([(R[2*i]-R[2*i+1])/(2*passo[k])*s[k] for i,k in enumerate(L)],1)
    r=least_squares(F,np.zeros(len(L)),jac=Jc,max_nfev=giri,x_scale=1.0,loss='linear',method='trf'); x=pieno(r.x)
    if v:
        P=m.pelle(x)[0]; d=np.full(len(P),1.0)
        for c in campi: d=np.minimum(d,c(P))
        for n,q in piani: d=np.minimum(d,P@np.array(n,float)-q)
        print(f'costo {r.cost:.2f} giri {r.nfev} entra {max(0,-d.min())*1000:.1f} mm ({(d<-0.0015).sum()} vertici)', {k:round(float(np.sort(d[m.reg[k]])[:4].mean())*1000,1) for k in contatti}, 'polso', np.round(x[:3]-x0[:3],3), 'gira', np.round(np.degrees(np.linalg.norm(x[3:6]-x0[3:6]))), 'dita', np.round(x[6:]).astype(int).tolist())
    return x

def risolvi(m,x0,campi,contatti,rifinisci=True,**k):
    """Prima la presa, poi una rifinitura che pesa molto di più la pelle dentro l'oggetto."""
    v=k.pop('v',1); x=_risolvi(m,x0,campi,contatti,v=0 if rifinisci else v,**k)
    if not rifinisci: return x
    k2={**k,'sp':.006,'sr':.12,'sa':16,'giri':50,'peso_p':3.0,'soft':.0004}
    return _risolvi(m,x,campi,contatti,v=v,**k2)
L,R=Mano('l'),Mano('r'); BANCO=.7405
def giraY(V,g,c): a=np.radians(g); Q=np.array([[np.cos(a),0,np.sin(a)],[0,1,0],[-np.sin(a),0,np.cos(a)]]); return (V-c)@Q.T+c
OUT={}
SOLO=sys.argv[1:]
def fai(n,f):
    if SOLO and n not in SOLO: return
    print('==',n); f(n)
# --- tastiera
TX={'l':[-.969,-.988,-1.007,-1.026],'r':[-.912,-.893,-.874,-.855]}; RIGHE={'alto':(1.815,-.0055),'casa':(1.834,0),'basso':(1.853,.0095)}
Y=float('nan'); SU=.0071  # SU: TASTI_SU di postazione.py
def tastiera(n):
    V,F=nodo('FissoV',taglia=((-1.08,.735,1.74),(-.60,.80,1.93))); X=[]; g=np.radians(3.5); Nt=np.array([0,np.cos(g),np.sin(g)]); PT=((0,1,0),BANCO),(tuple(Nt),float(Nt@[0,.7572+SU,1.835]))
    for m in (L,R):
        s=1 if m.l=='r' else -1; tx=TX[m.l]
        x0=m.pos([(tx[1]+tx[2])/2+s*.018,.790+SU,1.984],[-s*.12,-.10,-1],[-s*.10,-1,0],ang([(-6,22,30,12),(-1,26,34,14),(5,24,32,12),(14,20,26,12)],(12,20,0,4,8)))
        P=[(d+'P',(x,Y,1.834),.7) for d,x in zip(DITA,tx)]+[('thumbP',(-.9405+s*.014,Y,1.873),.5)]
        x=risolvi(m,x0,[],{**{d+'P':1 for d in DITA},'thumbP':.8},piani=PT,punti=P,sp=.008,sr=.1,sa=12)
        OUT['casa_'+m.l]=x; X.append((m,x))
        for j,d in enumerate(DITA):
            for r,(z,dx) in RIGHE.items():
                fissa=[i for i in range(27) if not 6+4*j<=i<10+4*j]
                k=risolvi(m,x,[],{d+'P':2},piani=PT,punti=[(d+'P',(tx[j]+dx,Y,z),1.2)],sa=40,fissa=fissa,v=0,peso_p=.6,vicini=False,soft=.003,rifinisci=False); OUT[f'tasto_{m.l}_{j}_{r}']=k[6+4*j:10+4*j]; print(m.l,d,r,np.round(k[6+4*j:10+4*j]).astype(int),end=' ; ')
        print()
def topo(n):
    V,F=nodo('banco_Topo'); C=Campo(V,F)
    x0=R.pos([-.458,.782,1.938],[-.10,-.06,-1],[.12,-1,-.05],ang([(14,26,8),(14,28,8),(22,34,14),(26,38,16)],(26,16,0,8,12)))
    x=risolvi(R,x0,[C],{'index3':1,'middle3':1,'index2':.3,'middle2':.3,'thumb3':1,'palmo':.6,'ring3':.7,'pinky3':.8},piani=[((0,1,0),.7434)],punti=[('index3',(-.494,.776,1.797),.25),('middle3',(-.470,.776,1.795),.25),('thumb3',(-.514,.756,1.842),.6),('pinky3',(-.440,.754,1.838),.3)],sp=.015,sr=.2,sa=16)
    OUT[n]=x
def riposo(n):
    x0=L.pos([-1.135,.768,2.020],[.22,-.08,-1],[-.10,-1,0],ang([(12,22,10),(14,24,12),(16,28,14),(18,30,16)],(10,16,0,6,10)))
    x=risolvi(L,x0,[],{'index3':1,'middle3':1,'ring3':1,'pinky3':1,'thumb3':.6,'tallone':.5},piani=[((0,1,0),BANCO)],sp=.01,sr=.12,sa=12); OUT[n]=x
def tazza(n):
    V,F=nodo('tazza_Tazza'); V=giraY(V,40,np.array([-.26,.74,1.935])); C=Campo(V,F,.001)
    M={}
    for k,(polso,dita,palmo,a,t) in {'a':([-.150,.785,2.02],[-.10,.08,-1],[-1,-.12,.05],[(40,85,45),(48,85,45),(52,80,40),(56,75,40)],(10,-10,0,15,20))}.items():
        x0=R.pos(polso,dita,palmo,ang(a,t))
        x=risolvi(R,x0,[C],{'index2':1,'index3':.6,'middle2':1,'middle3':.6,'ring2':.5,'thumb3':1.2},piani=[((0,1,0),BANCO)],punti=[('thumb3',(-.197,.824,1.940),.5)],sp=.03,sr=.4,sa=30); OUT[n]=x; M[k]=x
def cornetta(n):
    """In piedi nella culla: la mano arriva di fianco, pollice in alto, e le dita passano dietro l'impugnatura."""
    V,F=nodo('telefono_Cornetta'); C=Campo(V,F,.0008,.05); g=(V.min(0)+V.max(0))/2; y=np.radians(-6); i=np.radians(62)
    asse=np.array([-np.sin(y)*np.cos(i),np.sin(i),-np.cos(y)*np.cos(i)]); dorso=np.array([np.sin(y)*np.sin(i),np.cos(i),np.cos(y)*np.sin(i)]); lato=np.cross(asse,dorso)  # lato: verso sinistra di chi guarda
    if lato[0]>0: lato=-lato
    culla=[(tuple(dorso),float((V@dorso).min()-.0055))]; meglio=None
    for gr in (-10,5,20):  # la cornetta sta nell'incavo tra pollice e indice: dita sul lato sinistro, pollice sul destro
        a=np.radians(gr); fuori=np.cos(a)*lato+np.sin(a)*dorso; dita=np.cos(a)*-dorso+np.sin(a)*lato
        x0=L.pos(g+fuori*.024-dita*.100-asse*.006,dita,-fuori,ang([(10,34,16),(12,36,18),(16,36,18),(20,36,18)],(30,10,0,8,10)))
        q=lambda l,z,h: tuple(g+lato*l+asse*h+dorso*z)
        x=risolvi(L,x0,[C],{'index3':1,'middle3':1,'ring3':.8,'pinky3':.4,'thumb3':1},piani=culla,punti=[('thumb3',q(-.0165,-.001,.012),.4),('index3',q(.016,-.006,.020),.3),('middle3',q(.016,-.006,0),.3)],sp=.02,sr=.3,sa=26,giri=90); P=L.pelle(x)[0]; e=max(0,-C(P).min(),-(P@dorso-culla[0][1]).min()); print('palmo',gr,'entra',round(e*1000,1))
        if meglio is None or e<meglio[0]-.0005: meglio=(e,x)
    OUT[n]=meglio[1]; OUT['cornetta_base']=meglio[1].copy()

def ruota(V,h,k,c0,c1):
    """Porta la direzione h su k con la rotazione minima, il centro da c0 a c1 (come disponiPenna nel gioco)."""
    v=np.cross(h,k); w=1+h@k; Q=Ro.from_quat(nn(np.array([*v,w]))).as_matrix(); return (V-c0)@Q.T+c1,Q
def indietro(x,Q,c0,c1):
    y=x.copy(); y[:3]=Q.T@(x[:3]-c1)+c0; y[3:6]=Ro.from_matrix(Q.T@Ro.from_rotvec(x[3:6]).as_matrix()).as_rotvec(); return y
PENNA=(np.array([-.167,.7535,1.75]),np.array([np.cos(1.082),0,-np.sin(1.082)])); FOGLIO=.7489
def penna_scrive(n):
    V,F=nodo('banco_Penna'); k=nn(np.array([.42,.80,.30])); tip=np.array([-.20,FOGLIO+.0005,1.80]); c1=tip+k*.071; W,Q=ruota(V,PENNA[1],k,PENNA[0],c1); C=Campo(W,F,.0008,.05)
    g=tip+k*.030; x0=R.pos(tip+[.085,.040,.088],[-.52,-.12,-.84],[-.78,-.60,.10],ang([(0,42,48,14),(0,46,62,26),(2,50,72,36),(8,52,72,36)],(38,6,0,12,18)))
    x=risolvi(R,x0,[C],{'index3':1,'thumb3':1,'fianco_medio':1,'pinkyP':.4,'fianco_indice':0},piani=[((0,1,0),FOGLIO)],punti=[('index3',g+[-.001,.007,-.004],.5),('thumb3',g+[-.006,.002,.005],.5),('fianco_medio',g+[.002,-.008,-.002],.4)],sp=.02,sr=.35,sa=24,giri=90)
    OUT[n]=indietro(x,Q,PENNA[0],c1)
def penna_presa(n):
    V,F=nodo('banco_Penna'); C=Campo(V,F,.0008,.05); c,a=PENNA; g=c-a*.012; m=np.array([-.88,0,-.47])
    x0=R.pos(g+[.055,.075,.095],[-.48,-.52,-.70],[-.10,-.75,.62],ang([(0,38,34,14),(0,40,38,16),(4,42,50,24),(10,42,54,26)],(40,8,0,10,12)))
    x=risolvi(R,x0,[C],{'indexP':1,'middleP':1,'thumbP':1},piani=[((0,1,0),FOGLIO)],punti=[('indexP',g-a*.010*-1+m*.010+[0,.004,0],.6),('middleP',g-a*.010+m*.010+[0,.004,0],.6),('thumbP',g-m*.010+[0,.004,0],.6)],sp=.02,sr=.35,sa=22,giri=90)
    OUT[n]=x
def fischietto(n):
    V,F=nodo('fischietto_Fischietto',taglia=((-.010,.73,1.465),(.065,.78,1.535))); C=Campo(V,F,.001,.05); g=np.array([.044,.752,1.493]); a=nn(np.array([.92,0,-.39])); m=np.array([.39,0,.92])
    x0=R.pos(g+[.050,.098,.088],[-.40,-.62,-.66],[-.20,-.66,.70],ang([(0,40,34,14),(0,40,30,14),(4,40,34,16),(10,38,36,18)],(42,8,0,14,16)))
    x=risolvi(R,x0,[C],{'indexP':1,'thumbP':1,'middleP':.5},piani=[((0,1,0),BANCO)],punti=[('indexP',g-m*.012+[0,.004,0],.6),('thumbP',g+m*.012+[0,.004,0],.6)],sp=.02,sr=.35,sa=22,giri=90)
    OUT[n]=x
def cuffie(n):
    """Il padiglione destro, preso dall'alto: il palmo sulla scocca, il pollice davanti e le dita dietro."""
    V,F=nodo('cuffie_Cuffie'); C=Campo(V,F,.0012,.05); g=np.radians(-20); fuori=np.array([np.cos(g),0,-np.sin(g)]); c=np.array([.080,.7765,1.740])+fuori*.074
    via=np.array([np.sin(-g),0,-np.cos(g)]); dita=nn(via*.95+[0,-.22,0]); su=np.array([0,1,0])  # via: verso l'archetto
    x0=R.pos(c+su*.060-via*.082+fuori*.042,dita,nn(-su-fuori*.30),ang([(4,44,46,20),(2,48,48,20),(4,54,50,22),(8,58,50,22)],(36,10,0,14,18)))
    x=risolvi(R,x0,[C],{'index3':1,'middle3':1,'thumb3':1},piani=[((0,1,0),BANCO)],punti=[('index3',c+via*.036+fuori*.000+su*.006,.5),('middle3',c+via*.036+fuori*.018,.3),('thumb3',c-via*.036+fuori*.006+su*.004,.4)],sp=.025,sr=.35,sa=24,giri=90)
    OUT[n]=x
MAC=lambda: Campo(*nodo('caffe_Macchina',taglia=((-3.80,.89,4.0),(-3.60,1.16,4.30))),.002,.05)
def leva(n):
    V,F=nodo('caffe_Leva'); C=Campo(V,F,.0015,.05); M=MAC(); q=V[(V[:,0]<-3.775)&(V[:,2]<4.185)&(V[:,2]>4.14)]; g=q.mean(0)
    x0=R.pos(g+[-.040,-.018,-.112],[.22,-.02,.97],[.94,-.12,-.22],ang([(-2,32,58,26),(0,42,66,30),(3,48,68,32),(8,50,68,32)],(20,12,0,14,14)))
    x=risolvi(R,x0,[C,M],{'fianco_indice':1,'thumb3':1},punti=[('thumb3',g+[-.004,.011,-.002],.5)],sp=.025,sr=.3,sa=22,giri=90)
    OUT[n]=x
def cialda(n):
    V,F=nodo('caffe_Cialda'); C=Campo(V,F,.001,.05); g=np.array([-3.605,.913,4.05]); m=np.array([.75,0,.66]); t=np.array([-.66,0,.75])
    x0=L.pos(g+[.030,.115,-.070],[-.12,-.76,.62],[-.42,-.52,-.72],ang([(0,34,34,14),(0,36,32,14),(4,38,34,16),(10,38,36,18)],(42,6,0,10,14)))
    x=risolvi(L,x0,[C],{'indexP':1,'middleP':1,'thumbP':1},piani=[((0,1,0),.895)],punti=[('indexP',g+m*.021-t*.009*-1,.6),('middleP',g+m*.021-t*.010,.6),('thumbP',g-m*.021,.6)],sp=.02,sr=.35,sa=22,giri=90)
    OUT[n]=x
def tazzina(n):
    V,F=nodo('caffe_Tazzina'); C=Campo(V,F,.0012,.05); M=MAC(); g=np.array([-3.72,.976,4.13])
    x0=R.pos(g+[-.062,.015,-.105],[.22,-.10,.96],[.95,-.05,-.20],ang([(0,34,38,16),(0,38,42,18),(4,44,50,22),(10,48,54,24)],(34,8,0,8,12)))
    x=risolvi(R,x0,[C,M],{'index3':1,'middle3':1,'ring3':.6,'thumb3':1},punti=[('thumb3',g+[.004,.004,-.034],.4)],sp=.025,sr=.35,sa=24,giri=90)
    OUT[n]=x
def riposo_r(n):
    x0=R.pos([-.685,.768,1.985],[-.22,-.08,-1],[.10,-1,0],ang([(12,22,10),(14,24,12),(16,28,14),(18,30,16)],(10,16,0,6,10)))
    OUT[n]=risolvi(R,x0,[],{'index3':1,'middle3':1,'ring3':1,'pinky3':1,'thumb3':.6,'tallone':.5},piani=[((0,1,0),BANCO)],sp=.01,sr=.12,sa=12)
def lava(n):
    a=ang([(10,14,8),(10,14,8),(12,16,8),(14,18,10)],(6,10,0,2,4)); xl=L.pos([.034,0,0],[-.10,-.20,1],[-1,-.18,-.10],a); P=L.pelle(xl)[0]; C=Campo(P,L.F,.002,.03)
    x0=R.pos([-.036,.004,.004],[.10,-.20,1],[1,-.18,.10],a); x=risolvi(R,x0,[C],{'palmo':1,'middle3':.5},sp=.02,sr=.12,sa=5)
    OUT['lava_l'],OUT['lava_r']=xl,x
TUTTE=(tastiera,topo,riposo,riposo_r,tazza,cornetta,penna_scrive,penna_presa,fischietto,cuffie,leva,cialda,tazzina,lava)
LAT={'topo':'r','riposo':'l','riposo_r':'r','tazza':'r','cornetta':'l','cornetta_base':'l','penna_scrive':'r','penna_presa':'r','fischietto':'r','cuffie':'r','leva':'r','cialda':'l','tazzina':'r','casa_l':'l','casa_r':'r','lava_l':'l','lava_r':'r'}
def salva():
    dove=REPO+'data/prese.json'; J=json.load(open(dove)) if os.path.exists(dove) else {'prese':{},'tasti':{},'pad':{}}; r=lambda v,n:[round(float(x),n) for x in v]
    for k,v in OUT.items():
        if k.startswith('tasto'): J['tasti'][k[6:]]=r(v,1)
        else: J['prese'][k]={'l':LAT[k],'p':r(v[:3],4),'q':r(Ro.from_rotvec(v[3:6]).as_quat(),4),'a':r(v[6:],1)}
    for m in (L,R):
        for d in ('index','middle','thumb'):
            i=m.reg[d+'P']; c=m.p0[d+'_03']; u=nn(c-m.p0[d+'_02']); giu=nn(np.cross(m.chiude,m.T)) if d=='thumb' else m.N0; w=(m.V[i]-c)@u*.6+(m.V[i]-c)@giu; J['pad'][f'{d}_{m.l}']=r(m.V[i[np.argsort(-w)[:6]]].mean(0)-c,4)
    json.dump(J,open(dove,'w'),separators=(',',':'))
if __name__=='__main__':
    for f in TUTTE: fai(f.__name__,f)
    salva()
