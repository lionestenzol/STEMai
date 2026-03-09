"""Simple CORS-enabled HTTP server for serving stem files to Strudel."""
import http.server
import os

PORT = 8081
DIRECTORY = os.path.dirname(os.path.abspath(__file__))

class CORSHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

if __name__ == "__main__":
    print(f"Serving stems on http://localhost:{PORT}")
    print(f"Directory: {DIRECTORY}")
    server = http.server.HTTPServer(("", PORT), CORSHandler)
    server.serve_forever()
