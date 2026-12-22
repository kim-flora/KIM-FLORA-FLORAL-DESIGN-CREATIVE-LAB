    // Floral design report: color masses, visual hierarchy, value/temperature structure
    // and style suggestions, built on the role allocation of each swatch.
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
    const hierarchyPercent=value=>Math.round(value)+'%';

    function floralHierarchyReport(result){
      const entries=result.entries.filter(entry=>entry.ratio>0);
      const type=currentColorDesignType();
      if(!entries.length)return {entries:[],groups:[],ladder:[],values:null,issues:[],score:null,type};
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
      const issues=[];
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

      const rankOrder={alert:0,warn:1,info:2};
      issues.sort((a,b)=>rankOrder[a.level]-rankOrder[b.level]);
      const topIssues=issues.slice(0,3);
      const penalty=topIssues.reduce((sum,item)=>sum+(item.level==='alert'?16:item.level==='warn'?10:0),0);
      return {entries,groups,ladder,values,valueSpan,issues:topIssues,score:Math.max(0,100-penalty),type};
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

    // Colour alone cannot tell flowers from leaves, wrapping paper or ribbon: green
    // flowers read as foliage and a large mint wrap reads as the main flower. Advice
    // built on guessed roles is often wrong, so it waits until the florist names
    // every colour that covers a noticeable share.
    function unconfirmedColorRoles(){
      return state.palette.filter(swatch=>colorRoleHex(swatch.hex)&&(Number(swatch.ratio)||0)>=5&&!colorRoleKnown(swatch.colorRole));
    }
    function renderFloralDesignReport(result){
      const host=assessmentNode('floralDesignReport');
      if(!host)return;
      host.replaceChildren();
      const open=unconfirmedColorRoles();
      if(open.length){
        const note=assessmentElement('div');
        note.className='floral-report-pending';
        const lead=assessmentElement('p','Chọn vai trò cho '+open.length+' màu ở mục 2 (hoa chính, hoa phụ, lá, giấy gói, nơ…) để xem nhận xét. Web không tự phân biệt được hoa, lá hay giấy gói chỉ bằng màu.');
        const chips=assessmentElement('p');
        open.forEach(swatch=>chips.append(hierarchyChip(swatch.hex),swatch.hex+'  '));
        note.append(lead,chips);
        host.append(note);
        return;
      }
      const report=floralHierarchyReport(result);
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

      const summary=hierarchySection('Tỷ lệ, điểm hút mắt và phong cách');
      host.append(summary);
      const bar=assessmentElement('div');
      bar.className='color-stack';
      for(const group of report.groups)for(const entry of group.members){
        const piece=assessmentElement('div');
        piece.style.width=entry.ratio+'%';
        piece.style.backgroundColor=entry.hex;
        piece.title=group.label+' · '+entry.hex+' · '+hierarchyPercent(entry.ratio);
        bar.append(piece);
      }
      const roles=assessmentElement('div');
      roles.className='color-summary-roles';
      for(const group of report.groups){
        const row=assessmentElement('div');
        const name=assessmentElement('strong');
        group.members.forEach(entry=>name.append(hierarchyChip(entry.hex)));
        name.append(group.label);
        const status=group.status==='ok'?'Đạt':group.status==='low'?'Thấp':'Cao';
        const amount=assessmentElement('span',hierarchyPercent(group.total)+' · '+status);
        amount.dataset.status=group.status;
        row.append(name,amount,assessmentElement('small','Tham khảo '+group.low+'–'+group.high+'%'));
        roles.append(row);
      }
      summary.append(bar,roles);
      const focus=assessmentElement('p','Thu hút ánh nhìn trước: ');
      report.ladder.slice(0,3).forEach((entry,i)=>{
        if(i)focus.append(' → ');
        focus.append(hierarchyChip(entry.hex),entry.hex+' ('+(colorRoleLabel(entry.roleKey)||'Khác')+')');
      });
      const v=report.values;
      const tone=v.dark>=55?'Thiên tối':v.light>=55?'Thiên sáng':'Cân bằng sáng tối';
      summary.append(focus,assessmentElement('p',tone+' · Ấm '+hierarchyPercent(v.warm)+' · Lạnh '+hierarchyPercent(v.cool)+' · Trung tính '+hierarchyPercent(v.neutral)));
      if(report.issues.length){
        const list=assessmentElement('ul');
        list.className='floral-report-issues';
        for(const item of report.issues){
          const li=assessmentElement('li');
          li.dataset.level=item.level;
          li.append(assessmentElement('strong',item.title),assessmentElement('span',item.text));
          list.append(li);
        }
        summary.append(list);
      }else summary.append(assessmentElement('p','Mảng màu, tiêu điểm và cấu trúc sáng – tối đều đạt. Giữ nguyên tỷ lệ khi chọn hoa thật.'));


    }

    function floralReportHtml(result){
      const report=floralHierarchyReport(result);
      if(!report.entries.length)return '';
      const esc=escapeColorReportText;
      return '<h2>Phân tích thiết kế màu · '+esc(colorDesignTypes[report.type][0])+' · '+report.score+'/100</h2>'+
        '<p>'+report.groups.map(g=>esc(g.label+' '+hierarchyPercent(g.total))).join(' · ')+'</p>'+
        '<p>Thu hút ánh nhìn trước: '+report.ladder.slice(0,3).map(e=>esc(e.hex)).join(' → ')+'</p>'+
        '<ul>'+report.issues.map(item=>'<li><strong>'+esc(item.title)+'</strong> — '+esc(item.text)+'</li>').join('')+'</ul>';
    }
