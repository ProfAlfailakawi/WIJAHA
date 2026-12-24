import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

/* الافتتاحية أول ما يُرسم: ملفات التنسيق في <head> توقف أول رسم حتى تصل، فتبقى الشاشة بيضاء على الاتصال البطيء.
   تُنقل هنا إلى ما بعد العلامة <!-- /splash --> في index.html: المتصفح يرسم الافتتاحية من الصفحة نفسها فورًا،
   والتطبيق (وحدة مؤجّلة) ينتظر التنسيق كما كان، فلا يظهر شيء بلا تنسيق. */
function splashFirst() {
  const mark = '<!-- /splash -->';
  return {
    name: 'splash-first',
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string) {
        if (html.split(mark).length !== 2) throw new Error(`index.html must hold ${mark} exactly once`);
        const links: string[] = [];
        const rest = html.replace(/[ \t]*<link rel="stylesheet"[^>]* href="\/(?:assets|fonts)\/[^>]*>\n?/g, tag => {
          links.push(tag.trim());
          return '';
        });
        return rest.replace(mark, () => [mark, ...links].join('\n    '));
      },
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      splashFirst(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
