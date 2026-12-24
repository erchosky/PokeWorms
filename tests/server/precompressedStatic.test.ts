import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { brotliCompressSync, brotliDecompressSync, gzipSync } from 'node:zlib';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptsEncoding, precompressedStatic } from '../../server/precompressedStatic';

const body = `console.log(${JSON.stringify('poke'.repeat(900))})`;
let root: string;
let server: http.Server;
const get = (url: string, encoding?: string) =>
  new Promise<{ status: number; headers: http.IncomingHttpHeaders; raw: Buffer }>((resolve, reject) => {
    const { port } = server.address() as AddressInfo;
    http.get({ port, path: url, headers: encoding ? { 'accept-encoding': encoding } : {} }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, raw: Buffer.concat(parts) }));
    }).on('error', reject);
  });

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-static-'));
  fs.writeFileSync(path.join(root, 'app.js'), body);
  fs.writeFileSync(path.join(root, 'app.js.br'), brotliCompressSync(body));
  fs.writeFileSync(path.join(root, 'app.js.gz'), gzipSync(body));
  fs.writeFileSync(path.join(root, 'plain.js'), body);
  const app = express();
  app.use('/assets', precompressedStatic(root, 'public, max-age=31536000, immutable'));
  app.use('/assets', express.static(root, { fallthrough: false }));
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
});
afterAll(() => {
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('precompressed bundles', () => {
  it('serves the brotli twin with the headers of the original', async () => {
    const res = await get('/assets/app.js', 'gzip, deflate, br');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('br');
    expect(res.headers['content-type']).toContain('javascript');
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers.vary).toContain('Accept-Encoding');
    expect(res.raw.length).toBeLessThan(body.length / 10);
    expect(brotliDecompressSync(res.raw).toString()).toBe(body);
  });

  it('falls back to gzip, to the plain file and to files without a twin', async () => {
    expect((await get('/assets/app.js', 'gzip')).headers['content-encoding']).toBe('gzip');
    for (const [url, enc] of [['/assets/app.js', undefined], ['/assets/plain.js', 'br']] as const) {
      const res = await get(url, enc);
      expect(res.headers['content-encoding']).toBeUndefined();
      expect(res.raw.toString()).toBe(body);
    }
  });

  it('never leaves its folder', async () => {
    for (const url of ['/assets/..%2f..%2fetc/passwd.js', '/assets/%2e%2e/app.js', '/assets/missing.js']) {
      expect((await get(url, 'br')).status).toBeGreaterThanOrEqual(400);
    }
  });

  it('honours an explicit refusal', () => {
    expect(acceptsEncoding('gzip;q=1, br;q=0', 'br')).toBe(false);
    expect(acceptsEncoding('gzip, br;q=0.5', 'br')).toBe(true);
    expect(acceptsEncoding(undefined, 'br')).toBe(false);
  });
});
