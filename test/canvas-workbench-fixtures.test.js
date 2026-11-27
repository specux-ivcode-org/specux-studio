const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("Screen workbench fixtures reference only configured Material definitions", async () => {
  const [{ screenCanvasFixtures }, { ScreenCanvasModel }] = await Promise.all([
    import("../frontend/examples/canvas-workbench-fixtures.mjs"),
    import("../frontend/browser/ScreenCanvasModel.mjs")
  ]);
  for (const fixture of Object.values(screenCanvasFixtures)) {
    const model = new ScreenCanvasModel(structuredClone(fixture.screen.data));
    const visit = (placements) => {
      for (const placement of placements) {
        if (placement.type === "group") visit(placement.children);
        else assert.ok(fixture.materials[placement.src], `${placement.src} must be configured`);
      }
    };
    visit(model.placements);
  }
});

test("canvas presets provide Screen, Material, and Workflow defaults", async () => {
  const [{ canvasWorkbenchPresets, screenCanvasFixtures }, {
    applyScreenCanvasViewMode
  }] = await Promise.all([
    import("../frontend/examples/canvas-workbench-fixtures.mjs"),
    import("../frontend/browser/ScreenCanvasViewModes.mjs")
  ]);
  const screenPreset = canvasWorkbenchPresets.screen;
  const materialPreset = canvasWorkbenchPresets.material;
  const workflowPreset = canvasWorkbenchPresets.workflow;

  assert.equal(screenPreset.canvas, "screen");
  assert.equal(screenPreset.viewMode, "screen");
  assert.equal(screenPreset.tools.blurUnselectedPlacements, false);
  assert.ok(screenCanvasFixtures[screenPreset.fixture].screen.data.materials.length > 0);
  assert.equal(materialPreset.canvas, "screen");
  assert.equal(materialPreset.viewMode, "material");
  assert.equal(screenCanvasFixtures[materialPreset.fixture].screen.data.materials.length, 1);
  assert.deepEqual(materialPreset.tools, {
    move: false,
    rotate: false,
    scaleType: "positive",
    blurUnselectedPlacements: false
  });
  assert.deepEqual(
    screenCanvasFixtures[materialPreset.fixture].screen.data.materials[0].position,
    { x: 0, y: 0 }
  );
  assert.equal(workflowPreset.canvas, "screen");
  assert.equal(workflowPreset.fixture, "card-layout");
  assert.equal(workflowPreset.viewMode, "workflow");
  assert.ok(screenCanvasFixtures[workflowPreset.fixture].screen.data.materials.length > 0);
  assert.deepEqual(workflowPreset.tools, {
    selectionPadding: 6,
    move: false,
    rotate: false,
    scaleType: null,
    blurUnselectedPlacements: true
  });

  const state = { viewingMaterialFile: true, viewingWorkflow: true };
  applyScreenCanvasViewMode(state, screenPreset.viewMode);
  assert.deepEqual(state, { viewingMaterialFile: false, viewingWorkflow: false });
  applyScreenCanvasViewMode(state, materialPreset.viewMode);
  assert.deepEqual(state, { viewingMaterialFile: true, viewingWorkflow: false });
  applyScreenCanvasViewMode(state, workflowPreset.viewMode);
  assert.deepEqual(state, { viewingMaterialFile: false, viewingWorkflow: true });
});

test("Screen workbench exposes Multi-select and disables keyboard shortcuts", () => {
  const html = fs.readFileSync(
    path.resolve(__dirname, "../frontend/screen-canvas-workbench.html"),
    "utf8"
  );
  const workbench = fs.readFileSync(
    path.resolve(__dirname, "../frontend/browser/ScreenCanvasWorkbench.mjs"),
    "utf8"
  );
  const viewport = fs.readFileSync(
    path.resolve(__dirname, "../frontend/browser/ScreenCanvasViewportController.mjs"),
    "utf8"
  );
  const materialCanvas = fs.readFileSync(
    path.resolve(__dirname, "../frontend/browser/MaterialCanvas.mjs"),
    "utf8"
  );
  const studioEvents = fs.readFileSync(
    path.resolve(__dirname, "../frontend/browser/EditorEventController.mjs"),
    "utf8"
  );

  assert.match(html, /data-selection-tool="multi-select"/);
  assert.doesNotMatch(workbench, /addEventListener\(["']key(?:down|up)["']/);
  assert.match(workbench, /toggle:\s*state\.selectionTool === "multi-select"/);
  assert.doesNotMatch(materialCanvas, /event\.ctrlKey/);
  assert.doesNotMatch(viewport, /addEventListener\(["']key(?:down|up)["']/);
  assert.match(viewport, /setPanModifierActive\(isActive\)/);
  assert.match(materialCanvas, /setModifierSelectionActive\(isActive\)/);
  assert.match(studioEvents, /bindCanvasKeyboardShortcuts\(\)/);
  assert.match(studioEvents, /setCanvasPanModifierActive\?\.\(true\)/);
  assert.match(studioEvents, /setCanvasModifierSelectionActive\?\.\(true\)/);
});

test("Save/Cancel fixture exposes an overridable Cancel label and a group selection gap", async () => {
  const { screenCanvasFixtures } = await import(
    "../frontend/examples/canvas-workbench-fixtures.mjs"
  );
  const fixture = screenCanvasFixtures["save-cancel-group"];
  const [group] = fixture.screen.data.materials;

  assert.equal(fixture.name, "Save/Cancel group");
  assert.equal(group.id, "actions");
  assert.equal(group.children[1].attributes.text, "Cancel");
  assert.equal(fixture.materials["materials/button.stml"].attributes.text.overridable, true);
  assert.equal(group.size.width - group.children[0].size.width - group.children[1].size.width, 60);
});

test("Workflow workbench fixtures parse as supported Mermaid flowcharts", async () => {
  const [
    { workflowCanvasFixtures },
    { WorkflowCanvasModel },
    { parseWorkflowClickDirectives }
  ] = await Promise.all([
    import("../frontend/examples/canvas-workbench-fixtures.mjs"),
    import("../frontend/browser/WorkflowCanvasModel.mjs"),
    import("../frontend/browser/WorkflowEditor.mjs")
  ]);
  for (const fixture of Object.values(workflowCanvasFixtures)) {
    const model = new WorkflowCanvasModel(fixture.source);
    assert.equal(model.graph.editable, true, model.graph.reason);
    assert.ok(model.graph.nodes.length > 1);
    assert.ok(model.graph.edges.length > 0);
  }

  const linearFlowLinks = parseWorkflowClickDirectives(
    workflowCanvasFixtures["linear-flow"].source
  );
  assert.equal(linearFlowLinks.errors.has("review"), true);
  assert.match(linearFlowLinks.warnings.get("review"), /state query parameter/);
  assert.equal(
    workflowCanvasFixtures["linear-flow"].nodeDiagnostics.review.warnings.length,
    2
  );
});
