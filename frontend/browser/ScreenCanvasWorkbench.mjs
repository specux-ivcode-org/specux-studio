import { MaterialCanvas } from "./MaterialCanvas.mjs";
import { ScreenCanvasModel } from "./ScreenCanvasModel.mjs";
import { ScreenCanvasRenderer } from "./ScreenCanvasRenderer.mjs";
import { ScreenRulerController } from "./ScreenRulerController.mjs";
import { ScreenCanvasViewportController } from "./ScreenCanvasViewportController.mjs";
import { ScreenSelectionController } from "./ScreenSelectionController.mjs";
import {
  applyScreenCanvasSelection,
  updateScreenCanvasSelection
} from "./ScreenCanvasSelection.mjs";
import { applyScreenCanvasFocus } from "./ScreenCanvasFocus.mjs";
import { ScreenCanvasPlacementDropController } from "./ScreenCanvasPlacementDropController.mjs";
import { ScreenMaterialRenderer } from "./ScreenMaterialRenderer.mjs";
import { applyScreenCanvasViewMode } from "./ScreenCanvasViewModes.mjs";
import { TemplateMarkupRenderer } from "./TemplateMarkupRenderer.mjs";
import {
  canvasWorkbenchPresets,
  screenCanvasFixtures
} from "../examples/canvas-workbench-fixtures.mjs";
import {
  canGroupScreenPlacements,
  getScreenPlacementPathById,
  isScreenGroup
} from "../../shared/ScreenGroups.mjs";

const fixtureSelect = document.getElementById("fixture-select");
const stage = document.getElementById("screen-stage");
const status = document.getElementById("workbench-status");
const fixtureName = document.getElementById("fixture-name");
const layerList = document.getElementById("workbench-layer-list");
const placementList = document.getElementById("workbench-placement-list");
const layerNameInput = document.getElementById("workbench-layer-name");
const addLayerButton = document.getElementById("add-layer");
const renameLayerButton = document.getElementById("rename-layer");
const moveLayerUpButton = document.getElementById("move-layer-up");
const moveLayerDownButton = document.getElementById("move-layer-down");
const deleteLayerButton = document.getElementById("delete-layer");
const assignPlacementLayerButton = document.getElementById("assign-selected-placement-layer");
const groupPlacementsButton = document.getElementById("group-selected-placements");
const ungroupPlacementButton = document.getElementById("ungroup-selected-placement");
const blurUnselectedToggle = document.getElementById("workbench-blur-unselected");
const placementXSizeInput = document.getElementById("workbench-placement-x-size");
const placementYSizeInput = document.getElementById("workbench-placement-y-size");
const placementSource = document.getElementById("workbench-placement-source");
const placementSizeError = document.getElementById("workbench-placement-size-error");
const fitAllButton = document.getElementById("screen-canvas-fit-all");
const fitSelectionButton = document.getElementById("screen-canvas-fit-selection");
const centerSelectionButton = document.getElementById("screen-canvas-center-selection");
const fitZoomMinimumInput = document.getElementById("screen-canvas-fit-min-zoom");
const fitZoomMaximumInput = document.getElementById("screen-canvas-fit-max-zoom");
const fitZoomBoundsError = document.getElementById("screen-canvas-fit-zoom-error");
const searchParams = new URLSearchParams(location.search);
const fixtureKey = searchParams.get("fixture");
const requestedPreset = searchParams.get("preset");
const buttonMaterialPath = "materials/button.stml";
const buttonMaterialDefinition =
  screenCanvasFixtures["card-layout"].materials[buttonMaterialPath];
const initialPreset = canvasWorkbenchPresets[requestedPreset]?.canvas === "screen"
  ? requestedPreset
  : fixtureKey === canvasWorkbenchPresets.material.fixture
    ? "material"
    : "screen";
const initialFixture = requestedPreset === initialPreset
  ? canvasWorkbenchPresets[initialPreset].fixture
  : screenCanvasFixtures[fixtureKey]
    ? fixtureKey
    : canvasWorkbenchPresets[initialPreset].fixture;

let fixture = null;
let screen = null;
let model = null;
let selectedPath = [];
let selectedPaths = [];
let selectedLayerId = null;
const collapsedGroupIds = new Set();

const state = {
  activeInstancePath: [],
  activeInstancePaths: [],
  isRenderOnly: false,
  viewingSpec: false,
  viewingMaterialFile: false,
  viewingWorkflow: false,
  viewingTheme: false,
  allowViewModeInteractions: true,
  selectionTool: "select",
  panToolActive: false,
  scaleType: "xy",
  moveEnabled: true,
  rotationEnabled: true,
  selectionPadding: 0,
  selectionBorderWidth: 2,
  materialFiles: new Map()
};
const templateMarkupRenderer = new TemplateMarkupRenderer({
  appRoot: new URL("/", location.href)
});
const selectInstance = (path, _source, options = {}) => {
  const selection = updateScreenCanvasSelection(selectedPaths, path, options);
  selectedPath = selection.activeInstancePath;
  selectedPaths = selection.activeInstancePaths;
  applySelectionState();
};

/** Compares two placement paths. */
function samePath(left, right) {
  return left.length === right.length && left.every((part, index) => part === right[index]);
}

/** Applies the current multi-selection to Material hosts and workbench controls. */
function applySelectionState() {
  selectedPath = [...(selectedPaths[selectedPaths.length - 1] || [])];
  state.activeInstancePath = [...selectedPath];
  state.activeInstancePaths = selectedPaths.map((path) => [...path]);
  applyScreenCanvasSelection(stage, selectedPaths);
  applyScreenCanvasFocus(stage, selectedPaths, blurUnselectedToggle?.checked ?? true);
  document.getElementById("remove-material").disabled = !selectedPaths.length;
  renderPlacementList();
  updateLayerActionState();
  updateGroupActionState();
  updateViewportNavigationState();
};
blurUnselectedToggle?.addEventListener("change", () => {
  applyScreenCanvasFocus(stage, selectedPaths, blurUnselectedToggle.checked);
});
const materialCanvas = new MaterialCanvas({
  state,
  services: {
    document,
    markEdited() {},
    renderInspector() {},
    selectInstance,
    openScreenPlacementContextMenu() {},
    persistPlacementState() {
      status.textContent = "Canvas changes are in memory only.";
    }
  }
});
const materialRenderer = new ScreenMaterialRenderer({
  state: {
    get activeInstancePath() { return state.activeInstancePath; },
    get activeInstancePaths() { return state.activeInstancePaths; },
    get materialFiles() { return state.materialFiles; },
    get isRenderOnly() { return false; },
    get viewingSpec() { return false; },
    get viewingMaterialFile() { return state.viewingMaterialFile; },
    get viewingWorkflow() { return state.viewingWorkflow; },
    get selectionTool() { return state.selectionTool; },
    get panToolActive() { return state.panToolActive; },
    get moveEnabled() { return state.moveEnabled; },
    get rotationEnabled() { return state.rotationEnabled; }
  },
  services: {
    document,
    sameInstancePath: (left, right) =>
      left.length === right.length && left.every((part, index) => part === right[index]),
    selectInstance,
    openScreenPlacementContextMenu() {},
    templateMarkupRenderer
  }
});
const canvasRenderer = new ScreenCanvasRenderer({
  services: {
    resolvePlacementForState: (placement) => placement,
    isInstanceVisible: (placement) => typeof placement.visible === "boolean"
      ? placement.visible
      : typeof placement.visibility?.default === "boolean"
        ? placement.visibility.default
        : true,
    isLayerVisible: (layer) => layer?.visible !== false,
    renderMaterial: (placement, index, path) => materialRenderer.render(placement, index, path),
    createMaterialFrame: (
      host, placement, index, parent, selectedScreen, path, parentTransform, rootContent
    ) => materialCanvas.createFrame(
      host, placement, index, parent, selectedScreen, path, parentTransform, rootContent
    )
  }
});
const rulerController = new ScreenRulerController({
  documentObject: document,
  windowObject: window,
  contentSelector: ":scope > #screen-stage"
});
const selectionController = new ScreenSelectionController({
  state,
  services: {
    document,
    byId: (id) => document.getElementById(id),
    selectInstances(paths) {
      selectInstance(paths.at(-1) || [], null, { paths });
    },
    setSelectionTool(tool) {
      state.selectionTool = tool;
    },
    setScaleType(scaleType) {
      state.scaleType = scaleType;
    },
    setMoveEnabled(isEnabled) {
      state.moveEnabled = isEnabled;
    },
    setRotationEnabled(isEnabled) {
      state.rotationEnabled = isEnabled;
    },
    setSelectionPadding(padding) {
      state.selectionPadding = padding;
      renderCanvas();
    },
    setSelectionBorderWidth(borderWidth) {
      state.selectionBorderWidth = borderWidth;
      renderCanvas();
    },
    setPanToolActive(isActive) {
      state.panToolActive = isActive;
      viewportController.setPanToolActive(isActive);
    },
    openPlacementContextMenu() {},
    openBackgroundContextMenu() {},
    closePlacementContextMenu() {}
  }
});
const viewportController = new ScreenCanvasViewportController({
  documentObject: document,
  windowObject: window,
  renderRulers: () => rulerController.render(),
  onPanModifierChange: (isActive) =>
    selectionController.setPanModifierActive(isActive)
});
const placementDropController = new ScreenCanvasPlacementDropController({
  documentObject: document,
  preview: document.getElementById("screen-preview"),
  getDropGeometry: (...args) => viewportController.getMaterialDropGeometry(...args),
  onDrop: ({ size, position }) => addButtonPlacement(size, position)
});
placementDropController.bind(placementSource, getButtonPlacementSize);

const presetOptions = document.createElement("optgroup");
presetOptions.label = "Preset configurations";
for (const [key, preset] of Object.entries(canvasWorkbenchPresets)) {
  const option = document.createElement("option");
  option.value = `preset:${key}`;
  option.textContent = preset.name;
  presetOptions.append(option);
}
fixtureSelect.append(presetOptions);

/** Applies a preset's tool settings, falling back to normal Screen defaults. */
function applyToolDefaults(preset) {
  const toolDefaults = preset?.tools || {};
  blurUnselectedToggle.checked = toolDefaults.blurUnselectedPlacements === true;
  const scaleType = Object.hasOwn(toolDefaults, "scaleType")
    ? toolDefaults.scaleType
    : "xy";
  selectionController.selectScaleType(scaleType);
  const selectionPadding = toolDefaults.selectionPadding ?? 0;
  document.querySelector("[data-selection-padding]").value = String(selectionPadding);
  selectionController.setSelectionPadding(selectionPadding);
  for (const [action, enabled] of Object.entries({
    move: toolDefaults.move ?? true,
    rotate: toolDefaults.rotate ?? true
  })) {
    if (selectionController.isCanvasActionEnabled(action) !== enabled) {
      selectionController.toggleCanvasAction(action);
    }
  }
}

/** Returns the valid size currently configured for the Button placement. */
function getButtonPlacementSize() {
  const width = placementXSizeInput.valueAsNumber;
  const height = placementYSizeInput.valueAsNumber;
  const valid = Number.isFinite(width) && width > 0 &&
    Number.isFinite(height) && height > 0;
  placementXSizeInput.setAttribute("aria-invalid", String(!Number.isFinite(width) || width <= 0));
  placementYSizeInput.setAttribute("aria-invalid", String(!Number.isFinite(height) || height <= 0));
  placementSizeError.textContent = valid ? "" : "Enter positive X and Y sizes.";
  placementSource.disabled = !valid;
  return valid ? { width, height } : null;
}

function updateButtonPlacementSizeValidation() {
  getButtonPlacementSize();
}

/** Creates and selects a Button placement at the requested canvas position. */
function addButtonPlacement(size, position) {
  const definition = state.materialFiles.get(buttonMaterialPath);
  if (!definition) {
    throw new Error(`Button Material "${buttonMaterialPath}" is not available.`);
  }
  const placement = model.addPlacement(definition, buttonMaterialPath, size, position);
  selectedPaths = [[model.placements.indexOf(placement)]];
  selectedPath = [...selectedPaths[0]];
  renderCanvas();
  status.textContent = `Added Button placement (${size.width} x ${size.height}px) in memory.`;
}

/** Loads one local fixture and renders it through the production canvas modules. */
function loadFixture(key, presetKey = null) {
  fixture = screenCanvasFixtures[key];
  if (!fixture) throw new Error(`Unknown Screen canvas fixture "${key}".`);
  const preset = canvasWorkbenchPresets[presetKey];
  const viewMode = preset?.viewMode || "screen";
  applyScreenCanvasViewMode(state, "screen");
  screen = structuredClone(fixture.screen);
  model = new ScreenCanvasModel(screen.data);
  selectedLayerId = model.layers[0]?.id || null;
  const materials = {
    ...fixture.materials,
    [buttonMaterialPath]: fixture.materials[buttonMaterialPath] || buttonMaterialDefinition
  };
  state.materialFiles = new Map(Object.entries(materials).map(([file, definition]) => [
    file,
    {
      ...definition,
      file,
      base: new URL("/", location.href),
      data: { ...definition, attributes: definition.attributes || {} }
    }
  ]));
  selectedPath = [];
  selectedPaths = [];
  collapsedGroupIds.clear();
  selectionController.setScreen(screen);
  selectionController.selectTool("select");
  applyToolDefaults(preset);
  applyScreenCanvasViewMode(state, viewMode);
  selectionController.updateControls();
  state.activeInstancePath = [];
  state.activeInstancePaths = [];
  fixtureSelect.value = presetKey ? `preset:${presetKey}` : `fixture:${key}`;
  fixtureName.textContent = fixture.name;
  const url = new URL(location.href);
  url.searchParams.set("fixture", key);
  if (presetKey) url.searchParams.set("preset", presetKey);
  else url.searchParams.delete("preset");
  history.replaceState(null, "", url);
  renderCanvas();
}

/** Loads the selected Screen canvas preset. */
function loadSelectedConfiguration() {
  const [, key] = fixtureSelect.value.split(":");
  const preset = canvasWorkbenchPresets[key];
  if (!preset || preset.canvas !== "screen") {
    throw new Error(`Unknown Screen canvas preset "${key}".`);
  }
  loadFixture(preset.fixture, key);
}

/** Updates layer action availability for the selected layer and placement. */
function updateLayerActionState() {
  const layers = model?.layers || [];
  const selectedLayerIndex = layers.findIndex((layer) => layer.id === selectedLayerId);
  const selectedPlacement = selectedPaths.length === 1 && selectedPath.length === 1
    ? getPlacementAtPath(selectedPath)
    : null;
  disableWhenPlacementEditingIsUnavailable(addLayerButton);
  disableWhenPlacementEditingIsUnavailable(layerNameInput);
  disableWhenPlacementEditingIsUnavailable(
    renameLayerButton,
    selectedLayerIndex < 0,
    !layerNameInput.value.trim()
  );
  disableWhenPlacementEditingIsUnavailable(moveLayerUpButton, selectedLayerIndex <= 0);
  disableWhenPlacementEditingIsUnavailable(
    moveLayerDownButton,
    selectedLayerIndex < 0,
    selectedLayerIndex >= layers.length - 1
  );
  disableWhenPlacementEditingIsUnavailable(deleteLayerButton, layers.length <= 1, selectedLayerIndex < 0);
  disableWhenPlacementEditingIsUnavailable(
    assignPlacementLayerButton,
    !selectedPlacement,
    selectedPlacement?.layer === selectedLayerId
  );
}

/** Disables an editing control only when its operation is unavailable. */
function disableWhenPlacementEditingIsUnavailable(control, ...conditions) {
  control.disabled = conditions.some(Boolean);
}

/** Updates group and ungroup availability from the current placement selection. */
function updateGroupActionState() {
  disableWhenPlacementEditingIsUnavailable(
    groupPlacementsButton,
    !model,
    model && !canGroupScreenPlacements(model.placements, selectedPaths)
  );
  const selectedPlacement = selectedPaths.length === 1
    ? getPlacementAtPath(selectedPath)
    : null;
  disableWhenPlacementEditingIsUnavailable(ungroupPlacementButton, !isScreenGroup(selectedPlacement));
}

/** Returns the placement at the requested nested path, if it still exists. */
function getPlacementAtPath(path) {
  let siblings = model?.placements;
  let placement = null;
  for (const index of path) {
    placement = siblings?.[index] || null;
    if (!placement) return null;
    siblings = placement.children;
  }
  return placement;
}

/** Rebuilds the layer list and its visibility controls from the current model. */
function renderLayerControls() {
  layerList.replaceChildren();
  for (const layer of model.layers) {
    const row = document.createElement("li");
    const selectButton = document.createElement("button");
    selectButton.className = "workbench-layer-select";
    selectButton.type = "button";
    selectButton.textContent = layer.name;
    selectButton.setAttribute("aria-pressed", String(layer.id === selectedLayerId));
    selectButton.setAttribute("aria-label", `Select layer ${layer.name}`);
    selectButton.addEventListener("click", () => {
      selectedLayerId = layer.id;
      renderLayerControls();
    });

    const visibilityLabel = document.createElement("label");
    visibilityLabel.className = "workbench-layer-visibility";
    const visibilityInput = document.createElement("input");
    visibilityInput.type = "checkbox";
    visibilityInput.checked = layer.visible !== false;
    visibilityInput.setAttribute("aria-label", `Show ${layer.name}`);
    visibilityInput.addEventListener("change", () => {
      model.setLayerVisibility(layer.id, visibilityInput.checked);
      renderCanvas();
    });
    visibilityLabel.append(visibilityInput, "Visible");
    row.append(selectButton, visibilityLabel);
    layerList.append(row);
  }

  const selectedLayer = model.layers.find((layer) => layer.id === selectedLayerId);
  layerNameInput.value = selectedLayer?.name || "";
  renderPlacementList();
  updateLayerActionState();
}

/** Lists the selected layer's placements and recursively exposes group contents. */
function renderPlacementList() {
  if (!model) return;
  placementList.replaceChildren();
  const placements = model.placements
    .map((placement, index) => ({ placement, index }))
    .filter(({ placement }) => placement.layer === selectedLayerId);

  if (!placements.length) {
    const emptyRow = document.createElement("li");
    emptyRow.className = "workbench-placement-empty";
    emptyRow.textContent = "No placements on this layer.";
    placementList.append(emptyRow);
    return;
  }

  for (const [layerPosition, entry] of placements.entries()) {
    appendPlacementRow(entry.placement, [entry.index], placementList, layerPosition, placements.length);
  }
}

/** Builds one placement row and its expanded child rows. */
function appendPlacementRow(placement, path, list, siblingIndex, siblingCount) {
  const label = `${placement.id || "placement"} — ${
    state.materialFiles.get(placement.src)?.name || (isScreenGroup(placement) ? "Group" : "Material")
  }`;
  const rowItem = document.createElement("li");
  const row = document.createElement("div");
  row.className = "workbench-placement-row";
  row.style.marginLeft = `${(path.length - 1) * 12}px`;
  const selectButton = document.createElement("button");
  selectButton.className = "workbench-placement-select";
  selectButton.type = "button";
  selectButton.textContent = label;
  selectButton.setAttribute("aria-label", `Select placement ${label}`);
  selectButton.setAttribute(
    "aria-pressed",
    String(selectedPaths.some((selected) => samePath(selected, path)))
  );
  selectButton.addEventListener("click", () =>
    selectInstance(path, null, { toggle: state.selectionTool === "multi-select" })
  );
  row.append(selectButton);

  if (isScreenGroup(placement)) {
    const isExpanded = !collapsedGroupIds.has(placement.id);
    const toggleButton = document.createElement("button");
    toggleButton.type = "button";
    toggleButton.textContent = isExpanded ? "Hide" : "Show";
    toggleButton.setAttribute("aria-expanded", String(isExpanded));
    toggleButton.setAttribute(
      "aria-label",
      `${isExpanded ? "Hide" : "Show"} contents of ${label}`
    );
    toggleButton.addEventListener("click", () => {
      if (isExpanded) collapsedGroupIds.add(placement.id);
      else collapsedGroupIds.delete(placement.id);
      renderPlacementList();
    });
    row.append(toggleButton);
  }

  const moveUpButton = document.createElement("button");
  moveUpButton.type = "button";
  moveUpButton.textContent = "Up";
  disableWhenPlacementEditingIsUnavailable(moveUpButton, siblingIndex === 0);
  moveUpButton.setAttribute("aria-label", `Move ${label} up within its parent`);
  moveUpButton.addEventListener("click", () => movePlacement(path, -1));

  const moveDownButton = document.createElement("button");
  moveDownButton.type = "button";
  moveDownButton.textContent = "Down";
  disableWhenPlacementEditingIsUnavailable(moveDownButton, siblingIndex === siblingCount - 1);
  moveDownButton.setAttribute("aria-label", `Move ${label} down within its parent`);
  moveDownButton.addEventListener("click", () => movePlacement(path, 1));

  row.append(moveUpButton, moveDownButton);
  rowItem.append(row);
  list.append(rowItem);

  if (isScreenGroup(placement) && !collapsedGroupIds.has(placement.id)) {
    const childrenList = document.createElement("ul");
    childrenList.className = "workbench-placement-children";
    placement.children.forEach((child, index) =>
      appendPlacementRow(child, [...path, index], childrenList, index, placement.children.length)
    );
    rowItem.append(childrenList);
  }
}

/** Reorders a placement among its siblings and keeps the moved item selected. */
function movePlacement(path, direction) {
  const placement = getPlacementAtPath(path);
  if (!placement || !model.movePlacement(path, direction)) return;
  const movedPath = getScreenPlacementPathById(model.placements, placement.id);
  if (movedPath) selectInstance(movedPath);
  renderCanvas();
}

/** Groups the selected sibling placements and opens the new group's contents. */
function groupSelectedPlacements() {
  if (!canGroupScreenPlacements(model.placements, selectedPaths)) return;
  const groupPath = model.groupPlacements(selectedPaths, model.getUniqueGroupId());
  collapsedGroupIds.clear();
  selectInstance(groupPath);
  renderCanvas();
}

/** Ungroups the selected group and selects its former children. */
function ungroupSelectedPlacement() {
  if (selectedPaths.length !== 1 || !isScreenGroup(getPlacementAtPath(selectedPath))) return;
  collapsedGroupIds.clear();
  selectedPaths = model.ungroupPlacement(selectedPath);
  applySelectionState();
  renderCanvas();
}

/** Rebuilds the production Screen canvas from the current in-memory fixture model. */
function renderCanvas() {
  stage.replaceChildren();
  stage.style.width = `${fixture.canvas.width}px`;
  stage.style.height = `${fixture.canvas.height}px`;
  canvasRenderer.render(screen, stage, "default");
  selectionController.render();
  selectedPaths = selectedPaths.filter((path) => getPlacementAtPath(path));
  applySelectionState();
  renderLayerControls();
  status.textContent = state.viewingWorkflow
    ? "Workflow preset: Screen preview; tester tools remain adjustable."
    : state.viewingMaterialFile
      ? "Material preset: demo Material; tester tools remain adjustable."
      : "Screen mode: changes are in memory only.";
  rulerController.render();
}

/** Reads and validates the configured minimum and maximum fit zoom percentages. */
function getFitZoomBounds() {
  const minZoom = Number(fitZoomMinimumInput.value) / 100;
  const maxZoom = Number(fitZoomMaximumInput.value) / 100;
  const cameraMinimum = Number(fitZoomMinimumInput.min) / 100;
  const cameraMaximum = Number(fitZoomMaximumInput.max) / 100;
  if (!Number.isFinite(minZoom) || !Number.isFinite(maxZoom) ||
      minZoom < cameraMinimum || maxZoom > cameraMaximum || minZoom > maxZoom) {
    return null;
  }
  return { minZoom, maxZoom };
}

/** Keeps viewport framing commands available only when their targets and bounds are valid. */
function updateViewportNavigationState() {
  const fitZoomBounds = getFitZoomBounds();
  const hasVisiblePlacements = viewportController.getVisiblePlacementTargets().length > 0;
  const hasSelection = viewportController.getSelectedPlacementTargets().length > 0;
  fitAllButton.disabled = !hasVisiblePlacements || !fitZoomBounds;
  fitSelectionButton.disabled = !hasSelection || !fitZoomBounds;
  centerSelectionButton.disabled = !hasSelection;
  fitZoomMinimumInput.setAttribute("aria-invalid", String(!fitZoomBounds));
  fitZoomMaximumInput.setAttribute("aria-invalid", String(!fitZoomBounds));
  fitZoomBoundsError.textContent = fitZoomBounds
    ? ""
    : "Use values from 25% to 200%, with the minimum no greater than the maximum.";
}

document.getElementById("remove-material").addEventListener("click", () => {
  if (!selectedPaths.length) return;
  model.removePlacements(selectedPaths);
  selectedPath = [];
  selectedPaths = [];
  collapsedGroupIds.clear();
  state.activeInstancePath = [];
  state.activeInstancePaths = [];
  renderCanvas();
});
document.getElementById("reload-fixture").addEventListener("click", () =>
  loadSelectedConfiguration()
);
fixtureSelect.addEventListener("change", loadSelectedConfiguration);
selectionController.bind();
addLayerButton.addEventListener("click", () => {
  selectedLayerId = model.createLayer();
  renderCanvas();
});
renameLayerButton.addEventListener("click", () => {
  model.renameLayer(selectedLayerId, layerNameInput.value);
  renderLayerControls();
  status.textContent = "Layer renamed in memory.";
});
layerNameInput.addEventListener("input", updateLayerActionState);
moveLayerUpButton.addEventListener("click", () => {
  if (model.moveLayer(selectedLayerId, -1)) renderCanvas();
});
moveLayerDownButton.addEventListener("click", () => {
  if (model.moveLayer(selectedLayerId, 1)) renderCanvas();
});
deleteLayerButton.addEventListener("click", () => {
  model.deleteLayer(selectedLayerId);
  selectedLayerId = model.layers[0].id;
  selectedPath = [];
  selectedPaths = [];
  collapsedGroupIds.clear();
  state.activeInstancePath = [];
  state.activeInstancePaths = [];
  renderCanvas();
});
assignPlacementLayerButton.addEventListener("click", () => {
  if (selectedPaths.length !== 1 || selectedPath.length !== 1) return;
  model.assignPlacementLayer(selectedPath, selectedLayerId);
  renderCanvas();
  status.textContent = "Placement layer changed in memory.";
});
groupPlacementsButton.addEventListener("click", groupSelectedPlacements);
ungroupPlacementButton.addEventListener("click", ungroupSelectedPlacement);
fitSelectionButton.addEventListener("click", () => {
  const fitZoomBounds = getFitZoomBounds();
  if (fitZoomBounds) viewportController.fitSelection(fitZoomBounds);
});
fitAllButton.addEventListener("click", () => {
  const fitZoomBounds = getFitZoomBounds();
  if (fitZoomBounds) viewportController.fitAll(fitZoomBounds);
});
centerSelectionButton.addEventListener("click", () => viewportController.centerSelection());
fitZoomMinimumInput.addEventListener("input", updateViewportNavigationState);
fitZoomMaximumInput.addEventListener("input", updateViewportNavigationState);
placementXSizeInput.addEventListener("input", updateButtonPlacementSizeValidation);
placementYSizeInput.addEventListener("input", updateButtonPlacementSizeValidation);

updateButtonPlacementSizeValidation();
loadFixture(initialFixture, initialPreset);
viewportController.bind();
rulerController.bind();
