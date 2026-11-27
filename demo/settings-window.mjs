let active;

export function settingsWindow(dialog,{accept,discard,acceptOnClose=false}) {
  const header=dialog.querySelector('header');
  let drag;
  function place(x,y) {
    const viewport=window.visualViewport;
    const left=viewport?.offsetLeft ?? 0, top=viewport?.offsetTop ?? 0;
    const width=viewport?.width ?? innerWidth, height=viewport?.height ?? innerHeight;
    dialog.style.left=Math.max(left,Math.min(x,left+width-dialog.offsetWidth))+'px';
    dialog.style.top=Math.max(top,Math.min(y,top+height-Math.min(height,dialog.offsetHeight)))+'px';
    dialog.dataset.moved='true';
    dialog.dispatchEvent(new Event('settingsmove'));
  }
  function finish(save) {
    if (active!==windowState) return true;
    if (save && accept()===false) return false;
    active=null;
    if (!save) discard();
    dialog.close();
    return true;
  }
  const windowState={
    open() {
      if (active && active!==windowState && !active.accept()) return false;
      active=windowState;
      if (!dialog.open) dialog.show();
      if (dialog.dataset.moved) place(dialog.offsetLeft,dialog.offsetTop);
      return true;
    },
    accept:()=>finish(true),cancel:()=>finish(false)
  };
  dialog.querySelector('[data-settings-ok]').onclick=windowState.accept;
  dialog.querySelectorAll('[data-settings-cancel]').forEach(button=>{button.onclick=windowState.cancel;});
  dialog.addEventListener('close',()=>{
    if (dialog.open || active!==windowState) return;
    active=null;
    if (acceptOnClose) accept();
    else discard();
  });
  document.addEventListener('pointerdown',event=>{
    if (active!==windowState || !dialog.open || dialog.contains(event.target) ||
        event.target.closest('dialog[open]') || document.querySelector('dialog:modal')) return;
    windowState.accept();
  },true);
  document.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || active!==windowState || !dialog.open ||
        document.querySelector('dialog:modal,:popover-open')) return;
    event.preventDefault();
    windowState.cancel();
  });
  header.addEventListener('pointerdown',event=>{
    if (event.button!==0 || event.target.closest('button')) return;
    event.preventDefault();
    const {left,top}=dialog.getBoundingClientRect();
    drag={id:event.pointerId,x:event.clientX-left,y:event.clientY-top};
    header.setPointerCapture(event.pointerId);
  });
  header.addEventListener('pointermove',event=>{
    if (drag?.id===event.pointerId) place(event.clientX-drag.x,event.clientY-drag.y);
  });
  header.addEventListener('pointerup',event=>{
    if (header.hasPointerCapture(event.pointerId)) header.releasePointerCapture(event.pointerId);
    drag=null;
  });
  header.addEventListener('lostpointercapture',()=>{drag=null;});
  function fit() {if (dialog.open && dialog.dataset.moved) place(dialog.offsetLeft,dialog.offsetTop);}
  window.addEventListener('resize',fit);
  window.visualViewport?.addEventListener('resize',fit);
  return windowState;
}
