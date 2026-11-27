const CANVAS_TOOLS = new Set(["select", "marquee", "multi-select", "pan"]);
const SCALE_TYPES = new Set(["xy", "transform", "positive"]);

/** Returns the marquee selected paths. */
export function getMarqueeSelectedPaths(candidates, selection, startPoint) {
  return candidates
    .filter(({ bounds }) => {
      const containsStart = startPoint.x >= bounds.left &&
        startPoint.x <= bounds.right &&
        startPoint.y >= bounds.top &&
        startPoint.y <= bounds.bottom;
      if (containsStart) return false;
      return bounds.left >= selection.left &&
        bounds.right <= selection.right &&
        bounds.top >= selection.top &&
        bounds.bottom <= selection.bottom;
    })
    .map(({ path }) => path);
}

/** Manages Screen selection and the associated editor navigation state. */
export class ScreenSelectionController {

  /** Stores the injected collaborators and initializes the instance state. */
  constructor({ state, services }) {
    this.state = state;
    this.services = services;
    this.screenId = null;
    this.tool = "select";
    this.panToolActive = false;
    this.panModifierActive = false;
    this.scaleType = "xy";
    this.moveEnabled = true;
    this.rotationEnabled = true;
    this.selectionPadding = 0;
    this.selectionPaddingInvalid = false;
    this.selectionBorderWidth = 2;
    this.selectionBorderWidthInvalid = false;
    this.overlay = null;
    this.rectangle = null;
    this.drawing = null;
  }

  /** Attaches the configured event listeners to the editor controls. */
  bind() {
    this.services.document.querySelectorAll("[data-selection-tool]").forEach((button) => {
      button.addEventListener("click", () =>
        this.selectTool(button.dataset.selectionTool, true)
      );
    });
    this.services.document.querySelectorAll("[data-pan-tool]").forEach((button) => {
      button.addEventListener("click", () => this.selectTool("pan", true));
    });
    this.services.document.querySelectorAll("[data-scale-type]").forEach((button) => {
      button.addEventListener("click", () =>
        this.selectScaleType(button.dataset.scaleType, true)
      );
    });
    this.services.document.querySelectorAll("[data-canvas-action]").forEach((button) => {
      button.addEventListener("click", () =>
        this.toggleCanvasAction(button.dataset.canvasAction)
      );
    });
    this.services.document.querySelectorAll("[data-selection-padding]").forEach((input) => {
      input.addEventListener("input", () => this.setSelectionPadding(input.value));
    });
    this.services.document.querySelectorAll("[data-selection-border-width]").forEach((input) => {
      input.addEventListener("input", () => this.setSelectionBorderWidth(input.value));
    });
    this.services.byId("screen-preview")
      ?.addEventListener("contextmenu", (event) => this.onContextMenu(event), true);
    this.services.byId("screen-preview")
      ?.addEventListener("click", (event) => this.onClick(event), true);
    this.services.byId("screen-preview")
      ?.addEventListener("dblclick", (event) => this.onDoubleClick(event), true);
    this.updateControls();
  }

  /** Sets the screen from the supplied data. */
  setScreen(screen) {
    this.screenId = screen?.id || null;
    this.drawing = null;
    this.render();
    this.updateControls();
  }

  /** Selects the tool and updates the related editor state. */
  selectTool(tool, toggle = false) {
    if ((tool !== null && !CANVAS_TOOLS.has(tool)) ||
        !this.screenId || this.isInteractionDisabled()) return;
    this.updateToolState(tool, toggle);
    this.services.setSelectionTool?.(this.activeSelectionTool);
    this.services.setPanToolActive?.(this.isPanActive);
    if (tool !== "pan" && this.tool === null) {
      this.services.selectInstances?.([]);
    }
    this.services.disableAnnotationMode?.();
    this.drawing = null;
    this.render();
    this.updateControls();
  }

  /** Applies a selection type or explicit Pan state without changing the other. */
  updateToolState(tool, toggle) {
    if (tool === "pan") {
      this.panToolActive = toggle ? !this.panToolActive : true;
      return;
    }
    this.panToolActive = false;
    this.tool = toggle && this.tool === tool ? null : tool;
  }

  /** Updates the controls to reflect the latest editor state. */
  updateControls() {
    this.services.document.querySelectorAll("[data-selection-tool]").forEach((button) => {
      button.disabled = !this.screenId || this.isInteractionDisabled() || this.isPanActive;
      button.setAttribute("aria-pressed", String(button.dataset.selectionTool === this.tool));
    });
    this.services.document.querySelectorAll("[data-pan-tool]").forEach((button) => {
      button.disabled = !this.screenId || this.isInteractionDisabled();
      button.setAttribute("aria-pressed", String(this.panToolActive));
    });
    this.services.document.querySelectorAll("[data-scale-type]").forEach((button) => {
      button.disabled = !this.screenId || this.isInteractionDisabled();
      button.setAttribute("aria-pressed", String(button.dataset.scaleType === this.scaleType));
    });
    this.services.document.querySelectorAll("[data-canvas-action]").forEach((button) => {
      button.disabled = !this.screenId || this.isInteractionDisabled();
      button.setAttribute(
        "aria-pressed",
        String(this.isCanvasActionEnabled(button.dataset.canvasAction))
      );
    });
    this.services.document.querySelectorAll("[data-selection-padding]").forEach((input) => {
      input.disabled = !this.screenId || this.isInteractionDisabled();
      input.setAttribute("aria-invalid", String(this.selectionPaddingInvalid));
    });
    this.services.document.querySelectorAll("[data-selection-border-width]").forEach((input) => {
      input.disabled = !this.screenId || this.isInteractionDisabled();
      input.setAttribute("aria-invalid", String(this.selectionBorderWidthInvalid));
    });
    const preview = this.services.byId?.("screen-preview");
    preview?.classList?.toggle("resize-mode-disabled", this.scaleType === null);
    preview?.classList?.toggle("positive-scale-mode", this.scaleType === "positive");
    preview?.classList?.toggle("rotation-disabled", !this.rotationEnabled);
  }

  /** Sets non-negative canvas-pixel padding around selected placement bounds. */
  setSelectionPadding(value) {
    const rawValue = String(value).trim();
    const padding = Number(rawValue);
    this.selectionPaddingInvalid = rawValue === "" ||
      !Number.isFinite(padding) || padding < 0;
    const error = this.services.byId?.("screen-canvas-selection-padding-error");
    if (error) {
      error.textContent = this.selectionPaddingInvalid
        ? "Enter a non-negative number of pixels."
        : "";
    }
    this.updateControls();
    if (this.selectionPaddingInvalid ||
        !this.screenId || this.isInteractionDisabled() ||
        padding === this.selectionPadding) return;
    this.selectionPadding = padding;
    this.services.setSelectionPadding?.(padding);
  }

  /** Sets non-negative screen-pixel thickness for selected placement outlines. */
  setSelectionBorderWidth(value) {
    const rawValue = String(value).trim();
    const borderWidth = Number(rawValue);
    this.selectionBorderWidthInvalid = rawValue === "" ||
      !Number.isFinite(borderWidth) || borderWidth < 0;
    const error = this.services.byId?.("screen-canvas-selection-border-width-error");
    if (error) {
      error.textContent = this.selectionBorderWidthInvalid
        ? "Enter a non-negative number of pixels."
        : "";
    }
    this.updateControls();
    if (this.selectionBorderWidthInvalid ||
        !this.screenId || this.isInteractionDisabled() ||
        borderWidth === this.selectionBorderWidth) return;
    this.selectionBorderWidth = borderWidth;
    this.services.setSelectionBorderWidth?.(borderWidth);
  }

  /** Selects the scale type and updates the related editor state. */
  selectScaleType(scaleType, toggle = false) {
    if ((scaleType !== null && !SCALE_TYPES.has(scaleType)) ||
        !this.screenId || this.isInteractionDisabled()) return;
    this.scaleType = toggle && this.scaleType === scaleType ? null : scaleType;
    this.services.setScaleType?.(this.scaleType);
    this.updateControls();
  }

  /** Temporarily suspends selection when the host activates pan modification. */
  setPanModifierActive(isActive) {
    if (this.panModifierActive === Boolean(isActive)) return;
    this.panModifierActive = Boolean(isActive);
    if (this.panModifierActive) {
      this.drawing = null;
      this.clearRectangle();
    }
    this.services.setSelectionTool?.(this.activeSelectionTool);
    this.services.setPanToolActive?.(this.isPanActive);
    this.render();
    this.updateControls();
  }

  /** Returns the current selection type unless a pan mode suspends it. */
  get activeSelectionTool() {
    return this.isPanActive ? null : this.tool;
  }

  /** Returns whether Pan is active explicitly or as a temporary modifier. */
  get isPanActive() {
    return this.panToolActive || this.panModifierActive;
  }

  /** Toggles one placement action without changing selection or other actions. */
  toggleCanvasAction(action) {
    if (!["move", "rotate"].includes(action) ||
        !this.screenId || this.isInteractionDisabled()) return;
    if (action === "move") {
      this.moveEnabled = !this.moveEnabled;
      this.services.setMoveEnabled?.(this.moveEnabled);
    } else {
      this.rotationEnabled = !this.rotationEnabled;
      this.services.setRotationEnabled?.(this.rotationEnabled);
    }
    this.updateControls();
  }

  /** Returns whether the requested placement action is enabled. */
  isCanvasActionEnabled(action) {
    return action === "move" ? this.moveEnabled : this.rotationEnabled;
  }

  /** Checks whether the active view disables Screen selection interactions. */
  isInteractionDisabled() {
    const viewModeDisablesInteractions = !this.state.allowViewModeInteractions &&
      (this.state.viewingMaterialFile || this.state.viewingWorkflow);
    return this.state.isRenderOnly ||
      this.state.viewingProject ||
      viewModeDisablesInteractions ||
      this.state.viewingTheme ||
      this.state.viewingSpec;
  }

  /** Renders the selected editor view and refreshes its dependent preview and controls. */
  render() {
    const preview = this.services.byId("screen-preview");
    const content = preview?.querySelector(":scope > .form-content");
    if (!content) return;
    this.overlay = content.querySelector(":scope > .screen-selection-overlay");
    if (!this.overlay) this.overlay = this.createOverlay(content);
    this.rectangle = this.overlay.querySelector(".screen-selection-rectangle");
    const highestPlacementLayer = [...content.querySelectorAll(":scope > .material-frame")]
      .reduce((highest, frame) => Math.max(highest, Number(frame.style.zIndex) || 0), 0);
    this.overlay.style.zIndex = String(highestPlacementLayer + 1);
    const enabled = this.activeSelectionTool === "marquee" &&
      Boolean(this.screenId) &&
      !this.isInteractionDisabled();
    this.overlay.style.pointerEvents = enabled ? "auto" : "none";
    preview.classList.toggle("marquee-selection-mode", enabled);
    this.clearRectangle();
  }

  /** Creates and attaches the annotation overlay for the selected preview. */
  createOverlay(content) {
    const overlay = this.services.document.createElement("div");
    overlay.className = "screen-selection-overlay";
    overlay.setAttribute("aria-hidden", "true");
    const rectangle = this.services.document.createElement("div");
    rectangle.className = "screen-selection-rectangle";
    overlay.append(rectangle);
    overlay.addEventListener("pointerdown", (event) => this.onPointerDown(event));
    overlay.addEventListener("pointermove", (event) => this.onPointerMove(event));
    overlay.addEventListener("pointerup", (event) => this.onPointerUp(event));
    overlay.addEventListener("pointercancel", () => {
      this.drawing = null;
      this.clearRectangle();
    });
    content.append(overlay);
    return overlay;
  }

  /** Handles pointer down events for the related editor control. */
  onPointerDown(event) {
    if (this.isInteractionDisabled() ||
        !this.overlay ||
        this.activeSelectionTool !== "marquee" ||
        event.button !== 0 ||
        !Number.isFinite(event.clientX) ||
        !Number.isFinite(event.clientY)) return;
    event.preventDefault();
    event.stopPropagation();
    this.drawing = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      current: { x: event.clientX, y: event.clientY },
      moved: false
    };
    this.overlay.setPointerCapture?.(event.pointerId);
    this.updateRectangle();
  }

  /** Handles pointer move events for the related editor control. */
  onPointerMove(event) {
    if (this.isInteractionDisabled()) {
      this.drawing = null;
      this.clearRectangle();
      return;
    }
    const drawing = this.drawing;
    if (!drawing || drawing.pointerId !== event.pointerId) return;
    drawing.current = { x: event.clientX, y: event.clientY };
    drawing.moved ||= Math.abs(drawing.current.x - drawing.start.x) >= 3 ||
      Math.abs(drawing.current.y - drawing.start.y) >= 3;
    this.updateRectangle();
  }

  /** Handles pointer up events for the related editor control. */
  onPointerUp(event) {
    if (this.isInteractionDisabled()) {
      this.drawing = null;
      this.clearRectangle();
      return;
    }
    const drawing = this.drawing;
    if (!drawing || drawing.pointerId !== event.pointerId) return;
    this.drawing = null;
    this.overlay.releasePointerCapture?.(event.pointerId);
    this.clearRectangle();
    if (!drawing.moved) {
      this.services.selectInstances([]);
      return;
    }
    const selection = this.clientRect(drawing.start, drawing.current);
    const content = this.services.byId("screen-preview")
      ?.querySelector(":scope > .form-content");
    const candidates = [...(content?.querySelectorAll(":scope > .material-frame") || [])]
      .map((frame) => ({
        path: this.readPath(frame.dataset.instancePath),
        bounds: frame.getBoundingClientRect()
      }))
      .filter(({ path }) => path);
    this.services.selectInstances(
      getMarqueeSelectedPaths(candidates, selection, drawing.start)
    );
  }

  /** Handles context menu events for the related editor control. */
  onContextMenu(event) {
    if (this.isInteractionDisabled()) return;
    const hitFrame = this.getHitFrame(event);
    const path = this.readPath(hitFrame?.dataset?.instancePath);
    if (!path) {
      this.services.closePlacementContextMenu?.();
      const context = this.services.getContextMenuContext?.(event, null, hitFrame);
      if (context) this.services.openBackgroundContextMenu?.(context);
      return;
    }
    const context = this.services.getContextMenuContext?.(event, path, hitFrame);
    if (!context) return;
    event.preventDefault();
    event.stopPropagation();
    this.services.openPlacementContextMenu?.(context);
  }

  /** Clears placement selection when the user clicks empty Screen canvas space. */
  onClick(event) {
    if (this.isInteractionDisabled() ||
        this.activeSelectionTool !== "select" || event.button !== 0) return;
    if (this.getHitFrame(event)) return;
    this.services.selectInstances([]);
  }

  /** Opens the spec associated with the placement or Screen under a double-click. */
  onDoubleClick(event) {
    if (this.isInteractionDisabled() || this.activeSelectionTool !== "select" ||
        event.button !== 0 || event.detail !== 2 ||
        this.isInteractiveDoubleClickTarget(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const path = this.readPath(this.getHitFrame(event)?.dataset?.instancePath);
    const openSpec = path
      ? this.services.openPlacementSpec
      : this.services.openScreenSpec;
    const opening = openSpec?.(path || undefined);
    opening?.catch?.(this.services.showFatalError);
  }

  /** Resolves the placement under the pointer from the event path or hit testing. */
  getHitFrame(event) {
    const directFrame = event.composedPath?.().find((node) =>
      node?.classList?.contains("material-frame")
    );
    return directFrame || this.services.document
      .elementsFromPoint?.(event.clientX, event.clientY)
      .find((node) => node?.classList?.contains("material-frame"));
  }

  /** Leaves inline editors and interactive controls in charge of their double-clicks. */
  isInteractiveDoubleClickTarget(event) {
    const interactiveSelector = "a, button, input, select, textarea, [contenteditable=true]";
    const path = event.composedPath?.() || [];
    return path.some((node) =>
      node?.matches?.(interactiveSelector) || node?.isContentEditable
    ) || Boolean(event.target?.closest?.(interactiveSelector));
  }

  /** Updates the rectangle to reflect the latest editor state. */
  updateRectangle() {
    if (!this.drawing || !this.rectangle || !this.overlay) return;
    const content = this.overlay.parentElement;
    const bounds = content.getBoundingClientRect();
    const scaleX = bounds.width / (content.offsetWidth || bounds.width || 1);
    const scaleY = bounds.height / (content.offsetHeight || bounds.height || 1);
    const selection = this.clientRect(this.drawing.start, this.drawing.current);
    this.rectangle.style.left = `${(selection.left - bounds.left) / scaleX}px`;
    this.rectangle.style.top = `${(selection.top - bounds.top) / scaleY}px`;
    this.rectangle.style.width = `${(selection.right - selection.left) / scaleX}px`;
    this.rectangle.style.height = `${(selection.bottom - selection.top) / scaleY}px`;
    this.rectangle.hidden = !this.drawing.moved;
  }

  /** Clears the rectangle and resets its associated state. */
  clearRectangle() {
    if (!this.rectangle) return;
    this.rectangle.hidden = true;
    this.rectangle.style.width = "0";
    this.rectangle.style.height = "0";
  }

  /** Updates the rect for the current editor state. */
  clientRect(start, end) {
    return {
      left: Math.min(start.x, end.x),
      top: Math.min(start.y, end.y),
      right: Math.max(start.x, end.x),
      bottom: Math.max(start.y, end.y)
    };
  }

  /** Parses the dataset path used to identify a nested placement. */
  readPath(value) {
    try {
      const path = JSON.parse(value || "null");
      return Array.isArray(path) && path.every(Number.isInteger) ? path : null;
    } catch {
      return null;
    }
  }
}
