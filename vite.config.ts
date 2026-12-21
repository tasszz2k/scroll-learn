import { build, defineConfig, type Plugin, type Rollup } from 'vite';
import react from '@vitejs/plugin-react';
import { crx, type CrxPlugin } from '@crxjs/vite-plugin';
import { basename, resolve } from 'path';
import { mkdirSync, writeFileSync } from 'fs';
import manifest from './manifest.json';

// The page-world tap runs as a classic script, where top-level declarations
// become properties of Facebook's window. Wrap it so the hoisted minified
// helpers cannot clobber page globals.
function wrapPageWorldTap(): Plugin {
  return {
    name: 'scrolllearn-wrap-page-world-tap',
    renderChunk(code, chunk) {
      if (chunk.name !== 'fbNetworkTap') return null;
      return { code: `(()=>{${code}\n})();`, map: null };
    },
  };
}

type ContentScript = (typeof manifest.content_scripts)[number];

// crxjs starts each content script with a loader that fetches the real code
// through import(chrome.runtime.getURL(...)). That fetch belongs to the page,
// so pages that send a Connection-Allowlist header (YouTube does) report or
// block it as "Unsafe attempt to load URL". For builds, every content script
// is bundled on its own into one IIFE that Chrome injects directly, so no
// extension URL is ever fetched. Dev keeps the crxjs loader for HMR.
function selfContainedContentScripts(scripts: ContentScript[]): CrxPlugin {
  return {
    name: 'scrolllearn-self-contained-content-scripts',
    apply: 'build',
    async renderCrxManifest(crxManifest) {
      const emitted = new Set<string>();
      const contentScripts = [];
      for (const script of scripts) {
        const js: string[] = [];
        for (const entry of script.js) {
          const fileName = `assets/${basename(entry).replace(/\.tsx?$/, '')}.js`;
          if (!emitted.has(fileName)) {
            this.emitFile({ type: 'asset', fileName, source: await bundleContentScript(entry) });
            emitted.add(fileName);
          }
          js.push(fileName);
        }
        contentScripts.push({ ...script, js });
      }
      crxManifest.content_scripts = contentScripts;
      return crxManifest;
    },
  };
}

async function bundleContentScript(entry: string): Promise<string> {
  const result = await build({
    configFile: false,
    root: __dirname,
    logLevel: 'warn',
    resolve: { alias: { '@': resolve(__dirname, 'src') } },
    build: {
      write: false,
      copyPublicDir: false,
      rollupOptions: {
        input: resolve(__dirname, entry),
        output: { format: 'iife', inlineDynamicImports: true },
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rollup.RollupOutput[];
  const files = outputs.flatMap(r => r.output);
  // Only the script itself is copied into the extension, so an emitted asset
  // (an image or a non-inline stylesheet) would be lost without this check.
  if (files.length !== 1 || files[0].type !== 'chunk') {
    throw new Error(`Content script ${entry} must bundle to one file, got: ${files.map(f => f.fileName).join(', ')}`);
  }
  return files[0].code;
}

// Writes a fresh stamp after every development-mode build (watch or not).
// The background service worker polls it and reloads the extension.
function devReloadStamp(): Plugin {
  return {
    name: 'scrolllearn-dev-reload',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      mkdirSync(resolve(__dirname, 'dist'), { recursive: true });
      writeFileSync(resolve(__dirname, 'dist/dev-reload.json'), JSON.stringify({ stamp: Date.now() }));
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const { content_scripts: contentScripts, ...manifestWithoutContentScripts } = manifest;
  const isBuild = command === 'build';

  return {
    plugins: [
      react(),
      isBuild
        ? crx({ manifest: manifestWithoutContentScripts, contentScripts: { injectCss: false } })
        : crx({ manifest }),
      isBuild && selfContainedContentScripts(contentScripts),
      wrapPageWorldTap(),
      isBuild && mode === 'development' && devReloadStamp(),
    ],
    base: './',
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          dashboard: resolve(__dirname, 'index.html'),
          sidebar: resolve(__dirname, 'src/sidebar/sidebar.html'),
          // The offscreen page is invoked at runtime via
          // chrome.offscreen.createDocument and isn't referenced from the
          // manifest, so we list it here explicitly to make Rollup emit it.
          kokoroOffscreen: resolve(__dirname, 'src/offscreen/kokoroOffscreen.html'),
          // The PDF viewer is opened at runtime via chrome.runtime.getURL (from
          // the popup / background), not referenced from the manifest, so list
          // it here too so Rollup emits it.
          pdfViewer: resolve(__dirname, 'src/pdfviewer/pdfviewer.html'),
          // Page-world Facebook network tap. The background registers it with
          // chrome.scripting.registerContentScripts by a fixed file name, and
          // it must be a classic script, so it never goes through the crxjs
          // content-script loader.
          fbNetworkTap: resolve(__dirname, 'src/content/fbNetworkTap.ts'),
        },
        output: {
          entryFileNames: (chunk) =>
            chunk.name === 'fbNetworkTap' ? 'fbNetworkTap.js' : 'assets/[name]-[hash].js',
        },
      },
    },
    // The pronunciada scorer worker is an ES module that imports the WASM glue,
    // so it needs the es format (the default iife cannot use import.meta.url).
    worker: { format: 'es' as const },
    server: {
      port: 5173,
      strictPort: true,
      hmr: {
        port: 5173,
      },
    },
  };
});
