/**
 * OpenAPI 3.1 specification generator for StepUp API.
 * 
 * This module generates an OpenAPI spec from the existing Zod schemas
 * in @workspace/api-zod.
 * 
 * Usage:
 *   import { generateOpenAPISpec } from "@workspace/api-spec";
 *   const spec = generateOpenAPISpec();
 */

import type { OpenAPIObject, InfoObject, ServerObject, PathsObject, PathItemObject, OperationObject } from "openapi3-ts/oas31";

/**
 * Generate OpenAPI 3.1 specification.
 */
export function generateOpenAPISpec(): OpenAPIObject {
  const info: InfoObject = {
    title: "StepUp API",
    version: "1.0.0",
    description: `
# StepUp API Documentation

StepUp is a Hebrew-language SaaS platform for therapists and educators managing 
pediatric patients, treatment plans (IEPs/תל"א), reports, and session preparation 
with AI-assisted document generation.

## Authentication

All authenticated endpoints require a Bearer token in the Authorization header:

\`\`\`
Authorization: Bearer <supabase-jwt-token>
\`\`\`

Obtain the JWT token by authenticating with Supabase Auth.

## Rate Limiting

- Public endpoints: 100 requests per minute
- Authenticated endpoints: 500 requests per minute
- Admin endpoints: No limit

## Error Responses

All error responses follow this format:

\`\`\`json
{
  "error": "Human-readable error message (Hebrew)",
  "code": "machine_readable_code",
  "details": {} // Optional additional context
}
\`\`\`

## Status Codes

- \`200\` - Success
- \`400\` - Bad Request (validation error)
- \`401\` - Unauthorized (missing or invalid token)
- \`403\` - Forbidden (insufficient permissions)
- \`404\` - Not Found
- \`429\` - Rate Limit Exceeded
- \`503\` - Service Unavailable (database waking up)
    `,
    contact: {
      name: "StepUp Support",
      email: "senenatamnii@gmail.com",
      url: "https://stepupapp.co",
    },
    license: {
      name: "MIT",
      url: "https://opensource.org/licenses/MIT",
    },
  };

  const servers: ServerObject[] = [
    {
      url: "https://stepupapp.co/api",
      description: "Production server",
    },
    {
      url: "http://localhost:5000/api",
      description: "Development server",
    },
  ];

  const paths: PathsObject = {
    "/health": {
      get: {
        summary: "Comprehensive health check",
        description: "Returns health status of all dependencies with latency metrics",
        operationId: "getHealth",
        tags: ["Monitoring"],
        responses: {
          "200": {
            description: "System is healthy or degraded",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: {
                      type: "string",
                      enum: ["healthy", "degraded", "unhealthy"],
                      description: "Overall system health status",
                    },
                    timestamp: {
                      type: "string",
                      format: "date-time",
                      example: "2026-11-17T09:00:00.000Z",
                    },
                    version: {
                      type: "string",
                      example: "0.0.0",
                    },
                    uptime_seconds: {
                      type: "number",
                      example: 42,
                    },
                    checks: {
                      type: "object",
                      properties: {
                        database: {
                          $ref: "#/components/schemas/HealthCheck",
                        },
                        supabase_auth: {
                          $ref: "#/components/schemas/HealthCheck",
                        },
                        supabase_storage: {
                          $ref: "#/components/schemas/HealthCheck",
                        },
                        openai: {
                          $ref: "#/components/schemas/HealthCheck",
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          "503": {
            description: "System is unhealthy (critical services down)",
          },
        },
      },
    },
    "/healthz": {
      get: {
        summary: "Basic health check",
        description: "Lightweight check that the API server is running",
        operationId: "getHealthz",
        tags: ["Monitoring"],
        responses: {
          "200": {
            description: "Server is running",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: {
                      type: "string",
                      enum: ["ok"],
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/metrics": {
      get: {
        summary: "Prometheus metrics",
        description: "Returns metrics in Prometheus exposition format",
        operationId: "getMetrics",
        tags: ["Monitoring"],
        responses: {
          "200": {
            description: "Prometheus metrics",
            content: {
              "text/plain": {
                schema: {
                  type: "string",
                  example: "# HELP stepup_http_requests_total Total number of HTTP requests\n# TYPE stepup_http_requests_total counter\nstepup_http_requests_total{method=\"GET\",route=\"/health\",status_code=\"200\"} 42",
                },
              },
            },
          },
        },
      },
    },
    "/join-request": {
      post: {
        summary: "Create therapist account",
        description: "Public endpoint to create a new therapist account (sign up)",
        operationId: "createJoinRequest",
        tags: ["Authentication"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password", "full_name", "profession"],
                properties: {
                  email: {
                    type: "string",
                    format: "email",
                    example: "therapist@example.com",
                  },
                  password: {
                    type: "string",
                    minLength: 8,
                    example: "SecurePassword123!",
                  },
                  full_name: {
                    type: "string",
                    example: "שרה כהן",
                  },
                  profession: {
                    type: "string",
                    enum: [
                      "speech_language_pathologist",
                      "occupational_therapist",
                      "physical_therapist",
                      "behavior_analyst",
                      "emotional_therapist",
                      "class_teacher",
                      "generic",
                    ],
                    example: "speech_language_pathologist",
                  },
                  phone: {
                    type: "string",
                    example: "050-1234567",
                  },
                },
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Account created successfully",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    user_id: {
                      type: "string",
                      format: "uuid",
                    },
                    email: {
                      type: "string",
                    },
                  },
                },
              },
            },
          },
          "400": {
            $ref: "#/components/responses/ValidationError",
          },
          "429": {
            $ref: "#/components/responses/RateLimitError",
          },
        },
      },
    },
  };

  const spec: OpenAPIObject = {
    openapi: "3.1.0",
    info,
    servers,
    paths,
    components: {
      schemas: {
        HealthCheck: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["ok", "error"],
            },
            latency_ms: {
              type: "number",
              example: 12,
            },
            error: {
              type: "string",
              example: "Connection timeout",
            },
          },
        },
        Error: {
          type: "object",
          required: ["error", "code"],
          properties: {
            error: {
              type: "string",
              description: "Human-readable error message (Hebrew)",
              example: "שדות חסרים או לא תקינים",
            },
            code: {
              type: "string",
              description: "Machine-readable error code",
              example: "validation_error",
            },
            details: {
              type: "object",
              description: "Additional error context",
              additionalProperties: true,
            },
          },
        },
      },
      responses: {
        ValidationError: {
          description: "Validation error",
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/Error",
              },
              example: {
                error: "שדות חסרים או לא תקינים",
                code: "validation_error",
                details: {
                  field: "email",
                  message: "כתובת אימייל לא תקינה",
                },
              },
            },
          },
        },
        UnauthorizedError: {
          description: "Unauthorized",
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/Error",
              },
              example: {
                error: "נדרשת הזדהות",
                code: "unauthorized",
              },
            },
          },
        },
        ForbiddenError: {
          description: "Forbidden",
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/Error",
              },
              example: {
                error: "אין לך הרשאה לבצע פעולה זו",
                code: "forbidden",
              },
            },
          },
        },
        NotFoundError: {
          description: "Not found",
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/Error",
              },
              example: {
                error: "הרשומה לא נמצאה",
                code: "not_found",
              },
            },
          },
        },
        RateLimitError: {
          description: "Rate limit exceeded",
          content: {
            "application/json": {
              schema: {
                allOf: [
                  { $ref: "#/components/schemas/Error" },
                  {
                    type: "object",
                    properties: {
                      retry_after_seconds: {
                        type: "number",
                        example: 60,
                      },
                    },
                  },
                ],
              },
              example: {
                error: "חרגת ממספר הבקשות המותר",
                code: "rate_limit_exceeded",
                retry_after_seconds: 60,
              },
            },
          },
        },
        ServiceUnavailableError: {
          description: "Service unavailable",
          content: {
            "application/json": {
              schema: {
                $ref: "#/components/schemas/Error",
              },
              example: {
                error: "השירות בתהליך עדכון",
                code: "db_unavailable",
              },
            },
          },
        },
      },
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Supabase JWT token obtained from authentication",
        },
      },
    },
    security: [
      {
        BearerAuth: [],
      },
    ],
    tags: [
      {
        name: "Authentication",
        description: "User authentication and account management",
      },
      {
        name: "Monitoring",
        description: "Health checks and metrics",
      },
      {
        name: "Children",
        description: "Child profile management",
      },
      {
        name: "Sessions",
        description: "Therapy session logging",
      },
      {
        name: "Documents",
        description: "IEP and report generation",
      },
      {
        name: "AI",
        description: "AI-assisted content generation",
      },
      {
        name: "Admin",
        description: "Administrative operations (requires admin role)",
      },
    ],
  };

  return spec;
}

/**
 * Convert OpenAPI spec to JSON string.
 */
export function serializeOpenAPISpec(spec: OpenAPIObject): string {
  return JSON.stringify(spec, null, 2);
}
