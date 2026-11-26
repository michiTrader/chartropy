"""Compare exported time/price geometry and bid/ask totals with the producer."""
from pathlib import Path
import json
import runpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
export = runpy.run_path(str(ROOT / 'tools' / 'export-tradetropy.py'))
columns, _, ticks, book = export['fixture'](resting_walls=True)
indicator = export['ta'].Heatmap(**export['example_kwargs'](export['ta'].Heatmap, book))
indicator.calculate(ticks.reshape(-1, 6))
rects = indicator.draw(interval_ms=300000)['Heatmap'][0]
folder = ROOT / 'dist' / 'tradetropy'
saved = json.loads((folder / 'Heatmap.json').read_text())
cells = next(layer['items'] for layer in saved['layers'] if layer['kind'] == 'heatmap')
assert len(cells) == len(rects.x0)
for i, cell in enumerate(cells):
    center = (rects.x0[i] + rects.x1[i]) // 2
    assert cell['time'] == center == cell['availableAt']
    assert cell['time'] + cell['xOffset'] * 300000 == rects.x0[i]
    assert cell['to'] + cell['endOffset'] * 300000 == rects.x1[i]
    assert (cell['value'],cell['toValue']) == (rects.y0[i],rects.y1[i])
    assert cell['color'] == rects.fill_color[i] and cell['alpha'] == rects.fill_alpha[i]

footprint = json.loads((folder / 'Footprint.json').read_text())['layers'][0]['items']
assert len(footprint) == len(columns['ts'])
for i, bar in enumerate(footprint):
    assert bar['time'] == columns['ts'][i]
    totals = [level['bid'] + level['ask'] for level in bar['levels']]
    assert bar['levels'][np.argmax(totals)]['price'] == bar['poc']
    assert bar['val'] <= bar['poc'] <= bar['vah']
    prices = np.arange(np.ceil(columns['low'][i]*10), np.floor(columns['high'][i]*10)+1)/10
    assert len(prices) == len(bar['levels'])
    for n,(price,level) in enumerate(zip(prices,bar['levels'])):
        weight=max(.1,1-abs(price-columns['close'][i])/(columns['high'][i]-columns['low'][i]))
        assert level['price'] == price
        assert np.isclose(level['bid'], (2 + (n*64+i*3)%19)*weight)
        assert np.isclose(level['ask'], (2 + (n*32+i*3)%19)*weight)
print(f'{len(cells)} celdas L2 y {len(footprint)} footprints coinciden en tiempo, precio e intensidad o volumen.')
