import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8173
ROOT = os.path.dirname(os.path.abspath(__file__))

class SimHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.wasm': 'application/wasm',
        '.glb': 'model/gltf-binary',
        '.ktx2': 'image/ktx2',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

if __name__ == '__main__':
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), SimHTTPRequestHandler)
    print(f'Serving Nha Trang - Da Lat - Ha Noi Web 3D Simulator at http://127.0.0.1:{PORT}', flush=True)
    server.serve_forever()
