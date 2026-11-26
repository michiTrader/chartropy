export function positionToolbar(rail, container, handle, onPlacement) {
  const positions = ['side','above','floating'];
  let origin={x:12,y:64};
  let drag, activePlacement;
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
    container.dataset.tools=placement;
    if (placement==='floating') place(origin.x,origin.y);
    onPlacement?.(placement);
  }
  handle.onpointerdown=event=>{
    if (event.button!==0) return;
    const bounds=container.getBoundingClientRect();
    const box=rail.getBoundingClientRect();
    origin={x:box.left-bounds.left,y:box.top-bounds.top};
    drag={x:event.clientX-origin.x,y:event.clientY-origin.y};
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove=event=>{
    if (!drag) return;
    set('floating');
    place(event.clientX-drag.x,event.clientY-drag.y);
  };
  handle.onlostpointercapture=()=>{drag=null;};
  handle.onkeydown=event=>{
    const offset={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
    if (!offset) return;
    event.preventDefault();
    set('floating');
    place(origin.x+offset[0],origin.y+offset[1]);
  };
  new ResizeObserver(()=>{
    if (activePlacement==='floating' && !rail.hidden) place(origin.x,origin.y);
  }).observe(container);
  return set;
}
