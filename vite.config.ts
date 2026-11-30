import react from "@vitejs/plugin-react";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));

const MIME: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function filesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name)) : [join(dir, e.name)]));
}

/**
 * Serves, and copies into the built site, the files of extra static folders
 * at the site root, as if they were part of `public/`. Vite allows only one
 * public folder, and App 1 keeps its sample images in its own `public/images/`
 * (the task data refers to them as `images/ip-NN-a.svg`). This lets the site
 * keep its own favicon and link-preview image in the root `public/` folder
 * without moving any app file.
 */
export function extraPublicDirs(dirs: string[]): Plugin {
  const roots = dirs.map((d) => resolve(here, d));
  return {
    name: "labelforge-extra-public",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
        for (const root of roots) {
          const file = join(root, path);
          if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) {
            res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
            createReadStream(file).pipe(res);
            return;
          }
        }
        next();
      });
    },
    generateBundle() {
      for (const root of roots) {
        if (!existsSync(root)) continue;
        for (const file of filesIn(root)) {
          this.emitFile({ type: "asset", fileName: relative(root, file).split(sep).join("/"), source: readFileSync(file) });
        }
      }
    },
  };
}

/**
 * Build setup for the LabelForge site: one page (index.html at the repo root)
 * that composes the core with both apps.
 *
 * - `base: "./"` makes every URL in the built site relative, so the same build
 *   works at the root of a domain and under a sub-path such as GitHub Pages at
 *   /label-forge/. The page keeps one URL (it does not change its path), so
 *   relative image paths in the task data resolve against the page.
 * - `public/` holds the site's own static files (favicon, touch icon, link
 *   preview image). App 1's `public/` folder, which holds the sample images at
 *   `images/ip-NN-a.svg`, is added at the site root by `extraPublicDirs`, which
 *   is where the task payloads expect it. App 2 has no static files. If another
 *   app gains a `public/` folder, add it to the list.
 * - Vitest reads this file too, so the tests and the build share one setup.
 */
export default defineConfig({
  plugins: [react(), extraPublicDirs(["apps/image-preference/public"])],
  base: "./",
  publicDir: "public",
});
