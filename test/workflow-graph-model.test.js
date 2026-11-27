const assert = require("node:assert/strict");
const test = require("node:test");

async function loadGraphModel() {
  return import("../frontend/browser/WorkflowGraphModel.mjs");
}

const WORKFLOW_SOURCE = [
  "---",
  "Shows a short user journey.",
  "---",
  "flowchart LR",
  "    home[\"Home\"]:::workflowRoot",
  "    addItem[\"Add item\"]",
  "    home -->|Open add item| addItem",
  "    classDef workflowRoot stroke-width:2.5px;",
  "    click home href \"specux://screen/home/screen.yml\"",
  "    click addItem href \"specux://screen/home/screen.yml?placement=add-item&state=add-item-open\"",
  ""
].join("\n");

test("parses and serializes the supported workflow source without changing content", async () => {
  const { parseWorkflowGraph, serializeWorkflowGraph } = await loadGraphModel();
  const { parseWorkflowClickDirectives } = await import(
    "../frontend/browser/WorkflowEditor.mjs"
  );
  const graph = parseWorkflowGraph(WORKFLOW_SOURCE);

  assert.equal(graph.editable, true);
  assert.equal(graph.direction, "LR");
  assert.deepEqual(graph.nodes.map(({ id, label }) => ({ id, label })), [
    { id: "home", label: "Home" },
    { id: "addItem", label: "Add item" }
  ]);
  assert.equal(graph.nodes[0].className, "workflowRoot");
  assert.deepEqual(graph.edges.map(({ source, target, label }) => ({
    source,
    target,
    label
  })), [{
    source: "home",
    target: "addItem",
    label: "Open add item"
  }]);
  assert.equal(serializeWorkflowGraph(graph), WORKFLOW_SOURCE);
  assert.deepEqual(
    parseWorkflowClickDirectives(serializeWorkflowGraph(graph)).links.get("addItem"),
    {
      screenId: "home",
      placementIds: ["add-item"],
      stateId: "add-item-open"
    }
  );
  assert.equal(
    parseWorkflowClickDirectives(serializeWorkflowGraph(graph)).clickLinks.get("addItem"),
    "specux://screen/home/screen.yml?placement=add-item&state=add-item-open"
  );
});

test("round-trips quoted node labels and preserves comments and line endings", async () => {
  const { parseWorkflowGraph, serializeWorkflowGraph } = await loadGraphModel();
  const source = [
    "flowchart TD",
    "    %% entry node",
    "    start[\"Say \\\"hello\\\" \\\\ world\"]",
    "    start --> end",
    "    end[\"Done\"]"
  ].join("\r\n");
  const graph = parseWorkflowGraph(source);

  assert.equal(graph.editable, true);
  assert.equal(graph.nodes[0].label, 'Say "hello" \\ world');
  assert.equal(serializeWorkflowGraph(graph), source);
});

test("supports double-circle workflow roots and preserves their shape when renamed", async () => {
  const {
    parseWorkflowGraph,
    renameWorkflowNode,
    serializeWorkflowGraph
  } = await loadGraphModel();
  const source = [
    "flowchart LR",
    '  home(("Home")):::workflowRoot',
    '  addItem["Add item"]',
    "  home --> addItem",
    "  classDef workflowRoot stroke-width:5px;"
  ].join("\n");
  const graph = parseWorkflowGraph(source);

  assert.equal(graph.editable, true);
  assert.equal(graph.nodes[0].shape, "double-circle");
  assert.equal(serializeWorkflowGraph(graph), source);

  renameWorkflowNode(graph, "home", "Landing");

  assert.match(serializeWorkflowGraph(graph), /landing\(\("Landing"\)\):::workflowRoot/);
});

test("supports stadium workflow roots and preserves their shape when renamed", async () => {
  const {
    parseWorkflowGraph,
    renameWorkflowNode,
    serializeWorkflowGraph
  } = await loadGraphModel();
  const source = [
    "flowchart LR",
    '  home("Home"):::workflowRoot',
    '  addItem["Add item"]',
    "  home --> addItem",
    "  classDef workflowRoot stroke-width:5px;"
  ].join("\n");
  const graph = parseWorkflowGraph(source);

  assert.equal(graph.editable, true);
  assert.equal(graph.nodes[0].shape, "stadium");
  assert.equal(serializeWorkflowGraph(graph), source);

  renameWorkflowNode(graph, "home", "Landing");

  assert.match(serializeWorkflowGraph(graph), /landing\("Landing"\):::workflowRoot/);
});

test("changes node shapes while preserving labels, classes, edges, and click directives", async () => {
  const { parseWorkflowGraph, serializeWorkflowGraph, setWorkflowNodeShape } =
    await loadGraphModel();
  const source = [
    "flowchart LR",
    '  start(("Start")):::workflowRoot',
    '  step["Details"]:::workflowStep',
    "  start --> step",
    '  click step href "specux://screen/workbench/screen.yml"'
  ].join("\n");
  const graph = parseWorkflowGraph(source);

  assert.equal(setWorkflowNodeShape(graph, "step", "stadium"), true);
  assert.equal(setWorkflowNodeShape(graph, "step", "stadium"), false);
  assert.equal(setWorkflowNodeShape(graph, "start", "rectangle"), true);
  assert.throws(
    () => setWorkflowNodeShape(graph, "step", "hexagon"),
    /Unsupported workflow node shape/
  );
  assert.throws(
    () => setWorkflowNodeShape(graph, "missing", "rectangle"),
    /does not exist/
  );
  assert.equal(serializeWorkflowGraph(graph), [
    "flowchart LR",
    '  start["Start"]:::workflowRoot',
    '  step("Details"):::workflowStep',
    "  start --> step",
    '  click step href "specux://screen/workbench/screen.yml"'
  ].join("\n"));
});

test("parses and serializes only directed solid, dotted, and thick edge types", async () => {
  const { parseWorkflowGraph, serializeWorkflowGraph } = await loadGraphModel();
  const source = [
    "flowchart LR",
    '  a["A"]',
    '  b["B"]',
    '  c["C"]',
    '  d["D"]',
    "  a -->|Arrow| b",
    "  b -.->|Dotted arrow| c",
    "  c ==> d"
  ].join("\n");
  const graph = parseWorkflowGraph(source);

  assert.equal(graph.editable, true, graph.reason);
  assert.deepEqual(graph.edges.map(({ source: from, target, type, label }) => ({
    source: from,
    target,
    type,
    label
  })), [
    { source: "a", target: "b", type: "arrow", label: "Arrow" },
    { source: "b", target: "c", type: "dotted-arrow", label: "Dotted arrow" },
    { source: "c", target: "d", type: "thick-arrow", label: "" }
  ]);
  assert.equal(serializeWorkflowGraph(graph), source);
});

test("does not treat non-arrow lines as workflow connections", async () => {
  const { parseWorkflowGraph } = await loadGraphModel();
  for (const syntax of ["---", "-.-", "==="]) {
    const graph = parseWorkflowGraph(`flowchart LR\n  first ${syntax} second`);
    assert.equal(graph.editable, false, `Expected ${syntax} to be unsupported.`);
  }
});

test("keeps a Home workflow graph-editable without depending on a project fixture", async () => {
  const { parseWorkflowGraph, serializeWorkflowGraph } = await loadGraphModel();
  const source = [
    "flowchart LR",
    '  home(("Home")):::workflowRoot',
    '  addItem["Add item"]',
    "  home --> addItem",
    "  classDef workflowRoot stroke-width:2.5px;"
  ].join("\n");
  const graph = parseWorkflowGraph(source);

  assert.equal(graph.editable, true, graph.reason);
  assert.equal(graph.nodes[0].shape, "double-circle");
  assert.equal(serializeWorkflowGraph(graph), source);
});

test("synchronizes the namespaced Mermaid root class without affecting source order", async () => {
  const {
    parseWorkflowGraph,
    serializeWorkflowGraph,
    syncWorkflowRootClass
  } = await loadGraphModel();
  const source = [
    "flowchart LR",
    "  class other workflow-root-node",
    '  root["Root"]:::root',
    '  other["Other"]',
    "  root --> other",
    "  classDef root stroke-width:10px;"
  ].join("\n");
  const graph = parseWorkflowGraph(source);

  assert.equal(graph.editable, true);
  assert.equal(graph.nodes[0].id, "root");
  assert.equal(syncWorkflowRootClass(graph), true);
  assert.equal(
    serializeWorkflowGraph(graph),
    [
      "flowchart LR",
      '  root["Root"]:::workflowRoot',
      '  other["Other"]',
      "  root --> other",
      "  classDef workflowRoot stroke-width:10px;"
    ].join("\n")
  );
  assert.equal(graph.nodes[0].className, "workflowRoot");
});

test("adds and removes graph items and target directives", async () => {
  const {
    addWorkflowEdge,
    addWorkflowNode,
    parseWorkflowGraph,
    removeWorkflowEdge,
    removeWorkflowNode,
    serializeWorkflowGraph,
    serializeWorkflowTargetDirective,
    setWorkflowNodeTarget
  } = await loadGraphModel();
  const graph = parseWorkflowGraph("flowchart TD\n  start[\"Start\"]\n");
  const first = addWorkflowNode(graph);
  const second = addWorkflowNode(graph);
  const edge = addWorkflowEdge(graph, first.id, second.id, "Continue");
  const targetLine = serializeWorkflowTargetDirective(first.id, {
    screenId: "home",
    placementIds: ["dialog.title", "dialog.save"],
    stateId: "add-item-open"
  });
  assert.match(targetLine, /placement=dialog\.title&placement=dialog\.save&state=add-item-open/);

  setWorkflowNodeTarget(graph, first.id, {
    screenId: "home",
    placementIds: ["dialog.title", "dialog.save"],
    stateId: "add-item-open"
  });
  assert.ok(serializeWorkflowGraph(graph).includes(targetLine));

  assert.equal(removeWorkflowEdge(graph, edge.id), true);
  assert.equal(graph.edges.length, 0);
  assert.equal(removeWorkflowNode(graph, first.id), true);
  assert.equal(graph.nodes.some((node) => node.id === first.id), false);
  assert.equal(
    graph.items.some((item) => item.type === "directive" && item.nodeId === first.id),
    false
  );
  assert.equal(graph.nodes.some((node) => node.id === second.id), true);
});

test("preserves unsupported Mermaid source and refuses graph serialization", async () => {
  const { parseWorkflowGraph, serializeWorkflowGraph } = await loadGraphModel();
  const source = "flowchart TD\n  subgraph groupA[Group]\n    start[Start]\n  end\n";
  const graph = parseWorkflowGraph(source);

  assert.equal(graph.editable, false);
  assert.equal(graph.source, source);
  assert.match(graph.reason, /Unsupported Mermaid flowchart syntax/);
  assert.throws(() => serializeWorkflowGraph(graph), /cannot be edited/);
});

test("generates unique supported IDs from node labels", async () => {
  const { addWorkflowNode, parseWorkflowGraph } = await loadGraphModel();
  const graph = parseWorkflowGraph("flowchart LR\n");
  const first = addWorkflowNode(graph, "Start here");
  const second = addWorkflowNode(graph, "Start here");
  const third = addWorkflowNode(graph, "123");

  assert.deepEqual([first.id, second.id, third.id], [
    "start-here",
    "start-here-2",
    "step-123"
  ]);
});

test("derives node IDs from edited labels and updates edges and target directives", async () => {
  const {
    parseWorkflowGraph,
    renameWorkflowNode,
    serializeWorkflowGraph
  } = await loadGraphModel();
  const graph = parseWorkflowGraph(
    "flowchart LR\n  start[\"Start\"]:::workflowRoot\n  start -->|Continue| finish\n  finish[\"Finish\"]\n" +
    "  classDef workflowRoot stroke-width:2.5px;\n" +
    "  click start href \"specux://screen/home/screen.yml\"\n"
  );
  const renamed = renameWorkflowNode(graph, "start", "Begin here");
  graph.edges[0].label = "Next step";
  graph.direction = "TD";

  assert.equal(renamed.previousId, "start");
  assert.equal(renamed.node.id, "begin-here");
  assert.equal(
    serializeWorkflowGraph(graph),
    "flowchart TD\n  begin-here[\"Begin here\"]:::workflowRoot\n  begin-here -->|Next step| finish\n" +
    "  finish[\"Finish\"]\n  classDef workflowRoot stroke-width:2.5px;\n" +
    "  click begin-here href \"specux://screen/home/screen.yml\"\n"
  );
});

test("adds a numeric suffix when a renamed label collides with another node ID", async () => {
  const { parseWorkflowGraph, renameWorkflowNode } = await loadGraphModel();
  const graph = parseWorkflowGraph(
    'flowchart LR\n  start["Start"]\n  existing["Existing"]\n'
  );

  const renamed = renameWorkflowNode(graph, "start", "Existing");

  assert.equal(renamed.node.id, "existing-2");
  assert.equal(graph.nodes[1].id, "existing");
});

test("merges only compatible Screen and state targets and removes the last placement", async () => {
  const {
    mergeWorkflowTarget,
    parseWorkflowGraph,
    removeWorkflowPlacementTarget,
    serializeWorkflowGraph,
    setWorkflowNodeTarget
  } = await loadGraphModel();
  const first = mergeWorkflowTarget(null, {
    screenId: "home",
    stateId: null,
    placementId: "dialog.title"
  });
  const merged = mergeWorkflowTarget(first, {
    screenId: "home",
    stateId: "default",
    placementId: "dialog.save"
  });

  assert.deepEqual(merged, {
    screenId: "home",
    stateId: "default",
    placementIds: ["dialog.title", "dialog.save"]
  });
  assert.throws(() => mergeWorkflowTarget(merged, {
    screenId: "settings",
    stateId: "default",
    placementId: "save"
  }), /same Screen and Screen State/);
  assert.throws(() => mergeWorkflowTarget(merged, {
    screenId: "home",
    stateId: "edit",
    placementId: "dialog.cancel"
  }), /same Screen and Screen State/);
  assert.deepEqual(merged.placementIds, ["dialog.title", "dialog.save"]);
  assert.deepEqual(
    removeWorkflowPlacementTarget(merged, "dialog.title"),
    { ...merged, placementIds: ["dialog.save"] }
  );
  const lastPlacementTarget = {
    screenId: "home",
    stateId: "editing",
    placementIds: ["dialog.title"]
  };
  const screenOnlyTarget = removeWorkflowPlacementTarget(
    lastPlacementTarget,
    "dialog.title"
  );
  assert.deepEqual(screenOnlyTarget, {
    ...lastPlacementTarget,
    placementIds: []
  });
  const graph = parseWorkflowGraph([
    "flowchart LR",
    "  start[\"Start\"]",
    "  click start href \"specux://screen/home/screen.yml?placement=dialog.title&state=editing\""
  ].join("\n"));
  setWorkflowNodeTarget(graph, "start", screenOnlyTarget);
  assert.match(
    serializeWorkflowGraph(graph),
    /click start href "specux:\/\/screen\/home\/screen\.yml\?state=editing"/
  );
});
