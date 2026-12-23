"""Local server for the dashboard, never cached, so an edited file or a new snapshot shows on reload.

Usage: python tools/serve.py [port] [host]
Default: port 8787 on 127.0.0.1 (this computer only). Pass another host only on purpose, e.g. a
private VPN address: the dashboard has no login, so anyone who can reach it sees the data.
"""
import http.server, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
HOST = sys.argv[2] if len(sys.argv) > 2 else "127.0.0.1"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        # the artwork list is made fresh on every request, so a dropped-in image shows on reload
        if self.path.split("?")[0] == "/assets/manifest.json":
            body = json.dumps(artwork()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def artwork():
    """Names of the image files in assets/, so the page knows which artwork exists."""
    folder = os.path.join(ROOT, "assets")
    os.makedirs(folder, exist_ok=True)
    return sorted(f for f in os.listdir(folder) if f.lower().endswith((".png", ".webp", ".jpg", ".jpeg")))


if __name__ == "__main__":
    try:
        server = http.server.ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as err:
        sys.exit(f"Cannot start on {HOST}:{PORT} ({err}). Is the dashboard already running, or is the port taken? Try: python tools/serve.py 8788")
    print(f"\n  Agent Pipeline Dashboard:  http://{HOST}:{PORT}/\n  Press Ctrl+C to stop.\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
