import type { ClientId, ScopeKind, ScopeRef, ServerSpec, Transport } from '@shared/types';

/** Machine facts adapters need; injected so tests can point everything at a temp dir. */
export interface HostEnv {
  home: string;
  platform: NodeJS.Platform;
  /** %APPDATA% on Windows. */
  appData: string;
  /** %LOCALAPPDATA% on Windows. */
  localAppData: string;
  /** $XDG_CONFIG_HOME or ~/.config. */
  xdgConfig: string;
  vars: Record<string, string | undefined>;
  which(bin: string): Promise<string | null>;
  exists(path: string): Promise<boolean>;
}

export interface RenderOptions {
  platform: NodeJS.Platform;
}

export interface EditResult {
  text: string;
  warnings: string[];
}

export interface ClientAdapter {
  id: ClientId;
  displayName: string;
  /** The systems the app runs on. Missing when it's all of them. */
  platforms?: NodeJS.Platform[];
  scopes: ScopeKind[];
  /** Transports the client supports natively. */
  transports: Transport[];
  /** Transports reachable only through the mcp-remote stdio bridge. */
  bridgeable: Transport[];
  needsRestart: boolean;
  /** The scope the app itself would use, when it doesn't take a project folder as it is. */
  resolveScope?(scope: ScopeRef): ScopeRef;
  configPath(env: HostEnv, scope: ScopeRef): string;
  detect(env: HostEnv): Promise<boolean>;
  /** Set when the app keeps its servers under another key than the other apps that use the same file, so theirs aren't its. */
  serverList?: string;
  /** Other apps' files that this app also reads servers from: a project's, or the global ones without `projectDir`. Kumi never writes to them for this app. */
  alsoReads?(env: HostEnv, projectDir?: string): string[];
  /** When only part of the app does that, like its CLI. Shown to the user. */
  alsoReadsOnly?: string;
  /** What installing into this scope would change besides the config itself. Shown in the review. */
  sideEffects?(env: HostEnv, scope: ScopeRef): Promise<string[]>;
  /** Servers defined in `text` for `scope`, keyed by config name. Throws ConfigParseError on malformed files. */
  readServers(text: string, scope: ScopeRef): Record<string, ServerSpec>;
  /** Adds or replaces `spec.name`, leaving everything else in the file untouched. */
  upsert(text: string, spec: ServerSpec, scope: ScopeRef, opts: RenderOptions): EditResult;
  remove(text: string, name: string, scope: ScopeRef): string;
}
