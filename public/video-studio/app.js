// Kim Flora Video Studio — editor UI. Loaded on demand when the tab opens.
import * as Store from './store.js';
import { boxOf, Compositor, Player, newProject, newClip, segments, duration, clipLength, splitClip, uid, outputSize, sourceTime, transitions, geoAt, motionPresets, keyFields } from './engine.js';
import { newText, textTemplates, applyTemplate, textAnimations, usesAccent, fontNames, textBox } from './text-fx.js';
import { builtInPresets, ColorRenderer, newKey, sourceMatrix, emptyAdjust, emptyColor, effectiveSettings, sliderKeys, sliderLabels, hslRanges, toneKeys, colorKeys, detailKeys, effectKeys, beautyKeys } from './color.js';
import { Faces, faceState, onFaceState } from './beauty.js';
import { exportVideo, exportPlan, checkSupport, captureFrame, forgetMedia } from './export.js';
import { autoTone } from '/floral-adjust.js';
import { Assets, newWheel, newSticker, newDoodle, newOutro, newAdjust, newPip, pipAnims, stickerAnims, stickerMoves, applyMove, builtinStickers, builtinGroups, builtinCanvas, overlayMedia, overlayBox } from './overlays.js';
import { denoisedNow, denoiseProgress, denoiseStep } from './audio-fx.js';
import { Subjects, FPS as MASK_FPS } from './subject.js';
import { maskKinds, newMask, maskOn, strokeMask, blendModes } from './mask.js';
import { analyzeMedia, planEdit, parseCommand, contourFromFrame, fallbackFrame, defaultAutoParams, autoThemes, autoStyles, autoLooks, AUTO_VERSION } from './autoedit.js';

const $=(sel,el=document)=>el.querySelector(sel), $$=(sel,el=document)=>[...el.querySelectorAll(sel)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>{ t=Math.max(0,t||0); const m=Math.floor(t/60), s=t-m*60; return `${String(m).padStart(2,'0')}:${s.toFixed(2).padStart(5,'0')}`; };
const fmtSize=b=>b>1e9?(b/1e9).toFixed(2)+' GB':b>1e6?(b/1e6).toFixed(1)+' MB':Math.round(b/1e3)+' KB';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const quickSliders=['light','contrast','highlights','shadows','temp','vibrance','vignette','letterbox'];
const LAST='kim-flora-video-studio-last';

export async function mount(root){
  const app=new VideoStudio(root); await app.init(); return app;
}

class VideoStudio {
  constructor(root){
    this.root=root; this.media=new Map(); this.sel=null; this.undo=[]; this.redo=[]; this.snap=null;
    this.saveTimer=0; this.saving=Promise.resolve(); this.dirty=false; this.pps=60; this.hslKey='orange'; this.curveCh='master';
    this.customPresets=[]; this.colorClip=null; this.adjTab='light'; this.lib='media'; this.ctab='clip'; this.ptab='basic'; this.exportOpen=false; this.mode='quick'; this.exportJob=null; this.picking=false;
  }
  get presets(){ return [...builtInPresets, ...this.customPresets]; }

  // ---------- setup ----------
  async init(){
    this.root.innerHTML=TEMPLATE;
    this.el=$('.vs',this.root);
    try{ this.mode=localStorage.getItem('kim-flora-video-mode')||'quick'; }catch{}
    this.snapOn=true; try{ this.snapOn=localStorage.getItem('kim-flora-video-snap')!=='0'; }catch{}
    this.el.dataset.mode=this.mode;
    this.canvas=$('#vsCanvas',this.root);
    try{ this.compositor=new Compositor(); }
    catch(e){ this.fatal(e.message); return; }
    this.player=new Player({canvas:this.canvas, compositor:this.compositor, getProject:()=>this.project, getMedia:id=>this.media.get(id),
      onTime:t=>this.onTime(t), onState:p=>{ if(p&&this.drawing){ this.drawing=false; this.canvas.classList.remove('drawing'); } $('#vsPlay',this.root).textContent=p?'❚❚':'▶'; $('#vsPlay',this.root).setAttribute('aria-label',p?'Tạm dừng':'Phát'); if(!p&&this.sel?.type==='overlay') this.renderInspector(); }});
    this.player.afterDraw=(ctx,W,H)=>this.drawSelection(ctx,W,H);
    this.bind();
    document.fonts?.addEventListener?.('loadingdone',()=>{ if(!this.player.playing) this.player.draw(); });
    this.customPresets=await Store.listPresets().catch(()=>[]);
    this.compositor.presets=this.presets;
    this.compositor.assets=new Assets(id=>this.media.get(id),()=>{ if(!this.player.playing) this.player.draw(); });
    this.subjects=new Subjects(id=>this.media.get(id),()=>{ if(!this.player.playing) this.player.draw(); });
    this.compositor.masks=(id,st)=>this.subjects.mask(id,st);
    this.compositor.faces=new Faces(()=>{ if(!this.player.playing) this.player.draw(); });
    onFaceState(()=>{ if(this.sel?.type==='clip'&&this.ctab==='color') this.renderInspector(); });
    let id; try{ id=localStorage.getItem(LAST); }catch{}
    const list=await Store.listProjects().catch(e=>{ this.toast('Không mở được kho dự án video: '+e.message,'error'); return []; });
    const p=list.find(x=>x.id===id)||list[0];
    if(p) await this.open(p); else await this.open(newProject('Video '+new Date().toLocaleDateString('vi-VN')), true);
    Store.requestPersist();
    checkSupport().then(s=>this.support=s).then(()=>this.renderSupport());
  }
  fatal(msg){ this.root.innerHTML=`<div class="vs-fatal"><h2 class="font-editorial">Chỉnh sửa video</h2><p>${esc(msg)}</p><p>Hãy dùng Chrome hoặc Edge bản mới trên máy tính.</p></div>`; }

  async open(p, isNew=false){
    await this.flush();
    this.player?.dispose?.();
    for(const m of this.media.values()) if(m.url) URL.revokeObjectURL(m.url);
    this.media.clear();
    p.overlays??=[]; this.project=p; this.baseRev=isNew?undefined:p.rev; this.compositor.assets?.clear(); this.undo=[]; this.redo=[]; this.sel=null; this.result=null;
    for(const id of p.mediaIds){
      const rec=await Store.getMedia(id).catch(()=>null);
      if(rec?.blob) this.media.set(id,{...rec,url:URL.createObjectURL(rec.blob)});
      else this.media.set(id,{id,name:rec?.name||'Tệp đã mất',type:rec?.type||'video',missing:true});
    }
    try{ localStorage.setItem(LAST,p.id); }catch{}
    if(isNew) await this.save();
    this.resizeCanvas(); this.player.t=0; this.fitZoom(); this.renderAll(); this.player.seek(0);
    this.refreshProjects();
  }
  async refreshProjects(){
    const list=await Store.listProjects().catch(()=>[]);
    $('#vsProject',this.root).innerHTML=list.map(p=>`<option value="${esc(p.id)}" ${p.id===this.project.id?'selected':''}>${esc(p.name)}</option>`).join('');
  }

  // ---------- history & saving ----------
  begin(){ this.snap??=JSON.stringify(this.project); }
  commit(render=true){
    if(this.snap&&this.snap!==JSON.stringify(this.project)){ this.undo.push(this.snap); if(this.undo.length>100) this.undo.shift(); this.redo=[]; this.queueSave(); }
    this.snap=null; if(render) this.renderAll(); else { this.renderTimeline(); this.player.draw(); }
    this.kickDenoise();
  }
  change(fn,render=true){ this.begin(); fn(this.project); this.commit(render); }
  history(dir){
    const from=dir<0?this.undo:this.redo, to=dir<0?this.redo:this.undo; if(!from.length) return;
    to.push(JSON.stringify(this.project));
    const next=JSON.parse(from.pop()); next.rev=this.project.rev; this.project=next;
    if(this.sel&&!this.find(this.sel)) this.sel=null;
    this.queueSave(); this.renderAll(); this.player.seek(this.player.t);
  }
  queueSave(){ this.dirty=true; this.status('Chưa lưu…'); clearTimeout(this.saveTimer); this.saveTimer=setTimeout(()=>this.save(),700); }
  save(){
    clearTimeout(this.saveTimer);
    this.saving=this.saving.then(async()=>{
      if(!this.project) return;
      this.status('Đang lưu…');
      try{
        const saved=await Store.saveProject(this.project,this.baseRev);
        this.project.rev=saved.rev; this.project.updated=saved.updated; this.baseRev=saved.rev; this.dirty=false;
        this.status('Đã lưu lúc '+new Date().toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'}));
      }catch(e){
        if(e.conflict){
          // Another tab saved this project: keep both versions instead of overwriting.
          const copy={...structuredClone(this.project), id:uid('vp'), name:this.project.name+' (bản sửa ở tab này)', rev:0};
          const saved=await Store.saveProject(copy,undefined);
          this.project=saved; this.baseRev=saved.rev; this.dirty=false;
          this.toast('Dự án vừa được sửa ở tab khác. Bản của bạn đã được lưu thành bản sao, không ghi đè.','warn');
          this.refreshProjects(); this.status('Đã lưu bản sao');
        } else { this.status('Lỗi lưu: '+e.message,true); this.toast('Chưa lưu được: '+e.message,'error'); }
      }
    });
    return this.saving;
  }
  async flush(){ if(this.dirty) await this.save(); else await this.saving; }
  status(text,bad){ const s=$('#vsSave',this.root); if(s){ s.textContent=text; s.classList.toggle('bad',!!bad); } }
  toast(msg,kind='info'){
    const t=document.createElement('div'); t.className='vs-toast '+kind; t.setAttribute('role',kind==='error'?'alert':'status'); t.textContent=msg;
    $('.vs-toasts',this.root).append(t); setTimeout(()=>t.remove(),kind==='error'?9000:5000);
  }

  // ---------- selection helpers ----------
  find(sel=this.sel){
    if(!sel) return null; const p=this.project;
    return sel.type==='clip'?p.clips.find(c=>c.id===sel.id):sel.type==='text'?p.texts.find(t=>t.id===sel.id):sel.type==='overlay'?p.overlays.find(o=>o.id===sel.id):p.audio.find(a=>a.id===sel.id);
  }
  select(type,id){ this.sel=id?{type,id}:null; this.renderAll(); }
  currentClip(){ if(this.sel?.type==='clip') return this.find(); const s=segments(this.project).find(s=>this.player.t>=s.start&&this.player.t<s.end); return s?.clip||null; }

  // ---------- media ----------
  async importFiles(files,{asset=false}={}){
    const added=[];
    for(const file of files){
      const type=file.type.startsWith('video/')||/\.(mp4|mov|m4v|webm)$/i.test(file.name)?'video':file.type.startsWith('image/')?'image':file.type.startsWith('audio/')||/\.(mp3|m4a|wav|aac|ogg)$/i.test(file.name)?'audio':null;
      if(!type){ this.toast(`Bỏ qua "${file.name}": không phải video, ảnh hoặc âm thanh.`,'warn'); continue; }
      this.status(`Đang đọc ${file.name}…`);
      let meta;
      try{ meta=await probe(file,type); }
      catch(e){ this.toast(`Không đọc được "${file.name}": ${e.message}`,'error'); continue; }
      const rec={id:uid('m'),name:file.name,type,size:file.size,mime:file.type,added:new Date().toISOString(),...meta,blob:file};
      try{ await Store.putMedia(rec); }
      catch(e){ this.toast(`Không lưu được "${file.name}" (có thể hết dung lượng trình duyệt): ${e.message}`,'error'); continue; }
      this.media.set(rec.id,{...rec,url:URL.createObjectURL(file)});
      added.push(rec);
    }
    if(!added.length){ this.status(''); return []; }
    if(asset){ this.change(p=>{ for(const m of added) p.mediaIds.push(m.id); }); this.status(''); return added; }
    this.change(p=>{
      for(const m of added){
        p.mediaIds.push(m.id);
        if(m.type==='audio') p.audio.push({id:uid('a'),mediaId:m.id,start:0,in:0,out:m.duration,volume:.8,fadeIn:0,fadeOut:1});
        else p.clips.push(newClip(m));
      }
    });
    const low=added.filter(m=>m.type!=='audio'&&Math.min(m.width,m.height)<this.project.export.short);
    if(low.length) this.toast(`${low.length} tệp có độ phân giải thấp hơn ${this.project.export.short}p; xuất ở mức này sẽ chỉ phóng to, không thêm chi tiết.`,'warn');
    this.fitZoom(); this.renderTimeline(); this.player.seek(this.player.t);
  }
  async relink(id,file){
    const old=this.media.get(id); const meta=await probe(file,old.type).catch(e=>{ this.toast(e.message,'error'); return null; }); if(!meta) return;
    const rec={id,name:file.name,type:old.type,size:file.size,mime:file.type,added:new Date().toISOString(),...meta,blob:file};
    await Store.putMedia(rec); if(old.url) URL.revokeObjectURL(old.url);
    this.player.release(id); this.player.prunePips(); forgetMedia(id);
    this.media.set(id,{...rec,url:URL.createObjectURL(file)});
    if(old.duration&&Math.abs((meta.duration||0)-old.duration)>.1) this.toast('Tệp mới có thời lượng khác tệp cũ; hãy kiểm tra lại điểm cắt.','warn');
    this.renderAll(); this.player.seek(this.player.t);
  }
  removeMedia(id){
    const used=this.project.clips.some(c=>c.mediaId===id)||this.project.audio.some(a=>a.mediaId===id)||overlayMedia(this.project.overlays).includes(id);
    if(used&&!confirm('Tệp đang dùng trên timeline. Xóa tệp sẽ xóa các đoạn dùng tệp này. Tiếp tục?')) return;
    this.change(p=>{ p.mediaIds=p.mediaIds.filter(x=>x!==id); p.clips=p.clips.filter(c=>c.mediaId!==id); p.audio=p.audio.filter(a=>a.mediaId!==id);
      p.overlays=p.overlays.filter(o=>o.mediaId!==id); p.overlays.forEach(o=>{ if(o.icons) o.icons=o.icons.filter(x=>x!==id); }); });
    this.compositor.assets?.forget(id);
    this.player.release(id); this.player.prunePips(); forgetMedia(id);
    const m=this.media.get(id); if(m?.url) URL.revokeObjectURL(m.url); this.media.delete(id);
    this.save().then(()=>Store.pruneMedia()).catch(()=>{});
  }
  addToTimeline(id,at){
    const m=this.media.get(id); if(!m||m.missing) return;
    const t=at??this.player.t;
    this.change(p=>{
      if(m.type==='audio') p.audio.push({id:uid('a'),mediaId:id,start:t,in:0,out:m.duration,volume:.8,fadeIn:0,fadeOut:1});
      else { const segs=segments(p), i=at===undefined?segs.length:segs.filter(s=>(s.start+s.end)/2<t).length; p.clips.splice(i,0,newClip(m)); }
    });
    this.fitZoom(); this.renderTimeline();
  }

  // ---------- layout ----------
  // Fill the window below the Lab header like a desktop editor (no page scroll).
  fitHeight(){
    if(innerWidth<980){ this.el.style.height=''; return; }
    const top=this.el.getBoundingClientRect().top+scrollY;
    this.el.style.height=Math.max(600,innerHeight-top-10)+'px';
  }
  bindResizer(){
    const h=$('.vs-tl-resize',this.root); let saved; try{ saved=+localStorage.getItem('kim-flora-video-tl'); }catch{}
    if(saved>=160) this.el.style.setProperty('--tl-h',saved+'px');
    h.addEventListener('pointerdown',e=>{ e.preventDefault(); const y0=e.clientY, h0=$('.vs-timeline',this.root).getBoundingClientRect().height;
      const mv=ev=>{ const v=Math.max(160,Math.min(innerHeight*.65,h0-(ev.clientY-y0))); this.el.style.setProperty('--tl-h',v+'px'); };
      const up=()=>{ removeEventListener('pointermove',mv); removeEventListener('pointerup',up); try{ localStorage.setItem('kim-flora-video-tl',parseInt(getComputedStyle(this.el).getPropertyValue('--tl-h'))); }catch{} this.resizeCanvas(); };
      addEventListener('pointermove',mv); addEventListener('pointerup',up); });
  }
  resizeCanvas(){ if(!this.project) return;
    const [W,H]=outputSize(this.project.canvas.ratio,1080), wrap=$('.vs-canvas-wrap',this.root);
    const box=wrap.getBoundingClientRect(), maxH=Math.max(240,box.height||520), maxW=Math.max(200,box.width||400);
    const k=Math.min(maxW/W,maxH/H), dpr=Math.min(2,devicePixelRatio||1);
    // Preview renders at display size (a light proxy); export renders at full size.
    this.canvas.width=Math.max(2,Math.round(W*k*dpr/2)*2); this.canvas.height=Math.max(2,Math.round(H*k*dpr/2)*2);
    this.canvas.style.width=Math.round(W*k)+'px'; this.canvas.style.height=Math.round(H*k)+'px';
    this.player?.draw();
  }
  fitZoom(){ const w=$('.vs-tl-scroll',this.root)?.clientWidth||800, d=Math.max(5,duration(this.project)); this.pps=clamp((w-40)/d,8,400); const z=$('#vsZoom',this.root); if(z) z.value=this.pps; }

  // ---------- rendering ----------
  renderAll(){ this.renderHeader(); this.renderLibrary(); this.renderInspector(); this.renderTimeline(); this.renderExport(); this.player.draw(); this.kickDenoise(); }
  renderHeader(){
    const p=this.project; $('#vsName',this.root).value=p.name;
    $$('[data-hist]',this.root).forEach(b=>b.disabled=!(b.dataset.hist==='-1'?this.undo:this.redo).length);
    $('#vsRatio',this.root).value=p.canvas.ratio; $('#vsBg',this.root).value=['black','blur','#ffffff','#f7f4ef'].includes(p.canvas.bg)?p.canvas.bg:'black';
    $$('[data-mode-btn]',this.root).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.modeBtn===this.mode)));
  }
  renderSupport(){
    const s=this.support, el=$('#vsSupport',this.root); if(!s) return;
    const msgs=[];
    if(!s.webgl2) msgs.push('Thiết bị chưa hỗ trợ WebGL2 nên không chỉnh màu được.');
    if(!s.webcodecs||!s.h264) msgs.push('Trình duyệt này chưa xuất được MP4 H.264. Hãy dùng Chrome hoặc Edge bản mới trên máy tính.');
    else if(s.audio==='opus') msgs.push('Trình duyệt này không mã hóa được AAC; âm thanh sẽ dùng Opus trong MP4 (phát tốt trên Chrome, Android, VLC; một số app cũ có thể không đọc được tiếng).');
    let off=false; try{ off=localStorage.getItem('kim-flora-video-support-off')===msgs.join('|'); }catch{}
    el.hidden=!msgs.length||off; el.innerHTML=`<div>${msgs.map(m=>`<p>${esc(m)}</p>`).join('')}</div><button type="button" class="vs-icon" aria-label="Ẩn thông báo" title="Ẩn">✕</button>`;
    el.querySelector('button').onclick=()=>{ el.hidden=true; try{ localStorage.setItem('kim-flora-video-support-off',msgs.join('|')); }catch{} this.fitHeight(); this.resizeCanvas(); };
    this.fitHeight();
  }
  // ----- left: library (CapCut-style rail + panel) -----
  renderLibrary(){
    $$('[data-lib]',this.root).forEach(b=>b.setAttribute('aria-selected',String(b.dataset.lib===this.lib)));
    if(this.lib==='adjust') this.lib='filter';
    const f={auto:()=>this.libAuto(),media:()=>this.libMedia(),audio:()=>this.panelAudio('lib'),text:()=>this.panelText('lib'),sticker:()=>this.panelOverlay('lib'),trans:()=>this.libTrans(),filter:()=>this.libFilter(),adjust:()=>this.libAdjust(),style:()=>this.panelStyle()}[this.lib]||(()=>this.libMedia());
    const box=$('#vsLib',this.root), top=box.scrollTop, same=this.lastLib===this.lib; box.innerHTML=f(); if(same) box.scrollTop=top; this.lastLib=this.lib;
  }
  // ---------- "Tự dựng": rule-based auto edit (no API, nothing leaves the device) ----------
  autoParams(){ return {...defaultAutoParams(),...(this.project.auto?.params||{}),roles:{...(this.project.auto?.params?.roles||{})}}; }
  libAuto(){
    const P=this.autoParams(), items=this.project.mediaIds.map(id=>this.media.get(id)).filter(m=>m&&!m.missing);
    const vis=items.filter(m=>m.type!=='audio'), hasAudio=items.some(m=>m.type==='audio'), run=this.autoRun;
    const opt=(o,cur)=>Object.entries(o).map(([k,l])=>`<option value="${k}" ${k===cur?'selected':''}>${esc(l)}</option>`).join('');
    const roleSel=m=>`<select data-auto-role="${esc(m.id)}" aria-label="Vai trò của ${esc(m.name)}">${opt({process:'Quá trình',product:'Thành phẩm',keep:'Phải giữ',skip:'Bỏ qua'},P.roles[m.id]||'process')}</select>`;
    const last=this.project.auto?.result;
    return `<div class="vs-lib-head"><h3 class="vs-h">Tự dựng video</h3></div>
      <p class="vs-hint">Nhập clip thật theo đúng thứ tự làm, chọn thời lượng và phong cách rồi bấm <b>Tự dựng</b>. Máy tự chọn đoạn nét, đủ sáng, ít rung; mở đầu bằng cảnh thành phẩm, giữ trình tự quá trình, kết bằng cảnh khoe sản phẩm. Chạy trên máy này, không gửi clip đi đâu. Đây là dựng theo quy tắc (độ nét, độ sáng, chuyển động, âm lượng) — chưa phải AI hiểu nội dung hình, nên hãy đánh dấu clip thành phẩm / cảnh phải giữ.</p>
      ${vis.length?`<ol class="vs-auto-list">${vis.map(m=>`<li><span class="vs-thumb sm" ${m.thumb?`style="background-image:url('${m.thumb}')"`:''}></span><span class="vs-auto-name" title="${esc(m.name)}">${esc(m.name)}</span>${roleSel(m)}</li>`).join('')}</ol>`
        :`<p class="vs-note">Chưa có clip. <button type="button" class="vs-link" data-lib="media">Nhập clip</button></p>`}
      <label class="vs-field">Thời lượng<span class="vs-chips">${[9,10,15,30,60].map(d=>`<label class="vs-chip-radio"><input type="radio" name="vsAutoDur" data-auto="duration" value="${d}" ${+P.duration===d?'checked':''}>${d}s</label>`).join('')}
        <input type="number" data-auto="duration" min="3" max="180" step="1" value="${P.duration}" aria-label="Thời lượng tùy chỉnh (giây)" style="width:64px"></span></label>
      <label class="vs-field">Chủ đề<select data-auto="theme">${opt(autoThemes,P.theme)}</select></label>
      <label class="vs-field">Phong cách<select data-auto="style">${opt(autoStyles,P.style)}</select></label>
      <div class="vs-row2"><label>Hiệu ứng<select data-auto="fx">${opt({light:'Nhẹ',medium:'Vừa',heavy:'Nhiều'},P.fx)}</select></label>
        <label>Màu<select data-auto="look">${opt(autoLooks,P.look)}</select></label></div>
      <label class="vs-check"><input type="checkbox" data-auto="text" ${P.text?'checked':''}> Có chữ (tiêu đề, bước, kêu gọi)</label>
      <label class="vs-check"><input type="checkbox" data-auto="keepSound" ${P.keepSound?'checked':''}> Giữ tiếng thật (giấy, kéo, cành)</label>
      <label class="vs-check"><input type="checkbox" data-auto="music" ${P.music?'checked':''} ${hasAudio?'':'disabled'}> Có nhạc ${hasAudio?'(tệp âm thanh đầu tiên trong Media)':'— nhập tệp nhạc bạn có quyền dùng vào Media'}</label>
      ${run?`<p class="vs-note" data-auto-status>${esc(run.label)}</p><div class="vs-progress"><span style="width:${Math.round(run.p*100)}%"></span></div><button type="button" class="vs-btn sm" data-act="autoStop">Dừng</button>`
        :`<div class="vs-btnrow"><button type="button" class="vs-btn primary" data-act="autoRun" ${vis.length?'':'disabled'}>⚡ Tự dựng giúp tôi</button></div>
        ${this.project.clips.some(c=>!c.auto)&&this.project.clips.length?'<p class="vs-hint">Timeline hiện tại sẽ được thay bằng bản dựng mới (chữ / sticker bạn tự thêm vẫn giữ). Bấm Hoàn tác nếu muốn quay lại.</p>':''}`}
      ${last?`<h4 class="vs-h4">Bản dựng v${last.version}</h4><ul class="vs-auto-notes">${last.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>
        <label class="vs-field">Sửa bằng lời<input type="text" id="vsAutoCmd" placeholder="vd: bỏ chữ, da tay sáng hơn, clip 10 giây"></label>
        <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="autoCmd">Sửa bản dựng</button></div>
        <p class="vs-hint">Hiểu được: thời lượng (10 giây), bỏ/thêm chữ, bỏ/thêm nhạc, giữ/tắt tiếng gốc, da tay sáng hơn, sáng/tối hơn, vẽ viền / bỏ vẽ viền, ít/nhiều hiệu ứng, nhanh/chậm hơn, tông trắng / nền tối / pastel / màu thật. Mỗi lần sửa là một bước Hoàn tác.</p>
        ${this.autoMsg?`<p class="vs-note">${esc(this.autoMsg)}</p>`:''}`:''}`;
  }
  setAutoParam(t){
    const P=this.autoParams();
    if(t.dataset.autoRole) P.roles[t.dataset.autoRole]=t.value;
    else { const k=t.dataset.auto; P[k]=t.type==='checkbox'?t.checked:k==='duration'?Math.max(3,Math.min(180,+t.value||15)):t.value; }
    this.change(p=>{ p.auto={...(p.auto||{}),params:P}; },false); this.renderLibrary();
  }
  // Grab one source frame (for the doodle outline).
  async frameAt(m,t){
    if(m.type==='image'){ const img=new Image(); img.src=m.url; await img.decode(); return {src:img,w:img.naturalWidth,h:img.naturalHeight}; }
    const v=document.createElement('video'); v.muted=true; v.src=m.url; await new Promise(r=>{ v.onloadeddata=r; setTimeout(r,6000); });
    await new Promise(r=>{ v.onseeked=r; v.currentTime=Math.max(0,t); setTimeout(r,2000); });
    const c=Object.assign(document.createElement('canvas'),{width:v.videoWidth,height:v.videoHeight}); c.getContext('2d').drawImage(v,0,0);
    v.removeAttribute('src'); v.load(); return {src:c,w:c.width,h:c.height};
  }
  async runAuto(params){
    const P=params||this.autoParams(), items=this.project.mediaIds.map(id=>this.media.get(id)).filter(m=>m&&!m.missing&&m.type!=='audio'&&P.roles[m.id]!=='skip');
    if(!items.length) return this.toast('Chưa có clip để dựng.','warn');
    this.autoCache??=new Map(); this.autoAbort=new AbortController(); this.player.pause();
    const t0=performance.now();
    try{
      for(const [i,m] of items.entries()){
        if(this.autoCache.has(m.id)) continue;
        this.autoRun={p:i/items.length,label:`Đang đo clip ${i+1}/${items.length}: ${m.name}`}; this.renderLibrary();
        const an=await analyzeMedia(m,{signal:this.autoAbort.signal,onProgress:f=>{ this.autoRun.p=(i+f)/items.length; const s=$('#vsLib [data-auto-status]',this.root); if(s){ s.nextElementSibling.firstElementChild.style.width=Math.round(this.autoRun.p*100)+'%'; } }});
        this.autoCache.set(m.id,an);
      }
      this.autoRun={p:1,label:'Đang lập phương án dựng…'}; this.renderLibrary();
      const plan=planEdit(items.map(m=>({...m,analysis:this.autoCache.get(m.id)})),P);
      if(plan.error){ this.toast(plan.error,'warn'); return; }
      await this.applyPlan(plan,P);
      this.toast(`Đã dựng xong ${fmt(duration(this.project))} trong ${((performance.now()-t0)/1000).toFixed(1)} giây. Xem thử rồi sửa bằng lời hoặc trên timeline.`);
      this.player.seek(0); this.player.play();
    }catch(e){ if(e.message!=='abort'){ console.error(e); this.toast('Không dựng được: '+e.message,'warn'); } }
    finally{ this.autoRun=null; this.autoAbort=null; this.renderLibrary(); }
  }
  async applyPlan(plan,P){
    const p0=this.project, media=id=>this.media.get(id);
    // Doodle outline from the opening frame (before the change, so the frame grab is not part of undo).
    let doodlePts=null, contourOk=false;
    const hook=plan.segments[0];
    if(plan.overlays.some(o=>o.role==='doodle')){
      const m=media(hook.mediaId), f=await this.frameAt(m,(hook.in??0)+.1).catch(()=>null);
      const raw=f?contourFromFrame(f.src,f.w,f.h):null; contourOk=!!raw;
      const [W,H]=outputSize(p0.canvas?.ratio||'9:16',1080), sw=f?.w||9, sh=f?.h||16, sc=Math.max(W/sw,H/sh);   // clip is placed "fill": centre crop
      doodlePts=raw?raw.map(([x,y])=>[+((x*sw*sc-(sw*sc-W)/2)/W).toFixed(4),+((y*sh*sc-(sh*sc-H)/2)/H).toFixed(4)]):fallbackFrame();
    }
    this.change(p=>{
      p.clips=[]; p.texts=p.texts.filter(x=>!x.auto); p.overlays=p.overlays.filter(x=>!x.auto); p.audio=p.audio.filter(x=>!x.auto);
      p.originalAudio=!!P.keepSound;
      for(const s of plan.segments){
        const m=media(s.mediaId); if(!m) continue; const c=newClip(m); c.auto=true;
        if(m.type==='image') c.hold=s.hold||2.5; else { c.in=s.in; c.out=s.out; c.speed=s.speed||1; }
        c.transition={type:s.transition||'none',dur:s.transition&&s.transition!=='none'?.45:.6};
        c.color.presetId=plan.look; c.color.intensity=85;
        const tone=this.autoCache?.get(m.id)?.tone; if(tone) for(const [k,v] of Object.entries(tone)) c.color.adj[k]=Math.round(v*.6);
        c.color.adj.light=(c.color.adj.light||0)+(P.light||0); if(P.skinBright) c.color.adj.skinBright=P.skinBright;
        if(s.motion&&motionPresets[s.motion]){ const len=clipLength(c); c.keys=motionPresets[s.motion].keys(len).map(k=>({...k,t:Math.min(k.t,len)})); }
        c.autoRole=s.role; if(s.step) c.autoStep=s.step;
        p.clips.push(c);
      }
      // Transitions overlap clips; stretch the last shot (or the longest process shot) so the cut hits the chosen length.
      { let miss=plan.T-duration(p);
        for(const c of [p.clips[p.clips.length-1],...[...p.clips].sort((a,b)=>clipLength(b)-clipLength(a))]){
          if(miss<=.05||!c) break; const m=media(c.mediaId);
          if(c.kind==='image'){ c.hold+=miss; miss=0; continue; }
          const room=Math.max(0,(m?.duration||0)-.12-c.out), add=Math.min(room,miss*(c.speed||1)); c.out+=add; miss-=add/(c.speed||1);
          if(c.keys?.length){ const len=clipLength(c); const last=c.keys[c.keys.length-1]; if(last.t<len) last.t=len; }
        }
      }
      const segs=segments(p), T=duration(p), byRole=r=>segs.filter(x=>x.clip.autoRole===r);
      const hookSeg=byRole('hook')[0], rev=byRole('reveal').pop(), hookEnd=hookSeg?.end??2;
      let titleStart=.15;
      for(const o of plan.overlays){
        if(o.role==='doodle'&&doodlePts){
          const d=newDoodle(.05); d.auto=true; d.end=Math.max(.8,hookEnd-.04); d.drawDur=Math.min(1.4,hookEnd*.6); d.width=.007;
          d.strokes=[{pts:doodlePts,w:.007,color:'#ffffff'}]; p.overlays.push(d); titleStart=Math.min(1.2,d.drawDur);
        }
        if(o.role==='stickers'){
          const xs=doodlePts?doodlePts.map(q=>q[0]):[.2,.8], ys=doodlePts?doodlePts.map(q=>q[1]):[.25,.7];
          const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
          const spots=[[box[0],box[1]],[box[2],box[1]+.05],[box[0]+.02,box[3]-.05],[box[2]-.02,box[3]],[(box[0]+box[2])/2,box[1]-.04]];
          o.ids.slice(0,P.fx==='light'?2:P.fx==='medium'?4:5).forEach((id,i)=>{ const st=newSticker(.5+i*.22,null,id); st.auto=true; st.end=Math.max(st.start+.6,hookEnd-.04); st.w=.13;
            st.x=Math.min(.92,Math.max(.08,spots[i][0])); st.y=Math.min(.9,Math.max(.08,spots[i][1])); st.anim='pop'; p.overlays.push(st); });
        }
        if(o.role==='outro'&&T>4){ const ou=newOutro(T-1.6,T); ou.auto=true; p.overlays.push(ou); }
      }
      for(const t of plan.texts){
        if(t.role==='title'&&hookSeg){ const x=newText(titleStart,t.template); x.auto=true; x.text=t.text; x.end=Math.max(titleStart+1.2,hookEnd+.4); if(t.template==='handwrite'){ x.y=.84; x.size=Math.min(x.size||.11,.075); } p.texts.push(x); }
        if(t.role==='cta'&&rev){ const x=newText(Math.max(rev.start,T-2.6),t.template); x.auto=true; x.text=t.text; x.end=T; p.texts.push(x); }
        if(t.role==='steps') segs.filter(x=>x.clip.autoStep).forEach(x=>{ const y=newText(x.start+.1,t.template); y.auto=true; y.text=`Bước ${x.clip.autoStep}`; y.end=Math.min(x.end,x.start+1.8); y.y=.14; p.texts.push(y); });
      }
      // Music: the first audio file in Media. A track already placed for it (e.g. on import) is taken over
      // so it is trimmed to the cut and "bỏ nhạc" can remove it; other audio items stay untouched.
      const musicMedia=p.mediaIds.map(media).find(m=>m?.type==='audio'), music=P.music&&musicMedia;
      if(musicMedia){ const own=p.audio.filter(a=>a.mediaId===musicMedia.id); p.audio=p.audio.filter(a=>a.mediaId!==musicMedia.id||(music&&own[0]===a)); }
      if(music){ let a=p.audio.find(x=>x.mediaId===music.id); if(!a){ a={id:uid('a'),mediaId:music.id,in:0}; p.audio.push(a); }
        Object.assign(a,{auto:true,start:0,out:Math.min(music.duration,(a.in||0)+T),volume:P.keepSound?.45:.8,fadeIn:.3,fadeOut:1.5}); }
      const notes=[...plan.notes];
      if(plan.overlays.some(o=>o.role==='doodle')) notes.push(contourOk?'Viền vẽ tay bám theo vật thể nổi bật ở khung mở đầu (ước lượng theo màu nền). Sửa bằng công cụ Vẽ tay nếu lệch.':'Chưa tách được vật thể ở khung mở đầu nên dùng khung vẽ tay mặc định. Vẽ lại bằng công cụ Vẽ tay (tab Sticker) nếu muốn bám đúng bó hoa.');
      if(P.music&&!music) notes.push('Không có tệp nhạc trong Media nên giữ tiếng gốc.');
      notes.push('Chữ, sticker, đoạn cắt đều là mục thường trên timeline: sửa, xóa hoặc kéo như bình thường.');
      const version=(p.auto?.result?.version||0)+1;
      p.auto={v:AUTO_VERSION,params:{...P},result:{version,notes,at:new Date().toISOString()}};
    });
    this.sel=null; this.autoMsg=''; this.renderAll();
  }
  async autoCommand(){
    const inp=$('#vsAutoCmd',this.root), text=inp?.value.trim(); if(!text) return;
    const {params,done,unknown}=parseCommand(text,this.autoParams());
    if(!done.length){ this.autoMsg=unknown[0]||`Chưa hiểu "${text}". Thử: bỏ chữ, da tay sáng hơn, clip 10 giây.`; return this.renderLibrary(); }
    await this.runAuto(params);
    this.autoMsg=`Đã sửa: ${done.join(', ')}.${unknown.length?' '+unknown.join(' '):''}`; this.renderLibrary();
  }
  libMedia(){
    return `<div class="vs-lib-head"><h3 class="vs-h">Media</h3><button type="button" class="vs-btn primary sm" data-act="importFiles">+ Nhập</button></div>
      <ul class="vs-tiles">${this.mediaItems()}</ul>
      `;
  }
  mediaItems(filter){
    const ids=this.project.mediaIds.filter(id=>!filter||filter(this.media.get(id)));
    if(!ids.length) return '<li class="vs-empty">Chưa có tệp.</li>';
    return ids.map(id=>{
      const m=this.media.get(id)||{id,name:'?',missing:true};
      const used=this.project.clips.some(c=>c.mediaId===id)||this.project.audio.some(a=>a.mediaId===id);
      const badge=m.missing?'Thiếu tệp':m.type==='image'?'Ảnh':(m.duration>=60?fmt(m.duration).replace(/\.\d+$/,''):(+m.duration||0).toFixed(1)+'s');
      return `<li class="vs-tile ${m.missing?'missing':''} ${m.type}" draggable="${m.missing?'false':'true'}" data-media="${esc(id)}" title="${esc(m.name)}${m.width?` · ${m.width}×${m.height}`:''}${m.fps?` · ${m.fps}fps`:''}">
        <div class="vs-tile-img" ${m.thumb?`style="background-image:url('${m.thumb}')"`:''}>${m.type==='audio'?'♪':''}<span class="vs-badge">${badge}</span>${used?'<span class="vs-used" title="Đang dùng trên timeline">✓</span>':''}</div>
        <span class="vs-tile-name">${esc(m.name)}</span>
        <div class="vs-tile-acts">
          ${m.missing?`<label class="vs-btn sm">Liên kết lại<input type="file" data-relink="${esc(id)}" hidden accept="${m.type==='audio'?'audio/*':m.type==='image'?'image/*':'video/*'}"></label>`
          :`<button type="button" class="vs-tile-add" data-add="${esc(id)}" title="Thêm vào timeline" aria-label="Thêm ${esc(m.name)} vào timeline">+</button>${m.type!=='audio'?`<button type="button" class="vs-tile-add pip" data-add-pip="${esc(id)}" title="Thêm làm lớp phủ (chồng lên video chính)" aria-label="Thêm ${esc(m.name)} làm lớp phủ">⧉</button>`:''}`}
          <button type="button" class="vs-tile-del" data-del-media="${esc(id)}" aria-label="Xóa tệp ${esc(m.name)}" title="Xóa tệp">✕</button>
        </div></li>`;
    }).join('');
  }
  libTrans(){
    const c=this.sel?.type==='clip'?this.find():null, i=c?this.project.clips.indexOf(c):-1;
    if(i>0) return this.panelTransition(c);
    const n=this.project.clips.length;
    if(n<2) return `<h3 class="vs-h">Chuyển cảnh</h3>
      <div class="vs-empty-note"><p>Cần ít nhất 2 clip.</p>
      ${n?`<div class="vs-btnrow"><button type="button" class="vs-btn primary" data-act="split">✂ Tách tại đầu phát</button><button type="button" class="vs-btn" data-lib="media">+ Thêm clip</button></div>
      `:`<div class="vs-btnrow"><button type="button" class="vs-btn primary" data-lib="media">+ Thêm clip</button></div>`}</div>
      <div class="vs-trans-grid" aria-disabled="true">${Object.entries(transitions).map(([k,l])=>`<button type="button" class="vs-trans t-${k}" disabled>${l}</button>`).join('')}</div>`;
    return `<h3 class="vs-h">Chuyển cảnh</h3><p class="vs-sub">Áp cho mọi điểm nối</p>
      <div class="vs-trans-grid">${Object.entries(transitions).map(([k,l])=>`<button type="button" class="vs-trans t-${k}" data-trans-all="${k}">${l}</button>`).join('')}</div>`;
  }
  libFilter(){
    const c=this.colorTargetFor(); if(!c) return '<h3 class="vs-h">Bộ lọc màu</h3><p class="vs-hint">Chưa có clip.</p>';
    this.colorClip=c.id;
    const col=c.color, preset=this.presets.find(p=>p.id===col.presetId);
    queueMicrotask(()=>this.filterThumbs(c));
    return `<h3 class="vs-h">Bộ lọc màu</h3>
      <div class="vs-filter-grid">
        <button type="button" class="vs-filter ${!col.presetId?'on':''}" data-preset=""><span>Gốc</span></button>
        ${this.presets.map(p=>`<button type="button" class="vs-filter f-${esc(p.id)} ${p.id===col.presetId?'on':''}" data-preset="${esc(p.id)}" title="${esc(p.note||'Preset của bạn')}"><span>${esc(p.name)}${p.custom?' ★':''}</span></button>`).join('')}
      </div>
      ${preset?this.slider('intensity','Cường độ',col.intensity,0,100,1,'%','data-intensity'):''}
      <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="colorAll">Áp cho mọi clip</button><button type="button" class="vs-btn" data-act="resetColor">Về màu gốc</button></div>
      <h4 class="vs-h4">Lớp điều chỉnh</h4>
      <p class="vs-hint">Một dải trên làn Lớp: chỉnh màu cho mọi clip bên dưới trong đoạn thời gian đó. Chỉnh màu riêng từng clip: chọn clip → tab <b>Màu</b> bên phải.</p>
      <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="addAdjust">+ Lớp điều chỉnh</button></div>
      `;
  }
  // Each filter tile shows the clip's own thumbnail graded with that preset (not a stock swatch),
  // so the looks can be compared on the real footage. Cached per media + preset.
  async filterThumbs(c){
    const m=this.media.get(c.mediaId); if(!m?.thumb) return;
    const img=new Image(); img.src=m.thumb; try{ await img.decode(); }catch{ return; }
    (this.filterCache??=new Map()); this.filterRenderer??=new ColorRenderer();
    const W=img.naturalWidth, H=img.naturalHeight;
    for(const b of this.root.querySelectorAll('#vsLib .vs-filter[data-preset]')){
      const id=b.dataset.preset, pr=this.presets.find(p=>p.id===id), key=m.id+'|'+id+'|'+(pr?JSON.stringify([pr.values,pr.hsl,pr.curves]):'');
      if(!this.filterCache.has(key)){
        let url=m.thumb;
        if(pr){ const col={presetId:id,intensity:100,adj:emptyAdjust()}; if(pr.curves) col.adj.curves=structuredClone(pr.curves);
          try{ url=this.filterRenderer.render(img,W,H,W,H,effectiveSettings(col,this.presets),{fit:'fill'}).toDataURL('image/jpeg',.8); }catch{ continue; } }
        this.filterCache.set(key,url);
      }
      b.style.background=`center/cover no-repeat url('${this.filterCache.get(key)}')`; b.classList.add('has-img');
    }
  }
  // CapCut-style "Điều chỉnh": every light/colour control, grouped in tabs, for the
  // selected clip / clip at the playhead, or for an adjustment layer.
  libAdjust(){
    const c=this.colorTargetFor(), tabs=[['beauty','Làm đẹp'],['light','Ánh sáng'],['color','Màu sắc'],['hsl','HSL'],['curve','Đường cong'],['fx','Hiệu ứng']];
    const add=`<button type="button" class="vs-btn sm" data-act="addAdjust" title="Một dải trên làn Lớp: chỉnh màu cho mọi clip bên dưới trong đoạn thời gian đó">+ Lớp điều chỉnh</button>`;
    if(!c) return `<div class="vs-lib-head"><h3 class="vs-h">Điều chỉnh</h3></div><p class="vs-hint">Chưa có clip.</p>`;
    return `<div class="vs-lib-head"><h3 class="vs-h">Điều chỉnh</h3>${add}</div>
      
      <div class="vs-subtabs" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" data-adjtab="${k}" aria-selected="${this.adjTab===k}">${l}</button>`).join('')}</div>
      ${this.panelColor({tab:this.adjTab,target:c})}`;
  }
  faceNote(eff){
    if(!(eff.eyeBig>0)) return '';
    const st=faceState();
    return st==='loading'?'<p class="vs-note">Đang tải bộ nhận diện khuôn mặt (lần đầu mất vài giây)…</p>'
      :st==='unavailable'?'<p class="vs-note warn">Chưa dùng được “Mắt to”: không tải được bộ nhận diện khuôn mặt. Mịn da và sáng da vẫn dùng được.</p>'
      :'<p class="vs-note">Mắt to chỉ áp khi nhìn thấy khuôn mặt (chính diện hoặc hơi nghiêng).</p>';
  }
  // ----- right: properties of the selected item (like CapCut) -----
  renderInspector(){
    const body=$('#vsPanel',this.root), s=this.sel, top=body.scrollTop, key=s?.type+':'+s?.id+':'+this.ctab, same=this.lastInsp===key;
    let html;
    if(s?.type==='clip'&&this.find()){
      const c=this.find(), tabs=[['clip','Cơ bản'],...(c.kind==='video'?[['audio','Âm thanh']]:[]),['speed',c.kind==='video'?'Tốc độ':'Thời lượng'],['anim','Hoạt ảnh'],['mask','Mặt nạ'],['color','Màu']];
      if(!tabs.some(([k])=>k===this.ctab)) this.ctab = 'clip';
      html=`<div class="vs-subtabs vs-ctabs" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" data-ctab="${k}" aria-selected="${this.ctab===k}">${l}</button>`).join('')}</div>`+this.panelClip(this.ctab);
    }
    else if(s?.type==='text'&&this.find()) html=this.panelText('edit');
    else if(s?.type==='overlay'&&this.find()) html=this.panelOverlay('edit');
    else if(s?.type==='audio'&&this.find()) html=this.panelAudio('edit');
    else html=this.panelProject();
    body.innerHTML=html; if(same) body.scrollTop=top; this.lastInsp=key;
  }
  panelProject(){
    const p=this.project;
    return `<h3 class="vs-h">Dự án</h3>
      
      <label class="vs-check"><input type="checkbox" id="vsOrig" ${p.originalAudio?'checked':''}> Giữ tiếng gốc của clip</label>
      ${this.panelCanvas()}
      <details class="vs-keys-box"><summary>Phím tắt</summary><ul class="vs-keys"><li><kbd>Space</kbd> phát/dừng</li><li><kbd>S</kbd> tách tại playhead</li><li><kbd>Del</kbd> xóa mục đang chọn</li><li><kbd>←</kbd><kbd>→</kbd> từng khung, <kbd>Shift</kbd> 1 giây</li><li><kbd>Ctrl</kbd>+<kbd>Z</kbd> hoàn tác</li><li><kbd>B</kbd> nhịp vòng icon</li><li><kbd>Q</kbd>/<kbd>W</kbd> cắt bỏ phần trước/sau đầu phát</li><li><kbd>↑</kbd><kbd>↓</kbd> nhảy tới điểm nối trước/sau</li><li><kbd>N</kbd> bật/tắt hút dính</li><li><kbd>+</kbd>/<kbd>−</kbd> hoặc <kbd>Ctrl</kbd>+cuộn: thu phóng timeline</li><li>Nhấp đúp clip: đưa đầu phát về đầu clip</li><li><kbd>Esc</kbd> bỏ chọn</li></ul></details>`;
  }
  openExport(){ this.exportOpen=true; this.player.pause(); $('#vsExportModal',this.root).hidden=false; this.renderExport(); $('#vsExportModal .vs-icon',this.root)?.focus(); }
  closeExport(){ this.exportOpen=false; $('#vsExportModal',this.root).hidden=true; }
  renderExport(){ if(!this.exportOpen) return; $('#vsExportBody',this.root).innerHTML=this.panelExport(); }
  slider(key,label,value,min,max,step=1,unit='',attrs=''){
    return `<label class="vs-slider" ${attrs}><span>${esc(label)}<output>${Math.round(value*100)/100}${unit}</output></span>
      <input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
  }
  panelClip(tab='clip'){
    const c=this.sel?.type==='clip'?this.find():null;
    if(!c) return this.panelProject();
    const m=this.media.get(c.mediaId)||{}, g=c.geo;
    const trim=c.kind==='video'?`<div class="vs-row2">
        <label>Bắt đầu (giây gốc)<input type="number" data-clip="in" step="0.01" min="0" max="${m.duration||0}" value="${c.in.toFixed(2)}"></label>
        <label>Kết thúc (giây gốc)<input type="number" data-clip="out" step="0.01" min="0" max="${m.duration||0}" value="${c.out.toFixed(2)}"></label></div>
      <label class="vs-field">Tốc độ<select data-clip="speed">${[.25,.5,.75,1,1.25,1.5,2,3,4].map(v=>`<option value="${v}" ${v===c.speed?'selected':''}>${v}×</option>`).join('')}</select></label>
      ${c.speed!==1?'<p class="vs-note">Tiếng gốc đổi cao độ theo tốc độ.</p>':''}`
      :`<label class="vs-field">Thời lượng hiển thị (giây)<input type="number" data-clip="hold" step="0.1" min="0.1" max="600" value="${(+c.hold).toFixed(2)}"></label>`;
    const sec=(key,title,inner,def=true)=>`<details class="vs-sec" data-sec="${key}" ${(this.secOpen?.[key]??def)?'open':''}><summary>${title}</summary><div class="vs-sec-body">${inner}</div></details>`;
    const idx=this.project.clips.indexOf(c);
    const head=`<div class="vs-sel-head"><div class="vs-thumb" ${m.thumb?`style="background-image:url('${m.thumb}')"`:''}></div><div><h3 class="vs-h">${c.kind==='freeze'?'Khung đóng băng · ':''}${esc(m.name||'Clip')}</h3><p class="vs-sub">Clip ${idx+1}/${this.project.clips.length} · ${fmt(clipLength(c))} trên timeline</p></div></div>`;
    if(tab==='color') return this.panelColorTabs(c);
    if(tab==='audio') return head+`${this.slider('volume','Âm lượng tiếng gốc',Math.round(c.volume*100),0,100,1,'%','data-clipslider')}
      <label class="vs-check"><input type="checkbox" data-clip="muted" ${c.muted?'checked':''}> Tắt tiếng clip này</label>
      ${this.denoiseUI(c,'data-clipslider')}`;
    if(tab==='speed') return head+trim;
    if(tab==='anim') return head+`${this.slider('fadeIn','Hiện dần từ đen',c.fadeIn,0,2,.1,' s','data-clipslider')}
        ${this.slider('fadeOut','Tắt dần về đen',c.fadeOut,0,2,.1,' s','data-clipslider')}
        ${idx>0?`<button type="button" class="vs-btn sm" data-act="showTrans">⧓ Chuyển cảnh vào clip: ${esc(transitions[c.transition?.type||'none'])} – đổi</button>`:'<p class="vs-hint">Chuyển cảnh đặt ở đầu clip thứ 2 trở đi.</p>'}`;
    if(tab==='mask') return head+this.panelMaskKey(c)
      +(c.kind==='video'?sec('subject','Tách chủ thể'+(this.subjectInfo(c).have?' · đã tách':''),this.panelSubject(c),true):'');
    return head+`
      <div class="vs-quick">
        <button type="button" class="vs-tool" data-act="split" title="Tách tại playhead (S)">✂<span>Tách</span></button>
        <button type="button" class="vs-tool" data-act="dup" title="Nhân bản">⧉<span>Nhân bản</span></button>
        ${c.kind==='video'?'<button type="button" class="vs-tool" data-act="freeze" title="Đóng băng khung tại playhead">❄<span>Đóng băng</span></button>':''}
        <button type="button" class="vs-tool" data-act="cropTool" title="Cắt khung hình (crop)">⛶<span>Cắt khung</span></button>
        <button type="button" class="vs-tool danger" data-act="delete" title="Xóa (Del)">✕<span>Xóa</span></button>
      </div>
      ${sec('frame','Khung hình',`<div class="vs-seg" role="group" aria-label="Cách đặt hình">
          <button type="button" data-geo-fit="fill" aria-pressed="${g.fit!=='fit'}">Lấp đầy khung</button>
          <button type="button" data-geo-fit="fit" aria-pressed="${g.fit==='fit'}">Hiện trọn hình</button></div>
        <div class="vs-btnrow">
          <button type="button" class="vs-btn sm" data-act="rotate">⟳ Xoay 90°</button>
          <button type="button" class="vs-btn sm" data-act="flipH" aria-pressed="${!!g.flipH}">Lật ngang</button>
          <button type="button" class="vs-btn sm" data-act="flipV" aria-pressed="${!!g.flipV}">Lật dọc</button>
          <button type="button" class="vs-btn sm" data-act="resetGeo">Đặt lại</button></div>`)}
      ${sec('motion','Chuyển động & keyframe',this.panelMotion(c).replace('<h4 class="vs-h4">Chuyển động & keyframe</h4>',''))}
      ${sec('crop','Cắt khung (crop)'+(g.crop?' · đang cắt':''),`<div class="vs-chips" role="group" aria-label="Tỷ lệ cắt">${[['free','Tự do'],['frame','Vừa khung '+(this.project.canvas?.ratio||'9:16')],['9:16','9:16'],['4:5','4:5'],['1:1','1:1'],['3:4','3:4'],['16:9','16:9']].map(([k,l])=>`<button type="button" data-crop-ratio="${k}">${l}</button>`).join('')}</div>
        <p class="vs-hint">Chọn tỷ lệ để cắt giữa khung, rồi kéo các thanh để dời vùng cắt.</p>`+`${['left','right','top','bottom'].map(k=>this.slider(k,{left:'Cắt trái',right:'Cắt phải',top:'Cắt trên',bottom:'Cắt dưới'}[k],Math.round(cropSides(g.crop)[k]*100),0,45,1,'%','data-cropslider')).join('')}
        <button type="button" class="vs-btn sm" data-act="resetCrop">Bỏ cắt</button>`,!!g.crop)}`;
  }
  // The clip's "Màu" tab: filter, beauty, light, colour, HSL, curves, effects — one sub-tab at a time.
  panelColorTabs(c){
    const tabs=[['beauty','Làm đẹp'],['light','Ánh sáng'],['color','Màu sắc'],['hsl','HSL'],['curve','Đường cong'],['fx','Hiệu ứng']];
    return `<div class="vs-subtabs" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" data-adjtab="${k}" aria-selected="${this.adjTab===k}">${l}</button>`).join('')}</div>
      ${this.panelColor({tab:this.adjTab,target:c})}`;
  }
  // "Mặt nạ" + "Phông xanh" for a clip or a PiP layer.
  panelMaskKey(o){
    const mk=maskOn(o.mask)?o.mask:null, k=o.key, isClip=!o.kind||o.kind!=='pip';
    const kinds=Object.entries(maskKinds).map(([id,l])=>`<button type="button" class="vs-chip" data-mask-kind="${id}" aria-pressed="${(mk?.kind||'none')===id}">${l}</button>`).join('');
    const ms=(key,label,v,min,max,unit)=>this.slider(key,label,v,min,max,1,unit,'data-mkslider');
    const maskBody=mk?`${ms('x','Vị trí ngang',Math.round(mk.x*100),-50,50,'%')}${ms('y','Vị trí dọc',Math.round(mk.y*100),-50,50,'%')}
      ${mk.kind==='linear'?'':`${mk.kind==='mirror'?'':ms('w','Rộng',Math.round(mk.w*100),5,150,'%')}${ms('h',mk.kind==='mirror'?'Độ dày dải':'Cao',Math.round(mk.h*100),5,150,'%')}`}
      ${ms('angle','Xoay',Math.round(mk.angle||0),-180,180,'°')}${ms('feather','Làm mềm cạnh',Math.round(mk.feather||0),0,100,'')}
      ${mk.kind==='rect'?ms('round','Bo góc',Math.round(mk.round||0),0,100,''):''}
      <label class="vs-check"><input type="checkbox" data-mk="invert" ${mk.invert?'checked':''}> Đảo ngược (giữ phần bên ngoài)</label>
      <p class="vs-hint">${isClip?'Phần bị che hiện nền khung hình (đen / màu / mờ ở mục Nền).':'Phần bị che để lộ video bên dưới.'}</p>`:'';
    const ks=(key,label,v)=>this.slider(key,label,v,0,100,1,'','data-kyslider');
    const keyBody=k?.on?`<div class="vs-row2"><label>Màu nền cần xóa<input type="color" data-ky="color" value="${k.color||'#00b140'}"></label>
        <div class="vs-btnrow"><button type="button" class="vs-btn sm" data-key-color="#00b140">Xanh lá</button><button type="button" class="vs-btn sm" data-key-color="#0047bb">Xanh dương</button></div></div>
      <button type="button" class="vs-btn" data-act="keyPick" aria-pressed="${this.picking==='key'}">⌖ Hút màu trên khung xem trước</button>
      ${ks('sim','Độ mạnh (xóa rộng hơn)',k.sim??40)}${ks('smooth','Làm mềm viền',k.smooth??20)}${ks('spill','Khử viền màu ám',k.spill??50)}`:'';
    return `<h4 class="vs-h4">Mặt nạ</h4><div class="vs-chips">${kinds}</div>${maskBody}
      <h4 class="vs-h4">Xóa phông (phông xanh)</h4>
      <label class="vs-check"><input type="checkbox" data-ky="on" ${k?.on?'checked':''}> Bật xóa phông theo màu</label>${keyBody}`;
  }
  // Clips under a behind-subject text that still need a matte.
  clipsUnder(t){ return segments(this.project).filter(s=>s.start<t.end&&s.end>t.start&&s.clip.kind==='video').map(s=>s.clip); }
  behindHint(t){
    const need=this.clipsUnder(t).filter(c=>!this.subjectInfo(c).have), busy=need.some(c=>this.subjects.progress(c.mediaId)!==null);
    if(!need.length) return '<p class="vs-note">✓ Chữ đang nằm sau chủ thể (người / bó hoa che lên chữ).</p>';
    return `<p class="vs-note warn">${busy?'Đang tách chủ thể cho clip bên dưới… chữ sẽ nằm sau khi xong.':'Clip bên dưới chưa tách chủ thể nên chữ đang nằm trên.'}</p>${busy?'':'<button type="button" class="vs-btn sm primary" data-act="subjectForText">✦ Tách chủ thể ngay</button>'}`;
  }
  // Share of the clip's source range that already has a subject matte.
  subjectInfo(c){ const cov=this.subjects.covers(c.mediaId,c.in,c.out); return {cov,have:cov>.9}; }
  panelSubject(c){
    const prog=this.subjects.progress(c.mediaId), {cov,have}=this.subjectInfo(c);
    if(prog!==null) return `<p class="vs-note" data-subj-status>Đang tách chủ thể… ${Math.round(prog*100)}%</p><div class="vs-progress"><span style="width:${Math.round(prog*100)}%"></span></div>
      <button type="button" class="vs-btn sm" data-act="subjectStop">Dừng</button>`;
    if(this.lassoing===c.id) return `<p class="vs-note">Khoanh quanh chủ thể trên khung xem trước.</p><button type="button" class="vs-btn sm" data-act="subjectLassoCancel">Hủy khoanh</button>`;
    return `
      ${cov>0?`<p class="vs-note">${have?'✓ Đã tách cho cả clip.':`Đã tách ${Math.round(cov*100)}% đoạn clip này.`}</p>`:''}
      <div class="vs-btnrow"><button type="button" class="vs-btn primary" data-act="subjectAuto">✦ ${cov>0?'Tách lại tự động':'Tự nhận chủ thể'}</button>
        <button type="button" class="vs-btn" data-act="subjectLasso" title="Vẽ vòng quanh chủ thể ở khung đầu clip khi tự nhận chưa đúng">✎ Khoanh chủ thể</button></div>
      ${cov>0?`<label class="vs-check"><input type="checkbox" id="vsShowMask" ${this.player.view.showMask?'checked':''}> Tô xanh vùng đã tách để kiểm tra</label>
      <button type="button" class="vs-btn sm danger" data-act="subjectClear">Xóa dữ liệu tách</button>`:''}
      `;
  }
  async runSubject(c,loop=null,quiet=false){
    const m=this.media.get(c.mediaId); if(!m?.blob) return this.toast('Clip thiếu tệp gốc.','warn');
    if(!quiet){ this.sel={type:'clip',id:c.id}; (this.secOpen??={}).subject=true; } this.renderInspector();
    let last=0;
    try{
      const r=await this.subjects.process(m,c.in,c.out,{loop,onProgress:p=>{ const now=performance.now(); if(now-last<250) return; last=now;
        const el=this.root.querySelector('[data-subj-status]'); if(el){ el.textContent=`Đang tách chủ thể… ${Math.round(p*100)}%`; const bar=el.nextElementSibling?.querySelector('span'); if(bar) bar.style.width=Math.round(p*100)+'%'; } }});
      this.toast(`Đã tách chủ thể (${r.frames} khung, ${r.method==='border'?'nền trơn':'AI'}). Bật “Tô xanh vùng đã tách” để kiểm tra viền.`);
    }catch(e){ if(e?.name!=='AbortError') this.toast(e.message||'Không tách được chủ thể.','error'); else this.toast('Đã dừng tách chủ thể.'); }
    this.renderAll();
  }
  panelStyle(){
    const has=this.project.clips.length;
    const card=(n,title,from,desc,body)=>`<section class="vs-style-card"><header><span class="n">${n}</span><div><h4>${title}</h4></div></header><p>${desc}</p><div class="vs-btnrow">${body}</div></section>`;
    return `<h3 class="vs-h">Mẫu dựng nhanh</h3>
      
      ${has?'':'<p class="vs-hint">Chưa có clip.</p>'}
      ${card(1,'Hoa Pastel Douyin','','Màu trong, dịu, hơi cổ điển; trắng trung tính không ám vàng. Cắt thẳng theo nhịp khoảng 3 giây.',
        `<button type="button" class="vs-btn primary" data-act="stylePastel" ${has?'':'disabled'}>Áp màu cho mọi clip</button><button type="button" class="vs-btn" data-act="styleTrim3" ${has?'':'disabled'}>Cắt gọn mỗi clip ≤ 3 giây</button>`)}
      ${card(2,'Chuyển cảnh tốc độ mượt','','Clip trước tăng tốc, phóng vào và nhòe; clip sau lao tới rồi chậm lại. Kèm màu pastel.',
        `<button type="button" class="vs-btn primary" data-act="styleRamp" ${has>1?'':'disabled title="Cần ít nhất 2 clip"'}>Áp cho mọi điểm nối</button><button type="button" class="vs-btn" data-template="subtitle">+ Phụ đề gọn</button>`)}
      ${card(3,'Chữ điện ảnh','','Tiêu đề 2 tầng, chữ bay từng từ có vệt sáng, chữ trượt nhòe có gạch chân.',
        `<button type="button" class="vs-btn" data-template="cine-title">+ Tiêu đề 2 tầng</button><button type="button" class="vs-btn" data-template="cine-fly">+ Chữ bay ánh sáng</button><button type="button" class="vs-btn" data-template="cine-slide">+ Trượt nhòe</button><button type="button" class="vs-btn" data-act="stylePastel" ${has?'':'disabled'}>Áp màu pastel</button>`)}
      ${card(4,'Vòng icon xoay','','Icon xếp vòng tròn, trồi lên nửa trên, xoay giật theo nhịp tay chạm.',
        `<button type="button" class="vs-btn primary" data-act="addWheel">Chọn icon & tạo vòng</button>`)}
      ${card(5,'Mở đầu & kết thúc','','Mở đầu: chữ to, video chỉ hiện trong nét chữ, chữ khép lại rồi màn tách đôi. Kết thúc: video thu vào khung tròn viền trắng + chữ kêu gọi theo dõi.',
        `<button type="button" class="vs-btn primary" data-act="addIntro" ${has?'':'disabled'}>+ Chữ lồng video (đầu video)</button><button type="button" class="vs-btn" data-act="addOutro" ${has?'':'disabled'}>+ Khung tròn kết thúc</button>`)}`;
  }
  // Built-in stickers grouped (Hoa & lá, Dễ thương…) with a filter row; thumbnails are cached.
  stickerThumb(k){ (this.thumbs??=new Map()); if(!this.thumbs.has(k)) this.thumbs.set(k,builtinCanvas(k).toDataURL()); return this.thumbs.get(k); }
  stickerPicker(attr,current=null,small=false){
    const g=this.stickerGroup||'all', groups=builtinGroups.filter(([id])=>g==='all'||id===g);
    return `<div class="vs-chips" role="group" aria-label="Nhóm sticker">${[['all','Tất cả'],...builtinGroups.map(([id,l])=>[id,l])].map(([id,l])=>`<button type="button" data-sticker-group="${id}" aria-pressed="${g===id}">${l}</button>`).join('')}</div>
      ${groups.map(([,l,ids])=>`${g==='all'?`<h5 class="vs-h5">${l}</h5>`:''}<div class="vs-sticker-grid ${small?'sm':''}" role="group" aria-label="${l}">${ids.map(k=>`<button type="button" ${attr}="${k}" ${current!=null?`aria-pressed="${current===k}"`:''} title="${esc(builtinStickers[k])}"><img alt="" loading="lazy" src="${this.stickerThumb(k)}"><span>${esc(builtinStickers[k])}</span></button>`).join('')}</div>`).join('')}`;
  }
  overlayLabel(x){
    return x.kind==='wheel'?'◎ Vòng icon ('+x.icons.length+')':x.kind==='doodle'?'✎ Vẽ tay':x.kind==='outro'?'◯ Kết thúc':x.kind==='adjust'?'☀ Lớp điều chỉnh'
      :x.kind==='pip'?'⧉ '+esc(this.media.get(x.mediaId)?.name||'Lớp phủ'):'▣ '+esc(x.builtin?builtinStickers[x.builtin]:this.media.get(x.mediaId)?.name||'Ảnh');
  }
  dnStatus(item){
    const m=this.media.get(item.mediaId), s=denoiseStep(item.denoise); if(!s||!m) return '';
    const p=denoiseProgress(m,s);
    return `<p class="vs-note" data-dn-status="${esc(m.id+'|'+s)}">${p===1?'✓ Đã lọc ồn – bấm phát để nghe.':`Đang lọc ồn… ${Math.round((p||0)*100)}%`}</p>`;
  }
  denoiseUI(item,attr){
    return `${this.slider('denoise','Giảm tiếng ồn',denoiseStep(item.denoise),0,100,10,'%',attr)}
      ${this.dnStatus(item)}`;
  }
  // Starts the noise-reduction passes that are needed and keeps their status text current.
  kickDenoise(){
    const p=this.project; if(!p) return;
    const items=[...p.clips.filter(c=>c.kind==='video'),...p.audio,...p.overlays.filter(o=>o.kind==='pip'&&!o.isImage)].filter(x=>x.denoise>0);
    this.dnSubs??=new Set();
    for(const it of items){ const m=this.media.get(it.mediaId); if(!m) continue; const s=denoiseStep(it.denoise), key=m.id+'|'+s;
      if(this.dnSubs.has(key)){ denoisedNow(m,s); continue; } this.dnSubs.add(key);
      denoisedNow(m,s,ev=>{ const el=this.root.querySelector(`[data-dn-status="${CSS.escape(key)}"]`);
        if(ev==='done'){ if(el) el.textContent='✓ Đã lọc ồn – bấm phát để nghe.'; this.toast('Đã lọc tiếng ồn xong. Bấm phát để nghe.'); }
        else if(ev==='error'){ this.dnSubs.delete(key); if(el) el.textContent='Không lọc được tiếng ồn cho tệp này.'; }
        else if(el) el.textContent=`Đang lọc ồn… ${Math.round(ev*100)}%`; }); }
  }
  panelOverlay(mode='lib'){
    const p=this.project, o=this.sel?.type==='overlay'?this.find():null;
    const list=p.overlays.map(x=>`<li><button type="button" data-select-overlay="${x.id}" aria-pressed="${x.id===o?.id}">${this.overlayLabel(x)} <small>${fmt(x.start)}–${fmt(x.end)}</small></button></li>`).join('');
    const times=`<div class="vs-row2"><label>Bắt đầu (giây)<input type="number" data-ov="start" step="0.1" min="0" value="${o?.start.toFixed(2)}"></label><label>Kết thúc (giây)<input type="number" data-ov="end" step="0.1" min="0" value="${o?.end.toFixed(2)}"></label></div>`;
    let editor='';
    if(o?.kind==='wheel'){
      const icons=o.icons.map((id,i)=>{ const m=this.media.get(id); return `<div class="vs-icon-cell"><div class="vs-thumb" style="${m?.thumb?`background-image:url('${m.thumb}')`:''}"></div><button type="button" class="vs-btn sm" data-replace-icon="${i}">Thay</button><button type="button" class="vs-icon" data-remove-icon="${i}" aria-label="Bỏ icon">✕</button></div>`; }).join('');
      editor=`<h4 class="vs-h4">Icon (${o.icons.length})</h4><div class="vs-icon-grid">${icons}</div>
        <button type="button" class="vs-btn sm" data-act="addIcons">+ Thêm icon</button>
        <h4 class="vs-h4">Nhịp xoay (${(o.beats||[]).length})</h4>
        
        <div class="vs-btnrow"><button type="button" class="vs-btn primary" data-act="beatHere">♦ Thêm nhịp tại playhead <kbd>B</kbd></button>
          <label class="vs-mini">Chia đều mỗi<select id="vsBeatEvery">${[.4,.5,.6,.8,1,1.5].map(v=>`<option value="${v}" ${v===.8?'selected':''}>${v}s</option>`).join('')}</select></label><button type="button" class="vs-btn sm" data-act="beatEven">Chia</button>
          ${(o.beats||[]).length?'<button type="button" class="vs-btn sm danger" data-act="beatClear">Xóa mọi nhịp</button>':''}</div>
        <div class="vs-chips">${(o.beats||[]).map((b,i)=>`<button type="button" class="vs-chip" data-beat="${i}" title="Bấm để xóa nhịp này">${fmt(o.start+b)} ✕</button>`).join('')}</div>
        <h4 class="vs-h4">Vị trí & kiểu</h4>
        
        ${this.slider('radius','Bán kính vòng',Math.round(o.radius*100),8,70,1,'%','data-ovslider')}
        ${this.slider('size','Cỡ icon',Math.round(o.size*100),4,35,1,'%','data-ovslider')}
        ${this.slider('opacity','Độ đậm',Math.round(o.opacity*100),20,100,1,'%','data-ovslider')}
        <div class="vs-row2"><label>Phần hiện<select data-ov="half"><option value="top" ${o.half==='top'?'selected':''}>Nửa trên (trồi lên)</option><option value="full" ${o.half==='full'?'selected':''}>Cả vòng</option><option value="bottom" ${o.half==='bottom'?'selected':''}>Nửa dưới</option></select></label>
          <label>Chiều xoay<select data-ov="dir"><option value="1" ${o.dir!==-1?'selected':''}>Theo kim đồng hồ</option><option value="-1" ${o.dir===-1?'selected':''}>Ngược kim</option></select></label></div>
        <label class="vs-check"><input type="checkbox" data-ov="pop" ${o.pop?'checked':''}> Icon bật ra lúc xuất hiện</label>
        <label class="vs-check"><input type="checkbox" data-ov="blur" ${o.blur?'checked':''}> Nhòe chuyển động khi xoay</label>
        ${times}
        
        <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="previewOverlay">▶ Xem lại</button><button type="button" class="vs-btn danger" data-act="deleteOverlay">Xóa lớp này</button></div>`;
    } else if(o?.kind==='doodle'){
      editor=`<h4 class="vs-h4">Vẽ tay (${o.strokes.length} nét)</h4>
        <button type="button" class="vs-btn ${this.drawing?'on-key':'primary'} big" data-act="toggleDraw">${this.drawing?'✓ Xong – tắt bút':'✎ Bật bút để vẽ trên khung xem trước'}</button>
        
        <div class="vs-row2"><label>Màu bút<input type="color" data-ov="color" value="${o.color}"></label><label>Thời gian vẽ ra<select data-ov="drawDur">${[.8,1.2,1.5,2,3,4].map(v=>`<option value="${v}" ${o.drawDur===v?'selected':''}>${v} giây</option>`).join('')}</select></label></div>
        ${this.slider('width','Độ dày nét',Math.round(o.width*1000)/10,.3,3,.1,'%','data-ovslider')}
        <label class="vs-check"><input type="checkbox" data-ov="wobble" ${o.wobble?'checked':''}> Rung nét như vẽ tay</label>
        <label class="vs-check"><input type="checkbox" data-ov="glow" ${o.glow?'checked':''}> Phát sáng nhẹ</label>
        <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="undoStroke" ${o.strokes.length?'':'disabled'}>↶ Bỏ nét cuối</button><button type="button" class="vs-btn danger" data-act="clearStrokes" ${o.strokes.length?'':'disabled'}>Xóa hết nét</button></div>
        ${times}
        <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="previewOverlay">▶ Xem lại</button><button type="button" class="vs-btn danger" data-act="deleteOverlay">Xóa lớp này</button></div>`;
    } else if(o?.kind==='outro'){
      editor=`<h4 class="vs-h4">Khung tròn kết thúc</h4>
        ${this.slider('radius','Cỡ khung tròn',Math.round(o.radius*100),10,48,1,'%','data-ovslider')}
        ${this.slider('cy','Vị trí dọc',Math.round(o.cy*100),20,70,1,'%','data-ovslider')}
        <div class="vs-row2"><label>Màu viền<input type="color" data-ov="ring" value="${o.ring}"></label><label>Màu nền<input type="color" data-ov="bg" value="${o.bg}"></label></div>
        ${times}
        <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="previewOverlay">▶ Xem lại</button><button type="button" class="vs-btn danger" data-act="deleteOverlay">Xóa lớp này</button></div>`;
    } else if(o?.kind==='adjust'){
      editor=`<h4 class="vs-h4">Lớp điều chỉnh</h4>
        
        ${times}
        <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="adjustFull" title="Kéo dài lớp cho cả video">Áp cho cả video</button><button type="button" class="vs-btn danger" data-act="deleteOverlay">Xóa lớp này</button></div>
        ${this.panelColorTabs(o)}`;
    } else if(o?.kind==='pip'){
      const m=this.media.get(o.mediaId);
      const ptabs=[['basic','Cơ bản'],['mask','Mặt nạ & phông'],['blend','Hòa trộn'],...(o.isImage?[]:[['audio','Âm thanh']])];
      if(!ptabs.some(([k])=>k===this.ptab)) this.ptab='basic';
      const pt=`<div class="vs-subtabs" role="tablist">${ptabs.map(([k,l])=>`<button type="button" role="tab" data-ptab="${k}" aria-selected="${this.ptab===k}">${l}</button>`).join('')}</div>`;
      const pact=`<div class="vs-btnrow"><button type="button" class="vs-btn" data-act="previewOverlay">▶ Xem lại</button><button type="button" class="vs-btn danger" data-act="deleteOverlay">Xóa lớp này</button></div>`;
      const phead=`<div class="vs-icon-cell big"><div class="vs-thumb" style="${m?.thumb?`background-image:url('${m.thumb}')`:''}"></div><span>${esc(m?.name||'Thiếu tệp')}</span></div>`;
      if(this.ptab==='mask') editor=phead+pt+this.panelMaskKey(o)+pact;
      else if(this.ptab==='blend') editor=phead+pt+`<label class="vs-field">Chế độ hòa trộn<select data-ov="blend">${Object.entries(blendModes).map(([k,l])=>`<option value="${k}" ${(o.blend||'source-over')===k?'selected':''}>${l}</option>`).join('')}</select></label>
        ${this.slider('opacity','Độ đậm',Math.round((o.opacity??1)*100),10,100,1,'%','data-ovslider')}
        <p class="vs-hint">Nhân: giữ phần tối (chữ ký, nét vẽ trên nền trắng). Màn hình / Cộng: giữ phần sáng (lửa, bụi sáng, light leak trên nền đen). Lớp phủ / Ánh sáng dịu: trộn kết cấu.</p>`+pact;
      else if(this.ptab==='audio') editor=phead+pt+`${this.slider('volume','Âm lượng',Math.round((o.volume??1)*100),0,100,1,'%','data-ovslider')}
        <label class="vs-check"><input type="checkbox" data-ov="muted" ${o.muted?'checked':''}> Tắt tiếng lớp phủ</label>
        ${this.denoiseUI(o,'data-ovslider')}`+pact;
      else editor=phead+pt+`
        ${this.slider('w','Kích thước',Math.round(o.w*100),10,100,1,'%','data-ovslider')}
        ${this.slider('x','Ngang',Math.round(o.x*100),0,100,1,'%','data-ovslider')}
        ${this.slider('y','Dọc',Math.round(o.y*100),0,100,1,'%','data-ovslider')}
        ${this.slider('angle','Xoay',Math.round(o.angle||0),-180,180,1,'°','data-ovslider')}
        ${this.slider('opacity','Độ đậm',Math.round((o.opacity??1)*100),10,100,1,'%','data-ovslider')}
        ${this.slider('round','Bo góc',Math.round(o.round||0),0,50,1,'%','data-ovslider')}
        <div class="vs-row2"><label class="vs-check"><input type="checkbox" data-ov="border" ${o.border?'checked':''}> Viền</label><label>Màu viền<input type="color" data-ov="borderColor" value="${o.borderColor||'#ffffff'}"></label></div>
        <label class="vs-field">Xuất hiện<select data-ov="anim">${Object.entries(pipAnims).map(([k,l])=>`<option value="${k}" ${o.anim===k?'selected':''}>${l}</option>`).join('')}</select></label>
        ${times}
        ${o.isImage?'':`<label class="vs-field">Bắt đầu từ giây (trong tệp)<input type="number" data-ov="in" step="0.1" min="0" max="${m?.duration||0}" value="${(o.in||0).toFixed(2)}"></label>`}
        `+pact;
    } else if(o){
      const m=this.media.get(o.mediaId), thumb=o.builtin?builtinCanvas(o.builtin).toDataURL():m?.thumb;
      editor=`<div class="vs-icon-cell big"><div class="vs-thumb" style="${thumb?`background-image:url('${thumb}')`:''}"></div><span>${esc(o.builtin?builtinStickers[o.builtin]:m?.name||'Ảnh')}</span></div>
        <button type="button" class="vs-btn primary" data-act="anotherSticker">+ Thêm sticker khác</button>
        <h4 class="vs-h4">Đổi hình sticker đang chọn</h4>
        ${this.stickerPicker('data-swap-builtin',o.builtin,true)}
        <button type="button" class="vs-btn sm" data-act="replaceSticker">🖼 Dùng ảnh của bạn…</button>
        <p class="vs-note">Ảnh PNG nền trong suốt (logo, xe đạp, nhân vật…) chạy đẹp nhất.</p>
        <label class="vs-field">Di chuyển<select data-ov="move">${Object.entries(stickerMoves).map(([k,l])=>`<option value="${k}" ${(o.move?.kind||'none')===k?'selected':''}>${l}</option>`).join('')}</select></label>
        ${this.slider('w','Kích thước',Math.round(o.w*100),5,100,1,'%','data-ovslider')}
        ${this.slider('x','Ngang',Math.round(o.x*100),0,100,1,'%','data-ovslider')}
        ${this.slider('y','Dọc',Math.round(o.y*100),0,100,1,'%','data-ovslider')}
        ${this.slider('angle','Xoay',Math.round(o.angle||0),-180,180,1,'°','data-ovslider')}
        ${this.slider('opacity','Độ đậm',Math.round((o.opacity??1)*100),10,100,1,'%','data-ovslider')}
        <label class="vs-field">Hiệu ứng<select data-ov="anim">${Object.entries(stickerAnims).map(([k,l])=>`<option value="${k}" ${o.anim===k?'selected':''}>${l}</option>`).join('')}</select></label>
        ${times}
        <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="previewOverlay">▶ Xem lại</button><button type="button" class="vs-btn danger" data-act="deleteOverlay">Xóa lớp này</button></div>`;
    }
    if(mode==='edit'){
      const i=p.overlays.indexOf(o), n=p.overlays.length;
      const order=o&&n>1?`<div class="vs-order" role="group" aria-label="Thứ tự lớp"><span>Thứ tự lớp ${n-i}/${n}</span>
        <button type="button" class="vs-btn sm" data-act="layerUp" ${i>=n-1?'disabled':''} title="Đưa lên trên một lớp">▲ Lên trên</button>
        <button type="button" class="vs-btn sm" data-act="layerDown" ${i<=0?'disabled':''} title="Đưa xuống dưới một lớp">▼ Xuống dưới</button>
        <button type="button" class="vs-btn sm" data-act="layerTop" ${i>=n-1?'disabled':''}>Trên cùng</button></div>`:'';
      return `<h3 class="vs-h">${o?.kind==='pip'?'Lớp phủ':o?.kind==='adjust'?'Lớp điều chỉnh':'Lớp chồng'}</h3>${order}${editor}`;
    }
    return `<h3 class="vs-h">Sticker & lớp chồng</h3>
      <div class="vs-btnrow"><button type="button" class="vs-btn primary" data-act="addWheel">◎ + Vòng icon xoay</button><button type="button" class="vs-btn" data-act="addSticker">▣ + Ảnh / logo</button>
        <button type="button" class="vs-btn" data-act="addDoodle">✎ + Vẽ tay</button><button type="button" class="vs-btn" data-act="addOutro">◯ + Khung kết thúc</button>
        <button type="button" class="vs-btn" data-act="addRunner">➜ + Sticker chạy ngang</button><button type="button" class="vs-btn" data-act="addFlowers">✿ + Rải sticker hoa</button></div>
      <h4 class="vs-h4">Lớp phủ & lớp điều chỉnh</h4>
      <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="pickPip">⧉ + Lớp phủ video/ảnh</button><button type="button" class="vs-btn" data-act="addAdjust">☀ + Lớp điều chỉnh</button></div>
      
      <h4 class="vs-h4">Thêm sticker</h4><p class="vs-hint">Bấm vào hình để <b>thêm một sticker mới</b> vào video tại đầu phát. Bấm nhiều hình để thêm nhiều sticker.</p>
      ${this.stickerPicker('data-builtin')}
      ${p.overlays.length?`<h4 class="vs-h4">Lớp trong video</h4><ul class="vs-list">${list}</ul>`:'<p class="vs-note">Chưa có lớp nào.</p>'}`;
  }
  // Start time for a new layer of the given length: at the playhead, but never past the
  // end of the video (a layer added with the playhead at the end would never show).
  layerStart(len){ const total=duration(this.project); return clamp(this.player.t,0,Math.max(0,total-Math.min(len,total))); }
  addAdjust(){
    const total=duration(this.project); if(!total) return this.toast('Thêm clip vào timeline trước.','warn');
    const c=this.currentClip(), seg=c&&segments(this.project).find(s=>s.clip.id===c.id);
    // Default span: the clip under the playhead (CapCut drops it over the current clip).
    const o=seg?newAdjust(seg.start,seg.end):newAdjust(Math.min(this.player.t,Math.max(0,total-3)),Math.min(total,this.player.t+3));
    this.change(p=>p.overlays.push(o)); this.sel={type:'overlay',id:o.id}; this.colorClip=o.id; this.renderAll();
    this.toast('Đã thêm lớp điều chỉnh. Chỉnh ánh sáng/màu ở khung bên phải; kéo mép dải trên làn Lớp để đổi đoạn áp dụng.');
  }
  addPip(id){
    const m=this.media.get(id); if(!m||!['video','image'].includes(m.type)) return;
    const total=duration(this.project); if(!total) return this.toast('Thêm clip chính vào timeline trước, rồi chồng lớp phủ lên.','warn');
    const t0=Math.min(this.player.t,Math.max(0,total-.5)), o=newPip(t0,m,total);
    this.change(p=>p.overlays.push(o)); this.sel={type:'overlay',id:o.id}; this.renderAll();
    this.player.pause(); this.player.seek(Math.min(t0+.6,o.end-.05)); // past the fade-in, so the new layer is visible
    this.toast('Đã thêm lớp phủ. Kéo trên khung xem trước để đặt vị trí; chỉnh cỡ, bo góc ở bảng bên phải.');
  }
  // Open a hidden picker and resolve with the chosen image files.
  pickImages(multiple){
    return new Promise(res=>{ const i=document.createElement('input'); i.type='file'; i.accept='image/*'; i.multiple=multiple; i.onchange=()=>res([...i.files]); i.click(); });
  }
  async addWheel(){
    const files=(await this.pickImages(true)).filter(f=>f.type.startsWith('image/')); if(!files.length) return;
    if(files.length<3) this.toast('Vòng icon đẹp nhất với 6–12 icon. Có thể thêm icon sau.','warn');
    const added=await this.importFiles(files,{asset:true}); if(!added.length) return;
    const total=duration(this.project), t0=Math.min(this.player.t,Math.max(0,total-1)), o=newWheel(t0,added.map(m=>m.id));
    o.end=total>t0+1?Math.min(total,t0+4):t0+4;
    for(let b=.6;b<o.end-o.start-.3;b+=.8) o.beats.push(+b.toFixed(2)); // a starting rhythm; tap B to set your own
    this.change(p=>p.overlays.push(o)); this.sel={type:'overlay',id:o.id}; this.renderAll();
    this.player.pause(); this.player.seek(o.start); this.player.play();
    this.toast('Đã tạo vòng icon với nhịp mẫu mỗi 0,8 giây. Muốn khớp tay chạm ly: Xóa mọi nhịp → phát video → bấm B đúng lúc chạm.');
  }
  async addSticker(){
    const files=(await this.pickImages(false)); if(!files.length) return;
    const added=await this.importFiles(files,{asset:true}); if(!added.length) return;
    const o=newSticker(this.layerStart(4),added[0].id); const total=duration(this.project); if(total>o.start+.5) o.end=Math.min(total,o.end);
    this.change(p=>p.overlays.push(o)); this.sel={type:'overlay',id:o.id}; this.renderAll(); this.player.pause(); this.player.seek(o.start); this.player.play();
  }
  addBeat(){
    const p=this.project, t=this.player.t;
    let o=this.sel?.type==='overlay'?this.find():null;
    if(o?.kind!=='wheel'||t<o.start||t>=o.end) o=p.overlays.find(x=>x.kind==='wheel'&&t>=x.start&&t<x.end);
    if(!o) return this.toast('Không có vòng icon tại vị trí này. Thêm ở tab Lớp hoặc Mẫu.','warn');
    const local=+(t-o.start).toFixed(3);
    if((o.beats||[]).some(b=>Math.abs(b-local)<.12)) return;
    this.change(()=>{ o.beats=[...(o.beats||[]),local].sort((a,b)=>a-b); },!this.player.playing);
    if(this.player.playing) this.renderTimeline();
  }
  applyPastel(){
    const pr=builtInPresets.find(x=>x.id==='pastel-airy');
    this.change(p=>p.clips.forEach(c=>{ c.color.presetId=pr.id; c.color.intensity=100; c.color.adj.curves=structuredClone(pr.curves); }));
  }
  panelTransition(c){
    const i=this.project.clips.indexOf(c);
    if(i<=0) return '<p class="vs-note">Clip đầu tiên không có chuyển cảnh vào.</p>';
    const tr=c.transition||{type:'none',dur:.6};
    return `<h4 class="vs-h4" id="vsTransHead">Chuyển cảnh từ clip trước</h4>
      <div class="vs-trans-grid">${Object.entries(transitions).map(([k,l])=>`<button type="button" class="vs-trans t-${k}" data-trans="${k}" aria-pressed="${tr.type===k}">${l}</button>`).join('')}</div>
      ${tr.type!=='none'?this.slider('dur','Thời lượng chuyển',tr.dur,.2,2,.1,' s','data-transslider'):''}
      <div class="vs-btnrow">${tr.type!=='none'?'<button type="button" class="vs-btn sm" data-act="transAll">Áp kiểu này cho mọi điểm nối</button>':''}</div>`;
  }
  // Scale / position / angle with keyframes. With keyframes, a slider edits the
  // keyframe at the playhead (or adds one), like CapCut.
  panelMotion(c){
    const seg=segments(this.project).find(s=>s.clip.id===c.id), local=clamp(this.player.t-seg.start,0,seg.end-seg.start);
    const inClip=this.player.t>=seg.start&&this.player.t<seg.end, g=geoAt(c,local), keys=c.keys||[];
    const onKey=keys.find(k=>Math.abs(k.t-local)<.5/this.project.export.fps);
    return `<h4 class="vs-h4">Chuyển động & keyframe</h4>
      <div class="vs-motion">${Object.entries(motionPresets).map(([k,v])=>`<button type="button" class="vs-btn sm" data-motion="${k}">${v.name}</button>`).join('')}</div>
      ${this.slider('scale','Phóng to',Math.round(g.scale*100),50,300,1,'%','data-geoslider')}
      ${this.slider('x','Dịch ngang',Math.round(g.x*100),-50,50,1,'%','data-geoslider')}
      ${this.slider('y','Dịch dọc',Math.round(g.y*100),-50,50,1,'%','data-geoslider')}
      ${this.slider('angle','Xoay (độ)',Math.round(g.angle||0),-180,180,1,'°','data-geoslider')}
      <div class="vs-keybar">
        <button type="button" class="vs-icon" data-act="keyPrev" title="Keyframe trước" aria-label="Keyframe trước" ${keys.length?'':'disabled'}>◀◆</button>
        <button type="button" class="vs-btn ${onKey?'on-key':''}" data-act="keyToggle" ${inClip?'':'disabled title="Đưa playhead vào clip này"'}>${onKey?'◆ Xóa keyframe tại đây':'◇ Thêm keyframe tại playhead'}</button>
        <button type="button" class="vs-icon" data-act="keyNext" title="Keyframe sau" aria-label="Keyframe sau" ${keys.length?'':'disabled'}>◆▶</button>
        ${keys.length?'<button type="button" class="vs-btn sm danger" data-act="keyClear">Xóa mọi keyframe</button>':''}
      </div>
      ${keys.length?`<p class="vs-note">${keys.length} keyframe</p>`:''}`;
  }
  panelCanvas(){
    const p=this.project;
    return `<h4 class="vs-h4">Thời lượng mục tiêu</h4>
      <label class="vs-field">Đánh dấu trên timeline<select id="vsTarget">
        ${[['','Không đặt'],[9,'9 giây'],[10,'10 giây'],[15,'15 giây'],[30,'30 giây'],[60,'60 giây']].map(([v,l])=>`<option value="${v}" ${String(p.targetDuration??'')===String(v)?'selected':''}>${l}</option>`).join('')}</select></label>
      ${p.targetDuration&&duration(p)>p.targetDuration+.01?`<p class="vs-note warn">Video dài ${fmt(duration(p))}, vượt mục tiêu ${(duration(p)-p.targetDuration).toFixed(1)} giây.</p>`:''}`;
  }
  // opts.tab: one group only (Điều chỉnh library, everything visible); without it every group (inspector).
  panelColor(opts={}){
    const c=opts.target||this.colorTargetFor();
    if(!c) return '<p class="vs-hint">Chưa có clip.</p>';
    this.colorClip=c.id;
    const tab=opts.tab, all=!!tab, show=k=>!tab||tab===k, adv=all?'':'data-adv', isLayer=c.kind==='adjust';
    const col=c.color, eff=effectiveSettings(col,this.presets), preset=this.presets.find(p=>p.id===col.presetId);
    const group=(title,keys)=>`<h4 class="vs-h4">${title}</h4>`+keys.map(k=>this.slider(k,sliderLabels[k],Math.round(eff[k]),k==='letterbox'||beautyKeys.includes(k)?0:-100,100,1,'',`data-color ${all||quickSliders.includes(k)?'':'data-adv'}`)).join('');
    const h=eff.hsl[this.hslKey];
    return `${tab?'':`<h3 class="vs-h">Màu · ${esc(this.targetName(c))}</h3>`}
      <p class="vs-sub">Bộ lọc: <b>${esc(preset?.name||'Gốc')}</b> · <button type="button" class="vs-link" data-act="showFilters">đổi bộ lọc</button></p>
      ${preset?this.slider('intensity','Cường độ bộ lọc',col.intensity,0,100,1,'%','data-intensity'):''}
      ${isLayer?'':`<div class="vs-btnrow">
        <button type="button" class="vs-btn" data-act="auto" title="Đề xuất từ khung đang xem (dùng cùng thuật toán Tự động của Chỉnh sửa ảnh)">✦ Gợi ý tự động</button>
        <button type="button" class="vs-btn" data-act="wb" aria-pressed="${this.picking}">Cân trắng: chấm vào vùng trắng/xám</button>
      </div>`}
      <div class="vs-compare">
        <button type="button" class="vs-btn" data-hold="before">Giữ để xem gốc</button>
        <label class="vs-check"><input type="checkbox" id="vsSplit" ${this.player.view.split>=0?'checked':''}> Chia đôi trước/sau</label>
      </div>
      ${show('beauty')?`<div class="vs-btnrow"><button type="button" class="vs-btn primary" data-act="beautyNatural" title="Mịn da 40 · Sáng da 15 · Mắt to 20">✦ Đẹp tự nhiên</button><button type="button" class="vs-btn" data-act="beautyOff">Tắt làm đẹp</button></div>`+group('Làm đẹp',beautyKeys)+this.faceNote(eff):''}
      ${show('light')?group('Ánh sáng',toneKeys)+group('Chi tiết',detailKeys):''}${show('color')?group('Màu sắc',colorKeys):''}${show('fx')?group('Hiệu ứng khung',effectKeys):''}
      ${show('hsl')?`<div ${adv}>
        <h4 class="vs-h4">HSL theo dải màu</h4>
        <div class="vs-hsl-chips">${hslRanges.map(([k,l,,hex])=>`<button type="button" data-hsl="${k}" aria-pressed="${k===this.hslKey}" style="--chip:${hex}" title="${l}">${l}</button>`).join('')}</div>
        ${this.slider('h','Sắc (hue)',Math.round(h.h),-100,100,1,'','data-hslslider')}
        ${this.slider('s','Bão hòa',Math.round(h.s),-100,100,1,'','data-hslslider')}
        ${this.slider('l','Độ sáng',Math.round(h.l),-100,100,1,'','data-hslslider')}
      </div>`:''}
      ${show('curve')?`<div ${adv}>
        <h4 class="vs-h4">Đường cong (Curves)</h4>
        <div class="vs-seg" role="group" aria-label="Kênh">${[['master','RGB'],['r','Đỏ'],['g','Lục'],['b','Lam']].map(([k,l])=>`<button type="button" data-curve-ch="${k}" aria-pressed="${k===this.curveCh}">${l}</button>`).join('')}</div>
        <canvas id="vsCurve" width="256" height="256" class="vs-curve" aria-label="Đường cong màu: chấm để thêm điểm, kéo để chỉnh, nhấp đúp để xóa điểm"></canvas>
        
        <button type="button" class="vs-btn sm" data-act="resetCurve">Đặt lại đường cong</button>
      </div>`:''}
      <h4 class="vs-h4">Dùng lại thiết lập</h4>
      <div class="vs-btnrow">
        <button type="button" class="vs-btn" data-act="copyColor">Sao chép màu</button>
        <button type="button" class="vs-btn" data-act="pasteColor" ${this.clipColor?'':'disabled'}>Dán màu</button>
        <button type="button" class="vs-btn" data-act="colorAll">Áp cho mọi clip</button>
        <button type="button" class="vs-btn" data-act="resetColor">Đặt lại màu</button>
      </div>
      <div class="vs-btnrow" ${adv}>
        <button type="button" class="vs-btn" data-act="savePreset">Lưu thành preset</button>
        <button type="button" class="vs-btn" data-act="exportPresets">Xuất preset (.json)</button>
        <label class="vs-btn">Nhập preset<input type="file" id="vsPresetFile" accept=".json,application/json" hidden></label>
        ${preset?.custom?'<button type="button" class="vs-btn danger" data-act="deletePreset">Xóa preset này</button>':''}
      </div>`;
  }
  panelText(mode='lib'){
    const p=this.project, t=this.sel?.type==='text'?this.find():null;
    const grid=`<div class="vs-tpl-grid">${textTemplates.map(x=>`<button type="button" class="vs-tpl tpl-${x.id}" data-template="${x.id}" title="Bấm để thêm chữ “${esc(x.name)}” tại playhead">${esc(x.name)}</button>`).join('')}</div>`;
    const list=p.texts.map(x=>`<li><button type="button" data-select-text="${esc(x.id)}" aria-pressed="${x.id===t?.id}">${esc(x.text.slice(0,40)||'(trống)')} <small>${fmt(x.start)}–${fmt(x.end)}</small></button></li>`).join('');
    const editor=t?`
      <label class="vs-field">Nội dung<textarea data-text="text" rows="2" id="vsTextInput">${esc(t.text)}</textarea></label>
      <div class="vs-row2"><label>Hiệu ứng<select data-text="anim">${Object.entries(textAnimations).map(([k,l])=>`<option value="${k}" ${t.anim===k?'selected':''}>${l}</option>`).join('')}</select></label>
        <label>Đổi kiểu mẫu<select data-text="template"><option value="">— giữ nguyên —</option>${textTemplates.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label></div>
      <div class="vs-row2"><label>Bắt đầu (giây)<input type="number" data-text="start" step="0.1" min="0" value="${t.start.toFixed(2)}"></label>
        <label>Kết thúc (giây)<input type="number" data-text="end" step="0.1" min="0" value="${t.end.toFixed(2)}"></label></div>
      ${this.slider('size','Cỡ chữ',Math.round(t.size*1000)/10,2,12,.1,'%','data-textslider')}
      ${this.slider('y','Vị trí dọc',Math.round(t.y*100),0,100,1,'%','data-textslider')}
      <div class="vs-row2"><label>Màu chữ<input type="color" data-text="color" value="${t.color||'#ffffff'}" ${t.gradient?'disabled title="Mẫu ánh kim dùng màu vàng kim"':''}></label>
        ${usesAccent.has(t.anim)?`<label>Màu nhấn<input type="color" data-text="accent" value="${t.accent||'#FFD166'}"></label>`:'<span></span>'}</div>
      
      ${t.behind?this.behindHint(t):''}
      <details class="vs-adv-box"><summary>Tùy chỉnh thêm</summary>
        <div class="vs-row2"><label>Phông<select data-text="font">${Object.entries(fontNames).map(([k,l])=>`<option value="${k}" ${t.font===k?'selected':''}>${l}</option>`).join('')}</select></label>
        <label>Độ đậm<select data-text="weight">${[[400,'Thường'],[500,'Vừa'],[600,'Đậm vừa'],[700,'Đậm'],[800,'Rất đậm']].map(([v,l])=>`<option value="${v}" ${+t.weight===v?'selected':''}>${l}</option>`).join('')}</select></label></div>
        <div class="vs-row2"><label>Nền khung chữ<span class="vs-inline"><input type="checkbox" data-text="bgOn" ${t.bg?'checked':''}><input type="color" data-text="bg" value="${t.bg?t.bg.slice(0,7):'#1a2621'}"></span></label>
        <label>Dải nền ngang<span class="vs-inline"><input type="checkbox" data-text="bandOn" ${t.band?'checked':''}><input type="color" data-text="band" value="${t.band?t.band.slice(0,7):'#a65a42'}"></span></label></div>
        <label class="vs-check"><input type="checkbox" data-text="outline" ${t.outline?'checked':''}> Viền chữ</label>
        <label class="vs-check"><input type="checkbox" data-text="behind" ${t.behind?'checked':''}> Đặt chữ phía sau chủ thể</label>
        <label class="vs-check"><input type="checkbox" data-text="shadow" ${t.shadow?'checked':''}> Đổ bóng</label>
        <div class="vs-seg" role="group" aria-label="Căn chữ">${[['left','Trái'],['center','Giữa'],['right','Phải']].map(([v,l])=>`<button type="button" data-text-align="${v}" aria-pressed="${t.align===v}">${l}</button>`).join('')}</div>
        ${this.slider('x','Vị trí ngang',Math.round(t.x*100),0,100,1,'%','data-textslider')}
        ${this.slider('spacing','Giãn chữ',Math.round((t.spacing||0)*100),0,30,1,'','data-textslider')}
      </details>
      <div class="vs-btnrow"><button type="button" class="vs-btn" data-act="previewText">▶ Xem lại hiệu ứng</button><button type="button" class="vs-btn" data-act="dupText">Nhân bản</button><button type="button" class="vs-btn danger" data-act="deleteText">Xóa chữ này</button></div>`
      :'';
    if(mode==='edit') return `<h3 class="vs-h">Chữ</h3>${editor}`;
    return `<h3 class="vs-h">Chữ & hiệu ứng</h3>
      
      ${grid}${p.texts.length?`<h4 class="vs-h4">Chữ trong video</h4><ul class="vs-list">${list}</ul>`:''}`;
  }
  panelAudio(mode='lib'){
    const p=this.project, a=this.sel?.type==='audio'?this.find():null, m=a&&this.media.get(a.mediaId);
    if(mode==='lib') return `<div class="vs-lib-head"><h3 class="vs-h">Âm thanh</h3><button type="button" class="vs-btn primary sm" data-act="importFiles">+ Nhập nhạc</button></div>
      <label class="vs-check"><input type="checkbox" id="vsOrig" ${p.originalAudio?'checked':''}> Giữ tiếng gốc của clip</label>
      <h4 class="vs-h4">Tệp âm thanh</h4><ul class="vs-tiles">${this.mediaItems(x=>x?.type==='audio')}</ul>
      <h4 class="vs-h4">Nhạc trên timeline</h4>
      <ul class="vs-list">${p.audio.map(x=>`<li><button type="button" data-select-audio="${esc(x.id)}" aria-pressed="${x.id===a?.id}">♪ ${esc(this.media.get(x.mediaId)?.name||'?')} <small>từ ${fmt(x.start)}</small></button></li>`).join('')||'<li class="vs-empty">Chưa có nhạc nền.</li>'}</ul>
      `;
    return `<h3 class="vs-h">Âm thanh</h3>
      ${a?`<h4 class="vs-h4">${esc(m?.name||'')}</h4>
        <div class="vs-row2"><label>Bắt đầu trên timeline (giây)<input type="number" data-audio="start" step="0.1" min="0" value="${a.start.toFixed(2)}"></label>
        <label>Dùng từ giây (trong tệp)<input type="number" data-audio="in" step="0.1" min="0" max="${m?.duration||0}" value="${a.in.toFixed(2)}"></label></div>
        <label class="vs-field">Dùng đến giây (trong tệp)<input type="number" data-audio="out" step="0.1" min="0" max="${m?.duration||0}" value="${a.out.toFixed(2)}"></label>
        ${this.slider('volume','Âm lượng',Math.round(a.volume*100),0,100,1,'%','data-audioslider')}
        ${this.slider('fadeIn','To dần',a.fadeIn,0,5,.1,' s','data-audioslider')}
        ${this.slider('fadeOut','Nhỏ dần',a.fadeOut,0,5,.1,' s','data-audioslider')}
        ${this.denoiseUI(a,'data-audioslider')}
        <button type="button" class="vs-btn danger" data-act="deleteAudio">Xóa khỏi timeline</button>`:''}`;
  }
  panelExport(){
    const p=this.project, plan=exportPlan(p), s=this.support, job=this.exportJob, r=this.result;
    const low=p.clips.map(c=>this.media.get(c.mediaId)).filter(m=>m&&m.type!=='audio'&&!m.missing&&Math.min(m.width,m.height)<p.export.short);
    const missing=p.clips.some(c=>this.media.get(c.mediaId)?.missing);
    return `<h3 class="vs-h">Xuất video</h3>
      <div class="vs-row2"><label>Tỷ lệ khung<select data-exp="ratio">${['9:16','4:5','1:1','16:9'].map(v=>`<option ${p.canvas.ratio===v?'selected':''}>${v}</option>`).join('')}</select></label>
      <label>Độ phân giải<select data-exp="short"><option value="720" ${p.export.short===720?'selected':''}>720p</option><option value="1080" ${p.export.short===1080?'selected':''}>1080p</option></select></label></div>
      <div class="vs-row2"><label>Khung/giây<select data-exp="fps">${[24,25,30,60].map(v=>`<option value="${v}" ${p.export.fps===v?'selected':''}>${v} fps</option>`).join('')}</select></label>
      <label>Chất lượng<select data-exp="quality"><option value="high" ${p.export.quality==='high'?'selected':''}>Cao</option><option value="medium" ${p.export.quality==='medium'?'selected':''}>Vừa</option><option value="light" ${p.export.quality==='light'?'selected':''}>Nhẹ</option></select></label></div>
      <p class="vs-sub">${plan.W}×${plan.H} · ${plan.fps} fps · ~${(plan.bitrate/1e6).toFixed(1)} Mbps · ${fmt(plan.duration)} · ước tính ${fmtSize(plan.bitrate/8*plan.duration*1.03)}</p>
      ${low.length?`<p class="vs-note warn">${low.length} clip có nguồn nhỏ hơn ${p.export.short}p: video sẽ được phóng to, không thêm chi tiết thật.</p>`:''}
      ${missing?'<p class="vs-note warn">Có clip thiếu tệp gốc. Hãy liên kết lại trong danh sách tệp trước khi xuất.</p>':''}
      ${s&&!(s.webcodecs&&s.h264)?'<p class="vs-note warn">Trình duyệt này chưa xuất được MP4 H.264.</p>':''}
      ${s?.audio==='opus'?'<p class="vs-note">Âm thanh xuất bằng Opus (trình duyệt này không có bộ mã hóa AAC).</p>':''}
      <label class="vs-field">Tên tệp<input type="text" id="vsFileName" value="${esc(slug(p.name))}" maxlength="80"></label>
      ${job?`<div class="vs-progress" role="status"><div class="bar"><span style="width:${Math.round(job.frac*100)}%"></span></div><p>${esc(job.label)} · ${Math.round(job.frac*100)}%</p>
          <button type="button" class="vs-btn" data-act="cancelExport">Hủy</button></div>`
        :`<button type="button" class="vs-btn primary big" data-act="export" ${!p.clips.length||missing?'disabled':''}>Xuất MP4</button>`}
      <p class="vs-note">Giữ tab này mở khi đang xuất.</p>
      ${r?`<div class="vs-result"><video src="${r.url}" controls playsinline></video>
        <p>${r.info.width}×${r.info.height} · ${r.info.fps} fps · ${fmt(r.info.duration)} · ${fmtSize(r.size)} · H.264${r.info.audioCodec?' + '+(r.info.audioCodec==='aac'?'AAC':'Opus'):' · không có tiếng'}</p>
        <a class="vs-btn primary" href="${r.url}" download="${esc(r.name)}">Tải video</a></div>`:''}
      <h4 class="vs-h4">Ảnh từ video</h4>
      <button type="button" class="vs-btn" data-act="frame">Lưu khung hiện tại (PNG ${plan.W}×${plan.H})</button>`;
  }
  renderTimeline(){
    const p=this.project, pps=this.pps, total=duration(p), segs=segments(p);
    const width=Math.max(total, p.targetDuration||0, ...p.texts.map(t=>t.end), ...p.overlays.map(o=>o.end), ...p.audio.map(a=>a.start+(a.out-a.in)))*pps+120;
    const inner=$('#vsTlInner',this.root); inner.style.width=width+'px';
    // ruler
    const step=pps>=120?.5:pps>=40?1:pps>=15?5:10, ticks=[];
    for(let t=0;t<=width/pps;t+=step) ticks.push(`<span class="tick ${Math.abs(t%(step*2))<1e-6?'major':''}" style="left:${t*pps}px">${Math.abs(t%(step*2))<1e-6?fmt(t).replace(/\.00$/,''):''}</span>`);
    $('#vsRuler',this.root).innerHTML=ticks.join('')+(p.targetDuration?`<span class="target" style="left:${p.targetDuration*pps}px" title="Mục tiêu ${p.targetDuration}s">${p.targetDuration}s</span>`:'');
    $('#vsTrackV',this.root).innerHTML=segs.map(s=>{
      const c=s.clip, m=this.media.get(c.mediaId)||{}, on=this.sel?.type==='clip'&&this.sel.id===c.id;
      const badges=[c.speed!==1?c.speed+'×':'', c.color.presetId?'🎨':'', c.muted?'🔇':'', c.kind==='freeze'?'❄':''].filter(Boolean).join(' ');
      const keys=(c.keys||[]).map(k=>`<b class="vs-key" style="left:${k.t*pps}px" title="Keyframe ${fmt(k.t)}">◆</b>`).join('');
      const tr=s.index>0?`<button type="button" class="vs-trans-dot ${s.trans?'on':''}" data-trans-clip="${c.id}" style="left:${(s.start+s.trans/2)*pps}px" title="${s.trans?'Chuyển cảnh: '+esc(transitions[c.transition.type]):'Thêm chuyển cảnh'}">${s.trans?'⧓':'+'}</button>`:'';
      return `<div class="vs-item clip ${s.index%2?'alt':''} ${on?'on':''} ${m.missing?'missing':''}" data-clip-id="${c.id}" style="left:${s.start*pps}px;width:${Math.max(6,(s.end-s.start)*pps)}px;${m.thumb?`background-image:url('${m.thumb}')`:''}" tabindex="0" aria-label="Clip ${esc(m.name)} ${fmt(s.end-s.start)}">
        <i class="h l" data-trim="l"></i><span>${esc(m.name||'')} ${badges}</span><small>${(s.end-s.start).toFixed(1)}s</small>${keys}<i class="h r" data-trim="r"></i></div>${tr}`;
    }).join('')||'<div class="vs-track-empty">Kéo thả video/ảnh vào đây</div>';
    const hint=(lib,label)=>`<button type="button" class="vs-lane-hint" data-lane-lib="${lib}">${label}</button>`;
    // Layers that overlap in time get their own rows; the top layer (drawn last) sits on the top row, like CapCut.
    const rows=[], rowOf=new Map();
    for(const o of [...p.overlays].reverse()){ let r=rows.findIndex(list=>list.every(x=>x.end<=o.start||x.start>=o.end)); if(r<0){ rows.push([]); r=rows.length-1; } rows[r].push(o); rowOf.set(o.id,r); }
    const RH=28, laneO=$('#vsTrackO',this.root); laneO.closest('.vs-track').style.height=Math.max(46,rows.length*RH+8)+'px';
    laneO.innerHTML=(p.overlays.length?'':hint('sticker','+ Thêm sticker, lớp phủ, vòng icon, vẽ tay'))+p.overlays.map(o=>{ const beats=o.kind==='wheel'?(o.beats||[]).map(b=>`<b class="vs-key" style="left:${b*pps}px" title="Nhịp xoay">♦</b>`).join(''):'';
      return `<div class="vs-item overlay k-${o.kind} ${this.sel?.id===o.id?'on':''}" data-overlay-id="${o.id}" style="left:${o.start*pps}px;width:${Math.max(6,(o.end-o.start)*pps)}px;${rows.length>1?`top:${rowOf.get(o.id)*RH}px;bottom:auto;height:${RH-3}px`:''}"><i class="h l" data-trim="l"></i><span>${this.overlayLabel(o)}</span>${beats}<i class="h r" data-trim="r"></i></div>`; }).join('');
    // Texts that overlap in time get their own rows (top row = drawn on top), so each one can be clicked.
    const tRows=[], tRow=new Map();
    for(const x of [...p.texts].reverse()){ let r=tRows.findIndex(l=>l.every(y=>y.end<=x.start||y.start>=x.end)); if(r<0){ tRows.push([]); r=tRows.length-1; } tRows[r].push(x); tRow.set(x.id,r); }
    const TRH=28, laneT=$('#vsTrackT',this.root); laneT.closest('.vs-track').style.height=Math.max(46,tRows.length*TRH+8)+'px';
    laneT.innerHTML=(p.texts.length?'':hint('text','+ Thêm chữ, tiêu đề, phụ đề'))+p.texts.map(t=>`<div class="vs-item text ${this.sel?.id===t.id?'on':''}" data-text-id="${t.id}" style="left:${t.start*pps}px;width:${Math.max(6,(t.end-t.start)*pps)}px;${tRows.length>1?`top:${tRow.get(t.id)*TRH}px;bottom:auto;height:${TRH-3}px`:''}"><i class="h l" data-trim="l"></i><span>T ${esc(t.text.slice(0,30))}</span><i class="h r" data-trim="r"></i></div>`).join('');
    $('#vsTrackA',this.root).innerHTML=(p.audio.length?'':hint('audio','+ Thêm nhạc nền'))+p.audio.map(a=>`<div class="vs-item audio ${this.sel?.id===a.id?'on':''}" data-audio-id="${a.id}" style="left:${a.start*pps}px;width:${Math.max(6,(a.out-a.in)*pps)}px"><i class="h l" data-trim="l"></i><span>♪ ${esc(this.media.get(a.mediaId)?.name||'')}</span><i class="h r" data-trim="r"></i></div>`).join('');
    $('#vsTotal',this.root).textContent=fmt(total);
    this.onTime(this.player.t,true);
  }
  onTime(t,quiet){
    const ph=$('#vsPlayhead',this.root); if(ph) ph.style.left=(t*this.pps)+'px';
    const c=$('#vsTime',this.root); if(c) c.textContent=fmt(t);
    // Keyframed values change with the playhead: refresh the Clip panel when paused.
    if(!this.player?.playing&&!quiet&&this.ctab==='clip'&&this.sel?.type==='clip'&&this.find()?.keys?.length){ cancelAnimationFrame(this.inspRaf); this.inspRaf=requestAnimationFrame(()=>this.renderInspector()); }
    if(this.player?.playing&&!quiet){ const sc=$('.vs-tl-scroll',this.root), x=t*this.pps; if(x<sc.scrollLeft||x>sc.scrollLeft+sc.clientWidth-40) sc.scrollLeft=x-40; }
  }

  // ---------- events ----------
  bind(){
    const r=this.root;
    $('#vsFiles',r).addEventListener('change',e=>{ this.importFiles([...e.target.files]); e.target.value=''; });
    $('#vsLib',r).addEventListener('dragstart',e=>{ const t=e.target.closest?.('[data-media]'); if(!t) return; e.dataTransfer.setData('text/x-vs-media',t.dataset.media); e.dataTransfer.effectAllowed='copy'; });
    const tl=$('.vs-timeline',r);
    tl.addEventListener('dragover',e=>{ if(e.dataTransfer?.types.includes('text/x-vs-media')){ e.preventDefault(); tl.classList.add('drop'); } });
    tl.addEventListener('drop',e=>{ const id=e.dataTransfer?.getData('text/x-vs-media'); if(!id) return; e.preventDefault(); e.stopPropagation(); tl.classList.remove('drop');
      const inner=$('#vsTlInner',r), t=Math.max(0,(e.clientX-inner.getBoundingClientRect().left)/this.pps); this.addToTimeline(id,t); });
    for(const zone of [$('.vs-left',r),$('.vs-timeline',r)]){
      zone.addEventListener('dragover',e=>{ if(e.dataTransfer?.types.includes('Files')){ e.preventDefault(); zone.classList.add('drop'); } });
      zone.addEventListener('dragleave',()=>zone.classList.remove('drop'));
      zone.addEventListener('drop',e=>{ zone.classList.remove('drop'); if(e.dataTransfer?.files.length){ e.preventDefault(); this.importFiles([...e.dataTransfer.files]); } });
    }
    $('.vs-rail',r).addEventListener('click',e=>{ const b=e.target.closest('[data-lib]'); if(!b) return; this.lib=b.dataset.lib; this.picking=false; this.renderLibrary(); });
    $('.vs-top',r).addEventListener('click',e=>{ if(e.target.closest('[data-act="openExport"]')) this.openExport(); });
    $('#vsExportModal',r).addEventListener('click',e=>{ if(e.target.id==='vsExportModal') this.closeExport(); });
    $('#vsTlTools',r).addEventListener('click',e=>{ const b=e.target.closest('[data-act]'); if(b) this.action(b.dataset.act,b); });
    this.fitHeight(); addEventListener('resize',()=>this.fitHeight());
    this.bindResizer();
    $('#vsPlay',r).onclick=()=>this.player.toggle();
    $('#vsBack',r).onclick=()=>this.step(-1); $('#vsFwd',r).onclick=()=>this.step(1);
    $('#vsStart',r).onclick=()=>this.player.seek(0);
    r.addEventListener('click',e=>{ const b=e.target.closest('[data-hist]'); if(b&&!b.disabled) this.history(+b.dataset.hist); });
    $('#vsFull',r).onclick=()=>{ const w=$('.vs-stage',r); document.fullscreenElement?document.exitFullscreen():w.requestFullscreen?.().catch(()=>{}); };
    document.addEventListener('fullscreenchange',()=>setTimeout(()=>this.resizeCanvas(),50));
    $('#vsName',r).addEventListener('change',e=>{ this.change(p=>p.name=e.target.value.trim()||'Video không tên'); this.save().then(()=>this.refreshProjects()); });
    $('#vsProject',r).addEventListener('change',async e=>{ const p=await Store.getProject(e.target.value); if(p) this.open(p); });
    $('#vsNew',r).onclick=()=>this.open(newProject('Video '+new Date().toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'})),true);
    $('#vsDupProject',r).onclick=async()=>{ await this.flush(); const c={...structuredClone(this.project),id:uid('vp'),name:this.project.name+' (bản sao)',rev:0}; this.open(c,true); this.toast('Đã tạo bản sao dự án.'); };
    $('#vsDelProject',r).onclick=async()=>{
      if(!confirm(`Xóa dự án "${this.project.name}"? Tệp media chỉ bị xóa nếu không dự án nào khác dùng.`)) return;
      clearTimeout(this.saveTimer); this.dirty=false; await this.saving;
      await Store.deleteProject(this.project.id); await Store.pruneMedia().catch(()=>{});
      const list=await Store.listProjects(); this.project=null;
      list[0]?this.open(list[0]):this.open(newProject('Video mới'),true);
    };
    $$('[data-mode-btn]',r).forEach(b=>b.onclick=()=>{ this.mode=b.dataset.modeBtn; this.el.dataset.mode=this.mode; try{localStorage.setItem('kim-flora-video-mode',this.mode);}catch{} this.renderHeader(); });
    $('#vsRatio',r).onchange=e=>{ this.change(p=>p.canvas.ratio=e.target.value); this.resizeCanvas(); };
    $('#vsBg',r).onchange=e=>this.change(p=>p.canvas.bg=e.target.value);
    $('#vsZoom',r).oninput=e=>this.zoomTo(+e.target.value);
    $('#vsSnapBtn',r).onclick=()=>this.toggleSnap();
    $('#vsTrimL',r).onclick=()=>this.trimAtPlayhead(-1);
    $('#vsTrimR',r).onclick=()=>this.trimAtPlayhead(1);
    this.toggleSnap(this.snapOn);
    $('#vsFit',r).onclick=()=>{ this.fitZoom(); this.renderTimeline(); };
    $('#vsSplitBtn',r).onclick=()=>this.splitAtPlayhead();
    $('#vsDeleteBtn',r).onclick=()=>this.deleteSelected();
    this.bindPanel(); this.bindTimeline(); this.bindCanvas();
    new ResizeObserver(()=>this.resizeCanvas()).observe($('.vs-canvas-wrap',r));
    this.keyHandler=e=>this.onKey(e); document.addEventListener('keydown',this.keyHandler);
    window.addEventListener('beforeunload',e=>{ if(this.dirty||this.exportJob){ e.preventDefault(); e.returnValue=''; } });
  }
  onKey(e){
    if(this.root.closest('.tab-panel')?.classList.contains('hidden')) return;
    if(e.key==='Escape'&&this.exportOpen){ this.closeExport(); return; }
    if(e.target.closest('input,textarea,select,[contenteditable]')) return;
    if(document.querySelector('dialog[open],#authGateOverlay:not(.hidden)')) return;
    const mod=e.ctrlKey||e.metaKey;
    if(e.code==='Space'){ e.preventDefault(); this.player.toggle(); }
    else if(mod&&e.key.toLowerCase()==='z'){ e.preventDefault(); this.history(e.shiftKey?1:-1); }
    else if(mod&&e.key.toLowerCase()==='y'){ e.preventDefault(); this.history(1); }
    else if(!mod&&e.key.toLowerCase()==='s'){ e.preventDefault(); this.splitAtPlayhead(); }
    else if(!mod&&e.key.toLowerCase()==='b'){ e.preventDefault(); this.addBeat(); }
    else if(!mod&&e.key.toLowerCase()==='q'){ e.preventDefault(); this.trimAtPlayhead(-1); }
    else if(!mod&&e.key.toLowerCase()==='w'){ e.preventDefault(); this.trimAtPlayhead(1); }
    else if(!mod&&e.key.toLowerCase()==='n'){ e.preventDefault(); this.toggleSnap(); this.toast(this.snapOn?'Đã bật hút dính.':'Đã tắt hút dính.'); }
    else if(e.key==='ArrowUp'){ e.preventDefault(); this.jumpEdit(-1); }
    else if(e.key==='ArrowDown'){ e.preventDefault(); this.jumpEdit(1); }
    else if(!mod&&(e.key==='='||e.key==='+')){ e.preventDefault(); this.zoomTo(this.pps*1.3); }
    else if(!mod&&e.key==='-'){ e.preventDefault(); this.zoomTo(this.pps/1.3); }
    else if(e.key==='Escape'&&this.sel){ this.sel=null; this.renderAll(); }
    else if(e.key==='Delete'||e.key==='Backspace'){ if(this.sel){ e.preventDefault(); this.deleteSelected(); } }
    else if(e.key==='ArrowLeft'){ e.preventDefault(); e.shiftKey?this.player.seek(this.player.t-1):this.step(-1); }
    else if(e.key==='ArrowRight'){ e.preventDefault(); e.shiftKey?this.player.seek(this.player.t+1):this.step(1); }
    else if(e.key==='Home'){ this.player.seek(0); }
  }
  toggleSnap(on=!this.snapOn){ this.snapOn=on; try{ localStorage.setItem('kim-flora-video-snap',on?'1':'0'); }catch{}
    const b=$('#vsSnapBtn',this.root); if(b){ b.setAttribute('aria-pressed',String(on)); b.title=(on?'Đang bật':'Đang tắt')+' hút dính: mép clip, chữ, nhạc tự bám vào nhau và vào đầu phát (N)'; } }
  step(dir){ this.player.pause(); this.player.seek(this.player.t+dir/this.project.export.fps); }
  splitAtPlayhead(){
    const s=segments(this.project).find(s=>this.player.t>s.start&&this.player.t<s.end); if(!s) return this.toast('Đưa đầu phát (vạch đỏ) vào giữa clip rồi bấm Tách.','warn');
    let id; this.change(p=>{ id=splitClip(p,s.clip.id,this.player.t); });
    if(id){ this.sel={type:'clip',id}; this.renderAll(); } else this.toast('Playhead quá sát mép clip để tách.','warn');
  }
  deleteSelected(){
    const s=this.sel; if(!s) return;
    this.change(p=>{ if(s.type==='clip') p.clips=p.clips.filter(c=>c.id!==s.id); if(s.type==='text') p.texts=p.texts.filter(t=>t.id!==s.id); if(s.type==='overlay') p.overlays=p.overlays.filter(o=>o.id!==s.id); if(s.type==='audio') p.audio=p.audio.filter(a=>a.id!==s.id); });
    this.sel=null; this.player.prunePips(); this.renderAll(); this.player.seek(Math.min(this.player.t,duration(this.project)));
  }

  bindPanel(){ for(const id of ['#vsPanel','#vsLib','#vsExportBody']) this.bindPanelOn($(id,this.root)); }
  bindPanelOn(panel){
    panel.addEventListener('keydown',e=>{ if(e.key==='Enter'&&e.target.id==='vsAutoCmd'){ e.preventDefault(); this.autoCommand(); } });
    panel.addEventListener('toggle',e=>{ const d=e.target; if(d.dataset?.sec){ (this.secOpen??={})[d.dataset.sec]=d.open; } },true);
    // Sliders: live preview on input, one undo step per drag on change.
    panel.addEventListener('input',e=>{
      const t=e.target; if(t.type!=='range'&&!t.matches('[data-text="text"],input[type=color]')) return;
      this.begin(); this.applyPanelValue(t,true);
      const out=t.closest('.vs-slider')?.querySelector('output'); if(out){ const unit=out.textContent.replace(/^[-\d.]+/,''); out.textContent=t.value+unit; }
      this.player.draw();
    });
    panel.addEventListener('change',e=>{ const t=e.target;
      if(t.dataset.relink){ if(t.files[0]) this.relink(t.dataset.relink,t.files[0]); return; }
      if(t.id==='vsPresetFile'){ this.importPresets(t.files[0]); return; }
      if(t.id==='vsSplit'){ this.player.view.split=t.checked?.5:undefined; this.player.draw(); return; }
      if(t.id==='vsShowMask'){ this.player.view.showMask=t.checked; this.player.draw(); return; }
      if(t.id==='vsOrig'){ this.change(p=>p.originalAudio=t.checked,false); return; }
      if(t.id==='vsTarget'){ this.change(p=>p.targetDuration=t.value?+t.value:null); return; }
      if(t.id==='vsFileName') return;
      if(t.id==='vsAutoCmd') return;
      if(t.dataset.auto||t.dataset.autoRole){ this.setAutoParam(t); return; }
      this.begin(); this.applyPanelValue(t,false); this.commit(t.type!=='range'&&!t.matches('textarea,input[type=color]'));
      if(t.dataset.k==='denoise') this.renderInspector();
    });
    panel.addEventListener('click',e=>{
      const b=e.target.closest('button'); if(!b) return;
      if(b.dataset.preset!==undefined) return this.setPreset(b.dataset.preset||null);
      if(b.dataset.ctab){ this.ctab=b.dataset.ctab; this.renderInspector(); return this.player.draw(); }
      if(b.dataset.ptab){ this.ptab=b.dataset.ptab; this.renderInspector(); return this.player.draw(); }
      if(b.dataset.lib&&!b.closest('.vs-rail')){ this.lib=b.dataset.lib; return this.renderLibrary(); }
      if(b.dataset.addPip){ return this.addPip(b.dataset.addPip); }
      if(b.dataset.stickerGroup){ this.stickerGroup=b.dataset.stickerGroup; this.renderLibrary(); return this.renderInspector(); }
      if(b.dataset.cropRatio){ const c=this.sel?.type==='clip'?this.find():null; if(!c) return;
        if(b.dataset.cropRatio==='free') return this.editClip(x=>x.geo.crop=null);
        const sg=segments(this.project).find(s=>s.clip===c), el=sg&&this.player.segElement(sg), w=el?.videoWidth||el?.naturalWidth, h=el?.videoHeight||el?.naturalHeight;
        if(!w) return this.toast('Đưa đầu phát vào clip này rồi chọn lại tỷ lệ.','warn');
        const [rw,rh]=(b.dataset.cropRatio==='frame'?(this.project.canvas?.ratio||'9:16'):b.dataset.cropRatio).split(':').map(Number), A=rw/rh, src=w/h;
        const crop=src>A?{x:(1-A/src)/2,y:0,w:A/src,h:1}:{x:0,y:(1-src/A)/2,w:1,h:src/A};
        return this.editClip(x=>x.geo.crop=crop.w>.995&&crop.h>.995?null:crop); }
      if(b.dataset.swapBuiltin){ const o=this.find(); if(o?.kind==='image') return this.change(()=>{ o.builtin=b.dataset.swapBuiltin; o.mediaId=null; }); return; }
      if(b.dataset.adjtab){ this.adjTab=b.dataset.adjtab; return b.closest('#vsPanel')?this.renderInspector():this.renderLibrary(); }
      if(b.dataset.maskKind!==undefined){ const o=this.fxTarget(); if(!o) return; const k=b.dataset.maskKind; this.change(()=>{ o.mask=k==='none'?null:{...newMask(k),...(maskOn(o.mask)?{x:o.mask.x,y:o.mask.y,angle:o.mask.angle,invert:o.mask.invert}:{}),kind:k}; }); return; }
      if(b.dataset.keyColor){ const o=this.fxTarget(); if(!o) return; this.change(()=>{ o.key={...(o.key||newKey()),on:true,color:b.dataset.keyColor}; }); return; }
      if(b.dataset.add){ return this.addToTimeline(b.dataset.add); }
      if(b.dataset.delMedia){ return this.removeMedia(b.dataset.delMedia); }
      if(b.dataset.transAll){ const tp=b.dataset.transAll; this.change(p=>p.clips.forEach((x,i)=>{ if(i) x.transition={type:tp,dur:x.transition?.dur||.6}; })); this.fitZoom(); this.renderTimeline(); const s1=segments(this.project)[1]; if(s1){ this.player.pause(); this.player.seek(Math.max(0,s1.start-.6)); this.player.play(); } return this.toast('Đã áp “'+transitions[tp]+'” cho mọi điểm nối.'); }
      if(b.dataset.hsl){ this.hslKey=b.dataset.hsl; this.renderLibrary(); return this.renderInspector(); }
      if(b.dataset.curveCh){ this.curveCh=b.dataset.curveCh; this.renderLibrary(); return this.renderInspector(); }
      if(b.dataset.geoFit){ return this.editClip(c=>c.geo.fit=b.dataset.geoFit); }
      if(b.dataset.template){ return this.addTextTemplate(b.dataset.template); }
      if(b.dataset.builtin){ const o=newSticker(this.layerStart(4),null,b.dataset.builtin); o.x=.5; o.y=.5; o.w=.2; const total=duration(this.project); if(total>o.start+.5) o.end=Math.min(total,o.end);
        this.change(q=>q.overlays.push(o)); this.sel={type:'overlay',id:o.id}; this.renderAll(); this.player.pause(); this.player.seek(o.start); this.player.play();
        this.toast(`Đã thêm sticker ${builtinStickers[o.builtin]||''} lúc ${fmt(o.start)}. Bấm hình khác bên trái để thêm tiếp.`); return; }
      if(b.dataset.selectOverlay){ this.sel={type:'overlay',id:b.dataset.selectOverlay}; const o=this.find(); this.player.pause(); this.player.seek(o.start+.01); return this.renderAll(); }
      if(b.dataset.beat!==undefined){ const o=this.find(); if(o) this.change(()=>o.beats.splice(+b.dataset.beat,1)); return; }
      if(b.dataset.removeIcon!==undefined){ const o=this.find(); if(o) this.change(()=>o.icons.splice(+b.dataset.removeIcon,1)); return; }
      if(b.dataset.replaceIcon!==undefined){ const o=this.find(), i=+b.dataset.replaceIcon; return this.pickImages(false).then(async f=>{ const a=await this.importFiles(f,{asset:true}); if(a?.[0]) this.change(()=>o.icons[i]=a[0].id); }); }
      if(b.dataset.trans){ const c=this.find(); if(!c) return; this.change(()=>c.transition={type:b.dataset.trans,dur:c.transition?.dur||.6}); return this.previewTransition(c); }
      if(b.dataset.motion){ const c=this.find(); if(!c) return; const len=clipLength(c); this.change(()=>{ c.keys=motionPresets[b.dataset.motion].keys(len).map(k=>({...k,t:Math.min(k.t,len)})); }); return this.previewClip(c); }
      if(b.dataset.textAlign){ return this.change(()=>this.find().align=b.dataset.textAlign); }
      if(b.dataset.selectText){ this.sel={type:'text',id:b.dataset.selectText}; const t=this.find(); this.player.seek(t.start+.01); return this.renderAll(); }
      if(b.dataset.selectAudio){ this.sel={type:'audio',id:b.dataset.selectAudio}; return this.renderAll(); }
      if(b.dataset.act) this.action(b.dataset.act,b);
    });
    // Hold-to-compare
    panel.addEventListener('pointerdown',e=>{ if(e.target.closest('[data-hold]')){ this.player.view.bypass=true; this.player.draw(); } });
    const release=()=>{ if(this.player.view.bypass){ this.player.view.bypass=false; this.player.draw(); } };
    panel.addEventListener('pointerup',release); panel.addEventListener('pointerleave',release,true);
  }
  editClip(fn){ const c=this.sel?.type==='clip'?this.find():null; if(c) this.change(()=>fn(c)); }
  // Clip or PiP layer whose mask / chroma key the panel edits.
  fxTarget(){ const o=this.sel&&['clip','overlay'].includes(this.sel.type)?this.find():null; return o&&(this.sel.type==='clip'||o.kind==='pip')?o:null; }
  // Eyedropper for the chroma key: clips sample the untouched source frame, PiP layers the preview without their key.
  pickKey(px,py){
    const o=this.fxTarget(); this.picking=false; this.canvas.classList.remove('picking'); if(!o) return;
    const hex=([r,g,b])=>'#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
    const avg=d=>{ let r=0,g=0,b=0; const n=d.length/4; for(let i=0;i<d.length;i+=4){ r+=d[i]; g+=d[i+1]; b+=d[i+2]; } return [r/n,g/n,b/n]; };
    let rgb=null;
    if(o.kind==='pip'){
      const on=o.key?.on; if(o.key) o.key.on=false; this.player.draw();
      const x=this.canvas.getContext('2d'); rgb=avg(x.getImageData(clamp(Math.round(px)-3,0,this.canvas.width-7),clamp(Math.round(py)-3,0,this.canvas.height-7),7,7).data);
      if(o.key) o.key.on=on;
    } else {
      const f=this.rawFrameCanvas(640); if(!f||f.seg.clip!==o) return this.toast('Đưa đầu phát vào clip này rồi hút màu.','warn');
      const [W,H]=[this.canvas.width,this.canvas.height], geo=geoAt(o,this.player.t-f.seg.start), cr=geo.crop||{x:0,y:0,w:1,h:1};
      const m=sourceMatrix(W,H,f.cv.width,f.cv.height,geo), u=m[0]*px+m[3]*py+m[6], v=m[1]*px+m[4]*py+m[7];
      if(u<0||v<0||u>1||v>1) return this.toast('Điểm chọn nằm ngoài hình.','warn');
      const x=Math.round((cr.x+u*cr.w)*(f.cv.width-1)), y=Math.round((cr.y+v*cr.h)*(f.cv.height-1));
      rgb=avg(f.ctx.getImageData(clamp(x-3,0,f.cv.width-7),clamp(y-3,0,f.cv.height-7),7,7).data);
    }
    this.change(()=>{ o.key={...(o.key||newKey()),on:true,color:hex(rgb)}; });
    this.toast('Đã chọn màu nền '+hex(rgb)+'. Kéo "Độ mạnh" nếu còn sót nền.');
  }
  colorTarget(){ return this.project.clips.find(c=>c.id===this.colorClip)||this.project.overlays.find(o=>o.id===this.colorClip&&o.kind==='adjust')||this.currentClip(); }
  // What the colour controls edit: a selected adjustment layer, else the selected clip, else the clip at the playhead.
  colorTargetFor(){ const s=this.sel; if(s?.type==='overlay'){ const o=this.find(); if(o?.kind==='adjust') return o; } return s?.type==='clip'?this.find():this.currentClip(); }
  targetName(t){ return t?.kind==='adjust'?`Lớp điều chỉnh ${fmt(t.start)}–${fmt(t.end)}`:this.media.get(t?.mediaId)?.name||'clip'; }
  applyPanelValue(t,live){
    const v=t.type==='checkbox'?t.checked:t.type==='range'||t.type==='number'?+t.value:t.value;
    const k=t.dataset.k;
    const fx=this.fxTarget();
    if(fx&&(t.dataset.mk||t.closest('[data-mkslider]'))){ if(!maskOn(fx.mask)) return; if(t.dataset.mk) fx.mask[t.dataset.mk]=v; else fx.mask[k]=['x','y','w','h'].includes(k)?v/100:v; return; }
    if(fx&&(t.dataset.ky||t.closest('[data-kyslider]'))){ fx.key??={...newKey(),on:false}; if(t.dataset.ky) fx.key[t.dataset.ky]=t.dataset.ky==='on'?!!v:v; else fx.key[k]=v; return; }
    const ov=this.sel?.type==='overlay'?this.find():null;
    if(ov&&t.dataset.ov==='blend'){ ov.blend=v; return; }
    if(ov&&(t.dataset.ov||t.closest('[data-ovslider]'))){
      const f=t.dataset.ov||k;
      if(f==='start') ov.start=Math.max(0,Math.min(v,ov.end-.2)); else if(f==='end') ov.end=Math.max(ov.start+.2,v);
      else if(f==='dir') ov.dir=+v; else if(['half','anim','color','ring','bg'].includes(f)) ov[f]=v; else if(['pop','blur','wobble','glow'].includes(f)) ov[f]=v;
      else if(f==='drawDur') ov.drawDur=+v; else if(f==='move') applyMove(ov,v); else if(f==='width') ov.width=v/1000*10;
      else if(f==='angle') ov.angle=v; else if(['round','denoise'].includes(f)) ov[f]=v; else if(['border','muted'].includes(f)) ov[f]=!!v;
      else if(f==='borderColor') ov.borderColor=v; else if(f==='in') ov.in=Math.max(0,Math.min(v,(this.media.get(ov.mediaId)?.duration||v)-.1));
      else ov[f]=v/100;
      return;
    }
    if(t.dataset.exp){
      const p=this.project, f=t.dataset.exp;
      if(f==='ratio'){ p.canvas.ratio=v; setTimeout(()=>this.resizeCanvas()); } else p.export[f]=f==='quality'?v:+v;
      return;
    }
    if(t.closest('[data-color]')){ const c=this.colorTarget(); if(!c) return;
      // Slider shows preset+adjustment; store only the part the user added.
      const eff=effectiveSettings({...c.color,adj:emptyAdjust()},this.presets); c.color.adj[k]=v-(eff[k]||0); return; }
    if(t.closest('[data-hslslider]')){ const c=this.colorTarget(); if(!c) return; const eff=effectiveSettings({...c.color,adj:emptyAdjust()},this.presets);
      c.color.adj.hsl[this.hslKey][k]=v-(eff.hsl[this.hslKey][k]||0); return; }
    if(t.closest('[data-intensity]')){ const c=this.colorTarget(); if(c) c.color.intensity=v; return; }
    const c=this.sel?.type==='clip'?this.find():null;
    if(t.closest('[data-geoslider]')&&c){ this.setGeo(c,k,k==='angle'?v:v/100); return; }
    if(t.closest('[data-cropslider]')&&c){ const sd=cropSides(c.geo.crop); sd[k]=v/100; c.geo.crop=sidesToCrop(sd); return; }
    if(t.closest('[data-transslider]')&&c){ c.transition={...(c.transition||{type:'crossfade'}),dur:v}; return; }
    if(t.closest('[data-clipslider]')&&c){ c[k]=k==='volume'?v/100:v; return; }
    if(t.dataset.clip&&c){
      const m=this.media.get(c.mediaId), f=t.dataset.clip;
      if(f==='in') c.in=clamp(v,0,c.out-.05); else if(f==='out') c.out=clamp(v,c.in+.05,m?.duration||v);
      else if(f==='speed') c.speed=v; else if(f==='hold') c.hold=clamp(v,.1,600); else if(f==='muted') c.muted=v;
      return;
    }
    const tx=this.sel?.type==='text'?this.find():null;
    if(tx){
      if(t.closest('[data-textslider]')){ tx[k]=v/100; return; }
      const f=t.dataset.text; if(!f) return;
      if(f==='start') tx.start=Math.max(0,Math.min(v,tx.end-.1)); else if(f==='end') tx.end=Math.max(tx.start+.1,v);
      else if(f==='bgOn') tx.bg=v?($('[data-text="bg"]',this.root).value+'cc'):''; else if(f==='bg'){ if(tx.bg) tx.bg=v+'cc'; }
      else if(f==='bandOn') tx.band=v?($('[data-text="band"]',this.root).value+'e6'):''; else if(f==='band'){ if(tx.band) tx.band=v+'e6'; }
      else if(f==='template'){ if(v){ applyTemplate(tx,v); if(!live) setTimeout(()=>{ this.player.seek(tx.start); this.player.play(); }); } }
      else if(f==='weight') tx.weight=+v; else tx[f]=v;
      if(!live&&f==='text') this.renderTimeline();
      return;
    }
    const a=this.sel?.type==='audio'?this.find():null;
    if(a){
      if(t.closest('[data-audioslider]')){ a[k]=k==='volume'?v/100:v; return; }
      const f=t.dataset.audio, m=this.media.get(a.mediaId);
      if(f==='start') a.start=Math.max(0,v); else if(f==='in') a.in=clamp(v,0,a.out-.1); else if(f==='out') a.out=clamp(v,a.in+.1,m?.duration||v);
      return;
    }
  }
  setPreset(id){
    const c=this.colorTarget(); if(!c) return;
    this.change(()=>{
      const old=this.presets.find(p=>p.id===c.color.presetId), pr=this.presets.find(p=>p.id===id);
      // Curves belong to the preset that set them: switching to a preset without curves must not keep
      // the previous preset's curves (e.g. the film split tone). Curves the user edited are kept.
      const fromOld=old?.curves&&JSON.stringify(c.color.adj.curves)===JSON.stringify(old.curves);
      c.color.presetId=id; c.color.intensity=100;
      if(pr?.curves) c.color.adj.curves=structuredClone(pr.curves);
      else if(fromOld) c.color.adj.curves=emptyAdjust().curves;
    });
  }
  async action(act,btn){
    const p=this.project, c=this.sel?.type==='clip'?this.find():null;
    switch(act){
      case 'split': return this.splitAtPlayhead();
      case 'delete': return this.deleteSelected();
      case 'dup': if(c){ const i=p.clips.indexOf(c); let id; this.change(()=>{ const d=structuredClone(c); d.id=id=uid('c'); p.clips.splice(i+1,0,d); }); this.sel={type:'clip',id}; this.renderAll(); } return;
      case 'freeze': { const c=this.sel?.type==='clip'?this.find():null;
        if(!c) return; const s=segments(p).find(s=>s.clip.id===c.id);
        const t=(this.player.t>=s.start&&this.player.t<s.end)?this.player.t:s.start, st=sourceTime(s,t);
        this.change(()=>{ splitClip(p,c.id,t); const i=p.clips.findIndex(x=>x.id===c.id);
          const f={...structuredClone(c),id:uid('c'),kind:'freeze',in:st,out:st+.04,hold:2,fadeIn:0,fadeOut:0}; p.clips.splice(i+1,0,f); });
        return this.toast('Đã chèn khung đóng băng 2 giây tại playhead.');
      }
      case 'rotate': return this.editClip(c=>c.geo.rotate=((c.geo.rotate||0)+90)%360);
      case 'flipH': return this.editClip(c=>c.geo.flipH=!c.geo.flipH);
      case 'flipV': return this.editClip(c=>c.geo.flipV=!c.geo.flipV);
      case 'resetGeo': return this.editClip(c=>{ c.geo={fit:'fill',scale:1,x:0,y:0,rotate:0,angle:0,flipH:false,flipV:false,crop:c.geo.crop||null}; c.keys=[]; });
      case 'addWheel': return this.addWheel();
      case 'importFiles': return $('#vsFiles',this.root).click();
      case 'closeExport': return this.closeExport();
      case 'showTrans': this.lib='trans'; return this.renderLibrary();
      case 'showFilters': this.lib='filter'; return this.renderLibrary();
      case 'tlFreeze': { if(!c){ const s=segments(p).find(s=>this.player.t>=s.start&&this.player.t<s.end); if(!s||s.clip.kind!=='video') return this.toast('Đặt playhead trên một clip video.','warn'); this.sel={type:'clip',id:s.clip.id}; } return this.action('freeze'); }
      case 'cropTool': { let cl=this.sel?.type==='clip'?this.find():null;
        if(!cl){ const sg=segments(p).find(s=>this.player.t>=s.start&&this.player.t<s.end)||segments(p).at(-1); if(!sg) return this.toast('Chưa có clip để cắt khung.','warn'); cl=sg.clip; }
        this.sel={type:'clip',id:cl.id}; this.ctab='clip'; (this.secOpen??={}).crop=true; this.renderAll();
        requestAnimationFrame(()=>{ const el=$('#vsPanel [data-sec="crop"]',this.root); el?.scrollIntoView({block:'start',behavior:'smooth'}); el?.querySelector('button,input')?.focus({preventScroll:true}); }); return; }
      case 'anotherSticker': this.sel=null; this.lib='sticker'; this.renderAll(); requestAnimationFrame(()=>$('#vsLib .vs-sticker-grid button',this.root)?.focus()); return this.toast('Bấm vào hình bên trái để thêm sticker mới.');
      case 'tlDup': if(this.sel?.type==='text') return this.action('dupText'); return c?this.action('dup'):this.toast('Chọn một clip hoặc chữ để nhân bản.','warn');
      case 'addDoodle': { const o=newDoodle(this.layerStart(4)); const total=duration(p); if(total>o.start+1) o.end=Math.min(total,o.start+4); this.change(q=>q.overlays.push(o)); this.sel={type:'overlay',id:o.id}; this.drawing=true; this.canvas.classList.add('drawing'); this.player.pause(); this.renderAll(); return this.toast('Bút đã bật: tô theo viền cây, nhà, bình hoa trên khung xem trước. Bấm “Xong” khi vẽ xong.'); }
      case 'toggleDraw': this.drawing=!this.drawing; this.canvas.classList.toggle('drawing',this.drawing); if(this.drawing) this.player.pause(); return this.renderInspector();
      case 'undoStroke': { const o=this.find(); if(o?.strokes?.length) this.change(()=>o.strokes.pop()); return; }
      case 'clearStrokes': { const o=this.find(); if(o) this.change(()=>o.strokes=[]); return; }
      case 'addAdjust': return this.addAdjust();
      case 'subjectAuto': { const c=this.find(); if(c?.kind==='video') this.runSubject(c); return; }
      case 'subjectLasso': { const c=this.find(); if(c?.kind!=='video') return; const seg=segments(p).find(s=>s.clip.id===c.id);
        this.player.pause(); this.player.seek(seg.start+.01); this.lassoing=c.id; this.canvas.classList.add('drawing'); return this.renderInspector(); }
      case 'subjectLassoCancel': this.lassoing=null; this.canvas.classList.remove('drawing'); return this.renderInspector();
      case 'subjectStop': { const c=this.find(); if(c) this.subjects.cancel(c.mediaId); return; }
      case 'subjectClear': { const c=this.find(); if(c&&confirm('Xóa dữ liệu tách chủ thể của tệp này?')){ await this.subjects.clear(c.mediaId); this.renderAll(); } return; }
      case 'subjectForText': { const t=this.find(); for(const c of (t?this.clipsUnder(t):[]).filter(c=>!this.subjectInfo(c).have)) await this.runSubject(c,null,true); return; }
      case 'layerUp': case 'layerDown': case 'layerTop': { const o=this.find(); if(this.sel?.type!=='overlay'||!o) return;
        // Later in the list = drawn later = on top (chữ luôn nằm trên mọi lớp).
        this.change(q=>{ const a=q.overlays, i=a.indexOf(o); a.splice(i,1); a.splice(act==='layerTop'?a.length:act==='layerUp'?Math.min(a.length,i+1):Math.max(0,i-1),0,o); }); return; }
      case 'adjustFull': { const o=this.find(); if(o?.kind==='adjust') this.change(()=>{ o.start=0; o.end=Math.max(.5,duration(p)); }); return; }
      case 'pickPip': { const ids=p.mediaIds.filter(id=>['video','image'].includes(this.media.get(id)?.type)); this.lib='media'; this.renderLibrary();
        return this.toast(ids.length?'Bấm nút ⧉ trên ô video/ảnh muốn chồng lên video chính.':'Hãy nhập video hoặc ảnh ở mục Media trước, rồi bấm nút ⧉ trên ô tệp.',ids.length?'info':'warn'); }
      case 'addOutro': { const total=duration(p); if(!total) return; const o=newOutro(Math.max(0,total-3),total); this.change(q=>q.overlays.push(o)); const t=newText(Math.max(0,total-2.2),'cta'); t.end=total; this.change(q=>q.texts.push(t));
        this.sel={type:'overlay',id:o.id}; this.renderAll(); this.player.pause(); this.player.seek(o.start); this.player.play(); return this.toast('Đã thêm khung tròn ở 3 giây cuối và chữ kêu gọi theo dõi (sửa chữ ở tab Chữ).'); }
      case 'addIntro': { const t=newText(0,'knockout'); const total=duration(p); if(total&&t.end>total) t.end=total; this.change(q=>q.texts.push(t)); this.sel={type:'text',id:t.id}; this.renderAll(); this.player.pause(); this.player.seek(0); this.player.play(); $('#vsTextInput',this.root)?.select(); return; }
      case 'addRunner': { const o=newSticker(this.layerStart(4),null,'flower'); o.w=.2; o.y=.8; o.end=o.start+4; applyMove(o,'rtl'); o.anim='none'; this.change(q=>q.overlays.push(o)); this.sel={type:'overlay',id:o.id}; this.renderAll(); this.player.pause(); this.player.seek(o.start); this.player.play();
        return this.toast('Đã thêm sticker chạy ngang. Hình mặc định là hoa 5 cánh: đổi sang hình khác hoặc ảnh của bạn ở mục “Hình sticker” bên phải.'); }
      case 'addFlowers': { const t0=this.layerStart(4), picks=['flower','tulip','leaf','flower','heart','star'], pos=[[.18,.72],[.82,.7],[.12,.4],[.88,.36],[.3,.2],[.72,.18]];
        const list=picks.map((k,i)=>{ const o=newSticker(t0+i*.15,null,k); o.x=pos[i][0]; o.y=pos[i][1]; o.w=.13; o.angle=(i%2?12:-10); o.anim=i%3===2?'float':'pop'; o.end=t0+4; return o; });
        this.change(q=>q.overlays.push(...list)); this.renderAll(); this.player.pause(); this.player.seek(t0); this.player.play(); return; }
      case 'addSticker': return this.addSticker();
      case 'addIcons': { const o=this.find(); const f=await this.pickImages(true); const a=await this.importFiles(f,{asset:true}); if(a?.length) this.change(()=>o.icons.push(...a.map(m=>m.id))); return; }
      case 'replaceSticker': { const o=this.find(); const f=await this.pickImages(false); const a=await this.importFiles(f,{asset:true}); if(a?.[0]) this.change(()=>{ o.mediaId=a[0].id; o.builtin=null; }); return; }
      case 'beatHere': return this.addBeat();
      case 'beatEven': { const o=this.find(); if(!o) return; const every=+($('#vsBeatEvery',this.root)?.value||.8); this.change(()=>{ o.beats=[]; for(let b=every*.75;b<o.end-o.start-.2;b+=every) o.beats.push(+b.toFixed(2)); }); return; }
      case 'beatClear': { const o=this.find(); if(o) this.change(()=>o.beats=[]); return; }
      case 'previewOverlay': { const o=this.find(); if(o){ this.player.pause(); this.player.seek(o.start); this.player.play(); } return; }
      case 'stylePastel': this.applyPastel(); return this.toast('Đã áp màu Hoa Pastel Douyin cho mọi clip. Chỉnh thêm ở tab Màu nếu cần.');
      case 'styleTrim3': { let n=0; this.change(()=>p.clips.forEach(c=>{ if(c.kind==='video'&&(c.out-c.in)/(c.speed||1)>3.05){ c.out=c.in+3*(c.speed||1); n++; } else if(c.kind!=='video'&&c.hold>3){ c.hold=3; n++; } })); this.fitZoom(); this.renderTimeline(); return this.toast(n?`Đã cắt gọn ${n} clip còn 3 giây (giữ phần đầu). Kéo mép clip để chọn đoạn khác.`:'Các clip đều đã ≤ 3 giây.'); }
      case 'styleRamp': { this.applyPastel(); this.change(()=>p.clips.forEach((c,i)=>{ if(i) c.transition={type:'speed-ramp',dur:.5}; })); this.fitZoom(); this.renderTimeline();
        const s1=segments(p)[1]; if(s1){ this.player.pause(); this.player.seek(Math.max(0,s1.start-.7)); this.player.play(); } return this.toast('Đã áp chuyển cảnh tốc độ mượt cho mọi điểm nối và màu pastel.'); }
      case 'resetCrop': return this.editClip(c=>c.geo.crop=null);
      case 'transAll': { const tr=c?.transition; if(!tr) return; this.change(()=>p.clips.forEach((x,i)=>{ if(i) x.transition={...tr}; })); return this.toast('Đã áp chuyển cảnh cho mọi điểm nối giữa các clip.'); }
      case 'keyToggle': { if(!c) return; const seg=segments(p).find(s=>s.clip.id===c.id), local=this.player.t-seg.start, eps=.5/p.export.fps;
        const i=(c.keys||[]).findIndex(k=>Math.abs(k.t-local)<eps);
        this.change(()=>{ c.keys??=[]; if(i>=0) c.keys.splice(i,1); else { const g=geoAt(c,local); c.keys.push({t:local,...Object.fromEntries(keyFields.map(f=>[f,g[f]??(f==='scale'?1:0)]))}); c.keys.sort((a,b)=>a.t-b.t); } }); return; }
      case 'keyPrev': case 'keyNext': { if(!c?.keys?.length) return; const seg=segments(p).find(s=>s.clip.id===c.id), local=this.player.t-seg.start;
        const ks=c.keys.map(k=>k.t).sort((a,b)=>a-b), to=act==='keyPrev'?[...ks].reverse().find(x=>x<local-1e-3):ks.find(x=>x>local+1e-3);
        if(to!==undefined){ this.player.pause(); this.player.seek(seg.start+to); this.renderInspector(); } return; }
      case 'keyClear': return this.editClip(c=>c.keys=[]);
      case 'auto': await this.showClip(this.colorTarget()); return this.autoColor();
      case 'autoRun': return this.runAuto();
      case 'autoCmd': return this.autoCommand();
      case 'autoStop': this.autoAbort?.abort(); return;
      case 'keyPick': { const o=this.fxTarget(); if(!o) return; if(o.kind!=='pip') await this.showClip(o);
        this.picking=this.picking==='key'?false:'key'; this.canvas.classList.toggle('picking',!!this.picking); btn.setAttribute('aria-pressed',String(!!this.picking));
        if(this.picking) this.toast('Chấm vào vùng phông nền trên khung xem trước.'); return; }
      case 'wb': if(!this.picking) await this.showClip(this.colorTarget()); this.picking=!this.picking; btn.setAttribute('aria-pressed',String(this.picking)); this.canvas.classList.toggle('picking',this.picking);
        if(this.picking) this.toast('Chấm vào vùng lẽ ra trắng hoặc xám trung tính (giấy, nền) trên khung xem trước.'); return;
      case 'copyColor': { const t=this.colorTarget(); if(t){ this.clipColor=structuredClone(t.color); this.toast('Đã sao chép thiết lập màu.'); this.renderInspector(); } return; }
      case 'pasteColor': { const t=this.colorTarget(); if(t&&this.clipColor) this.change(()=>t.color=structuredClone(this.clipColor)); return; }
      case 'colorAll': { const t=this.colorTarget(); if(!t) return; if(!confirm('Áp thiết lập màu này cho mọi clip? Có thể hoàn tác bằng Ctrl+Z.')) return;
        this.change(()=>p.clips.forEach(x=>x.color=structuredClone(t.color))); return this.toast('Đã áp màu cho '+p.clips.length+' clip. Hãy xem lại từng clip vì ánh sáng mỗi cảnh khác nhau.'); }
      case 'beautyNatural': case 'beautyOff': { const t=this.colorTarget(); if(!t) return; const on=act==='beautyNatural';
        this.change(()=>{ t.color.adj.skinSmooth=on?40:0; t.color.adj.skinBright=on?15:0; t.color.adj.eyeBig=on?20:0; }); return; }
      case 'resetColor': { const t=this.colorTarget(); if(t) this.change(()=>t.color=emptyColor()); return; }
      case 'resetCurve': { const t=this.colorTarget(); if(t) this.change(()=>t.color.adj.curves[this.curveCh]=[[0,0],[255,255]]); return; }
      case 'savePreset': return this.savePreset();
      case 'exportPresets': return this.exportPresets();
      case 'deletePreset': { const t=this.colorTarget(); const id=t?.color.presetId; if(!id||!confirm('Xóa preset này? Các clip đang dùng sẽ giữ màu hiện tại.')) return;
        const eff=effectiveSettings(t.color,this.presets);
        this.change(()=>p.clips.forEach(x=>{ if(x.color.presetId===id){ const e=effectiveSettings(x.color,this.presets); x.color={presetId:null,intensity:100,adj:{...e,curves:x.color.adj.curves}}; } }));
        await Store.deletePreset(id); this.customPresets=this.customPresets.filter(x=>x.id!==id); this.compositor.presets=this.presets; void eff; return this.renderInspector(); }
      case 'addText': return this.addTextTemplate('subtitle');
      case 'previewText': { const t=this.find(); if(t){ this.player.pause(); this.player.seek(t.start); this.player.play(); } return; }
      case 'dupText': { const t=this.find(); if(!t) return; const d={...structuredClone(t),id:uid('t')}; const len=t.end-t.start; d.start=t.end; d.end=t.end+len; this.change(p=>p.texts.push(d)); this.sel={type:'text',id:d.id}; this.renderAll(); return; }
      case 'deleteText': case 'deleteAudio': case 'deleteOverlay': return this.deleteSelected();
      case 'export': return this.runExport();
      case 'cancelExport': this.exportJob?.ctrl.abort(); return;
      case 'frame': return this.saveFrame();
    }
  }
  // Moves the playhead into a clip (if needed) and waits for its frame.
  async showClip(clip){
    if(!clip) return; const seg=segments(this.project).find(s=>s.clip.id===clip.id); if(!seg) return;
    if(this.player.t>=seg.start&&this.player.t<seg.end) return;
    this.player.pause();
    const el=this.player.segElement(seg);
    const done=el?.tagName==='VIDEO'?new Promise(r=>{ el.addEventListener('seeked',r,{once:true}); setTimeout(r,1500); }):Promise.resolve();
    this.player.seek(seg.start+Math.min(.05,(seg.end-seg.start)/2)); await done; this.player.draw();
  }
  rawFrameCanvas(max=320){
    // Unprocessed frame at the playhead, for analysis.
    const segs=segments(this.project).filter(s=>this.player.t>=s.start&&this.player.t<s.end), seg=segs[segs.length-1]; if(!seg) return null;
    const el=this.player.segElement(seg); if(!el) return null;
    const w=el.videoWidth||el.naturalWidth, h=el.videoHeight||el.naturalHeight; if(!w) return null;
    const k=Math.min(1,max/Math.max(w,h)), cv=document.createElement('canvas'); cv.width=Math.round(w*k); cv.height=Math.round(h*k);
    const ctx=cv.getContext('2d',{willReadFrequently:true}); ctx.drawImage(el,0,0,cv.width,cv.height); return {cv,ctx,seg};
  }
  // While drawing, show every stroke fully (not the timed reveal).
  drawPreviewStrokes(o){
    this.player.draw(); const c=this.player.ctx, W=this.canvas.width, H=this.canvas.height;
    c.save(); c.lineCap=c.lineJoin='round'; c.strokeStyle=o.color; c.globalAlpha=.95;
    for(const s of o.strokes){ c.lineWidth=(s.w||o.width)*W; c.strokeStyle=s.color||o.color; c.beginPath(); s.pts.forEach(([x,y],i)=>i?c.lineTo(x*W,y*H):c.moveTo(x*W,y*H)); c.stroke(); }
    c.restore();
  }
  setGeo(c,k,v){
    if(!c.keys?.length){ c.geo[k]=v; return; }
    const seg=segments(this.project).find(s=>s.clip.id===c.id), local=clamp(this.player.t-seg.start,0,seg.end-seg.start), eps=.5/this.project.export.fps;
    let key=c.keys.find(x=>Math.abs(x.t-local)<eps);
    if(!key){ const g=geoAt(c,local); key={t:local,...Object.fromEntries(keyFields.map(f=>[f,g[f]??(f==='scale'?1:0)]))}; c.keys.push(key); c.keys.sort((a,b)=>a.t-b.t); }
    key[k]=v;
  }
  previewClip(c){ const seg=segments(this.project).find(s=>s.clip.id===c.id); if(!seg) return; this.player.pause(); this.player.seek(seg.start); this.player.play(); }
  previewTransition(c){ const seg=segments(this.project).find(s=>s.clip.id===c.id); if(!seg) return; this.player.pause(); this.player.seek(Math.max(0,seg.start-.6)); this.player.play(); }
  autoColor(){
    const f=this.rawFrameCanvas(); if(!f) return this.toast('Chưa có khung hình để phân tích.','warn');
    const s=autoTone(f.ctx,f.cv.width,f.cv.height); if(!s) return;
    const c=f.seg.clip; this.sel={type:'clip',id:c.id};
    this.change(()=>{ for(const [k,v] of Object.entries(s)) c.color.adj[k]=v; });
    this.toast('Đã áp đề xuất từ khung hiện tại. Đây là gợi ý, hãy xem lại cả clip trước khi xuất.');
  }
  pickWhite(px,py){
    const f=this.rawFrameCanvas(640); if(!f) return;
    const [W,H]=[this.canvas.width,this.canvas.height], c=f.seg.clip;
    // Map preview pixel -> source pixel using the same geometry as the renderer.
    import('./color.js').then(({sourceMatrix})=>{
      const geo=geoAt(c,this.player.t-f.seg.start), cr=geo.crop||{x:0,y:0,w:1,h:1};
      const m=sourceMatrix(W,H,f.cv.width,f.cv.height,geo), u=m[0]*px+m[3]*py+m[6], v=m[1]*px+m[4]*py+m[7];
      if(u<0||v<0||u>1||v>1) return this.toast('Điểm chọn nằm ngoài hình.','warn');
      const x=Math.round((cr.x+u*cr.w)*(f.cv.width-1)), y=Math.round((cr.y+v*cr.h)*(f.cv.height-1));
      const d=f.ctx.getImageData(clamp(x-3,0,f.cv.width-7),clamp(y-3,0,f.cv.height-7),7,7).data; let r=0,g=0,b=0;
      for(let i=0;i<d.length;i+=4){ r+=d[i]; g+=d[i+1]; b+=d[i+2]; }
      if(Math.max(r,g,b)/49<25) return this.toast('Vùng chọn quá tối để cân trắng. Hãy chọn vùng sáng hơn.','warn');
      // Solve the engine's own temp/tint gains so the sampled point becomes neutral.
      const temp=clamp((b-r)/(.24*(r+b))*100,-100,100), mid=(r*(1+.24*temp/100)+b*(1-.24*temp/100))/2, tint=clamp((g-mid)/(.16*g+.12*mid)*100,-100,100);
      const base=effectiveSettings({...c.color,adj:emptyAdjust()},this.presets);
      this.change(()=>{ c.color.adj.temp=Math.round(temp-base.temp); c.color.adj.tint=Math.round(tint-base.tint); });
      this.picking=false; this.canvas.classList.remove('picking'); this.sel={type:'clip',id:c.id}; this.renderAll();
      this.toast(`Cân trắng: nhiệt độ ${Math.round(temp)}, tint ${Math.round(tint)}.`);
    });
  }
  addTextTemplate(id){
    if(!this.project.clips.length){ this.toast('Hãy thêm clip trước, rồi thêm chữ lên video.','warn'); }
    const total=duration(this.project), at=total>0?Math.min(this.player.t,Math.max(0,total-.5)):this.player.t;
    const t=newText(at,id); if(total>0&&t.end>total) t.end=Math.max(t.start+1,total);
    this.change(p=>p.texts.push(t)); this.sel={type:'text',id:t.id}; this.renderAll();
    // Show the effect straight away, then let the user type.
    this.player.pause(); this.player.seek(t.start); this.player.play();
    const box=$('#vsTextInput',this.root); if(box){ box.focus(); box.select(); }
    // Behind-subject templates need a matte of the clip underneath: start it right away.
    if(t.behind){ const need=this.clipsUnder(t).filter(c=>!this.subjectInfo(c).have&&this.subjects.progress(c.mediaId)===null);
      if(need.length){ this.toast('Đang tự tách chủ thể của clip bên dưới để chữ nằm phía sau. Bạn cứ gõ chữ trong lúc chờ.');
        (async()=>{ for(const c of need) await this.runSubject(c,null,true); this.renderAll(); })(); } }
  }
  async savePreset(){
    const t=this.colorTarget(); if(!t) return;
    const name=prompt('Tên preset (ví dụ: Nailbox nền kem):'); if(!name?.trim()) return;
    const e=effectiveSettings(t.color,this.presets), values={}; for(const k of sliderKeys) if(e[k]) values[k]=Math.round(e[k]);
    const hsl={}; for(const [k] of hslRanges){ const v=e.hsl[k]; if(v.h||v.s||v.l) hsl[k]={h:Math.round(v.h),s:Math.round(v.s),l:Math.round(v.l)}; }
    const p={id:uid('pr'),name:name.trim().slice(0,40),note:'Preset của bạn',values,hsl,curves:structuredClone(t.color.adj.curves),custom:true,created:new Date().toISOString()};
    await Store.putPreset(p); this.customPresets.push(p); this.compositor.presets=this.presets;
    this.change(()=>{ t.color={presetId:p.id,intensity:100,adj:emptyAdjust()}; t.color.adj.curves=structuredClone(p.curves); });
    this.toast('Đã lưu preset “'+p.name+'”.');
  }
  exportPresets(){
    const blob=new Blob([JSON.stringify({kind:'kim-flora-video-presets',version:1,presets:this.customPresets},null,2)],{type:'application/json'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='kim-flora-video-presets.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
    if(!this.customPresets.length) this.toast('Chưa có preset riêng; tệp xuất đang trống.','warn');
  }
  async importPresets(file){
    if(!file) return;
    try{
      const data=JSON.parse(await file.text()); if(data.kind!=='kim-flora-video-presets'||!Array.isArray(data.presets)) throw Error('Không phải tệp preset Kim Flora Video.');
      let n=0;
      for(const p of data.presets){
        if(!p?.name||typeof p.values!=='object') continue;
        const clean={id:this.customPresets.some(x=>x.id===p.id)?uid('pr'):String(p.id||uid('pr')),name:String(p.name).slice(0,40),note:'Preset nhập',custom:true,values:{},hsl:{},curves:null};
        for(const k of sliderKeys) if(Number.isFinite(p.values[k])) clean.values[k]=clamp(p.values[k],-100,100);
        for(const [k] of hslRanges){ const v=p.hsl?.[k]; if(v) clean.hsl[k]={h:clamp(+v.h||0,-100,100),s:clamp(+v.s||0,-100,100),l:clamp(+v.l||0,-100,100)}; }
        if(p.curves&&['master','r','g','b'].every(k=>Array.isArray(p.curves[k]))) clean.curves=Object.fromEntries(['master','r','g','b'].map(k=>[k,p.curves[k].filter(q=>Array.isArray(q)).map(([x,y])=>[clamp(+x,0,255),clamp(+y,0,255)])]));
        await Store.putPreset(clean); this.customPresets.push(clean); n++;
      }
      this.compositor.presets=this.presets; this.renderInspector(); this.toast(`Đã nhập ${n} preset.`);
    }catch(e){ this.toast('Không nhập được preset: '+e.message,'error'); }
  }
  async runExport(){
    if(this.exportJob) return;
    this.player.pause(); await this.flush();
    const ctrl=new AbortController(), name=(slug($('#vsFileName',this.root)?.value||this.project.name)||'kim-flora-video')+'.mp4';
    this.exportJob={ctrl,frac:0,label:'Đang chuẩn bị…'}; this.renderExport();   // progress lives in the export dialog
    let last=0;
    try{
      const project=structuredClone(this.project);
      for(const c of project.clips) if(c.kind==='video'&&this.subjects.set(c.mediaId)===undefined) await this.subjects.loading.get(c.mediaId);
      const {blob,info}=await exportVideo({project,getMedia:id=>this.media.get(id),presets:this.presets,signal:ctrl.signal,masks:(id,st)=>this.subjects.mask(id,st),faces:project.clips.some(c=>effectiveSettings(c.color,this.presets).eyeBig>0)&&await this.facesForExport()?this.compositor.faces:null,
        onProgress:(f,label)=>{ this.exportJob.frac=f; this.exportJob.label=label; const now=performance.now(); if(now-last>200){ last=now; const bar=$('.vs-progress',this.root); if(bar){ bar.querySelector('span').style.width=Math.round(f*100)+'%'; bar.querySelector('p').textContent=`${label} · ${Math.round(f*100)}%`; } } }});
      if(!blob.size) throw Error('Tệp xuất rỗng.');
      // Verify the file decodes before offering it.
      await verifyPlayable(blob);
      if(this.result?.url) URL.revokeObjectURL(this.result.url);
      this.result={url:URL.createObjectURL(blob),info,size:blob.size,name};
      this.toast('Xuất video xong. Hãy xem lại từ đầu đến cuối trước khi đăng.');
      if(info.hdr) this.toast('Có clip quay HDR (thường là iPhone bật HDR/Dolby Vision). Bản xuất là SDR nên màu có thể nhạt hơn khi xem trên máy quay. Muốn màu ổn định: tắt "Video HDR" trong Cài đặt › Camera trước khi quay.','warn');
    }catch(e){
      if(e.name==='AbortError') this.toast('Đã hủy xuất video.','warn');
      else this.toast('Xuất video lỗi: '+(e.message||e)+(String(e.message).includes('memory')?' – thử giảm độ phân giải hoặc chia video ngắn hơn.':''),'error');
    }finally{ this.exportJob=null; this.renderExport(); }
  }
  // "Mắt to" needs the face model; never let a slow/failed model download block the export.
  async facesForExport(){
    const bar=$('.vs-progress p',this.root); if(bar) bar.textContent='Đang tải mô hình khuôn mặt (Mắt to)…';
    const ok=await Promise.race([this.compositor.faces.ready().catch(()=>false),new Promise(r=>setTimeout(()=>r(false),20000))]);
    if(!ok) this.toast('Không tải được mô hình khuôn mặt: video xuất không có hiệu ứng Mắt to.','warn');
    return ok;
  }
  async saveFrame(){
    try{
      const blob=await captureFrame({project:this.project,getMedia:id=>this.media.get(id),presets:this.presets,t:this.player.t});
      const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=slug(this.project.name)+'-'+fmt(this.player.t).replace(/[:.]/g,'')+'.png'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    }catch(e){ this.toast('Không lưu được khung: '+e.message,'error'); }
  }

  // ---------- timeline interactions ----------
  bindTimeline(){
    const scroll=$('.vs-tl-scroll',this.root), inner=$('#vsTlInner',this.root);
    const timeAt=e=>Math.max(0,(e.clientX-inner.getBoundingClientRect().left)/this.pps);
    const scrub=e=>{ this.player.pause(); this.player.seek(this.snapTime(timeAt(e),null,true)); };
    const drag=(e,fn)=>{ const mv=ev=>fn(ev), up=()=>{ removeEventListener('pointermove',mv); removeEventListener('pointerup',up); this.hideSnap(); }; addEventListener('pointermove',mv); addEventListener('pointerup',up); };
    $('#vsRuler',this.root).addEventListener('pointerdown',e=>{ e.preventDefault(); scrub(e); drag(e,scrub); });
    $('#vsPlayhead',this.root).addEventListener('pointerdown',e=>{ e.preventDefault(); e.stopPropagation(); drag(e,scrub); });
    inner.addEventListener('dblclick',e=>{ const item=e.target.closest('.vs-item'); if(!item||e.target.dataset.trim) return; const o=this.find(); if(!o) return;
      const s=item.dataset.clipId?segments(this.project).find(x=>x.clip.id===o.id):null; this.player.pause(); this.player.seek((s?s.start:o.start)+.001); });
    inner.addEventListener('pointerdown',e=>{
      if(e.button>0) return;
      const lh=e.target.closest('[data-lane-lib]'); if(lh){ e.preventDefault(); this.lib=lh.dataset.laneLib; this.renderLibrary(); return; }
      const dot=e.target.closest('[data-trans-clip]');
      if(dot){ e.preventDefault(); this.player.pause(); this.sel={type:'clip',id:dot.dataset.transClip}; this.lib='trans'; this.renderAll(); return; }
      const item=e.target.closest('.vs-item'); if(!item){ if(e.target.closest('.vs-track')){ e.preventDefault(); this.sel=null; scrub(e); this.renderAll(); drag(e,scrub); } return; }
      e.preventDefault(); this.player.pause();
      const trim=e.target.dataset.trim, x0=e.clientX, p=this.project;
      let kind, obj;
      if(item.dataset.clipId){ kind='clip'; obj=p.clips.find(c=>c.id===item.dataset.clipId); }
      else if(item.dataset.textId){ kind='text'; obj=p.texts.find(t=>t.id===item.dataset.textId); }
      else if(item.dataset.overlayId){ kind='overlay'; obj=p.overlays.find(o=>o.id===item.dataset.overlayId); }
      else { kind='audio'; obj=p.audio.find(a=>a.id===item.dataset.audioId); }
      if(!obj) return;
      const was=JSON.parse(JSON.stringify(obj)), t0=this.player.t;
      const seg0=kind==='clip'?segments(p).find(s=>s.clip.id===obj.id):null;
      this.sel={type:kind,id:obj.id};
      this.begin(); let moved=false, dropIndex=-1; this.snapHead=t0;
      const media=kind!=='text'&&kind!=='overlay'&&this.media.get(obj.mediaId), fps=p.export.fps||30;
      const mv=ev=>{
        if(Math.abs(ev.clientX-x0)>3) moved=true; if(!moved) return;
        let dt=(ev.clientX-x0)/this.pps, tip='', at=null;
        if(kind==='clip'){
          const sp=obj.speed||1;
          if(trim==='l'){
            if(obj.kind==='video') obj.in=clamp(was.in+dt*sp,0,obj.out-.1); else obj.hold=clamp(was.hold-dt,.1,600);
            at=seg0.start+.001; tip='Độ dài '+clipLength(obj).toFixed(2)+' s';
          } else if(trim==='r'){
            // Snap the clip's end edge (it does not move its start).
            const end=this.snapTime(seg0.start+clipLength(was)+dt,obj.id); dt=end-seg0.start-clipLength(was);
            if(obj.kind==='video') obj.out=clamp(was.out+dt*sp,obj.in+.1,media?.duration||was.out); else obj.hold=clamp(was.hold+dt,.1,600);
            at=seg0.start+clipLength(obj)-1/fps; tip='Độ dài '+clipLength(obj).toFixed(2)+' s';
          } else { // reorder
            const segs=segments(p), t=timeAt(ev); dropIndex=segs.findIndex(s=>t<(s.start+s.end)/2); if(dropIndex<0) dropIndex=segs.length;
            item.style.transform=`translateX(${ev.clientX-x0}px)`; item.classList.add('dragging');
            const ind=$('#vsDrop',this.root), dropAt=dropIndex<segs.length?segs[dropIndex].start:duration(p); ind.style.left=dropAt*this.pps+'px'; ind.hidden=false;
            this.showTip(ev,'Thả vào vị trí '+(Math.min(dropIndex,segs.length-1)+1)); return;
          }
        } else if(kind==='text'||kind==='overlay'){
          const pv=obj.kind==='pip'&&!obj.isImage, pm=pv&&this.media.get(obj.mediaId);
          if(trim==='l'){ const ns=this.snapTime(was.start+dt,obj.id); obj.start=clamp(ns,pv?Math.max(0,was.start-(was.in||0)):0,obj.end-.1); if(pv) obj.in=Math.max(0,(was.in||0)+obj.start-was.start); at=obj.start+.001; }
          else if(trim==='r'){ obj.end=Math.max(obj.start+.1,this.snapTime(was.end+dt,obj.id)); if(pm?.duration) obj.end=Math.min(obj.end,obj.start+pm.duration-(obj.in||0)); at=obj.end-1/fps; }
          else { const len=was.end-was.start; obj.start=Math.max(0,this.snapSpan(was.start+dt,len,obj.id)); obj.end=obj.start+len; at=obj.start+.001; }
          tip=fmt(obj.start)+' → '+fmt(obj.end)+' · '+(obj.end-obj.start).toFixed(2)+' s';
        } else {
          if(trim==='l'){ const d=clamp(this.snapTime(was.start+dt,obj.id)-was.start,-was.in,was.out-was.in-.1); obj.in=was.in+d; obj.start=Math.max(0,was.start+d); }
          else if(trim==='r') obj.out=clamp(this.snapTime(was.start+was.out-was.in+dt,obj.id)-was.start+was.in,obj.in+.1,media?.duration||was.out);
          else obj.start=Math.max(0,this.snapSpan(was.start+dt,was.out-was.in,obj.id));
          tip=fmt(obj.start)+' → '+fmt(obj.start+obj.out-obj.in)+' · '+(obj.out-obj.in).toFixed(2)+' s';
        }
        this.showTip(ev,tip);
        this.renderTimelineSoon();
        // Show the frame at the edge being dragged, like a trim monitor.
        if(at!=null&&kind!=='audio') this.player.seek(at); else if(kind!=='audio') this.player.draw();
      };
      const up=()=>{
        removeEventListener('pointermove',mv); removeEventListener('pointerup',up);
        $('#vsDrop',this.root).hidden=true; this.hideSnap(); this.hideTip(); this.snapHead=null;
        if(kind==='clip'&&!trim&&moved&&dropIndex>=0){ const from=p.clips.indexOf(obj); p.clips.splice(from,1); p.clips.splice(dropIndex>from?dropIndex-1:dropIndex,0,obj); }
        // Dragging only previews the edge frame; put the playhead back afterwards unless it is now outside the project.
        const tEnd=moved&&dropIndex<0?Math.min(t0,Math.max(0,duration(p)-1e-3)):this.player.t;
        this.commit(); this.player.seek(tEnd);
      };
      addEventListener('pointermove',mv); addEventListener('pointerup',up);
      // Keep the dragged element in place: update selection without rebuilding the timeline.
      $$('.vs-item.on',this.root).forEach(x=>x.classList.remove('on')); item.classList.add('on');
      this.renderHeader(); this.renderInspector();
    });
    // Ctrl/⌘ + wheel (or trackpad pinch) zooms around the mouse; a plain wheel scrolls the timeline sideways.
    scroll.addEventListener('wheel',e=>{
      if(e.ctrlKey||e.metaKey){ e.preventDefault(); const x=e.clientX-inner.getBoundingClientRect().left; this.zoomTo(this.pps*Math.exp(-e.deltaY*.0025),x/this.pps,e.clientX-scroll.getBoundingClientRect().left); return; }
      if(!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&scroll.scrollHeight<=scroll.clientHeight+1){ e.preventDefault(); scroll.scrollLeft+=e.deltaY; }
    },{passive:false});
  }
  // Zoom keeping time `at` under the same screen position (default: the playhead).
  zoomTo(pps,at=this.player.t,screenX){
    const scroll=$('.vs-tl-scroll',this.root), pad=parseFloat(getComputedStyle(scroll).paddingLeft)||0;
    const sx=screenX??(at*this.pps+pad-scroll.scrollLeft);
    this.pps=clamp(pps,8,400); $('#vsZoom',this.root).value=this.pps; this.renderTimeline();
    scroll.scrollLeft=Math.max(0,at*this.pps+pad-sx);
  }
  renderTimelineSoon(){ if(this.tlRaf) return; this.tlRaf=requestAnimationFrame(()=>{ this.tlRaf=0; this.renderTimeline(); }); }
  // Edit points the dragged edge can stick to: 0, playhead, clip cuts and the edges of every other item.
  snapPoints(exclude){
    const p=this.project, pts=[0,this.snapHead??this.player.t];
    for(const s of segments(p)) if(s.clip.id!==exclude) pts.push(s.start,s.end);
    for(const x of [...p.texts,...p.overlays]) if(x.id!==exclude) pts.push(x.start,x.end);
    for(const a of p.audio) if(a.id!==exclude) pts.push(a.start,a.start+a.out-a.in);
    return pts;
  }
  snapTime(t,exclude,quiet){
    if(!this.snapOn){ this.hideSnap(); return t; }
    const thr=8/this.pps; let best=null;
    for(const q of this.snapPoints(exclude)) if(Math.abs(q-t)<thr&&(best==null||Math.abs(q-t)<Math.abs(best-t))) best=q;
    if(quiet&&best===this.player.t) best=null;
    if(best==null){ this.hideSnap(); return t; }
    this.showSnap(best); return best;
  }
  // Moving an item: whichever of its two edges is closer to an edit point sticks.
  snapSpan(start,len,exclude){
    if(!this.snapOn) return start;
    const e=start+len, a=this.snapTime(start,exclude), sa=a!==start, b=this.snapTime(e,exclude), sb=b!==e;
    if(sa&&(!sb||Math.abs(a-start)<=Math.abs(b-e))){ this.showSnap(a); return a; } if(sb){ this.showSnap(b); return b-len; }
    this.hideSnap(); return start;
  }
  showSnap(t){ const l=$('#vsSnap',this.root); if(l){ l.style.left=t*this.pps+'px'; l.hidden=false; } }
  hideSnap(){ const l=$('#vsSnap',this.root); if(l) l.hidden=true; }
  showTip(e,text){ const tip=$('#vsTip',this.root); if(!tip||!text) return; const r=$('.vs-timeline',this.root).getBoundingClientRect();
    tip.textContent=text; tip.hidden=false; tip.style.left=clamp(e.clientX-r.left+12,0,r.width-160)+'px'; tip.style.top=Math.max(0,e.clientY-r.top-34)+'px'; }
  hideTip(){ const tip=$('#vsTip',this.root); if(tip) tip.hidden=true; }
  // Q / W: remove the part of the selected item (or the clip under the playhead) before / after the playhead.
  trimAtPlayhead(side){
    const p=this.project, t=this.player.t;
    const sel=this.sel&&this.sel.type!=='clip'?this.find():null;
    if(sel){
      const s=this.sel.type==='audio'?sel.start:sel.start, e=this.sel.type==='audio'?sel.start+sel.out-sel.in:sel.end;
      if(t<=s+.05||t>=e-.05) return this.toast('Đặt đầu phát (vạch đỏ) vào giữa mục đang chọn.','warn');
      this.change(()=>{
        if(this.sel.type==='audio'){ if(side<0){ sel.in+=t-sel.start; sel.start=t; } else sel.out=sel.in+(t-sel.start); }
        else if(side<0){ if(sel.kind==='pip'&&!sel.isImage) sel.in=(sel.in||0)+(t-sel.start); sel.start=t; } else sel.end=t;
      });
      return;
    }
    const segs=segments(p), seg=(this.sel?.type==='clip'?segs.find(s=>s.clip.id===this.sel.id&&t>s.start&&t<s.end):null)||segs.find(s=>t>s.start&&t<s.end);
    if(!seg) return this.toast('Đặt đầu phát (vạch đỏ) vào giữa clip cần cắt.','warn');
    const c=seg.clip, orig={transition:c.transition,fadeIn:c.fadeIn,fadeOut:c.fadeOut};
    let ok=false, keep;
    this.change(()=>{
      const bid=splitClip(p,c.id,t); if(!bid) return; ok=true;
      const b=p.clips.find(x=>x.id===bid);
      if(side<0){ b.transition=orig.transition; b.fadeIn=orig.fadeIn; p.clips=p.clips.filter(x=>x.id!==c.id); keep=b.id; }
      else { c.fadeOut=orig.fadeOut; p.clips=p.clips.filter(x=>x.id!==bid); keep=c.id; }
    },false);
    if(!ok) return this.toast('Đầu phát quá sát mép clip.','warn');
    this.sel={type:'clip',id:keep}; this.renderAll();
    const ns=segments(p).find(s=>s.clip.id===keep); this.player.seek(side<0?ns.start+.001:Math.max(ns.start,ns.end-1/(p.export.fps||30)));
    this.toast(side<0?'Đã cắt bỏ phần trước đầu phát.':'Đã cắt bỏ phần sau đầu phát.');
  }
  // ↑ / ↓: jump to the previous / next cut or item edge.
  jumpEdit(dir){
    const t=this.player.t, pts=[...new Set(this.snapPoints(null).concat(duration(this.project)).map(x=>+x.toFixed(4)))].sort((a,b)=>a-b);
    const to=dir<0?pts.filter(x=>x<t-.01).pop():pts.find(x=>x>t+.01); if(to==null) return;
    this.player.pause(); this.player.seek(to);
  }
  bindCanvas(){
    // White-balance picking and dragging the selected text on the preview.
    this.canvas.addEventListener('pointerdown',e=>{
      const rect=this.canvas.getBoundingClientRect(), sx=this.canvas.width/rect.width, sy=this.canvas.height/rect.height;
      const px=(e.clientX-rect.left)*sx, py=(e.clientY-rect.top)*sy;
      if(this.picking==='key'){ this.pickKey(px,py); return; }
      if(this.picking){ this.pickWhite(px,py); return; }
      if(this.lassoing){ e.preventDefault(); this.drawLasso(e,rect); return; }
      const dz=this.sel?.type==='overlay'?this.find():null;
      if(this.drawing&&dz?.kind==='doodle'){
        e.preventDefault(); this.player.pause(); this.begin();
        const stroke={pts:[],w:dz.width,color:dz.color}; dz.strokes.push(stroke);
        const add=ev=>{ const x=clamp((ev.clientX-rect.left)/rect.width,0,1), y=clamp((ev.clientY-rect.top)/rect.height,0,1), l=stroke.pts[stroke.pts.length-1];
          if(!l||Math.hypot(x-l[0],(y-l[1])*rect.height/rect.width)>.004) stroke.pts.push([+x.toFixed(4),+y.toFixed(4)]); this.drawPreviewStrokes(dz); };
        const up=()=>{ removeEventListener('pointermove',add); removeEventListener('pointerup',up); if(stroke.pts.length<2&&!stroke.pts.length) dz.strokes.pop(); this.commit(false); this.renderInspector(); };
        add(e); addEventListener('pointermove',add); addEventListener('pointerup',up); return;
      }
      // Click selects what is under the pointer (text first, then the top layer); dragging moves it
      // by the distance dragged, so it never jumps to where you clicked. Empty area: deselect.
      const hit=this.hitAt(px,py);
      if(!hit){ if(['text','overlay'].includes(this.sel?.type)){ this.sel=null; this.renderAll(); } return; }
      e.preventDefault(); if(this.player.playing) this.player.pause();
      if(this.sel?.id!==hit.item.id){ this.sel={type:hit.type,id:hit.item.id}; this.renderAll(); }
      const t=hit.item, kx=t.kind==='wheel'?'cx':'x', ky=t.kind==='wheel'?'cy':'y', x0=t[kx], y0=t[ky], m0=t.move?{...t.move}:null, sx0=e.clientX, sy0=e.clientY;
      let moved=false;
      const mv=ev=>{
        if(!moved){ if(Math.hypot(ev.clientX-sx0,ev.clientY-sy0)<4) return; moved=true; this.begin(); }
        const dx=(ev.clientX-sx0)/rect.width, dy=(ev.clientY-sy0)/rect.height;
        t[kx]=clamp(x0+dx,0,1); t[ky]=clamp(y0+dy,0,1);
        if(m0) t.move={...m0,x0:m0.x0+dx,x1:m0.x1+dx,y0:m0.y0+dy,y1:m0.y1+dy};
        this.player.draw();
      };
      const up=()=>{ removeEventListener('pointermove',mv); removeEventListener('pointerup',up); if(moved) this.commit(); };
      addEventListener('pointermove',mv); addEventListener('pointerup',up);
    });
    // Curves editor lives inside the panel; it is wired after each render.
    const wire=()=>{ const cv=$('#vsCurve',this.root); if(cv&&!cv.dataset.wired){ cv.dataset.wired='1'; this.wireCurve(cv); } };
    for(const id of ['#vsPanel','#vsLib']) new MutationObserver(wire).observe($(id,this.root),{childList:true});
  }
  // Topmost text or layer under a point of the preview canvas (canvas pixels).
  hitAt(px,py){
    const W=this.canvas.width, H=this.canvas.height, t=this.player.t, p=this.project, ctx=this.canvas.getContext('2d'), pad=Math.max(6,W*.01);
    const inside=b=>b&&Math.abs(px-b.cx)<=b.w/2+pad&&Math.abs(py-b.cy)<=b.h/2+pad;
    for(const x of [...p.texts].reverse()) if(t>=x.start&&t<x.end&&String(x.text||'').trim()&&inside(textBox(ctx,W,H,x))) return {type:'text',item:x};
    for(const o of [...p.overlays].reverse()) if(t>=o.start&&t<o.end&&inside(overlayBox(o,t,W,H,this.compositor.assets,id=>this.media.get(id)))) return {type:'overlay',item:o};
    return null;
  }
  // Dashed frame around the selected text / layer on the preview (not exported).
  drawSelection(ctx,W,H){
    this.drawMaskGuide(ctx,W,H);
    const s=this.sel; if(!['text','overlay'].includes(s?.type)) return; const o=this.find(), t=this.player.t; if(!o||t<o.start||t>=o.end) return;
    const b=s.type==='text'?textBox(ctx,W,H,o):overlayBox(o,t,W,H,this.compositor.assets,id=>this.media.get(id)); if(!b) return;
    ctx.save(); ctx.lineWidth=Math.max(1.5,W/400); ctx.setLineDash([Math.max(4,W/120),Math.max(3,W/180)]);
    ctx.strokeStyle='rgba(255,255,255,.95)'; ctx.shadowColor='rgba(0,0,0,.6)'; ctx.shadowBlur=3;
    ctx.strokeRect(b.cx-b.w/2,b.cy-b.h/2,b.w,b.h); ctx.restore();
  }
  // Dashed outline of the mask being edited (only while its tab is open).
  drawMaskGuide(ctx,W,H){
    const o=this.fxTarget(); if(!o||!maskOn(o.mask)) return; const t=this.player.t;
    if(o.kind==='pip'){ if(this.ptab!=='mask'||t<o.start||t>=o.end) return; const b=overlayBox(o,t,W,H,this.compositor.assets,id=>this.media.get(id)); if(b) strokeMask(ctx,b.cx,b.cy,b.w,b.h,(o.angle||0)*Math.PI/180,o.mask); return; }
    if(this.ctab!=='mask') return;
    const seg=segments(this.project).find(x=>x.clip===o&&t>=x.start&&t<x.end); if(!seg) return;
    const el=this.player.segElement(seg), w=el?.videoWidth||el?.naturalWidth, h=el?.videoHeight||el?.naturalHeight; if(!w) return;
    const b=boxOf(W,H,w,h,0,geoAt(o,t-seg.start)); if(b) strokeMask(ctx,b.cx,b.cy,b.bw,b.bh,b.rot,o.mask);
  }
  // Lasso around the subject on the preview; points are converted to the clip's source frame.
  drawLasso(e,rect){
    const c=this.project.clips.find(x=>x.id===this.lassoing); if(!c){ this.lassoing=null; return; }
    const pts=[], ctx=this.canvas.getContext('2d'), sx=this.canvas.width/rect.width, sy=this.canvas.height/rect.height;
    const add=ev=>{ const x=(ev.clientX-rect.left)*sx, y=(ev.clientY-rect.top)*sy; pts.push([x,y]); this.player.draw();
      ctx.save(); ctx.lineWidth=Math.max(2,this.canvas.width/200); ctx.strokeStyle='#12A594'; ctx.setLineDash([8,6]); ctx.beginPath(); pts.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b)); ctx.stroke(); ctx.restore(); };
    const up=async()=>{ removeEventListener('pointermove',add); removeEventListener('pointerup',up);
      this.lassoing=null; this.canvas.classList.remove('drawing');
      if(pts.length<6){ this.renderInspector(); return this.toast('Vòng khoanh quá nhỏ. Hãy vẽ một vòng quanh chủ thể.','warn'); }
      const seg=segments(this.project).find(s=>s.clip.id===c.id), el=this.player.segElement(seg), W=this.canvas.width, H=this.canvas.height;
      const vw=el?.videoWidth||1, vh=el?.videoHeight||1, {sourceMatrix}=await import('./color.js');
      const geo=geoAt(c,this.player.t-seg.start), m=sourceMatrix(W,H,vw,vh,geo), cr=geo.crop||{x:0,y:0,w:1,h:1};
      const loop=pts.map(([x,y])=>{ const u=m[0]*x+m[3]*y+m[6], v=m[1]*x+m[4]*y+m[7]; return {x:clamp(cr.x+u*cr.w,0,1),y:clamp(cr.y+v*cr.h,0,1)}; });
      this.runSubject(c,loop);
    };
    add(e); addEventListener('pointermove',add); addEventListener('pointerup',up);
  }
  wireCurve(cv){
    const ctx=cv.getContext('2d');
    const pts=()=>{ const c=this.colorTarget(); return c?.color.adj.curves[this.curveCh]; };
    const color={master:'#1A2621',r:'#E5484D',g:'#46A758',b:'#3E63DD'}[this.curveCh];
    const draw=()=>{
      const p=pts(); if(!p) return; ctx.clearRect(0,0,256,256);
      ctx.strokeStyle='#E4DFD5'; ctx.lineWidth=1; for(let i=1;i<4;i++){ ctx.beginPath(); ctx.moveTo(i*64,0); ctx.lineTo(i*64,256); ctx.moveTo(0,i*64); ctx.lineTo(256,i*64); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0,256); ctx.lineTo(256,0); ctx.strokeStyle='#cfc8bb'; ctx.stroke();
      import('./color.js').then(({curveTable})=>{ const t=curveTable(p); ctx.beginPath(); for(let x=0;x<256;x++) ctx.lineTo(x,255-t[x]); ctx.strokeStyle=color; ctx.lineWidth=2; ctx.stroke();
        for(const [x,y] of p){ ctx.beginPath(); ctx.arc(x,255-y,5,0,7); ctx.fillStyle='#fff'; ctx.fill(); ctx.strokeStyle=color; ctx.stroke(); } });
    };
    const pos=e=>{ const r=cv.getBoundingClientRect(); return [clamp((e.clientX-r.left)/r.width*255,0,255),clamp(255-(e.clientY-r.top)/r.height*255,0,255)]; };
    cv.addEventListener('pointerdown',e=>{
      const p=pts(); if(!p) return; e.preventDefault(); this.begin();
      const [x,y]=pos(e); let i=p.findIndex(([px,py])=>Math.hypot(px-x,py-y)<12);
      if(i<0){ p.push([Math.round(x),Math.round(y)]); p.sort((a,b)=>a[0]-b[0]); i=p.findIndex(q=>q[0]===Math.round(x)); }
      const ends=i===0||i===p.length-1;
      const mv=ev=>{ const [nx,ny]=pos(ev); const lo=i>0?p[i-1][0]+1:0, hi=i<p.length-1?p[i+1][0]-1:255;
        p[i]=[ends?(i===0?0:255):Math.round(clamp(nx,lo,hi)),Math.round(ny)]; draw(); this.player.draw(); };
      const up=()=>{ removeEventListener('pointermove',mv); removeEventListener('pointerup',up); this.commit(false); };
      addEventListener('pointermove',mv); addEventListener('pointerup',up); draw(); this.player.draw();
    });
    cv.addEventListener('dblclick',e=>{ const p=pts(); if(!p) return; const [x,y]=pos(e); const i=p.findIndex(([px,py])=>Math.hypot(px-x,py-y)<12);
      if(i>0&&i<p.length-1){ this.change(()=>p.splice(i,1),false); draw(); } });
    draw();
  }
  pause(){ this.player?.pause(); }
  destroy(){ document.removeEventListener('keydown',this.keyHandler); this.player?.dispose(); }
}

function cropSides(cr){ return cr?{left:cr.x,top:cr.y,right:1-cr.x-cr.w,bottom:1-cr.y-cr.h}:{left:0,top:0,right:0,bottom:0}; }
function sidesToCrop(sd){ if(!sd.left&&!sd.right&&!sd.top&&!sd.bottom) return null; return {x:sd.left,y:sd.top,w:Math.max(.1,1-sd.left-sd.right),h:Math.max(.1,1-sd.top-sd.bottom)}; }
function slug(s){ return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').replace(/[^A-Za-z0-9 _-]+/g,'').trim().replace(/\s+/g,'-').slice(0,60)||'kim-flora-video'; }

async function probe(file,type){
  const url=URL.createObjectURL(file);
  try{
    if(type==='image'){ const b=await createImageBitmap(file); const meta={width:b.width,height:b.height,thumb:thumbOf(b,b.width,b.height)}; b.close(); return meta; }
    const el=document.createElement(type==='audio'?'audio':'video'); el.preload='auto'; el.muted=true; el.src=url;
    await new Promise((res,rej)=>{ el.onloadeddata=res; el.onerror=()=>rej(Error(type==='audio'?'trình duyệt không đọc được tệp âm thanh này.':'trình duyệt không giải mã được video này (codec có thể là HEVC/ProRes chưa hỗ trợ trên máy này).')); setTimeout(()=>rej(Error('quá thời gian đọc tệp.')),15000); });
    if(!isFinite(el.duration)||el.duration<=0) throw Error('không xác định được thời lượng.');
    if(type==='audio') return {duration:el.duration};
    if(!el.videoWidth) throw Error('tệp không có hình ảnh.');
    await new Promise(r=>{ el.onseeked=r; el.currentTime=Math.min(.5,el.duration/3); setTimeout(r,3000); });
    let fps=null;
    if('requestVideoFrameCallback' in el){ fps=await measureFps(el).catch(()=>null); }
    return {duration:el.duration,width:el.videoWidth,height:el.videoHeight,fps,thumb:thumbOf(el,el.videoWidth,el.videoHeight)};
  } finally { URL.revokeObjectURL(url); }
}
function thumbOf(src,w,h){ const k=160/Math.max(w,h), c=document.createElement('canvas'); c.width=Math.max(1,Math.round(w*k)); c.height=Math.max(1,Math.round(h*k)); c.getContext('2d').drawImage(src,0,0,c.width,c.height); return c.toDataURL('image/jpeg',.7); }
function measureFps(el){
  // Estimate from presented media times over a short muted playback.
  return new Promise((res,rej)=>{ const times=[]; let n=0; const t0=setTimeout(()=>{ el.pause(); rej(); },2500);
    const cb=(_,m)=>{ times.push(m.mediaTime); if(++n<12) el.requestVideoFrameCallback(cb); else { clearTimeout(t0); el.pause();
      const d=times.slice(1).map((t,i)=>t-times[i]).filter(x=>x>0).sort((a,b)=>a-b); const med=d[Math.floor(d.length/2)]; res(med?Math.round(1/med):null); } };
    el.requestVideoFrameCallback(cb); el.play().catch(rej); });
}
async function verifyPlayable(blob){
  const v=document.createElement('video'), url=URL.createObjectURL(blob); v.muted=true; v.src=url;
  try{ await new Promise((res,rej)=>{ v.onloadeddata=res; v.onerror=()=>rej(Error('Tệp vừa xuất không phát được trên trình duyệt này.')); setTimeout(()=>rej(Error('Không kiểm tra được tệp vừa xuất.')),10000); }); }
  finally{ v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

const TEMPLATE=`<div class="vs" data-mode="quick">
  <header class="vs-top">
    <div class="vs-title">
      <h2 class="font-editorial">Chỉnh sửa video</h2>
      <select id="vsProject" aria-label="Chọn dự án video"></select>
      <input id="vsName" aria-label="Tên dự án" maxlength="80">
      <button type="button" class="vs-btn sm" id="vsNew">+ Dự án mới</button>
      <details class="vs-more"><summary class="vs-btn sm">Khác</summary><div>
        <button type="button" class="vs-btn sm" id="vsDupProject">Nhân bản dự án</button>
        <button type="button" class="vs-btn sm danger" id="vsDelProject">Xóa dự án</button></div></details>
      <span id="vsSave" class="vs-save" role="status" aria-live="polite"></span>
      <div class="vs-hist" role="group" aria-label="Lịch sử chỉnh sửa"><button type="button" class="vs-btn sm" data-hist="-1" title="Hoàn tác (Ctrl+Z)">↶ Hoàn tác</button><button type="button" class="vs-btn sm" data-hist="1" title="Làm lại (Ctrl+Y)">↷ Làm lại</button></div>
    </div>
    <div class="vs-actions">
      <div class="vs-seg" role="group" aria-label="Chế độ"><button type="button" data-mode-btn="quick">Nhanh</button><button type="button" data-mode-btn="advanced">Nâng cao</button></div>
      <button type="button" class="vs-btn primary" data-act="openExport">⇪ Xuất video</button>
    </div>
  </header>
  <div id="vsSupport" class="vs-support" hidden></div>
  <div class="vs-main">
    <aside class="vs-left" aria-label="Thư viện">
      <nav class="vs-rail" role="tablist" aria-label="Thư viện">
        <button type="button" role="tab" data-lib="auto"><i>⚡</i>Tự dựng</button>
        <button type="button" role="tab" data-lib="media"><i>▤</i>Media</button>
        <button type="button" role="tab" data-lib="audio"><i>♪</i>Âm thanh</button>
        <button type="button" role="tab" data-lib="text"><i>T</i>Chữ</button>
        <button type="button" role="tab" data-lib="sticker"><i>☺</i>Sticker</button>
        <button type="button" role="tab" data-lib="trans"><i>⧓</i>Chuyển cảnh</button>
        <button type="button" role="tab" data-lib="filter"><i>◐</i>Bộ lọc</button>
        <button type="button" role="tab" data-lib="style"><i>✦</i>Mẫu</button>
      </nav>
      <div id="vsLib" class="vs-lib vs-panel" role="tabpanel"></div>
      <input type="file" id="vsFiles" multiple accept="video/*,image/*,audio/*,.mov,.m4a,.mp3,.wav" hidden>
    </aside>
    <section class="vs-stage" aria-label="Xem trước">
      <div class="vs-canvas-wrap"><canvas id="vsCanvas" width="270" height="480"></canvas></div>
      <div class="vs-transport">
        <span class="vs-clock"><span id="vsTime">00:00.00</span> / <span id="vsTotal">00:00.00</span></span>
        <div class="vs-transport-mid">
          <button type="button" class="vs-icon" id="vsStart" aria-label="Về đầu" title="Về đầu (Home)">⏮</button>
          <button type="button" class="vs-icon" id="vsBack" aria-label="Lùi 1 khung" title="Lùi 1 khung (←)">‹</button>
          <button type="button" class="vs-icon play" id="vsPlay" aria-label="Phát" title="Phát / dừng (Space)">▶</button>
          <button type="button" class="vs-icon" id="vsFwd" aria-label="Tiến 1 khung" title="Tiến 1 khung (→)">›</button>
        </div>
        <div class="vs-transport-right">
          <label class="vs-mini" title="Tỷ lệ khung">Tỷ lệ<select id="vsRatio"><option>9:16</option><option>4:5</option><option>1:1</option><option>16:9</option></select></label>
          <label class="vs-mini" title="Nền khi hình không lấp kín khung">Nền<select id="vsBg"><option value="black">Đen</option><option value="blur">Mờ từ video</option><option value="#ffffff">Trắng</option><option value="#f7f4ef">Kem</option></select></label>
          <button type="button" class="vs-icon" id="vsFull" aria-label="Toàn màn hình" title="Toàn màn hình">⛶</button>
        </div>
      </div>
    </section>
    <aside class="vs-inspector" aria-label="Thuộc tính">
      <div id="vsPanel" class="vs-panel"></div>
    </aside>
  </div>
  <section class="vs-timeline" aria-label="Timeline">
    <div class="vs-tl-resize" title="Kéo để đổi chiều cao timeline" aria-hidden="true"></div>
    <div class="vs-tl-bar" id="vsTlTools">
      <button type="button" class="vs-tool" data-hist="-1" title="Hoàn tác (Ctrl+Z)">↶<span>Hoàn tác</span></button>
      <button type="button" class="vs-tool" data-hist="1" title="Làm lại (Ctrl+Y)">↷<span>Làm lại</span></button>
      <span class="vs-sep"></span>
      <button type="button" class="vs-tool" id="vsSplitBtn" title="Tách tại playhead (S)">✂<span>Tách</span></button>
      <button type="button" class="vs-tool" id="vsTrimL" title="Cắt bỏ phần TRƯỚC đầu phát của clip/mục đang chọn (Q)">⇤<span>Cắt trái</span></button>
      <button type="button" class="vs-tool" id="vsTrimR" title="Cắt bỏ phần SAU đầu phát của clip/mục đang chọn (W)">⇥<span>Cắt phải</span></button>
      <button type="button" class="vs-tool" id="vsDeleteBtn" title="Xóa mục đang chọn (Del)">✕<span>Xóa</span></button>
      <button type="button" class="vs-tool" data-act="tlDup" title="Nhân bản mục đang chọn">⧉<span>Nhân bản</span></button>
      <button type="button" class="vs-tool" data-act="tlFreeze" title="Đóng băng khung tại playhead">❄<span>Đóng băng</span></button>
      <button type="button" class="vs-tool" data-act="cropTool" title="Cắt khung hình (crop) clip tại đầu phát">⛶<span>Cắt khung</span></button>
      <button type="button" class="vs-tool snap" id="vsSnapBtn" aria-pressed="true" title="Hút dính vào điểm nối và đầu phát">🧲<span>Hút dính</span></button>
      <label class="vs-mini" title="Ctrl + cuộn chuột để thu phóng">Thu phóng<input type="range" id="vsZoom" min="8" max="400" value="60"></label>
      <button type="button" class="vs-btn sm" id="vsFit">Vừa khung</button>
    </div>
    <div id="vsTip" class="vs-tl-tip" hidden></div>
    <div class="vs-tl-scroll">
      <div id="vsTlInner" class="vs-tl-inner">
        <div id="vsRuler" class="vs-ruler"></div>
        <div class="vs-track" data-label="Video"><div id="vsTrackV" class="vs-lane"></div></div>
        <div class="vs-track" data-label="Lớp"><div id="vsTrackO" class="vs-lane"></div></div>
        <div class="vs-track" data-label="Chữ"><div id="vsTrackT" class="vs-lane"></div></div>
        <div class="vs-track" data-label="Nhạc"><div id="vsTrackA" class="vs-lane"></div></div>
        <div id="vsDrop" class="vs-drop" hidden></div>
        <div id="vsSnap" class="vs-snap" hidden></div>
        <div id="vsPlayhead" class="vs-playhead" aria-hidden="true"></div>
      </div>
    </div>
  </section>
  <div id="vsExportModal" class="vs-modal" hidden role="dialog" aria-modal="true" aria-labelledby="vsExportTitle">
    <div class="vs-modal-box"><header><h3 id="vsExportTitle" class="vs-h">Xuất video</h3><button type="button" class="vs-icon" data-act="closeExport" aria-label="Đóng">✕</button></header>
      <div id="vsExportBody" class="vs-panel"></div></div>
  </div>
  <div class="vs-toasts" aria-live="polite"></div>
</div>`;
