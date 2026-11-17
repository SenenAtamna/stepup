import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { generateOpenAPISpec } from "@workspace/api-spec";

const router = Router();

// Generate OpenAPI spec
const openAPISpec = generateOpenAPISpec();

/**
 * Serve OpenAPI specification as JSON.
 * 
 * This endpoint returns the raw OpenAPI 3.1 spec in JSON format.
 * Useful for importing into tools like Postman, Insomnia, etc.
 */
router.get("/openapi.json", (_req, res) => {
  res.json(openAPISpec);
});

/**
 * Serve interactive Swagger UI documentation.
 * 
 * This provides a web-based interface to explore and test the API.
 * Features:
 * - Browse all available endpoints
 * - View request/response schemas
 * - Try out endpoints (with authentication)
 * - View example requests/responses
 * 
 * Access at: http://localhost:5000/api/docs
 * Or production: https://stepupapp.co/api/docs
 */
router.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(openAPISpec, {
    customSiteTitle: "StepUp API Documentation",
    customCss: `
      .swagger-ui .topbar { display: none }
      .swagger-ui .info { margin-top: 20px }
    `,
    customfavIcon: "https://stepupapp.co/favicon.ico",
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
      tryItOutEnabled: true,
    },
  }),
);

export default router;
