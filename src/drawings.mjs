const families = [
  ['Líneas', [
    ['segment','Trend Line','╱',2,'Tendencia'],['ray','Ray','↗',2,'Semirrecta'],['info-line','Info Line','Δ',2,'Línea de información'],
    ['extended','Extended Line','↔',2,'Línea extendida'],['trend-angle','Trend Angle','∠',2,'Ángulo de tendencia'],
    ['horizontal','Horizontal Line','─',1,'Horizontal completa'],['horizontal-ray','Horizontal Ray','⊢',1,'Rayo horizontal derecho'],
    ['horizontal-left','Left Ray','⊣',1,'Rayo horizontal izquierdo'],['horizontal-segment','Horizontal Segment','⎯',2,'Segmento horizontal'],
    ['vertical','Vertical Line','│',1,'Vertical'],['crossline','Cross Line','┼',1,'Cruce de líneas'],['parallel','Parallel Channel','⫽',3,'Canal paralelo'],
    ['flat-channel','Flat Channel','⌑',3,'Canal con un lado plano'],['disjoint','Disjoint Channel','〽',4,'Canal disjunto'],
    ['regression','Regression Channel','∥',2,'Canal de regresión'],['pitchfork','Andrews Pitchfork','♆',3,'Tridente de Andrews'],
    ['modified-fork','Modified Schiff','⋔',3,'Tridente de Schiff modificado']
  ]],
  ['Medición', [
    ['long','Long Position','↥',1,'Posición larga'],['short','Short Position','↧',1,'Posición corta'],
    ['measure','Date & Price Range','↕',2,'Rango de fecha y precio'],['price-range','Price Range','↨',2,'Rango de precios'],
    ['date-range','Date Range','↔',2,'Rango de fechas'],['avwap','Anchored VWAP','∿',1,'VWAP anclado'],
    ['volume-fixed','Fixed Volume Profile','▥',2,'Perfil de volumen de rango fijo'],['volume-anchor','Anchored Volume Profile','▤',1,'Perfil de volumen anclado'],
    ['bar-pattern','Bars Pattern','▥',3,'Proyección de un patrón de barras'],['price-projection','Price Projection','⤴',3,'Proyección de precio'],
    ['sector','Sector','◔',3,'Sector de medición']
  ]],
  ['Formas', [
    ['rect','Rectangle','□',2,'Rectángulo'],['rotated','Rotated Rectangle','◇',3,'Rectángulo rotado'],
    ['zigzag-path','ZigZag Path','⌁',0,'Ruta / ZigZag manual'],['polygon','Polygon','⬠',0,'Polilínea cerrada'],
    ['circle','Circle','◯',2,'Círculo'],['ellipse','Ellipse','⬭',2,'Elipse'],['triangle','Triangle','△',3,'Triángulo'],
    ['arc','Arc','⌒',3,'Arco'],['curve','Curve','∽',3,'Curva'],['double-curve','Double Curve','∿',4,'Doble curva'],
    ['arrowline','Arrow','➚',2,'Flecha'],['marker-up','Up Marker','↑',1,'Marca alcista'],['marker-down','Down Marker','↓',1,'Marca bajista'],
    ['brush','Brush','✎',0,'Pincel anclado'],['highlighter','Highlighter','▰',0,'Resaltador anclado'],
    ['whiteboard','Whiteboard','✐',0,'Pizarra libre']
  ]],
  ['Fibonacci y Gann', [
    ['fib','Fib Retracement','≋',2,'Retroceso de Fibonacci'],['fib-extension','Fib Extension','≣',3,'Extensión de Fibonacci'],
    ['fib-channel','Fib Channel','⫻',3,'Canal de Fibonacci'],['fib-time','Fib Time Zone','⋮',2,'Zona temporal de Fibonacci'],
    ['fib-fan','Fib Fan','⋰',2,'Abanico de Fibonacci'],['fib-circle','Fib Circles','◎',2,'Círculos de Fibonacci'],
    ['gann-fan','Gann Fan','⫸',2,'Abanico de Gann'],['gann-grid','Gann Grid','▦',2,'Cuadrícula de Gann'],
    ['fib-spiral','Fib Spiral','◎',2,'Espiral de Fibonacci'],['fib-wedge','Fib Wedge','◔',3,'Cuña de Fibonacci'],
    ['fib-arcs','Fib Arcs','⏜',2,'Arcos de Fibonacci'],['fib-trend-time','Trend-Based Fib Time','ǁ',3,'Zona temporal de Fibonacci basada en tendencia']
  ]],
  ['Patrones', [
    ['xabcd','XABCD Pattern','⋈',5,'Patrón XABCD'],['cypher','Cypher Pattern','⋉',5,'Patrón Cypher'],['abcd','ABCD Pattern','◇',4,'Patrón ABCD'],
    ['head-shoulders','Head & Shoulders','♆',5,'Cabeza y hombros'],['triangle-pattern','Triangle Pattern','▷',5,'Patrón de triángulo'],
    ['three-drives','Three Drives','⩓',6,'Tres impulsos'],['elliott-impulse','Elliott Impulse','⑤',6,'Impulso de Elliott'],
    ['elliott-corrective','Elliott Correction','Ⓒ',4,'Corrección de Elliott'],['elliott-triangle','Elliott Triangle','Ⓔ',6,'Triángulo de Elliott'],
    ['elliott-double','Elliott Double','Ⓨ',4,'Combinación doble de Elliott'],['elliott-triple','Elliott Triple','Ⓩ',6,'Combinación triple de Elliott'],
    ['cyclic','Cyclic Lines','ǁ',2,'Líneas cíclicas'],['time-cycles','Time Cycles','∩',2,'Ciclos de tiempo'],['sine','Sine Wave','∿',2,'Línea del seno']
  ]],
  ['Anotación', [
    ['label','Text','Aa',1,'Texto'],['note','Note','▤',1,'Nota'],['price-note','Price Note','＄',1,'Nota de precio'],
    ['pin','Pin','◉',1,'Marcador'],['flag','Flag','⚑',1,'Bandera'],['annotation-table','Text Table','▦',1,'Tabla de texto'],
    ['callout','Callout','▱',1,'Leyenda'],['comment','Comment','▢',1,'Comentario'],['price-label','Price Label','◁',1,'Etiqueta de precio'],['signal','Signal','✧',1,'Señal'],
    ['image','Image','▧',2,'Imagen local']
  ]],
  ['Visuales', [
    ['emoji','Emoji','☺',1,'Emoji'],['icon','Icon','★',1,'Icono'],['sticker','Sticker','✦',1,'Sticker de texto']
  ]]
];

export const drawingCatalog = families.flatMap(([category, entries]) =>
  entries.map(([id,name,icon,points,alias])=>({id,name,icon,points,alias,category})));
export const drawingById = new Map(drawingCatalog.map(tool=>[tool.id, tool]));
export const defaultFavorites = ['segment','info-line','ray','vertical','long','short','volume-fixed','circle','zigzag-path','brush','rect'];
export const filledDrawingTools = new Set(['rect','rotated','polygon','triangle','parallel','flat-channel','disjoint',
  'sector','measure','volume-fixed','volume-anchor','bar-pattern','circle','ellipse']);
export const textDrawingTools = new Set(['label','note','price-note','annotation-table','emoji','icon','sticker',
  'pin','flag','callout','comment','price-label','signal','marker-up','marker-down']);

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
