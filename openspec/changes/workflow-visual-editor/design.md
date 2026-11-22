## Context

Screen-owned workflows are `.mmd` Mermaid flowcharts. `WorkflowEditor` renders them to SVG, selects nodes, validates Mermaid syntax, and interprets each node's `click` directive as a `specux://screen/...` Screen/state/placement target. The Source view edits Mermaid directly. The Details inspector should identify the selected node and show its configured Screen/state/placement target while retaining the linked Screen preview.

Mermaid is the persisted format for workflow structure, labels, and target directives. Workflow node positions are transient diagram presentation state: they are retained during the active Workflow diagram session, are cleared when leaving that mode or opening another workflow, and are never serialized to the `.mmd` file. Existing workflow requirements allow multiple placement targets only when they share one Screen and normalized state. Workflow-node specs and links are keyed by node ID, so a label-derived ID change must migrate those references and any associated spec path.

## Goals / Non-Goals

**Goals:**
- Support pointer-first editing of nodes, edges, labels, and Screen/state/placement links in the diagram.
- Show the selected node's identity, visible label, and configured target in the Details inspector.
- Keep graph edits, validation, undo/redo, save state, and recovery drafts consistent with the existing Mermaid Source editor.
- Derive node IDs from visible labels and keep edges, targets, and linked node specs consistent when a label changes.
- Keep the Mermaid Source view available and avoid silently discarding unsupported Mermaid syntax.
- Make every node directly movable and keep its connections visually attached while it moves.
- Keep manually arranged positions out of persisted workflow source.

**Non-Goals:**
- Replace Mermaid as the persisted workflow format.
- Execute workflows or infer them from Screen behavior.
- Persist freeform node positioning in Mermaid source or project files.
- Edit arbitrary Mermaid constructs through structured controls when their meaning cannot be represented by the supported graph model.

## Decisions

### Use a normalized graph model for direct editing, serialized to Mermaid

Parse supported flowchart declarations, edges, and SpecUX `click` directives into an editor model containing direction, stable node IDs and labels, labeled directed edges, and each node's Screen/state/placement target set. Graph controls edit this model; a deterministic serializer writes the corresponding Mermaid source back to the existing `.mmd` file.

The supported node declarations include the double-circle form `id(("label"))` and stadium form `id("label")` used by Screen-owned workflow roots. Preserve each node's shape when serializing edits so enabling graph controls does not normalize or replace it.

The Mermaid library is used for syntax validation and rendering, not as a serializer. A source-preserving parser/serializer for the supported subset is necessary because Mermaid does not expose a stable public graph-editing API. If parsing finds unsupported syntax, keep the exact source intact, show an actionable warning, and make graph editing unavailable until the source is brought back into the supported subset. Source editing and its existing validation remain available.

**Alternative considered:** Rebuild Mermaid text with regular expressions after every edit. Rejected because node declarations, edge labels, comments, and `click` directives can be quoted or reordered; partial text replacement risks corrupting valid workflows.

### Make drag gestures explicit and non-conflicting

- **Add node:** activate Add Node, then click or drag from an empty diagram location. Show a live preview from pointer-down, commit at pointer release, and immediately edit the new node's visible label.
- **Move node:** drag the node body. Store its diagram coordinates in editor-local state keyed by the active workflow path and node ID. Reapply these coordinates after Mermaid rerenders; clear them when leaving Workflow diagram mode or changing workflows.
- **Navigate canvas:** use an SVG viewBox as a transient camera over an unbounded diagram coordinate plane. Drag empty canvas or use Space+drag to pan; use wheel or the workflow zoom controls to zoom around the pointer or canvas center. Do not clamp node positions to the currently visible viewBox.
- **Remove node:** select a node and activate its delete control or press Delete outside a text editor. Its incident edges are removed in the same edit; its workflow-node spec file is preserved as unlinked documentation.
- **Connect nodes:** render the selection box and eight resize-style connection ports as an SVG overlay outside Mermaid's node group, isolating their appearance from workflow `classDef` styles. Show the overlay for the selected node only, with ports on its selection-box corners and edge midpoints. Drag any port to a destination node using pointer events and pointer capture. Keep node-body drag reserved for moving nodes. Draw an in-progress edge during the gesture; commit only when released over a valid destination node. Remove any existing selection frame before drawing a new one so repeated selection cannot stack outlines.
- **Remove edge:** select the edge and activate its delete control.
- **Select edge:** place an invisible, constant-screen-width SVG stroke target behind each visible edge path. Bind selection and label editing to both paths while leaving the visible edge style untouched. Exclude the hit target from canvas pan and node-placement gesture detection so pointer capture does not steal edge clicks.
- **Edit labels:** click/double-click a node or edge label to edit inline. Commit on Enter or blur; Escape cancels. A committed node label generates a unique slug ID and updates its edge endpoints, target directive, workflow-spec references, and associated node-spec path. Edge labels do not affect IDs.
- **Manage targets:** set Screen and state in the workflow node's Details properties. Show placement targets as removable badges in Details. Add starts a placement-picking mode on the linked Screen preview; selecting a placement adds its badge and exits the mode, while Done can cancel an active pick. Add can be activated again to choose another placement. Dragging a placement from Layers remains supported. A placement may be added only if it shares the node's Screen and normalized state; reject incompatible additions without changing existing targets. Removing the last placement clears only the placement list, preserving the node's Screen and state target. Apply preview focus dimming to workflow previews using all attached placement paths as focus targets; the selected placements and their ancestors and descendants remain clear while unrelated branches are blurred.

Graph structure changes remain single undoable edits through the existing source pipeline. Node-position changes are transient layout state, do not edit the source or enter source undo history, and are retained only while the same Workflow diagram mode remains active.

### Show details for the selected node

The Details inspector identifies the selected node by its ID and visible label, reports its configured Screen, Screen State, and placement targets, and lists incoming and outgoing edges in separate boxed sections matching the existing Screen property-list presentation. Each edge has a distinct row showing its label and the other endpoint's visible node label without repeating the selected node. It does not expand attached Screen or placement properties and does not duplicate the main editor canvas with a separate Workflow preview section or Screen summary. The label is editable and its ID is derived from the label. Screen and Screen State use dropdowns; placement targets remain displayed and managed through the existing chips. The first node mentioned in Mermaid source order is the Workflow root node and must target the Screen that owns the Workflow, even if graph edges form a cycle. Its declaration uses Mermaid's `:::workflowRoot` shorthand, with its appearance defined by `classDef workflowRoot` in the workflow source. This namespaced class avoids Mermaid's structural `.root` group, which contains all diagram edges and nodes. When a cycle leaves every node with an incoming arrow, the editor still uses the first source-order node as the start and initial selection instead of reporting that the Workflow has no entry point. Its Screen is shown read-only, its Screen State remains editable, and it cannot be deleted through graph controls or the Delete shortcut. Graph edits cannot assign it a different Screen; a mismatched Screen target in Mermaid Source is a validation error. Changing Screen on other nodes resets the state to Default and clears placements associated with the previous Screen, while leaving the dropdown available for another Screen change. Changing only Screen State preserves placements. Each target change refreshes the main editor canvas to show the selected node's linked Screen, state, and placements without changing the selected node. The Label, Screen, and Screen State controls remain visible during graph saves, are temporarily disabled when edits cannot be accepted, and become editable again when saving completes. Selecting a workflow node takes precedence over Screen Details preserved from before entering Workflow mode. Nodes without a valid target still show their identity and report the missing or invalid target. The main editor canvas continues to show the linked Screen preview.

Selecting a rendered edge path or edge label clears node selection and shows edge Details instead. Edge Details identify the source and destination by visible node label and provide an editable Label field. Committing a new label updates Mermaid source through the graph edit pipeline; an empty label serializes as an unlabeled edge.

Discrete graph actions start rendering immediately instead of using the source editor's typing debounce. The Mermaid render remains the validation step for serializer-generated source, and the active workflow's parsed spec-link map is reused rather than rescanning project specs for each graph action. Source text typing retains its existing debounce and explicit syntax validation.

### Show general workflow details when no node is selected

Clicking empty space in the workflow diagram clears the selected node. A pan, node-add, or edge-connect gesture is not an empty-space click and must retain its existing behavior. When no node is selected, Details shows general properties for the active workflow instead of node properties or a blank panel. Description is edited in a multiline field and stored as all text inside the workflow's opening and closing `---` delimiters. There is no separate guidance marker or other header content; editing Description replaces the full block. The existing workflow source persistence and save-state behavior applies to the edit.

**Alternative considered:** Add only a form-based inspector for node links. Rejected as the sole editing surface because it would not cover the requested node/edge creation and deletion mechanics.

### Derive workflow-node identity from its label

Creating or renaming a node generates a unique supported Mermaid ID from its visible label, adding a numeric suffix when needed. Renaming updates the node's edge endpoints and target directive in the same graph edit. It also updates loaded workflow-spec references and migrates an associated node-specific Markdown spec to the path for the new ID. If that path is already occupied, the label edit is rejected without changing the graph or its references. Deleting a node removes its diagram relationships but does not delete its node-specific Markdown spec.

### Reuse existing workflow validation and target semantics

Target chips serialize to one `click` directive per node. A node may contain repeated `placement` parameters only for placements on the same Screen and normalized state. Invalid or missing targets remain visible with the current warning behavior; invalid drag/drop attempts do not replace valid target data.

## Risks / Trade-offs

- **Supported Mermaid syntax is narrower than all Mermaid flowcharts** → Detect unsupported constructs before editing; preserve original source and explain how to return to Source mode rather than normalizing or dropping content.
- **Mermaid re-layout may move nodes after graph edits** → Reapply editor-local node coordinates after each render while the same Workflow diagram is active.
- **Pointer gestures can confuse movement with edge creation** → Give the node body and selected-node connection ports separate hit targets, use pointer capture for both gestures, and show a live edge preview while connecting.
- **Moving a node can visually disconnect its edges** → Recompute incident edge paths and labels from the moved endpoint geometry during and after a drag.
- **Deleting a node can orphan contextual documentation** → Preserve its workflow-node spec as unlinked documentation, matching existing behavior.
- **Source and graph views can become stale relative to each other** → Route each completed graph edit through the existing source update, validation, undo/redo, and recovery-draft mechanisms; disable graph editing while source is invalid or unsupported.
- **A label-derived node ID may collide with a node-spec path** → Detect the collision before editing and reject the change without partially migrating project files.
- **Fast graph edits could bypass validation** → Use Mermaid rendering as the validation boundary for serializer-generated graph source and retain the existing explicit parse path for hand-edited source.

## Migration Plan

No file migration is required. Existing workflows remain `.mmd` files and continue to open in Source mode. Supported workflows gain graph editing; unsupported syntax remains readable and editable in Source mode with graph controls disabled.

## Open Questions

- This design treats “attachments” as the existing Screen/state/placement links on workflow nodes. If separate files or specs are intended, the target-chip and drop-source design needs to be revised before implementation.
- Node positions are deliberately transient and are not restored after leaving Workflow diagram mode, reloading the application, or reopening the workflow.
