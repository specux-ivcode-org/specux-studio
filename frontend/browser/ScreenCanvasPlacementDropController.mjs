const DRAG_START_THRESHOLD = 5;

/** Previews and completes Button placement drops onto a Screen canvas. */
export class ScreenCanvasPlacementDropController {
  constructor({ documentObject, preview, getDropGeometry, onDrop }) {
    this.document = documentObject;
    this.preview = preview;
    this.getDropGeometry = getDropGeometry;
    this.onDrop = onDrop;
    this.drag = null;
    this.outline = documentObject.createElement("div");
    this.outline.className = "material-drop-outline";
    this.outline.setAttribute("aria-hidden", "true");
    this.outline.hidden = true;
  }

  /** Binds a draggable placement source and listens for its document-level pointer stream. */
  bind(source, getSize) {
    source.addEventListener("pointerdown", (event) => this.start(event, getSize));
    source.addEventListener("dragstart", (event) => event.preventDefault());
    this.document.addEventListener("pointermove", (event) => this.move(event));
    this.document.addEventListener("pointerup", (event) => this.finish(event));
    this.document.addEventListener("pointercancel", (event) => this.cancel(event));
  }

  start(event, getSize) {
    if (event.button !== 0 || !Number.isFinite(event.clientX) ||
        !Number.isFinite(event.clientY)) return;
    const size = getSize();
    if (!size) return;
    this.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      size: { width: size.width, height: size.height },
      active: false
    };
  }

  move(event) {
    if (!this.isActivePointer(event)) return;
    const deltaX = event.clientX - this.drag.startX;
    const deltaY = event.clientY - this.drag.startY;
    if (!this.drag.active && Math.hypot(deltaX, deltaY) < DRAG_START_THRESHOLD) return;
    this.drag.active = true;

    const geometry = this.getDropGeometry(event.clientX, event.clientY, this.drag.size);
    if (!geometry.inside) {
      this.outline.hidden = true;
      return;
    }
    if (!this.outline.isConnected) this.preview.append(this.outline);
    this.outline.hidden = false;
    this.outline.style.left = `${geometry.outline.left}px`;
    this.outline.style.top = `${geometry.outline.top}px`;
    this.outline.style.width = `${geometry.outline.width}px`;
    this.outline.style.height = `${geometry.outline.height}px`;
  }

  finish(event) {
    if (!this.isActivePointer(event)) return;
    const drag = this.drag;
    const geometry = drag.active
      ? this.getDropGeometry(event.clientX, event.clientY, drag.size)
      : null;
    this.reset();
    if (drag.active && geometry?.inside) {
      this.onDrop({ size: drag.size, position: geometry.position });
    }
  }

  cancel(event) {
    if (!this.isActivePointer(event)) return;
    this.reset();
  }

  isActivePointer(event) {
    return this.drag !== null && event.pointerId === this.drag.pointerId;
  }

  reset() {
    this.drag = null;
    this.outline.hidden = true;
  }
}
