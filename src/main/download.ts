// Downloading and unpacking files Kumi didn't make: MCP Bundles and skill repositories.

import { isAbsolute, join, normalize, relative } from 'node:path';

/** The path inside `root` for an archive entry, or null when it would land outside (absolute, `..`, drive letters). */
export function safeEntryPath(root: string, name: string): string | null {
  const clean = name.replace(/\\/g, '/');
  if (!clean || clean.startsWith('/') || /^[a-z]:/i.test(clean) || clean.split('/').includes('..')) return null;
  const target = normalize(join(root, clean));
  const rel = relative(root, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
  return target;
}

export interface DownloadOptions {
  /** What it is, for messages: "bundle". */
  what: string;
  /** Largest download accepted. */
  maxBytes: number;
  /** Give up when it takes longer than this, start to finish. */
  timeoutMs?: number;
}

/** A download that didn't work out. `status` is set when the server answered with an error. */
export class DownloadError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** The short reason behind a failed request: a system code such as `ENOTFOUND`, or the message. */
function reason(e: unknown, timeoutMs?: number): string {
  if (e instanceof Error && e.name === 'TimeoutError' && timeoutMs) return `no answer after ${timeoutMs / 1000}s`;
  const cause = (e as { cause?: { code?: string; message?: string } }).cause;
  return cause?.code ?? cause?.message ?? (e as Error).message;
}

/** Downloads a file into memory. Refuses one that's too big, or that a redirect takes away from HTTPS. */
export async function download(fetchImpl: typeof fetch, url: string, { what, maxBytes, timeoutMs }: DownloadOptions): Promise<Uint8Array> {
  const { host } = new URL(url);
  const failed = (e: unknown) => new DownloadError(`Couldn't download the ${what} from ${host}: ${reason(e, timeoutMs)}`);
  let res: Response;
  try {
    res = await fetchImpl(url, { redirect: 'follow', ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) });
  } catch (e) {
    throw failed(e);
  }
  if (!res.ok) throw new DownloadError(`Couldn't download the ${what}: ${host} answered ${res.status}${res.statusText ? ` ${res.statusText}` : ''}.`, res.status);
  if (new URL(res.url || url).protocol !== 'https:') throw new Error(`The ${what} download was redirected away from HTTPS.`);
  const tooBig = new Error(`The ${what} is larger than Kumi accepts.`);
  const length = Number(res.headers.get('content-length'));
  if (length > maxBytes) throw tooBig;
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const chunks: Uint8Array[] = [];
  let size = 0;
  const body = (res.body as unknown as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
  for (;;) {
    // Only reading can fail for reasons of the network; the size check must keep its own message.
    const next = await body.next().catch((e: unknown) => {
      throw failed(e);
    });
    if (next.done) break;
    size += next.value.length;
    if (size > maxBytes) {
      await body.return?.();
      throw tooBig;
    }
    chunks.push(next.value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
