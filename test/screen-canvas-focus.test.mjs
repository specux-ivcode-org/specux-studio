import assert from "node:assert/strict";
import test from "node:test";
import { applyScreenCanvasFocus } from "../frontend/browser/ScreenCanvasFocus.mjs";

function createInstance(path, bounds, children = []) {
  const classes = new Set(["material-instance"]);
  const styles = new Map();
  return {
    children,
    dataset: { instancePath: JSON.stringify(path) },
    classList: {
      add: (name) => classes.add(name),
      contains: (name) => classes.has(name),
      remove: (name) => classes.delete(name)
    },
    style: {
      removeProperty: (name) => styles.delete(name),
      setProperty: (name, value) => styles.set(name, value),
      getPropertyValue: (name) => styles.get(name) || ""
    },
    getBoundingClientRect: () => bounds
  };
}

test("focus blur keeps selected placements and their ancestors and descendants clear", () => {
  const selected = createInstance([0, 0], { left: 10, top: 10, right: 40, bottom: 40 });
  const sibling = createInstance([0, 1], { left: 50, top: 10, right: 90, bottom: 40 });
  const group = createInstance(
    [0],
    { left: 0, top: 0, right: 100, bottom: 100 },
    [selected, sibling]
  );
  const unrelated = createInstance([1], { left: 200, top: 0, right: 300, bottom: 100 });
  const root = { children: [group, unrelated] };
  const selectedPaths = [[0, 0]];

  applyScreenCanvasFocus(root, selectedPaths);

  assert.equal(selected.style.getPropertyValue("filter"), "");
  assert.equal(group.style.getPropertyValue("filter"), "");
  assert.equal(sibling.style.getPropertyValue("filter"), "blur(1.5px)");
  assert.equal(unrelated.classList.contains("workbench-focus-dimmed"), true);

  applyScreenCanvasFocus(root, selectedPaths, false);
  assert.equal(sibling.style.getPropertyValue("filter"), "");
  assert.equal(unrelated.classList.contains("workbench-focus-dimmed"), false);
  assert.deepEqual(selectedPaths, [[0, 0]]);
  applyScreenCanvasFocus(root, selectedPaths, true);
  assert.equal(sibling.style.getPropertyValue("filter"), "blur(1.5px)");
});

test("focus blur keeps selected containers and nested contents clear, and clears with no selection", () => {
  const child = createInstance([0, 0], { left: 10, top: 10, right: 40, bottom: 40 });
  const selectedGroup = createInstance(
    [0],
    { left: 0, top: 0, right: 100, bottom: 100 },
    [child]
  );
  const unrelated = createInstance([1], { left: 200, top: 0, right: 300, bottom: 100 });
  const root = { children: [selectedGroup, unrelated] };

  applyScreenCanvasFocus(root, [[0]]);
  assert.equal(selectedGroup.style.getPropertyValue("filter"), "");
  assert.equal(child.style.getPropertyValue("filter"), "");
  assert.equal(unrelated.style.getPropertyValue("filter"), "blur(1.5px)");

  applyScreenCanvasFocus(root, []);
  assert.equal(unrelated.style.getPropertyValue("filter"), "");
});
