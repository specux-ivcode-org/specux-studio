# SpecUX

The SpecUX Standard.

The `schema/` directory contains the SpecUX artifact schemas and authoring guidance. Other project documentation lives in `doc/`. The Gradle build has two modules: `frontend/` packages the browser app and its runtime assets, and `backend/` hosts the Spring Boot editor and local API. The backend's executable JAR serves the frontend from the same application. The editor's sample SpecUX project remains in `specux/`.

Install the frontend dependencies and build both modules from the repository root:

```sh
npm --prefix frontend ci
./gradlew build
```

Run the service with `./gradlew :backend:bootRun`, or build and run the standalone artifact with:

```sh
./gradlew :backend:bootJar
java -jar backend/build/libs/backend-0.1.0-SNAPSHOT.jar
```

The service binds to `127.0.0.1:3000` by default. In Windows PowerShell, invoke the wrapper as `.\gradlew.bat`.
Open the interactive API explorer at `http://127.0.0.1:3000/swagger-ui/index.html`; the raw OpenAPI document remains at `http://127.0.0.1:3000/v3/api-docs`.

## Install

Install the unified SpecUX skill from the <copilot-ref kind="repo" target-id="https://github.com/specux-ivcode-org/specux-studio" label="specux-ivcode-org/specux-studio" /> repository:

```sh
npx skills add https://github.com/specux-ivcode-org/specux-studio/tree/main/skills --skill specux
```

The unified skill includes focused Design, Plan, and Apply guides under `skills/specux/references/`, along with the bundled SpecUX schemas. For GitHub Copilot, it is installed under `.agents/skills/`. It uses the local service's generated OpenAPI document and `curl` for API operations; there is no SpecUX product CLI.

See [Editor Requirements](doc/editor.md) for the current editor behavior and prototype status.

See the [Manual Regression Tests](manual-regression-tests/README.md) for browser-based regression checks.

See the [Local API documentation](doc/api.md) for service setup and API discovery.

After starting the Spring Boot service, open `http://127.0.0.1:3000/screen-canvas-workbench.html` or `http://127.0.0.1:3000/workflow-canvas-workbench.html` for the isolated canvas workbenches. The Screen workbench Preset selector contains Screen, Material, and Workflow; each preset applies its corresponding initial view defaults and demo data: Screen mode with a demo Screen, Material-file mode with a demo Material at `(0,0)` and Move/Rotate disabled with Positive scale selected, or Workflow mode with a demo Screen on the Screen canvas, 6px selection padding, and Move, Rotate, and resize mode disabled. These presets do not disable tester controls or canvas editing, and their settings can be adjusted in the workbench. The separate Workflow workbench retains its Mermaid fixtures. Edit `frontend/examples/canvas-workbench-fixtures.mjs` to add or change local fixtures. The Screen workbench includes Select, Drag to select, Pan, X/Y and transform scaling, zoom, and grid, plus a fixed-size “Drag” box for creating Button placements; configurable X/Y sizes determine the dashed drop outline and placed dimensions, and created placements remain selectable and movable. Blur unselected placements is enabled by default only in the Workflow preset and is off by default in Screen and Material; selected placements and their ancestor/descendant content remain clear while unrelated branches blur. It also supports creating, renaming, reordering, hiding/showing, and deleting layers, assigning placements to layers, ordering placements within a layer, and grouping or ungrouping placements. Expand a group in the placement tree to inspect its children; workbench edits remain in memory and do not use project persistence.
