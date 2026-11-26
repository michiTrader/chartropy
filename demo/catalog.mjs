import {readRecording} from '../src/recording.mjs';
import {studyValues} from '../src/studies.mjs';

const archive = document.getElementById('catalog-data');
const bundled = archive?.textContent.trim() ? JSON.parse(archive.textContent) : {};
const folder = new URL('../dist/tradetropy/', document.baseURI);
async function entry(name) {
  if (bundled[name]) {
    const bytes = Uint8Array.from(atob(bundled[name]), c => c.charCodeAt(0));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  const response = await fetch(new URL(encodeURIComponent(name) + '.json', folder));
  if (!response.ok) throw new Error('Falta el catálogo. Ejecuta tools/export-tradetropy.py y tools/export-demo.py.');
  return response.json();
}

export async function catalogNames() { return Object.keys(await entry('manifest')).sort(); }

export async function catalogRecording(name) {
  if (['DEMA', 'TEMA', 'MassIndex'].includes(name) && (await entry('manifest'))[name]?.state === 'no-output') {
    const {candles, timeframe, priceDigits} = await entry('SMA');
    const period = name === 'MassIndex' ? 9 : 20;
    const panel = name === 'MassIndex' ? 'oscillator' : 'main';
    return readRecording({version: 2, symbol: name, timeframe, priceDigits, candles, events: [],
      panels: panel === 'main' ? [] : [{id: panel, name}],
      layers: [{id: name, name, panel, kind: 'line', study: name, period, items: studyValues(name, candles, period)}]});
  }
  return readRecording(await entry(name));
}

export async function stressRecording(dense = false) {
  const names = ['Heatmap', 'Footprint', 'VolumeProfile', 'EMA', 'MACD', 'RSI', 'ATR', 'BollingerBands'];
  if (dense) names.push('RollingVolumeProfile','TickVolumeProfile','PivotPoints','MarketSessions','OrderBlock','FairValueGap',
    'SmcOrderBlock','SmcBreakerBlock','SwingHL','Fractals','ZigZag','MarketStructure','ConfirmedPivot','DeepWall','LargeTrades',
    'SMA','WMA','HMA','Alligator','Ichimoku','Supertrend','KeltnerChannels','DonchianChannels');
  const recordings = await Promise.all(names.map(catalogRecording));
  const [base] = recordings;
  const panels = [], layers = [];
  for (const rec of recordings) {
    const extras = rec.panels.slice(1);
    if (panels.length + extras.length > 7) continue;
    for (const p of extras) panels.push({...p, id: rec.symbol + '-' + p.id});
    for (const layer of rec.layers) layers.push({...layer, panel: layer.panel === 'main' ? 'main' : rec.symbol + '-' + layer.panel});
  }
  return readRecording({...base, symbol: dense ? 'Carga máxima' : 'Carga combinada', panels, layers});
}
