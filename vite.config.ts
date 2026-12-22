import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';
import addFormats from 'ajv-formats';
import { peertubeHosts } from './packages/player/src/social-link';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Applied to production pages only: the dev server relies on inline scripts for hot reload.
// frame-ancestors and X-Frame-Options need real HTTP headers, so they belong to the host.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data: https:",
  "font-src 'self'",
  // Direct media links and public .mof files may live on any HTTPS host.
  "media-src 'self' blob: https:",
  "connect-src 'self' https:",
  ['frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.tiktok.com https://drive.google.com',
    ...peertubeHosts.map(host => 'https://' + host)].join(' '),
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

// Ajv compiles schemas with new Function, which the policy above forbids ('unsafe-eval').
// The MOF validator is therefore generated here and shipped as plain code.
function mofValidator(): Plugin {
  const id = 'virtual:mof-validator';
  const schemaPath = fromRoot('./packages/schemas/schemas/mof-1.0.schema.json');
  return {
    name: 'myopenflux-mof-validator',
    resolveId: source => source === id ? '\0' + id : undefined,
    load(resolved) {
      if (resolved !== '\0' + id) return;
      this.addWatchFile(schemaPath);
      const ajv = new Ajv2020({ ownProperties: true, code: { source: true, esm: true } });
      addFormats(ajv);
      const code = standaloneCode(ajv, ajv.compile(JSON.parse(readFileSync(schemaPath, 'utf8'))))
        .replaceAll('require("ajv-formats/dist/formats").fullFormats', 'fullFormats')
        .replaceAll('require("ajv/dist/runtime/ucs2length").default', 'ucs2length');
      if (/\brequire\(/.test(code)) throw new Error('Le validateur MOF généré contient une dépendance inattendue.');
      return [
        "import * as formatsModule from 'ajv-formats/dist/formats.js';",
        "import * as ucs2lengthModule from 'ajv/dist/runtime/ucs2length.js';",
        'const fullFormats = formatsModule.fullFormats ?? formatsModule.default.fullFormats;',
        "const ucs2length = typeof ucs2lengthModule.default === 'function' ? ucs2lengthModule.default : ucs2lengthModule.default.default;",
        code.replace(/^"use strict";/, ''),
      ].join('\n');
    },
  };
}

function securityPolicy(): Plugin {
  return {
    name: 'myopenflux-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig({
  root: fromRoot('./apps/web'),
  base: './',
  plugins: [react(), mofValidator(), securityPolicy()],
  build: {
    outDir: fromRoot('./dist'),
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        web: fromRoot('./apps/web/index.html'),
        embed: fromRoot('./apps/web/embed/index.html'),
      },
    },
  },
});
