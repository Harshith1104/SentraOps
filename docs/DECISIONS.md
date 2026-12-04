# Architectural decisions

- Keep REST and tenant policy in an Express modular monolith. Use BullMQ for work that needs durable retries and a separate Python process for evidence analysis.
- Persist operational observations in MongoDB with explicit tenant, application and service identifiers. Dashboards query observations and expose their sampling scope.
- Use deterministic evidence analysis by default. Enable a configured model through the same schema and citation checks.
- Keep browser traffic same-origin through the Vite proxy in development and the web reverse proxy in Compose.
