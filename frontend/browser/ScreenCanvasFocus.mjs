/** Applies focus blur to unrelated placement branches in a Screen canvas. */
export function applyScreenCanvasFocus(root, focusPaths, enabled = true) {
  const instances = [];
  collectInstances(root, null, instances);
  for (const { element } of instances) clearFocus(element);
  const focus = createFocusContext(focusPaths, enabled, instances);
  if (!focus) return;

  const dimmedBranches = new Set();
  for (const { element, parentInstance } of instances) {
    if (isFocusInstance(element, focus) ||
        isInsideFocusArea(element, focus.targets) ||
        (parentInstance && dimmedBranches.has(parentInstance))) continue;
    markFocusDimmed(element, dimmedBranches);
  }
}

function createFocusContext(focusPaths, enabled, instances) {
  const paths = Array.isArray(focusPaths?.[0])
    ? focusPaths
    : Array.isArray(focusPaths) && focusPaths.length
      ? [focusPaths]
      : [];
  if (!enabled || !paths.length) return null;

  const focusPathSet = new Set(paths.map((path) => JSON.stringify(path)));
  const focusPrefixes = paths.map((path) => JSON.stringify(path).slice(0, -1));
  const ancestorPaths = new Set();
  for (const path of paths) {
    for (let length = 1; length < path.length; length += 1) {
      ancestorPaths.add(JSON.stringify(path.slice(0, length)));
    }
  }
  const targets = paths.map((path) => {
    const focusPath = JSON.stringify(path);
    return instances.find(({ element }) => element.dataset.instancePath === focusPath)?.element;
  }).filter(Boolean);
  return { focusPathSet, focusPrefixes, ancestorPaths, targets };
}

function isFocusInstance(element, focus) {
  const path = element.dataset.instancePath;
  return focus.focusPathSet.has(path) || focus.ancestorPaths.has(path) ||
    focus.focusPrefixes.some((prefix) => path?.startsWith(`${prefix},`));
}

function collectInstances(root, parentInstance, instances) {
  for (const element of root?.children || []) {
    const isInstance = element.classList?.contains("material-instance") === true ||
      element.classList?.contains("material-group") === true;
    if (isInstance) instances.push({ element, parentInstance });
    const nextParent = isInstance ? element : parentInstance;
    if (element.shadowRoot) collectInstances(element.shadowRoot, nextParent, instances);
    collectInstances(element, nextParent, instances);
  }
}

function clearFocus(element) {
  element.classList.remove("workbench-focus-dimmed");
  element.style.removeProperty("filter");
  element.style.removeProperty("transition");
}

function markFocusDimmed(element, dimmedBranches) {
  element.classList.add("workbench-focus-dimmed");
  element.style.setProperty("filter", "blur(1.5px)");
  element.style.setProperty("transition", "filter 180ms ease");
  dimmedBranches.add(element);
}

function isInsideFocusArea(element, focusTargets) {
  const bounds = element.getBoundingClientRect?.();
  if (!bounds) return false;
  return focusTargets.some((target) => {
    const focusBounds = target.getBoundingClientRect?.();
    return focusBounds && bounds.left >= focusBounds.left && bounds.top >= focusBounds.top &&
      bounds.right <= focusBounds.right && bounds.bottom <= focusBounds.bottom;
  });
}
