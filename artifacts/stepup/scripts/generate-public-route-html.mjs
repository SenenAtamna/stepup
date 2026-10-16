import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

const artifactRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(artifactRoot, "dist", "public");
const template = await readFile(path.join(outputRoot, "index.html"), "utf8");
const contentPattern = /<!-- public-content:start -->[\s\S]*?<!-- public-content:end -->/;
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Vite transforms the same TSX components and workspace catalog used by the client.
// Middleware mode opens no listening port and does not need auth or API credentials.
const renderer = await createServer({
  configFile: false,
  root: artifactRoot,
  plugins: [react()],
  resolve: {
    alias: { "@": path.join(artifactRoot, "src") },
    dedupe: ["react", "react-dom"],
  },
  server: { middlewareMode: true, watch: null },
  appType: "custom",
});

try {
  const { publicRoutes, renderPublicRoute } = await renderer.ssrLoadModule("/src/public-render.tsx");
  for (const route of publicRoutes) {
    const url = `https://stepupapp.co${route.path === "/" ? "/" : route.path}`;
    const replacements = [
      [/<title>[^<]*<\/title>/, `<title>${escape(route.title)}</title>`],
      [/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`],
      [/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`],
      ...["og:title", "twitter:title", "og:description", "twitter:description", "description"].map((key) => [
        new RegExp(`<meta (?:property|name)="${key}" content="[^"]*" />`),
        `<meta ${key.startsWith("og:") ? "property" : "name"}="${key}" content="${escape(key.endsWith("title") ? route.title : route.description)}" />`,
      ]),
      [contentPattern, `<!-- public-content:start -->${renderPublicRoute(route.path)}<!-- public-content:end -->`],
    ];
    let html = template;
    for (const [pattern, replacement] of replacements) {
      if (!pattern.test(html)) throw new Error(`Unable to generate ${route.path}: missing ${pattern}`);
      html = html.replace(pattern, () => replacement);
    }
    const output = path.join(outputRoot, route.path.slice(1));
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, "index.html"), html);
  }
} finally {
  await renderer.close();
}
