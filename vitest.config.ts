import { defineConfig } from 'vitest/config';

// The workspace packages resolve to their sources, through the @clogd/source export condition, and
// go through Vitest's transform instead of Node's loader.
const project = (name: string) => ({
  resolve: { conditions: ['@clogd/source'] },
  ssr: { resolve: { conditions: ['@clogd/source'] } },
  test: {
    name,
    include: [`packages/${name}/test/**/*.test.ts`],
    server: { deps: { inline: [/@clogd\/(core|extended|pino)/] } },
  },
});

export default defineConfig({
  test: {
    // Core alone: its tests never load @clogd/extended.
    projects: [project('core'), project('extended'), project('pino')],
  },
});
