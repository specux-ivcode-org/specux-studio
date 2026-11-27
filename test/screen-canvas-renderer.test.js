const assert = require("node:assert/strict");
const test = require("node:test");

async function loadScreenCanvasRenderer() {
  return import("../frontend/browser/ScreenCanvasRenderer.mjs");
}

test("renders visible Screen placements and nested group content without Studio services", async () => {
  const { ScreenCanvasRenderer } = await loadScreenCanvasRenderer();
  const baseLayer = { id: "base", name: "Base" };
  const hiddenLayer = { id: "hidden", name: "Hidden", visible: false };
  const screen = {
    id: "example",
    data: {
      layers: [baseLayer, hiddenLayer],
      materials: [
        {
          id: "group",
          type: "group",
          layer: "base",
          position: { x: 10, y: 20 },
          children: [{
            id: "label",
            src: "materials/label.stml",
            position: { x: 0, y: 0 },
            size: { width: 100, height: 32 }
          }]
        },
        {
          id: "hidden-label",
          src: "materials/label.stml",
          layer: "hidden",
          position: { x: 0, y: 0 },
          size: { width: 100, height: 32 }
        }
      ]
    }
  };
  const rendered = [];
  const services = {
    resolvePlacementForState: (placement) => placement.type === "group"
      ? { ...placement, scale: { x: 2, y: 3 } }
      : placement,
    isInstanceVisible: (placement) => placement.visible !== false,
    isLayerVisible: (layer) => layer?.visible !== false,
    renderMaterial: (placement, _index, path) => ({
      placement,
      path,
      children: [],
      append(child) { this.children.push(child); }
    }),
    createMaterialFrame: (
      host, placement, _index, _parent, _screen, path, parentTransform
    ) => {
      const frame = { placement, path, host, parentTransform };
      rendered.push(frame);
      return frame;
    }
  };
  const root = { children: [], append(child) { this.children.push(child); } };
  const renderer = new ScreenCanvasRenderer({ services });

  renderer.render(screen, root, "default");

  assert.deepEqual(rendered.map(({ placement, path }) => [placement.id, path]), [
    ["group", [0]],
    ["label", [0, 0]]
  ]);
  assert.equal(root.children.length, 1);
  assert.equal(rendered[1].host.path.join("."), "0.0");
  assert.deepEqual(rendered[1].parentTransform.matrix, {
    a: 2, b: 0, c: 0, d: 3
  });
});

test("renders a reusable Material as a transient Screen placement", async () => {
  const { ScreenCanvasRenderer } = await loadScreenCanvasRenderer();
  const rendered = [];
  const material = {
    id: "badge",
    file: "materials/badge.stml",
    data: {
      id: "badge",
      name: "Badge",
      type: "label",
      "preview-size": { width: 180, height: 42 },
      attributes: {
        text: { overridable: true, default: "Preview" },
        color: { overridable: false, default: "red" }
      }
    }
  };
  const originalMaterial = structuredClone(material);
  const services = {
    resolvePlacementForState: (placement) => placement,
    isInstanceVisible: () => true,
    isLayerVisible: () => true,
    renderMaterial: (placement) => ({ placement }),
    createMaterialFrame: (_host, placement, _index, _parent, screen) => {
      rendered.push({ placement, screen });
      return { placement };
    }
  };
  const content = {
    style: {},
    children: [],
    append(child) { this.children.push(child); }
  };
  const renderer = new ScreenCanvasRenderer({ services });

  const screen = renderer.renderMaterialPreview(material, content);

  assert.equal(screen.id, "badge");
  assert.equal(screen.file, material.file);
  assert.equal(screen.data.name, "Badge");
  assert.equal(content.style.width, "180px");
  assert.equal(content.style.height, "42px");
  assert.equal(rendered.length, 1);
  assert.deepEqual(rendered[0].placement, {
    id: "badge",
    src: "materials/badge.stml",
    attributes: { text: "Preview" },
    position: { x: 0, y: 0 },
    size: { width: 180, height: 42 },
    rotation: 0,
    layer: "base"
  });
  assert.equal(rendered[0].screen, screen);
  assert.deepEqual(material, originalMaterial);
});

test("provides complete placement and background context to canvas hosts", async () => {
  const { ScreenCanvasRenderer } = await loadScreenCanvasRenderer();
  const placement = { id: "button", src: "materials/button.stml" };
  const screen = {
    id: "home",
    file: "screens/home/screen.yml",
    data: { materials: [placement] }
  };
  const content = { children: [], append(child) { this.children.push(child); } };
  const renderer = new ScreenCanvasRenderer({
    services: {
      resolvePlacementForState: (candidate, stateId) => ({ ...candidate, stateId }),
      isInstanceVisible: () => true,
      isLayerVisible: () => true,
      renderMaterial: () => ({ append() {} }),
      createMaterialFrame: () => ({})
    }
  });
  renderer.render(screen, content, "edit");
  const event = { clientX: 34, clientY: 56 };
  const frame = { className: "material-frame" };
  const selection = [[0], [1]];

  const placementContext = renderer.getContextMenuContext(
    event,
    [0],
    selection,
    frame
  );
  const backgroundContext = renderer.getContextMenuContext(event, null, selection);

  assert.equal(placementContext.event, event);
  assert.equal(placementContext.screen, screen);
  assert.equal(placementContext.stateId, "edit");
  assert.deepEqual(placementContext.target, {
    kind: "placement",
    path: [0],
    placement,
    resolvedPlacement: { ...placement, stateId: "edit" },
    element: frame
  });
  assert.deepEqual(placementContext.selection.paths, [[0], [1]]);
  assert.deepEqual(placementContext.pointer, { clientX: 34, clientY: 56 });
  assert.deepEqual(backgroundContext.target, { kind: "background", element: null });
  assert.deepEqual(backgroundContext.selection.paths, [[0], [1]]);
  assert.equal(renderer.getContextMenuContext(event, [4], selection), null);
});

test("exposes the live preview DOM and scoped point hit testing to hosts", async () => {
  const { ScreenCanvasRenderer } = await loadScreenCanvasRenderer();
  const inside = { inPreview: true };
  const outside = { inPreview: false };
  const document = {
    elementsFromPoint: () => [inside, outside]
  };
  const content = { parentElement: null };
  const preview = {
    firstElementChild: content,
    ownerDocument: document,
    contains: (element) => element.inPreview,
    getBoundingClientRect: () => ({ left: 1, top: 2, right: 301, bottom: 202 }),
    listeners: [],
    addEventListener(type, handler, capture) {
      this.listeners.push({ type, handler, capture });
    },
    removeEventListener(type, handler, capture) {
      this.listeners = this.listeners.filter((listener) =>
        listener.type !== type || listener.handler !== handler || listener.capture !== capture
      );
    }
  };
  content.parentElement = preview;
  const renderer = new ScreenCanvasRenderer({
    services: {
      byId: (id) => id === "screen-preview" ? preview : null,
      document
    }
  });
  const domContext = renderer.getDomContext();
  const hitContext = renderer.getHitTestContextAtPoint(20, 30);
  const handlers = {
    pointerdown() {},
    pointermove() {},
    pointerleave() {}
  };
  const unsubscribe = renderer.bindHostPointerEvents(handlers);

  assert.equal(domContext.hostElement, preview);
  assert.equal(domContext.contentElement, content);
  assert.deepEqual(hitContext.bounds, { left: 1, top: 2, right: 301, bottom: 202 });
  assert.deepEqual(hitContext.targets, [inside]);
  assert.deepEqual(preview.listeners.map(({ type, capture }) => [type, capture]), [
    ["pointerdown", true],
    ["pointermove", false],
    ["pointerleave", false]
  ]);
  unsubscribe();
  assert.deepEqual(preview.listeners, []);

  const materialPreview = { className: "material-file-preview-sample" };
  content.parentElement = null;
  preview.firstElementChild = materialPreview;
  assert.equal(renderer.getDomContext().contentElement, materialPreview);
});
