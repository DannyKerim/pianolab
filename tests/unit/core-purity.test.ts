import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sources(path) : [path];
  });
}

describe('src/core', () => {
  const files = sources('src/core').filter((file) => file.endsWith('.ts'));

  it('no importa UI, motores, estado ni datos', () => {
    for (const file of files) {
      const text = readFileSync(file, 'utf-8');
      expect(text, file).not.toMatch(/from ['"](\.\.\/)+(ui|engines|state|data)\//);
    }
  });

  it('no usa APIs del navegador', () => {
    for (const file of files) {
      const text = readFileSync(file, 'utf-8');
      expect(text, file).not.toMatch(/\b(window|document|navigator|localStorage|AudioContext)\b/);
    }
  });
});
