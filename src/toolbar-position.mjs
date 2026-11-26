export function positionToolbar(rail,container,handle,onPlacement,{dock='side',initial,onPosition}={}) {
  const positions = ['side','above','floating'];
  let origin={x:12,y:64};
  let drag,activePlacement,lastTap;
  function place(x,y) {
    const maxX=Math.max(0,container.clientWidth-rail.offsetWidth);
    const maxY=Math.max(0,container.clientHeight-rail.offsetHeight);
    origin={x:Math.max(0,Math.min(x,maxX)),y:Math.max(0,Math.min(y,maxY))};
    rail.style.left=origin.x+'px';
    rail.style.top=origin.y+'px';
  }
  function set(placement) {
    if (!positions.includes(placement)) return;
    activePlacement=placement;
    rail.dataset.placement=placement;
    if (onPlacement) container.dataset.tools=placement;
    if (placement==='floating') place(origin.x,origin.y);
    onPlacement?.(placement);
    onPosition?.(placement==='above');
  }
  handle.onpointerdown=event=>{
    if (event.button!==0) return;
    const bounds=container.getBoundingClientRect();
    const box=rail.getBoundingClientRect();
    origin={x:box.left-bounds.left,y:box.top-bounds.top};
    drag={x:event.clientX-origin.x,y:event.clientY-origin.y,clientX:event.clientX,clientY:event.clientY,moved:false};
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove=event=>{
    if (!drag || Math.hypot(event.clientX-drag.clientX,event.clientY-drag.clientY)<5 && !drag.moved) return;
    drag.moved=true;
    lastTap=null;
    if (activePlacement!=='floating') set('floating');
    place(event.clientX-drag.x,event.clientY-drag.y);
  };
  handle.onpointerup=event=>{
    if (!drag?.moved) {
      const now=performance.now();
      if (lastTap && now-lastTap.time<420 && Math.hypot(lastTap.x-event.clientX,lastTap.y-event.clientY)<24) {
        set(activePlacement==='floating'?dock:'floating');lastTap=null;
      } else lastTap={time:now,x:event.clientX,y:event.clientY};
    }
    drag=null;
  };
  handle.onlostpointercapture=()=>{drag=null;};
  handle.onkeydown=event=>{
    if (event.key==='Enter' || event.key===' ') {
      event.preventDefault();set(activePlacement==='floating'?dock:'floating');return;
    }
    const offset={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
    if (!offset) return;
    event.preventDefault();
    set('floating');
    place(origin.x+offset[0],origin.y+offset[1]);
  };
  new ResizeObserver(()=>{
    if (activePlacement==='floating' && !rail.hidden) place(origin.x,origin.y);
  }).observe(container);
  if (initial) set(initial);
  return set;
}
