const http = require('http');
const crypto = require('crypto');
const { RoomEngine } = require('./room-engine');

const engine = new RoomEngine();
const port = Number(process.env.PORT || 8080);

const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 120;
const rateBuckets = new Map();

function rateLimitKey(request) {
  const fwd = process.env.TRUST_PROXY === 'true' ? request.headers['x-forwarded-for'] : '';
  const ip = (fwd ? String(fwd).split(',')[0].trim() : request.socket.remoteAddress) || 'unknown';
  return ip;
}

function checkRateLimit(key) {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    rateBuckets.set(key, { windowStart: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_MAX_REQUESTS;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateBuckets) {
    if (now - entry.windowStart > RATE_WINDOW_MS) rateBuckets.delete(key);
  }
}, 60_000).unref();

function corsHeaders(request) {
  const origin = request.headers.origin || '';
  const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) || (ALLOWED_ORIGINS.length === 0 && localOrigin)
    ? origin
    : '';
  return {
    'Access-Control-Allow-Origin': allowOrigin || 'null',
    'Access-Control-Allow-Headers': 'content-type, authorization',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Vary': 'Origin'
  };
}

function json(response, request, status, body) {
  const headers = corsHeaders(request);
  headers['Content-Type'] = 'application/json; charset=utf-8';
  response.writeHead(status, headers);
  response.end(JSON.stringify(body));
}

const MAX_BODY = 20000;

function readBody(request) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let tooLarge = false;
    request.on('data', (chunk) => {
      if (tooLarge) return;
      raw += chunk;
      if (raw.length > MAX_BODY) {
        tooLarge = true;
        request.destroy();
        reject(new Error('Payload too large'));
      }
    });
    request.on('end', () => {
      if (tooLarge) return;
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function token(request) {
  return String(request.headers.authorization || '').replace(/^Bearer\s+/i, '');
}

const server = http.createServer(async (request, response) => {
  if (request.method === 'OPTIONS') return json(response, request, 204, {});
  const url = new URL(request.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);

  const rlKey = rateLimitKey(request);
  if (!checkRateLimit(rlKey)) {
    return json(response, request, 429, { error: 'RATE_LIMITED', message: '请求过于频繁，请稍后再试' });
  }

  try {
    if (request.method === 'GET' && url.pathname === '/health') {
      return json(response, request, 200, { ok: true, service: 'dandan-wangzhe-room-server' });
    }
    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      const body = await readBody(request);
      return json(response, request, 201, engine.createRoom(
        body.name,
        body.mapId,
        body.battleMode,
        body.matchFormat
      ));
    }
    if (request.method === 'POST' && url.pathname === '/api/match') {
      const body = await readBody(request);
      return json(response, request, 200, engine.quickMatch(body.name, body.mapId));
    }
    if (parts[0] === 'api' && parts[1] === 'rooms' && parts[2]) {
      const roomId = parts[2];
      if (request.method === 'POST' && parts[3] === 'join') {
        const body = await readBody(request);
        return json(response, request, 200, engine.joinRoom(roomId, body.name));
      }
      if (request.method === 'POST' && parts[3] === 'reconnect') {
        return json(response, request, 200, engine.reconnect(roomId, token(request)));
      }
      if (request.method === 'POST' && parts[3] === 'ready') {
        return json(response, request, 200, engine.ready(roomId, token(request)));
      }
      if (request.method === 'POST' && parts[3] === 'next') {
        return json(response, request, 200, engine.nextGame(roomId, token(request)));
      }
      if (request.method === 'POST' && parts[3] === 'shot') {
        const body = await readBody(request);
        return json(response, request, 200, engine.shoot(roomId, token(request), body));
      }
      if (request.method === 'POST' && parts[3] === 'move') {
        const body = await readBody(request);
        return json(response, request, 200, engine.move(roomId, token(request), body));
      }
      if (request.method === 'POST' && parts[3] === 'leave') {
        return json(response, request, 200, engine.leave(roomId, token(request)));
      }
      if (request.method === 'GET' && parts.length === 3) {
        return json(response, request, 200, engine.getRoom(roomId, token(request)));
      }
    }
    return json(response, request, 404, { error: 'NOT_FOUND', message: '接口不存在' });
  } catch (error) {
    return json(response, request, error.status || 500, {
      error: error.code || 'SERVER_ERROR',
      message: error.message || '服务器异常'
    });
  }
});

const cleanupTimer = setInterval(() => engine.cleanup(), 60000);
cleanupTimer.unref();

if (require.main === module) {
  server.listen(port, '0.0.0.0', () => {
    console.log(`弹弹王者 room server listening on ${port}`);
  });
}

module.exports = { server, engine, corsHeaders, rateLimitKey };
