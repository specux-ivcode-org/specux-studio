# Canvas Workbenches

## Purpose

Define the independent Screen/Material and Workflow/Mermaid canvas boundaries, runnable workbenches, and focused testing expectations.

## Requirements

### Requirement: Canvas behavior is independent of the Studio workspace

The system SHALL provide separate model and host boundaries for the Screen/Material canvas and the Workflow/Mermaid canvas. Each canvas boundary SHALL own its domain-specific state and editing behavior and SHALL NOT require Studio navigation, inspector rendering, or global application state to run. The two canvases SHALL NOT be combined into one generic domain model.

#### Scenario: Screen canvas is hosted independently
- **WHEN** the Screen/Material canvas is created by a host outside the Studio workspace
- **THEN** it can render and update Screen placements, layers, groups, and Material visuals through its own configuration and event contract

#### Scenario: Workflow canvas is hosted independently
- **WHEN** the Workflow/Mermaid canvas is created by a host outside the Studio workspace
- **THEN** it can render and edit a workflow graph, node positions, and routed edges through its own configuration and event contract

#### Scenario: Studio hosts both canvases
- **WHEN** a user opens a Screen or Workflow in SpecUX Studio
- **THEN** Studio adapters connect the corresponding independent canvas to project state and persistence without routing one canvas's domain state through the other canvas's model

#### Scenario: Frame Screen content through the canvas boundary
- **WHEN** a host requests Fit All, Fit Selection, or Center Selection through the Screen/Material canvas interface
- **THEN** the canvas resolves visible placement bounds and the active selection itself, including group and transform bounds, without requiring Studio-specific target resolution
- **AND** these operations change only the viewport camera, not Screen placement data

### Requirement: Each canvas has an isolated runnable example

The system SHALL provide a separately launchable running example for the Screen/Material canvas and the Workflow/Mermaid canvas. Each example SHALL instantiate the same production canvas implementation used by Studio and SHALL run without launching the complete Studio workspace.

#### Scenario: Launch only the Screen/Material canvas
- **WHEN** a developer starts the Screen/Material canvas example
- **THEN** the example displays the production Screen canvas with its Material placements, canvas interactions, and aligned X/Y pixel rulers, without Studio navigation or inspector UI

#### Scenario: Launch only the Workflow/Mermaid canvas
- **WHEN** a developer starts the Workflow/Mermaid canvas example
- **THEN** the example displays the production workflow canvas and its interactions, without the Screen editor or complete Studio workspace

#### Scenario: Exercise Workflow/Mermaid workbench tools
- **WHEN** a developer uses the Workflow/Mermaid canvas workbench
- **THEN** a left-side panel exposes the Diagram/Source view switch, Add node, one selection-dependent Delete selected action, canvas zoom controls, and interaction guidance/status
- **AND** Delete selected removes only the selected non-entry node or selected edge and is disabled when there is no deletable selection
- **AND** Workflow nodes and edges are not deleted by the Delete keyboard shortcut
- **AND** independent Move and Connect toggles control node dragging and edge creation, with both enabled by default
- **AND** disabling Move preserves node selection while preventing node dragging
- **AND** disabling Connect hides connection handles and prevents edge creation without disabling selection or deletion
- **AND** in the workbench, primary-button drags pan from graph content, including nodes and edges, only while the Pan toggle is enabled
- **AND** Pan mode preserves the current selection and prevents selecting or clearing nodes and edges until Pan is disabled
- **AND** in the workbench, background drags and middle-button drags do not pan while Pan is disabled
- **AND** the canvas shows a grab cursor only while Pan is enabled, and a grabbing cursor during an active pan gesture
- **AND** the Workflow canvas does not bind pan keyboard shortcuts; Studio owns Space handling and forwards it as a temporary pan modifier, while the workbench uses its Pan toggle
- **AND** Pan mode cancels pending node placement and prevents edge creation
- **AND** connection handles remain visible when Connect is enabled during Pan mode, but dragging a handle pans the canvas instead of creating an edge
- **AND** mouse-focused Workflow nodes do not show the browser's default outline, while keyboard-focused nodes retain a visible focus indicator
- **AND** the Add node control can be dragged onto the diagram to place a node at the drop point, with a live preview
- **AND** clicking Add node can still arm one-shot placement for users who cannot drag
- **AND** a newly placed node keeps its default label and does not automatically open the inline name editor
- **AND** the workbench can set non-negative selection padding (default 12 canvas pixels), non-negative selection border width (default 2 screen pixels), and positive connection-handle diameter (default 14 canvas pixels)
- **AND** selection padding positions both the selection frame and its connection handles, while border width affects only the frame stroke and diameter affects only the handle circles
- **AND** invalid values are reported and leave the last valid geometry setting in effect
- **AND** selecting a node invokes a host callback with its Click Link value, and Studio uses it to show the referenced Screen while the tester displays the link in a temporary popup
- **AND** node properties expose editable Name, Shape, and Click Link values, where Shape supports rectangle, stadium, and double-circle nodes
- **AND** edge properties expose an editable Type for solid, dotted/dashed, or thick arrows only, plus an optional editable Label
- **AND** every workflow connection is directed and has an arrowhead
- **AND** routed edge geometry is initialized on the first diagram render, before any node is moved
- **AND** a Redraw from Mermaid action rebuilds the diagram from the current source and discards transient node positions and camera state
- **AND** property edits update the Mermaid source through its normal validation and edit pipeline
- **AND** the fixture selector and reset action remain available in the workbench header
- **AND** the diagram or source editor remains visible in the remaining workspace area
- **AND** the controls operate on the production Workflow editor, keep fixture changes in memory, and do not add project persistence or new graph-editing behavior

#### Scenario: Pan a workflow in Studio
- **WHEN** a user holds Space and primary-drags graph content, or primary-drags from empty canvas background
- **THEN** Studio pans the workflow viewport without changing graph selection
- **AND** a click on empty background without dragging continues to clear the selection
- **AND** the workbench does not pan unless its Pan toggle is enabled

#### Scenario: Configure an isolated example
- **WHEN** a developer selects or changes an example fixture/configuration
- **THEN** only that workbench loads the configured canvas data and options, without requiring a SpecUX project manifest or modifying project files

#### Scenario: Select a Screen canvas preset
- **WHEN** a developer chooses Screen, Material, or Workflow from the Screen workbench Fixture selector
- **THEN** the workbench uses the same Screen canvas rendering interface as Studio and loads the corresponding demo data and default view mode
- **AND** Screen selects the Screen view defaults and loads the demo Screen
- **AND** Material selects the Material-file view defaults, loads one demo Material at `(0,0)`, disables Move and Rotate, and selects Positive scale
- **AND** Workflow selects the Workflow view defaults and loads the demo Screen on the Screen canvas, not the Mermaid canvas
- **AND** Workflow starts with 6px selection padding and Move, Rotate, and resize mode disabled
- **AND** changing presets clears the previous view-mode flags before applying the new defaults
- **AND** the selector contains only the Screen, Material, and Workflow presets; raw Screen fixtures remain available as preset data, not selector choices
- **AND** changing the preset applies its view-mode defaults but does not disable tester controls or canvas editing interactions
- **AND** the separate Mermaid workbench fixtures remain selectable in that workbench

#### Scenario: Exercise Screen layer operations in the isolated example
- **WHEN** a developer uses the Screen/Material canvas workbench
- **THEN** they can create, rename, reorder, hide or show, and delete layers, and assign a top-level placement to a layer while seeing the rendered order and visibility update in memory

#### Scenario: Exercise placements within a Screen layer
- **WHEN** a developer selects a layer in the Screen/Material canvas workbench
- **THEN** its top-level placements are listed and can be selected and reordered within that layer; placements remain selectable from the list while their layer is hidden

#### Scenario: Exercise Screen groups in the isolated example
- **WHEN** a developer multi-selects sibling placements and groups them, or selects a group to ungroup it
- **THEN** the placement tree shows the group and its expandable child placements, and the developer can inspect, select, and ungroup those children without saving fixture changes to a project

#### Scenario: Exercise Screen canvas tools in the isolated example
- **WHEN** a developer uses the Screen/Material canvas workbench tools
- **THEN** they can select placements, drag a marquee to select placements, pan the canvas, choose X/Y or transform scaling, zoom in or out and reset the view, and toggle the grid while keeping edits in memory

#### Scenario: Fit all visible placements in the isolated example
- **WHEN** a developer activates Fit All under Canvas navigation
- **THEN** the canvas fits the combined bounds of all visible placements using 24px padding where the viewport allows and the supported zoom limits, excluding hidden placements and layers
- **AND** Fit All frames placement bounds rather than the Screen artboard, changes only the camera, and is disabled when no placements are visible

#### Scenario: Fit the selected placements in the isolated example
- **WHEN** a developer selects one or more visible placements and activates Fit Selection under Canvas navigation
- **THEN** the canvas zooms and pans to fit their combined transformed bounds
- **AND** the command changes only the camera and is disabled when no visible placement is selected

#### Scenario: Center the selected placements in the isolated example
- **WHEN** a developer selects one or more visible placements and activates Center Selection under Canvas navigation
- **THEN** the canvas pans to center their combined transformed bounds without changing zoom
- **AND** the command changes only the camera and is disabled when no visible placement is selected

#### Scenario: Exercise positive-only Material scaling in the isolated example
- **WHEN** a developer selects Positive scale in the Screen/Material canvas workbench
- **THEN** only east, south, and southeast resize handles are available for the selected Material, its top-left origin stays fixed, and resizing cannot mirror it or reduce its dimensions below the positive minimum
- **AND** this workbench-only control does not add a Positive scale button to the Studio toolbar

#### Scenario: Preserve Screen canvas selection behavior across hosts
- **WHEN** a placement or group is selected in Studio or the isolated Screen workbench
- **THEN** both hosts use the same canvas selection state and selected-placement rendering logic, including group pointer gestures

#### Scenario: Show selection on a nested placement
- **WHEN** a nested placement inside a group is selected
- **THEN** its selected state is visibly outlined in the canvas in both hosts, even though nested placements do not expose resize or rotation handles

#### Scenario: Configure selection-box padding
- **WHEN** a developer sets Selection padding in the Screen workbench
- **THEN** zero keeps the selection box at the selected placement bounds, while a positive value expands every edge by that many canvas pixels
- **AND** resize and rotation handles follow the padded bounds without changing placement geometry
- **AND** the setting defaults to zero

#### Scenario: Configure selection outline border width
- **WHEN** a developer sets Selection border width in the Screen workbench
- **THEN** the selected placement outline uses the configured non-negative screen-pixel stroke width, defaulting to 2px
- **AND** a width of zero hides the outline stroke without changing selection bounds, handles, or placement geometry

#### Scenario: Focus selected content in the Screen workbench
- **WHEN** Blur unselected placements is enabled and one or more placements are selected
- **THEN** selected placements, their ancestors, and their descendants remain clear while unrelated placement branches are blurred
- **AND** the toggle is enabled by default in the Workflow preset and disabled by default in the Screen and Material presets
- **AND** changing presets applies the corresponding default without preventing the developer from changing the toggle
- **WHEN** no placements are selected
- **THEN** the workbench does not blur any placements

#### Scenario: Drag a Button placement onto the Screen canvas
- **WHEN** a developer sets the Button placement's X and Y sizes and drags the fixed-size “Drag” box into the Screen canvas
- **THEN** a dashed outline previews the configured placement size at the current canvas zoom while the pointer is over the canvas
- **AND** releasing the pointer inside the canvas adds and selects a Button placement centered at that position with the configured dimensions
- **AND** the new placement can subsequently be selected even when Move is disabled and moved when Move is enabled
- **AND** a stationary click on the placement preserves its Button behavior
- **AND** releasing outside the canvas or canceling the drag does not change the Screen

#### Scenario: Turn off selection focus blur
- **WHEN** a developer turns off Blur unselected placements
- **THEN** all placements return to normal rendering without changing the current selection
- **AND** turning the toggle back on reapplies focus to the current selection

#### Scenario: Select a group through an interactive child
- **WHEN** a user clicks an interactive Material inside a group
- **THEN** the outer group becomes selected after the child click without preventing the child's click behavior

#### Scenario: Selection types are categorized together
- **WHEN** a developer views the Screen workbench Tools section
- **THEN** Select, Drag to select, and Multi-select appear together under the Selection type category, separate from Pan and placement actions

#### Scenario: Pan suspends the active selection type without clearing selection
- **WHEN** a user activates Pan while Select or Drag to select is active
- **THEN** Pan blocks selection and placement gestures while preserving the active selection type and selected placements
- **WHEN** the user turns Pan off
- **THEN** the suspended selection type resumes without changing the selected placements

#### Scenario: Turn off an active selection type or Pan
- **WHEN** a user activates the current Select or Drag to select type a second time
- **THEN** the selection type turns off, the canvas clears placement selection, and neither selection type handles its corresponding gestures
- **WHEN** a user activates Pan a second time
- **THEN** Pan turns off and the previously active selection type resumes, or selection remains off if none was active before Pan

#### Scenario: Temporarily pan with the Space modifier in Studio
- **WHEN** Studio detects Space while a selection type is active and the focused target does not own Space
- **THEN** the viewport pans instead of selecting or moving placements, the active selection type is temporarily suspended, and it resumes when Space is released

#### Scenario: Provide placement context to a host-owned right-click menu
- **WHEN** a host receives a right-click on a Screen placement
- **THEN** the Screen canvas provides the native event, active Screen and preview-state identity, target placement path and model data, selected placement paths, and pointer coordinates
- **AND** the host can choose and render menu actions without depending on Studio globals

#### Scenario: Provide background context to a host-owned right-click menu
- **WHEN** a host receives a right-click on empty Screen canvas space
- **THEN** the Screen canvas identifies the background target and provides the active Screen, preview-state identity, selection, and pointer coordinates
- **AND** the host can render its own background menu without depending on Studio globals

#### Scenario: Preserve Studio's Screen context menus through the canvas contract
- **WHEN** a user right-clicks a placement or empty background in Studio
- **THEN** Studio uses the canvas context to preserve its existing Group, Ungroup, Copy URL, and Theme placement actions and Theme background action
- **AND** the canvas does not render or select Studio-specific menu actions

#### Scenario: Inspect rendered Theme information through canvas DOM access
- **WHEN** Theme Editor inspects a Screen or standalone Material preview
- **THEN** it obtains the live preview root and rendered content DOM through the canvas host interface
- **AND** it can inspect the rendered DOM and computed styles to derive theme-relevant information, including radius values and token-backed surfaces
- **AND** the canvas does not expose a predefined Theme radius or sampling size; Theme Editor owns interpretation and sampling behavior

#### Scenario: Render both Theme Editor scopes through the Screen canvas
- **WHEN** Theme Editor switches between a Screen and a reusable Material preview
- **THEN** both previews are rendered through `ScreenCanvasRenderer`
- **AND** the Material preview uses a transient single-placement Screen with the Material's preview dimensions and current overridable defaults
- **AND** rendering the transient preview does not modify or persist project Screen data
- **AND** both scopes retain the Screen canvas rulers and visible grid
- **AND** visible content is fitted with the canvas camera instead of using native preview scrollbars
- **AND** `MaterialFileEditor` remains responsible for source editing, not Theme preview rendering

#### Scenario: Toggle placement selection with Multi-select
- **WHEN** a developer activates Multi-select and clicks a placement or placement-list entry
- **THEN** that placement is added to the current selection, or removed if it was already selected
- **AND** Ctrl-click is not required to add or remove placements in the Screen workbench
- **AND** selected placements can still be moved when Move is enabled

#### Scenario: Keep Screen/Material keyboard modifiers in Studio
- **WHEN** a host wants keyboard modifiers to pan or extend Screen/Material selection
- **THEN** Studio owns the keyboard listeners and calls the corresponding canvas operations
- **AND** Screen/Material canvas controllers expose pan and modifier-selection operations without registering keyboard shortcuts themselves
- **AND** the isolated Screen workbench does not bind keyboard shortcuts

#### Scenario: Turn off a resize mode
- **WHEN** a user activates the current X/Y or transform resize mode a second time
- **THEN** that resize mode turns off and resize handles cannot begin a resize gesture until a resize mode is selected again

#### Scenario: Pan only when the Pan tool or a pan modifier is active
- **WHEN** a user left-drags the Screen canvas with Pan inactive
- **THEN** Studio pans only when Space is held, while the Screen workbench does not bind keyboard pan shortcuts; middle-button panning remains available in both hosts

#### Scenario: Resize through an anchor in either direction
- **WHEN** a user drags a Screen placement resize handle past its fixed anchor in X/Y or transform mode
- **THEN** the placement mirrors across that anchor using a signed non-zero scale factor while its declared width and height remain positive

#### Scenario: Select placements without moving them
- **WHEN** a user turns off the Move action while Select remains active
- **THEN** clicking a standalone Material or group still selects and highlights it, but dragging cannot move it

#### Scenario: Select placements without rotating them
- **WHEN** a user turns off the Rotate action while Select remains active
- **THEN** rotation handles are hidden and rotation gestures are unavailable while selection, movement, and any active resize mode remain available

### Requirement: Canvas logic can be tested independently

The system SHALL provide canvas-specific test suites that can run without booting the SpecUX Studio application. Model and non-DOM behavior SHALL be testable with the existing Node test runner; browser-dependent interactions SHALL be testable against the isolated running example or an equivalent minimal browser host.

#### Scenario: Run Screen/Material canvas tests
- **WHEN** a developer runs the Screen/Material canvas test selection
- **THEN** the selected tests validate its model and canvas behavior without loading the complete Studio application

#### Scenario: Run Workflow/Mermaid canvas tests
- **WHEN** a developer runs the Workflow/Mermaid canvas test selection
- **THEN** the selected tests validate graph editing, positioning, routing, and canvas behavior without loading the complete Studio application

#### Scenario: Verify Studio integration
- **WHEN** changes are made to a canvas's Studio adapter
- **THEN** focused integration tests verify that project state, persistence, and Studio selection remain connected to the independently testable canvas

#### Scenario: Verify context-menu host data
- **WHEN** the Screen canvas reports placement and background context-menu interactions
- **THEN** focused tests verify target kind, Screen and state identity, placement data and path, selected paths, and pointer coordinates
- **AND** Studio integration tests verify the existing placement and background menu behavior is preserved

#### Scenario: Verify Theme Editor uses canvas hit testing
- **WHEN** Theme Editor samples colors from Screen and standalone Material previews
- **THEN** focused tests verify it uses canvas-provided bounds and hit targets, preserves the 35px sampling circle, and finds token-backed surfaces beneath transparent overlaps
