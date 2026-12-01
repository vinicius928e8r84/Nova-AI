import http.server
import sys

pasta, porta, saida = sys.argv[1], int(sys.argv[2]), sys.argv[3]


class Pedido(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=pasta, **kwargs)

    def do_POST(self):
        corpo = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        with open(saida, "ab") as arquivo:
            arquivo.write(corpo + b"\n")
        self.send_response(204)
        self.end_headers()


http.server.ThreadingHTTPServer(("127.0.0.1", porta), Pedido).serve_forever()
