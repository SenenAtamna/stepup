import { Router } from "express";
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
router.get("/metrics", async (_req, res) => {
  try {
    res.set("Content-Type", register.contentType);
    const metrics = await register.metrics();
    res.send(metrics);
  } catch (error) {
    res.status(500).json({ error: "Failed to collect metrics" });
  }
});

export default router;
