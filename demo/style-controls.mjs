export const colors=[
  '#F8FAFC','#D9E0E8','#A8B4C4','#77869B','#536177','#39465A','#293445','#1B2431','#0E141E',
  '#F7AEB5','#FFD6A1','#F3E794','#BCE3AC','#A7E4D5','#AFE3EF','#B5CAF8','#CEC0F3','#F0BCD8',
  '#F1838E','#F7B45F','#E9D463','#98CE83','#77CEBA','#78CDDF','#8BA9F1','#AD94E4','#E69DBF',
  '#E7586C','#F19A39','#DBB83F','#6CB564','#40B59F','#42B3CD','#648CF1','#8F74D4','#D67EAA',
  '#CD3856','#D87922','#C1982B','#4C974C','#219884','#2A90AF','#4270DF','#7556BF','#BD548E',
  '#A32645','#AC5819','#96741C','#35733A','#177365','#166A86','#3455AC','#573C94','#96386E',
  '#761B34','#7D3E18','#6D5218','#254E2D','#105048','#134B61','#233B7D','#3D296F','#68254F'
];

const lineStyles=['solid','dashed','dotted'];
const caps=['none','arrow','circle'];

export function hasSamples(options) {
  return options.every(([value])=>lineStyles.includes(value) || caps.includes(value));
}

function sample(value) {
  const mark=document.createElement('i');
  mark.className='stroke-sample';
  mark.setAttribute('aria-hidden','true');
  if (caps.includes(value)) mark.dataset.cap=value;
  else mark.dataset.stroke=value;
  return mark;
}

function picker(title, children) {
  const field=document.createElement('details');
  field.className='style-picker';
  const current=document.createElement('summary');
  current.setAttribute('aria-label',title);
  const choices=document.createElement('div');
  choices.className='style-choices';
  choices.append(...children);
  field.append(current,choices);
  return {field,current,choices};
}

export function strokePicker(title, options, value, change) {
  const {field,current,choices}=picker(title,[]);
  function refresh() {
    current.replaceChildren(sample(value),options.find(row=>row[0]===value)?.[1] ?? value);
    for (const button of choices.children) button.setAttribute('aria-pressed',String(button.value===value));
  }
  for (const [key,name] of options) {
    const button=document.createElement('button');
    button.type='button';
    button.value=key;
    button.append(sample(key),name);
    button.onclick=()=>{value=key;change(key);refresh();field.open=false;current.focus();};
    choices.append(button);
  }
  refresh();
  return field;
}

export function colorPicker(title, value, change) {
  const mark=document.createElement('i');
  mark.className='style-color-preview';
  const field=document.createElement('div');
  field.className='style-picker style-color-picker';
  const current=document.createElement('button');
  current.type='button';
  current.className='style-color-trigger';
  current.setAttribute('aria-label',title);
  const choices=document.createElement('div');
  choices.className='drawing-popover color-palette style-color-panel';
  choices.popover='auto';
  current.popoverTargetElement=choices;
  choices.setAttribute('role','group');
  choices.setAttribute('aria-label',title);
  current.setAttribute('aria-expanded','false');
  let listeners,touchStart;
  function place() {
    const viewport=window.visualViewport;
    const left=(viewport?.offsetLeft ?? 0)+8;
    const top=(viewport?.offsetTop ?? 0)+8;
    const right=left+(viewport?.width ?? innerWidth)-16;
    const bottom=top+(viewport?.height ?? innerHeight)-16;
    const anchor=current.getBoundingClientRect();
    choices.style.maxWidth=Math.max(1,right-left)+'px';
    choices.style.maxHeight=Math.max(1,bottom-top)+'px';
    const width=choices.offsetWidth,height=choices.offsetHeight;
    choices.style.left=Math.max(left,Math.min(anchor.right-width,right-width))+'px';
    const wanted=anchor.bottom+6+height<=bottom ? anchor.bottom+6 : anchor.top-height-6;
    choices.style.top=Math.max(top,Math.min(wanted,bottom-height))+'px';
  }
  const grid=document.createElement('div');
  grid.className='drawing-swatches';
  function refresh() {
    mark.style.setProperty('--swatch',value);
    for (const button of grid.children) button.setAttribute('aria-pressed',String(button.value===value?.toUpperCase()));
  }
  function choose(color) {
    if (color===value) return;
    value=color;
    refresh();
    change(color);
  }
  for (const color of colors) {
    const button=document.createElement('button');
    button.type='button';
    button.className='drawing-swatch';
    button.value=color;
    button.title=color;
    button.setAttribute('aria-label',color);
    button.style.setProperty('--swatch',color);
    button.onclick=()=>choose(color);
    grid.append(button);
  }
  const hex=document.createElement('input');
  hex.type='text';hex.pattern='#?[0-9A-Fa-f]{6}';hex.required=true;hex.maxLength=7;
  hex.placeholder='#RRGGBB';
  hex.setAttribute('aria-label','Color HEX');
  const apply=document.createElement('button');
  apply.type='button';apply.textContent='Usar HEX';
  apply.onclick=()=>{
    if (hex.reportValidity()) choose('#'+hex.value.replace(/^#/,'').toUpperCase());
  };
  current.append(mark);
  const controls=document.createElement('div');
  controls.className='custom-color-form';
  controls.append(hex,apply);
  function close() {choices.hidePopover();current.focus({preventScroll:true});}
  function setOpen(open) {
    if (open===choices.matches(':popover-open')) return;
    if (!open) {close();return;}
    choices.showPopover({source:current});
    place();
    listeners=new AbortController();
    const options={signal:listeners.signal};
    window.addEventListener('resize',place,options);
    window.addEventListener('scroll',place,{...options,capture:true,passive:true});
    window.visualViewport?.addEventListener('resize',place,options);
    window.visualViewport?.addEventListener('scroll',place,options);
    current.closest('dialog')?.addEventListener('settingsmove',place,options);
    current.closest('dialog')?.addEventListener('close',()=>{
      if (choices.matches(':popover-open')) choices.hidePopover();
      listeners.abort();
    },{...options,once:true});
  }
  current.onpointerdown=event=>{
    touchStart=event.pointerType==='touch' ?
      {x:event.clientX,y:event.clientY,open:!choices.matches(':popover-open')} : null;
  };
  current.onpointerup=event=>{
    if (event.pointerType!=='touch' || !touchStart ||
        Math.hypot(event.clientX-touchStart.x,event.clientY-touchStart.y)>8) return;
    const gesture=touchStart;
    setTimeout(()=>{
      if (touchStart===gesture && current.closest('dialog[open]')) setOpen(gesture.open);
    },0);
  };
  current.onpointercancel=()=>{touchStart=null;};
  current.onclick=event=>{
    event.preventDefault();
    if (!touchStart || !event.isTrusted || event.detail===0) setOpen(!choices.matches(':popover-open'));
  };
  choices.addEventListener('beforetoggle',event=>{
    current.setAttribute('aria-expanded',String(event.newState==='open'));
    if (event.newState==='open') return;
    listeners?.abort();
    hex.value='';
  });
  choices.append(grid,controls);
  field.append(current,choices);
  refresh();
  return field;
}
