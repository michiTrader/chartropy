export function watchToolbarScroll(viewport, rail) {
  function update() {
    const vertical=(rail.dataset.scrollAxis ?? rail.dataset.orientation)==='vertical';
    const position=vertical ? viewport.scrollTop : viewport.scrollLeft;
    const total=vertical ? viewport.scrollHeight-viewport.clientHeight : viewport.scrollWidth-viewport.clientWidth;
    viewport.toggleAttribute('data-can-scroll-back',position>1);
    viewport.toggleAttribute('data-can-scroll-forward',position<total-1);
  }
  viewport.addEventListener('scroll',update,{passive:true});
  const observer=new ResizeObserver(update);
  observer.observe(viewport);
  return update;
}

function afterPointerClick(event, action) {
  const {clientX,clientY,pointerType}=event;
  const owner=event.currentTarget.ownerDocument;
  let timer;
  function finish() {
    clearTimeout(timer);
    owner.removeEventListener('click',consume,true);
    action();
  }
  function consume(click) {
    if (!click.detail || (click.pointerType && click.pointerType!==pointerType) ||
        Math.hypot(click.clientX-clientX,click.clientY-clientY)>24) return;
    click.preventDefault();
    click.stopImmediatePropagation();
    queueMicrotask(finish);
  }
  owner.addEventListener('click',consume,true);
  timer=setTimeout(finish,360);
}

export function positionToolbar(rail,container,handle,onPlacement,{dock='side',initial,onPosition}={}) {
  const positions = ['side','above','floating'];
  let origin={x:12,y:64};
  let drag,activePlacement,lastTap;
  let dockPlacement=dock;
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
    if (placement!=='floating') dockPlacement=placement;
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
    if (drag) return;
    drag={x:event.clientX-origin.x,y:event.clientY-origin.y,clientX:event.clientX,clientY:event.clientY,pointer:event.pointerId,moved:false};
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove=event=>{
    if (drag?.pointer!==event.pointerId || (!drag.moved && Math.hypot(event.clientX-drag.clientX,event.clientY-drag.clientY)<5)) return;
    drag.moved=true;
    lastTap=null;
    if (activePlacement!=='floating') set('floating');
    place(event.clientX-drag.x,event.clientY-drag.y);
  };
  handle.onpointerup=event=>{
    if (drag?.pointer!==event.pointerId) return;
    if (drag.moved) afterPointerClick(event,()=>{});
    else {
      const now=performance.now();
      if (lastTap?.type===event.pointerType && now-lastTap.time<420 &&
          Math.hypot(lastTap.x-event.clientX,lastTap.y-event.clientY)<24) {
        const next=activePlacement==='floating' ? dockPlacement : 'floating';
        afterPointerClick(event,()=>set(next));
        lastTap=null;
      } else lastTap={time:now,x:event.clientX,y:event.clientY,type:event.pointerType};
    }
    drag=null;
  };
  handle.onlostpointercapture=event=>{if (drag?.pointer===event.pointerId) drag=null;};
  handle.onkeydown=event=>{
    if (event.key==='Enter' || event.key===' ') {
      event.preventDefault();set(activePlacement==='floating'?dockPlacement:'floating');return;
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
