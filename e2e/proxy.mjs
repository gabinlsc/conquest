// Mini reverse proxy des tests de bout en bout : joue le rôle de Caddy / nginx (même origine pour le site,
// l'API et le WebSocket), sans dépendance. /api et /ws -> serveur de jeu, le reste -> Next.
import { createServer, request } from 'node:http';
import { connect } from 'node:net';

const API = Number(process.env.API_PORT ?? 3001);
const WEB = Number(process.env.WEB_PORT ?? 3000);
const portFor = (url = '/') => (url.startsWith('/api') || url.startsWith('/ws') ? API : WEB);

const server = createServer((req, res) => {
  const upstream = request(
    {
      host: '127.0.0.1',
      port: portFor(req.url),
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    },
  );
  upstream.on('error', () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
});

// WebSocket (Socket.IO) : on relaie la requête d'upgrade telle quelle puis les deux flux.
server.on('upgrade', (req, socket, head) => {
  const up = connect(portFor(req.url), '127.0.0.1', () => {
    const headers = Object.entries(req.headers).map(([k, v]) => `${k}: ${String(v)}`);
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n`);
    up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  up.on('error', () => socket.destroy());
  socket.on('error', () => up.destroy());
});

server.listen(Number(process.env.PROXY_PORT ?? 8080), '127.0.0.1');
