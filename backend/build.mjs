import { build } from 'esbuild';
import { mkdirSync } from 'fs';
mkdirSync('./dist', { recursive: true });
await build({
  entryPoints: ['src/index.ts'],
  bundle: true, platform: 'node', target: 'node18',
  outfile: 'dist/index.js', format: 'cjs',
  external: ['sql.js'],   // keep sql.js external (it loads its own wasm)
  sourcemap: true, logLevel: 'info',
});
console.log('Backend built.');
