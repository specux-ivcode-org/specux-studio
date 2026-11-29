## ADDED Requirements

### Requirement: The project has frontend and backend Gradle modules
The repository SHALL provide a Gradle multi-project build with modules named `frontend` and `backend`. The backend module SHALL own the Spring Boot application and tests; the frontend module SHALL package the browser application resources needed at runtime.

#### Scenario: Build both modules
- **WHEN** a contributor runs the Gradle wrapper build from the repository root
- **THEN** Gradle builds the frontend and backend modules and runs the backend tests

### Requirement: The executable backend JAR serves the frontend
The backend module SHALL produce a runnable Spring Boot JAR containing the frontend assets, shared browser modules, schema, and required vendor assets on its runtime classpath. The running JAR SHALL serve the application UI and its static resources without requiring a separate frontend server or source-tree path.

#### Scenario: Run the packaged application
- **WHEN** a contributor starts the executable backend JAR
- **THEN** the application serves its UI at `/` and browser assets such as `/app.mjs` and required vendor files from the same origin

### Requirement: Existing frontend checks remain available
The Gradle conversion SHALL preserve the root npm test and lint scripts and their existing dependency manifest.

#### Scenario: Run frontend checks
- **WHEN** a contributor runs the existing npm test or lint script
- **THEN** the corresponding frontend checks remain executable independently of the Gradle build
