# SpecUX Local API

The local Spring Boot service hosts the browser editor and exposes SpecUX project and editor operations over HTTP. Its generated OpenAPI document at `/v3/api-docs` is the authoritative operation contract; use it to discover request and response schemas instead of maintaining or guessing an endpoint list. The service binds to loopback by default and operates only on its configured project root.

## Requirements and startup

Use Java 21 and Node.js 20 or later. Install the frontend packages required to bundle browser assets, then start the application from the repository root:

```sh
npm --prefix frontend ci
./gradlew :backend:bootRun
```

By default the service listens at `http://127.0.0.1:3000/` and uses the `specux/` directory relative to the application working directory. Configure `SPECUX_PROJECT_ROOT` to select another project directory and `SPECUX_PORT` to change the port. `SPECUX_BIND_ADDRESS` defaults to `127.0.0.1`; do not expose the unauthenticated service to an untrusted network.

To build and run the standalone application JAR, use:

```sh
./gradlew :backend:bootJar
java -jar backend/build/libs/backend-0.1.0-SNAPSHOT.jar
```

The executable JAR contains the frontend module's browser, shared, and vendor resources. In Windows PowerShell, invoke the wrapper as `.\gradlew.bat`.

## Discover the API

Check the service before making requests, then retrieve the generated contract:

```sh
curl -fsS http://127.0.0.1:3000/api/v1/status
curl -fsS http://127.0.0.1:3000/v3/api-docs
```

For an interactive API explorer, open `http://127.0.0.1:3000/swagger-ui/index.html`.

The status response reports the API version, OpenAPI path, service URL, connected browser count, and selection availability. The OpenAPI document describes each operation, its inputs, response schemas, and HTTP methods. If the status request fails, start or locate the configured local service; do not scan ports or assume a request succeeded.

## Project operations

Use the operations documented in OpenAPI to inspect or initialize the configured project, read its format version, validate project files, render a Screen, inspect editor state, manage annotations, request a browser refresh or capture, list/read files, and save/delete project data. SpecUX artifact schema guidance is bundled under `skills/specux/references/`; it is not served by the backend. Project initialization does not take a path and refuses to overwrite existing starter files. File operations are confined to the configured project root and use version hashes to detect stale writes.

Validation returns `valid`, compatibility `errors`, and structured `findings` with file paths and available source coordinates. File mutations may return a conflict response containing the current disk content and hash; inspect it rather than retrying with stale content. Use the generated contract for exact request shapes and error responses.

## Rendering

Rendering is available through the Screen-render API operation. The HTML representation embeds local project resources. PNG output requires a Chromium-based browser; set `SPECUX_BROWSER` to its executable path when automatic discovery cannot find one. The service returns a clear error if the requested browser is unavailable or the Screen cannot be rendered. Optional state and annotation inputs are documented in the generated OpenAPI contract.

## Editor session and annotations

Editor state and screenshot operations require a connected browser. Annotation data is held in the running service's memory and is not written to project files. Use the documented API operation to save or clear annotation sets; a service restart clears them. Browser refresh requests are delivered to connected editors, which preserve unsaved edits according to their normal save flow.

## API-only workflow

1. Confirm the local API URL with the user or running application and check `/api/v1/status`.
2. Read `/v3/api-docs` and identify the operation and required inputs.
3. Use `curl` with the documented method and payload. Check the HTTP response and any conflict or validation findings.
4. After changing project files, run the validation operation and inspect the resulting findings.

There is no SpecUX product CLI. Gradle and npm commands are for building, launching, developing, or testing the editor, not for performing project operations.
