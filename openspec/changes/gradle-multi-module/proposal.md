## Why

The Spring backend and browser frontend currently rely on separate Maven and npm build paths. A Gradle multi-project build will make the frontend/backend relationship explicit and produce one runnable Spring Boot JAR that serves the frontend assets.

## What Changes

- Replace the Maven build with a Gradle multi-project build containing `frontend` and `backend`.
- Package the frontend, shared browser modules, schema, and required vendor assets as resources available to the backend.
- Produce a runnable Spring Boot JAR that serves the frontend and API from the same application.
- Add the Gradle wrapper and update build and run documentation while retaining the existing npm test and lint workflows.

## Capabilities

### New Capabilities

- `gradle-build`: Defines the two-module Gradle build and the runnable backend JAR's frontend-serving contract.

### Modified Capabilities

## Impact

- Replaces the `backend-spring` Maven build configuration with Gradle configuration.
- Adds Gradle root, frontend-module, and backend-module build files and wrapper files.
- Updates startup and development documentation; the HTTP API and frontend behavior remain unchanged.
