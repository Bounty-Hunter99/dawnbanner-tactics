// Server statis kecil buat main DAWNBANNER di browser lokal.
//
//   node serve.ts          -> http://localhost:8080
//   PORT=9000 node serve.ts
//
// Yang disajikan hanya isi game/. Tidak ada build, tidak ada cache: tiap
// request membaca file dari disk supaya edit terakhir langsung kelihatan.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const AKAR_GAME: string = join(dirname(fileURLToPath(import.meta.url)), 'game');
const PORT: number = Number(process.env.PORT ?? 8080);

// Tipe isi per ekstensi. Yang tidak dikenal dikirim sebagai unduhan biner;
// game ini sendiri cuma memakai html/js/css/json dan gambar.
const TIPE_ISI: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

// Ubah path URL jadi path file di dalam game/, atau null bila path itu
// mencoba keluar folder (../ dan kawan-kawannya) atau rusak encoding-nya.
function petakanKeFile(pathUrl: string): string | null {
  let terdecode: string;
  try {
    terdecode = decodeURIComponent(pathUrl);
  } catch {
    return null;
  }
  const relatif = normalize(terdecode.replace(/^\/+/, ''));
  const penuh = join(AKAR_GAME, relatif === '.' ? 'index.html' : relatif);
  if (penuh !== AKAR_GAME && !penuh.startsWith(AKAR_GAME + sep)) return null;
  return penuh;
}

function balasTeks(res: ServerResponse, status: number, isi: string): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(isi);
}

async function tangani(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    balasTeks(res, 405, '405 method tidak didukung\n');
    return;
  }

  const url = new URL(req.url ?? '/', 'http://localhost');
  let berkas = petakanKeFile(url.pathname);
  if (berkas === null) {
    balasTeks(res, 403, '403 path di luar game/\n');
    return;
  }

  try {
    // Folder yang diminta langsung dibalas index.html di dalamnya.
    if ((await stat(berkas)).isDirectory()) berkas = join(berkas, 'index.html');
    const isi = await readFile(berkas);
    res.writeHead(200, {
      'content-type': TIPE_ISI[extname(berkas).toLowerCase()] ?? 'application/octet-stream',
      'content-length': isi.byteLength,
      'cache-control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : isi);
  } catch {
    balasTeks(res, 404, `404 tidak ada: ${url.pathname}\n`);
  }
}

const server = createServer((req, res) => {
  tangani(req, res).catch((galat: unknown) => {
    console.error('request gagal:', galat);
    if (!res.headersSent) balasTeks(res, 500, '500 galat server\n');
    else res.end();
  });
});

server.listen(PORT, () => {
  console.log(`DAWNBANNER jalan di http://localhost:${PORT} (menyajikan ${AKAR_GAME})`);
});
