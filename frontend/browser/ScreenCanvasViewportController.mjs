const CANVAS_ZOOM_CONTROL_SETS = [
  ["screen-canvas-zoom-out", "screen-canvas-zoom-reset", "screen-canvas-zoom-in"],
  ["spec-canvas-zoom-out", "spec-canvas-zoom-reset", "spec-canvas-zoom-in"]
];
const CANVAS_GRID_TOGGLE_IDS = ["screen-canvas-grid-toggle", "spec-canvas-grid-toggle"];
const CANVAS_FIT_BUTTON_IDS = ["screen-canvas-fit-view"];

const MINIMUM_ZOOM = 0.25;
const MAXIMUM_ZOOM = 2;
const DEFAULT_FIT_MAXIMUM_ZOOM = 1.25;
const ZOOM_STEP = 0.1;
const PAN_START_THRESHOLD = 3;

/** Returns the pan offset that keeps a viewport point fixed while zooming. */
export function getZoomAnchoredPan(pan, oldZoom, newZoom, anchor) {
  const ratio = newZoom / oldZoom;
  return {
    x: anchor.x - (anchor.x - pan.x) * ratio,
    y: anchor.y - (anchor.y - pan.y) * ratio
  };
}

/** Provides CAD-style pan and zoom controls for the Screen canvas viewport. */
export class ScreenCanvasViewportController {
  /** Stores browser collaborators and initializes the camera at the origin. */
  constructor({
    documentObject,
    windowObject,
    renderRulers,
    onPanModifierChange,
    isRenderOnly = false
  }) {
    this.document = documentObject;
    this.window = windowObject;
    this.renderRulers = renderRulers;
    this.onPanModifierChange = onPanModifierChange;
    this.isRenderOnly = isRenderOnly;
    this.preview = documentObject.getElementById("screen-preview");
    this.main = documentObject.getElementById("main");
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.spacePressed = false;
    this.selectionSuspendedForPanModifier = false;
    this.panToolActive = false;
    this.activePointer = null;
    this.pendingPanPointer = null;
    this.centerAnimationTimer = null;
    this.centerAnimationFrame = null;
  }

  /** Binds pointer, wheel, and toolbar interactions for the canvas camera. */
  bind() {
    if (this.isRenderOnly || !this.preview) return;

    // Let users pan with the middle button, the selected Pan mode, or Space+left-drag.
    this.preview.addEventListener("pointerdown", (event) => this.startPan(event), true);
    this.document.addEventListener("pointermove", (event) => this.movePan(event), true);
    this.document.addEventListener("pointerup", (event) => this.endPan(event), true);
    this.document.addEventListener("pointercancel", (event) => this.handlePointerCancel(event), true);
    this.document.addEventListener("mouseup", (event) => this.endMousePan(event), true);
    this.preview.addEventListener("dragstart", (event) => this.preventNativeDrag(event), true);

    // Zoom around the pointer so the location under the cursor stays fixed.
    this.preview.addEventListener("wheel", (event) => this.handleWheel(event), { passive: false });

    this.window.addEventListener("blur", () => this.clearActivePan());

    // Keep toolbar zoom controls synchronized with camera changes.
    this.bindZoomControls();
    this.applyCamera();
  }

  /** Registers zoom buttons and restores the default camera when reset is selected. */
  bindZoomControls() {
    for (const [zoomOutId, zoomResetId, zoomInId] of CANVAS_ZOOM_CONTROL_SETS) {
      this.document.getElementById(zoomOutId)?.addEventListener("click", () =>
        this.setZoom(this.zoom - ZOOM_STEP)
      );
      this.document.getElementById(zoomInId)?.addEventListener("click", () =>
        this.setZoom(this.zoom + ZOOM_STEP)
      );
      this.document.getElementById(zoomResetId)?.addEventListener("click", () =>
        this.resetCamera()
      );
    }
    for (const id of CANVAS_FIT_BUTTON_IDS) {
      this.document.getElementById(id)?.addEventListener("click", () => this.fitAll());
    }
    this.bindGridToggle();
    this.updateZoomControls();
  }

  /** Toggles the visual Screen grid without changing placement behavior. */
  bindGridToggle() {
    if (!this.preview || !this.main) return;
    this.main.classList.add("screen-grid-visible");
    const gridToggles = CANVAS_GRID_TOGGLE_IDS
      .map((id) => this.document.getElementById(id))
      .filter(Boolean);
    for (const gridToggle of gridToggles) {
      gridToggle.addEventListener("click", () => this.toggleGrid());
    }
    this.updateGridToggleControls(gridToggles);
  }

  /** Enables or disables explicit left-drag panning from the canvas tools. */
  setPanToolActive(isActive) {
    this.panToolActive = Boolean(isActive);
    this.updatePanReadyClass();
  }

  /** Keeps the grab cursor active while either Space or the Pan tool is selected. */
  updatePanReadyClass() {
    this.preview?.classList.toggle("pan-ready", this.spacePressed || this.panToolActive);
  }

  /** Toggles the Screen grid and synchronizes every available grid control. */
  toggleGrid() {
    const isVisible = this.main.classList.toggle("screen-grid-visible");
    const gridToggles = CANVAS_GRID_TOGGLE_IDS
      .map((id) => this.document.getElementById(id))
      .filter(Boolean);
    this.updateGridToggleControls(gridToggles, isVisible);
  }

  /** Updates grid toggle accessibility state and action hints. */
  updateGridToggleControls(gridToggles, isVisible = this.main.classList.contains("screen-grid-visible")) {
    for (const gridToggle of gridToggles) {
      gridToggle.setAttribute("aria-pressed", String(isVisible));
      gridToggle.title = `${isVisible ? "Hide" : "Show"} Screen grid`;
    }
  }

  /** Starts a pan gesture for supported buttons without intercepting placement interactions. */
  startPan(event) {
    if (!this.isViewportActive() || this.isAnnotationModeActive()) return;
    if (!this.isSupportedPanGesture(event) || !this.canStartPanFromTarget(event)) return;

    const pointer = {
      id: event.pointerId,
      pointerType: event.pointerType || "mouse",
      button: event.button,
      x: event.clientX,
      y: event.clientY
    };
    if (event.button !== 1 && this.shouldDeferLeftPan()) {
      this.pendingPanPointer = pointer;
      return;
    }

    this.beginPan(event, pointer);
  }

  /** Checks whether the pointer button and current tools permit panning. */
  isSupportedPanGesture(event) {
    return event.button === 1 || this.usesLeftButtonPan(event);
  }

  /** Keeps left-drag panning from stealing marquee or placement-control gestures. */
  canStartPanFromTarget(event) {
    return event.button === 1 ||
      (!this.isMarqueeModeActive() && !event.target?.closest?.(".material-control"));
  }

  /** Begins panning after a deferred left drag crosses its movement threshold. */
  beginPan(event, pointer) {
    this.cancelCenterAnimation();
    event.preventDefault();
    event.stopPropagation();
    this.activePointer = pointer;
    this.preview.classList.add("is-panning");
    this.document.body?.classList.add("screen-canvas-panning");
  }

  /** Keeps selection clicks intact while allowing a real Screen drag to pan. */
  shouldDeferLeftPan() {
    return this.isScreenEditorActive() && !this.isMarqueeModeActive();
  }

  /** Checks whether the Screen selection controller owns the active canvas mode. */
  isScreenEditorActive() {
    return this.main?.classList.contains("screen-editing") &&
      !this.main.classList.contains("workflow-editing") &&
      !this.main.classList.contains("spec-editing");
  }

  /** Allows panning with the Pan tool, Space, workflow/spec canvases, or empty Screen space. */
  usesLeftButtonPan(event) {
    if (event.button !== 0) return false;
    if (this.spacePressed ||
        this.panToolActive ||
        this.main?.classList.contains("workflow-editing") ||
        this.main?.classList.contains("spec-editing")) return true;
    return this.isScreenEditorActive() && this.isEmptyCanvasTarget(event);
  }

  /** Checks whether a left-drag starts outside every Screen placement. */
  isEmptyCanvasTarget(event) {
    const path = event.composedPath?.() || [];
    return !event.target?.closest?.(".material-frame") &&
      !path.some((node) => node?.classList?.contains("material-frame"));
  }

  /** Moves the viewport by the pointer delta without changing Screen coordinates. */
  movePan(event) {
    const pending = this.pendingPanPointer;
    if (pending?.id === event.pointerId) {
      const movedX = event.clientX - pending.x;
      const movedY = event.clientY - pending.y;
      if (Math.abs(movedX) < PAN_START_THRESHOLD &&
          Math.abs(movedY) < PAN_START_THRESHOLD) return;
      this.pendingPanPointer = null;
      this.beginPan(event, pending);
    }
    if (!this.activePointer || this.activePointer.id !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    this.pan.x += event.clientX - this.activePointer.x;
    this.pan.y += event.clientY - this.activePointer.y;
    this.activePointer.x = event.clientX;
    this.activePointer.y = event.clientY;
    this.applyCamera();
  }

  /** Prevents native link or content dragging from replacing the pan cursor. */
  preventNativeDrag(event) {
    if (!this.spacePressed && !this.activePointer) return;
    event.preventDefault();
    event.stopPropagation();
  }

  /** Ends the active pan gesture. */
  endPan(event) {
    if (this.pendingPanPointer?.id === event.pointerId) {
      this.pendingPanPointer = null;
      return;
    }
    if (!this.activePointer || this.activePointer.id !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    this.clearActivePan();
  }

  /** Keeps mouse panning active if the browser cancels its pointer stream mid-drag. */
  handlePointerCancel(event) {
    if (this.pendingPanPointer?.id === event.pointerId) {
      this.pendingPanPointer = null;
      return;
    }
    if (!this.activePointer || this.activePointer.id !== event.pointerId) return;
    if (this.activePointer.pointerType !== "mouse") this.endPan(event);
  }

  /** Ends a mouse pan on release, including after a browser pointer cancellation. */
  endMousePan(event) {
    if (this.pendingPanPointer?.pointerType === "mouse" &&
        this.pendingPanPointer.button === event.button) {
      this.pendingPanPointer = null;
      return;
    }
    if (!this.activePointer || this.activePointer.pointerType !== "mouse" ||
        this.activePointer.button !== event.button) return;
    event.preventDefault();
    event.stopPropagation();
    this.clearActivePan();
  }

  /** Clears active pan state when the browser window loses focus. */
  clearActivePan() {
    this.pendingPanPointer = null;
    if (!this.activePointer) return;
    this.activePointer = null;
    this.preview?.classList.remove("is-panning");
    this.document.body?.classList.remove("screen-canvas-panning");
  }

  /** Checks whether the editor is showing a Screen or spec canvas viewport. */
  isViewportActive() {
    return !this.isRenderOnly &&
      (this.main?.classList.contains("screen-editing") ||
        this.main?.classList.contains("spec-editing"));
  }

  /** Leaves annotation and marquee tools in control of their pointer interactions. */
  isSelectionModeActive() {
    return this.isAnnotationModeActive() || this.isMarqueeModeActive();
  }

  /** Checks whether annotations currently own all preview interactions. */
  isAnnotationModeActive() {
    return this.preview.classList.contains("annotation-mode");
  }

  /** Checks whether the marquee type currently owns left-drag interactions. */
  isMarqueeModeActive() {
    return this.preview.classList.contains("marquee-selection-mode");
  }

  /** Centers a target, placing oversized targets at the top center. */
  centerOnTarget(target) {
    if (!target) return;
    this.cancelCenterAnimation();
    this.centerOnBounds(target.getBoundingClientRect());
  }

  /** Centers the combined bounds of several Screen placements. */
  centerOnTargets(targets, { preferLargestTarget = false } = {}) {
    this.cancelCenterAnimation();
    const targetBounds = targets.map((target) => target.getBoundingClientRect());
    const primaryTargets = preferLargestTarget
      ? targetBounds.filter((rect) => rect.width <= this.preview.clientWidth)
      : [];
    const bounds = primaryTargets.length
      ? primaryTargets.reduce((largest, rect) =>
        rect.width * rect.height > largest.width * largest.height ? rect : largest
      )
      : this.getCombinedBounds(targetBounds);
    if (!bounds) return;
    this.centerOnBounds(bounds);
  }

  /** Returns the visible placement frames currently rendered by the Screen canvas. */
  getVisiblePlacementTargets() {
    return this.preview
      ? [...this.preview.querySelectorAll(".material-frame")]
      : [];
  }

  /** Returns the rendered frames for placements in the current canvas selection. */
  getSelectedPlacementTargets() {
    if (!this.preview) return [];
    const targets = new Set();
    for (const host of this.preview.querySelectorAll(".material-instance.selected")) {
      const frame = host.closest(".material-frame");
      if (!frame) continue;
      targets.add(frame);
      for (const descendant of frame.querySelectorAll(".material-frame")) {
        targets.add(descendant);
      }
    }
    return [...targets];
  }

  /** Fits every visible placement without including the Screen artboard. */
  fitAll({
    minZoom = MINIMUM_ZOOM,
    maxZoom = DEFAULT_FIT_MAXIMUM_ZOOM
  } = {}) {
    this.validateFitZoomBounds(minZoom, maxZoom);
    const targets = this.getVisiblePlacementTargets();
    if (!targets.length) return false;
    this.fitOnTargets(targets, { minZoom, maxZoom });
    return true;
  }

  /** Fits the visible bounds of the current selection. */
  fitSelection({
    minZoom = MINIMUM_ZOOM,
    maxZoom = DEFAULT_FIT_MAXIMUM_ZOOM
  } = {}) {
    this.validateFitZoomBounds(minZoom, maxZoom);
    const targets = this.getSelectedPlacementTargets();
    if (!targets.length) return false;
    this.fitOnTargets(targets, { minZoom, maxZoom });
    return true;
  }

  /** Centers the visible bounds of the current selection without changing zoom. */
  centerSelection() {
    const targets = this.getSelectedPlacementTargets();
    if (!targets.length) return false;
    this.centerOnTargets(targets);
    return true;
  }

  /** Zooms and centers the combined bounds of several canvas targets. */
  fitOnTargets(
    targets,
    { padding = 24, minZoom = MINIMUM_ZOOM, maxZoom = MAXIMUM_ZOOM } = {}
  ) {
    this.validateFitZoomBounds(minZoom, maxZoom);
    if (!targets.length || !this.preview?.clientWidth || !this.preview?.clientHeight) return;
    const bounds = this.getCombinedBounds(
      targets.map((target) => target.getBoundingClientRect())
    );
    if (!bounds) return;
    const availableWidth = Math.max(1, this.preview.clientWidth - padding * 2);
    const availableHeight = Math.max(1, this.preview.clientHeight - padding * 2);
    const widthScale = bounds.width ? availableWidth / bounds.width : Infinity;
    const heightScale = bounds.height ? availableHeight / bounds.height : Infinity;
    const nextZoom = Math.max(
      minZoom,
      Math.min(
        maxZoom,
        this.clampZoom(this.zoom * Math.min(widthScale, heightScale))
      )
    );
    const viewport = this.preview.getBoundingClientRect();
    const left = viewport.left + this.preview.clientLeft;
    const top = viewport.top + this.preview.clientTop;
    const scale = nextZoom / this.zoom;
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    const canvasCenterX = (centerX - left - this.pan.x) / this.zoom;
    const canvasCenterY = (centerY - top - this.pan.y) / this.zoom;
    const canvasTop = (bounds.top - top - this.pan.y) / this.zoom;
    const isOversized = bounds.width * scale > this.preview.clientWidth ||
      bounds.height * scale > this.preview.clientHeight;

    this.beginCenterAnimation();
    this.zoom = nextZoom;
    this.pan.x = this.preview.clientWidth / 2 - canvasCenterX * nextZoom;
    this.pan.y = isOversized
      ? -canvasTop * nextZoom
      : this.preview.clientHeight / 2 - canvasCenterY * nextZoom;
    this.applyCamera();
    this.updateZoomControls();
  }

  /** Rejects fit limits that exceed the supported camera range or are inverted. */
  validateFitZoomBounds(minZoom, maxZoom) {
    if (!Number.isFinite(minZoom) || !Number.isFinite(maxZoom) ||
        minZoom < MINIMUM_ZOOM || maxZoom > MAXIMUM_ZOOM || minZoom > maxZoom) {
      throw new RangeError(
        `Fit zoom bounds must satisfy ${MINIMUM_ZOOM} <= minZoom <= maxZoom <= ${MAXIMUM_ZOOM}.`
      );
    }
  }

  /** Combines viewport rectangles into one rectangle. */
  getCombinedBounds(rectangles) {
    const bounds = rectangles.reduce((combined, rect) => {
      if (!combined) {
        return {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom
        };
      }
      combined.left = Math.min(combined.left, rect.left);
      combined.top = Math.min(combined.top, rect.top);
      combined.right = Math.max(combined.right, rect.right);
      combined.bottom = Math.max(combined.bottom, rect.bottom);
      return combined;
    }, null);
    if (!bounds) return null;
    return {
      left: bounds.left,
      top: bounds.top,
      width: bounds.right - bounds.left,
      height: bounds.bottom - bounds.top
    };
  }

  /** Centers visible bounds and aligns oversized content to the top center. */
  centerOnBounds(bounds) {
    if (!this.preview?.clientWidth || !this.preview?.clientHeight) return;
    const viewport = this.preview.getBoundingClientRect();
    const left = viewport.left + this.preview.clientLeft;
    const top = viewport.top + this.preview.clientTop;
    const width = this.preview.clientWidth;
    const height = this.preview.clientHeight;
    const isOversized = bounds.width > width || bounds.height > height;
    const panDeltaX = left + width / 2 - (bounds.left + bounds.width / 2);
    const panDeltaY = isOversized
      ? top - bounds.top
      : top + height / 2 - (bounds.top + bounds.height / 2);
    this.beginCenterAnimation();
    this.pan.x += panDeltaX;
    this.pan.y += panDeltaY;
    this.applyCamera();
  }

  /** Starts a camera transition and keeps the rulers synchronized with it. */
  beginCenterAnimation() {
    this.cancelCenterAnimation();
    this.preview.classList.add("is-camera-animating");
    this.scheduleRulerAnimationFrame();
    this.centerAnimationTimer = this.window.setTimeout(
      () => this.cancelCenterAnimation(),
      500
    );
  }

  /** Stops a camera transition before a new direct manipulation or recentering. */
  cancelCenterAnimation() {
    const wasAnimating = this.centerAnimationTimer !== null ||
      this.preview?.classList.contains("is-camera-animating");
    if (this.centerAnimationTimer !== null) {
      this.window.clearTimeout(this.centerAnimationTimer);
      this.centerAnimationTimer = null;
    }
    if (this.centerAnimationFrame !== null) {
      if (this.window.cancelAnimationFrame) {
        this.window.cancelAnimationFrame(this.centerAnimationFrame);
      } else {
        this.window.clearTimeout(this.centerAnimationFrame);
      }
      this.centerAnimationFrame = null;
    }
    this.preview?.classList.remove("is-camera-animating");
    if (wasAnimating) this.renderRulers();
  }

  /** Redraws the rulers against the live camera position until centering ends. */
  scheduleRulerAnimationFrame() {
    if (this.centerAnimationFrame !== null) return;
    const requestFrame = this.window.requestAnimationFrame ||
      ((callback) => this.window.setTimeout(callback, 16));
    this.centerAnimationFrame = requestFrame.call(this.window, () => {
      this.centerAnimationFrame = null;
      if (!this.preview?.classList.contains("is-camera-animating")) return;
      this.renderRulers();
      this.scheduleRulerAnimationFrame();
    });
  }

  /** Zooms toward the pointer position while preserving normal toolbar zoom limits. */
  handleWheel(event) {
    if (!this.isViewportActive() || this.isSelectionModeActive() || event.deltaY === 0) return;
    this.cancelCenterAnimation();
    event.preventDefault();
    const direction = event.deltaY < 0 ? 1 : -1;
    const nextZoom = this.clampZoom(this.zoom * (1 + direction * ZOOM_STEP));
    const bounds = this.preview.getBoundingClientRect();
    const anchor = {
      x: event.clientX - bounds.left - this.preview.clientLeft,
      y: event.clientY - bounds.top - this.preview.clientTop
    };
    this.setZoom(nextZoom, anchor);
  }

  /** Lets the host activate or release the Space-pan behavior without binding keys here. */
  setPanModifierActive(isActive) {
    if (!isActive) {
      this.clearPanModifier();
      return false;
    }
    if (this.spacePressed) return true;
    if (!this.isViewportActive() || this.isAnnotationModeActive()) return false;
    this.spacePressed = true;
    this.selectionSuspendedForPanModifier = this.isScreenEditorActive();
    if (this.selectionSuspendedForPanModifier) this.onPanModifierChange?.(true);
    this.updatePanReadyClass();
    return true;
  }

  /** Clears a stuck Space pan modifier after focus leaves the browser window. */
  clearPanModifier() {
    const wasPressed = this.spacePressed;
    this.spacePressed = false;
    if (wasPressed && this.selectionSuspendedForPanModifier) {
      this.onPanModifierChange?.(false);
    }
    this.selectionSuspendedForPanModifier = false;
    this.updatePanReadyClass();
  }

  /** Clamps and applies a zoom value, optionally anchored at a viewport point. */
  setZoom(value, anchor = null) {
    this.cancelCenterAnimation();
    const nextZoom = this.clampZoom(value);
    if (anchor) {
      this.pan = getZoomAnchoredPan(this.pan, this.zoom, nextZoom, anchor);
    }
    this.zoom = nextZoom;
    this.applyCamera();
    this.updateZoomControls();
  }

  /** Constrains zoom to the supported minimum and maximum. */
  clampZoom(value) {
    return Math.max(MINIMUM_ZOOM, Math.min(MAXIMUM_ZOOM, Math.round(value * 100) / 100));
  }

  /** Resets both zoom and pan to the Screen's default origin. */
  resetCamera() {
    this.cancelCenterAnimation();
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
    this.applyCamera();
    this.updateZoomControls();
  }

  /** Returns the top-left canvas coordinate for centering a placement in view. */
  getVisibleCanvasPlacementPosition(size) {
    if (!this.preview?.clientWidth || !this.preview?.clientHeight) return null;
    return {
      x: (this.preview.clientWidth / 2 - this.pan.x) / this.zoom - size.width / 2,
      y: (this.preview.clientHeight / 2 - this.pan.y) / this.zoom - size.height / 2
    };
  }

  /** Returns the transformed drop position and outline bounds for a Material drag. */
  getMaterialDropGeometry(clientX, clientY, size) {
    if (!this.preview?.clientWidth || !this.preview?.clientHeight) {
      return { inside: false, position: null, outline: null };
    }
    const bounds = this.preview.getBoundingClientRect();
    const left = bounds.left + this.preview.clientLeft;
    const top = bounds.top + this.preview.clientTop;
    const pointerX = clientX - left;
    const pointerY = clientY - top;
    const scaledWidth = size.width * this.zoom;
    const scaledHeight = size.height * this.zoom;
    return {
      inside: pointerX >= 0 &&
        pointerY >= 0 &&
        pointerX <= this.preview.clientWidth &&
        pointerY <= this.preview.clientHeight,
      position: {
        x: (pointerX - this.pan.x) / this.zoom - size.width / 2,
        y: (pointerY - this.pan.y) / this.zoom - size.height / 2
      },
      outline: {
        left: pointerX - scaledWidth / 2,
        top: pointerY - scaledHeight / 2,
        width: scaledWidth,
        height: scaledHeight
      }
    };
  }

  /** Applies camera variables and redraws rulers to match the transformed Screen. */
  applyCamera() {
    if (!this.preview) return;
    this.preview.style.setProperty("--screen-canvas-zoom", String(this.zoom));
    this.preview.style.setProperty("--screen-canvas-pan-x", `${Number(this.pan.x.toFixed(2))}px`);
    this.preview.style.setProperty("--screen-canvas-pan-y", `${Number(this.pan.y.toFixed(2))}px`);
    this.preview.style.setProperty("--screen-canvas-grid-minor-size", `${20 * this.zoom}px`);
    this.preview.style.setProperty("--screen-canvas-grid-major-size", `${100 * this.zoom}px`);
    this.renderRulers();
  }

  /** Updates toolbar percentages and disables zoom buttons at their limits. */
  updateZoomControls() {
    for (const [zoomOutId, zoomResetId, zoomInId] of CANVAS_ZOOM_CONTROL_SETS) {
      const zoomOut = this.document.getElementById(zoomOutId);
      const zoomReset = this.document.getElementById(zoomResetId);
      const zoomIn = this.document.getElementById(zoomInId);
      if (zoomReset) zoomReset.textContent = `${Math.round(this.zoom * 100)}%`;
      if (zoomOut) zoomOut.disabled = this.zoom <= MINIMUM_ZOOM;
      if (zoomIn) zoomIn.disabled = this.zoom >= MAXIMUM_ZOOM;
    }
  }
}
