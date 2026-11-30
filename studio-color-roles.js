    // Color role structure: expert defaults that the florist adjusts before saving.
    // A swatch keeps `colorRole` only when the user picked a role; otherwise the role is suggested.
    const colorRoleCatalog=[
      ['main','Màu chủ đạo','Hoa chính, chiếm diện tích lớn nhất và quyết định tông tổng thể.'],
      ['secondary','Màu phụ','Hoa phụ đi cùng màu chủ đạo, tạo lớp thứ hai cho bố cục.'],
      ['accent','Màu nhấn','Màu đậm, sâu hoặc tương phản; dùng mảng nhỏ ở điểm hút mắt.'],
      ['bridge','Màu liên kết','Màu trung tính hoặc nằm giữa màu chủ đạo và màu phụ, giúp chuyển sắc mềm.'],
      ['foliage','Lá & cành','Sắc xanh của lá, cành, tạo nền và độ thoáng.'],
      ['wrap','Giấy gói','Màu vừa hoặc nhạt cho giấy gói, nền hộp, khăn bàn.'],
      ['ribbon','Ruy băng & phụ kiện','Ruy băng, nơ, bình hoặc chi tiết trang trí.']
    ];
    const colorRoleLabel=key=>colorRoleCatalog.find(([id])=>id===key)?.[1]??'';
    const colorRoleKnown=key=>colorRoleCatalog.some(([id])=>id===key);
    const colorRoleHex=hex=>typeof hex==='string'&&/^#[0-9a-f]{6}$/i.test(hex);

    function colorRoleTraits(swatch){
      const {r,g,b}=hexToRgb(swatch.hex), lab=rgbToLab(r,g,b), {h,s}=rgbToHsl(r,g,b);
      return {swatch,lab,ratio:Math.max(0,Number(swatch.ratio)||0),
        green:h>=70&&h<=170&&s>=8&&lab.C>=6, neutral:lab.C<12};
    }
    const colorRoleDistance=(a,b)=>Math.hypot(a.L-b.L,a.a-b.a,a.b-b.b);

    // Suggested role for every swatch, following common floral practice:
    // largest flower color leads, a deep or contrasting color accents, a neutral or in-between
    // color links main and secondary, greens are foliage, medium or light colors wrap.
    function suggestColorRoles(palette){
      const roles=new Map();
      const traits=palette.filter(swatch=>colorRoleHex(swatch.hex)).map(colorRoleTraits)
        .sort((a,b)=>b.ratio-a.ratio);
      if(!traits.length)return roles;
      const allGreen=traits.every(item=>item.green);
      const set=(item,role)=>roles.set(item.swatch,role);
      let rest=[];
      for(const item of traits){
        if(item.green&&!allGreen)set(item,'foliage');
        else rest.push(item);
      }
      const take=item=>{rest=rest.filter(other=>other!==item);return item;};
      const main=take(rest[0]);
      set(main,'main');
      const deep=rest.filter(item=>item.lab.L<50&&item.lab.L<main.lab.L-12).sort((a,b)=>a.lab.L-b.lab.L)[0];
      const contrast=rest.filter(item=>!item.neutral&&colorRoleDistance(item.lab,main.lab)>=30)
        .sort((a,b)=>(colorRoleDistance(b.lab,main.lab)+.3*b.lab.C)-(colorRoleDistance(a.lab,main.lab)+.3*a.lab.C))[0];
      const accentPick=deep??(rest.length>=2?contrast:undefined);
      if(accentPick)set(take(accentPick),'accent');
      const secondary=rest.find(item=>!item.neutral)??(accentPick?undefined:rest[0]);
      if(secondary)set(take(secondary),'secondary');
      if(secondary){
        const mid={L:(main.lab.L+secondary.lab.L)/2,a:(main.lab.a+secondary.lab.a)/2,b:(main.lab.b+secondary.lab.b)/2};
        const low=Math.min(main.lab.L,secondary.lab.L)-8, high=Math.max(main.lab.L,secondary.lab.L)+8;
        const between=item=>item.neutral&&item.lab.L>=low&&item.lab.L<=high;
        const bridge=rest.filter(item=>between(item)||colorRoleDistance(item.lab,mid)<=22)
          .sort((a,b)=>colorRoleDistance(a.lab,mid)-(between(a)?10:0)-colorRoleDistance(b.lab,mid)+(between(b)?10:0))[0];
        if(bridge)set(take(bridge),'bridge');
      }
      const wrap=rest.filter(item=>item.lab.L>=58).sort((a,b)=>(b.lab.L-.5*b.lab.C)-(a.lab.L-.5*a.lab.C))[0];
      if(wrap)set(take(wrap),'wrap');
      // Keep accents scarce: at most two, the rest support the main colors.
      let accents=[...roles.values()].filter(role=>role==='accent').length;
      for(const item of rest){
        const deepAccent=item.lab.L<50&&accents<2;
        if(deepAccent)accents++;
        set(item,deepAccent?'accent':item.neutral?'bridge':item.lab.L>=58?'wrap':'secondary');
      }
      return roles;
    }

    function resolvedColorRoles(palette=state.palette){
      const suggested=suggestColorRoles(palette);
      return new Map(palette.map(swatch=>{
        const chosen=colorRoleKnown(swatch.colorRole)?swatch.colorRole:'';
        return [swatch,{chosen,suggested:suggested.get(swatch)??'',role:chosen||suggested.get(swatch)||''}];
      }));
    }

    // Copy of the palette with every role written out, used when saving.
    function paletteWithColorRoles(palette=state.palette){
      const roles=resolvedColorRoles(palette);
      return palette.map(swatch=>{
        const copy=structuredClone(swatch);
        const role=roles.get(swatch)?.role;
        if(role&&!colorRoleKnown(copy.colorRole))copy.colorRole=role;
        return copy;
      });
    }

    function colorRoleOptions(select,suggested){
      const text='Tự động · '+(colorRoleLabel(suggested)||'chưa xác định');
      if(select.options[0]?.textContent===text&&select.options.length===colorRoleCatalog.length+1)return;
      const value=select.value;
      select.replaceChildren(new Option(text,''),...colorRoleCatalog.map(([key,label])=>new Option(label,key)));
      select.value=value;
    }

    function refreshSwatchRoles(){
      const list=document.getElementById('swatchList');
      if(!list)return;
      const roles=resolvedColorRoles();
      list.querySelectorAll('.sw-role').forEach(select=>{
        const swatch=state.palette[+select.dataset.idx];
        const info=swatch&&roles.get(swatch);
        if(!info)return;
        colorRoleOptions(select,info.suggested);
        if(select.value!==info.chosen)select.value=info.chosen;
        const hint=catalogHint(info.role);
        select.title=hint;
        select.closest('.sw-role-field')?.classList.toggle('is-manual',!!info.chosen);
      });
      const summary=document.getElementById('colorRoleSummary');
      if(summary){
        const counts=new Map();
        for(const swatch of state.palette){
          const role=roles.get(swatch)?.role;
          if(role)counts.set(role,[...(counts.get(role)??[]),swatch]);
        }
        summary.replaceChildren(...colorRoleCatalog.filter(([key])=>counts.has(key)).map(([key,label])=>{
          const item=document.createElement('li');
          for(const swatch of counts.get(key)){
            const dot=document.createElement('span');
            dot.className='color-role-dot';
            dot.style.backgroundColor=swatch.hex;
            item.append(dot);
          }
          const share=counts.get(key).reduce((sum,swatch)=>sum+(Number(swatch.ratio)||0),0);
          item.append(label+' · '+share+'%');
          item.title=catalogHint(key);
          return item;
        }));
      }
    }
    const catalogHint=key=>colorRoleCatalog.find(([id])=>id===key)?.[2]??'';

    function paintSwatchRoles(list){
      list.querySelectorAll(':scope > div').forEach((row,idx)=>{
        const swatch=state.palette[idx];
        if(!swatch)return;
        const field=document.createElement('label');
        field.className='sw-role-field';
        const caption=document.createElement('span');
        caption.textContent='Vai trò';
        const select=document.createElement('select');
        select.className='sw-role';
        select.dataset.idx=String(idx);
        select.setAttribute('aria-label','Vai trò của màu '+swatch.hex);
        select.onchange=()=>{
          const target=state.palette[+select.dataset.idx];
          if(!target)return;
          if(select.value)target.colorRole=select.value;
          else delete target.colorRole;
          renderColorAnalysisAndMockup();
          persist();
        };
        field.append(caption,select);
        row.append(field);
      });
      if(!document.getElementById('colorRolePanel')){
        const panel=document.createElement('div');
        panel.id='colorRolePanel';
        panel.className='color-role-panel';
        const head=document.createElement('div');
        head.className='color-role-head';
        const title=document.createElement('strong');
        title.textContent='Phân bổ vai trò màu';
        const reset=document.createElement('button');
        reset.type='button';
        reset.id='btnAutoColorRoles';
        reset.textContent='Phân bổ lại tự động';
        reset.onclick=()=>{
          state.palette.forEach(swatch=>delete swatch.colorRole);
          renderColorAnalysisAndMockup();
          persist();
        };
        head.append(title,reset);
        const note=document.createElement('p');
        note.textContent='Vai trò được gợi ý theo cách phân bổ của chuyên gia. Chỉnh lại từng màu trước khi lưu bảng màu.';
        const summary=document.createElement('ul');
        summary.id='colorRoleSummary';
        panel.append(head,note,summary);
        list.after(panel);
      }
      refreshSwatchRoles();
    }
