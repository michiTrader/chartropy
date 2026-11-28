import assert from 'node:assert/strict';
import test from 'node:test';
import {higherCandles, visibleLayers, widgetAt} from '../src/layers.mjs';
import {connectLive, LiveRecording} from '../src/live.mjs';
import {readRecording} from '../src/recording.mjs';
import {drawLayer} from '../src/layer-renderer.mjs';

const time = [60_000, 120_000, 180_000, 240_000, 300_000, 660_000];
const candles = time.map((time, index) => ({time, open: 100, high: 100 + index, low: 99, close: 100 + index}));
const base = {version: 2, symbol: 'Ejemplo', timeframe: 'M1', priceDigits: 2, events: []};

test('centra las etiquetas de ejecución y separa su fondo de las mechas visibles', () => {
  const textDraws = [];
  const context = {
    save() {}, restore() {}, setLineDash() {}, beginPath() {}, roundRect() {}, fill() {},
    measureText() {
      return {width: 6, actualBoundingBoxLeft: 3, actualBoundingBoxRight: 2,
        actualBoundingBoxAscent: 4, actualBoundingBoxDescent: 2};
    },
    fillText(...args) { textDraws.push(args); }
  };
  const labelBoxes = [];
  const geometry = {
    x: index => 20 + index * 6, y: price => 100 - price,
    cell: 6, first: 0, last: 2, cursor: 1, left: 0, right: 100, top: 0, bottom: 100, colors: {}, labelBoxes,
    candles: [{low: 30, high: 42}, {low: 35, high: 45}, {low: 10, high: 100}]
  };
  const labels = [
    {index: 1, value: 40, text: 'S', backgroundColor: '#c13449', verticalAnchor: 'barHigh'},
    {index: 1, value: 40, text: 'B', backgroundColor: '#155bc5', verticalAnchor: 'barLow'}
  ];
  drawLayer(context, {id: 'orders', kind: 'label', opacity: 1, items: labels}, geometry);
  assert.equal(labelBoxes[0].bottom, 50);
  assert.equal(labelBoxes[1].top, 75);
  assert.deepEqual(textDraws, [['S', 26.5, 43.5], ['B', 26.5, 83.5]]);
});

test('examina y retrocede capas sin revelar puntos, objetos ni controles futuros', () => {
  const recording = readRecording({...base, timeline: time, panels: [{id: 'bottom', name: 'Riesgo'}], layers: [
    {id: 'pivot', name: 'Pivote', kind: 'scatter', items: [{time: time[1], availableAt: time[2], value: 103}]},
    {id: 'draw', name: 'Línea', kind: 'segment', panel: 'bottom', items: [{time: time[1], to: time[4], value: 0, toValue: 90}]},
    {id: 'note', name: 'Resultados', kind: 'table', items: [{time: time[3], rows: [['Estado', 'Listo']]}]}
  ]});
  assert.equal(recording.candles.length, 0);
  const [pivot, line] = visibleLayers(recording, 0, 2, 2);
  assert.equal(pivot.items.length, 1);
  assert.equal(line.items[0].toValue, 30);
  assert.equal(line.items[0].endIndex, 2);
  assert.equal(visibleLayers(recording, 0, 1, 1)[0].items.length, 0);
  assert.equal(visibleLayers(recording, 0, 2, 2, new Set(['pivot'])).length, 1);
  assert.equal(widgetAt(recording.layers[2], 2), undefined);
  assert.deepEqual(widgetAt(recording.layers[2], 3).rows, [['Estado', 'Listo']]);
});

test('la superposición conserva velas parciales y huecos del histórico', () => {
  const partial = higherCandles(candles, 1, 1, 1, 300_000);
  assert.equal(partial[0].first, 0);
  assert.equal(partial[0].last, 1);
  assert.equal(partial[0].high, 101);
  const historical = higherCandles(candles, 0, 5, 5, 300_000);
  assert.deepEqual(historical.map(candle => candle.key), [0, 1, 2]);
});

test('actualiza la última vela, agrega otra y necesita una captura para resolver un hueco', () => {
  const stream = new LiveRecording();
  const initial = {...base, candles: candles.slice(0, 2)};
  stream.apply({type: 'snapshot', sequence: 1, recording: initial});
  assert.equal(stream.apply({type: 'delta', sequence: 2, candles: [{...candles[1], close: 100}, candles[2]]}), true);
  assert.equal(stream.recording.times.length, 3);
  assert.equal(stream.recording.candles[1].close, 100);
  assert.equal(stream.apply({type: 'delta', sequence: 2, candles: [candles[2]]}), false);
  assert.throws(() => stream.apply({type: 'delta', sequence: 3, candles: [candles[0]]}), /cerradas/);
  assert.equal(stream.sequence, 2);
  assert.equal(stream.apply({type: 'delta', sequence: 4, candles: [candles[4]]}), false);
  assert.equal(stream.needsSnapshot, true);
  assert.equal(stream.apply({type: 'delta', sequence: 3, candles: [candles[3]]}), false);
  assert.equal(stream.apply({type: 'snapshot', sequence: 5, recording: {...base, candles}}), true);
  assert.equal(stream.needsSnapshot, false);
  assert.equal(stream.apply({type: 'delta', sequence: 6, candles: [{...candles[5], time: 720_000}]}), true);
  assert.equal(stream.recording.times.length, 7);
});

test('la conexión solicita una instantánea nueva y deja de reintentar al cerrar', async () => {
  const previous = globalThis.EventSource;
  const sources = [];
  globalThis.EventSource = class {
    static CLOSED = 2;
    constructor() { this.readyState = 1; sources.push(this); }
    close() { this.readyState = 2; }
    send(packet) { this.onmessage({data: JSON.stringify(packet)}); }
  };
  const states = [];
  const counts = [];
  const stop = connectLive('/stream', {retry: 0, onStatus: status => states.push(status),
    onRecording: value => counts.push(value.times.length)});
  try {
    const first = sources[0];
    first.onopen();
    first.send({type: 'snapshot', sequence: 1, recording: {...base, candles: candles.slice(0, 2)}});
    first.send({type: 'delta', sequence: 3, candles: [candles[2]]});
    first.send({type: 'delta', sequence: 2, candles: [candles[2]]});
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(first.readyState, 2);
    assert.equal(sources.length, 2);
    sources[1].onopen();
    sources[1].send({type: 'snapshot', sequence: 5, recording: {...base, candles}});
    assert.deepEqual(counts, [2, 6]);
    assert.deepEqual(states, ['connected', 'resync', 'connected']);
    sources[1].onerror();
    stop();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(sources.length, 2);
  } finally {
    stop();
    globalThis.EventSource = previous;
  }
});
