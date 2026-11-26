import {drawingCatalog,drawingById,defaultFavorites} from '../src/drawings.mjs';
import {positionToolbar} from '../src/toolbar-position.mjs';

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
  document.documentElement.dataset.drawingSurface=saved.surface ?? 'light';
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
    const opacity=input('range',draft.opacity,{min:.05,max:1,step:.05});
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
    editorFields.append(button('Mover puntos',()=>{editor.close();callbacks.select(current.id);}));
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

  function edit(id) {
    const current=callbacks.all().find(layer=>layer.id===id);
    if (!current) return;
    editId=id;
    draft={name:current.name,color:current.color ?? '#93a9d0',width:current.width ?? 1.5,opacity:current.opacity ?? 1,
      fillOpacity:current.fillOpacity ?? .16,dash:current.dash ?? 'solid',
      startCap:current.startCap ?? 'none',endCap:current.endCap ?? 'none',text:current.text ?? '',
      visibility:structuredClone(current.visibility ?? {}),anchors:structuredClone(current.anchors)};
    tab='style';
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
    byId('drawing-quick-actions').hidden=!selected;
    if (!selected) return;
    byId('draw-context-name').textContent=selected.name;
    byId('draw-context-color').value=selected.color ?? '#93a9d0';
    byId('draw-context-width').textContent=(selected.width ?? 1.5)+' px';
    byId('draw-context-dash').textContent={solid:'━',dotted:'···',dashed:'┅'}[selected.dash ?? 'solid'];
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
  byId('draw-context-color').onchange=event=>selected && callbacks.update(selected.id,{color:event.target.value});
  byId('draw-context-width').onclick=()=>{
    if (!selected) return;
    const widths=[1,1.5,2,3,4,6];
    const next=widths.find(width=>width>(selected.width ?? 1.5)) ?? widths[0];
    callbacks.update(selected.id,{width:next});
  };
  byId('draw-context-dash').onclick=()=>{
    if (!selected) return;
    const order=lineOptions.map(([mode])=>mode);
    callbacks.update(selected.id,{dash:order[(order.indexOf(selected.dash ?? 'solid')+1)%order.length]});
  };
  byId('draw-context-settings').onclick=()=>selected && edit(selected.id);
  byId('draw-context-delete').onclick=()=>{
    const drawing=selected;
    if(drawing) confirmRemove(drawing.name,()=>callbacks.remove(drawing.id));
  };
  const template=byId('drawing-templates');
  byId('draw-context-template').onclick=()=>{
    if (!selected) return;
    if (template.matches(':popover-open')) {template.hidePopover();return;}
    template.showPopover();
    const rect=byId('draw-context-template').getBoundingClientRect();
    template.style.top=Math.max(4,rect.bottom+6+template.offsetHeight<=innerHeight ? rect.bottom+6 : rect.top-template.offsetHeight-6)+'px';
    template.style.left=Math.max(4,Math.min(rect.left,innerWidth-template.offsetWidth-4))+'px';
  };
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
    surface:()=>saved.surface ?? 'light', setSurface(value) {
      saved.surface=value;
      document.documentElement.dataset.drawingSurface=value;
      store(saved);
    }};
}
