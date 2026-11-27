import {drawingCatalog,drawingById,defaultFavorites,filledDrawingTools,textDrawingTools} from '../src/drawings.mjs';
import {positionToolbar,watchToolbarScroll} from '../src/toolbar-position.mjs';
import {positionAnchors,positionDefaults,positionEntryWidth,positionStatFields,positionTools} from '../src/position-drawing.mjs';

import {colors,colorPicker,strokePicker} from './style-controls.mjs';
import {settingsWindow} from './settings-window.mjs';

const byId=id=>document.getElementById(id);
const key='chartropy.drawings.v1';
const empty=settings=>settings ?? {};

function read() {
  try {return empty(JSON.parse(localStorage.getItem(key)));}
  catch {return {};}
}
function store(data) {
  try {localStorage.setItem(key,JSON.stringify(data));}
  catch { /* The editor still works when storage is unavailable. */ }
}
function button(label,action,attrs={}) {
  return Object.assign(document.createElement('button'),{type:'button',textContent:label,onclick:action,...attrs});
}
function label(title,field) {
  const picker=field.tagName==='DETAILS';
  const node=document.createElement(picker ? 'div' : 'label');
  if (picker) node.className='style-field';
  node.append(title,field);
  return node;
}
function optionField(options,value) {
  const node=document.createElement('select');
  for (const [id,name] of options) node.add(new Option(name,id));
  node.value=String(value);
  return node;
}
function input(type,value,attrs={}) {
  const field=Object.assign(document.createElement('input'),{type,...attrs});
  if (type==='checkbox') field.checked=Boolean(value);
  else field.value=value;
  return field;
}

export function drawingLibrary(chart,callbacks) {
  const saved=read();
  saved.recordings=empty(saved.recordings);
  saved.templates=empty(saved.templates);
  saved.favorites=Array.isArray(saved.favorites) ? saved.favorites : [...defaultFavorites];
  document.documentElement.dataset.drawingSurface=saved.surface ?? 'theme';
  const catalog=byId('drawing-library'), manager=byId('drawing-manager'), editor=byId('drawing-inspector');
  const tabs=byId('drawing-tabs'), cards=byId('drawing-cards'), search=byId('drawing-search');
  const controls={locked:false,keep:false,scope:'visible'};
  const colorKey=tool=>textDrawingTools.has(tool) ? 'color' : 'strokeColor';
  const colorTitle=tool=>textDrawingTools.has(tool) ? 'Color' : positionTools.has(tool) ? 'Color de entrada' : 'Color del trazo';
  const visibleColor=(layer,key)=>layer[key] ?? layer.color ?? chart.colors.ink;
  const shorten=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('es');
  const recordKey=()=>callbacks.identity();
  let category='Favoritos', selected;

  function notifyFavorites() {
    callbacks.favorites(saved.favorites,saved.onChart===true);
  }
  function renderCatalog() {
    const names=['Favoritos','Herramientas',...new Set(drawingCatalog.map(tool=>tool.category))];
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.textContent===category));
    if (!tabs.children.length) for (const name of names) {
      const tab=button(name,()=>{category=name;search.value='';renderCatalog();});
      tab.setAttribute('aria-pressed',String(name===category));
      tabs.append(tab);
    }
    const query=shorten(search.value.trim());
    cards.replaceChildren();
    if (!query && category==='Herramientas') {
      renderControls();
      return;
    }
    const filtered=drawingCatalog.filter(tool=>query ? shorten(tool.name+' '+tool.alias+' '+tool.category).includes(query) :
      category==='Favoritos' ? saved.favorites.includes(tool.id) : tool.category===category);
    let previousCategory;
    for (const tool of filtered) {
      if (!query && category==='Favoritos' && tool.category!==previousCategory) {
        const heading=document.createElement('h3');
        heading.textContent=tool.category;
        cards.append(heading);
        previousCategory=tool.category;
      }
      const card=document.createElement('article');
      const choose=button('',()=>{
        catalog.close();
        callbacks.choose(tool.id);
      },{className:'drawing-card-action'});
      const icon=document.createElement('b');
      icon.textContent=tool.icon;
      icon.setAttribute('aria-hidden','true');
      const caption=document.createElement('span');
      caption.textContent=tool.name;
      choose.append(icon,caption);
      const favorite=saved.favorites.includes(tool.id);
      const star=button(favorite?'★':'☆',()=>{
        saved.favorites=favorite ? saved.favorites.filter(id=>id!==tool.id) : [...saved.favorites,tool.id];
        store(saved);
        notifyFavorites();
        renderCatalog();
        [...cards.querySelectorAll('[data-favorite]')].find(candidate=>candidate.dataset.favorite===tool.id)?.focus({preventScroll:true});
      },{className:'drawing-star'});
      star.dataset.favorite=tool.id;
      star.setAttribute('aria-label',(favorite?'Quitar de favoritos · ':'Añadir a favoritos · ')+tool.name);
      star.setAttribute('aria-pressed',String(favorite));
      card.append(choose,star);
      cards.append(card);
    }
    if (!filtered.length) cards.append(Object.assign(document.createElement('p'),{textContent:'No hay herramientas en esta vista.'}));
  }

  function renderControls() {
    function withState(key, name) {
      const field=input('checkbox',controls[key]);
      field.onchange=()=>{controls[key]=field.checked;callbacks.controls(controls);};
      return label(name,field);
    }
    const scope=optionField([['visible','Mostrar todo'],['drawings','Ocultar dibujos'],['indicators','Ocultar indicadores'],
      ['events','Ocultar eventos de operación'],['all','Ocultar dibujos, indicadores y eventos']],controls.scope);
    scope.onchange=()=>{controls.scope=scope.value;callbacks.controls(controls);};
    const magnet=optionField([['off','Apagado'],['soft','Débil'],['strong','Fuerte']],chart.magnet);
    magnet.onchange=()=>{
      const main=byId('magnet-mode');
      main.value=magnet.value;
      main.dispatchEvent(new Event('change'));
    };
    const section=document.createElement('section');
    section.className='drawing-controls';
    section.append(button('Medir',()=>{catalog.close();callbacks.choose('measure');}),
      button('Borrador',()=>{catalog.close();chart.setCursor({mode:'erase'});byId('tools-rail').dispatchEvent(new Event('cursorchange'));}),
      withState('keep','Seguir dibujando'),withState('locked','Bloquear dibujos'),
      label('Visibilidad',scope),label('Imán',magnet),
      button('Acercar',()=>chart.zoom(.8)),button('Alejar',()=>chart.zoom(1.25)),
      button('Gestionar dibujos',()=>{catalog.close();showManager();}));
    cards.append(section);
  }

  function save() {
    if (!recordKey()) return;
    const layers=callbacks.all();
    if (layers.length) saved.recordings[recordKey()]={symbol:callbacks.symbol(),layers};
    else delete saved.recordings[recordKey()];
    store(saved);
  }
  function restore() {
    const layers=saved.recordings[recordKey()]?.layers;
    return Array.isArray(layers) ? structuredClone(layers) : [];
  }

  function showManager() {
    const list=byId('drawing-manager-list');
    list.replaceChildren();
    const items=Object.entries(saved.recordings);
    if (!items.length) {
      const message=document.createElement('p');
      message.textContent='Aquí aparecerán los dibujos guardados en este navegador.';
      list.append(message);
    }
    for (const [recording,group] of items) {
      const details=document.createElement('details');
      details.open=recording===recordKey();
      const summary=document.createElement('summary');
      summary.textContent=group.symbol+' · '+group.layers.length+(group.layers.length===1?' dibujo':' dibujos');
      details.append(summary);
      for (const drawing of group.layers) {
        const row=document.createElement('div');
        row.className='drawing-manager-row';
        const name=document.createElement('span');
        name.textContent=drawing.name;
        row.append(name);
        if (recording===recordKey()) {
          row.append(button('Ajustar',()=>{manager.close();edit(drawing.id);}));
        }
        row.append(button('Quitar',()=>confirmRemove(drawing.name,()=>{
          if (recording===recordKey()) callbacks.remove(drawing.id);
          else {
            group.layers=group.layers.filter(layer=>layer.id!==drawing.id);
            if (!group.layers.length) delete saved.recordings[recording];
            store(saved);
          }
          showManager();
        })));
        details.append(row);
      }
      details.append(button('Eliminar '+group.layers.length,()=>confirmRemove(group.symbol,()=>{
        if (recording===recordKey()) callbacks.remove();
        else {delete saved.recordings[recording];store(saved);}
        showManager();
      })));
      list.append(details);
    }
    if (!manager.open) manager.showModal();
  }

  function confirmRemove(name,action) {
    const dialog=byId('drawing-delete');
    byId('drawing-delete-copy').textContent='Se quitará '+name+' de los dibujos guardados.';
    byId('confirm-drawing-delete').onclick=()=>{dialog.close();action();};
    dialog.showModal();
  }

  const lineOptions=[['solid','Continua'],['dashed','Guiones'],['dotted','Puntos']];
  const capOptions=[['none','Plano'],['arrow','Flecha'],['circle','Círculo']];
  const timeRules=[['T','Tics',1],['S','Segundos',59],['M','Minutos',59],['H','Horas',24],
    ['D','Días',366],['W','Semanas',52],['MN','Meses',12],['R','Rangos',1]];
  let draft, editId, tab;
  let dirty=false;
  const editorFields=byId('drawing-inspector-fields');
  const inspectorTemplates=byId('drawing-inspector-template');
  const settings=settingsWindow(editor,{accept:applyInspector,discard:()=>callbacks.preview()});
  function preview() {
    dirty=true;
    callbacks.preview(editId,structuredClone(draft));
  }
  for (const event of ['input','change']) editorFields.addEventListener(event,({target})=>{
    if (!target.closest('.custom-color-form')) preview();
  });
  function drawingColor(title,value,change) {
    return colorPicker(title,value,color=>{change(color);preview();});
  }
  function sectionTitle(title) {
    return Object.assign(document.createElement('h3'),{className:'position-section-title',textContent:title});
  }
  function positionNumber(config,key,attrs) {
    const field=input('number',config[key],{min:0,max:1e15,step:'any',required:true,...attrs});
    field.oninput=()=>{config[key]=field.valueAsNumber;};
    field.dataset.positionField=key;
    return field;
  }
  function positionCheck(config,key,title) {
    const field=input('checkbox',config[key]);
    field.onchange=()=>{config[key]=field.checked;};
    return label(title,field);
  }
  function styleFields(current) {
    const name=input('text',draft.name,{required:true,maxLength:80});
    name.oninput=()=>{draft.name=name.value;};
    const key=colorKey(current.manualTool);
    const title=colorTitle(current.manualTool);
    const color=drawingColor(title,visibleColor(draft,key),value=>{draft[key]=value;});
    const width=input('number',draft.width,{min:.5,max:24,step:'any',required:true});
    width.oninput=()=>{draft.width=width.valueAsNumber;};
    const opacity=input('range',draft.opacity,{min:0,max:1,step:.01});
    opacity.oninput=()=>{draft.opacity=opacity.valueAsNumber;};
    const fill=input('range',draft.fillOpacity,{min:0,max:1,step:.05});
    fill.oninput=()=>{draft.fillOpacity=fill.valueAsNumber;};
    const dash=strokePicker('Trazo',lineOptions,draft.dash,value=>{draft.dash=value;preview();});
    const start=strokePicker('Extremo inicial',capOptions,draft.startCap,value=>{draft.startCap=value;preview();});
    const end=strokePicker('Extremo final',capOptions,draft.endCap,value=>{draft.endCap=value;preview();});
    const text=document.createElement('textarea');
    text.value=draft.text;
    text.rows=2;
    text.maxLength=240;
    text.oninput=()=>{draft.text=text.value;};
    editorFields.append(label('Nombre',name),label(title,color),label('Grosor (px)',width),
      label('Opacidad',opacity),label('Trazo',dash));
    if (draft.position) {
      const config=draft.position;
      editorFields.append(sectionTitle('Zonas'));
      for (const [key,title,fallback] of [['stop','Stop',chart.colors.down],['target','Objetivo',chart.colors.up]]) {
        const picker=drawingColor(title,config[key+'Color'] ?? fallback,value=>{config[key+'Color']=value;});
        const amount=input('range',config[key+'Opacity'] ?? draft.fillOpacity,{min:0,max:1,step:.01});
        amount.oninput=()=>{config[key+'Opacity']=amount.valueAsNumber;};
        editorFields.append(label('Color de '+title.toLowerCase(),picker),label('Relleno de '+title.toLowerCase(),amount));
      }
      editorFields.append(positionCheck(config,'showProgress','Recorrido del precio en ambas zonas'),
        positionCheck(config,'alwaysZones','Mantener zonas al deseleccionar'),sectionTitle('Etiquetas y estadísticas'));
      const textColor=drawingColor('Texto',config.textColor ?? chart.colors.ink,value=>{config.textColor=value;});
      const size=positionNumber(config,'labelSize',{min:8,max:22,step:1});
      const labels=optionField([['details','Detalladas'],['compact','Compactas'],['hidden','Ocultas']],config.labels);
      labels.onchange=()=>{config.labels=labels.value;};
      const stats=document.createElement('details');
      stats.className='position-stat-options';
      const summary=document.createElement('summary');
      summary.textContent='Datos de las estadísticas';
      stats.append(summary,...positionStatFields.map(([key,title])=>positionCheck(config.stats,key,title)));
      editorFields.append(label('Color de texto',textColor),label('Tamaño de texto (px)',size),
        positionCheck(config,'priceLabels','Etiquetas en la escala de precios'),label('Estadísticas',labels),stats,
        positionCheck(config,'alwaysStats','Mostrar estadísticas incluso al deseleccionar'));
    } else {
      if (filledDrawingTools.has(current.manualTool)) {
        const fillColor=drawingColor('Color del relleno',visibleColor(draft,'fillColor'),value=>{draft.fillColor=value;});
        editorFields.append(label('Color del relleno',fillColor),label('Opacidad del relleno',fill));
      }
      editorFields.append(label('Extremo inicial',start),label('Extremo final',end));
    }
    if (['label','note','price-note','annotation-table','emoji','icon','sticker'].includes(current.manualTool))
      editorFields.append(label('Contenido',text));
    if (!current.locked) editorFields.append(button('Mover puntos',()=>{if (settings.accept()) callbacks.select(current.id);}));
  }

  const sizingFields={percent:['risk','Riesgo (%)'],cash:['riskCash','Riesgo (importe)'],fixed:['quantity','Cantidad']};
  function positionInputs(current) {
    const config=draft.position;
    const currency=optionField([['','Por defecto'],...['USD','EUR','GBP','JPY','COP','USDT'].map(code=>[code,code])],config.currency);
    currency.setAttribute('aria-label','Moneda del capital');
    currency.onchange=()=>{config.currency=currency.value;};
    const sizing=optionField([['percent','% del capital'],['cash','Importe de riesgo'],['fixed','Cantidad fija']],config.sizing);
    sizing.setAttribute('aria-label','Modo de riesgo');
    sizing.dataset.positionSizing='';
    sizing.onchange=()=>{
      config.sizing=sizing.value;
      renderInspector(current);
      editorFields.querySelector('[data-position-sizing]').focus({preventScroll:true});
    };
    const pair=(title,field,select)=>{
      const row=document.createElement('div');
      row.className='position-input-pair';
      row.append(label(title,field),select);
      return row;
    };
    const [riskKey,riskTitle]=sizingFields[config.sizing];
    const [entry,target,stop,width]=draft.anchors;
    const digits=chart.recording.priceDigits;
    const tick=10**(-digits);
    const round=value=>Number(value.toFixed(digits));
    const price=input('number',round(entry.value),{step:'any',required:true});
    price.dataset.positionEntry='';
    const linked=[];
    price.oninput=()=>{
      entry.value=width.value=price.valueAsNumber;
      draft.coordinatesChanged=true;
      if (Number.isFinite(entry.value)) {
        const shift=entry.value-draft.lastEntry;
        target.value+=shift;
        stop.value+=shift;
        draft.lastEntry=entry.value;
      }
      linked.forEach(sync=>sync());
    };
    editorFields.append(pair('Capital',positionNumber(config,'account'),currency),
      label('Incremento de cantidad',positionNumber(config,'lotStep')),
      pair(riskTitle,positionNumber(config,riskKey,{max:riskKey==='risk'?100:1e15}),sizing),
      label('Precio de entrada',price),label('Apalancamiento',positionNumber(config,'leverage',{max:1e6})),
      label('Multiplicador del contrato',positionNumber(config,'multiplier')));
    const side=current.manualTool==='long' ? 1 : -1;
    for (const [index,direction,title] of [[1,side,'Take profit'],[2,-side,'Stop loss']]) {
      const point=draft.anchors[index];
      const level=input('number',round(point.value),{step:'any',required:true});
      const distance=input('number','',{min:1,step:1,required:true});
      level.dataset.positionPrice=index;
      distance.dataset.positionTicks=index;
      const sync=()=>{
        const value=direction*(point.value-entry.value)/tick;
        distance.value=Number.isFinite(value) ? Math.round(value) : '';
      };
      sync();
      linked.push(()=>{
        level.value=Number.isFinite(point.value) ? round(point.value) : '';
        sync();
      });
      level.oninput=()=>{
        point.value=level.valueAsNumber;
        draft.coordinatesChanged=true;
        sync();
      };
      distance.oninput=()=>{
        point.value=distance.checkValidity() ? round(entry.value+direction*distance.valueAsNumber*tick) : NaN;
        draft.coordinatesChanged=true;
        level.value=Number.isFinite(point.value) ? point.value : '';
      };
      editorFields.append(sectionTitle(title),label('Ticks desde la entrada',distance),label('Precio',level));
    }
    const precision=optionField([['auto','Por defecto'],...Array.from({length:9},(_,i)=>[i,String(i)])],config.quantityPrecision);
    precision.onchange=()=>{config.quantityPrecision=precision.value;};
    editorFields.append(sectionTitle('Cantidad'),label('Precisión (decimales)',precision));
  }

  function visibilityFields() {
    for (const [unit,name,max] of timeRules) {
      const rule=draft.visibility[unit] ??= {enabled:true,min:1,max};
      const enabled=input('checkbox',rule.enabled);
      enabled.onchange=()=>{rule.enabled=enabled.checked;};
      const row=document.createElement('div');
      row.className='time-rule';
      row.append(label(name,enabled));
      if (max>1) {
        for (const [edge,title] of [['min','Desde'],['max','Hasta']]) {
          const field=input('number',rule[edge],{min:1,max,step:1,required:true});
          field.setAttribute('aria-label',title+' · '+name);
          field.oninput=()=>{rule[edge]=field.valueAsNumber;};
          row.append(field);
        }
      }
      editorFields.append(row);
    }
  }

  function coordinateFields() {
    const times=callbacks.times();
    const anchors=draft.anchors;
    const indices=new Map(times.map((time,index)=>[time,index]));
    if (draft.position) {
      const [entry,target,stop,width]=anchors;
      const index=point=>indices.get(point.time)+(point.xOffset ?? 0);
      const bar=input('number',(indices.get(entry.time) ?? 0)+1,{min:1,max:times.length,step:1,required:true});
      const span=input('number',Number((index(width)-index(entry)).toFixed(2)),{min:.25,max:2000,step:'any',required:true});
      function updateSpan() {
        // When editing the end, attach it to the entry and keep the logical bar offset.
        width.time=entry.time;
        width.xOffset=span.checkValidity() ? (entry.xOffset ?? 0)+span.valueAsNumber : NaN;
        draft.coordinatesChanged=true;
      }
      bar.oninput=()=>{
        entry.time=target.time=stop.time=times[bar.valueAsNumber-1];
        entry.xOffset=target.xOffset=stop.xOffset=0;
        updateSpan();
      };
      span.oninput=updateSpan;
      editorFields.append(label('Vela de entrada',bar),label('Ancho (velas)',span));
      return;
    }
    for (const [i,anchor] of anchors.entries()) {
      const row=document.createElement('fieldset');
      const legend=document.createElement('legend');
      legend.textContent='Punto '+(i+1);
      row.append(legend);
      const bar=input('number',(indices.get(anchor.time) ?? 0)+1,{min:1,max:times.length,step:1,required:true});
      bar.oninput=()=>{
        anchor.time=times[bar.valueAsNumber-1];
        anchor.xOffset=0;
        draft.coordinatesChanged=true;
      };
      const price=input('number',anchor.value,{step:'any',required:true});
      price.oninput=()=>{
        anchor.value=price.valueAsNumber;
        draft.coordinatesChanged=true;
      };
      row.append(label('Vela',bar),label('Precio',price));
      editorFields.append(row);
    }
  }

  function edit(id, initialTab) {
    if (editor.open && editId===id) return;
    if (editor.open && !settings.accept()) return;
    const current=callbacks.all().find(layer=>layer.id===id);
    if (!current) return;
    editId=id;
    dirty=false;
    const position=positionTools.has(current.manualTool);
    draft={name:current.name,color:current.color ?? (position ? chart.colors.muted : '#93a9d0'),
      width:current.width ?? (position ? positionEntryWidth : 1.5),opacity:current.opacity ?? 1,
      strokeColor:current.strokeColor,fillColor:current.fillColor,
      fillOpacity:current.fillOpacity ?? (current.manualTool==='rect' ? 1 : .16),dash:current.dash ?? 'solid',
      startCap:current.startCap ?? 'none',endCap:current.endCap ?? 'none',text:current.text ?? '',
      visibility:structuredClone(current.visibility ?? {}),anchors:structuredClone(position ?
        positionAnchors(current.anchors,current.manualTool) : current.anchors)};
    if (position) {
      draft.position=positionConfig(current.position);
      draft.lastEntry=draft.anchors[0].value;
    }
    tab=initialTab ?? (position ? 'inputs' : 'style');
    renderInspector(current);
    byId('drawing-inspector-error').hidden=true;
    settings.open();
  }

  function renderInspector(current) {
    editorFields.replaceChildren();
    editor.classList.toggle('position-inspector',Boolean(draft.position));
    renderInspectorTemplates(current.manualTool);
    byId('drawing-inspector-title').textContent=current.name;
    for (const item of editor.querySelectorAll('[data-drawing-tab]')) {
      item.hidden=item.dataset.drawingTab==='inputs' && !draft.position;
      item.setAttribute('aria-pressed',String(item.dataset.drawingTab===tab));
    }
    if (tab==='style') styleFields(current);
    else if (tab==='inputs') positionInputs(current);
    else if (tab==='visibility') visibilityFields();
    else coordinateFields();
  }

  function styleOf(layer) {
    return Object.fromEntries(['color','strokeColor','fillColor','width','opacity','dash','fillOpacity','startCap','endCap','position']
      .filter(key=>layer[key]!==undefined).map(key=>[key,layer[key]]));
  }

  function listTemplates(tool) {
    const current=saved.templates[tool];
    if (Array.isArray(current)) return current;
    return current ? [{name:'Predeterminada',style:current,default:true}] : [];
  }
  function defaultStyle(tool) {
    return {...listTemplates(tool).find(template=>template.default)?.style};
  }

  function positionConfig(config) {
    return {...positionDefaults,...config,stats:{...Object.fromEntries(positionStatFields.map(([key])=>[key,true])),...config?.stats}};
  }

  function renderInspectorTemplates(tool) {
    inspectorTemplates.hidden=!draft.position;
    inspectorTemplates.replaceChildren(new Option('Plantilla',''),new Option('Restaurar valores','reset'),
      ...listTemplates(tool).map((template,index)=>new Option(template.name,String(index))),new Option('Guardar como…','save'));
  }

  inspectorTemplates.onchange=()=>{
    const value=inspectorTemplates.value;
    const current=callbacks.all().find(layer=>layer.id===editId);
    if (!current || !value) return;
    if (value==='save') editTemplates(true,current,styleOf(draft),()=>renderInspectorTemplates(current.manualTool));
    else if (value==='reset') {
      Object.assign(draft,{color:chart.colors.muted,strokeColor:undefined,width:positionEntryWidth,opacity:1,fillOpacity:.16,dash:'solid',
        position:positionConfig()});
      renderInspector(current);
      preview();
    } else {
      const preset=listTemplates(current.manualTool)[Number(value)]?.style;
      if (preset) {
        Object.assign(draft,{strokeColor:undefined,fillColor:undefined},preset,{position:positionConfig(preset.position)});
        preview();
      }
      renderInspector(current);
    }
    inspectorTemplates.value='';
  };

  const context=byId('selected-drawing');
  const grip=byId('draw-context-grip');
  watchToolbarScroll(context.querySelector('.drawing-option-strip'),context);
  const lock=byId('draw-context-lock');
  const more=byId('drawing-more');
  const palette=byId('drawing-colors');
  const paletteButton=byId('draw-context-color');
  const fillButton=byId('draw-context-fill');
  let paletteDraft;
  const widthMenu=byId('drawing-widths');
  const dashMenu=byId('drawing-dashes');
  const template=byId('drawing-templates');
  const menus=[palette,widthMenu,dashMenu,template];
  const dock=byId('drawing-toolbar-dock');
  function dockContext(value) {
    dock.checked=value;
    if (value) context.parentElement.prepend(context);
    else context.parentElement.style.removeProperty('--options-dock-height');
  }
  const place=positionToolbar(context,context.parentElement,grip,undefined,{dock:'above',onPosition:dockContext});
  dock.onchange=()=>place(dock.checked?'above':'floating');
  new ResizeObserver(()=>{
    context.parentElement.style.setProperty('--options-dock-height',dock.checked && !context.hidden ? context.offsetHeight+'px':'0px');
  }).observe(context);
  function renderContext() {
    selected=callbacks.all()?.find(layer=>layer.id===callbacks.drawing());
    context.hidden=!selected;
    byId('draw-order-menu').hidden=!selected;
    if (!selected) {
      for (const menu of menus) menu.hidePopover();
      if (more.open) more.close();
      return;
    }
    context.setAttribute('aria-label','Editar '+selected.name);
    lock.title=selected.locked ? 'Desbloquear dibujo' : 'Bloquear dibujo';
    lock.setAttribute('aria-label',lock.title);
    lock.setAttribute('aria-pressed',String(Boolean(selected.locked)));
    const title=colorTitle(selected.manualTool);
    paletteButton.title=title;
    paletteButton.setAttribute('aria-label',title);
    paletteButton.style.setProperty('--drawing-color',visibleColor(selected,colorKey(selected.manualTool)));
    paletteButton.style.setProperty('--drawing-opacity',selected.opacity ?? 1);
    fillButton.hidden=!positionTools.has(selected.manualTool) && !filledDrawingTools.has(selected.manualTool);
    fillButton.style.setProperty('--drawing-color',selected.position?.targetColor ??
      (positionTools.has(selected.manualTool) ? chart.colors.up : visibleColor(selected,'fillColor')));
    byId('draw-context-width').textContent=(selected.width ?? (positionTools.has(selected.manualTool) ? positionEntryWidth : 1.5))+' px';
    byId('draw-context-dash').firstElementChild.dataset.stroke=selected.dash ?? 'solid';
    if (palette.matches(':popover-open') && paletteDraft?.id!==selected.id) palette.hidePopover();
  }

  function openCatalog(initialCategory=category) {
    category=initialCategory;
    search.value='';
    renderCatalog();
    catalog.showModal();
  }
  byId('open-drawing-library').onclick=()=>openCatalog();
  byId('open-drawing-manager').onclick=()=>{catalog.close();showManager();};
  search.oninput=renderCatalog;
  const favoritesToggle=byId('favorites-on-chart');
  favoritesToggle.checked=saved.onChart===true;
  favoritesToggle.onchange=()=>{
    saved.onChart=favoritesToggle.checked;
    store(saved);
    notifyFavorites();
  };
  notifyFavorites();

  editor.querySelectorAll('[data-drawing-tab]').forEach(item=>item.onclick=()=>{
    tab=item.dataset.drawingTab;
    const current=callbacks.all().find(layer=>layer.id===editId);
    if (current) renderInspector(current);
  });
  function applyInspector() {
    if (!dirty) {callbacks.preview();return true;}
    let error='';
    const invalid=editorFields.querySelector(':invalid:not(.custom-color-form input)');
    if (draft.position) {
      const {account,risk,lotStep,multiplier,sizing,leverage,labelSize}=draft.position;
      const [entry,target,stop]=draft.anchors;
      const side=callbacks.all().find(layer=>layer.id===editId)?.manualTool==='long' ? 1 : -1;
      if (![account,lotStep,multiplier,draft.position[sizingFields[sizing][0]]]
        .every(value=>Number.isFinite(value) && value>0 && value<=1e15) || (sizing==='percent' && risk>100) ||
        !Number.isFinite(leverage) || leverage<=0 || leverage>1e6) error='Revisa el capital, el riesgo y el tamaño en Inputs.';
      else if (!Number.isInteger(labelSize) || labelSize<8 || labelSize>22) error='El tamaño de texto debe estar entre 8 y 22 px.';
      else if (draft.coordinatesChanged && Number.isFinite(entry.value) && Number.isFinite(target.value) &&
        Number.isFinite(stop.value) && (side*(target.value-entry.value)<=0 || side*(entry.value-stop.value)<=0))
        error=side===1 ? 'En Long, TP debe estar por encima de la entrada y SL por debajo.' :
          'En Short, TP debe estar por debajo de la entrada y SL por encima.';
    }
    if (!error && invalid) error=invalid.validationMessage;
    if (!error && (!Number.isFinite(draft.width) || draft.width<.5 || draft.width>24)) error='El grosor debe estar entre 0,5 y 24 px.';
    if (!error && !draft.anchors.every(anchor=>Number.isFinite(anchor.time) && Number.isFinite(anchor.value) && Number.isFinite(anchor.xOffset ?? 0)))
      error='Completa los precios y las coordenadas del dibujo.';
    if (!error && !Object.values(draft.visibility).every(rule=>Number.isInteger(rule.min) &&
      Number.isInteger(rule.max) && rule.min>=1 && rule.min<=rule.max)) error='Revisa los límites de los intervalos en Visibilidad.';
    const message=byId('drawing-inspector-error');
    message.textContent=error;
    message.hidden=!error;
    if (error) {invalid?.focus();return false;}
    const {anchors,coordinatesChanged,lastEntry,...style}=draft;
    if (coordinatesChanged) style.anchors=anchors;
    callbacks.preview();
    callbacks.update(editId,{...style,name:draft.name.trim() || 'Dibujo'});
    return true;
  }
  function alignMenu(menu, anchor) {
    const rect=anchor.getBoundingClientRect();
    const {offsetHeight:height,offsetWidth:width}=menu;
    const left=Math.min(rect.left,innerWidth-width-8);
    const below=rect.bottom+8;
    const top=below+height<=innerHeight-8 ? below : rect.top-height-8;
    menu.style.left=Math.max(8,left)+'px';
    menu.style.top=Math.max(8,top)+'px';
  }

  function openMenu(menu,anchor) {
    menu.showPopover({source:anchor});
    alignMenu(menu,anchor);
  }

  function bindMenu(menu,id,prepare) {
    const anchor=byId(id);
    anchor.setAttribute('aria-expanded','false');
    anchor.setAttribute('aria-controls',menu.id);
    anchor.onclick=()=>{
      if (!selected) return;
      if (menu.matches(':popover-open')) {menu.hidePopover();return;}
      prepare?.();
      openMenu(menu,anchor);
    };
    menu.addEventListener('toggle',event=>anchor.setAttribute('aria-expanded',String(event.newState==='open')));
    window.addEventListener('resize',()=>{
      if (menu.matches(':popover-open')) alignMenu(menu,anchor);
    });
  }

  function strokeOptions(menu, key, options, fallback) {
    const current=selected[key] ?? fallback;
    menu.replaceChildren(...options.map(([value,name])=>{
      const row=button('',()=>{
        callbacks.update(selected.id,{[key]:value});
        menu.hidePopover();
      });
      const sample=document.createElement('i');
      sample.className='stroke-sample';
      sample.setAttribute('aria-hidden','true');
      if (key==='width') sample.style.setProperty('--stroke-weight',value+'px');
      else sample.dataset.stroke=value;
      row.setAttribute('aria-pressed',String(value===current));
      row.append(sample,name);
      return row;
    }));
  }

  bindMenu(widthMenu,'draw-context-width',()=>{
    const isPosition=positionTools.has(selected.manualTool);
    const fallback=isPosition ? positionEntryWidth : 1.5;
    const widths=[...new Set([...(isPosition ? [.5,.75] : []),1,1.5,2,3,4,6,selected.width ?? fallback])].sort((a,b)=>a-b);
    strokeOptions(widthMenu,'width',widths.map(value=>[value,value+' px']),fallback);
  });
  bindMenu(dashMenu,'draw-context-dash',()=>strokeOptions(dashMenu,'dash',lineOptions,'solid'));
  const swatches=byId('drawing-swatches');
  const custom=byId('drawing-custom-swatches');
  const customForm=byId('drawing-custom-color');
  const addColor=byId('add-drawing-color');
  const opacity=byId('drawing-opacity');
  const percent=byId('drawing-opacity-value');
  const hex=byId('drawing-hex');
  const zoneSelect=byId('drawing-zone-color');
  const zoneRow=byId('drawing-zone-color-row');

  function setPaletteStyle(patch) {
    if (paletteDraft.id!==selected?.id) return;
    const {zone}=paletteDraft;
    if (zone) {
      const position={...selected.position};
      if ('color' in patch) position[zone+'Color']=patch.color;
      if ('opacity' in patch) position[zone+'Opacity']=patch.opacity;
      callbacks.update(selected.id,{position});
    } else {
      const update={};
      if ('color' in patch) update[paletteDraft.key]=patch.color;
      if ('opacity' in patch) update[paletteDraft.fill ? 'fillOpacity' : 'opacity']=patch.opacity;
      callbacks.update(selected.id,update);
    }
  }

  function choosePaletteColor(color) {
    if (color===paletteDraft.color) return;
    paletteDraft.color=color;
    setPaletteStyle({color});
    syncPalette();
  }

  function swatch(color) {
    const cell=button('',()=>choosePaletteColor(color));
    cell.className='drawing-swatch';
    cell.dataset.color=color;
    cell.setAttribute('aria-label',color);
    cell.title=color;
    cell.style.setProperty('--swatch',color);
    return cell;
  }

  swatches.append(...colors.map(swatch));
  function renderCustom() {
    custom.replaceChildren(...paletteDraft.recent.map(swatch));
  }

  function showOpacity(value) {
    opacity.value=percent.value=value;
  }

  function syncPalette() {
    const color=paletteDraft.color.toUpperCase();
    palette.style.setProperty('--drawing-color',color);
    for (const cell of palette.querySelectorAll('[data-color]'))
      cell.setAttribute('aria-pressed',String(cell.dataset.color===color));
  }

  function preparePalette(anchor,fill) {
    const key=fill ? 'fillColor' : colorKey(selected.manualTool);
    const recent=Array.isArray(saved.colors) ? saved.colors.filter(color=>/^#[0-9a-f]{6}$/i.test(color)).slice(0,6) : [];
    const zone=fill && positionTools.has(selected.manualTool) ? zoneSelect.value : null;
    const color=zone ? selected.position?.[zone+'Color'] ?? (zone==='target' ? chart.colors.up : chart.colors.down) : visibleColor(selected,key);
    const amount=zone ? selected.position?.[zone+'Opacity'] ?? selected.fillOpacity ?? .18 :
      fill ? selected.fillOpacity ?? (selected.manualTool==='rect' ? 1 : .14) : selected.opacity ?? 1;
    paletteDraft={id:selected.id,key,color,recent,anchor,zone,fill};
    zoneRow.hidden=!zone;
    byId('drawing-colors-title').textContent=fill ? 'Color del fondo' : colorTitle(selected.manualTool);
    customForm.reset();
    customForm.hidden=true;
    addColor.setAttribute('aria-expanded','false');
    showOpacity(Math.round(amount*100));
    renderCustom();
    syncPalette();
  }
  for (const anchor of [paletteButton,fillButton]) {
    anchor.setAttribute('aria-expanded','false');
    anchor.setAttribute('aria-controls',palette.id);
    anchor.onclick=()=>{
      if (!selected) return;
      if (palette.matches(':popover-open') && paletteDraft.anchor===anchor) {palette.hidePopover();return;}
      preparePalette(anchor,anchor===fillButton);
      if (palette.matches(':popover-open')) alignMenu(palette,anchor);
      else openMenu(palette,anchor);
      paletteButton.setAttribute('aria-expanded',String(anchor===paletteButton));
      fillButton.setAttribute('aria-expanded',String(anchor===fillButton));
    };
  }
  palette.addEventListener('beforetoggle',event=>{
    if (event.newState==='closed') for (const anchor of [paletteButton,fillButton]) anchor.setAttribute('aria-expanded','false');
  });
  zoneSelect.onchange=()=>preparePalette(fillButton,true);
  window.addEventListener('resize',()=>{if (palette.matches(':popover-open')) alignMenu(palette,paletteDraft.anchor);});
  addColor.onclick=()=>{
    customForm.hidden=!customForm.hidden;
    addColor.setAttribute('aria-expanded',String(!customForm.hidden));
    alignMenu(palette,paletteDraft.anchor);
    if (!customForm.hidden) hex.focus({preventScroll:true});
  };
  customForm.onsubmit=event=>{
    event.preventDefault();
    if (!selected || !hex.reportValidity()) return;
    const color='#'+hex.value.replace(/^#/,'').toUpperCase();
    paletteDraft.recent=[color,...paletteDraft.recent.filter(entry=>entry!==color)].slice(0,6);
    saved.colors=paletteDraft.recent;
    store(saved);
    renderCustom();
    choosePaletteColor(color);
    customForm.reset();
    addColor.click();
    addColor.focus({preventScroll:true});
  };
  opacity.oninput=()=>showOpacity(opacity.value);
  opacity.onchange=percent.onchange=()=>{
    if (percent.checkValidity()) {opacity.value=percent.value;setPaletteStyle({opacity:percent.valueAsNumber/100});}
  };

  function removeSelected() {
    const drawing=selected;
    if (drawing) confirmRemove(drawing.name,()=>callbacks.remove(drawing.id));
  }
  byId('draw-context-delete').onclick=removeSelected;
  lock.onclick=()=>{if (selected) callbacks.update(selected.id,{locked:!selected.locked});};
  bindMenu(template,'draw-context-template');
  byId('draw-context-more').onclick=()=>{
    if (!selected) return;
    byId('drawing-more-title').textContent=selected.name;
    byId('draw-more-lock-label').textContent=selected.locked ? 'Desbloquear puntos' : 'Bloquear puntos';
    more.querySelector('details').open=false;
    more.showModal();
  };
  function drawAction(id,action) {
    byId(id).onclick=()=>{
      const drawing=selected;
      more.close();
      if (drawing) action(drawing);
    };
  }
  drawAction('draw-more-templates',()=>openMenu(template,byId('draw-context-template')));
  drawAction('draw-more-tree',callbacks.openObjects);
  drawAction('draw-more-front',()=>callbacks.order(true));
  drawAction('draw-more-back',()=>callbacks.order(false));
  drawAction('draw-more-visibility',drawing=>edit(drawing.id,'visibility'));
  drawAction('draw-more-clone',drawing=>callbacks.clone(drawing.id));
  drawAction('draw-more-lock',drawing=>callbacks.update(drawing.id,{locked:!drawing.locked}));
  drawAction('draw-more-hide',callbacks.hide);
  drawAction('draw-context-settings',drawing=>edit(drawing.id));
  drawAction('draw-more-delete',removeSelected);
  const named=byId('drawing-template-dialog');
  const templateFields=byId('drawing-template-fields');
  function editTemplates(saving,drawing=selected,workingStyle,onSave) {
    if (!drawing) return;
    if (template.matches(':popover-open')) template.hidePopover();
    templateFields.replaceChildren();
    const list=listTemplates(drawing.manualTool);
    const status=byId('drawing-template-accept');
    status.disabled=false;
    byId('drawing-template-title').textContent=saving?'Guardar plantilla':'Aplicar plantilla';
    if (saving) {
      const name=input('text','',{maxLength:40,required:true,placeholder:'Nombre de plantilla'});
      const asDefault=input('checkbox',!list.length);
      templateFields.append(label('Nombre',name),label('Aplicar a futuros dibujos',asDefault));
      status.onclick=()=>{
        if (!name.reportValidity() || !name.value.trim()) return;
        const title=name.value.trim();
        const next=list.filter(item=>item.name!==title);
        if (asDefault.checked) next.forEach(item=>{item.default=false;});
        next.push({name:title,style:structuredClone(workingStyle ?? styleOf(drawing)),default:asDefault.checked});
        saved.templates[drawing.manualTool]=next;
        store(saved);
        named.close();
        onSave?.();
      };
    } else {
      const preset=optionField(list.map((entry,i)=>[i,entry.name]),0);
      status.disabled=!list.length;
      templateFields.append(list.length ? label('Plantilla',preset) :
        Object.assign(document.createElement('p'),{textContent:'Guarda primero una plantilla de esta herramienta.'}));
      status.onclick=()=>{
        const entry=list[Number(preset.value)];
        if (entry) callbacks.update(drawing.id,{strokeColor:undefined,fillColor:undefined,...entry.style});
        named.close();
      };
    }
    named.showModal();
  }
  byId('save-drawing-template').onclick=()=>editTemplates(true);
  byId('apply-drawing-template').onclick=()=>editTemplates(false);
  return {save,restore,edit,cancelEditor:settings.cancel,context:renderContext,template:defaultStyle,openCatalog,
    surface:()=>document.documentElement.dataset.drawingSurface ?? 'theme', setSurface(value,persist=true) {
      document.documentElement.dataset.drawingSurface=value;
      if (persist) {saved.surface=value;store(saved);}
    }};
}
