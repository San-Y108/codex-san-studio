import { readFile } from 'node:fs/promises';
import path from 'node:path';

// This also runs from a release ZIP, without Git or a working copy.
export async function readBuildInfo(baseDir) {
  const pkg = JSON.parse(await readFile(path.join(baseDir, 'package.json'),'utf8'));
  return {version: pkg.version, commit: null};
}
