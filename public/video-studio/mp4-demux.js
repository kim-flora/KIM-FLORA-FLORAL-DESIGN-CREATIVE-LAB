// Reads the video track of an MP4/MOV (ISO BMFF) file so export can decode every
// frame with WebCodecs. Returns null when the file is not ISO BMFF or the codec
// is not one we can describe; the caller then falls back to seeking.

function boxes(dv, start, end){
  const out=[]; let p=start;
  while(p+8<=end){
    let size=dv.getUint32(p), hdr=8; const type=String.fromCharCode(dv.getUint8(p+4),dv.getUint8(p+5),dv.getUint8(p+6),dv.getUint8(p+7));
    if(size===1){ size=Number(dv.getBigUint64(p+8)); hdr=16; } else if(size===0) size=end-p;
    if(size<hdr||p+size>end) break;
    out.push({type,start:p,body:p+hdr,end:p+size}); p+=size;
  }
  return out;
}
const child=(dv,b,type)=>boxes(dv,b.body,b.end).find(x=>x.type===type);
const path=(dv,b,...types)=>types.reduce((x,t)=>x&&child(dv,x,t),b);
const hex2=v=>v.toString(16).padStart(2,'0');

function avcCodec(dv,avcC){ return 'avc1.'+hex2(dv.getUint8(avcC.body+1))+hex2(dv.getUint8(avcC.body+2))+hex2(dv.getUint8(avcC.body+3)); }
function hevcCodec(dv,hvcC,type){
  const p=hvcC.body, b1=dv.getUint8(p+1), space=['','A','B','C'][b1>>6], tier=(b1>>5)&1, idc=b1&31;
  let compat=dv.getUint32(p+2), rev=0; for(let i=0;i<32;i++){ rev=(rev<<1)|(compat&1); compat>>>=1; } rev>>>=0;
  const level=dv.getUint8(p+12), cons=[]; for(let i=0;i<6;i++) cons.push(dv.getUint8(p+6+i));
  while(cons.length&&cons[cons.length-1]===0) cons.pop();
  return `${type}.${space}${idc}.${rev.toString(16)}.${tier?'H':'L'}${level}${cons.length?'.'+cons.map(v=>v.toString(16)).join('.'):''}`;
}

export async function demuxVideo(blob){
  if(blob.size>1.5e9) return null;
  const buf=await blob.arrayBuffer(), dv=new DataView(buf), top=boxes(dv,0,buf.byteLength);
  const moov=top.find(b=>b.type==='moov'); if(!moov) return null;
  for(const trak of boxes(dv,moov.body,moov.end).filter(b=>b.type==='trak')){
    const mdia=child(dv,trak,'mdia'), hdlr=mdia&&child(dv,mdia,'hdlr');
    if(!hdlr||String.fromCharCode(...new Uint8Array(buf,hdlr.body+8,4))!=='vide') continue;
    const mdhd=child(dv,mdia,'mdhd'), v=dv.getUint8(mdhd.body), timescale=dv.getUint32(mdhd.body+(v?20:12));
    const tkhd=child(dv,trak,'tkhd'), tv=dv.getUint8(tkhd.body), mo=tkhd.body+(tv?52:40);
    const a=dv.getInt32(mo)/65536, bm=dv.getInt32(mo+4)/65536;
    const rotation=((Math.round(Math.atan2(bm,a)*180/Math.PI)%360)+360)%360;
    const stbl=path(dv,mdia,'minf','stbl'); if(!stbl) return null;
    const stsd=child(dv,stbl,'stsd'), entry=boxes(dv,stsd.body+8,stsd.end)[0]; if(!entry) return null;
    const codedWidth=dv.getUint16(entry.body+24), codedHeight=dv.getUint16(entry.body+26);
    const inner=boxes(dv,entry.body+78,entry.end);
    let codec, desc;
    if(entry.type==='avc1'||entry.type==='avc3'){ const c=inner.find(x=>x.type==='avcC'); if(!c) return null; codec=avcCodec(dv,c); desc=new Uint8Array(buf.slice(c.body,c.end)); }
    else if(entry.type==='hvc1'||entry.type==='hev1'){ const c=inner.find(x=>x.type==='hvcC'); if(!c) return null; codec=hevcCodec(dv,c,entry.type); desc=new Uint8Array(buf.slice(c.body,c.end)); }
    else return null;
    // Sample tables
    const tab=t=>child(dv,stbl,t);
    const stsz=tab('stsz'), fixed=dv.getUint32(stsz.body+4), n=dv.getUint32(stsz.body+8);
    const sizes=new Uint32Array(n); for(let i=0;i<n;i++) sizes[i]=fixed||dv.getUint32(stsz.body+12+i*4);
    const stco=tab('stco'), co64=tab('co64'), chunkOffsets=[];
    if(stco){ const c=dv.getUint32(stco.body+4); for(let i=0;i<c;i++) chunkOffsets.push(dv.getUint32(stco.body+8+i*4)); }
    else if(co64){ const c=dv.getUint32(co64.body+4); for(let i=0;i<c;i++) chunkOffsets.push(Number(dv.getBigUint64(co64.body+8+i*8))); }
    const stsc=tab('stsc'), sc=dv.getUint32(stsc.body+4), runs=[];
    for(let i=0;i<sc;i++) runs.push([dv.getUint32(stsc.body+8+i*12),dv.getUint32(stsc.body+12+i*12)]);
    const offsets=new Float64Array(n); let s=0;
    for(let ci=0;ci<chunkOffsets.length&&s<n;ci++){
      let per=0; for(const [first,count] of runs) if(first-1<=ci) per=count;
      let off=chunkOffsets[ci]; for(let j=0;j<per&&s<n;j++){ offsets[s]=off; off+=sizes[s]; s++; }
    }
    const stts=tab('stts'), dts=new Float64Array(n); { const c=dv.getUint32(stts.body+4); let i=0,t=0; for(let e=0;e<c;e++){ const cnt=dv.getUint32(stts.body+8+e*8), d=dv.getUint32(stts.body+12+e*8); for(let j=0;j<cnt&&i<n;j++){ dts[i++]=t; t+=d; } } }
    const cts=Float64Array.from(dts), ctts=tab('ctts');
    if(ctts){ const ver=dv.getUint8(ctts.body), c=dv.getUint32(ctts.body+4); let i=0; for(let e=0;e<c;e++){ const cnt=dv.getUint32(ctts.body+8+e*8), raw=ver?dv.getInt32(ctts.body+12+e*8):dv.getUint32(ctts.body+12+e*8); for(let j=0;j<cnt&&i<n;j++) cts[i++]+=raw; } }
    const stss=tab('stss'), key=new Uint8Array(n);
    if(stss){ const c=dv.getUint32(stss.body+4); for(let i=0;i<c;i++){ const k=dv.getUint32(stss.body+8+i*4)-1; if(k<n) key[k]=1; } } else key.fill(1);
    // Edit list: presentation time = cts - mediaTime + emptyEdit (what <video> shows).
    let shift=0; const elst=path(dv,trak,'edts','elst');
    if(elst){
      const ver=dv.getUint8(elst.body), c=dv.getUint32(elst.body+4), mvTs=movieTimescale(dv,moov); let p=elst.body+8, empty=0;
      for(let e=0;e<c;e++){
        const dur=ver?Number(dv.getBigUint64(p)):dv.getUint32(p), mt=ver?Number(dv.getBigInt64(p+8)):dv.getInt32(p+4); p+=ver?20:12;
        if(mt===-1){ empty+=dur/mvTs*timescale; continue; }
        shift=empty-mt; break;
      }
    }
    const samples=[]; for(let i=0;i<n;i++) samples.push({offset:offsets[i],size:sizes[i],dts:dts[i],pts:(cts[i]+shift)/timescale,key:!!key[i]});
    const config={codec,description:desc,codedWidth,codedHeight,optimizeForLatency:false};
    let supported=false; try{ supported=(await VideoDecoder.isConfigSupported(config)).supported; }catch{}
    if(!supported) return null;
    return {buf,config,samples,rotation,timescale};
  }
  return null;
}
function movieTimescale(dv,moov){ const mv=child(dv,moov,'mvhd'), v=dv.getUint8(mv.body); return dv.getUint32(mv.body+(v?20:12)); }

// Pull-style frame reader: frameAt(t) returns the latest decoded frame whose
// time is not after t (what a <video> element shows), decoding forward on demand.
export class DecodeReader {
  constructor(track, from, signal){
    this.track=track; this.signal=signal; this.mode='decode'; this.q=[]; this.cur=null; this.err=null; this.flushed=false; this.done=false;
    const S=track.samples; let start=0;
    for(let i=0;i<S.length;i++){ if(S[i].key&&S[i].pts<=from+1e-6) start=i; if(S[i].pts>from+5) break; }
    this.i=start;
    this.dec=new VideoDecoder({output:f=>this.q.push(f), error:e=>this.err=e});
    this.dec.configure(track.config);
  }
  async pump(){
    const S=this.track.samples, buf=this.track.buf;
    if(this.i>=S.length){ if(!this.flushed){ this.flushed=true; await this.dec.flush(); } else this.done=true; return; }
    for(let n=0;n<4&&this.i<S.length;n++,this.i++){
      const s=S[this.i];
      this.dec.decode(new EncodedVideoChunk({type:s.key?'key':'delta',timestamp:Math.round(s.pts*1e6),data:new Uint8Array(buf,s.offset,s.size)}));
    }
    // Let the decoder catch up before asking for more.
    let spins=0; while(this.dec.decodeQueueSize>0&&spins++<500) await new Promise(r=>setTimeout(r,1));
    await new Promise(r=>setTimeout(r,0));
  }
  async frameAt(st){
    for(let guard=0;;guard++){
      if(this.signal?.aborted) throw new DOMException('Đã hủy xuất video.','AbortError');
      if(this.err) throw this.err;
      while(this.q.length&&this.q[0].timestamp/1e6<=st+1e-4){ this.cur?.close(); this.cur=this.q.shift(); }
      if(this.q.length||this.done) break;
      if(guard>100000) throw Error('Giải mã video không tiến triển.');
      await this.pump();
    }
    if(!this.cur){ if(!this.q.length) throw Error('Không giải mã được khung nào của clip.'); this.cur=this.q.shift(); }
    return {img:this.cur,w:this.cur.displayWidth,h:this.cur.displayHeight,rot:this.track.rotation};
  }
  close(){ this.cur?.close(); this.cur=null; for(const f of this.q) f.close(); this.q=[]; try{ if(this.dec.state!=='closed') this.dec.close(); }catch{} }
}
