import {
  getScreenPlacementAtPath,
  isScreenGroup
} from "../../shared/ScreenGroups.mjs";
import { getMaterialDefaultSize } from "./MaterialDefaults.mjs";
import { ScreenCanvasModel } from "./ScreenCanvasModel.mjs";

/** Implements the shared Screen canvas rendering interface for Studio and isolated hosts. */
export class ScreenCanvasRenderer {
  /** Stores host-provided Material rendering and visibility operations. */
  constructor({ services }) {
    this.services = services;
    this.screen = null;
    this.content = null;
    this.stateId = null;
  }

  /** Renders the selected Screen placements into the supplied canvas content element. */
  render(screen, content, stateId) {
    this.screen = screen;
    this.content = content;
    this.stateId = stateId;
    const model = new ScreenCanvasModel(screen.data);
    this.renderPlacements(
      screen,
      model,
      model.placements,
      content,
      stateId,
      content
    );
  }

  /** Renders a reusable Material through a transient one-placement Screen. */
  renderMaterialPreview(material, content) {
    if (!material?.id || !material.file || !material.data) {
      throw new Error("A loaded Material definition is required for a canvas preview.");
    }
    const size = material.data["preview-size"] ||
      getMaterialDefaultSize(material.data.type);
    if (!size) throw new Error(`Material "${material.file}" has an unsupported type.`);
    const screen = {
      id: material.id,
      file: material.file,
      data: {
        name: material.data.name || material.id,
        materials: []
      }
    };
    const model = new ScreenCanvasModel(screen.data);
    model.addPlacement(material, material.file, size, { x: 0, y: 0 });
    content.style.width = `${size.width}px`;
    content.style.height = `${size.height}px`;
    this.render(screen, content, "default");
    return screen;
  }

  /** Returns the current host context for a placement or background menu. */
  getContextMenuContext(event, path, selectedPaths = [], element = null) {
    if (!this.screen) throw new Error("Render a Screen before requesting canvas context.");
    const placementPath = Array.isArray(path) ? [...path] : null;
    const placement = placementPath
      ? getScreenPlacementAtPath(this.screen.data.materials || [], placementPath)
      : null;
    if (placementPath && !placement) return null;
    const resolvedPlacement = placement
      ? this.services.resolvePlacementForState(placement, this.stateId, this.screen.data)
      : null;
    return {
      event,
      screen: this.screen,
      stateId: this.stateId,
      target: placementPath
        ? {
          kind: "placement",
          path: placementPath,
          placement,
          resolvedPlacement,
          element
        }
        : { kind: "background", element },
      selection: {
        paths: selectedPaths.map((selectedPath) => [...selectedPath])
      },
      pointer: {
        clientX: event.clientX,
        clientY: event.clientY
      }
    };
  }

  /** Returns the live preview and rendered content DOM for host integrations. */
  getDomContext() {
    const hostElement = this.services.byId?.("screen-preview") ||
      this.content?.parentElement || null;
    const contentElement = this.content?.parentElement === hostElement
      ? this.content
      : hostElement?.firstElementChild || null;
    return { hostElement, contentElement };
  }

  /** Binds host pointer handlers to the active preview and returns an unsubscribe function. */
  bindHostPointerEvents({ pointerdown, pointermove, pointerleave }) {
    const { hostElement } = this.getDomContext();
    if (!hostElement?.addEventListener) {
      throw new Error("The Screen canvas preview host is unavailable.");
    }
    const handlers = [
      ["pointerdown", pointerdown, true],
      ["pointermove", pointermove, false],
      ["pointerleave", pointerleave, false]
    ].filter(([, handler]) => typeof handler === "function");
    for (const [type, handler, capture] of handlers) {
      hostElement.addEventListener(type, handler, capture);
    }
    return () => {
      for (const [type, handler, capture] of handlers) {
        hostElement.removeEventListener(type, handler, capture);
      }
    };
  }

  /** Returns the rendered DOM elements beneath a pointer, scoped to the preview host. */
  getHitTestContextAtPoint(clientX, clientY) {
    const { hostElement, contentElement } = this.getDomContext();
    if (!hostElement?.getBoundingClientRect || !hostElement.contains) {
      throw new Error("The Screen canvas preview host is unavailable.");
    }
    const document = this.services.document || hostElement.ownerDocument;
    const targets = document.elementsFromPoint
      ? document.elementsFromPoint(clientX, clientY)
      : [document.elementFromPoint(clientX, clientY)].filter(Boolean);
    return {
      hostElement,
      contentElement,
      bounds: hostElement.getBoundingClientRect(),
      targets: targets.filter((target) => hostElement.contains(target))
    };
  }

  /** Renders the placements from the current Screen model. */
  renderPlacements(
    screen,
    model,
    placements,
    parent,
    stateId,
    content,
    parentPath = []
  ) {
    const { services } = this;
    for (const [placementIndex, basePlacement] of placements.entries()) {
      const path = [...parentPath, placementIndex];
      if (!this.isPlacementVisible(screen, basePlacement, path, stateId)) continue;
      const placement = services.resolvePlacementForState(basePlacement, stateId, screen.data);
      const host = services.renderMaterial(placement, placementIndex, path);
      const frame = services.createMaterialFrame(
        host,
        placement,
        placementIndex,
        parent,
        screen,
        path,
        model.getParentTransform(path, (basePlacement) =>
          services.resolvePlacementForState(basePlacement, stateId, screen.data)
        ),
        content
      );
      parent.append(frame);
      if (isScreenGroup(placement)) {
        this.renderPlacements(
          screen,
          model,
          placement.children,
          host,
          stateId,
          content,
          path
        );
      }
    }
  }

  /** Checks whether a placement and its root layer are visible in the selected state. */
  isPlacementVisible(screen, placement, path, stateId) {
    if (!this.services.isInstanceVisible(placement, stateId, screen.data)) return false;
    if (path.length !== 1) return true;
    const layer = screen.data.layers?.find((entry) => entry.id === placement.layer);
    return this.services.isLayerVisible(layer, stateId, screen.data);
  }
}
