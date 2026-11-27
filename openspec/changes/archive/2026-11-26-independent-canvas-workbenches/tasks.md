## 1. Screen/Material Canvas Boundary

- [x] 1.1 Define a Screen/Material canvas model and host contract that owns Screen placements, layers, grouping, transforms, and Material rendering inputs without reading Studio globals.
- [x] 1.2 Route Studio Screen rendering and editing through a dedicated adapter to the Screen/Material canvas contract while preserving existing project persistence and interaction behavior.
- [x] 1.3 Add canvas-specific tests for Screen/Material model operations that run without loading the Studio application.

## 2. Workflow/Mermaid Canvas Boundary

- [x] 2.1 Separate Workflow/Mermaid canvas lifecycle, model state, and interaction contract from Studio navigation, inspector, and project services, reusing the existing graph model and edge router where appropriate.
- [x] 2.2 Route Studio Workflow rendering and editing through a dedicated adapter while preserving Mermaid source round-tripping, node interactions, selection, and edge routing.
- [x] 2.3 Add canvas-specific tests for workflow editing, positioning, routing, and event behavior that run without loading the Studio application.

## 3. Isolated Running Examples

- [x] 3.1 Add a separately launchable Screen/Material canvas example with a local fixture/configuration, aligned X/Y pixel rulers, and no Studio navigation or inspector.
- [x] 3.2 Add a separately launchable Workflow/Mermaid canvas example with a local fixture/configuration and no Screen editor or Studio workspace.
- [x] 3.3 Ensure both examples instantiate the production canvas implementations and do not read or write the user's project persistence state.
- [x] 3.4 Add independent launch/test commands and document how to select or change each example's fixture/configuration.
- [x] 3.5 Add Screen workbench controls for creating, renaming, reordering, hiding/showing, and deleting layers, plus assigning a top-level placement to a layer.
- [x] 3.6 List placements for the selected layer and support selecting and reordering those placements, including selecting placements from hidden layers.
- [x] 3.7 Support multi-select grouping, ungrouping, and expanding or collapsing nested placements in the Screen workbench.
- [x] 3.8 Add a Screen workbench Tools section above Layers for selection, marquee, pan, X/Y and transform scaling, zoom controls, and grid visibility, reusing production canvas controllers.
- [x] 3.9 Extract Screen selection state and selected-host rendering into shared canvas logic used by Studio and the workbench, including visible outlines for selected nested placements.
- [x] 3.10 Make groups selectable by clicking interactive children without suppressing child click behavior.
- [x] 3.11 Make Select, Drag to select, Pan, X/Y resize, and transform resize independently toggleable off in Studio and the Screen workbench.
- [x] 3.12 Support resizing across fixed anchors with signed non-zero scale factors while preserving positive placement dimensions.
- [x] 3.13 Add independent Move and Rotate action toggles so Select can highlight placements without enabling either action.
- [x] 3.14 Make Pan suspend the active selection type without clearing selection; keep Space as a temporary pan override that also restores the prior selection type.
- [x] 3.15 Categorize Select and Drag to select together under a Selection type heading in the Screen workbench and an accessible toolbar group in Studio.
- [x] 3.16 Add a tester-only Positive scale button for Materials, with fixed top-left origin and no mirrored or negative sizing.
- [x] 3.17 Expose Fit All, Fit Selection, and Center Selection through the Screen/Material canvas boundary, resolving visible and selected placement bounds inside the canvas.
- [x] 3.18 Add Fit All, Fit Selection, and Center Selection controls under Canvas navigation in the Screen workbench, without adding tester buttons to Studio.
- [x] 3.19 Add a Screen workbench Selection padding setting and apply its non-negative canvas-pixel value to shared selection outlines and handles.
- [x] 3.20 Add a Screen workbench Selection border width setting and apply its non-negative screen-pixel value to shared selection outlines.
- [x] 3.21 Add Screen, Material, and Workflow presets to the Screen workbench selector, retaining fixture data and the separate Mermaid selector.
- [x] 3.22 Apply shared Screen, Material-file, and Workflow view-mode defaults through the production Screen canvas contract in both Studio and the tester.
- [x] 3.23 Limit the Screen workbench selector to the three presets while keeping tester controls and canvas editing available in every mode.
- [x] 3.24 Set the Material preset's demo placement to `(0,0)` with Move/Rotate disabled and Positive scale selected.
- [x] 3.25 Keep standalone Material placements selectable when the Move action is disabled.
- [x] 3.26 Configure the Workflow preset with 6px selection padding and Move, Rotate, and resize mode disabled.
- [x] 3.27 Add a Screen workbench toggle that blurs unrelated placements while keeping selected paths and their ancestor/descendant content clear, enabled by default only for the Workflow preset.
- [x] 3.28 Add a fixed-size “Drag” box for creating Button placements, with X/Y size settings, a dashed drop preview, and in-memory Screen placement creation that remains selectable and movable.
- [x] 3.29 Add a Multi-select tool that toggles clicked placements without Ctrl-click, and expose pan and modifier-selection operations for Studio-owned keyboard shortcuts.
- [x] 3.30 Expose Screen and placement context-menu data through the canvas host contract, and route Studio's existing placement and background menus through it.
- [x] 3.31 Expose live canvas preview DOM and host pointer/hit-test access to Theme Editor so it can derive theme-specific values from rendered content.
- [x] 3.32 Render Theme Editor Screen and reusable Material previews through the shared Screen canvas renderer, preserving rulers and grid and fitting content with its camera without mutating project Screen data.
- [x] 3.33 Add a left-side feature panel to the Workflow/Mermaid workbench for its view, graph-action, zoom, and guidance/status controls while retaining fixture selection and reset in the header.
- [x] 3.34 Add independent Move and Connect toggles to the Workflow/Mermaid workbench, preserving node selection when Move is off and preventing edge creation when Connect is off.
- [x] 3.35 Expose configurable Workflow selection padding, selection border width, and connection-handle diameter through the canvas editor and Mermaid workbench.
- [x] 3.36 Add node Name/Click Link and optional edge Label properties, plus a host callback for node selection used by Studio references and the tester popup.
- [x] 3.37 Add editable node Shape properties for the supported Mermaid rectangle, stadium, and double-circle declarations in Studio and the Workflow workbench.
- [x] 3.38 Add editable edge Type properties for solid, dotted/dashed, and thick arrows in Studio and the Workflow workbench.
- [x] 3.39 Add a Workflow workbench action to redraw the diagram from Mermaid source and reset transient node positions and camera state.
- [x] 3.40 Add a Workflow Pan toggle that pans over nodes and edges without changing the current selection, while keeping enabled connection handles visible.
- [x] 3.41 Suppress the default focus outline for pointer-focused Workflow nodes while preserving keyboard focus visibility.
- [x] 3.42 Support dragging the Add node control onto the diagram with a live preview, keeping the default label without automatically opening the inline editor.
- [x] 3.43 Keep Workflow node and edge deletion on the explicit Delete selected button, not the Delete keyboard shortcut.

## 4. Verification and Studio Integration

- [x] 4.1 Add browser smoke coverage for launching and interacting with each isolated example using its configured fixture.
- [x] 4.2 Run focused canvas tests and existing Studio integration tests to verify both adapters preserve project state, selection, and persistence behavior.
- [x] 4.3 Run lint, the full test suite, and OpenSpec validation; resolve regressions introduced by the extraction.
- [x] 4.4 Verify Screen workbench layer controls update the rendered canvas and remain in-memory only.
- [x] 4.5 Verify placement listing, selection, assignment, and within-layer ordering in the Screen workbench.
- [x] 4.6 Verify grouping, ungrouping, group-child selection, and nested placement display in the Screen workbench.
- [x] 4.7 Verify Screen workbench selection, marquee, pan, scale, zoom, and grid tools update the canvas in memory.
- [x] 4.8 Verify group pointer selection and visible selected-host rendering, including nested placements, use the same Screen canvas logic in Studio and the workbench.
- [x] 4.9 Verify clicking an interactive group child selects the outer group and preserves the child click.
- [x] 4.10 Verify tool toggles suppress selection, resize, and implicit Screen left-pan behavior in both hosts.
- [x] 4.11 Verify X/Y and transform resizing mirror placements across anchors and persist valid signed scale factors.
- [x] 4.12 Verify Move and Rotate can be disabled independently while selection and the remaining actions continue to work.
- [x] 4.13 Verify Pan blocks selection gestures, preserves placement selection, resumes the previous selection type, and behaves consistently with the temporary Space override.
- [x] 4.14 Verify selection controls are categorized in the workbench and clearly grouped for assistive technology in Studio.
- [x] 4.15 Verify Positive scale is available in the Screen canvas tester, keeps the selected Material's origin fixed, and does not add a Studio toolbar button.
- [x] 4.16 Verify viewport framing with transformed and grouped placements, hidden content, empty selections, existing zoom limits, and unchanged Screen data.
- [x] 4.17 Verify zero and positive Selection padding values adjust all selection-box edges and handle positions without changing placement geometry.
- [x] 4.18 Verify zero and positive Selection border widths update outline stroke thickness without changing selection bounds, handles, or placement geometry.
- [x] 4.19 Verify each Screen canvas preset loads the intended demo data and Workflow preview defaults without changing the Mermaid fixture selector.
- [x] 4.20 Verify presets reset stale mode flags and apply Screen, Material-file, and Workflow defaults through the shared canvas interface.
- [x] 4.21 Verify only presets appear in the selector and tester controls remain usable in all three modes.
- [x] 4.22 Verify the Material preset loads at `(0,0)` with the requested action and scale defaults.
- [x] 4.23 Verify a standalone Material remains selectable in the Material preset with Move disabled.
- [x] 4.24 Verify the Workflow preset applies its requested tool defaults and resets them when switching presets.
- [x] 4.25 Test the blur toggle, selected subtrees, selection preservation, and distinct defaults across Screen, Material, and Workflow presets.
- [x] 4.26 Test the fixed-size “Drag” source, configured placement dimensions, successful drops, outside/canceled drops, and subsequent selection/movement.
- [x] 4.27 Verify Multi-select toggles canvas and list selections, Ctrl-click is not required in the tester, Studio owns modifier-key listeners, and canvas controllers expose modifier operations without binding keys.
- [x] 4.28 Verify placement and background context-menu payloads contain the active Screen/state, target, selection, and pointer data, and verify Studio's current menus remain functional.
- [x] 4.29 Verify Theme Editor can inspect live preview DOM and computed styles through the canvas interface without a theme-specific radius or sampling-size API.
- [x] 4.30 Verify both Theme Editor scopes use ScreenCanvasRenderer, preserve canvas viewport chrome, fit content without native scrollbars, and preserve project data.
- [x] 4.31 Verify the Workflow/Mermaid workbench panel exposes and operates the existing view, graph-action, and zoom controls, including selection-dependent disabled states, while fixture changes remain in memory.
- [x] 4.32 Verify Move and Connect toggles preserve their independent interaction behavior and Add node can be armed or canceled.
- [x] 4.33 Verify geometry settings update selection frames and handle positions/sizes, preserve defaults, and reject invalid values without changing prior valid settings.
- [x] 4.34 Verify node/edge property editing round-trips through Mermaid source and node selection dispatches Click Link through each host callback.
- [x] 4.35 Verify node Shape edits update the selected Mermaid declaration, preserve other node properties, and render correctly in both hosts.
- [x] 4.36 Verify arrow-only edge Type edits round-trip through Mermaid source, preserve labels and endpoints, and render correctly in both hosts.
- [x] 4.37 Verify Redraw from Mermaid cancels pending source validation and rebuilds the diagram from current source with transient layout state reset.
- [x] 4.38 Verify Pan preserves current selection, suppresses new selections, keeps enabled connection handles visible without allowing edge creation, and cancels conflicting placement or graph gestures.
- [x] 4.39 Verify mouse-selected nodes use the canvas selection frame without an extra browser outline, while keyboard navigation retains a visible focus indicator.
- [x] 4.40 Verify dragging Add node creates a node at the drop point with no automatic inline name editor.
- [x] 4.41 Verify the Delete keyboard shortcut does not dispatch Workflow node or edge deletion.
