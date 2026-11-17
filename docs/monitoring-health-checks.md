# Health Check Endpoints

StepUp provides multiple health check endpoints for monitoring system status and dependencies.

## Endpoints

### `GET /api/health` - Comprehensive Health Check (NEW)

**Purpose:** Single endpoint that checks all critical dependencies with detailed metrics.

**Response Format:**
```json
{
  "status": "healthy" | "degraded" | "unhealthy",
  "timestamp": "2026-11-17T09:00:00.000Z",
  "version": "0.0.0",
  "uptime_seconds": 42,
  "checks": {
    "database": {
      "status": "ok",
      "latency_ms": 12
    },
    "supabase_auth": {
      "status": "ok",
      "latency_ms": 45
    },
    "supabase_storage": {
      "status": "ok",
      "latency_ms": 67
    },
    "openai": {
      "status": "ok",
      "latency_ms": 234
    }
  }
}
```

**Status Codes:**
- `200` - System is healthy or degraded (non-critical services failing)
- `503` - System is unhealthy (critical services failing)

**Status Values:**
- `healthy` - All services operational
- `degraded` - OpenAI failing, but critical services (database, Supabase) are up
- `unhealthy` - One or more critical services (database, Supabase auth/storage) are down

**Use Cases:**
- **Uptime Monitoring:** Configure UptimeRobot/Better Stack to monitor this endpoint
- **Load Balancer Health Checks:** Use this as the target for health checks
- **Kubernetes Probes:** Configure liveness/readiness probes
- **Dashboards:** Display system status and latency metrics

**Example Monitoring Configuration (UptimeRobot):**
```
Monitor Type: HTTP(s)
URL: https://stepupapp.co/api/health
Interval: 5 minutes
Success Criteria: Response contains "status":"healthy"
Alert When: Status changes to unhealthy OR 503 response
```

### `GET /api/healthz` - Basic Health Check

**Purpose:** Lightweight check that the API server is running.

**Response:**
```json
{
  "status": "ok"
}
```

**Use Cases:**
- Quick ping to verify server is responsive
- Minimal overhead check

### `GET /api/healthz/db` - Database Connectivity

**Purpose:** Verify Supabase database is reachable.

**Response (Success):**
```json
{
  "status": "ok"
}
```

**Response (Failure):**
```json
{
  "status": "unavailable",
  "message": "השירות מתעורר... נסה שוב בעוד כמה שניות"
}
```

**Status Codes:**
- `200` - Database is reachable
- `503` - Database is unavailable (paused, network issues, etc.)

**Use Cases:**
- Frontend polls this endpoint on the Auth page
- Shows "service is waking up" banner instead of raw errors
- Specific database connectivity verification

### `GET /api/healthz/openai` - AI Service Check

**Purpose:** Verify OpenAI API connectivity and configuration.

**Response (Success):**
```json
{
  "status": "ok",
  "latencyMs": 234,
  "model": "gpt-4o-mini"
}
```

**Response (Not Configured):**
```json
{
  "status": "unavailable",
  "message": "AI_INTEGRATIONS_OPENAI_API_KEY is not set"
}
```

**Response (Failure):**
```json
{
  "status": "unavailable",
  "error": "Connection timeout",
  "latencyMs": 5000,
  "model": "gpt-4o-mini"
}
```

**Status Codes:**
- `200` - OpenAI is configured and reachable
- `503` - OpenAI is not configured or unreachable

**Use Cases:**
- Verify AI features will work before attempting generation
- Monitor OpenAI API availability
- Track AI service latency

## Monitoring Best Practices

### 1. Primary Monitoring
Use `/api/health` as your primary health check endpoint:
- Provides comprehensive view of all dependencies
- Includes latency metrics for performance tracking
- Returns appropriate HTTP status codes for automated alerting

### 2. Alerting Strategy

**Critical Alerts (Immediate Action Required):**
- `/api/health` returns `unhealthy` status
- `/api/health` returns 503
- `/api/healthz/db` returns 503
- Any check has latency > 10 seconds

**Warning Alerts (Monitor, Action Within Hours):**
- `/api/health` returns `degraded` status
- OpenAI check fails consistently
- Database latency > 1 second
- Supabase latency > 2 seconds

**Info Alerts (FYI, No Action Required):**
- OpenAI not configured (expected in development)
- Temporary network blips that self-resolve

### 3. Metrics to Track

From `/api/health`, track these metrics over time:
- `checks.database.latency_ms` - Database query performance
- `checks.supabase_auth.latency_ms` - Authentication service performance
- `checks.supabase_storage.latency_ms` - Storage service performance
- `checks.openai.latency_ms` - AI generation service performance
- `uptime_seconds` - Server uptime (watch for unexpected restarts)

### 4. SLA Tracking

Define your SLA based on health check responses:
- **Uptime SLA:** Percentage of time `/api/health` returns 200
- **Performance SLA:** P95 latency for database checks < 100ms
- **Availability Target:** 99.9% uptime (43.8 minutes downtime per month)

## Testing

### Manual Testing
```bash
# Test comprehensive health check
curl http://localhost:5000/api/health | jq

# Test basic health check
curl http://localhost:5000/api/healthz

# Test database connectivity
curl http://localhost:5000/api/healthz/db

# Test OpenAI connectivity
curl http://localhost:5000/api/healthz/openai
```

### Automated Testing
```bash
# Run health check tests
pnpm --filter @workspace/api-server exec vitest run test/health-comprehensive.test.ts
```

## Troubleshooting

### Health Check Returns 503

**Possible Causes:**
1. **Database connection pool exhausted**
   - Check `pool.totalCount` and `pool.waitingCount`
   - Increase pool size if needed
   - Look for connection leaks

2. **Supabase project paused**
   - Free tier projects pause after inactivity
   - First request wakes up the project (30-60 seconds)
   - Upgrade to paid tier for always-on database

3. **Network connectivity issues**
   - Check firewall rules
   - Verify DNS resolution
   - Test connectivity to Supabase endpoints

4. **OpenAI API down**
   - Check OpenAI status page
   - Verify API key is valid
   - Check rate limits

### High Latency

**Database latency > 1 second:**
- Check for slow queries
- Review connection pool settings
- Consider read replicas for read-heavy workloads

**Supabase latency > 2 seconds:**
- Check Supabase project region (latency to distant regions)
- Review RLS policies (complex policies slow down queries)
- Consider caching layer

**OpenAI latency > 5 seconds:**
- Normal for AI generation (depends on prompt size)
- Consider timeout adjustments for large generations
- Monitor for API throttling

## Next Steps

After implementing comprehensive health checks:

1. **Set up external monitoring** (UptimeRobot, Better Stack)
2. **Add metrics collection** (Prometheus endpoint)
3. **Implement alerting** (Slack, PagerDuty)
4. **Create dashboard** (Grafana, custom admin panel)
5. **Document runbooks** for common failure scenarios

## References

- [Health Check Best Practices](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)
- [Monitoring SaaS Applications](https://sre.google/sre-book/monitoring-distributed-systems/)
- [Supabase Status](https://status.supabase.com/)
- [OpenAI Status](https://status.openai.com/)
