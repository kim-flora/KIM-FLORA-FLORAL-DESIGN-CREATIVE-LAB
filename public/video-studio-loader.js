// Loads Video Studio only when its tab is opened, so login and the other
// modules never download the video editor.
(()=>{
  const button=document.querySelector('#mainNav [data-tab="video"]');
  const panel=document.getElementById('tab-video');
  if(!button||!panel)return;
  let app=null,loading=null;
  function open(){
    loading??=(async()=>{
      const css=document.createElement('link');css.rel='stylesheet';css.href='/video-studio/video-studio.css';document.head.append(css);
      // Handwriting fonts (Vietnamese subsets) for the doodle / handwriting templates.
      const fonts=document.createElement('link');fonts.rel='stylesheet';fonts.href='https://fonts.googleapis.com/css2?family=Dancing+Script:wght@500;700&family=Patrick+Hand&display=swap';document.head.append(fonts);
      panel.innerHTML='<p style="padding:24px;color:#5F6B64">Đang mở Chỉnh sửa video…</p>';
      try{const {mount}=await import('/video-studio/app.js');app=await mount(panel);}
      catch(error){loading=null;panel.innerHTML='';const p=document.createElement('p');p.style.cssText='padding:24px;color:#b91c1c';p.textContent='Không mở được Chỉnh sửa video: '+error.message;panel.append(p);}
    })();
    return loading;
  }
  button.addEventListener('click',open);
  // Pause playback when another module opens.
  for(const other of document.querySelectorAll('#mainNav [data-tab]'))if(other!==button)other.addEventListener('click',()=>app?.pause());
  // Finish pending saves before logging out.
  window.addEventListener('studio:before-logout',event=>{if(app)event.detail?.push(app.flush());});
})();
