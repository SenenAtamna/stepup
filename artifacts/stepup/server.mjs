import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const artifactRoot = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(artifactRoot, "dist", "public");
const port = Number(process.env.PORT || 4173);

const exactClientOnlyRoutes = new Set([
  "/auth",
  "/dashboard",
  "/organization",
  "/organizations",
  "/organization-document-download",
  "/admin",
  "/helpers",
  "/calendar",
  "/shared-with-me",
  "/document-download",
  "/child-share",
  "/report-share",
  "/templates",
  // Email links open this public client-side page directly, outside auth guards.
  "/email-unsubscribe",
  "/admin/users",
  "/admin/organizations",
  "/admin/billing",
  "/admin/messages",
  "/admin/audit",
  "/admin/alerts",
  "/admin/pricing-calculator",
  "/admin/settings",
]);

const parameterizedClientOnlyRoutes = [
  /^\/child\/[^/]+$/,
  /^\/child\/[^/]+\/preparation\/[^/]+\/worksheet$/,
  /^\/private-ecological\/[^/]+$/,
  /^\/organization\/(?!child$)[^/]+$/,
  /^\/organization\/[^/]+\/child\/[^/]+$/,
  /^\/organization\/child\/[^/]+$/,
  /^\/shared-with-me\/[^/]+$/,
];

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml; charset=utf-8",
};

export function isClientOnlyRoute(pathname) {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return (
    exactClientOnlyRoutes.has(normalized) ||
    parameterizedClientOnlyRoutes.some((pattern) => pattern.test(normalized))
  );
}

function addNoIndex(html) {
  const noIndex = '<meta name="robots" content="noindex,nofollow" />';
  const withRobots = html.replace(
    /<meta name="robots" content="[^"]*" \/>/,
    noIndex,
  );
  return withRobots.replace(
    /<!-- public-content:start -->[\s\S]*?<!-- public-content:end -->/,
    "",
  );
}

async function existingFile(relativePath) {
  const resolved = path.resolve(publicRoot, relativePath);
  if (resolved !== publicRoot && !resolved.startsWith(`${publicRoot}${path.sep}`)) {
    return null;
  }
  try {
    const details = await stat(resolved);
    return details.isFile() ? resolved : null;
  } catch {
    return null;
  }
}

async function htmlForRoute(pathname) {
  if (pathname === "/" || pathname === "") {
    return existingFile("index.html");
  }
  for (const route of ["join", "privacy", "pricing", "install"]) {
    if (pathname === `/${route}` || pathname === `/${route}/`) {
      return existingFile(`${route}/index.html`);
    }
  }
  if (isClientOnlyRoute(pathname)) {
    return existingFile("index.html");
  }
  return null;
}

async function resolveRequest(pathname) {
  const htmlPath = await htmlForRoute(pathname);
  if (htmlPath) {
    return { filePath: htmlPath, noIndex: isClientOnlyRoute(pathname) };
  }

  const relativePath = pathname.replace(/^\/+/, "");
  const filePath = await existingFile(relativePath);
  return filePath ? { filePath, noIndex: false } : null;
}

export function createStepUpServer() {
  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(
        new URL(request.url || "/", "http://localhost").pathname,
      );
    } catch {
      response.writeHead(400);
      response.end("Bad Request");
      return;
    }

    const resolved = await resolveRequest(pathname);
    if (!resolved) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end(request.method === "HEAD" ? undefined : "Not Found");
      return;
    }

    let body = await readFile(resolved.filePath);
    const extension = path.extname(resolved.filePath).toLowerCase();
    if (resolved.noIndex && extension === ".html") {
      body = Buffer.from(addNoIndex(body.toString("utf8")));
    }

    response.writeHead(200, {
      "Content-Type": contentTypes[extension] || "application/octet-stream",
      "Content-Length": body.byteLength,
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createStepUpServer().listen(port, "0.0.0.0", () => {
    console.log(`StepUp production server listening on ${port}`);
  });
}