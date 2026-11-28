## ADDED Requirements

### Requirement: Pointer-driven workflow graph editing
The Studio SHALL enable direct graph editing for Screen-owned workflows in Workflow mode. It SHALL keep linked or read-only workflow views non-editable and SHALL retain Mermaid Source access.

#### Scenario: Edit owned workflow
- **WHEN** the user opens a supported Screen-owned workflow in Workflow mode
- **THEN** node and edge editing controls are available in the diagram
- **AND** the Mermaid Source view remains available

#### Scenario: View a read-only linked workflow
- **WHEN** the user opens a linked workflow in a read-only Spec view
- **THEN** graph editing controls are unavailable
- **AND** the workflow remains navigable according to the existing linked-view behavior

#### Scenario: Edit a workflow with a shaped root node
- **WHEN** a Screen-owned workflow uses Mermaid's `id(("label"))` double-circle or `id("label")` stadium syntax for its root
- **THEN** the workflow remains graph-editable
- **AND** node selection, Details, edge selection, and connection ports remain available
- **AND** graph edits preserve the node's shape in Mermaid Source

### Requirement: Add, move, and remove workflow nodes
The Studio SHALL allow a user to add a node by activating Add Node and clicking the diagram at the desired location. Every node SHALL be repositionable by dragging its body without creating an edge. Node positions SHALL be retained only while the corresponding Workflow diagram remains active, SHALL reset when leaving Workflow diagram mode or changing workflows, and SHALL NOT be written into Mermaid source or saved as workflow content. A new node SHALL receive a unique stable ID and an editable default label. Removing a selected node using the node delete control SHALL remove its incident edges and SHALL preserve any node-specific spec as unlinked documentation.

The workflow diagram SHALL provide an unbounded workspace that can be panned from empty canvas and zoomed without limiting how far a node can be repositioned from its initial Mermaid layout.

#### Scenario: Add a node at a chosen location
- **WHEN** the user activates Add Node and clicks an available diagram location
- **THEN** a node with a unique ID is added at that location
- **AND** its visible label is ready for editing

#### Scenario: Preview and place a node by dragging
- **WHEN** the user activates Add Node and presses on an available diagram location
- **THEN** a visible node preview appears immediately and follows the pointer
- **AND** releasing the pointer adds the node at that location
- **AND** its visible label is ready for editing

#### Scenario: Move a node
- **WHEN** the user drags a node body to another location in the Workflow diagram
- **THEN** the node moves without changing its ID, label, edges, or targets
- **AND** connected edges remain attached to the node

#### Scenario: Pan and zoom the workflow workspace
- **WHEN** the user drags empty canvas or uses Space+drag to pan, or uses the wheel or zoom controls
- **THEN** the workflow viewport moves or zooms without imposing a fixed canvas boundary
- **AND** nodes can be moved beyond the initially rendered Mermaid viewBox and recovered by panning

#### Scenario: Retain positions only during the Workflow diagram session
- **WHEN** the user moves nodes and continues editing the same Workflow diagram
- **THEN** the moved positions are retained across graph rerenders
- **AND** switching to Source mode, leaving Workflow mode, or opening another workflow clears those positions
- **AND** no node position data is written to Mermaid source or saved workflow files

#### Scenario: Remove a node with edges
- **WHEN** the user selects a node and activates its delete control
- **THEN** the node and all incident edges are removed as one undoable edit
- **AND** any node-specific spec file is preserved as unlinked documentation

#### Scenario: Delete a selected node from the keyboard
- **WHEN** the user selects a node and presses Delete outside a text editor
- **THEN** the selected node and all incident edges are removed as one undoable edit
- **AND** Delete does not remove a node while focus is in a text editor or dialog

#### Scenario: Remove the Screen target from a node
- **WHEN** the user removes a node's Screen target
- **THEN** the node remains in the graph
- **AND** the existing missing-target diagnostic is shown

### Requirement: Edit node and edge labels
The Studio SHALL allow users to edit visible node labels and edge labels inline using pointer interaction. A committed node label SHALL generate a unique supported ID from the label and update the node's edge endpoints and Screen-target directive. Any linked workflow-spec references and node-specific spec path SHALL be migrated to the new ID in the same undoable edit. Edge labels SHALL NOT affect node IDs. Label edits SHALL be committed or canceled without requiring Mermaid source editing.

#### Scenario: Edit a node label
- **WHEN** the user activates a node label for editing, changes its text, and commits
- **THEN** the diagram and Mermaid source show the new label
- **AND** the node ID is derived from the new label
- **AND** its edges, target link, and associated behavior spec remain linked to the renamed node

#### Scenario: Cancel a label edit
- **WHEN** the user cancels an active inline label edit
- **THEN** the original label remains unchanged in the graph and source

#### Scenario: Reject a label-derived ID whose spec path is occupied
- **WHEN** a node label change would move its linked behavior spec to a path already used by another file
- **THEN** the label and ID remain unchanged
- **AND** the Studio reports why the edit was rejected

#### Scenario: Edit an edge label
- **WHEN** the user activates an edge label, changes its text, and commits
- **THEN** the edge displays the new label and the Mermaid source contains the matching edge label

### Requirement: Edit selected workflow node properties
The Studio SHALL expose the selected node's label, Screen, and Screen State as editable properties in the Details inspector. The node ID SHALL be read-only and derived from its label. Screen and Screen State SHALL be selected from available project Screens and the selected Screen's available states. Placement targets SHALL remain displayed and managed by the existing target chips.

#### Scenario: Edit the selected node label in Properties
- **WHEN** the user changes and commits the selected node's Label property
- **THEN** the node ID is regenerated from the label
- **AND** the graph, Mermaid source, and linked node references are updated together

#### Scenario: Change a selected node's Screen
- **WHEN** the user selects another Screen from the Screen dropdown
- **THEN** the node target uses that Screen and the Default Screen State
- **AND** placements from the previous Screen are cleared
- **AND** the linked Screen preview updates to the selected Screen while the node remains selected
- **AND** the Screen dropdown remains available so the user can choose another Screen

#### Scenario: Change a selected node's Screen State
- **WHEN** the user selects an available Screen State from the State dropdown
- **THEN** the node target uses that state
- **AND** its current placement targets remain unchanged
- **AND** the linked Screen preview updates to the selected state while the node remains selected

### Requirement: Keep the Workflow start node on its owning Screen
The Studio SHALL keep the first node mentioned in Mermaid source order on the Screen that owns the Workflow. Its Screen property SHALL be read-only in the Details inspector, while its Screen State remains editable. This rule SHALL apply even when graph edges form a cycle. A source edit that assigns the start node to another Screen SHALL be reported as a validation error.
The Studio SHALL prevent users from deleting the first source-order node through the graph delete control or the Delete keyboard shortcut.
The first source-order node SHALL use Mermaid's `:::workflowRoot` shorthand and the workflow SHALL define the style with `classDef workflowRoot`, avoiding Mermaid's structural `root` group class.

#### Scenario: Inspect the start node Screen
- **WHEN** the selected node is the first node mentioned in Mermaid source order
- **THEN** its Screen is shown as a read-only property fixed to the Workflow's owning Screen
- **AND** its Screen State remains editable

#### Scenario: Prevent deleting the start node
- **WHEN** the user selects the first node mentioned in Mermaid source order and activates the node delete control or presses Delete
- **THEN** the node and its incident edges remain in the Workflow
- **AND** the node delete control is disabled

#### Scenario: Assign the Mermaid workflow-root class and style
- **WHEN** a supported Workflow diagram is rendered
- **THEN** the first node mentioned in source order uses the `:::workflowRoot` class shorthand
- **AND** a `classDef workflowRoot` directive in the workflow source defines its style
- **AND** the style does not affect the Mermaid diagram's structural root group or its edges

#### Scenario: Use the designated start node in a cyclic workflow
- **WHEN** every node has an incoming directed arrow
- **THEN** the first source-order node remains the Workflow start node and initial selection
- **AND** the Workflow does not report that it has no entry point

#### Scenario: Reject a different Screen for the start node
- **WHEN** a graph edit or target drop would assign the start node to a Screen other than the Workflow's owning Screen
- **THEN** the edit is rejected and the existing target is preserved

#### Scenario: Report a source edit that changes the start node Screen
- **WHEN** Mermaid Source assigns the start node to a Screen other than the Workflow's owning Screen
- **THEN** the Workflow displays a validation error identifying the required owning Screen
- **AND** graph editing remains unavailable until the source is corrected

#### Scenario: Keep workflow property controls visible during save
- **WHEN** a graph edit is saving or the user selects another workflow node
- **THEN** the Label, Screen, and Screen State controls remain visible in Details
- **AND** controls are disabled only while graph edits are temporarily unavailable
- **AND** controls become editable again when saving completes

#### Scenario: Show connected edges without attached item properties
- **WHEN** the user selects a workflow node with Screen or placement targets and connected edges
- **THEN** the Details inspector keeps the node's target fields and placement chips
- **AND** lists outgoing and incoming edges in separate boxed sections, each with a distinct row showing its label and the other endpoint's visible node label
- **AND** does not expand the attached Screen or placement properties
- **AND** does not show a separate Workflow preview heading, read-only explanation, or Screen summary in Details
- **AND** the main editor canvas continues to preview the linked Screen

### Requirement: Show selected workflow node details
The Studio SHALL show the selected workflow node's stable ID, visible label, configured Screen, Screen State, placement targets, and incident edges in the Details inspector. Incoming and outgoing edges SHALL be listed in separate boxed sections matching the existing Screen property-list presentation. Each edge SHALL have a distinct row showing its label and the other endpoint's visible node label without repeating the selected node. Rows SHALL preserve edge direction. A node without a valid target SHALL still show its identity and the applicable missing-target diagnostic. The main editor canvas SHALL continue to show the linked Screen preview; Details SHALL NOT duplicate it with a Workflow preview heading, read-only explanation, or Screen summary.

#### Scenario: Inspect a selected workflow node
- **WHEN** the user selects a workflow node
- **THEN** the Details inspector shows its ID and visible label
- **AND** shows its Screen, Screen State, and placement targets when configured
- **AND** lists outgoing and incoming edges in separate boxed sections, with a distinct row per edge pairing its label with the other node's visible label
- **AND** the main editor canvas retains the linked Screen preview without a duplicate Details summary

#### Scenario: Inspect a node without a valid target
- **WHEN** the user selects a node with no valid Screen target
- **THEN** the Details inspector still shows the node's ID and visible label
- **AND** reports that its target is missing or invalid

### Requirement: Show and edit selected workflow edge details
The Studio SHALL allow a user to select an edge by clicking its path or label. Selecting an edge SHALL clear any selected node and show the selected edge's label and source and destination node labels in Details. The label SHALL be editable from Details and committed through the existing graph source, validation, save-state, undo/redo, and recovery-draft pipeline. Clearing the label SHALL make the edge unlabeled.

#### Scenario: Select a workflow edge
- **WHEN** the user clicks a rendered workflow edge or its label
- **THEN** the edge becomes selected and any selected node is cleared
- **AND** Details shows the edge's source and destination labels and an editable Label field

#### Scenario: Edit a selected edge label in Details
- **WHEN** the user changes and commits the selected edge's Label field
- **THEN** the diagram and Mermaid source show the updated edge label
- **AND** the edit is available to undo and redo

#### Scenario: Clear a selected edge label in Details
- **WHEN** the user clears and commits the selected edge's Label field
- **THEN** the edge remains connected between the same nodes without a label
- **AND** the Mermaid source contains the unlabeled edge

### Requirement: Show and edit general workflow properties
The Studio SHALL clear the selected workflow node when the user clicks empty space in the workflow diagram. The Details inspector SHALL then show general properties for the active workflow, including a multiline Description field. All text between the opening and closing `---` delimiters SHALL be the Description. Editing Description SHALL replace that entire text block; no special marker SHALL be required. Empty-space clicks SHALL NOT interfere with panning, node creation, or edge-connection gestures.

#### Scenario: Clear node selection from empty diagram space
- **WHEN** a workflow node is selected and the user clicks empty space in the diagram
- **THEN** the node is unselected
- **AND** the Details inspector shows the active workflow's general properties instead of the selected node's properties

#### Scenario: Edit a multiline workflow header description
- **WHEN** the user enters and commits a multiline Description in the general workflow properties
- **THEN** the description block in the workflow's `---` header is updated
- **AND** the full text between the delimiters is replaced by the entered Description
- **AND** the workflow source and save state reflect the change

#### Scenario: Read a multiline workflow header
- **WHEN** the workflow header contains multiple lines
- **THEN** the Description field contains all lines between the `---` delimiters
- **AND** saving an edited Description replaces the full header content

#### Scenario: Preserve diagram gestures while clearing selection
- **WHEN** the user starts a pan, node-add, or edge-connection gesture from empty diagram space
- **THEN** the gesture retains its existing behavior
- **AND** it is not treated as a click that clears node selection

#### Scenario: Preserve node selection after pointer capture
- **WHEN** the user clicks or finishes moving a node and the browser retargets the resulting click to the diagram canvas
- **THEN** the node remains selected
- **AND** the Details inspector continues to show that node's properties

### Requirement: Create and remove workflow edges by dragging
The Studio SHALL show one solid blue selection box and eight resize-style connection ports on the selected node only, positioned at the box corners and edge midpoints. The selection box and ports SHALL be rendered outside Mermaid's node group so node `classDef` styles cannot affect them. Re-selecting a node SHALL NOT duplicate its selection box. The Studio SHALL allow users to create a directed edge by dragging any selected-node port to a destination node, using pointer interactions that do not depend on native HTML drag-and-drop. Dragging a node body SHALL reposition that node and SHALL NOT create an edge. It SHALL allow a selected edge to be removed using its delete control without deleting either endpoint. Edge additions and removals SHALL be undoable edits.
Workflow edges SHALL have a pointer hit target wider than the visible edge stroke so they are easier to select, without changing their normal visible width.

#### Scenario: Connect two nodes
- **WHEN** the user selects a source node and drags one of its selection-box ports to a destination node
- **THEN** a directed edge is created from the source to the destination
- **AND** the diagram and Mermaid source are updated

#### Scenario: Show connection ports on the selected node only
- **WHEN** a workflow node is selected
- **THEN** its selection box shows connection ports on its boundary
- **AND** all other workflow nodes have no visible connection ports
- **AND** selecting the node repeatedly does not stack additional selection boxes

#### Scenario: Move a node without connecting it
- **WHEN** the user drags a node body rather than its connection port
- **THEN** only the node position changes
- **AND** no edge is created

#### Scenario: Remove an edge
- **WHEN** the user selects an edge and activates its delete control
- **THEN** only that edge is removed
- **AND** both endpoint nodes remain

#### Scenario: Select an edge near its visible stroke
- **WHEN** the user clicks near a workflow edge, within its wider pointer hit target
- **THEN** that edge is selected without requiring a click directly on the visible stroke
- **AND** the visible edge width remains unchanged
- **AND** the hit target is not treated as empty canvas for pan or node-placement gestures

### Requirement: Attach and detach Screen targets on workflow nodes
The Studio SHALL allow users to set a node's Screen and Screen State through its Details properties and show its placement targets as removable badges in Details. Activating Add SHALL make placements on the linked Screen preview selectable; selecting one placement SHALL add its badge and exit picking mode. Add MAY be activated again to select another placement, and Done SHALL cancel an active pick. Placement targets SHALL be added through this Details picker, not by dragging from the Layers UI. A node's placement targets SHALL resolve to the same Screen and normalized state and SHALL serialize as one Mermaid `click` directive with repeated `placement` parameters. An incompatible placement selection SHALL preserve the existing targets and report why it was rejected.

#### Scenario: Attach a placement
- **WHEN** the user activates Add in the node's Placements Details and selects a placement on the linked Screen preview
- **THEN** the placement appears as an attached target on that node
- **AND** the Mermaid `click` directive includes the placement with the node's Screen and state
- **AND** placement picking ends and the action returns to Add

#### Scenario: Finish adding placements
- **WHEN** the user activates Add and then activates Done without selecting a placement
- **THEN** placement picking ends
- **AND** the selected node's placement badges remain unchanged in Details

#### Scenario: Set Screen and state in workflow Details
- **WHEN** the user changes a workflow node's Screen or Screen State in Details
- **THEN** the node's Screen and state target are updated
- **AND** no Screen State drag handle is required in Screen Details

#### Scenario: Attach a second compatible placement
- **WHEN** the user attaches another placement from the same Screen and normalized state
- **THEN** both placements are shown on the node
- **AND** both are encoded in the same `click` directive
- **AND** both placements are clearly highlighted in the linked Screen preview without either being blurred
- **AND** unrelated preview branches remain blurred

#### Scenario: Reject an incompatible placement
- **WHEN** the user drops a placement from a different Screen or normalized state onto a node
- **THEN** the drop is rejected with a clear diagnostic
- **AND** the node's existing targets remain unchanged

#### Scenario: Detach one target
- **WHEN** the user activates the removal control for one attached placement
- **THEN** only that placement is removed
- **AND** the remaining targets and their Screen/state are preserved

#### Scenario: Detach the last placement
- **WHEN** the user removes a node's last attached placement
- **THEN** the placement is removed while the node's Screen and Screen State target remain
- **AND** the node continues to preview that Screen and state

#### Scenario: Attach a placement from Workflow Details
- **WHEN** the user activates Add and selects a placement on the linked Screen preview
- **THEN** the placement appears as an attached target on that node
- **AND** the Mermaid `click` directive includes the placement with the node's Screen and state

### Requirement: Preserve Mermaid source and unsupported syntax
The Studio SHALL keep the existing `.mmd` file as the persisted workflow representation and SHALL synchronize every valid graph edit to Mermaid source through existing validation and persistence behavior. If a workflow contains syntax outside the graph editor's supported subset, the Studio SHALL preserve the source exactly, disable graph editing for that workflow, and explain that Source mode is required.

#### Scenario: Save a graph edit
- **WHEN** the user completes a valid graph edit
- **THEN** the Mermaid source, save state, validation state, and recovery draft reflect the edit
- **AND** the edit is available to undo and redo

#### Scenario: Apply a discrete graph edit promptly
- **WHEN** the user adds, removes, or connects a graph item
- **THEN** the diagram update starts without the source-typing debounce
- **AND** the Mermaid render validates the generated source without a redundant validation pass
- **AND** existing workflow-spec associations are reused for the update

#### Scenario: Open a workflow with unsupported syntax
- **WHEN** a workflow contains valid Mermaid syntax that the graph editor cannot safely represent
- **THEN** the original source remains unchanged and accessible
- **AND** graph editing is disabled with an actionable explanation
