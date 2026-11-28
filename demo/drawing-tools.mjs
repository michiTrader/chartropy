import {positionToolbar,watchToolbarScroll} from '../src/toolbar-position.mjs';
import {drawingById} from '../src/drawings.mjs';

const id = name => document.getElementById(name);

export function drawingTools(chart, {choose, cancel, openFavorites, anchoredPencil = false}) {
  function selectTool(tool) {off();choose(tool);}
  const rail = id('tools-rail');
  const strip=document.createElement('div');
  strip.className='tool-strip toolbar-scroll';
  const menu=id('tool-options');
  const handle=document.createElement('button');
  const toggle=id('toolset-toggle');
  const favoriteGroup=document.createElement('div');
  favoriteGroup.className='tool-group rail-favorites';
  favoriteGroup.setAttribute('role','group');
  favoriteGroup.setAttribute('aria-label','Herramientas favoritas');
  strip.append(favoriteGroup);
  handle.type='button';handle.className='tool-grip';
  const gripMark=document.createElement('i');
  gripMark.className='grip-mark';
  gripMark.setAttribute('aria-hidden','true');
  handle.append(gripMark);
  handle.title='Drag to move · Double-tap to dock';
  handle.setAttribute('aria-label','Mover barra de herramientas');
  rail.append(handle,strip);
  const placement=id('toolbar-placement');
  const place=positionToolbar(rail,rail.parentElement,handle,value=>{
    placement.value=value;
    updateToolAxis();
  });
  placement.onchange=()=>place(placement.value);
  rail.dataset.orientation='vertical';
  rail.dataset.toolset='favorites';
  const updateScroll=watchToolbarScroll(strip,rail);
  let showFloatingFavorites=false;
  function updateToolAxis() {
    const next=rail.dataset.placement==='above' ? 'horizontal' : rail.dataset.orientation;
    if (rail.dataset.scrollAxis!==next) strip.scrollTop=strip.scrollLeft=0;
    rail.dataset.scrollAxis=next;
    syncFavorites();
    updateScroll();
  }
  toggle.onclick=()=>{
    rail.dataset.toolset=rail.dataset.toolset==='favorites' ? 'default' : 'favorites';
    strip.scrollTop=strip.scrollLeft=0;
    syncFavorites();
    updateScroll();
    if (menu.matches(':popover-open')) menu.hidePopover();
  };
  rail.dataset.scrollAxis='vertical';
  id('toolbar-orientation').onchange=event=>{
    rail.dataset.orientation=favorites.dataset.orientation=event.target.value;
    updateToolAxis();
  };
  const board = id('whiteboard');
  const favorites=id('favorite-tools');
  const favoriteList=id('favorite-tool-list');
  let activeTool=null;
  function syncFavorites() {
    const horizontal=rail.dataset.scrollAxis==='horizontal';
    const showFavoriteTools=rail.dataset.toolset==='favorites';
    toggle.setAttribute('aria-pressed',String(showFavoriteTools));
    toggle.textContent=showFavoriteTools ? '★' : '☆';
    toggle.title=showFavoriteTools ? 'Mostrar barra de herramientas' : 'Mostrar favoritos';
    favorites.hidden=horizontal || showFavoriteTools || !showFloatingFavorites || !favoriteList.children.length;
  }
  const favoriteGrip=id('favorite-grip');
  positionToolbar(favorites,favorites.parentElement,favoriteGrip);
  const context = board.getContext('2d');
  const strokes = [];
  const actions = new Map();
  let activeStroke;
  let group;
  function section(label) {
    group=document.createElement('div');
    group.className='tool-group standard-tool-group';
    group.setAttribute('role','group');
    group.setAttribute('aria-label',label);
    strip.append(group);
  }

  function renderBoard() {
    if (board.hidden) return;
    const dpi = window.devicePixelRatio || 1;
    const width = Math.round(board.clientWidth*dpi), height = Math.round(board.clientHeight*dpi);
    if (!width || !height) return;
    if (board.width !== width || board.height !== height) { board.width=width; board.height=height; }
    context.clearRect(0,0,width,height);
    context.strokeStyle=chart.colors.signal;
    context.lineCap=context.lineJoin='round';
    context.lineWidth=2*dpi;
    for (const stroke of [...strokes, activeStroke].filter(Boolean)) {
      context.beginPath();
      stroke.forEach(({x,y},i)=>i===0 ? context.moveTo(x*width,y*height) : context.lineTo(x*width,y*height));
      if (stroke.length===1) context.lineTo(stroke[0].x*width+.05,stroke[0].y*height);
      context.stroke();
    }
  }

  function point(event) {
    const box=board.getBoundingClientRect();
    return {x:Math.max(0,Math.min(1,(event.clientX-box.left)/box.width)),
      y:Math.max(0,Math.min(1,(event.clientY-box.top)/box.height))};
  }

  let pending = 0;
  const redraw = () => {
    if (!board.hidden && !pending) pending = requestAnimationFrame(() => {pending=0; renderBoard();});
  };
  new ResizeObserver(redraw).observe(board.parentElement);
  board.onpointerdown=event=>{
    if (board.dataset.active!=='true' || !event.isPrimary || event.button!==0) return;
    board.setPointerCapture(event.pointerId);
    activeStroke=[point(event)];
    redraw();
  };
  board.onpointermove=event=>{
    if (!activeStroke || !board.hasPointerCapture(event.pointerId)) return;
    const samples=event.getCoalescedEvents?.();
    for (const sample of samples?.length ? samples : [event]) activeStroke.push(point(sample));
    redraw();
  };
  board.onpointerup=event=>{
    if (!activeStroke || !board.hasPointerCapture(event.pointerId)) return;
    activeStroke.push(point(event));
    strokes.push(activeStroke); activeStroke=null;
    syncBoard();
  };
  board.onlostpointercapture=()=>{activeStroke=null; redraw();};

  function add(glyph, label, key, run) {
    const button=document.createElement('button');
    button.type='button'; button.textContent=glyph;
    button.dataset.hint=label+' ('+key.toUpperCase()+')';
    button.title=button.dataset.hint;
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-keyshortcuts',key.toUpperCase());
    button.onclick=()=>run(button);
    actions.set(key,button);
    group.append(button);
    return button;
  }

  function syncBoard() {
    board.hidden=strokes.length===0 && board.dataset.active!=='true';
    id('undo-whiteboard').hidden=!strokes.length;
    redraw();
  }
  function off() {
    board.dataset.active='false'; activeStroke=null;
    pencil.setAttribute('aria-pressed','false');
    syncBoard();
  }

  function options(button, entries) {
    if (menu.matches(':popover-open')) menu.hidePopover();
    menu.replaceChildren();
    for (const [glyph,label,run] of entries) {
      const option=document.createElement('button');
      option.type='button';
      option.textContent=glyph+'   '+label;
      option.onclick=()=>{menu.hidePopover();run();};
      menu.append(option);
    }
    menu.showPopover();
    const rect=button.getBoundingClientRect();
    menu.style.left=Math.max(4,Math.min(rect.left,innerWidth-menu.offsetWidth-4))+'px';
    menu.style.top=(rect.bottom+menu.offsetHeight+6<innerHeight ? rect.bottom+4 : Math.max(4,rect.top-menu.offsetHeight-4))+'px';
    menu.firstElementChild?.focus({preventScroll:true});
  }
  const modes=[
    ['✛','Cruz','free'],['•','Punto','dot'],['➤','Flecha','arrow'],
    ['↔','Pan','off'],['⌫','Borrador de dibujos','erase']
  ];
  section('Cursores');
  const cursor=add('✛','Cursores','c',button=>options(button,modes.map(([icon,label,mode])=>[icon,label,()=>{
    off();cancel();chart.setCursor({mode});syncCursor();button.focus();
  }])));
  cursor.setAttribute('aria-haspopup','true');
  cursor.closest('.tool-group').classList.add('mouse-tools');
  function syncCursor() {
    const [glyph,label]=modes.find(mode=>mode[2]===chart.crosshair) ?? modes[0];
    cursor.textContent=chart.crosshair==='off' ? '' : glyph;
    cursor.classList.toggle('icon-pan',chart.crosshair==='off');
    cursor.title=cursor.dataset.hint='Cursor · '+label+' (C)';
    cursor.setAttribute('aria-label','Cursor · '+label);
  }
  syncCursor();
  rail.addEventListener('cursorchange',syncCursor);
  function setMagnet(mode) {
    const label={off:'Imán apagado',soft:'Imán por cercanía',strong:'Imán a OHLC'}[mode];
    chart.magnet=mode;
    magnet.title=magnet.dataset.hint=label+' (M para cambiar)';
    magnet.setAttribute('aria-label',label);
    magnet.setAttribute('aria-pressed',String(mode!=='off'));
    id('magnet-mode').value=mode;
  }
  const magnet=id('draw-magnet');
  magnet.setAttribute('aria-keyshortcuts','M');
  actions.set('m',magnet);
  magnet.onclick=()=>{
    const modes=['off','soft','strong'];
    setMagnet(modes[(modes.indexOf(chart.magnet)+1)%modes.length]);
  };
  setMagnet(chart.magnet);
  id('magnet-mode').onchange=event=>setMagnet(event.target.value);
  const families=[
    ['t','Tendencia',[['╱','Tendencia','segment'],['⤢','Rayo de tendencia','ray'],
      ['↔','Línea extendida','extended'],['Δ','Línea de información','info-line'],
      ['∠','Ángulo de tendencia','trend-angle'],['⌁','ZigZag manual','zigzag-path']]],
    ['h','Horizontales',[['─','Horizontal completa','horizontal'],['⊢','Rayo horizontal derecho','horizontal-ray'],
      ['⊣','Rayo horizontal izquierdo','horizontal-left'],['⎯','Segmento horizontal','horizontal-segment']]],
    ['v','Guías',[['│','Vertical','vertical'],['┼','Línea cruzada','crossline']]],
    ['r','Zona',[['□','Zona','rect']]], ['a','Flecha',[['↗','Flecha','arrowline']]],
    ['f','Fibonacci',[['≋','Fibonacci','fib']]], ['n','Texto',[['Aa','Texto','label']]]
  ];
  section('Líneas y figuras');
  for (const [key,label,tools] of families) {
    if (key==='f') section('Análisis y anotaciones');
    const select=tool=>{off();choose(tool);};
    const button=add(tools[0][0],label,key,anchor=>{
      if (tools.length===1) select(tools[0][2]);
      else options(anchor,tools.map(([glyph,name,tool])=>[glyph,drawingById.get(tool)?.name ?? name,()=>select(tool)]));
    });
    button.dataset.tools=tools.map(tool=>tool[2]).join(' ');
    if (tools.length>1) {
      button.classList.add('tool-family');
      button.setAttribute('aria-haspopup','true');
    }
  }
  const ruler=document.createElement('button');
  ruler.type='button';ruler.textContent='↕';ruler.title='Medir';ruler.setAttribute('aria-label','Medir');
  ruler.onclick=()=>selectTool('measure');
  group.append(ruler);
  section(anchoredPencil ? 'Dibujo libre' : 'Pizarra');
  const pencil=add('✎',anchoredPencil ? 'Pincel anclado' : 'Pizarra libre','p',button=>{
    if (anchoredPencil) {selectTool('brush');return;}
    const activate=board.dataset.active!=='true';
    cancel();
    board.dataset.active=String(activate);
    button.setAttribute('aria-pressed',String(activate));
    syncBoard();
  });
  pencil.setAttribute('aria-pressed','false');
  const undo=id('undo-whiteboard');
  undo.setAttribute('aria-keyshortcuts','U');
  undo.onclick=()=>{strokes.pop();syncBoard();};
  actions.set('u',undo);

  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && board.dataset.active==='true') off();
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
        event.target.closest('input,select,textarea,[contenteditable],dialog') || document.querySelector('dialog[open]')) return;
    const action=actions.get(event.key.toLowerCase());
    if (action && !action.closest('[hidden]') && !(action===cursor && matchMedia('(pointer: coarse)').matches)) { event.preventDefault(); action.click(); }
  });
  return {reset(){strokes.length=0;off();},off,redraw,syncCursor,choose:selectTool,setFavorites(ids,visible) {
    const tools=ids.map(id=>drawingById.get(id)).filter(Boolean);
    for (const list of [favoriteList,favoriteGroup]) {
      list.replaceChildren(...tools.map(tool=>{
        const button=document.createElement('button');
        button.type='button';button.textContent=tool.icon;button.title=tool.name;
        button.setAttribute('aria-label',tool.name);
        button.setAttribute('aria-pressed',String(tool.id===activeTool));
        button.dataset.favoriteTool=tool.id;
        button.onclick=()=>selectTool(tool.id);
        return button;
      }));
    }
    const edit=document.createElement('button');
    edit.type='button';edit.textContent='+';edit.title='Editar favoritos';
    edit.setAttribute('aria-label','Editar favoritos');
    edit.onclick=openFavorites;
    favoriteGroup.append(edit);
    showFloatingFavorites=visible;
    syncFavorites();
    updateScroll();
  },activate(tool) {
    activeTool=tool;
    for (const list of [favoriteList,favoriteGroup]) for (const button of list.querySelectorAll('[data-favorite-tool]'))
      button.setAttribute('aria-pressed',String(button.dataset.favoriteTool===tool));
    for (const button of strip.querySelectorAll('[data-tools]')) {
      const active=button.dataset.tools.split(' ').includes(tool);
      button.setAttribute('aria-pressed',String(active));
      if (!active) continue;
      const family=families.find(([key])=>key.toUpperCase()===button.getAttribute('aria-keyshortcuts'));
      const [glyph,label]=family[2].find(([, ,value])=>value===tool);
      button.textContent=glyph;
      button.title=label+' · '+family[1]+' ('+family[0].toUpperCase()+')';
    }
  }};
}
