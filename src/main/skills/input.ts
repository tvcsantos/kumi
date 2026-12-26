// Checks for what the window sends about skills. It never sends a path to write to: it names sources, skills and apps,
// and the main process works out the folders.

import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { CLIENT_IDS } from '@shared/types';
import { SKILL_APP_IDS } from './apps';

/** A path inside a repository, with `/`. Nothing in it may lead out. */
const repoPath = z
  .string()
  .max(1000)
  .refine((p) => p.split('/').every((part) => part && part !== '.' && part !== '..') && !/[\\\p{Cc}]/u.test(p), 'Not a path inside a repository');

export const sourceId = z.uuid();
export const sourceLocation = z.string().max(2000);
/** SHA-1; SHA-256 in repositories that use it, and for folders. */
export const commit = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/, 'Not a commit');
/** Empty when the repository itself is the skill. */
export const skillPath = z.literal('').or(repoPath);
export const skillFile = repoPath;
export const searchText = z.string().max(200);

const appId = z.enum(CLIENT_IDS).refine((id) => SKILL_APP_IDS.includes(id), "Kumi can't install skills into this app");
const projectDir = z.string().min(1).max(4096).refine(isAbsolute, 'Must be an absolute path');

export const availability = z.discriminatedUnion('kind', [z.object({ kind: z.literal('all') }), z.object({ kind: z.literal('only'), apps: z.array(appId).min(1, 'Pick at least one app').max(CLIENT_IDS.length) })]);

export const installRequest = z.object({
  sourceId,
  commit,
  path: skillPath,
  availability,
  scope: z.discriminatedUnion('kind', [z.object({ kind: z.literal('user') }), z.object({ kind: z.literal('project'), projectDir })]),
});

export const scopeKind = z.enum(['user', 'project']);
export const planId = z.uuid();
export const backupId = z.uuid();
/** A path from the plan. It's only compared with it, so it can't point anywhere else. */
export const plannedPath = z.string().max(4096);
export const confirmedPaths = z.array(plannedPath).max(50).optional();
export const refresh = z.boolean().optional();

const installedId = z.string().regex(/^[0-9a-f-]{32,36}$/, 'Not an installed skill');
export const removeRequest = z.object({ id: installedId, location: installedId.optional(), confirmed: z.boolean().optional() });
export { installedId };
