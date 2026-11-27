/** Applies a placement selection operation and returns the resulting canvas paths. */
export function updateScreenCanvasSelection(currentPaths, path, options = {}) {
  const selectionPath = Array.isArray(path) ? path : [];
  let activeInstancePaths;

  if (Array.isArray(options.paths)) {
    activeInstancePaths = options.paths
      .filter((candidate) => Array.isArray(candidate) && candidate.length)
      .map((candidate) => [...candidate]);
  } else if (options.toggle && selectionPath.length) {
    activeInstancePaths = (Array.isArray(currentPaths) ? currentPaths : [])
      .map((candidate) => [...candidate]);
    const existingIndex = activeInstancePaths.findIndex((candidate) =>
      samePath(candidate, selectionPath)
    );
    if (existingIndex >= 0) activeInstancePaths.splice(existingIndex, 1);
    else activeInstancePaths.push([...selectionPath]);
  } else {
    activeInstancePaths = selectionPath.length ? [[...selectionPath]] : [];
  }

  return {
    activeInstancePath: [...(activeInstancePaths.at(-1) || [])],
    activeInstancePaths
  };
}

/** Applies selected classes to placement hosts and returns the last selected host. */
export function applyScreenCanvasSelection(root, paths) {
  const selectedPaths = new Set((Array.isArray(paths) ? paths : [])
    .map((path) => JSON.stringify(path)));
  let selectedNode = null;
  for (const node of root.querySelectorAll(".material-instance")) {
    const selected = selectedPaths.has(node.dataset.instancePath);
    node.classList.toggle("selected", selected);
    if (selected) selectedNode = node;
  }
  return selectedNode;
}

/** Compares two placement paths. */
function samePath(left, right) {
  return left.length === right.length && left.every((part, index) => part === right[index]);
}
