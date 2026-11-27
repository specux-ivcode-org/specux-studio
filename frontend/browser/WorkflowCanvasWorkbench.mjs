import {
  parseWorkflowClickDirectives,
  WorkflowEditor
} from "./WorkflowEditor.mjs";
import {
  WORKFLOW_EDGE_TYPES,
  parseWorkflowGraph,
  WORKFLOW_NODE_SHAPES
} from "./WorkflowGraphModel.mjs";
import { workflowCanvasFixtures } from "../examples/canvas-workbench-fixtures.mjs";

const fixtureSelect = document.getElementById("fixture-select");
const status = document.getElementById("workflow-status");
const fixturePath = "screens/workbench/workflows/example.mmd";
const fixtureKey = new URLSearchParams(location.search).get("fixture");
const initialFixture = workflowCanvasFixtures[fixtureKey] ? fixtureKey : "linear-flow";
let activeFixtureKey = initialFixture;
let clickLinkPopupTimer = null;
const state = {
  activeProjectFilePath: fixturePath,
  activeScreenIndex: 0,
  activeWorkflowPath: fixturePath,
  createdSpecDrafts: new Map(),
  createdSpecFiles: new Set(),
  createdWorkflowFiles: new Set(),
  dirtyFiles: new Set(),
  invalidWorkflowFiles: new Map(),
  isSaving: false,
  projectFilePaths: [fixturePath],
  screens: [{ id: "workbench", file: "examples/workbench/screen.yml", data: { id: "workbench" } }],
  selectedWorkflowEdgeId: null,
  selectedWorkflowNodeId: null,
  specSources: new Map(),
  viewingSpec: false,
  viewingWorkflow: true,
  workflowScreenIndex: 0,
  workflowSources: new Map(),
  workflowViewMode: "diagram"
};
const hiddenElements = document.getElementById("workbench-stubs");
const elements = new Map();
const specBadgeNodes = new Set();

/** Returns the visible workbench element or a hidden placeholder for optional Studio UI. */
function byId(id) {
  const found = document.getElementById(id);
  if (found) return found;
  if (elements.has(id)) return elements.get(id);
  const placeholder = document.createElement("div");
  placeholder.id = id;
  hiddenElements.append(placeholder);
  elements.set(id, placeholder);
  return placeholder;
}

function setSpecBadgeNodeState(nodeId, active) {
  if (active) specBadgeNodes.add(nodeId);
  else specBadgeNodes.delete(nodeId);
  if (state.selectedWorkflowNodeId === nodeId) {
    nodeSpecBadgeToggle.setAttribute("aria-pressed", String(active));
  }
}

const services = new Proxy({
  byId,
  confirm: (message) => window.confirm(message),
  fetcher: (...args) => fetch(...args),
  getWorkflowSpecDocuments: async () => [],
  getWorkflowNodeDiagnostics: (nodeId) =>
    workflowCanvasFixtures[activeFixtureKey].nodeDiagnostics?.[nodeId] || {},
  loadText: async () => "",
  markDeleted() {},
  markEdited() {},
  projectFileTree: { expandPath() {}, reveal() {} },
  renderInspector() {},
  renderNavigation() {},
  renderWorkflowEditor: async () => {},
  renderWorkflowProperties,
  onWorkflowNodeSelected: ({ clickLink }) => showClickLinkPopup(clickLink),
  onWorkflowNodeSpecBadgeClick: (nodeInfo) =>
    showWorkflowBadgeCallbackInfo("Spec", nodeInfo),
  onWorkflowNodeWarningBadgeClick: (warningInfo) =>
    showWorkflowBadgeCallbackInfo(
      warningInfo.severity === "mixed"
        ? "Error and warning"
        : warningInfo.severity === "error" ? "Error" : "Warning",
      warningInfo
    ),
  safeProjectUrl: (path) => `/specux/${path}`,
  setWorkflowViewMode(mode) {
    byId("main").dataset.workflowView = mode;
  },
  showEditorMessage(title, message) {
    status.textContent = `${title}: ${message}`;
  },
  updateSaveControls() {},
  validation: {
    getWorkflowNodeSpecPath: (_screenId, _workflowPath, nodeId) =>
      `examples/workbench/specs/${nodeId}.md`,
    validateWorkflowPath: () => true
  }
}, {
  get(target, key) {
    return key in target ? target[key] : () => {};
  }
});
const editor = new WorkflowEditor({
  state,
  services,
  workflowNodeBadges: true,
  isNodeSpecBadgeActive: (nodeId) => specBadgeNodes.has(nodeId),
  onNodeSpecBadgeToggle: setSpecBadgeNodeState,
  getWorkflowNodeDiagnostics: (nodeId) =>
    services.getWorkflowNodeDiagnostics(nodeId)
});
const nodeNameInput = document.getElementById("workflow-property-node-name");
const nodeShapeSelect = document.getElementById("workflow-property-node-shape");
const nodeClickLinkInput = document.getElementById("workflow-property-node-click-link");
const nodeSpecBadgeToggle = document.getElementById("workflow-property-node-spec-badge");
const edgeTypeSelect = document.getElementById("workflow-property-edge-type");
const edgeLabelInput = document.getElementById("workflow-property-edge-label");
for (const { value, label } of WORKFLOW_NODE_SHAPES) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  nodeShapeSelect.append(option);
}
for (const { value, label } of WORKFLOW_EDGE_TYPES) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  edgeTypeSelect.append(option);
}
nodeNameInput.addEventListener("change", () => {
  const nodeId = state.selectedWorkflowNodeId;
  if (nodeId) editor.updateWorkflowNodeLabel(nodeId, nodeNameInput.value);
});
nodeShapeSelect.addEventListener("change", () => {
  const nodeId = state.selectedWorkflowNodeId;
  if (nodeId) editor.updateWorkflowNodeShape(nodeId, nodeShapeSelect.value);
});
nodeClickLinkInput.addEventListener("change", () => {
  const nodeId = state.selectedWorkflowNodeId;
  if (nodeId) editor.updateWorkflowNodeClickLink(nodeId, nodeClickLinkInput.value);
});
nodeSpecBadgeToggle.addEventListener("click", () => {
  const nodeId = state.selectedWorkflowNodeId;
  if (!nodeId) return;
  const active = !specBadgeNodes.has(nodeId);
  setSpecBadgeNodeState(nodeId, active);
  editor.refreshWorkflowNodeBadges(nodeId);
});
edgeLabelInput.addEventListener("change", () => {
  const edgeId = state.selectedWorkflowEdgeId;
  if (edgeId) editor.updateWorkflowEdgeLabel(edgeId, edgeLabelInput.value);
});
edgeTypeSelect.addEventListener("change", () => {
  const edgeId = state.selectedWorkflowEdgeId;
  if (edgeId) editor.updateWorkflowEdgeType(edgeId, edgeTypeSelect.value);
});

/** Displays the selected graph item's editable properties in the workbench panel. */
function renderWorkflowProperties() {
  const panel = document.getElementById("workflow-properties");
  const diagramVisible = document.getElementById("workflow-source").hidden;
  panel.hidden = !diagramVisible;
  if (!diagramVisible) return;

  const source = state.workflowSources.get(state.activeWorkflowPath) || "";
  const graph = parseWorkflowGraph(source);
  const isEditable = editor.isGraphEditingEnabled();
  const nodeId = state.selectedWorkflowNodeId;
  const edgeId = state.selectedWorkflowEdgeId;
  const node = graph.editable && nodeId
    ? graph.nodes.find((candidate) => candidate.id === nodeId)
    : null;
  const edge = graph.editable && edgeId
    ? graph.edges.find((candidate) => candidate.id === edgeId)
    : null;
  const nodeProperties = document.getElementById("workflow-node-properties");
  const edgeProperties = document.getElementById("workflow-edge-properties");
  nodeProperties.hidden = !node;
  edgeProperties.hidden = !edge;
  document.getElementById("workflow-properties-empty").hidden = Boolean(node || edge);
  document.getElementById("workflow-properties-heading").textContent =
    node ? "Node properties" : edge ? "Edge properties" : "Properties";

  renderNodeProperties(node, source, isEditable);
  renderEdgeProperties(edge, isEditable);
}

/** Populates the workbench node Name and Click Link inputs. */
function renderNodeProperties(node, source, isEditable) {
  if (!node) return;
  nodeNameInput.value = node.label || node.id;
  nodeClickLinkInput.value =
    parseWorkflowClickDirectives(source).clickLinks.get(node.id) || "";
  nodeShapeSelect.value = node.shape;
  nodeNameInput.disabled = !isEditable;
  nodeShapeSelect.disabled = !isEditable;
  nodeClickLinkInput.disabled = !isEditable;
  nodeSpecBadgeToggle.setAttribute("aria-pressed", String(specBadgeNodes.has(node.id)));
  nodeSpecBadgeToggle.disabled = !isEditable;
}

/** Populates the workbench edge Label input. */
function renderEdgeProperties(edge, isEditable) {
  if (!edge) return;
  edgeTypeSelect.value = edge.type;
  edgeLabelInput.value = edge.label || "";
  edgeTypeSelect.disabled = !isEditable;
  edgeLabelInput.disabled = !isEditable;
}

/** Shows the selected node's Click Link as a temporary workbench popup. */
function showClickLinkPopup(clickLink) {
  const popup = document.getElementById("workflow-click-link-popup");
  if (!clickLink) {
    popup.hidden = true;
    return;
  }
  showWorkflowNotification(`Click Link: ${clickLink}`);
}

/** Shows a temporary message in the workbench's shared notification popup. */
function showWorkflowNotification(message, duration = 2500) {
  const popup = document.getElementById("workflow-click-link-popup");
  popup.textContent = message;
  popup.hidden = false;
  clearTimeout(clickLinkPopupTimer);
  clickLinkPopupTimer = window.setTimeout(() => {
    popup.hidden = true;
  }, duration);
}

/** Displays the payload delivered when a workflow badge is clicked. */
function showWorkflowBadgeCallbackInfo(kind, payload) {
  showWorkflowNotification(
    `${kind} badge click callback\n${JSON.stringify(payload, null, 2)}`,
    5000
  );
}

const presetOptions = document.createElement("optgroup");
presetOptions.label = "Preset configurations";
for (const [key, config] of Object.entries(workflowCanvasFixtures)) {
  const option = document.createElement("option");
  option.value = key;
  option.textContent = config.name;
  fixtureSelect.append(option);
}

/** Loads one local Mermaid fixture through the production Workflow editor canvas. */
async function loadFixture(key) {
  const fixture = workflowCanvasFixtures[key];
  if (!fixture) throw new Error(`Unknown Workflow canvas fixture "${key}".`);
  specBadgeNodes.clear();
  state.workflowSources.set(fixturePath, fixture.source);
  activeFixtureKey = key;
  editor.workflowCanvasModel.clearPositions();
  editor.workflowCanvasModel.setSource(fixture.source);
  state.invalidWorkflowFiles.delete(fixturePath);
  state.selectedWorkflowNodeId = null;
  state.selectedWorkflowEdgeId = null;
  fixtureSelect.value = key;
  const url = new URL(location.href);
  url.searchParams.set("fixture", key);
  history.replaceState(null, "", url);
  await editor.render(fixturePath, 0);
  status.textContent = "Fixture changes are in memory only.";
}

document.getElementById("reload-fixture").addEventListener("click", () =>
  loadFixture(fixtureSelect.value).catch((error) => {
    status.textContent = error.message || String(error);
  })
);
fixtureSelect.addEventListener("change", () =>
  loadFixture(fixtureSelect.value).catch((error) => {
    status.textContent = error.message || String(error);
  })
);
document.getElementById("workflow-redraw").addEventListener("click", () =>
  editor.redrawWorkflowFromMermaid()
);
loadFixture(initialFixture).catch((error) => {
  status.textContent = error.message || String(error);
});
