## Why

Workflows can currently be navigated as diagrams, but meaningful edits require changing Mermaid source by hand. A pointer-driven editor will make adding and removing workflow steps, connecting them, editing labels, and managing their Screen targets accessible without losing the source view for advanced edits.

## What Changes

- Add visual node creation, deletion, and label editing.
- Keep the first source-order node undeletable through graph controls and keyboard shortcuts.
- Mark the first source-order node with Mermaid's `:::workflowRoot` shorthand and define its style with `classDef workflowRoot`.
- Show the selected node's identity, Screen/state/placement target, and incoming/outgoing edge lists in the existing boxed property-list style.
- Keep the Details inspector focused on the selected node; the main editor canvas remains the linked Screen preview.
- Clear node selection when the user clicks empty space in the workflow diagram, and show general workflow properties in Details.
- Allow the multiline workflow header description to be edited from general workflow properties.
- Edit the selected node's label, Screen, and Screen State from the Details inspector, with its ID derived from its label.
- Allow every workflow node to be repositioned by dragging it in the diagram; keep positions only for the active Workflow diagram session.
- Provide an unbounded, pannable and zoomable workflow workspace like the Screen canvas.
- Keep discrete graph edits responsive by avoiding the source-typing debounce and redundant validation work.
- Add direct drag-to-connect edge creation and deletion, plus edge-label editing.
- Allow users to attach and detach Screen, state, and placement targets on workflow nodes.
- Keep Mermaid source editing available and keep the `.mmd` workflow file as the persisted representation.
- Preserve existing workflow validation, warnings, navigation, and linked node-spec behavior.

## Capabilities

### New Capabilities
- `workflow-visual-editing`: Edit workflow graph structure, labels, and Screen/state/placement targets through direct manipulation.

### Modified Capabilities

## Impact

- Affects the Workflow editor, workflow graph rendering and selection, Screen/layer drag sources, persistence, and focused UI tests.
- Continues to store workflows in Screen-owned Mermaid `.mmd` files, including existing `click` directives used for Screen targets and node specs.
- Introduces no new runtime dependency.
