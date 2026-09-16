import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const artifactRoot = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(artifactRoot, "dist", "public");
const basePath = "/stepup-school-clinic";
const productionOrigin = "https://stepupapp.co";
const port = Number(process.env.PORT || 24139);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

function replaceMeta(html, selector, value) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(<meta ${escapedSelector} content=")[^"]*(" \\/>)`);
  return html.replace(pattern, `$1${value}$2`);
}

export function joinMetadataHtml(html, encodedCode) {
  const joinUrl = `${productionOrigin}${basePath}/join/${encodedCode}`;
  const title = "הצטרפות למרחב ארגוני | StepUp";
  const description =
    "הוזמנתם להצטרף למרחב ארגוני ב-StepUp ולעבוד יחד עם הצוות הטיפולי בניהול ילדים, מטרות, מפגשים ומעקב התקדמות.";

  let result = [
    [`<title>מרחב ארגוני לבתי ספר וקליניקות | StepUp</title>`, `<title>${title}</title>`],
    [
      `<link rel="canonical" href="${productionOrigin}${basePath}/" />`,
      `<link rel="canonical" href="${joinUrl}" />`,
    ],
  ]
    .reduce((current, [from, to]) => current.replace(from, to), html);
  result = replaceMeta(result, 'name="robots"', "index, follow");
  result = replaceMeta(result, 'name="description"', description);
  result = replaceMeta(result, 'property="og:url"', joinUrl);
  result = replaceMeta(result, 'property="og:title"', title);
  result = replaceMeta(result, 'property="og:description"', description);
  result = replaceMeta(result, 'name="twitter:title"', title);
  result = replaceMeta(result, 'name="twitter:description"', description);
  return result;
}

async function existingFile(relativePath) {
  const resolved = path.resolve(publicRoot, relativePath);
  if (resolved !== publicRoot && !resolved.startsWith(`${publicRoot}${path.sep}`)) {
    return null;
  }
  try {
    return (await stat(resolved)).isFile() ? resolved : null;
  } catch {
    return null;
  }
}

export function createSchoolClinicServer() {
  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }

    let pathname;
    try {
      pathname = new URL(request.url || "/", "http://localhost").pathname;
    } catch {
      response.writeHead(400);
      response.end("Bad Request");
      return;
    }

    const artifactPath = pathname === basePath
      ? "/"
      : pathname.startsWith(`${basePath}/`)
        ? pathname.slice(basePath.length)
        : pathname;
    const assetPath = artifactPath.replace(/^\/+/, "");
    const staticFile = assetPath ? await existingFile(assetPath) : null;
    const filePath = staticFile || await existingFile("index.html");

    if (!filePath) {
      response.writeHead(404);
      response.end("Not Found");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    let body = await readFile(filePath);
    const joinMatch = artifactPath.match(/^\/join\/([^/?#]+)\/?$/);
    if (extension === ".html" && joinMatch) {
      body = Buffer.from(joinMetadataHtml(body.toString("utf8"), joinMatch[1]));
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
  createSchoolClinicServer().listen(port, "0.0.0.0", () => {
    console.log(`StepUp School Clinic production server listening on ${port}`);
  });
}