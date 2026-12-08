# Coding guidelines

## Workflow

1. Read the task, relevant files, and phase documentation. Trace the existing request flow and search for reusable implementations before proposing changes.
2. Explain the objective, the affected layers, and why each new file, dependency, or pattern is needed. Describe trade-offs that affect the design. Wait for approval where the task requires it.
3. Implement one task at a time. Keep the change within the current phase and use the application's normal entry points.
4. Run the relevant build, type checks, and tests. Cover the important success and failure paths. Report actual results and provide commands to reproduce them. Update affected documentation and phase progress. Wait for confirmation before starting the next task.

## Clean, scalable NestJS code

- Keep controllers thin. Use DTOs and the global validation pipe at the request boundary. Put business rules in services and database queries in repositories. Use Nest dependency injection to wire modules and providers.
- Use strict TypeScript, descriptive names, and explicit types at module boundaries. Keep functions focused and make data flow easy to trace.
- Reuse existing functions and providers first. Centralize a rule when several callers need the same behavior, such as HTTP response formatting, exception handling, or environment validation. Keep domain-specific logic in its owning module. Introduce helpers when they simplify callers and give the rule a clear home.
- Optimize database access first. Select the fields you need, paginate lists, and batch related queries to avoid a query per row. Use indexes to support actual query patterns. Measure hot paths before adding caching or other infrastructure.
- Use database constraints and transactions to protect critical invariants. Make operations safe to retry where duplicate requests are possible. Keep module boundaries clear and add infrastructure when the current phase has a concrete need for it.

## Centralized JSON API responses

Use the same four top-level fields for JSON API successes and errors. Preserve the exact spelling `statuscode`.

| Field | Contract |
| --- | --- |
| `status` | Boolean. `true` for success and `false` for an error. |
| `statuscode` | Number matching the actual HTTP status code. |
| `message` | String that briefly describes the outcome. |
| `data` | Object. Put resources or named values inside it, use `data.items` for lists, and use `{}` when there is no payload. |

```json
{
  "status": true,
  "statuscode": 200,
  "message": "Service is healthy",
  "data": { "database": "up" }
}
```

```json
{
  "status": false,
  "statuscode": 503,
  "message": "Service is unavailable",
  "data": { "code": "DATABASE_UNAVAILABLE" }
}
```

- Define the response types and a shared formatter in `src/common/responses`. Apply the formatter through the global success interceptor and exception filter. Controllers return payloads and services return domain values or raise errors.
- Put machine-readable error codes in `data.code` and safe field-level validation details in `data.details` when applicable. Log unexpected errors server-side and keep their client responses generic.
- Keep Swagger response schemas and tests aligned with the runtime contract. Leave HTTP responses that require an empty body, such as `204`, bodyless.
