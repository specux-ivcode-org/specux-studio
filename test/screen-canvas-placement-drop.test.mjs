import assert from "node:assert/strict";
import test from "node:test";
import { ScreenCanvasPlacementDropController } from
  "../frontend/browser/ScreenCanvasPlacementDropController.mjs";

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      const callbacks = listeners.get(type) || [];
      callbacks.push(listener);
      listeners.set(type, callbacks);
    },
    dispatch(type, event) {
      for (const listener of listeners.get(type) || []) listener(event);
    }
  };
}

function createController() {
  const documentObject = createEventTarget();
  documentObject.createElement = () => ({
    style: {},
    setAttribute(name, value) {
      this[name] = value;
    },
    hidden: false,
    isConnected: false
  });
  const preview = createEventTarget();
  preview.append = (element) => {
    element.isConnected = true;
  };
  const source = createEventTarget();
  const drops = [];
  const controller = new ScreenCanvasPlacementDropController({
    documentObject,
    preview,
    getDropGeometry(clientX, clientY, size) {
      return {
        inside: clientX >= 0 && clientX <= 100 && clientY >= 0 && clientY <= 100,
        position: { x: clientX - size.width / 2, y: clientY - size.height / 2 },
        outline: {
          left: clientX - size.width / 2,
          top: clientY - size.height / 2,
          width: size.width,
          height: size.height
        }
      };
    },
    onDrop: (placement) => drops.push(placement)
  });
  controller.bind(source, () => ({ width: 240, height: 96 }));
  return { controller, documentObject, drops, source };
}

test("Button drag previews configured dimensions and places on pointer release in the canvas", () => {
  const { controller, documentObject, drops, source } = createController();
  source.dispatch("pointerdown", {
    button: 0,
    pointerId: 7,
    clientX: -20,
    clientY: 10
  });
  documentObject.dispatch("pointermove", {
    pointerId: 8,
    clientX: 50,
    clientY: 60
  });
  assert.equal(controller.outline.hidden, true);

  documentObject.dispatch("pointermove", {
    pointerId: 7,
    clientX: 50,
    clientY: 60
  });
  assert.equal(controller.outline.hidden, false);
  assert.equal(controller.outline.style.width, "240px");
  assert.equal(controller.outline.style.height, "96px");

  documentObject.dispatch("pointerup", {
    pointerId: 7,
    clientX: 60,
    clientY: 70
  });
  assert.deepEqual(drops, [{
    size: { width: 240, height: 96 },
    position: { x: -60, y: 22 }
  }]);
  assert.equal(controller.outline.hidden, true);
});

test("Button drag does not place when released outside the canvas or canceled", () => {
  const { controller, documentObject, drops, source } = createController();
  source.dispatch("pointerdown", {
    button: 0,
    pointerId: 2,
    clientX: -20,
    clientY: 10
  });
  documentObject.dispatch("pointermove", { pointerId: 2, clientX: 50, clientY: 50 });
  documentObject.dispatch("pointerup", { pointerId: 2, clientX: 101, clientY: 50 });
  assert.equal(drops.length, 0);

  source.dispatch("pointerdown", {
    button: 0,
    pointerId: 3,
    clientX: -20,
    clientY: 10
  });
  documentObject.dispatch("pointermove", { pointerId: 3, clientX: 50, clientY: 50 });
  documentObject.dispatch("pointercancel", { pointerId: 3 });
  assert.equal(controller.outline.hidden, true);
  assert.equal(drops.length, 0);
});
