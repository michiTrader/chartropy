const id = name => document.getElementById(name);

export function drawingTools(chart, {choose, cancel}) {
  const rail = id('tools-rail');
  const board = id('whiteboard');
  const context = board.getContext('2d');
  const strokes = [];
  const actions = new Map();
  let activeStroke;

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
    redraw();
  };
  board.onlostpointercapture=()=>{activeStroke=null; redraw();};

  function add(glyph, label, key, run) {
    const button=document.createElement('button');
    button.type='button'; button.textContent=glyph;
    button.dataset.hint=label+' ('+key.toUpperCase()+')';
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-keyshortcuts',key.toUpperCase());
    button.onclick=()=>run(button);
    actions.set(key,button);
    rail.append(button);
    return button;
  }

  function syncBoard() {
    board.hidden=strokes.length===0 && board.dataset.active!=='true';
    redraw();
  }
  function off() {
    board.dataset.active='false'; activeStroke=null;
    pencil.setAttribute('aria-pressed','false');
    syncBoard();
  }

  add('✛','Cambiar cursor','c',button=>{
    cancel();
    const modes=['free','snap','off'];
    chart.crosshair=modes[(modes.indexOf(chart.crosshair)+1)%modes.length];
    const label={free:'Cruz libre',snap:'Cruz ajustada al cierre',off:'Cursor de desplazamiento'}[chart.crosshair];
    button.dataset.hint=label+' (C para cambiar)';
    chart.schedule();
  });
  function setMagnet(mode) {
    const label={off:'Imán apagado',soft:'Imán por cercanía',strong:'Imán a OHLC'}[mode];
    chart.magnet=mode;
    magnet.dataset.hint=label+' (M para cambiar)';
    magnet.setAttribute('aria-label',label);
    magnet.setAttribute('aria-pressed',String(mode!=='off'));
    id('magnet-mode').value=mode;
  }
  const magnet=add('∩','Imán apagado','m',()=>{
    const modes=['off','soft','strong'];
    setMagnet(modes[(modes.indexOf(chart.magnet)+1)%modes.length]);
  });
  setMagnet(chart.magnet);
  id('magnet-mode').onchange=event=>setMagnet(event.target.value);
  for (const [glyph,label,key,tool] of [
    ['╱','Tendencia','t','segment'],['─','Horizontal','h','horizontal'],['│','Vertical','v','vertical'],
    ['□','Zona','r','rect'],['↗','Flecha','a','arrowline'],['≋','Fibonacci','f','fib'],['Aa','Texto','n','label']
  ]) add(glyph,label,key,()=>{off();choose(tool);}).dataset.tool=tool;
  const pencil=add('✎','Pizarra libre','p',button=>{
    const activate=board.dataset.active!=='true';
    cancel();
    board.dataset.active=String(activate);
    button.setAttribute('aria-pressed',String(activate));
    syncBoard();
  });
  pencil.setAttribute('aria-pressed','false');
  add('↶','Deshacer trazo de pizarra','u',()=>{strokes.pop();syncBoard();});

  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && board.dataset.active==='true') off();
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
        event.target.closest('input,select,textarea,[contenteditable],dialog') || document.querySelector('dialog[open]')) return;
    const action=actions.get(event.key.toLowerCase());
    if (action && !rail.closest('[hidden]')) { event.preventDefault(); action.click(); }
  });
  return {reset(){strokes.length=0;off();},off,redraw,activate(tool) {
    for (const button of rail.querySelectorAll('[data-tool]')) button.setAttribute('aria-pressed',String(button.dataset.tool===tool));
  }};
}
