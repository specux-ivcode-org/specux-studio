## Why

The Gradle build now has a dedicated frontend module, but npm manifests, dependencies, tests, and lint configuration still live at the repository root. Moving Node tooling under `frontend/` makes the module boundary complete and keeps frontend dependency installation and checks scoped to the frontend.

## What Changes

- Move the npm package manifest and lockfile, installed `node_modules`, Node tests, and ESLint configuration into `frontend/`.
- Update npm scripts and test imports to run from the frontend module.
- Update Gradle resource staging and project documentation to use frontend-local dependencies and commands.

## Capabilities

### New Capabilities

- `frontend-node-tooling`: Defines frontend ownership of Node package management, dependencies, tests, and linting.

### Modified Capabilities

## Impact

- Relocates root-level Node files and the `test/` directory into `frontend/`.
- Updates `frontend/build.gradle`, README, and local API setup instructions.
- Leaves the two Gradle modules, API, and browser behavior unchanged.
