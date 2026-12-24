import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

const ENCODINGS = [
  { name: 'br', suffix: '.br' },
  { name: 'gzip', suffix: '.gz' },
] as const;

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

/** Whether the client accepts this coding (an explicit `;q=0` refuses it). */
export function acceptsEncoding(header: string | undefined, coding: string): boolean {
  if (!header) return false;
  return header.split(',').some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    return name === coding && !params.some((p) => /^\s*q=0(\.0*)?\s*$/.test(p));
  });
}

/**
 * Serves the `.br` / `.gz` twins that the build writes next to each bundle (see vite.config.ts).
 *
 * Without a proxy in front, Node sent every bundle uncompressed (about 2.7 MB of JavaScript for a
 * first visit instead of 0.8). Compressing on each request would take that time from the event
 * loop every match shares, so it is done once, at build time and at the best level.
 * The list of twins is read once: `root` never changes while the process runs.
 */
export function precompressedStatic(root: string, cacheControl: string): RequestHandler {
  const available = new Set<string>();
  if (fs.existsSync(root)) {
    for (const file of fs.readdirSync(root)) {
      if (ENCODINGS.some((e) => file.endsWith(e.suffix))) available.add(file);
    }
  }
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    // Only plain names from the list above: nothing from the URL reaches the file system
    const name = req.path.slice(1);
    const type = TYPES[path.extname(name)];
    if (!type) return next();
    const twins = ENCODINGS.filter((e) => available.has(name + e.suffix));
    if (twins.length === 0) return next();
    res.vary('Accept-Encoding');
    const accepted = twins.find((e) => acceptsEncoding(req.headers['accept-encoding'], e.name));
    if (!accepted) return next();
    res.setHeader('Content-Encoding', accepted.name);
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', cacheControl);
    res.sendFile(name + accepted.suffix, { root, cacheControl: false }, (err) => {
      if (err && !res.headersSent) next(err);
    });
  };
}
