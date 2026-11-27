import {widgetAt} from '../src/layers.mjs';
import {selectionDefaults} from '../src/selection-effects.mjs';

function floatingWindow(layer, content, bounds) {
  const frame = document.createElement('div');
  const handle = document.createElement('header');
  frame.className = 'chart-window';
  handle.textContent = layer.name;
  const resize=document.createElement('button');
  resize.className='window-resize';
  resize.type='button';resize.textContent='↘';
  resize.title='Cambiar tamaño · También con las flechas';
  resize.setAttribute('aria-label','Cambiar tamaño de '+layer.name);
  frame.append(handle, content, resize);
  const clamp=(value,min,max)=>Math.min(Math.max(value,min),Math.max(min,max));
  const place=(x,y)=>{
    Object.assign(frame.style,{right:'auto',bottom:'auto',
      left:clamp(x,0,bounds.clientWidth-frame.offsetWidth)+'px',
      top:clamp(y,0,bounds.clientHeight-frame.offsetHeight)+'px'});
  };
  const size=(width,height)=>{
    Object.assign(frame.style,{maxWidth:'none',
      width:clamp(width,100,bounds.clientWidth-frame.offsetLeft)+'px',
      height:clamp(height,55,bounds.clientHeight-frame.offsetTop)+'px'});
  };
  let origin;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    origin = {x: event.clientX - frame.offsetLeft, y: event.clientY - frame.offsetTop};
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (!origin) return;
    place(event.clientX-origin.x,event.clientY-origin.y);
  });
  handle.addEventListener('lostpointercapture', () => { origin = undefined; });
  let start;
  resize.onpointerdown=event=>{
    if (event.button!==0) return;
    place(frame.offsetLeft,frame.offsetTop);
    start={x:event.clientX,y:event.clientY,width:frame.offsetWidth,height:frame.offsetHeight};
    resize.setPointerCapture(event.pointerId);
  };
  resize.onpointermove=event=>{
    if (start) size(start.width+event.clientX-start.x,start.height+event.clientY-start.y);
  };
  resize.onlostpointercapture=()=>{start=null;};
  resize.onkeydown=event=>{
    const deltas={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};
    if (!deltas[event.key]) return;
    event.preventDefault();
    place(frame.offsetLeft,frame.offsetTop);
    size(frame.offsetWidth+deltas[event.key][0],frame.offsetHeight+deltas[event.key][1]);
  };
  const observer=new ResizeObserver(()=>{
    if (!frame.isConnected) { observer.disconnect(); return; }
    if (!frame.hidden && frame.style.left) {
      place(frame.offsetLeft,frame.offsetTop);
      if (frame.style.width) size(frame.offsetWidth,frame.offsetHeight);
    }
  });
  observer.observe(bounds);
  return {frame, observer};
}

export function chartWidgets(containers,recording,onAction,isVisible=()=>true,selectionOptions=()=>selectionDefaults) {
  const controls = [];
  containers.floating.resizeObservers?.forEach(observer=>observer.disconnect());
  containers.floating.resizeObservers=[];
  Object.values(containers).forEach(container => container.replaceChildren());
  for (const layer of recording.layers) {
    if (!['table', 'button'].includes(layer.kind)) continue;
    const element = document.createElement(layer.kind === 'table' ? 'section' : 'button');
    element.className = 'chart-widget';
    const container = containers[layer.placement];
    const floating = layer.placement === 'floating' ? floatingWindow(layer,element,container) : null;
    if (floating) container.resizeObservers.push(floating.observer);
    const frame = floating?.frame ?? element;
    container.append(frame);
    let previous;
    let pulse;
    frame.addEventListener('click',()=>{
      pulse?.cancel();
      const {object,objectColor,objectOpacity,objectBlur,objectDuration}=selectionOptions();
      if (!object || objectOpacity<=0) return;
      const color=`color-mix(in srgb, ${objectColor ?? 'var(--signal)'} ${objectOpacity*100}%, transparent)`;
      const glow=`0 0 0 1px ${color}, 0 0 ${objectBlur*2}px ${color}`;
      pulse=frame.animate([{boxShadow:glow},
        {boxShadow:matchMedia('(prefers-reduced-motion: reduce)').matches ? glow : '0 0 0 transparent'}],
        {duration:objectDuration,easing:'ease-out'});
    });
    if (layer.kind === 'button') {
      element.type = 'button';
      element.addEventListener('click', () => { if (previous) onAction(previous.action); });
    }
    controls.push(cursor => {
      const current = widgetAt(layer, cursor);
      frame.hidden=!current || !isVisible(layer.id);
      if (current === previous) return;
      previous = current;
      if (!current) return;
      if (layer.kind === 'button') element.textContent = current.text;
      else {
        const table = document.createElement('table');
        table.createCaption().textContent = layer.name;
        for (const cells of current.rows) {
          const row = table.insertRow();
          const title = document.createElement('th');
          title.scope = 'row'; title.textContent = cells[0] ?? '';
          row.append(title);
          for (const cell of cells.slice(1)) row.insertCell().textContent = cell;
        }
        element.replaceChildren(table);
      }
    });
  }
  return cursor => controls.forEach(control => control(cursor));
}
