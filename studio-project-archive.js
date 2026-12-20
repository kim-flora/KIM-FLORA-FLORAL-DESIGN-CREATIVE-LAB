    // ==================== MODULE 6: PROJECT ARCHIVE ====================
    const projectElement = id => document.getElementById(id);
    const projectSearch = projectElement('projectSearch');
    const projectSourceFilter = projectElement('projectSourceFilter');
    let projectFormValues;

    // A separate working copy keeps the shared Moodboard intact.
    let sampleBoard=null, sampleDirty=false;
    const boardState=()=>sampleBoard || state;
    function saveBoardEdit(){
      if(!sampleBoard)return persist();
      sampleDirty=true;
      projectElement('sampleStatus').textContent='Đã chỉnh · Chưa lưu';
    }
    function pomegranateStudy(){
      const colors=['#86142C','#F5EDE0','#304C3F','#59152B','#BB3538'];
      const palette=colors.map((hex,i)=>({hex,id:'ruby-'+i,name:['Đỏ nhung','Trắng ngà','Xanh thông','Đỏ rượu','Đỏ quả mọng'][i],ratio:[35,25,20,15,5][i],locked:false}));
      const items=[
        {type:'image',src:'/sac-luu.svg',x:20,y:22,w:430,h:530},
        {type:'text',text:'KIM FLORA    /    NGHIÊN CỨU BÌNH HOA    •    01',fontSize:15,color:'#805341',x:484,y:34,w:540,h:34},
        {type:'text',text:'Sắc Lựu',fontSize:48,color:'#78152A',x:484,y:74,w:540,h:78},
        {type:'text',text:'Bình hoa mùa lễ hội  ·  Phác thảo từ ảnh tham chiếu',fontSize:18,color:'#344E41',x:484,y:159,w:540,h:44},
        {type:'palette',colors,x:484,y:214,w:540,h:78},
        {type:'note',x:484,y:316,w:262,h:126,bg:'#F4E5DD',text:'HOA & QUẢ\nHồng môn vươn cao bên trái.\nDồn thược dược đỏ bên phải.\nĐặt nửa quả lựu ở gần tâm, xen hoa ly trắng để tách mảng đỏ.'},
        {type:'note',x:762,y:316,w:262,h:126,bg:'#E4ECE2',text:'ĐƯỜNG NÉT\nXòe lá thông theo chiều ngang.\nĐể dền đỏ rủ xuống bên trái.\nBuộc nơ lụa bên phải, thả đuôi nơ chạm mặt bàn.'},
        {type:'note',x:484,y:464,w:540,h:88,bg:'#F0EBDD',text:'TỶ LỆ MÀU GỢI Ý  ·  Theo diện tích nhìn thấy\nĐỏ nhung 35%   /   Trắng ngà 25%   /   Xanh thông 20%\nĐỏ rượu 15%   /   Đỏ quả mọng 5%'}
      ];
      return {projectName:'Sắc Lựu – Bình hoa mùa lễ hội',palette,moodboardItems:items.map((v,i)=>({...v,id:'ruby-item-'+i,z:i+1,rotate:0}))};
    }
    function showStudy(record){
      if(sampleDirty&&!confirm('Bỏ các thay đổi chưa lưu trên bảng mẫu?'))return;
      sampleBoard=record===null?null:record?structuredClone(record.studyBoard):pomegranateStudy();
      sampleDirty=false;
      selectedMbId=null;
      const bar=projectElement('studyBar');
      bar.hidden=!sampleBoard;
      projectElement('sampleStatus').textContent=record?'Đã mở phiên bản':'Bản mẫu riêng';
      document.querySelector('[data-tab="moodboard"]').click();
      mbZoom=sampleBoard?Math.min(1,mbViewport.clientWidth/1050):1;
      mbPanX=mbPanY=0;
      updateMbTransform();
      if(!sampleBoard&&location.hash==='#sac-luu')history.replaceState(null,'','#moodboard');
    }
    function saveStudy(){
      const board=structuredClone(sampleBoard);
      const record={id:'prj-'+crypto.randomUUID(),name:board.projectName,client:'Mẫu thiết kế · Lễ hội',
        updatedAt:new Date().toLocaleString('vi-VN'),palette:board.palette,studyBoard:board,
        brief:board.moodboardItems.filter(i=>i.type==='note').map(i=>i.text).join('\n')};
      const next={...state,savedProjects:[record,...state.savedProjects]};
      try{safeSave(next);}catch{return;}
      state=next;
      sampleDirty=false;
      projectElement('sampleStatus').textContent='Đã lưu trong Dự án';
      renderProjectList();
      showToast('Đã lưu Sắc Lựu cùng Moodboard riêng.','success');
    }
    projectElement('openStudy').onclick=()=>showStudy();
    projectElement('saveStudy').onclick=saveStudy;
    projectElement('exitStudy').onclick=()=>showStudy(null);
    projectElement('studyPhoto').onchange=async event=>{
      const file=event.target.files[0], board=sampleBoard;
      event.target.value='';
      if(!file||!board)return;
      try{
        const bitmap=await createImageBitmap(file);
        const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
        canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
        bitmap.close();
        if(board!==sampleBoard)return;
        let target=board.moodboardItems.find(i=>i.id==='ruby-item-0');
        if(!target){target=pomegranateStudy().moodboardItems[0];board.moodboardItems.push(target);}
        target.src=canvas.toDataURL('image/jpeg',.88);
        saveBoardEdit();renderMoodboard();
      }catch{showToast('Không đọc được ảnh. Hãy chọn JPG hoặc PNG.','error');}
    };
    const openStudyLink=()=>{if(location.hash==='#sac-luu' && gate.hidden && !sampleBoard)showStudy();};
    window.addEventListener('studio:ready',()=>queueMicrotask(openStudyLink));
    window.addEventListener('hashchange',openStudyLink);
    function saveFullProject() {
      if(sampleBoard && !projectElement('tab-moodboard').classList.contains('hidden'))return saveStudy();
      const previous = state;
      const name = projectElement('projNameInput').value.trim() || 'Dự án Kim Flora';
      const client = projectElement('projClientInput').value.trim();
      const brief = projectElement('projBriefInput').value.trim();
      const project = {
        id: 'prj-' + crypto.randomUUID(),
        name, client, brief,
        updatedAt: new Date().toLocaleString('vi-VN'),
        palette: structuredClone(state.palette),
        recipe: structuredClone(state.recipe),
        compAnnotations: structuredClone(state.compAnnotations)
      };
      state = {
        ...state, projectName: name, projectClient: client, projectBrief: brief,
        savedProjects: [project, ...state.savedProjects]
      };
      try {
        persist();
      } catch {
        state = previous;
        return;
      }
      projectSearch.value = '';
      projectSourceFilter.value = 'all';
      renderProjectsArchive();
      showToast('Đã lưu phiên bản dự án.', 'success');
    }

    projectElement('btnQuickSaveProject').onclick = saveFullProject;
    projectElement('btnSaveFullProject').onclick = saveFullProject;

    function projectNode(tag, text, className) {
      const node = document.createElement(tag);
      if (text) node.textContent = text;
      if (className) node.className = className;
      return node;
    }

    function describeProject(record, legacy) {
      return {
        record, legacy,
        name: legacy ? record.title : record.name || 'Dự án chưa đặt tên',
        client: legacy ? record.occasion : record.client,
        date: record.updatedAt || '',
        note: legacy ? record.notes : record.brief,
        materials: legacy ? record.materials : '',
        palette: legacy ? record.colors : (Array.isArray(record.palette) ? record.palette.map(color => color?.hex) : [])
      };
    }

    function viewProjectDetails(project) {
      projectElement('projectDetailsTitle').textContent = project.name;
      projectElement('projectDetailsMeta').textContent = [project.client, project.date].filter(Boolean).join(' · ');
      const fields = projectElement('projectDetailsFields');
      fields.replaceChildren();
      for (const [label, value] of [
        ['Ghi chú', project.note],
        ['Vật liệu', project.materials],
        ['Màu sắc', Array.isArray(project.palette) && project.palette.join(' · ')],
        ['Công thức', project.record.recipe?.name]
      ]) {
        if (typeof value !== 'string' || !value.trim()) continue;
        fields.append(projectNode('dt', label), projectNode('dd', value));
      }
      if (!fields.childElementCount) fields.append(projectNode('dt', 'Hồ sơ chưa có ghi chú chi tiết.'));
      projectElement('projectDetails').showModal();
    }

    function openSavedProject(project) {
      const {record} = project;
      if(sampleBoard){showStudy(null);if(sampleBoard)return;document.querySelector('[data-tab="projects"]').click();}
      state.projectName = project.name;
      state.projectClient = project.client ?? '';
      state.projectBrief = project.note ?? '';
      state.palette = structuredClone(record.palette ?? state.palette);
      state.recipe = structuredClone(applyDefaults(DEFAULT_STATE.recipe, record.recipe ?? state.recipe));
      state.compAnnotations = structuredClone(record.compAnnotations ?? []);
      projectFormValues = undefined;
      renderProjectsArchive();
      renderColorStudio();
      renderRecipe();
      renderCompCanvas();
      showToast('Đã mở dự án “' + project.name + '”.', 'success');
    }

    function projectSearchText(text) {
      return String(text ?? '').toLocaleLowerCase('vi').normalize('NFD')
        .replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
    }

    function renderProjectList() {
      const list = projectElement('savedProjectsGrid');
      const notice = projectElement('projectListMessage');
      list.replaceChildren();
      const projects = (state.savedProjects ?? []).filter(Boolean).map(record => describeProject(record, false));
      let legacyError = false;
      try {
        const legacy = JSON.parse(localStorage.getItem('kim-flora-lab-projects-v1') ?? '[]');
        if (!Array.isArray(legacy)) throw new Error();
        for (const record of legacy) {
          if (typeof record?.id === 'string' && typeof record.title === 'string') projects.push(describeProject(record, true));
        }
      } catch {
        legacyError = true;
      }
      const terms = projectSearchText(projectSearch.value).split(/\s+/).filter(Boolean);
      const source = projectSourceFilter.value;
      const results = projects.filter(project => {
        if (source !== 'all' && project.legacy !== (source === 'legacy')) return false;
        const text = projectSearchText([project.name, project.client, project.note, project.materials].join(' '));
        return terms.every(term => text.includes(term));
      });
      projectElement('projectResultCount').textContent = results.length + ' hồ sơ';
      notice.textContent = legacyError ? 'Chưa đọc được hồ sơ từ kho cũ.'
        : projects.length ? 'Không tìm thấy hồ sơ phù hợp.' : 'Chưa có hồ sơ. Lưu phiên bản đầu tiên từ dự án đang làm.';
      notice.hidden = !legacyError && results.length > 0;
      for (const project of results) {
        const row = projectNode('li', '', 'project-record');
        const content = projectNode('div');
        const meta = [project.client, project.date, project.legacy && 'Kho cũ'].filter(Boolean).join(' · ');
        content.append(projectNode('h4', project.name, 'project-record-title'));
        if (meta) content.append(projectNode('p', meta, 'project-record-meta'));
        const colors = Array.isArray(project.palette)
          ? project.palette.filter(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)).slice(0, 10) : [];
        if (colors.length) {
          const swatches = projectNode('div', '', 'project-swatches');
          swatches.setAttribute('aria-hidden', 'true');
          for (const color of colors) {
            const swatch = projectNode('span');
            swatch.style.backgroundColor = color;
            swatches.append(swatch);
          }
          content.append(swatches);
        }
        const actions = projectNode('div', '', 'project-record-actions');
        const details = projectNode('button', 'Chi tiết', 'project-secondary');
        details.type = 'button';
        details.setAttribute('aria-label', 'Chi tiết ' + project.name);
        details.onclick = () => viewProjectDetails(project);
        actions.append(details);
        if (!project.legacy) {
          const open = projectNode('button', 'Mở dự án', 'project-primary');
          open.type = 'button';
          open.setAttribute('aria-label', 'Mở dự án ' + project.name);
          open.onclick = () => project.record.studyBoard ? showStudy(project.record) : openSavedProject(project);
          actions.append(open);
        }
        row.append(content, actions);
        list.append(row);
      }
    }

    function renderProjectsArchive() {
      if (state.projectName === 'BST Thu Đất – Tiệc Cưới Thảo Điền' && !(state.savedProjects || []).some(p => p.name === state.projectName)) {
        state.projectName = '';
      }
      const hasProj = Boolean(state.projectName && state.projectName.trim());
      const badge = projectElement('activeProjectBadge');
      if (badge) {
        badge.classList.toggle('hidden', !hasProj);
        badge.classList.toggle('lg:inline-flex', hasProj);
      }
      projectElement('activeProjectName').textContent = hasProj ? 'Dự án: ' + state.projectName : '';
      const values = [state.projectName, state.projectClient, state.projectBrief];
      if (!projectFormValues || values.some((value, index) => value !== projectFormValues[index])) {
        ['projNameInput', 'projClientInput', 'projBriefInput'].forEach((id, index) => {
          projectElement(id).value = values[index] ?? '';
        });
        projectFormValues = values;
      }
      renderProjectList();
      renderApprovalLibrary();
    }

    projectSearch.oninput = renderProjectList;
    projectSourceFilter.onchange = renderProjectList;
    window.addEventListener('storage', event => {
      if (event.key === 'kim-flora-lab-projects-v1' || event.key === null) renderProjectList();
    });

    function closeProjectDataMenu() {
      projectElement('openProjectBackups').closest('details').open = false;
    }

    projectElement('openProjectBackups').onclick = () => {
      closeProjectDataMenu();
      projectElement('openContentBackups').click();
    };
    projectElement('btnBackupAllJson').onclick = () => {
      closeProjectDataMenu();
      downloadFile('kim_flora_backup.json', JSON.stringify(state, null, 2), 'application/json');
      showToast('Đã tải bản sao Studio.', 'success');
    };
    projectElement('btnRestoreJson').onclick = () => {
      closeProjectDataMenu();
      projectElement('restoreJsonInput').click();
    };
    projectElement('restoreJsonInput').onchange = async event => {
      const input = event.currentTarget;
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error();
        const restored = applyDefaults(DEFAULT_STATE, parsed);
        if (![restored.savedProjects, restored.savedColorRecipes, restored.palette, restored.inventory].every(Array.isArray)) throw new Error();
        const previous = state;
        state = restored;
        try {
          persist();
        } catch {
          state = previous;
          return;
        }
        projectFormValues = undefined;
        renderColorStudio();
        renderInventory();
        renderRecipe();
        renderProjectsArchive();
        showToast('Đã khôi phục dữ liệu Studio.', 'success');
      } catch {
        showToast('Không đọc được bản sao Studio từ tệp này.', 'error');
      }
    };

