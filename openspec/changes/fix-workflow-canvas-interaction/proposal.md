## Why

New workflows open with a Mermaid SVG whose inline maximum width can constrain it to the intrinsic diagram width while the editor stretches its height to fill the canvas. This leaves most of the visible workspace outside the SVG viewport, making node placement and edge creation unreliable or impossible.

## What Changes

- Ensure the rendered workflow SVG fills the diagram viewport without Mermaid's intrinsic maximum width constraining it.
- Initialize and reset the workflow camera to fit the visible canvas while keeping the graph's content reachable.
- Preserve pointer-coordinate mapping and edge connection hit testing across the full visible canvas.
- Recalculate collision-aware edge routes from current node positions while nodes are moved.
- Add regression coverage for one-node and multi-node workflow sizing and interaction.

## Capabilities

### New Capabilities
- `workflow-canvas-interaction`: Workflow graph rendering and pointer interactions use the full visible canvas.

### Modified Capabilities

## Impact

- Affects Mermaid SVG post-processing, workflow camera initialization, workflow node placement and edge gestures, and focused workflow editor tests.
- No new runtime dependencies or changes to the persisted Mermaid workflow format.
