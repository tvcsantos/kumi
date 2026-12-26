// Shows what changes in one file of a skill. Both sides are only read, and shown as plain text.

import { promises as fs } from 'node:fs';
import type { SkillFileDiff } from '@shared/skill';
import { lineDiff } from '../config-io/diff';

/** The largest text file Kumi shows. */
export const MAX_SHOWN_FILE = 1024 * 1024;

export const isBinary = (data: Uint8Array) => data.subarray(0, 8000).includes(0);

/** Empty when there's no such file on this side. */
async function readSide(path: string): Promise<{ text: string } | { problem: string }> {
  let stat;
  try {
    stat = await fs.lstat(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { text: '' };
    throw e;
  }
  // Never followed: it could lead to any file on this computer.
  if (stat.isSymbolicLink()) return { problem: 'One version of this is a link, so Kumi only shows that it changed.' };
  if (stat.size > MAX_SHOWN_FILE) return { problem: 'This file is too large to show. Kumi only knows that it changed.' };
  const data = await fs.readFile(path);
  if (isBinary(data)) return { problem: "This isn't a text file. Kumi only knows that it changed." };
  return { text: data.toString('utf8') };
}

export async function diffFiles(before: string, after: string): Promise<SkillFileDiff> {
  const [a, b] = await Promise.all([readSide(before), readSide(after)]);
  if ('problem' in a) return a;
  if ('problem' in b) return b;
  const lines = lineDiff(a.text, b.text);
  if (lines.length) return { lines };
  if (a.text !== b.text) return { problem: 'Only its line endings change.' };
  return { problem: a.text ? 'Its text stays the same. Only whether it can run as a program changes.' : 'This file is empty.' };
}
