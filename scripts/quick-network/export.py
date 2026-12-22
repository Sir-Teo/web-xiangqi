"""python3 export.py trained.f quick.raw full.raw

Writes the trained weights as an ordinary Pikafish network, so the shipped engine loads it as it
is: the threat inputs are zero and each king bucket repeats the same weights, which is why the
packed file is small though the engine unpacks it to the usual size."""
import numpy as np,sys,struct
src,raw,ref=sys.argv[1:4]
f=open(src,'rb');nb=struct.unpack('<i',f.read(4))[0];r=lambda n:np.frombuffer(f.read(4*n),'<f4')
E=r(nb*689*1024).reshape(nb,-1);bias=r(1024);st=r(32*(32768+32+2048+32+128+16)).reshape(32,-1)
q=lambda x,s,l,t:np.clip(np.rint(x*s),-l,l).astype(t)
d=open(ref,'rb').read(300)
with open(raw,'wb') as o:
    desc=b'Piece-square network distilled from the Pikafish network'
    n=struct.unpack('<I',d[8:12])[0]
    o.write(d[:8]+struct.pack('<I',len(desc))+desc+d[12+n:292+4]); o.write(q(bias,255,32767,'<i2').tobytes())
    o.write(bytes(45547*1024)); e=q(E,255,127,'i1')
    for b in range(24): o.write(e[0 if nb==1 else b//6 if nb==4 else b].tobytes())
    ref=open(ref,'rb').read(); base=292+4+2048+(45547+16536)*1024
    for s in range(32):
        o.write(ref[base+s*35208:base+s*35208+4]); x=st[s];p=0
        for n,sc,l,t in((32768,128,127,'i1'),(32,16384,2**31-1,'<i4'),(2048,64,127,'i1'),(32,8192,2**31-1,'<i4'),(128,128,127,'i1'),(1,16384,2**31-1,'<i4')):
            v=q(x[p:p+n].astype('f8'),sc,l,t).tobytes();p+=n
            if t=='i1':w=v
            else:o.write(v+w) if n!=1 else o.write(v+w)
