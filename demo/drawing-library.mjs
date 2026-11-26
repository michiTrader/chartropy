import {drawingCatalog,drawingById,defaultFavorites} from '../src/drawings.mjs';
import {positionToolbar,watchToolbarScroll} from '../src/toolbar-position.mjs';

const byId=id=>document.getElementById(id);
const key='chartropy.drawings.v1';
const empty=settings=>settings ?? {};
const colors=[
  '#F8FAFC','#D9E0E8','#A8B4C4','#77869B','#536177','#39465A','#293445','#1B2431','#0E141E',
  '#F7AEB5','#FFD6A1','#F3E794','#BCE3AC','#A7E4D5','#AFE3EF','#B5CAF8','#CEC0F3','#F0BCD8',
  '#F1838E','#F7B45F','#E9D463','#98CE83','#77CEBA','#78CDDF','#8BA9F1','#AD94E4','#E69DBF',
  '#E7586C','#F19A39','#DBB83F','#6CB564','#40B59F','#42B3CD','#648CF1','#8F74D4','#D67EAA',
  '#CD3856','#D87922','#C1982B','#4C974C','#219884','#2A90AF','#4270DF','#7556BF','#BD548E',
  '#A32645','#AC5819','#96741C','#35733A','#177365','#166A86','#3455AC','#573C94','#96386E',
  '#761B34','#7D3E18','#6D5218','#254E2D','#105048','#134B61','#233B7D','#3D296F','#68254F'
];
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
  const node=document.createElement('label');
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
  const editorFields=byId('drawing-inspector-fields');
  function styleFields(current) {
    const name=input('text',draft.name,{required:true,maxLength:80});
    name.oninput=()=>{draft.name=name.value;};
    const color=input('color',draft.color);
    color.oninput=()=>{draft.color=color.value;};
    const width=input('number',draft.width,{min:.5,max:24,step:.5,required:true});
    width.oninput=()=>{draft.width=width.valueAsNumber;};
    const opacity=input('range',draft.opacity,{min:0,max:1,step:.01});
    opacity.oninput=()=>{draft.opacity=opacity.valueAsNumber;};
    const fill=input('range',draft.fillOpacity,{min:0,max:1,step:.05});
    fill.oninput=()=>{draft.fillOpacity=fill.valueAsNumber;};
    const dash=optionField(lineOptions,draft.dash);
    dash.onchange=()=>{draft.dash=dash.value;};
    const start=optionField(capOptions,draft.startCap);
    start.onchange=()=>{draft.startCap=start.value;};
    const end=optionField(capOptions,draft.endCap);
    end.onchange=()=>{draft.endCap=end.value;};
    const text=document.createElement('textarea');
    text.value=draft.text;
    text.rows=2;
    text.maxLength=240;
    text.oninput=()=>{draft.text=text.value;};
    editorFields.append(label('Nombre',name),label('Color',color),label('Grosor (px)',width),
      label('Opacidad',opacity),label('Relleno',fill),label('Trazo',dash),label('Extremo inicial',start),label('Extremo final',end));
    if (['label','note','price-note','annotation-table','emoji','icon','sticker'].includes(current.manualTool))
      editorFields.append(label('Contenido',text));
    if (!current.locked) editorFields.append(button('Mover puntos',()=>{editor.close();callbacks.select(current.id);}));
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

  function edit(id, initialTab='style') {
    const current=callbacks.all().find(layer=>layer.id===id);
    if (!current) return;
    editId=id;
    draft={name:current.name,color:current.color ?? '#93a9d0',width:current.width ?? 1.5,opacity:current.opacity ?? 1,
      fillOpacity:current.fillOpacity ?? .16,dash:current.dash ?? 'solid',
      startCap:current.startCap ?? 'none',endCap:current.endCap ?? 'none',text:current.text ?? '',
      visibility:structuredClone(current.visibility ?? {}),anchors:structuredClone(current.anchors)};
    tab=initialTab;
    renderInspector(current);
    byId('drawing-inspector-error').hidden=true;
    editor.showModal();
  }

  function renderInspector(current) {
    editorFields.replaceChildren();
    byId('drawing-inspector-title').textContent=current.name;
    for (const item of editor.querySelectorAll('[data-drawing-tab]'))
      item.setAttribute('aria-pressed',String(item.dataset.drawingTab===tab));
    if (tab==='style') styleFields(current);
    else if (tab==='visibility') visibilityFields();
    else coordinateFields();
  }

  function styleOf(layer) {
    return Object.fromEntries(['color','width','opacity','dash','fillOpacity','startCap','endCap']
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

  const context=byId('selected-drawing');
  const grip=byId('draw-context-grip');
  watchToolbarScroll(context.querySelector('.drawing-option-strip'),context);
  const lock=byId('draw-context-lock');
  const more=byId('drawing-more');
  const palette=byId('drawing-colors');
  const paletteButton=byId('draw-context-color');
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
    paletteButton.style.setProperty('--drawing-color',selected.color ?? '#93a9d0');
    paletteButton.style.setProperty('--drawing-opacity',selected.opacity ?? 1);
    byId('draw-context-width').textContent=(selected.width ?? 1.5)+' px';
    byId('draw-context-dash').firstElementChild.dataset.stroke=selected.dash ?? 'solid';
    if (palette.matches(':popover-open')) syncPalette();
  }

  byId('open-drawing-library').onclick=()=>{search.value='';renderCatalog();catalog.showModal();};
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
  byId('accept-drawing-style').onclick=()=>{
    const valid=Number.isFinite(draft.width) && draft.width>=.5 && draft.width<=24 &&
      draft.anchors.every(anchor=>Number.isFinite(anchor.time) && Number.isFinite(anchor.value)) &&
      Object.values(draft.visibility).every(rule=>Number.isInteger(rule.min) &&
        Number.isInteger(rule.max) && rule.min>=1 && rule.min<=rule.max);
    const message=byId('drawing-inspector-error');
    message.hidden=valid;
    if (!valid) return;
    const {anchors,coordinatesChanged,...style}=draft;
    if (coordinatesChanged) style.anchors=anchors;
    callbacks.update(editId,{...style,name:draft.name.trim() || 'Dibujo'});
    editor.close();
  };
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
    const widths=[...new Set([1,1.5,2,3,4,6,selected.width ?? 1.5])].sort((a,b)=>a-b);
    strokeOptions(widthMenu,'width',widths.map(value=>[value,value+' px']),1.5);
  });
  bindMenu(dashMenu,'draw-context-dash',()=>strokeOptions(dashMenu,'dash',lineOptions,'solid'));
  const swatches=byId('drawing-swatches');
  const custom=byId('drawing-custom-swatches');
  const customForm=byId('drawing-custom-color');
  const addColor=byId('add-drawing-color');
  const opacity=byId('drawing-opacity');
  const percent=byId('drawing-opacity-value');
  const hex=byId('drawing-hex');

  function swatch(color) {
    const cell=button('',()=>callbacks.update(selected.id,{color}));
    cell.className='drawing-swatch';
    cell.dataset.color=color;
    cell.setAttribute('aria-label',color);
    cell.title=color;
    cell.style.setProperty('--swatch',color);
    return cell;
  }

  swatches.append(...colors.map(swatch));
  function renderCustom() {
    const recent=Array.isArray(saved.colors) ? saved.colors.filter(color=>/^#[0-9a-f]{6}$/i.test(color)).slice(0,6) : [];
    custom.replaceChildren(...recent.map(swatch));
  }

  function showOpacity(value) {
    opacity.value=percent.value=value;
  }

  function syncPalette() {
    const color=(selected.color ?? '#93a9d0').toUpperCase();
    palette.style.setProperty('--drawing-color',color);
    showOpacity(Math.round((selected.opacity ?? 1)*100));
    for (const cell of palette.querySelectorAll('[data-color]'))
      cell.setAttribute('aria-pressed',String(cell.dataset.color===color));
  }

  bindMenu(palette,'draw-context-color',()=>{
    customForm.hidden=true;
    addColor.setAttribute('aria-expanded','false');
    renderCustom();
    syncPalette();
  });
  addColor.onclick=()=>{
    customForm.hidden=!customForm.hidden;
    addColor.setAttribute('aria-expanded',String(!customForm.hidden));
    alignMenu(palette,paletteButton);
    if (!customForm.hidden) hex.focus({preventScroll:true});
  };
  customForm.onsubmit=event=>{
    event.preventDefault();
    if (!selected || !hex.reportValidity()) return;
    const color='#'+hex.value.replace(/^#/,'').toUpperCase();
    const previous=Array.isArray(saved.colors) ? saved.colors : [];
    saved.colors=[color,...previous.filter(entry=>entry!==color)].slice(0,6);
    store(saved);
    renderCustom();
    callbacks.update(selected.id,{color});
    customForm.reset();
    addColor.click();
    addColor.focus({preventScroll:true});
  };
  opacity.oninput=()=>showOpacity(opacity.value);
  function applyOpacity() {
    if (selected && this.checkValidity()) callbacks.update(selected.id,{opacity:this.valueAsNumber/100});
    else if (selected) showOpacity(Math.round((selected.opacity ?? 1)*100));
  }
  opacity.onchange=percent.onchange=applyOpacity;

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
  function editTemplates(saving) {
    const drawing=selected;
    if (!drawing) return;
    template.hidePopover();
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
        next.push({name:title,style:styleOf(drawing),default:asDefault.checked});
        saved.templates[drawing.manualTool]=next;
        store(saved);
        named.close();
      };
    } else {
      const preset=optionField(list.map((entry,i)=>[i,entry.name]),0);
      status.disabled=!list.length;
      templateFields.append(list.length ? label('Plantilla',preset) :
        Object.assign(document.createElement('p'),{textContent:'Guarda primero una plantilla de esta herramienta.'}));
      status.onclick=()=>{
        const entry=list[Number(preset.value)];
        if (entry) callbacks.update(drawing.id,entry.style);
        named.close();
      };
    }
    named.showModal();
  }
  byId('save-drawing-template').onclick=()=>editTemplates(true);
  byId('apply-drawing-template').onclick=()=>editTemplates(false);
  return {save,restore,edit,context:renderContext,template:defaultStyle,
    surface:()=>saved.surface ?? 'theme', setSurface(value) {
      saved.surface=value;
      document.documentElement.dataset.drawingSurface=value;
      store(saved);
    }};
}
