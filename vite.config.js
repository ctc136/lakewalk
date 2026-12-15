import { defineConfig } from 'vite';

// Relative base so the build works from a subfolder too,
// like GitHub Pages at https://<user>.github.io/lakewalk/.
export default defineConfig({
  base: './',
});
