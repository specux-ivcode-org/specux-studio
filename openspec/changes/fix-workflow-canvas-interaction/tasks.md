## 1. Workflow SVG viewport

- [x] 1.1 Normalize Mermaid's generated SVG sizing after every editable workflow render so it fills the visible diagram viewport.
- [x] 1.2 Initialize and reset the workflow camera only after the diagram has nonzero measured dimensions; preserve pan and zoom during ordinary rerenders.
- [x] 1.3 Add focused tests for single-node SVG sizing and for full-viewport pointer coordinate mapping.
- [x] 1.4 Let selection-box connection ports begin edge gestures without the canvas capture handler starting pan or node placement.

## 2. End-to-end interaction verification

- [x] 2.1 Verify in the browser that a newly created workflow can place a node away from its start node and connect the two nodes.
- [x] 2.2 Run focused workflow editor tests, project lint, and OpenSpec validation.

## 3. Recalculate edge routes while moving nodes

- [x] 3.1 Recalculate edge routes from current node bounds on each drag update, avoiding node collisions instead of deforming cached Mermaid paths.
- [x] 3.2 Keep edge labels and hit targets synchronized with the recalculated paths; add focused routing regression coverage.
- [x] 3.3 Verify collision-aware routes during a browser node drag; run focused tests, lint, and OpenSpec validation.
