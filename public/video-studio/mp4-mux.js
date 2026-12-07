// Minimal MP4 (ISO BMFF) writer for WebCodecs output.
// Video: H.264 (avcC from the encoder). Audio: AAC (esds) or Opus (dOps).
// The moov box is written before mdat ("fast start") so files play while downloading.

const enc = new TextEncoder();
class Buf {
  constructor(){ this.parts=[]; this.size=0; }
  u8(v){ this.raw(new Uint8Array([v])); }
  u16(v){ const b=new Uint8Array(2); new DataView(b.buffer).setUint16(0,v); this.raw(b); }
  u24(v){ this.raw(new Uint8Array([(v>>16)&255,(v>>8)&255,v&255])); }
  u32(v){ const b=new Uint8Array(4); new DataView(b.buffer).setUint32(0,v>>>0); this.raw(b); }
  i32(v){ const b=new Uint8Array(4); new DataView(b.buffer).setInt32(0,v); this.raw(b); }
  str(s){ this.raw(enc.encode(s)); }
  zeros(n){ this.raw(new Uint8Array(n)); }
  raw(b){ this.parts.push(b); this.size+=b.byteLength; }
  bytes(){ const out=new Uint8Array(this.size); let o=0; for(const p of this.parts){ out.set(p,o); o+=p.byteLength; } return out; }
}
function box(type, ...children){
  const b=new Buf(); const body=children.map(c=>c instanceof Uint8Array?c:c.bytes());
  const size=8+body.reduce((n,c)=>n+c.byteLength,0);
  b.u32(size); b.str(type); body.forEach(c=>b.raw(c)); return b.bytes();
}
function full(type, version, flags, fill){ const b=new Buf(); b.u8(version); b.u24(flags); fill(b); return box(type,b); }
const MATRIX=[0x00010000,0,0,0,0x00010000,0,0,0,0x40000000];

export class Mp4Muxer {
  // video: {width,height,timescale}; audio: {codec:'aac'|'opus', sampleRate, channels} | null
  constructor({video, audio}){
    this.video=video; this.audio=audio;
    this.v={samples:[], config:null}; this.a={samples:[], config:null};
  }
  addVideoChunk(chunk, meta){
    if(meta?.decoderConfig?.description) this.v.config=new Uint8Array(meta.decoderConfig.description instanceof ArrayBuffer?meta.decoderConfig.description:meta.decoderConfig.description.buffer.slice(meta.decoderConfig.description.byteOffset, meta.decoderConfig.description.byteOffset+meta.decoderConfig.description.byteLength));
    const data=new Uint8Array(chunk.byteLength); chunk.copyTo(data);
    this.v.samples.push({data, ts:chunk.timestamp, dur:chunk.duration||0, key:chunk.type==='key'});
  }
  addAudioChunk(chunk, meta){
    if(meta?.decoderConfig?.description) { const d=meta.decoderConfig.description; this.a.config=new Uint8Array(d instanceof ArrayBuffer?d:d.buffer.slice(d.byteOffset,d.byteOffset+d.byteLength)); }
    const data=new Uint8Array(chunk.byteLength); chunk.copyTo(data);
    this.a.samples.push({data, ts:chunk.timestamp, dur:chunk.duration||0, key:true});
  }
  finalize(){
    const V=this.v, A=this.a;
    if(!V.samples.length) throw Error('Không có khung hình video nào được mã hóa.');
    if(!V.config) throw Error('Bộ mã hóa không trả về cấu hình H.264 (avcC).');
    const tracks=[{kind:'video', ...V, timescale:this.video.timescale}];
    if(this.audio && A.samples.length) tracks.push({kind:'audio', ...A, timescale:this.audio.sampleRate});
    // Decode timing: video is constant frame rate in decode order; composition offsets
    // cover encoders that reorder frames.
    for(const t of tracks){
      const ts=t.timescale, toT=us=>Math.round(us*ts/1e6);
      if(t.kind==='video'){
        const delta=Math.round(ts/this.video.fps);
        t.samples.forEach((s,i)=>{ s.dts=i*delta; s.cts=toT(s.ts); s.d=delta; });
        const offs=t.samples.map(s=>s.cts-s.dts), min=Math.min(...offs);
        t.shift=min<0?-min:0; t.samples.forEach((s,i)=>s.off=offs[i]+t.shift);
        t.hasCtts=t.samples.some(s=>s.off!==0);
      } else {
        let acc=0; t.samples.forEach(s=>{ s.dts=acc; s.d=Math.max(1,toT(s.dur)); acc+=s.d; s.off=0; }); t.hasCtts=false; t.shift=0;
      }
      t.duration=t.samples.reduce((n,s)=>n+s.d,0);
    }
    // Interleave samples by decode time (~0.5 s chunks are not needed; one sample per chunk).
    const order=[]; tracks.forEach((t,ti)=>t.samples.forEach(s=>order.push({ti,s,time:s.dts/t.timescale})));
    order.sort((x,y)=>x.time-y.time||x.ti-y.ti);
    const ftyp=box('ftyp',(()=>{const b=new Buf(); b.str('isom'); b.u32(0x200); b.str('isom'); b.str('iso2'); b.str('avc1'); b.str('mp41'); return b;})());
    const mdatSize=8+order.reduce((n,o)=>n+o.s.data.byteLength,0);
    if(mdatSize>0xFFFFFFFF) throw Error('Video vượt 4 GB, hãy giảm thời lượng hoặc bitrate.');
    const build=base=>{ let off=base+8; for(const o of order){ o.s.offset=off; off+=o.s.data.byteLength; } return this.moov(tracks); };
    let moov=build(ftyp.byteLength+0); moov=build(ftyp.byteLength+moov.byteLength);
    const out=new Buf(); out.raw(ftyp); out.raw(moov); out.u32(mdatSize); out.str('mdat');
    for(const o of order) out.raw(o.s.data);
    return new Blob(out.parts,{type:'video/mp4'});
  }
  moov(tracks){
    const movieTs=1000;
    const durMs=Math.max(...tracks.map(t=>Math.round(t.duration*movieTs/t.timescale)));
    const mvhd=full('mvhd',0,0,b=>{ b.u32(0);b.u32(0);b.u32(movieTs);b.u32(durMs);b.u32(0x00010000);b.u16(0x0100);b.zeros(10);MATRIX.forEach(v=>b.u32(v));b.zeros(24);b.u32(tracks.length+1); });
    return box('moov', mvhd, ...tracks.map((t,i)=>this.trak(t,i+1,movieTs)));
  }
  trak(t,id,movieTs){
    const isV=t.kind==='video', durMovie=Math.round(t.duration*movieTs/t.timescale);
    const tkhd=full('tkhd',0,3,b=>{ b.u32(0);b.u32(0);b.u32(id);b.u32(0);b.u32(durMovie);b.zeros(8);b.u16(0);b.u16(isV?0:1);b.u16(isV?0:0x0100);b.u16(0);MATRIX.forEach(v=>b.u32(v));
      b.u32(isV?this.video.width<<16:0); b.u32(isV?this.video.height<<16:0); });
    const kids=[tkhd];
    if(t.shift){ // edit list hides the composition shift so playback starts at 0
      kids.push(box('edts',full('elst',0,0,b=>{ b.u32(1); b.u32(durMovie); b.i32(t.shift); b.u16(1); b.u16(0); })));
    }
    const mdhd=full('mdhd',0,0,b=>{ b.u32(0);b.u32(0);b.u32(t.timescale);b.u32(t.duration);b.u16(0x55c4);b.u16(0); });
    const hdlr=full('hdlr',0,0,b=>{ b.u32(0);b.str(isV?'vide':'soun');b.zeros(12);b.str(isV?'Kim Flora Video\0':'Kim Flora Audio\0'); });
    const xmhd=isV?full('vmhd',0,1,b=>b.zeros(8)):full('smhd',0,0,b=>b.zeros(4));
    const dinf=box('dinf',full('dref',0,0,b=>{ b.u32(1); b.raw(full('url ',0,1,()=>{})); }));
    const stbl=box('stbl', this.stsd(t),
      full('stts',0,0,b=>{ const runs=[]; for(const s of t.samples){ const l=runs[runs.length-1]; if(l&&l[1]===s.d) l[0]++; else runs.push([1,s.d]); } b.u32(runs.length); runs.forEach(([n,d])=>{b.u32(n);b.u32(d);}); }),
      ...(t.hasCtts?[full('ctts',0,0,b=>{ const runs=[]; for(const s of t.samples){ const l=runs[runs.length-1]; if(l&&l[1]===s.off) l[0]++; else runs.push([1,s.off]); } b.u32(runs.length); runs.forEach(([n,o])=>{b.u32(n);b.u32(o);}); })]:[]),
      ...(isV?[full('stss',0,0,b=>{ const k=t.samples.map((s,i)=>s.key?i+1:0).filter(Boolean); b.u32(k.length); k.forEach(v=>b.u32(v)); })]:[]),
      full('stsc',0,0,b=>{ b.u32(1); b.u32(1); b.u32(1); b.u32(1); }),
      full('stsz',0,0,b=>{ b.u32(0); b.u32(t.samples.length); t.samples.forEach(s=>b.u32(s.data.byteLength)); }),
      full('stco',0,0,b=>{ b.u32(t.samples.length); t.samples.forEach(s=>b.u32(s.offset)); }));
    kids.push(box('mdia',mdhd,hdlr,box('minf',xmhd,dinf,stbl)));
    return box('trak',...kids);
  }
  stsd(t){
    if(t.kind==='video'){
      const {width,height}=this.video;
      const avc1=(()=>{ const b=new Buf(); b.zeros(6); b.u16(1); b.zeros(16); b.u16(width); b.u16(height); b.u32(0x00480000); b.u32(0x00480000); b.u32(0); b.u16(1);
        const name='Kim Flora H.264'; b.u8(name.length); b.str(name); b.zeros(31-name.length); b.u16(0x18); b.u16(0xffff);
        b.raw(box('avcC',t.config));
        return box('avc1',b); })();
      return full('stsd',0,0,b=>{ b.u32(1); b.raw(avc1); });
    }
    const {sampleRate,channels,codec}=this.audio;
    const entry=(type,extra)=>{ const b=new Buf(); b.zeros(6); b.u16(1); b.zeros(8); b.u16(channels); b.u16(16); b.zeros(4); b.u32(sampleRate<<16); b.raw(extra); return box(type,b); };
    let sample;
    if(codec==='aac'){
      const asc=t.config||ascFor(sampleRate,channels);
      const es=new Buf();
      // ES_Descriptor > DecoderConfigDescriptor > DecoderSpecificInfo, then SLConfig
      const dsi=desc(5,asc), dcd=desc(4,cat(new Uint8Array([0x40,0x15,0,0,0]),u32b(192000),u32b(128000),dsi)), sl=desc(6,new Uint8Array([2]));
      es.raw(desc(3,cat(new Uint8Array([0,1,0]),dcd,sl)));
      sample=entry('mp4a',full('esds',0,0,b=>b.raw(es.bytes())));
    } else {
      // dOps from the OpusHead the encoder reports (or sane defaults).
      let preSkip=312, inRate=sampleRate;
      const h=t.config; if(h&&h.byteLength>=19&&String.fromCharCode(...h.slice(0,8))==='OpusHead'){ const dv=new DataView(h.buffer,h.byteOffset); preSkip=dv.getUint16(10,true); inRate=dv.getUint32(12,true); }
      const d=new Buf(); d.u8(0); d.u8(channels); d.u16(preSkip); d.u32(inRate); d.u16(0); d.u8(0);
      sample=entry('Opus',box('dOps',d));
    }
    return full('stsd',0,0,b=>{ b.u32(1); b.raw(sample); });
  }
}
function cat(...a){ const n=a.reduce((s,x)=>s+x.byteLength,0), o=new Uint8Array(n); let p=0; for(const x of a){o.set(x,p);p+=x.byteLength;} return o; }
function u32b(v){ const b=new Uint8Array(4); new DataView(b.buffer).setUint32(0,v); return b; }
function desc(tag,payload){ const n=payload.byteLength; return cat(new Uint8Array([tag,0x80|((n>>21)&127),0x80|((n>>14)&127),0x80|((n>>7)&127),n&127]),payload); }
function ascFor(rate,ch){
  const idx=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000].indexOf(rate);
  const v=(2<<11)|((idx<0?3:idx)<<7)|(ch<<3); return new Uint8Array([v>>8,v&255]);
}
