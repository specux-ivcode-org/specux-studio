## 1. Move Node tooling

- [x] 1.1 Move npm manifests, installed dependencies, tests, and ESLint configuration into `frontend/`.
- [x] 1.2 Update test imports and npm scripts for the new frontend-relative layout.

## 2. Integrate and document

- [x] 2.1 Update Gradle vendor paths and dependency checks to use `frontend/node_modules`.
- [x] 2.2 Update README and API setup commands to use the frontend package.

## 3. Verify

- [x] 3.1 Run npm tests and lint from the frontend module and repository root.
- [x] 3.2 Build the Gradle project and verify the packaged JAR still serves the frontend.
