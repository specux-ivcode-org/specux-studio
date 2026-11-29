## ADDED Requirements

### Requirement: SpecUX operations are available through a local HTTP API
The system SHALL expose supported project and editor operations through an HTTP API so the browser and Skill can use the same backend without invoking a SpecUX product CLI. The API SHALL include the existing server operations and the useful operations currently available only through the CLI, including project initialization, schema guidance, validation, Screen rendering, editor state, annotations, browser refresh, and safe project file operations.

#### Scenario: Initialize a project through the API
- **WHEN** a caller sends a valid initialization request to the local API
- **THEN** the service creates the starter project without overwriting existing files and returns a structured success or conflict response

#### Scenario: Validate a project through the API
- **WHEN** a caller requests validation for the configured project
- **THEN** the service returns structured validation findings and a result status

#### Scenario: Render a Screen through the API
- **WHEN** a caller requests HTML or image rendering for a Screen and optional state
- **THEN** the service returns the requested representation or a specific error describing invalid project data, unknown targets, or unavailable rendering dependencies

#### Scenario: Inspect and control the active editor through the API
- **WHEN** a caller requests editor state, annotations, a browser screenshot, or a refresh
- **THEN** the service returns the current structured state or performs the requested operation with explicit errors when no connected browser or required selection is available

#### Scenario: Read and update project files through the API
- **WHEN** a caller lists, reads, saves, parses, or stringifies supported project data
- **THEN** the service returns typed JSON results, validates mutations, and reports conflicts without silently overwriting concurrent edits

### Requirement: OpenAPI describes the running API implementation
The system SHALL generate an OpenAPI document from the Spring API implementation and serve it from the running local service. The document SHALL describe every supported operation, HTTP method, request and response schema, relevant status/error responses, and operation purpose sufficiently for a Skill to select and call operations without a separately maintained endpoint list.

#### Scenario: Discover available operations
- **WHEN** the SpecUX Skill retrieves the generated OpenAPI document from the running service
- **THEN** it can identify available API operations, required inputs, response shapes, and mutation effects from that document

#### Scenario: API implementation changes
- **WHEN** an API operation or DTO changes
- **THEN** the generated OpenAPI document reflects the changed operation contract without manually editing a separate API description

### Requirement: Skill uses curl and the generated API contract
The SpecUX Skill SHALL instruct an agent to locate or confirm the running local service, retrieve its generated OpenAPI document with `curl`, and call documented operations with `curl`. The Skill SHALL NOT require MCP configuration or invoke a SpecUX product CLI for API-backed operations.

#### Scenario: Skill performs a project operation
- **WHEN** an agent follows the SpecUX Skill to perform an operation
- **THEN** it discovers the operation from the running service's OpenAPI document and sends an HTTP request with the documented inputs

#### Scenario: API service is unavailable
- **WHEN** the Skill cannot reach the local API
- **THEN** it reports that the service is unavailable and does not pretend the requested operation succeeded

### Requirement: Local API access is confined to the configured project
The service SHALL bind to loopback by default and SHALL resolve project file operations within a configured project root. Callers SHALL NOT use arbitrary paths to read or mutate files outside the selected project. Mutations SHALL retain input validation and explicit error reporting.

#### Scenario: Request an out-of-project file
- **WHEN** a caller submits a path that resolves outside the configured project root
- **THEN** the service rejects the request without reading or changing the external file

#### Scenario: Bind the local service
- **WHEN** the service starts with default configuration
- **THEN** its HTTP listener is reachable only from the local machine

### Requirement: SpecUX product operations do not require a CLI
The system SHALL NOT require or publish a SpecUX product CLI for project initialization, schema access, validation, rendering, editor inspection, annotations, refresh, or file operations. Runtime launch and development build/test tooling are not product-operation interfaces.

#### Scenario: Complete an operation without a CLI
- **WHEN** a user or Skill performs a supported SpecUX operation
- **THEN** the operation can be completed through the documented local HTTP API without invoking a SpecUX CLI command
