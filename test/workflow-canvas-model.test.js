const assert = require("node:assert/strict");
const test = require("node:test");

async function loadWorkflowCanvasModel() {
  return import("../frontend/browser/WorkflowCanvasModel.mjs");
}

test("owns Mermaid source, transient node positions, and pruning", async () => {
  const { WorkflowCanvasModel } = await loadWorkflowCanvasModel();
  const model = new WorkflowCanvasModel(
    'flowchart LR\n  start["Start"]\n  finish["Finish"]\n  start --> finish\n'
  );
  model.setNodePosition("start", { x: 24, y: 40 });
  model.setNodePosition("finish", { x: 260, y: 40 });

  const graph = model.graph;
  graph.nodes[1].label = "Done";
  assert.match(model.setGraph(graph), /finish\["Done"\]/);

  model.setSource('flowchart LR\n  start["Start"]\n');

  assert.deepEqual(model.getNodePosition("start"), { x: 24, y: 40 });
  assert.equal(model.getNodePosition("finish"), null);
});

test("routes graph edges from supplied current node bounds", async () => {
  const { WorkflowCanvasModel } = await loadWorkflowCanvasModel();
  const model = new WorkflowCanvasModel(
    'flowchart LR\n  start["Start"]\n  finish["Finish"]\n  start --> finish\n'
  );
  const bounds = new Map([
    ["start", { left: 0, right: 80, top: 0, bottom: 40 }],
    ["finish", { left: 220, right: 300, top: 0, bottom: 40 }]
  ]);

  const [route] = model.routeEdges(bounds);

  assert.ok(route.points.length >= 2);
  assert.match(route.pathData, /^M/);
});

test("keeps close workflow connections direct as nodes move", async () => {
  const { WorkflowCanvasModel } = await loadWorkflowCanvasModel();
  const model = new WorkflowCanvasModel(
    'flowchart LR\n  start["Start"]\n  finish["Finish"]\n  start --> finish\n'
  );

  for (let targetLeft = 80; targetLeft <= 100; targetLeft += 5) {
    const [route] = model.routeEdges(new Map([
      ["start", { left: 0, right: 40, top: 0, bottom: 40 }],
      ["finish", { left: targetLeft, right: targetLeft + 40, top: 0, bottom: 40 }]
    ]));

    assert.deepEqual(route.points, [
      { x: 40, y: 20 },
      { x: targetLeft, y: 20 }
    ]);
  }
});

test("keeps workflow edge ports stable during small node movements", async () => {
  const { WorkflowCanvasModel } = await loadWorkflowCanvasModel();
  const model = new WorkflowCanvasModel(
    'flowchart LR\n  start["Start"]\n  finish["Finish"]\n  start --> finish\n'
  );
  const bounds = new Map([
    ["start", { left: 0, right: 40, top: 0, bottom: 40 }],
    ["finish", { left: 240, right: 280, top: 200, bottom: 240 }]
  ]);
  const [initialRoute] = model.routeEdges(bounds);

  bounds.set("finish", { left: 240, right: 280, top: 210, bottom: 250 });
  const [movedRoute] = model.routeEdges(bounds);

  assert.equal(initialRoute.sourceSide, "right");
  assert.equal(initialRoute.targetSide, "left");
  assert.equal(movedRoute.sourceSide, initialRoute.sourceSide);
  assert.equal(movedRoute.targetSide, initialRoute.targetSide);
});

test("keeps unrelated edge routes when a non-blocking node moves", async () => {
  const { WorkflowCanvasModel } = await loadWorkflowCanvasModel();
  const model = new WorkflowCanvasModel(
    'flowchart LR\n  start["Start"]\n  details["Enter details"]\n  review["Review"]\n' +
    '  start --> details\n  details --> review\n'
  );
  const bounds = new Map([
    ["start", { left: -400, right: -320, top: -200, bottom: -120 }],
    ["details", { left: 100, right: 220, top: 100, bottom: 140 }],
    ["review", { left: 320, right: 440, top: 100, bottom: 140 }]
  ]);
  const initialRoutes = model.routeEdges(bounds);

  bounds.set("start", { left: 160, right: 240, top: -200, bottom: -120 });
  const movedRoutes = model.routeEdges(bounds);

  assert.deepEqual(movedRoutes[1].points, initialRoutes[1].points);
});

test("reroutes a retained edge when a moved node blocks its path", async () => {
  const { WorkflowCanvasModel } = await loadWorkflowCanvasModel();
  const model = new WorkflowCanvasModel(
    'flowchart LR\n  start["Start"]\n  finish["Finish"]\n  blocker["Blocker"]\n' +
    '  start --> finish\n'
  );
  const bounds = new Map([
    ["start", { left: 0, right: 40, top: 0, bottom: 40 }],
    ["finish", { left: 240, right: 280, top: 0, bottom: 40 }],
    ["blocker", { left: 110, right: 150, top: 100, bottom: 140 }]
  ]);
  const [initialRoute] = model.routeEdges(bounds);

  bounds.set("blocker", { left: 110, right: 150, top: 0, bottom: 40 });
  const [movedRoute] = model.routeEdges(bounds);

  assert.notDeepEqual(movedRoute.points, initialRoute.points);
  assert.ok(movedRoute.points.some((point) => point.y !== 20));
});
