const byId = id => document.getElementById(id);
export const palettes = {
  Grafito: {bg:'#121419', paper:'#1b1e25', ink:'#e6e8ee', muted:'#a6adba', line:'#343945', up:'#b2c4db', down:'#8b778e', signal:'#dda867', selection:'#2d323e', accent:'#bbcae2', tint:'#313744'},
  Porcelana: {bg:'#edeef1', paper:'#fdfdfd', ink:'#252934', muted:'#515d70', line:'#e1e4ea', up:'#3d668a', down:'#996657', signal:'#916119', selection:'#e4e9f1', accent:'#405c83', tint:'#e7ebf0'},
  Tinta: {bg:'#101318', paper:'#171b21', ink:'#f1f0ed', muted:'#afafac', line:'#30353d', up:'#dec79e', down:'#8390a2', signal:'#b49bd4', selection:'#2f343c', accent:'#decca8', tint:'#303239'}
};

export function chartEditor(chart, {recording, replaceStudy, changePreset, presetValue, compute, canCompute, editDrawing}) {
  const dialog = byId('editor'), fields = byId('editor-fields');
  let palette = 'Grafito';
  function applyPalette(name) {
    palette = name;
    for (const [key, value] of Object.entries(palettes[name])) document.documentElement.style.setProperty('--' + key, value);
    document.documentElement.style.setProperty('color-scheme', name === 'Porcelana' ? 'light' : 'dark');
    chart.refreshTheme();
  }
  applyPalette(palette);
  function row(label, input) {
    const field = document.createElement('label');
    field.append(document.createTextNode(label), input); fields.append(field);
  }
  function select(label, options, current, change) {
    const input = document.createElement('select');
    for (const [value, text] of options) input.add(new Option(text, value));
    input.value = String(current);
    input.onchange = () => change(input.value); row(label, input);
  }
  function field(label, type, value, change, attrs = {}) {
    const input = Object.assign(document.createElement('input'), {type, ...attrs});
    if (type === 'checkbox') input.checked = value;
    else input.value = value;
    input.addEventListener(type === 'number' ? 'change' : 'input', () => {
      if (input.validity.valid && (type !== 'number' || Number.isFinite(input.valueAsNumber)))
        change(type === 'checkbox' ? input.checked : ['range','number'].includes(type) ? input.valueAsNumber : input.value);
    });
    row(label, input);
  }
  function open(id = 'candles') {
    fields.replaceChildren();
    const rec = recording();
    const layer = rec.layers.find(l => l.id === id);
    byId('editor-title').textContent = layer ? layer.name : 'Apariencia del gráfico';
    if (!layer) {
      select('Paleta', Object.keys(palettes).map(k => [k,k]), palette, value => {applyPalette(value); open();});
      for (const [key, label] of Object.entries({up:'Vela alcista',down:'Vela bajista',paper:'Fondo',line:'Cuadrícula',ink:'Texto'})) {
        field(label, 'color', chart.colors[key], value => {document.documentElement.style.setProperty('--' + key, value); chart.refreshTheme();});
      }
      select('Cruz del cursor', [['free','Libre'],['snap','Ajustar al cierre'],['off','Oculta']], chart.crosshair, value => {chart.crosshair=value; chart.schedule();});
      field('Color de la cruz', 'color', chart.cursorColor || chart.colors.muted, value => {chart.cursorColor=value; chart.schedule();});
      field('Etiquetas de precio', 'checkbox', chart.priceTag, value => {chart.priceTag=value; chart.schedule();});
      select('Colores de indicadores',[['theme','Paleta del gráfico'],['source','Originales de TradeTropy']],chart.colors.neutralIndicators?'theme':'source',value=>{chart.colors.neutralIndicators=value==='theme';chart.schedule();});
      field('Mostrar cuadrícula','checkbox',chart.showGrid,value=>{chart.showGrid=value;chart.schedule();});
      field('Mechas de las velas','checkbox',chart.showWicks,value=>{chart.showWicks=value;chart.schedule();});
      field('Ancho de las velas','range',chart.bodyWidth,value=>{chart.bodyWidth=value;chart.schedule();},{min:.15,max:.95,step:.05});
    } else {
      const style = {...layer, ...chart.layerStyles.get(id)};
      const update = patch => chart.setLayerStyle(id, patch);
      if (layer.manualTool) {
        const move = document.createElement('button'); move.textContent='Mover puntos en el gráfico';
        move.onclick=()=>{dialog.close();editDrawing(id);}; fields.append(move);
      }
      if (layer.study) {
        field('Período', 'number', layer.period, value => replaceStudy(id, value, layer.sumPeriod ?? 25), {min:1,max:500,required:true});
        if (layer.study === 'MassIndex') field('Ventana de suma','number',layer.sumPeriod ?? 25, value => replaceStudy(id, recording().layers.find(l=>l.id===id).period,value),{min:1,max:500,required:true});
      } else if (canCompute() && Object.keys(rec.inputs || {}).length) {
        const inputs = Object.fromEntries(Object.entries(rec.inputs).map(([k,f])=>[k,f.value]));
        for (const [key,f] of Object.entries(rec.inputs)) {
          if (f.type === 'select') select(key, f.options.map(v=>[v,String(v)]),inputs[key],v=>{inputs[key]=typeof f.value==='number'?Number(v):v;});
          else field(key,f.type,inputs[key],v=>{inputs[key]=v;},f.type==='number'?{min:f.min,max:f.max,step:f.step,required:true}:{});
        }
        const button = document.createElement('button'), message=document.createElement('output');
        button.textContent='Recalcular con TradeTropy';
        button.onclick=async () => {
          if ([...fields.querySelectorAll('input')].some(input=>!input.reportValidity())) return;
          button.disabled=true;
          try { await compute(inputs); if (dialog.open) open(id); }
          catch(err) { message.textContent=err.message; }
          finally {button.disabled=false;}
        };
        fields.append(button,message);
      } else if (rec.parameterPreset) {
        const p = rec.parameterPreset;
        select(p.key, [p.default,p.other].map(v=>[v,String(v)]),presetValue() ?? p.default, value => {changePreset(Number(value));open(id);});
      }
      field(layer.kind === 'footprint' ? 'Ask · compras' : 'Color', 'color', style.tint || style.color || (layer.kind === 'footprint' ? chart.colors.up : chart.colors.signal), value => update({tint:value}));
      field('Opacidad', 'range',style.opacity,value=>update({opacity:value}),{min:0,max:1,step:.05});
      if (['line','step','segment','arrowline','vertical'].includes(layer.kind)) {
        field('Grosor (px)','number',style.width ?? 1.4,value=>update({width:value}),{min:.5,max:8,step:.1,required:true});
        select('Trazo',[['solid','Continuo'],['dashed','Guiones'],['dotted','Puntos']],style.dash ?? 'solid',value=>update({dash:value}));
      }
      if (layer.kind === 'footprint') {
        field('Bid · ventas','color',style.bidColor || chart.colors.down,value=>update({bidColor:value}));
        for (const [key,label] of [['poc','Resaltar POC'],['valueArea','Área de valor'],['numbers','Volumen por nivel']])
          field(label,'checkbox',style[key] !== false,value=>update({[key]:value}));
      }
    }
    if (!dialog.open) dialog.showModal();
  }
  return open;
}
