## 1. Gradle project structure

- [x] 1.1 Add the root Gradle settings and wrapper with exactly `frontend` and `backend` modules.
- [x] 1.2 Configure the frontend module to package browser, shared, schema, and required vendor resources.
- [x] 1.3 Move the Spring application and tests into the backend module and configure its Spring Boot plugins and dependencies.

## 2. Executable artifact

- [x] 2.1 Make the backend depend on the frontend module so its executable Boot JAR contains all runtime UI assets.
- [x] 2.2 Build and run the JAR, then verify the UI, browser modules, vendor assets, API, and backend tests.
- [x] 2.3 Remove the Maven build configuration after Gradle parity is verified.

## 3. Documentation and compatibility

- [x] 3.1 Update startup and build documentation to use the Gradle wrapper and explain the npm prerequisite.
- [x] 3.2 Preserve and verify the existing npm test and lint scripts.
