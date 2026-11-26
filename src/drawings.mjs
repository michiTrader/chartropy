const families = [
  ['Líneas', [
    ['segment','Tendencia','╱',2],['ray','Semirrecta','↗',2],['info-line','Línea de información','Δ',2],
    ['extended','Línea extendida','↔',2],['trend-angle','Ángulo de tendencia','∠',2],
    ['horizontal','Horizontal completa','─',1],['horizontal-ray','Rayo horizontal derecho','⊢',1],
    ['horizontal-left','Rayo horizontal izquierdo','⊣',1],['horizontal-segment','Segmento horizontal','⎯',2],
    ['vertical','Vertical','│',1],['crossline','Cruce de líneas','┼',1],['parallel','Canal paralelo','⫽',3],
    ['flat-channel','Canal con un lado plano','⌑',3],['disjoint','Canal disjunto','〽',4],
    ['regression','Canal de regresión','∥',2],['pitchfork','Tridente de Andrews','♆',3],
    ['modified-fork','Tridente de Schiff modificado','⋔',3]
  ]],
  ['Medición', [
    ['long','Posición larga','↥',3],['short','Posición corta','↧',3],
    ['measure','Rango de fecha y precio','↕',2],['price-range','Rango de precios','↨',2],
    ['date-range','Rango de fechas','↔',2],['avwap','VWAP anclado','∿',1],
    ['volume-fixed','Perfil de volumen de rango fijo','▥',2],['volume-anchor','Perfil de volumen anclado','▤',1],
    ['bar-pattern','Proyección de un patrón de barras','▥',3],['price-projection','Proyección de precio','⤴',3],
    ['sector','Sector de medición','◔',3]
  ]],
  ['Formas', [
    ['rect','Rectángulo','□',2],['rotated','Rectángulo rotado','◇',3],
    ['zigzag-path','Ruta / ZigZag manual','⌁',0],['polygon','Polilínea cerrada','⬠',0],
    ['circle','Círculo','◯',2],['ellipse','Elipse','⬭',2],['triangle','Triángulo','△',3],
    ['arc','Arco','⌒',3],['curve','Curva','∽',3],['double-curve','Doble curva','∿',4],
    ['arrowline','Flecha','➚',2],['marker-up','Marca alcista','↑',1],['marker-down','Marca bajista','↓',1],
    ['brush','Pincel anclado','✎',0],['highlighter','Resaltador anclado','▰',0],
    ['whiteboard','Pizarra libre','✐',0]
  ]],
  ['Fibonacci y Gann', [
    ['fib','Retroceso de Fibonacci','≋',2],['fib-extension','Extensión de Fibonacci','≣',3],
    ['fib-channel','Canal de Fibonacci','⫻',3],['fib-time','Zona temporal de Fibonacci','⋮',2],
    ['fib-fan','Abanico de Fibonacci','⋰',2],['fib-circle','Círculos de Fibonacci','◎',2],
    ['gann-fan','Abanico de Gann','⫸',2],['gann-grid','Cuadrícula de Gann','▦',2],
    ['fib-spiral','Espiral de Fibonacci','◎',2],['fib-wedge','Cuña de Fibonacci','◔',3],
    ['fib-arcs','Arcos de Fibonacci','⏜',2],['fib-trend-time','Zona temporal de Fibonacci basada en tendencia','ǁ',3]
  ]],
  ['Patrones', [
    ['xabcd','Patrón XABCD','⋈',5],['cypher','Patrón Cypher','⋉',5],['abcd','Patrón ABCD','◇',4],
    ['head-shoulders','Cabeza y hombros','♆',5],['triangle-pattern','Patrón de triángulo','▷',5],
    ['three-drives','Tres impulsos','⩓',6],['elliott-impulse','Impulso de Elliott','⑤',6],
    ['elliott-corrective','Corrección de Elliott','Ⓒ',4],['elliott-triangle','Triángulo de Elliott','Ⓔ',6],
    ['elliott-double','Combinación doble de Elliott','Ⓨ',4],['elliott-triple','Combinación triple de Elliott','Ⓩ',6],
    ['cyclic','Líneas cíclicas','ǁ',2],['time-cycles','Ciclos de tiempo','∩',2],['sine','Línea del seno','∿',2]
  ]],
  ['Anotación', [
    ['label','Texto','Aa',1],['note','Nota','▤',1],['price-note','Nota de precio','＄',1],
    ['pin','Marcador','◉',1],['flag','Bandera','⚑',1],['annotation-table','Tabla de texto','▦',1],
    ['callout','Leyenda','▱',1],['comment','Comentario','▢',1],['price-label','Etiqueta de precio','◁',1],['signal','Señal','✧',1],
    ['image','Imagen local','▧',2]
  ]],
  ['Visuales', [
    ['emoji','Emoji','☺',1],['icon','Icono','★',1],['sticker','Sticker de texto','✦',1]
  ]]
];

export const drawingCatalog = families.flatMap(([category, entries]) =>
  entries.map(([id,name,icon,points])=>({id,name,icon,points,category})));
export const drawingById = new Map(drawingCatalog.map(tool=>[tool.id, tool]));
export const defaultFavorites = ['segment','info-line','ray','vertical','long','short','volume-fixed','circle','zigzag-path','brush','rect'];

export const patternLabels = {
  xabcd:'X A B C D',cypher:'X A B C D',abcd:'A B C D',
  'head-shoulders':'H C H', 'triangle-pattern':'A B C D E','three-drives':'0 1 A 2 B 3',
  'elliott-double':'0 W X Y','elliott-triple':'0 W X Y X Z',
  'elliott-impulse':'0 1 2 3 4 5','elliott-corrective':'0 A B C','elliott-triangle':'0 A B C D E'
};
export const dataTools = new Set(['avwap','volume-fixed','volume-anchor']);

export function timeframeSpec(value) {
  const match=/^(?:(\d+)?(MN|[SMHDWR]|T)(\d+)?|(\d+)\s+(ticks?|ranges?))$/i.exec(value.trim());
  if (!match) return null;
  const unit=match[2]?.toUpperCase() ?? (match[5].toLowerCase().startsWith('tick')?'T':'R');
  return {unit,count:Number(match[1] ?? match[3] ?? match[4] ?? 1)};
}

export function drawingVisible(rules, timeframe) {
  if (!rules) return true;
  const spec=timeframeSpec(timeframe);
  if (!spec || !rules[spec.unit]) return true;
  const {enabled,min,max}=rules[spec.unit];
  return enabled && spec.count>=min && spec.count<=max;
}

export function drawingFigure(tool, anchors, known, text='Nota') {
  if (!anchors.length) return {kind:'figure',items:[]};
  const times=anchors.map(anchor=>anchor.time);
  const time=Math.min(...times), to=Math.max(...times);
  return {kind:'figure',items:[{time,to,value:anchors[0].value,toValue:anchors.at(-1).value,
    availableAt:Math.max(to,known),tool,text,vertices:anchors}]};
}
