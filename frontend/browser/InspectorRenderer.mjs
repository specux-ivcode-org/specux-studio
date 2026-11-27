import { BASE_LAYER_ID } from "../../shared/ScreenLayers.mjs";
import {
  getScreenPlacementIdPath,
  getScaleComponents,
  isScreenGroup,
  serializeScale
} from "../../shared/ScreenGroups.mjs";
import {
  getWorkflowHeaderDescription,
  parseWorkflowClickDirectives
} from "./WorkflowEditor.mjs";
import {
  WORKFLOW_EDGE_TYPES,
  parseWorkflowGraph,
  WORKFLOW_NODE_SHAPES
} from "./WorkflowGraphModel.mjs";

const LAYER_DRAG_TYPE = "application/x-specux-layer";
const MATERIAL_DRAG_TYPE = "application/x-specux-material";
const WORKFLOW_TARGET_DRAG_TYPE = "application/x-specux-workflow-target";

/** Builds the inspector panel for the active project or editor selection. */
export class InspectorRenderer {

  /** Stores the injected collaborators and initializes the instance state. */
  constructor({ state, services }) {
    this.state = state;
    this.services = services;
    this.screenDetailsTab = "properties";
    this.keepScreenDetails = false;
    this.selectedScreenFile = null;
    this.selectedScreenLayerId = BASE_LAYER_ID;
    this.selectedWorkflowPath = null;
    this.selectedWorkflowScreenFile = null;
    this.placementNavigation = { signature: "", index: -1 };
    this.placementNavigationButtons = [];
    this.placementRowsByPath = new Map();
    this.selectedPreviewStateOverrideKey = null;
    this.selectedPreviewStateOverrideStateId = null;
    this.selectedPreviewStateOverrideScreenFile = null;
  }

  /** Renders the selected editor view and refreshes its dependent preview and controls. */
  render() {
    const { state, services } = this;
    const panel = services.byId("inspector-content");
    const scrollPositions = this.captureScrollPositions(panel);
    if (!state.viewingWorkflow) this.keepScreenDetails = false;
    panel.parentElement?.classList?.toggle("layers-details-open", false);
    panel.replaceChildren();
    if (state.viewingProject) {
      this.renderProjectDetails(panel);
    } else if (state.viewingTheme) {
      services.themeEditor.renderDetails(panel);
    } else if (state.viewingSpec) {
      this.renderSpecDetails(panel);
    } else if (state.viewingMaterialFile) {
      this.renderMaterialFileDetails(
        panel,
        state.materialFiles.get(state.activeMaterialFilePath)
      );
    } else if (state.viewingWorkflow) {
      if (state.selectedWorkflowEdgeId) {
        this.renderSelectedWorkflowEdgeDetails(panel);
      } else if (state.selectedWorkflowNodeId) {
        this.renderSelectedWorkflowNodeDetails(panel);
      } else {
        this.renderWorkflowDetails(panel);
      }
    } else {
      this.renderActiveScreenDetails(panel);
    }
    this.restoreScrollPositions(panel, scrollPositions);
  }

  /** Renders the active Screen's editor details when the inspector remains Screen-owned. */
  renderActiveScreenDetails(panel) {
    const { state, services } = this;
    const screen = state.screens[state.activeScreenIndex]?.data;
    if (!screen) return;
    const baseInstance = state.activeInstancePath.length
      ? services.getInstanceAtPath({ data: screen }, state.activeInstancePath)
      : null;
    const stateId = services.getActivePreviewStateId(screen);
    const instance = baseInstance
      ? services.resolvePlacementForState(baseInstance, stateId, screen)
      : null;
    const material = instance ? state.materialFiles.get(instance.src) : null;
    this.renderScreenEditorDetails(
      panel,
      screen,
      instance,
      material,
      state.viewingPreviewState
    );
  }

  /** Captures the inspector's independent scroll positions before its contents are rebuilt. */
  captureScrollPositions(panel) {
    return {
      inspector: panel.parentElement?.scrollTop || 0,
      details: panel.querySelector("#screen-details-panel")?.scrollTop || 0,
      layers: panel.querySelector(".screen-layer-list")?.scrollTop || 0,
      placements: panel.querySelector(".screen-placement-list")?.scrollTop || 0
    };
  }

  /** Restores the inspector scroll positions after rendering replacement content. */
  restoreScrollPositions(panel, scrollPositions) {
    if (panel.parentElement) panel.parentElement.scrollTop = scrollPositions.inspector;
    const details = panel.querySelector("#screen-details-panel");
    const layers = panel.querySelector(".screen-layer-list");
    const placements = panel.querySelector(".screen-placement-list");
    if (details) details.scrollTop = scrollPositions.details;
    if (layers) layers.scrollTop = scrollPositions.layers;
    if (placements) placements.scrollTop = scrollPositions.placements;
  }

  /** Renders identity and target details for the selected workflow node. */
  renderSelectedWorkflowNodeDetails(panel) {
    const { state, services } = this;
    const nodeId = state.selectedWorkflowNodeId;
    if (!nodeId) return null;
    const source = state.workflowSources?.get(state.activeWorkflowPath) || "";
    const graph = parseWorkflowGraph(source);
    if (!graph.editable) return null;
    const node = graph.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) return null;
    const clickLink = parseWorkflowClickDirectives(source).clickLinks.get(nodeId) || "";

    this.appendSection(panel, "Selected workflow node");
    if (this.canEditWorkflowNodeProperties()) {
      services.appendEditableField(
        panel,
        "Name",
        node.label,
        (value) => services.updateWorkflowNodeLabel(value),
        {
          id: "workflow-node-name",
          required: true,
          disabled: !this.isWorkflowNodeEditable()
        }
      );
      services.appendEditableField(
        panel,
        "Shape",
        node.shape,
        (value) => services.updateWorkflowNodeShape(value),
        {
          id: "workflow-node-shape",
          selectOptions: WORKFLOW_NODE_SHAPES,
          disabled: !this.isWorkflowNodeEditable()
        }
      );
      services.appendEditableField(
        panel,
        "Click Link",
        clickLink,
        (value) => services.updateWorkflowNodeClickLink(value),
        {
          id: "workflow-node-click-link",
          disabled: !this.isWorkflowNodeEditable()
        }
      );
    } else {
      this.appendDetail(panel, "Name", node.label);
      this.appendDetail(
        panel,
        "Shape",
        WORKFLOW_NODE_SHAPES.find(({ value }) => value === node.shape)?.label ||
          node.shape
      );
      this.appendDetail(panel, "Click Link", clickLink || "No Click Link");
    }
    this.appendDetail(panel, "Node ID", node.id);
    const target = this.renderWorkflowNodeTargetDetails(panel, node.id, source);
    this.renderWorkflowNodeEdges(panel, graph, node.id);
    return target;
  }

  /** Renders editable properties for the selected workflow edge. */
  renderSelectedWorkflowEdgeDetails(panel) {
    const { state, services } = this;
    const source = state.workflowSources?.get(state.activeWorkflowPath) || "";
    const graph = parseWorkflowGraph(source);
    if (!graph.editable) return null;
    const edge = graph.edges.find((candidate) =>
      candidate.id === state.selectedWorkflowEdgeId
    );
    if (!edge) return null;
    const nodeLabels = new Map(
      graph.nodes.map((node) => [node.id, node.label || node.id])
    );
    this.appendSection(panel, "Selected workflow edge");
    if (services.appendEditableField) {
      services.appendEditableField(
        panel,
        "Type",
        edge.type,
        (value) => services.updateWorkflowEdgeType(edge.id, value),
        {
          id: "workflow-edge-type",
          selectOptions: WORKFLOW_EDGE_TYPES,
          disabled: services.isWorkflowGraphEditingEnabled?.() === false
        }
      );
      services.appendEditableField(
        panel,
        "Label",
        edge.label,
        (value) => services.updateWorkflowEdgeLabel(edge.id, value),
        {
          id: "workflow-edge-label",
          disabled: services.isWorkflowGraphEditingEnabled?.() === false
        }
      );
    } else {
      this.appendDetail(
        panel,
        "Type",
        WORKFLOW_EDGE_TYPES.find(({ value }) => value === edge.type)?.label ||
          edge.type
      );
      this.appendDetail(panel, "Label", edge.label || "Unlabeled edge");
    }
    this.appendDetail(panel, "From", nodeLabels.get(edge.source) || edge.source);
    this.appendDetail(panel, "To", nodeLabels.get(edge.target) || edge.target);
    return edge;
  }

  /** Renders general properties for the active workflow when no node is selected. */
  renderWorkflowDetails(panel) {
    const { state, services } = this;
    const workflowPath = state.activeWorkflowPath;
    const source = state.workflowSources?.get(workflowPath) || "";
    const description = getWorkflowHeaderDescription(source);
    this.appendSection(panel, "Workflow");
    this.appendDetail(panel, "File", workflowPath || "Unavailable");
    if (services.appendEditableField && services.updateWorkflowDescription) {
      services.appendEditableField(
        panel,
        "Description",
        description,
        (value) => services.updateWorkflowDescription(value),
        {
          id: "workflow-description",
          multiline: true,
          disabled: services.canEditWorkflowDescription?.() === false
        }
      );
    } else {
      this.appendDetail(panel, "Description", description);
    }
  }

  /** Returns whether workflow node editing controls belong in Properties. */
  canEditWorkflowNodeProperties() {
    const { services } = this;
    if (!services.appendEditableField) return false;
    if (services.canRenderWorkflowNodeProperties) {
      return services.canRenderWorkflowNodeProperties();
    }
    return services.isWorkflowGraphEditingEnabled?.() !== false;
  }

  /** Returns whether workflow node Properties inputs are currently enabled. */
  isWorkflowNodeEditable() {
    return this.services.isWorkflowGraphEditingEnabled?.() !== false;
  }

  /** Renders the selected node's parsed Screen and placement target. */
  renderWorkflowNodeTargetDetails(panel, nodeId, source) {
    const { services } = this;
    let parsed;
    try {
      parsed = parseWorkflowClickDirectives(source);
    } catch (error) {
      this.appendDetail(panel, "Target", error.message || String(error));
      return null;
    }
    const warning = parsed.warnings.get(nodeId);
    if (warning) {
      this.appendDetail(panel, "Target", warning);
      return null;
    }
    const target = parsed.links.get(nodeId);
    if (this.canEditWorkflowNodeProperties()) {
      this.renderEditableWorkflowNodeTargetDetails(panel, target, nodeId);
    } else if (target) {
      this.renderReadOnlyWorkflowNodeTargetDetails(panel, target);
    } else this.appendDetail(panel, "Target", "No Screen target");
    this.renderWorkflowPlacementDetails(panel, target, nodeId);
    return target || null;
  }

  /** Renders placement targets as removable badges with a linked-preview Add action. */
  renderWorkflowPlacementDetails(panel, target, nodeId) {
    const { services } = this;
    const editable = this.canEditWorkflowNodeProperties() &&
      this.isWorkflowNodeEditable();
    const picking = services.isWorkflowPlacementPicking?.() === true;
    const value = services.element("div", "detail-value workflow-placement-value");
    const badges = services.element("div", "workflow-placement-badges");
    const placementIds = target?.placementIds || [];
    if (!placementIds.length) {
      badges.append(services.element(
        "span",
        "workflow-placement-empty",
        target ? "Whole Screen" : "Choose a Screen first"
      ));
    } else {
      for (const placementId of placementIds) {
        badges.append(this.renderWorkflowPlacementBadge(placementId, nodeId, editable));
      }
    }

    const add = this.renderWorkflowPlacementPickerAction(editable, picking, target);
    const header = services.element("div", "workflow-placement-header");
    header.append(services.element("div", "detail-label", "Placements"), add);
    value.append(header, badges);
    if (picking) {
      value.append(services.element(
        "div",
        "workflow-placement-picker-hint",
        "Click placements in the Screen preview to add them."
      ));
    }
    panel.append(value);
  }

  /** Renders the Add/Done action for linked-preview placement picking. */
  renderWorkflowPlacementPickerAction(editable, picking, target) {
    const { services } = this;
    const add = services.element("button", "workflow-placement-add", picking ? "Done" : "Add");
    add.type = "button";
    add.disabled = !editable || !target;
    add.setAttribute("aria-pressed", String(picking));
    add.setAttribute("aria-label", picking ? "Finish adding placements" : "Add placement");
    add.title = picking
      ? "Finish adding placements"
      : "Select placements from the Screen preview";
    add.addEventListener("click", () => services.toggleWorkflowPlacementPicking?.());
    return add;
  }

  /** Renders one placement badge with a removal action. */
  renderWorkflowPlacementBadge(placementId, nodeId, editable) {
    const { services } = this;
    const badge = services.element("span", "workflow-placement-badge");
    badge.append(services.element("span", "", placementId));
    const remove = services.element("button", "workflow-placement-remove", "×");
    remove.type = "button";
    remove.disabled = !editable;
    remove.title = `Remove ${placementId}`;
    remove.setAttribute(
      "aria-label",
      `Remove placement ${placementId} from workflow node ${nodeId}`
    );
    remove.addEventListener("click", () =>
      services.removeWorkflowPlacementTarget?.(placementId)
    );
    badge.append(remove);
    return badge;
  }

  /** Lists incoming and outgoing edges for the selected workflow node. */
  renderWorkflowNodeEdges(panel, graph, nodeId) {
    const nodeLabels = new Map(graph.nodes.map((node) => [node.id, node.label || node.id]));
    const outgoing = graph.edges.filter((edge) => edge.source === nodeId);
    const incoming = graph.edges.filter((edge) => edge.target === nodeId);
    this.renderWorkflowNodeEdgeGroup(
      panel,
      "Outgoing edges",
      outgoing,
      (edge) => nodeLabels.get(edge.target) || edge.target,
      true
    );
    this.renderWorkflowNodeEdgeGroup(
      panel,
      "Incoming edges",
      incoming,
      (edge) => nodeLabels.get(edge.source) || edge.source,
      false
    );
  }

  /** Renders an edge group as a list of directed edge-label/node rows. */
  renderWorkflowNodeEdgeGroup(panel, title, edges, getOtherNodeLabel, edgeLabelFirst) {
    if (!edges.length) return;
    const { services } = this;
    const box = services.element("section", "screen-property-box workflow-edge-box");
    const header = services.element("div", "screen-editor-box-header");
    header.append(services.element("h3", "screen-editor-box-title", title));
    const list = services.element("div", "workflow-edge-list");
    list.setAttribute("role", "list");
    list.setAttribute("aria-label", title);
    for (const edge of edges) {
      const edgeLabel = edge.label || "Unlabeled edge";
      const nodeLabel = getOtherNodeLabel(edge);
      const primary = edgeLabelFirst ? edgeLabel : nodeLabel;
      const value = edgeLabelFirst ? nodeLabel : edgeLabel;
      const row = services.element("div", "preview-state-override-row workflow-edge-row");
      row.setAttribute("role", "listitem");
      const primaryLabel = services.element("span", "workflow-edge-primary", primary);
      primaryLabel.title = primary;
      const valueLabel = services.element("span", "workflow-edge-value", value);
      valueLabel.title = value;
      row.append(primaryLabel, valueLabel);
      list.append(row);
    }
    box.append(header, list);
    panel.append(box);
  }

  /** Renders editable Screen and state controls for the selected workflow node. */
  renderEditableWorkflowNodeTargetDetails(panel, target, nodeId) {
    const { state, services } = this;
    const screenOptions = state.screens.map((entry) => ({
      value: entry.id,
      label: entry.data?.name && entry.data.name !== entry.id
        ? `${entry.data.name} (${entry.id})`
        : entry.id
    }));
    if (target && !screenOptions.some((option) => option.value === target.screenId)) {
      screenOptions.push({ value: target.screenId, label: target.screenId });
    }
    this.renderWorkflowNodeScreenProperty(panel, target, nodeId, screenOptions);
    const targetScreen = state.screens.find((entry) => entry.id === target?.screenId);
    const stateOptions = targetScreen?.data
      ? services.getScreenPreviewStates(targetScreen.data).map((previewState) => ({
        value: previewState.id,
        label: previewState.name && previewState.name !== previewState.id &&
          previewState.id !== "default"
          ? `${previewState.name} (${previewState.id})`
          : previewState.name || previewState.id
      }))
      : [{ value: "default", label: "Default" }];
    const selectedStateId = target?.stateId || "default";
    if (target && !stateOptions.some((option) => option.value === selectedStateId)) {
      stateOptions.push({ value: selectedStateId, label: selectedStateId });
    }
    services.appendEditableField(
      panel,
      "Screen State",
      selectedStateId,
      (stateId) => services.updateWorkflowNodeState(stateId),
      {
        id: "workflow-node-screen-state",
        selectOptions: stateOptions,
        disabled: !target || !this.isWorkflowNodeEditable()
      }
    );
  }

  /** Renders the Screen property as fixed for the Workflow start node. */
  renderWorkflowNodeScreenProperty(panel, target, nodeId, screenOptions) {
    const { services } = this;
    if (services.isWorkflowStartNode?.(nodeId)) {
      const screenLabel = screenOptions.find((option) =>
        option.value === target?.screenId
      )?.label || target?.screenId || "No Screen target";
      this.appendDetail(panel, "Screen", screenLabel);
      panel.append(services.element(
        "p",
        "readonly-label",
        "The start node must use this Workflow's owning Screen."
      ));
      return;
    }

    services.appendEditableField(
      panel,
      "Screen",
      target?.screenId || "",
      (screenId) => services.updateWorkflowNodeScreen(screenId),
      {
        id: "workflow-node-screen",
        selectOptions: screenOptions,
        disabled: !this.isWorkflowNodeEditable()
      }
    );
  }

  /** Renders read-only Screen and state details for the selected workflow node. */
  renderReadOnlyWorkflowNodeTargetDetails(panel, target) {
    const screen = this.state.screens.find((entry) => entry.id === target.screenId);
    const screenName = screen?.data?.name;
    this.appendDetail(
      panel,
      "Screen",
      screenName && screenName !== target.screenId
        ? `${screenName} (${target.screenId})`
        : target.screenId
    );
    this.appendDetail(panel, "Screen State", target.stateId || "default");
  }

  /** Renders the screen editor details from the current editor data. */
  renderScreenEditorDetails(panel, screen, instance, material, viewingPreviewState) {
    const { services } = this;
    if (!["properties", "layers"].includes(this.screenDetailsTab)) {
      this.screenDetailsTab = "properties";
    }
    const tabList = services.element("div", "inspector-tabs");
    tabList.setAttribute("role", "tablist");
    tabList.setAttribute("aria-label", "Screen details");
    const content = services.element("div", "inspector-tab-panel");
    content.id = "screen-details-panel";
    content.setAttribute("role", "tabpanel");
    content.setAttribute("aria-labelledby", `screen-details-tab-${this.screenDetailsTab}`);

    const tabs = [
      ["properties", "Properties"],
      ["layers", "Layers"]
    ];
    for (const [tabId, label] of tabs) {
      const tab = services.element(
        "button",
        `inspector-tab${this.screenDetailsTab === tabId ? " selected" : ""}`,
        label
      );
      tab.type = "button";
      tab.id = `screen-details-tab-${tabId}`;
      tab.dataset.inspectorTab = tabId;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(this.screenDetailsTab === tabId));
      tab.setAttribute("aria-controls", content.id);
      tab.tabIndex = this.screenDetailsTab === tabId ? 0 : -1;
      tab.addEventListener("click", () => {
        this.screenDetailsTab = tabId;
        services.renderInspector();
        services.byId("inspector-content").parentElement.scrollTop = 0;
      });
      tab.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const currentIndex = tabs.findIndex(([id]) => id === this.screenDetailsTab);
        const nextIndex = event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        const [nextTab] = tabs[nextIndex];
        this.screenDetailsTab = nextTab;
        services.renderInspector();
        services.byId("inspector-content")
          .querySelector(`[data-inspector-tab="${nextTab}"]`)?.focus();
        services.byId("inspector-content").parentElement.scrollTop = 0;
      });
      tabList.append(tab);
    }
    panel.append(tabList, content);

    if (this.screenDetailsTab === "layers") {
      panel.parentElement?.classList?.toggle("layers-details-open", true);
      this.renderLayersDetails(content, screen);
    } else {
      const screenPropertiesSelected = viewingPreviewState || !instance;
      if (screenPropertiesSelected) {
        this.renderScreenProperties(content, screen);
        this.renderSpecsWorkflowsDetails(content, screen);
        this.renderScreenStatesDetails(content, screen);
      } else {
        this.renderInstanceDetails(content, instance, material);
      }
    }
  }

  /** Renders Screen state selection and state-specific overrides. */
  renderScreenStatesDetails(panel, screen) {
    const { state, services } = this;
    const screenEntry = state.screens[state.activeScreenIndex];
    const stateId = services.getActivePreviewStateId(screen);
    const screenStates = this.getSortedScreenStates(screen);
    const isDefault = stateId === "default";
    this.appendSection(panel, "SCREEN STATE");
    this.renderScreenStateList(panel, screenStates, stateId, isDefault);
    this.renderScreenStateChanges(panel, screen, screenEntry, stateId, isDefault);
  }

  /** Renders contextual Screen and placement specs plus Screen-owned workflows. */
  renderSpecsWorkflowsDetails(panel, screen) {
    const { state, services } = this;
    const screenEntry = state.screens[state.activeScreenIndex];
    this.appendSection(panel, "Screen spec");
    const screenSpecButton = services.element("button", "spec-action-button", "Open or create Screen spec");
    screenSpecButton.type = "button";
    screenSpecButton.addEventListener("click", () =>
      services.createSpecForScreen().catch(services.showFatalError)
    );
    panel.append(screenSpecButton);

    this.appendSection(panel, "Workflows");
    const workflowsBox = services.element("section", "screen-property-box");
    const workflowsHeader = services.element("div", "screen-editor-box-header");
    workflowsHeader.append(services.element("h3", "screen-editor-box-title", "Workflows"));
    const workflowActions = services.element("div", "screen-editor-box-actions");
    const createWorkflowButton = services.element(
      "button",
      "spec-action-button",
      "Create"
    );
    createWorkflowButton.type = "button";
    createWorkflowButton.setAttribute("aria-label", "Create workflow");
    createWorkflowButton.title = "Create workflow";
    createWorkflowButton.addEventListener("click", () =>
      services.createWorkflowForScreen().catch(services.showFatalError)
    );
    const deleteWorkflowButton = services.element(
      "button",
      "spec-action-button workflow-delete-button",
      "Delete"
    );
    deleteWorkflowButton.type = "button";
    deleteWorkflowButton.disabled = true;
    deleteWorkflowButton.setAttribute("aria-label", "Delete selected workflow");
    deleteWorkflowButton.title = "Select a workflow to delete";
    deleteWorkflowButton.addEventListener("click", () => {
      const filePath = this.selectedWorkflowPath;
      if (!filePath) return;
      services.deleteWorkflow(filePath)
        .then((deleted) => {
          if (deleted) this.selectedWorkflowPath = null;
        })
        .catch(services.showFatalError);
    });
    workflowActions.append(createWorkflowButton, deleteWorkflowButton);
    workflowsHeader.append(workflowActions);
    const workflowList = services.element("div", "screen-state-list");
    workflowList.setAttribute("role", "list");
    workflowList.setAttribute("aria-label", "Screen workflows");
    workflowsBox.append(workflowsHeader, workflowList);
    panel.append(workflowsBox);

    const screenWorkflowPrefix = `screens/${screenEntry.id}/workflows/`;
    const workflowPaths = [...state.workflowSources.keys()]
      .filter((filePath) => filePath.startsWith(screenWorkflowPrefix))
      .sort((left, right) => left.localeCompare(right));
    const screenFile = screenEntry.file;
    if (this.selectedWorkflowScreenFile !== screenFile ||
        !workflowPaths.includes(this.selectedWorkflowPath)) {
      this.selectedWorkflowPath = null;
      this.selectedWorkflowScreenFile = screenFile;
    }
    const workflowRows = [];
    deleteWorkflowButton.disabled = this.selectedWorkflowPath === null;
    deleteWorkflowButton.title = deleteWorkflowButton.disabled
      ? "Select a workflow to delete"
      : `Delete ${this.selectedWorkflowPath}`;
    if (!workflowPaths.length) {
      workflowList.append(services.element(
        "p",
        "material-selector-empty",
        "No Screen-owned workflows are available."
      ));
      return;
    }
    for (const filePath of workflowPaths) {
      const workflowButton = services.element(
        "button",
        "screen-state-select",
        filePath.slice(screenWorkflowPrefix.length).replace(/\.mmd$/i, "")
      );
      workflowButton.type = "button";
      workflowButton.setAttribute("aria-label", `Select workflow ${filePath}`);
      workflowButton.setAttribute(
        "aria-pressed",
        String(filePath === this.selectedWorkflowPath)
      );
      const workflowItem = services.element("div", "screen-state-row workflow-selector-row");
      workflowItem.dataset.workflowPath = filePath;
      workflowItem.setAttribute("role", "listitem");
      workflowItem.classList.toggle("selected", filePath === this.selectedWorkflowPath);
      workflowButton.addEventListener("click", () => {
        this.selectedWorkflowPath = filePath;
        this.selectedWorkflowScreenFile = screenFile;
        for (const row of workflowRows) {
          const selected = row.dataset.workflowPath === filePath;
          row.classList.toggle("selected", selected);
          row.children[0].setAttribute("aria-pressed", String(selected));
        }
        deleteWorkflowButton.disabled = false;
        deleteWorkflowButton.title = `Delete ${filePath}`;
        this.keepScreenDetails = true;
        services.renderWorkflowEditor(filePath, state.activeScreenIndex)
          .catch(services.showFatalError);
      });
      workflowItem.append(workflowButton);
      workflowRows.push(workflowItem);
      workflowList.append(workflowItem);
    }
  }

  /** Renders the layers details from the current editor data. */
  renderLayersDetails(panel, screen) {
    const context = this.getLayerContext(screen);
    const { layerBox, layerList } = this.createLayerBox(context);
    const {
      placementBox,
      selectedLayerName,
      placementList
    } = this.createPlacementBox(screen);
    panel.append(layerBox, placementBox);
    this.renderLayerRows(layerList, context, selectedLayerName, placementList);
    this.renderLayerPlacements(
      screen,
      this.selectedScreenLayerId,
      selectedLayerName,
      placementList
    );
  }

  /** Returns the layer context. */
  getLayerContext(screen) {
    const { state, services } = this;
    this.dropTargets = new Set();
    const activeStateId = services.getActivePreviewStateId?.(screen) || "default";
    const structureEditable = activeStateId === "default";
    const layers = screen.layers || [];
    const activeScreenFile = state.screens[state.activeScreenIndex]?.file;
    this.syncSelectedLayer(activeScreenFile, layers);
    return { screen, activeStateId, structureEditable, layers };
  }

  /** Synchronizes the selected layer with the current editor state. */
  syncSelectedLayer(activeScreenFile, layers) {
    if (this.selectedScreenFile !== activeScreenFile) {
      this.selectedScreenFile = activeScreenFile;
      this.selectedScreenLayerId = BASE_LAYER_ID;
    }
    if (!layers.some((layer) => layer.id === this.selectedScreenLayerId)) {
      this.selectedScreenLayerId = layers[0]?.id || null;
    }
  }

  /** Builds the inspector section that contains Screen layers and their controls. */
  createLayerBox(context) {
    const { services } = this;
    const { structureEditable } = context;
    const layerBox = services.element("section", "screen-layer-box");
    const layerBoxHeader = services.element("div", "screen-editor-box-header");
    layerBoxHeader.append(services.element("h3", "screen-editor-box-title", "Layers"));
    const layerList = services.element("div", "screen-layer-list");
    layerList.setAttribute("role", "list");
    layerBoxHeader.append(this.createAddLayerButton(structureEditable));
    layerBox.append(layerBoxHeader, layerList);
    if (!structureEditable) {
      layerBox.append(services.element(
        "div",
        "readonly-label",
        "Layer and placement structure can only be edited in the Default state."
      ));
    }
    return { layerBox, layerList };
  }

  /** Creates the control that adds a new Screen layer. */
  createAddLayerButton(structureEditable) {
    const { services } = this;
    const button = services.element("button", "spec-action-button", "Create layer");
    button.type = "button";
    button.disabled = !structureEditable;
    button.addEventListener("click", () =>
      services.createLayer().then((layerId) => {
        this.selectedScreenLayerId = layerId;
        services.renderInspector();
      }).catch(services.showFatalError)
    );
    return button;
  }

  /** Builds the inspector section that lists Screen placements. */
  createPlacementBox(screen) {
    const { services } = this;
    const placementBox = services.element("section", "screen-placement-box");
    const placementHeader = services.element("div", "screen-editor-box-header");
    placementHeader.append(services.element("h3", "screen-editor-box-title", "Placements"));
    const selectedLayerName = services.element("div", "screen-placement-layer-name");
    const placementList = services.element("div", "screen-placement-list");
    const actions = services.element("div", "screen-editor-box-actions");
    this.placementNavigationButtons = [
      this.createSelectedPlacementScrollButton(
        screen,
        -1,
        "↑",
        "Previous selected placement",
        selectedLayerName,
        placementList
      ),
      this.createSelectedPlacementScrollButton(
        screen,
        1,
        "↓",
        "Next selected placement",
        selectedLayerName,
        placementList
      )
    ];
    actions.append(...this.placementNavigationButtons);
    placementHeader.append(actions);
    placementList.setAttribute("role", "list");
    placementBox.append(placementHeader, selectedLayerName, placementList);
    return { placementBox, selectedLayerName, placementList };
  }

  /** Creates a control that scrolls to the previous or next selected placement. */
  createSelectedPlacementScrollButton(
    screen,
    direction,
    icon,
    label,
    selectedLayerName,
    placementList
  ) {
    const { services } = this;
    const button = services.element("button", "spec-action-button", icon);
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => {
      this.scrollToSelectedPlacement(
        screen,
        direction,
        selectedLayerName,
        placementList
      );
    });
    return button;
  }

  /** Renders the layer rows from the current editor data. */
  renderLayerRows(layerList, context, selectedLayerName, placementList) {
    context.layers.forEach((layer, index) => {
      layerList.append(this.createLayerRow(layer, index, context, layerList, selectedLayerName, placementList));
    });
  }

  /** Creates a layer row with its name, visibility, ordering, and deletion controls. */
  createLayerRow(layer, index, context, layerList, selectedLayerName, placementList) {
    const { services } = this;
    const { screen, activeStateId, structureEditable } = context;
    const visible = services.isLayerVisible?.(layer, activeStateId, screen) ?? true;
    const selected = layer.id === this.selectedScreenLayerId;
    const row = services.element("div", `screen-layer-row${selected ? " selected" : ""}`);
    row.dataset.layerId = layer.id;
    row.setAttribute("role", "listitem");
    row.setAttribute("aria-current", String(selected));
    row.setAttribute("aria-label", `${layer.name} layer`);
    row.setAttribute("data-layer-id", layer.id);
    row.addEventListener("click", (event) => {
      if (!event.target.closest("button")) {
        this.selectScreenLayer(layer.id, screen, layerList, selectedLayerName, placementList);
      }
    });
    if (structureEditable) this.bindLayerDropTargets(row, layer, screen);
    row.append(this.createDragHandle(
      `Drag ${layer.name} layer to reorder or move placements into it`,
      LAYER_DRAG_TYPE,
      layer.id,
      row,
      !structureEditable
    ));
    row.append(this.createLayerVisibilityButton(layer, visible));
    row.append(this.createLayerNameInput(layer, structureEditable, context, layerList, selectedLayerName, placementList));
    row.append(this.createLayerOrderButton(layer, index, "up", structureEditable));
    row.append(this.createLayerOrderButton(layer, index, "down", structureEditable, context.layers.length));
    row.append(this.createLayerDeleteButton(layer, context));
    return row;
  }

  /** Registers event listeners for layer drop targets interactions. */
  bindLayerDropTargets(row, layer, screen) {
    const { services } = this;
    this.bindDropTarget(row, [
      {
        type: LAYER_DRAG_TYPE,
        insertPosition: true,
        drop: (sourceLayerId, insertAfter) =>
          services.reorderLayer(sourceLayerId, layer.id, insertAfter)
      },
      {
        type: MATERIAL_DRAG_TYPE,
        drop: (materialId) => this.assignDroppedPlacementLayer(materialId, layer)
      }
    ]);
  }

  /** Updates the dropped placement layer for the current editor state. */
  assignDroppedPlacementLayer(materialId, layer) {
    const { services } = this;
    const path = this.parsePlacementPath(materialId);
    if (!path) throw new Error(`Material placement "${materialId}" is no longer available.`);
    if (services.assignPlacementLayer) return services.assignPlacementLayer(path, layer.id);
    if (path.length === 1) return services.assignMaterialLayer(path[0], layer.id);
    throw new Error("A placement inside a group inherits its layer from that group.");
  }

  /** Creates a control that toggles visibility for this layer in the active state. */
  createLayerVisibilityButton(layer, visible) {
    const { services } = this;
    const button = services.element(
      "button",
      `layer-visibility-toggle${visible ? "" : " is-hidden"}`,
      visible ? "Visible" : "Hidden"
    );
    button.type = "button";
    button.setAttribute("aria-label", `${visible ? "Hide" : "Show"} ${layer.name} layer`);
    button.setAttribute("aria-pressed", String(visible));
    button.addEventListener("click", () =>
      services.setLayerVisibility(layer.id, !visible).catch(services.showFatalError)
    );
    return button;
  }

  /** Creates the editable field used to rename this layer. */
  createLayerNameInput(layer, structureEditable, context, layerList, selectedLayerName, placementList) {
    const { services } = this;
    const input = services.element("input", "layer-name-input");
    input.type = "text";
    input.value = layer.name;
    input.maxLength = 80;
    input.disabled = !structureEditable;
    input.setAttribute("aria-label", `${layer.name} layer name`);
    input.addEventListener("focus", () =>
      this.selectScreenLayer(layer.id, context.screen, layerList, selectedLayerName, placementList)
    );
    input.addEventListener("change", () =>
      services.renameLayer(layer.id, input.value).catch(services.showFatalError)
    );
    return input;
  }

  /** Creates a control that moves this layer in stacking order. */
  createLayerOrderButton(layer, index, direction, structureEditable, layerCount = 0) {
    const { services } = this;
    const isUp = direction === "up";
    const button = services.element("button", "layer-order-button", isUp ? "↑" : "↓");
    button.type = "button";
    button.disabled = !structureEditable || (isUp ? index === 0 : index === layerCount - 1);
    button.title = `Move layer ${direction}`;
    button.setAttribute("aria-label", `Move ${layer.name} layer ${direction}`);
    button.addEventListener("click", () =>
      services.moveLayer(layer.id, isUp ? -1 : 1).catch(services.showFatalError)
    );
    return button;
  }

  /** Creates a guarded action for deleting this layer and its placements. */
  createLayerDeleteButton(layer, context) {
    const { services } = this;
    const button = services.element("button", "layer-delete-button", "×");
    button.type = "button";
    button.disabled = !context.structureEditable || context.layers.length === 1;
    button.title = button.disabled ? "At least one layer must remain" : "Delete layer";
    button.setAttribute("aria-label", `Delete ${layer.name} layer`);
    button.addEventListener("click", () => this.confirmLayerDeletion(layer, context.screen));
    return button;
  }

  /** Updates the layer deletion for the current editor state. */
  confirmLayerDeletion(layer, screen) {
    const { services } = this;
    const assignedCount = screen.materials.filter((material) => material.layer === layer.id).length;
    const message = assignedCount
      ? `Delete "${layer.name}" and its ${assignedCount} placement${assignedCount === 1 ? "" : "s"}?`
      : `Delete "${layer.name}"?`;
    if (services.confirm(message)) services.deleteLayer(layer.id).catch(services.showFatalError);
  }

  /** Selects the screen layer and updates the related editor state. */
  selectScreenLayer(layerId, screen, layerList, selectedLayerName, placementList) {
    this.selectedScreenLayerId = layerId;
    for (const row of layerList.children) {
      const selected = row.dataset.layerId === layerId;
      row.classList.toggle("selected", selected);
      row.setAttribute("aria-current", String(selected));
    }
    this.renderLayerPlacements(
      screen,
      layerId,
      selectedLayerName,
      placementList
    );
  }

  /** Renders the layer placements from the current editor data. */
  renderLayerPlacements(screen, layerId, selectedLayerName, placementList) {
    const { state, services } = this;
    const activeStateId = services.getActivePreviewStateId?.(screen) || "default";
    const structureEditable = activeStateId === "default";
    const layer = screen.layers.find((candidate) => candidate.id === layerId);
    selectedLayerName.textContent = layer ? layer.name : "";
    for (const target of this.placementDropTargets || []) this.dropTargets.delete(target);
    this.placementDropTargets = new Set();
    placementList.replaceChildren();
    this.placementRowsByPath = new Map();
    this.updateSelectedPlacementScrollButtons(screen, layerId);
    const assignedPlacements = screen.materials
      .map((placement, placementIndex) => ({ placement, placementIndex }))
      .filter(({ placement }) => placement.layer === layerId);
    if (assignedPlacements.length === 0) {
      placementList.append(services.element("div", "layer-empty-message", "No placements"));
      return;
    }
    this.expandedGroups ||= new Set();
    const context = {
      screen,
      layerId,
      activeStateId,
      structureEditable,
      selectedPaths: state.activeInstancePaths || [state.activeInstancePath || []],
      placementRowsByPath: this.placementRowsByPath,
      selectedLayerName,
      placementList
    };
    this.renderPlacementRows(screen.materials, [], 0, true, context);
  }

  /** Scrolls the selected layer's list through selected placements without changing selection. */
  scrollToSelectedPlacement(screen, direction, selectedLayerName, placementList) {
    const layerId = this.selectedScreenLayerId;
    const selectedPaths = this.getSelectedPlacementPaths(screen, layerId);
    if (!selectedPaths.length) return;

    const signature = JSON.stringify([
      this.state.screens[this.state.activeScreenIndex]?.file,
      layerId,
      selectedPaths
    ]);
    if (this.placementNavigation.signature !== signature) {
      this.placementNavigation = {
        signature,
        index: selectedPaths.findIndex((path) =>
          this.services.sameInstancePath
            ? this.services.sameInstancePath(path, this.state.activeInstancePath || [])
            : path.length === (this.state.activeInstancePath || []).length &&
              path.every((part, index) => part === this.state.activeInstancePath[index])
        )
      };
    }

    const currentIndex = this.placementNavigation.index;
    const nextIndex = currentIndex < 0
      ? (direction > 0 ? 0 : selectedPaths.length - 1)
      : (currentIndex + direction + selectedPaths.length) % selectedPaths.length;
    this.placementNavigation.index = nextIndex;
    const targetPath = selectedPaths[nextIndex];

    if (this.expandPlacementPath(screen.materials, targetPath)) {
      this.renderLayerPlacements(
        screen,
        layerId,
        selectedLayerName,
        placementList
      );
    }

    this.placementRowsByPath.get(JSON.stringify(targetPath))
      ?.scrollIntoView?.({ block: "nearest" });
  }

  /** Returns selected paths whose top-level placement belongs to the selected layer. */
  getSelectedPlacementPaths(screen, layerId) {
    const selectedPaths = this.state.activeInstancePaths ||
      [this.state.activeInstancePath || []];
    const uniquePaths = new Map();
    for (const path of selectedPaths) {
      if (!Array.isArray(path) || path.length === 0) continue;
      if (screen.materials[path[0]]?.layer !== layerId) continue;
      if (!this.isPlacementPathValid(screen.materials, path)) continue;
      uniquePaths.set(JSON.stringify(path), path);
    }
    return [...uniquePaths.values()].sort((first, second) => {
      const length = Math.min(first.length, second.length);
      for (let index = 0; index < length; index += 1) {
        if (first[index] !== second[index]) return first[index] - second[index];
      }
      return first.length - second.length;
    });
  }

  /** Checks whether a selected placement path still exists in the Screen tree. */
  isPlacementPathValid(placements, path) {
    let siblings = placements;
    for (const index of path) {
      const placement = siblings[index];
      if (!placement) return false;
      siblings = placement.children || [];
    }
    return true;
  }

  /** Enables selected-placement navigation only when the current layer has a selection. */
  updateSelectedPlacementScrollButtons(screen, layerId) {
    const disabled = this.getSelectedPlacementPaths(screen, layerId).length === 0;
    for (const button of this.placementNavigationButtons) button.disabled = disabled;
  }

  /** Expands collapsed groups that contain the target placement. */
  expandPlacementPath(placements, path) {
    this.expandedGroups ||= new Set();
    let changed = false;
    let siblings = placements;
    for (const index of path.slice(0, -1)) {
      const group = siblings[index];
      if (!group || !isScreenGroup(group)) break;
      if (!this.expandedGroups.has(group.id)) {
        this.expandedGroups.add(group.id);
        changed = true;
      }
      siblings = group.children;
    }
    return changed;
  }

  /** Renders the placement rows from the current editor data. */
  renderPlacementRows(placements, parentPath, depth, rootRows, context) {
    const visiblePlacements = this.getVisiblePlacements(placements, rootRows, context.layerId);
    visiblePlacements.forEach(({ placement, index }, orderIndex) => {
      const path = [...parentPath, index];
      const row = this.createPlacementRow(
        placement,
        path,
        depth,
        orderIndex,
        visiblePlacements.length,
        context
      );
      context.placementList.append(row);
      context.placementRowsByPath.set(JSON.stringify(path), row);
      if (isScreenGroup(placement) && this.expandedGroups.has(placement.id)) {
        this.renderPlacementRows(placement.children, path, depth + 1, false, context);
      }
    });
  }

  /** Checks whether a placement has a spec associated with its Screen path. */
  hasPlacementSpec(path) {
    const { state, services } = this;
    const screenFile = state.screens[state.activeScreenIndex]?.file;
    const samePath = (candidate) => Array.isArray(candidate) && (
      services.sameInstancePath
      ? services.sameInstancePath(candidate, path)
      : candidate.length === path.length &&
        candidate.every((part, index) => part === path[index])
    );
    const ownerExists = [...(state.elementSpecOwners?.values() || [])].some((owner) =>
      owner.screenFile === screenFile && samePath(owner.instancePath)
    );
    if (ownerExists) return true;
    return [...(state.createdSpecDrafts?.values() || [])].some((draft) =>
      draft.owner === "instance" &&
      draft.screenFile === screenFile &&
      samePath(draft.instancePath)
    );
  }

  /** Collects visible root placements in canvas stacking order. */
  getVisiblePlacements(placements, rootRows, layerId) {
    const indexed = placements.map((placement, index) => ({ placement, index }));
    return rootRows ? indexed.filter(({ placement }) => placement.layer === layerId) : indexed;
  }

  /** Builds an inspector row for one placement, including selection and group controls. */
  createPlacementRow(material, path, depth, orderIndex, orderCount, context) {
    const { services } = this;
    const group = isScreenGroup(material);
    const selected = this.isPlacementSelected(path, context.selectedPaths);
    const row = services.element(
      "div",
      `screen-placement-row${selected ? " selected" : ""}${depth ? " nested" : ""}${group ? " has-group-toggle" : ""}`
    );
    row.style?.setProperty("--placement-depth", `${depth * 14}px`);
    row.dataset.placementPath = JSON.stringify(path);
    if (depth === 0) row.dataset.materialIndex = String(path[0]);
    row.setAttribute("role", "listitem");
    const hasSpec = this.hasPlacementSpec(path);
    row.setAttribute("aria-label", this.getPlacementRowLabel(material, group, hasSpec));
    row.tabIndex = 0;
    this.bindPlacementRowDrop(row, material, path, context);
    row.append(this.createDragHandle(
      `Drag ${material.id} to reorder or move it to another layer`,
      MATERIAL_DRAG_TYPE,
      JSON.stringify(path),
      row,
      !context.structureEditable
    ));
    const placementId = getScreenPlacementIdPath(
      context.screen.materials || [],
      path
    )?.join(".");
    if (placementId) {
      row.append(this.createWorkflowTargetDragHandle({
        kind: "placement",
        screenId: context.screen.id,
        stateId: context.activeStateId,
        placementId
      }, `Drag ${placementId} target to a workflow node`));
    }
    if (group) row.append(this.createPlacementExpandButton(material, context));
    row.append(this.createPlacementSelectButton(material, path, group, row));
    row.append(this.createPlacementVisibilityButton(material, context));
    row.append(...this.createPlacementOrderButtons(material, path, orderIndex, orderCount, context));
    this.appendSpecIndicator(row, hasSpec);
    return row;
  }

  /** Builds the accessible label for a placement row. */
  getPlacementRowLabel(material, group, hasSpec) {
    const type = group ? "Group" : "Placement";
    return `${type} ${material.id}${
      this.state.specIndicatorsEnabled && hasSpec ? ", behavior spec available" : ""
    }`;
  }

  /** Appends the optional behavior-spec marker to a placement row. */
  appendSpecIndicator(row, hasSpec) {
    if (!this.state.specIndicatorsEnabled || !hasSpec) return;
    const indicator = this.services.element("span", "spec-indicator", "S");
    indicator.setAttribute("aria-hidden", "true");
    indicator.title = "Behavior spec available";
    row.append(indicator);
  }

  /** Checks whether the supplied instance path is in the current selection. */
  isPlacementSelected(path, selectedPaths) {
    return selectedPaths.some((selectedPath) =>
      this.services.sameInstancePath
        ? this.services.sameInstancePath(selectedPath, path)
        : selectedPath.length === path.length &&
          selectedPath.every((part, partIndex) => part === path[partIndex])
    );
  }

  /** Registers event listeners for placement row drop interactions. */
  bindPlacementRowDrop(row, material, path, context) {
    if (!context.structureEditable) return;
    this.bindDropTarget(row, [{
      type: MATERIAL_DRAG_TYPE,
      insertPosition: true,
      drop: (sourcePathText, insertAfter) =>
        this.reorderDroppedPlacement(sourcePathText, material, path, insertAfter)
    }]);
    this.placementDropTargets.add(row);
  }

  /** Updates the dropped placement for the current editor state. */
  reorderDroppedPlacement(sourcePathText, material, path, insertAfter) {
    const { services } = this;
    const sourcePath = this.parsePlacementPath(sourcePathText);
    if (!sourcePath) throw new Error("The dragged placement is no longer available.");
    if (services.reorderPlacement) return services.reorderPlacement(sourcePath, path, insertAfter);
    if (sourcePath.length === 1 && path.length === 1) {
      return services.reorderMaterial(sourcePath[0], material.id, insertAfter);
    }
    throw new Error("Placements can only be reordered among siblings.");
  }

  /** Creates a control that expands or collapses a group placement. */
  createPlacementExpandButton(material, context) {
    const { services } = this;
    const expanded = this.expandedGroups.has(material.id);
    const button = services.element("button", "placement-expand-button", expanded ? "▾" : "▸");
    button.type = "button";
    button.setAttribute("aria-label", `${expanded ? "Collapse" : "Expand"} ${material.id}`);
    button.setAttribute("aria-expanded", String(expanded));
    button.addEventListener("click", () => {
      if (expanded) this.expandedGroups.delete(material.id);
      else this.expandedGroups.add(material.id);
      this.renderLayerPlacements(
        context.screen,
        context.layerId,
        context.selectedLayerName,
        context.placementList
      );
    });
    return button;
  }

  /** Creates the control that selects this placement path on the canvas. */
  createPlacementSelectButton(material, path, group, row) {
    const { services } = this;
    const button = services.element(
      "button",
      `layer-placement-name${group ? " placement-group-name" : ""}`,
      material.id
    );
    button.type = "button";
    button.title = `Select ${material.id}`;
    button.addEventListener("click", (event) =>
      services.selectInstance(path, material.src || null, { toggle: event.ctrlKey })
    );
    row.addEventListener("contextmenu", (event) => {
      const context = services.getContextMenuContext?.(event, path, row);
      if (context) services.openScreenPlacementContextMenu?.(context);
    });
    return button;
  }

  /** Creates a control that toggles this placement in the active preview state. */
  createPlacementVisibilityButton(material, context) {
    const { state, services } = this;
    const visible = services.isInstanceVisible(material, context.activeStateId, context.screen);
    const button = services.element(
      "button",
      `placement-visibility-toggle${visible ? "" : " is-hidden"}`,
      visible ? "Visible" : "Hidden"
    );
    button.type = "button";
    button.title = `${visible ? "Hide" : "Show"} ${material.id}`;
    button.setAttribute("aria-label", `${visible ? "Hide" : "Show"} ${material.id} placement`);
    button.setAttribute("aria-pressed", String(visible));
    button.addEventListener("click", () => {
      const activeScreen = state.screens[state.activeScreenIndex];
      services.setInstanceVisible(activeScreen, material, !visible, context.activeStateId);
      services.markEdited(activeScreen.file);
      services.renderScreen(state.activeScreenIndex, { previewStateSelected: true })
        .catch(services.showFatalError);
    });
    return button;
  }

  /** Creates controls for moving this placement within its layer. */
  createPlacementOrderButtons(material, path, orderIndex, orderCount, context) {
    return [
      this.createPlacementOrderButton(material, path, -1, "↑", orderIndex === 0, context),
      this.createPlacementOrderButton(
        material,
        path,
        1,
        "↓",
        orderIndex === orderCount - 1,
        context
      )
    ];
  }

  /** Creates a control that reorders this placement relative to its neighbors. */
  createPlacementOrderButton(material, path, direction, label, atEdge, context) {
    const { services } = this;
    const movement = direction < 0 ? "up" : "down";
    const button = services.element("button", "placement-order-button", label);
    button.type = "button";
    button.disabled = !context.structureEditable || atEdge;
    button.title = `Move ${material.id} ${movement} in this group`;
    button.setAttribute("aria-label", `Move ${material.id} ${movement} in this group`);
    button.addEventListener("click", () =>
      services.movePlacement(path, direction).catch(services.showFatalError)
    );
    return button;
  }

  /** Parses the placement path into structured editor data. */
  parsePlacementPath(value) {
    try {
      const path = JSON.parse(value);
      return Array.isArray(path) && path.every(Number.isInteger) ? path : null;
    } catch {
      return null;
    }
  }

  /** Creates the pointer handle used to reorder this inspector row. */
  createDragHandle(label, type, value, row, disabled = false) {
    const handle = this.services.element("button", "list-drag-handle", "⠿");
    handle.type = "button";
    handle.disabled = disabled;
    handle.draggable = !disabled;
    handle.title = label;
    handle.setAttribute("aria-label", label);
    handle.addEventListener("dragstart", (event) => {
      if (!event.dataTransfer) return;
      event.dataTransfer.setData(type, value);
      event.dataTransfer.effectAllowed = "move";
      row.classList.add("is-dragging");
    });
    handle.addEventListener("dragend", () => {
      row.classList.toggle("is-dragging", false);
      this.clearDropIndicators();
    });
    return handle;
  }

  /** Creates a drag source for attaching a Screen target to a workflow node. */
  createWorkflowTargetDragHandle(target, label) {
    const handle = this.services.element(
      "button",
      "workflow-target-drag-handle",
      "↗"
    );
    handle.type = "button";
    handle.draggable = true;
    handle.title = label;
    handle.setAttribute("aria-label", label);
    handle.addEventListener("dragstart", (event) => {
      if (!event.dataTransfer) return;
      event.dataTransfer.setData(WORKFLOW_TARGET_DRAG_TYPE, JSON.stringify(target));
      event.dataTransfer.effectAllowed = "copy";
    });
    return handle;
  }

  /** Registers event listeners for drop target interactions. */
  bindDropTarget(target, handlers) {
    this.dropTargets.add(target);
    target.addEventListener("dragover", (event) => {
      const types = Array.from(event.dataTransfer?.types || []);
      const handler = handlers.find((candidate) => types.includes(candidate.type));
      if (!handler) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      this.clearDropIndicators();
      if (handler.insertPosition) {
        const bounds = target.getBoundingClientRect();
        const insertAfter = event.clientY >= bounds.top + bounds.height / 2;
        target.dataset.dropPosition = insertAfter ? "after" : "before";
        target.classList.toggle("drop-before", !insertAfter);
        target.classList.toggle("drop-after", insertAfter);
      } else {
        target.classList.toggle("drop-target", true);
      }
    });
    target.addEventListener("drop", (event) => {
      const types = Array.from(event.dataTransfer?.types || []);
      const handler = handlers.find((candidate) => types.includes(candidate.type));
      if (!handler) return;
      event.preventDefault();
      const value = event.dataTransfer.getData(handler.type);
      const insertAfter = target.dataset.dropPosition === "after";
      this.clearDropIndicators();
      if (!value) return;
      try {
        Promise.resolve(handler.drop(value, insertAfter))
          .catch(this.services.showFatalError);
      } catch (error) {
        this.services.showFatalError(error);
      }
    });
  }

  /** Clears the drop indicators and resets its associated state. */
  clearDropIndicators() {
    for (const target of this.dropTargets || []) {
      target.classList.toggle("drop-before", false);
      target.classList.toggle("drop-after", false);
      target.classList.toggle("drop-target", false);
    }
  }

  /** Renders the screen properties from the current editor data. */
  renderScreenProperties(panel, screen) {
    const { state, services } = this;
    const screenEntry = state.screens[state.activeScreenIndex];
    const stateId = services.getActivePreviewStateId(screen);
    const screenStates = this.getSortedScreenStates(screen);
    const selectedState = screenStates.find((candidate) => candidate.id === stateId);
    if (!selectedState) return;
    const isDefault = selectedState.id === "default";
    this.renderScreenEditableProperties(panel, screen, screenEntry, selectedState, stateId, isDefault);
  }

  /** Returns the sorted screen states. */
  getSortedScreenStates(screen) {
    return [...this.services.getScreenPreviewStates(screen)]
      .sort((left, right) => Number(right.id === "default") - Number(left.id === "default"));
  }

  /** Renders the screen editable properties from the current editor data. */
  renderScreenEditableProperties(panel, screen, screenEntry, selectedState, stateId, isDefault) {
    const { services } = this;
    const name = isDefault ? screen.name : selectedState.name;
    const description = isDefault ? screen.description : selectedState.description || "";
    this.appendSection(panel, "Properties");
    services.appendEditableField(
      panel,
      "Name",
      name,
      (value) => this.updateScreenName(screen, screenEntry, stateId, isDefault, value),
      { id: "preview-state-name-detail" }
    );
    services.appendEditableField(
      panel,
      "Description",
      description,
      (value) => this.updateScreenDescription(screen, screenEntry, stateId, isDefault, value),
      {
        id: "preview-state-description-detail",
        multiline: true,
        required: !isDefault
      }
    );
  }

  /** Updates the screen name to reflect the latest editor state. */
  updateScreenName(screen, screenEntry, stateId, isDefault, value) {
    const { services } = this;
    if (!isDefault) return services.renamePreviewState(stateId, value);
    screen.name = value;
    services.renderNavigation();
    services.markEdited(screenEntry.file);
    services.refreshActiveView();
  }

  /** Updates the screen description to reflect the latest editor state. */
  updateScreenDescription(screen, screenEntry, stateId, isDefault, value) {
    const { services } = this;
    if (!isDefault) return services.describePreviewState(stateId, value);
    screen.description = value;
    services.markEdited(screenEntry.file);
    services.refreshActiveView();
  }

  /** Renders the screen state list from the current editor data. */
  renderScreenStateList(panel, screenStates, stateId, isDefault) {
    const { services } = this;
    const screenStatesBox = services.element("section", "screen-property-box");
    const screenStatesHeader = services.element("div", "screen-editor-box-header");
    screenStatesHeader.append(services.element("h3", "screen-editor-box-title", "Screen States"));
    const actions = services.element("div", "screen-editor-box-actions");
    actions.append(this.createAddScreenStateButton());
    actions.append(this.createDeleteScreenStateButton(stateId, isDefault));
    screenStatesHeader.append(actions);
    const stateList = this.createScreenStateRows(screenStates, stateId);
    screenStatesBox.append(screenStatesHeader, stateList);
    panel.append(screenStatesBox);
  }

  /** Creates the action for adding a named Screen preview state. */
  createAddScreenStateButton() {
    const { services } = this;
    const button = services.element("button", "spec-action-button", "Create");
    button.type = "button";
    button.setAttribute("aria-label", "Create Screen State");
    button.addEventListener("click", () =>
      services.addPreviewState().catch(services.showFatalError)
    );
    return button;
  }

  /** Creates the action for deleting the selected named Screen state. */
  createDeleteScreenStateButton(stateId, isDefault) {
    const { services } = this;
    const button = services.element("button", "spec-action-button screen-state-delete", "Delete");
    button.type = "button";
    button.setAttribute("aria-label", "Delete selected Screen State");
    button.disabled = isDefault;
    button.title = isDefault ? "The Default Screen State cannot be deleted." : "";
    button.addEventListener("click", () => {
      if (!isDefault) services.deletePreviewState(stateId).catch(services.showFatalError);
    });
    return button;
  }

  /** Renders the available Screen states and their selection controls. */
  createScreenStateRows(screenStates, stateId) {
    const { services } = this;
    const stateList = services.element("div", "screen-state-list");
    stateList.setAttribute("role", "list");
    stateList.setAttribute("aria-label", "Screen States");
    for (const screenState of screenStates) {
      const stateLabel = screenState.id === "default" ? "Default" : screenState.name;
      const row = services.element(
        "div",
        `screen-state-row${screenState.id === stateId ? " selected" : ""}`
      );
      row.setAttribute("role", "listitem");
      const select = services.element("button", "screen-state-select", stateLabel);
      select.type = "button";
      select.setAttribute("aria-pressed", String(screenState.id === stateId));
      select.addEventListener("click", () =>
        services.switchPreviewState(screenState.id).catch(services.showFatalError)
      );
      row.append(select);
      stateList.append(row);
    }
    return stateList;
  }

  /** Renders the screen state changes from the current editor data. */
  renderScreenStateChanges(panel, screen, screenEntry, stateId, isDefault) {
    const { services } = this;
    const overrides = services.listPreviewStateOverrides(screen, stateId);
    this.syncSelectedOverride(screenEntry, stateId, overrides);
    const selectedOverride = overrides.find((override) =>
      override.key === this.selectedPreviewStateOverrideKey
    );
    const box = services.element("section", "screen-property-box");
    const header = services.element("div", "screen-editor-box-header");
    header.append(services.element("h3", "screen-editor-box-title", "State Changes"));
    if (!isDefault) header.append(this.createResetOverrideButton(screenEntry, stateId, selectedOverride));
    box.append(header);
    if (overrides.length === 0) this.appendEmptyOverrideMessage(box, isDefault);
    else box.append(this.createOverrideList(overrides, screen, stateId));
    panel.append(box);
  }

  /** Synchronizes the selected override with the current editor state. */
  syncSelectedOverride(screenEntry, stateId, overrides) {
    if (this.selectedPreviewStateOverrideStateId !== stateId ||
        this.selectedPreviewStateOverrideScreenFile !== screenEntry.file) {
      this.selectedPreviewStateOverrideKey = null;
      this.selectedPreviewStateOverrideStateId = stateId;
      this.selectedPreviewStateOverrideScreenFile = screenEntry.file;
    }
    if (!overrides.some((override) => override.key === this.selectedPreviewStateOverrideKey)) {
      this.selectedPreviewStateOverrideKey = null;
    }
  }

  /** Creates an action that removes the selected state override. */
  createResetOverrideButton(screenEntry, stateId, selectedOverride) {
    const { state, services } = this;
    const button = services.element("button", "spec-action-button", "Reset");
    button.type = "button";
    button.setAttribute("aria-label", "Reset selected change");
    button.title = "Reset selected change";
    button.disabled = !selectedOverride;
    button.addEventListener("click", () => {
      if (!selectedOverride) return;
      try {
        services.resetPreviewStateOverride(screenEntry, stateId, selectedOverride);
        services.markEdited(screenEntry.file);
        this.selectedPreviewStateOverrideKey = null;
        this.selectedPreviewStateOverrideStateId = null;
        services.renderScreen(state.activeScreenIndex, { previewStateSelected: true })
          .catch(services.showFatalError);
      } catch (error) {
        services.showFatalError(error);
      }
    });
    return button;
  }

  /** Adds the empty override message for the current editor state. */
  appendEmptyOverrideMessage(box, isDefault) {
    box.append(this.services.element(
      "div",
      "readonly-label",
      isDefault
        ? "Default is the base Screen; it has no state changes."
        : "No changes. This Screen State inherits the Default values."
    ));
  }

  /** Builds the list of properties overridden by the selected state. */
  createOverrideList(overrides, screen, stateId) {
    const { services } = this;
    const list = services.element("div", "preview-state-override-list");
    list.setAttribute("role", "list");
    for (const override of overrides) {
      list.append(this.createOverrideRow(override, screen, stateId));
    }
    return list;
  }

  /** Renders one state override with its value and reset action. */
  createOverrideRow(override, screen, stateId) {
    const { services } = this;
    const targetLabel = this.getOverrideTargetLabel(override, screen);
    const valueLabel = this.getOverrideValueLabel(override);
    const selected = override.key === this.selectedPreviewStateOverrideKey;
    const row = services.element(
      "div",
      `preview-state-override-row${selected ? " selected" : ""}`
    );
    row.setAttribute("role", "listitem");
    const select = services.element(
      "button",
      "preview-state-override-select",
      `${targetLabel} · ${this.getOverridePropertyLabel(override)}`
    );
    select.type = "button";
    select.setAttribute("aria-pressed", String(selected));
    select.addEventListener("click", () => {
      this.selectedPreviewStateOverrideKey = override.key;
      this.selectedPreviewStateOverrideStateId = stateId;
      services.renderInspector();
    });
    const value = services.element("span", "preview-state-override-value", valueLabel);
    value.title = valueLabel;
    row.append(select, value);
    return row;
  }

  /** Returns the override target label. */
  getOverrideTargetLabel(override, screen) {
    if (override.kind === "layer") {
      const layerName = screen.layers.find((layer) => layer.id === override.layerId)?.name;
      return `Layer · ${layerName || override.layerId}`;
    }
    const placement = override.kind === "placement"
      ? this.findPlacementById(screen.materials, override.placementId)
      : null;
    const label = placement ? this.services.getElementLabel(placement) : override.placementId;
    return `Placement · ${label}`;
  }

  /** Finds the Screen placement with the supplied ID. */
  findPlacementById(placements, placementId) {
    for (const placement of placements || []) {
      if (placement.id === placementId) return placement;
      const child = this.findPlacementById(placement.children, placementId);
      if (child) return child;
    }
    return null;
  }

  /** Returns the override property label. */
  getOverridePropertyLabel(override) {
    const propertyLabels = {
      visible: "Visibility",
      position: "Position",
      size: "Size",
      rotation: "Rotation",
      scale: "Transform scale",
      affine: "Affine transform",
      attributes: `Attribute · ${override.attributeName}`
    };
    return propertyLabels[override.property] || override.property;
  }

  /** Returns the override value label. */
  getOverrideValueLabel(override) {
    if (override.property === "visible") return override.value ? "Visible" : "Hidden";
    if (override.value === null) return "Clears inherited value";
    if (typeof override.value === "object") return JSON.stringify(override.value);
    return String(override.value);
  }

  /** Renders the project details from the current editor data. */
  renderProjectDetails(panel) {
    const { state, services } = this;
    this.appendSection(panel, "Project");
    this.appendDetail(panel, "Name", state.project.name || "Untitled project");
    this.appendDetail(
      panel,
      "Description",
      state.project.description || "No project description has been provided."
    );
    this.appendDetail(panel, "Screens", state.screens.length);
    this.appendDetail(panel, "Materials", state.screens.reduce(
      (total, screen) => total + (screen.data.materials?.length || 0),
      0
    ));
    this.appendDetail(panel, "Behavior specs", state.specSources.size);
    this.appendDetail(panel, "Theme", state.project.theme || "Not configured");
    this.appendDetail(panel, "Project manifest", "specux/project.yml");
    this.appendSection(panel, "Project-wide behavior spec");
    const pendingDraft = [...state.createdSpecDrafts.entries()]
      .find(([, draft]) => draft.owner === "project");
    const filePath = state.project.spec || pendingDraft?.[0];
    if (filePath) {
      this.appendDetail(panel, "File", filePath);
      const openSpec = services.element(
        "button",
        "spec-action-button",
        state.project.spec ? "Open project-wide behavior spec" : "Open project-wide behavior spec draft"
      );
      openSpec.type = "button";
      openSpec.addEventListener("click", () =>
        services.renderSpecEditor(filePath, [], "project").catch((error) =>
          services.showEditorMessage("Could not open project behavior spec", error.message || String(error))
        )
      );
      panel.append(openSpec);
    } else {
      this.appendDetail(panel, "File", "No project-wide behavior spec attached.");
      const createSpec = services.element("button", "spec-action-button", "Create project-wide behavior spec");
      createSpec.type = "button";
      createSpec.addEventListener("click", () =>
        services.createProjectSpec().catch((error) =>
          services.showEditorMessage("Could not create project behavior spec", error.message || String(error))
        )
      );
      panel.append(createSpec);
    }
  }

  /** Renders the spec details from the current editor data. */
  renderSpecDetails(panel) {
    const { state, services } = this;
    if (state.activeSpecOwner === "project") {
      this.renderProjectSpecDetails(panel);
      return;
    }
    const screen = state.screens.find((entry) =>
      entry.file === state.activeSpecScreenFile
    ) || state.screens[state.activeScreenIndex];
    if (state.activeSpecOwner === "screen") {
      this.renderScreenSpecDetails(panel, screen);
      return;
    }
    if (state.activeSpecOwner === "workflow-node") {
      this.renderWorkflowNodeSpecDetails(panel);
      return;
    }
    const instance = screen && services.getInstanceAtPath(screen, state.activeSpecInstancePath);
    this.renderElementSpecDetails(panel, screen, instance);
  }

  /** Renders the active Workflow node spec details. */
  renderWorkflowNodeSpecDetails(panel) {
    const { state } = this;
    this.appendSection(panel, "Workflow node behavior spec");
    this.appendDetail(panel, "File", state.activeSpecPath || "Unavailable");
    this.appendDetail(panel, "Workflow", state.activeSpecWorkflowPath || "Unavailable");
    this.appendDetail(panel, "Node", state.activeSpecWorkflowNodeId || "Unavailable");
    this.appendDetail(panel, "Format", "OpenSpec behavior contract; not executable.");
  }

  /** Renders the project spec details from the current editor data. */
  renderProjectSpecDetails(panel) {
    const { state } = this;
    this.appendSection(panel, "Project-wide behavior spec");
    this.appendDetail(panel, "File", state.activeSpecPath || "Unavailable");
    this.appendDetail(panel, "Project", state.project.name || "Untitled project");
    this.appendDetail(panel, "Format", "OpenSpec behavior contract; not executable.");
  }

  /** Renders the screen spec details from the current editor data. */
  renderScreenSpecDetails(panel, screen) {
    const { state } = this;
    this.appendSection(panel, "Screen behavior spec");
    this.appendDetail(panel, "File", state.activeSpecPath || "Unavailable");
    this.appendDetail(panel, "Screen", screen?.data.name || screen?.id || "Unavailable");
    this.appendDetail(
      panel,
      "Format",
      "OpenSpec behavior contract; use SHOW <state-id> after THEN for Screen States."
    );
  }

  /** Renders the element spec details from the current editor data. */
  renderElementSpecDetails(panel, screen, instance) {
    const { state } = this;
    this.appendSection(panel, "Behavior spec");
    this.appendDetail(panel, "File", state.activeSpecPath || "Unavailable");
    this.appendDetail(panel, "Screen", screen?.data.name || screen?.id || "Unavailable");
    this.appendDetail(
      panel,
      "Element",
      instance ? this.services.getElementLabel(instance) : "Unavailable"
    );
    this.appendDetail(panel, "Format", "Markdown behavior guidance; not executable.");
  }

  /** Renders the instance details from the current editor data. */
  renderInstanceDetails(panel, instance, _material) {
    const { state, services } = this;
    if (isScreenGroup(instance)) {
      this.renderGroupPlacementDetails(panel, instance);
      return;
    }
    const material = state.materialFiles?.get(instance.src);
    if (material) {
      this.renderMaterialPlacementDetails(panel, instance, material);
      return;
    }
    this.appendSection(panel, "Selected Material");
    this.appendPlacementPropertiesTable(panel, [
      ["Material ID", instance.id],
      ["Type", instance.type]
    ]);
    this.appendPlacementSpecAction(panel);
    const screen = state.screens[state.activeScreenIndex];
    const stateId = services.getActivePreviewStateId?.(screen.data) || "default";
    const contentProperty = instance.type === "text" ? "content" : "label";
    services.appendEditableField(panel, instance.type === "text" ? "Text" : "Label", instance[contentProperty], (value) => {
      instance[contentProperty] = value;
      services.persistPlacementState(instance);
      services.markEdited(state.screens[state.activeScreenIndex].file);
      services.refreshActiveView();
    }, { multiline: instance.type === "text" });
    const deleteButton = services.element("button", "delete-instance-button", "Delete Material");
    deleteButton.type = "button";
    deleteButton.disabled = stateId !== "default";
    deleteButton.addEventListener("click", () =>
      services.deleteMaterial([...state.activeInstancePath]).catch(services.showFatalError)
    );
    panel.append(deleteButton);
  }

  /** Renders the group placement details from the current editor data. */
  renderGroupPlacementDetails(panel, group) {
    const { state, services } = this;
    const screen = state.screens[state.activeScreenIndex];
    const stateId = services.getActivePreviewStateId(screen.data);
    this.appendSection(panel, "Placement group");
    this.appendPlacementPropertiesTable(panel, [
      ["Group ID", group.id],
      ["Children", String(group.children.length)]
    ]);
    this.appendPlacementSpecAction(panel);
    if (state.activeInstancePath.length > 1) {
      this.renderNestedGroupTransform(panel, group);
      return;
    }
    this.renderEditableGroupTransform(panel, group, screen);
    this.renderGroupActions(panel, state, services, stateId);
  }

  /** Renders the nested group transform from the current editor data. */
  renderNestedGroupTransform(panel, group) {
    this.appendSection(panel, "Group transform");
    this.appendDetail(panel, "Position", `${group.position?.x ?? 0}, ${group.position?.y ?? 0}`);
    this.appendDetail(panel, "Size", `${group.size?.width ?? "Auto"} × ${group.size?.height ?? "Auto"}`);
    const groupScale = getScaleComponents(group.scale ?? 1);
    this.appendDetail(panel, "Transform scale", `${groupScale.x} × ${groupScale.y}`);
    this.appendDetail(panel, "Rotation", `${group.rotation ?? 0}°`);
    this.appendDetail(
      panel,
      "Transform",
      "This group is controlled by its containing group. Ungroup it to edit its transform."
    );
  }

  /** Renders the editable group transform from the current editor data. */
  renderEditableGroupTransform(panel, group, screen) {
    const { services } = this;
    this.appendSection(panel, "Group transform");
    this.appendEditableFieldRow(panel, ["x", "y"].map((key) => ({
      label: `Position ${key.toUpperCase()}`,
      value: group.position[key],
      onChange: (value) => {
        if (value === undefined) return;
        group.position[key] = value;
        services.persistPlacementState(group);
        services.markEdited(screen.file);
        services.refreshActiveView();
      },
      options: { numberFormat: "integer" }
    })));
    this.appendEditableFieldRow(panel, ["width", "height"].map((key) => ({
      label: key === "width" ? "Width" : "Height",
      value: group.size[key],
      onChange: (value) => {
        if (value === undefined) return;
        if (value < 24) {
          services.showEditorMessage("Invalid group size", "Group dimensions must be at least 24 pixels.");
          return;
        }
        const ratio = value / group.size[key];
        const axis = key === "width" ? "x" : "y";
        if (!this.canScaleGroupGeometry(group, axis, ratio)) {
          services.showEditorMessage(
            "Invalid group size",
            "Group dimensions cannot scale a child below 24 pixels."
          );
          return;
        }
        this.scaleGroupGeometry(group, axis, ratio);
        group.size[key] = value;
        services.persistPlacementState(group);
        services.markEdited(screen.file);
        services.refreshActiveView();
      },
      options: { numberFormat: "integer" }
    })));
    this.appendTransformScaleFields(panel, group, screen);
    services.appendEditableField(
      panel,
      "Rotation",
      group.rotation ?? 0,
      (value) => {
        if (value === undefined) return;
        group.rotation = value;
        services.persistPlacementState(group);
        services.markEdited(screen.file);
        services.refreshActiveView();
      },
      { numberFormat: "decimal" }
    );
  }

  /** Renders the group actions from the current editor data. */
  renderGroupActions(panel, state, services, stateId) {
    if (stateId !== "default") return;
    const ungroupButton = services.element("button", "spec-action-button", "Ungroup");
    ungroupButton.type = "button";
    ungroupButton.addEventListener("click", () =>
      services.ungroupPlacement([...state.activeInstancePath]).catch(services.showFatalError)
    );
    panel.append(ungroupButton);
    const deleteButton = services.element(
      "button",
      "delete-instance-button",
      "Delete group and contents"
    );
    deleteButton.type = "button";
    deleteButton.addEventListener("click", () => {
      if (!services.confirm("Delete this group and all of its placements?")) return;
      services.deleteMaterial([...state.activeInstancePath]).catch(services.showFatalError);
    });
    panel.append(deleteButton);
  }

  /** Checks whether the current editor state allows scale group geometry. */
  canScaleGroupGeometry(group, axis, ratio) {
    const dimension = axis === "x" ? "width" : "height";
    return group.children.every((child) =>
      child.size[dimension] * ratio >= 24 &&
      (!isScreenGroup(child) || this.canScaleGroupGeometry(child, axis, ratio))
    );
  }

  /** Updates the group geometry for the current editor state. */
  scaleGroupGeometry(group, axis, ratio) {
    for (const child of group.children) {
      const positionAxis = axis;
      const sizeAxis = axis === "x" ? "width" : "height";
      child.position[positionAxis] *= ratio;
      child.size[sizeAxis] *= ratio;
      if (isScreenGroup(child)) this.scaleGroupGeometry(child, axis, ratio);
    }
  }

  /** Renders the material placement details from the current editor data. */
  renderMaterialPlacementDetails(panel, instance, material) {
    const { state, services } = this;
    const screen = state.screens[state.activeScreenIndex];
    const stateId = services.getActivePreviewStateId(screen.data);
    const isGroupedPlacement = state.activeInstancePath.length > 1;
    this.renderMaterialPlacementHeader(panel, instance, material);
    this.renderMaterialPlacementTransform(panel, instance, screen, isGroupedPlacement);
    this.renderInstanceVariables(panel, instance, material, screen, isGroupedPlacement);
    if (stateId === "default" && !isGroupedPlacement) {
      this.renderRemovePlacementButton(panel, instance);
    }
  }

  /** Renders the material placement header from the current editor data. */
  renderMaterialPlacementHeader(panel, instance, material) {
    const { services } = this;
    this.appendSection(panel, "Material placement");
    const openMaterial = services.element(
      "button",
      "spec-action-button placement-properties-edit-button",
      "Edit"
    );
    openMaterial.type = "button";
    openMaterial.title = "Edit shared Material";
    openMaterial.setAttribute("aria-label", "Edit shared Material");
    openMaterial.addEventListener("click", () =>
      services.renderMaterialFile(material.file).catch((error) =>
        services.showEditorMessage("Could not open Material", error.message || String(error))
      )
    );
    const fileValue = services.element("div", "placement-properties-file");
    fileValue.append(services.element("span", "", material.file), openMaterial);
    this.appendPlacementPropertiesTable(panel, [
      ["Placement ID", instance.id],
      ["Material", material.data.name || material.id],
      ["Type", material.data.type],
      ["File", fileValue]
    ]);
    this.appendPlacementSpecAction(panel);
  }

  /** Adds the placement-specific spec action below the placement metadata. */
  appendPlacementSpecAction(panel) {
    const { state, services } = this;
    this.appendSection(panel, "Placement spec");
    const placementSpecButton = services.element(
      "button",
      "spec-action-button",
      "Open or create placement spec"
    );
    placementSpecButton.type = "button";
    placementSpecButton.addEventListener("click", () =>
      services.createSpecForInstance([...state.activeInstancePath])
        .catch(services.showFatalError)
    );
    panel.append(placementSpecButton);
  }

  /** Renders the instance variables from the current editor data. */
  renderInstanceVariables(panel, instance, material, screen, isGroupedPlacement) {
    const { services } = this;
    const attributes = Object.entries(material.data.attributes || {})
      .filter(([, definition]) => definition.overridable === true);
    if (!attributes.length) return;
    this.appendSection(panel, "Instance variables");
    for (const [name, definition] of attributes) {
      const value = Object.hasOwn(instance.attributes || {}, name)
        ? instance.attributes[name]
        : definition.default;
      if (isGroupedPlacement) {
        this.appendDetail(panel, name, value === undefined ? "Not set" : String(value));
      } else {
        services.appendEditableField(panel, name, value, (updated) =>
          this.updateInstanceAttribute(instance, name, updated, screen), this.attributeInputOptions(definition));
      }
    }
  }

  /** Updates the instance attribute to reflect the latest editor state. */
  updateInstanceAttribute(instance, name, updated, screen) {
    const { services } = this;
    instance.attributes ||= {};
    if (updated === undefined) delete instance.attributes[name];
    else instance.attributes[name] = updated;
    if (Object.keys(instance.attributes).length === 0) delete instance.attributes;
    services.persistPlacementState(instance);
    services.markEdited(screen.file);
    services.refreshActiveView();
  }

  /** Renders the material placement transform from the current editor data. */
  renderMaterialPlacementTransform(panel, instance, screen, isGroupedPlacement) {
    this.appendSection(panel, "Placement transform");
    if (isGroupedPlacement) {
      this.renderGroupedPlacementTransform(panel, instance);
      return;
    }
    this.renderEditablePlacementTransform(panel, instance, screen);
  }

  /** Renders the grouped placement transform from the current editor data. */
  renderGroupedPlacementTransform(panel, instance) {
    this.appendDetail(panel, "Position", `${instance.position?.x ?? 0}, ${instance.position?.y ?? 0}`);
    this.appendDetail(panel, "Size", `${instance.size?.width ?? "Auto"} × ${instance.size?.height ?? "Auto"}`);
    const instanceScale = getScaleComponents(instance.scale ?? 1);
    this.appendDetail(panel, "Transform scale", `${instanceScale.x} × ${instanceScale.y}`);
    this.appendDetail(panel, "Rotation", `${instance.rotation ?? 0}°`);
    this.appendDetail(
      panel,
      "Transform",
      "This placement is controlled by its group. Ungroup it to edit its transform."
    );
  }

  /** Renders the editable placement transform from the current editor data. */
  renderEditablePlacementTransform(panel, instance, screen) {
    const { services } = this;
    this.appendPositionFields(panel, instance, screen);
    this.appendSizeFields(panel, instance, screen);
    this.appendTransformScaleFields(panel, instance, screen);
    this.appendPlacementRotationField(panel, instance, screen);
  }

  /** Adds the position fields for the current editor state. */
  appendPositionFields(panel, instance, screen) {
    this.appendEditableFieldRow(panel, ["x", "y"].map((key) => ({
      label: `Position ${key.toUpperCase()}`,
      value: instance.position?.[key],
      onChange: (value) => this.updateMaterialTransform(instance, "position", key, value, screen),
      options: { numberFormat: "integer" }
    })));
  }

  /** Adds the size fields for the current editor state. */
  appendSizeFields(panel, instance, screen) {
    this.appendEditableFieldRow(panel, ["width", "height"].map((key) => ({
      label: key === "width" ? "Width" : "Height",
      value: instance.size?.[key],
      onChange: (value) => this.updateMaterialTransform(instance, "size", key, value, screen, 24),
      options: { numberFormat: "integer" }
    })));
  }

  /** Renders related editable fields together in one two-column row. */
  appendEditableFieldRow(panel, fields) {
    const { services } = this;
    const row = services.element("div", "editor-field-row");
    for (const field of fields) {
      services.appendEditableField(
        row,
        field.label,
        field.value,
        field.onChange,
        field.options
      );
    }
    panel.append(row);
  }

  /** Updates the material transform to reflect the latest editor state. */
  updateMaterialTransform(instance, property, key, value, screen, minimum = null) {
    const { services } = this;
    if (value === undefined) return;
    if (minimum !== null && value < minimum) {
      services.showEditorMessage(
        "Invalid Material size",
        `Material ${key} must be at least ${minimum} pixels.`
      );
      return;
    }
    instance[property] ||= {};
    instance[property][key] = value;
    services.persistPlacementState(instance);
    services.markEdited(screen.file);
    services.refreshActiveView();
  }

  /** Adds the placement rotation field for the current editor state. */
  appendPlacementRotationField(panel, instance, screen) {
    const { services } = this;
    services.appendEditableField(
      panel,
      "Rotation",
      instance.rotation ?? 0,
      (value) => {
        if (value === undefined) return;
        instance.rotation = value;
        services.persistPlacementState(instance);
        services.markEdited(screen.file);
        services.refreshActiveView();
      },
      { numberFormat: "integer" }
    );
  }

  /** Renders the remove placement button from the current editor data. */
  renderRemovePlacementButton(panel, instance) {
    const { state, services } = this;
    const deleteButton = services.element("button", "delete-instance-button", "Remove placement");
    deleteButton.type = "button";
    deleteButton.addEventListener("click", () =>
      services.deleteMaterial([...state.activeInstancePath]).catch(services.showFatalError)
    );
    panel.append(deleteButton);
  }

  /** Adds the transform scale fields for the current editor state. */
  appendTransformScaleFields(panel, placement, screen) {
    const { services } = this;
    const scale = getScaleComponents(placement.scale ?? 1);
    this.appendEditableFieldRow(panel, ["x", "y"].map((axis) => ({
      label: `Transform scale ${axis.toUpperCase()}`,
      value: scale[axis],
      onChange: (value) => {
        if (value === undefined) return;
        if (value === 0) {
          services.showEditorMessage(
            "Invalid scale",
            "Transform scale factors must be non-zero."
          );
          return;
        }

        const updated = getScaleComponents(placement.scale ?? 1);
        updated[axis] = value;
        placement.scale = serializeScale(updated);
        services.persistPlacementState(placement);
        services.markEdited(screen.file);
        services.refreshActiveView();
      },
      options: { numberFormat: "decimal" }
    })));
  }

  /** Renders the material file details from the current editor data. */
  renderMaterialFileDetails(panel, material) {
    if (!material) return;
    this.appendSection(panel, "Reusable Material");
    this.appendDetail(panel, "Name", material.data.name);
    this.appendDetail(panel, "Material ID", material.id);
    this.appendDetail(panel, "Type", material.data.type);
    this.appendDetail(panel, "File", material.file);
    if (material.data.description) {
      this.appendDetail(panel, "Description", material.data.description);
    }
    for (const [name, definition] of Object.entries(material.data.attributes || {})) {
      this.appendDetail(panel, `${name} variable`, `${definition.type}${definition.overridable ? " (overridable)" : ""}`);
    }
    panel.append(this.services.element(
      "div",
      "readonly-label",
      "Changes to this file update every Screen placement that references it."
    ));
    const placeButton = this.services.element(
      "button",
      "spec-action-button",
      "Place on current Screen"
    );
    placeButton.type = "button";
    placeButton.disabled = this.state.screens.length === 0 ||
      this.services.getActivePreviewStateId(
        this.state.screens[this.state.activeScreenIndex]?.data
      ) !== "default";
    if (placeButton.disabled && this.state.screens.length > 0) {
      placeButton.title = "Switch to the Default state to add placements.";
    }
    placeButton.addEventListener("click", () =>
      this.services.placeMaterialFile(material.file).catch(this.services.showFatalError)
    );
    panel.append(placeButton);
  }

  /** Adds the section for the current editor state. */
  appendSection(parent, title) {
    parent.append(this.services.element("div", "section-title", title));
  }

  /** Adds the detail for the current editor state. */
  appendDetail(parent, label, value) {
    if (value === undefined || value === null || value === "") return;
    parent.append(this.services.element("div", "detail-label", label));
    parent.append(this.services.element("div", "detail-value", String(value)));
  }

  /** Adds compact placement metadata in an accessible label/value table. */
  appendPlacementPropertiesTable(parent, properties) {
    const table = this.services.element("table", "placement-properties-table");
    table.setAttribute("aria-label", "Placement properties");
    const body = this.services.element("tbody");
    for (const [label, value] of properties) {
      const row = this.services.element("tr");
      const heading = this.services.element("th", "", label);
      heading.setAttribute("scope", "row");
      const valueCell = this.services.element("td");
      if (typeof value === "string" || typeof value === "number") {
        valueCell.textContent = String(value);
      } else {
        valueCell.append(value);
      }
      row.append(heading, valueCell);
      body.append(row);
    }
    table.append(body);
    parent.append(table);
  }

  /** Adds the note for the current editor state. */
  appendNote(parent, label, text) {
    parent.append(this.services.element("div", "detail-label", label));
    parent.append(this.services.element("div", "note-box", text));
  }

  /** Updates the input options for the current editor state. */
  attributeInputOptions(definition) {
    if (definition.type === "boolean") return { checkbox: true };
    if (definition.type === "list") return { selectOptions: definition.options || [] };
    if (definition.type === "number") return { numberFormat: definition.format || "decimal" };
    return {};
  }
}
