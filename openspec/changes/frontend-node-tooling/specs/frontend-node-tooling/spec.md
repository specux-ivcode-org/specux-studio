## ADDED Requirements

### Requirement: The frontend module owns Node tooling
The repository SHALL keep the frontend package manifest, lockfile, Node dependencies, tests, and lint configuration under `frontend/`. Repository-level npm commands SHALL target that module without requiring Node package artifacts at the repository root.

#### Scenario: Install frontend dependencies from the repository root
- **WHEN** a contributor runs `npm --prefix frontend ci`
- **THEN** npm installs the locked dependencies under `frontend/node_modules`

#### Scenario: Run frontend checks from the repository root
- **WHEN** a contributor runs the frontend test or lint script through `npm --prefix frontend`
- **THEN** the scripts execute using the frontend module's files and dependencies

### Requirement: Gradle packages frontend-local vendor assets
The frontend Gradle module SHALL source required browser vendor assets from `frontend/node_modules` and SHALL fail with an actionable message when those dependencies have not been installed.

#### Scenario: Build frontend resources after dependency installation
- **WHEN** a contributor runs the Gradle build after `npm ci --prefix frontend`
- **THEN** the frontend module packages the vendor assets required by the backend JAR

#### Scenario: Build without installed Node dependencies
- **WHEN** required vendor assets are absent from `frontend/node_modules`
- **THEN** the frontend resource task fails and directs the contributor to install the frontend dependencies

#### Scenario: Package the frontend runtime
- **WHEN** the backend JAR is built
- **THEN** it includes the required runtime vendor assets without packaging `node_modules`, tests, npm manifests, or lint configuration
