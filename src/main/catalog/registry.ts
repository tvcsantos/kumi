// Client for any registry that implements the MCP Registry API, such as the official one.

import type { RegistryServer, RegistryServerResponse } from '@shared/registry';
import { HttpError, type HttpCache } from './http';

export const DEFAULT_REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0.1';

export interface SourcePage {
  servers: RegistryServer[];
  nextCursor?: string;
  /** Set when the source didn't search because the query is shorter than this many characters. */
  minQueryLength?: number;
}

/** One source of servers: an API registry or a static file. */
export interface RegistrySource {
  search(query: string, cursor?: string, limit?: number): Promise<SourcePage>;
  get(name: string, version?: string): Promise<RegistryServer>;
  /** Fetches the registry again now, ignoring the cache. Throws when it can't be reached, leaving the cache as it was. */
  refresh(): Promise<void>;
}

export function isActive(r: RegistryServerResponse): boolean {
  const meta = r._meta?.['io.modelcontextprotocol.registry/official'] as { status?: string } | undefined;
  return !meta?.status || meta.status === 'active';
}

/** The server, with the registry's own `_meta` for it kept in `registryMeta`. */
export function withRegistryMeta(r: RegistryServerResponse): RegistryServer {
  return r._meta && Object.keys(r._meta).length ? { ...r.server, registryMeta: r._meta } : r.server;
}

/**
 * The minimum length, when the registry turned a search down for being too short. The API has no way to ask for it, and
 * not every registry has one, so it's read from the answer: "search must contain at least 3 characters…".
 */
function minQueryLength(e: unknown, query: string): number | undefined {
  if (!(e instanceof HttpError) || e.status !== 422) return undefined;
  const min = Number(/search must contain at least (\d+) characters/i.exec(e.message)?.[1]);
  return [...query].length < min ? min : undefined;
}

type ListResponse ={ servers: RegistryServerResponse[]; metadata?: { nextCursor?: string } };

export class ApiRegistry implements RegistrySource {
  private readonly baseUrl: string;

  constructor(
    private readonly http: HttpCache,
    baseUrl: string,
    private readonly headers?: Record<string, string>,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private getJson<T>(path: string, force = false): Promise<T> {
    return this.http.getJson<T>(`${this.baseUrl}${path}`, { headers: this.headers, force, notFound: 'Not found in the registry' });
  }

  async search(query: string, cursor?: string, limit = 30): Promise<SourcePage> {
    const params = new URLSearchParams({ limit: String(limit), version: 'latest' });
    const q = query.trim();
    if (q) params.set('search', q);
    if (cursor) params.set('cursor', cursor);
    let page: ListResponse;
    try {
      page = await this.getJson<ListResponse>(`/servers?${params}`);
    } catch (e) {
      const min = minQueryLength(e, q);
      if (min) return { servers: [], minQueryLength: min };
      throw e;
    }
    return {
      servers: page.servers.filter(isActive).map(withRegistryMeta),
      nextCursor: page.metadata?.nextCursor || undefined,
    };
  }

  async get(name: string, version = 'latest'): Promise<RegistryServer> {
    const res = await this.getJson<RegistryServerResponse>(`/servers/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}`);
    return withRegistryMeta(res);
  }

  /**
   * Answers are cached per search, page and server, so they can't all be fetched again up front. Checks the registry
   * answers, then expires everything cached for it so each one is fetched again when it's next needed.
   */
  async refresh(): Promise<void> {
    await this.getJson<ListResponse>('/servers?limit=1', true);
    await this.http.expire(this.baseUrl);
  }

  /**
   * Checks that a URL answers like an MCP Registry and returns the base URL to save.
   * People often paste the bare host, so the versioned paths are tried too.
   */
  static async probe(http: HttpCache, url: string, headers?: Record<string, string>): Promise<string> {
    const base = url.replace(/\/+$/, '');
    const candidates = /\/v\d+(\.\d+)?$/.test(base) ? [base] : [base, `${base}/v0.1`, `${base}/v0`];
    for (const candidate of candidates) {
      let page: Partial<ListResponse>;
      try {
        page = await http.getJson<Partial<ListResponse>>(`${candidate}/servers?limit=1`, { headers, noCache: true });
      } catch (e) {
        // A 404 means "wrong path", so try the next one; anything else won't get better.
        if (e instanceof HttpError && e.status === 404) continue;
        throw e;
      }
      if (Array.isArray(page?.servers)) return candidate;
      throw new Error('The URL answered, but not like an MCP Registry (no "servers" list).');
    }
    throw new Error(`No MCP Registry API found at ${base}. Tried ${candidates.map((c) => `${c}/servers`).join(', ')}.`);
  }
}
