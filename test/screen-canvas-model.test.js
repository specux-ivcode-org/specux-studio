const assert = require("node:assert/strict");
const test = require("node:test");

async function loadScreenCanvasModel() {
  return import("../frontend/browser/ScreenCanvasModel.mjs");
}

test("creates placements with unique IDs, defaults, layers, and canvas positions", async () => {
  const { ScreenCanvasModel } = await loadScreenCanvasModel();
  const model = new ScreenCanvasModel({
    layers: [{ id: "base", name: "Base" }],
    materials: [{
      id: "label",
      src: "materials/label.stml",
      position: { x: 36, y: 36 },
      size: { width: 100, height: 32 }
    }]
  });

  const placement = model.addPlacement({
    id: "label",
    data: {
      attributes: {
        text: { type: "string", default: "Label", overridable: true },
        color: { type: "string", default: "black", overridable: false }
      }
    }
  }, "materials/label.stml", { width: 100, height: 32 }, { x: -3, y: 18 });

  assert.equal(placement.id, "label-2");
  assert.equal(placement.layer, "base");
  assert.deepEqual(placement.position, { x: 0, y: 18 });
  assert.deepEqual(placement.attributes, { text: "Label" });
  assert.deepEqual(model.placements[1], placement);
});

test("keeps Screen layer creation and ordering in the canvas model", async () => {
  const { ScreenCanvasModel } = await loadScreenCanvasModel();
  const model = new ScreenCanvasModel({
    layers: [{ id: "base", name: "Base" }],
    materials: []
  });

  const layerId = model.createLayer();
  model.renameLayer(layerId, "Background");
  assert.equal(model.moveLayer(layerId, 1), true);
  assert.equal(model.layers[1].id, layerId);
  assert.equal(model.reorderLayer(layerId, "base", false), true);
  assert.deepEqual(model.layers.map(({ id }) => id), [layerId, "base"]);
});

test("removes a placement and prunes an empty group without Studio services", async () => {
  const { ScreenCanvasModel } = await loadScreenCanvasModel();
  const model = new ScreenCanvasModel({
    layers: [{ id: "base", name: "Base" }],
    materials: [
      {
        id: "group",
        type: "group",
        position: { x: 10, y: 20 },
        children: [{
          id: "label",
          src: "materials/label.stml",
          position: { x: 0, y: 0 },
          size: { width: 100, height: 32 }
        }]
      },
      {
        id: "keep",
        src: "materials/label.stml",
        position: { x: 10, y: 60 },
        size: { width: 100, height: 32 },
        layer: "base"
      }
    ]
  });

  assert.deepEqual(model.removePlacements([[0, 0]]), ["label", "group"]);
  assert.deepEqual(model.placements.map(({ id }) => id), ["keep"]);
});

test("provides parent transforms for placements nested in groups", async () => {
  const { ScreenCanvasModel } = await loadScreenCanvasModel();
  const model = new ScreenCanvasModel({
    layers: [{ id: "base", name: "Base" }],
    materials: [{
      id: "group",
      type: "group",
      position: { x: 10, y: 20 },
      scale: { x: 2, y: 3 },
      children: [{
        id: "label",
        position: { x: 0, y: 0 },
        size: { width: 100, height: 32 }
      }]
    }]
  });

  assert.deepEqual(model.getParentTransform([0]), {
    matrix: { a: 1, b: 0, c: 0, d: 1 }
  });
  assert.deepEqual(model.getParentTransform([0, 0]), {
    matrix: { a: 2, b: 0, c: 0, d: 3 }
  });
});
