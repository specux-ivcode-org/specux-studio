export const SCREEN_CANVAS_VIEW_MODES = Object.freeze({
  screen: Object.freeze({
    viewingMaterialFile: false,
    viewingWorkflow: false
  }),
  material: Object.freeze({
    viewingMaterialFile: true,
    viewingWorkflow: false
  }),
  workflow: Object.freeze({
    viewingMaterialFile: false,
    viewingWorkflow: true
  })
});

/** Applies one canonical Screen canvas view mode and clears competing modes. */
export function applyScreenCanvasViewMode(state, viewMode) {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    throw new TypeError("Screen canvas view state must be an object.");
  }
  if (!Object.hasOwn(SCREEN_CANVAS_VIEW_MODES, viewMode)) {
    throw new RangeError(`Unknown Screen canvas view mode "${viewMode}".`);
  }
  Object.assign(state, SCREEN_CANVAS_VIEW_MODES[viewMode]);
  return SCREEN_CANVAS_VIEW_MODES[viewMode];
}
