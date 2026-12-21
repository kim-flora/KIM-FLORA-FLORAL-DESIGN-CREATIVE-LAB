    const floralProof = {
      types:{bouquet:'Bó hoa cưới',centerpiece:'Bình bàn tiệc',arch:'Cổng hoa',giftbox:'Hộp hoa'},
      roles:[
        ['main','Hoa chủ đạo','#D8B79E'],
        ['accent','Hoa điểm nhấn','#B86443'],
        ['filler','Hoa phụ','#EDE2D3'],
        ['foliage','Lá và cành','#5D7466'],
        ['vessel','Phụ kiện','#7C4330']
      ],
      photos:new Map(),
      original:false,
      frame:0,
      controls:'',
      signature:''
    };
    const proofNode = id => document.getElementById(id);
    const proofHex = color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
    function floralProofColors() {
      const palette=state.palette.filter(swatch=>proofHex(swatch.hex));
      const sorted=[...palette].sort((a,b)=>b.ratio-a.ratio);
      const foliage=sorted.find(({hex})=>{
        const {r,g,b}=hexToRgb(hex),{h,s}=rgbToHsl(r,g,b);
        if(h>=75 && h<=170 && s>=12)return true;
        // Olive leaves sit at yellow-green hues; keep bright yellow flowers out (same guard as studio-color-roles.js).
        if(h<42 || h>=75 || s<12)return false;
        const lab=rgbToLab(r,g,b);
        return lab.L<=65 && lab.a<=2;
      });
      const flowers=sorted.filter(swatch=>swatch!==foliage);
      const fallback=[flowers[0],flowers[1]??flowers[0],flowers[2]??flowers[1]??flowers[0],
        foliage??sorted[3],flowers[3]];
      const assigned=resolvedColorRoles(palette);
      const byRole=(...keys)=>keys.map(key=>sorted.find(swatch=>assigned.get(swatch)?.role===key)).find(Boolean);
      const defaults=[byRole('main'),byRole('accent'),byRole('secondary','bridge'),byRole('foliage'),byRole('wrap','ribbon')]
        .map((swatch,index)=>swatch??fallback[index]);
      const colors=floralProof.roles.map(([key,,fallback],index)=>
        palette.find(swatch=>swatch.id===state.mockupRoles?.[key])?.hex ?? defaults[index]?.hex ?? fallback);
      return {palette,colors};
    }

    function paintProofControls(type, palette, colors) {
      for(const button of proofNode('mockupTypeButtons').children){
        button.setAttribute('aria-pressed',String(button.dataset.mockup===type));
      }
      proofNode('floralProofName').textContent=floralProof.types[type];
      const compare=proofNode('floralProofOriginal');
      compare.setAttribute('aria-pressed',String(floralProof.original));
      compare.textContent=floralProof.original?'Xem bản phối màu':type==='upload'?'Xem ảnh gốc':'Xem ảnh mẫu gốc';
      const signature=JSON.stringify([palette.map(s=>[s.id,s.hex]),colors,state.mockupRoles]);
      if(signature===floralProof.controls)return;
      floralProof.controls=signature;
      const controls=proofNode('mockupRoleMapping');
      const active=document.activeElement?.id;
      controls.replaceChildren(...floralProof.roles.map(([key,label],index)=>{
        const row=document.createElement('div');
        row.className='floral-proof-role';
        const swatch=document.createElement('span');
        swatch.className='floral-proof-swatch';
        swatch.style.backgroundColor=colors[index];
        const field=document.createElement('label');
        const select=document.createElement('select');
        select.id='floralProofRole-'+key;
        field.append(label,select);
        select.add(new Option('Tự động · '+colors[index],''));
        palette.forEach(swatch=>select.add(new Option(swatch.hex,String(swatch.id))));
        if(palette.some(swatch=>swatch.id===state.mockupRoles?.[key]))select.value=state.mockupRoles[key];
        select.onchange=()=>{
          const assignments={...state.mockupRoles};
          if(select.value)assignments[key]=palette.find(swatch=>String(swatch.id)===select.value).id;
          else delete assignments[key];
          state.mockupRoles=assignments;
          floralProof.original=false;
          renderFloralMockup();
          persist();
        };
        row.append(swatch,field);
        return row;
      }));
      if(active?.startsWith('floralProofRole-'))proofNode(active)?.focus({preventScroll:true});
    }

    function prepareFloralPhoto(img,type) {
      const scratch=document.createElement('canvas');
      scratch.width=img.naturalWidth;
      scratch.height=img.naturalHeight;
      const ctx=scratch.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,0,0);
      const original=ctx.getImageData(0,0,scratch.width,scratch.height);
      const data=original.data, count=data.length/4;
      const groups=new Int8Array(count).fill(-1), coverage=new Float32Array(count);
      const totals=new Float64Array(5), weights=new Float64Array(5);
      for(let p=0;p<count;p++){
        const i=4*p,r=data[i],g=data[i+1],b=data[i+2];
        const {h,s,l}=rgbToHsl(r,g,b);
        const darkBlue=h>=195&&h<278&&l<49;
        const minimum=darkBlue?7:12;
        if(s<minimum || l>96 || l<5)continue;
        let group;
        if(darkBlue)group=4;
        else if(h<12||h>=307)group=0;
        else if(type==='arch'&&h>=36&&h<65&&s<51)group=4;
        else if(h<38||(h<59&&s>=48))group=1;
        else if(h<175)group=3;
        else if(h<254)group=4;
        else group=2;
        const amount=Math.min(1,(s-minimum)/(darkBlue?10:17));
        const light=.2126*r+.7152*g+.0722*b;
        groups[p]=group;
        coverage[p]=amount;
        totals[group]+=amount*light;
        weights[group]+=amount;
      }
      const light=Array.from(totals,(total,i)=>total/(weights[i]||1));
      return {original,groups,coverage,light};
    }

    function loadFloralPhoto(type) {
      if(!floralProof.photos.has(type)){
        const img=new Image();
        img.src='/floral-proofs/'+type+'.webp';
        floralProof.photos.set(type,img.decode().then(()=>prepareFloralPhoto(img,type)).catch(error=>{
          floralProof.photos.delete(type);
          throw error;
        }));
      }
      return floralProof.photos.get(type);
    }

    function drawFloralProof(photo, colors, original, canvas=proofNode('floralMockupCanvas')) {
      const {width,height,data}=photo.original;
      const ctx=canvas.getContext('2d');
      if(canvas.width!==width)canvas.width=width;
      if(canvas.height!==height)canvas.height=height;
      if(original){ctx.putImageData(photo.original,0,0);return;}
      const next=new ImageData(new Uint8ClampedArray(data),width,height);
      const palette=colors.map(hex=>{
        const {r,g,b}=hexToRgb(hex);
        return [r,g,b];
      });
      for(let p=0;p<photo.groups.length;p++){
        const group=photo.groups[p];
        if(group<0)continue;
        const i=p*4, strength=photo.coverage[p];
        const value=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
        const shade=(value-photo.light[group])/255;
        for(let channel=0;channel<3;channel++){
          const target=palette[group][channel];
          const adjusted=target+shade*(shade>0?255-target:target)*1.35;
          next.data[i+channel]=data[i+channel]+strength*(adjusted-data[i+channel]);
        }
      }
      ctx.putImageData(next,0,0);
    }

    // Uploaded photos use source swatches, not the fixed masks of the sample arrangements.
    let personal=null, showPersonal=false;
    const proofCanvas=proofNode('floralMockupCanvas');
    function startPhotoProof(img,restore){
      const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(img.naturalWidth*scale));
      c.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=c.getContext('2d');
      ctx.drawImage(img,0,0,c.width,c.height);
      personal={pixels:ctx.getImageData(0,0,c.width,c.height),pairs:[]};
      showPersonal=true;
      floralProof.original=false;
      proofNode('myPhotoTab').hidden=false;
      proofNode('photoRange').value=70;
      if(restore)syncPhotoSources();
      renderFloralMockup();
    }
    function syncPhotoSources(){
      if(!personal)return;
      personal.pairs=(state.colorMeasurement?.colors||[]).filter(c=>proofHex(c.hex))
        .map((c,i)=>({hex:c.hex,id:state.palette[i]?.id,index:i}));
    }
    function photoTarget(pair){
      return pair.custom || state.palette.find(s=>s.id===pair.id)?.hex || state.palette[pair.index]?.hex || pair.hex;
    }
    function photoControls(){
      const box=proofNode('photoPairs');
      box.replaceChildren();
      personal.pairs.forEach((pair,i)=>{
        const row=document.createElement('div');
        const chip=document.createElement('span');
        chip.style.background=pair.hex;
        chip.title=pair.hex;
        const select=document.createElement('select');
        select.setAttribute('aria-label','Phối lại màu '+pair.hex);
        select.add(new Option(pair.custom?'Tùy chọn':'Theo bảng',''));
        select.add(new Option('Giữ nguyên',pair.hex));
        for(const {hex} of state.palette)select.add(new Option(hex,hex));
        if(pair.custom)select.value=[...select.options].some(o=>o.value===pair.custom)?pair.custom:'';
        const picker=document.createElement('input');
        picker.type='color';picker.value=photoTarget(pair);
        picker.setAttribute('aria-label','Đổi màu '+pair.hex);
        select.onchange=()=>{pair.custom=select.value;floralProof.original=false;renderFloralMockup()};
        picker.oninput=()=>{pair.custom=picker.value;if(floralProof.original){floralProof.original=false;proofNode('floralProofOriginal').setAttribute('aria-pressed','false');proofNode('floralProofOriginal').textContent='Xem ảnh gốc'}queuePhoto()};
        picker.onchange=()=>renderFloralMockup();
        row.append(chip,'→',select,picker);
        box.append(row);
      });
    }
    function queuePhoto(){
      cancelAnimationFrame(floralProof.frame);
      proofNode('floralProofExport').disabled=true;
      floralProof.frame=requestAnimationFrame(()=>{
        if(!showPersonal)return;
        drawPersonal(proofCanvas);
        proofNode('floralProofExport').disabled=floralProof.original;
      });
    }
    function drawPersonal(canvas,original=floralProof.original){
      const {pixels,pairs}=personal;
      const {width,height,data}=pixels;
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');
      const radius=Number(proofNode('photoRange').value);
      const edits=pairs.map(pair=>{
        const a=hexToRgb(pair.hex),b=hexToRgb(photoTarget(pair));
        return [a.r,a.g,a.b,b.r-a.r,b.g-a.g,b.b-a.b];
      }).filter(e=>e[3]||e[4]||e[5]);
      if(original||!edits.length){ctx.putImageData(pixels,0,0);return}
      const out=new ImageData(data.slice(),width,height);
      // Blend RGB offsets from the original each time, preserving local detail.
      for(let i=0;i<data.length;i+=4){
        let best=radius*radius,match;
        for(const e of edits){
          const d=(data[i]-e[0])**2+(data[i+1]-e[1])**2+(data[i+2]-e[2])**2;
          if(d<best){best=d;match=e}
        }
        if(!match)continue;
        const t=1-best/(radius*radius),w=t*t*(3-2*t);
        for(let j=0;j<3;j++)out.data[i+j]+=w*match[3+j];
      }
      ctx.putImageData(out,0,0);
    }
    proofNode('photoRange').oninput=()=>{floralProof.original=false;renderFloralMockup()};
    proofCanvas.onclick=event=>{
      if(!showPersonal)return;
      const rect=proofCanvas.getBoundingClientRect(),{width,height,data}=personal.pixels;
      const x=Math.floor((event.clientX-rect.left)*width/rect.width);
      const y=Math.floor((event.clientY-rect.top)*height/rect.height);
      const i=(y*width+x)*4;
      if(!data[i+3])return;
      const hex='#'+Array.from(data.slice(i,i+3),v=>v.toString(16).padStart(2,'0')).join('');
      const pairs=personal.pairs;
      const existing=pairs.find(p=>p.hex.toLowerCase()===hex);
      if(existing)pairs.splice(pairs.indexOf(existing),1);
      if(pairs.length>=16){showToast('Đã đủ 16 màu. Đặt lại để chọn vùng mới.','info');return;}
      pairs.unshift(existing||{hex});
      floralProof.original=false;
      renderFloralMockup();
      proofNode('photoPairs').firstChild.lastChild.focus({preventScroll:true});
    };
    function renderFloralMockup() {
      proofNode('photoTools').hidden=!showPersonal;
      proofNode('mockupRoleMapping').hidden=showPersonal;
      proofNode('proofHeading').textContent=showPersonal?'Đổi màu trên ảnh':'Vai trò màu';
      proofNode('floralProofReset').textContent=showPersonal?'Đặt lại':'Tự động';
      proofCanvas.classList.toggle('personal',showPersonal);
      if(showPersonal){
        floralProof.signature='';
        const {palette,colors}=floralProofColors();
        paintProofControls('upload',palette,colors);
        proofNode('floralProofName').textContent='Ảnh của bạn';
        proofNode('floralProofStatus').textContent='';
        photoControls();
        queuePhoto();
        return;
      }
      const type=Object.hasOwn(floralProof.types,state.mockupType)?state.mockupType:'bouquet';
      const {palette,colors}=floralProofColors();
      paintProofControls(type,palette,colors);
      const signature=JSON.stringify([type,colors,floralProof.original]);
      if(signature===floralProof.signature)return;
      floralProof.signature=signature;
      cancelAnimationFrame(floralProof.frame);
      const status=proofNode('floralProofStatus'),download=proofNode('floralProofExport');
      download.disabled=true;
      floralProof.frame=requestAnimationFrame(async()=>{
        if(!floralProof.photos.has(type))status.textContent='Đang tải ảnh mẫu…';
        try{
          const photo=await loadFloralPhoto(type);
          if(signature!==floralProof.signature)return;
          drawFloralProof(photo,colors,floralProof.original);
          status.textContent='';
          download.disabled=floralProof.original;
        }catch{
          if(signature!==floralProof.signature)return;
          floralProof.signature='';
          status.textContent='Chưa tải được ảnh mẫu. Chọn lại mẫu để thử lại.';
        }
      });
    }

    for(const button of proofNode('mockupTypeButtons').children){
      button.onclick=()=>{
        showPersonal=button.dataset.mockup==='upload' && !!personal;
        floralProof.original=false;
        if(showPersonal){renderFloralMockup();return}
        state.mockupType=button.dataset.mockup;
        renderFloralMockup();
        persist();
      };
    }
    proofNode('floralProofReset').onclick=()=>{
      if(showPersonal){
        syncPhotoSources();
        personal.pairs.forEach(pair=>pair.custom=pair.hex);
        proofNode('photoRange').value=70;
        floralProof.original=false;
        renderFloralMockup();return;
      }
      delete state.mockupRoles;
      floralProof.original=false;
      renderFloralMockup();
      persist();
    };
    proofNode('floralProofOriginal').onclick=()=>{
      floralProof.original=!floralProof.original;
      renderFloralMockup();
    };
    proofNode('floralProofExport').onclick=()=>{
      const canvas=proofNode('floralMockupCanvas');
      const type=showPersonal?'anh-cua-ban':state.mockupType;
      canvas.toBlob(blob=>{
        if(!blob)return;
        const link=document.createElement('a');
        link.download='kim-flora-'+type+'.png';
        link.href=URL.createObjectURL(blob);
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),10000);
      },'image/png');
    };
