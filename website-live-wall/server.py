"""Local preview: anonymous room resolution and frontend assets, no account state."""
from collections import OrderedDict
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import json
import os
import threading
import time

from resolve import resolve

ROOT = Path(__file__).resolve().parent
ASSETS = {
    '/index.html', '/app.js', '/audio-file.js', '/stream-audio.js', '/styles.css', '/styles-override.css',
    '/vendor/mpegts.min.js', '/vendor/mpegts.LICENSE',
}
CACHE = OrderedDict()
CACHE_LOCK = threading.Lock()
CACHE_TTL = 45
CACHE_LIMIT = 128


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    def json(self, value, status=200, head=False):
        payload = json.dumps(value, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if not head:
            self.wfile.write(payload)

    def serve(self, head=False):
        parsed = urlsplit(self.path)
        if parsed.path == '/api/resolve':
            if head:
                return self.json({'error': 'Use GET for room resolution'}, 405, head=True)
            query = parse_qs(parsed.query)
            room = (query.get('room') or [''])[0].strip()
            platform = (query.get('platform') or ['douyin'])[0].strip().lower()
            refresh = (query.get('refresh') or ['0'])[0] == '1'
            key = (platform, room)
            try:
                with CACHE_LOCK:
                    cached = CACHE.get(key)
                if not refresh and cached and time.monotonic() - cached[0] < CACHE_TTL:
                    value = cached[1]
                else:
                    value = resolve(room, platform)
                    with CACHE_LOCK:
                        CACHE[key] = (time.monotonic(), value)
                        CACHE.move_to_end(key)
                        while len(CACHE) > CACHE_LIMIT:
                            CACHE.popitem(last=False)
                return self.json(value)
            except Exception as exc:
                return self.json({'error': str(exc)}, 422)
        if parsed.path == '/health':
            return self.json({'ok': True, 'service': 'same-screen-web-preview'}, head=head)
        asset = '/index.html' if parsed.path == '/' else parsed.path
        if asset not in ASSETS:
            return self.json({'error': 'Not found'}, 404, head=head)
        self.path = asset
        return super().do_HEAD() if head else super().do_GET()

    def do_GET(self):
        self.serve()

    def do_HEAD(self):
        self.serve(head=True)


if __name__ == '__main__':
    host = os.environ.get('HOST', '127.0.0.1')
    port = int(os.environ.get('PORT', '8892'))
    print(f'Same-screen web preview: http://{host}:{port}', flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
