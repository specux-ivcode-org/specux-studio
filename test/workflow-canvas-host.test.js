const assert = require("node:assert/strict");
const test = require("node:test");
const { WorkflowEditor } = require("../frontend/browser/WorkflowEditor.mjs");

function createElement(tagName, classNames = [], attributes = {}, parentElement = null) {
  const classes = new Set(classNames);
  return {
    tagName,
    nodeType: 1,
    parentElement,
    insideCanvas: true,
    classList: { contains: (name) => classes.has(name) },
    getAttribute: (name) => attributes[name] || null,
    matches(selector) {
      return selector.split(",").some((part) => {
        const value = part.trim();
        const tag = value.match(/^[a-z][\w-]*/i)?.[0];
        const requiredClasses = [...value.matchAll(/\.([\w-]+)/g)]
          .map((match) => match[1]);
        return (!tag || tagName === tag) &&
          requiredClasses.every((name) => classes.has(name));
      });
    },
    closest(selector) {
      for (let element = this; element; element = element.parentElement) {
        if (element.matches(selector)) return element;
      }
      return null;
    }
  };
}

function createHost(documentObject) {
  const contentElement = { tagName: "svg", insideCanvas: true };
  const listeners = [];
  const hostElement = {
    ownerDocument: documentObject,
    contentElement,
    listeners,
    querySelector: (selector) => selector === "svg" ? contentElement : null,
    contains: (element) => element === hostElement || element?.insideCanvas === true,
    getBoundingClientRect: () => ({ left: 1, top: 2, right: 301, bottom: 202 }),
    addEventListener(type, handler, capture) {
      listeners.push({ type, handler, capture });
    },
    removeEventListener(type, handler, capture) {
      const index = listeners.findIndex((entry) =>
        entry.type === type && entry.handler === handler && entry.capture === capture
      );
      if (index >= 0) listeners.splice(index, 1);
    }
  };
  return hostElement;
}

function createEditor(hostElement, documentObject) {
  const editor = Object.create(WorkflowEditor.prototype);
  editor.services = {
    byId: (id) => id === "workflow-diagram" ? hostElement : null,
    document: documentObject
  };
  editor.state = { selectedWorkflowNodeId: "selected-node" };
  editor.selectedWorkflowEdgeId = "selected-edge";
  return editor;
}

test("exposes Workflow DOM, scoped hit testing, and removable host pointer hooks", () => {
  const inside = { insideCanvas: true };
  const outside = { insideCanvas: false };
  const documentObject = {
    elementsFromPoint: () => [inside, outside]
  };
  const hostElement = createHost(documentObject);
  const editor = createEditor(hostElement, documentObject);
  const domContext = editor.getDomContext();
  const hitContext = editor.getHitTestContextAtPoint(20, 30);
  const handlers = {
    pointerdown() {},
    pointermove() {},
    pointerleave() {}
  };
  const unsubscribe = editor.bindHostPointerEvents(handlers);

  assert.equal(domContext.hostElement, hostElement);
  assert.equal(domContext.contentElement, hostElement.contentElement);
  assert.equal(hitContext.hostElement, hostElement);
  assert.equal(hitContext.contentElement, hostElement.contentElement);
  assert.deepEqual(hitContext.bounds, { left: 1, top: 2, right: 301, bottom: 202 });
  assert.deepEqual(hitContext.targets, [inside]);
  assert.deepEqual(hostElement.listeners.map(({ type, capture }) => [type, capture]), [
    ["pointerdown", true],
    ["pointermove", false],
    ["pointerleave", false]
  ]);

  unsubscribe();
  assert.deepEqual(hostElement.listeners, []);
});

test("provides clicked node, badge, edge, selection, and background context", () => {
  const documentObject = { elementsFromPoint: () => [] };
  const hostElement = createHost(documentObject);
  const editor = createEditor(hostElement, documentObject);
  const node = createElement("g", ["node"], { "data-id": "step" });
  const badge = createElement("g", ["workflow-node-spec-badge"], {}, node);
  const badgeText = createElement("text", [], {}, badge);
  const edge = createElement(
    "path",
    ["flowchart-link"],
    { "data-workflow-edge-id": "edge-3" }
  );

  const nodeContext = editor.getCanvasClickContext({
    target: badgeText,
    clientX: 34,
    clientY: 56
  });
  assert.equal(nodeContext.target.kind, "node");
  assert.equal(nodeContext.target.element, badge);
  assert.equal(nodeContext.target.nodeId, "step");
  assert.equal(nodeContext.target.edgeId, null);
  assert.equal(nodeContext.target.badge, "spec");
  assert.deepEqual(nodeContext.selection, {
    nodeId: "selected-node",
    edgeId: "selected-edge"
  });
  assert.deepEqual(nodeContext.pointer, { clientX: 34, clientY: 56 });
  assert.equal(nodeContext.dom.hostElement, hostElement);
  assert.equal(nodeContext.dom.contentElement, hostElement.contentElement);

  const edgeContext = editor.getCanvasClickContext({
    target: edge,
    clientX: 90,
    clientY: 100
  });
  assert.equal(edgeContext.target.kind, "edge");
  assert.equal(edgeContext.target.element, edge);
  assert.equal(edgeContext.target.edgeId, "edge-3");

  const backgroundContext = editor.getCanvasClickContext({
    target: hostElement,
    clientX: 10,
    clientY: 20
  });
  assert.equal(backgroundContext.target.kind, "background");
  assert.equal(backgroundContext.target.element, null);
});

test("notifies the host about canvas clicks in the capture phase", () => {
  const documentListeners = [];
  const documentObject = {
    addEventListener(type) { documentListeners.push(type); },
    elementsFromPoint: () => []
  };
  const hostElement = createHost(documentObject);
  const contexts = [];
  new WorkflowEditor({
    state: { selectedWorkflowNodeId: "start" },
    services: {
      byId: (id) => id === "workflow-diagram" ? hostElement : null,
      onWorkflowCanvasClick: (context) => contexts.push(context)
    }
  });

  assert.deepEqual(documentListeners, []);
  const clickListener = hostElement.listeners.find(({ type, capture }) =>
    type === "click" && capture === true
  );
  assert.ok(clickListener);
  const event = { target: hostElement, clientX: 12, clientY: 24 };
  clickListener.handler(event);

  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].event, event);
  assert.equal(contexts[0].target.kind, "background");
  assert.equal(contexts[0].selection.nodeId, "start");
});
