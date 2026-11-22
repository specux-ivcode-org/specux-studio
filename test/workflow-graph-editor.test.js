const assert = require("node:assert/strict");
const test = require("node:test");

async function loadWorkflowEditor() {
  return import("../frontend/browser/WorkflowEditor.mjs");
}

/** Creates an editor harness that captures complete graph source mutations. */
async function createGraphEditor(source) {
  const { WorkflowEditor } = await loadWorkflowEditor();
  const { serializeWorkflowGraph } = await import(
    "../frontend/browser/WorkflowGraphModel.mjs"
  );
  const state = {
    viewingWorkflow: true,
    viewingSpec: false,
    activeWorkflowPath: "screens/home/workflows/main.mmd",
    workflowScreenIndex: 0,
    screens: [{ id: "home", file: "screens/home/screen.yml", data: { id: "home" } }],
    projectFilePaths: [],
    specSources: new Map(),
    createdSpecDrafts: new Map(),
    createdSpecFiles: new Set(),
    workflowSources: new Map([["screens/home/workflows/main.mmd", source]]),
    invalidWorkflowFiles: new Map(),
    selectedWorkflowNodeId: null,
    isSaving: false
  };
  let nodeSpecActive = false;
  const panel = {
    classList: {
      contains: (name) => name === "workflow-node-spec-active" && nodeSpecActive
    }
  };
  const changes = [];
  const warnings = [];
  const editedFiles = [];
  const deletedFiles = [];
  const editor = Object.create(WorkflowEditor.prototype);
  editor.state = state;
  editor.services = {
    byId(id) {
      if (id === "workflow-editor-panel") return panel;
      return null;
    },
    validation: {
      getWorkflowNodeSpecPath: (screenId, workflowPath, nodeId) =>
        `screens/${screenId}/specs/workflow-main-${nodeId}.md`
    },
    loadText: async () => "",
    markEdited: (filePath) => editedFiles.push(filePath),
    markDeleted: (filePath) => deletedFiles.push(filePath),
    beginEditTransaction() {},
    endEditTransaction() {},
    renderNavigation() {}
  };
  editor.selectedWorkflowEdgeId = null;
  editor.addNodePending = false;
  editor.workflowSpecLinks = new Map();
  editor.workflowPositions = new Map();
  editor.pointerGesture = null;
  editor.applyGraphEdit = (graph) => {
    const updated = serializeWorkflowGraph(graph);
    state.workflowSources.set(state.activeWorkflowPath, updated);
    changes.push(updated);
    return true;
  };
  editor.showGraphWarning = (message) => warnings.push(message);
  return {
    editor,
    panel,
    setNodeSpecActive: (active) => { nodeSpecActive = active; },
    state,
    changes,
    warnings,
    editedFiles,
    deletedFiles
  };
}

test("adds a node from the armed diagram-click action and keeps its ID stable", async () => {
  const { editor, state, changes } = await createGraphEditor(
    'flowchart TD\n  start["Start"]\n'
  );
  editor.addNodePending = true;
  editor.getDiagramPoint = () => ({ x: 123, y: 45 });
  editor.handleDiagramClick({ target: { closest: () => null } });

  assert.equal(changes.length, 1);
  assert.equal(state.selectedWorkflowNodeId, "new-step");
  assert.deepEqual(editor.workflowPositions.get("new-step"), { x: 123, y: 45 });
  assert.match(state.workflowSources.get(state.activeWorkflowPath), /new-step\["New step"\]/);
  assert.equal(editor.addNodePending, false);
  assert.equal(editor.pendingNodeLabelEditId, "new-step");

  const label = {};
  const node = { querySelector: () => label };
  const diagram = { querySelectorAll: () => [node] };
  let editRequest = null;
  editor.services = { byId: () => diagram };
  editor.getNodeId = () => "new-step";
  editor.startInlineLabelEdit = (...args) => { editRequest = args; };
  editor.startPendingNodeLabelEdit(state.activeWorkflowPath);
  assert.deepEqual(editRequest, ["node", "new-step", label]);
  assert.equal(editor.pendingNodeLabelEditId, null);
});

test("clears node and edge selection when empty workflow space is clicked", async () => {
  const { editor, state } = await createGraphEditor("flowchart TD\n  start[\"Start\"]");
  let nodeClassRemoved = false;
  let edgeClassRemoved = false;
  let inspectorRenders = 0;
  const diagram = {
    querySelectorAll(selector) {
      if (selector === "g.node.selected") {
        return [{
          classList: { remove: (name) => { nodeClassRemoved = name === "selected"; } }
        }];
      }
      if (selector === ".workflow-edge-selected") {
        return [{
          classList: { remove: (name) => { edgeClassRemoved = name === "workflow-edge-selected"; } }
        }];
      }
      return [];
    }
  };
  editor.services.byId = (id) => id === "workflow-diagram" ? diagram : null;
  editor.services.renderInspector = () => { inspectorRenders += 1; };
  editor.setNodeSelectionHighlight = () => {};
  editor.renderGraphControls = () => {};
  editor.renderWorkflowWarnings = () => {};
  state.selectedWorkflowNodeId = "start";
  editor.selectedWorkflowEdgeId = "edge-1";
  editor.workflowTargetWarning = "Missing target";

  editor.handleDiagramClick({ target: { closest: () => null } });

  assert.equal(state.selectedWorkflowNodeId, null);
  assert.equal(editor.selectedWorkflowEdgeId, null);
  assert.equal(editor.workflowTargetWarning, null);
  assert.equal(nodeClassRemoved, true);
  assert.equal(edgeClassRemoved, true);
  assert.equal(inspectorRenders, 1);
});

test("does not clear selection for node clicks or completed gestures", async () => {
  const { editor, state } = await createGraphEditor("flowchart TD\n  start[\"Start\"]");
  const diagram = {
    classList: { remove() {} },
    querySelectorAll: () => []
  };
  editor.services.byId = (id) => id === "workflow-diagram" ? diagram : null;
  editor.renderGraphControls = () => {};
  editor.renderWorkflowWarnings = () => {};
  editor.setNodeSelectionHighlight = () => {};
  state.selectedWorkflowNodeId = "start";

  editor.handleDiagramClick({ target: { closest: () => ({}) } });
  assert.equal(state.selectedWorkflowNodeId, "start");

  editor.pointerGesture = { type: "pan" };
  editor.handleDiagramClick({ target: { closest: () => null } });
  assert.equal(state.selectedWorkflowNodeId, "start");

  editor.pointerGesture = {
    type: "pan",
    pointerId: 7,
    moved: true,
    diagram,
    svg: {}
  };
  editor.finishWorkflowPointerGesture({ pointerId: 7, clientX: 10, clientY: 20 });
  editor.handleDiagramClick({
    target: { closest: () => null },
    clientX: 10,
    clientY: 20
  });
  assert.equal(state.selectedWorkflowNodeId, "start");

  editor.pointerGesture = {
    type: "connect",
    pointerId: 8,
    sourceId: "start",
    sourceNode: {},
    svg: {
      ownerDocument: { elementFromPoint: () => null },
      querySelectorAll: () => []
    },
    preview: { remove() {} },
    moved: true
  };
  editor.finishWorkflowPointerGesture({ pointerId: 8, clientX: 0, clientY: 0 });
  editor.handleDiagramClick({
    target: { closest: () => null },
    clientX: 0,
    clientY: 0
  });
  assert.equal(state.selectedWorkflowNodeId, "start");

  editor.selectNode = (nodeId) => {
    state.selectedWorkflowNodeId = nodeId;
  };
  editor.pointerGesture = {
    type: "move",
    pointerId: 9,
    nodeId: "start",
    link: null,
    warning: null
  };
  editor.finishWorkflowPointerGesture({ pointerId: 9, clientX: 10, clientY: 20 });
  editor.handleDiagramClick({
    target: { closest: () => null },
    clientX: 10,
    clientY: 20
  });
  assert.equal(state.selectedWorkflowNodeId, "start");

  editor.suppressNextDiagramClick({ clientX: 10, clientY: 20 });
  editor.handleDiagramClick({
    target: { closest: () => null },
    clientX: 100,
    clientY: 100
  });
  assert.equal(state.selectedWorkflowNodeId, null);
});

test("updates only the workflow header description through the source pipeline", async () => {
  const {
    getWorkflowHeaderDescription,
    replaceWorkflowHeaderDescription,
    WorkflowEditor
  } = await loadWorkflowEditor();
  const source = [
    "---",
    "Old description",
    "Use the linked behavior spec for requirements.",
    "Keep this additional guidance line.",
    "---",
    "flowchart TD",
    '  start["Start"]'
  ].join("\r\n");
  const description = "Updated description\nwith a second line";
  const updated = replaceWorkflowHeaderDescription(source, description);
  assert.equal(getWorkflowHeaderDescription(updated), description);
  assert.equal(updated, [
    "---",
    "Updated description",
    "with a second line",
    "---",
    "flowchart TD",
    '  start["Start"]'
  ].join("\r\n"));

  const harness = await createGraphEditor(source);
  const sourceEditor = { value: source };
  let inputUpdate = null;
  let inspectorRenders = 0;
  harness.editor.services.byId = (id) => {
    if (id === "workflow-editor-panel") return harness.panel;
    if (id === "workflow-source") return sourceEditor;
    return null;
  };
  harness.editor.services.renderInspector = () => { inspectorRenders += 1; };
  harness.editor.handleSourceInput = (filePath, value, options) => {
    inputUpdate = { filePath, value, options };
    harness.state.workflowSources.set(filePath, value);
  };

  assert.equal(harness.editor.updateWorkflowDescription(description), true);
  assert.equal(inputUpdate.filePath, harness.state.activeWorkflowPath);
  assert.equal(inputUpdate.value, updated);
  assert.equal(sourceEditor.value, updated);
  assert.equal(harness.state.workflowSources.get(inputUpdate.filePath), updated);
  assert.equal(harness.state.selectedWorkflowNodeId, null);
  assert.equal(inputUpdate.options.immediate, true);
  assert.equal(inputUpdate.options.coalesce, false);
  assert.equal(inspectorRenders, 1);

  const legacyHeader = [
    "---",
    "Description first line.",
    "Description second line.",
    "---",
    "flowchart TD"
  ].join("\n");
  assert.equal(
    getWorkflowHeaderDescription(legacyHeader),
    "Description first line.\nDescription second line."
  );
  assert.equal(
    replaceWorkflowHeaderDescription(
      legacyHeader,
      "Revised first line.\nRevised second line."
    ),
    [
      "---",
      "Revised first line.",
      "Revised second line.",
      "---",
      "flowchart TD"
    ].join("\n")
  );

  const noHeader = "flowchart TD\n  start[\"Start\"]";
  assert.equal(
    replaceWorkflowHeaderDescription(noHeader, "New description"),
    `---\nNew description\n---\n${noHeader}`
  );
});

test("previews and commits a node from an armed canvas pointer gesture", async () => {
  const { editor, state, changes } = await createGraphEditor(
    'flowchart TD\n  start["Start"]\n'
  );
  const diagram = {
    querySelector: () => ({}),
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 200, bottom: 120 })
  };
  let preview = null;
  editor.services.byId = (id) => {
    if (id === "workflow-diagram") return diagram;
    return id === "workflow-editor-panel"
      ? { classList: { contains: () => false } }
      : null;
  };
  editor.addNodePending = true;
  editor.getDiagramPoint = (event) => event.point;
  editor.createWorkflowNodePreview = (_svg, point) => {
    preview = {
      transform: `translate(${point.x} ${point.y})`,
      removed: false,
      setAttribute(_name, value) { this.transform = value; },
      remove() { this.removed = true; }
    };
    return preview;
  };
  const pointerDown = {
    button: 0,
    pointerId: 7,
    clientX: 20,
    clientY: 30,
    point: { x: 20, y: 30 },
    target: { closest: () => null },
    preventDefault() {},
    stopPropagation() {}
  };

  editor.startWorkflowCanvasGesture(pointerDown);
  assert.equal(editor.pointerGesture.type, "add");
  assert.equal(preview.transform, "translate(20 30)");

  editor.updateWorkflowPointerGesture({
    pointerId: 7,
    point: { x: 80, y: 90 },
    preventDefault() {}
  });
  assert.equal(preview.transform, "translate(80 90)");

  editor.finishWorkflowPointerGesture({
    pointerId: 7,
    clientX: 80,
    clientY: 90,
    point: { x: 80, y: 90 }
  });
  editor.handleDiagramClick({ target: { closest: () => null } });

  assert.equal(preview.removed, true);
  assert.equal(changes.length, 1);
  assert.equal(state.selectedWorkflowNodeId, "new-step");
  assert.deepEqual(editor.workflowPositions.get("new-step"), { x: 80, y: 90 });

  editor.addNodePending = true;
  const clickPoint = { x: 100, y: 50 };
  editor.startWorkflowCanvasGesture({
    ...pointerDown,
    clientX: clickPoint.x,
    clientY: clickPoint.y,
    point: clickPoint
  });
  editor.finishWorkflowPointerGesture({
    pointerId: 7,
    clientX: clickPoint.x,
    clientY: clickPoint.y,
    point: clickPoint
  });

  assert.equal(changes.length, 2);
  assert.equal(state.selectedWorkflowNodeId, "new-step-2");
  assert.deepEqual(editor.workflowPositions.get("new-step-2"), clickPoint);
});

test("commits label-derived IDs and leaves canceled edits unchanged", async () => {
  const { editor, state, changes } = await createGraphEditor(
    'flowchart TD\n  start["Start"]\n'
  );
  editor.inlineLabelEditor = {
    input: { value: "Canceled", remove() {} },
    type: "node",
    id: "start",
    original: "Start"
  };
  editor.finishInlineLabelEdit(false);
  assert.equal(state.workflowSources.get(state.activeWorkflowPath), 'flowchart TD\n  start["Start"]\n');
  assert.equal(changes.length, 0);

  editor.inlineLabelEditor = {
    input: { value: "Begin", remove() {} },
    type: "node",
    id: "start",
    original: "Start"
  };
  await editor.finishInlineLabelEdit(true);
  assert.equal(state.workflowSources.get(state.activeWorkflowPath), 'flowchart TD\n  begin["Begin"]\n');
  assert.equal(changes.length, 1);
});

test("renames node IDs across edges, behavior specs, and the selected position", async () => {
  const workflowPath = "screens/home/workflows/main.mmd";
  const nodeSpecPath = "screens/home/specs/workflow-main-start.md";
  const overviewPath = "screens/home/specs/overview.md";
  const { editor, state, editedFiles, deletedFiles } = await createGraphEditor([
    "flowchart LR",
    '  start["Start"]',
    '  finish["Finish"]',
    "  start --> finish",
    '  click start href "specux://screen/home/screen.yml?placement=dialog.title"'
  ].join("\n"));
  state.specSources.set(overviewPath,
    `[Start behavior](specux://screen/home/workflows/main.mmd?node=start)\n`);
  state.specSources.set(nodeSpecPath,
    `[Workflow node](specux://screen/home/workflows/main.mmd?node=start)\n`);
  state.projectFilePaths.push(nodeSpecPath, overviewPath);
  state.selectedWorkflowNodeId = "start";
  editor.workflowPositions.set("start", { x: 12, y: 34 });
  await editor.updateWorkflowNodeLabel("start", "Begin");

  assert.match(state.workflowSources.get(workflowPath), /begin --> finish/);
  assert.match(state.workflowSources.get(workflowPath), /click begin href/);
  assert.equal(state.selectedWorkflowNodeId, "begin");
  assert.deepEqual(editor.workflowPositions.get("begin"), { x: 12, y: 34 });
  assert.equal(state.specSources.has(nodeSpecPath), false);
  assert.match(state.specSources.get("screens/home/specs/workflow-main-begin.md"), /node=begin/);
  assert.match(state.specSources.get(overviewPath), /node=begin/);
  assert.ok(state.projectFilePaths.includes("screens/home/specs/workflow-main-begin.md"));
  assert.deepEqual(deletedFiles, [nodeSpecPath]);
  assert.ok(editedFiles.includes("screens/home/specs/workflow-main-begin.md"));
  assert.ok(editedFiles.includes(overviewPath));
});

test("rejects a node-spec path collision before applying a node rename", async () => {
  const nodeSpecPath = "screens/home/specs/workflow-main-start.md";
  const destinationPath = "screens/home/specs/workflow-main-begin.md";
  const original = 'flowchart LR\n  start["Start"]\n';
  const { editor, state, warnings, changes } = await createGraphEditor(original);
  state.specSources.set(nodeSpecPath, "# Start behavior\n");
  state.projectFilePaths.push(nodeSpecPath, destinationPath);

  const result = await editor.updateWorkflowNodeLabel("start", "Begin");

  assert.equal(result, false);
  assert.equal(state.workflowSources.get(state.activeWorkflowPath), original);
  assert.equal(state.specSources.has(nodeSpecPath), true);
  assert.equal(changes.length, 0);
  assert.match(warnings[0], /destination .* already exists/);
});

test("Screen edits reset state and placements while state edits preserve placements", async () => {
  const { editor, state } = await createGraphEditor([
    "flowchart LR",
    '  entry["Entry"]',
    '  start["Start"]',
    "  entry --> start",
    '  click start href "specux://screen/home/screen.yml?placement=dialog.title&state=editing"'
  ].join("\n"));
  state.selectedWorkflowNodeId = "start";
  const previewUpdates = [];
  editor.selectNode = (...args) => previewUpdates.push(args);

  editor.updateSelectedWorkflowNodeState("review");
  assert.match(
    state.workflowSources.get(state.activeWorkflowPath),
    /placement=dialog\.title&state=review/
  );
  assert.deepEqual(previewUpdates.at(-1), ["start", {
    screenId: "home",
    stateId: "review",
    placementIds: ["dialog.title"]
  }]);
  editor.updateSelectedWorkflowNodeScreen("settings");

  const { parseWorkflowClickDirectives } = await loadWorkflowEditor();
  const target = parseWorkflowClickDirectives(
    state.workflowSources.get(state.activeWorkflowPath)
  ).links.get("start");
  assert.deepEqual(target, {
    screenId: "settings",
    stateId: "default",
    placementIds: []
  });
  assert.deepEqual(previewUpdates.at(-1), ["start", target]);

  editor.updateSelectedWorkflowNodeScreen("home");
  const secondTarget = parseWorkflowClickDirectives(
    state.workflowSources.get(state.activeWorkflowPath)
  ).links.get("start");
  assert.deepEqual(secondTarget, {
    screenId: "home",
    stateId: "default",
    placementIds: []
  });
  assert.deepEqual(previewUpdates.at(-1), ["start", secondTarget]);
});

test("keeps the start node on its workflow Screen and rejects mismatched source", async () => {
  const source = [
    "flowchart LR",
    '  start["Start"]',
    '  next["Next"]',
    '  start --> next',
    "  next --> start",
    '  click start href "specux://screen/home/screen.yml"'
  ].join("\n");
  const { editor, state, warnings, changes } = await createGraphEditor(source);
  state.selectedWorkflowNodeId = "start";

  editor.updateSelectedWorkflowNodeScreen("settings");

  assert.equal(state.workflowSources.get(state.activeWorkflowPath), source);
  assert.equal(changes.length, 0);
  assert.match(warnings[0], /start node "start".*owning Screen "home"/i);
  assert.equal(editor.isWorkflowStartNode("start"), true);
  assert.equal(editor.isWorkflowStartNode("next"), false);

  const mismatchedSource = source.replace(
    "specux://screen/home/screen.yml",
    "specux://screen/settings/screen.yml"
  );
  assert.throws(
    () => editor.parseDiagramLinks(mismatchedSource, state.activeWorkflowPath),
    /start node "start".*owning Screen "home"/i
  );
});

test("shows a workflow error when source changes the start node's Screen", async () => {
  const source = [
    "flowchart LR",
    '  start["Start"]',
    '  click start href "specux://screen/home/screen.yml"'
  ].join("\n");
  const { editor, state } = await createGraphEditor(source);
  const status = {
    textContent: "",
    classList: {
      values: new Set(),
      add(value) { this.values.add(value); },
      remove(value) { this.values.delete(value); },
      contains(value) { return this.values.has(value); }
    }
  };
  editor.services.byId = (id) =>
    id === "workflow-status" ? status : null;
  editor.services.updateSaveControls = () => {};
  editor.renderGraphControls = () => {};
  editor.fileVersions = new Map();
  const editedSource = source.replace(
    "specux://screen/home/screen.yml",
    "specux://screen/settings/screen.yml"
  );

  editor.handleSourceInput(state.activeWorkflowPath, editedSource, { immediate: true });
  await new Promise((resolve) => setImmediate(resolve));

  assert.match(
    state.invalidWorkflowFiles.get(state.activeWorkflowPath),
    /start node "start".*owning Screen "home"/i
  );
  assert.match(status.textContent, /start node "start".*owning Screen "home"/i);
  assert.equal(status.classList.contains("error"), true);
});

test("connects nodes by drag and deletes the edge without removing endpoints", async () => {
  const { editor, state, changes } = await createGraphEditor([
    "flowchart LR",
    '  first["First"]',
    '  second["Second"]'
  ].join("\n"));
  editor.connectWorkflowNodes("first", "second");
  assert.match(state.workflowSources.get(state.activeWorkflowPath), /first --> second/);
  assert.equal(editor.selectedWorkflowEdgeId, "edge-1");

  editor.deleteSelectedEdge();
  const source = state.workflowSources.get(state.activeWorkflowPath);
  assert.doesNotMatch(source, /first --> second/);
  assert.match(source, /first\["First"\]/);
  assert.match(source, /second\["Second"\]/);
  assert.equal(changes.length, 2);
});

test("selecting an edge clears node selection and refreshes Details", async () => {
  const { editor, state } = await createGraphEditor(
    "flowchart LR\n  first --> second"
  );
  state.selectedWorkflowNodeId = "first";
  editor.selectionVersion = 0;
  const removedNodeSelection = [];
  const selectedEdgeClasses = [];
  const node = {
    classList: {
      remove: (name) => removedNodeSelection.push(name)
    }
  };
  const diagram = {
    querySelectorAll(selector) {
      if (selector === "g.node.selected") return [node];
      return [];
    }
  };
  const selectedPath = {
    classList: { add: (name) => selectedEdgeClasses.push(name) }
  };
  let graphControlsRendered = 0;
  let inspectorRendered = 0;
  editor.services.byId = () => diagram;
  editor.services.renderInspector = () => { inspectorRendered += 1; };
  editor.setNodeSelectionHighlight = () => {};
  editor.updateWorkflowSelectionOverlay = () => {};
  editor.renderGraphControls = () => { graphControlsRendered += 1; };

  editor.selectWorkflowEdge("edge-1", selectedPath);

  assert.equal(state.selectedWorkflowNodeId, null);
  assert.equal(editor.selectedWorkflowEdgeId, "edge-1");
  assert.deepEqual(removedNodeSelection, ["selected"]);
  assert.deepEqual(selectedEdgeClasses, ["workflow-edge-selected"]);
  assert.equal(graphControlsRendered, 1);
  assert.equal(inspectorRendered, 1);
});

test("updates and clears a selected edge label through the graph edit pipeline", async () => {
  const { editor, state, changes } = await createGraphEditor(
    "flowchart LR\n  first --> second"
  );

  assert.equal(editor.updateWorkflowEdgeLabel("edge-1", " Continue "), true);
  assert.match(state.workflowSources.get(state.activeWorkflowPath), /first -->\|Continue\| second/);
  assert.equal(editor.updateWorkflowEdgeLabel("edge-1", ""), true);
  assert.doesNotMatch(state.workflowSources.get(state.activeWorkflowPath), /Continue/);
  assert.equal(changes.length, 2);
});

test("deletes a node, its incident edges, and its target directive in one edit", async () => {
  const original = [
    "flowchart LR",
    '  first["First"]',
    '  second["Second"]',
    "  third",
    "  first --> second",
    "  second --> third",
    '  click second href "specux://screen/home/screen.yml?placement=dialog.save"'
  ].join("\n");
  const { editor, state, changes } = await createGraphEditor(original);
  state.selectedWorkflowNodeId = "second";

  editor.deleteSelectedNode();

  const source = state.workflowSources.get(state.activeWorkflowPath);
  assert.doesNotMatch(source, /\bsecond\b/);
  assert.doesNotMatch(source, /click second/);
  assert.match(source, /first\["First"\]/);
  assert.match(source, /\bthird\b/);
  assert.equal(changes.length, 1);
});

test("keeps the first source-order node undeletable from controls and the keyboard", async () => {
  const original = [
    "flowchart LR",
    '  start["Start"]',
    '  next["Next"]',
    "  start --> next",
    "  next --> start"
  ].join("\n");
  const { editor, state, changes } = await createGraphEditor(original);
  state.selectedWorkflowNodeId = "start";

  const deleteNodeButton = {};
  const deleteEdgeButton = {};
  const addNodeButton = {
    setAttribute() {},
    classList: { toggle() {} }
  };
  editor.services.byId = (id) => ({
    "workflow-delete-node": deleteNodeButton,
    "workflow-delete-edge": deleteEdgeButton
  })[id] || null;
  editor.updateGraphControlButtons(addNodeButton, true);

  assert.equal(deleteNodeButton.disabled, true);
  editor.deleteSelectedNode();

  const diagram = {
    ownerDocument: { activeElement: {}, querySelector: () => null }
  };
  editor.services.byId = (id) =>
    id === "workflow-diagram" ? diagram : null;
  const event = {
    key: "Delete",
    target: { closest: () => null },
    preventDefault() { this.defaultPrevented = true; }
  };
  editor.handleWorkflowKeyDown(event);

  assert.equal(event.defaultPrevented, undefined);
  assert.equal(state.workflowSources.get(state.activeWorkflowPath), original);
  assert.equal(state.selectedWorkflowNodeId, "start");
  assert.equal(changes.length, 0);
});

test("Delete removes the selected node and incident edges without deleting while editing text", async () => {
  const original = [
    "flowchart LR",
    '  first["First"]',
    '  second["Second"]',
    "  first --> second",
    "  second --> first"
  ].join("\n");
  const { editor, state, changes } = await createGraphEditor(original);
  state.selectedWorkflowNodeId = "second";
  const diagram = {
    ownerDocument: { activeElement: {}, querySelector: () => null }
  };
  const byId = editor.services.byId.bind(editor.services);
  editor.services.byId = (id) => id === "workflow-diagram" ? diagram : byId(id);
  const event = {
    key: "Delete",
    target: { closest: () => null },
    preventDefault() { this.defaultPrevented = true; }
  };

  editor.handleWorkflowKeyDown(event);

  const updated = state.workflowSources.get(state.activeWorkflowPath);
  assert.equal(event.defaultPrevented, true);
  assert.doesNotMatch(updated, /second|first --> second|second --> first/);
  assert.match(updated, /first\["First"\]/);
  assert.equal(state.selectedWorkflowNodeId, null);
  assert.equal(changes.length, 1);

  state.selectedWorkflowNodeId = "first";
  const textEditEvent = {
    key: "Delete",
    target: { closest: (selector) => selector.includes("input") ? {} : null },
    preventDefault() { this.defaultPrevented = true; }
  };
  editor.handleWorkflowKeyDown(textEditEvent);
  assert.equal(textEditEvent.defaultPrevented, undefined);
  assert.equal(state.selectedWorkflowNodeId, "first");
});

test("picks linked Screen placements, preserves state, and ignores duplicates", async () => {
  const { parseWorkflowClickDirectives } = await loadWorkflowEditor();
  const source = [
    "flowchart LR",
    '  start["Start"]',
    '  step["Step"]',
    '  click step href "specux://screen/home/screen.yml?state=editing"'
  ].join("\n");
  const { editor, state, changes, warnings } = await createGraphEditor(source);
  state.selectedWorkflowNodeId = "step";
  state.activeScreenIndex = 0;
  state.screens[0].data.materials = [{ id: "card" }];
  const previewClasses = new Set();
  const preview = {
    classList: {
      toggle(name, enabled) {
        if (enabled) previewClasses.add(name);
        else previewClasses.delete(name);
      }
    }
  };
  const byId = editor.services.byId.bind(editor.services);
  editor.services.byId = (id) =>
    id === "screen-preview" ? preview : byId(id);
  editor.selectNode = (nodeId) => {
    state.selectedWorkflowNodeId = nodeId;
    return true;
  };

  assert.equal(editor.setWorkflowPlacementPicking(true), true);
  assert.equal(previewClasses.has("workflow-placement-picking"), true);
  const frame = {
    dataset: { instancePath: "[0]" },
    classList: { contains: (name) => name === "material-frame" }
  };
  let prevented = false;
  let stopped = false;
  const click = {
    button: 0,
    composedPath: () => [frame],
    preventDefault() { prevented = true; },
    stopPropagation() { stopped = true; }
  };
  editor.handlePlacementPickingClick(click);

  const { links } = parseWorkflowClickDirectives(
    state.workflowSources.get(state.activeWorkflowPath)
  );
  assert.deepEqual(links.get("step").placementIds, ["card"]);
  assert.equal(links.get("step").stateId, "editing");
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(editor.isWorkflowPlacementPicking(), false);
  assert.equal(previewClasses.has("workflow-placement-picking"), false);
  assert.equal(changes.length, 1);

  editor.toggleWorkflowPlacementPicking();
  assert.equal(editor.isWorkflowPlacementPicking(), true);
  editor.handlePlacementPickingClick(click);
  assert.equal(changes.length, 1);
  assert.equal(editor.isWorkflowPlacementPicking(), true);
  assert.equal(editor.addSelectedPlacementTarget("other-screen", "other"), false);
  assert.equal(changes.length, 1);
  assert.match(warnings.at(-1), /linked to this workflow node/);

  editor.toggleWorkflowPlacementPicking();
  assert.equal(editor.isWorkflowPlacementPicking(), false);
  assert.equal(previewClasses.has("workflow-placement-picking"), false);
});

test("removes the final placement while preserving the node's Screen and state", async () => {
  const source = [
    "flowchart LR",
    '  start["Start"]',
    '  click start href "specux://screen/home/screen.yml?placement=dialog.title&state=editing"'
  ].join("\n");
  const { editor, state, changes } = await createGraphEditor(source);
  state.selectedWorkflowNodeId = "start";
  editor.selectNode = () => Promise.resolve();

  editor.removeSelectedPlacementTarget("dialog.title");

  const updated = state.workflowSources.get(state.activeWorkflowPath);
  assert.match(updated, /start\["Start"\]/);
  assert.match(updated, /click start href "specux:\/\/screen\/home\/screen\.yml\?state=editing"/);
  assert.doesNotMatch(updated, /placement=/);
  assert.equal(changes.length, 1);
});

test("disables graph edits while a linked node spec is active", async () => {
  const { editor, panel, setNodeSpecActive } = await createGraphEditor(
    'flowchart TD\n  start["Start"]\n'
  );
  editor.services = { byId: () => panel };
  assert.equal(editor.isGraphEditingEnabled(), true);

  setNodeSpecActive(true);

  assert.equal(editor.isGraphEditingEnabled(), false);
});

test("keeps Properties controls renderable while graph mutations are saving", async () => {
  const { editor, state } = await createGraphEditor(
    'flowchart TD\n  start["Start"]\n'
  );
  state.isSaving = true;

  assert.equal(editor.canRenderGraphEditingControls(), true);
  assert.equal(editor.isGraphEditingEnabled(), false);
});

test("opens an inline editor from an unlabeled edge path", async () => {
  const { editor } = await createGraphEditor("flowchart LR\n  first --> second");
  const listeners = {};
  const edgePath = {
    addEventListener: (name, handler) => { listeners[name] = handler; }
  };
  const diagram = {
    querySelectorAll: (selector) => selector === ".flowchart-link" ? [edgePath] : []
  };
  let editRequest = null;
  editor.services = { byId: () => diagram };
  editor.isGraphEditingEnabled = () => true;
  editor.selectWorkflowEdge = () => {};
  editor.startInlineLabelEdit = (...args) => { editRequest = args; };
  editor.bindRenderedGraphInteractions({
    editable: true,
    edges: [{ id: "edge-1", label: "" }]
  }, []);

  listeners.dblclick({ preventDefault() {}, stopPropagation() {} });

  assert.deepEqual(editRequest, ["edge", "edge-1", edgePath]);
});

test("binds selection and label editing to Mermaid's rendered edge paths", async () => {
  const { editor } = await createGraphEditor("flowchart LR\n  first --> second");
  const listeners = {};
  const edgePath = {
    classList: { add() {}, remove() {} },
    addEventListener: (name, handler) => { listeners[name] = handler; }
  };
  const diagram = {
    querySelectorAll: (selector) => selector === ".flowchart-link" ? [edgePath] : []
  };
  let selectedEdge = null;
  editor.services = { byId: () => diagram };
  editor.selectWorkflowEdge = (id, element) => { selectedEdge = { id, element }; };
  editor.startInlineLabelEdit = (type, id, element) => {
    selectedEdge = { type, id, element };
  };
  editor.bindRenderedGraphInteractions({
    editable: true,
    edges: [{ id: "edge-1", label: "" }]
  }, []);

  listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(selectedEdge, { id: "edge-1", element: edgePath });
  listeners.dblclick({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(selectedEdge, { type: "edge", id: "edge-1", element: edgePath });
});

test("selects the matching edge when its Mermaid label is clicked", async () => {
  const { editor } = await createGraphEditor(
    "flowchart LR\n  first --> second\n  second --> third"
  );
  const makeElement = () => {
    const listeners = {};
    return {
      listeners,
      classList: { add() {}, remove() {} },
      addEventListener: (name, handler) => { listeners[name] = handler; }
    };
  };
  const edgePaths = [makeElement(), makeElement()];
  const edgeLabels = [makeElement(), makeElement()];
  const diagram = {
    querySelectorAll(selector) {
      if (selector === ".flowchart-link") return edgePaths;
      if (selector === ".edgeLabel") return edgeLabels;
      return [];
    }
  };
  let selectedEdge = null;
  editor.services = { byId: () => diagram };
  editor.selectWorkflowEdge = (id, element) => { selectedEdge = { id, element }; };
  editor.bindRenderedGraphInteractions({
    editable: true,
    edges: [{ id: "edge-1", label: "" }, { id: "edge-2", label: "" }]
  }, []);

  edgeLabels[1].listeners.click({ preventDefault() {}, stopPropagation() {} });

  assert.deepEqual(selectedEdge, { id: "edge-2", element: edgePaths[1] });
});

test("adds a non-scaling invisible hit target around each workflow edge", async () => {
  const { editor } = await createGraphEditor("flowchart LR\n  first --> second");
  const attributes = new Map();
  const target = {
    setAttribute: (name, value) => attributes.set(name, value)
  };
  let inserted = null;
  const edgePath = {
    ownerDocument: {
      createElementNS(namespace, tagName) {
        assert.equal(namespace, "http://www.w3.org/2000/svg");
        assert.equal(tagName, "path");
        return target;
      }
    },
    getAttribute: (name) => ({
      d: "M0,0L100,0",
      transform: "translate(2 3)"
    })[name] || null,
    parentNode: {
      insertBefore: (newTarget, reference) => {
        inserted = { newTarget, reference };
      }
    }
  };

  const hitTarget = editor.createWorkflowEdgeHitTarget(edgePath);

  assert.equal(hitTarget, target);
  assert.deepEqual(inserted, { newTarget: target, reference: edgePath });
  assert.equal(attributes.get("d"), "M0,0L100,0");
  assert.equal(attributes.get("transform"), "translate(2 3)");
  assert.equal(attributes.get("stroke"), "transparent");
  assert.equal(attributes.get("stroke-width"), "12");
  assert.equal(attributes.get("pointer-events"), "stroke");
  assert.equal(attributes.get("vector-effect"), "non-scaling-stroke");
});

test("reapplies transient positions by node identity without changing Mermaid source", async () => {
  const source = 'flowchart LR\n  first["First"]\n';
  const { editor, state } = await createGraphEditor(source);
  const node = { getAttribute: () => "translate(0 0)" };
  const applied = [];
  editor.workflowPositions.set("first", { x: 260, y: 145 });
  editor.getNodeId = () => "first";
  editor.getNodeCenter = () => ({ x: 80, y: 40 });
  editor.setNodeCenter = (...args) => applied.push(args);

  editor.applyWorkflowPositions(state.activeWorkflowPath, {}, [node]);

  assert.equal(state.workflowSources.get(state.activeWorkflowPath), source);
  assert.equal(applied.length, 1);
  assert.deepEqual(applied[0].slice(1, 3), [
    { x: 80, y: 40 },
    { x: 260, y: 145 }
  ]);
});

test("clears transient positions when switching to Source mode and rerenders on return", async () => {
  const { editor, state } = await createGraphEditor('flowchart LR\n  first["First"]\n');
  const source = { hidden: true };
  const diagram = { hidden: false };
  const diagramButton = { setAttribute() {} };
  const sourceButton = { setAttribute() {} };
  const calls = [];
  editor.workflowPositions.set("first", { x: 150, y: 80 });
  editor.cancelWorkflowPointerGesture = () => {};
  editor.renderGraphControls = () => {};
  editor.renderWorkflowDiagram = (...args) => calls.push(args);
  editor.services = {
    byId(id) {
      return {
        "workflow-diagram": diagram,
        "workflow-source": source,
        "workflow-panel-diagram": diagramButton,
        "workflow-panel-source": sourceButton
      }[id];
    },
    publishSelection() {}
  };

  editor.setPanelMode("source");
  assert.equal(editor.workflowPositions.size, 0);
  assert.equal(diagram.hidden, true);
  assert.equal(source.hidden, false);
  assert.equal(editor.workflowPositionsNeedReset, true);

  editor.setPanelMode("diagram");
  assert.equal(diagram.hidden, false);
  assert.equal(source.hidden, true);
  assert.equal(editor.workflowPositionsNeedReset, false);
  assert.deepEqual(calls, [[
    state.workflowSources.get(state.activeWorkflowPath),
    state.activeWorkflowPath,
    false
  ]]);
});

test("moves node bodies without creating edges and preserves their positions", async () => {
  const { editor, state } = await createGraphEditor(
    'flowchart LR\n  first["First"]\n  second["Second"]\n'
  );
  const listeners = {};
  const node = {
    ownerSVGElement: { querySelectorAll: () => [] },
    addEventListener: (name, handler) => { listeners[name] = handler; },
    getAttribute: () => "translate(50, 40)",
    setAttribute() {}
  };
  const diagram = { setPointerCapture(pointerId) { this.captured = pointerId; } };
  const transformed = [];
  editor.services = { byId: (id) => id === "workflow-diagram" ? diagram : null };
  editor.isGraphEditingEnabled = () => true;
  editor.getDiagramPoint = (event) => ({ x: event.clientX, y: event.clientY });
  editor.getNodeCenter = () => ({ x: 50, y: 40 });
  editor.setNodeCenter = (...args) => transformed.push(args);
  editor.renderGraphControls = () => {};
  editor.updateWorkflowEdgeGeometry = () => {};
  let selectionRefreshCount = 0;
  editor.updateWorkflowSelectionOverlay = () => { selectionRefreshCount += 1; };
  editor.selectNode = () => {};
  editor.bindWorkflowNodeMove(node, "first", null, null);

  listeners.pointerdown({
    button: 0,
    pointerId: 7,
    clientX: 50,
    clientY: 40,
    target: { closest: () => null },
    preventDefault() {}
  });
  editor.updateWorkflowPointerGesture({
    pointerId: 7,
    clientX: 75,
    clientY: 62,
    target: {},
    preventDefault() {}
  });

  assert.equal(diagram.captured, 7);
  assert.deepEqual(editor.workflowPositions.get("first"), { x: 75, y: 62 });
  assert.equal(state.workflowSources.get(state.activeWorkflowPath),
    'flowchart LR\n  first["First"]\n  second["Second"]\n');
  assert.equal(transformed.length, 1);
  assert.equal(selectionRefreshCount, 1);
  assert.equal(editor.pointerGesture.type, "move");
});

test("allows nodes to move beyond the initial diagram viewBox", async () => {
  const { editor } = await createGraphEditor('flowchart LR\n  first["First"]\n');
  const listeners = {};
  const node = {
    ownerSVGElement: { querySelectorAll: () => [] },
    addEventListener: (name, handler) => { listeners[name] = handler; },
    getAttribute: () => "translate(50, 40)",
    setAttribute() {}
  };
  const diagram = { setPointerCapture() {} };
  editor.services = { byId: () => diagram };
  editor.isGraphEditingEnabled = () => true;
  editor.getDiagramPoint = (event) => ({ x: event.clientX, y: event.clientY });
  editor.getNodeCenter = () => ({ x: 50, y: 40 });
  editor.setNodeCenter = () => {};
  editor.renderGraphControls = () => {};
  editor.updateWorkflowEdgeGeometry = () => {};
  editor.selectNode = () => {};
  editor.bindWorkflowNodeMove(node, "first", null, null);

  listeners.pointerdown({
    button: 0,
    pointerId: 8,
    clientX: 50,
    clientY: 40,
    target: { closest: () => null },
    preventDefault() {}
  });
  editor.updateWorkflowPointerGesture({
    pointerId: 8,
    clientX: 5050,
    clientY: -4960,
    preventDefault() {}
  });

  assert.deepEqual(editor.workflowPositions.get("first"), { x: 5050, y: -4960 });
});

test("removes Mermaid's inline SVG width cap before applying the workflow camera", async () => {
  const { editor, state } = await createGraphEditor('flowchart TD\n  first["First"]\n');
  const styles = new Map([["max-width", "168px"]]);
  const svg = {
    style: {
      getPropertyValue: (property) => styles.get(property) || "",
      removeProperty(property) { styles.delete(property); }
    }
  };
  const diagram = {
    innerHTML: "",
    querySelector: () => svg,
    querySelectorAll: () => []
  };
  const cameraWidthCaps = [];
  editor.services = { byId: (id) => id === "workflow-diagram" ? diagram : null };
  editor.renderDiagramSvg = async () => ({ svg: "<svg></svg>" });
  editor.isCurrentDiagram = () => true;
  editor.applyWorkflowCamera = (renderedSvg) => {
    cameraWidthCaps.push(renderedSvg.style.getPropertyValue("max-width"));
  };
  editor.applyWorkflowPositions = () => {};
  editor.renderWorkflowNodes = () => [];
  editor.updateWorkflowEdgeGeometry = () => {};
  editor.validateLinkedWorkflowNodes = () => {};
  editor.bindRenderedGraphInteractions = () => {};
  editor.updateSpecLinkSelection = () => {};

  await editor.renderActiveDiagram(
    state.workflowSources.get(state.activeWorkflowPath),
    "",
    state.activeWorkflowPath,
    1,
    null,
    new Map(),
    new Map(),
    []
  );

  assert.deepEqual(cameraWidthCaps, [""]);
});

test("defers camera initialization until the workflow diagram has visible dimensions", async () => {
  const { editor } = await createGraphEditor('flowchart TD\n  first["First"]\n');
  const svg = {
    viewBox: { baseVal: { x: 0, y: 0, width: 200, height: 100 } },
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; }
  };
  const diagram = {
    clientWidth: 0,
    clientHeight: 0,
    style: { setProperty() {} },
    querySelector: () => svg,
    classList: { add() {}, remove() {} },
    setPointerCapture() {}
  };
  editor.workflowCamera = null;
  editor.workflowCameraZoom = 1;
  editor.services = {
    byId(id) {
      if (id === "workflow-diagram") return diagram;
      if (id === "workflow-canvas-zoom-reset") return null;
      return null;
    },
    setWorkflowViewMode() {
      diagram.clientWidth = 800;
      diagram.clientHeight = 400;
    }
  };

  editor.applyWorkflowCamera(svg);
  assert.equal(editor.workflowCamera, null);
  assert.equal(svg.attributes.viewBox, undefined);

  editor.setViewMode("diagram");

  assert.ok(editor.workflowCamera);
  assert.equal(svg.attributes.viewBox, [
    editor.workflowCamera.x,
    editor.workflowCamera.y,
    editor.workflowCamera.width,
    editor.workflowCamera.height
  ].join(" "));
});

test("maps pointer coordinates across the full workflow SVG viewport", async () => {
  const { editor } = await createGraphEditor('flowchart TD\n  first["First"]\n');
  const svg = {
    getScreenCTM: () => ({
      inverse: () => ({
        transformPoint: (x, y) => ({
          x: (x - 244) / 5.4,
          y: (y - 197) / 5.4
        })
      })
    }),
    createSVGPoint: () => ({
      matrixTransform(matrix) {
        return matrix.transformPoint(this.x, this.y);
      }
    })
  };
  editor.services = {
    byId: (id) => id === "workflow-diagram"
      ? { querySelector: () => svg }
      : null
  };

  assert.deepEqual(editor.getDiagramPoint({ clientX: 244, clientY: 197 }), { x: 0, y: 0 });
  assert.deepEqual(
    editor.getDiagramPoint({ clientX: 1324, clientY: 1277 }),
    { x: 200, y: 200 }
  );
});

test("pans and zooms an unbounded workflow camera around the canvas pointer", async () => {
  const { editor } = await createGraphEditor('flowchart LR\n  first["First"]\n');
  const svg = {
    viewBox: { baseVal: { x: 0, y: 0, width: 200, height: 100 } },
    setAttribute(name, value) { this.attributes[name] = value; },
    attributes: {}
  };
  const classes = new Set();
  const diagram = {
    clientWidth: 800,
    clientHeight: 400,
    style: { setProperty() {} },
    classList: {
      add: (value) => classes.add(value),
      remove: (value) => classes.delete(value)
    },
    querySelector: () => svg,
    setPointerCapture(pointerId) { this.captured = pointerId; }
  };
  editor.services = { byId: () => diagram };
  editor.workflowCamera = null;
  editor.workflowCameraZoom = 1;
  editor.applyWorkflowCamera(svg);
  const initial = { ...editor.workflowCamera };

  editor.startWorkflowCanvasGesture({
    button: 0,
    pointerId: 9,
    clientX: 100,
    clientY: 100,
    target: { closest: () => null },
    preventDefault() {},
    stopPropagation() {}
  });
  editor.updateWorkflowPointerGesture({
    pointerId: 9,
    clientX: 900,
    clientY: -300,
    preventDefault() {}
  });

  assert.equal(diagram.captured, 9);
  assert.equal(classes.has("is-panning"), true);
  assert.ok(editor.workflowCamera.x < initial.x);
  assert.ok(editor.workflowCamera.y > initial.y);

  editor.scaleWorkflowCamera(0.5, { x: 10, y: 20 });
  assert.equal(editor.workflowCameraZoom, 2);
  assert.equal(editor.workflowCamera.width, initial.width * 0.5);
  assert.equal(editor.workflowCamera.height, initial.height * 0.5);
  assert.equal(svg.attributes.viewBox, `${editor.workflowCamera.x} ${editor.workflowCamera.y} ${editor.workflowCamera.width} ${editor.workflowCamera.height}`);
});

test("edge hit targets do not start canvas pan or node-placement gestures", async () => {
  const { editor, state } = await createGraphEditor(
    "flowchart LR\n  first --> second"
  );
  const target = {
    closest: (selector) =>
      selector.includes(".workflow-edge-hit-target") ? {} : null
  };
  const diagram = {
    querySelector: () => ({}),
    classList: { add() {} },
    setPointerCapture() {}
  };
  editor.services.byId = () => diagram;
  editor.workflowCamera = { x: 0, y: 0, width: 100, height: 100 };
  editor.workflowSpacePressed = false;
  editor.addNodePending = false;
  const pointerDown = {
    button: 0,
    pointerId: 3,
    clientX: 10,
    clientY: 10,
    target,
    preventDefault() {},
    stopPropagation() {}
  };

  assert.equal(editor.shouldStartWorkflowPan(pointerDown), false);
  editor.startWorkflowCanvasGesture(pointerDown);
  assert.equal(editor.pointerGesture, null);

  editor.addNodePending = true;
  assert.equal(editor.shouldStartWorkflowNodePlacement(pointerDown), false);
  editor.startWorkflowCanvasGesture(pointerDown);
  assert.equal(editor.pointerGesture, null);

  state.selectedWorkflowEdgeId = "edge-1";
  editor.handleDiagramClick({ target });
  assert.equal(editor.selectedWorkflowEdgeId, "edge-1");
});

test("connection handles start edge gestures instead of canvas pan or node placement", async () => {
  const { editor } = await createGraphEditor("flowchart LR\n  first --> second");
  const target = {
    closest: (selector) =>
      selector.includes(".workflow-connect-handle") ? {} : null
  };
  const diagram = {
    querySelector: () => ({}),
    classList: { add() {} },
    setPointerCapture() {}
  };
  editor.services.byId = () => diagram;
  editor.workflowCamera = { x: 0, y: 0, width: 100, height: 100 };
  editor.workflowSpacePressed = false;
  editor.addNodePending = false;
  const pointerDown = {
    button: 0,
    pointerId: 4,
    clientX: 10,
    clientY: 10,
    target,
    preventDefault() {},
    stopPropagation() {}
  };

  assert.equal(editor.shouldStartWorkflowPan(pointerDown), false);
  editor.startWorkflowCanvasGesture(pointerDown);
  assert.equal(editor.pointerGesture, null);

  editor.addNodePending = true;
  assert.equal(editor.shouldStartWorkflowNodePlacement(pointerDown), false);
  editor.startWorkflowCanvasGesture(pointerDown);
  assert.equal(editor.pointerGesture, null);
});

test("recalculates edge routes around nodes at their current positions", async () => {
  const { routeWorkflowEdges } = await import(
    "../frontend/browser/WorkflowEdgeRouter.mjs"
  );
  const edges = [{ source: "start", target: "finish" }];
  const bounds = new Map([
    ["start", { left: 0, right: 40, top: 0, bottom: 40 }],
    ["finish", { left: 240, right: 280, top: 0, bottom: 40 }],
    ["blocker", { left: 110, right: 150, top: 100, bottom: 140 }]
  ]);
  const initialRoute = routeWorkflowEdges(edges, bounds)[0];
  bounds.set("blocker", { left: 110, right: 150, top: 0, bottom: 40 });
  const movedRoute = routeWorkflowEdges(edges, bounds)[0];

  assert.notEqual(movedRoute.pathData, initialRoute.pathData);
  assertRouteAvoidsBounds(movedRoute.points, bounds.get("blocker"), 14);
  assertRouteEndpointOnBounds(movedRoute.points[0], bounds.get("start"));
  assertRouteEndpointOnBounds(
    movedRoute.points[movedRoute.points.length - 1],
    bounds.get("finish")
  );
});

test("routes subsequent edges around earlier edge paths", async () => {
  const { routeWorkflowEdges } = await import(
    "../frontend/browser/WorkflowEdgeRouter.mjs"
  );
  const routes = routeWorkflowEdges(
    [
      { source: "top-left", target: "bottom-right" },
      { source: "bottom-left", target: "top-right" }
    ],
    new Map([
      ["top-left", { left: 0, right: 40, top: 0, bottom: 40 }],
      ["top-right", { left: 240, right: 280, top: 0, bottom: 40 }],
      ["bottom-left", { left: 0, right: 40, top: 160, bottom: 200 }],
      ["bottom-right", { left: 240, right: 280, top: 160, bottom: 200 }]
    ])
  );

  assertRoutesDoNotIntersect(routes[0].points, routes[1].points);
});

test("updates edge hit targets and labels after recalculating a route", async () => {
  const { editor } = await createGraphEditor(
    "flowchart LR\n  first -->|Next| second"
  );
  const hitTarget = { setAttribute(name, value) { this[name] = value; } };
  const path = {
    d: "M0,0L1,1",
    parentNode: { querySelector: () => hitTarget },
    setAttribute(name, value) { this[name] = value; },
    getTotalLength() { return 20; },
    getPointAtLength() { return { x: 10, y: 15 }; }
  };
  const label = { setAttribute(name, value) { this[name] = value; } };
  const svg = {
    querySelectorAll: (selector) =>
      selector === ".flowchart-link" ? [path] : [label]
  };
  const bounds = {
    first: { left: 0, right: 40, top: 0, bottom: 40 },
    second: { left: 240, right: 280, top: 0, bottom: 40 },
    blocker: { left: 110, right: 150, top: 0, bottom: 40 }
  };
  editor.getNodeId = (node) => node.id;
  editor.getNodeBoundsInSvg = (root, node) => bounds[node.id];
  const graph = {
    editable: true,
    edges: [{ source: "first", target: "second" }]
  };
  const nodes = Object.keys(bounds).map((id) => ({ id }));

  editor.updateWorkflowEdgeGeometry(graph, svg, nodes);

  assert.notEqual(path.d, "M0,0L1,1");
  assert.equal(hitTarget.d, path.d);
  assert.equal(label.transform, "translate(10, 15)");
});

/** Asserts that an orthogonal route avoids an expanded node rectangle. */
function assertRouteAvoidsBounds(points, bounds, clearance) {
  const obstacle = {
    left: bounds.left - clearance,
    right: bounds.right + clearance,
    top: bounds.top - clearance,
    bottom: bounds.bottom + clearance
  };
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (start.y === end.y) {
      assert.ok(
        start.y <= obstacle.top || start.y >= obstacle.bottom ||
          Math.max(start.x, end.x) <= obstacle.left ||
          Math.min(start.x, end.x) >= obstacle.right
      );
    } else {
      assert.ok(
        start.x <= obstacle.left || start.x >= obstacle.right ||
          Math.max(start.y, end.y) <= obstacle.top ||
          Math.min(start.y, end.y) >= obstacle.bottom
      );
    }
  }
}

/** Asserts that a route endpoint lies on a node's current rectangle. */
function assertRouteEndpointOnBounds(point, bounds) {
  assert.ok(
    (point.x === bounds.left || point.x === bounds.right) &&
      point.y >= bounds.top && point.y <= bounds.bottom ||
      (point.y === bounds.top || point.y === bounds.bottom) &&
      point.x >= bounds.left && point.x <= bounds.right
  );
}

/** Asserts that two independent orthogonal routes do not cross or overlap. */
function assertRoutesDoNotIntersect(firstRoute, secondRoute) {
  for (let firstIndex = 1; firstIndex < firstRoute.length; firstIndex += 1) {
    const firstStart = firstRoute[firstIndex - 1];
    const firstEnd = firstRoute[firstIndex];
    for (let secondIndex = 1; secondIndex < secondRoute.length; secondIndex += 1) {
      const secondStart = secondRoute[secondIndex - 1];
      const secondEnd = secondRoute[secondIndex];
      const firstHorizontal = firstStart.y === firstEnd.y;
      const secondHorizontal = secondStart.y === secondEnd.y;
      if (firstHorizontal === secondHorizontal) {
        const aligned = firstHorizontal
          ? firstStart.y === secondStart.y
          : firstStart.x === secondStart.x;
        if (!aligned) continue;
        const firstRange = firstHorizontal
          ? [firstStart.x, firstEnd.x]
          : [firstStart.y, firstEnd.y];
        const secondRange = firstHorizontal
          ? [secondStart.x, secondEnd.x]
          : [secondStart.y, secondEnd.y];
        assert.ok(
          Math.min(Math.max(...firstRange), Math.max(...secondRange)) <=
            Math.max(Math.min(...firstRange), Math.min(...secondRange))
        );
        continue;
      }

      const horizontalStart = firstHorizontal ? firstStart : secondStart;
      const horizontalEnd = firstHorizontal ? firstEnd : secondEnd;
      const verticalStart = firstHorizontal ? secondStart : firstStart;
      const verticalEnd = firstHorizontal ? secondEnd : firstEnd;
      assert.ok(
        verticalStart.x < Math.min(horizontalStart.x, horizontalEnd.x) ||
          verticalStart.x > Math.max(horizontalStart.x, horizontalEnd.x) ||
          horizontalStart.y < Math.min(verticalStart.y, verticalEnd.y) ||
          horizontalStart.y > Math.max(verticalStart.y, verticalEnd.y)
      );
    }
  }
}

test("shows connection ports on the selected node and connects by dragging one", async () => {
  const { editor } = await createGraphEditor(
    'flowchart LR\n  first["First"]\n  second["Second"]\n'
  );
  const element = () => ({
    attributes: {},
    listeners: {},
    children: [],
    classList: { add() {}, remove() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, handler) { this.listeners[name] = handler; },
    append(...children) { this.children.push(...children); },
    setPointerCapture(pointerId) { this.captured = pointerId; },
    remove() { this.removed = true; }
  });
  const target = {
    id: "second",
    classList: { add() {}, remove() {} },
    closest: () => target
  };
  const documentObject = {
    createElementNS: () => element(),
    elementFromPoint: () => target
  };
  const svg = {
    ownerDocument: documentObject,
    querySelectorAll: () => [],
    append(preview) { this.preview = preview; }
  };
  const node = {
    ownerDocument: documentObject,
    ownerSVGElement: svg,
    querySelector: () => ({ getBBox: () => ({ x: -40, y: -20, width: 80, height: 40 }) }),
  };
  const overlay = element();
  const diagram = { setPointerCapture(pointerId) { this.captured = pointerId; } };
  let connection = null;
  editor.services = { byId: () => diagram };
  editor.state.selectedWorkflowNodeId = "first";
  editor.isGraphEditingEnabled = () => true;
  editor.getDiagramPoint = (event) => ({ x: event.clientX, y: event.clientY });
  editor.getNodeId = (candidate) => candidate.id;
  editor.createWorkflowEdgePreview = () => ({
    setAttribute() {},
    remove() { this.removed = true; }
  });
  editor.connectWorkflowNodes = (source, destination) => {
    connection = [source, destination];
  };
  editor.addWorkflowConnectHandles(node, "first", overlay, {
    left: -40,
    right: 40,
    top: -20,
    bottom: 20,
    center: { x: 0, y: 0 }
  });
  const handles = overlay.children[0];
  assert.equal(handles.children.length, 8);
  assert.deepEqual(
    handles.children.map((handle) => handle.attributes["aria-label"]),
    [
      "Drag to connect from workflow node first (nw)",
      "Drag to connect from workflow node first (n)",
      "Drag to connect from workflow node first (ne)",
      "Drag to connect from workflow node first (e)",
      "Drag to connect from workflow node first (se)",
      "Drag to connect from workflow node first (s)",
      "Drag to connect from workflow node first (sw)",
      "Drag to connect from workflow node first (w)"
    ]
  );

  handles.children[3].listeners.pointerdown({
    button: 0,
    pointerId: 9,
    clientX: 45,
    clientY: 20,
    stopPropagation() {},
    preventDefault() {}
  });
  editor.updateWorkflowPointerGesture({
    pointerId: 9,
    clientX: 200,
    clientY: 20,
    preventDefault() {}
  });
  editor.finishWorkflowPointerGesture({
    pointerId: 9,
    clientX: 200,
    clientY: 20
  });

  assert.equal(diagram.captured, 9);
  assert.deepEqual(connection, ["first", "second"]);
});

test("adds connection ports only to the selected workflow node", async () => {
  const { editor } = await createGraphEditor(
    'flowchart LR\n  first["First"]\n  second["Second"]\n'
  );
  const makeElement = () => ({
    attributes: {},
    listeners: {},
    children: [],
    classList: {
      name: null,
      add(name) { this.name = name; }
    },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, handler) { this.listeners[name] = handler; },
    append(...children) { this.children.push(...children); },
    remove() { this.removed = true; }
  });
  const documentObject = { createElementNS: makeElement };
  const svg = {
    ownerDocument: documentObject,
    children: [],
    append(...children) {
      children.forEach((child) => {
        child.parentNode = this;
        this.children.push(child);
      });
    }
  };
  const makeNode = (id) => ({
    id,
    ownerDocument: documentObject,
    ownerSVGElement: svg,
    querySelector: () => ({ getBBox: () => ({ x: 0, y: 0, width: 40, height: 20 }) }),
  });
  const first = makeNode("first");
  const second = makeNode("second");
  const diagram = {
    querySelectorAll(selector) {
      if (selector === ".workflow-node-selection-overlay") {
        return svg.children.filter((child) =>
          child.classList.name === "workflow-node-selection-overlay"
        );
      }
      if (selector === "g.node") return [first, second];
      return [];
    }
  };
  editor.services = { byId: () => diagram };
  editor.state.selectedWorkflowNodeId = "second";
  editor.isGraphEditingEnabled = () => true;
  editor.getNodeId = (node) => node.id;
  editor.getNodeBoundsInSvg = () => ({
    left: 0,
    right: 40,
    top: 0,
    bottom: 20,
    center: { x: 20, y: 10 }
  });

  editor.updateWorkflowSelectionOverlay();

  assert.equal(svg.children.length, 1);
  assert.equal(svg.children[0].children[1].children.length, 8);
  assert.equal(svg.children[0].parentNode, svg);
});

test("replaces an existing selection frame instead of stacking another", async () => {
  const { editor } = await createGraphEditor(
    'flowchart LR\n  first["First"]\n'
  );
  const makeElement = () => ({
    attributes: {},
    children: [],
    classList: {
      name: null,
      add(name) { this.name = name; }
    },
    setAttribute(name, value) { this.attributes[name] = value; },
    append(...children) { this.children.push(...children); },
    remove() {
      this.removed = true;
      this.parentNode?.children.splice(this.parentNode.children.indexOf(this), 1);
    }
  });
  const documentObject = { createElementNS: makeElement };
  const svg = {
    ownerDocument: documentObject,
    children: [],
    querySelectorAll(selector) {
      return selector === ".workflow-node-selection-overlay" ? this.children : [];
    },
    append(overlay) {
      overlay.parentNode = this;
      this.children.push(overlay);
    }
  };
  const node = {
    ownerSVGElement: svg
  };
  editor.getNodeId = () => "first";
  editor.getNodeBoundsInSvg = () => ({
    left: 0,
    right: 40,
    top: 0,
    bottom: 20,
    center: { x: 20, y: 10 }
  });
  editor.isGraphEditingEnabled = () => false;

  editor.setNodeSelectionHighlight(node, true);
  editor.setNodeSelectionHighlight(node, true);
  assert.equal(svg.children.length, 1);
  assert.equal(svg.children[0].children.length, 1);
  assert.deepEqual(svg.children[0].children[0].attributes, {
    x: "-12",
    y: "-12",
    width: "64",
    height: "44",
    "pointer-events": "none"
  });
  editor.setNodeSelectionHighlight(node, false);
  assert.equal(svg.children.length, 0);
});

test("routes graph edits through discrete source history entries", async () => {
  const { WorkflowEditor } = await loadWorkflowEditor();
  const { addWorkflowNode, parseWorkflowGraph } = await import(
    "../frontend/browser/WorkflowGraphModel.mjs"
  );
  const source = 'flowchart TD\n  start["Start"]\n';
  const state = {
    activeWorkflowPath: "screens/home/workflows/main.mmd",
    workflowSources: new Map([["screens/home/workflows/main.mmd", source]]),
    selectedWorkflowNodeId: null
  };
  const input = { value: source };
  const editor = Object.create(WorkflowEditor.prototype);
  editor.state = state;
  editor.workflowPositions = new Map();
  const cachedSpecLinks = new Map([["start", [{ filePath: "specs/start.md" }]]]);
  editor.workflowSpecLinks = new Map([[state.activeWorkflowPath, cachedSpecLinks]]);
  editor.services = { byId: (id) => id === "workflow-source" ? input : null };
  editor.handleSourceInput = (...args) => { editor.sourceInput = args; };
  editor.renderGraphControls = () => {};
  const graph = parseWorkflowGraph(source);
  addWorkflowNode(graph);

  editor.applyGraphEdit(graph);

  assert.equal(editor.sourceInput[0], state.activeWorkflowPath);
  assert.equal(editor.sourceInput[1], input.value);
  assert.deepEqual(editor.sourceInput[2], {
    coalesce: false,
    immediate: true,
    skipSyntaxValidation: true,
    specLinks: cachedSpecLinks
  });
});

test("renders immediate graph edits without waiting for the source debounce", async () => {
  const { editor, state } = await createGraphEditor('flowchart LR\n  first["First"]\n');
  const status = { classList: { remove() {}, add() {} } };
  const baseById = editor.services.byId.bind(editor.services);
  editor.services = {
    byId: (id) => id === "workflow-status" ? status : baseById(id),
    markEdited() {},
    updateSaveControls() {}
  };
  editor.fileVersions = new Map();
  editor.renderGraphControls = () => {};
  let renderArgs = null;
  editor.renderDiagram = (...args) => {
    renderArgs = args;
    return Promise.resolve(new Map());
  };
  editor.selectInitialWorkflowNode = async () => {};
  const originalSetTimeout = global.setTimeout;
  const scheduled = [];
  global.setTimeout = (...args) => {
    scheduled.push(args);
    return 1;
  };
  try {
    editor.handleSourceInput(state.activeWorkflowPath, 'flowchart LR\n  first["Changed"]\n', {
      immediate: true,
      skipSyntaxValidation: true,
      specLinks: new Map()
    });
  } finally {
    global.setTimeout = originalSetTimeout;
  }

  assert.deepEqual(scheduled, []);
  assert.equal(renderArgs[3].skipSyntaxValidation, true);
  assert.equal(renderArgs[3].specLinks.size, 0);
});

test("uses the supported graph model to find entry points after discrete edits", async () => {
  const { parseWorkflowGraph } = await import(
    "../frontend/browser/WorkflowGraphModel.mjs"
  );
  const source = [
    "flowchart LR",
    '  first["First"]',
    '  second["Second"]',
    '  isolated["Isolated"]',
    "  first --> second"
  ].join("\n");
  const { editor, state } = await createGraphEditor(source);
  const graph = parseWorkflowGraph(source);
  let warnings = null;
  editor.services = {
    byId: (id) => id === "workflow-diagram" ? { querySelectorAll: () => [] } : null
  };
  editor.updateWorkflowEntryPointStatus = (value) => { warnings = value; };
  editor.getMermaid = async () => {
    throw new Error("Discrete graph edits should not parse Mermaid again.");
  };

  await editor.selectInitialWorkflowNode(new Map(), source, false, graph);

  assert.deepEqual(warnings, [
    "Workflow has multiple entry points; the first in source order is selected."
  ]);
  assert.equal(state.activeWorkflowPath, "screens/home/workflows/main.mmd");
});

test("attaches compatible targets and rejects incompatible targets without replacing them", async () => {
  const original = [
    "flowchart LR",
    '  start["Start"]',
    '  click start href "specux://screen/home/screen.yml?placement=dialog.title"'
  ].join("\n");
  const { editor, state, changes, warnings } = await createGraphEditor(original);

  editor.dropWorkflowTarget("start", JSON.stringify({
    kind: "placement",
    screenId: "home",
    stateId: "default",
    placementId: "dialog.save"
  }));
  assert.match(
    state.workflowSources.get(state.activeWorkflowPath),
    /placement=dialog\.title&placement=dialog\.save/
  );

  const compatibleSource = state.workflowSources.get(state.activeWorkflowPath);
  editor.dropWorkflowTarget("start", JSON.stringify({
    kind: "placement",
    screenId: "settings",
    stateId: "default",
    placementId: "save"
  }));
  assert.equal(state.workflowSources.get(state.activeWorkflowPath), compatibleSource);
  assert.equal(changes.length, 1);
  assert.match(warnings[0], /same Screen and Screen State/);
});

test("refreshes the Details inspector when an unlinked workflow node is selected", async () => {
  const { editor } = await createGraphEditor('flowchart TD\n  draft["Draft step"]');
  const selectedNode = {
    classList: { add() {}, remove() {} }
  };
  const diagram = {
    querySelectorAll(selector) {
      return selector === "g.node.selected" ? [] : [selectedNode];
    }
  };
  let inspectorRenders = 0;
  editor.services = {
    byId: () => diagram,
    renderInspector: () => { inspectorRenders += 1; }
  };
  editor.getNodeId = () => "draft";
  editor.setNodeSelectionHighlight = () => {};
  editor.renderGraphControls = () => {};
  editor.linkWarnings = new Map();
  editor.renderWorkflowWarnings = () => {};

  await editor.selectNode("draft", null);

  assert.equal(editor.state.selectedWorkflowNodeId, "draft");
  assert.equal(inspectorRenders, 1);
});

test("refreshes the Details inspector after workflow validation completes", async () => {
  const { editor, state } = await createGraphEditor('flowchart TD\n  draft["Draft step"]');
  const status = {
    textContent: "Validating Mermaid...",
    classList: { remove() {} }
  };
  let inspectorRenders = 0;
  state.invalidWorkflowFiles.set(state.activeWorkflowPath, "Validating Mermaid...");
  editor.services.byId = () => status;
  editor.services.renderInspector = () => { inspectorRenders += 1; };
  editor.renderGraphControls = () => {};
  editor.startPendingNodeLabelEdit = () => {};

  editor.clearDiagramValidationError(state.activeWorkflowPath);

  assert.equal(state.invalidWorkflowFiles.has(state.activeWorkflowPath), false);
  assert.equal(inspectorRenders, 1);
});
