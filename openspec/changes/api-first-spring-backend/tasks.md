## 1. Spring Boot Foundation

- [x] 1.1 Add a Java 21 Maven Spring Boot application and build/test configuration.
- [x] 1.2 Serve the existing frontend from the Spring application and verify the editor loads from one local origin.
- [x] 1.3 Add generated OpenAPI metadata, stable local API URL discovery, and documented loopback defaults.

## 2. Project API

- [x] 2.1 Port project discovery, project initialization, schema guidance, and version information to typed API operations.
- [x] 2.2 Port project validation and structured validation findings to the API.
- [x] 2.3 Port HTML and image rendering, including state and annotation options, to the API.
- [x] 2.4 Port file listing, reading, safe saving, YAML operations, and optimistic conflict handling.

## 3. Editor API and Browser Integration

- [x] 3.1 Port editor status/state, selection, annotation, screenshot, browser refresh, and workflow deletion operations.
- [x] 3.2 Update browser requests to use the versioned API while preserving editor behavior and session event delivery.
- [x] 3.3 Verify all API request/response/error contracts are represented in generated OpenAPI.

## 4. Skill and Documentation

- [x] 4.1 Update the SpecUX Skill to discover the local service, fetch generated OpenAPI with `curl`, and invoke documented operations.
- [x] 4.2 Update install, startup, API, and rendering documentation; remove product CLI usage instructions.

## 5. Remove the Node Product Backend

- [x] 5.1 Remove the published SpecUX CLI and obsolete Node server implementation after API parity is verified.
- [x] 5.2 Keep only Node tooling still needed for browser development/tests and verify package installation no longer exposes a SpecUX command.

## 6. End-to-End Verification

- [x] 6.1 Add focused Java API, validation, filesystem confinement, and OpenAPI contract tests.
- [x] 6.2 Run Java build/tests and the existing browser test suite; resolve regressions before completing the migration.
