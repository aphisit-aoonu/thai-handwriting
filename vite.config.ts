import { defineConfig } from 'vite';

// relative base so the same build works at https://<user>.github.io/<repo>/ and on any static host
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
});
