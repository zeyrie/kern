// The Astro configuration of every Kern project. A project holds content, not configuration:
// this file travels with the kit into the project's .kern folder, and Kern runs Astro in the
// project with it (--config .kern/kit/astro.config.mjs). Astro only takes a configuration from
// inside the project.
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';

const project = process.cwd();
const kit = path.join(project, '.kern', 'kit');
// A project with pages of its own keeps them; otherwise the page is the kit's route.
const ownPages = fs.existsSync(path.join(project, 'src', 'pages'));

export default defineConfig({
  integrations: [
    mdx(),
    react(),
    {
      name: 'kern',
      hooks: {
        'astro:config:setup': ({ injectRoute }) => {
          if (!ownPages) injectRoute({ pattern: '/[...lang]', entrypoint: path.join(kit, 'route.astro') });
        },
      },
    },
  ],
  // Fenced code blocks take their colours from the theme tokens, like CodeBlock.
  markdown: { shikiConfig: { theme: 'css-variables' } },
  devToolbar: { enabled: false },
  vite: {
    resolve: {
      // The kit and the tokens are the project's own copies (.kern), kept in step with the installed Kern.
      alias: [
        { find: /^@kern\/kit\//, replacement: `${kit}/` },
        { find: /^@kern\/tokens\//, replacement: `${path.join(project, '.kern', 'tokens')}/` },
      ],
    },
  },
});
