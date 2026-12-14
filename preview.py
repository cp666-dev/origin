"""Serve Origin with the isolated context required by the LUNA WebAssembly engine."""
import sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
root=Path(__file__).resolve().parent
engine=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else root/'__engine'
class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        if self.path.split('?')[0] in ('/', '/index.html') and (engine/'luna-engine.js').is_file():
            from io import BytesIO
            tags = b'<meta name="luna-engine" content="wasm"><meta name="luna-engine-url" content="/__engine/">'
            data = (root/'index.html').read_bytes().replace(b'<title>', tags+b'<title>', 1)
            self.send_response(200)
            self.send_header('Content-Type','text/html')
            self.send_header('Content-Length',str(len(data)))
            self.end_headers()
            return BytesIO(data)
        return super().send_head()
    def translate_path(self,path):
        target=Path(super().translate_path(path))
        if target.is_relative_to(root/'__engine'):
            return str(engine/target.relative_to(root/'__engine'))
        return str(target)
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy','same-origin')
        self.send_header('Cross-Origin-Embedder-Policy','require-corp')
        super().end_headers()
if __name__=='__main__':
    import os
    os.chdir(root)
    ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),Handler).serve_forever()
