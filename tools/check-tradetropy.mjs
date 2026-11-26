import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {CandleChart} from '../src/candle-chart.mjs';
import {readRecording} from '../src/recording.mjs';
import {studyValues} from '../src/studies.mjs';

const folder = resolve(process.argv[2] ?? 'dist/tradetropy');
const json = name => JSON.parse(readFileSync(resolve(folder, name + '.json'), 'utf8'));
const manifest = json('manifest');
const originalWindow = globalThis.window;
globalThis.window = {devicePixelRatio: 1};
const checked = [];
try {
  for (const [name, status] of Object.entries(manifest)) {
    if (status.state !== 'exported') continue;
    const raw = json(name);
    const recording = readRecording(raw);
    if (raw.parameterPreset) readRecording({...raw, layers:raw.parameterPreset.layers});
    if (name === 'RSI') {
      const actual = studyValues('RSI', recording.candles, 14);
      const expected = recording.layers[0].items;
      assert.equal(actual.length, expected.length);
      actual.forEach(({time,value}, index) => {
        assert.equal(time, expected[index].time);
        assert.ok(Math.abs(value - expected[index].value) < 1e-10);
      });
    }
    for (const width of [390, 1152]) {
      let paths = 0;
      const ctx = new Proxy({}, {get(store, key) {
        if (key === 'measureText') return text => ({width: String(text).length * 7});
        if (['fill', 'stroke', 'fillRect', 'fillText'].includes(key)) return () => { paths++; };
        return store[key] ?? (() => {});
      }});
      const chart = Object.assign(Object.create(CandleChart.prototype), {
        ctx, colors: {}, hiddenLayers: new Set(), style: 'candle',
        canvas: {clientWidth: width, clientHeight: 330}, labelWidth: 60, margins: {left: 0, right: 40, top: 0, bottom: 0},
        rightMarginMode: 'end', span: 30, offset: 0, pointers: new Map(), priceFormat: new Intl.NumberFormat('es-CO'),
        schedule() {}
      });
      chart.setRecording(recording, recording.times.length);
      const hasFootprint = recording.layers.some(layer => layer.kind === 'footprint');
      chart.span = hasFootprint ? 4 : recording.times.length;
      chart.setOffset(chart.maxOffset);
      chart.draw();
      if (name === 'MarketSessions') {
        const high = Math.max(...recording.candles.map(bar=>bar.high));
        const low = Math.min(...recording.candles.map(bar=>bar.low));
        assert.ok(chart.range[1]-chart.range[0] < 2*(high-low), 'Las bandas de sesión deformaron la escala del precio.');
      }
      const renderedWithLayers = paths;
      chart.hiddenLayers = new Set(recording.layers.map(layer => layer.id));
      paths = 0;
      chart.draw();
      assert.ok(renderedWithLayers > paths,
        `${name} no produjo marcas en su ventana final de ${width}px.`);
      chart.hiddenLayers.clear();
      chart.setCount(25, true);
      chart.draw();
    }
    checked.push(name);
  }
} finally {
  globalThis.window = originalWindow;
}
console.log(`${checked.length} casos pasaron por el renderizador a 390 y 1152 px, al final y al retroceder.`);
const pending = Object.keys(manifest).filter(name => !checked.includes(name));
if (pending.length) console.log(`Sin salida exportada: ${pending.join(', ')}.`);
