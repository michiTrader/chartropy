"""Serve the ChartTropy workbench and recompute catalog indicators on its synthetic market."""
from argparse import ArgumentParser
from functools import lru_cache
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import inspect
import json
import math
import runpy

ROOT = Path(__file__).resolve().parents[1]
EXPORT = runpy.run_path(str(ROOT / 'tools' / 'export-tradetropy.py'))
TA = EXPORT['ta']
INDICATORS = {name: cls for name, cls in vars(TA).items()
              if not name.startswith('_') and inspect.isclass(cls) and cls is not TA.Indicator
              and issubclass(cls, TA.Indicator)}


@lru_cache(maxsize=4)
def market(name):
    return EXPORT['fixture'](gap=name == 'gap', resting_walls=name == 'walls', stop_run=name == 'sweep')


def recalculate(name, inputs):
    if name not in INDICATORS or not isinstance(inputs, dict):
        raise ValueError('Indicador o entradas desconocidos.')
    cls = INDICATORS[name]
    fields = EXPORT['editable_inputs'](cls)
    for key, value in inputs.items():
        field = fields.get(key)
        if field is None:
            raise ValueError('Entrada desconocida.')
        kind = field['type']
        if kind == 'checkbox':
            valid = type(value) is bool
        elif kind == 'select':
            valid = value in field['options']
        else:
            valid = (type(value) in (int, float) and math.isfinite(value) and field['min'] <= value <= field['max']
                     and (field['step'] != 1 or type(value) is int))
        if not valid:
            raise ValueError('Valor inválido para ' + key)
    data = market({'SmcVacuumBlock':'gap', 'Heatmap':'walls', 'StopRun':'sweep'}.get(name,'base'))
    layers = EXPORT['indicator_case'](cls, *data, inputs)
    if not layers:
        raise ValueError('Sin valores para estas entradas y esta muestra.')
    for index, layer in enumerate(layers):
        layer['id'] = name + '-' + str(index + 1)
    return layers


class Workbench(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def payload(self, content, mime, status=200):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/':
            self.send_response(302)
            self.send_header('Location', '/demo/index.html')
            self.end_headers()
        elif path == '/demo/index.html':
            html = (ROOT / 'demo' / 'index.html').read_text(encoding='utf-8')
            self.payload(html.replace('<head>', '<head><meta name="chartropy-compute" content="/api/study">').encode(), 'text/html; charset=utf-8')
        elif self.public_path():
            super().do_GET()
        else:
            self.send_error(404)

    def public_path(self):
        filepath = Path(self.translate_path(self.path)).resolve()
        return filepath.is_file() and any(filepath.is_relative_to(ROOT / folder) for folder in ('src', 'demo', 'dist'))

    def do_HEAD(self):
        if self.public_path():
            super().do_HEAD()
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path != '/api/study' or self.headers.get_content_type() != 'application/json':
            return self.send_error(404)
        try:
            length = int(self.headers.get('Content-Length', 0))
            if not 0 < length < 8192:
                raise ValueError('Solicitud demasiado grande.')
            data = json.loads(self.rfile.read(length))
            layers = recalculate(data['name'], data['inputs'])
            body = json.dumps({'layers': layers}, allow_nan=False).encode()
            self.payload(body, 'application/json')
        except (ValueError, TypeError, IndexError, KeyError, ArithmeticError) as exc:
            self.payload(json.dumps({'error': str(exc)}).encode(), 'application/json', 400)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--bind', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8764)
    args = parser.parse_args()
    with ThreadingHTTPServer((args.bind, args.port), Workbench) as server:
        print(f'ChartTropy en http://{args.bind}:{server.server_port}/demo/index.html', flush=True)
        server.serve_forever()
