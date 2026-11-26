import {readLayers} from './layers.mjs';

export const eventKinds = new Set(['signal', 'entry', 'stop', 'target', 'exit', 'cancel']);

export function visibleEventCount(indices, cursor) {
  let first = 0;
  let last = indices.length;
  while (first < last) {
    const middle = (first + last) >>> 1;
    if (indices[middle] <= cursor) first = middle + 1;
    else last = middle;
  }
  return first;
}

export function readRecording(input) {
  if (![1, 2].includes(input?.version) || typeof input.symbol !== 'string' || !input.symbol.trim() ||
      typeof input.timeframe !== 'string' || !input.timeframe.trim() ||
      !Number.isInteger(input.priceDigits) || input.priceDigits < 0 || input.priceDigits > 10 ||
      !Array.isArray(input.events) || (input.candles !== undefined && !Array.isArray(input.candles))) {
    throw new Error('Se requiere una grabación v1 o v2 con símbolo, marco, precisión y eventos.');
  }
  const candles = input.candles ?? [];
  const times = candles.length ? candles.map(candle => candle?.time) : input.timeline;
  if ((input.version === 1 && !candles.length) || !Array.isArray(times) || !times.length ||
      (candles.length && input.timeline !== undefined)) throw new Error('Se requiere una línea de tiempo o velas.');

  const indices = new Map();
  let previous = -1;
  for (const [index, time] of times.entries()) {
    const {open, high, low, close} = candles[index] ?? {};
    if (!Number.isSafeInteger(time) || time <= previous || time > 8.64e15 ||
        (candles.length && (![open, high, low, close].every(Number.isFinite) ||
          low > Math.min(open, close) || high < Math.max(open, close)))) {
      throw new Error(`Vela inválida en la fila ${index + 1}. Revisa la hora UTC, el orden y los precios OHLC.`);
    }
    indices.set(time, index);
    previous = time;
  }

  const eventsByBar = new Map();
  for (const event of input.events) {
    const {time, kind, price, label, detail} = event ?? {};
    const index = indices.get(time);
    if (index === undefined || !eventKinds.has(kind) || !Number.isFinite(price) ||
        typeof label !== 'string' || !label.trim() || typeof detail !== 'string') {
      throw new Error('Cada evento debe corresponder a una vela y tener tipo, precio, título y detalle.');
    }
    if (!eventsByBar.has(index)) eventsByBar.set(index, []);
    eventsByBar.get(index).push(event);
  }

  const eventBars = [...eventsByBar.keys()].sort((a, b) => a - b);
  const readoutsByBar = new Map();
  const readouts = input.indicatorReadouts ?? [];
  if (!Array.isArray(readouts)) throw new Error('Los indicadores deben venir en una lista.');
  for (const indicator of readouts) {
    const {name, values} = indicator ?? {};
    if (typeof name !== 'string' || !name.trim() || !Array.isArray(values)) {
      throw new Error('Cada indicador debe tener nombre y valores por vela.');
    }
    let previousIndex = -1;
    for (const point of values) {
      const {time, value} = point ?? {};
      const index = indices.get(time);
      if (index === undefined || index <= previousIndex || !Number.isFinite(value)) {
        throw new Error('Cada valor de indicador debe corresponder a una vela, en orden y sin duplicados.');
      }
      if (!readoutsByBar.has(index)) readoutsByBar.set(index, []);
      readoutsByBar.get(index).push({name, value});
      previousIndex = index;
    }
  }
  const levelsByBar = new Map();
  const levels = new Map();
  for (const index of eventBars) {
    for (const event of eventsByBar.get(index)) {
      if (event.kind === 'entry' || event.kind === 'exit' || event.kind === 'cancel') levels.clear();
      if (event.kind === 'stop' || event.kind === 'target') levels.set(event.kind, event);
    }
    levelsByBar.set(index, [...levels.values()]);
  }
  if (input.trades!=null && !Array.isArray(input.trades)) throw new Error('Se requiere una lista de posiciones.');
  const trades=(input.trades ?? []).map(trade=>{
    if (!trade || typeof trade!=='object') throw new Error('Posición inválida.');
    const start=indices.get(trade.time);
    const end=trade.exitTime==null ? null : indices.get(trade.exitTime);
    if (start===undefined || (end!==null && (end===undefined || end<start)) ||
        !['long','short'].includes(trade.side) || !Number.isFinite(trade.entry) ||
        (end!==null && !Number.isFinite(trade.exit))) throw new Error('Posición inválida.');
    for (const key of ['stop','target','pnl','size']) {
      if (trade[key]!=null && !Number.isFinite(trade[key])) throw new Error('Nivel o importe de posición inválido.');
    }
    return {...trade,start,end};
  });
  const {panels, layers} = readLayers(input.version === 2 ? input : {symbol: input.symbol}, indices);
  return {...input, candles, times, panels, layers, tradePositions:trades, eventsByBar, eventBars, levelsByBar, readoutsByBar};
}
