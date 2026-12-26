import { describe, expect, it } from 'vitest';
import { download } from '../src/main/download';

const URL_A = 'https://example.com/files.tar.gz';
const opts = { what: 'repository', maxBytes: 10 };
const answer = (res: Response, url?: string) => (async () => (url ? Object.defineProperty(res, 'url', { value: url }) : res)) as unknown as typeof fetch;

describe('download', () => {
  it('returns the file, up to the limit', async () => {
    expect(await download(answer(new Response(new Uint8Array(10).fill(7))), URL_A, opts)).toEqual(new Uint8Array(10).fill(7));
  });

  it('refuses a file over the limit, announced or not', async () => {
    await expect(download(answer(new Response('x', { headers: { 'content-length': '11' } })), URL_A, opts)).rejects.toThrow('The repository is larger than Kumi accepts.');
    await expect(download(answer(new Response(new Uint8Array(11))), URL_A, opts)).rejects.toThrow('The repository is larger than Kumi accepts.');
  });

  it('refuses a redirect away from HTTPS', async () => {
    await expect(download(answer(new Response('x'), 'http://example.com/files'), URL_A, opts)).rejects.toThrow('The repository download was redirected away from HTTPS.');
  });

  it('says what went wrong', async () => {
    await expect(download(answer(new Response('', { status: 404, statusText: 'Not Found' })), URL_A, opts)).rejects.toThrow("Couldn't download the repository: example.com answered 404 Not Found.");
    const offline = (async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    }) as typeof fetch;
    await expect(download(offline, URL_A, opts)).rejects.toThrow("Couldn't download the repository from example.com: ENOTFOUND");
  });
});
