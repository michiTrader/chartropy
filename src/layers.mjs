const kinds = new Set(['line', 'step', 'scatter', 'histogram', 'area', 'segment', 'rect', 'label', 'arrow', 'heatmap', 'footprint', 'table', 'button']);
kinds.add('band');
kinds.add('vertical');
kinds.add('arrowline');
kinds.add('figure');
const spans = new Set(['segment', 'rect', 'heatmap', 'arrowline', 'figure']);
const widgets = new Set(['table', 'button']);
const isText = value => typeof value === 'string' && Boolean(value.trim());
const isPrice = Number.isFinite;
const color = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);

export function readLayers(input, indices) {
  if ((input.panels != null && !Array.isArray(input.panels)) || (input.layers != null && !Array.isArray(input.layers))) {
    throw new Error('Los paneles y las capas deben ser listas.');
  }
  if (input.panels?.some(panel => !panel || typeof panel !== 'object')) throw new Error('Panel inválido.');
  const panels = [{id: 'main', name: input.symbol}, ...(input.panels ?? [])];
  const ids = new Set();
  for (const {id, name} of panels) {
    if (!isText(id) || !isText(name) || ids.has(id)) throw new Error('Panel inválido o duplicado.');
    ids.add(id);
  }
  if (panels.length > 8) throw new Error('La grabación admite hasta ocho paneles.');
  const layers = indexLayers(input.layers ?? [], ids, indices);
  return {panels, layers};
}

function indexLayers(layers, ids, indices) {
  const layerIds = new Set();
  return layers.map(layer => {
    if (!layer || typeof layer !== 'object') throw new Error('Capa inválida.');
    const {id, name, kind, panel = 'main', items, baseline = 0, opacity = 1, placement = 'overlay'} = layer;
    if (!isText(id) || !isText(name) || layerIds.has(id) || !ids.has(panel) || !kinds.has(kind) || !Array.isArray(items) ||
        !isPrice(baseline) || !isPrice(opacity) || opacity < 0 || opacity > 1 ||
        [layer.color,layer.strokeColor,layer.fillColor].some(value=>value!==undefined && !color(value)) ||
        !['overlay', 'below', 'floating'].includes(placement)) {
      throw new Error(`Capa inválida: ${id ?? '?'}.`);
    }
    layerIds.add(id);
    const ranges = [];
    const extended = [];
    const figures = [];
    const points = new Map();
    let previousWidget = -1;
    for (const item of items) {
      if (!item || typeof item !== 'object') throw new Error(`Dato inválido en ${id}.`);
      const index = indices.get(item.time);
      const known = indices.get(item.availableAt ?? item.time);
      const endIndex = spans.has(kind) ? indices.get(item.to) : index;
      if (index === undefined || known === undefined || known < index || endIndex === undefined || endIndex < index ||
          (item.extend !== undefined && (kind!=='segment' || !['forward','backward','both'].includes(item.extend))) ||
          (item.color !== undefined && !color(item.color)) ||
          (item.alpha !== undefined && (!isPrice(item.alpha) || item.alpha < 0 || item.alpha > 1)) ||
          [item.xOffset,item.endOffset].some(value=>value!==undefined && !isPrice(value)) ||
          (item.size !== undefined && (!isPrice(item.size) || item.size<0))) throw new Error(`Tiempo o estilo inválido en ${id}.`);
      const mark = {...item, index, known, endIndex};
      if (widgets.has(kind)) {
        if (known <= previousWidget || (kind === 'table' && (!Array.isArray(item.rows) ||
            !item.rows.every(row => Array.isArray(row) && row.every(cell => typeof cell === 'string')))) ||
            (kind === 'button' && (!isText(item.action) || !isText(item.text)))) throw new Error(`Control inválido en ${id}.`);
        previousWidget = known;
        ranges.push(mark);
      } else if (kind === 'footprint') {
        if (!Array.isArray(item.levels) || !isPrice(item.tickSize) || item.tickSize <= 0 ||
            !item.levels.every(level => level && isPrice(level.price) && isPrice(level.bid) && level.bid >= 0 &&
              isPrice(level.ask) && level.ask >= 0)) throw new Error(`Footprint inválido en ${id}.`);
      } else if (!isPrice(item.value) || ((spans.has(kind) || kind==='band') && !isPrice(item.toValue)) ||
          (kind === 'label' && (!isText(item.text) || (item.backgroundColor !== undefined && !color(item.backgroundColor))))) {
        throw new Error(`Valor inválido en ${id}.`);
      }
      if (kind==='figure') {
        if (!isText(item.tool) || !Array.isArray(item.vertices) || item.vertices.length<1 || item.vertices.length>600 ||
            item.vertices.some(vertex=>!vertex || !indices.has(vertex.time) || indices.get(vertex.time)>known ||
              indices.get(vertex.time)<index || indices.get(vertex.time)>endIndex || !isPrice(vertex.value) ||
              (vertex.xOffset!==undefined && !isPrice(vertex.xOffset)))) throw new Error('Vértices de dibujo inválidos.');
        mark.vertices=item.vertices.map(vertex=>({...vertex,index:indices.get(vertex.time)}));
        figures.push(mark);
      } else if (item.extend) extended.push(mark);
      else if (spans.has(kind)) ranges.push(mark);
      else if (!widgets.has(kind)) {
        if (!points.has(index)) points.set(index, []);
        points.get(index).push(mark);
      }
    }
    if (spans.has(kind)) ranges.sort((a, b) => a.index - b.index);
    let furthest = -1;
    const rangeEnds = ranges.map(item => {
      furthest = Math.max(furthest, item.endIndex);
      return furthest;
    });
    let confirmation;
    if (layer.pivot) {
      const displaced = items.map(item => spans.has(kind)
        ? {...item, time: item.confirmedFrom, to: item.availableAt}
        : {...item, time: item.availableAt});
      [confirmation] = indexLayers([{...layer, pivot: false, items: displaced}], ids, indices);
    }
    return {...layer, panel, baseline, opacity, placement, ranges, rangeEnds, points, confirmation, extended, figures};
  });
}

function lowerBound(length, before) {
  let low = 0;
  let high = length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (before(mid)) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function visibleLayers(recording, first, last, cursor, hidden = new Set(), pivotPlacements) {
  const visible = [];
  for (const original of recording.layers) {
    const layer = original.confirmation && pivotPlacements?.get(original.group ?? original.id) !== 'origin'
      ? original.confirmation : original;
    if (hidden.has(layer.id) || widgets.has(layer.kind)) continue;
    const items = [];
    for (let index = Math.max(0, first - 1); index <= Math.min(last + 1, cursor); index++) {
      for (const item of layer.points.get(index) ?? []) if (item.known <= cursor) items.push(item);
    }
    const rangeStart = lowerBound(layer.ranges.length, index => layer.rangeEnds[index] < first);
    for (let index = rangeStart; index < layer.ranges.length; index++) {
      const item = layer.ranges[index];
      if (item.index > last) break;
      if (item.known > cursor || item.endIndex < first) continue;
      if (['segment', 'arrowline'].includes(layer.kind) && item.endIndex > cursor) {
        const fraction = (cursor - item.index) / (item.endIndex - item.index);
        items.push({...item, endIndex: cursor, toValue: item.value + (item.toValue - item.value) * fraction});
      } else items.push(item);
    }
    for (const item of layer.figures ?? []) if (item.known<=cursor) items.push(item);
    for (const item of layer.extended ?? []) {
      if (item.known > cursor) continue;
      if (item.extend==='forward' && item.index>last+1) continue;
      if (item.extend==='backward' && item.endIndex<first-1) continue;
      items.push(item);
    }
    visible.push({...layer, items});
  }
  return visible;
}

export function widgetAt(layer, cursor) {
  const position = lowerBound(layer.ranges.length, index => layer.ranges[index].known <= cursor);
  return layer.ranges[position - 1];
}

export function higherCandles(candles, first, last, cursor, interval) {
  if (!interval || !candles.length || last < first) return [];
  const bucket = index => Math.floor(candles[index].time / interval);
  while (first > 0 && bucket(first - 1) === bucket(first)) first--;
  while (last < cursor && bucket(last + 1) === bucket(last)) last++;
  const groups = [];
  for (let index = first; index <= last; index++) {
    const candle = candles[index];
    const key = bucket(index);
    const group = groups.at(-1);
    if (!group || group.key !== key) groups.push({...candle, key, first: index, last: index});
    else {
      group.high = Math.max(group.high, candle.high);
      group.low = Math.min(group.low, candle.low);
      group.close = candle.close;
      group.last = index;
    }
  }
  return groups;
}
