## ADDED Requirements

### Requirement: Workflow diagram interactions cover the visible canvas

The Studio SHALL size the editable workflow SVG to cover the full visible workflow diagram viewport, independent of Mermaid's intrinsic or inline maximum width. The workflow camera and pointer coordinate mapping SHALL use that same measured viewport. Users SHALL be able to place nodes throughout the visible canvas and complete edge connections to nodes placed there.
When a user moves a node, the Studio SHALL recalculate editable workflow edge routes from current node positions, avoiding node bounds and minimizing route crossings and overlaps. It SHALL NOT preserve or deform paths computed for stale node positions. Edge labels and edge hit targets SHALL follow the recalculated paths.

#### Scenario: Open a newly created one-node workflow
- **WHEN** the user creates and opens a new workflow containing only its start node
- **THEN** the SVG interaction surface covers the visible workflow diagram
- **AND** the start node is visible within the usable canvas

#### Scenario: Place a node away from the start node
- **WHEN** the user adds a node at a visible empty point elsewhere in the workflow diagram
- **THEN** the node is committed at that point and remains visible

#### Scenario: Connect nodes across the canvas
- **WHEN** the user drags a connection port from one node to another node anywhere in the visible workflow diagram
- **THEN** the edge gesture reaches the destination node and creates the directed edge

#### Scenario: Start a connection from a selection-box port
- **WHEN** the user presses a connection port on the selected node
- **THEN** the gesture starts an edge preview instead of panning the canvas or placing a node

#### Scenario: Rerender while preserving the camera
- **WHEN** Mermaid rerenders the graph after a source or graph edit
- **THEN** the SVG continues to cover the visible workflow diagram
- **AND** the current workflow camera remains unchanged

#### Scenario: Move a node while recalculating edge routes
- **WHEN** the user moves a workflow node
- **THEN** workflow edge paths are recalculated from the current node bounds during the drag
- **AND** routes avoid intervening node bounds and minimize crossings with other workflow edges
- **AND** each edge remains attached to its source and target nodes
- **AND** edge hit targets and labels follow the recalculated paths
