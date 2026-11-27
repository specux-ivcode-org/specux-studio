## Why

The Screen/Material canvas and Workflow/Mermaid canvas carry much of the editor's interaction complexity, but changes to either are difficult to exercise without the full SpecUX Studio workspace. Giving each canvas a clear boundary and an isolated running example will make behavior easier to reproduce, iterate on, and test without coupling canvas work to unrelated Studio navigation and inspector state.

## What Changes

- Separate the Screen/Material canvas and Workflow/Mermaid canvas into independently configurable canvas modules with explicit host boundaries.
- Provide one runnable, fixture-driven example for each canvas that uses the production canvas implementation without launching the complete Studio workspace.
- Give the Workflow/Mermaid workbench a left-side feature panel, matching the Screen workbench's tool-panel layout and making its existing controls easy to discover.
- Add a Workflow workbench action to redraw the diagram from the current Mermaid source.
- Add a Workflow Pan toggle that pans over graph content while preserving and locking the current selection.
- Remove the mouse-triggered browser focus outline from Workflow nodes while preserving keyboard focus visibility.
- Add independent Move and Connect controls to the Workflow/Mermaid workbench so node dragging and edge creation can be enabled or disabled without removing selection.
- Make the Workflow/Mermaid selection-frame padding, border width, and connection-handle diameter configurable in its workbench.
- Add host-rendered Workflow node Name, Shape, and Click Link properties plus directed edge Type and optional Label properties, with node selection invoking a host callback for its Click Link.
- Add Screen, Material, and Workflow presets to the Screen workbench selector, with matching demo data and view defaults; the Material preset starts at `(0,0)` with Move/Rotate off and Positive scale selected.
- Add configurable Screen selection-box padding and border width to exercise shared selection rendering.
- Add a Screen workbench toggle for blurring unrelated placements, enabled by default only in the Workflow preset while keeping the selected placement subtree clear.
- Add a drag-to-place Button Material source with configurable X/Y dimensions and an in-canvas drop preview.
- Expose Screen canvas interaction context to hosts so Studio can own custom right-click menus, including its current placement and background menu.
- Expose the canvas's live preview DOM to Theme Editor so it can inspect rendered theme-relevant information without canvas-specific theme assumptions.
- Render both Theme Editor Screen and reusable Material previews through the shared Screen canvas renderer, including its rulers, grid, and camera-based viewport fitting.
- Make each canvas's core behavior and example interactions independently testable, while retaining focused integration coverage for the Studio adapters.
- Keep the two canvas models and their domain-specific behavior separate; share only intentionally reusable primitives.

## Capabilities

### New Capabilities

- `canvas-workbenches`: Independent canvas modules, runnable isolated examples, and canvas-specific testing.

### Modified Capabilities

None.

## Impact

- Frontend canvas, rendering, and editor integration modules.
- Development example entry points and fixture/configuration files.
- Canvas-focused automated tests and test/run scripts.
- Existing Studio routes and workflows must continue to use the same production canvas implementations.
