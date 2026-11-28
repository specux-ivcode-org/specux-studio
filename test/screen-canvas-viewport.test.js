const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

class FakeElement {
  constructor() {
    this.listeners = new Map();
    this.classes = new Set();
    this.attributes = new Map();
    this.styleValues = new Map();
    this.classList = {
      add: (value) => this.classes.add(value),
      remove: (value) => this.classes.delete(value),
      contains: (value) => this.classes.has(value),
      toggle: (value, force) => {
        if (force !== undefined) {
          if (force) this.classes.add(value);
          else this.classes.delete(value);
          return force;
        }
        if (this.classes.has(value)) {
          this.classes.delete(value);
          return false;
        }
        this.classes.add(value);
        return true;
      }
    };
    this.style = {
      setProperty: (name, value) => this.styleValues.set(name, value)
    };
    this.clientLeft = 1;
    this.clientTop = 1;
    this.clientWidth = 400;
    this.clientHeight = 300;
    this.textContent = "";
    this.disabled = false;
  }

  addEventListener(name, callback) {
    this.listeners.set(name, callback);
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  dispatch(name, event = {}) {
    const dispatchedEvent = {
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      ...event
    };
    this.listeners.get(name)?.(dispatchedEvent);
    return dispatchedEvent;
  }

  getBoundingClientRect() {
    return { left: 100, top: 200 };
  }

  setPointerCapture() {}
  hasPointerCapture() { return false; }
  releasePointerCapture() {}
}

function createViewportHarness() {
  const preview = new FakeElement();
  const main = new FakeElement();
  const body = new FakeElement();
  main.classList.add("screen-editing");
  const elements = new Map([
    ["screen-preview", preview],
    ["main", main],
    ["screen-canvas-zoom-out", new FakeElement()],
    ["screen-canvas-zoom-reset", new FakeElement()],
    ["screen-canvas-zoom-in", new FakeElement()],
    ["screen-canvas-fit-view", new FakeElement()],
    ["screen-canvas-grid-toggle", new FakeElement()],
    ["workflow-canvas-zoom-out", new FakeElement()],
    ["workflow-canvas-zoom-reset", new FakeElement()],
    ["workflow-canvas-zoom-in", new FakeElement()],
    ["spec-canvas-zoom-out", new FakeElement()],
    ["spec-canvas-zoom-reset", new FakeElement()],
    ["spec-canvas-zoom-in", new FakeElement()],
    ["spec-canvas-grid-toggle", new FakeElement()]
  ]);
  const documentObject = {
    body,
    listeners: new Map(),
    listenerOptions: new Map(),
    getElementById: (id) => elements.get(id),
    addEventListener(name, callback, options) {
      this.listeners.set(name, callback);
      this.listenerOptions.set(name, options);
    },
    dispatch(name, event = {}) {
      const dispatchedEvent = {
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; },
        ...event
      };
      this.listeners.get(name)?.(dispatchedEvent);
      return dispatchedEvent;
    }
  };
  let nextTimerId = 0;
  let nextFrameId = 0;
  const timers = new Map();
  const frames = new Map();
  const windowObject = {
    listeners: new Map(),
    addEventListener(name, callback) {
      this.listeners.set(name, callback);
    },
    setTimeout(callback) {
      const id = ++nextTimerId;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    requestAnimationFrame(callback) {
      const id = ++nextFrameId;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    runAnimationFrame() {
      const pendingFrames = [...frames.values()];
      frames.clear();
      pendingFrames.forEach((callback) => callback());
    },
    pendingAnimationFrameCount: () => frames.size,
    runTimers() {
      for (const callback of timers.values()) callback();
      timers.clear();
    }
  };
  let rulerRenderCount = 0;
  return {
    elements,
    preview,
    main,
    body,
    documentObject,
    windowObject,
    runTimers: () => windowObject.runTimers(),
    runAnimationFrame: () => windowObject.runAnimationFrame(),
    pendingAnimationFrameCount: () => windowObject.pendingAnimationFrameCount(),
    getRulerRenderCount: () => rulerRenderCount,
    renderRulers: () => { rulerRenderCount += 1; }
  };
}

/** Middle-button dragging pans the Screen without changing its placement data. */
test("pans the canvas by the pointer delta and ends cleanly on pointer release", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();
  assert.equal(harness.documentObject.listenerOptions.get("pointermove"), true);
  assert.equal(harness.preview.listeners.has("pointermove"), false);

  harness.preview.dispatch("pointerdown", {
    button: 1,
    pointerId: 7,
    clientX: 20,
    clientY: 30
  });
  assert.equal(harness.preview.classList.contains("is-panning"), true);
  assert.equal(harness.body.classList.contains("screen-canvas-panning"), true);

  const pointerMove = harness.documentObject.dispatch("pointermove", {
    pointerId: 7,
    clientX: 65,
    clientY: 5
  });
  assert.equal(pointerMove.defaultPrevented, true);
  assert.equal(pointerMove.propagationStopped, true);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "45px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "-25px");

  harness.documentObject.dispatch("pointerup", { pointerId: 7 });
  assert.equal(harness.preview.classList.contains("is-panning"), false);
  assert.equal(harness.body.classList.contains("screen-canvas-panning"), false);
  assert.ok(harness.getRulerRenderCount() >= 2);
});

test("clears an active pan when the browser window loses focus", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();
  harness.preview.dispatch("pointerdown", {
    button: 1,
    pointerId: 7,
    clientX: 20,
    clientY: 30
  });

  harness.windowObject.listeners.get("blur")();

  assert.equal(harness.preview.classList.contains("is-panning"), false);
  assert.equal(harness.body.classList.contains("screen-canvas-panning"), false);
});

test("canvas viewport exposes pan-modifier controls without binding keyboard shortcuts", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });

  controller.bind();

  assert.equal(harness.documentObject.listeners.has("keydown"), false);
  assert.equal(harness.documentObject.listeners.has("keyup"), false);
  assert.equal(controller.setPanModifierActive(true), true);
  assert.equal(harness.preview.classList.contains("pan-ready"), true);
  assert.equal(controller.setPanModifierActive(false), false);
  assert.equal(harness.preview.classList.contains("pan-ready"), false);
});

test("keeps mouse pan state through pointer cancellation until mouse release", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();
  controller.setPanToolActive(true);
  harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 7,
    pointerType: "mouse",
    clientX: 20,
    clientY: 30
  });
  harness.documentObject.dispatch("pointermove", {
    pointerId: 7,
    clientX: 25,
    clientY: 30
  });
  assert.equal(harness.preview.classList.contains("is-panning"), true);

  harness.documentObject.dispatch("pointercancel", { pointerId: 7 });
  assert.equal(harness.preview.classList.contains("is-panning"), true);
  assert.equal(harness.body.classList.contains("screen-canvas-panning"), true);

  harness.documentObject.dispatch("mouseup", { button: 0 });
  assert.equal(harness.preview.classList.contains("is-panning"), false);
  assert.equal(harness.body.classList.contains("screen-canvas-panning"), false);
});

test("ends non-mouse pan when the browser cancels its pointer stream", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();
  harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 8,
    pointerType: "touch",
    clientX: 20,
    clientY: 30
  });

  harness.documentObject.dispatch("pointercancel", { pointerId: 8 });

  assert.equal(harness.preview.classList.contains("is-panning"), false);
  assert.equal(harness.body.classList.contains("screen-canvas-panning"), false);
});

/** The Screen grid is visible by default and can be toggled without changing camera state. */
test("toggles the visual Screen grid", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  const gridToggle = harness.elements.get("screen-canvas-grid-toggle");
  controller.bind();

  assert.equal(harness.main.classList.contains("screen-grid-visible"), true);
  assert.equal(gridToggle.attributes.get("aria-pressed"), "true");
  assert.equal(gridToggle.title, "Hide Screen grid");

  gridToggle.dispatch("click");
  assert.equal(harness.main.classList.contains("screen-grid-visible"), false);
  assert.equal(gridToggle.attributes.get("aria-pressed"), "false");
  assert.equal(gridToggle.title, "Show Screen grid");
});

/** Blank-canvas drags pan without stealing clicks or placement gestures. */
test("empty canvas left-drag pans while placement left-drag remains a selection gesture", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();

  const placementEvent = harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 8,
    clientX: 20,
    clientY: 30,
    target: { closest: (selector) => selector === ".material-frame" ? {} : null },
    composedPath: () => []
  });
  assert.equal(placementEvent.defaultPrevented, undefined);
  assert.equal(harness.preview.classList.contains("is-panning"), false);

  const emptyCanvasEvent = harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 9,
    clientX: 20,
    clientY: 30,
    composedPath: () => []
  });
  assert.equal(emptyCanvasEvent.defaultPrevented, undefined);
  assert.equal(harness.preview.classList.contains("is-panning"), false);
  harness.documentObject.dispatch("pointerup", { pointerId: 9 });

  harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 10,
    clientX: 20,
    clientY: 30,
    composedPath: () => []
  });
  const panMove = harness.documentObject.dispatch("pointermove", {
    pointerId: 10,
    clientX: 35,
    clientY: 10
  });
  assert.equal(panMove.defaultPrevented, true);
  assert.equal(panMove.propagationStopped, true);
  assert.equal(harness.preview.classList.contains("is-panning"), true);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "15px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "-20px");
  harness.documentObject.dispatch("pointerup", { pointerId: 10 });

  controller.setPanToolActive(true);
  const panEvent = harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 11,
    clientX: 20,
    clientY: 30,
    target: { closest: (selector) => selector === ".material-frame" ? {} : null },
    composedPath: () => []
  });
  assert.equal(panEvent.defaultPrevented, undefined);
  assert.equal(harness.preview.classList.contains("is-panning"), false);
  harness.documentObject.dispatch("pointermove", {
    pointerId: 11,
    clientX: 25,
    clientY: 35
  });
  assert.equal(harness.preview.classList.contains("is-panning"), true);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "20px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "-15px");
});

/** Workflow mode pans on left-drag even when the gesture starts over a placement. */
test("pans from placements with left-drag while editing a workflow", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  harness.main.classList.add("workflow-editing");
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();

  const pointerDown = harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 10,
    clientX: 40,
    clientY: 50,
    target: { closest: () => null },
    composedPath: () => []
  });
  assert.equal(pointerDown.defaultPrevented, true);
  assert.equal(harness.preview.classList.contains("is-panning"), true);

  harness.documentObject.dispatch("pointermove", {
    pointerId: 10,
    clientX: 25,
    clientY: 70
  });
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "-15px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "20px");
});

/** Spec previews use left-drag for panning even when the gesture starts over a placement. */
test("pans from placements with left-drag while viewing a behavior spec", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  harness.main.classList.remove("screen-editing");
  harness.main.classList.add("spec-editing");
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();

  const pointerDown = harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 12,
    clientX: 40,
    clientY: 50,
    target: { closest: () => null },
    composedPath: () => []
  });
  assert.equal(pointerDown.defaultPrevented, true);
  assert.equal(harness.preview.classList.contains("is-panning"), true);

  harness.documentObject.dispatch("pointermove", {
    pointerId: 12,
    clientX: 25,
    clientY: 70
  });
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "-15px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "20px");
});

/** Spec toolbar zoom and grid controls use the same camera as the Screen editor. */
test("controls spec preview zoom and synchronizes its grid toggle", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  const specZoomIn = harness.elements.get("spec-canvas-zoom-in");
  const specZoomReset = harness.elements.get("spec-canvas-zoom-reset");
  const screenGridToggle = harness.elements.get("screen-canvas-grid-toggle");
  const specGridToggle = harness.elements.get("spec-canvas-grid-toggle");
  controller.bind();

  specZoomIn.dispatch("click");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-zoom"), "1.1");
  assert.equal(specZoomReset.textContent, "110%");
  assert.equal(harness.elements.get("screen-canvas-zoom-reset").textContent, "110%");

  harness.elements.get("screen-canvas-zoom-in").dispatch("click");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-zoom"), "1.2");
  assert.equal(specZoomReset.textContent, "120%");

  specGridToggle.dispatch("click");
  assert.equal(harness.main.classList.contains("screen-grid-visible"), false);
  assert.equal(specGridToggle.attributes.get("aria-pressed"), "false");
  assert.equal(screenGridToggle.attributes.get("aria-pressed"), "false");
});

/** Workflow selections are centered when they fit and top-aligned when oversized. */
test("centers workflow targets or aligns oversized targets at the top", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });

  controller.centerOnTarget({
    getBoundingClientRect: () => ({ left: 120, top: 220, width: 100, height: 80 })
  });
  assert.equal(harness.preview.classList.contains("is-camera-animating"), true);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "131px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "91px");
  assert.equal(harness.pendingAnimationFrameCount(), 1);
  const rendersBeforeFrame = harness.getRulerRenderCount();
  harness.runAnimationFrame();
  assert.equal(harness.getRulerRenderCount(), rendersBeforeFrame + 1);
  assert.equal(harness.pendingAnimationFrameCount(), 1);
  harness.runTimers();
  assert.equal(harness.preview.classList.contains("is-camera-animating"), false);
  assert.equal(harness.pendingAnimationFrameCount(), 0);

  controller.resetCamera();
  controller.centerOnTarget({
    getBoundingClientRect: () => ({ left: 80, top: 100, width: 500, height: 400 })
  });
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "-29px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "101px");
});

/** Recenter offsets are viewport pixels at zoom levels other than 100%. */
test("centers targets correctly at non-default zoom levels", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });

  controller.setZoom(0.5);
  controller.centerOnTarget({
    getBoundingClientRect: () => ({ left: 120, top: 220, width: 100, height: 80 })
  });
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "131px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "91px");

  controller.resetCamera();
  controller.setZoom(1.5);
  controller.centerOnTarget({
    getBoundingClientRect: () => ({ left: 80, top: 100, width: 500, height: 400 })
  });
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "-29px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "101px");
});

test("centers new placements in the visible canvas using the current camera", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.zoom = 2;
  controller.pan = { x: 20, y: -10 };

  assert.deepEqual(
    controller.getVisibleCanvasPlacementPosition({ width: 100, height: 40 }),
    { x: 40, y: 60 }
  );
});

test("Material drop geometry tracks zoom and pan while centering the default-size outline", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.zoom = 2;
  controller.pan = { x: 20, y: -10 };

  assert.deepEqual(
    controller.getMaterialDropGeometry(301, 351, { width: 160, height: 48 }),
    {
      inside: true,
      position: { x: 10, y: 56 },
      outline: { left: 40, top: 102, width: 320, height: 96 }
    }
  );
  assert.equal(
    controller.getMaterialDropGeometry(99, 201, { width: 160, height: 48 }).inside,
    false
  );
});

/** Direct pan input cancels recenter animation so dragging remains immediate. */
test("cancels camera animation when direct panning starts", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();
  controller.centerOnTarget({
    getBoundingClientRect: () => ({ left: 120, top: 220, width: 100, height: 80 })
  });
  harness.preview.dispatch("pointerdown", {
    button: 1,
    pointerId: 11,
    clientX: 20,
    clientY: 30
  });
  assert.equal(harness.preview.classList.contains("is-camera-animating"), false);
  assert.equal(harness.preview.classList.contains("is-panning"), true);
  harness.runTimers();
  assert.equal(harness.preview.classList.contains("is-camera-animating"), false);
});

/** Centers the combined visual bounds of the placements on a selected Screen. */
test("centers multiple Screen placements as one target", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });

  controller.centerOnTargets([
    { getBoundingClientRect: () => ({ left: 110, top: 210, right: 210, bottom: 260 }) },
    { getBoundingClientRect: () => ({ left: 250, top: 310, right: 350, bottom: 360 }) }
  ]);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "71px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "66px");
});

/** Fits a transformed multi-placement selection inside the visible canvas. */
test("animates zoom and pan to fit combined target bounds", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  const targets = [
    { getBoundingClientRect: () => ({ left: 0, top: 0, right: 600, bottom: 500 }) },
    { getBoundingClientRect: () => ({ left: 700, top: 500, right: 1000, bottom: 700 }) }
  ];
  controller.fitOnTargets(targets);

  assert.equal(controller.zoom, 0.35);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "60.35px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "97.85px");
  assert.equal(harness.preview.classList.contains("is-camera-animating"), true);
});

/** Resolves framing targets from the rendered canvas and its active selection. */
test("frames transformed and grouped placement bounds through the canvas", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  const transformedFrame = {
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 600, bottom: 400 }),
    querySelectorAll: () => []
  };
  const groupFrame = {
    getBoundingClientRect: () => ({ left: 600, top: 0, right: 1000, bottom: 400 }),
    querySelectorAll: () => [groupChildFrame]
  };
  const groupChildFrame = {
    getBoundingClientRect: () => ({ left: 650, top: 100, right: 950, bottom: 300 }),
    querySelectorAll: () => []
  };
  const selectedHost = (frame) => ({ closest: () => frame });
  const visibleFrames = [transformedFrame, groupFrame, groupChildFrame];
  const selectedHosts = [selectedHost(transformedFrame), selectedHost(groupFrame)];
  harness.preview.querySelectorAll = (selector) => {
    if (selector === ".material-frame") return visibleFrames;
    if (selector === ".material-instance.selected") return selectedHosts;
    return [];
  };

  assert.deepEqual(controller.getVisiblePlacementTargets(), visibleFrames);
  assert.deepEqual(
    controller.getSelectedPlacementTargets(),
    [transformedFrame, groupFrame, groupChildFrame]
  );
  assert.equal(controller.fitAll(), true);
  assert.ok(Math.abs(controller.zoom - 0.35) < 0.001);
  controller.resetCamera();
  assert.equal(controller.fitSelection(), true);
  assert.ok(Math.abs(controller.zoom - 0.35) < 0.001);
  const fittedZoom = controller.zoom;
  assert.equal(controller.centerSelection(), true);
  assert.equal(controller.zoom, fittedZoom);
});

/** Applies independent minimum and maximum zoom bounds to both fit commands. */
test("fits within supplied zoom bounds while leaving manual zoom unrestricted", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  let bounds = { left: 0, top: 0, right: 10, bottom: 10 };
  const frame = {
    getBoundingClientRect: () => bounds,
    querySelectorAll: () => []
  };
  const selectedHost = { closest: () => frame };
  harness.preview.querySelectorAll = (selector) =>
    selector === ".material-instance.selected" ? [selectedHost] : [frame];

  assert.equal(controller.fitAll(), true);
  assert.equal(controller.zoom, 1.25);
  controller.resetCamera();
  assert.equal(controller.fitSelection(), true);
  assert.equal(controller.zoom, 1.25);
  controller.resetCamera();
  assert.equal(controller.fitSelection({ minZoom: 0.75, maxZoom: 1.1 }), true);
  assert.equal(controller.zoom, 1.1);
  controller.resetCamera();
  bounds = { left: 0, top: 0, right: 10000, bottom: 10000 };
  assert.equal(controller.fitAll({ minZoom: 0.75, maxZoom: 1.25 }), true);
  assert.equal(controller.zoom, 0.75);
  controller.setZoom(1.75);
  assert.equal(controller.zoom, 1.75);
  assert.throws(
    () => controller.fitAll({ minZoom: 1.5, maxZoom: 1.25 }),
    RangeError
  );
});

test("Fit toolbar control frames all visible Screen placements", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  const frame = {
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600 })
  };
  harness.preview.querySelectorAll = (selector) =>
    selector === ".material-frame" ? [frame] : [];
  controller.bind();

  harness.elements.get("screen-canvas-fit-view").dispatch("click");

  assert.ok(Math.abs(controller.zoom - 0.42) < 0.001);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-zoom"), "0.42");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "74.42px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "108.42px");
});

/** Empty or hidden canvas content does not move the camera or enable framing actions. */
test("does not frame an empty canvas or an empty visible selection", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  harness.preview.querySelectorAll = () => [];
  const originalPan = { ...controller.pan };
  const originalZoom = controller.zoom;

  assert.equal(controller.fitAll(), false);
  assert.equal(controller.fitSelection(), false);
  assert.equal(controller.centerSelection(), false);
  assert.deepEqual(controller.pan, originalPan);
  assert.equal(controller.zoom, originalZoom);
});

/** Keeps Screen framing inside the viewport controller's supported zoom range. */
test("clamps canvas framing to the supported minimum and maximum zoom", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  let visibleFrames = [
    { getBoundingClientRect: () => ({ left: 0, top: 0, right: 10, bottom: 10 }) }
  ];
  harness.preview.querySelectorAll = () => visibleFrames;

  assert.equal(controller.fitAll({ minZoom: 0.25, maxZoom: 2 }), true);
  assert.equal(controller.zoom, 2);
  controller.resetCamera();
  visibleFrames = [
    { getBoundingClientRect: () => ({ left: 0, top: 0, right: 10000, bottom: 10000 }) }
  ];
  assert.equal(controller.fitAll(), true);
  assert.equal(controller.zoom, 0.25);
});

/** Keeps workflow node previews below the requested contextual zoom limit. */
test("caps fitted workflow target zoom at the configured maximum", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  const targets = [
    { getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 80 }) }
  ];

  controller.fitOnTargets(targets, { maxZoom: 1.15 });

  assert.equal(controller.zoom, 1.15);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-zoom"), "1.15");
  assert.equal(harness.preview.classList.contains("is-camera-animating"), true);
});

/** A full-canvas scrim does not prevent centering smaller state-specific content. */
test("prefers the largest target over a full-canvas state overlay", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });

  controller.centerOnTargets([
    { getBoundingClientRect: () => ({ left: -100, top: -50, right: 1260, bottom: 850, width: 1360, height: 900 }) },
    { getBoundingClientRect: () => ({ left: 250, top: 300, right: 350, bottom: 380, width: 100, height: 80 }) }
  ], { preferLargestTarget: true });

  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "1px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "11px");
});

/** A state dialog taller than the viewport aligns to the top instead of its children. */
test("top-aligns an oversized primary state target", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });

  controller.centerOnTargets([
    { getBoundingClientRect: () => ({ left: -100, top: -50, right: 1260, bottom: 850, width: 1360, height: 900 }) },
    { getBoundingClientRect: () => ({ left: 150, top: 450, right: 500, bottom: 850, width: 350, height: 400 }) },
    { getBoundingClientRect: () => ({ left: 160, top: 470, right: 360, bottom: 516, width: 200, height: 46 }) }
  ], { preferLargestTarget: true });

  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "-24px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "-249px");
});

/** Wheel zoom keeps the pointer's canvas coordinate fixed and reset recenters the view. */
test("zooms around the pointer and resets pan and zoom from the toolbar", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();

  const wheelEvent = harness.preview.dispatch("wheel", {
    deltaY: -1,
    clientX: 151,
    clientY: 261
  });
  assert.equal(wheelEvent.defaultPrevented, true);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-zoom"), "1.1");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "-5px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "-6px");
  assert.equal(harness.elements.get("screen-canvas-zoom-reset").textContent, "110%");

  harness.elements.get("screen-canvas-zoom-reset").dispatch("click");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-zoom"), "1");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "0px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "0px");
});

/** Studio activates Space-pan through the canvas API without canvas key listeners. */
test("Studio can activate the canvas pan modifier through its public API", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const panModes = [];
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers,
    onPanModifierChange: (isActive) => panModes.push(isActive)
  });
  controller.bind();
  assert.equal(harness.documentObject.listeners.has("keydown"), false);
  assert.equal(harness.documentObject.listeners.has("keyup"), false);
  assert.equal(controller.setPanModifierActive(true), true);
  assert.equal(harness.preview.classList.contains("pan-ready"), true);

  const pointerDown = harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 9,
    clientX: 10,
    clientY: 15
  });
  assert.equal(pointerDown.propagationStopped, undefined);
  harness.documentObject.dispatch("pointermove", {
    pointerId: 9,
    clientX: 20,
    clientY: 5
  });
  assert.equal(harness.preview.classList.contains("is-panning"), true);
  const panEnd = harness.documentObject.dispatch("pointerup", { pointerId: 9 });
  assert.equal(panEnd.propagationStopped, true);
  const dragStart = harness.preview.dispatch("dragstart", {});
  assert.equal(dragStart.defaultPrevented, true);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "10px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "-10px");
  controller.setPanModifierActive(false);
  assert.deepEqual(panModes, [true, false]);
});

/** The explicit Pan tool captures a placement drag after preserving its click path. */
test("Pan tool enables left-drag viewport movement over placements", async () => {
  const { ScreenCanvasViewportController } = await import(
    "../frontend/browser/ScreenCanvasViewportController.mjs"
  );
  const harness = createViewportHarness();
  const controller = new ScreenCanvasViewportController({
    documentObject: harness.documentObject,
    windowObject: harness.windowObject,
    renderRulers: harness.renderRulers
  });
  controller.bind();
  controller.setPanToolActive(true);

  const pointerDown = harness.preview.dispatch("pointerdown", {
    button: 0,
    pointerId: 10,
    clientX: 20,
    clientY: 30,
    target: { closest: () => null }
  });
  assert.equal(pointerDown.propagationStopped, undefined);
  assert.equal(controller.activePointer, null);
  assert.ok(controller.pendingPanPointer);
  assert.equal(harness.preview.classList.contains("pan-ready"), true);

  const pointerMove = harness.documentObject.dispatch("pointermove", {
    pointerId: 10,
    clientX: 35,
    clientY: 40
  });
  assert.equal(pointerMove.propagationStopped, true);
  assert.equal(controller.pendingPanPointer, null);
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-x"), "15px");
  assert.equal(harness.preview.styleValues.get("--screen-canvas-pan-y"), "10px");

  harness.documentObject.dispatch("pointerup", { pointerId: 10 });
  controller.setPanToolActive(false);
  assert.equal(harness.preview.classList.contains("pan-ready"), false);
});

test("shows grab cursors over Screen content while panning with Space", () => {
  const styles = fs.readFileSync(path.join(__dirname, "../frontend/styles.css"), "utf8");

  assert.match(
    styles,
    /\.canvas\.screen-editing \.screen-preview\.pan-ready,\s*\.canvas\.screen-editing \.screen-preview\.pan-ready \* \{\s*cursor:\s*grab !important;/
  );
  assert.match(
    styles,
    /\.canvas\.screen-editing \.screen-preview\.is-panning \* \{\s*cursor:\s*grabbing !important;/
  );
  assert.match(
    styles,
    /body\.screen-canvas-panning \* \{\s*cursor:\s*grabbing !important;/
  );
});
