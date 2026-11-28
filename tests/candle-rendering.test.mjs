import assert from 'node:assert/strict';
import test from 'node:test';
import {CandleChart} from '../src/candle-chart.mjs';

test('las mechas quedan fuera del cuerpo de velas normales y superpuestas', () => {
  const lines = [];
  const bodies = [];
  const ctx = {globalAlpha: .22, save() {}, restore() {}, fillRect: (...rect) => bodies.push(rect)};
  const chart = Object.assign(Object.create(CandleChart.prototype), {
    style: 'candle', colors: {up: '#2547a8', down: '#111a21'}, superimposeWicks: true,
    line: (x, y, x2, y2) => lines.push([x, y, x2, y2])
  });
  const bar = {open: 15, close: 25, high: 30, low: 8};
  const y = value => 100 - value;
  chart.drawCandle(bar, 12, y, 6, ctx);
  assert.deepEqual(lines, [[12, 70, 12, 75], [12, 85, 12, 92]]);
  assert.deepEqual(bodies, [[9, 75, 6, 10]]);

  lines.length = 0;
  chart.drawPriceSeries(ctx, {x: barIndex => barIndex * 10, y, cell: 10, colors: chart.colors},
    [{...bar, first: 1, last: 3}], true, 6);
  assert.deepEqual(lines, [[20, 70, 20, 75], [20, 85, 20, 92]]);
});
