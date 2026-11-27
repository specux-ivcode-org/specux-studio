import { BASE_LAYER_ID, normalizeScreenLayers } from "../../shared/ScreenLayers.mjs";
import {
  createScreenPlacementGroup,
  getScreenPlacementAtPath,
  getScreenPlacementBounds,
  getScreenPlacementLocation,
  getScreenPlacementPathById,
  isScreenGroup,
  getScreenPlacementMatrix,
  multiplyAffineMatrices,
  ungroupScreenPlacement
} from "../../shared/ScreenGroups.mjs";

const IDENTITY_MATRIX = { a: 1, b: 0, c: 0, d: 1 };

/** Returns the default canvas position for a placement index. */
export function defaultMaterialPosition(index) {
  return {
    x: 36 + (index % 4) * 240,
    y: 36 + Math.floor(index / 4) * 190
  };
}

/** Finds the next available placement position for the requested size. */
export function nextMaterialPosition(materials, size) {
  let lowestBottom = null;
  for (const [index, material] of materials.entries()) {
    const position = material.position || defaultMaterialPosition(index);
    const bounds = material.size && material.position
      ? getScreenPlacementBounds(material)
      : { y: position.y, height: size.height };
    const bottom = bounds.y + bounds.height;
    lowestBottom = Math.max(lowestBottom ?? bottom, bottom);
  }
  return {
    x: 36,
    y: lowestBottom === null ? 36 : Math.ceil(lowestBottom + 24)
  };
}

/** Owns Screen/Material canvas data operations without Studio state or DOM access. */
export class ScreenCanvasModel {
  /** Stores the Screen data model used by this canvas. */
  constructor(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new TypeError("Screen canvas data must be an object.");
    }
    this.data = data;
  }

  /** Returns the current top-level Screen placements. */
  get placements() {
    this.ensureCollections();
    return this.data.materials;
  }

  /** Returns the current Screen layers. */
  get layers() {
    this.ensureCollections();
    return this.data.layers;
  }

  /** Ensures the Screen contains valid layer and placement collections. */
  ensureCollections() {
    if (this.data.layers !== undefined && !Array.isArray(this.data.layers)) {
      throw new Error("Screen layers must be a list.");
    }
    if (this.data.materials !== undefined && !Array.isArray(this.data.materials)) {
      throw new Error("Screen materials must be a list.");
    }
    normalizeScreenLayers(this.data);
    if (!Array.isArray(this.data.materials)) this.data.materials = [];
  }

  /** Creates an unpersisted placement from a Material definition and geometry. */
  createPlacement(definition, filePath, size, position = null) {
    this.ensureCollections();
    if (!definition?.id || !filePath) {
      throw new Error("A Material definition and source path are required.");
    }
    if (!size || !Number.isFinite(size.width) || size.width <= 0 ||
        !Number.isFinite(size.height) || size.height <= 0) {
      throw new Error("Material placement size must contain positive dimensions.");
    }
    return {
      id: this.getUniquePlacementId(definition.id),
      src: filePath,
      ...this.getDefaultAttributes(definition.data?.attributes),
      position: this.getPlacementPosition(position, size),
      size: { width: size.width, height: size.height },
      rotation: 0,
      layer: this.getDefaultLayerId()
    };
  }

  /** Adds a placement created from a Material definition to the Screen. */
  addPlacement(definition, filePath, size, position = null) {
    const placement = this.createPlacement(definition, filePath, size, position);
    this.placements.push(placement);
    return placement;
  }

  /** Creates a new uniquely named Screen layer and returns its ID. */
  createLayer() {
    const layers = this.layers;
    let suffix = 1;
    while (layers.some((layer) => layer.id === `layer-${suffix}`)) suffix += 1;
    const layer = { id: `layer-${suffix}`, name: `Layer ${suffix}` };
    layers.unshift(layer);
    return layer.id;
  }

  /** Renames an existing layer after validating the proposed name. */
  renameLayer(layerId, name) {
    const layer = this.getLayer(layerId);
    const nextName = name.trim();
    if (!nextName) throw new Error("Layer names cannot be empty.");
    layer.name = nextName;
  }

  /** Sets base-state visibility for one Screen layer. */
  setLayerVisibility(layerId, visible) {
    const layer = this.getLayer(layerId);
    if (visible) delete layer.visible;
    else layer.visible = false;
  }

  /** Moves a layer one position in the Screen's layer order. */
  moveLayer(layerId, direction) {
    const layers = this.layers;
    const index = layers.findIndex((layer) => layer.id === layerId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= layers.length) return false;
    [layers[index], layers[nextIndex]] = [layers[nextIndex], layers[index]];
    return true;
  }

  /** Reorders a layer relative to another layer. */
  reorderLayer(layerId, targetLayerId, insertAfter) {
    const layers = this.layers;
    if (layerId === targetLayerId) return false;
    const fromIndex = layers.findIndex((layer) => layer.id === layerId);
    if (fromIndex < 0) throw new Error(`Layer "${layerId}" is no longer available.`);
    if (!layers.some((layer) => layer.id === targetLayerId)) {
      throw new Error(`Layer "${targetLayerId}" is no longer available.`);
    }
    const previousOrder = layers.map((layer) => layer.id);
    const [layer] = layers.splice(fromIndex, 1);
    const targetIndex = layers.findIndex((candidate) => candidate.id === targetLayerId);
    layers.splice(targetIndex + (insertAfter ? 1 : 0), 0, layer);
    return !layers.every((candidate, index) => candidate.id === previousOrder[index]);
  }

  /** Deletes a layer and its root placements, returning every removed placement ID. */
  deleteLayer(layerId) {
    const layers = this.layers;
    const index = layers.findIndex((layer) => layer.id === layerId);
    if (index < 0) throw new Error(`Layer "${layerId}" is no longer available.`);
    if (layers.length <= 1) throw new Error("At least one layer must remain on a Screen.");
    layers.splice(index, 1);
    const removedPlacementIds = [];
    for (let materialIndex = this.placements.length - 1; materialIndex >= 0; materialIndex -= 1) {
      const placement = this.placements[materialIndex];
      if (placement.layer !== layerId) continue;
      removedPlacementIds.push(...this.getPlacementIds(placement));
      this.placements.splice(materialIndex, 1);
    }
    return removedPlacementIds;
  }

  /** Assigns a root placement to an existing layer. */
  assignPlacementLayer(path, layerId) {
    if (path.length !== 1) {
      throw new Error("A placement inside a group inherits its layer from that group.");
    }
    this.getLayer(layerId);
    const placement = getScreenPlacementAtPath(this.placements, path);
    if (!placement) throw new Error("The Material placement is no longer available.");
    placement.layer = layerId;
  }

  /** Moves a placement among its eligible siblings. */
  movePlacement(path, direction) {
    const { siblings, index } = getScreenPlacementLocation(this.placements, path);
    const layerId = this.placements[path[0]]?.layer;
    const ordered = siblings
      .map((candidate, siblingIndex) => ({ candidate, siblingIndex }))
      .filter(({ candidate }) => path.length > 1 || candidate.layer === layerId);
    const layerIndex = ordered.findIndex(({ siblingIndex }) => siblingIndex === index);
    const next = ordered[layerIndex + direction];
    if (!next) return false;
    [siblings[index], siblings[next.siblingIndex]] =
      [siblings[next.siblingIndex], siblings[index]];
    return true;
  }

  /** Reorders a placement among siblings and updates its root layer when needed. */
  reorderPlacement(path, targetPath, insertAfter) {
    const { parentPath, siblings, index, placement: moving } =
      getScreenPlacementLocation(this.placements, path);
    const targetLocation = getScreenPlacementLocation(this.placements, targetPath);
    if (parentPath.length !== targetLocation.parentPath.length ||
        !parentPath.every((part, partIndex) => part === targetLocation.parentPath[partIndex])) {
      throw new Error("Placements can only be reordered among siblings.");
    }
    const target = targetLocation.placement;
    if (!moving) throw new Error("The Material placement is no longer available.");
    if (!target) throw new Error("The target placement is no longer available.");
    if (moving === target) return false;
    siblings.splice(index, 1);
    const targetIndex = siblings.indexOf(target);
    if (parentPath.length === 0) moving.layer = target.layer;
    siblings.splice(targetIndex + (insertAfter ? 1 : 0), 0, moving);
    return true;
  }

  /** Groups selected placements and returns the new group's path. */
  groupPlacements(paths, id) {
    return createScreenPlacementGroup(this.placements, paths, id).path;
  }

  /** Returns a unique ID for a new placement group. */
  getUniqueGroupId() {
    let suffix = 1;
    let id = "group";
    while (getScreenPlacementPathById(this.placements, id)) {
      suffix += 1;
      id = `group-${suffix}`;
    }
    return id;
  }

  /** Ungroups one Screen group and returns the new child paths. */
  ungroupPlacement(path) {
    return ungroupScreenPlacement(this.placements, path);
  }

  /** Removes selected placements and prunes groups emptied by the removal. */
  removePlacements(paths) {
    const selectedPaths = this.getTopLevelSelectedPaths(paths);
    for (const path of selectedPaths) {
      getScreenPlacementLocation(this.placements, path);
    }
    const selectedPathKeys = new Set(selectedPaths.map((path) => path.join(".")));
    const removedPlacementIds = [];
    this.removeSelectedPlacements(this.placements, [], selectedPathKeys, removedPlacementIds);
    return removedPlacementIds;
  }

  /** Returns unique selected paths with selected descendants removed. */
  getTopLevelSelectedPaths(paths) {
    const candidates = paths
      .filter((path) => Array.isArray(path) && path.length > 0 &&
        path.every((index) => Number.isInteger(index) && index >= 0))
      .map((path) => [...path]);
    const unique = candidates.filter((path, index) =>
      candidates.findIndex((candidate) =>
        candidate.length === path.length && candidate.every((value, pathIndex) =>
          value === path[pathIndex]
        )
      ) === index
    );
    return unique.filter((path) => !unique.some((candidate) =>
      candidate.length < path.length &&
      candidate.every((value, pathIndex) => value === path[pathIndex])
    ));
  }

  /** Returns all descendant placement IDs including the supplied placement. */
  getPlacementIds(placement) {
    return [
      placement.id,
      ...(placement.children || []).flatMap((child) => this.getPlacementIds(child))
    ];
  }

  /** Returns the accumulated transform of all groups that contain a placement path. */
  getParentTransform(path, resolvePlacement = (placement) => placement) {
    let matrix = IDENTITY_MATRIX;
    for (let depth = 1; depth < path.length; depth += 1) {
      const baseGroup = getScreenPlacementAtPath(this.placements, path.slice(0, depth));
      const group = baseGroup && resolvePlacement(baseGroup);
      if (!isScreenGroup(group)) {
        throw new Error("A nested placement must be contained by a group.");
      }
      matrix = multiplyAffineMatrices(matrix, getScreenPlacementMatrix(group));
    }
    return { matrix };
  }

  /** Returns an existing layer by ID or throws when it is unavailable. */
  getLayer(layerId) {
    const layer = this.layers.find((candidate) => candidate.id === layerId);
    if (!layer) throw new Error(`Layer "${layerId}" is no longer available.`);
    return layer;
  }

  /** Returns the configured base layer, defaulting to the first Screen layer. */
  getDefaultLayerId() {
    const layerId = this.layers.find((layer) => layer.id === BASE_LAYER_ID)?.id ||
      this.layers[0]?.id;
    if (!layerId) throw new Error("The Screen must have a layer before adding a Material.");
    return layerId;
  }

  /** Returns a unique placement ID for the supplied base ID. */
  getUniquePlacementId(baseId) {
    let id = baseId;
    for (let suffix = 2; getScreenPlacementPathById(this.placements, id); suffix += 1) {
      id = `${baseId}-${suffix}`;
    }
    return id;
  }

  /** Returns only overridable Material attributes that define a default. */
  getDefaultAttributes(attributes = {}) {
    const values = Object.fromEntries(
      Object.entries(attributes)
        .filter(([, attribute]) =>
          attribute.overridable === true && Object.hasOwn(attribute, "default")
        )
        .map(([name, attribute]) => [name, attribute.default])
    );
    return Object.keys(values).length ? { attributes: values } : {};
  }

  /** Returns a valid requested position or the next available canvas position. */
  getPlacementPosition(position, size) {
    if (Number.isFinite(position?.x) && Number.isFinite(position?.y)) {
      return {
        x: Math.max(0, Math.round(position.x)),
        y: Math.max(0, Math.round(position.y))
      };
    }
    return nextMaterialPosition(this.placements, size);
  }

  /** Removes selected paths recursively while preserving placement-tree indices. */
  removeSelectedPlacements(siblings, parentPath, selectedPathKeys, removedPlacementIds) {
    let removedAny = false;
    for (let index = siblings.length - 1; index >= 0; index -= 1) {
      const path = [...parentPath, index];
      const placement = siblings[index];
      if (selectedPathKeys.has(path.join("."))) {
        removedPlacementIds.push(...this.getPlacementIds(placement));
        siblings.splice(index, 1);
        removedAny = true;
        continue;
      }
      if (!isScreenGroup(placement)) continue;
      const removedChild = this.removeSelectedPlacements(
        placement.children,
        path,
        selectedPathKeys,
        removedPlacementIds
      );
      if (removedChild && placement.children.length === 0) {
        siblings.splice(index, 1);
        removedPlacementIds.push(placement.id);
      }
      removedAny ||= removedChild;
    }
    return removedAny;
  }
}
