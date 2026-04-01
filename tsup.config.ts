import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.tsx'],
  format: ['esm'],
  target: 'node18',
  clean: true,
  minify: true,
  outExtension() {
    return {
      js: `.js`,
    }
  },
});
