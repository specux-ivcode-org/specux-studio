## Context

The repository now has a Gradle `frontend` module, but Node package metadata, dependencies, tests, and ESLint configuration are still rooted beside the Gradle project. The frontend Gradle resource task also reads vendor packages from root `node_modules`.

## Goals / Non-Goals

**Goals:**

- Make `frontend/` the sole owner of its npm manifest, lockfile, installed dependencies, tests, and lint configuration.
- Keep npm test and lint workflows available from the repository root through `npm --prefix frontend`.
- Make Gradle package vendor assets from `frontend/node_modules`.
- Exclude Node dependencies, tests, and package/lint configuration from the packaged browser resources.

**Non-Goals:**

- Change package versions or add a frontend bundler.
- Move shared application modules or the SpecUX schema into the frontend directory.
- Change browser or backend runtime behavior.

## Decisions

- Move `package.json`, `package-lock.json`, `test/`, `.eslintrc.json`, and `.eslintignore` into `frontend/`; update test-relative paths to reflect their new location.
- Move the installed root `node_modules` directory to `frontend/node_modules`. Keep it ignored and use the lockfile as the reproducible source of truth for clean installs.
- Keep root `.gitignore` repository-wide; its `node_modules/` rule continues to ignore the module-local install.
- Preserve package scripts and run them from `frontend/`. Repository-level documentation and commands use `npm --prefix frontend`.
- Point the frontend Gradle resource task and vendor checks at its own `node_modules`, so `npm ci --prefix frontend` prepares all dependencies needed by the packaged JAR.
- Exclude `node_modules/`, `test/`, and Node package/lint configuration from the frontend resource copy; only the selected runtime vendor assets are packaged.
- Resolve the shared YAML adapter through the frontend-local YAML dependency in Node, while browsers continue to use the existing import map.

## Risks / Trade-offs

- **Moving test files changes relative imports** → update paths mechanically and run the complete Node suite from the frontend module.
- **Gradle packaging could still reference root dependencies** → verify all vendor inputs resolve under `frontend/node_modules` and rebuild the executable JAR.
- **Module-local development files could leak into the JAR** → exclude dependencies, tests, manifests, and lint config from static resources and inspect the built archive.
- **Shared YAML resolution differs between Node and browsers** → exercise Node tests and verify the browser import-map assets are served by the packaged application.
- **Old root dependencies may remain after the move** → verify root package manifests, test directory, and `node_modules` are absent.

## Migration Plan

1. Move Node manifests, dependencies, tests, and lint files under `frontend/`.
2. Update test imports, npm scripts, Gradle vendor paths, and documentation.
3. Run frontend tests and lint, then build and verify the backend JAR.

## Open Questions

None.
