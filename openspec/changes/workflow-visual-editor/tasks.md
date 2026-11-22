## 1. Workflow graph model and Mermaid compatibility

- [x] 1.1 Define and implement the supported workflow graph model and source-preserving Mermaid parser/serializer for flow direction, node IDs/labels, labeled directed edges, and SpecUX target directives.
- [x] 1.2 Detect unsupported Mermaid syntax and expose a non-destructive read-only graph state while preserving Source editing and the original workflow text.
- [x] 1.3 Add parser/serializer tests for valid workflows, target links, quoted labels, round trips, and unsupported syntax.

## 2. Node and edge editing

- [x] 2.1 Add pointer-driven node creation, stable ID generation, deletion with incident-edge cleanup, and preservation of linked node specs.
- [x] 2.2 Add inline node-label editing that derives unique node IDs from labels and supports commit and cancel.
- [x] 2.3 Add drag-to-connect edge creation, edge selection and deletion, and inline edge-label editing.
- [x] 2.4 Add interaction tests for node and edge creation, editing, deletion, and undoable operations.

## 3. Screen target attachments

- [x] 3.1 Add drag payloads for Screen, state, and placement sources and drop handling for workflow nodes.
- [x] 3.2 Render removable target chips and enforce the existing same-Screen, normalized-state, and repeated-placement rules.
- [x] 3.3 Add tests for compatible and incompatible target drops, removing the last target, and preserving existing targets after rejected drops.

## 4. Persistence and editor integration

- [x] 4.1 Route completed graph edits through existing source validation, save-state, undo/redo, and recovery-draft behavior.
- [x] 4.2 Keep Mermaid Source synchronized with graph edits and preserve current read-only behavior for linked workflow views.
- [x] 4.3 Run focused workflow tests, the project test suite, and lint; fix regressions caused by the editor.

## 5. Direct-manipulation refinement

- [x] 5.1 Add transient, workflow-scoped node positions and apply them to every rendered node without serializing them to Mermaid.
- [x] 5.2 Support dragging any node body to reposition it and retain positions across rerenders until leaving Workflow diagram mode or changing workflows.
- [x] 5.3 Place newly added nodes at the user's chosen diagram location and open their inline label editor.
- [x] 5.4 Replace native HTML drag-to-connect with pointer-based edge gestures, a visible connection port, pointer capture, and a live edge preview.
- [x] 5.5 Keep connected edges and labels attached while nodes move; distinguish node movement from edge creation and keep node deletion explicit.
- [x] 5.6 Add focused interaction tests for node positions, mode/workflow resets, edge pointer gestures, and no accidental edges while moving nodes.
- [x] 5.7 Verify the direct-manipulation behavior in the browser and rerun focused tests, the full suite, and lint.

## 6. Unbounded workflow workspace

- [x] 6.1 Add an unbounded pannable and zoomable workflow camera, allow node movement beyond the initial viewBox, and verify the canvas in browser and tests.

## 7. Keyboard node deletion

- [x] 7.1 Delete the selected workflow node and its incident edges with Delete, while preserving text editing behavior and undo support.

## 8. Responsive graph edits

- [x] 8.1 Bypass the source typing debounce and redundant Mermaid parse/spec-link scan for discrete graph edits while retaining render error handling.
- [x] 8.2 Preview Add-node placement during pointer gestures and commit the node on release so click and drag placement both feel immediate.

## 9. Selected node details

- [x] 9.1 Show the selected workflow node's ID, label, and Screen/state/placement target in the Details inspector; refresh it on selection and graph edits, and cover linked and unlinked nodes in tests.

## 10. Editable node properties

- [x] 10.1 Make node labels editable in Properties and derive unique node IDs from labels; update edges, target directives, workflow-spec references, and associated node-spec paths atomically.
- [x] 10.2 Add Screen and Screen State dropdowns to Properties; reset state and clear old placements on Screen change, preserve placements on state change, and leave placement controls unchanged.
- [x] 10.3 Add tests for label-derived IDs, spec migration/collisions, Screen/state updates, and unchanged placement chips.
- [x] 10.4 Show the selected node's attached Screen and placement properties in Details, including when Screen Details were previously kept open.
- [x] 10.5 Keep Label, Screen, and Screen State controls visible across selection changes and graph saves; allow subsequent Screen changes.
- [x] 10.6 Refresh the linked Screen preview when the selected node's Screen or Screen State changes, preserving node selection.
- [x] 10.7 Keep the first source-order node on the Workflow's owning Screen; make its Screen read-only and report mismatched Source targets as validation errors.
- [x] 10.8 Prevent deletion of the first source-order node through graph controls and keyboard shortcuts.
- [x] 10.9 Mark the first source-order node with Mermaid's `:::workflowRoot` shorthand and define the style with `classDef workflowRoot`.
- [x] 10.10 Use the source-order Workflow start as a fallback for cyclic graphs with no zero-incoming node, without showing a false no-entry-point warning.
- [x] 10.11 Remove expanded attached Screen/placement properties from selected-node Details and list incident edges in separate incoming/outgoing sections.
- [x] 10.12 Remove the duplicate Workflow preview heading, read-only explanation, and Screen summary from Details while retaining the main canvas preview.
- [x] 10.13 Split selected-node edges into Outgoing and Incoming sections; show each edge label and other node without repeating the selected node.
- [x] 10.14 Render each incoming/outgoing edge as a distinct, readable list row.
- [x] 10.15 Match the edge lists to the existing boxed Screen property-list presentation.
- [x] 10.16 Clear the selected node on an empty workflow-diagram click and show general workflow properties with an editable header description.
- [x] 10.17 Add focused tests for empty-space deselection, workflow Details, description persistence, and preserving other header guidance text.
- [x] 10.18 Make the workflow Description field multiline and preserve the full description block and remaining header guidance when saved.
- [x] 10.19 Preserve node selection when pointer capture retargets the click after pointer-up to the empty diagram canvas.
- [x] 10.20 Treat all text between the workflow header delimiters as Description and remove special-marker handling.
- [x] 10.21 Show connection ports on the selected node's selection box only and connect from any port.
- [x] 10.22 Use one solid blue selection frame with eight resize-style connection ports, aligned to its corners and midpoints without stacking frames.
- [x] 10.23 Render selection controls outside Mermaid's node group so workflow classDef styles cannot affect them.
- [x] 10.24 Select workflow edges to show their endpoints and editable label in Details.
- [x] 10.25 Widen workflow edge pointer hit targets without changing visible strokes.
- [x] 10.26 Prevent canvas gesture capture from intercepting clicks on widened edge hit targets.
- [x] 10.27 Remove Screen State drag handles from Screen Details; use workflow node Details to set Screen and state.
- [x] 10.28 Keep node Details, edge selection, and connection ports available for workflows using shaped root nodes; preserve their shape when serializing graph edits.
- [x] 10.29 Render placement targets as removable badges in node Details and let Add enter linked-preview picking until one placement is selected or Done is chosen; preserve the Screen and state when the last placement is removed, keep all selected placements clear, and blur unrelated preview branches.
