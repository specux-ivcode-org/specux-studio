## Context

The current application is a Node.js HTTP server with a browser frontend, a separate `specux` CLI, and additional operations implemented only as CLI commands. The server exposes an undocumented set of JSON endpoints. The SpecUX Skill currently instructs users and agents to invoke the CLI, so API changes and available operations are not self-discoverable.

The requested direction is a local HTTP API implemented by Spring Boot. The Skill will use `curl` to retrieve the generated OpenAPI contract and call operations directly. No MCP integration or product CLI is part of this design.

## Goals / Non-Goals

**Goals:**

- Make a Spring Boot service the single backend for the browser editor and Skill-driven project operations.
- Generate OpenAPI from the API implementation and typed request/response models.
- Expose the useful behavior currently split across the Node API and CLI, including project initialization, schema guidance, validation, rendering, editor state, annotations, refresh, and safe project file operations.
- Bind to loopback by default and preserve project-root confinement, validation, conflict detection, and current editor behavior.
- Document a simple Skill flow: discover the local API URL, fetch its OpenAPI document, then use `curl` for the required operation.
- Remove the `specux` product CLI and migrate its documentation and Skill instructions to HTTP operations.

**Non-Goals:**

- Add MCP, an API client generator, or a separately maintained OpenAPI file.
- Make this a remotely hosted multi-user service or introduce authentication/accounts.
- Rewrite the browser UI in Java.
- Change SpecUX artifact semantics or redesign editor workflows as part of the backend migration.

## Decisions

1. **Spring Boot REST API with implementation-generated OpenAPI.** Use Spring MVC controllers, typed DTOs, and Springdoc OpenAPI. The OpenAPI document is generated from code and served by the running application. This avoids a hand-maintained API contract while allowing the Skill to discover operations at runtime. A handwritten OpenAPI file or a separate MCP server would create an additional integration surface without serving the local `curl` workflow.

2. **The API is the only product operation interface.** Migrate current server routes and CLI-only operations into HTTP endpoints. The browser and Skill call the same service; remove the `specux` executable and CLI command groups after parity is verified. Developer build/test tooling may remain, but it is not a user-facing SpecUX command interface.

3. **Serve the existing frontend from the Spring Boot application.** Keep browser modules and their domain-specific boundaries in JavaScript. Package or map these static assets into the application so one local service owns the browser UI and API origin, avoiding cross-origin configuration.

4. **Version the operation API and document explicit schemas.** Put project and editor operations under `/api/v1`. Keep OpenAPI metadata and descriptions useful to an agent, including operation purpose, required project context, side effects, response shapes, and error responses. Serve the generated contract at Springdoc's `/v3/api-docs` endpoint.

5. **Use a configured local project root, not caller-controlled filesystem paths.** Resolve the active project from application configuration; project inspection and initialization do not accept filesystem paths. All project file reads and writes remain confined to that root, and mutating requests preserve validation and optimistic conflict checks. Bind the server to `127.0.0.1` by default.

6. **Keep the HTTP service launch separate from domain operations.** Starting the Spring application is runtime/developer setup; once running, the Skill performs work only through documented API requests. The old CLI must not remain a hidden prerequisite for API operations.

7. **Choose Java 21 and Maven as the initial build baseline.** Use a supported Spring Boot release compatible with Java 21 and Springdoc's matching starter. This aligns with a current LTS Java runtime and keeps the initial build conventional; exact dependency versions are selected in the build manifest and validated together.

## Risks / Trade-offs

- **[The migration duplicates or subtly changes Node validation and file-safety behavior] →** Port around existing behavioral tests and add Java tests for validation, path confinement, safe writes, and conflicts before removing Node implementations.
- **[A Skill can misuse a mutating operation after discovering it] →** Give OpenAPI operations precise side-effect descriptions, constrain the service to loopback and one configured project root, validate all inputs, and preserve explicit conflict/error responses.
- **[Local API reachability differs across agent environments] →** Document that `curl` must run in an environment able to reach the local service and verify the actual editor/API URL before Skill operations.
- **[Image rendering still needs a browser runtime] →** Keep renderer invocation behind an API operation and report unavailable browser/runtime dependencies as explicit errors; do not silently substitute HTML for requested image output.
- **[No Java/Maven toolchain is installed in the current environment] →** Establish the Java 21/Maven toolchain before implementation verification; do not claim a successful build until it runs in an equipped environment.
- **[Removing the CLI breaks existing Skill instructions and users] →** Update Skills and documentation in the same migration and provide equivalent API operations before deleting the executable.

## Migration Plan

1. Add the Spring Boot application, generated OpenAPI, API DTOs, and tests while retaining the existing backend temporarily for behavioral comparison.
2. Implement API parity for current HTTP endpoints and CLI-only operations; update the browser to use the versioned API.
3. Update the SpecUX Skill and documentation to discover `/v3/api-docs` and call the local API with `curl`.
4. Verify API contract, frontend workflows, renderer behavior, file safety, and Skill examples.
5. Remove the Node product server/CLI and obsolete command documentation, keeping only justified frontend test/build tooling.
6. Run validation in a Java 21/Maven environment and document how the local application is launched and where its API is available.

Rollback during development is a source-control revert before the Node backend is removed. After removal, rollback requires restoring the prior backend and its Skill/docs together; do not maintain two production operation surfaces indefinitely.

## Open Questions

- Which host application is responsible for launching the local Spring Boot service for end users? The API operations themselves must not require a separate SpecUX CLI.
- Which browser runtime and packaging approach will be used for image rendering in the target Java installation?
