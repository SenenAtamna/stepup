import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { register } from "../lib/metrics";

const router = Router();

/**
 * Prometheus metrics endpoint.
 * 
 * Returns metrics in Prometheus exposition format.
 * 
 * Security: This endpoint should be protected in production:
 * - Use API key authentication
 * - Limit to internal network
 * - Rate limit to prevent abuse
 * 
 * Example usage with Prometheus:
 * ```yaml
 * scrape_configs:
 *   - job_name: 'stepup-api'
 *     static_configs:
 *       - targets: ['stepupapp.co']
 *     metrics_path: '/api/metrics'
 *     scheme: 'https'
 * ```
 */
router.get("/metrics", async (req, res) => {
  const expectedToken = process.env.METRICS_BEARER_TOKEN?.trim();
  if (!expectedToken) {
    return res
      .status(401)
      .set("WWW-Authenticate", "Bearer")
      .json({ error: "נדרשת הרשאה לצפייה במדדים." });
  }

  const authorization = req.get("authorization") ?? "";
  const suppliedToken = /^Bearer\s+(.+)$/i.exec(authorization)?.[1] ?? "";
  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(suppliedToken);
  const isAuthorized =
    expected.length === supplied.length &&
    timingSafeEqual(expected, supplied);

  if (!isAuthorized) {
    return res
      .status(401)
      .set("WWW-Authenticate", "Bearer")
      .json({ error: "נדרשת הרשאה לצפייה במדדים." });
  }

  try {
    res.set("Content-Type", register.contentType);
    const metrics = await register.metrics();
    return res.send(metrics);
  } catch (error) {
    return res.status(500).json({ error: "Failed to collect metrics" });
  }
});

export default router;
