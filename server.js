'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');

const DATA_FILES = {
  events: path.join(DATA_DIR, 'eventos.json'),
  settings: path.join(DATA_DIR, 'ajustes.json'),
  salaries: path.join(DATA_DIR, 'sueldos.json'),
};

const DEFAULT_SETTINGS = { hourlyRate: 10, nightPlus: 0.5 };

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

const locks = new Map();

function withLock(key, task) {
  const previous = locks.get(key) || Promise.resolve();
  const current = previous.then(task, task);
  locks.set(
    key,
    current.catch(() => {}),
  );
  return current;
}

async function readJson(file, fallback) {
  try {
    const content = await fs.readFile(file, 'utf8');
    return JSON.parse(content);
  } catch (error) {
    if (error.code === 'ENOENT') return structuredClone(fallback);
    if (error instanceof SyntaxError) {
      console.error(`El archivo ${path.basename(file)} no contiene JSON válido.`);
      return structuredClone(fallback);
    }
    throw error;
  }
}

async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.rename(temporary, file);
}

async function ensureDataFiles() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const defaults = {
    events: {},
    settings: DEFAULT_SETTINGS,
    salaries: [],
  };

  for (const [key, file] of Object.entries(DATA_FILES)) {
    try {
      await fs.access(file);
    } catch {
      await writeJson(file, defaults[key]);
    }
  }
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

function sendError(response, status, message) {
  sendJson(response, status, { error: message });
}

function readBody(request, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('El cuerpo de la petición es demasiado grande.'), { status: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });

    request.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('El cuerpo de la petición no es JSON válido.'), { status: 400 }));
      }
    });

    request.on('error', reject);
  });
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text || text.length > maxLength) return null;
  return text;
}

function validateEvents(value) {
  if (!isPlainObject(value)) {
    throw Object.assign(new Error('El formato de los eventos no es válido.'), { status: 400 });
  }

  const result = {};
  for (const [dateKey, events] of Object.entries(value)) {
    if (!isValidDateKey(dateKey)) {
      throw Object.assign(new Error(`La fecha "${dateKey}" no es válida.`), { status: 400 });
    }
    if (!Array.isArray(events)) {
      throw Object.assign(new Error(`Los eventos de ${dateKey} deben ser una lista.`), { status: 400 });
    }
    if (events.length > 20) {
      throw Object.assign(new Error(`Hay demasiados turnos en ${dateKey}.`), { status: 400 });
    }

    result[dateKey] = events.map((event) => {
      if (!isPlainObject(event)) throw Object.assign(new Error('Hay un turno con formato incorrecto.'), { status: 400 });
      const name = cleanText(event.name, 120);
      const place = cleanText(event.place, 120);
      if (!name) throw Object.assign(new Error('El nombre del evento es obligatorio.'), { status: 400 });
      if (!place) throw Object.assign(new Error('El lugar es obligatorio.'), { status: 400 });
      if (!isValidTime(event.start)) throw Object.assign(new Error('La hora de entrada no es válida.'), { status: 400 });
      if (!isValidTime(event.end)) throw Object.assign(new Error('La hora de salida no es válida.'), { status: 400 });
      if (event.start === event.end) {
        throw Object.assign(new Error('La hora de entrada y la de salida no pueden ser iguales.'), { status: 400 });
      }

      return {
        id: typeof event.id === 'string' && event.id.length <= 80 ? event.id : crypto.randomUUID(),
        name,
        place,
        start: event.start,
        end: event.end,
      };
    });
  }

  return result;
}

function validateSettings(value) {
  if (!isPlainObject(value)) throw Object.assign(new Error('Los ajustes no son válidos.'), { status: 400 });
  const hourlyRate = Number(value.hourlyRate);
  const nightPlus = Number(value.nightPlus);

  if (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 100000) {
    throw Object.assign(new Error('El sueldo por hora no es válido.'), { status: 400 });
  }
  if (!Number.isFinite(nightPlus) || nightPlus < 0 || nightPlus > 100000) {
    throw Object.assign(new Error('El plus por nocturnidad no es válido.'), { status: 400 });
  }

  return {
    hourlyRate: Math.round(hourlyRate * 100) / 100,
    nightPlus: Math.round(nightPlus * 100) / 100,
  };
}

function validateSalaryRecords(value) {
  if (!Array.isArray(value)) throw Object.assign(new Error('Los sueldos no son válidos.'), { status: 400 });

  return value.map((record) => {
    if (!isPlainObject(record)) throw Object.assign(new Error('Hay un registro de sueldo incorrecto.'), { status: 400 });
    const periodEnd = record.periodoFin;
    const label = cleanText(record.mes, 60);
    const salary = Number(record.sueldo);

    if (!isValidDateKey(periodEnd)) throw Object.assign(new Error('El periodo del sueldo no es válido.'), { status: 400 });
    if (!label) throw Object.assign(new Error('El mes del sueldo es obligatorio.'), { status: 400 });
    if (!Number.isFinite(salary) || salary < 0) {
      throw Object.assign(new Error('El importe del sueldo no es válido.'), { status: 400 });
    }

    return {
      periodoFin: periodEnd,
      mes: label,
      sueldo: Math.round(salary * 100) / 100,
      cerrado: record.cerrado === true,
    };
  });
}

async function handleApi(request, response, url) {
  if (request.method === 'GET' && url.pathname === '/api/data') {
    const [events, settings, salaries] = await Promise.all([
      readJson(DATA_FILES.events, {}),
      readJson(DATA_FILES.settings, DEFAULT_SETTINGS),
      readJson(DATA_FILES.salaries, []),
    ]);
    return sendJson(response, 200, { events, settings, salaries });
  }

  if (request.method === 'PUT' && url.pathname === '/api/events') {
    const body = await readBody(request);
    const events = validateEvents(body.events);
    await withLock('events', () => writeJson(DATA_FILES.events, events));
    return sendJson(response, 200, { events });
  }

  if (request.method === 'PUT' && url.pathname === '/api/settings') {
    const body = await readBody(request);
    const settings = validateSettings(body.settings);
    await withLock('settings', () => writeJson(DATA_FILES.settings, settings));
    return sendJson(response, 200, { settings });
  }

  if (request.method === 'POST' && url.pathname === '/api/salaries/sync') {
    const body = await readBody(request);
    const records = validateSalaryRecords(body.records);

    const salaries = await withLock('salaries', async () => {
      const current = await readJson(DATA_FILES.salaries, []);
      const byPeriod = new Map(current.map((entry) => [entry.periodoFin, entry]));

      for (const record of records) {
        byPeriod.set(record.periodoFin, record);
      }

      const merged = [...byPeriod.values()].sort((a, b) => a.periodoFin.localeCompare(b.periodoFin));
      await writeJson(DATA_FILES.salaries, merged);
      return merged;
    });

    return sendJson(response, 200, { salaries });
  }

  return sendError(response, 404, 'Ruta de API no encontrada.');
}

async function serveStatic(response, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendError(response, 400, 'La ruta no es válida.');
  }

  if (pathname === '/') pathname = '/index.html';
  const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);

  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    return sendError(response, 403, 'Acceso denegado.');
  }

  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return sendError(response, 404, 'Archivo no encontrado.');

    const extension = path.extname(filePath).toLowerCase();
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
      'Content-Length': content.length,
      'Cache-Control': 'no-cache',
    });
    response.end(content);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return sendError(response, 404, 'Archivo no encontrado.');
    }
    throw error;
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);

  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(request, response, url);
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return sendError(response, 405, 'Método no permitido.');
    }

    await serveStatic(response, url);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    if (!response.headersSent) {
      sendError(response, status, error.message || 'Error interno del servidor.');
    } else {
      response.end();
    }
  }
});

server.headersTimeout = 10000;
server.requestTimeout = 15000;
server.keepAliveTimeout = 5000;

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';

ensureDataFiles()
  .then(() => {
    server.listen(port, host, () => {
      console.log(`Izanagi · Control horario disponible en http://localhost:${port}`);
    });
  })
  .catch((error) => {
    console.error('No se pudieron preparar los archivos de datos.', error);
    process.exit(1);
  });
