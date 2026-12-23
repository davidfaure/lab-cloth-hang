import { defineConfig, mergeConfig } from 'vite';
import frame from './vite.config';

// One build per demo of the tutorial, in the folder the Lab expects: dist/<id>/.
export default defineConfig(({ command, mode }) => {
  const id = mode === 'production' ? 'cloth-hang' : `cloth-hang-${mode}`;
  return mergeConfig(frame, {
    base: command === 'build' ? `/demos/${id}/` : '/',
    build: { outDir: `dist/${id}` },
  });
});
