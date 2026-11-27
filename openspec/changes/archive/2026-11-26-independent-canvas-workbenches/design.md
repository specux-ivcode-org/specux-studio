## Context

The Screen/Material canvas and Workflow/Mermaid canvas are the editor's two most interaction-heavy surfaces. The workflow graph model and edge router already have separable logic, but `WorkflowEditor` still owns Studio integration, Mermaid rendering, canvas gestures, camera state, selection, and spec previews. Screen rendering, material operations, and viewport behavior are split across modules, but depend on the Studio's shared state and injected services.

The goal is not merely to move files or create mock-only tests. Each canvas needs a production boundary that can be hosted by Studio or by a small, isolated running example using the same implementation.

## Goals / Non-Goals

**Goals:**

- Give the Screen/Material canvas and Workflow/Mermaid canvas separate, explicit model and rendering/interaction boundaries.
- Keep core canvas behavior independent from Studio navigation, inspector, project loading, and global application state.
- Run either canvas by itself in a deterministic example configured with local fixture data.
- Test each canvas's model and interaction boundary independently, while preserving Studio integration tests.

**Non-Goals:**

- Merge both canvases behind a generic canvas model or make their domain behavior interchangeable.
- Rewrite the canvases or change their user-facing editing behavior as part of the extraction.
- Publish either canvas as an independently versioned package or introduce a new UI framework.
- Remove all browser tests or all integration with SpecUX Studio.

## Decisions

### Keep one domain model and host adapter per canvas

The Screen/Material canvas owns Screen placement data and its layer, grouping, transform, and Material-rendering rules. The Workflow/Mermaid canvas owns workflow source/graph editing, node positions, and edge routing. Each exposes a small, explicit configuration and event/change contract to its host. The Studio adapter maps Studio state and persistence into that contract and maps canvas changes back; core code does not read Studio globals or render Studio navigation and inspector UI.

The existing workflow graph and routing modules are starting points, not a reason to force the Screen canvas into their shape. Share only utilities with demonstrated common semantics, such as coordinate conversion; keep selection, editing rules, and state specific to each canvas.

The host-facing Screen canvas interface is the shared `ScreenCanvasRenderer` and `ScreenCanvasModel` contract. Studio and the isolated Screen workbench both use these production components; each host supplies its own rendering services and editor state rather than maintaining a parallel canvas implementation.

**Alternative considered:** Extract only the existing controllers into more files. This would reduce file size without removing the current dependency on Studio state, leaving an isolated runnable example difficult to build.

### Keep context menus host-owned and expose canvas interaction context

The Screen canvas reports a context-menu interaction to its host with the native event, the active Screen and preview-state identity, the hit target (background or placement, including the placement path and model data), a snapshot of selected paths, and pointer coordinates. The canvas does not render or choose menu actions. Studio uses this context to preserve its existing placement menu (Group, Ungroup, Copy URL, and Theme) and background Theme entry, while other hosts can supply different menus without querying canvas DOM internals or Studio globals.

The Screen canvas exposes its live preview DOM context to hosts, including the preview root and current rendered content, plus host-owned pointer binding and bounded point-hit access. Theme Editor uses this DOM context and computed styles to inspect actual rendered theme information, including radius values and token-backed surfaces; the canvas does not publish a theme-specific radius or fixed sampling size. Theme Editor retains ownership of theme interpretation, token resolution, color editing, and its popup.

Both Theme Editor scopes use `ScreenCanvasRenderer` inside the standard Screen canvas viewport, preserving its rulers and default-visible grid. Theme previews fit their visible content with the shared camera rather than relying on native scrollbars. A reusable Material preview is represented as a transient one-placement Screen built from the Material's current overridable defaults and preview dimensions; it is never added to or saved with project Screen data. `MaterialFileEditor` remains responsible for Material source editing and its standalone editing preview, not Theme Editor rendering.

**Alternative considered:** Keep passing only the native event and placement path, with each host resolving the rest from application globals. This leaves custom host menus coupled to Studio state and prevents the canvas boundary from serving Theme Editor hit testing.

### Keep Screen tool modes explicitly toggleable

Select, Drag to select, and Multi-select are mutually exclusive Screen selection types and can each be turned off independently. Multi-select toggles clicked placements into or out of the selection without requiring Ctrl-click. Pan temporarily suspends the active selection type, blocking selection and placement gestures without clearing selected placements; turning Pan off resumes the suspended type. Studio owns the Space and Ctrl key listeners for Screen/Material and forwards modifier state through the Screen and Material canvas pan-modifier and selection-modifier operations; these canvas controllers do not register those keyboard shortcuts. The Screen workbench categorizes all three selection types together, with Pan categorized separately as canvas navigation and no keyboard shortcuts. Move and Rotate are independent action toggles, enabled by default; disabling either does not disable selection or other placement actions. X/Y and transform resize modes are also mutually exclusive and can each be turned off independently. The workbench additionally exposes a Positive scale mode for Materials only: east, south, and southeast handles resize from the fixed top-left origin without mirroring or changing the positive scale factor. This tester-only control is not added to the Studio toolbar. The production selection controller owns the shared scale state for both hosts. With selection off, canvas selection and Material gestures are disabled; with Move off, placement clicks still select but dragging does not move; with Rotate off, rotation handles and gestures are disabled. With Pan off, Screen left-drag does not move the camera unless Studio activates the Space modifier; middle-button panning remains available in both hosts.

Resize dimensions stay positive because they define the Material's layout box. Crossing a resize anchor changes the corresponding transform scale sign instead, so mirrored placements can be represented and saved without allowing zero or negative dimensions. Scale validation therefore permits negative finite factors but rejects zero and non-finite factors.

### Keep viewport framing inside the Screen canvas boundary

Expose `fitAll`, `fitSelection`, and `centerSelection` as Screen/Material canvas operations. Resolve targets from the canvas's active selection and visible rendered placements rather than requiring Studio to discover and pass DOM elements. Use transformed visual bounds, including group bounds, and exclude hidden layers, hidden placements, and selection controls. Fit All frames the union of visible placement bounds—not the Screen artboard—with 24px padding where possible and the viewport's supported zoom limits. Fit Selection zooms and pans to the visible selected bounds; Center Selection pans to the same bounds without changing zoom. Disable selection commands when no visible placement is selected. These commands update camera state only and do not mark Screen data edited.

The Screen workbench exposes all three operations under Canvas navigation so the host contract can be exercised independently. Studio may invoke the same canvas operations through its adapter without adding these tester controls to the Studio toolbar.

### Use the production canvas boundary in both Studio and the examples

Add a small running workbench for each canvas. Each workbench has its own entry page, fixture/configuration, and launch path, and instantiates the same model and browser adapter that Studio uses. The Screen workbench selector contains only Screen, Material, and Workflow presets; these load a demo Screen, a single demo Material, or the demo Screen with Workflow view-mode defaults. Presets configure the initial view but do not disable tester controls or canvas editing interactions; this allows each mode's settings and behavior to be exercised. The separate Mermaid workbench keeps its own Workflow fixtures. A workbench can load a selected local fixture without a project manifest or Studio navigation/inspector. The Screen workbench exposes layer creation, renaming, ordering, visibility, deletion, and top-level placement assignment. It also lists placements in the selected layer, exposes placement selection and within-layer ordering, and supports grouping, ungrouping, and inspecting nested group contents so the whole layer and grouping mechanisms can be exercised independently. Selection path updates and selected-host rendering are shared Screen-canvas logic used by both Studio and the workbench. Clicking an interactive child selects its outer group after the child click is handled, keeping the group directly selectable without suppressing the child's click behavior. It exposes the canvas interactions needed to reproduce and verify work, rather than replacing them with a static screenshot or mock canvas.

Selection outlines are generated for nested placement frames as well as root frames; nested frames omit transform handles but still visibly indicate selection.

The Screen workbench exposes a non-negative Selection padding setting in canvas pixels and a Selection border width setting in screen pixels. Padding defaults to zero; positive values expand each edge of the selection outline and align the resize handles with the expanded bounds. Border width defaults to 2px and changes only the outline stroke thickness, with zero hiding the stroke.

The Screen workbench also provides a Blur unselected placements toggle. It is enabled by default only in the Workflow preset and disabled by default in the Screen and Material presets. With a selection, the selected placements and their ancestors and descendants remain clear while unrelated placement branches are blurred. Turning the toggle off restores normal rendering without changing selection; with no selection, nothing is blurred. Developers can still change the toggle in every preset.

For placement creation, the Screen workbench exposes a fixed-size box labeled “Drag” for creating a Button placement, with editable positive X/Y dimensions defaulting to 150x52px. The source box stays the same size regardless of the configured placement dimensions. Dragging it over the canvas uses the viewport's existing zoom/pan-aware drop geometry to show a dashed size outline. Releasing inside adds an in-memory Button placement centered at the pointer using the configured dimensions and selects it. The created placement remains selectable regardless of the Move setting and can be moved with Move enabled; a stationary click still activates its Button behavior. Releasing outside or canceling does not modify the Screen.

Screen workbench presets configure view mode as well as demo data. Screen mode clears Material-file and Workflow view flags and applies the Screen editing defaults. Material mode activates the same Material-file view flag used by Studio while loading a single demo Material at `(0,0)`; it starts with Move and Rotate disabled and Positive scale selected. Workflow mode clears Material-file mode, activates Workflow view mode, and displays the demo Screen through the Screen canvas; it starts with 6px selection padding and Move, Rotate, and resize mode disabled. These flags set the initial view only: the tester keeps its controls and editing interactions enabled in every preset, using a tester-only interaction override without changing Studio's read-only mode behavior. Applying a preset first resets the prior mode flags and tool settings so switching among presets cannot retain stale state.

**Alternative considered:** Add example-only canvas implementations. That would make examples easy to run but would not reproduce defects in production code.

### Separate fast model tests from browser interaction tests

Pure model operations, serialization, and geometry are tested with Node's existing test runner without loading `frontend/app.mjs`. Each workbench also supports browser-level interaction checks against the real canvas implementation. Studio tests remain responsible for verifying adapter wiring and persistence integration.

**Alternative considered:** Test only through the full Studio. That preserves broad coverage but makes isolated diagnosis and iteration slower and couples canvas tests to unrelated workspace services.

### Keep launch and fixture configuration local to each workbench

The Workflow/Mermaid workbench keeps its title, fixture selector, and reset action in the shared top header, and places its editor controls in a left-side panel alongside the diagram. The panel groups the Diagram/Source view switch, Add node and one selection-dependent Delete selected action, canvas zoom controls, and interaction guidance/status. Delete selected removes only the selected non-entry node or selected edge, and stays disabled when there is no deletable selection. Workflow deletion is button-only; the global Delete shortcut remains available for Screen placements, not Workflow nodes or edges. The diagram or source editor uses the remaining workspace area. These are host controls over existing Workflow editor behavior; the panel does not add project persistence or new graph-editing semantics.

The Workflow/Mermaid workbench also exposes independent Move and Connect toggles, enabled by default to preserve current behavior. Move off keeps node selection available but prevents dragging nodes. Connect off hides connection handles and prevents edge-creation gestures while leaving node and edge selection and deletion behavior unchanged. The Add node control can be dragged onto the diagram to place a node at the drop point with a live preview; clicking it also retains the keyboard-accessible one-shot placement mode. A newly placed node keeps the default “New step” label and does not open the inline name editor automatically.

The Workflow/Mermaid editor initializes routed edge geometry on its first diagram render, before node movement, so the first drag does not replace every Mermaid-generated edge path at once. Unchanged paths remain stable unless a node or another edge makes them invalid.

The Workflow/Mermaid workbench exposes a Pan toggle. Only primary-button drags pan there, and only while Pan is enabled; this captures drags across the diagram, including nodes, edges, and background, while retaining the current selection and preventing pointer and keyboard selection changes. Background and middle-button drags do not pan in the workbench while Pan is disabled. Studio instead supports Space+primary-drag across graph content and primary-button drag from empty background; a background click without movement retains its selection-clearing behavior. Space is handled by Studio and forwarded to the Workflow editor as a temporary pan modifier. The workbench uses a neutral cursor outside Pan mode, and shows grab/grabbing cursors only while Pan is enabled or active. Pan cancels conflicting graph gestures and prevents edge creation while active, but keeps connection handles visible whenever Connect is enabled.

Workflow nodes retain a visible focus indicator for keyboard navigation, while mouse-focused nodes suppress the browser's default outline so selection is communicated by the canvas selection frame instead.

The Workflow/Mermaid workbench exposes Redraw from Mermaid as an explicit action. It cancels pending source validation, switches through Source mode to discard transient node positions and camera state, then returns to Diagram mode to regenerate the graph from the current Mermaid source.

The Workflow/Mermaid workbench exposes selection geometry settings through the Workflow editor: non-negative canvas-pixel selection padding (default 12), non-negative screen-pixel border width (default 2), and positive canvas-pixel connection-handle diameter (default 14). Padding also positions the connection handles around the selection frame. Invalid values are reported in the workbench and do not replace the last valid setting.

Workflow properties remain domain data in the Mermaid source: node Name maps to its label, node Shape maps to the existing Mermaid rectangle, stadium, or double-circle declaration, node Click Link maps to the existing SpecUX Screen-reference directive, and edge Type maps only to directed Mermaid solid, dotted/dashed, or thick arrow tokens; a non-arrow line is not a meaningful Workflow connection. Edge Label remains optional. The Workflow editor reports node selection through a host callback with the node, parsed target, and raw link value. Studio handles the callback by opening the referenced Screen/State/placements; the isolated workbench displays the Click Link in a temporary popup. Hosts render their own properties UI, while graph edits continue through the existing source-validation and save pipeline.

Provide a discoverable command or URL for starting each example independently, with a small configuration selecting the fixture and canvas options. The Screen preset selector contains Screen, Material, and Workflow; Screen fixture data remains available to those presets but is not exposed as a selector choice. The Workflow workbench selector remains specific to Mermaid fixtures. The fixture format should reuse the canvas's real input data rather than define a parallel example-only schema. Avoid adding dependencies unless the existing Node server and browser test facilities cannot serve the examples.

## Risks / Trade-offs

- [The initial extraction may expose implicit Studio assumptions in rendering and interaction code] → Define adapter contracts from existing behavior and migrate incrementally, preserving Studio regression tests.
- [A workbench can drift from Studio behavior] → Both hosts must instantiate the same production model and canvas adapter; keep example-specific code limited to fixture loading and host setup.
- [Moving too much at once can cause regressions in complex interactions] → Extract and test one canvas boundary at a time, retaining the existing Studio path during each migration.
- [Fixtures may be mistaken for production project data] → Keep workbench fixtures in a clearly named examples area and do not load or save them through the user's project persistence path.

## Migration Plan

1. Define and test the independent model/host contracts, starting with the existing Workflow graph model and router and identifying the Screen/Material model boundary.
2. Refactor each canvas to use its boundary through a Studio adapter without changing workspace behavior.
3. Add independently launchable, fixture-driven workbenches and canvas-specific test commands.
4. Verify the isolated examples and focused test suites, then run Studio integration tests.

No persisted project format or user workflow should require migration. Rollback consists of restoring the Studio adapters to their previous direct module calls while leaving fixture workbenches out of production routes.

## Open Questions

- Which initial fixtures best represent the Screen/Material and Workflow interactions users need to iterate on? Prefer small, deterministic fixtures that cover the troublesome interaction paths.
