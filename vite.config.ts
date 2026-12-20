import { defineConfig } from 'vite';

// One build per demo of the tutorial, in the folder the Lab expects: dist/<id>/.
export default defineConfig(({ command, mode }) => {
  const id = mode === 'production' ? 'cloth-hang' : `cloth-hang-${mode}`;
  return {
    base: command === 'build' ? `/demos/${id}/` : '/',
    build: { outDir: `dist/${id}` },
  };
});
