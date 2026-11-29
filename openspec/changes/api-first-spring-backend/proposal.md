## Why

SpecUX's current Node CLI and editor server divide useful operations between shell commands and undocumented HTTP routes. A local, API-first Spring Boot backend with a generated OpenAPI contract lets the SpecUX Skill discover and call supported operations with `curl`, while the backend can evolve without maintaining a separate API description.

## What Changes

- Replace the Node backend and CLI with a Spring Boot application that serves the editor and its project operations over HTTP.
- Expose the supported project, schema, validation, rendering, editor-state, persistence, annotation, and refresh operations through a documented REST API.
- Generate the OpenAPI document from the Spring API implementation so operation definitions and request/response types remain in sync with backend changes.
- Update the SpecUX Skill and project setup guidance to discover the local API contract and call operations with `curl`.
- Remove CLI-specific commands and packaging; starting the local application remains a separate runtime concern.
- Keep the service local-only by default and preserve existing project file validation, safe writes, editor behavior, and error reporting.

## Capabilities

### New Capabilities

- `specux-api`: Discoverable local HTTP API for SpecUX project and editor operations, with an implementation-generated OpenAPI contract.

### Modified Capabilities

None.

## Impact

- Replaces `backend/` Node server and CLI runtime with a Spring Boot application and build configuration.
- Changes API implementation and adds generated OpenAPI documentation; updates browser API integration, Skill instructions, README, and CLI documentation.
- Requires a supported Java runtime/build setup and an HTTP client (`curl`) for Skill-driven API use.
- Must preserve local project filesystem boundaries and bind to loopback by default.
