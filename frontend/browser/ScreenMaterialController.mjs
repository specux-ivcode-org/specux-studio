import { getMaterialDefaultSize } from "./MaterialDefaults.mjs";
import { normalizeScreenLayers } from "../../shared/ScreenLayers.mjs";
import {
  getScreenPlacementAtPath,
  getScreenPlacementPathById,
  isScreenGroup,
} from "../../shared/ScreenGroups.mjs";
import { ScreenCanvasModel } from "./ScreenCanvasModel.mjs";

/** Coordinates Material placement, editing, grouping, and visibility on a Screen. */
export class ScreenMaterialController {

  /** Stores the injected collaborators and initializes the instance state. */
  constructor({ state, services }) {
    this.state = state;
    this.services = services;
  }

  /** Adds the requested placement or preview-state entry to the project data. */
  async add(type, position = null) {
    if (!this.state.screens[this.state.activeScreenIndex]) {
      throw new Error("Select a Screen before adding a Material.");
    }
    this.requireDefaultState();
    if (type !== "label") throw new Error(`Unsupported material type "${type}".`);
    let definition = [...this.state.materialFiles.values()]
      .find((material) =>
        material.data.type === "label" && material.html.includes("${attributes.text}")
      );
    this.services.beginEditTransaction?.();
    try {
      if (!definition) {
        definition = this.createLabelDefinition();
        this.state.materialFiles.set(definition.file, definition);
        this.state.createdMaterialFiles.add(definition.file);
        this.state.projectFilePaths.push(definition.file);
        this.services.markEdited(definition.file);
        this.services.renderNavigation();
      }
      await this.addFromFile(definition.file, position);
    } finally {
      this.services.endEditTransaction?.();
    }
  }

  /** Builds the Label Material definition used when inserting a Label instance. */
  createLabelDefinition() {
    const { state } = this;
    let id = "label";
    let file = `materials/${id}.stml`;
    for (let suffix = 2; state.materialFiles.has(file) || state.projectFilePaths.includes(file); suffix += 1) {
      id = `label-${suffix}`;
      file = `materials/${id}.stml`;
    }
    const data = {
      id,
      name: "Label",
      type: "label",
      attributes: { text: { type: "string", default: "Label", overridable: true } }
    };
    const body = '<div class="material-visual material-visual-label">${attributes.text}</div>';
    const documentSource = `---\nid: ${id}\nname: Label\ntype: label\nattributes:\n  text:\n    type: string\n    default: Label\n    overridable: true\n---\n${body}\n`;
    return {
      id,
      file,
      base: new URL("materials/", state.appRoot),
      data,
      documentSource,
      html: body
    };
  }

  /** Adds the from file for the current editor state. */
  async addFromFile(filePath, position = null) {
    const { state, services } = this;
    const screen = state.screens[state.activeScreenIndex];
    const definition = state.materialFiles.get(filePath);
    if (!screen) throw new Error("Select a Screen before adding a Material.");
    this.requireDefaultState(screen);
    if (!definition) throw new Error(`Material file "${filePath}" is not available.`);
    normalizeScreenLayers(screen.data);
    const size = getMaterialDefaultSize(definition.data.type);
    if (!size) throw new Error(`Material "${filePath}" has an unsupported type.`);
    const materials = screen.data.materials;
    const placementPosition = position ||
      services.getVisibleCanvasPlacementPosition?.(size) ||
      null;
    const material = this.getCanvasModel(screen).createPlacement(
      definition,
      filePath,
      size,
      placementPosition
    );
    materials.push(material);
    services.markEdited(screen.file);
    await services.renderScreen(state.activeScreenIndex);
    services.selectInstance([materials.length - 1], null);
  }

  /** Creates a Screen layer with a unique ID and default properties. */
  async createLayer() {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    const layerId = this.getCanvasModel(screen).createLayer();
    await this.commitLayerChange(screen);
    return layerId;
  }

  /** Renames the layer in the current project data. */
  async renameLayer(layerId, name) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    this.getCanvasModel(screen).renameLayer(layerId, name);
    await this.commitLayerChange(screen);
  }

  /** Sets the layer visibility from the supplied data. */
  async setLayerVisibility(layerId, visible) {
    const screen = this.getActiveScreen();
    const layer = this.getCanvasModel(screen).getLayer(layerId);
    const stateId = this.services.getActivePreviewStateId?.(screen.data) || "default";
    if (this.services.setPreviewLayerVisibility) {
      this.services.setPreviewLayerVisibility(screen, layer, visible, stateId);
    } else {
      this.getCanvasModel(screen).setLayerVisibility(layerId, visible);
    }
    await this.commitLayerChange(screen);
  }

  /** Moves the layer for the current editor state. */
  async moveLayer(layerId, direction) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    if (!this.getCanvasModel(screen).moveLayer(layerId, direction)) return;
    await this.commitLayerChange(screen);
  }

  /** Updates the layer for the current editor state. */
  async reorderLayer(layerId, targetLayerId, insertAfter) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    if (!this.getCanvasModel(screen).reorderLayer(layerId, targetLayerId, insertAfter)) return;
    await this.commitLayerChange(screen);
  }

  /** Moves the material for the current editor state. */
  async moveMaterial(materialIndex, direction) {
    return this.movePlacement([materialIndex], direction);
  }

  /** Moves the placement for the current editor state. */
  async movePlacement(path, direction) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    const model = this.getCanvasModel(screen);
    const selectedId = getScreenPlacementAtPath(
      screen.data.materials,
      this.state.activeInstancePath || []
    )?.id;
    if (!model.movePlacement(path, direction)) return;
    await this.commitPlacementChange(screen, selectedId);
  }

  /** Updates the material for the current editor state. */
  async reorderMaterial(materialIndex, targetMaterialId, insertAfter) {
    const screen = this.getActiveScreen();
    return this.reorderPlacement([materialIndex], [screen.data.materials.findIndex(
      (material) => material.id === targetMaterialId
    )], insertAfter);
  }

  /** Updates the placement for the current editor state. */
  async reorderPlacement(path, targetPath, insertAfter) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    const model = this.getCanvasModel(screen);
    const selectedId = getScreenPlacementAtPath(
      screen.data.materials,
      this.state.activeInstancePath || []
    )?.id;
    if (!model.reorderPlacement(path, targetPath, insertAfter)) return;
    await this.commitPlacementChange(screen, selectedId);
  }

  /** Updates the layer for the current editor state. */
  async deleteLayer(layerId) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    const model = this.getCanvasModel(screen);
    const materials = screen.data.materials;
    const selectedId = getScreenPlacementAtPath(
      materials,
      this.state.activeInstancePath || []
    )?.id;
    const removedPlacementIds = model.deleteLayer(layerId);
    this.services.removePlacementStateOverrides?.(screen, removedPlacementIds, [layerId]);
    await this.commitLayerChange(screen);
    if (selectedId && getScreenPlacementPathById(materials, selectedId)) {
      await this.selectPlacementById(materials, selectedId);
    } else {
      this.services.selectInstance?.([], null);
    }
  }

  /** Updates the material layer for the current editor state. */
  async assignMaterialLayer(materialIndex, layerId) {
    return this.assignPlacementLayer([materialIndex], layerId);
  }

  /** Updates the placement layer for the current editor state. */
  async assignPlacementLayer(path, layerId) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    this.getCanvasModel(screen).assignPlacementLayer(path, layerId);
    await this.commitLayerChange(screen);
  }

  /** Groups the selected placements and persists their combined geometry. */
  async group(paths) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    this.services.beginEditTransaction?.();
    try {
      const previousPlacements = structuredClone(screen.data.materials);
      const model = this.getCanvasModel(screen);
      const id = model.getUniqueGroupId();
      const stateSnapshots = this.captureNamedStatePlacements(screen);
      for (const { stateId, placements } of stateSnapshots) {
        new ScreenCanvasModel({ layers: screen.data.layers, materials: placements })
          .groupPlacements(paths, id);
      }
      const path = model.groupPlacements(paths, id);
      for (const { stateId, placements } of stateSnapshots) {
        this.services.persistStatePlacements?.(screen, placements, stateId);
      }
      this.services.updateScreenPlacementReferences?.(
        screen,
        previousPlacements,
        screen.data.materials
      );
      await this.commitLayerChange(screen);
      this.services.selectInstance?.(path, null);
      return path;
    } finally {
      this.services.endEditTransaction?.();
    }
  }

  /** Ungroups the selected group while preserving transformed child placements. */
  async ungroup(path) {
    const screen = this.getActiveScreen();
    this.requireDefaultState(screen);
    const group = getScreenPlacementAtPath(screen.data.materials, path);
    if (!isScreenGroup(group)) throw new Error("Select a group before ungrouping it.");
    const groupId = group.id;
    if (await this.services.confirmUngroupPlacementReferences?.(screen, groupId) === false) {
      return null;
    }
    this.services.beginEditTransaction?.();
    try {
      const previousPlacements = structuredClone(screen.data.materials);
      const stateSnapshots = this.captureNamedStatePlacements(screen);
      const stateChildVisibility = this.captureUngroupedStateVisibility(stateSnapshots, path, screen);
      this.applyBaseUngroupVisibility(screen, path);
      const children = this.getCanvasModel(screen).ungroupPlacement(path);
      if (groupId) this.services.removePlacementStateOverrides?.(screen, [groupId]);
      for (const { stateId, placements } of stateSnapshots) {
        this.services.persistStatePlacements?.(screen, placements, stateId);
      }
      this.restoreUngroupedChildVisibility(screen, stateChildVisibility);
      this.services.updateScreenPlacementReferences?.(
        screen,
        previousPlacements,
        screen.data.materials
      );
      await this.commitLayerChange(screen);
      const first = children[0];
      const instance = getScreenPlacementAtPath(screen.data.materials, first);
      this.services.selectInstance?.(first, instance?.src || null);
      return children;
    } finally {
      this.services.endEditTransaction?.();
    }
  }

  /** Captures the ungrouped state visibility for the current editor state. */
  captureUngroupedStateVisibility(stateSnapshots, path, screen) {
    const stateChildVisibility = [];
    for (const { stateId, placements } of stateSnapshots) {
      const stateGroup = getScreenPlacementAtPath(placements, path);
      if (stateGroup) this.captureGroupChildVisibility(stateChildVisibility, stateGroup, stateId, screen);
      new ScreenCanvasModel({ layers: screen.data.layers, materials: placements })
        .ungroupPlacement(path);
    }
    return stateChildVisibility;
  }

  /** Captures the group child visibility for the current editor state. */
  captureGroupChildVisibility(result, group, stateId, screen) {
    const groupVisible = this.getInstanceVisibility(group, stateId, screen);
    group.children.forEach((child) => {
      result.push({
        id: child.id,
        stateId,
        visible: groupVisible && this.getInstanceVisibility(child, stateId, screen)
      });
    });
  }

  /** Resolves visibility from the selected state, placement, and layer defaults. */
  getInstanceVisibility(instance, stateId, screen) {
    return this.services.isInstanceVisible
      ? this.services.isInstanceVisible(instance, stateId, screen.data)
      : true;
  }

  /** Applies the base ungroup visibility to the current editor state. */
  applyBaseUngroupVisibility(screen, path) {
    const baseGroup = getScreenPlacementAtPath(screen.data.materials, path);
    if (baseGroup && this.services.isInstanceVisible &&
        !this.services.isInstanceVisible(baseGroup, "default", screen.data)) {
      baseGroup.children.forEach((child) => { child.visible = false; });
    }
  }

  /** Restores the ungrouped child visibility for the current editor state. */
  restoreUngroupedChildVisibility(screen, stateChildVisibility) {
    for (const { id, stateId, visible } of stateChildVisibility) {
      const childPath = getScreenPlacementPathById(screen.data.materials, id);
      const child = childPath && getScreenPlacementAtPath(screen.data.materials, childPath);
      if (child) this.services.setInstanceVisible?.(screen, child, visible, stateId);
    }
  }

  /** Deletes the selected entry and updates dependent editor state. */
  async delete(path) {
    return this.deleteMany([path]);
  }

  /** Deletes selected placements together, pruning groups emptied by the removal. */
  async deleteMany(paths) {
    const { state, services } = this;
    const screen = state.screens[state.activeScreenIndex];
    if (!screen || !Array.isArray(paths)) {
      throw new Error("Select a Material placement before deleting it.");
    }
    this.requireDefaultState(screen);
    const model = this.getCanvasModel(screen);
    if (!model.getTopLevelSelectedPaths(paths).length) {
      throw new Error("Select a Material placement before deleting it.");
    }

    services.beginEditTransaction?.();
    try {
      const removedPlacementIds = model.removePlacements(paths);
      services.removePlacementStateOverrides?.(screen, removedPlacementIds);
      services.selectInstance?.([], null);
      services.markEdited(screen.file);
      await services.renderScreen(state.activeScreenIndex);
    } finally {
      services.endEditTransaction?.();
    }
  }

  /** Returns the active screen. */
  getActiveScreen() {
    const screen = this.state.screens[this.state.activeScreenIndex];
    if (!screen) throw new Error("Select a Screen before editing layers.");
    normalizeScreenLayers(screen.data);
    return screen;
  }

  /** Creates a domain model over the active Screen data without Studio services. */
  getCanvasModel(screen) {
    return new ScreenCanvasModel(screen.data);
  }

  /** Updates the default state for the current editor state. */
  requireDefaultState(screen = this.getActiveScreen()) {
    if ((this.services.getActivePreviewStateId?.(screen.data) || "default") !== "default") {
      throw new Error("Placement and layer structure can only be edited in the Default state.");
    }
  }

  /** Updates the layer change for the current editor state. */
  async commitLayerChange(screen) {
    this.services.markEdited(screen.file);
    await this.services.renderScreen(this.state.activeScreenIndex);
  }

  /** Captures the named state placements for the current editor state. */
  captureNamedStatePlacements(screen) {
    const states = this.services.getScreenPreviewStates?.(screen.data) || [];
    return states
      .filter((previewState) => previewState.id !== "default")
      .map((previewState) => ({
        stateId: previewState.id,
        placements: screen.data.materials.map((placement) =>
          this.services.resolvePlacementForState
            ? this.services.resolvePlacementForState(
              placement,
              previewState.id,
              screen.data
            )
            : structuredClone(placement)
        )
      }));
  }

  /** Updates the placement change for the current editor state. */
  async commitPlacementChange(screen, placementId) {
    await this.commitLayerChange(screen);
    if (!placementId) return;
    const path = getScreenPlacementPathById(screen.data.materials, placementId);
    const placement = path && getScreenPlacementAtPath(screen.data.materials, path);
    this.services.selectInstance?.(path || [], placement?.src || null);
  }

  /** Selects the placement by id and updates the related editor state. */
  async selectPlacementById(placements, id) {
    const path = getScreenPlacementPathById(placements, id);
    const placement = path && getScreenPlacementAtPath(placements, path);
    this.services.selectInstance?.(path || [], placement?.src || null);
  }
}
