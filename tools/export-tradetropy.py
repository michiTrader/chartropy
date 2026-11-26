"""Exercise installed TradeTropy indicators and export one ChartTropy demo per case."""

from argparse import ArgumentParser
from collections.abc import Mapping
from datetime import datetime, timezone
import inspect
import json
from pathlib import Path
import re

import numpy as np
from tradetropy import ta
from tradetropy.data._ring import LiveBookRing
from tradetropy.models.footprint import FootprintConfig
from tradetropy.models.footprint._store import FootprintStore


MINUTE = 60_000
STYLE = {'line': 'line', 'step': 'step', 'scatter': 'scatter', 'bar': 'histogram', 'arrow': 'arrow'}
PRIMITIVES = {'HLines': 'segment', 'Segments': 'segment', 'Points': 'scatter',
              'HBars': 'rect', 'Rects': 'rect', 'Labels': 'label'}


def fixture(gap=False, resting_walls=False, stop_run=False):
    rng = np.random.default_rng(391)
    first = int(datetime(2026, 1, 5, 7, tzinfo=timezone.utc).timestamp() * 1000)
    count = 540
    ts = first + np.arange(count) * MINUTE * 5
    close = (100 + np.cumsum(rng.normal(0, .75, count))).round(2)
    open_ = (np.r_[100., close[:-1]] + rng.normal(0, .15, count)).round(2)
    low = (np.minimum(open_, close) - rng.uniform(.05, .5, count)).round(2)
    high = (np.maximum(open_, close) + rng.uniform(.05, .5, count)).round(2)
    # Price gap matching the shape of TradeTropy's vacuum-block regression.
    if gap:
        open_[-6:], high[-6:], low[-6:], close[-6:] = np.array([
            [100, 101, 99, 100], [100, 101, 99, 100], [105, 106, 104, 105],
            [105, 106, 103, 104], [104, 105, 101, 103], [103, 105, 102, 104],
        ]).T
    if stop_run:
        # A sweep and reversal inside the penultimate candle's recorded range.
        high[-2] = max(high[-2], close[-2] + 5)
        low[-2] = min(low[-2], close[-2] - 1)
    volume = rng.integers(10, 200, count)
    columns = dict(ts=ts, open=open_, high=high, low=low, close=close, volume=volume)
    ohlcv = np.column_stack(list(columns.values()))
    ticks = np.empty((count, 6, 6))
    for index in range(6):
        price = close + .1 * (index - 3)
        ticks[:, index] = np.column_stack([ts + index * 110, price, (volume / 6) + index * 2,
            np.full(count, 32 if index % 3 else 64), price - .05, price + .05])
    ticks[:, :, 1] = np.clip(ticks[:, :, 1],low[:, None],high[:, None])
    ticks[-2, :, 1] = low[-2] + (high[-2]-low[-2]) * np.array([1, 3, 5, 6, 6, 0]) / 6
    ticks[:, :, 4] = ticks[:, :, 1] - .05
    ticks[:, :, 5] = ticks[:, :, 1] + .05
    book = LiveBookRing(window_size=count * 2, levels=5)
    for index, when in enumerate(ts):
        price = close[index]
        bid = price - .1
        size = 250 if index % 2 else 15
        # Resting orders stay at their quoted prices until the book replaces them.
        if index % 32 == 0 or price <= support + .4 or price >= resistance - .4:
            support, resistance = np.floor(price) - 3, np.ceil(price) + 3
        if not resting_walls:
            book.apply_snapshot(int(when), bids=[(bid, 100), (bid - .1, 8), (bid - .2, 12)],
                                asks=[(price + .1, 10), (price + .2, size), (price + .3, 7)])
            book.apply_snapshot(int(when + 300), bids=[(bid, 12), (bid - .1, 8)], asks=[(price + .1, 10)])
            continue
        bids = [(support + .1, 360), (support, 640)]
        asks = [(resistance, 490), (resistance + .1, 270)]
        book.apply_snapshot(int(when), bids=[(bid, 100), (bid - .1, 8), *bids],
                            asks=[(price + .1, 10), (price + .2, size), *asks])
        book.apply_snapshot(int(when + 300), bids=[(bid, 12), *bids], asks=[(price + .1, 10), *asks])
    return columns, ohlcv, ticks, book


def style_color(value):
    return str(value) if re.fullmatch(r'#[\da-fA-F]{6}', str(value)) else None


def dim(value, index):
    if isinstance(value, (list, tuple, np.ndarray)):
        return value[min(index, len(value) - 1)] if len(value) else None
    return value


def primitives_to_layers(graphic, label, panel, times, latest):
    kind = type(graphic).__name__
    if kind not in PRIMITIVES:
        raise ValueError(f'Primitiva sin adaptador: {kind}')
    xs = getattr(graphic, 'x0', getattr(graphic, 'left', getattr(graphic, 'x', [])))
    ys = getattr(graphic, 'y0', getattr(graphic, 'y', []))
    xs1 = getattr(graphic, 'x1', getattr(graphic, 'right', None))
    ys1 = getattr(graphic, 'y1', None)
    items = []

    def snap(value):
        return int(times[min(len(times) - 1, max(0, np.searchsorted(times, value, side='right') - 1))])

    for index, (x, y) in enumerate(zip(xs, ys)):
        if not (np.isfinite(x) and np.isfinite(y)):
            continue
        item = dict(time=snap(x), value=float(y), availableAt=int(latest))
        palette = getattr(graphic, 'fill_color', None)
        if palette is None:
            palette = getattr(graphic, 'color', None)
        color = style_color(dim(palette, index))
        if color:
            item['color'] = color
        if xs1 is not None:
            if not np.isfinite(xs1[index]):
                continue
            item['to'] = max(item['time'], snap(xs1[index]))
            item['toValue'] = float(ys1[index] if ys1 is not None else y)
            interval = int(times[1] - times[0])
            item['xOffset'] = float(np.clip((x - item['time']) / interval, -.5, 1))
            item['endOffset'] = float(np.clip((xs1[index] - item['to']) / interval, -.5, 1))
        alpha = getattr(graphic, 'fill_alpha', None)
        if alpha is None:
            alpha = getattr(graphic, 'alpha', 1)
        item['alpha'] = float(dim(alpha, index))
        if kind == 'Points':
            item.update(size=float(dim(graphic.size, index)), marker=graphic.marker, hollow=not graphic.fill)
        if label == 'Heatmap' and kind == 'Rects':
            start = snap(x + interval / 2)
            end = snap(xs1[index] + interval / 2 - 1)
            item.update(time=start, to=end, availableAt=max(end,start),
                        xOffset=(x-start)/interval, endOffset=(xs1[index]-end)/interval)
        if label == 'BBO' and kind == 'Segments':
            item['availableAt'] = item['to']
        if kind == 'HBars':
            half = float(dim(graphic.height, index)) / 2
            item.update(value=float(y) - half, toValue=float(y) + half)
        if kind == 'Rects' and float(dim(graphic.line_alpha,index)) > 0:
            item['outline'] = style_color(dim(graphic.line_color,index)) or color
            item['outlineAlpha'] = float(dim(graphic.line_alpha,index))
            item['outlineWidth'] = float(dim(graphic.line_width,index))
        if kind == 'Labels':
            item.update(xOffsetPx=graphic.x_offset,yOffsetPx=graphic.y_offset,align=graphic.text_align)
            item['text'] = str(graphic.text[index])
            if not item['text'].strip():
                continue
            if graphic.y_units == 'screen':
                item['verticalAnchor'] = 'bottom'
        if 'toValue' in item and not np.isfinite(item['toValue']):
            continue
        items.append(item)
    tag = 'heatmap' if label == 'Heatmap' and kind == 'Rects' else PRIMITIVES[kind]
    return dict(name=label, panel=panel, kind=tag, items=items,
                opacity=1, width=float(getattr(graphic, 'width', 1)), dash=getattr(graphic, 'dash', 'solid'),
                placement='below' if tag == 'heatmap' else 'overlay',
                autoscale=not (kind == 'Labels' and graphic.y_units == 'screen'))


def example_kwargs(cls, book=None):
    name = cls.__name__
    kwargs = {}
    signature = inspect.signature(cls).parameters
    if 'length' in signature and signature['length'].default is inspect.Parameter.empty:
        kwargs['length'] = 20
    if 'orderbook' in signature:
        kwargs['orderbook'] = book
    if name in {'LargeTrades', 'DeepTrades'}:
        kwargs['threshold'] = 33
    if name == 'DeepReload':
        kwargs['reload_threshold'] = 1
    if name == 'DeepWall':
        kwargs['min_volume'] = 180
    if name == 'Heatmap':
        kwargs.update(price_bucket=.1, time_bucket_ms=MINUTE * 5, show_bubbles=False)
    return kwargs


def indicator_case(cls, columns, ohlcv, ticks, book, overrides=None):
    name = cls.__name__
    kwargs = example_kwargs(cls, book)
    kwargs.update(overrides or {})
    obj = cls(**kwargs)
    times = columns['ts']
    if name == 'ManualMarks':
        obj.add_mark(float(columns['close'][-7]), int(times[-7]),
                     float(columns['close'][-2]), int(times[-2]), label='Marca')
    elif name == 'ManualBoxes':
        obj.add_box(float(columns['low'][-7]), float(columns['high'][-7]), int(times[-7]), int(times[-2]))
    elif name == 'ManualLabels':
        obj.add_label(int(times[-2]), float(columns['high'][-2]), 'Etiqueta')

    source_time = times
    if cls.__module__.split('.')[2] == 'order_flow' or name == 'TickVolumeProfile':
        source = ticks.reshape(-1, 6)
        if name == 'TickVolumeProfile':
            source = source[:, :4]
        source_time = source[:, 0]
    elif name in {'VolumeProfile', 'RollingVolumeProfile'}:
        source = ohlcv
    else:
        source = [columns[key] for key in obj.source_cols]
        source = source[0] if len(source) == 1 else np.column_stack(source)

    actual = np.atleast_2d(obj.calculate(source))
    config = obj.plot_config
    panel = 'main' if config.resolve_overlay(obj.category) else 'indicator'
    layers = []
    if name in {'ConfirmedPivot', 'ConfirmedPivotSeries', 'ZigZag'}:
        return pivot_layers(name, actual, times, panel)
    causal_series = {'SMA', 'EMA', 'MACD', 'WMA', 'RSI', 'ATR', 'BollingerBands', 'StdDev',
                     'ROC', 'Momentum', 'CCI', 'WilliamsR', 'MFI', 'OBV'}
    for index, band in enumerate(actual):
        if index in obj.ts_band_indices or len(band) != len(source_time):
            continue
        style = STYLE.get(dim(config.renderer, index))
        if not style:
            continue
        points = {}
        for ts, value in zip(source_time, band):
            if np.isfinite(value):
                bucket = int(times[np.searchsorted(times, ts, side='right') - 1])
                points[bucket] = dict(time=bucket, value=float(value), availableAt=bucket if name in causal_series else int(times[-1]))
        if points:
            label = obj.output_names[index] if index < len(obj.output_names) else name
            layer = dict(name=str(label), kind=style, panel=panel, items=list(points.values()),
                         width=float(dim(config.line_width, index)), dash=dim(config.line_dash, index),
                         opacity=float(dim(config.line_alpha, index)), autoscale=not config.exclude_from_autoscale)
            if style == 'histogram':
                for point in layer['items']:
                    tint = config.bar_color_positive if point['value'] >= 0 else config.bar_color_negative
                    if style_color(dim(tint, index)):
                        point['color'] = dim(tint, index)
            color = style_color(dim(config.color, index))
            if color:
                layer['color'] = color
            layers.append(layer)
    for ref in (getattr(config, 'reference_lines', None) or []) if layers else []:
        if not np.isfinite(ref.get('value', np.nan)):
            continue
        level = float(ref['value'])
        label = {70: 'Sobrecompra', 30: 'Sobreventa'}.get(level) if name == 'RSI' else None
        layers.append(dict(name=label or str(ref.get('label') or level), referenceValue=level, kind='segment', panel=panel,
                           color=style_color(ref.get('color')) or '#818b9d', dash=ref.get('dash', 'dashed'),
                           width=float(ref.get('width',1)),
                           items=[dict(time=int(times[0]), to=int(times[-1]), value=level, toValue=level)]))
    drawings = obj.draw(interval_ms=MINUTE * 5)
    groups = drawings if isinstance(drawings, Mapping) else {name: drawings}
    for group, shapes in groups.items():
        for shape in shapes:
            layer = primitives_to_layers(shape, group, panel, times, times[-1])
            if layer['items']:
                if panel == 'main' and config.exclude_from_autoscale:
                    layer['autoscale'] = False
                if name == 'MarketSessions' and layer['kind'] == 'rect':
                    layer['placement'] = 'below'
                if layer['kind'] == 'heatmap':
                    grid = obj.grid()
                    cells = ((side, matrix[row, col]) for side,matrix in [('bid',grid.bid), ('ask',grid.ask)]
                             for row,col in zip(*np.nonzero(matrix > 0)))
                    for item,(side,size) in zip(layer['items'],cells,strict=True):
                        item.update(side=side,volume=float(size))
                if group == 'BBO':
                    layer['name'] = 'Mejor bid' if not any(l['name'] == 'Mejor bid' for l in layers) else 'Mejor ask'
                layers.append(layer)
    for layer in layers:
        layer.update(group=name, groupName=name)
    return layers


def pivot_layers(name, bands, times, panel):
    def points(values, origins):
        return [dict(time=int(origin), availableAt=int(confirm), value=float(value))
                for origin, confirm, value in zip(origins, times, values)
                if np.isfinite(origin) and np.isfinite(value)]

    if name == 'ZigZag':
        pivots = points(bands[0], bands[1])
        spans = [dict(a, to=b['time'], toValue=b['value'], confirmedFrom=a['availableAt'],
                      availableAt=b['availableAt']) for a, b in zip(pivots, pivots[1:])]
        return [dict(name='ZigZag', kind='segment', items=spans, panel=panel, pivot=True,
                     width=2, color='#e6a729', group=name, groupName=name)] if spans else []
    layers = []
    for band, title, tint in [(0, 'Máximos', '#e6a729'), (1, 'Mínimos', '#80a9dc')]:
        marks = points(bands[band], bands[band+2])
        if marks:
            layers.append(dict(name=title, kind='scatter', items=marks, panel=panel, pivot=True,
                               color=tint, group=name, groupName=name))
    return layers


def footprint_case(columns):
    times = columns['ts']
    ticks = []
    for index, time in enumerate(times):
        low, high = columns['low'][index], columns['high'][index]
        prices = np.arange(np.ceil(low * 10), np.floor(high * 10) + 1) / 10
        weights = np.maximum(.1, 1 - abs(prices - columns['close'][index]) / (high - low))
        batch = []
        for n, (price, weight) in enumerate(zip(prices, weights)):
            for side in (32, 64):
                volume = (2 + (n * side + index * 3) % 19) * weight
                batch.append((time + len(batch), price, volume, side, price - .05, price + .05))
        ticks.append(batch)
    config = FootprintConfig(tick_size=.1)
    store = FootprintStore(np.empty((0, 6)), np.array([0]), np.empty((0, 9)), config, 0, MINUTE * 5)
    items = []
    for time, batch in zip(times, ticks):
        for ts, price, volume, flag, bid, ask in batch:
            store.process_tick(int(ts), price, volume, bid, ask, flag)
        fp = store.partial_candle()
        if fp is None:
            continue
        items.append(dict(time=int(time), tickSize=.1, poc=fp.poc_price, vah=fp.vah, val=fp.val,
                          levels=[dict(price=float(row[0]), bid=float(row[1]), ask=float(row[2])) for row in fp.price_levels]))
    return [dict(name='Footprint', kind='footprint', items=items)]


def editable_inputs(cls):
    defaults = example_kwargs(cls)
    fields = {}
    for key, param in inspect.signature(cls).parameters.items():
        value = defaults.get(key, param.default)
        if type(value) is bool:
            fields[key] = dict(type='checkbox', value=value)
        elif key == 'colormap':
            fields[key] = dict(type='select', value=value, options=['hot', 'viridis', 'greyscale'])
        elif type(value) in (int, float):
            if key == 'time_bucket_ms':
                fields[key] = dict(type='select', value=value, options=[300000, 600000, 900000])
                continue
            if key in ('price_bucket', 'tick_size'):
                fields[key] = dict(type='number', value=value, min=.05, max=5, step=.05)
                continue
            if key.endswith('_ms') or abs(value) > 4000:
                continue
            is_int = type(value) is int
            lo = 0 if value == 0 else min(value, 1 if is_int else .01)
            hi = 1 if 'alpha' in key else 100 if 'pct' in key else max(value, 500 if is_int else 100)
            fields[key] = dict(type='number', value=value, min=lo, max=hi, step=1 if is_int else 'any')
    return fields


def parameter_preset(cls):
    """One alternate upstream calculation on exactly the same market input."""
    params = inspect.signature(cls).parameters
    for key in ('length', 'period', 'fast', 'k_period', 'lookback', 'window', 'bins', 'n_bins',
                'num_bins', 'threshold', 'multiplier', 'price_bucket', 'swing', 'swing_length', 'depth'):
        if key not in params:
            continue
        default = params[key].default
        if key == 'swing':
            return key, default, default + 2
        if cls.__name__ == 'Heatmap' and key == 'price_bucket':
            return key, .1, .25
        if key == 'length' and default is inspect.Parameter.empty:
            default = 20
        if type(default) in (int, float) and default >= 2:
            return key, default, type(default)(max(2, round(default * .65)))
    return None


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path('dist/tradetropy'))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    market = fixture()
    classes = [cls for name, cls in list(vars(ta).items()) if not name.startswith('_') and inspect.isclass(cls)
               and cls is not ta.Indicator and issubclass(cls, ta.Indicator)]
    manifest = {}
    cases = [(cls.__name__, cls) for cls in classes] + [('Footprint', None)]
    for name, cls in cases:
        try:
            columns, ohlcv, ticks, book = fixture(gap=True) if name == 'SmcVacuumBlock' else market
            if name == 'StopRun':
                columns, ohlcv, ticks, book = fixture(stop_run=True)
            candles = [dict(time=int(ts), open=float(o), high=float(h), low=float(l), close=float(c), volume=float(volume))
                       for ts, o, h, l, c, volume in ohlcv]
            if name == 'Heatmap':
                book = fixture(resting_walls=True)[3]
            layers = indicator_case(cls, columns, ohlcv, ticks, book) if cls else footprint_case(columns)
            if not layers:
                manifest[name] = {'state': 'no-output'}
                continue
            for index, layer in enumerate(layers):
                layer['id'] = f'{name}-{index + 1}'
            panels = [dict(id='indicator', name=name)] if any(layer.get('panel') == 'indicator' for layer in layers) else []
            recording = dict(version=2, symbol=name, timeframe='M5', priceDigits=2,
                             candles=candles, events=[], layers=layers, panels=panels)
            recording['inputs'] = editable_inputs(cls) if cls else {}
            preset = parameter_preset(cls) if cls else None
            if preset and name not in ('SMA', 'EMA'):
                key, default, other = preset
                try:
                    alternate = indicator_case(cls, columns, ohlcv, ticks, book, {key: other})
                    for index, layer in enumerate(alternate):
                        layer['id'] = f'{name}-{index + 1}'
                    if alternate and alternate != layers:
                        recording['parameterPreset'] = dict(key=key, default=default, other=other, layers=alternate)
                except (ValueError, TypeError, IndexError, ZeroDivisionError):
                    pass
            if name in ('SMA', 'EMA', 'RSI'):
                layers[0].update(study=name, period=14 if name == 'RSI' else 20)
            content = json.dumps(recording, allow_nan=False, separators=(',', ':'))
            (args.output / f'{name}.json').write_text(content, encoding='utf-8')
            manifest[name] = {'state': 'exported', 'layers': len(layers), 'items': sum(len(layer['items']) for layer in layers)}
        except (TypeError, ValueError, IndexError, AttributeError, KeyError) as error:
            manifest[name] = {'state': 'error', 'reason': f'{type(error).__name__}: {error}'}
    (args.output / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    for state in ('exported', 'no-output', 'error'):
        print(f'{state}: {sum(item["state"] == state for item in manifest.values())}')


if __name__ == '__main__':
    main()
