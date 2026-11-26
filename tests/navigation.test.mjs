import assert from 'node:assert/strict';
import test from 'node:test';
import {CandleChart} from '../src/candle-chart.mjs';
import {exampleRecording} from '../demo/fixture.mjs';

test('las mismas fechas se desplazan con las velas al cruzar un índice', () => {
  const {candles} = exampleRecording();
  const labels = new Map();
  const ctx = {fillText: (label, x, y) => { if (y === 277) labels.set(label, x); }, measureText: () => ({width: 76})};
  const chart = Object.assign(Object.create(CandleChart.prototype), {
    ctx, colors: {}, priceFormat: {format: String}, line() {},
    frame: {left: 10, right: 570, axisRight: 610, top: 12, bottom: 260, cell: 8}
  });
  const draw = offset => {
    labels.clear();
    chart.axes({first: Math.floor(offset), last: Math.ceil(offset + 70) - 1,
      x: index => 10 + (index + .5 - offset) * 8, y: price => price, low: 10, high: 30}, candles.map(candle => candle.time), []);
    return new Map(labels);
  };
  const before = draw(115.8);
  const after = draw(116.2);
  assert.ok(before.size >= 3);
  for (const [time, x] of before) assert.ok(Math.abs(after.get(time) - x + 3.2) < .001);
});

test('las fechas largas respetan su ancho cuando el replay aún tiene pocas velas', () => {
  const {candles} = exampleRecording();
  const positions = [];
  const ctx = {fillText: (_, x, y) => { if (y === 277) positions.push(x); }, measureText: () => ({width: 142})};
  const chart = Object.assign(Object.create(CandleChart.prototype), {
    ctx, colors: {}, priceFormat: {format: String}, line() {},
    frame: {left: 0, right: 400, axisRight: 400, top: 12, bottom: 260, cell: 10}
  });
  chart.axes({first: 0, last: 24, x: i => 150 + i * 10, y: price => price, low: 10, high: 30}, candles.map(candle => candle.time), []);
  assert.equal(positions.length, 1);
});

test('el margen solo al final conserva la escala al desplazarse por el histórico', () => {
  const chart = Object.assign(Object.create(CandleChart.prototype), {
    canvas: {clientWidth: 500, clientHeight: 280}, labelWidth: 50,
    margins: {left: 0, right: 40, top: 0, bottom: 0}, span: 70, count: 25,
    rightMarginMode: 'end', navigation: 'smooth', recording: exampleRecording(), schedule() {}
  });
  const {left, right, axisRight, cell} = chart.plotFrame();
  chart.setOffset(chart.maxOffset);
  assert.equal(right, axisRight);
  assert.ok(chart.offset < 0);
  const lastCenter = left + (chart.count - .5 - chart.offset) * cell;
  assert.ok(Math.abs(right - lastCenter - 40 - cell / 2) < .001);
  chart.setCount(200, true);
  chart.setOffset(20);
  assert.equal(chart.plotFrame().cell, cell);
  assert.ok(chart.offset + chart.span < chart.count);
  chart.setRightMarginMode('always');
  assert.equal(chart.plotFrame().axisRight - chart.plotFrame().right, 40);
});

test('se pueden cambiar los cuatro márgenes sin sobrescribir los lados omitidos', () => {
  const chart = Object.assign(Object.create(CandleChart.prototype), {
    margins: {left: 0, right: 40, top: 0, bottom: 0}, schedule() {}
  });
  chart.setMargins({left: 9, right: 60, top: 8, bottom: 15});
  chart.setMargins({right: 0, left: -1, top: NaN});
  assert.deepEqual(chart.margins, {left: 9, right: 0, top: 8, bottom: 15});
});
