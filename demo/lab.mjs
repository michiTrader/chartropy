import {CandleChart} from '../src/candle-chart.mjs';
import {readRecording, visibleEventCount} from '../src/recording.mjs';
import {exampleRecording, analysisRecording} from './fixture.mjs';
import {chartWidgets} from './widgets.mjs';
import {simulatedFeed} from './feed.mjs';

import {catalogNames, catalogRecording, stressRecording} from './catalog.mjs';
import {chartEditor} from './editor.mjs';
import {studyValues} from '../src/studies.mjs';
import {connectLive} from '../src/live.mjs';
import {footprintRows} from '../src/footprint.mjs';
import {drawingTools} from './drawing-tools.mjs';
import {drawingCatalog,drawingById,drawingFigure,dataTools} from '../src/drawings.mjs';
import {drawingLibrary} from './drawing-library.mjs';
import {movePositionHandle,positionAnchors,positionEntryWidth,positionTools} from '../src/position-drawing.mjs';

const element = id => document.getElementById(id);
const controls = Object.fromEntries(['chart', 'source', 'instrument', 'recording', 'error', 'navigation',
  'transport', 'play', 'previous', 'next', 'cursor', 'position', 'progress', 'timing',
  'selected-time', 'ohlc', 'event-count', 'events', 'jump-event'].map(id => [id, element(id)]));
const buttons = [...document.querySelectorAll('[data-mode]')];
const date = new Intl.DateTimeFormat('es-CO', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23'});
const integer = new Intl.NumberFormat('es-CO');
const milliseconds = new Intl.NumberFormat('es-CO', {maximumFractionDigits: 2});
const state = {mode: 'replay', timer: null};
const paintTimes = [];
element('drawing-tool').replaceChildren(...drawingCatalog.map(tool=>new Option(tool.name,tool.id)));
const textTools=new Map([['label','Nota'],['note','Nota'],['price-note','Nivel'],['callout','Leyenda'],['comment','Comentario'],['emoji','☺'],['icon','★'],['sticker','✦ Idea'],['annotation-table','Campo | Valor\nTendencia | —']]);

const chart = new CandleChart(controls.chart, {
  onSelect(index, point) {
    selectBar(index);
    if (point.finish && pathTool()) {
      if (state.drawing.length>=minimumPoints(element('drawing-tool').value)) commitDrawing();
      return;
    }
    if (point.start && state.drawing?.length===0 && needsTwoPoints(element('drawing-tool').value))
      addDrawingPoint(point.start);
    addDrawingPoint(point.anchor);
  },
  onHover: inspectBar,
  onConfigure(id) {if (id && !state.drawing) openEditor(id);},
  onSelectObject(id) {
    const badge=element('object-selection');
    const layer=state.recording?.layers.find(item=>item.id===id);
    badge.hidden=!id;
    badge.textContent=id==='candles'?'Candles · ⋯':(layer?.groupName ?? layer?.name ?? '')+' · ⋯';
    badge.onclick=()=>openEditor(id);
  },
  onDeselectDrawing:()=>setDrawing(false),
  onSelectDrawing(id) {if (!state.drawing && !state.lockDrawings) editDrawing(id);},
  onStroke(stroke) {if(state.drawing) {state.drawing=stroke;commitDrawing();}},
  onTimelineMarker(marker) {
    element('timeline-title').textContent=marker.label;
    element('timeline-date').textContent=date.format(marker.time)+' UTC';
    element('timeline-copy').textContent=marker.detail;
    element('timeline-detail').showModal();
  },
  onErase(id) {
    if (!state.lockDrawings) removeDrawing(id);
  },
  onPaint(elapsed) {
    toolsRail.redraw();
    element('return-latest').hidden=chart.followEnd;
    const axisWidth=chart.canvas.clientWidth-chart.frame.axisRight+4;
    if (axisWidth!==state.axisWidth) {
      state.axisWidth=axisWidth;
      chart.canvas.parentElement.style.setProperty('--price-axis-space',axisWidth+'px');
    }
    element('restore-panes').hidden=!chart.focusedPane;
    if (state.summaryPane!==chart.focusedPane) {
      state.summaryPane=chart.focusedPane;
      updateSummary(state.hover?.index ?? state.selected);
    }
    element('scale-auto').setAttribute('aria-pressed',String(!chart.axisRanges.has('main')));
    const logButton=element('scale-log');
    logButton.setAttribute('aria-pressed',String(chart.logActive));
    logButton.title=chart.priceScale==='log' && !chart.logActive ? 'La escala logarítmica requiere precios positivos' : 'Escala logarítmica';
    paintTimes.push(elapsed);
    if (paintTimes.length > 120) paintTimes.shift();
    const sorted = [...paintTimes].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(sorted.length * .95) - 1];
    controls.timing.textContent = `Dibujo p95 · ${milliseconds.format(p95)} ms · ${sorted.length} muestras`;
  }
});

const axisButtons=element('axis-shortcuts');
new ResizeObserver(()=>{
  chart.timeAxisReserve=axisButtons.offsetWidth+3;
  chart.schedule();
}).observe(axisButtons);

const drawingToolbar=element('selected-drawing');
chart.positionLabelObstacles=()=>{
  if (!chart.editHandles?.position || drawingToolbar.dataset.placement==='above' || drawingToolbar.hidden) return [];
  const canvas=chart.canvas.getBoundingClientRect();
  const toolbar=drawingToolbar.getBoundingClientRect();
  return [{left:toolbar.left-canvas.left,right:toolbar.right-canvas.left,
    top:toolbar.top-canvas.top,bottom:toolbar.bottom-canvas.top}];
};
new MutationObserver(()=>{if (chart.editHandles?.position) chart.schedule();})
  .observe(drawingToolbar,{attributes:true,attributeFilter:['style','data-placement']});

const toolsRail = drawingTools(chart, {
  anchoredPencil: document.body.hasAttribute('data-curvatica-chart'),
  cancel:()=>setDrawing(false),
  openFavorites:()=>library.openCatalog('Favoritos'),
  choose(tool) {
    if (state.mode==='feed') return;
    if (state.lockDrawings) {setDrawing(false,'Desbloquea los dibujos para añadir una figura.');return;}
    if (tool==='whiteboard') {element('tools-rail').querySelector('[aria-keyshortcuts=P]').click();return;}
    if (dataTools.has(tool) && !state.hasVolume && !(tool!=='avwap' && state.hasFootprints)) {
      setDrawing(false,'Esta herramienta requiere volumen en la grabación.');
      return;
    }
    element('drawing-tool').value=tool;
    if (tool==='image') {
      setDrawing(false,'Elige una imagen PNG, JPG o WebP de hasta 350 KB, luego marca sus dos esquinas.');
      element('drawing-image-field').hidden=false;
      element('drawing-image').click();
      return;
    }
    element('drawing-tool').dispatchEvent(new Event('change'));
    element('draw-zone').click();
  }
});

const library = drawingLibrary(chart,{
  drawing:()=>state.activeDrawing,
  all:()=>state.zones,
  identity:()=>state.drawingKey,
  symbol:()=>state.base?.symbol,
  times:()=>state.base.times,
  choose:tool=>toolsRail.choose(tool),
  favorites:(items,visible)=>toolsRail.setFavorites(items,visible),
  update:updateDrawing,
  preview(id,draft) {
    const layer=state.zones.find(drawing=>drawing.id===id);
    chart.draftDrawing=null;
    if (layer && draft) {
      const {anchors,coordinatesChanged,lastEntry,...style}=draft;
      const geometryChanged=coordinatesChanged || style.text!==layer.text;
      const valid=anchors.every(anchor=>Number.isFinite(anchor.time) && Number.isFinite(anchor.value) && Number.isFinite(anchor.xOffset ?? 0));
      if (Number.isFinite(style.width) && (!geometryChanged || valid)) {
        const next={...layer,...style};
        chart.draftDrawing=geometryChanged ? drawingPreview(layer.manualTool,anchors,style.text,next) : {id,...style};
      }
    }
    chart.schedule();
  },
  remove:removeDrawing,
  select:editDrawing,
  clone:cloneDrawing,
  hide:hideDrawing,
  order:orderDrawing,
  openObjects:openObjectTree,
  controls(options) {
    const {locked,keep,scope}=options;
    state.lockDrawings=locked;
    state.keepDrawing=keep;
    Object.assign(chart.drawingVisibility,{widgets:scope!=='all',drawings:!['drawings','all'].includes(scope),
      indicators:!['indicators','all'].includes(scope),events:!['events','all'].includes(scope)});
    syncChartVisibility();
    if (locked || !chart.drawingVisibility.drawings) setDrawing(false);
    if (state.widgets) state.widgets(state.widgetCursor);
    inspectBar(state.hover);
    chart.schedule();
  }
});

const openEditor = chartEditor(chart, {
  pivotPlacementChanged:syncPivotWarning,
  recording: () => state.recording,
  openDrawing:id=>library.edit(id),
  drawingSurface:library.surface,
  setDrawingSurface:library.setSurface,
  syncCursor:()=>toolsRail.syncCursor(),
  presetValue: () => state.preset,
  beginStudyEdit() {
    const {base,original,preset}=state;
    return ()=>{
      if (state.original!==original || base===state.base) return;
      state.preset=preset;
      refreshStudies(base);
    };
  },
  canCompute: () => state.catalogCase && document.querySelector('meta[name="chartropy-compute"]'),
  async compute(inputs,signal) {
    const base = state.base;
    const response = await fetch('/api/study',{method:'POST',headers:{'Content-Type':'application/json'},
      body: JSON.stringify({name:base.symbol,inputs}),signal});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (base !== state.base || signal.aborted) return;
    const fields = Object.fromEntries(Object.entries(base.inputs).map(([k,f])=>[k,{...f,value:inputs[k]}]));
    const additions=base.layers.filter(layer=>layer.id.startsWith('added-'));
    refreshStudies({...base,layers:[...result.layers,...additions],inputs:fields});
  },
  changePreset(value) {
    const original=state.original;
    const p=original.parameterPreset;
    state.preset=value;
    const additions=state.base.layers.filter(layer=>layer.id.startsWith('added-'));
    refreshStudies({...state.base,layers:[...(value===p.other?p.layers:original.layers),...additions]});
  },
  onStudyChange() {
    updateSummary(state.hover?.index ?? state.selected);
    footprintDetails(state.selected);
    updateObjectTree();
  },
  replaceStudy(id,patch) {
    const base={...state.base,layers:state.base.layers.map(layer=>{
      if (layer.id!==id) return layer;
      const next={...layer,...patch};
      next.name=next.study+' '+next.period;
      next.items=studyValues(next.study,state.base.candles,next.period,next.sumPeriod,next);
      return next;
    })};
    if (state.base.indicatorReadouts) {
      const original = state.original.layers.find(layer => layer.id === id);
      const others = (state.original.indicatorReadouts || []).filter(r => r.name !== original?.name);
      base.indicatorReadouts = others;
    }
    refreshStudies(base);
  }
});

function updateDrawing(id,patch) {
  const layer=state.zones.find(drawing=>drawing.id===id);
  if (!layer) return;
  rememberDrawings();
  Object.assign(layer,patch);
  if (layer.kind==='label' && !layer.text?.trim()) layer.text='Nota';
  if ('anchors' in patch && layer.manualTool==='horizontal-segment')
    layer.anchors=layer.anchors.map(anchor=>({...anchor,value:layer.anchors[0].value}));
  if ('text' in patch || 'anchors' in patch)
    Object.assign(layer,drawingGeometry(layer.manualTool,layer.anchors,layer.items[0].availableAt,layer.text));
  showDrawings();
  if (('anchors' in patch || 'locked' in patch) && state.activeDrawing===id) editDrawing(id);
}

function editDrawing(id) {
    const layer = state.zones.find(l=>l.id===id);
    if (!layer || state.lockDrawings) return;
    const message=layer.locked ? 'Los puntos de este dibujo están bloqueados.' :
      'Arrastra el dibujo para moverlo o un punto para editarlo.';
    setDrawing(false,message);
    state.activeDrawing=id;
    library.context();
    const position=positionTools.has(layer.manualTool);
    const anchors = (position ? positionAnchors(layer.anchors,layer.manualTool) : layer.anchors).map(p=>({...p}));
    const editPoint=(key,anchor)=>moveAnchors(layer.manualTool,anchors,key,anchor);
    function preview(points) {
      return drawingPreview(layer.manualTool,points,layer.text,{...layer,...chart.layerStyles.get(id)});
    }
    function move(points) {
      if (layer.locked) return;
      rememberDrawings();
      anchors.splice(0,anchors.length,...points);
      Object.assign(layer,drawingGeometry(layer.manualTool,anchors,layer.items[0].availableAt,layer.text));
      layer.anchors=[...anchors];
      showDrawings();
    }
    chart.editHandles={
      id,anchors,locked:layer.locked,position,editPoint,
      preview:(key,anchor)=>preview(editPoint(key,anchor)),
      move:(key,anchor)=>move(editPoint(key,anchor)),
      translate:(bars,pixels,pane)=>translateDrawing(anchors,bars,pixels,pane,position),
      previewAll:preview,moveAll:move
    };
    element('finish-edit').hidden=false;
    chart.schedule();
}

const drawingCoordinate=point=>chart.indexForTime(point.time)+(point.xOffset ?? 0);
const drawingTick=()=>10**(-state.recording.priceDigits);

function translateDrawing(anchors,bars,pixels,pane,position) {
  const coordinates=anchors.map(drawingCoordinate);
  const first=Math.min(...coordinates), last=Math.max(...coordinates);
  const boundary=chart.count-.51;
  const shift=Math.min(Math.max(0,boundary-(position ? first : last)),Math.max(Math.min(0,-.49-first),bars));
  const valueShift=pane.fromY(pane.y(anchors[0].value)+pixels)-anchors[0].value;
  return anchors.map((point,i)=>{
    const coordinate=coordinates[i]+shift;
    const index=Math.min(chart.count-1,Math.max(0,Math.round(coordinate)));
    const value=position ? point.value+valueShift : pane.fromY(pane.y(point.value)+pixels);
    return {time:chart.recording.times[index],value,xOffset:coordinate-index};
  });
}

function moveAnchors(tool, anchors, key, anchor) {
  if (positionTools.has(tool)) return movePositionHandle(anchors,tool,key,anchor,drawingTick(),drawingCoordinate);
  const points=anchors.map((point,i)=>i===key ? anchor : point);
  return tool==='horizontal-segment' ? points.map(point=>({...point,value:points[0].value})) : points;
}

function put(id, value) { controls[id].textContent = value; }

function setDrawing(active, message = '') {
  chart.editHandles=null;
  state.activeDrawing=null;
  if (active) {
    chart.clearTouchCursor();
    chart.setSelectedObject(null);
    if (chart.focusedPane && chart.focusedPane!=='main') chart.togglePane(null);
  }
  library.context();
  if (active) toolsRail.off();
  toolsRail.activate(active ? element('drawing-tool').value : null);
  chart.previewAnchor = chart.previewStart = chart.lastDrawTap = null;
  if (active) chart.lastTap=null;
  chart.freeStroke=active && ['brush','highlighter'].includes(element('drawing-tool').value);
  chart.finishDrawingOnDoubleTap=active && pathTool();
  chart.projectDrawing=false;
  chart.drawingPreview = active ? (anchor,start,stroke) => {
    const tool=element('drawing-tool').value;
    const points=stroke ?? (state.drawing.length===0 && start && needsTwoPoints(tool) ? [start,anchor] : [...state.drawing,anchor]);
    return drawingPreview(tool,points,tool==='image'?state.drawingImage:element('drawing-text').value);
  } : null;
  element('finish-edit').hidden = true;
  chart.schedule();
  state.drawing = active ? [] : null;
  element('draw-zone').setAttribute('aria-pressed', String(active));
  element('drawing-status').textContent = message;
  element('drawing-status').hidden = !message;
}

function refreshStudies(base) {
  state.base = readRecording({...base,panels:base.panels.slice(1)});
  if (state.mode === 'feed') {
    pause();
    state.start = state.feedIndex;
    setMode('feed');
  } else showDrawings();
}

function showDrawings({persist = true, refresh = true} = {}) {
  const {base, cursor, zones} = state;
  state.recording = zones.length ? readRecording({...base,version:2,panels:base.panels.slice(1),layers:[...base.layers,...zones]}) : base;
  chart.setRecording(state.recording, cursor + 1, {preserveView: true});
  for (const drawing of zones) chart.setLayerVisible(drawing.id,drawing.visible!==false);
  syncDrawingHistory();
  if (persist) library.save();
  if (refresh) {
    library.context();
    renderToggles();
  }
  selectBar(state.selected);
}

function minimumPoints(tool) {return tool==='polygon'?3:2;}
function pathTool() {return ['zigzag-path','polygon'].includes(element('drawing-tool').value);}
function needsTwoPoints(tool) {return drawingById.get(tool)?.points===2;}

function rememberDrawings() {
  state.undoDrawings.push(state.zones.map(layer=>({...layer})));
  if (state.undoDrawings.length>40) state.undoDrawings.shift();
  state.redoDrawings.length=0;
}

function removeDrawing(id) {
  if (!state.zones.length) return;
  rememberDrawings();
  if (id) state.zones=state.zones.filter(layer=>layer.id!==id);
  else state.zones=[];
  setDrawing(false);
  showDrawings();
}

function addDrawingPoint(anchor) {
  if (!state.drawing || !anchor) return;
  const tool = element('drawing-tool').value;
  if (tool==='horizontal-segment' && state.drawing.length) anchor={...anchor,value:state.drawing[0].value};
  state.drawing.push(anchor);
  chart.projectDrawing=['bar-pattern','price-projection'].includes(tool) && state.drawing.length>=2;
  if (pathTool()) {
    element('finish-edit').hidden=state.drawing.length<minimumPoints(tool);
    return;
  }
  const required=drawingById.get(tool)?.points ?? 2;
  if (state.drawing.length<required) {
    element('drawing-status').textContent = 'Marca el punto '+(state.drawing.length+1)+' de '+required+'.';
    return;
  }
  commitDrawing();
}

function commitDrawing() {
  const tool = element('drawing-tool').value;
  const anchors = expandPosition(tool,state.drawing);
  const text=tool==='image' ? state.drawingImage : element('drawing-text').value.trim() || 'Nota';
  const shape = drawingGeometry(tool,anchors,state.recording.times[state.cursor],text);
  const name = element('drawing-tool').selectedOptions[0].textContent;
  const id=nextDrawingId();
  const position=positionTools.has(tool);
  const preset=library.template(tool);
  rememberDrawings();
  state.zones.push({...shape,id,anchors,text,manualTool:tool,name:name+' '+state.drawingSerial,
    color:position ? chart.colors.muted : chart.colors.ink,width:position ? positionEntryWidth : undefined,
    autoscale:false,opacity:1,fillOpacity:shape.kind==='rect' && preset.opacity===undefined ? .25 : undefined,...preset});
  setDrawing(false);
  showDrawings();
  if (state.keepDrawing) startDrawing();
  else {
    editDrawing(id);
    chart.flashObject(id);
  }
}

function nextDrawingId() {
  let id;
  do { id=state.drawingId+'-'+(++state.drawingSerial); }
  while (state.recording.layers.some(layer=>layer.id===id));
  return id;
}

function cloneDrawing(id) {
  const original=state.zones.find(layer=>layer.id===id);
  if (!original) return;
  const clone=structuredClone(original);
  clone.id=nextDrawingId();
  clone.name=original.name+' · copia';
  clone.locked=false;
  const delta=chart.priceArea ? (chart.priceArea.high-chart.priceArea.low)*.025 : 0;
  clone.anchors=clone.anchors.map(point=>({...point,xOffset:(point.xOffset ?? 0)+.75,value:point.value-delta}));
  Object.assign(clone,drawingGeometry(clone.manualTool,clone.anchors,original.items[0].availableAt,clone.text));
  rememberDrawings();
  state.zones.push(clone);
  showDrawings();
  editDrawing(clone.id);
}

const basicDrawings=new Set(['segment','ray','info-line','extended','trend-angle','horizontal','horizontal-ray',
  'horizontal-left','horizontal-segment','vertical','crossline','rect','arrowline','fib','label']);
function expandPosition(tool,anchors) {
  if (!positionTools.has(tool) || anchors.length!==1) return anchors;
  const digits=state.recording.priceDigits;
  const round=value=>Number(value.toFixed(digits));
  const entry={...anchors[0],value:round(anchors[0].value)};
  const side=tool==='long' ? 1 : -1;
  const tick=drawingTick();
  const {low,high}=chart.priceArea;
  const distance=Math.max(tick,Math.round((high-low)*.12/tick)*tick);
  const coordinate=drawingCoordinate(entry)+Math.max(3,Math.min(16,Math.round(chart.span/5)));
  const index=Math.min(chart.count-1,Math.round(coordinate));
  return [entry,{...entry,value:round(entry.value+side*distance)},
    {...entry,value:round(entry.value-side*distance)},
    {time:state.recording.times[index],value:entry.value,xOffset:coordinate-index}];
}

function drawingGeometry(tool, anchors, known, text) {
  if (tool==='zigzag-path') {
    return {kind:'segment',items:anchors.slice(1).flatMap((point,index)=>
      drawingGeometry('segment',[anchors[index],point],known,text).items.map(item=>({...item,
        startCapAllowed:index===0,endCapAllowed:index===anchors.length-2})))};
  }
  if (!basicDrawings.has(tool)) return drawingFigure(tool,anchors,known,text);
  const reverse = anchors.length === 2 && (anchors[0].time > anchors[1].time ||
    (anchors[0].time===anchors[1].time && anchors[0].xOffset>anchors[1].xOffset));
  const [a, b = a] = [...anchors].sort((p, q) => p.time - q.time || (p.xOffset ?? 0) - (q.xOffset ?? 0));
  const availableAt = Math.max(known,b.time);
  const item = {...a, to:b.time, toValue:b.value, endOffset:b.xOffset, availableAt, reverse};
  let kind = tool, items = [item];
  if (['horizontal','horizontal-ray','horizontal-left','horizontal-segment','crossline'].includes(tool)) {
    kind='segment';
    item.value=item.toValue=anchors[0].value;
    if (tool!=='horizontal-segment') {
      item.extend=tool==='horizontal-ray' ? 'forward' : tool==='horizontal-left' ? 'backward' : 'both';
    }
    if (tool==='crossline') item.cross=true;
  } else if (['extended','ray','info-line','trend-angle'].includes(tool)) {
    kind='segment';
    if (tool==='extended') item.extend='both';
    if (tool==='ray') item.extend=reverse ? 'backward' : 'forward';
    if (tool==='info-line') {
      const delta=anchors.at(-1).value-anchors[0].value;
      item.note='Δ '+state.price.format(delta)+' · '+Math.round((b.time-a.time)/60000)+' min';
    }
    if (tool==='trend-angle') item.angle=true;
  } else if (tool === 'label') item.text = text;
  else if (tool === 'fib') {
    kind = 'segment';
    items = [0,.236,.382,.5,.618,.786,1].map(r => {
      const value = reverse ? b.value + (a.value - b.value) * r : a.value + (b.value - a.value) * r;
      return {...item,value,toValue:value};
    });
  }
  return {kind,items};
}

function drawingPreview(tool, anchors, text, style = {color:'#a8bdde', width:1.6}) {
  const time = state.recording.times[state.cursor];
  const draft = drawingGeometry(tool,expandPosition(tool,anchors),time,text || 'Nota');
  const items = draft.items.map(item=>{
    const index=chart.indexForTime(item.time);
    const endIndex=chart.indexForTime(item.to);
    const vertices=item.vertices?.map(vertex=>({...vertex,index:chart.indexForTime(vertex.time)}));
    return {...item,index,endIndex,vertices,known:chart.indexForTime(item.availableAt)};
  });
  const preview={...style,...draft,items,manualTool:tool,opacity:style.opacity ?? .9};
  if (tool==='rect' && !style.id) preview.fillOpacity=.25;
  if (positionTools.has(tool) && !style.id) Object.assign(preview,{preview:true,width:positionEntryWidth});
  return preview;
}

function compactPrices({open, high, low, close}) {
  const {price} = state;
  return `O ${price.format(open)}  H ${price.format(high)}  L ${price.format(low)}  C ${price.format(close)}`;
}

function readouts(index) {
  if (chart.drawingVisibility?.indicators===false) return '';
  const matching=state.recording.layers.map(layer=>layer.name);
  const values=(state.recording.readoutsByBar.get(index) ?? []).filter(entry=>!matching.includes(entry.name) && !chart.focusedPane);
  for (const entry of chart.layerReadouts(index)) if (Number.isFinite(entry.value)) values.push(entry);
  return values.slice(0,6).map(({id,name,value,precision,labelInputs})=>{
    const layer=labelInputs && state.recording.layers.find(item=>item.id===id);
    const label=layer?.study ? layer.study+' ('+layer.period+', '+(layer.source ?? 'close')+')' : name;
    return label+' '+chart.formatStudy(value,precision);
  }).join(' · ');
}

function updateSummary(index) {
  const candle = chart.barForView(index);
  if (state.recording?.times[index] == null || index > state.cursor) return;
  element('summary-candle').textContent = candle ? compactPrices(candle) : '';
  const indicators = element('summary-indicators');
  indicators.textContent = readouts(index);
  indicators.hidden = !indicators.textContent;
}

function inspectBar(point) {
  state.hover = point;
  const tooltip = element('hover-tooltip');
  const candle = point && chart.barForView(point.index);
  const time = point && state.recording?.times[point.index];
  if (time == null || point.index > state.cursor) {
    tooltip.hidden = true;
    updateSummary(state.selected);
    return;
  }
  updateSummary(point.index);
  tooltip.hidden = !element('show-tooltip').checked || Boolean(point.touch && chart.cursorOptions.touch==='relative');
  if (tooltip.hidden) return;
  const layerInfo = point.layers.slice(0, 4).map(layer => {
    if (layer.value != null) return `${layer.name} ${state.price.format(layer.value)}`;
    const levels = [['POC', layer.poc], ['VAH', layer.vah], ['VAL', layer.val]]
      .filter(([, value]) => Number.isFinite(value)).map(([name, value]) => `${name} ${state.price.format(value)}`);
    return `${layer.name} · Vol ${state.price.format(layer.total)} · Δ ${state.price.format(layer.delta)}${levels.length ? ` · ${levels.join(' · ')}` : ''}`;
  });
  const book = (point.liquidity ?? []).map(l => 'L2 ' + l.side + ' · ' + integer.format(l.volume) + ' @ ' + state.price.format(l.price));
  const lines = [date.format(time)+' UTC', ...book, candle ? compactPrices(candle) : '', readouts(point.index), ...layerInfo].filter(Boolean);
  tooltip.replaceChildren(...lines.map(text => Object.assign(document.createElement('p'), {textContent: text})));
  const {clientWidth, clientHeight} = controls.chart;
  const left = Math.max(8, Math.min(point.x + 12, clientWidth - tooltip.offsetWidth - 8));
  const top = Math.max(8, Math.min(point.y + 16, clientHeight - tooltip.offsetHeight - 8));
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function selectBar(index) {
  const candle = chart.barForView(index);
  const time = state.recording.times[index];
  if (time == null || index > state.cursor) return;
  state.selected = index;
  updateSummary(index);
  chart.setSelection(index);
  put('selected-time', `${date.format(time)} UTC`);
  const prices = candle ? {O: candle.open, H: candle.high, L: candle.low, C: candle.close} : {};
  controls.ohlc.replaceChildren(...Object.entries(prices).map(([label, price]) => {
    const row = document.createElement('div');
    const title = document.createElement('dt');
    const value = document.createElement('dd');
    title.textContent = label;
    title.title = {O:'Open',H:'High',L:'Low',C:'Close'}[label];
    value.textContent = state.price.format(price);
    row.append(title, value);
    return row;
  }));

  footprintDetails(index);
  const events = state.recording.eventsByBar.get(index) ?? [];
  put('event-count', String(events.length));
  controls.events.replaceChildren(...(events.length ? events.map(event => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    const detail = document.createElement('p');
    title.textContent = `${event.label} · ${state.price.format(event.price)}`;
    detail.textContent = event.detail;
    item.append(title, detail);
    return item;
  }) : [Object.assign(document.createElement('li'), {textContent: 'Sin eventos en esta vela.'})]));
}

function footprintDetails(index) {
  const box = element('footprint-detail');
  const layer=state.recording.layers.find(layer=>layer.kind==='footprint' && chart.layerShown(layer));
  const bar = layer?.points.get(index)?.find(item => item.known <= state.cursor);
  box.hidden = !bar;
  if (!bar) return;
  const volume = new Intl.NumberFormat('es-CO',{maximumFractionDigits:1});
  const table=document.createElement('table');
  const style={...layer,...chart.layerStyles.get(layer.id)};
  const rows=footprintRows(bar,style);
  const delta=bar.levels.reduce((s,l)=>s+l.ask-l.bid,0);
  const mode=style.footprintMode ?? 'bidask';
  const columns=mode==='delta' ? ['Delta'] : mode==='volume' ? ['Volume'] : ['Bid','Ask'];
  table.createCaption().textContent = 'Footprint · Δ ' + volume.format(delta);
  const header = table.createTHead().insertRow();
  for (const text of ['Precio',...columns]) header.append(Object.assign(document.createElement('th'),{textContent:text}));
  const body = table.createTBody();
  for (const level of [...rows.levels].reverse()) {
    const row=body.insertRow();
    const poc=level.price===rows.poc && style.poc!==false;
    row.dataset.poc=String(poc);
    row.insertCell().textContent=(poc?'POC · ':'')+chart.formatStudy(level.price,style.precision);
    const amounts=mode==='delta' ? [level.ask-level.bid] : mode==='volume' ? [level.ask+level.bid] : [level.bid,level.ask];
    for (const amount of amounts) row.insertCell().textContent=volume.format(amount);
  }
  box.replaceChildren(table);
}

function renderEvents() {
  const {eventBars, eventsByBar, times} = state.recording;
  const count = visibleEventCount(eventBars, state.cursor);
  if (state.visibleEvents === count) return;
  state.visibleEvents = count;
  controls['jump-event'].replaceChildren(new Option('Elige un evento visible', ''),
    ...eventBars.slice(Math.max(0, count - 100), count).map(index => new Option(
      `${date.format(times[index])} · ${eventsByBar.get(index)[0].label}`, String(index))));
}

function updateTransport() {
  const {times} = state.recording;
  const atStart = state.cursor === 0;
  const atEnd = state.cursor === times.length - 1;
  controls.cursor.value = String(state.cursor);
  controls.cursor.setAttribute('aria-valuetext', `${date.format(times[state.cursor])} UTC`);
  put('position', `${integer.format(state.cursor + 1)} / ${integer.format(times.length)}`);
  put('progress', state.mode === 'history' ? `${integer.format(times.length)} puntos` : `${date.format(times[state.cursor])} UTC`);
  controls.previous.disabled = atStart;
  controls.next.disabled = atEnd;
  controls.play.disabled = atEnd;
}

function moveCursor(index, follow) {
  state.cursor = Math.max(0, Math.min(index, state.recording.times.length - 1));
  if (state.mode === 'replay') state.replayCursor = state.cursor;
  chart.setCount(state.cursor + 1, follow);
  selectBar(state.cursor);
  state.widgetCursor=state.cursor;
  state.widgets(state.widgetCursor);
  renderEvents();
  updateTransport();
  if (controls.next.disabled) pause();
}

function pause() {
  clearInterval(state.timer);
  state.timer = null;
  state.stopFeed?.();
  state.stopFeed = null;
  put('play', 'Reproducir');
}

function play() {
  if (state.mode === 'feed') {
    if (state.stopFeed || state.feedIndex >= state.base.times.length - 1) return;
    put('play', 'Pausar');
    state.stopFeed = simulatedFeed(state.base, state.feedIndex, (received, index, closed) => {
      state.feedIndex = index;
      state.recording = received;
      state.cursor = received.times.length - 1;
      chart.setRecording(received, received.times.length, {preserveView: true});
      selectBar(state.cursor);
      state.widgetCursor=closed;
      state.widgets(state.widgetCursor);
      renderEvents();
      put('progress', `${date.format(received.times.at(-1))} UTC`);
    }, status => {
      element('feed-status').textContent = status;
      if (status === 'Grabación completada') { pause(); controls.play.disabled = true; }
    });
    return;
  }
  if (state.timer || controls.play.disabled) return;
  put('play', 'Pausar');
  state.timer = setInterval(() => moveCursor(state.cursor + 1), 450);
}

function setMode(mode) {
  const wasFeed = state.mode === 'feed';
  pause();
  state.mode = mode;
  if (wasFeed) {
    state.recording = state.base;
    chart.setRecording(state.base, state.replayCursor + 1, {preserveView: true});
  }
  if (state.zones.length) showDrawings();
  setDrawing(false);
  element('draw-zone').disabled = mode === 'feed';
  syncDrawingHistory();
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  controls.transport.hidden = mode === 'history';
  controls.cursor.closest('label').hidden = mode === 'feed';
  controls.previous.hidden = mode === 'feed';
  controls.next.hidden = mode === 'feed';
  element('feed-status').hidden = mode !== 'feed';
  const positions = {history: state.recording.times.length - 1, replay: state.replayCursor, feed: state.start};
  moveCursor(positions[mode], true);
  if (mode === 'feed') {
    state.feedIndex = Math.min(state.start, state.base.times.length - 2);
    if (state.feedIndex >= 0) play();
  }
}

function timeframeMinutes(name) {
  const parts = /^(?:([mhdw])\s*(\d+)|(\d+)\s*([mhdw]))$/i.exec(name.trim());
  if (!parts) return 0;
  return Number(parts[2] ?? parts[3]) * {m:1,h:60,d:1440,w:10080}[(parts[1] ?? parts[4]).toLowerCase()];
}

function syncPivotWarning() {
  element('pivot-warning').hidden = ![...chart.pivotPlacements.values()].includes('origin');
}

function load(recording, source, {drawingKey} = {}) {
  openEditor.cancel();
  library.cancelEditor();
  element('launch').hidden = true;
  element('demo').hidden = false;
  state.recording = recording;
  state.original = state.base = recording;
  state.catalogCase = false;
  state.preset = null;
  state.drawingSerial=0;
  state.studySerial=0;
  state.undoDrawings=[];
  state.redoDrawings=[];
  element('chart-summary').open=true;
  element('benchmark').hidden = !['Carga combinada','Carga máxima'].includes(recording.symbol);
  element('bench-result').textContent = '';
  const key = element('orderflow-key');
  key.textContent = recording.layers.some(l=>l.kind==='footprint') ? 'Bid a la izquierda · Ask a la derecha · bloque destacado en el POC.' : recording.layers.some(l=>l.kind==='heatmap') ? 'Liquidez L2 · Cada franja sigue un nivel de precio. La intensidad indica el volumen en espera.' : '';
  key.hidden = !key.textContent;
  state.hasFootprints=recording.layers.some(layer=>layer.kind==='footprint' && layer.items.length);
  state.hasVolume=recording.candles.some(bar=>Number.isFinite(bar.volume) && bar.volume>0);
  state.drawingKey=drawingKey ?? [recording.symbol,recording.timeframe,recording.times[0],recording.times.at(-1)].join('|');
  state.zones=library.restore().filter(layer=>!recording.layers.some(base=>base.id===layer.id));
  state.drawingId = 'manual-zone';
  while (recording.layers.some(layer => layer.id === state.drawingId)) state.drawingId += '-local';
  state.price = new Intl.NumberFormat('es-CO', {minimumFractionDigits: recording.priceDigits, maximumFractionDigits: recording.priceDigits});
  const firstEntry = recording.eventBars.find(index => recording.eventsByBar.get(index).some(event => event.kind === 'entry'));
  state.start = Math.min(recording.times.length - 1, firstEntry ?? recording.eventBars[0] ?? 69);
  state.replayCursor = state.start;
  state.visibleEvents = -1;
  controls.cursor.max = String(recording.times.length - 1);
  put('source', source);
  put('instrument', `${recording.symbol} · ${recording.timeframe}`);
  element('summary-symbol').textContent = `${recording.symbol} · ${recording.timeframe}`;
  paintTimes.length = 0;
  chart.setRecording(recording,state.replayCursor+1);
  chart.setTimelineMarkers(recording.events.filter(event=>event.kind==='entry' || event.kind==='exit'));
  toolsRail.reset();
  syncPivotWarning();
  element('chart-style').disabled = element('superimpose').disabled = !recording.candles.length;
  buttons.find(button => button.dataset.mode === 'feed').hidden = recording.candles.length < 2;
  const higher = element('superimpose');
  const base = timeframeMinutes(recording.timeframe);
  const available = [1,3,5,10,15,20,30,60,120,240,360,720,1440,2880,10080].filter(minutes=>{
    if (!base || minutes<=base || minutes%base!==0) return false;
    let previous=-1, count=0;
    const interval=minutes*60000;
    return recording.times.some(time=>{
      const bucket=Math.floor(time/interval);
      count=bucket===previous ? count+1 : 1;
      previous=bucket;
      return count===minutes/base;
    });
  });
  higher.replaceChildren(new Option('Oculto','0'),...available.map(minutes=>new Option(
    minutes>=1440 ? minutes/1440+' d' : minutes>=60 ? minutes/60+' h' : minutes+' min',String(minutes*60000))));
  higher.value=available.includes(recording.superimpose/60000) ? String(recording.superimpose) : '0';
  higher.disabled=!available.length || !recording.candles.length;
  chart.setSuperimpose(Number(higher.value));
  chart.higherOnly=false;
  chart.displayTimeframe=undefined;
  element('higher-only').checked=false;
  element('higher-only').disabled=!Number(higher.value);
  state.widgets = chartWidgets({overlay: element('overlay-widgets'), below: element('below-widgets'),
    floating: element('floating-widgets')}, recording, action => {
    if (action === 'latest') chart.setOffset(chart.maxOffset);
    if (action === 'play') state.timer ? pause() : play();
  },id=>!chart.hiddenLayers.has(id) && chart.drawingVisibility.widgets!==false,()=>chart.selectionEffects.options);
  for (const layer of recording.layers) chart.setLayerVisible(layer.id, layer.visible !== false);
  renderToggles();
  setMode('replay');
  if (state.zones.length) showDrawings();
}

function renderToggles(toggles=element('layer-toggles')) {
  const recording=state.recording;
  const inTree=toggles.id==='object-tree-list';
  toggles.replaceChildren();
  const groups=new Map();
  for (const layer of recording.layers) {
    const key=layer.group ?? layer.id;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(layer);
  }
  for (const members of groups.values()) {
    const layer=members.find(l=>l.referenceValue==null) ?? members[0];
    const name=layer.groupName ?? layer.name;
    const widget=['table','button'].includes(layer.kind);
    const drawing=state.zones.find(item=>item.id===layer.id);
    const visible=members.some(item=>!chart.hiddenLayers.has(item.id));
    function setVisible(value) {
      if (drawing) {
        if (!value && state.activeDrawing===drawing.id) setDrawing(false);
        updateDrawing(drawing.id,{visible:value});
      } else {
        for (const member of members) chart.setLayerVisible(member.id,value);
        if (widget) state.widgets(state.widgetCursor);
        else if (value && layer.kind==='footprint') chart.focusFootprint();
        selectBar(state.selected);
        if (inTree) renderToggles();
        else updateObjectTree();
      }
    }
    const row=document.createElement('div');
    row.className='layer-row';
    if (inTree) {
      row.dataset.objectId=layer.id;
      row.dataset.visible=String(visible);
      row.dataset.selected=String(drawing?.id===state.activeDrawing);
      const title=document.createElement(widget ? 'span' : 'button');
      title.className='object-name';
      title.textContent=name;
      if (!widget) {
        title.type='button';
        title.disabled=!visible;
        title.onclick=()=>{
          element('object-tree').close();
          if (drawing) {
            editDrawing(drawing.id);
            chart.flashObject(drawing.id,layer.panel);
          } else {
            setDrawing(false);
            chart.setSelectedObject({id:layer.id,pane:layer.panel});
          }
        };
      }
      row.append(title);
      if (drawing) row.append(treeButton('lock-mark',drawing.locked ? 'Desbloquear' : 'Bloquear',drawing.locked,
        ()=>updateDrawing(drawing.id,{locked:!drawing.locked})));
      row.append(treeButton('eye-mark',visible ? 'Ocultar' : 'Mostrar',!visible,()=>setVisible(!visible)));
    } else {
      const label=document.createElement('label');
      const input=document.createElement('input');
      input.type='checkbox';
      input.checked=visible;
      input.onchange=()=>setVisible(input.checked);
      label.append(input,' '+name);
      row.append(label);
    }
    function treeButton(icon,action,pressed,run) {
      const button=document.createElement('button');
      button.type='button';
      button.setAttribute('aria-label',action+' '+name);
      button.setAttribute('aria-pressed',String(Boolean(pressed)));
      button.title=action;
      const mark=document.createElement('i');
      mark.className=icon;
      mark.setAttribute('aria-hidden','true');
      button.append(mark);
      button.onclick=()=>{
        run();
        const updated=[...toggles.querySelectorAll('[data-object-id]')].find(item=>item.dataset.objectId===layer.id);
        updated?.querySelector('.'+icon)?.parentElement.focus({preventScroll:true});
      };
      return button;
    }
    const settings = document.createElement('button');
    settings.textContent='⋯';settings.setAttribute('aria-label','Settings · '+name);
    settings.onclick=()=>{element('object-tree').close();openEditor(layer.id);};
    if (!widget) row.append(settings);
    else if (!inTree) row.append(Object.assign(document.createElement('small'),{textContent:'Widget'}));
    toggles.append(row);
  }
  if (toggles===element('layer-toggles')) {
    element('layer-options').hidden=!toggles.children.length;
    updateObjectTree();
  }
}

function updateObjectTree() {
  if (element('object-tree').open) renderToggles(element('object-tree-list'));
}

const builtInStudies=['SMA','EMA','RSI','DEMA','TEMA','MassIndex'];
function addIndicator(study) {
  const base=state.base;
  if (!base.candles.length) return;
  const period=study==='MassIndex'?9:study==='RSI'?14:20;
  let id;
  do { id='added-'+study+'-'+(++state.studySerial); }
  while (base.layers.some(layer=>layer.id===id));
  const oscillator=['RSI','MassIndex'].includes(study);
  if (oscillator && base.panels.length>=8) return;
  const panel=oscillator?id:'main';
  const added={id,name:study+' '+period,group:id,groupName:study,kind:'line',panel,study,period,color:'#7195dc',
    items:studyValues(study,base.candles,period,25)};
  const layers=[...base.layers,added];
  if (study==='RSI') for (const [name,referenceValue] of [['Upper',70],['Lower',30]]) {
    layers.push({id:id+'-'+name,group:id,groupName:'RSI',name,referenceValue,panel,kind:'segment',dash:'dashed',
      color:'#748198',items:[{time:base.times[0],to:base.times.at(-1),value:referenceValue,toValue:referenceValue}]});
  }
  const panels=oscillator?[...base.panels,{id:panel,name:study}]:base.panels;
  refreshStudies({...base,version:2,layers,panels});
  element('indicator-picker').close();
}

function renderIndicatorPicker() {
  const filter=element('indicator-search').value.trim().toLowerCase();
  element('add-indicator-list').replaceChildren(...builtInStudies.filter(study=>study.toLowerCase().includes(filter)).map(study=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=study+' ＋';button.disabled=!state.base.candles.length;
    button.onclick=()=>addIndicator(study);
    return button;
  }));
  const examples=element('study-examples');
  examples.replaceChildren(...[...element('catalog').options].filter(option=>option.value && option.text.toLowerCase().includes(filter)).map(option=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=option.text;
    button.onclick=()=>{element('indicator-picker').close();element('catalog').value=option.value;
      element('catalog').dispatchEvent(new Event('change'));};
    return button;
  }));
  examples.parentElement.open=Boolean(filter);
}
function closeMenu(name) {
  const menu=element(name);
  if (menu.matches(':popover-open')) menu.hidePopover();
}
element('open-indicator-picker').onclick=()=>{
  closeMenu('chart-menu');element('indicator-search').value='';renderIndicatorPicker();element('indicator-picker').showModal();
};
element('indicator-search').oninput=renderIndicatorPicker;
function openObjectTree() {
  closeMenu('chart-menu');
  element('object-tree-symbol').textContent=state.recording.symbol+' · '+state.recording.timeframe;
  element('object-tree').showModal();
  updateObjectTree();
}
element('open-object-tree').onclick=openObjectTree;
element('open-chart-appearance').onclick=()=>{closeMenu('chart-menu');openEditor();};
element('restore-panes').onclick=()=>chart.togglePane(null);
element('superimpose-wicks').onchange=event=>{chart.superimposeWicks=event.target.checked;chart.schedule();};
function hideDrawing() {
  const drawing=state.zones.find(item=>item.id===state.activeDrawing);
  if (!drawing) return;
  rememberDrawings();
  drawing.visible=false;
  setDrawing(false);
  showDrawings();
}
const visibilityMenu=element('chart-visibility');
const visibilityControls=[['indicators','indicadores'],['trades','posiciones y órdenes']];
function syncChartVisibility() {
  const anyHidden=visibilityControls.some(([key])=>chart.drawingVisibility[key]===false);
  element('draw-visibility').dataset.obscured=String(anyHidden);
  for (const [key,name] of visibilityControls) {
    const hidden=chart.drawingVisibility[key]===false;
    const button=element('visibility-'+key);
    button.textContent=(hidden ? 'Mostrar ' : 'Ocultar ')+name;
    button.setAttribute('aria-pressed',String(hidden));
  }
}
for (const [key] of visibilityControls) element('visibility-'+key).onclick=()=>{
  chart.drawingVisibility[key]=chart.drawingVisibility[key]===false;
  syncChartVisibility();
  if (key==='indicators' && chart.drawingVisibility.indicators===false && chart.selectedObject?.id!=='candles')
    chart.setSelectedObject(null);
  selectBar(state.selected);
  chart.schedule();
};
function positionVisibilityMenu() {
  if (!visibilityMenu.matches(':popover-open')) return;
  const anchor=element('draw-visibility').getBoundingClientRect();
  visibilityMenu.style.left=Math.max(8,Math.min(anchor.right-visibilityMenu.offsetWidth,innerWidth-visibilityMenu.offsetWidth-8))+'px';
  const above=anchor.top-visibilityMenu.offsetHeight-6;
  visibilityMenu.style.top=(above>=8 ? above : Math.min(anchor.bottom+6,innerHeight-visibilityMenu.offsetHeight-8))+'px';
}
visibilityMenu.addEventListener('toggle',positionVisibilityMenu);
window.addEventListener('resize',positionVisibilityMenu);
function orderDrawing(front) {
  const drawing=state.zones.find(item=>item.id===state.activeDrawing);
  if (!drawing) return;
  rememberDrawings();
  const orders=state.zones.map(item=>item.order ?? 0);
  drawing.order=front ? Math.max(0,...orders)+1 : Math.min(0,...orders)-1;
  showDrawings();
  closeMenu('draw-order');
}
for (const [id,front] of [['draw-front',true],['draw-back',false]])
  element(id).onclick=()=>orderDrawing(front);

buttons.forEach(button=>button.addEventListener('click',()=>{setMode(button.dataset.mode);closeMenu('chart-menu');}));
let request = 0;
async function openExample(name) {
  const current = ++request;
  controls.error.hidden = true;
  try {
    if (['analysis','price'].includes(name)) {
      load(name === 'analysis' ? analysisRecording() : exampleRecording(),'Grabación sintética');
      return;
    }
    const stress = name === 'stress' || name === 'dense';
    const rec = await (stress ? stressRecording(name === 'dense') : catalogRecording(name));
    if (request !== current) return;
    const native = rec.layers.some(layer => ['DEMA','TEMA','MassIndex'].includes(layer.study));
    load(rec, native ? 'Cálculo ChartTropy · datos sintéticos' : 'Cálculo TradeTropy · datos sintéticos');
    state.catalogCase = !stress;
    setMode('history');
    if (name === 'Footprint') { chart.focusFootprint(); element('chart-summary').open=false; }
    else if (name !== 'Heatmap' && !stress) {
      // Some indicators only emit occasional marks. Open at the most recent one.
      const marks = rec.layers.flatMap(l=>l.items.filter(i=>i.availableAt || i.time));
      const last = marks.reduce((t,i)=>Math.max(t,i.confirmedFrom != null ? i.availableAt : i.to ?? i.time),0);
      const index = rec.times.indexOf(last);
      if (index >= 0 && index < rec.times.length - chart.span / 2) chart.setOffset(index - chart.span / 2);
    }
  } catch (err) { if (request === current) {put('error',err.message);controls.error.hidden=false;} }
}
element('example').addEventListener('change', event => {element('catalog').value='';openExample(event.target.value);});
element('catalog').addEventListener('change', event => {
  if (!event.target.value) return;
  element('example').value = [...element('example').options].some(o=>o.value===event.target.value) ? event.target.value : '';
  openExample(event.target.value);
});
catalogNames().then(names => { for (const name of names) element('catalog').add(new Option(name,name)); })
  .catch(() => {element('catalog').options[0].textContent='Catálogo sin generar';});
element('drawing-image').onchange=event=>{
  const file=event.target.files[0];
  event.target.value='';
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size>350*1024) {
    setDrawing(false,'Elige un PNG, JPG o WebP de hasta 350 KB.');return;
  }
  const reader=new FileReader();
  reader.onload=()=>{state.drawingImage=reader.result;element('drawing-image-field').hidden=true;startDrawing();};
  reader.onerror=()=>setDrawing(false,'No fue posible leer la imagen.');
  reader.readAsDataURL(file);
};
element('drawing-tool').onchange=event=>{
  setDrawing(false);
  element('drawing-image-field').hidden=event.target.value!=='image';
  element('drawing-text').hidden=!textTools.has(event.target.value);
  if (textTools.has(event.target.value)) element('drawing-text').value=textTools.get(event.target.value);
};
element('run-bench').onclick = async event => {
  const button = event.currentTarget, rec = state.recording, original = chart.offset;
  const paint = [], frames = [];
  const listener = chart.onPaint;
  let previous = null;
  button.disabled = true;
  chart.onPaint = ms => {paint.push(ms);listener(ms);};
  try {
    for (let i=0;i<181 && rec===state.recording;i++) {
      chart.setOffset(chart.maxOffset - (1 - Math.cos(i * .045)) * 65);
      const time = await new Promise(requestAnimationFrame);
      if (previous!==null) frames.push(time-previous);
      previous=time;
    }
    if (rec!==state.recording) return;
    const p95 = arr => arr.sort((a,b)=>a-b)[Math.ceil(.95*arr.length)-1];
    element('bench-result').textContent = rec.layers.length + ' capas · ' + frames.length + ' cuadros · p95 dibujo ' +
      milliseconds.format(p95(paint)) + ' ms · intervalo p95 ' + milliseconds.format(p95(frames)) + ' ms';
  } finally {
    chart.onPaint=listener; button.disabled=false;
    if (rec===state.recording) chart.setOffset(original);
  }
};
element('superimpose').addEventListener('change', event => {
  const interval=Number(event.target.value);
  chart.setSuperimpose(interval);
  syncDisplayTimeframe();
  element('higher-only').disabled=!interval;
  selectBar(state.selected);
  inspectBar(state.hover);
});
element('higher-only').onchange=event=>{chart.higherOnly=event.target.checked;syncDisplayTimeframe();selectBar(state.selected);inspectBar(state.hover);chart.schedule();};
element('reset-scales').onclick=()=>chart.resetScales();
element('workspace-width').oninput=event=>document.querySelector('.workspace').style.setProperty('--sidebar-width', event.target.value+'%');
controls.navigation.addEventListener('change', () => chart.setNavigation(controls.navigation.value));
function startDrawing() {
  const tool=element('drawing-tool').value;
  const limit=drawingById.get(tool)?.points ?? 1;
  const instruction=pathTool() ? 'Arrastra la cruz, toca para marcar y da doble toque para terminar.'
    : ['brush','highlighter'].includes(tool) ? 'Arrastra sobre el gráfico para trazar.'
    : positionTools.has(tool) ? 'Marca la entrada. Luego arrastra TP, SL o el extremo derecho.'
    : 'Marca '+limit+(limit===1?' punto.':' puntos. En móvil, arrastra la cruz y toca para confirmar.');
  setDrawing(true,instruction);
  controls.chart.focus({preventScroll:true});
}
element('draw-zone').addEventListener('click',()=>{if (state.drawing) setDrawing(false);else startDrawing();});
function syncDrawingHistory() {
  element('undo-zone').disabled=state.mode==='feed' || !state.undoDrawings.length;
  element('redo-zone').disabled=state.mode==='feed' || !state.redoDrawings.length;
}
function restoreDrawingHistory(from,to) {
  if (!from.length || state.mode==='feed') return;
  setDrawing(false);
  to.push(state.zones);
  state.zones=from.pop();
  showDrawings();
}
element('undo-zone').onclick=()=>restoreDrawingHistory(state.undoDrawings,state.redoDrawings);
element('redo-zone').onclick=()=>restoreDrawingHistory(state.redoDrawings,state.undoDrawings);
element('finish-edit').onclick=()=>{
  if (pathTool() && state.drawing?.length>=minimumPoints(element('drawing-tool').value)) commitDrawing();
  else setDrawing(false);
};
document.addEventListener('keydown', event=>{
  if (event.defaultPrevented || document.querySelector('#editor[open],#drawing-inspector[open]')) return;
  if (event.key==='Escape') {
    if (state.drawing || chart.editHandles) setDrawing(false);
    chart.clearTouchCursor();
  }
  if (event.key==='Tab' && chart.editHandles && event.target===controls.chart) setDrawing(false);
  if (event.key==='Enter' && event.target===controls.chart && pathTool() && state.drawing?.length>=minimumPoints(element('drawing-tool').value)) { event.preventDefault(); commitDrawing(); }
});
document.addEventListener('pointerdown',event=>{
  if (chart.editHandles && event.target!==controls.chart && !event.target.closest('#finish-edit,#selected-drawing,#drawing-quick-actions,#draw-order,.drawing-popover,dialog')) setDrawing(false);
});
element('right-margin-mode').addEventListener('change', event => chart.setRightMarginMode(event.target.value));
element('show-summary').addEventListener('change', event => {
  element('chart-summary').hidden = !event.target.checked;
});
element('show-tooltip').addEventListener('change', () => inspectBar(state.hover));
element('chart-settings').addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary').focus();
  }
});
element('chart-style').addEventListener('change', event => {
  chart.setStyle(event.target.value);
  const label = event.target.selectedOptions[0].textContent;
  controls.chart.setAttribute('aria-label', `${label}. Usa las flechas para mover la vista y más o menos para cambiar el zoom.`);
});
const narrowChart=matchMedia('(max-width: 730px)');
const rightMarginField=document.querySelector('[data-margin=right]');
const wideRightMargin=rightMarginField.valueAsNumber;
function syncChartEdges() {
  chart.edgeToEdge=narrowChart.matches;
  if (!rightMarginField.dataset.edited) {
    rightMarginField.value=narrowChart.matches ? 0 : wideRightMargin;
    chart.setMargins({right:rightMarginField.valueAsNumber});
  } else if (chart.recording) chart.setOffset(chart.followEnd ? chart.maxOffset : chart.offset);
}
narrowChart.addEventListener('change',syncChartEdges);
syncChartEdges();
for (const field of document.querySelectorAll('[data-margin]')) {
  field.addEventListener('input', () => {
    if (!field.validity.valid) return;
    if (field===rightMarginField) field.dataset.edited='true';
    chart.setMargins({[field.dataset.margin]: field.valueAsNumber});
  });
}
element('return-latest').onclick=()=>chart.setOffset(chart.maxOffset);
element('scale-auto').onclick=()=>chart.setAutoPrice(chart.axisRanges.has('main'));
element('scale-log').onclick=()=>chart.setPriceScale(chart.priceScale==='log'?'linear':'log');
element('focus-chart').onclick=event=>{
  const enabled=document.body.classList.toggle('chart-focus');
  event.currentTarget.setAttribute('aria-pressed',String(enabled));
};
function syncDisplayTimeframe() {
  const minutes=chart.superimpose/60000;
  chart.displayTimeframe=chart.higherOnly && minutes ? minutes%1440===0 ? 'D'+minutes/1440 :
    minutes%60===0?'H'+minutes/60:'M'+minutes : undefined;
}
controls.previous.addEventListener('click', () => { pause(); moveCursor(state.cursor - 1, true); });
controls.next.addEventListener('click', () => { pause(); moveCursor(state.cursor + 1, true); });
controls.play.addEventListener('click', () => state.timer || state.stopFeed ? pause() : play());
controls.cursor.addEventListener('input', () => { pause(); moveCursor(Number(controls.cursor.value), true); });
controls['jump-event'].addEventListener('change', () => {
  if (!controls['jump-event'].value) return;
  const index = Number(controls['jump-event'].value);
  chart.setOffset(index - chart.span / 2);
  selectBar(index);
});
controls.recording.addEventListener('change', async () => {
  const [file] = controls.recording.files;
  if (!file) return;
  controls.recording.disabled = true;
  controls.error.hidden = true;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('La grabación supera los 20 MB.');
    ++request;
    element('catalog').value = element('example').value = '';
    load(readRecording(JSON.parse(await file.text())), `Archivo local · ${file.name}`);
  } catch (error) {
    put('error', error instanceof SyntaxError ? 'El archivo no contiene JSON válido.' : error.message);
    controls.error.hidden = false;
  } finally {
    controls.recording.value = '';
    controls.recording.disabled = false;
  }
});

const snapshotDialog=element('snapshot-dialog');
const snapshotPreview=element('snapshot-preview');
const snapshotStatus=element('snapshot-status');
const snapshotDownload=element('snapshot-download');
const snapshotOpen=element('snapshot-open');
const snapshotShare=element('snapshot-share');
let snapshotUrl, snapshotRequest=0;
snapshotDialog.onclose=()=>{snapshotRequest++;};
element('snapshot-chart').onclick=()=>{
  const requestId=++snapshotRequest;
  const filename=(state.recording.symbol.replace(/[^\w.-]+/g,'-') || 'ChartTropy')+'.png';
  snapshotPreview.hidden=snapshotDownload.hidden=snapshotOpen.hidden=snapshotShare.hidden=true;
  snapshotStatus.textContent='Preparando la captura…';
  if (!snapshotDialog.open) snapshotDialog.showModal();
  const showError=()=>{snapshotStatus.textContent='No se pudo generar la captura del gráfico.';};
  try {
    const capture=document.createElement('canvas');
    capture.width=chart.canvas.width;
    capture.height=chart.canvas.height;
    const ctx=capture.getContext('2d',{alpha:false});
    ctx.fillStyle=chart.colors.paper;
    ctx.fillRect(0,0,capture.width,capture.height);
    ctx.drawImage(chart.canvas,0,0);
    capture.toBlob(blob=>{
      if (requestId!==snapshotRequest || !snapshotDialog.open) return;
      if (!blob) {showError();return;}
      if (snapshotUrl) URL.revokeObjectURL(snapshotUrl);
      snapshotUrl=URL.createObjectURL(blob);
      snapshotPreview.src=snapshotDownload.href=snapshotOpen.href=snapshotUrl;
      snapshotDownload.download=filename;
      snapshotPreview.hidden=snapshotOpen.hidden=false;
      snapshotDownload.hidden=!window.isSecureContext;
      const files=[new File([blob],filename,{type:'image/png'})];
      const share=window.isSecureContext && typeof navigator.share==='function' && navigator.canShare?.({files});
      snapshotShare.hidden=!share;
      snapshotShare.onclick=async()=>{
        try {await navigator.share({files});}
        catch (error) {
          if (error.name!=='AbortError') snapshotStatus.textContent='No se pudo compartir. Usa Guardar PNG.';
        }
      };
      snapshotStatus.textContent=window.isSecureContext ? '' :
        'Puedes abrir la imagen o mantenerla presionada. Para descargar directamente, abre ChartTropy por HTTPS.';
    },'image/png');
  } catch {showError();}
};

function paperTicket(url) {
  const ticket=element('paper-ticket');
  const form=element('paper-order');
  const positions=element('paper-positions');
  const status=element('paper-status');
  ticket.hidden=false;
  const values=form.elements;
  values.kind.onchange=()=>{
    values.price.required=values.kind.value!=='market';
    values.limit.required=values.kind.value==='stop_limit';
    values.price.parentElement.hidden=!values.price.required;
    values.limit.parentElement.hidden=!values.limit.required;
  };
  async function send(payload,submitted) {
    const buttons=[...submitted.querySelectorAll('button')];
    if (buttons.some(button=>button.disabled)) return;
    for (const button of buttons) button.disabled=true;
    try {
      const reply=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if (!reply.ok) throw Error('El servidor rechazó la solicitud.');
      status.textContent='Solicitud enviada al motor de simulación.';
    } catch (error) {
      status.textContent=error.message;
    } finally {
      for (const button of buttons) button.disabled=false;
    }
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const payload={action:'place'};
    for (const [key,value] of new FormData(form)) if (String(value).trim()) payload[key]=value;
    send(payload,form);
  };
  let previous='';
  return recording=>{
    const active=(recording.trades ?? []).filter(trade=>trade.ticket && trade.exitTime==null);
    const identity=JSON.stringify(active);
    if (identity===previous) return;
    previous=identity;
    positions.replaceChildren();
    for (const trade of active) {
      const item=document.createElement('form');
      const title=document.createElement('strong');
      title.textContent=(trade.pending?'Orden ':'Posición ')+trade.side.toUpperCase()+' '+trade.entry;
      item.append(title);
      if (!trade.pending) for (const [side,value] of [['sl',trade.stop],['tp',trade.target]]) {
        const label=document.createElement('label');
        label.textContent=side.toUpperCase();
        const field=document.createElement('input');
        field.type='number';field.step='any';field.min='0';field.name=side;field.value=value ?? 0;
        label.append(field);item.append(label);
      }
      const actions=trade.pending ? [['cancel','Cancelar orden']] : [['modify','Guardar niveles'],['close','Cerrar posición']];
      for (const [action,label] of actions) {
        const button=document.createElement('button');
        button.type='submit';button.value=action;button.textContent=label;
        item.append(button);
      }
      item.onsubmit=event=>{
        event.preventDefault();
        const action=event.submitter?.value;
        if (!action) return;
        const fields=Object.fromEntries([...new FormData(item)].map(([name,value])=>[name,value || 0]));
        send({action,ticket:trade.ticket,...fields},item);
      };
      positions.append(item);
    }
  };
}

function hostView(host) {
  const options=host.options ?? {};
  document.body.dataset.chartHost=host.stream ? 'live' : 'history';
  if (options.analysis) document.body.dataset.chartAnalysis='true';
  document.title=options.title ?? 'TradeTropy';
  if (options.capture) {
    document.body.dataset.chartCapture='true';
    chart.opaqueCanvasFrame=true;
  }
  if (options.theme) openEditor.setPalette(options.theme==='dark' ? 'Grafito' : 'Porcelana');
  chart.canvas.style.height='clamp(300px,'+(options.height ?? 470)+'px,85dvh)';
  element('demo').style.maxWidth=(options.width ?? 1200)+'px';
  for (const name of ['header','footer']) {
    const note=element('host-'+name);
    note.textContent=options[name+'_text'] ?? '';
    note.hidden=!note.textContent;
  }
  if (options.stats) {
    const info=element('host-stats');
    for (const [key,value] of Object.entries(options.stats)) {
      const name=document.createElement('dt');
      const field=document.createElement('dd');
      name.textContent=key;
      field.textContent=value;
      info.querySelector('dl').append(name,field);
    }
    info.hidden=false;
  }
  chart.setStyle(options.style ?? 'candle');
  chart.superimposeWicks=Boolean(options.superimposeWicks);

  const showPaper=host.paper ? paperTicket(host.paper) : null;
  function display(recording) {
    showPaper?.(recording);
    if (!state.recording || recording.symbol!==state.recording.symbol ||
        recording.times.at(-1)<state.recording.times.at(-1)) {
      load(recording, host.stream ? 'TradeTropy · En vivo' : 'TradeTropy · Histórico');
      setMode('history');
      if (options.analysis) {
        chart.span=Math.min(190,recording.times.length);
        chart.setOffset(chart.maxOffset);
      }
      if (recording.layers.some(layer=>layer.kind==='footprint')) chart.focusFootprint();
    } else {
      const prior=state.recording.times;
      if (!chart.followEnd && prior[0]!==recording.times[0]) {
        const elapsed=prior.indexOf(recording.times[0]);
        if (elapsed>=0) chart.offset-=elapsed;
      }
      state.recording=state.base=state.original=recording;
      controls.cursor.max=String(recording.times.length-1);
      chart.setRecording(recording,recording.times.length,{preserveView:true});
      moveCursor(recording.times.length-1,chart.followEnd);
    }
    chart.setTimelineMarkers(recording.events.filter(event=>event.kind==='entry' || event.kind==='exit'));
    requestAnimationFrame(()=>{document.body.dataset.chartReady='true';});
    if (host.stream) {controls.transport.hidden=true;element('host-transport').hidden=!host.controls;}
  }
  if (host.recording) display(readRecording(host.recording));
  if (!host.stream) return;
  const close=connectLive(host.stream,{
    onStatus(status) {
      element('feed-status').hidden=false;
      element('feed-status').textContent=status==='connected'?'Conectado':'Reconectando…';
    },
    onRecording:display
  });
  window.addEventListener('pagehide',close,{once:true});
  async function command(action,value) {
    try {
      const response=await fetch(host.controls,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})});
      if (!response.ok) throw Error('El servidor rechazó la acción.');
    } catch (error) {
      element('feed-status').hidden=false;
      element('feed-status').textContent=error.message;
    }
  }
  for (const button of document.querySelectorAll('[data-host-command]'))
    button.onclick=()=>command(button.dataset.hostCommand);
  element('host-speed').onchange=event=>command('speed',Number(event.target.value));
}

const host=document.getElementById('chartropy-host');
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => chart.refreshTheme());
if (host) {
  try {
    hostView(JSON.parse(host.textContent));
  } catch (error) {
    element('demo').hidden=false;
    controls.error.hidden=false;
    put('error',error.message);
  }
} else load(exampleRecording(), 'Grabación sintética');
