import {timeframeSpec} from '../src/drawings.mjs';
import {selectionDefaults} from '../src/selection-effects.mjs';
import {footprintColors} from '../src/footprint-renderer.mjs';

function timeframeFields(container,original,update) {
  const rules=structuredClone(original ?? {});
  for (const [unit,name,limit] of [['T','Ticks',1],['S','Seconds',59],['M','Minutes',59],['H','Hours',24],
    ['D','Days',366],['W','Weeks',52],['MN','Months',12],['R','Ranges',1]]) {
    const rule=rules[unit] ?? {enabled:true,min:1,max:limit};
    const row=document.createElement('div');row.className='indicator-visibility-row';
    const enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=rule.enabled;
    const label=document.createElement('label');label.append(enabled,name);row.append(label);
    const range=['min','max'].map(edge=>{
      const input=Object.assign(document.createElement('input'),{type:'number',min:1,max:limit,step:1,value:rule[edge],required:true});
      input.setAttribute('aria-label',name+' '+edge);
      return input;
    });
    function save() {
      const [min,max]=range.map(input=>input.valueAsNumber);
      range[1].setCustomValidity(max<min?'Maximum must be at least the minimum.':'');
      if (!range.every(input=>input.checkValidity())) return;
      rules[unit]={enabled:enabled.checked,min,max};
      update(structuredClone(rules));
    }
    enabled.onchange=save;
    for (const input of range) input.onchange=save;
    if (limit>1) row.append(...range);
    container.append(row);
  }
}

import {colorPicker,hasSamples,strokePicker} from './style-controls.mjs';
import {settingsWindow} from './settings-window.mjs';

const byId = id => document.getElementById(id);
export const palettes = {
  Grafito: {bg:'#10141b', paper:'#181e27', ink:'#edf1f7', muted:'#a5b1c2', line:'#2e3846', up:'#29a993', down:'#e06b79', signal:'#81a8ff', accent:'#a7c2ff', tint:'#2a3b55'},
  Porcelana: {bg:'#edf1f7', paper:'#fdfdfd', ink:'#202b3c', muted:'#51617a', line:'#dce4ef', up:'#157e71', down:'#bf465d', signal:'#3d65cf', accent:'#284eae', tint:'#e6edfb'},
  Tinta: {bg:'#101318', paper:'#171b21', ink:'#f1f0ed', muted:'#afafac', line:'#30353d', up:'#dec79e', down:'#8390a2', signal:'#b49bd4', selection:'#2f343c', accent:'#decca8', tint:'#303239'}
};

export function chartEditor(chart, {recording, replaceStudy, changePreset, presetValue, compute, canCompute, beginStudyEdit, onStudyChange, openDrawing, drawingSurface, setDrawingSurface, pivotPlacementChanged, syncCursor}) {
  const dialog = byId('editor'), fields = byId('editor-fields');
  const storageKey='chartropy.appearance.v1';
  let preferences={};
  try {preferences=JSON.parse(localStorage.getItem(storageKey)) ?? {};} catch { /* Preferences are optional. */ }
  let palette=Object.hasOwn(palettes,preferences.palette) ? preferences.palette : 'Porcelana';
  function savePreferences(patch) {
    Object.assign(preferences,patch);
    try {localStorage.setItem(storageKey,JSON.stringify(preferences));} catch { /* The current view still works. */ }
  }
  let activeId,activeTab='inputs';
  let baseline;
  const root=document.documentElement;
  const appearanceKeys=['cursorColor','priceTag','lastPriceLine','lastPriceSymbol','showGrid','showWicks','bodyWidth'];
  const settings=settingsWindow(dialog,{accept:commit,discard:restore,acceptOnClose:true});
  function commit() {
    if (!baseline) return;
    if (activeId==='candles') {
      savePreferences({palette,selection:{...chart.selectionEffects.options}});
      if (drawingSurface()!==baseline.surface) setDrawingSurface(drawingSurface());
    }
    baseline=null;
  }
  function restore() {
    if (!baseline) return;
    const {state,surface,theme,chartTone,layerStyles,hidden,pivots,revert,requests,selection,cursor,axis,neutral}=baseline;
    requests.abort();
    if (activeId==='candles') {
      palette=baseline.palette;
      for (const [key,value] of theme) root.style.setProperty(key,value);
      root.dataset.chartTone=chartTone;
      setDrawingSurface(surface,false);
      Object.assign(chart,state);
      chart.colors.neutralIndicators=neutral;
      chart.setCursor(cursor);
      chart.setPriceAxis(axis);
      chart.setSelectionEffects(selection);
      chart.refreshTheme();
      syncCursor();
    } else {
      chart.layerStyles=layerStyles;
      chart.hiddenLayers=hidden;
      chart.pivotPlacements=pivots;
      revert();
      pivotPlacementChanged();
      onStudyChange?.();
      chart.schedule();
    }
    baseline=null;
  }
  const tabs=byId('indicator-editor-tabs');
  for (const button of tabs.querySelectorAll('button')) button.onclick=()=>open(activeId,button.dataset.indicatorTab);
  function setChartTone(hex) {
    const channels=hex.slice(1).match(/../g).map(channel=>Number.parseInt(channel,16)/255);
    const brightness=channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
    document.documentElement.dataset.chartTone=brightness<.52 ? 'dark' : 'light';
  }
  function applyPalette(name) {
    palette = name;
    for (const [key, value] of Object.entries(palettes[name])) document.documentElement.style.setProperty('--' + key, value);
    document.documentElement.style.setProperty('color-scheme', name === 'Porcelana' ? 'light' : 'dark');
    setChartTone(palettes[name].paper);
    chart.refreshTheme();
  }
  applyPalette(palette);
  if (preferences.selection) chart.setSelectionEffects(preferences.selection);
  function row(label, input, container=fields) {
    const picker=input.tagName==='DETAILS';
    const field = document.createElement(picker ? 'div' : 'label');
    if (picker) field.className='style-field';
    field.append(document.createTextNode(label), input); container.append(field);
  }
  function select(label, options, current, change) {
    if (options.length && hasSamples(options)) return row(label,strokePicker(label,options,current,change));
    const input = document.createElement('select');
    for (const [value, text] of options) input.add(new Option(text, value));
    input.value = String(current);
    input.onchange = () => change(input.value); row(label, input);
  }
  function field(label, type, value, change, attrs = {}, container=fields) {
    if (type==='color') return row(label,colorPicker(label,value,change),container);
    const input = Object.assign(document.createElement('input'), {type, ...attrs});
    if (type === 'checkbox') input.checked = value;
    else input.value = value;
    input.addEventListener(type === 'number' ? 'change' : 'input', () => {
      if (input.validity.valid && (type !== 'number' || Number.isFinite(input.valueAsNumber)))
        change(type === 'checkbox' ? input.checked : ['range','number'].includes(type) ? input.valueAsNumber : input.value);
    });
    row(label, input,container);
  }
  function selectionFields() {
    const options=chart.selectionEffects.options;
    const section=document.createElement('details');
    section.className='selection-settings';
    const summary=document.createElement('summary');
    summary.textContent='Efectos de selección';
    section.append(summary);
    function update(patch) {
      chart.setSelectionEffects(patch);
    }
    function toggle(key,label) {field(label,'checkbox',options[key],value=>update({[key]:value}),{'name':key},section);}
    function number(key,label,min,max,step,scale=1) {
      field(label,'number',Math.round(options[key]*scale*100)/100,value=>update({[key]:value/scale}),
        {min,max,step,required:true,name:key},section);
    }
    toggle('object','Resplandor de objetos');
    number('objectDuration','Duración del resplandor (ms)',100,3000,10);
    number('objectOpacity','Intensidad del resplandor (%)',0,100,1,100);
    number('objectBlur','Difuminado del resplandor (px)',0,12,.5);
    field('Color del resplandor','color',options.objectColor ?? chart.colors.signal,value=>update({objectColor:value}),{},section);
    toggle('time','Banda temporal al seleccionar');
    number('timeDuration','Duración de la banda (ms)',100,6000,50);
    number('timeOpacity','Intensidad de la banda (%)',0,100,1,100);
    field('Color de la banda y el degradado','color',options.timeColor ?? chart.colors.signal,value=>update({timeColor:value}),{},section);
    toggle('marker','Degradado junto al eje de tiempo');
    number('markerHeight','Altura del degradado (px)',1,160,1);
    number('markerOpacity','Intensidad del degradado (%)',0,100,1,100);
    const reset=document.createElement('button');
    reset.type='button';reset.textContent='Restablecer efectos';
    reset.onclick=()=>{update(selectionDefaults);open();fields.querySelector('.selection-settings').open=true;};
    section.append(reset);
    fields.append(section);
  }
  function open(id='candles',tab=id===activeId && dialog.open ? activeTab : 'inputs') {
    const rec=recording();
    const layer=rec.layers.find(l=>l.id===id);
    if (layer?.manualTool) {settings.accept();openDrawing(id);return;}
    if (baseline && (!dialog.open || activeId!==id)) settings.accept();
    if (!dialog.open) {
      if (!settings.open()) return;
      baseline={palette,surface:drawingSurface(),chartTone:root.dataset.chartTone,
        theme:[...new Set([...Object.keys(palettes).flatMap(name=>Object.keys(palettes[name]).map(key=>'--'+key)),'color-scheme'])]
          .map(key=>[key,root.style.getPropertyValue(key)]),
        state:Object.fromEntries(appearanceKeys.map(key=>[key,chart[key]])),neutral:chart.colors.neutralIndicators,
        cursor:{...chart.cursorOptions,mode:chart.crosshair},axis:{...chart.priceAxis},selection:{...chart.selectionEffects.options},
        layerStyles:new Map(chart.layerStyles),hidden:new Set(chart.hiddenLayers),pivots:new Map(chart.pivotPlacements),
        revert:beginStudyEdit(),requests:new AbortController()};
    }
    activeId=id;
    activeTab=tab;
    fields.replaceChildren();
    tabs.hidden=!layer;
    for (const button of tabs.querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.indicatorTab===tab));
    byId('editor-title').textContent = layer ? layer.groupName ?? layer.name : 'Apariencia del gráfico';
    if (!layer) {
      select('Paleta', Object.keys(palettes).map(k => [k,k]), palette, value => {applyPalette(value);open();});
      select('Color de barras de dibujo',[['theme','Tema del gráfico'],['light','Siempre claro']],drawingSurface(),value=>setDrawingSurface(value,false));
      selectionFields();
      for (const [key, label] of Object.entries({up:'Vela alcista',down:'Vela bajista',paper:'Fondo',line:'Cuadrícula',ink:'Texto'})) {
        field(label, 'color', chart.colors[key], value => {
          document.documentElement.style.setProperty('--'+key,value);
          if (key==='paper') setChartTone(value);
          chart.refreshTheme();
        });
      }
      select('Cursor de ratón',[['free','Cruz'],['dot','Punto'],['arrow','Flecha'],['off','Mano'],['erase','Borrador']],
        chart.crosshair==='snap' ? 'free' : chart.crosshair,value=>{chart.setCursor({mode:value});syncCursor();});
      select('Movimiento de la cruz táctil',[['relative','Relativo al arrastre'],['direct','Bajo el dedo']],
        chart.cursorOptions.touch,value=>chart.setCursor({touch:value}));
      select('Movimiento táctil',[['both','Ambos ejes'],['x','Solo horizontal'],['y','Solo vertical']],
        chart.cursorOptions.movement,value=>chart.setCursor({movement:value}));
      field('Sensibilidad táctil','number',chart.cursorOptions.speed,value=>chart.setCursor({speed:value}),{min:.25,max:3,step:.05,required:true});
      field('Separación inicial del dedo (px)','number',chart.cursorOptions.lift,value=>chart.setCursor({lift:value}),{min:16,max:100,required:true});
      field('Ajustar cursor al cierre','checkbox',chart.cursorOptions.snap,value=>chart.setCursor({snap:value}));
      field('Ancho mínimo del eje de precio (0 = automático)','number',chart.priceAxis.width,value=>chart.setPriceAxis({width:value}),{min:0,max:160,required:true});
      field('Espacio a la derecha del eje (px)','number',chart.priceAxis.gap,value=>chart.setPriceAxis({gap:value}),{min:0,max:40,required:true});
      field('Color de la cruz', 'color', chart.cursorColor || chart.colors.muted, value => {chart.cursorColor=value; chart.schedule();});
      field('Etiquetas de precio', 'checkbox', chart.priceTag, value => {chart.priceTag=value; chart.schedule();});
      field('Guía del último precio','checkbox',chart.lastPriceLine,value=>{chart.lastPriceLine=value;chart.schedule();});
      field('Símbolo junto al último precio','checkbox',chart.lastPriceSymbol,value=>{chart.lastPriceSymbol=value;chart.schedule();});
      select('Colores de indicadores',[['theme','Paleta del gráfico'],['source','Originales de TradeTropy']],chart.colors.neutralIndicators?'theme':'source',value=>{chart.colors.neutralIndicators=value==='theme';chart.schedule();});
      field('Mostrar cuadrícula','checkbox',chart.showGrid,value=>{chart.showGrid=value;chart.schedule();});
      field('Mechas de las velas','checkbox',chart.showWicks,value=>{chart.showWicks=value;chart.schedule();});
      field('Ancho de las velas','range',chart.bodyWidth,value=>{chart.bodyWidth=value;chart.schedule();},{min:.15,max:.95,step:.05});
    } else {
      const style = {...layer, ...chart.layerStyles.get(id)};
      const update=patch=>{chart.setLayerStyle(id,patch);onStudyChange?.();};
      const group=layer.group ?? layer.id;
      const members=rec.layers.filter(member=>(member.group ?? member.id)===group);
      const updateGroup=patch=>{
        for (const member of members) chart.setLayerStyle(member.id,patch);
        onStudyChange?.();
      };
      if (tab==='visibility') {
        field('Visible', 'checkbox',members.some(member=>!chart.hiddenLayers.has(member.id)),visible=>{
          for (const member of members) chart.setLayerVisible(member.id,visible);
          onStudyChange?.();
        });
        timeframeFields(fields,style.visibility,visibility=>updateGroup({visibility}));
        if (timeframeSpec(rec.timeframe)) {
          const hint=document.createElement('small');hint.textContent='Chart timeframe · '+rec.timeframe;
          fields.prepend(hint);
        }
      }
      if (tab==='inputs') {
        if (layer.study) {
          const revise=patch=>replaceStudy(id,patch);
          field('Length','number',layer.period,value=>revise({period:value}),{min:1,max:500,required:true});
          if (layer.study==='MassIndex') field('Sum length','number',layer.sumPeriod ?? 25,value=>revise({sumPeriod:value}),{min:1,max:500,required:true});
          else select('Source',[['close','Close'],['open','Open'],['high','High'],['low','Low'],['hl2','HL2'],
            ['hlc3','HLC3'],['ohlc4','OHLC4']],layer.source ?? 'close',source=>revise({source}));
          field('Offset','number',layer.offset ?? 0,value=>revise({offset:value}),{min:-100,max:100,step:1,required:true});
        } else if (canCompute() && Object.keys(rec.inputs || {}).length) {
          const inputs = Object.fromEntries(Object.entries(rec.inputs).map(([k,f])=>[k,f.value]));
          for (const [key,f] of Object.entries(rec.inputs)) {
            if (f.type === 'select') select(key, f.options.map(v=>[v,String(v)]),inputs[key],v=>{inputs[key]=typeof f.value==='number'?Number(v):v;});
            else field(key,f.type,inputs[key],v=>{inputs[key]=v;},f.type==='number'?{min:f.min,max:f.max,step:f.step,required:true}:{});
          }
          const button = document.createElement('button'), message=document.createElement('output');
          button.textContent='Recalcular con TradeTropy';
          button.onclick=async () => {
            if ([...fields.querySelectorAll('input:not(.custom-color-form input)')].some(input=>!input.reportValidity())) return;
            button.disabled=true;
            const session=baseline;
            try { await compute(inputs,session.requests.signal); if (baseline===session) open(id); }
            catch(err) { message.textContent=err.message; }
            finally {button.disabled=false;}
          };
          fields.append(button,message);
        } else if (rec.parameterPreset) {
          const p = rec.parameterPreset;
          select(p.key, [p.default,p.other].map(v=>[v,String(v)]),presetValue() ?? p.default, value => {changePreset(Number(value));open(id);});
        }
        if (layer.kind==='footprint') {
          field('Ticks per level (0 = auto)','number',style.levelTicks ?? 0,value=>update({levelTicks:value || undefined}),{min:0,max:100,step:1,required:true});
          field('Minimum row volume','number',style.minVolume ?? 0,value=>update({minVolume:value}),{min:0,step:'any',required:true});
          field('Value area (%)','number',style.valueAreaPercent ?? 70,value=>update({valueAreaPercent:value}),{min:1,max:100,step:1,required:true});
          field('Imbalance ratio (%)','number',style.imbalancePercent ?? 300,value=>update({imbalancePercent:value}),{min:100,max:2000,step:1,required:true});
        }
        if (!fields.children.length) {
          const note=document.createElement('p');note.className='source';
          note.textContent='This recording provides the indicator’s calculated values.';
          fields.append(note);
        }
      }
      if (tab==='style') {
        select('Precision',[['auto','Default'],...Array.from({length:9},(_,i)=>[i,i+' decimals'])],
          style.precision ?? 'auto',value=>updateGroup({precision:value==='auto'?null:Number(value)}));
        field('Labels on price scale','checkbox',style.scaleLabel===true,value=>updateGroup({scaleLabel:value}));
        field('Values in status line','checkbox',style.statusLine!==false,value=>updateGroup({statusLine:value}));
        if (layer.study) field('Inputs in status line','checkbox',style.labelInputs===true,value=>updateGroup({labelInputs:value}));
        field(layer.kind === 'footprint' ? 'Ask color' : 'Color', 'color', layer.kind==='footprint'
          ? footprintColors(style,chart.colors).ask : style.tint || style.color || chart.colors.signal,value=>update({tint:value}));
        field('Opacidad', 'range',style.opacity,value=>update({opacity:value}),{min:0,max:1,step:.05});
        if (layer.kind==='scatter') field('Tamaño del marcador (px)','number',style.pointSize ?? 6,value=>update({pointSize:value}),{min:2,max:20,step:1,required:true});
        if(layer.pivot) {
          const group=layer.group ?? layer.id;
          select('Ubicación del pivote',[['confirmation','Vela de confirmación'],['origin','Vela del extremo · visual']],
            chart.pivotPlacements.get(group) ?? 'confirmation',value=>{
              chart.pivotPlacements.set(group,value); chart.schedule(); pivotPlacementChanged(); open(id);
            });
          if (chart.pivotPlacements.get(group)==='origin') {
            const note=document.createElement('p');
            note.className='pivot-warning';
            note.textContent='El marcador se dibuja en una vela pasada después de la confirmación. En histórico, su posición puede dar la impresión de que la señal estaba disponible antes.';
            fields.append(note);
          }
        }
        if (layer.group) for (const member of rec.layers.filter(other=>other.group===layer.group && other.id!==id)) {
          const sub={...member,...chart.layerStyles.get(member.id)};
          const patch=value=>chart.setLayerStyle(member.id,value);
          field('Mostrar '+member.name,'checkbox',!chart.hiddenLayers.has(member.id),on=>chart.setLayerVisible(member.id,on));
          if (Number.isFinite(member.referenceValue)) {
            const limits=layer.group==='RSI'?{min:0,max:100}:{};
            field('Nivel '+member.name,'number',sub.referenceValue,value=>patch({referenceValue:value}),
              {...limits,step:'any',required:true});
            select('Trazo '+member.name,[['solid','Continuo'],['dashed','Guiones'],['dotted','Puntos']],sub.dash ?? 'dashed',value=>patch({dash:value}));
          }
          if (member.kind==='scatter') field('Tamaño · '+member.name,'number',sub.pointSize ?? 6,value=>patch({pointSize:value}),{min:2,max:20,step:1,required:true});
          field('Color · '+member.name,'color',sub.tint || sub.color || chart.colors.signal,value=>patch({tint:value}));
        }
        if (['line','step','segment','arrowline','vertical'].includes(layer.kind)) {
          field('Grosor (px)','number',style.width ?? 1.4,value=>update({width:value}),{min:.5,max:8,step:.1,required:true});
          select('Trazo',[['solid','Continuo'],['dashed','Guiones'],['dotted','Puntos']],style.dash ?? 'solid',value=>update({dash:value}));
        }
        if (layer.kind === 'footprint') {
          const tints=footprintColors(style,chart.colors);
          select('Display',[['bidask','Bid × Ask'],['delta','Delta'],['volume','Total volume']],
            style.footprintMode ?? 'bidask',value=>update({footprintMode:value}));
          select('Footprint layout',[['profile','Volume profile'],['heat','Colored cells'],['numbers','Numbers only']],
            style.footprintLayout ?? 'profile',value=>update({footprintLayout:value}));
          select('Number format',[['compact','Compact'],['full','Full']],
            style.numberFormat ?? 'compact',value=>update({numberFormat:value}));
          field('Gap between columns (px)','number',style.numberGap ?? 16,value=>update({numberGap:value}),{min:0,max:80,step:1,required:true});
          field('Text color','color',style.numberColor || chart.colors.ink,value=>update({numberColor:value}));
          field('Bid color','color',tints.bid,value=>update({bidColor:value}));
          field('POC color','color',tints.poc,value=>update({pocColor:value}));
          field('Value area color','color',tints.valueArea,value=>update({valueAreaColor:value}));
          field('Level text size','number',style.levelFont ?? 11,value=>update({levelFont:value}),{min:8,max:16,step:1,required:true});
          for (const [key,label] of [['poc','Resaltar POC'],['valueArea','Área de valor'],['imbalances','Desequilibrios diagonales'],['numbers','Volumen por nivel'],['columnTotals','Totales Bid/Ask, delta y volumen']])
            field(label,'checkbox',style[key] !== false,value=>update({[key]:value}));
        }
      }
    }
  }
  open.setPalette=applyPalette;
  open.cancel=settings.cancel;
  return open;
}
