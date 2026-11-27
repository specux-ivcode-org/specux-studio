const assert = require("node:assert/strict");
const test = require("node:test");

/** Creates a DOM element with the supplied content and attributes. */
function createElement(tagName) {
  const listeners = new Map();
  const attributes = new Map();
  const children = [];
  const stylePriorities = new Map();
  const style = {
    setProperty(name, value, priority = "") {
      this[name] = value;
      stylePriorities.set(name, priority);
    },
    getPropertyValue(name) {
      return this[name] || "";
    },
    getPropertyPriority(name) {
      return stylePriorities.get(name) || "";
    },
    removeProperty(name) {
      const previousValue = this[name] || "";
      delete this[name];
      stylePriorities.delete(name);
      return previousValue;
    }
  };
  return {
    tagName,
    children,
    dataset: {},
    style,
    className: "",
    classList: {
      toggle() {},
      values: new Set(),
      add(name) { this.values.add(name); }
    },
    listeners,
    attributes,
    offsetWidth: 0,
    offsetHeight: 0,
    append(child) {
      children.push(child);
      child.parentElement = this;
    },
    addEventListener(type, callback, options) {
      const key = type === "click" && (options === true || options?.capture)
        ? `${type}:capture`
        : type;
      listeners.set(key, callback);
    },
    setAttribute(name, value) {
      attributes.set(name, value);
    },
    toggleAttribute() {},
    setPointerCapture(pointerId) {
      this.capturedPointer = pointerId;
    },
    hasPointerCapture(pointerId) {
      return this.capturedPointer === pointerId;
    },
    releasePointerCapture() {
      this.capturedPointer = null;
    },
    querySelectorAll(selector) {
      if (selector === ".material-control") {
        return children.filter((child) =>
          child.className?.startsWith("material-control")
        );
      }
      if (selector === ".material-resize-control") {
        return children.filter((child) => child.className === "material-control material-resize-control");
      }
      if (selector === ".material-frame") {
        return children.flatMap((child) => [
          ...(child.className?.startsWith("material-frame") ? [child] : []),
          ...(child.querySelectorAll?.(selector) || [])
        ]);
      }
      return [];
    },
    querySelector(selector) {
      if (selector === ".material-rotate-control") {
        return children.find((child) => child.className === "material-control material-rotate-control");
      }
      return null;
    },
    getBoundingClientRect() {
      const left = Number.parseFloat(this.style.left) || 0;
      const top = Number.parseFloat(this.style.top) || 0;
      const width = Number.parseFloat(this.style.width) || this.offsetWidth;
      const height = Number.parseFloat(this.style.height) || this.offsetHeight;
      return { left, top, width, height, right: left + width, bottom: top + height };
    }
  };
}

/** Creates a pointer event fixture with the requested canvas coordinates and buttons. */
function createPointerEvent({ pointerId = 1, clientX, clientY, target, path } = {}) {
  return {
    button: 0,
    pointerId,
    clientX,
    clientY,
    target,
    preventDefault() {},
    stopPropagation() {},
    composedPath() { return path || [target]; }
  };
}

/** Creates a DOM document stub for source-rendering tests. */
function createDocument() {
  const listeners = new Map();
  return {
    createElement,
    createElementNS(_namespace, tagName) {
      return createElement(tagName);
    },
    addEventListener(type, callback) {
      listeners.set(type, callback);
    },
    removeEventListener(type, callback) {
      if (listeners.get(type) === callback) listeners.delete(type);
    },
    listeners
  };
}

/** Builds the fake DOM, storage, and panel controls used by the controller tests. */
async function createHarness(
  scaleType = "xy",
  viewingWorkflow = false,
  viewingTheme = false,
  viewingSpec = false,
  allowViewModeInteractions = false
) {
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
  const host = createElement("div");
  host.offsetWidth = 100;
  host.offsetHeight = 60;
  const documentObject = createDocument();
  const instance = {
    id: "card",
    type: "text",
    content: "Text",
    position: { x: 10, y: 20 },
    size: { width: 100, height: 60 },
    rotation: 0
  };
  const calls = { edited: 0, selected: 0, inspector: 0 };
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const canvas = new MaterialCanvas({
    state: {
      isRenderOnly: false,
      viewingWorkflow,
      viewingTheme,
      viewingSpec,
      allowViewModeInteractions,
      scaleType
    },
    services: {
      document: documentObject,
      markEdited() { calls.edited += 1; },
      renderInspector() { calls.inspector += 1; },
      selectInstance() { calls.selected += 1; }
    }
  });
  const screen = { file: "screens/home/screen.yml" };
  const frame = canvas.createFrame(host, instance, 0, content, screen);
  return { canvas, content, frame, host, instance, calls, documentObject, screen };
}

/** Creates connected canvas frames for multi-selection interaction tests. */
async function createMultiHarness(scaleType = "xy") {
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
  const calls = { edited: 0 };
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const canvas = new MaterialCanvas({
    state: {
      isRenderOnly: false,
      scaleType,
      activeInstancePaths: [[0], [1]]
    },
    services: {
      document: createDocument(),
      markEdited() { calls.edited += 1; },
      renderInspector() {},
      selectInstance() {}
    }
  });
  const screen = { file: "screens/home/screen.yml" };
  const placements = [
    { id: "first", position: { x: 100, y: 100 }, size: { width: 100, height: 50 }, rotation: 0 },
    { id: "second", position: { x: 300, y: 100 }, size: { width: 100, height: 50 }, rotation: 0 }
  ];
  const frames = placements.map((instance, index) => {
    const host = createElement("div");
    host.offsetWidth = instance.size.width;
    host.offsetHeight = instance.size.height;
    return canvas.createFrame(host, instance, index, content, screen, [index]);
  });
  return { canvas, content, frames, placements, calls };
}

/** Screen hosts share selection-path updates and selected-host rendering. */
test("Screen canvas selection helpers normalize paths and mark selected hosts", async () => {
  const {
    applyScreenCanvasSelection,
    updateScreenCanvasSelection
  } = await import("../frontend/browser/ScreenCanvasSelection.mjs");
  let selection = updateScreenCanvasSelection([], [0], { toggle: true });
  assert.deepEqual(selection, {
    activeInstancePath: [0],
    activeInstancePaths: [[0]]
  });
  selection = updateScreenCanvasSelection(selection.activeInstancePaths, [1], { toggle: true });
  assert.deepEqual(selection.activeInstancePaths, [[0], [1]]);
  selection = updateScreenCanvasSelection(selection.activeInstancePaths, [0], { toggle: true });
  assert.deepEqual(selection, {
    activeInstancePath: [1],
    activeInstancePaths: [[1]]
  });
  selection = updateScreenCanvasSelection([], [], { paths: [[2], [], null] });
  assert.deepEqual(selection, {
    activeInstancePath: [2],
    activeInstancePaths: [[2]]
  });

  const hosts = [
    { dataset: { instancePath: "[1]" }, classList: { toggle(_name, selected) { this.selected = selected; } } },
    { dataset: { instancePath: "[2]" }, classList: { toggle(_name, selected) { this.selected = selected; } } }
  ];
  assert.equal(applyScreenCanvasSelection({ querySelectorAll: () => hosts }, [[2]]), hosts[1]);
  assert.equal(hosts[0].classList.selected, false);
  assert.equal(hosts[1].classList.selected, true);
});

/** A group pointer gesture selects its placement through the shared canvas callback. */
test("selects a group through its pointer gesture", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const { updateScreenCanvasSelection } = await import(
    "../frontend/browser/ScreenCanvasSelection.mjs"
  );
  const state = {
    isRenderOnly: false,
    scaleType: "xy",
    activeInstancePath: [],
    activeInstancePaths: []
  };
  const group = {
    id: "save-cancel",
    type: "group",
    position: { x: 20, y: 30 },
    size: { width: 325, height: 50 },
    children: []
  };
  const canvas = new MaterialCanvas({
    state,
    services: {
      document: createDocument(),
      markEdited() {},
      renderInspector() {},
      selectInstance(path, _source, options) {
        Object.assign(state, updateScreenCanvasSelection(
          state.activeInstancePaths,
          path,
          options
        ));
      }
    }
  });
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
  const frame = canvas.createFrame(
    createElement("div"),
    group,
    0,
    content,
    { file: "screens/home/screen.yml", data: { materials: [group] } },
    [0]
  );
  frame.classList.contains = (name) => frame.className.split(/\s+/).includes(name);
  const target = createElement("div");
  target.classList.contains = () => false;
  target.closest = () => null;
  frame.listeners.get("pointerdown")(createPointerEvent({
    clientX: 40,
    clientY: 50,
    target,
    path: [target, frame]
  }));

  assert.deepEqual(state.activeInstancePath, [0]);
  assert.deepEqual(state.activeInstancePaths, [[0]]);
  assert.equal(frame._materialGesture.mode, "move");
});

/** A group can be dragged from an interactive child while preserving stationary clicks. */
test("moves a group from an interactive child without consuming a stationary click", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const group = {
    id: "save-cancel",
    type: "group",
    position: { x: 20, y: 30 },
    size: { width: 325, height: 50 },
    children: []
  };
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
  const documentObject = createDocument();
  const selections = [];
  const state = { isRenderOnly: false, scaleType: "xy" };
  const canvas = new MaterialCanvas({
    state,
    services: {
      document: documentObject,
      markEdited() {},
      renderInspector() {},
      selectInstance(path) {
        selections.push([...path]);
        state.activeInstancePath = [...path];
        state.activeInstancePaths = [[...path]];
      }
    }
  });
  const frame = canvas.createFrame(
    createElement("div"),
    group,
    0,
    content,
    { file: "screens/home/screen.yml", data: { materials: [group] } },
    [0]
  );
  frame.classList.contains = (name) => frame.className.split(/\s+/).includes(name);
  const button = createElement("button");
  button.matches = () => true;
  button.closest = () => null;
  button.classList.contains = () => false;
  let pointerDownPrevented = false;
  let pointerDownStopped = false;
  const pointerDown = createPointerEvent({
    clientX: 40,
    clientY: 50,
    target: button,
    path: [button, frame]
  });
  pointerDown.preventDefault = () => { pointerDownPrevented = true; };
  pointerDown.stopPropagation = () => { pointerDownStopped = true; };
  frame.listeners.get("pointerdown")(pointerDown);

  assert.equal(pointerDownPrevented, false);
  assert.equal(pointerDownStopped, false);
  assert.equal(frame._materialGesture, undefined);
  assert.deepEqual(selections, []);
  pointerDown.composedPath = () => [];

  documentObject.listeners.get("pointerup")({
    type: "pointerup",
    pointerId: 1
  });
  let stationaryClickPrevented = false;
  let stationaryClickStopped = false;
  const clickEvent = {
    target: button,
    composedPath() { return [button, frame]; },
    preventDefault() { stationaryClickPrevented = true; },
    stopPropagation() { stationaryClickStopped = true; }
  };
  frame.listeners.get("click:capture")(clickEvent);
  frame.listeners.get("click")(clickEvent);
  assert.equal(stationaryClickPrevented, false);
  assert.equal(stationaryClickStopped, false);
  assert.deepEqual(selections, [[0]]);

  const dragStart = createPointerEvent({
    pointerId: 2,
    clientX: 40,
    clientY: 50,
    target: button,
    path: [button, frame]
  });
  frame.listeners.get("pointerdown")(dragStart);
  dragStart.composedPath = () => [];
  documentObject.listeners.get("pointermove")(createPointerEvent({
    pointerId: 2,
    clientX: 50,
    clientY: 60,
    target: button,
    path: [button, frame]
  }));
  assert.deepEqual(group.position, { x: 30, y: 40 });
  assert.equal(frame._suppressNextClick, true);

  let clickPrevented = false;
  let clickStopped = false;
  frame.listeners.get("click:capture")({
    preventDefault() { clickPrevented = true; },
    stopPropagation() { clickStopped = true; }
  });
  assert.equal(clickPrevented, true);
  assert.equal(clickStopped, true);
  assert.equal(frame._suppressNextClick, false);
  frame.listeners.get("pointerup")({
    type: "pointerup",
    pointerId: 2
  });
});

/** An interactive child click selects its outer group without consuming the click. */
test("selects an outer group after an interactive child click", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const selections = [];
  const canvas = new MaterialCanvas({
    state: { isRenderOnly: false, scaleType: "xy" },
    services: {
      document: createDocument(),
      markEdited() {},
      renderInspector() {},
      selectInstance(path) { selections.push([...path]); }
    }
  });
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
  const group = {
    id: "save-cancel",
    type: "group",
    position: { x: 20, y: 30 },
    size: { width: 360, height: 52 },
    children: []
  };
  const frame = canvas.createFrame(
    createElement("div"),
    group,
    0,
    content,
    { file: "screens/home/screen.yml", data: { materials: [group] } },
    [0]
  );
  frame.classList.contains = (name) => frame.className.split(/\s+/).includes(name);
  const target = createElement("button");
  target.classList.contains = () => false;
  target.matches = () => true;
  let defaultPrevented = false;
  let propagationStopped = false;
  frame.listeners.get("click")({
    target,
    composedPath: () => [target, frame],
    preventDefault() { defaultPrevented = true; },
    stopPropagation() { propagationStopped = true; }
  });

  assert.deepEqual(selections, [[0]]);
  assert.equal(defaultPrevented, false);
  assert.equal(propagationStopped, false);
});

/** An inactive selection tool does not select a group through its interactive child. */
test("does not select a group through an interactive child when Select is off", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const selections = [];
  const canvas = new MaterialCanvas({
    state: { isRenderOnly: false, scaleType: "xy", selectionTool: null },
    services: {
      document: createDocument(),
      markEdited() {},
      renderInspector() {},
      selectInstance(path) { selections.push([...path]); }
    }
  });
  const frame = createElement("div");
  frame.className = "material-group-frame";
  frame.classList.contains = (name) => name === "material-group-frame";
  const target = createElement("button");
  target.matches = () => true;
  canvas.handleGroupClick({
    target,
    composedPath: () => [target, frame]
  }, frame, [0]);

  assert.deepEqual(selections, []);
});

/** A group remains selectable even when dragging placements is disabled. */
test("selects a group on click while Move is disabled", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const selections = [];
  const canvas = new MaterialCanvas({
    state: {
      isRenderOnly: false,
      selectionTool: "select",
      moveEnabled: false
    },
    services: {
      document: createDocument(),
      markEdited() {},
      renderInspector() {},
      selectInstance(path) { selections.push([...path]); }
    }
  });
  const frame = createElement("div");
  frame.className = "material-group-frame";
  frame.classList.contains = (name) => name === "material-group-frame";
  frame.dataset.materialSrc = "group.yml";

  canvas.handleGroupClick({
    target: frame,
    composedPath: () => [frame]
  }, frame, [0]);

  assert.deepEqual(selections, [[0]]);
});

/** A standalone placement remains selectable by click when Move is disabled. */
test("selects a standalone Material on click while Move is disabled", async () => {
  const { canvas, frame, calls } = await createHarness();
  canvas.state.moveEnabled = false;
  canvas.state.selectionTool = "select";

  frame.listeners.get("click")({
    button: 0,
    ctrlKey: false,
    target: frame
  });

  assert.equal(calls.selected, 1);
});

test("Multi-select toggles a standalone placement without Ctrl-click", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const selections = [];
  const canvas = new MaterialCanvas({
    state: {
      selectionTool: "multi-select",
      moveEnabled: true,
      activeInstancePaths: []
    },
    services: {
      document: createDocument(),
      markEdited() {},
      renderInspector() {},
      selectInstance(path, source, options) {
        selections.push({ path, source, options });
      }
    }
  });
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  const host = createElement("div");
  const instance = {
    type: "text",
    position: { x: 10, y: 20 },
    size: { width: 100, height: 60 },
    rotation: 0
  };
  const frame = canvas.createFrame(
    host,
    instance,
    0,
    content,
    { file: "screens/home/screen.yml" }
  );

  frame.listeners.get("click")({
    button: 0,
    ctrlKey: false,
    target: frame
  });

  assert.deepEqual(selections, [{
    path: [0],
    source: null,
    options: { toggle: true }
  }]);
});

test("Ctrl-click selection follows host modifier state instead of the click event", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const createCanvas = (modifierSelectionActive, ctrlKey) => {
    const selections = [];
    const canvas = new MaterialCanvas({
      state: {
        selectionTool: "select",
        moveEnabled: false
      },
      services: {
        document: createDocument(),
        markEdited() {},
        renderInspector() {},
        selectInstance(path, source, options) {
          selections.push({ path, source, options });
        }
      }
    });
    const content = createElement("div");
    content.offsetWidth = 1000;
    content.offsetHeight = 800;
    const frame = canvas.createFrame(
      createElement("div"),
      {
        type: "text",
        position: { x: 10, y: 20 },
        size: { width: 100, height: 60 },
        rotation: 0
      },
      0,
      content,
      { file: "screens/home/screen.yml" }
    );
    canvas.setModifierSelectionActive(modifierSelectionActive);
    frame.listeners.get("click")({
      button: 0,
      ctrlKey,
      target: frame
    });
    return selections;
  };

  assert.deepEqual(createCanvas(false, true)[0].options, { toggle: false });
  assert.deepEqual(createCanvas(true, false)[0].options, { toggle: true });
});

/** An interactive placement stays selectable when Move is disabled and keeps its click. */
test("selects a standalone interactive placement on pointerdown while Move is disabled", async () => {
  const { canvas, documentObject, frame, host, calls } = await createHarness();
  canvas.state.moveEnabled = false;
  canvas.state.selectionTool = "select";
  const button = createElement("button");
  button.matches = () => true;
  const pointerDown = createPointerEvent({
    clientX: 40,
    clientY: 50,
    target: button,
    path: [button, host, frame]
  });
  host.listeners.get("pointerdown")(pointerDown);

  assert.equal(calls.selected, 1);
  assert.equal(frame._pendingInteractiveMove, undefined);
  documentObject.listeners.get("pointerup")?.({ pointerId: 1 });
  let clickPrevented = false;
  let clickStopped = false;
  const clickEvent = {
    button: 0,
    target: button,
    composedPath() { return [button, host, frame]; },
    preventDefault() { clickPrevented = true; },
    stopPropagation() { clickStopped = true; }
  };
  frame.listeners.get("click:capture")(clickEvent);
  frame.listeners.get("click")(clickEvent);
  assert.equal(calls.selected, 1);
  assert.equal(clickPrevented, false);
  assert.equal(clickStopped, false);
});

/** A Button remains clickable while its standalone placement can be selected and moved. */
test("selects and moves a standalone interactive placement without consuming its click", async () => {
  const clickHarness = await createHarness();
  const {
    canvas: clickCanvas,
    documentObject: clickDocument,
    frame: clickFrame,
    host: clickHost,
    calls: clickCalls
  } = clickHarness;
  clickCanvas.state.moveEnabled = true;
  clickCanvas.state.selectionTool = "select";
  const clickTarget = createElement("button");
  clickTarget.matches = () => true;
  const pointerDown = createPointerEvent({
    clientX: 40,
    clientY: 50,
    target: clickTarget,
    path: [clickTarget, clickHost, clickFrame]
  });
  let pointerDownPrevented = false;
  let pointerDownStopped = false;
  pointerDown.preventDefault = () => { pointerDownPrevented = true; };
  pointerDown.stopPropagation = () => { pointerDownStopped = true; };
  clickHost.listeners.get("pointerdown")(pointerDown);

  assert.equal(clickCalls.selected, 1);
  assert.equal(pointerDownPrevented, false);
  assert.equal(pointerDownStopped, false);
  clickCanvas.state.activeInstancePath = [0];
  clickCanvas.state.activeInstancePaths = [[0]];
  clickDocument.listeners.get("pointerup")({ pointerId: 1 });
  let clickPrevented = false;
  let clickStopped = false;
  const clickEvent = {
    button: 0,
    target: clickTarget,
    composedPath() { return [clickTarget, clickHost, clickFrame]; },
    preventDefault() { clickPrevented = true; },
    stopPropagation() { clickStopped = true; }
  };
  clickFrame.listeners.get("click:capture")(clickEvent);
  clickFrame.listeners.get("click")(clickEvent);
  assert.equal(clickPrevented, false);
  assert.equal(clickStopped, false);
  assert.equal(clickCalls.selected, 1);

  const dragHarness = await createHarness();
  const {
    canvas: dragCanvas,
    documentObject: dragDocument,
    frame: dragFrame,
    host: dragHost,
    instance,
    calls: dragCalls
  } = dragHarness;
  dragCanvas.state.moveEnabled = true;
  dragCanvas.state.selectionTool = "select";
  const dragTarget = createElement("button");
  dragTarget.matches = () => true;
  const dragStart = createPointerEvent({
    pointerId: 2,
    clientX: 40,
    clientY: 50,
    target: dragTarget,
    path: [dragTarget, dragHost, dragFrame]
  });
  dragHost.listeners.get("pointerdown")(dragStart);
  dragCanvas.state.activeInstancePath = [0];
  dragCanvas.state.activeInstancePaths = [[0]];
  assert.equal(dragFrame._pendingInteractiveMove.pointerId, 2);
  dragDocument.listeners.get("pointermove")(createPointerEvent({
    pointerId: 2,
    clientX: 50,
    clientY: 60,
    target: dragTarget,
    path: [dragTarget, dragHost, dragFrame]
  }));

  assert.equal(dragCalls.selected, 1);
  assert.deepEqual(instance.position, { x: 20, y: 30 });
  assert.equal(dragFrame._suppressNextClick, true);
  let dragClickPrevented = false;
  let dragClickStopped = false;
  dragFrame.listeners.get("click:capture")({
    preventDefault() { dragClickPrevented = true; },
    stopPropagation() { dragClickStopped = true; }
  });
  assert.equal(dragClickPrevented, true);
  assert.equal(dragClickStopped, true);
  assert.equal(dragFrame._suppressNextClick, false);
  dragFrame.listeners.get("pointerup")({ type: "pointerup", pointerId: 2 });
});

/** Checks the moved placement position and its persisted geometry. */
test("moves a selected material in canvas coordinates and persists its position", async () => {
  const { frame, host, instance, calls } = await createHarness();
  host.listeners.get("pointerdown")(createPointerEvent({
    clientX: 100,
    clientY: 100,
    target: host
  }));
  frame.listeners.get("pointermove")(createPointerEvent({
    clientX: 140,
    clientY: 125,
    target: frame
  }));
  assert.equal(frame.style.cursor, "move");
  frame.listeners.get("pointerup")(createPointerEvent({
    clientX: 140,
    clientY: 125,
    target: frame
  }));
  assert.equal(frame.style.cursor, undefined);

  assert.deepEqual(instance.position, { x: 50, y: 45 });
  assert.equal(frame.style.left, "50px");
  assert.equal(frame.style.top, "45px");
  assert.equal(calls.selected, 1);
  assert.equal(calls.edited, 1);
  assert.equal(calls.inspector, 1);
});

/** Workflow preview rendering omits placement selection and transform affordances. */
test("workflow preview does not create selection or transform controls", async () => {
  const { frame, host } = await createHarness("xy", true);

  assert.deepEqual(frame.querySelectorAll(".material-control"), []);
  assert.equal(frame.listeners.has("pointerdown"), false);
  assert.equal(frame.listeners.has("pointermove"), false);
  assert.equal(frame.listeners.has("pointerup"), false);
  assert.equal(host.listeners.has("pointerdown"), false);
  assert.equal(host.listeners.has("click"), false);
});

/** Workbench Workflow presets keep production Material interactions available. */
test("Workflow preset can keep Material editing interactions enabled in the workbench", async () => {
  const { frame, host } = await createHarness("xy", true, false, false, true);

  assert.ok(frame.querySelectorAll(".material-control").length > 0);
  assert.equal(host.listeners.has("pointerdown"), true);
  assert.equal(frame.listeners.has("pointermove"), true);
});

/** Behavior spec preview rendering omits placement selection and transform affordances. */
test("spec preview does not create selection or transform controls", async () => {
  const { frame, host } = await createHarness("xy", false, false, true);

  assert.deepEqual(frame.querySelectorAll(".material-control"), []);
  assert.equal(frame.listeners.has("pointerdown"), false);
  assert.equal(frame.listeners.has("pointermove"), false);
  assert.equal(frame.listeners.has("pointerup"), false);
  assert.equal(host.listeners.has("pointerdown"), false);
  assert.equal(host.listeners.has("click"), false);
});

/** Theme color sampling consumes preview interaction without changing Screen placement selection or geometry. */
test("Theme preview does not select or transform Screen placements", async () => {
  const { frame, host, instance, calls } = await createHarness("xy", false, true);

  assert.deepEqual(frame.querySelectorAll(".material-control"), []);
  assert.equal(frame.listeners.has("pointerdown"), false);
  assert.equal(frame.listeners.has("pointermove"), false);
  assert.equal(host.listeners.has("pointerdown"), false);

  assert.deepEqual(instance.position, { x: 10, y: 20 });
  assert.equal(calls.selected, 0);
  assert.equal(calls.edited, 0);
});

/** Exercises preview resizing and checks the updated dimensions and saved source. */
test("resizes and rotates materials with pointer handles", async () => {
  const { frame, instance, calls } = await createHarness();
  const southeast = frame.querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "se");
  southeast.listeners.get("pointerdown")(createPointerEvent({
    clientX: 110,
    clientY: 80,
    target: southeast
  }));
  assert.equal(frame.style.cursor, "nwse-resize");
  frame.listeners.get("pointermove")(createPointerEvent({
    clientX: 140,
    clientY: 100,
    target: frame
  }));
  frame.listeners.get("pointerup")(createPointerEvent({
    clientX: 140,
    clientY: 100,
    target: frame
  }));
  assert.equal(frame.style.cursor, undefined);
  assert.deepEqual(instance.size, { width: 130, height: 80 });

  const rotate = frame.querySelector(".material-rotate-control");
  const bounds = frame.getBoundingClientRect();
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  rotate.listeners.get("pointerdown")(createPointerEvent({
    clientX: centerX + 15,
    clientY: centerY,
    target: rotate
  }));
  assert.equal(frame.style.cursor, "var(--material-rotate-cursor)");
  frame.listeners.get("pointermove")(createPointerEvent({
    clientX: centerX,
    clientY: centerY + 15,
    target: frame
  }));
  frame.listeners.get("pointerup")(createPointerEvent({
    clientX: centerX,
    clientY: centerY + 15,
    target: frame
  }));
  assert.equal(frame.style.cursor, undefined);
  assert.equal(instance.rotation, 90);
  assert.equal(frame.style.transform, "rotate(90deg)");
  assert.equal(calls.edited, 2);

  const transform = {
    position: { x: 10, y: 20 },
    size: { width: 100, height: 60 },
    rotation: 90,
    scale: { x: 1, y: 1 },
    affine: { a: 1, b: 0, c: 0, d: 1 },
    isGroup: false
  };
  const gesture = {
    direction: "e",
    startPosition: { x: 10, y: 20 },
    startSize: { width: 100, height: 60 },
    startRotation: 90,
    startScale: { x: 1, y: 1 },
    startPlacementMatrix: { a: 0, b: 1, c: -1, d: 0 },
    scaleType: "xy",
    isGroup: false,
    groupGeometry: []
  };
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  new MaterialCanvas({ state: {}, services: {} }).resizeTransform(
    transform,
    gesture,
    { x: 10, y: 0 }
  );
  assert.deepEqual(transform.size, { width: 110, height: 60 });
  assert.deepEqual(transform.position, { x: 5, y: 25 });
});

test("keeps the directional resize cursor during pointer capture", async () => {
  const { frame } = await createHarness();
  const expectedCursors = {
    n: "ns-resize",
    ne: "nesw-resize",
    e: "ew-resize",
    se: "nwse-resize",
    s: "ns-resize",
    sw: "nesw-resize",
    w: "ew-resize",
    nw: "nwse-resize"
  };

  for (const [index, [direction, cursor]] of Object.entries(expectedCursors).entries()) {
    const handle = frame.querySelectorAll(".material-resize-control")
      .find((candidate) => candidate.dataset.resizeDirection === direction);
    const pointerId = index + 10;
    handle.listeners.get("pointerdown")(createPointerEvent({
      pointerId,
      clientX: 110,
      clientY: 80,
      target: handle
    }));
    assert.equal(frame.style.cursor, cursor);
    assert.equal(frame.style.getPropertyPriority("cursor"), "important");

    frame.listeners.get("pointerup")(createPointerEvent({
      pointerId,
      clientX: 110,
      clientY: 80,
      target: frame
    }));
    assert.equal(frame.style.cursor, undefined);
  }
});

/** Transform resizing persists scale components without rewriting the placement's declared dimensions. */
test("transform resize saves scale factors without changing placement dimensions", async () => {
  const { frame, instance } = await createHarness("transform");
  const east = frame.querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "e");
  east.listeners.get("pointerdown")(createPointerEvent({
    clientX: 110,
    clientY: 50,
    target: east
  }));
  frame.listeners.get("pointermove")(createPointerEvent({
    clientX: 130,
    clientY: 50,
    target: frame
  }));

  assert.deepEqual(instance.size, { width: 100, height: 60 });
  assert.deepEqual(instance.scale, { x: 1.2, y: 1 });
  assert.equal(frame.style.transform, "rotate(0deg) scale(1.2, 1)");
});

/** X/Y resizing mirrors across the fixed edge while retaining positive dimensions. */
test("X/Y resize mirrors placements when a handle crosses its anchor", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const canvas = new MaterialCanvas({ state: {}, services: {} });
  const transform = {
    position: { x: 10, y: 20 },
    size: { width: 100, height: 60 },
    rotation: 0,
    scale: { x: 1, y: 1 },
    affine: { a: 1, b: 0, c: 0, d: 1 },
    isGroup: false
  };
  const gesture = {
    direction: "e",
    startPosition: { x: 10, y: 20 },
    startSize: { width: 100, height: 60 },
    startScale: { x: 1, y: 1 },
    startPlacementMatrix: { a: 1, b: 0, c: 0, d: 1 },
    scaleType: "xy",
    isGroup: false,
    groupGeometry: []
  };

  canvas.resizeTransform(transform, gesture, { x: -120, y: 0 });

  assert.deepEqual(transform.size, { width: 24, height: 60 });
  assert.deepEqual(transform.scale, { x: -1, y: 1 });
  assert.deepEqual(transform.position, { x: -14, y: 20 });
});

/** Transform resizing permits signed scales but clamps their magnitude away from zero. */
test("transform resize mirrors across an anchor without changing declared dimensions", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const canvas = new MaterialCanvas({ state: {}, services: {} });
  const transform = {
    position: { x: 10, y: 20 },
    size: { width: 100, height: 60 },
    rotation: 0,
    scale: { x: 1, y: 1 },
    affine: { a: 1, b: 0, c: 0, d: 1 },
    isGroup: false
  };
  const gesture = {
    direction: "e",
    startPosition: { x: 10, y: 20 },
    startSize: { width: 100, height: 60 },
    startScale: { x: 1, y: 1 },
    startPlacementMatrix: { a: 1, b: 0, c: 0, d: 1 },
    scaleType: "transform",
    isGroup: false,
    groupGeometry: []
  };

  canvas.resizeTransform(transform, gesture, { x: -120, y: 0 });

  assert.deepEqual(transform.size, { width: 100, height: 60 });
  assert.deepEqual(transform.scale, { x: -0.24, y: 1 });
  assert.deepEqual(transform.position, { x: -52, y: 20 });
});

/** Positive scaling clamps dimensions at their positive minimum and keeps the top-left origin fixed. */
test("positive Material resize cannot cross its top-left anchor", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const canvas = new MaterialCanvas({ state: { scaleType: "positive" }, services: {} });
  const transform = {
    position: { x: 10, y: 20 },
    size: { width: 100, height: 60 },
    rotation: 0,
    scale: { x: 1, y: 1 },
    affine: { a: 1, b: 0, c: 0, d: 1 },
    isGroup: false
  };
  const gesture = {
    direction: "e",
    startPosition: { x: 10, y: 20 },
    startSize: { width: 100, height: 60 },
    startScale: { x: 1, y: 1 },
    startPlacementMatrix: { a: 1, b: 0, c: 0, d: 1 },
    scaleType: "positive",
    isGroup: false,
    groupGeometry: []
  };

  canvas.resizeTransform(transform, gesture, { x: -120, y: 0 });

  assert.deepEqual(transform.size, { width: 24, height: 60 });
  assert.deepEqual(transform.scale, { x: 1, y: 1 });
  assert.deepEqual(transform.position, { x: 10, y: 20 });

  const frame = {};
  canvas.beginGesture(
    { transform: { isGroup: false }, frame },
    { button: 0 },
    "resize",
    "w"
  );
  assert.equal(frame._materialGesture, undefined);
});

/** A disabled selection or resize mode cannot start the corresponding canvas gesture. */
test("selection, Move, Rotate, and resize modes gate Material gestures", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const gesture = { button: 0, composedPath: () => [] };
  const noTool = new MaterialCanvas({
    state: { selectionTool: null, scaleType: "xy" },
    services: {}
  });
  const panTool = new MaterialCanvas({
    state: { selectionTool: "pan", scaleType: "xy" },
    services: {}
  });
  const resizeOff = new MaterialCanvas({
    state: { selectionTool: "select", scaleType: null },
    services: {}
  });
  const moveOff = new MaterialCanvas({
    state: { selectionTool: "select", moveEnabled: false, scaleType: "xy" },
    services: {}
  });
  const rotateOff = new MaterialCanvas({
    state: { selectionTool: "select", rotationEnabled: false, scaleType: "xy" },
    services: {}
  });
  let panGroupSelections = 0;
  const panOn = new MaterialCanvas({
    state: { selectionTool: "select", panToolActive: true, scaleType: "xy" },
    services: { selectInstance: () => { panGroupSelections += 1; } }
  });

  assert.equal(noTool.canBeginGesture(gesture, "move"), false);
  assert.equal(noTool.canBeginGesture(gesture, "resize"), false);
  assert.equal(panTool.canBeginGesture(gesture, "resize"), false);
  assert.equal(resizeOff.canBeginGesture(gesture, "move"), true);
  assert.equal(resizeOff.canBeginGesture(gesture, "resize"), false);
  assert.equal(moveOff.canBeginGesture(gesture, "move"), false);
  assert.equal(moveOff.canBeginGesture(gesture, "rotate"), true);
  assert.equal(moveOff.canBeginGesture(gesture, "resize"), true);
  assert.equal(rotateOff.canBeginGesture(gesture, "move"), true);
  assert.equal(rotateOff.canBeginGesture(gesture, "rotate"), false);
  assert.equal(rotateOff.canBeginGesture(gesture, "resize"), true);
  assert.equal(panOn.canBeginGesture(gesture, "move"), false);
  assert.equal(panOn.canBeginGesture(gesture, "rotate"), false);
  assert.equal(panOn.canBeginGesture(gesture, "resize"), false);
  panOn.handleGroupClick(
    { composedPath: () => [{ classList: { contains: () => false } }] },
    { dataset: {} },
    ["placement"]
  );
  assert.equal(panGroupSelections, 0);
});

/** Exercises preview resizing and checks the updated dimensions and saved source. */
test("resizes all selected placements from their combined bounds in X/Y mode", async () => {
  const { frames, placements } = await createMultiHarness();
  const east = frames[0].querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "e");
  east.listeners.get("pointerdown")(createPointerEvent({
    clientX: 400,
    clientY: 125,
    target: east
  }));
  frames[0].listeners.get("pointermove")(createPointerEvent({
    clientX: 460,
    clientY: 125,
    target: frames[0]
  }));

  assert.ok(Math.abs(placements[0].size.width - 120) < 1e-10);
  assert.ok(Math.abs(placements[1].size.width - 120) < 1e-10);
  assert.ok(Math.abs(placements[0].position.x - 100) < 1e-10);
  assert.ok(Math.abs(placements[1].position.x - 340) < 1e-10);
});

/** Checks that selection and preview state remain consistent through the interaction. */
test("keeps multi-selection resize dimensions when a placement is moved afterward", async () => {
  const { frames, placements } = await createMultiHarness();
  const east = frames[0].querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "e");
  east.listeners.get("pointerdown")(createPointerEvent({
    clientX: 400,
    clientY: 125,
    target: east
  }));
  frames[0].listeners.get("pointermove")(createPointerEvent({
    clientX: 460,
    clientY: 125,
    target: frames[0]
  }));
  frames[0].listeners.get("pointerup")(createPointerEvent({
    clientX: 460,
    clientY: 125,
    target: frames[0]
  }));

  const host = frames[0].children[0];
  host.listeners.get("pointerdown")(createPointerEvent({
    clientX: 140,
    clientY: 125,
    target: host
  }));
  frames[0].listeners.get("pointermove")(createPointerEvent({
    clientX: 160,
    clientY: 125,
    target: frames[0]
  }));

  assert.deepEqual(placements[0].size, { width: 120, height: 50 });
  assert.ok(Math.abs(placements[0].position.x - 120) < 1e-10);
});

/** Multi-selection scaling updates each transform while preserving each placement's width and height. */
test("transform-resizes all selected placements without changing their dimensions", async () => {
  const { frames, placements } = await createMultiHarness("transform");
  const east = frames[0].querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "e");
  east.listeners.get("pointerdown")(createPointerEvent({
    clientX: 400,
    clientY: 125,
    target: east
  }));
  frames[0].listeners.get("pointermove")(createPointerEvent({
    clientX: 460,
    clientY: 125,
    target: frames[0]
  }));
  frames[0].listeners.get("pointerup")(createPointerEvent({
    clientX: 460,
    clientY: 125,
    target: frames[0]
  }));

  assert.deepEqual(placements.map(({ size }) => size), [
    { width: 100, height: 50 },
    { width: 100, height: 50 }
  ]);
  assert.deepEqual(placements.map(({ scale }) => scale), [
    { x: 1.2, y: 1 },
    { x: 1.2, y: 1 }
  ]);
  assert.ok(Math.abs(placements[1].position.x - 350) < 1e-10);

  const host = frames[0].children[0];
  host.listeners.get("pointerdown")(createPointerEvent({
    clientX: 160,
    clientY: 125,
    target: host
  }));
  frames[0].listeners.get("pointermove")(createPointerEvent({
    clientX: 180,
    clientY: 125,
    target: frames[0]
  }));
  assert.deepEqual(placements[0].scale, { x: 1.2, y: 1 });
  assert.ok(Math.abs(placements[0].position.x - 130) < 1e-10);
});

/** The rotation pivot is the center of the combined bounds for all selected placements. */
test("rotates all selected placements around their shared bounds center", async () => {
  const { frames, placements } = await createMultiHarness();
  const rotate = frames[0].querySelector(".material-rotate-control");
  rotate.listeners.get("pointerdown")(createPointerEvent({
    clientX: 350,
    clientY: 125,
    target: rotate
  }));
  frames[0].listeners.get("pointermove")(createPointerEvent({
    clientX: 250,
    clientY: 225,
    target: frames[0]
  }));

  assert.deepEqual(placements.map(({ rotation }) => rotation), [90, 90]);
  assert.ok(Math.abs(placements[0].position.x - 200) < 1e-10);
  assert.ok(Math.abs(placements[0].position.y) < 1e-10);
  assert.ok(Math.abs(placements[1].position.x - 200) < 1e-10);
  assert.ok(Math.abs(placements[1].position.y - 200) < 1e-10);
});

/** Selection outlines follow transformed bounds but are not themselves transformed. */
test("sizes selection outlines to transformed bounds without transforming them", async () => {
  const { canvas, frame, host } = await createHarness();
  canvas.applyTransform(frame, host, {
    position: { x: 10, y: 20 },
    size: { width: 100, height: 60 },
    fillCanvasWidth: false,
    rotation: 90,
    scale: { x: 2, y: 4 },
    affine: { a: 1, b: 0, c: 0, d: 1 },
    isGroup: false
  });

  const controlMatrix = frame.style["--material-control-counter-transform"]
    .match(/matrix\(([^)]+)\)/)[1]
    .split(",")
    .map(Number);
  for (const [index, expected] of [0, -0.25, 0.5, 0, 0, 0].entries()) {
    assert.ok(Math.abs(controlMatrix[index] - expected) < 1e-10);
  }
  const outlineMatrix = frame.selectionOutline.style.transform
    .match(/matrix\(([^)]+)\)/)[1]
    .split(",")
    .map(Number);
  for (const [index, expected] of [0, -0.25, 0.5, 0, 0, 0].entries()) {
    assert.ok(Math.abs(outlineMatrix[index] - expected) < 1e-10);
  }
  assert.equal(frame.selectionOutline.attributes.get("viewBox"), "0 0 240 200");
  assert.equal(frame.selectionOutline.style.width, "240px");
  assert.equal(frame.selectionOutline.style.height, "200px");
  assert.equal(
    frame.selectionOutline.selectionRect.attributes.get("vector-effect"),
    "non-scaling-stroke"
  );
  assert.equal(frame.querySelectorAll(".material-resize-control")[0].style.left, "-5px");
  assert.equal(frame.querySelectorAll(".material-resize-control")[0].style.top, "25px");
  assert.equal(frame.querySelector(".material-rotate-control").style.left, "-15.5px");
  assert.equal(frame.querySelector(".material-rotate-control").style.top, "25px");
});

/** Selection padding expands bounds, while border width changes only the outline stroke. */
test("selection padding and border width update outlines and handle alignment", async () => {
  const { canvas, frame } = await createHarness();

  assert.equal(frame.selectionOutline.selectionRect.style.strokeWidth, "2px");
  assert.equal(frame.selectionOutline.style.left, "0px");
  assert.equal(frame.selectionOutline.style.top, "0px");
  assert.equal(frame.selectionOutline.style.width, "100px");
  assert.equal(frame.selectionOutline.style.height, "60px");

  canvas.state.selectionPadding = 10;
  canvas.updateSelectionOutline(frame);

  assert.equal(frame.selectionOutline.style.left, "-10px");
  assert.equal(frame.selectionOutline.style.top, "-10px");
  assert.equal(frame.selectionOutline.style.width, "120px");
  assert.equal(frame.selectionOutline.style.height, "80px");
  const southeastHandle = frame.querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "se");
  assert.equal(southeastHandle.style.left, "105px");
  assert.equal(southeastHandle.style.top, "65px");

  canvas.state.selectionBorderWidth = 5;
  canvas.updateSelectionOutline(frame);
  assert.equal(frame.selectionOutline.selectionRect.style.strokeWidth, "5px");

  canvas.state.selectionBorderWidth = 0;
  canvas.updateSelectionOutline(frame);
  assert.equal(frame.selectionOutline.selectionRect.style.strokeWidth, "0px");
  assert.equal(frame.selectionOutline.style.width, "120px");
  assert.equal(frame.selectionOutline.style.height, "80px");
  assert.equal(southeastHandle.style.left, "105px");
  assert.equal(southeastHandle.style.top, "65px");

  canvas.state.selectionBorderWidth = -1;
  assert.throws(
    () => canvas.updateSelectionOutline(frame),
    /Selection border width must be a non-negative finite number/
  );
});

/** Group X/Y resizing saves child geometry, whereas transform resizing saves group scale. */
test("X/Y resizing a group persists descendant geometry while transform resizing persists scale", async () => {

  /** Creates a grouped placement fixture and its canvas collaborators. */
  async function createGroupHarness(scaleType) {
    const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
    const canvas = new MaterialCanvas({
      state: { isRenderOnly: false, scaleType },
      services: { document: createDocument(), markEdited() {}, renderInspector() {} }
    });
    const content = createElement("div");
    content.offsetWidth = 1000;
    content.offsetHeight = 800;
    content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
    const child = {
      id: "child",
      src: "materials/card.stml",
      position: { x: 10, y: 20 },
      size: { width: 100, height: 40 },
      rotation: 0
    };
    const group = {
      id: "group",
      type: "group",
      position: { x: 10, y: 20 },
      size: { width: 200, height: 100 },
      children: [child]
    };
    const screen = { file: "screens/home/screen.yml", data: { materials: [group] } };
    const groupHost = createElement("div");
    const groupFrame = canvas.createFrame(groupHost, group, 0, content, screen, [0]);
    const childFrame = canvas.createFrame(
      createElement("div"),
      child,
      0,
      content,
      screen,
      [0, 0],
      { matrix: { a: 1, b: 0, c: 0, d: 1 } }
    );
    groupHost.append(childFrame);
    return { child, childFrame, group, groupFrame };
  }

  const xy = await createGroupHarness("xy");
  const xyHandle = xy.groupFrame.querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "se");
  xyHandle.listeners.get("pointerdown")(createPointerEvent({
    clientX: 210,
    clientY: 120,
    target: xyHandle
  }));
  xy.groupFrame.listeners.get("pointermove")(createPointerEvent({
    clientX: 230,
    clientY: 140,
    target: xy.groupFrame
  }));
  assert.deepEqual(xy.group.size, { width: 220, height: 120 });
  assert.deepEqual(xy.child.position, { x: 11, y: 24 });
  assert.deepEqual(xy.child.size, { width: 110, height: 48 });
  assert.equal(xy.childFrame.style.width, "110px");
  assert.equal(xy.childFrame.style.height, "48px");

  const transformed = await createGroupHarness("transform");
  const transformHandle = transformed.groupFrame.querySelectorAll(".material-resize-control")
    .find((handle) => handle.dataset.resizeDirection === "se");
  transformHandle.listeners.get("pointerdown")(createPointerEvent({
    clientX: 210,
    clientY: 120,
    target: transformHandle
  }));
  transformed.groupFrame.listeners.get("pointermove")(createPointerEvent({
    clientX: 230,
    clientY: 140,
    target: transformed.groupFrame
  }));
  assert.deepEqual(transformed.group.size, { width: 200, height: 100 });
  assert.deepEqual(transformed.group.scale, { x: 1.1, y: 1.2 });
  assert.deepEqual(transformed.child.size, { width: 100, height: 40 });
});

/** Checks that selection and preview state remain consistent through the interaction. */
test("keeps grouped Material placements from being transformed independently", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const canvas = new MaterialCanvas({
    state: { isRenderOnly: false },
    services: {
      document: createDocument(),
      markEdited() {},
      renderInspector() {},
      selectInstance() {}
    }
  });
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
  const group = {
    id: "group",
    type: "group",
    position: { x: 10, y: 20 },
    size: { width: 200, height: 120 },
    children: []
  };
  const child = {
    id: "child",
    src: "materials/card.stml",
    position: { x: 0, y: 0 },
    size: { width: 100, height: 60 },
    rotation: 0
  };
  const nestedGroup = {
    id: "nested-group",
    type: "group",
    position: { x: 10, y: 10 },
    size: { width: 80, height: 40 },
    children: []
  };
  group.children.push(child);
  group.children.push(nestedGroup);
  const screen = { file: "screens/home/screen.yml", data: { materials: [group] } };
  const groupFrame = canvas.createFrame(
    createElement("div"),
    group,
    0,
    content,
    screen,
    [0]
  );
  const childHost = createElement("div");
  const childFrame = canvas.createFrame(
    childHost,
    child,
    0,
    content,
    screen,
    [0, 0],
    { scale: 1, rotation: 0 }
  );
  const nestedGroupFrame = canvas.createFrame(
    createElement("div"),
    nestedGroup,
    1,
    content,
    screen,
    [0, 1],
    { scale: 1, rotation: 0 }
  );

  assert.equal(groupFrame.querySelectorAll(".material-resize-control").length, 8);
  assert.equal(groupFrame.querySelector(".material-rotate-control") !== null, true);
  assert.ok(groupFrame.selectionOutline);
  assert.ok(childFrame.selectionOutline);
  assert.equal(childFrame.querySelectorAll(".material-resize-control").length, 0);
  assert.equal(Boolean(childFrame.querySelector(".material-rotate-control")), false);
  assert.equal(childHost.listeners.has("pointerdown"), false);
  assert.equal(nestedGroupFrame.querySelectorAll(".material-resize-control").length, 0);
  assert.equal(Boolean(nestedGroupFrame.querySelector(".material-rotate-control")), false);
});

/** A group with automatic width spans the canvas rather than collapsing to child content. */
test("gives unsized groups the full canvas width", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const host = createElement("div");
  const instance = {
    id: "layout",
    type: "group",
    children: [{ id: "child" }]
  };
  const content = createElement("div");
  content.offsetWidth = 1000;
  content.offsetHeight = 800;
  content.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 800 });
  const canvas = new MaterialCanvas({
    state: { isRenderOnly: true },
    services: { document: { createElement } }
  });

  const frame = canvas.createFrame(host, instance, 0, content, { file: "screen.yml" });

  assert.equal(frame.style.left, "0px");
  assert.equal(frame.style.top, "0px");
  assert.equal(frame.style.width, "100%");
  assert.equal(host.style.width, "100%");
});

/** Canvas stacking follows layer order and remains stable for placements in the same layer. */
test("stacks placements by layer order while preserving material order within each layer", async () => {
  const { MaterialCanvas } = await import("../frontend/browser/MaterialCanvas.mjs");
  const canvas = new MaterialCanvas({
    state: { isRenderOnly: true },
    services: { document: { createElement } }
  });
  const content = createElement("div");
  const screen = {
    file: "screens/home/screen.yml",
    data: {
      layers: [
        { id: "front", name: "Front" },
        { id: "back", name: "Back" },
        { id: "base", name: "Base" }
      ],
      materials: [{ layer: "front" }, { layer: "back" }, { layer: "base" }]
    }
  };
  const frontFrame = canvas.createFrame(
    createElement("div"),
    { id: "front-item", layer: "front", position: { x: 0, y: 0 } },
    0,
    content,
    screen
  );
  const backFrame = canvas.createFrame(
    createElement("div"),
    { id: "back-item", layer: "back", position: { x: 0, y: 0 } },
    1,
    content,
    screen
  );
  const baseFrame = canvas.createFrame(
    createElement("div"),
    { id: "base-item", layer: "base", position: { x: 0, y: 0 } },
    2,
    content,
    screen
  );

  assert.ok(Number(frontFrame.style.zIndex) > Number(backFrame.style.zIndex));
  assert.ok(Number(backFrame.style.zIndex) > Number(baseFrame.style.zIndex));
});

/** Legacy layer definitions are normalized without assigning unlayered placements implicitly. */
test("normalizes legacy layer lists without inventing placement assignments", async () => {
  const { BASE_LAYER_ID, normalizeScreenLayers } =
    await import("../shared/ScreenLayers.mjs");
  const legacyScreen = { materials: [{ id: "background" }] };
  assert.equal(normalizeScreenLayers(legacyScreen), true);
  assert.deepEqual(legacyScreen.layers, [
    { id: BASE_LAYER_ID, name: "Base" }
  ]);
  assert.equal(legacyScreen.materials[0].layer, undefined);

  const screen = {
    layers: [{ id: "foreground", name: "Foreground" }],
    materials: [{ id: "title" }]
  };
  assert.equal(normalizeScreenLayers(screen), false);
  assert.deepEqual(screen.layers, [{ id: "foreground", name: "Foreground" }]);
  assert.equal(screen.materials[0].layer, undefined);

  const emptyScreen = { layers: [], materials: [] };
  assert.equal(normalizeScreenLayers(emptyScreen), true);
  assert.deepEqual(emptyScreen.layers, [{ id: BASE_LAYER_ID, name: "Base" }]);
  assert.equal(normalizeScreenLayers(screen), false);
});

/** Instances share the Label template while retaining independent variable values and transforms. */
test("adds Label instances from one reusable template with independent variables and transforms", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = {
    id: "home",
    file: "screens/home/screen.yml",
    data: {
      layers: [{ id: "foreground", name: "Foreground" }],
      materials: []
    }
  };
  const calls = { edited: [], renders: 0, selected: [] };
  const materialFiles = new Map();
  const createdMaterialFiles = new Set();
  const projectFilePaths = [];
  const controller = new ScreenMaterialController({
    state: {
      screens: [screen],
      activeScreenIndex: 0,
      materialFiles,
      createdMaterialFiles,
      projectFilePaths,
      appRoot: new URL("http://localhost/specux/")
    },
    services: {
      markEdited(filePath) { calls.edited.push(filePath); },
      renderNavigation() {},
      async renderScreen() { calls.renders += 1; },
      selectInstance(path) { calls.selected.push(path); }
    }
  });

  await controller.add("label", { x: 152, y: 87 });
  await controller.add("label");

  assert.equal(screen.data.materials[0].id, "label");
  assert.equal(screen.data.materials[0].src, "materials/label.stml");
  assert.deepEqual(screen.data.materials[0].attributes, { text: "Label" });
  assert.deepEqual(screen.data.materials[0].position, { x: 152, y: 87 });
  assert.deepEqual(screen.data.materials[0].size, { width: 240, height: 56 });
  assert.equal(screen.data.materials[0].rotation, 0);
  assert.equal(screen.data.materials[1].id, "label-2");
  assert.equal(screen.data.materials[1].src, "materials/label.stml");
  assert.deepEqual(screen.data.materials[1].attributes, { text: "Label" });
  assert.deepEqual(screen.data.materials[1].position, { x: 36, y: 167 });
  assert.equal(materialFiles.get("materials/label.stml").data.type, "label");
  assert.match(materialFiles.get("materials/label.stml").documentSource, /\$\{attributes\.text\}/);
  assert.deepEqual([...createdMaterialFiles], ["materials/label.stml"]);
  screen.data.materials[0].attributes.text = "Greeting";
  screen.data.materials[1].attributes.text = "Different label";
  assert.equal(screen.data.materials[0].attributes.text, "Greeting");
  assert.equal(screen.data.materials[1].attributes.text, "Different label");
  assert.deepEqual(screen.data.materials[0], {
    id: "label",
    src: "materials/label.stml",
    attributes: { text: "Greeting" },
    position: { x: 152, y: 87 },
    size: { width: 240, height: 56 },
    rotation: 0,
    layer: "foreground"
  });
  assert.deepEqual(calls.edited, [
    "materials/label.stml",
    screen.file,
    screen.file
  ]);
  assert.equal(calls.renders, 2);
  assert.deepEqual(calls.selected, [[0], [1]]);
  const { ProjectPersistence } = await import("../frontend/browser/ProjectPersistence.mjs");
  const persistence = new ProjectPersistence({
    state: {
      materialFiles,
      createdMaterialFiles
    },
    services: {}
  });
  assert.deepEqual(
    persistence.getProjectFileSaveEntry("materials/label.stml"),
    {
      path: "materials/label.stml",
      create: true,
      content: materialFiles.get("materials/label.stml").documentSource
    }
  );
});

/** Base follows normal layer behavior, including removal of its placements when deleted. */
test("treats Base as an ordinary layer and deletes layers with placements", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = {
    file: "screens/home/screen.yml",
    data: {
      layers: [{ id: "base", name: "Base" }],
      materials: [
        { id: "welcome", layer: "base" },
        { id: "background", layer: "base" }
      ]
    }
  };
  const calls = { edited: 0, rendered: 0 };
  const controller = new ScreenMaterialController({
    state: { screens: [screen], activeScreenIndex: 0 },
    services: {
      markEdited() { calls.edited += 1; },
      async renderScreen() { calls.rendered += 1; }
    }
  });

  await controller.createLayer();
  await controller.createLayer();
  assert.deepEqual(screen.data.layers, [
    { id: "layer-2", name: "Layer 2" },
    { id: "layer-1", name: "Layer 1" },
    { id: "base", name: "Base" }
  ]);
  assert.equal(screen.data.materials[0].layer, "base");
  await controller.moveLayer("layer-1", -1);
  await controller.renameLayer("layer-1", "Foreground");
  await controller.setLayerVisibility("layer-1", false);
  await controller.assignMaterialLayer(0, "layer-1");

  assert.equal(screen.data.layers[0].name, "Foreground");
  assert.equal(screen.data.layers[0].visible, false);
  assert.equal(screen.data.materials[0].layer, "layer-1");

  await controller.deleteLayer("layer-1");
  assert.deepEqual(screen.data.materials.map(({ id }) => id), ["background"]);
  assert.deepEqual(screen.data.layers, [
    { id: "layer-2", name: "Layer 2" },
    { id: "base", name: "Base" }
  ]);
  await controller.moveLayer("layer-2", 1);
  await controller.renameLayer("base", "Foundation");
  assert.deepEqual(screen.data.layers, [
    { id: "base", name: "Foundation" },
    { id: "layer-2", name: "Layer 2" }
  ]);
  await controller.assignMaterialLayer(0, "base");
  await controller.deleteLayer("base");
  assert.deepEqual(screen.data.materials, []);
  assert.deepEqual(screen.data.layers, [{ id: "layer-2", name: "Layer 2" }]);

  await assert.rejects(
    controller.deleteLayer("layer-2"),
    /At least one layer must remain/
  );
  assert.deepEqual(screen.data.layers, [{ id: "layer-2", name: "Layer 2" }]);
  assert.equal(calls.edited, 11);
  assert.equal(calls.rendered, 11);
});

test("deletes selected placements together and prunes groups emptied by the removal", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = {
    file: "screens/home/screen.yml",
    data: {
      materials: [
        {
          id: "group",
          type: "group",
          children: [{ id: "first" }, { id: "second" }]
        },
        { id: "remove" },
        { id: "keep" }
      ]
    }
  };
  const state = { screens: [screen], activeScreenIndex: 0 };
  const calls = { begun: 0, ended: 0, edited: 0, rendered: 0, removedIds: [], selections: [] };
  const controller = new ScreenMaterialController({
    state,
    services: {
      beginEditTransaction() { calls.begun += 1; },
      endEditTransaction() { calls.ended += 1; },
      removePlacementStateOverrides(_screen, ids) { calls.removedIds = ids; },
      selectInstance(path) { calls.selections.push(path); },
      markEdited() { calls.edited += 1; },
      async renderScreen() { calls.rendered += 1; }
    }
  });

  await controller.deleteMany([[0, 0], [0, 1], [1]]);

  assert.deepEqual(screen.data.materials, [{ id: "keep" }]);
  assert.deepEqual(new Set(calls.removedIds), new Set(["group", "first", "second", "remove"]));
  assert.deepEqual(calls.selections, [[]]);
  assert.equal(calls.begun, 1);
  assert.equal(calls.ended, 1);
  assert.equal(calls.edited, 1);
  assert.equal(calls.rendered, 1);
});

/** Deleting a layer removes its placements and leaves selection paths valid for survivors. */
test("deleting a layer removes its placements and keeps surviving selection valid", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = {
    file: "screens/home/screen.yml",
    data: {
      layers: [
        { id: "base", name: "Base" },
        { id: "overlay", name: "Overlay" },
        { id: "backup", name: "Backup" }
      ],
      materials: [
        { id: "removed", layer: "base" },
        { id: "overlay-item", layer: "overlay" },
        { id: "selected", layer: "base" },
        { id: "backup-item", layer: "backup" }
      ]
    }
  };
  const state = {
    screens: [screen],
    activeScreenIndex: 0,
    activeInstancePath: [1]
  };
  const selections = [];
  const controller = new ScreenMaterialController({
    state,
    services: {
      markEdited() {},
      selectInstance(path, src) {
        state.activeInstancePath = path;
        selections.push([path, src]);
      },
      async renderScreen() {}
    }
  });

  await controller.deleteLayer("base");

  assert.deepEqual(screen.data.materials.map(({ id }) => id), [
    "overlay-item", "backup-item"
  ]);
  assert.deepEqual(screen.data.layers.map(({ id }) => id), ["overlay", "backup"]);
  assert.deepEqual(state.activeInstancePath, [0]);
  assert.deepEqual(selections, [[[0], null]]);

  state.activeInstancePath = [0];
  await controller.deleteLayer("overlay");
  assert.deepEqual(screen.data.materials.map(({ id }) => id), ["backup-item"]);
  assert.deepEqual(screen.data.layers.map(({ id }) => id), ["backup"]);
  assert.deepEqual(state.activeInstancePath, []);
  assert.deepEqual(selections, [[[0], null], [[], null]]);

  await assert.rejects(
    controller.deleteLayer("backup"),
    /At least one layer must remain/
  );
  assert.deepEqual(screen.data.layers.map(({ id }) => id), ["backup"]);
  assert.deepEqual(screen.data.materials.map(({ id }) => id), ["backup-item"]);
});

/** Placement ordering changes only within the selected layer. */
test("reorders placements within their layer without changing other layers", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = {
    file: "screens/home/screen.yml",
    data: {
      layers: [{ id: "base", name: "Base" }, { id: "overlay", name: "Overlay" }],
      materials: [
        { id: "first", layer: "base" },
        { id: "other-layer", layer: "overlay" },
        { id: "second", layer: "base" },
        { id: "third", layer: "base" }
      ]
    }
  };
  const state = { screens: [screen], activeScreenIndex: 0, activeInstancePath: [0] };
  let renders = 0;
  const selections = [];
  const controller = new ScreenMaterialController({
    state,
    services: {
      markEdited() {},
      selectInstance(path) {
        state.activeInstancePath = path;
        selections.push(path);
      },
      async renderScreen() { renders += 1; }
    }
  });

  await controller.moveMaterial(0, 1);
  assert.deepEqual(screen.data.materials.map(({ id }) => id), [
    "second", "other-layer", "first", "third"
  ]);
  await controller.moveMaterial(3, -1);
  assert.deepEqual(screen.data.materials.map(({ id }) => id), [
    "second", "other-layer", "third", "first"
  ]);
  assert.equal(renders, 2);
  assert.deepEqual(selections, [[2], [3]]);
});

/** Drop position selects the new layer or placement order without losing the selected placement. */
test("reorders layers and placements by drop position while preserving placement selection", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = {
    file: "screens/home/screen.yml",
    data: {
      layers: [
        { id: "top", name: "Top" },
        { id: "middle", name: "Middle" },
        { id: "base", name: "Base" }
      ],
      materials: [
        { id: "moving", layer: "base" },
        { id: "base-target", layer: "base" },
        { id: "top-target", layer: "top" }
      ]
    }
  };
  const state = {
    screens: [screen],
    activeScreenIndex: 0,
    activeInstancePath: [0]
  };
  const selections = [];
  let renders = 0;
  const controller = new ScreenMaterialController({
    state,
    services: {
      markEdited() {},
      selectInstance(path) {
        state.activeInstancePath = path;
        selections.push(path);
      },
      async renderScreen() { renders += 1; }
    }
  });

  await controller.reorderLayer("base", "top", false);
  assert.deepEqual(screen.data.layers.map(({ id }) => id), ["base", "top", "middle"]);
  await controller.reorderLayer("base", "middle", true);
  assert.deepEqual(screen.data.layers.map(({ id }) => id), ["top", "middle", "base"]);

  await controller.reorderMaterial(0, "base-target", true);
  assert.deepEqual(screen.data.materials.map(({ id }) => id), [
    "base-target", "moving", "top-target"
  ]);
  assert.equal(screen.data.materials[1].layer, "base");
  assert.deepEqual(state.activeInstancePath, [1]);

  await controller.reorderMaterial(1, "top-target", true);
  assert.deepEqual(screen.data.materials.map(({ id }) => id), [
    "base-target", "top-target", "moving"
  ]);
  assert.equal(screen.data.materials[2].layer, "top");
  assert.deepEqual(state.activeInstancePath, [2]);
  assert.deepEqual(selections, [[1], [2]]);
  assert.equal(renders, 4);
});

/** The inspector places compact layer rows before the selected layer's placement rows. */
test("shows one-line layers above placements for the selected layer", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");

  /** Creates a DOM element with the supplied content and attributes. */
  function element(tagName, className = "", textContent = "") {
    const listeners = new Map();
    const attributes = new Map();
    const classes = new Set(className.split(/\s+/).filter(Boolean));
    const children = [];
    return {
      tagName,
      className,
      textContent,
      children,
      disabled: false,
      dataset: {},
      listeners,
      attributes,
      classList: {
        add(name) { classes.add(name); },
        toggle(name, force) {
          if (force) classes.add(name);
          else classes.delete(name);
        }
      },
      append(...nodes) { children.push(...nodes); },
      replaceChildren(...nodes) {
        children.splice(0, children.length, ...nodes);
      },
      addEventListener(type, callback) { listeners.set(type, callback); },
      setAttribute(name, value) { attributes.set(name, value); },
      getBoundingClientRect() { return { top: 0, height: 20 }; },
      scrollIntoView(options) { this.scrollOptions = options; },
      closest() { return null; }
    };
  }
  const dragCalls = [];
  const deletionMessages = [];
  const visibilityCalls = [];
  let activeStateId = "default";
  const screen = {
    id: "home",
    layers: [{ id: "overlay", name: "Overlay" }, { id: "base", name: "Base" }],
    materials: [
      { id: "title", layer: "overlay" },
      { id: "background", layer: "base" },
      { id: "footer", layer: "base" }
    ]
  };
  const renderer = new InspectorRenderer({
    state: {
      screens: [{ file: "screens/home/screen.yml", data: screen }],
      activeScreenIndex: 0,
      activeInstancePath: [2],
      activeInstancePaths: [[1], [2]]
    },
    services: {
      element,
      getActivePreviewStateId: () => activeStateId,
      isInstanceVisible: (instance) => instance.id !== "background",
      setInstanceVisible: (...args) => { visibilityCalls.push(args); },
      markEdited() {},
      renderScreen: async () => {},
      createLayer: async () => {},
      setLayerVisibility: async () => {},
      renameLayer: async () => {},
      moveLayer: async () => {},
      reorderLayer: (...args) => { dragCalls.push(["layer", ...args]); },
      deleteLayer: async (layerId) => { dragCalls.push(["delete", layerId]); },
      assignMaterialLayer: (...args) => { dragCalls.push(["assign", ...args]); },
      moveMaterial: async () => {},
      reorderMaterial: (...args) => { dragCalls.push(["material", ...args]); },
      selectInstance() {},
      confirm(message) {
        deletionMessages.push(message);
        return true;
      },
      showFatalError() {}
    }
  });
  const panel = element("div");
  renderer.renderLayersDetails(panel, screen);

  const [layerBox, placementBox] = panel.children;
  const layerList = layerBox.children[1];
  const placementList = placementBox.children[2];
  const [previousSelectedPlacement, nextSelectedPlacement] =
    placementBox.children[0].children[1].children;
  assert.equal(layerList.children.length, 2);
  assert.equal(layerList.children[1].attributes.get("aria-current"), "true");
  assert.ok(layerList.children[1].children.some((child) =>
    child.className === "layer-delete-button"
  ));
  assert.equal(placementList.children[0].dataset.materialIndex, "1");
  assert.equal(placementList.children[0].children.length, 6);
  const workflowTargetHandle = placementList.children[0].children.find((child) =>
    child.className === "workflow-target-drag-handle"
  );
  const workflowTargetTransfer = {
    setData(type, value) { this[type] = value; }
  };
  workflowTargetHandle.listeners.get("dragstart")({
    dataTransfer: workflowTargetTransfer
  });
  assert.deepEqual(
    JSON.parse(workflowTargetTransfer["application/x-specux-workflow-target"]),
    {
      kind: "placement",
      screenId: "home",
      stateId: "default",
      placementId: "background"
    }
  );
  assert.equal(previousSelectedPlacement.disabled, false);
  assert.equal(nextSelectedPlacement.disabled, false);
  assert.equal(previousSelectedPlacement.attributes.get("aria-label"), "Previous selected placement");
  assert.equal(nextSelectedPlacement.attributes.get("aria-label"), "Next selected placement");
  nextSelectedPlacement.listeners.get("click")();
  assert.deepEqual(placementList.children[0].scrollOptions, { block: "nearest" });
  nextSelectedPlacement.listeners.get("click")();
  assert.deepEqual(placementList.children[1].scrollOptions, { block: "nearest" });
  nextSelectedPlacement.listeners.get("click")();
  assert.deepEqual(placementList.children[0].scrollOptions, { block: "nearest" });
  previousSelectedPlacement.listeners.get("click")();
  assert.deepEqual(placementList.children[1].scrollOptions, { block: "nearest" });
  assert.deepEqual(renderer.state.activeInstancePath, [2]);
  assert.deepEqual(renderer.state.activeInstancePaths, [[1], [2]]);
  const footerVisibility = placementList.children[1].children
    .find((child) => child.className.startsWith("placement-visibility-toggle"));
  assert.equal(footerVisibility.textContent, "Visible");
  assert.equal(footerVisibility.disabled, false);
  footerVisibility.listeners.get("click")();
  assert.deepEqual(visibilityCalls[0].slice(1), [
    screen.materials[2],
    false,
    "default"
  ]);
  assert.ok(placementList.children[0].children.every((child) =>
    child.className !== "layer-placement-assignment"
  ));

  const layerTransfer = {
    types: ["application/x-specux-layer"],
    setData(type, value) { this[type] = value; },
    getData(type) { return this[type]; }
  };
  const layerHandle = layerList.children[1].children[0];
  layerHandle.listeners.get("dragstart")({ dataTransfer: layerTransfer });
  layerList.children[0].listeners.get("dragover")({
    dataTransfer: layerTransfer,
    clientY: 19,
    preventDefault() {}
  });
  layerList.children[0].listeners.get("drop")({
    dataTransfer: layerTransfer,
    preventDefault() {}
  });
  assert.deepEqual(dragCalls[0], ["layer", "base", "overlay", true]);

  const materialTransfer = {
    types: ["application/x-specux-material"],
    setData(type, value) { this[type] = value; },
    getData(type) { return this[type]; }
  };
  placementList.children[0].children[0].listeners.get("dragstart")({
    dataTransfer: materialTransfer
  });
  layerList.children[0].listeners.get("drop")({
    dataTransfer: materialTransfer,
    preventDefault() {}
  });
  assert.deepEqual(dragCalls[1], ["assign", 1, "overlay"]);

  placementList.children[0].children[0].listeners.get("dragstart")({
    dataTransfer: materialTransfer
  });
  placementList.children[1].listeners.get("dragover")({
    dataTransfer: materialTransfer,
    clientY: 19,
    preventDefault() {}
  });
  placementList.children[1].listeners.get("drop")({
    dataTransfer: materialTransfer,
    preventDefault() {}
  });
  assert.deepEqual(dragCalls[2], ["material", 1, "footer", true]);

  layerList.children[1].children
    .find((child) => child.className === "layer-delete-button")
    .listeners.get("click")();
  assert.deepEqual(deletionMessages, ['Delete "Base" and its 2 placements?']);
  assert.deepEqual(dragCalls[3], ["delete", "base"]);

  layerList.children[0].listeners.get("click")({ target: layerList.children[0] });
  assert.equal(layerList.children[0].attributes.get("aria-current"), "true");
  assert.equal(placementList.children[0].dataset.materialIndex, "0");
  assert.equal(previousSelectedPlacement.disabled, true);
  assert.equal(nextSelectedPlacement.disabled, true);

  screen.layers = [{ id: "base", name: "Base" }];
  const singleLayerPanel = element("div");
  renderer.renderLayersDetails(singleLayerPanel, screen);
  const singleLayerRow = singleLayerPanel.children[0].children[1].children[0];
  const singleLayerDelete = singleLayerRow.children
    .find((child) => child.className === "layer-delete-button");
  assert.equal(singleLayerDelete.disabled, true);

  activeStateId = "dialog";
  const namedStatePanel = element("div");
  renderer.renderLayersDetails(namedStatePanel, screen);
  const namedStatePlacementList = namedStatePanel.children[1].children[2];
  const namedStateVisibility = namedStatePlacementList.children[0].children
    .find((child) => child.className.startsWith("placement-visibility-toggle"));
  assert.equal(namedStateVisibility.disabled, false);
  namedStateVisibility.listeners.get("click")();
  assert.equal(visibilityCalls[1][3], "dialog");
  assert.equal(singleLayerDelete.title, "At least one layer must remain");

  activeStateId = "default";
  screen.materials = [{
    id: "group",
    type: "group",
    layer: "base",
    children: [{ id: "nested-placement" }]
  }];
  renderer.state.activeInstancePath = [0, 0];
  renderer.state.activeInstancePaths = [[0, 0]];
  const groupedPanel = element("div");
  renderer.renderLayersDetails(groupedPanel, screen);
  const groupedPlacementBox = groupedPanel.children[1];
  const groupedPlacementList = groupedPlacementBox.children[2];
  const nextGroupedPlacement = groupedPlacementBox.children[0].children[1].children[1];
  nextGroupedPlacement.listeners.get("click")();
  assert.equal(
    groupedPlacementList.children[0].children.find((child) =>
      child.className === "placement-expand-button"
    ).attributes.get("aria-expanded"),
    "true"
  );
  assert.deepEqual(groupedPlacementList.children[1].scrollOptions, { block: "nearest" });
});

/** Rebuilding the inspector preserves its independent layer and placement scroll positions. */
test("preserves placement-list scroll when rerendering the inspector", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");

  /** Creates a lightweight DOM element with recursive selector support. */
  function element(tagName, className = "", textContent = "") {
    const node = {
      tagName,
      className,
      id: "",
      textContent,
      children: [],
      scrollTop: 0,
      classList: { toggle() {} },
      append(...children) {
        this.children.push(...children);
        for (const child of children) child.parentElement = this;
      },
      replaceChildren(...children) {
        this.children = children;
        for (const child of children) child.parentElement = this;
      },
      querySelector(selector) {
        const matches = (candidate) => selector.startsWith("#")
          ? candidate.id === selector.slice(1)
          : candidate.className.split(/\s+/).includes(selector.slice(1));
        const visit = (candidate) => {
          for (const child of candidate.children) {
            if (matches(child)) return child;
            const nested = visit(child);
            if (nested) return nested;
          }
          return null;
        };
        return visit(this);
      }
    };
    return node;
  }
  const panel = element("div", "inspector-content");
  const inspector = element("aside", "inspector");
  panel.parentElement = inspector;
  const renderer = new InspectorRenderer({
    state: {
      viewingProject: false,
      viewingTheme: false,
      viewingSpec: false,
      viewingMaterialFile: false,
      viewingWorkflow: false,
      screens: [{ data: { layers: [], materials: [] } }],
      activeScreenIndex: 0,
      activeInstancePath: []
    },
    services: {
      byId: () => panel,
      element,
      getActivePreviewStateId: () => "default"
    }
  });
  renderer.renderScreenEditorDetails = (target) => {
    const details = element("section", "screen-details-panel");
    details.id = "screen-details-panel";
    details.append(
      element("div", "screen-layer-list"),
      element("div", "screen-placement-list")
    );
    target.append(details);
  };

  renderer.render();
  inspector.scrollTop = 18;
  panel.querySelector("#screen-details-panel").scrollTop = 12;
  panel.querySelector(".screen-layer-list").scrollTop = 86;
  panel.querySelector(".screen-placement-list").scrollTop = 314;
  renderer.render();

  assert.equal(inspector.scrollTop, 18);
  assert.equal(panel.querySelector("#screen-details-panel").scrollTop, 12);
  assert.equal(panel.querySelector(".screen-layer-list").scrollTop, 86);
  assert.equal(panel.querySelector(".screen-placement-list").scrollTop, 314);
});

/** Properties and States stay distinct; resetting one state change preserves sibling overrides. */
test("separates Screen properties from state controls and resets one state change", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");

  /** Creates a DOM element with the supplied content and attributes. */
  function element(tagName, className = "", textContent = "") {
    const listeners = new Map();
    const attributes = new Map();
    const children = [];
    return {
      tagName,
      className,
      textContent,
      children,
      listeners,
      attributes,
      disabled: false,
      type: "",
      append(...nodes) { children.push(...nodes); },
      replaceChildren(...nodes) { children.splice(0, children.length, ...nodes); },
      addEventListener(type, callback) { listeners.set(type, callback); },
      setAttribute(name, value) { attributes.set(name, value); }
    };
  }
  const screen = {
    file: "screens/home/screen.yml",
    data: {
      id: "home",
      name: "Home",
      description: "The home screen.",
      layers: [{ id: "base", name: "Base" }],
      materials: [{ id: "dialog-title", label: "Dialog title" }],
      "preview-states": [
        { id: "default", name: "Default" },
        { id: "dialog", name: "Dialog", description: "Show a dialog." }
      ]
    }
  };
  const override = {
    key: "placement:dialog-title:position",
    kind: "placement",
    placementId: "dialog-title",
    property: "position",
    value: { x: 20, y: 30 }
  };
  const resetCalls = [];
  const editedFiles = [];
  const renderedScreens = [];
  const editableFields = [];
  const switchedStates = [];
  let addedStates = 0;
  const deletedStates = [];
  let activeStateId = "dialog";
  let renderer;
  const panel = element("div");
  renderer = new InspectorRenderer({
    state: { screens: [screen], activeScreenIndex: 0 },
    services: {
      element,
      getActivePreviewStateId: () => activeStateId,
      getScreenPreviewStates: (data) => data["preview-states"],
      appendEditableField(...args) { editableFields.push(args); },
      listPreviewStateOverrides: (_screen, stateId) =>
        stateId === "default" ? [] : [override],
      getElementLabel: (placement) => placement.label,
      renderInspector() {
        panel.replaceChildren();
        renderer.renderScreenStatesDetails(panel, screen.data);
      },
      resetPreviewStateOverride: (...args) => { resetCalls.push(args); },
      markEdited: (file) => editedFiles.push(file),
      renderScreen: async (...args) => { renderedScreens.push(args); },
      renderNavigation() {},
      refreshActiveView() {},
      switchPreviewState: async (stateId) => {
        activeStateId = stateId;
        switchedStates.push(stateId);
      },
      addPreviewState: async () => { addedStates += 1; },
      deletePreviewState: async (stateId) => { deletedStates.push(stateId); },
      renamePreviewState() {},
      describePreviewState() {},
      showFatalError(error) { throw error; }
    }
  });

  renderer.renderScreenProperties(panel, screen.data);

  /** Finds the Element instance represented by a selected path. */
  const findElement = (node, predicate) => {
    if (predicate(node)) return node;
    for (const child of node.children || []) {
      const match = findElement(child, predicate);
      if (match) return match;
    }
    return null;
  };
  assert.deepEqual(editableFields.slice(0, 2).map((field) => field.slice(1, 3)), [
    ["Name", "Dialog"],
    ["Description", "Show a dialog."]
  ]);
  panel.replaceChildren();
  renderer.renderScreenStatesDetails(panel, screen.data);
  assert.equal(panel.children[0].className, "section-title");
  assert.equal(panel.children[0].textContent, "SCREEN STATE");
  const select = findElement(panel, (node) =>
    node.className === "preview-state-override-select"
  );
  assert.equal(select.textContent, "Placement · Dialog title · Position");
  select.listeners.get("click")();

  const reset = findElement(panel, (node) =>
    node.attributes.get("aria-label") === "Reset selected change"
  );
  assert.equal(reset.disabled, false);
  reset.listeners.get("click")();
  await Promise.resolve();

  assert.equal(resetCalls.length, 1);
  assert.equal(resetCalls[0][0], screen);
  assert.equal(resetCalls[0][1], "dialog");
  assert.equal(resetCalls[0][2], override);
  assert.deepEqual(editedFiles, [screen.file]);
  assert.deepEqual(renderedScreens, [[0, { previewStateSelected: true }]]);
  const createState = findElement(panel, (node) =>
    node.attributes.get("aria-label") === "Create Screen State"
  );
  const deleteState = findElement(panel, (node) =>
    node.attributes.get("aria-label") === "Delete selected Screen State"
  );
  assert.equal(deleteState.disabled, false);
  await createState.listeners.get("click")();
  await deleteState.listeners.get("click")();

  activeStateId = "default";
  panel.replaceChildren();
  renderer.renderScreenProperties(panel, screen.data);
  assert.deepEqual(editableFields.slice(-2).map((field) => field.slice(1, 3)), [
    ["Name", "Home"],
    ["Description", "The home screen."]
  ]);
  panel.replaceChildren();
  renderer.renderScreenStatesDetails(panel, screen.data);
  const stateList = findElement(panel, (node) => node.className === "screen-state-list");
  assert.equal(stateList.children[0].children[0].textContent, "Default");
  assert.equal(stateList.children[0].children.length, 1);
  assert.equal(stateList.children[1].children.length, 1);
  assert.equal(stateList.children.some((row) =>
    row.children.some((child) => child.className === "workflow-target-drag-handle")
  ), false);
  const defaultDeleteState = findElement(panel, (node) =>
    node.attributes.get("aria-label") === "Delete selected Screen State"
  );
  assert.equal(defaultDeleteState.disabled, true);
  await stateList.children[0].children[0].listeners.get("click")();
  assert.deepEqual(switchedStates, ["default"]);
  assert.equal(addedStates, 1);
  assert.deepEqual(deletedStates, ["dialog"]);
});

/** Multiple placements reference one Material source but maintain independent transforms. */
test("reuses one Material file with independent placement transforms", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = { id: "home", file: "screens/home/screen.yml", data: { materials: [] } };
  const definition = {
    id: "notice",
    file: "materials/notice.stml",
    data: {
      id: "notice",
      name: "Label",
      type: "label",
      attributes: { text: { type: "string", default: "Notice", overridable: true } }
    },
    html: '<div>${attributes.text}</div>'
  };
  const calls = { renders: 0 };
  const controller = new ScreenMaterialController({
    state: {
      screens: [screen],
      activeScreenIndex: 0,
      materialFiles: new Map([[definition.file, definition]])
    },
    services: {
      markEdited() {},
      renderNavigation() {},
      async renderScreen() { calls.renders += 1; },
      selectInstance() {}
    }
  });

  await controller.addFromFile(definition.file, { x: 30, y: 40 });
  await controller.addFromFile(definition.file, { x: 90, y: 120 });

  assert.deepEqual(screen.data.materials, [
    {
      id: "notice",
      src: "materials/notice.stml",
      attributes: { text: "Notice" },
      position: { x: 30, y: 40 },
      size: { width: 240, height: 56 },
      rotation: 0,
      layer: "base"
    },
    {
      id: "notice-2",
      src: "materials/notice.stml",
      attributes: { text: "Notice" },
      position: { x: 90, y: 120 },
      size: { width: 240, height: 56 },
      rotation: 0,
      layer: "base"
    }
  ]);
  assert.equal(calls.renders, 2);
});

test("adds a selector Material at the visible canvas center with default geometry", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const screen = { id: "home", file: "screens/home/screen.yml", data: { materials: [] } };
  const definition = {
    id: "action",
    file: "materials/action.stml",
    data: { id: "action", name: "Action", type: "button" },
    html: "<button>Continue</button>"
  };
  const requestedSizes = [];
  const controller = new ScreenMaterialController({
    state: {
      screens: [screen],
      activeScreenIndex: 0,
      materialFiles: new Map([[definition.file, definition]])
    },
    services: {
      markEdited() {},
      async renderScreen() {},
      selectInstance() {},
      getVisibleCanvasPlacementPosition(size) {
        requestedSizes.push(size);
        return { x: 120, y: 80 };
      }
    }
  });

  await controller.addFromFile(definition.file);

  assert.deepEqual(requestedSizes, [{ width: 160, height: 48 }]);
  assert.deepEqual(screen.data.materials[0], {
    id: "action",
    src: "materials/action.stml",
    position: { x: 120, y: 80 },
    size: { width: 160, height: 48 },
    rotation: 0,
    layer: "base"
  });
});

/** New placements receive the expected default dimensions for their Material kind. */
test("places each supported Material kind with its own default dimensions", async () => {
  const { ScreenMaterialController } = await import("../frontend/browser/ScreenMaterialController.mjs");
  const expectedSizes = {
    label: { width: 240, height: 56 },
    button: { width: 160, height: 48 },
    surface: { width: 240, height: 120 },
    avatar: { width: 48, height: 48 },
    "navigation-item": { width: 160, height: 40 },
    "text-field": { width: 280, height: 48 },
    progress: { width: 240, height: 24 },
    divider: { width: 120, height: 24 },
    checkbox: { width: 24, height: 24 }
  };

  for (const [type, size] of Object.entries(expectedSizes)) {
    const screen = { id: "home", file: "screens/home/screen.yml", data: { materials: [] } };
    const definition = {
      id: type,
      file: `materials/${type}.stml`,
      data: { id: type, name: type, type },
      html: "<div></div>"
    };
    const controller = new ScreenMaterialController({
      state: {
        screens: [screen],
        activeScreenIndex: 0,
        materialFiles: new Map([[definition.file, definition]])
      },
      services: {
        markEdited() {},
        async renderScreen() {},
        selectInstance() {}
      }
    });

    await controller.addFromFile(definition.file, { x: 10, y: 20 });
    assert.deepEqual(screen.data.materials[0].size, size, type);
  }
});

/** Checks that the preview output reflects the supplied project and selection data. */
test("renders Label and Button instances with their placement-specific text", async () => {
  const { ScreenMaterialRenderer } = await import("../frontend/browser/ScreenMaterialRenderer.mjs");
  const calls = [];
  const materialFiles = new Map([
    ["materials/title.stml", {
      id: "title",
      data: {
        id: "label",
        name: "Label",
        type: "label",
        attributes: { text: { type: "string", overridable: true } }
      },
      base: new URL("http://localhost/specux/materials/"),
      html: '<div class="material-visual material-visual-label">${attributes.text}</div>'
    }],
    ["materials/continue.stml", {
      id: "continue",
      data: {
        id: "continue",
        name: "Button",
        type: "button",
        attributes: { text: { type: "string", overridable: true } }
      },
      base: new URL("http://localhost/specux/materials/"),
      html: '<div class="material-visual material-visual-button">${attributes.text}</div>'
    }]
  ]);
  const renderer = new ScreenMaterialRenderer({
    state: { activeInstancePath: [], materialFiles },
    services: {
      document: { createElement },
      sameInstancePath: () => false,
      selectInstance(path) { calls.push(path); },
      templateMarkupRenderer: {
        mount(host, html, base, instance) {
          const visual = createElement("div");
          visual.className = html.includes("button") ?
            "material-visual material-visual-button" : "material-visual material-visual-label";
          visual.textContent = instance.attributes.text;
          host.append(visual);
        }
      }
    }
  });

  const text = renderer.render(
    { id: "title", src: "materials/title.stml", attributes: { text: "Hello" } },
    0
  );
  const button = renderer.render(
    { id: "continue", src: "materials/continue.stml", attributes: { text: "Continue" } },
    1
  );

  assert.equal(text.className, "material-instance");
  assert.equal(text.children[0].className, "material-visual material-visual-label");
  assert.equal(text.children[0].textContent, "Hello");
  assert.equal(button.children[0].className, "material-visual material-visual-button");
  assert.equal(button.children[0].textContent, "Continue");
  assert.equal(button.children[0].tagName, "div");
  text.listeners.get("click")();
  button.listeners.get("click")();
  assert.deepEqual(calls, [[0], [1]]);
});

/** Checks that selection and preview state remain consistent through the interaction. */
test("keeps the active Material highlighted without selection interactions in workflow preview", async () => {
  const { ScreenMaterialRenderer } = await import("../frontend/browser/ScreenMaterialRenderer.mjs");
  const materialFiles = new Map([
    ["materials/title.stml", {
      id: "title",
      data: { id: "label", name: "Label", type: "label" },
      base: new URL("http://localhost/specux/materials/"),
      html: '<div class="material-visual">${attributes.text}</div>'
    }]
  ]);
  const renderer = new ScreenMaterialRenderer({
    state: {
      isRenderOnly: false,
      viewingWorkflow: true,
      activeInstancePath: [0],
      materialFiles
    },
    services: {
      document: { createElement },
      sameInstancePath: () => true,
      selectInstance() {
        assert.fail("workflow preview must not select Materials");
      },
      templateMarkupRenderer: {
        mount(host) { host.append(createElement("div")); }
      }
    }
  });

  const host = renderer.render(
    { id: "page-title", src: "materials/title.stml", attributes: { text: "Welcome" } },
    0
  );

  assert.ok(host.classList.values.has("selected"));
  assert.equal(host.tabIndex, undefined);
  assert.equal(host.listeners.has("click"), false);
  assert.equal(host.listeners.has("keydown"), false);
});
