import {effectControls,applyEffects} from './floral-effects.js';
import {projectPanel} from './floral-projects.js';
import {createSelection} from './floral-selection.js';
import {applyAdjustments,hasAdjustments,extraKeys,hslRanges,autoTone} from './floral-adjust.js';
import {analysisPanel} from './floral-analysis.js';
import {editorGuide} from './floral-guide.js';
import {drawOverlays,eraseBase,outlineOverlay,hitOverlay,newOverlay,fonts,overlayBlendModes,loadFonts} from './floral-overlays.js';

const icon=(name,fallback='')=>{
  try{const L=window.lucide;if(L?.icons?.[name]){const el=L.createElement(L.icons[name]);el.setAttribute('aria-hidden','true');return el;}}catch{}
  return document.createTextNode(fallback);
};
const tools=[
  ['hand','H','Hand','Di chuyển khung nhìn (H) · cuộn chuột để phóng to'],
  ['move','V','Move','Di chuyển lớp (V)'],
  ['quick','W','WandSparkles','Chọn nhanh bằng cọ (W)'],
  ['smart','A','Sparkles','AI khoanh đối tượng (A)'],
  ['lasso','L','Lasso','Khoanh vùng tự do (L)'],
  ['wand','M','Wand','Chọn vùng màu liền nhau (M)'],
  ['crop','C','Crop','Cắt ảnh (C)'],
  ['brush','B','Paintbrush','Cọ vẽ (B)'],
  ['erase','E','Eraser','Tẩy (E)'],
  ['text','T','Type','Chữ (T)'],
  ['eyedrop','I','Pipette','Hút màu (I)']
];
const selectionTools={move:'move',quick:'quick',smart:'smart',lasso:'lasso',wand:'wand'};
const fromSelection={move:'move',quick:'quick',smart:'smart',lasso:'lasso',wand:'wand',brush:'quick'};
const historyNames={light:'Sáng / tối',contrast:'Tương phản',temp:'Nhiệt độ màu',sat:'Độ bão hòa',highlights:'Vùng sáng',shadows:'Vùng tối',
  whites:'Điểm trắng',blacks:'Điểm đen',tint:'Sắc thái',vibrance:'Độ rực',clarity:'Độ trong',sharpen:'Làm nét',dehaze:'Khử mờ sương',
  hsl:'Màu theo dải',m:'Khung hình',w:'Khung hình',layers:'Lớp đối tượng',removed:'Xóa lớp',hideBase:'Ẩn / hiện nền',fx:'Hiệu ứng',
  overlays:'Sửa lớp chữ / vẽ / ảnh',erase:'Tẩy ảnh',bg:'Màu nền'};

export function mountEditor(host) {
  const root = document.createElement('section');
  root.className = 'flora-editor ps-editor';
  root.innerHTML = `<header class="ps-top"><div class="ps-title"><h2>Chỉnh sửa ảnh hoa</h2><span class="ps-doc"></span></div>
  <div class="ps-actions"><label class="pick open-image">Mở ảnh<input type="file" accept="image/*"></label><label class="pick ghost insert-image" title="Chèn ảnh thành lớp mới">Chèn ảnh<input type="file" accept="image/*"></label>
  <button data-act="undo" title="Hoàn tác (Ctrl+Z)">Hoàn tác</button><button data-act="redo" title="Làm lại (Ctrl+Shift+Z)">Làm lại</button><button data-act="quickExport" class="primary">Tải PNG</button></div></header>
  <div class="ps-options" role="toolbar" aria-label="Tùy chọn công cụ"></div>
  <div class="layout"><nav class="ps-tools" aria-label="Công cụ"></nav><div class="ps-center"><div class="stage"><canvas hidden></canvas><canvas class="selection-overlay" aria-hidden="true" hidden></canvas><span class="empty">Chọn hoặc kéo thả ảnh vào đây để bắt đầu</span><i hidden></i><output class="ps-readout" aria-live="off"></output></div>
  <nav aria-label="Vùng xem"><button data-act="minus" title="Thu nhỏ (Ctrl −)">−</button><output class="zoom">100%</output><button data-act="plus" title="Phóng to (Ctrl +)">+</button><button data-act="fit" title="Vừa khung (0)">Vừa khung</button><button data-act="before" aria-pressed="false" title="Giữ \\ để so sánh">Xem ảnh gốc</button><span class="ps-sep"></span><button data-act="crop">Chọn vùng cắt</button><button data-act="apply" hidden>Áp dụng cắt</button><button data-act="left">Xoay trái 90°</button><button data-act="right">Xoay phải 90°</button><button data-act="flipX">Lật ngang</button><button data-act="flipY">Lật dọc</button><span class="ps-size"></span></nav></div>
  <aside><div class="sliders"></div><nav><button data-act="export">Tải ảnh PNG</button></nav></aside></div><p role="status" aria-live="polite"></p>`;
  host.append(root);
  root.querySelector('.ps-top').after(editorGuide());
  const q = s => root.querySelector(s);
  const stage=q('.stage'), canvas=q('canvas'), overlay=q('.selection-overlay'), box=q('.stage i'), message=q('[role=status]');
  let fileSource, img, name, state, history=[], labels=[], cursor=0, before=false, crop=false, selection, drag, ticket=0, pending=0, pendingOverlay=0, previewTimer, detailTimer;
  let zoom=1, panX=0, panY=0, tool='hand', activeOverlay=null, fg='#1A2621';
  const brush={size:24,opacity:100}, eraser={size:40,opacity:100};
  const textDefaults={font:'Playfair Display',size:0,bold:false,italic:false};
  const assets=new Map();
  const pointers=new Map();let pinch=null;
  const layers=createSelection(q('aside'),()=>({img,s:state,before,schedule,scheduleOverlay,commit,paint,message,exitCrop:stopCrop}));
  const refreshEffects=effectControls(q('aside'),()=>({s:state,before,commit,paint,schedule}));
  const projects=projectPanel(root,()=>({file:fileSource,name,message,begin:()=>++ticket,
    snapshot:()=>({state:structuredClone(state),history:[...history],cursor,layers:layers.snapshot(),zoom,panX,panY,
      assets:[...assets].filter(([id])=>state.overlays?.some(o=>o.asset===id)||history.some(h=>h.includes(id))).map(([id,a])=>[id,a.blob])}),
    async restore(file,v,id){
      const url=URL.createObjectURL(file),next=new Image();next.src=url;
      try{await next.decode();if(id!==ticket)return false;
        const loaded=new Map();
        for(const [key,blob] of v.assets||[]){try{loaded.set(key,{blob,img:await decodeBlob(blob)});}catch{}}
        if(id!==ticket)return false;
        assets.clear();for(const [key,value] of loaded)assets.set(key,value);
        img=next;name=v.title;fileSource=file;state=v.state;history=v.history;labels=history.map(()=>'Phiên bản đã lưu');labels[0]='Mở ảnh';cursor=v.cursor;layers.restore(v.layers);
        before=false;stopCrop();activeOverlay=null;zoom=v.zoom;panX=v.panX;panY=v.panY;
        canvas.hidden=false;q('.empty').hidden=true;paint();return true;
      }finally{URL.revokeObjectURL(url);}
    }
  }));
  async function decodeBlob(blob){
    const url=URL.createObjectURL(blob),image=new Image();image.src=url;
    try{await image.decode();return image;}finally{URL.revokeObjectURL(url);}
  }

  // ---------- Export settings (unchanged behavior) ----------
  const exportBox=document.createElement('fieldset');exportBox.className='flower-output';
  exportBox.innerHTML=`<legend>Xuất ảnh</legend><label>Định dạng <select><option>PNG</option><option>JPG</option><option value="WEBP">WebP</option></select></label>
    <label>Kích thước <select class="dims"><option value="original">Theo ảnh đang chỉnh</option><option value="custom">Tùy chọn, giữ tỷ lệ</option></select></label>
    <label class="width" hidden>Chiều rộng (px) <input type="number" min="1" step="1"></label><output></output>
    <label class="quality" hidden>Chất lượng (%) <input type="number" min="1" max="100" value="92"></label>`;
  const download=q('[data-act=export]');download.after(exportBox);exportBox.append(download);
  const format=exportBox.querySelector('select'),dims=exportBox.querySelector('.dims'),width=exportBox.querySelector('.width input'),quality=exportBox.querySelector('.quality input');
  function exportOptions(){
    const custom=dims.value==='custom';exportBox.disabled=!state||before;
    width.parentElement.hidden=!custom;quality.parentElement.hidden=format.value==='PNG';
    if(!custom&&state)width.value=state.w;
    const w=custom?width.valueAsNumber:state?.w,h=Math.max(1,Math.round(w*(state?.h/state?.w)));
    exportBox.querySelector('output').value=w>0&&h>0?w+' × '+h+' px':'';
    download.textContent='Tải ảnh '+(format.value==='WEBP'?'WebP':format.value);return {w,h};
  }
  exportBox.oninput=exportOptions;

  // ---------- Adjustments panel ----------
  const sliders={};
  const adjust=q('.sliders');adjust.classList.add('ps-adjust');
  const autoRow=document.createElement('div');autoRow.className='ps-row';
  autoRow.innerHTML='<button type="button" data-act="auto" class="accent">✦ Tự động cân chỉnh</button><button type="button" data-act="resetAdjust">Đặt lại</button>';
  adjust.append(autoRow);
  function section(parent,title){const h=document.createElement('h4');h.textContent=title;parent.append(h);return parent;}
  function slider(parent,key,title,min=-100,max=100,gradient){
    const label=document.createElement('label');label.className='ps-slider';
    label.innerHTML=title+' <output>0</output><input type="range" min="'+min+'" max="'+max+'" value="0">';
    if(gradient)label.style.setProperty('--track',gradient);
    parent.append(label);
    const input=sliders[key]=label.querySelector('input');
    input.oninput=()=>{state[key]=Number(input.value);label.querySelector('output').value=input.value;schedule();};
    input.onchange=()=>commit();
    // Double-click resets a control, as in desktop editors.
    label.ondblclick=()=>{if(!state||input.disabled)return;state[key]=0;commit();paint();};
    return input;
  }
  section(adjust,'Ánh sáng');
  slider(adjust,'light','Sáng / tối');slider(adjust,'contrast','Tương phản');
  slider(adjust,'highlights','Vùng sáng');slider(adjust,'shadows','Vùng tối');
  slider(adjust,'whites','Điểm trắng');slider(adjust,'blacks','Điểm đen');
  section(adjust,'Màu sắc');
  slider(adjust,'temp','Nhiệt độ màu',-100,100,'linear-gradient(90deg,#3E7BD6,#E9E4DA,#E3A33B)');
  slider(adjust,'tint','Sắc thái',-100,100,'linear-gradient(90deg,#3FA34D,#E9E4DA,#C2459A)');
  slider(adjust,'vibrance','Độ rực');slider(adjust,'sat','Độ bão hòa');
  section(adjust,'Chi tiết');
  slider(adjust,'clarity','Độ trong');slider(adjust,'sharpen','Làm nét',0,100);slider(adjust,'dehaze','Khử mờ sương');
  section(adjust,'Màu theo dải (HSL)');
  const hslBox=document.createElement('div');hslBox.className='ps-hsl';adjust.append(hslBox);
  const chips=document.createElement('div');chips.className='ps-chips';hslBox.append(chips);
  let hslKey='red';const hslInputs={};
  for(const [key,title,,color] of hslRanges){
    const b=document.createElement('button');b.type='button';b.title=title;b.dataset.hsl=key;b.style.background=color;
    b.setAttribute('aria-label',title);b.onclick=()=>{hslKey=key;syncHsl();};chips.append(b);
  }
  const hslName=document.createElement('strong');hslBox.append(hslName);
  for(const [k,title,min,max] of [['h','Sắc độ',-100,100],['s','Bão hòa',-100,100],['l','Độ sáng',-100,100]]){
    const label=document.createElement('label');label.className='ps-slider';
    label.innerHTML=title+' <output>0</output><input type="range" min="'+min+'" max="'+max+'" value="0">';hslBox.append(label);
    const input=hslInputs[k]=label.querySelector('input');
    input.oninput=()=>{((state.hsl??={})[hslKey]??={})[k]=Number(input.value);label.querySelector('output').value=input.value;schedule();};
    input.onchange=()=>commit();
    label.ondblclick=()=>{if(!state?.hsl?.[hslKey]||input.disabled)return;state.hsl[hslKey][k]=0;commit();paint();};
  }
  function syncHsl(){
    for(const b of chips.children)b.setAttribute('aria-pressed',String(b.dataset.hsl===hslKey));
    hslName.textContent='Đang chỉnh: '+hslRanges.find(r=>r[0]===hslKey)[1];
    for(const [k,input] of Object.entries(hslInputs)){
      input.disabled=!img||before;
      if(document.activeElement!==input)input.value=state?.hsl?.[hslKey]?.[k]||0;
      input.previousElementSibling.value=input.value;
    }
  }

  // ---------- Layers panel (paint, text, images + extracted objects) ----------
  const layerPanel=document.createElement('section');layerPanel.className='ps-layers';
  layerPanel.innerHTML=`<div class="ps-row"><button type="button" data-new="paint">+ Lớp vẽ</button><button type="button" data-new="text">+ Chữ</button><button type="button" data-new="image">+ Ảnh</button></div>
  <ul class="ps-layer-list" role="listbox" aria-label="Các lớp"></ul>
  <fieldset class="ps-props" hidden><legend>Thuộc tính lớp</legend>
    <label>Tên lớp <input class="p-name" maxlength="100"></label>
    <label class="ps-slider">Độ mờ <output class="p-opacity-out">100%</output><input class="p-opacity" type="range" min="0" max="100"></label>
    <label>Chế độ hòa trộn <select class="p-blend"></select></label>
    <div class="p-text"><label>Nội dung <textarea class="p-content" rows="3"></textarea></label>
      <div class="ps-grid"><label>Phông chữ <select class="p-font"></select></label><label>Cỡ chữ (px) <input class="p-size" type="number" min="4" max="2000"></label>
      <label>Màu chữ <input class="p-color" type="color"></label><label>Căn lề <select class="p-align"><option value="left">Trái</option><option value="center">Giữa</option><option value="right">Phải</option></select></label>
      <label>Giãn chữ (px) <input class="p-spacing" type="number" min="-50" max="200" step="1"></label><label>Viền chữ <input class="p-outline-color" type="color" value="#ffffff"></label></div>
      <div class="ps-row"><label><input class="p-bold" type="checkbox"> Đậm</label><label><input class="p-italic" type="checkbox"> Nghiêng</label><label><input class="p-outline" type="checkbox"> Viền</label><label><input class="p-shadow" type="checkbox"> Bóng đổ</label></div></div>
    <div class="p-transform ps-grid"><label>Kích thước (%) <input class="p-scale" type="number" min="1" max="2000"></label><label>Góc xoay (°) <input class="p-angle" type="number" min="-360" max="360"></label></div>
    <div class="ps-row"><button type="button" data-o="up">Lên trên</button><button type="button" data-o="down">Xuống dưới</button><button type="button" data-o="dup">Nhân bản</button><button type="button" data-o="del" class="danger">Xóa lớp</button></div>
  </fieldset>
  <h4>Đối tượng tách từ ảnh</h4>`;
  const listEl=layerPanel.querySelector('.ps-layer-list'),props=layerPanel.querySelector('.ps-props');
  const P=s=>props.querySelector(s);
  for(const [value,label] of Object.entries(overlayBlendModes))P('.p-blend').add(new Option(label,value));
  for(const family of Object.keys(fonts))P('.p-font').add(new Option(family,family));
  layerPanel.append(layers.list);
  if(layers.objectBox)layerPanel.append(layers.objectBox);
  const current=()=>state?.overlays?.find(o=>o.id===activeOverlay)||null;
  function mutateOverlay(fn,live){const o=current();if(!o||o.locked)return;fn(o);if(live){schedule();scheduleOverlay();}else{commit();paint();}}
  const bindings=[
    ['.p-name','change',(o,el)=>{o.name=el.value.trim()||o.name;}],
    ['.p-opacity','input',(o,el)=>{o.opacity=Number(el.value);P('.p-opacity-out').value=el.value+'%';},true],
    ['.p-opacity','change',()=>{}],
    ['.p-blend','change',(o,el)=>{o.blend=el.value;}],
    ['.p-content','input',(o,el)=>{o.text=el.value;},true],
    ['.p-content','change',()=>{}],
    ['.p-font','change',(o,el)=>{o.font=el.value;loadFonts(o,()=>paint());}],
    ['.p-size','change',(o,el)=>{if(el.validity.valid&&el.value)o.size=Number(el.value);}],
    ['.p-color','input',(o,el)=>{o.color=el.value;},true],
    ['.p-color','change',()=>{}],
    ['.p-align','change',(o,el)=>{o.align=el.value;}],
    ['.p-spacing','change',(o,el)=>{o.spacing=Number(el.value)||0;}],
    ['.p-outline-color','change',(o,el)=>{o.outlineColor=el.value;}],
    ['.p-bold','change',(o,el)=>{o.bold=el.checked;loadFonts(o,()=>paint());}],
    ['.p-italic','change',(o,el)=>{o.italic=el.checked;loadFonts(o,()=>paint());}],
    ['.p-outline','change',(o,el)=>{o.outline=el.checked;}],
    ['.p-shadow','change',(o,el)=>{o.shadow=el.checked;}],
    ['.p-scale','change',(o,el)=>{if(el.validity.valid&&el.value)o.scale=Number(el.value)/100;}],
    ['.p-angle','change',(o,el)=>{if(el.validity.valid&&el.value!=='')o.angle=Number(el.value);}]
  ];
  for(const [sel,type,fn,live] of bindings)P(sel).addEventListener(type,e=>mutateOverlay(o=>fn(o,e.target),live));
  props.onclick=e=>{
    const a=e.target.closest('[data-o]')?.dataset.o;if(!a)return;
    const list=state.overlays,o=current();if(!o)return;const i=list.indexOf(o);
    if(a==='up'&&i<list.length-1)[list[i],list[i+1]]=[list[i+1],list[i]];
    if(a==='down'&&i>0)[list[i],list[i-1]]=[list[i-1],list[i]];
    if(a==='dup'){const copy=structuredClone(o);copy.id=crypto.randomUUID().slice(0,12);copy.name+=' (bản sao)';
      if(copy.kind==='paint'){copy.dx=(copy.dx||0)+12;copy.dy=(copy.dy||0)+12;}else{copy.x=(copy.x||0)+12;copy.y=(copy.y||0)+12;}
      list.splice(i+1,0,copy);activeOverlay=copy.id;}
    if(a==='del'){list.splice(i,1);activeOverlay=null;}
    commit();paint();
  };
  layerPanel.querySelector('.ps-row').onclick=e=>{
    const kind=e.target.closest('[data-new]')?.dataset.new;if(!kind||!img||before)return;
    if(kind==='image'){q('.insert-image input').click();return;}
    if(kind==='paint'){const o=newOverlay('paint',state,{strokes:[]});activeOverlay=o.id;setTool('brush');commit('Thêm lớp vẽ');paint();return;}
    const c=viewCenter();addText(c);
  };
  let listSig='';
  function refreshLayers(){
    const list=state?.overlays||[];
    if(activeOverlay&&!list.some(o=>o.id===activeOverlay))activeOverlay=null;
    const sig=JSON.stringify([activeOverlay,!!state?.hideBase,list.map(o=>[o.id,o.name,o.kind,o.visible,o.locked])]);
    if(sig!==listSig){
      listSig=sig;listEl.replaceChildren();
      for(const o of [...list].reverse()){
        const li=document.createElement('li');li.className='ps-layer'+(o.id===activeOverlay?' active':'');li.setAttribute('role','option');li.setAttribute('aria-selected',String(o.id===activeOverlay));
        const eye=document.createElement('button');eye.type='button';eye.className='eye';eye.title=o.visible?'Ẩn lớp':'Hiện lớp';eye.append(icon(o.visible?'Eye':'EyeOff',o.visible?'●':'○'));
        eye.onclick=ev=>{ev.stopPropagation();o.visible=!o.visible;commit();paint();};
        const kind=document.createElement('span');kind.className='kind';kind.append(icon(o.kind==='text'?'Type':o.kind==='image'?'ImagePlus':'Paintbrush',o.kind[0].toUpperCase()));
        const title=document.createElement('span');title.className='title';title.textContent=o.name;
        const lock=document.createElement('button');lock.type='button';lock.className='lock';lock.textContent=o.locked?'Đã khóa':'Khóa';
        lock.onclick=ev=>{ev.stopPropagation();o.locked=!o.locked;commit();paint();};
        li.append(eye,kind,title,lock);li.onclick=()=>{activeOverlay=o.id;if(o.kind==='paint'&&!['brush','erase'].includes(tool))setTool('brush');paint();};
        listEl.append(li);
      }
      const base=document.createElement('li');base.className='ps-layer base';
      const thumb=document.createElement('span');thumb.className='kind';thumb.append(icon('Image','▣'));
      const t=document.createElement('span');t.className='title';t.textContent=state?.hideBase?'Ảnh nền (đang ẩn)':'Ảnh nền';
      base.append(thumb,t);base.onclick=()=>{activeOverlay=null;paint();};listEl.append(base);
    }
    const o=current();props.hidden=!o;if(!o)return;props.disabled=!!o.locked||before;
    const set=(sel,v,prop='value')=>{const el=P(sel);if(document.activeElement!==el)el[prop]=v;};
    set('.p-name',o.name);set('.p-opacity',o.opacity??100);P('.p-opacity-out').value=(o.opacity??100)+'%';
    set('.p-blend',Object.hasOwn(overlayBlendModes,o.blend)?o.blend:'source-over');
    P('.p-text').hidden=o.kind!=='text';P('.p-transform').hidden=o.kind==='paint';
    if(o.kind==='text'){set('.p-content',o.text??'');set('.p-font',o.font||'Playfair Display');set('.p-size',o.size||48);set('.p-color',o.color||'#1A2621');
      set('.p-align',o.align||'left');set('.p-spacing',o.spacing||0);set('.p-outline-color',o.outlineColor||'#ffffff');
      set('.p-bold',!!o.bold,'checked');set('.p-italic',!!o.italic,'checked');set('.p-outline',!!o.outline,'checked');set('.p-shadow',!!o.shadow,'checked');}
    if(o.kind!=='paint'){set('.p-scale',Math.round((o.scale||1)*100));set('.p-angle',Math.round(o.angle||0));}
  }

  // ---------- AI / selection panel ----------
  const aiBox=document.createElement('fieldset');aiBox.className='ps-ai';
  aiBox.innerHTML=`<legend>AI · Chủ thể và nền</legend><p class="hint">Chạy ngay trên thiết bị, không gửi ảnh đi.</p>
    <div class="ps-row"><button type="button" data-act="removeBg" class="accent">✦ Xóa nền</button><button type="button" data-act="selectSubject">Chọn chủ thể</button><button type="button" data-act="restoreBg">Hiện lại nền</button></div>
    <label class="ps-inline"><input type="checkbox" class="bg-on"> Thay nền bằng màu</label><label class="ps-inline">Màu nền <input type="color" class="bg-color" value="#F7F4EF"></label>
    <small class="ai-status" role="status"></small>`;
  const selectionPanel=document.createElement('section');selectionPanel.className='ps-select';
  const selectionTools_=q('aside section');selectionPanel.append(aiBox);selectionTools_.before(selectionPanel);selectionPanel.append(selectionTools_);
  const aiStatus=aiBox.querySelector('.ai-status');
  aiBox.querySelector('.bg-on').onchange=e=>{state.bg={on:e.target.checked,color:aiBox.querySelector('.bg-color').value};commit();paint();};
  aiBox.querySelector('.bg-color').oninput=e=>{if(!state)return;state.bg={on:true,color:e.target.value};aiBox.querySelector('.bg-on').checked=true;schedule();};
  aiBox.querySelector('.bg-color').onchange=()=>commit();
  async function subject(separate){
    const id=++ticket,source=img;aiBusy=true;update();
    aiStatus.textContent='Đang phân tích ảnh…';
    try{
      const {detectSubject}=await import('./floral-subject.js');
      const {mask,method}=await detectSubject(source,()=>id===ticket&&img===source,text=>{if(id===ticket)aiStatus.textContent=text;});
      if(id!==ticket||img!==source)return;
      if(separate){
        const count=state.layers?.length||0,hidden=state.hideBase;
        state.hideBase=true;nextLabel='Xóa nền bằng AI';
        layers.useMask(mask,'Chủ thể (AI)',true);
        if((state.layers?.length||0)===count){state.hideBase=hidden;nextLabel='';aiStatus.textContent='Chưa tách được chủ thể. Hãy thử Chọn chủ thể rồi chỉnh tay.';return;}
        aiStatus.textContent=(method==='ai'?'AI đã tách chủ thể.':'Đã tách chủ thể khỏi phông nền.')+' Dùng Tẩy (E) hoặc Chọn nhanh để chỉnh thêm.';
      }else{
        layers.useMask(mask,'Chủ thể',false);showPanel('select');
        aiStatus.textContent='Đã chọn chủ thể. Chỉnh vùng chọn rồi bấm Tách thành lớp.';
      }
    }catch(error){
      if(id===ticket&&error?.name!=='AbortError'){aiStatus.textContent=/^Chưa /.test(error?.message||'')?error.message:'Chưa nhận diện được chủ thể. Hãy thử lại hoặc dùng AI khoanh.';console.error('Subject detection',error);}
    }finally{if(id===ticket){aiBusy=false;update();}}
  }
  let aiBusy=false,nextLabel='';

  // ---------- History panel ----------
  const historyPanel=document.createElement('section');historyPanel.className='ps-history';
  const historyList=document.createElement('ol');historyPanel.append(historyList);
  let historySig='';
  function refreshHistory(){
    const sig=history.length+':'+cursor+':'+labels.join('|');if(sig===historySig)return;historySig=sig;
    historyList.replaceChildren();
    history.forEach((_,i)=>{
      const li=document.createElement('li'),b=document.createElement('button');b.type='button';
      b.textContent=labels[i]||'Chỉnh sửa';if(i===cursor)b.setAttribute('aria-current','step');if(i>cursor)b.classList.add('future');
      b.onclick=()=>{if(!img||before||i===cursor)return;cursor=i;state=JSON.parse(history[cursor]);layers.cancel();stopCrop();paint();};
      li.append(b);historyList.append(li);
    });
    if(activePanel==='history')controls.scrollTop=controls.scrollHeight;
  }

  // ---------- Right panel tabs ----------
  const side=q('aside'), quick=q('nav[aria-label="Vùng xem"]');
  quick.classList.add('editor-quick');
  const panels=[
    ['adjust','Chỉnh','SlidersHorizontal',adjust],
    ['layers','Lớp','Layers',layerPanel],
    ['select','Chọn','Sparkles',selectionPanel],
    ['fx','Hiệu ứng','Wand2',q('.flower-fx')],
    ['history','Lịch sử','History',historyPanel],
    ['save','Xuất','Download',null]
  ];
  const analysis=analysisPanel({
    render(){
      if(!img||!canvas.width)return null;
      const scale=Math.min(1,1024/Math.max(canvas.width,canvas.height)),c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(canvas.width*scale));c.height=Math.max(1,Math.round(canvas.height*scale));
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingQuality='high';ctx.drawImage(canvas,0,0,c.width,c.height);return c;
    },
    size:()=>before?initial(img):state,
    onAuto:()=>root.querySelector('[data-act=auto]')?.click()
  });
  panels.splice(1,0,['analyze','Phân tích','ChartColumn',analysis.element]);
  const saveBox=document.createElement('section');saveBox.className='ps-save';saveBox.append(q('.flower-projects'),exportBox);
  panels[6][3]=saveBox;
  const tabs=document.createElement('div');tabs.className='ps-tabs';tabs.setAttribute('role','tablist');
  const controls=document.createElement('div');controls.className='editor-controls';
  for(const [key,title,iconName,panel] of panels){
    const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.dataset.panel=key;b.title=title;
    b.append(icon(iconName),Object.assign(document.createElement('span'),{textContent:title}));tabs.append(b);
    panel.dataset.panel=key;controls.append(panel);
  }
  side.replaceChildren(tabs,controls);
  let activePanel='adjust';
  function showPanel(key){
    activePanel=key;
    for(const b of tabs.children)b.setAttribute('aria-selected',String(b.dataset.panel===key));
    for(const panel of controls.children)panel.hidden=panel.dataset.panel!==key;
    analysis.show(key==='analyze');
    controls.scrollTop=0;
    if(key==='select'&&!layers.active()&&img)setTool('quick');
  }
  tabs.onclick=e=>{const k=e.target.closest('[data-panel]')?.dataset.panel;if(k)showPanel(k);};

  // ---------- Toolbar and options bar ----------
  const toolbar=q('.ps-tools'),options=q('.ps-options');
  for(const [key,short,iconName,title] of tools){
    const b=document.createElement('button');b.type='button';b.dataset.tool=key;b.title=title;b.setAttribute('aria-label',title);
    b.append(icon(iconName,short));toolbar.append(b);
  }
  const swatch=document.createElement('label');swatch.className='ps-swatch';swatch.title='Màu vẽ và màu chữ';
  const swatchInput=document.createElement('input');swatchInput.type='color';swatchInput.value=fg;swatch.append(swatchInput);toolbar.append(swatch);
  swatchInput.oninput=()=>{fg=swatchInput.value;renderOptions();};
  toolbar.onclick=e=>{const t=e.target.closest('[data-tool]')?.dataset.tool;if(t)setTool(t);};
  function setTool(t){
    if(!img&&t!=='hand')return;
    if(t==='crop'){if(!crop){layers.pan();crop=true;message.textContent='Kéo trên ảnh để chọn vùng cần giữ. Nhấn Enter để áp dụng.';}tool='crop';update();renderOptions();return;}
    if(crop){stopCrop();message.textContent='';}
    tool=t;
    if(selectionTools[t]){if(t==='move')layers.move();else layers.setTool(selectionTools[t]);}
    else layers.pan();
    if(['quick','smart','lasso','wand'].includes(t)&&activePanel!=='select')showPanel('select');
    paint();renderOptions();
  }
  let optionsSig='';
  function renderOptions(){
    const o=current();
    const sig=[tool,crop,!!selection,fg,brush.size,brush.opacity,eraser.size,eraser.opacity,o?.kind,textDefaults.font,textDefaults.bold,textDefaults.italic].join('|');
    if(sig===optionsSig)return;optionsSig=sig;
    options.replaceChildren();
    const label=document.createElement('strong');label.textContent=tools.find(x=>x[0]===tool)?.[3].replace(/ \(.+$/,'')||'';options.append(label);
    const add=html=>{const span=document.createElement('span');span.className='ps-opt';span.innerHTML=html;options.append(span);return span;};
    if(tool==='brush'||tool==='erase'){
      const cfg=tool==='brush'?brush:eraser;
      const sizeEl=add('<label>Cỡ <input type="range" min="1" max="500" value="'+cfg.size+'"><input type="number" min="1" max="500" value="'+cfg.size+'"> px</label>');
      const [range,num]=sizeEl.querySelectorAll('input');
      range.oninput=()=>{cfg.size=+range.value;num.value=range.value;};num.onchange=()=>{if(num.validity.valid&&num.value){cfg.size=+num.value;range.value=num.value;}};
      const op=add('<label>Độ đậm <input type="range" min="5" max="100" value="'+cfg.opacity+'"><output>'+cfg.opacity+'%</output></label>');
      const opr=op.querySelector('input');opr.oninput=()=>{cfg.opacity=+opr.value;op.querySelector('output').value=opr.value+'%';};
      if(tool==='brush'){const c=add('<label>Màu <input type="color" value="'+fg+'"></label>');c.querySelector('input').oninput=e=>{fg=e.target.value;swatchInput.value=fg;};}
      add('<small>'+(tool==='erase'?(o?.kind==='paint'?'Đang tẩy trên lớp vẽ đã chọn.':'Đang tẩy trực tiếp trên ảnh (để lộ nền trong suốt).'):(o?.kind==='paint'?'Đang vẽ trên lớp đã chọn.':'Nét vẽ sẽ tạo lớp vẽ mới.'))+' Phím [ ] đổi cỡ.</small>');
    }else if(tool==='text'){
      const f=add('<label>Phông <select></select></label>'),sel=f.querySelector('select');
      for(const family of Object.keys(fonts))sel.add(new Option(family,family));sel.value=textDefaults.font;sel.onchange=()=>{textDefaults.font=sel.value;};
      const c=add('<label>Màu <input type="color" value="'+fg+'"></label>');c.querySelector('input').oninput=e=>{fg=e.target.value;swatchInput.value=fg;};
      const st=add('<label><input type="checkbox"'+(textDefaults.bold?' checked':'')+'> Đậm</label><label><input type="checkbox"'+(textDefaults.italic?' checked':'')+'> Nghiêng</label>');
      const [bold,italic]=st.querySelectorAll('input');bold.onchange=()=>{textDefaults.bold=bold.checked;};italic.onchange=()=>{textDefaults.italic=italic.checked;};
    }else if(tool==='crop'){
      const c=add('<button type="button" data-act="cropApply">Áp dụng cắt</button><button type="button" data-act="cropCancel">Hủy</button>');
      c.querySelector('[data-act=cropApply]').disabled=!selection;
    }else if(tool==='eyedrop'){
      add('<span class="ps-chip" style="background:'+fg+'"></span><small>'+fg.toUpperCase()+'</small>');
    }
  }

  // ---------- Keyboard shortcuts ----------
  let spacePan=false,peek=false;
  document.addEventListener('keydown',e=>{
    if(!root.isConnected||!root.getClientRects().length||!img||
       document.querySelector('dialog[open],#authGateOverlay:not(.hidden),#modalOverlay:not(.hidden)')||
       e.target.closest?.('input,select,textarea,[contenteditable]'))return;
    const key=e.key.toLowerCase();
    const command=e.ctrlKey||e.metaKey;
    if(command&&!e.altKey&&(key==='z'||key==='y')){
      const commandButton=q('[data-act='+(key==='y'||e.shiftKey?'redo':'undo')+']');
      if(!commandButton.disabled){e.preventDefault();commandButton.click();}
      return;
    }
    if(command&&(key==='='||key==='+'||key==='-')){e.preventDefault();zoomAt(key==='-'?.8:1.25);return;}
    if(command&&key==='0'){e.preventDefault();resetView();return;}
    if(command||e.altKey)return;
    if(e.code==='Space'&&!e.target.closest?.('button,a')){
      e.preventDefault();spacePan=true;stage.style.cursor='grab';return;
    }
    if(key==='0'){e.preventDefault();resetView();return;}
    if(key==='\\'){e.preventDefault();if(!peek&&!e.repeat){peek=true;before=true;stopCrop();paint();}return;}
    if(before)return;
    if(key==='enter'&&crop&&selection){e.preventDefault();q('[data-act=apply]').click();return;}
    if(key==='escape'){if(crop){stopCrop();tool='hand';paint();renderOptions();}else if(activeOverlay){activeOverlay=null;paint();}return;}
    if((key==='delete'||key==='backspace')&&current()&&!current().locked){e.preventDefault();props.querySelector('[data-o=del]').click();return;}
    if(key.startsWith('arrow')&&tool==='move'&&current()&&!current().locked){
      e.preventDefault();const step=e.shiftKey?10:1,o=current();
      const [dx,dy]=key==='arrowleft'?[-step,0]:key==='arrowright'?[step,0]:key==='arrowup'?[0,-step]:[0,step];
      const inv=new DOMMatrix(state.m).inverse(),vx=inv.a*dx+inv.c*dy,vy=inv.b*dx+inv.d*dy;
      if(o.kind==='paint'){o.dx=(o.dx||0)+vx;o.dy=(o.dy||0)+vy;}else{o.x=(o.x||0)+vx;o.y=(o.y||0)+vy;}
      clearTimeout(nudgeTimer);nudgeTimer=setTimeout(()=>commit('Di chuyển lớp'),400);schedule();return;
    }
    if(key==='['||key===']'){
      const cfg=tool==='erase'?eraser:brush;cfg.size=Math.max(1,Math.min(500,Math.round(cfg.size*(key===']'?1.2:1/1.2))+(key===']'?1:0)));
      optionsSig='';renderOptions();return;
    }
    const match=tools.find(t=>t[1].toLowerCase()===key);
    if(match){e.preventDefault();setTool(match[0]);}
  });
  let nudgeTimer;
  function endSpacePan(){if(spacePan){spacePan=false;update();}}
  document.addEventListener('keyup',e=>{
    if(e.code==='Space')endSpacePan();
    if(e.key==='\\'&&peek){peek=false;before=false;paint();}
  });
  window.addEventListener('blur',()=>{endSpacePan();if(peek){peek=false;before=false;paint();}});

  const initial=image=>({w:image.naturalWidth,h:image.naturalHeight,m:[1,0,0,1,0,0],light:0,contrast:0,temp:0,sat:0});
  function describe(prev,next){
    try{
      const a=JSON.parse(prev);
      for(const k of new Set([...Object.keys(a),...Object.keys(next)]))
        if(JSON.stringify(a[k])!==JSON.stringify(next[k]))return historyNames[k]||'Chỉnh sửa';
    }catch{}
    return 'Chỉnh sửa';
  }
  function commit(label){
    const snapshot=JSON.stringify(state);
    if(snapshot!==history[cursor]){
      const text=typeof label==='string'&&label?label:nextLabel||describe(history[cursor],state);nextLabel='';
      history.splice(++cursor);labels.splice(cursor);history.push(snapshot);labels.push(text);
    }
    update();
  }
  function update(){
    // Keep the toolbar in sync when selection tools are changed from their own panel.
    const sv=layers.toolValue();
    if(sv&&fromSelection[sv]&&!crop&&tool!==fromSelection[sv])tool=fromSelection[sv];
    if(!sv&&selectionTools[tool]&&!crop)tool='hand';
    for(const [key,input] of Object.entries(sliders)){
      input.disabled=!img||before;
      if(document.activeElement!==input)input.value=state?.[key]||0;input.previousElementSibling.value=input.value;
    }
    syncHsl();
    for(const btn of root.querySelectorAll('[data-act]')){
      const a=btn.dataset.act;
      btn.disabled=!img||(before&&!['before','fit','plus','minus'].includes(a))||(a==='undo'&&!cursor)||(a==='redo'&&cursor===history.length-1)||((a==='apply'||a==='cropApply')&&!selection)
        ||(aiBusy&&['removeBg','selectSubject'].includes(a))||(a==='restoreBg'&&!state?.hideBase);
    }
    for(const b of toolbar.querySelectorAll('[data-tool]')){b.disabled=!img||before;b.setAttribute('aria-pressed',String(b.dataset.tool===(crop?'crop':tool)));}
    q('[data-act=before]').setAttribute('aria-pressed',String(before));
    q('[data-act=before]').textContent=before?'Trở về ảnh đang chỉnh':'Xem ảnh gốc';
    q('[data-act=crop]').textContent=crop?'Hủy chọn vùng':'Chọn vùng cắt';
    q('[data-act=apply]').hidden=!crop;
    const bgOn=aiBox.querySelector('.bg-on'),bgColor=aiBox.querySelector('.bg-color');bgOn.checked=!!state?.bg?.on;if(document.activeElement!==bgColor)bgColor.value=state?.bg?.color||'#F7F4EF';
    aiBox.disabled=!img||before;
    q('.ps-doc').textContent=img?(name||'Ảnh')+' · '+state.w+' × '+state.h+' px':'';
    q('.ps-size').textContent=img?state.w+' × '+state.h+' px':'';
    projects.update();refreshEffects();exportOptions();layers.update();refreshLayers();refreshHistory();renderOptions();
    stage.dataset.tool=spacePan?'pan':crop?'crop':tool;
    stage.style.cursor=spacePan?'grab':(crop||layers.active()||['brush','erase','text','eyedrop'].includes(tool))?(tool==='text'?'text':'crosshair'):'grab';
  }
  function displayMatrix(target,s){return new DOMMatrix().scale(target.width/s.w,target.height/s.h).multiply(new DOMMatrix(s.m));}
  function raster(target,s,limit,output){
    const scale=Math.min(1,limit/Math.max(s.w,s.h));
    target.width=output?.w??Math.max(1,Math.round(s.w*scale));target.height=output?.h??Math.max(1,Math.round(s.h*scale));
    const ctx=target.getContext('2d',{willReadFrequently:true});
    ctx.scale(target.width/s.w,target.height/s.h);ctx.transform(...s.m);ctx.drawImage(layers.source(img,s),0,0);
    const matrix=ctx.getTransform();
    if(s.erase?.length)eraseBase(target,matrix,s.erase);
    ctx.resetTransform();
    if(hasAdjustments(s))applyAdjustments(ctx,target.width,target.height,s);
    applyEffects(target,s,layers.parts);
    if(s.bg?.on){ctx.save();ctx.globalCompositeOperation='destination-over';ctx.fillStyle=s.bg.color||'#ffffff';ctx.fillRect(0,0,target.width,target.height);ctx.restore();}
    if(s.overlays?.length)drawOverlays(target,matrix,s,assets);
  }
  function fitScale(s){return Math.min(stage.clientWidth/s.w,stage.clientHeight/s.h);}
  function detail(){
    if(!state)return 1800;
    const display=Math.max(state.w,state.h)*fitScale(state)*zoom*(window.devicePixelRatio||1);
    // Render as many pixels as the screen shows, up to the image's own resolution (memory-capped),
    // so zooming never upsamples a reduced preview.
    const cap=Math.min(8192,Math.sqrt(24e6*Math.max(state.w,state.h)/Math.min(state.w,state.h)));
    return Math.min(cap,Math.max(1800,Math.ceil(display)));
  }
  function view(){
    if(!img)return;
    const s=before?initial(img):state;
    const fit=fitScale(s);
    canvas.style.width=s.w*fit*zoom+'px';canvas.style.height=s.h*fit*zoom+'px';
    canvas.style.transform='translate(calc(-50% + '+panX+'px),calc(-50% + '+panY+'px))';
    overlay.style.width=canvas.style.width;
    overlay.style.height=canvas.style.height;
    overlay.style.transform=canvas.style.transform;
    // Beyond one canvas pixel per device pixel, show square pixels instead of a blurred upscale.
    const density=s.w*fit*zoom*(window.devicePixelRatio||1)/Math.max(1,canvas.width);
    canvas.style.imageRendering=overlay.style.imageRendering=density>1.05?'pixelated':'auto';
    q('.zoom').value=Math.round(zoom*100)+'%';mark();
    // Re-render sharper once zooming settles.
    clearTimeout(detailTimer);
    detailTimer=setTimeout(()=>{if(img&&!drag&&!pinch&&Math.max(canvas.width,canvas.height)<Math.min(detail(),Math.max(s.w,s.h))*.95)paint();},180);
  }
  function paintOverlay(){
    pendingOverlay=0;
    if(!img)return;
    overlay.hidden=before;
    if(before)return;
    if(overlay.width!==canvas.width)overlay.width=canvas.width;
    if(overlay.height!==canvas.height)overlay.height=canvas.height;
    const c=overlay.getContext('2d');c.resetTransform();c.clearRect(0,0,overlay.width,overlay.height);
    layers.overlay(overlay,state);
    const matrix=displayMatrix(overlay,state);
    const o=current();if(o&&o.visible&&o.kind!=='paint')outlineOverlay(c,matrix,o,assets);
    if(drag?.stroke){
      const st=drag.stroke,pts=st.pts;c.save();c.setTransform(matrix);
      if(drag.offset)c.translate(drag.offset[0],drag.offset[1]);
      c.lineCap=c.lineJoin='round';c.lineWidth=st.size;
      c.strokeStyle=c.fillStyle=st.mode==='erase'?'rgba(255,255,255,.55)':st.color;c.globalAlpha=st.mode==='erase'?1:st.opacity;
      c.beginPath();c.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
      if(pts.length===2){c.arc(pts[0],pts[1],st.size/2,0,2*Math.PI);c.fill();}else c.stroke();
      c.restore();
    }
  }
  function scheduleOverlay(){
    if(!pendingOverlay)pendingOverlay=requestAnimationFrame(paintOverlay);
  }
  function paint(limit=detail()){
    clearTimeout(previewTimer);
    cancelAnimationFrame(pending);
    cancelAnimationFrame(pendingOverlay);
    if(img){
      raster(canvas,before?initial(img):state,limit);
      paintOverlay();
      view();
      analysis.refresh();
    }
    update();
  }
  function schedule(){
    cancelAnimationFrame(pending);
    pending=requestAnimationFrame(()=>{
      paint(900);
      previewTimer=setTimeout(()=>paint(),140);
    });
  }
  function resetView(){zoom=1;panX=panY=0;view();}
  function zoomAt(factor,clientX,clientY){
    if(!img)return;
    const rect=stage.getBoundingClientRect(),oldZoom=zoom;
    zoom=Math.min(64,Math.max(.05,zoom*factor));
    const x=(clientX??rect.left+rect.width/2)-rect.left-rect.width/2,y=(clientY??rect.top+rect.height/2)-rect.top-rect.height/2;
    panX=x-(x-panX)*zoom/oldZoom;panY=y-(y-panY)*zoom/oldZoom;view();
  }
  function stopCrop(){crop=false;selection=null;box.hidden=true;if(drag&&!drag.pan&&!drag.select&&!drag.stroke&&!drag.overlay)drag=null;if(tool==='crop')tool='hand';}
  function mark(){
    box.hidden=!selection;if(!selection)return;
    const rect=canvas.getBoundingClientRect(),area=stage.getBoundingClientRect(),[x,y,w,h]=selection;
    Object.assign(box.style,{left:rect.left-area.left+x*rect.width+'px',top:rect.top-area.top+y*rect.height+'px',width:w*rect.width+'px',height:h*rect.height+'px'});
  }
  new ResizeObserver(()=>view()).observe(stage);

  // ---------- Opening and inserting images ----------
  async function openFile(file){
    if(!file||!/^image\//.test(file.type))return;
    const id=++ticket,url=URL.createObjectURL(file),next=new Image();next.src=url;
    try{await next.decode();if(id!==ticket)return;
      layers.reset();assets.clear();img=next;name=file.name.replace(/\.[^.]+$/,'');fileSource=file;projects.newImage(name);state=initial(img);history=[JSON.stringify(state)];labels=['Mở ảnh'];cursor=0;
      before=false;stopCrop();activeOverlay=null;tool='hand';canvas.hidden=false;q('.empty').hidden=true;message.textContent='';aiStatus.textContent='';resetView();paint();
    }catch{if(id===ticket)message.textContent='Không đọc được ảnh. Hãy chọn ảnh khác.';}finally{URL.revokeObjectURL(url);}
  }
  async function insertFile(file){
    if(!file||!/^image\//.test(file.type))return;
    if(!img){openFile(file);return;}
    try{
      const image=await decodeBlob(file),id=crypto.randomUUID().slice(0,12);
      assets.set(id,{blob:file,img:image});
      const c=viewCenter(),fit=Math.min(1,.5*Math.min(state.w,state.h)/Math.max(image.naturalWidth,image.naturalHeight));
      const o=newOverlay('image',state,{asset:id,x:c.x,y:c.y,scale:Math.round(fit*1000)/1000,name:file.name.replace(/\.[^.]+$/,'').slice(0,60)||'Ảnh chèn'});
      activeOverlay=o.id;commit('Chèn ảnh');setTool('move');showPanel('layers');
      message.textContent='Đã chèn ảnh thành lớp mới. Kéo để đặt vị trí, chỉnh kích thước ở bảng Lớp.';
    }catch{message.textContent='Không đọc được ảnh chèn.';}
  }
  q('.open-image input').onchange=e=>{const f=e.target.files[0];e.target.value='';openFile(f);};
  q('.insert-image input').onchange=e=>{const f=e.target.files[0];e.target.value='';insertFile(f);};
  stage.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();stage.classList.add('dropping');}});
  stage.addEventListener('dragleave',()=>stage.classList.remove('dropping'));
  stage.addEventListener('drop',e=>{e.preventDefault();stage.classList.remove('dropping');const f=e.dataTransfer.files[0];if(img&&!before)insertFile(f);else if(!img)openFile(f);});

  function viewCenter(){
    const rect=canvas.getBoundingClientRect(),area=stage.getBoundingClientRect();
    const cx=Math.max(0,Math.min(1,(area.left+area.width/2-rect.left)/rect.width)),cy=Math.max(0,Math.min(1,(area.top+area.height/2-rect.top)/rect.height));
    return new DOMPoint(cx*state.w,cy*state.h).matrixTransform(new DOMMatrix(state.m).inverse());
  }
  function addText(p){
    const size=textDefaults.size||Math.max(12,Math.round(Math.max(state.w,state.h)*.05));
    const o=newOverlay('text',state,{text:'Kim Flora',x:p.x,y:p.y,size,font:textDefaults.font,color:fg,bold:textDefaults.bold,italic:textDefaults.italic,align:'left'});
    activeOverlay=o.id;commit('Thêm chữ');loadFonts(o,()=>paint());paint();showPanel('layers');
    const area=P('.p-content');area.focus();area.select();
  }

  // ---------- Pointer input ----------
  function point(e,clamp=true){const r=canvas.getBoundingClientRect();const coordinates=[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];return clamp?coordinates.map(n=>Math.max(0,Math.min(1,n))):coordinates;}
  function originalPoint(e,clamp){const [x,y]=point(e,clamp??q('.tool').value!=='move');return new DOMPoint(x*state.w,y*state.h).matrixTransform(new DOMMatrix(state.m).inverse());}
  const brushRing=document.createElement('span');brushRing.className='quick-brush-ring';brushRing.hidden=true;stage.append(brushRing);
  function brushCursor(e){
    const sizeOf={quick:+q('.size input').value||20,brush:brush.size,erase:eraser.size}[tool];
    brushRing.hidden=!img||before||spacePan||!sizeOf||(tool==='quick'&&q('.tool').value!=='quick')||(e.target!==canvas&&!drag?.select&&!drag?.stroke);
    if(brushRing.hidden)return;
    const rect=stage.getBoundingClientRect(),size=sizeOf*canvas.getBoundingClientRect().width/state.w;
    Object.assign(brushRing.style,{left:e.clientX-rect.left+'px',top:e.clientY-rect.top+'px',width:size+'px',height:size+'px'});
  }
  function pinchInfo(){const [a,b]=[...pointers.values()];return {d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
  function abortDrag(){
    if(!drag)return;
    if(drag.select)layers.pointer('cancel',drag.last||new DOMPoint());
    if(drag.overlay){const {o,x,y}=drag.overlay;if(o.kind==='paint'){o.dx=x;o.dy=y;}else{o.x=x;o.y=y;}}
    drag=null;scheduleOverlay();schedule();
  }
  stage.onpointerleave=()=>{brushRing.hidden=true;};
  stage.onpointerdown=e=>{
    if(!img)return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2&&e.pointerType==='touch'){abortDrag();const info=pinchInfo();pinch={...info,zoom,panX,panY};return;}
    if(drag||pinch||(e.button!==0&&e.button!==1))return;
    const pan=spacePan||e.button===1||before||tool==='hand';
    if(pan)e.preventDefault();
    if(!pan&&(crop||layers.active())&&e.target!==canvas&&!(tool==='move'&&current()))return;
    stage.setPointerCapture(e.pointerId);drag={id:e.pointerId,start:point(e),x:e.clientX-panX,y:e.clientY-panY,pan};
    if(pan){stage.classList.add('panning');return;}
    if(tool==='brush'||tool==='erase'){
      const cfg=tool==='brush'?brush:eraser,p=originalPoint(e,false),o=current();
      const target=o?.kind==='paint'&&!o.locked&&o.visible?o:null;
      drag.offset=target?[target.dx||0,target.dy||0]:null;
      const ox=drag.offset?.[0]||0,oy=drag.offset?.[1]||0;
      drag.stroke={mode:tool==='brush'?'paint':'erase',color:fg,size:cfg.size,opacity:cfg.opacity/100,pts:[+(p.x-ox).toFixed(1),+(p.y-oy).toFixed(1)]};
      drag.target=target?.id||null;scheduleOverlay();return;
    }
    if(tool==='text'){
      const p=originalPoint(e,false),hit=hitOverlay(state,p,assets);drag=null;
      if(hit?.kind==='text'){activeOverlay=hit.id;paint();showPanel('layers');P('.p-content').focus();}
      else addText(p);
      return;
    }
    if(tool==='eyedrop'){
      const [x,y]=point(e),c=canvas.getContext('2d').getImageData(Math.min(canvas.width-1,Math.floor(x*canvas.width)),Math.min(canvas.height-1,Math.floor(y*canvas.height)),1,1).data;
      fg='#'+[c[0],c[1],c[2]].map(v=>v.toString(16).padStart(2,'0')).join('');swatchInput.value=fg;drag=null;optionsSig='';renderOptions();
      message.textContent='Đã lấy màu '+fg.toUpperCase()+'.';return;
    }
    if(tool==='move'){
      const p=originalPoint(e,false),hit=hitOverlay(state,p,assets),o=hit||(current()?.kind==='paint'?current():null);
      if(o&&!o.locked){
        activeOverlay=o.id;drag.overlay={o,p,x:o.kind==='paint'?o.dx||0:o.x||0,y:o.kind==='paint'?o.dy||0:o.y||0};
        scheduleOverlay();update();return;
      }
      if(activeOverlay){activeOverlay=null;update();scheduleOverlay();}
    }
    if(layers.active()){drag.select=true;drag.last=originalPoint(e);layers.pointer('down',drag.last,e);return;}
    if(crop){selection=null;mark();update();}
  };
  // Pixel readout: document coordinates and the exact colour under the pointer.
  let readoutFrame=0;
  stage.addEventListener('pointermove',e=>{
    if(readoutFrame)return;
    readoutFrame=requestAnimationFrame(()=>{
      readoutFrame=0;const out=q('.ps-readout');
      if(!img||canvas.hidden){out.value='';return;}
      const [fx,fy]=point(e,false),s=before?initial(img):state;
      if(fx<0||fy<0||fx>=1||fy>=1){out.value='';return;}
      const c=canvas.getContext('2d').getImageData(Math.floor(fx*canvas.width),Math.floor(fy*canvas.height),1,1).data;
      out.value='X '+Math.floor(fx*s.w)+' · Y '+Math.floor(fy*s.h)+' · '+(c[3]?'#'+[c[0],c[1],c[2]].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase()+' · RGB '+c[0]+' '+c[1]+' '+c[2]:'Trong suốt');
    });
  });
  stage.addEventListener('pointerleave',()=>{q('.ps-readout').value='';});
  stage.onpointermove=e=>{
    if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&pointers.size>=2){
      const info=pinchInfo(),rect=stage.getBoundingClientRect(),factor=info.d/Math.max(1,pinch.d);
      zoom=Math.min(64,Math.max(.05,pinch.zoom*factor));
      const x0=pinch.x-rect.left-rect.width/2,y0=pinch.y-rect.top-rect.height/2,x1=info.x-rect.left-rect.width/2,y1=info.y-rect.top-rect.height/2;
      panX=x1-(x0-pinch.panX)*zoom/pinch.zoom;panY=y1-(y0-pinch.panY)*zoom/pinch.zoom;view();return;
    }
    brushCursor(e);
    if(drag?.id!==e.pointerId)return;
    if(drag.stroke){
      const events=e.getCoalescedEvents?.()||[];
      for(const ev of events.length?events:[e]){
        const p=originalPoint(ev,false),pts=drag.stroke.pts,ox=drag.offset?.[0]||0,oy=drag.offset?.[1]||0;
        const x=p.x-ox,y=p.y-oy,min=Math.max(.6,drag.stroke.size*.06);
        if(Math.hypot(x-pts.at(-2),y-pts.at(-1))>=min)pts.push(+x.toFixed(1),+y.toFixed(1));
      }
      scheduleOverlay();return;
    }
    if(drag.overlay){
      const p=originalPoint(e,false),{o,p:start,x,y}=drag.overlay;
      if(o.kind==='paint'){o.dx=x+p.x-start.x;o.dy=y+p.y-start.y;}else{o.x=x+p.x-start.x;o.y=y+p.y-start.y;}
      schedule();return;
    }
    if(drag.select){drag.last=originalPoint(e);layers.pointer('move',drag.last);return;}
    if(crop&&!drag.pan){const [x,y]=drag.start,[a,b]=point(e);selection=Math.abs(x-a)*state.w>=1&&Math.abs(y-b)*state.h>=1?[Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)]:null;mark();update();}
    else{panX=e.clientX-drag.x;panY=e.clientY-drag.y;view();}
  };
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
    pointers.delete(e.pointerId);
    if(pinch){if(pointers.size<2){pinch=null;paint();}return;}
    if(drag?.id!==e.pointerId)return;
    const current_=drag;
    drag=null;stage.classList.remove('panning');
    if(current_.select)layers.pointer(e.type==='pointerup'?'up':'cancel',originalPoint(e));
    if(current_.stroke){
      if(e.type!=='pointerup'){scheduleOverlay();return;}
      const st=current_.stroke,target=state.overlays?.find(o=>o.id===current_.target);
      if(target)(target.strokes??=[]).push(st);
      else if(st.mode==='paint'){const o=newOverlay('paint',state,{strokes:[st]});activeOverlay=o.id;}
      else (state.erase??=[]).push({...st,color:undefined});
      commit(st.mode==='erase'?'Tẩy':'Nét cọ');paint();
    }
    if(current_.overlay){
      if(e.type==='pointerup')commit('Di chuyển lớp');
      else{const {o,x,y}=current_.overlay;if(o.kind==='paint'){o.dx=x;o.dy=y;}else{o.x=x;o.y=y;}}
      paint();
    }
    if(e.type!=='pointerup')brushRing.hidden=true;
  };
  stage.addEventListener('wheel',e=>{
    if(!img||drag)return;
    e.preventDefault();
    // Trackpad pinch and Ctrl+wheel zoom; mouse wheel zooms; two-finger trackpad scroll pans.
    const trackpadPan=!e.ctrlKey&&!e.metaKey&&e.deltaMode===0&&(Math.abs(e.deltaX)>0||Math.abs(e.deltaY)<50);
    if(trackpadPan){panX-=e.deltaX;panY-=e.deltaY;view();return;}
    const delta=e.deltaMode===1?e.deltaY*33:e.deltaY;
    zoomAt(Math.exp(-delta*(e.ctrlKey?.01:.0018)),e.clientX,e.clientY);
  },{passive:false});
  function transform(matrix,w,h){
    const m=new DOMMatrix(matrix).multiply(new DOMMatrix(state.m));
    Object.assign(state,{m:[m.a,m.b,m.c,m.d,m.e,m.f],w,h});stopCrop();resetView();commit();paint();
  }
  root.onclick=e=>{
    let a=e.target.closest('button')?.dataset.act;if(!a||!img)return;
    if(a==='cropApply')a='apply';if(a==='cropCancel')a='crop';
    const {w,h}=state;
    if(a==='minus'||a==='plus')zoomAt(a==='plus'?1.25:.8);
    if(a==='fit')resetView();
    if(a==='before'){before=!before;stopCrop();paint();}
    if(a==='crop'){if(crop){stopCrop();message.textContent='';update();renderOptions();}else setTool('crop');}
    if(a==='apply'&&selection){const [x,y,cw,ch]=selection;transform([1,0,0,1,-Math.round(x*w),-Math.round(y*h)],Math.max(1,Math.round(cw*w)),Math.max(1,Math.round(ch*h)));message.textContent='';}
    if(a==='left')transform([0,-1,1,0,0,w],h,w);
    if(a==='right')transform([0,1,-1,0,h,0],h,w);
    if(a==='flipX')transform([-1,0,0,1,w,0],w,h);
    if(a==='flipY')transform([1,0,0,-1,0,h],w,h);
    if(a==='undo'||a==='redo'){cursor+=a==='undo'?-1:1;state=JSON.parse(history[cursor]);layers.cancel();stopCrop();paint();}
    if(a==='auto'){
      const probe=document.createElement('canvas');raster(probe,{...state,light:0,contrast:0,temp:0,sat:0,highlights:0,shadows:0,vibrance:0,overlays:[]},400);
      const values=autoTone(probe.getContext('2d'),probe.width,probe.height);
      if(values){Object.assign(state,values);commit('Tự động cân chỉnh');paint();message.textContent='Đã tự động cân chỉnh ánh sáng và màu. Bạn có thể tinh chỉnh tiếp.';}
    }
    if(a==='resetAdjust'){for(const k of ['light','contrast','temp','sat',...extraKeys])state[k]=0;delete state.hsl;commit('Đặt lại điều chỉnh');paint();}
    if(a==='removeBg')subject(true);
    if(a==='selectSubject')subject(false);
    if(a==='restoreBg'){state.hideBase=false;commit('Hiện lại nền');paint();}
    if(a==='quickExport'){format.value='PNG';dims.value='original';exportOptions();a_export();}
    if(a==='export')a_export();
  };
  function a_export(){try{
    const size=exportOptions(),kind=format.value,lossy=kind!=='PNG',filename=name;
    if(!Number.isSafeInteger(size.w)||size.w<1||size.w>32767||size.h>32767||size.w*size.h>64000000||(lossy&&(!quality.value||!quality.validity.valid))){
      message.textContent='Kiểm tra kích thước (tối đa 64 megapixel, 32767 px mỗi cạnh) và chất lượng từ 1 đến 100.';return;}
    const out=document.createElement('canvas');raster(out,state,Infinity,size);
    if(kind==='JPG'){const c=out.getContext('2d');c.resetTransform();c.globalCompositeOperation='destination-over';c.fillStyle='white';c.fillRect(0,0,size.w,size.h);}
    const type={PNG:'image/png',JPG:'image/jpeg',WEBP:'image/webp'}[kind],ext={PNG:'png',JPG:'jpg',WEBP:'webp'}[kind];
    out.toBlob(blob=>{if(!blob){message.textContent='Không xuất được ảnh ở kích thước này.';return;}
      if(blob.type!==type){message.textContent='Trình duyệt này chưa hỗ trợ xuất '+kind+'. Hãy chọn PNG hoặc JPG.';return;}
      const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=filename+'-kim-flora.'+ext;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      message.textContent='Đã xuất '+size.w+' × '+size.h+' px · '+(blob.size>=1048576?(blob.size/1048576).toFixed(1)+' MB':Math.max(1,Math.round(blob.size/1024))+' KB')+'.';
    },type,lossy?quality.valueAsNumber/100:undefined);
  }catch{message.textContent='Không xuất được ảnh ở kích thước này.';}}
  showPanel('adjust');
  update();
}
