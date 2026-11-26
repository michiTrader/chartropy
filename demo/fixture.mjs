import {readRecording} from '../src/recording.mjs';

export function exampleRecording() {
  const candles = [];
  const length = 12_000;
  const start = Date.UTC(2026, 10, 17, 8);
  let close = 1.0845;
  let seed = 28174;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };

  for (let index = 0; index < length; index++) {
    const open = close;
    close = open + (random() - 0.5) * .00055 + (1.0845 - open) * .04;
    candles.push({time: start + index * 60_000, open, close,
      high: Math.max(open, close) + random() * .00015,
      low: Math.min(open, close) - random() * .00015});
  }

  const signal = length - 81;
  const entry = signal + 1;
  const exit = entry + 18;
  const entryPrice = candles[entry].open;
  const entryWindow = candles.slice(entry, exit + 1);
  const stopPrice = Math.min(...entryWindow.map(candle => candle.low)) - .0002;
  const targetPrice = Math.max(...entryWindow.map(candle => candle.high)) + .0002;
  const event = (index, kind, price, label, detail) => ({time: candles[index].time, kind, price, label, detail});

  let total = 0;
  const values = [];
  candles.forEach((candle, index) => {
    total += candle.close;
    if (index >= 20) total -= candles[index - 20].close;
    if (index >= 19) values.push({time: candle.time, value: total / 20});
  });
  const tradeBars = candles.slice(signal - 20, exit + 1);
  const tickSize = .0001;
  const footprint = tradeBars.map((candle, index) => ({time: candle.time, tickSize,
    levels: [-1, 0, 1].map(level => ({price: candle.close + level * tickSize, bid: 2 + index % 7, ask: 3 + index % 11}))}));
  const heat = footprint.flatMap(({time, levels}) => levels.map(({price, bid}) => ({time, to: time,
    value: price - tickSize / 2, toValue: price + tickSize / 2, color: bid >= 5 ? '#ad5e34' : '#247a73'})));
  return readRecording({version: 2, symbol: 'EUR/USD', timeframe: 'M1', priceDigits: 5, candles,
    layers: [
      {id: 'sma', name: 'SMA 20', kind: 'line', color: '#5087bb', items: values},
      {id: 'heat', name: 'Heatmap de ejemplo', kind: 'heatmap', opacity: .36, placement: 'below', items: heat},
      {id: 'footprint', name: 'Footprint de ejemplo', kind: 'footprint', visible: false, items: footprint},
      {id: 'zone', name: 'Zona y etiqueta', kind: 'rect', opacity: .18, items: [{time: candles[signal - 20].time,
        to: candles[exit].time, availableAt: candles[signal].time, value: entryPrice, toValue: stopPrice}]},
      {id: 'notes', name: 'Marcadores', kind: 'label', items: [{time: candles[signal].time, value: entryPrice, text: 'Señal'}]},
      {id: 'trade', name: 'Estado', kind: 'table', placement: 'floating', items: [
        {time: candles[entry].time, rows: [['Operación', 'Abierta']]},
        {time: candles[exit].time, rows: [['Operación', 'Cerrada']]}
      ]},
      {id: 'jump', name: 'Navegación', kind: 'button', placement: 'below', items: [
        {time: candles[0].time, action: 'latest', text: 'Volver a la última vela'}
      ]}
    ],
    indicatorReadouts: [{name: 'SMA 20', values}], events: [
    event(signal, 'signal', candles[signal].close, 'Señal de entrada', 'El cierre confirmó las reglas del escenario de ejemplo.'),
    event(entry, 'entry', entryPrice, 'Apertura simulada', 'La estrategia abrió al inicio de la vela siguiente.'),
    event(entry, 'stop', stopPrice, 'Stop loss', 'Nivel de protección de la operación de ejemplo.'),
    event(entry, 'target', targetPrice, 'Take profit', 'Objetivo de la operación de ejemplo.'),
    event(exit, 'exit', candles[exit].close, 'Cierre por tiempo', 'Se cerró al terminar la ventana de 18 velas.')
  ]});
}

export function analysisRecording() {
  const timeline = Array.from({length: 120}, (_, index) => Date.UTC(2026, 0, 2, 8) + index * 86_400_000);
  const points = timeline.map((time, index) => ({time, value: 100 + index * .27 + Math.sin(index / 5) * 4}));
  let peak = 100;
  const drawdown = points.map(({time, value}) => {
    peak = Math.max(peak, value);
    return {time, value: (value - peak) / peak * 100};
  });
  return readRecording({version: 2, symbol: 'Patrimonio', timeframe: 'D1', priceDigits: 2, timeline, events: [],
    panels: [{id: 'drawdown', name: 'Drawdown (%)'}],
    layers: [
      {id: 'equity', name: 'Patrimonio', kind: 'line', color: '#5087bb', items: points},
      {id: 'points', name: 'Cierres semanales', kind: 'scatter', items: points.filter((_, index) => index % 7 === 0)},
      {id: 'step', name: 'Patrimonio escalonado', kind: 'step', visible: false, color: '#ad5e34', items: points},
      {id: 'area', name: 'Drawdown', panel: 'drawdown', kind: 'area', color: '#b36b50', opacity: .55, items: drawdown},
      {id: 'histogram', name: 'Drawdown por día', panel: 'drawdown', kind: 'histogram', visible: false,
        items: drawdown}
    ]});
}
