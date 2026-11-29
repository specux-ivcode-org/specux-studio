## Context

The Spring Boot project currently lives in `backend-spring` and uses Maven. Its resource configuration copies the browser app, shared modules, schema, and selected packages from root `node_modules` into the backend JAR. The frontend itself remains a static browser app with root-level npm scripts for tests and linting.

## Goals / Non-Goals

**Goals:**

- Make the Gradle build expose exactly two modules: `frontend` and `backend`.
- Keep the existing browser sources and npm workflows while making frontend packaging an explicit Gradle module.
- Produce a runnable Spring Boot JAR that serves the frontend and API from one application.
- Provide a Gradle wrapper so builds use a consistent Gradle version.

**Non-Goals:**

- Rewrite or bundle the browser application with a new JavaScript build system.
- Change API routes, frontend behavior, or the existing npm test and lint commands.
- Remove Node/npm; npm remains responsible for frontend dependencies and browser tests.

## Decisions

- Use a root Gradle multi-project build with `:frontend` and `:backend`. The modules are separate Gradle projects, with the existing browser source tree retained under `frontend/` and the Spring source moved to `backend/`.
- Make `:frontend` a resource-only Java library. Its JAR contains browser files under `static/`, shared modules under `static/shared/`, the schema under `specux-schema/`, and the same selected vendor dependencies currently copied by Maven.
- Make `:backend` a Spring Boot project and depend on `:frontend`. The frontend JAR is included in the executable Boot JAR's runtime classpath, allowing Spring's static resource handler to serve the frontend without an external directory.
- Keep npm metadata and test/lint scripts at the repository root. Gradle packaging consumes the installed vendor dependencies and reports a clear failure if they are missing; documentation directs contributors to run `npm ci` first.
- Pin the Gradle wrapper to a Gradle 8 release compatible with the existing Java 21 and Spring Boot 3.5 build.
- Remove the Maven POM after the Gradle build and executable JAR have been verified.

## Risks / Trade-offs

- **Spring may not resolve static resources inside the frontend project's nested JAR as expected** → verify the packaged JAR by starting it and requesting `/`, `/app.mjs`, and a vendored asset; if needed, flatten frontend resources into the backend JAR during `processResources` while retaining the two-module dependency.
- **Packaging depends on installed npm packages** → check required vendor paths during the frontend resource task and document `npm ci` as the prerequisite.
- **Moving backend sources can leave stale Maven output** → keep generated output out of source control and verify the Gradle build from the new backend source tree.

## Migration Plan

1. Add the Gradle root project, wrapper, and frontend/backend module configuration.
2. Move the Spring source and tests into `backend/`; stage frontend resources from their existing locations.
3. Build and test both modules, then run the executable Boot JAR and verify its frontend and API routes.
4. Update repository documentation and remove the Maven build configuration.

## Open Questions

None.
