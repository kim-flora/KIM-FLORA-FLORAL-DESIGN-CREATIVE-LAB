    // Floral design report: color masses, visual hierarchy, value/temperature structure
    // and concrete color corrections, built on the role allocation of each swatch.
    const hierarchyTargets={
      main:[45,65,'Mảng chính phải áp đảo để mắt nhận ra tông của tác phẩm ngay lần nhìn đầu.'],
      secondary:[20,35,'Mảng phụ đỡ cho mảng chính, đủ để tạo lớp nhưng không giành quyền dẫn dắt.'],
      accent:[3,12,'Màu nhấn hiệu quả khi ít: mảng nhỏ, tập trung ở tiêu điểm.'],
      bridge:[5,20,'Màu liên kết làm mềm ranh giới giữa các mảng, giúp mắt di chuyển trơn tru.'],
      foliage:[10,30,'Lá và cành làm nền, tạo khoảng thở và độ sâu; quá nhiều sẽ nuốt hoa.'],
      wrap:[0,30,'Vật liệu nền tôn hoa; nên dịu hơn hoa về độ rực.'],
      ribbon:[0,10,'Phụ kiện chỉ nhắc lại màu, không mở thêm điểm nhìn mới.']
    };
    const hierarchyRank={accent:1,main:2,secondary:3,bridge:4,ribbon:4,foliage:5,wrap:5};
    const focalPlacement={
      bouquet:'ngay trên điểm buộc, lệch nhẹ khỏi tâm bó, hơi thấp so với đỉnh',
      vase:'gần miệng bình, khoảng 1/3 chiều cao từ miệng bình, lệch khỏi trục giữa',
      box:'góc 1/3 của mặt hộp/giỏ, nơi người nhận nhìn vào đầu tiên khi mở',
      home:'ở tầm mắt người đứng hoặc ngồi, hướng về lối đi chính của căn phòng',
      event:'ở trục nhìn của khách: sân khấu, bàn chính hoặc cổng vào'
    };

    function labToHexColor(L,a,b){
      const fy=(L+16)/116, fx=fy+a/500, fz=fy-b/200;
      const inv=t=>t**3>0.008856?t**3:(t-16/116)/7.787;
      const x=inv(fx)*0.95047, y=inv(fy), z=inv(fz)*1.08883;
      const lin=[3.2404542*x-1.5371385*y-0.4985314*z,-0.9692660*x+1.8760108*y+0.0415560*z,0.0556434*x-0.2040259*y+1.0572252*z];
      const [r,g,bl]=lin.map(c=>Math.round(255*clamp(c<=0.0031308?12.92*c:1.055*c**(1/2.4)-0.055,0,1)));
      return rgbToHex(r,g,bl).toUpperCase();
    }
    // Lab with the same hue angle but a new lightness and chroma.
    function hierarchyShift(lab,L,C){
      const angle=Math.atan2(lab.b,lab.a), chroma=lab.C>0.5?C:0;
      return labToHexColor(clamp(L,8,96),chroma*Math.cos(angle),chroma*Math.sin(angle));
    }
    const hierarchyPercent=value=>Math.round(value)+'%';

    function floralHierarchyReport(result){
      const entries=result.entries.filter(entry=>entry.ratio>0);
      const type=currentColorDesignType();
      if(!entries.length)return {entries:[],groups:[],ladder:[],values:null,issues:[],fixes:[],placement:[],score:null,type};
      const share=entry=>entry.ratio;
      const ground={L:0,a:0,b:0};
      for(const entry of entries)for(const key of ['L','a','b'])ground[key]+=entry.lab[key]*share(entry)/100;
      // Pull: how strongly one unit of the color catches the eye (contrast to the whole, chroma, warmth).
      for(const entry of entries){
        const contrast=Math.hypot(entry.lab.L-ground.L,entry.lab.a-ground.a,entry.lab.b-ground.b);
        const hue=(Math.atan2(entry.lab.b,entry.lab.a)*180/Math.PI+360)%360;
        entry.warm=entry.lab.C>=15&&(hue<=100||hue>=330);
        entry.cool=entry.lab.C>=15&&hue>=160&&hue<=300;
        entry.pull=Math.round(clamp(.6*contrast+.45*entry.lab.C+(entry.warm?8:entry.cool?-4:0),0,100));
        entry.weight=entry.pull*Math.sqrt(share(entry)/100);
      }
      const totalWeight=entries.reduce((sum,entry)=>sum+entry.weight,0)||1;
      entries.forEach(entry=>entry.weightShare=100*entry.weight/totalWeight);

      const groups=colorRoleCatalogFor(type).map(([key,label,hint])=>{
        const members=entries.filter(entry=>entry.roleKey===key);
        if(!members.length)return null;
        const total=members.reduce((sum,entry)=>sum+share(entry),0);
        const avg=field=>members.reduce((sum,entry)=>sum+entry.lab[field]*share(entry),0)/(total||1);
        const [low,high,why]=hierarchyTargets[key];
        const status=total<low?'low':total>high?'high':'ok';
        return {key,label,hint,members,total,L:avg('L'),C:avg('C'),low,high,why,status,
          pull:Math.max(...members.map(entry=>entry.pull))};
      }).filter(Boolean);
      const group=key=>groups.find(item=>item.key===key);
      const main=group('main'),secondary=group('secondary'),accent=group('accent'),bridge=group('bridge'),foliage=group('foliage');

      const ladder=[...entries].sort((a,b)=>b.pull-a.pull);
      const issues=[], fixes=[];
      const issue=(level,title,text)=>issues.push({level,title,text});
      const swatchOf=entry=>state.palette.find(swatch=>swatch.hex===entry.hex&&!swatch.locked);

      // Value, temperature and mood detection first so feedback respects design style
      const values={light:0,mid:0,dark:0,warm:0,cool:0,neutral:0};
      for(const entry of entries){
        values[entry.lab.L>=70?'light':entry.lab.L<40?'dark':'mid']+=share(entry);
        values[entry.warm?'warm':entry.cool?'cool':'neutral']+=share(entry);
      }
      const valueSpan=Math.max(...entries.map(entry=>entry.lab.L))-Math.min(...entries.map(entry=>entry.lab.L));
      const isMoody=values.dark>=45&&values.light<15;
      const isAiry=values.light>=45&&values.dark<15;

      // 1. Color masses (merged & style-aware)
      if(main&&secondary&&main.total<secondary.total*1.25){
        issue('warn','Tỷ lệ hoa chính và hoa phụ đang gần bằng nhau',
          'Chủ đạo '+hierarchyPercent(main.total)+' và phụ '+hierarchyPercent(secondary.total)+'. Nếu muốn tác phẩm có tông rõ ràng ngay từ xa, nên tăng mảng chính lên gấp 1,5–2 lần mảng phụ (trừ khi bạn chủ ý phối trộn đều kiểu tự nhiên).');
      }else if(main&&main.status==='low'){
        issue('warn','Mảng hoa chính còn hơi ít ('+hierarchyPercent(main.total)+')',
          'Tăng cụm hoa chính lên khoảng 45–60% sẽ giúp người nhìn nhận ra ngay tông màu chủ đạo.');
      }
      if(foliage&&main&&foliage.total>main.total){
        if(foliage.total>50){
          issue('warn','Lá & cành đang chiếm quá nửa ('+hierarchyPercent(foliage.total)+')',
            'Lá nhiều hơn hoa chính ('+hierarchyPercent(main.total)+'). Phù hợp phong cách sân vườn/ikebana nhiều xanh, nhưng nếu làm hoa thương mại nên bớt lá xuống khoảng 20–30%.');
        }else{
          issue('info','Lá nhiều hơn hoa chính (phong cách tự nhiên)',
            'Lá chiếm '+hierarchyPercent(foliage.total)+' so với hoa chính '+hierarchyPercent(main.total)+', tạo cảm giác thoáng và hữu cơ. Nếu muốn bó/bình dày hoa hơn, chỉ cần tăng nhẹ cụm hoa chính.');
        }
      }
      if(accent&&accent.status==='high')
        issue('warn','Màu nhấn hơi rộng ('+hierarchyPercent(accent.total)+')',
          'Màu nhấn nên gọn khoảng 5–12% ở vùng tiêu điểm; nếu dùng nhiều hơn, nó sẽ chuyển thành mảng màu phụ thứ hai.');
      if(!accent)
        issue('info','Phối màu dịu/chuyển sắc (không có màu nhấn gắt)',
          'Bảng màu thiên về sự êm ái hoặc đơn sắc; hãy tạo điểm nhấn bằng kích thước bông hoa lớn hoặc dáng cánh khác biệt.');

      // 2. Visual hierarchy
      const first=ladder[0], expectedFirst=accent?'accent':'main';
      if(first&&first.roleKey&&hierarchyRank[first.roleKey]>=4)
        issue('alert',colorRoleLabel(first.roleKey)+' đang nổi hơn hoa',
          first.hex+' ('+colorRoleLabel(first.roleKey)+') đang hút mắt nhất. Nên chọn giấy/bình/lá dịu hơn hoặc đẩy sắc hoa chính rực hơn một chút.');
      else if(first&&first.roleKey!==expectedFirst&&first.roleKey==='secondary')
        issue('warn','Hoa phụ ('+first.hex+') đang hút mắt hơn hoa chính',
          'Nếu đây là ý đồ nhấn bằng hoa phụ thì giữ nguyên; còn muốn hoa chính dẫn dắt, hãy giảm nhẹ độ rực hoặc số lượng của '+first.hex+'.');
      const contenders=ladder.filter(entry=>first&&first.pull-entry.pull<=8);
      if(contenders.length>=3)
        issue('info','Nhiều màu có độ nổi tương đương',
          contenders.map(entry=>entry.hex).join(', ')+' đang ngang sức nhau. Hợp kiểu cắm trộn tự nhiên (garden/meadow); nếu muốn rõ trọng tâm hơn thì gom 1 màu làm điểm nhấn chính.');

      // 3. Value & mood notes (non-dogmatic)
      if(valueSpan<22)
        issue('info','Độ chênh sáng – tối nhẹ (hòa sắc êm)',
          'Các màu có độ sáng gần nhau nên tổng thể rất dịu mắt. Khi cắm thật, nên đặt hoa đậm/nụ nhỏ vào lõi sâu để tác phẩm không bị phẳng.');
      else if(isMoody)
        issue('info','Phong cách trầm cổ điển (Moody)',
          'Bảng màu thiên tối tạo chiều sâu và cảm giác sang trọng. Giữ nguyên nếu thích chất cổ điển, hoặc chêm vài nụ sáng nhẹ ở rìa ngoài nếu cần thêm độ thoáng.');
      else if(isAiry)
        issue('info','Phong cách sáng nhẹ, bay bổng',
          'Ít mảng tối giúp tác phẩm nhẹ nhàng. Có thể lót thêm ít lá sẫm hoặc cuống tối ở phần thấp để tạo chân đế vững.');
      if(values.warm>25&&values.cool>25&&Math.abs(values.warm-values.cool)<12)
        issue('info','Sắc ấm và lạnh đang cân bằng',
          'Ấm '+hierarchyPercent(values.warm)+' · lạnh '+hierarchyPercent(values.cool)+'. Đặt nhóm màu ấm ở phía trước/tâm và nhóm màu lạnh lùi ra rìa sẽ tạo chiều sâu tự nhiên.');

      // 4. Corrections with one-click edits
      if(main&&(main.status==='low'||(secondary&&main.total<secondary.total*1.3)))
        fixes.push({title:'Đưa tỷ lệ về thứ bậc chuẩn',text:'Chủ đạo ~55%, phụ ~25%, nhấn ~7%, phần còn lại chia cho liên kết, lá và vật liệu nền theo tỷ lệ hiện có.',
          action:'Áp dụng tỷ lệ',run:()=>applyHierarchyRatios()});
      if(accent&&main&&accent.pull<main.pull+5){
        const target=[...accent.members].sort((a,b)=>b.pull-a.pull)[0], swatch=swatchOf(target);
        const hex=hierarchyShift(target.lab,Math.min(target.lab.L,main.L-25),Math.min(90,Math.max(target.lab.C*1.3,main.C+20)));
        fixes.push({title:'Làm màu nhấn đậm và sâu hơn',text:target.hex+' → '+hex+': giảm độ sáng, tăng độ rực, giữ nguyên sắc. Màu nhấn tối và rực nổi bật trên nền hoa chính sáng hơn.',
          from:target.hex,to:hex,action:swatch?'Đổi màu':'',run:swatch?()=>replaceHierarchyColor(swatch,hex):null});
      }
      const competitor=ladder.find(entry=>entry!==ladder.find(item=>item.roleKey===expectedFirst)&&
        (entry.roleKey==='secondary'||hierarchyRank[entry.roleKey]>=4)&&first&&first.pull-entry.pull<=8);
      if(competitor){
        const anchor=main??first;
        const hex=hierarchyShift(competitor.lab,competitor.lab.L+(anchor.L-competitor.lab.L)*.35,competitor.lab.C*.6);
        const swatch=swatchOf(competitor);
        fixes.push({title:'Làm dịu màu đang tranh tiêu điểm',text:competitor.hex+' → '+hex+': giảm độ rực khoảng 40% và kéo độ sáng về gần màu chủ đạo để màu lùi lại một cấp.',
          from:competitor.hex,to:hex,action:swatch?'Đổi màu':'',run:swatch?()=>replaceHierarchyColor(swatch,hex):null});
      }
      if(main&&secondary&&!bridge){
        const a=main.members[0].lab,b=secondary.members[0].lab;
        if(Math.hypot(a.L-b.L,a.a-b.a,a.b-b.b)>40){
          const mid={L:(a.L+b.L)/2,a:(a.a+b.a)/2*.7,b:(a.b+b.b)/2*.7};
          const hex=labToHexColor(mid.L,mid.a,mid.b);
          fixes.push({title:'Thêm màu liên kết',text:'Chủ đạo và phụ cách nhau khá xa. '+hex+' nằm giữa hai màu (giảm nhẹ độ rực), đặt ở ranh giới hai mảng để chuyển sắc mềm.',
            to:hex,action:state.palette.length<10?'Thêm màu':'',run:state.palette.length<10?()=>addHierarchyBridge(hex):null});
        }
      }
      if(foliage&&main&&foliage.total>main.total)
        fixes.push({title:'Giảm lá, tăng hoa chính',text:'Đưa lá & cành về khoảng 20–25% và chuyển phần dư cho mảng chính.',
          action:'Áp dụng',run:()=>applyHierarchyRatios()});
      if(valueSpan<25&&main){
        const hex=hierarchyShift(main.members[0].lab,Math.max(15,main.L-35),main.C);
        fixes.push({title:'Bổ sung tông tối cùng họ màu chủ đạo',text:hex+' cùng sắc với màu chủ đạo nhưng tối hơn ~35 L*; dùng ở lõi và phần thấp để tạo chiều sâu.',
          to:hex,action:state.palette.length<10?'Thêm màu':'',run:state.palette.length<10?()=>addHierarchyBridge(hex,'accent'):null});
      }

      // Placement guidance from the allocation
      const list=members=>members.map(entry=>entry.hex).join(', ');
      const styleSummary=isMoody?'Trầm cổ điển (Moody) — ưu tiên độ sâu, chuyển sắc êm giữa các cụm hoa.':isAiry?'Sáng nhẹ (Airy/Pastel) — ưu tiên độ thoáng, rìa nhẹ bay.':valueSpan<22?'Chuyển sắc êm (Tương đồng) — ăn điểm ở chất liệu hoa và chuyển độ mượt.':'Tương phản rõ — phân tách rành mạch cụm chính, cụm phụ và điểm nhấn.';
      const placement=[['Phong cách gợi ý',styleSummary]];
      if(accent)placement.push(['Tiêu điểm',list(accent.members)+' đặt '+focalPlacement[type]+'. Lặp lại 2–3 điểm nhỏ theo tam giác lệch để dẫn mắt quay về tiêu điểm.']);
      if(main)placement.push(['Mảng chính',list(main.members)+' gom thành cụm lớn quanh tiêu điểm và thân tác phẩm; không rải đều từng bông.']);
      if(secondary)placement.push(['Mảng phụ',list(secondary.members)+' xếp theo nhóm lẻ (3, 5) đan vào mảng chính, theo đường chéo để tạo nhịp.']);
      if(bridge)placement.push(['Chuyển tiếp',list(bridge.members)+' đặt ngay ranh giới giữa mảng chính và mảng phụ.']);
      if(foliage)placement.push(['Nền lá',list(foliage.members)+': lá đậm ở thấp và bên trong, lá sáng ở rìa ngoài để tạo độ sâu.']);
      const darkest=[...entries].sort((a,b)=>a.lab.L-b.lab.L)[0], lightest=[...entries].sort((a,b)=>b.lab.L-a.lab.L)[0];
      placement.push(['Trọng lượng',darkest.hex+' (tối nhất) nặng thị giác: đặt thấp và gần tâm. '+lightest.hex+' (sáng nhất) nhẹ: đặt cao và ra rìa để tác phẩm đứng vững.']);

      const rankOrder={alert:0,warn:1,info:2};
      issues.sort((a,b)=>rankOrder[a.level]-rankOrder[b.level]);
      const topIssues=issues.slice(0,3);
      const penalty=topIssues.reduce((sum,item)=>sum+(item.level==='alert'?16:item.level==='warn'?10:0),0);
      return {entries,groups,ladder,values,valueSpan,issues:topIssues,fixes,placement,score:Math.max(0,100-penalty),type};
    }

    function applyHierarchyRatios(){
      const roles=resolvedColorRoles();
      const groups=new Map();
      for(const swatch of state.palette){
        const role=roles.get(swatch)?.role||'secondary';
        groups.set(role,[...(groups.get(role)??[]),swatch]);
      }
      const sum=list=>list.reduce((total,swatch)=>total+(Number(swatch.ratio)||0),0);
      const core={main:55,secondary:25,accent:7};
      // Supporting roles keep their current share within expert limits; the flower core gets the rest.
      const limits={foliage:[10,20],bridge:[5,10],wrap:[0,15],ribbon:[0,5]};
      const shares=new Map();
      for(const [role,list] of groups){
        if(Object.hasOwn(core,role))continue;
        const [low,high]=limits[role]??[0,10];
        shares.set(role,clamp(sum(list),low,high));
      }
      const support=[...shares.values()].reduce((a,b)=>a+b,0);
      const present=Object.keys(core).filter(role=>groups.has(role));
      const coreWeight=present.reduce((total,role)=>total+core[role],0);
      for(const role of present)shares.set(role,(100-support)*core[role]/coreWeight);
      for(const [role,list] of groups){
        const total=sum(list);
        for(const swatch of list)swatch.ratio=shares.get(role)*(total?(Number(swatch.ratio)||0)/total:1/list.length);
      }
      state.palette.forEach(swatch=>swatch.ratio=Math.round(swatch.ratio));
      normalizeRatios();
      renderColorStudio();
      persist();
      showToast('Đã đưa tỷ lệ về thứ bậc chủ đạo – phụ – nhấn.','success');
    }
    function replaceHierarchyColor(swatch,hex){
      swatch.hex=hex;
      renderColorStudio();
      persist();
      showToast('Đã đổi màu thành '+hex+'.','success');
    }
    function addHierarchyBridge(hex,role='bridge'){
      if(state.palette.length>=10)return showToast('Tối đa 10 màu trong bảng phối.','error');
      state.palette.push({id:crypto.randomUUID(),hex,ratio:8,imgArea:0,locked:false,name:studioColorName(hex),colorRole:role});
      normalizeRatios();
      renderColorStudio();
      persist();
      showToast('Đã thêm '+hex+' làm '+colorRoleLabel(role).toLowerCase()+'.','success');
    }

    function hierarchyChip(hex){
      const chip=assessmentElement('i');
      chip.className='color-analysis-chip';
      chip.style.backgroundColor=hex;
      return chip;
    }
    function hierarchySection(title,lead){
      const section=assessmentElement('section');
      section.className='floral-report-section';
      section.append(assessmentElement('h4',title));
      if(lead)section.append(assessmentElement('p',lead));
      return section;
    }

    function renderFloralDesignReport(result){
      const host=assessmentNode('floralDesignReport');
      if(!host)return;
      const report=floralHierarchyReport(result);
      host.replaceChildren();
      if(!report.entries.length){
        host.append(assessmentElement('p','Đặt tỷ lệ lớn hơn 0 cho các màu để phân tích thiết kế.'));
        return;
      }
      const head=assessmentElement('div');
      head.className='floral-report-score';
      const score=assessmentElement('strong',report.score+'/100');
      const verdict=report.score>=80?'Bố cục màu hài hòa':report.score>=55?'Có thể tinh chỉnh nhẹ':'Cần cân lại tỷ lệ màu';
      const alerts=report.issues.filter(item=>item.level!=='info').length;
      head.append(score,assessmentElement('span',verdict+' · '+(alerts?alerts+' gợi ý điều chỉnh':'tỷ lệ hợp lý')+' · '+colorDesignTypes[report.type][0]));
      host.append(head);

      // Color masses
      const masses=hierarchySection('1. Cấu trúc mảng màu','Tỷ lệ từng vai trò so với khoảng chuẩn trong thiết kế hoa. Đổi vai trò ở mục 2 nếu ứng dụng gợi ý chưa đúng ý bạn.');
      const bar=assessmentElement('div');
      bar.className='color-stack';
      for(const group of report.groups)for(const entry of group.members){
        const piece=assessmentElement('div');
        piece.style.width=entry.ratio+'%';
        piece.style.backgroundColor=entry.hex;
        piece.title=group.label+' · '+entry.hex+' · '+hierarchyPercent(entry.ratio);
        bar.append(piece);
      }
      masses.append(bar);
      const table=assessmentElement('div');
      table.className='floral-report-masses';
      for(const group of report.groups){
        const row=assessmentElement('div');
        row.dataset.status=group.status;
        const name=assessmentElement('strong');
        group.members.forEach(entry=>name.append(hierarchyChip(entry.hex)));
        name.append(group.label);
        const status=group.status==='ok'?'Đạt':group.status==='low'?'Thấp':'Cao';
        row.append(name,
          assessmentElement('span',hierarchyPercent(group.total)+' · chuẩn '+group.low+'–'+group.high+'% · '+status),
          (()=>{const s=assessmentElement('span',(group.L>=70?'Sáng':group.L<40?'Trầm/Tối':'Trung bình')+' · '+(group.C>=42?'Rực rõ':group.C<16?'Dịu nhẹ':'Vừa phải'));s.title='L* '+Math.round(group.L)+' · C* '+Math.round(group.C);return s;})(),
          assessmentElement('small',group.why));
        table.append(row);
      }
      masses.append(table);
      host.append(masses);

      // Visual hierarchy
      const ladder=hierarchySection('2. Điểm hút mắt (Thứ bậc màu)','Thứ tự lý tưởng để bó/bình hoa có chiều sâu: màu nhấn hút mắt đầu tiên → màu chủ đạo giữ tông → màu phụ → lá & nền.');
      const levels=assessmentElement('ol');
      levels.className='floral-report-ladder';
      for(const [index,entry] of report.ladder.entries()){
        const item=assessmentElement('li');
        const label=assessmentElement('span');
        label.append(hierarchyChip(entry.hex),entry.hex+' · '+(colorRoleLabel(entry.roleKey)||'—'));
        const meter=assessmentElement('i');
        meter.className='floral-report-meter';
        const fill=assessmentElement('b');
        fill.style.width=entry.pull+'%';
        fill.style.backgroundColor=entry.hex;
        meter.append(fill);
        const level=index===0?'Mắt nhìn đầu tiên (Tiêu điểm)':index<3?'Điểm phụ hỗ trợ':'Màu nền & lá';
        const lvlEl=assessmentElement('small',level);
        lvlEl.title='Sức hút '+entry.pull+'/100 · trọng lượng '+hierarchyPercent(entry.weightShare);
        item.append(label,meter,lvlEl);
        levels.append(item);
      }
      ladder.append(levels);
      const {values}=report;
      const structure=assessmentElement('p');
      structure.className='floral-report-values';
      const toneMain=values.dark>=55?'Thiên trầm/tối':values.light>=55?'Thiên sáng nhẹ':'Cân bằng sáng – tối';
      const contrastLabel=report.valueSpan>=45?'Mạnh (có chiều sâu)':report.valueSpan>=25?'Vừa phải':'Nhẹ (ít chênh sáng)';
      structure.textContent='Tông tổng thể: '+toneMain+' · Tương phản sáng–tối: '+contrastLabel+' · Sắc ấm '+hierarchyPercent(values.warm)+', lạnh '+hierarchyPercent(values.cool)+', trung tính '+hierarchyPercent(values.neutral)+'.';
      ladder.append(structure);
      host.append(ladder);

      // Diagnosis
      const diagnosis=hierarchySection('3. Nhận xét & Gợi ý theo phong cách');
      if(report.issues.length){
        const list=assessmentElement('ul');
        list.className='floral-report-issues';
        for(const item of report.issues){
          const li=assessmentElement('li');
          li.dataset.level=item.level;
          li.append(assessmentElement('strong',item.title),assessmentElement('span',item.text));
          list.append(li);
        }
        diagnosis.append(list);
      }else diagnosis.append(assessmentElement('p','Mảng màu, tiêu điểm và cấu trúc sáng – tối đều đạt. Giữ nguyên tỷ lệ khi chọn hoa thật.'));
      host.append(diagnosis);

      // Corrections
      if(report.fixes.length){
        const fixes=hierarchySection('4. Chỉnh sửa thiết kế qua màu sắc','Mỗi đề xuất thay đổi bảng phối ở mục 2; bạn có thể chỉnh tiếp hoặc lưu lại sau.');
        const list=assessmentElement('ul');
        list.className='floral-report-fixes';
        for(const fix of report.fixes){
          const li=assessmentElement('li');
          const body=assessmentElement('div');
          const title=assessmentElement('strong',fix.title);
          if(fix.from)title.prepend(hierarchyChip(fix.from));
          if(fix.to)title.prepend(hierarchyChip(fix.to));
          body.append(title,assessmentElement('span',fix.text));
          li.append(body);
          if(fix.action&&fix.run){
            const button=assessmentElement('button',fix.action);
            button.type='button';
            button.onclick=fix.run;
            li.append(button);
          }
          list.append(li);
        }
        fixes.append(list);
        host.append(fixes);
      }

      const place=hierarchySection('5. Bố trí màu trên tác phẩm');
      const list=assessmentElement('dl');
      list.className='floral-report-placement';
      for(const [title,text] of report.placement)list.append(assessmentElement('dt',title),assessmentElement('dd',text));
      place.append(list);
      host.append(place);
    }

    function floralReportHtml(result){
      const report=floralHierarchyReport(result);
      if(!report.entries.length)return '';
      const esc=escapeColorReportText;
      return '<h2>Phân tích thiết kế màu · '+esc(colorDesignTypes[report.type][0])+' · '+report.score+'/100</h2>'+
        '<h3>Cấu trúc mảng màu</h3><ul>'+report.groups.map(group=>'<li>'+esc(group.label+': '+group.members.map(e=>e.hex).join(', ')+' · '+
          Math.round(group.total)+'% (chuẩn '+group.low+'–'+group.high+'%)')+'</li>').join('')+'</ul>'+
        '<h3>Thứ bậc thị giác</h3><ol>'+report.ladder.map(entry=>'<li>'+esc(entry.hex+' · '+(colorRoleLabel(entry.roleKey)||'—')+' · sức hút '+entry.pull)+'</li>').join('')+'</ol>'+
        '<h3>Kiểm soát thứ bậc</h3><ul>'+report.issues.map(item=>'<li><strong>'+esc(item.title)+'</strong> — '+esc(item.text)+'</li>').join('')+'</ul>'+
        (report.fixes.length?'<h3>Chỉnh sửa qua màu sắc</h3><ul>'+report.fixes.map(fix=>'<li><strong>'+esc(fix.title)+'</strong> — '+esc(fix.text)+'</li>').join('')+'</ul>':'')+
        '<h3>Bố trí màu</h3><ul>'+report.placement.map(([title,text])=>'<li><strong>'+esc(title)+'</strong>: '+esc(text)+'</li>').join('')+'</ul>';
    }
