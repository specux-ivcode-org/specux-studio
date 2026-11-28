const assert = require("node:assert/strict");
const test = require("node:test");

/** Creates a DOM-like frame fixture with the supplied children and geometry. */
function frame(path, bounds) {
  return {
    dataset: { instancePath: JSON.stringify(path) },
    getBoundingClientRect: () => bounds
  };
}

/** Marquee selection requires full containment and excludes the placement beneath the drag origin. */
test("marquee selection includes fully enclosed placements but excludes partial intersections and placements under its start point", async () => {
  const { getMarqueeSelectedPaths } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const candidates = [
    { path: [0], bounds: { left: 0, top: 0, right: 1000, bottom: 800 } },
    { path: [1], bounds: { left: 90, top: 90, right: 180, bottom: 160 } },
    { path: [2], bounds: { left: 150, top: 100, right: 230, bottom: 180 } },
    { path: [3], bounds: { left: 400, top: 400, right: 500, bottom: 500 } },
    { path: [4], bounds: { left: 10, top: 150, right: 200, bottom: 200 } },
    { path: [5], bounds: { left: 5, top: 100, right: 50, bottom: 150 } }
  ];

  assert.deepEqual(
    getMarqueeSelectedPaths(
      candidates,
      { left: 10, top: 10, right: 200, bottom: 200 },
      { x: 20, y: 20 }
    ),
    [[1], [4]]
  );
});

/** Drag-select gathers visible root placements and replaces, rather than extends, prior selection. */
test("drag-select collects visible root placements and replaces the current selection", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const rootFrame = frame([0], { left: 0, top: 0, right: 800, bottom: 600 });
  const firstFrame = frame([1], { left: 100, top: 100, right: 160, bottom: 150 });
  const secondFrame = frame([2], { left: 150, top: 120, right: 230, bottom: 190 });
  const content = {
    offsetWidth: 800,
    offsetHeight: 600,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    querySelectorAll: () => [rootFrame, firstFrame, secondFrame]
  };
  const selected = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      byId: () => ({ querySelector: () => content }),
      selectInstances: (paths) => selected.push(paths)
    }
  });
  controller.screenId = "home";
  controller.tool = "marquee";
  controller.overlay = {
    parentElement: content,
    setPointerCapture() {},
    releasePointerCapture() {}
  };
  controller.rectangle = { style: {}, hidden: true };

  controller.onPointerDown({
    button: 0,
    pointerId: 7,
    clientX: 20,
    clientY: 20,
    preventDefault() {},
    stopPropagation() {}
  });
  controller.onPointerMove({
    pointerId: 7,
    clientX: 200,
    clientY: 180
  });
  controller.onPointerUp({ pointerId: 7 });

  assert.deepEqual(selected, [[[1]]]);
});

/** A click without a drag clears the previous selection while the marquee tool is active. */
test("clicking in Drag to select clears the selection", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const selected = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      selectInstances: (paths) => selected.push(paths)
    }
  });
  controller.screenId = "home";
  controller.tool = "marquee";
  controller.overlay = {
    setPointerCapture() {},
    releasePointerCapture() {}
  };
  controller.rectangle = { style: {}, hidden: true };
  controller.updateRectangle = () => {};

  controller.onPointerDown({
    button: 0,
    pointerId: 2,
    clientX: 120,
    clientY: 140,
    preventDefault() {},
    stopPropagation() {}
  });
  controller.onPointerUp({ pointerId: 2 });

  assert.deepEqual(selected, [[]]);
});

/** A normal canvas click clears selection only when it does not hit a placement. */
test("clicking empty Screen canvas space clears placement selection", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const selected = [];
  const placementFrame = {
    classList: { contains: (name) => name === "material-frame" },
    dataset: { instancePath: "[1]" }
  };
  const document = { elementsFromPoint: () => [] };
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document,
      selectInstances: (paths) => selected.push(paths)
    }
  });
  controller.screenId = "home";

  controller.onClick({
    button: 0,
    clientX: 20,
    clientY: 30,
    composedPath: () => []
  });
  controller.onClick({
    button: 0,
    clientX: 20,
    clientY: 30,
    composedPath: () => [placementFrame]
  });
  controller.onClick({
    button: 2,
    clientX: 20,
    clientY: 30,
    composedPath: () => []
  });

  assert.deepEqual(selected, [[]]);
});

/** X/Y and transform modes can both be toggled into the no-resize state. */
test("scale mode toggles off and updates the active toolbar control", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const buttons = ["xy", "transform", "positive"].map((scaleType) => ({
    dataset: { scaleType },
    setAttribute(name, value) { this[name] = value; }
  }));
  const scaleChanges = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: {
        querySelectorAll(selector) {
          return selector === "[data-scale-type]" ? buttons : [];
        }
      },
      setScaleType: (scaleType) => scaleChanges.push(scaleType)
    }
  });
  controller.screenId = "home";
  controller.selectScaleType("transform");

  assert.equal(controller.scaleType, "transform");
  assert.equal(buttons[0]["aria-pressed"], "false");
  assert.equal(buttons[1]["aria-pressed"], "true");
  controller.selectScaleType("transform", true);
  assert.equal(controller.scaleType, null);
  assert.equal(buttons[0]["aria-pressed"], "false");
  assert.equal(buttons[1]["aria-pressed"], "false");
  controller.selectScaleType("positive");
  assert.equal(controller.scaleType, "positive");
  assert.equal(buttons[2]["aria-pressed"], "true");
  controller.selectScaleType("positive", true);
  assert.equal(controller.scaleType, null);
  assert.equal(buttons[2]["aria-pressed"], "false");
  assert.deepEqual(scaleChanges, ["transform", null, "positive", null]);
});

/** Move and Rotate toggle independently without changing selection or resize modes. */
test("placement action toggles preserve Select and update their toolbar state", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const buttons = ["move", "rotate"].map((canvasAction) => ({
    dataset: { canvasAction },
    setAttribute(name, value) { this[name] = value; }
  }));
  const previewClasses = new Map();
  const moveChanges = [];
  const rotationChanges = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: {
        querySelectorAll(selector) {
          return selector === "[data-canvas-action]" ? buttons : [];
        }
      },
      byId: () => ({
        classList: {
          toggle(name, enabled) { previewClasses.set(name, enabled); }
        }
      }),
      setMoveEnabled: (enabled) => moveChanges.push(enabled),
      setRotationEnabled: (enabled) => rotationChanges.push(enabled)
    }
  });
  controller.screenId = "home";
  controller.updateControls();

  assert.deepEqual(buttons.map((button) => button["aria-pressed"]), ["true", "true"]);
  controller.toggleCanvasAction("move");
  assert.equal(controller.tool, "select");
  assert.equal(controller.scaleType, "xy");
  assert.deepEqual(buttons.map((button) => button["aria-pressed"]), ["false", "true"]);
  assert.deepEqual(moveChanges, [false]);

  controller.toggleCanvasAction("rotate");
  assert.deepEqual(buttons.map((button) => button["aria-pressed"]), ["false", "false"]);
  assert.equal(previewClasses.get("rotation-disabled"), true);
  assert.deepEqual(rotationChanges, [false]);
});

/** Selection appearance settings accept non-negative pixel values and reject invalid input. */
test("selection padding and border width update shared state and reject invalid values", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const paddingInput = {
    value: "0",
    listeners: new Map(),
    addEventListener(type, callback) { this.listeners.set(type, callback); },
    setAttribute(name, value) { this[name] = value; }
  };
  const borderWidthInput = {
    value: "2",
    listeners: new Map(),
    addEventListener(type, callback) { this.listeners.set(type, callback); },
    setAttribute(name, value) { this[name] = value; }
  };
  const errors = {
    "screen-canvas-selection-padding-error": { textContent: "" },
    "screen-canvas-selection-border-width-error": { textContent: "" }
  };
  const changes = { padding: [], borderWidth: [] };
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: {
        querySelectorAll(selector) {
          if (selector === "[data-selection-padding]") return [paddingInput];
          return selector === "[data-selection-border-width]" ? [borderWidthInput] : [];
        }
      },
      byId: (id) => errors[id] || null,
      setSelectionPadding: (padding) => changes.padding.push(padding),
      setSelectionBorderWidth: (width) => changes.borderWidth.push(width)
    }
  });
  controller.screenId = "home";
  controller.bind();

  paddingInput.value = "10";
  paddingInput.listeners.get("input")();
  assert.equal(controller.selectionPadding, 10);
  assert.equal(paddingInput["aria-invalid"], "false");
  assert.equal(errors["screen-canvas-selection-padding-error"].textContent, "");

  paddingInput.value = "-1";
  paddingInput.listeners.get("input")();
  assert.equal(controller.selectionPadding, 10);
  assert.equal(paddingInput["aria-invalid"], "true");
  assert.equal(errors["screen-canvas-selection-padding-error"].textContent,
    "Enter a non-negative number of pixels.");

  paddingInput.value = "0";
  paddingInput.listeners.get("input")();
  assert.equal(controller.selectionPadding, 0);
  assert.deepEqual(changes.padding, [10, 0]);

  borderWidthInput.value = "4";
  borderWidthInput.listeners.get("input")();
  assert.equal(controller.selectionBorderWidth, 4);
  assert.equal(borderWidthInput["aria-invalid"], "false");
  assert.equal(errors["screen-canvas-selection-border-width-error"].textContent, "");

  borderWidthInput.value = "-1";
  borderWidthInput.listeners.get("input")();
  assert.equal(controller.selectionBorderWidth, 4);
  assert.equal(borderWidthInput["aria-invalid"], "true");
  assert.equal(errors["screen-canvas-selection-border-width-error"].textContent,
    "Enter a non-negative number of pixels.");

  borderWidthInput.value = "2";
  borderWidthInput.listeners.get("input")();
  assert.equal(controller.selectionBorderWidth, 2);
  assert.deepEqual(changes.borderWidth, [4, 2]);
});

/** Pan suspends selection without clearing it and restores the previous type when disabled. */
test("Pan pauses and restores selection while Space temporarily suspends selection", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const selectionButtons = ["select", "marquee"].map((selectionTool) => ({
    dataset: { selectionTool },
    setAttribute(name, value) { this[name] = value; }
  }));
  const panButtons = [{
    dataset: {},
    setAttribute(name, value) { this[name] = value; }
  }];
  const selected = [];
  const panStates = [];
  const selectionStates = [];
  const preview = {
    classList: { toggle() {} },
    querySelector() { return null; }
  };
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: {
        querySelectorAll(selector) {
          if (selector === "[data-selection-tool]") return selectionButtons;
          if (selector === "[data-pan-tool]") return panButtons;
          return [];
        }
      },
      byId: () => preview,
      selectInstances: (paths) => selected.push(paths),
      setSelectionTool: (tool) => selectionStates.push(tool),
      setPanToolActive: (active) => panStates.push(active)
    }
  });
  controller.screenId = "home";

  controller.selectTool("select", true);
  assert.equal(controller.tool, null);
  assert.equal(selectionButtons[0]["aria-pressed"], "false");
  controller.selectTool("marquee");
  controller.selectTool("marquee", true);
  assert.equal(controller.tool, null);
  controller.selectTool("select");
  controller.selectTool("pan");
  assert.equal(controller.tool, "select");
  assert.equal(controller.activeSelectionTool, null);
  assert.equal(controller.isPanActive, true);
  assert.equal(selectionButtons[0]["aria-pressed"], "true");
  assert.equal(selectionButtons[1]["aria-pressed"], "false");
  assert.equal(selectionButtons[0].disabled, true);
  assert.equal(panButtons[0]["aria-pressed"], "true");
  const selectionCount = selected.length;
  controller.selectTool("pan", true);
  assert.equal(controller.tool, "select");
  assert.equal(controller.isPanActive, false);
  assert.equal(controller.activeSelectionTool, "select");
  assert.equal(selectionButtons[0]["aria-pressed"], "true");
  assert.equal(selectionButtons[0].disabled, false);
  assert.equal(panButtons[0]["aria-pressed"], "false");
  assert.equal(selected.length, selectionCount);
  controller.selectTool("marquee");
  controller.setPanModifierActive(true);
  assert.equal(controller.tool, "marquee");
  assert.equal(controller.activeSelectionTool, null);
  assert.equal(controller.isPanActive, true);
  assert.equal(selected.length, selectionCount);
  controller.setPanModifierActive(false);
  assert.equal(controller.tool, "marquee");
  assert.equal(controller.activeSelectionTool, "marquee");
  assert.equal(controller.isPanActive, false);
  assert.equal(selected.length, selectionCount);
  controller.selectTool("select");
  assert.equal(selectionButtons[0]["aria-pressed"], "true");
  assert.equal(selectionButtons[1]["aria-pressed"], "false");
  assert.deepEqual(
    panStates,
    [false, false, false, false, true, false, false, true, false, false]
  );
  assert.deepEqual(selectionStates, [
    null, "marquee", null, "select", null, "select", "marquee", null, "marquee", "select"
  ]);
  assert.equal(selected.length, 2);
});

test("Space temporarily pans while no selection type is active", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const selectionStates = [];
  const panStates = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: { querySelectorAll: () => [] },
      byId: () => null,
      setSelectionTool: (tool) => selectionStates.push(tool),
      setPanToolActive: (active) => panStates.push(active)
    }
  });
  controller.screenId = "home";
  controller.selectTool("select", true);
  assert.equal(controller.tool, null);
  selectionStates.length = 0;
  panStates.length = 0;

  controller.setPanModifierActive(true);
  assert.equal(controller.isPanActive, true);
  assert.equal(controller.activeSelectionTool, null);
  assert.equal(controller.tool, null);
  controller.setPanModifierActive(false);
  assert.equal(controller.isPanActive, false);
  assert.equal(controller.activeSelectionTool, null);
  assert.equal(controller.tool, null);
  assert.deepEqual(selectionStates, [null, null]);
  assert.deepEqual(panStates, [true, false]);
});

test("Multi-select is an available selection type", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const selectionTools = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: { querySelectorAll: () => [] },
      byId: () => null,
      setSelectionTool: (tool) => selectionTools.push(tool)
    }
  });
  controller.screenId = "home";

  controller.selectTool("multi-select");

  assert.equal(controller.activeSelectionTool, "multi-select");
  assert.equal(controller.selectTool("multi-select", true), undefined);
  assert.equal(controller.activeSelectionTool, null);
  assert.deepEqual(selectionTools, ["multi-select", null]);
});

/** Theme editing disables Screen-only tools and prevents marquee selection on the preview. */
test("Theme context disables Screen selection tools and marquee interactions", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const controller = new ScreenSelectionController({
    state: { viewingTheme: true },
    services: {}
  });

  assert.equal(controller.isInteractionDisabled(), true);
});

/** Behavior spec previews remain read-only while their canvas stays pannable. */
test("spec context disables Screen selection tools and placement interactions", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const controller = new ScreenSelectionController({
    state: { viewingSpec: true },
    services: {}
  });

  assert.equal(controller.isInteractionDisabled(), true);
});

/** Right-click reaches the placement menu whether the pointer is over the marquee overlay or canvas. */
test("context-menu handling works through the marquee overlay and normal canvas", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const hitFrame = {
    classList: { contains: (name) => name === "material-frame" },
    dataset: { instancePath: "[3]" }
  };
  const calls = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: { elementsFromPoint: () => [hitFrame] },
      getContextMenuContext: (event, path, element) => ({
        event,
        target: { kind: path ? "placement" : "background", path, element }
      }),
      openPlacementContextMenu: (context) => calls.push(context.target.path)
    }
  });
  const event = {
    clientX: 100,
    clientY: 100,
    composedPath: () => [{ classList: { contains: () => false } }],
    preventDefault() {},
    stopPropagation() {}
  };

  controller.onContextMenu(event);

  assert.deepEqual(calls, [[3]]);
  calls.length = 0;
  controller.services.document.elementsFromPoint = () => [];
  controller.onContextMenu({
    ...event,
    composedPath: () => [hitFrame]
  });
  assert.deepEqual(calls, [[3]]);
});

/** Workflow preview suppresses Screen placement selection and context-menu behavior. */
test("workflow preview disables selection tools and context-menu interactions", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const selectionButtons = ["select", "marquee"].map((selectionTool) => ({
    dataset: { selectionTool },
    setAttribute(name, value) { this[name] = value; }
  }));
  const scaleButtons = ["xy", "transform"].map((scaleType) => ({
    dataset: { scaleType },
    setAttribute(name, value) { this[name] = value; }
  }));
  const selected = [];
  const contextMenus = [];
  const controller = new ScreenSelectionController({
    state: { viewingWorkflow: true },
    services: {
      document: {
        querySelectorAll(selector) {
          return selector === "[data-selection-tool]" ? selectionButtons : scaleButtons;
        }
      },
      selectInstances: (paths) => selected.push(paths),
      openPlacementContextMenu: (_event, path) => contextMenus.push(path)
    }
  });
  controller.screenId = "home";
  controller.tool = "marquee";
  controller.overlay = { style: {}, pointerEvents: "auto" };
  controller.selectTool("select");
  controller.selectScaleType("transform");
  controller.updateControls();
  controller.onPointerDown({
    button: 0,
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    preventDefault() {},
    stopPropagation() {}
  });
  controller.onContextMenu({
    composedPath: () => [],
    clientX: 10,
    clientY: 10,
    preventDefault() {}
  });

  assert.equal(controller.tool, "marquee");
  assert.equal(controller.scaleType, "xy");
  assert.ok(selectionButtons.every((button) => button.disabled));
  assert.ok(scaleButtons.every((button) => button.disabled));
  assert.equal(controller.drawing, null);
  assert.deepEqual(selected, []);
  assert.deepEqual(contextMenus, []);
});

/** Tester presets preserve mode flags without disabling the canvas controls. */
test("view-mode interaction override keeps tester controls available", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const selectionButtons = ["select", "marquee"].map((selectionTool) => ({
    dataset: { selectionTool },
    disabled: true,
    setAttribute(name, value) { this[name] = value; }
  }));
  const panButtons = [{
    disabled: true,
    setAttribute(name, value) { this[name] = value; }
  }];
  const scaleButtons = ["xy", "transform"].map((scaleType) => ({
    dataset: { scaleType },
    disabled: true,
    setAttribute(name, value) { this[name] = value; }
  }));
  const actionButtons = ["move", "rotate"].map((action) => ({
    dataset: { canvasAction: action },
    disabled: true,
    setAttribute(name, value) { this[name] = value; }
  }));
  const controller = new ScreenSelectionController({
    state: {
      isRenderOnly: false,
      viewingProject: false,
      viewingSpec: false,
      viewingTheme: false,
      viewingMaterialFile: true,
      viewingWorkflow: false,
      allowViewModeInteractions: true
    },
    services: {
      byId: () => null,
      document: {
        querySelectorAll(selector) {
          return {
            "[data-selection-tool]": selectionButtons,
            "[data-pan-tool]": panButtons,
            "[data-scale-type]": scaleButtons,
            "[data-canvas-action]": actionButtons,
            "[data-selection-padding]": [],
            "[data-selection-border-width]": []
          }[selector] || [];
        }
      }
    }
  });
  controller.screenId = "demo";

  controller.updateControls();
  controller.selectTool("marquee");
  controller.selectScaleType("transform");
  controller.toggleCanvasAction("move");

  assert.equal(controller.isInteractionDisabled(), false);
  assert.ok([...selectionButtons, ...panButtons, ...scaleButtons, ...actionButtons]
    .every((button) => button.disabled === false));
  assert.equal(controller.tool, "marquee");
  assert.equal(controller.scaleType, "transform");
  assert.equal(controller.moveEnabled, false);
});

/** Double-click shortcuts open the owning placement or Screen spec only in Screen mode. */
test("double-click opens placement and Screen specs without interrupting other views", async () => {
  const { ScreenSelectionController } =
    await import("../frontend/browser/ScreenSelectionController.mjs");
  const placementFrame = {
    classList: { contains: (name) => name === "material-frame" },
    dataset: { instancePath: "[2,1]" }
  };
  const calls = [];
  const controller = new ScreenSelectionController({
    state: {},
    services: {
      document: { elementsFromPoint: () => [] },
      openPlacementSpec: async (path) => calls.push(["placement", path]),
      openScreenSpec: async () => calls.push(["screen"])
    }
  });
  controller.screenId = "home";
  const createEvent = (path) => ({
    button: 0,
    detail: 2,
    clientX: 10,
    clientY: 10,
    target: { closest: () => null },
    composedPath: () => path,
    preventDefault() {},
    stopPropagation() {}
  });

  controller.onDoubleClick(createEvent([placementFrame]));
  controller.onDoubleClick(createEvent([]));
  assert.deepEqual(calls, [
    ["placement", [2, 1]],
    ["screen"]
  ]);

  controller.state.viewingWorkflow = true;
  controller.onDoubleClick(createEvent([placementFrame]));
  assert.equal(calls.length, 2);
});
