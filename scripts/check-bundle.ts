/**
 * Presupuesto del bundle inicial (ADR 0033). Sigue las importaciones estáticas desde `dist/index.html`
 * y comprueba que el JS y el CSS que descarga la primera pantalla, comprimidos con gzip, caben en el
 * presupuesto. Lo cargado con `import()` (Tone.js, el motor de escucha, cada superficie) no cuenta.
 *
 * Uso: `npm run build && npm run budget`
 */
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = Number(process.env.BUDGET_KB ?? 300);
const DIST = 'dist';
/** Trozos que nunca deben entrar en el grupo inicial: se cargan bajo demanda. */
const MUST_BE_LAZY = [/^esm-/, /^dsp\.worker/, /^capture/, /^Escenario-/, /^Ajustes-/, /^Welcome-/];

const out = (line: string) => process.stdout.write(`${line}\n`);
const fail = (line: string) => process.stderr.write(`${line}\n`);

function read(path: string): Buffer {
  return readFileSync(join(DIST, path));
}

const html = read('index.html').toString('utf-8');
const entries = [
  ...html.matchAll(/<script[^>]*\ssrc="\/?([^"]+\.js)"/g),
  ...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="\/?([^"]+\.js)"/g),
  ...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="\/?([^"]+\.css)"/g),
].map((match) => match[1] as string);

/** Importaciones estáticas de un módulo: `from"./x.js"` e `import"./x.js"`, no `import("...")`. */
function staticImports(file: string): string[] {
  const text = read(file).toString('utf-8');
  const found = [
    ...text.matchAll(/\bfrom\s*["'](\.[^"']+\.js)["']/g),
    ...text.matchAll(/(?:^|[;{}])\s*import\s*["'](\.[^"']+\.js)["']/g),
  ];
  return found.map((match) => normalize(join(dirname(file), match[1] as string)));
}

const initial = new Set<string>();
const queue = entries.map((entry) => normalize(entry));
while (queue.length > 0) {
  const file = queue.pop() as string;
  if (initial.has(file)) continue;
  initial.add(file);
  if (file.endsWith('.js')) queue.push(...staticImports(file));
}

const rows = [...initial]
  .map((file) => ({ file, bytes: gzipSync(read(file)).length }))
  .sort((a, b) => b.bytes - a.bytes);
const total = rows.reduce((sum, row) => sum + row.bytes, 0);
const kb = (bytes: number) => (bytes / 1024).toFixed(1);

out('Bundle inicial (gzip):');
for (const row of rows) out(`  ${kb(row.bytes).padStart(7)} KB  ${row.file}`);
out(`  ${kb(total).padStart(7)} KB  total (presupuesto ${BUDGET_KB} KB)`);

const problems: string[] = [];
if (total > BUDGET_KB * 1024) {
  problems.push(`El bundle inicial pesa ${kb(total)} KB y el presupuesto es ${BUDGET_KB} KB.`);
}
for (const row of rows) {
  const name = row.file.replace(/^assets[\\/]/, '');
  if (MUST_BE_LAZY.some((pattern) => pattern.test(name))) {
    problems.push(`${row.file} debería cargarse bajo demanda y está en el grupo inicial.`);
  }
}
if (problems.length > 0) {
  for (const problem of problems) fail(`✕ ${problem}`);
  process.exit(1);
}
out('✓ Dentro del presupuesto.');
