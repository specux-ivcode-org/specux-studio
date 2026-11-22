import { getScreenPlacementIdPath } from "../../shared/ScreenGroups.mjs";
import {
  addWorkflowEdge,
  addWorkflowNode,
  mergeWorkflowTarget,
  parseWorkflowGraph,
  removeWorkflowEdge,
  removeWorkflowNode,
  removeWorkflowPlacementTarget,
  renameWorkflowNode,
  serializeWorkflowGraph,
  setWorkflowNodeTarget,
  syncWorkflowRootClass
} from "./WorkflowGraphModel.mjs";
import { routeWorkflowEdges } from "./WorkflowEdgeRouter.mjs";

const WORKFLOW_TARGET_DRAG_TYPE = "application/x-specux-workflow-target";
const WORKFLOW_HEADER_DELIMITER = /^\s*---\s*$/;
const WORKFLOW_NODE_SELECTION_PADDING = 12;

/** Returns the workflow header's description, when present. */
export function getWorkflowHeaderDescription(source) {
  const lines = source.split(/\r?\n/);
  const openingIndex = lines.findIndex((line) => WORKFLOW_HEADER_DELIMITER.test(line));
  if (openingIndex < 0) return "";
  const closingIndex = lines.findIndex((line, index) =>
    index > openingIndex && WORKFLOW_HEADER_DELIMITER.test(line)
  );
  if (closingIndex <= openingIndex) return "";
  return lines.slice(openingIndex + 1, closingIndex).join("\n");
}

/** Replaces the entire workflow header description. */
export function replaceWorkflowHeaderDescription(source, description) {
  const lineEnding = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const openingIndex = lines.findIndex((line) => WORKFLOW_HEADER_DELIMITER.test(line));
  if (openingIndex < 0) {
    return [
      "---",
      ...description.split(/\r?\n/),
      "---",
      source
    ].join(lineEnding);
  }
  const closingIndex = lines.findIndex((line, index) =>
    index > openingIndex && WORKFLOW_HEADER_DELIMITER.test(line)
  );
  if (closingIndex < 0) {
    throw new Error("The workflow header is missing its closing --- delimiter.");
  }
  lines.splice(
    openingIndex + 1,
    closingIndex - openingIndex - 1,
    ...description.split(/\r?\n/)
  );
  return lines.join(lineEnding);
}

/** Returns the source range for the Markdown section containing a link. */
export function getMarkdownSectionRange(source, sectionLineIndex, fallbackLineIndex) {
  const lines = source.split(/\r?\n/);
  const sectionHeading = lines[sectionLineIndex]?.match(/^\s*(#{1,6})\s+.+?\s*#*\s*$/);
  if (!sectionHeading) {
    return { start: fallbackLineIndex, end: fallbackLineIndex };
  }

  const sectionLevel = sectionHeading[1].length;
  let codeFence = null;
  let end = lines.length - 1;
  for (let lineIndex = sectionLineIndex + 1; lineIndex < lines.length; lineIndex += 1) {
    const fence = lines[lineIndex].match(/^\s*(`{3,}|~{3,})/);
    if (advanceMarkdownCodeFence(codeFence, fence, lines[lineIndex])) {
      if (isMarkdownCodeFenceClosed(codeFence, fence, lines[lineIndex])) codeFence = null;
      else if (!codeFence && fence) codeFence = createCodeFence(fence);
      continue;
    }
    const heading = lines[lineIndex].match(/^\s*(#{1,6})\s+.+?\s*#*\s*$/);
    if (heading && heading[1].length <= sectionLevel) {
      end = lineIndex - 1;
      break;
    }
  }
  return { start: sectionLineIndex, end };
}

/** Updates the markdown code fence for the current editor state. */
function advanceMarkdownCodeFence(codeFence, fence, line) {
  return Boolean(codeFence || fence);
}

/** Checks whether the current Markdown code fence has a matching closing line. */
function isMarkdownCodeFenceClosed(codeFence, fence, line) {
  return Boolean(codeFence && fence &&
    fence[1][0] === codeFence.character &&
    fence[1].length >= codeFence.length &&
    /^\s*$/.test(line.slice(fence[0].length)));
}

/** Returns the Markdown code-fence state for the current source line. */
function createCodeFence(fence) {
  return { character: fence[1][0], length: fence[1].length };
}

/** Finds the markdown spec link in the current project data. */
export function findMarkdownSpecLink(line, columnIndex) {
  return [...line.matchAll(
    /\[[^\]]*\]\(specux:\/\/[^)\s]+(?:\s+"[^"]*")?\)/g
  )].find((match) => match.index === columnIndex) || null;
}

/** Parses the workflow link into structured editor data. */
export function parseWorkflowLink(href) {
  const url = getRequiredWorkflowUrl(href);
  const pathSegments = getRequiredDecodedPath(url, href);
  validateWorkflowScreenPath(pathSegments, href);
  validateWorkflowQueryParameters(url, href);
  const placementIds = [...new Set(url.searchParams.getAll("placement"))];
  const stateId = url.searchParams.get("state") ?? "default";
  if (placementIds.some((placementId) => !isValidWorkflowPlacementPath(placementId)) ||
      !isValidWorkflowId(stateId)) {
    throw new Error(`Invalid placement or Screen State in workflow link "${href}".`);
  }
  return {
    screenId: pathSegments[0],
    placementIds,
    stateId
  };
}

/** Returns the required workflow url. */
function getRequiredWorkflowUrl(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    throw new Error(`Invalid workflow link "${href}".`);
  }
  if (isInvalidWorkflowUrl(url)) throw new Error(`Invalid workflow link "${href}".`);
  return url;
}

/** Checks whether a workflow URL fails the supported local-link rules. */
function isInvalidWorkflowUrl(url) {
  return url.protocol !== "specux:" || url.hostname !== "screen" ||
    Boolean(url.username || url.password || url.port || url.hash);
}

/** Returns the required decoded path. */
function getRequiredDecodedPath(url, href) {
  try {
    return url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new Error(`Invalid workflow link path "${href}".`);
  }
}

/** Checks whether the value is a supported workflow node ID. */
function isValidWorkflowId(id) {
  return typeof id === "string" && /^[a-z][a-z0-9-]*$/.test(id);
}

/** Finds the Screen placement frame from a composed pointer event. */
function findWorkflowPlacementFrame(event) {
  const eventPath = event.composedPath?.() || [];
  return eventPath.find((node) =>
    node?.classList?.contains?.("material-frame")
  ) || event.target?.closest?.(".material-frame");
}

/** Checks whether a placement reference is a dot-separated placement ID path. */
function isValidWorkflowPlacementPath(id) {
  return typeof id === "string" &&
    /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/.test(id);
}

/** Validates the workflow screen path before it is applied or saved. */
function validateWorkflowScreenPath(pathSegments, href) {
  if (pathSegments.length === 2 &&
      isValidWorkflowId(pathSegments[0]) &&
      pathSegments[1] === "screen.yml") return;
  throw new Error(`Workflow link path must be screen/<screen-id>/screen.yml: "${href}".`);
}

/** Validates the workflow query parameters before it is applied or saved. */
function validateWorkflowQueryParameters(url, href) {
  const queryEntries = [...url.searchParams.entries()];
  const hasUnsupportedKey = queryEntries.some(([key]) => !["placement", "state"].includes(key));
  const hasDuplicateState = url.searchParams.getAll("state").length > 1;
  if (hasUnsupportedKey || hasDuplicateState) {
    throw new Error(
      `Workflow links support repeated placements and one state query parameter: "${href}".`
    );
  }
}

/** Parses the workflow spec reference into structured editor data. */
export function parseWorkflowSpecReference(href, workflowPath = null) {
  const url = getOptionalWorkflowUrl(href);
  if (!url) return null;
  const pathSegments = getOptionalDecodedPath(url);
  if (!pathSegments) return null;
  if (pathSegments[1] !== "workflows") return null;
  if (pathSegments.length !== 3 ||
      !isValidWorkflowId(pathSegments[0]) ||
      !/^[a-z][a-z0-9-]*\.mmd$/.test(pathSegments[2])) {
    throw new Error(`Invalid Screen workflow link in behavior spec: "${href}".`);
  }
  const targetWorkflowPath =
    `screens/${pathSegments[0]}/workflows/${pathSegments[2]}`;
  if (workflowPath && targetWorkflowPath !== workflowPath) return null;
  validateWorkflowNodeQuery(url, href);
  const nodeId = url.searchParams.get("node");
  return workflowPath ? { nodeId } : { workflowPath: targetWorkflowPath, nodeId };
}

/** Returns the optional workflow url. */
function getOptionalWorkflowUrl(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  return isInvalidWorkflowUrl(url) ? null : url;
}

/** Returns the optional decoded path. */
function getOptionalDecodedPath(url) {
  try {
    return url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
}

/** Validates the workflow node query before it is applied or saved. */
function validateWorkflowNodeQuery(url, href) {
  const queryEntries = [...url.searchParams.entries()];
  const isValidNode = /^[A-Za-z][A-Za-z0-9_-]*$/.test(url.searchParams.get("node") || "");
  if (queryEntries.length !== 1 ||
      queryEntries.some(([key]) => key !== "node") ||
      url.searchParams.getAll("node").length !== 1 ||
      !isValidNode) {
    throw new Error(
      `Workflow links in behavior specs must include one valid node parameter: "${href}".`
    );
  }
}

/** Parses the workflow spec references into structured editor data. */
export function parseWorkflowSpecReferences(source, workflowPath = null) {
  const references = [];
  const context = { references, headings: [], codeFence: null, workflowPath };
  for (const [lineIndex, line] of source.split(/\r?\n/).entries()) {
    processWorkflowSpecLine(line, lineIndex, context);
  }
  return references;
}

/** Updates the workflow spec line for the current editor state. */
function processWorkflowSpecLine(line, lineIndex, context) {
  if (advanceWorkflowCodeFence(context, line)) return;
  updateWorkflowHeadings(line, lineIndex, context.headings);
  collectWorkflowSpecLineReferences(line, lineIndex, context);
}

/** Updates the workflow code fence for the current editor state. */
function advanceWorkflowCodeFence(context, line) {
  const fence = line.match(/^\s*(`{3,}|~{3,})/);
  if (!context.codeFence && !fence) return false;
  if (isMarkdownCodeFenceClosed(context.codeFence, fence, line)) {
    context.codeFence = null;
  } else if (!context.codeFence && fence) {
    context.codeFence = createCodeFence(fence);
  }
  return true;
}

/** Updates the workflow headings to reflect the latest editor state. */
function updateWorkflowHeadings(line, lineIndex, headings) {
  const heading = line.match(/^\s*(#{1,6})\s+.+?\s*#*\s*$/);
  if (!heading) return;
  const level = heading[1].length;
  while (headings.length && headings[headings.length - 1].level >= level) {
    headings.pop();
  }
  headings.push({ level, lineIndex });
}

/** Collects the workflow spec line references for the current editor state. */
function collectWorkflowSpecLineReferences(line, lineIndex, context) {
  const markdownLink = /\[[^\]]*\]\((specux:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of line.matchAll(markdownLink)) {
    const reference = parseLocatedWorkflowSpecReference(
      match, lineIndex, context.workflowPath
    );
    if (!reference) continue;
    context.references.push({
      ...("workflowPath" in reference ? { workflowPath: reference.workflowPath } : {}),
      nodeId: reference.nodeId,
      lineIndex,
      columnIndex: match.index,
      sectionLineIndex: context.headings.at(-1)?.lineIndex ?? lineIndex
    });
  }
}

/** Parses the located workflow spec reference into structured editor data. */
function parseLocatedWorkflowSpecReference(match, lineIndex, workflowPath) {
  try {
    return parseWorkflowSpecReference(match[1], workflowPath);
  } catch (error) {
    throw new Error(
      `${error.message || String(error)} (line ${lineIndex + 1}, column ${match.index + 1})`,
      { cause: error }
    );
  }
}

/** Collects the workflow spec links for the current editor state. */
export function collectWorkflowSpecLinks(documents, workflowPath) {
  const linksByNode = new Map();
  for (const document of documents) {
    let references;
    try {
      references = parseWorkflowSpecReferences(document.source, workflowPath);
    } catch (error) {
      const source = document.filePath ? `${document.filePath}: ` : "";
      throw new Error(`${source}${error.message || String(error)}`, { cause: error });
    }
    for (const reference of references) {
      const links = linksByNode.get(reference.nodeId) || [];
      let linkedSpec = links.find((link) => link.filePath === document.filePath);
      if (!linkedSpec) {
        linkedSpec = {
          filePath: document.filePath,
          source: document.source,
          references: []
        };
        links.push(linkedSpec);
        linksByNode.set(reference.nodeId, links);
      }
      linkedSpec.references.push(reference);
    }
  }
  return linksByNode;
}

/** Parses the workflow click directives into structured editor data. */
export function parseWorkflowClickDirectives(source) {
  const links = new Map();
  const warnings = new Map();
  const seenNodeIds = new Set();
  const diagramLines = [];
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    if (!/^\s*click\b/i.test(line) || !/\bspecux:/i.test(line)) {
      diagramLines.push(line);
      continue;
    }

    const match = line.match(
      /^\s*click\s+([A-Za-z0-9_-]+)\s+href\s+"([^"]+)"(?:\s+"[^"]*")?\s*$/i
    );
    if (!match) {
      throw new Error(
        `Invalid SpecUX click link on line ${index + 1}, column ${line.search(/\S/) + 1}; expected click <node-id> href "specux://...".`
      );
    }
    const nodeId = match[1];
    if (seenNodeIds.has(nodeId)) {
      links.delete(nodeId);
      warnings.set(
        nodeId,
        `Workflow node "${nodeId}" has more than one SpecUX click directive.`
      );
      continue;
    }
    seenNodeIds.add(nodeId);
    try {
      links.set(nodeId, parseWorkflowLink(match[2]));
    } catch (error) {
      warnings.set(nodeId, error.message || String(error));
    }
  }
  return { diagramSource: diagramLines.join("\n"), links, warnings };
}

/** Rewrites a linked workflow-node reference while preserving its Markdown link text. */
function rewriteWorkflowNodeSpecReferences(source, workflowPath, previousId, nextId) {
  const references = parseWorkflowSpecReferences(source, workflowPath)
    .filter((reference) => reference.nodeId === previousId)
    .sort((left, right) =>
      right.lineIndex - left.lineIndex || right.columnIndex - left.columnIndex
    );
  if (!references.length) return source;
  const lines = source.split(/\r?\n/);
  for (const reference of references) {
    const line = lines[reference.lineIndex];
    const link = [...line.matchAll(
      /\[[^\]]*\]\((specux:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g
    )].find((match) => match.index === reference.columnIndex);
    if (!link) {
      throw new Error(
        `Could not update the workflow node reference on line ${reference.lineIndex + 1}.`
      );
    }
    const url = new URL(link[1]);
    url.searchParams.set("node", nextId);
    lines[reference.lineIndex] =
      line.slice(0, link.index) +
      link[0].replace(link[1], url.href) +
      line.slice(link.index + link[0].length);
  }
  return lines.join(source.includes("\r\n") ? "\r\n" : "\n");
}

/** Returns whether a project path is a Markdown behavior spec. */
function isWorkflowBehaviorSpecPath(filePath) {
  return typeof filePath === "string" &&
    (filePath.startsWith("specs/") || filePath.includes("/specs/")) &&
    filePath.toLowerCase().endsWith(".md");
}

/** Returns nodes without incoming directed edges in Mermaid source order. */
export async function getWorkflowEntryNodeIds(mermaid, source) {
  const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
  const incomingNodeIds = new Set();
  for (const edge of diagram.db.getEdges()) {
    if (edge.type === "arrow_open") continue;
    incomingNodeIds.add(edge.end);
    if (edge.type.startsWith("double_")) incomingNodeIds.add(edge.start);
  }
  return [...diagram.db.getVertices().keys()]
    .filter((nodeId) => !incomingNodeIds.has(nodeId));
}

/** Returns diagnostics for the detected workflow entry points. */
function getWorkflowEntryPointWarnings(entryNodeIds, workflowStartNodeId = null) {
  if (entryNodeIds.length === 0) {
    if (workflowStartNodeId) return [];
    return ["Workflow has no entry point; every node has an incoming directed arrow."];
  }
  if (entryNodeIds.length > 1) {
    return ["Workflow has multiple entry points; the first in source order is selected."];
  }
  return [];
}

/** Updates the workflow error location for the current editor state. */
function withWorkflowErrorLocation(filePath, source, error, token = null) {
  const message = error.message || String(error);
  if (message.startsWith(`${filePath}:`)) return error;
  const location = getWorkflowErrorLocation(filePath, source, message, token);
  return new Error(`${location}: ${message}`, { cause: error });
}

/** Maps a Mermaid parse error to its source line and column. */
function getWorkflowErrorLocation(filePath, source, message, token) {
  const explicit = message.match(/line (\d+), column (\d+)/i);
  if (explicit) return `${filePath}:${Number(explicit[1])}:${Number(explicit[2]) || 1}`;
  const parseLocation = getMermaidParseErrorLocation(message);
  if (parseLocation.line !== null) {
    return `${filePath}:${parseLocation.line}:${parseLocation.column || 1}`;
  }
  const tokenLocation = token ? findWorkflowTokenLocation(source, token) : null;
  if (!tokenLocation) return filePath;
  return `${filePath}:${tokenLocation.line}:${tokenLocation.column}`;
}

/** Extracts line and column details from a Mermaid parse error. */
function getMermaidParseErrorLocation(message) {
  const line = Number(message.match(/parse error on line (\d+)/i)?.[1]) || null;
  const caret = message.split(/\r?\n/).find((part) => /^\s*-+\^/.test(part));
  return { line, column: caret ? caret.indexOf("^") + 1 : null };
}

/** Finds the workflow token location in the current project data. */
function findWorkflowTokenLocation(source, token) {
  const lines = source.split(/\r?\n/);
  const lineIndex = lines.findIndex((part) => part.includes(token));
  if (lineIndex < 0) return null;
  return { line: lineIndex + 1, column: lines[lineIndex].indexOf(token) + 1 };
}

/** Loads, edits, validates, and saves Screen workflow diagrams. */
export class WorkflowEditor {

  /** Stores the injected collaborators and initializes the instance state. */
  constructor({ state, services }) {
    this.state = state;
    this.services = services;
    this.mermaidPromise = null;
    this.fileVersions = new Map();
    this.diagramId = 0;
    this.validationTimer = null;
    this.selectionQueue = Promise.resolve();
    this.selectionVersion = 0;
    this.specPreviewVersion = 0;
    this.activeSpecPreview = null;
    this.entryPointWarnings = [];
    this.specNodeWarnings = [];
    this.workflowTargetWarning = null;
    this.linkWarnings = new Map();
    this.selectedWorkflowEdgeId = null;
    this.addNodePending = false;
    this.pendingNodeLabelEditId = null;
    this.workflowPositions = new Map();
    this.workflowPositionsNeedReset = false;
    this.workflowSpecLinks = new Map();
    this.workflowCamera = null;
    this.workflowCameraZoom = 1;
    this.workflowSpacePressed = false;
    this.placementPicking = false;
    this.pointerGesture = null;
    this.suppressedDiagramClick = null;
    this.graphWarning = null;
    this.inlineLabelEditor = null;
    services.byId("workflow-add-node")?.addEventListener?.("click", () => {
      this.addNodePending = !this.addNodePending;
      this.renderGraphControls();
      services.byId("workflow-status").textContent = this.addNodePending
        ? "Click or drag on an empty area of the diagram to place a node."
        : "";
    });
    services.byId("workflow-delete-node")?.addEventListener?.("click", () =>
      this.deleteSelectedNode()
    );
    services.byId("workflow-delete-edge")?.addEventListener?.("click", () =>
      this.deleteSelectedEdge()
    );
    services.byId("screen-preview")?.addEventListener?.("click", (event) =>
      this.handlePlacementPickingClick(event),
      true
    );
    services.byId("workflow-diagram")?.addEventListener?.("click", (event) =>
      this.handleDiagramClick(event)
    );
    const diagram = services.byId("workflow-diagram");
    diagram?.addEventListener?.("pointerdown", (event) =>
      this.startWorkflowCanvasGesture(event), true
    );
    diagram?.addEventListener?.("pointermove", (event) =>
      this.updateWorkflowPointerGesture(event)
    );
    diagram?.addEventListener?.("pointerup", (event) =>
      this.finishWorkflowPointerGesture(event)
    );
    diagram?.addEventListener?.("pointercancel", () =>
      this.cancelWorkflowPointerGesture()
    );
    diagram?.addEventListener?.("wheel", (event) => this.zoomWorkflowCanvas(event), {
      passive: false
    });
    const documentObject = diagram?.ownerDocument;
    documentObject?.addEventListener?.("keydown", (event) =>
      this.handleWorkflowKeyDown(event), true
    );
    documentObject?.addEventListener?.("keyup", (event) =>
      this.handleWorkflowSpaceKey(event, false), true
    );
    services.byId("workflow-canvas-zoom-out")?.addEventListener?.("click", () =>
      this.zoomWorkflowCanvasBy(1.1)
    );
    services.byId("workflow-canvas-zoom-in")?.addEventListener?.("click", () =>
      this.zoomWorkflowCanvasBy(1 / 1.1)
    );
    services.byId("workflow-canvas-zoom-reset")?.addEventListener?.("click", () =>
      this.resetWorkflowCamera()
    );
    services.byId("workflow-diagram")?.addEventListener?.("dragover", (event) => {
      if (!this.isGraphEditingEnabled() ||
          !Array.from(event.dataTransfer?.types || []).includes(WORKFLOW_TARGET_DRAG_TYPE)) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = "link";
    });
    services.byId("workflow-diagram")?.addEventListener?.("drop", (event) => {
      if (!this.isGraphEditingEnabled() ||
          !Array.from(event.dataTransfer?.types || []).includes(WORKFLOW_TARGET_DRAG_TYPE)) {
        return;
      }
      const node = event.target.closest?.("g.node");
      if (!node) return;
      event.preventDefault();
      this.dropWorkflowTarget(this.getNodeId(node), event.dataTransfer.getData(
        WORKFLOW_TARGET_DRAG_TYPE
      ));
    });
    services.byId("workflow-panel-diagram")?.addEventListener?.("click", () =>
      this.setPanelMode("diagram")
    );
    services.byId("workflow-panel-source")?.addEventListener?.("click", () =>
      this.setPanelMode("source")
    );
    for (const mode of ["split", "diagram"]) {
      services.byId(`workflow-view-${mode}`)?.addEventListener?.("click", () => {
        requestAnimationFrame(() => requestAnimationFrame(() =>
          this.updateSpecLinkPositions()
        ));
      });
    }
    services.byId("workflow-spec-section-previous")?.addEventListener?.("click", () =>
      this.moveSpecReference(-1)
    );
    services.byId("workflow-spec-section-next")?.addEventListener?.("click", () =>
      this.moveSpecReference(1)
    );
    services.byId("workflow-linked-back")?.addEventListener?.("click", () =>
      services.closeWorkflowDockView?.()
    );
    services.byId("workflow-mode-exit")?.addEventListener?.("click", () =>
      Promise.resolve(services.exitWorkflowMode?.()).catch((error) =>
        services.showEditorMessage(
          "Could not exit Workflow mode",
          error.message || String(error)
        )
      )
    );
    services.byId("workflow-spec-file-select")?.addEventListener?.("change", (event) =>
      this.selectSpecFile(event.target.value)
    );
  }

  /** Gets the selected edge shared with the Details inspector. */
  get selectedWorkflowEdgeId() {
    return this.state.selectedWorkflowEdgeId || null;
  }

  /** Sets the selected edge shared with the Details inspector. */
  set selectedWorkflowEdgeId(value) {
    this.state.selectedWorkflowEdgeId = value;
  }

  /** Renders the selected editor view and refreshes its dependent preview and controls. */
  async render(filePath, screenIndex) {
    const { state, services } = this;
    const source = state.workflowSources.get(filePath);
    if (source === undefined) throw new Error(`Workflow "${filePath}" is not available.`);
    const changedWorkflow = !state.viewingWorkflow || state.activeWorkflowPath !== filePath;
    if (changedWorkflow) {
      this.setWorkflowPlacementPicking(false, false);
      this.cancelWorkflowPointerGesture();
      this.workflowPositions.clear();
      this.workflowPositionsNeedReset = false;
      this.workflowCamera = null;
      this.workflowCameraZoom = 1;
    }
    state.viewingWorkflow = true;
    state.activeWorkflowPath = filePath;
    state.workflowScreenIndex = screenIndex;
    state.activeProjectFilePath = filePath;
    if (changedWorkflow) {
      state.selectedWorkflowNodeId = null;
      this.selectedWorkflowEdgeId = null;
      this.addNodePending = false;
      this.pendingNodeLabelEditId = null;
      this.activeSpecPreview = null;
      this.updateSpecSectionNavigation();
    }
    this.activate();
    services.byId("workflow-editor-heading").textContent = filePath;
    const editor = services.byId("workflow-source");
    if (changedWorkflow) services.byId("workflow-diagram").replaceChildren();
    editor.value = source;
    editor.setAttribute("aria-label", `Mermaid source for ${filePath}`);
    editor.disabled = state.isSaving;
    editor.oninput = () => this.handleSourceInput(filePath, editor.value);
    services.byId("workflow-status").textContent = "";
    services.byId("workflow-status").classList.remove("error", "warning");
    if (!["split", "preview", "diagram"].includes(state.workflowViewMode)) {
      state.workflowViewMode = "split";
    }
    this.setViewMode(state.workflowViewMode);
    this.setPanelMode("diagram");
    await this.renderWorkflowDiagram(source, filePath, changedWorkflow);
    this.renderGraphControls();
    services.renderNavigation();
    services.renderInspector();
  }

  /** Shows graph controls only for supported, valid Screen-owned workflows. */
  renderGraphControls() {
    const { state, services } = this;
    const toolbar = services.byId("workflow-graph-toolbar");
    const addNodeButton = services.byId("workflow-add-node");
    if (!toolbar || typeof addNodeButton?.setAttribute !== "function") return;
    const panel = services.byId("workflow-editor-panel");
    const filePath = state.activeWorkflowPath;
    const source = state.workflowSources.get(filePath) || "";
    const graph = parseWorkflowGraph(source);
    const readOnly = this.isWorkflowGraphReadOnly(panel);
    toolbar.hidden = readOnly || !services.byId("workflow-source").hidden;
    this.graphWarning = !graph.editable
      ? `Visual workflow editing is unavailable: ${graph.reason} Use Source view to edit this workflow.`
      : null;
    const editable = !readOnly && graph.editable &&
      !state.invalidWorkflowFiles.has(filePath) && !state.isSaving;
    services.byId("workflow-diagram")?.classList.toggle(
      "workflow-add-node-armed", editable && this.addNodePending
    );
    this.updateGraphControlButtons(addNodeButton, editable);
    this.updateWorkflowSelectionOverlay(editable);
    this.renderWorkflowWarnings();
  }

  /** Checks whether the workflow panel is a view-only context. */
  isWorkflowGraphReadOnly(panel) {
    return !this.state.viewingWorkflow || this.state.viewingSpec ||
      panel.classList.contains("workflow-linked-readonly") ||
      panel.classList.contains("workflow-node-spec-active");
  }

  /** Updates enabled states and selection state for graph action buttons. */
  updateGraphControlButtons(addNodeButton, editable) {
    addNodeButton.disabled = !editable;
    addNodeButton.setAttribute("aria-pressed", String(this.addNodePending));
    addNodeButton.classList.toggle("active", this.addNodePending);
    this.services.byId("workflow-delete-node").disabled =
      !editable || !this.state.selectedWorkflowNodeId ||
      this.isWorkflowStartNode(this.state.selectedWorkflowNodeId);
    this.services.byId("workflow-delete-edge").disabled =
      !editable || !this.selectedWorkflowEdgeId;
  }

  /** Returns whether the active workflow can accept a graph mutation. */
  canRenderGraphEditingControls() {
    const { state, services } = this;
    if (!services.byId || !state.workflowSources?.get) return false;
    const panel = services.byId("workflow-editor-panel");
    if (!panel?.classList) return false;
    const source = state.workflowSources.get(state.activeWorkflowPath) || "";
    return !this.isWorkflowGraphReadOnly(panel) &&
      parseWorkflowGraph(source).editable;
  }

  /** Returns whether the active workflow can accept a graph mutation. */
  isGraphEditingEnabled() {
    return this.canRenderGraphEditingControls() &&
      !this.state.invalidWorkflowFiles?.has(this.state.activeWorkflowPath) &&
      !this.state.isSaving;
  }

  /** Returns whether the active workflow description can be changed. */
  canEditWorkflowDescription() {
    const { state, services } = this;
    if (!state.viewingWorkflow || state.viewingSpec || state.isSaving) return false;
    const panel = services.byId("workflow-editor-panel");
    return Boolean(panel?.classList && !this.isWorkflowGraphReadOnly(panel));
  }

  /** Updates only the workflow header description through the source save pipeline. */
  updateWorkflowDescription(description) {
    if (!this.canEditWorkflowDescription()) return false;
    const filePath = this.state.activeWorkflowPath;
    const source = this.state.workflowSources.get(filePath) || "";
    let updatedSource;
    try {
      updatedSource = replaceWorkflowHeaderDescription(source, description);
    } catch (error) {
      this.services.showEditorMessage?.(
        "Could not update workflow description",
        error.message || String(error)
      );
      return false;
    }
    if (updatedSource === source) return false;
    const sourceEditor = this.services.byId("workflow-source");
    if (sourceEditor) sourceEditor.value = updatedSource;
    this.handleSourceInput(filePath, updatedSource, {
      coalesce: false,
      immediate: true,
      skipSyntaxValidation: true,
      specLinks: this.workflowSpecLinks.get(filePath)
    });
    this.services.renderInspector?.();
    return true;
  }

  /** Commits one graph model mutation through existing validation and persistence. */
  applyGraphEdit(graph) {
    syncWorkflowRootClass(graph);
    const source = serializeWorkflowGraph(graph);
    const filePath = this.state.activeWorkflowPath;
    if (source === this.state.workflowSources.get(filePath)) return false;
    const graphStartNodeId = this.getWorkflowStartNodeId(source);
    const { links } = parseWorkflowClickDirectives(source);
    const targetError = graphStartNodeId && this.getStartNodeScreenError(
      graphStartNodeId,
      links.get(graphStartNodeId),
      filePath,
      graphStartNodeId
    );
    if (targetError) {
      this.showGraphWarning(targetError);
      return false;
    }
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    for (const nodeId of this.workflowPositions.keys()) {
      if (!nodeIds.has(nodeId)) this.workflowPositions.delete(nodeId);
    }
    this.state.selectedWorkflowNodeId = graph.nodes.some((node) =>
      node.id === this.state.selectedWorkflowNodeId
    ) ? this.state.selectedWorkflowNodeId : null;
    this.selectedWorkflowEdgeId = graph.edges.some((edge) =>
      edge.id === this.selectedWorkflowEdgeId
    ) ? this.selectedWorkflowEdgeId : null;
    const editor = this.services.byId("workflow-source");
    editor.value = source;
    this.handleSourceInput(filePath, source, {
      coalesce: false,
      immediate: true,
      skipSyntaxValidation: true,
      specLinks: this.workflowSpecLinks.get(filePath)
    });
    this.renderGraphControls();
    this.services.renderInspector?.();
    return true;
  }

  /** Handles a click fallback for Add node when no pointer gesture is active. */
  handleDiagramClick(event) {
    if (event.target.closest?.(
      "g.node, .flowchart-link, .workflow-edge-hit-target, .edgeLabel, input, button, textarea, select, [contenteditable=true]"
    )) return;
    if (this.consumeSuppressedDiagramClick(event)) return;
    if (this.pointerGesture) return;
    if (this.addNodePending) {
      if (!this.isGraphEditingEnabled()) return;
      this.addWorkflowNodeAt(this.getDiagramPoint(event));
      return;
    }
    if (this.state.viewingWorkflow) this.clearWorkflowSelection();
  }

  /** Clears node and edge selection and refreshes the workflow inspector. */
  clearWorkflowSelection() {
    const diagram = this.services.byId("workflow-diagram");
    diagram?.querySelectorAll?.("g.node.selected").forEach((node) => {
      node.classList.remove("selected");
      this.setNodeSelectionHighlight(node, false);
    });
    diagram?.querySelectorAll?.(".workflow-edge-selected")
      .forEach((edge) => edge.classList.remove("workflow-edge-selected"));
    const hadSelection = Boolean(
      this.state.selectedWorkflowNodeId ||
      this.selectedWorkflowEdgeId ||
      this.workflowTargetWarning
    );
    this.setWorkflowPlacementPicking(false, false);
    this.state.selectedWorkflowNodeId = null;
    this.selectedWorkflowEdgeId = null;
    this.workflowTargetWarning = null;
    this.updateWorkflowSelectionOverlay(false);
    if (!hadSelection) return false;
    this.selectionVersion = (this.selectionVersion || 0) + 1;
    this.renderGraphControls();
    this.renderWorkflowWarnings();
    this.services.renderInspector?.();
    return true;
  }

  /** Ignores the click retargeted to the diagram after a captured pointer gesture. */
  suppressNextDiagramClick(event) {
    const suppression = {
      x: Number.isFinite(event?.clientX) ? event.clientX : null,
      y: Number.isFinite(event?.clientY) ? event.clientY : null
    };
    this.suppressedDiagramClick = suppression;
    setTimeout(() => {
      if (this.suppressedDiagramClick === suppression) {
        this.suppressedDiagramClick = null;
      }
    }, 100);
  }

  /** Consumes only the click associated with the latest captured pointer gesture. */
  consumeSuppressedDiagramClick(event) {
    const suppression = this.suppressedDiagramClick;
    if (!suppression) return false;
    this.suppressedDiagramClick = null;
    const { x, y } = suppression;
    if (!Number.isFinite(x) || !Number.isFinite(y) ||
        !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) {
      return true;
    }
    return Math.abs(event.clientX - x) <= 2 && Math.abs(event.clientY - y) <= 2;
  }

  /** Adds a workflow node at the supplied diagram coordinates. */
  addWorkflowNodeAt(position) {
    if (!this.addNodePending || !this.isGraphEditingEnabled()) return;
    const graph = parseWorkflowGraph(
      this.state.workflowSources.get(this.state.activeWorkflowPath) || ""
    );
    const node = addWorkflowNode(graph);
    this.setWorkflowPlacementPicking(false, false);
    if (position) this.workflowPositions.set(node.id, position);
    this.state.selectedWorkflowNodeId = node.id;
    this.selectedWorkflowEdgeId = null;
    this.addNodePending = false;
    this.pendingNodeLabelEditId = node.id;
    this.applyGraphEdit(graph);
  }

  /** Removes the selected node and its edges without deleting its node spec. */
  deleteSelectedNode() {
    if (!this.isGraphEditingEnabled() || !this.state.selectedWorkflowNodeId ||
      this.isWorkflowStartNode(this.state.selectedWorkflowNodeId)) return;
    const graph = parseWorkflowGraph(
      this.state.workflowSources.get(this.state.activeWorkflowPath) || ""
    );
    removeWorkflowNode(graph, this.state.selectedWorkflowNodeId);
    this.setWorkflowPlacementPicking(false, false);
    this.workflowPositions.delete(this.state.selectedWorkflowNodeId);
    this.state.selectedWorkflowNodeId = null;
    this.selectedWorkflowEdgeId = null;
    this.applyGraphEdit(graph);
  }

  /** Removes only the selected edge. */
  deleteSelectedEdge() {
    if (!this.isGraphEditingEnabled() || !this.selectedWorkflowEdgeId) return;
    const graph = parseWorkflowGraph(
      this.state.workflowSources.get(this.state.activeWorkflowPath) || ""
    );
    removeWorkflowEdge(graph, this.selectedWorkflowEdgeId);
    this.selectedWorkflowEdgeId = null;
    this.applyGraphEdit(graph);
  }

  /** Selects one edge and refreshes graph controls. */
  selectWorkflowEdge(edgeId, element) {
    this.setWorkflowPlacementPicking(false, false);
    const diagram = this.services.byId("workflow-diagram");
    diagram.querySelectorAll("g.node.selected").forEach((node) => {
      node.classList.remove("selected");
      this.setNodeSelectionHighlight(node, false);
    });
    this.state.selectedWorkflowNodeId = null;
    this.workflowTargetWarning = null;
    this.selectionVersion += 1;
    this.selectedWorkflowEdgeId = edgeId;
    diagram.querySelectorAll(".workflow-edge-selected")
      .forEach((edge) => edge.classList.remove("workflow-edge-selected"));
    element.classList.add("workflow-edge-selected");
    this.updateWorkflowSelectionOverlay(false);
    this.renderGraphControls();
    this.services.renderInspector?.();
  }

  /** Updates one edge label through the graph source and persistence pipeline. */
  updateWorkflowEdgeLabel(edgeId, label) {
    if (!this.isGraphEditingEnabled()) return false;
    const normalizedLabel = String(label).trim();
    if (normalizedLabel.includes("|")) {
      this.showGraphWarning("Edge labels cannot contain the | character.");
      return false;
    }
    const graph = parseWorkflowGraph(
      this.state.workflowSources.get(this.state.activeWorkflowPath) || ""
    );
    const edge = graph.edges.find((candidate) => candidate.id === edgeId);
    if (!edge || edge.label === normalizedLabel) return false;
    edge.label = normalizedLabel;
    return this.applyGraphEdit(graph);
  }

  /** Creates a directed edge from a dropped source-node handle. */
  connectWorkflowNodes(sourceId, targetId) {
    if (!this.isGraphEditingEnabled() || sourceId === targetId) return;
    try {
      const graph = parseWorkflowGraph(
        this.state.workflowSources.get(this.state.activeWorkflowPath) || ""
      );
      addWorkflowEdge(graph, sourceId, targetId);
      this.selectedWorkflowEdgeId = graph.edges.at(-1)?.id || null;
      this.applyGraphEdit(graph);
    } catch (error) {
      this.showGraphWarning(error.message || String(error));
    }
  }

  /** Attaches a dropped Screen/state/placement target to a workflow node. */
  dropWorkflowTarget(nodeId, serializedTarget) {
    if (!this.isGraphEditingEnabled()) return;
    try {
      const incoming = this.parseDroppedWorkflowTarget(serializedTarget);
      const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
      const graph = parseWorkflowGraph(source);
      const { links, warnings } = parseWorkflowClickDirectives(source);
      if (warnings.has(nodeId)) throw new Error(warnings.get(nodeId));
      const target = mergeWorkflowTarget(links.get(nodeId) || null, incoming);
      const startNodeError = this.getStartNodeScreenError(nodeId, target);
      if (startNodeError) throw new Error(startNodeError);
      setWorkflowNodeTarget(graph, nodeId, target);
      this.workflowTargetWarning = null;
      this.applyGraphEdit(graph);
    } catch (error) {
      this.showGraphWarning(error.message || String(error));
    }
  }

  /** Parses and validates a Screen, state, or placement drag payload. */
  parseDroppedWorkflowTarget(serializedTarget) {
    const incoming = JSON.parse(serializedTarget);
    const validKind = ["screen", "state", "placement"].includes(incoming.kind);
    const validPlacement = incoming.kind !== "placement" ||
      typeof incoming.placementId === "string";
    if (typeof incoming.screenId !== "string" || !validKind || !validPlacement) {
      throw new Error("The dropped Screen target is invalid.");
    }
    const validScreenId = /^[a-z][a-z0-9-]*$/.test(incoming.screenId);
    const validStateId = !incoming.stateId ||
      /^[a-z][a-z0-9-]*$/.test(incoming.stateId);
    const validPlacementId = !incoming.placementId ||
      /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/.test(incoming.placementId);
    if (!validScreenId || !validStateId || !validPlacementId) {
      throw new Error("The dropped Screen target contains an invalid Screen, state, or placement ID.");
    }
    return incoming;
  }

  /** Removes one selected placement while preserving the node's Screen and state. */
  removeSelectedPlacementTarget(placementId) {
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    const { links } = parseWorkflowClickDirectives(source);
    const target = links.get(this.state.selectedWorkflowNodeId);
    if (!target) return;
    this.updateSelectedNodeTarget(
      removeWorkflowPlacementTarget(target, placementId)
    );
  }

  /** Reports whether the linked Screen preview is accepting placement picks. */
  isWorkflowPlacementPicking() {
    return this.placementPicking;
  }

  /** Toggles placement picking for the selected workflow node. */
  toggleWorkflowPlacementPicking() {
    return this.setWorkflowPlacementPicking(!this.placementPicking);
  }

  /** Enables or disables placement picking and updates the linked Screen preview. */
  setWorkflowPlacementPicking(enabled, renderInspector = true) {
    const nodeId = this.state.selectedWorkflowNodeId;
    let target = null;
    if (enabled && nodeId && this.isGraphEditingEnabled()) {
      const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
      target = parseWorkflowClickDirectives(source).links.get(nodeId) || null;
    }
    const active = Boolean(enabled && target);
    if (active === this.placementPicking) return active;
    this.placementPicking = active;
    this.services.byId("screen-preview")?.classList?.toggle(
      "workflow-placement-picking",
      active
    );
    if (renderInspector) this.services.renderInspector?.();
    return active;
  }

  /** Adds the placement under the pointer to the selected node's target. */
  handlePlacementPickingClick(event) {
    if (!this.placementPicking) return;
    if (event.button !== 0) return;
    const frame = findWorkflowPlacementFrame(event);
    if (!frame) return;
    event.preventDefault();
    event.stopPropagation();

    const screen = this.state.screens?.[this.state.activeScreenIndex];
    let placementPath;
    try {
      placementPath = JSON.parse(frame.dataset.instancePath || "[]");
    } catch (error) {
      this.showGraphWarning(error.message || String(error));
      return;
    }
    if (!screen) {
      this.showGraphWarning("The selected Screen placement is no longer available.");
      return;
    }
    const placementIds = getScreenPlacementIdPath(
      screen.data?.materials || [],
      placementPath
    );
    if (!placementIds?.length) {
      this.showGraphWarning("The selected Screen placement is no longer available.");
      return;
    }
    const added = this.addSelectedPlacementTarget(screen.id, placementIds.join("."));
    this.finishPlacementPickingAfterAdd(added);
  }

  /** Exits placement picking after a successful preview selection. */
  finishPlacementPickingAfterAdd(added) {
    if (added) this.setWorkflowPlacementPicking(false);
  }

  /** Adds one linked-Screen placement to the selected workflow node. */
  addSelectedPlacementTarget(screenId, placementId) {
    if (!this.isGraphEditingEnabled() || !this.state.selectedWorkflowNodeId) return false;
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    const { links, warnings } = parseWorkflowClickDirectives(source);
    const nodeId = this.state.selectedWorkflowNodeId;
    if (warnings.has(nodeId)) {
      this.showGraphWarning(warnings.get(nodeId));
      return false;
    }
    const target = links.get(nodeId);
    if (!target) {
      this.showGraphWarning("Choose a Screen for this workflow node before adding placements.");
      return false;
    }
    if (target.screenId !== screenId) {
      this.showGraphWarning("Placements must come from the Screen linked to this workflow node.");
      return false;
    }
    if (target.placementIds?.includes(placementId)) return false;
    const merged = mergeWorkflowTarget(target, {
      screenId,
      stateId: target.stateId,
      placementId
    });
    this.updateSelectedNodeTarget(merged);
    return true;
  }

  /** Replaces or removes the selected node's complete Screen target. */
  updateSelectedNodeTarget(target) {
    if (!this.isGraphEditingEnabled() || !this.state.selectedWorkflowNodeId) return;
    const nodeId = this.state.selectedWorkflowNodeId;
    if (!target) this.setWorkflowPlacementPicking(false, false);
    const startNodeError = this.getStartNodeScreenError(nodeId, target);
    if (startNodeError) {
      this.showGraphWarning(startNodeError);
      return;
    }
    const graph = parseWorkflowGraph(
      this.state.workflowSources.get(this.state.activeWorkflowPath) || ""
    );
    setWorkflowNodeTarget(graph, nodeId, target);
    if (!this.applyGraphEdit(graph)) return;
    return this.selectNode(nodeId, target);
  }

  /** Changes a node's Screen and clears target details that belong to its old Screen. */
  updateSelectedWorkflowNodeScreen(screenId) {
    if (!this.isGraphEditingEnabled() || !this.state.selectedWorkflowNodeId) return;
    this.setWorkflowPlacementPicking(false, false);
    if (!screenId) {
      this.updateSelectedNodeTarget(null);
      return;
    }
    this.updateSelectedNodeTarget({
      screenId,
      stateId: "default",
      placementIds: []
    });
  }

  /** Changes a node's Screen State while preserving its existing placement targets. */
  updateSelectedWorkflowNodeState(stateId) {
    if (!this.isGraphEditingEnabled() || !this.state.selectedWorkflowNodeId) return;
    this.setWorkflowPlacementPicking(false, false);
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    const { links, warnings } = parseWorkflowClickDirectives(source);
    const nodeId = this.state.selectedWorkflowNodeId;
    if (warnings.has(nodeId)) {
      this.showGraphWarning(warnings.get(nodeId));
      return;
    }
    const target = links.get(nodeId);
    if (!target) return;
    this.updateSelectedNodeTarget({ ...target, stateId: stateId || "default" });
  }

  /** Applies a label-derived ID and migrates the node's related project references. */
  updateSelectedWorkflowNodeLabel(label) {
    const nodeId = this.state.selectedWorkflowNodeId;
    if (!nodeId) return false;
    return this.updateWorkflowNodeLabel(nodeId, label);
  }

  /** Renames one workflow node and keeps its graph and behavior specs connected. */
  async updateWorkflowNodeLabel(nodeId, label) {
    if (!this.isGraphEditingEnabled()) return false;
    const normalizedLabel = String(label).trim();
    if (!normalizedLabel) {
      this.showGraphWarning("Workflow node labels cannot be empty.");
      return false;
    }
    const workflowPath = this.state.activeWorkflowPath;
    const source = this.state.workflowSources.get(workflowPath) || "";
    const graph = parseWorkflowGraph(source);
    const rename = renameWorkflowNode(graph, nodeId, normalizedLabel);
    if (!rename) return false;

    try {
      const specRename = await this.prepareWorkflowNodeSpecRename(
        workflowPath,
        rename.previousId,
        rename.node.id
      );
      return this.commitWorkflowNodeRename(
        graph,
        workflowPath,
        rename,
        specRename
      );
    } catch (error) {
      this.showGraphWarning(error.message || String(error));
      return false;
    }
  }

  /** Commits the graph rename and its spec changes as one project edit. */
  commitWorkflowNodeRename(graph, workflowPath, rename, specRename) {
    this.services.beginEditTransaction?.();
    try {
      this.applyWorkflowNodeSpecRename(specRename);
      this.rekeyWorkflowNodeEditorState(rename);
      if (rename.previousId !== rename.node.id) {
        this.workflowSpecLinks.delete(workflowPath);
      }
      this.applyGraphEdit(graph);
      return true;
    } catch (error) {
      this.showGraphWarning(error.message || String(error));
      return false;
    } finally {
      this.services.endEditTransaction?.();
    }
  }

  /** Carries transient selection and position state across a node ID change. */
  rekeyWorkflowNodeEditorState(rename) {
    if (this.state.selectedWorkflowNodeId === rename.previousId) {
      this.state.selectedWorkflowNodeId = rename.node.id;
    }
    if (this.pendingNodeLabelEditId === rename.previousId) {
      this.pendingNodeLabelEditId = rename.node.id;
    }
    if (!this.workflowPositions.has(rename.previousId)) return;
    const position = this.workflowPositions.get(rename.previousId);
    this.workflowPositions.delete(rename.previousId);
    this.workflowPositions.set(rename.node.id, position);
  }

  /** Prepares all spec reference updates and checks the destination spec path. */
  async prepareWorkflowNodeSpecRename(workflowPath, previousId, nextId) {
    const updates = await this.collectWorkflowNodeSpecUpdates(
      workflowPath,
      previousId,
      nextId
    );
    const { previousSpecPath, nextSpecPath } =
      this.getWorkflowNodeSpecPaths(workflowPath, previousId, nextId);
    const move = await this.prepareWorkflowNodeSpecMove(
      workflowPath,
      previousId,
      nextId,
      previousSpecPath,
      nextSpecPath,
      updates
    );
    return {
      updates,
      previousId,
      nextId,
      previousSpecPath,
      nextSpecPath,
      ...move
    };
  }

  /** Loads project behavior specs and collects references to the renamed node. */
  async collectWorkflowNodeSpecUpdates(workflowPath, previousId, nextId) {
    const { state, services } = this;
    const updates = new Map();
    const specPaths = new Set(state.specSources?.keys() || []);
    for (const filePath of state.projectFilePaths) {
      if (isWorkflowBehaviorSpecPath(filePath)) specPaths.add(filePath);
    }
    for (const filePath of state.createdSpecDrafts?.keys() || []) {
      specPaths.add(filePath);
    }
    for (const filePath of specPaths) {
      const source = state.specSources.get(filePath) ??
        await services.loadText(filePath);
      const updated = rewriteWorkflowNodeSpecReferences(
        source,
        workflowPath,
        previousId,
        nextId
      );
      if (updated !== source) updates.set(filePath, updated);
    }
    return updates;
  }

  /** Resolves the deterministic behavior-spec paths for a workflow node. */
  getWorkflowNodeSpecPaths(workflowPath, previousId, nextId) {
    const { state, services } = this;
    const screen = state.screens[state.workflowScreenIndex];
    if (!screen) throw new Error("The workflow's owning Screen is unavailable.");
    return {
      previousSpecPath: services.validation.getWorkflowNodeSpecPath(
        screen.id,
        workflowPath,
        previousId
      ),
      nextSpecPath: services.validation.getWorkflowNodeSpecPath(
        screen.id,
        workflowPath,
        nextId
      )
    };
  }

  /** Loads and validates an associated behavior spec before a node ID changes. */
  async prepareWorkflowNodeSpecMove(
    workflowPath,
    previousId,
    nextId,
    previousSpecPath,
    nextSpecPath,
    updates
  ) {
    const { state, services } = this;
    const nodeSpecDraft = state.createdSpecDrafts?.get(previousSpecPath);
    const movesNodeSpec = previousId !== nextId &&
      this.hasWorkflowNodeSpec(previousSpecPath, nodeSpecDraft);
    if (!movesNodeSpec) return { movesNodeSpec: false };

    this.ensureWorkflowNodeSpecDestinationAvailable(previousSpecPath, nextSpecPath);
    const nodeSpecSource = state.specSources.get(previousSpecPath) ??
      await services.loadText(previousSpecPath);
    updates.set(
      previousSpecPath,
      rewriteWorkflowNodeSpecReferences(
        nodeSpecSource,
        workflowPath,
        previousId,
        nextId
      )
    );
    return { movesNodeSpec: true, nodeSpecSource };
  }

  /** Checks whether the project currently contains the node's behavior spec. */
  hasWorkflowNodeSpec(filePath, draft) {
    const { state } = this;
    return state.projectFilePaths.includes(filePath) ||
      state.specSources?.has(filePath) ||
      state.createdSpecFiles?.has(filePath) ||
      Boolean(draft);
  }

  /** Rejects a node rename when the destination behavior spec already exists. */
  ensureWorkflowNodeSpecDestinationAvailable(previousSpecPath, nextSpecPath) {
    const { state } = this;
    const destinationExists = state.projectFilePaths.includes(nextSpecPath) ||
      state.specSources?.has(nextSpecPath) ||
      state.createdSpecDrafts?.has(nextSpecPath) ||
      state.createdSpecFiles?.has(nextSpecPath);
    if (previousSpecPath !== nextSpecPath && destinationExists) {
      throw new Error(
        `Cannot rename this node because its behavior spec destination "${nextSpecPath}" already exists.`
      );
    }
  }

  /** Applies prepared spec-reference updates and moves an associated node spec. */
  applyWorkflowNodeSpecRename(plan) {
    const { state, services } = this;
    for (const [filePath, source] of plan.updates) {
      state.specSources.set(filePath, source);
    }
    if (plan.movesNodeSpec) {
      const source = plan.updates.get(plan.previousSpecPath) ?? plan.nodeSpecSource;
      state.specSources.delete(plan.previousSpecPath);
      state.specSources.set(plan.nextSpecPath, source);
      state.projectFilePaths = state.projectFilePaths
        .filter((filePath) => filePath !== plan.previousSpecPath);
      if (!state.projectFilePaths.includes(plan.nextSpecPath)) {
        state.projectFilePaths.push(plan.nextSpecPath);
      }
      const draft = state.createdSpecDrafts?.get(plan.previousSpecPath);
      if (draft) {
        state.createdSpecDrafts.delete(plan.previousSpecPath);
        state.createdSpecDrafts.set(plan.nextSpecPath, {
          ...draft,
          nodeId: plan.nextId,
          initialContent: rewriteWorkflowNodeSpecReferences(
            draft.initialContent,
            this.state.activeWorkflowPath,
            plan.previousId,
            plan.nextId
          )
        });
      }
      state.createdSpecFiles?.delete(plan.previousSpecPath);
      state.createdSpecFiles?.add(plan.nextSpecPath);
      services.markDeleted(plan.previousSpecPath);
      services.markEdited(plan.nextSpecPath);
    }
    for (const filePath of plan.updates.keys()) {
      if (plan.movesNodeSpec && filePath === plan.previousSpecPath) continue;
      services.markEdited(filePath);
    }
    services.renderNavigation();
  }

  /** Shows a rejected target or graph operation without modifying source. */
  showGraphWarning(message) {
    this.workflowTargetWarning = message;
    this.renderWorkflowWarnings();
  }

  /** Renders the selected workflow and reports rendering or entry-point status. */
  async renderWorkflowDiagram(source, filePath, selectInitial) {
    let links = new Map();
    try {
      links = await this.renderDiagram(
        source,
        this.nextFileVersion(filePath),
        filePath
      ) || links;
      if (selectInitial) await this.selectInitialWorkflowNode(links, source);
    } catch (error) {
      const status = this.services.byId("workflow-status");
      const message = error.message || String(error);
      this.state.invalidWorkflowFiles.set(filePath, message);
      status.textContent = message;
      status.classList.add("error");
      this.renderGraphControls();
      this.services.renderInspector?.();
    }
    return links;
  }

  /** Selects the initial workflow node and updates the related editor state. */
  async selectInitialWorkflowNode(
    links, source, selectInitial = true, supportedGraph = null
  ) {
    const { state, services } = this;
    const { diagramSource } = this.parseDiagramLinks(source, state.activeWorkflowPath);
    const entryNodeIds = supportedGraph
      ? this.getSupportedGraphEntryNodeIds(supportedGraph)
      : await getWorkflowEntryNodeIds(await this.getMermaid(), diagramSource);
    const workflowStartNodeId = supportedGraph
      ? supportedGraph.nodes[0]?.id || null
      : this.getWorkflowStartNodeId(diagramSource);
    const nodes = [...services.byId("workflow-diagram").querySelectorAll("g.node")];
    const warnings = getWorkflowEntryPointWarnings(entryNodeIds, workflowStartNodeId);
    const selectionNodeIds = entryNodeIds.length === 0 && workflowStartNodeId
      ? [workflowStartNodeId]
      : entryNodeIds;
    if (selectInitial) await this.selectWorkflowEntryNode(selectionNodeIds, links, nodes);
    this.updateWorkflowEntryPointStatus(warnings);
  }

  /** Finds entry points directly from the supported graph without reparsing Mermaid. */
  getSupportedGraphEntryNodeIds(graph) {
    if (!graph.editable) throw new Error("Cannot inspect entry points for an unsupported workflow.");
    const incoming = new Set(graph.edges.map((edge) => edge.target));
    return graph.nodes
      .filter((node) => !incoming.has(node.id))
      .map((node) => node.id);
  }

  /** Returns the first node mentioned in source, designated as the Workflow start. */
  getWorkflowStartNodeId(source = this.state.workflowSources.get(
    this.state.activeWorkflowPath
  ) || "") {
    const graph = parseWorkflowGraph(source);
    return graph.editable ? graph.nodes[0]?.id || null : null;
  }

  /** Returns the Screen that owns a Screen-owned workflow file. */
  getWorkflowOwnerScreenId(filePath = this.state.activeWorkflowPath) {
    return (this.state.screens || []).find((screen) =>
      filePath?.startsWith(`screens/${screen.id}/workflows/`)
    )?.id || null;
  }

  /** Reports when a workflow start node targets a different Screen than its owner. */
  getStartNodeScreenError(
    nodeId,
    target,
    filePath = this.state.activeWorkflowPath,
    startNodeId = this.getWorkflowStartNodeId()
  ) {
    const ownerScreenId = this.getWorkflowOwnerScreenId(filePath);
    if (!ownerScreenId || !target || nodeId !== startNodeId) return null;
    if (target.screenId === ownerScreenId) return null;
    return `Workflow start node "${nodeId}" must target its owning Screen "${ownerScreenId}".`;
  }

  /** Returns whether the node is the active workflow's first entry point. */
  isWorkflowStartNode(nodeId) {
    return nodeId === this.getWorkflowStartNodeId();
  }

  /** Applies the first valid Mermaid entry node as the initial selection. */
  async selectWorkflowEntryNode(entryNodeIds, links, nodes) {
    if (entryNodeIds.length === 0) {
      for (const node of nodes) {
        node.classList.remove("selected");
        this.setNodeSelectionHighlight(node, false);
      }
      this.state.selectedWorkflowNodeId = null;
      this.workflowTargetWarning = null;
      return;
    }
    const nodeId = entryNodeIds[0];
    const entryNode = nodes.find((node) => this.getNodeId(node) === nodeId);
    if (!entryNode) return;
    const linkWarning = this.linkWarnings.get(nodeId);
    if (linkWarning) {
      entryNode.classList.add("selected");
      this.setNodeSelectionHighlight(entryNode, true);
      this.state.selectedWorkflowNodeId = nodeId;
      this.workflowTargetWarning = linkWarning;
      return;
    }
    if (links.has(nodeId)) {
      await this.selectNode(nodeId, links.get(nodeId));
      return;
    }
    entryNode.classList.add("selected");
    this.setNodeSelectionHighlight(entryNode, true);
    this.state.selectedWorkflowNodeId = nodeId;
    this.workflowTargetWarning = `Workflow entry point "${nodeId}" has no SpecUX link.`;
  }

  /** Updates workflow entry-point diagnostics without replacing selection errors. */
  updateWorkflowEntryPointStatus(warnings) {
    this.entryPointWarnings = warnings;
    this.renderWorkflowWarnings();
  }

  /** Renders structural and selected-node warnings in the workflow status area. */
  renderWorkflowWarnings() {
    const status = this.services.byId("workflow-status");
    if (status.classList?.contains?.("error")) return;
    const warnings = [
      ...this.entryPointWarnings,
      ...this.specNodeWarnings,
      this.workflowTargetWarning,
      this.graphWarning
    ]
      .filter(Boolean);
    if (warnings.length) {
      status.textContent = warnings.join(" ");
      status.classList.add("warning");
    } else if (this.state.invalidWorkflowFiles.get(this.state.activeWorkflowPath) ===
        "Validating Mermaid...") {
      status.textContent = "Validating Mermaid...";
      status.classList.remove("error", "warning");
    } else if (!status.classList.contains("error")) {
      status.textContent = "";
      status.classList.remove("warning");
    }
  }

  /** Creates and opens a new workflow owned by the active Screen. */
  async createForScreen() {
    const { state, services } = this;
    const screenIndex = state.activeScreenIndex;
    const screen = state.screens[screenIndex];
    if (!screen) throw new Error("Select a Screen before creating a workflow.");

    const enteredName = services.prompt("Name for the new workflow:", "New workflow");
    if (enteredName === null) return null;
    const name = enteredName.trim();
    const normalizedName = name.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (!normalizedName) {
      services.showEditorMessage("Workflow name required", "Enter a name before creating a workflow.");
      return null;
    }

    const baseId = /^[a-z]/.test(normalizedName)
      ? normalizedName
      : `workflow-${normalizedName}`;
    let filePath;
    for (let suffix = 1; ; suffix += 1) {
      const id = suffix === 1 ? baseId : `${baseId}-${suffix}`;
      filePath = `screens/${screen.id}/workflows/${id}.mmd`;
      services.validation.validateWorkflowPath(filePath);
      if (!(await this.workflowPathExists(filePath))) break;
    }

    const source = 'flowchart TD\n  start["Start"]\n';
    state.workflowSources.set(filePath, source);
    state.createdWorkflowFiles.add(filePath);
    services.projectFileTree.expandPath(filePath);
    services.markEdited(filePath);
    services.renderNavigation();
    await services.renderWorkflowEditor(filePath, screenIndex);
    return filePath;
  }

  /** Checks local project state and the server before choosing a workflow path. */
  async workflowPathExists(filePath) {
    const { state, services } = this;
    if (state.workflowSources.has(filePath) || state.projectFilePaths.includes(filePath)) {
      return true;
    }
    const response = await services.fetcher(services.safeProjectUrl(filePath));
    if (response.status === 404) return false;
    if (!response.ok) {
      throw new Error(`Could not check workflow file "${filePath}" (HTTP ${response.status}).`);
    }
    return true;
  }

  /** Deletes one Screen-owned workflow after confirming any pending edits. */
  async deleteWorkflow(filePath) {
    const { state, services } = this;
    const ownerScreen = state.screens.find((screen) =>
      filePath.startsWith(`screens/${screen.id}/workflows/`)
    );
    if (!ownerScreen || !state.workflowSources.has(filePath)) {
      throw new Error(`Workflow "${filePath}" is not available in this project.`);
    }

    const isNew = state.createdWorkflowFiles.has(filePath);
    const hasPendingEdits = state.dirtyFiles.has(filePath);
    const message = hasPendingEdits
      ? `Delete workflow "${filePath}" and its unsaved changes? This can be undone.`
      : `Delete workflow "${filePath}"? This can be undone.`;
    if (!services.confirm(message)) return false;

    state.workflowSources.delete(filePath);
    state.invalidWorkflowFiles.delete(filePath);
    state.createdWorkflowFiles.delete(filePath);
    state.projectFilePaths = state.projectFilePaths.filter((path) => path !== filePath);
    services.markDeleted(filePath);
    if (state.activeWorkflowPath === filePath) {
      this.cancelWorkflowPointerGesture();
      state.viewingWorkflow = false;
      state.activeWorkflowPath = null;
      this.workflowPositions.clear();
      this.workflowPositionsNeedReset = false;
      services.returnToScreen?.();
    }
    services.updateSaveControls();
    services.renderNavigation();
    services.renderInspector();
    return true;
  }

  /** Activates the selected editor mode and updates the related controls. */
  activate() {
    this.state.viewingWorkflow = true;
    this.services.byId("main").classList.add("workflow-editing");
    this.services.byId("workflow-editor-panel").hidden = false;
  }

  /** Clears workflow-specific selection and preview state when leaving the workflow view. */
  deactivate() {
    this.cancelWorkflowPointerGesture();
    this.state.viewingWorkflow = false;
    this.state.activeWorkflowPath = null;
    this.workflowPositions.clear();
    this.workflowPositionsNeedReset = false;
    this.closeWorkflowNodeSpecPreview();
    this.activeSpecPreview = null;
    this.updateSpecLinkSelection();
    this.updateSpecSectionNavigation();
    this.clearLinkedWorkflowPreview();
    this.clearSpecReferencePreview();
    this.services.byId("main").classList.remove("workflow-editing");
    this.services.byId("workflow-editor-panel").hidden = true;
    this.services.byId("workflow-source").oninput = null;
    this.renderGraphControls();
  }

  /** Shows the spec reference preview for the current editor state. */
  async showSpecReferencePreview(reference, specPath) {
    const { services } = this;
    this.clearSpecReferencePreview();
    const preview = services.byId("spec-workflow-preview");
    const node = await this.renderSpecWorkflowGraph(reference, specPath, preview);
    if (!node) return;
    preview.hidden = false;
    preview.setAttribute(
      "aria-label",
      `Workflow preview for "${specPath}", focused on node "${reference.nodeId}"`
    );
    services.byId("main").classList.add("spec-workflow-preview-active");
    services.byId("spec-view-heading").textContent = `Workflow: ${reference.workflowPath}`;
  }

  /** Shows a linked, read-only Workflow in the Spec mode dock. */
  async showLinkedWorkflowPreview(reference, specPath) {
    const { services } = this;
    this.clearLinkedWorkflowPreview();
    const main = services.byId("main");
    const panel = services.byId("workflow-editor-panel");
    const diagram = services.byId("workflow-diagram");
    main.classList.add("spec-linked-workflow-active");
    panel.classList.add("workflow-linked-readonly");
    panel.hidden = false;
    services.byId("spec-editor-panel").hidden = true;
    services.byId("workflow-editor-heading").textContent =
      `Workflow: ${reference.workflowPath}`;
    services.byId("workflow-linked-back").textContent = "Back to Spec";
    services.byId("workflow-source").hidden = true;
    this.renderGraphControls();
    services.byId("workflow-linked-back").hidden = false;
    diagram.hidden = false;
    const node = await this.renderSpecWorkflowGraph(reference, specPath, diagram);
    diagram.setAttribute(
      "aria-label",
      reference.nodeId
        ? `Read-only workflow preview for "${specPath}", focused on node "${reference.nodeId}"`
        : `Read-only workflow preview for "${specPath}"`
    );
    if (!node) return;
  }

  /** Renders the selected node of a Spec-linked Workflow without enabling navigation. */
  async renderSpecWorkflowGraph(reference, specPath, preview) {
    const { state, services } = this;
    const source = state.workflowSources.get(reference.workflowPath);
    if (source === undefined) {
      throw new Error(`Workflow "${reference.workflowPath}" is not available.`);
    }
    const version = ++this.specPreviewVersion;
    const renderData = await this.getSpecWorkflowRenderData(source, reference, version);
    if (!renderData) return null;
    preview.innerHTML = renderData.svg;
    const nodes = [...preview.querySelectorAll("g.node")];
    const node = reference.nodeId
      ? nodes.find((entry) => this.getNodeId(entry) === reference.nodeId)
      : null;
    if (reference.nodeId && !node) {
      throw new Error(
        `Workflow link refers to unknown Mermaid node "${reference.nodeId}" in "${reference.workflowPath}".`
      );
    }
    if (node) {
      node.classList.add("selected");
      this.setNodeSelectionHighlight(node, true);
      this.scrollSpecPreviewNodeIntoView(preview, node);
    }
    return node;
  }

  /** Parses and renders a Spec-linked Workflow without enabling editor navigation. */
  async getSpecWorkflowRenderData(source, reference, version) {
    const { state } = this;
    let diagramSource;
    let mermaid;
    try {
      ({ diagramSource } = parseWorkflowClickDirectives(source));
      mermaid = await this.getMermaid();
      await mermaid.parse(source);
      if (version !== this.specPreviewVersion || !state.viewingSpec) return null;
      const rendered = await mermaid.render(
        `specux-workflow-${++this.diagramId}`,
        diagramSource
      );
      if (version !== this.specPreviewVersion || !state.viewingSpec) return null;
      return rendered;
    } catch (error) {
      throw withWorkflowErrorLocation(reference.workflowPath, source, error);
    }
  }

  /** Restores a workflow node selection from a URL or browser-history entry. */
  restoreNodeSelection(nodeId) {
    const filePath = this.state.activeWorkflowPath;
    const source = this.state.workflowSources.get(filePath);
    if (!source) throw new Error(`Workflow "${filePath}" is not available.`);
    const { links } = this.parseDiagramLinks(source, filePath);
    return this.selectNode(nodeId, links.get(nodeId));
  }

  /** Clears the linked Workflow dock and restores its parent Spec view. */
  clearLinkedWorkflowPreview() {
    const { services } = this;
    this.specPreviewVersion += 1;
    services.byId("main").classList.remove("spec-linked-workflow-active");
    const panel = services.byId("workflow-editor-panel");
    panel.classList.remove("workflow-linked-readonly");
    panel.classList.remove("workflow-node-spec-active");
    panel.hidden = true;
    services.byId("workflow-diagram").replaceChildren();
    services.byId("workflow-node-spec-preview").hidden = true;
    services.byId("workflow-source").hidden = false;
    services.byId("workflow-linked-back").hidden = true;
    if (this.state.viewingSpec) services.byId("spec-editor-panel").hidden = false;
  }

  /** Updates the spec preview node into view for the current editor state. */
  scrollSpecPreviewNodeIntoView(preview, node) {
    const previewRect = preview.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    if (!preview.clientWidth || !preview.clientHeight) return;

    const viewportLeft = previewRect.left + preview.clientLeft;
    const viewportTop = previewRect.top + preview.clientTop;
    preview.scrollTo({
      left: preview.scrollLeft +
        nodeRect.left + nodeRect.width / 2 -
        (viewportLeft + preview.clientWidth / 2),
      top: preview.scrollTop +
        nodeRect.top + nodeRect.height / 2 -
        (viewportTop + preview.clientHeight / 2),
      behavior: "smooth"
    });
  }

  /** Clears the spec reference preview and resets its associated state. */
  clearSpecReferencePreview() {
    this.specPreviewVersion += 1;
    const { services } = this;
    services.byId("main").classList.remove("spec-workflow-preview-active");
    const preview = services.byId("spec-workflow-preview");
    preview.hidden = true;
    preview.replaceChildren();
    services.byId("spec-view-heading").textContent = "Preview";
  }

  /** Sets the node selection highlight from the supplied data. */
  setNodeSelectionHighlight(node, selected) {
    const svg = node.ownerSVGElement;
    svg?.querySelectorAll?.(".workflow-node-selection-overlay")
      .forEach((overlay) => overlay.remove?.());
    if (selected) {
      this.renderWorkflowSelectionOverlay(node, this.isGraphEditingEnabled());
    }
  }

  /** Draws selection controls outside Mermaid's styled node group. */
  renderWorkflowSelectionOverlay(node, editable) {
    const svg = node.ownerSVGElement;
    if (!svg) return;
    const bounds = this.getNodeBoundsInSvg(svg, node);
    if (!bounds) return;
    const namespace = "http://www.w3.org/2000/svg";
    const overlay = svg.ownerDocument.createElementNS(namespace, "g");
    overlay.classList.add("workflow-node-selection-overlay");
    overlay.setAttribute("data-node-id", this.getNodeId(node));
    overlay.setAttribute("pointer-events", "none");

    const selectionBox = svg.ownerDocument.createElementNS(
      namespace,
      "rect"
    );
    selectionBox.classList.add("workflow-node-selection-box");
    selectionBox.setAttribute(
      "x",
      String(bounds.left - WORKFLOW_NODE_SELECTION_PADDING)
    );
    selectionBox.setAttribute(
      "y",
      String(bounds.top - WORKFLOW_NODE_SELECTION_PADDING)
    );
    selectionBox.setAttribute(
      "width",
      String(bounds.right - bounds.left + WORKFLOW_NODE_SELECTION_PADDING * 2)
    );
    selectionBox.setAttribute(
      "height",
      String(bounds.bottom - bounds.top + WORKFLOW_NODE_SELECTION_PADDING * 2)
    );
    selectionBox.setAttribute("pointer-events", "none");
    overlay.append(selectionBox);
    if (editable) {
      this.addWorkflowConnectHandles(node, this.getNodeId(node), overlay, bounds);
    }
    svg.append(overlay);
  }

  /** Sets the view mode from the supplied data. */
  setViewMode(mode) {
    this.state.workflowViewMode = mode;
    this.services.setWorkflowViewMode(mode);
    if (!this.workflowCamera) {
      const svg = this.services.byId("workflow-diagram")?.querySelector?.("svg");
      this.applyWorkflowCamera(svg);
    }
  }

  /** Sets the panel mode from the supplied data. */
  setPanelMode(mode) {
    const { services } = this;
    const isSource = mode === "source";
    if (isSource) {
      this.setWorkflowPlacementPicking(false, false);
      this.cancelWorkflowPointerGesture();
      this.addNodePending = false;
      this.workflowPositions.clear();
      this.workflowPositionsNeedReset = true;
      this.workflowCamera = null;
      this.workflowCameraZoom = 1;
    } else if (this.workflowPositionsNeedReset && this.state.activeWorkflowPath) {
      const filePath = this.state.activeWorkflowPath;
      const source = this.state.workflowSources.get(filePath) || "";
      this.workflowPositionsNeedReset = false;
      this.renderWorkflowDiagram(source, filePath, false);
    }
    services.byId("workflow-diagram").hidden = isSource;
    services.byId("workflow-source").hidden = !isSource;
    services.byId("workflow-panel-diagram").setAttribute("aria-pressed", String(!isSource));
    services.byId("workflow-panel-source").setAttribute("aria-pressed", String(isSource));
    this.renderGraphControls();
    services.publishSelection?.();
  }

  /** Handles source input events and applies the corresponding editor action. */
  handleSourceInput(filePath, source, options = {}) {
    const { state, services } = this;
    state.workflowSources.set(filePath, source);
    const graph = parseWorkflowGraph(source);
    if (!graph.editable || !graph.nodes.some((node) =>
      node.id === state.selectedWorkflowNodeId
    )) state.selectedWorkflowNodeId = null;
    if (!graph.editable || !graph.edges.some((edge) =>
      edge.id === this.selectedWorkflowEdgeId
    )) this.selectedWorkflowEdgeId = null;
    state.invalidWorkflowFiles.set(filePath, "Validating Mermaid...");
    services.markEdited(filePath, options.coalesce === false ? {} : { coalesce: true });
    services.updateSaveControls();
    this.renderGraphControls();
    services.byId("workflow-status").textContent = "Validating Mermaid...";
    services.byId("workflow-status").classList.remove("error", "warning");
    clearTimeout(this.validationTimer);
    const version = this.nextFileVersion(filePath);
    const renderAndHandleError = () =>
      this.renderDiagram(source, version, filePath, options).then((links) =>
        this.selectInitialWorkflowNode(
          links, source, false, options.immediate ? graph : null
        )
      ).catch((error) => {
        if (this.fileVersions.get(filePath) !== version) return;
        state.invalidWorkflowFiles.set(filePath, error.message || String(error));
        services.saveRecoveryDraft?.(
          filePath,
          source,
          error.message || String(error),
          "workflow"
        );
        if (state.activeWorkflowPath === filePath) {
          services.byId("workflow-status").textContent = error.message || String(error);
          services.byId("workflow-status").classList.add("error");
          this.renderGraphControls();
        }
        services.updateSaveControls();
      });
    if (options.immediate) {
      this.validationTimer = null;
      renderAndHandleError();
    } else {
      this.validationTimer = setTimeout(renderAndHandleError, 250);
    }
  }

  /** Finds the file version for the current editor state. */
  nextFileVersion(filePath) {
    const version = (this.fileVersions.get(filePath) || 0) + 1;
    this.fileVersions.set(filePath, version);
    return version;
  }

  /** Returns the mermaid. */
  async getMermaid() {
    this.mermaidPromise ??= import("/vendor/mermaid/mermaid.esm.min.mjs").then((module) => {
      const mermaid = module.default;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        flowchart: { htmlLabels: false, useMaxWidth: true }
      });
      return mermaid;
    });
    return this.mermaidPromise;
  }

  /** Renders the diagram from the current editor data. */
  async renderDiagram(source, expectedVersion, filePath, options = {}) {
    const graph = parseWorkflowGraph(source);
    if (graph.editable) syncWorkflowRootClass(graph);
    const renderSource = graph.editable ? serializeWorkflowGraph(graph) : source;
    const { diagramSource, links, warnings } = this.parseDiagramLinks(renderSource, filePath);
    const mermaid = await this.getMermaid();
    if (!options.skipSyntaxValidation) {
      await this.validateDiagramSyntax(mermaid, renderSource, filePath);
    }
    const specLinks = options.specLinks ||
      collectWorkflowSpecLinks(await this.services.getWorkflowSpecDocuments(), filePath);
    if (!this.isCurrentDiagram(filePath, expectedVersion)) return links;
    this.workflowSpecLinks.set(filePath, specLinks);
    this.linkWarnings = warnings;
    await this.renderActiveDiagram(
      renderSource, diagramSource, filePath, expectedVersion, mermaid, links, specLinks, warnings
    );
    this.clearDiagramValidationError(filePath);
    this.services.updateSaveControls();
    return links;
  }

  /** Parses the diagram links into structured editor data. */
  parseDiagramLinks(source, filePath) {
    try {
      const parsed = parseWorkflowClickDirectives(source);
      const startNodeId = this.getWorkflowStartNodeId(source);
      const startNodeError = startNodeId && this.getStartNodeScreenError(
        startNodeId,
        parsed.links.get(startNodeId),
        filePath,
        startNodeId
      );
      if (startNodeError) throw new Error(startNodeError);
      return parsed;
    } catch (error) {
      throw withWorkflowErrorLocation(filePath, source, error);
    }
  }

  /** Validates the diagram syntax before it is applied or saved. */
  async validateDiagramSyntax(mermaid, source, filePath) {
    try {
      await mermaid.parse(source);
    } catch (error) {
      throw withWorkflowErrorLocation(filePath, source, error);
    }
  }

  /** Checks whether the selected diagram is the active workflow being edited. */
  isCurrentDiagram(filePath, expectedVersion) {
    return this.fileVersions.get(filePath) === expectedVersion;
  }

  /** Renders the active diagram from the current editor data. */
  async renderActiveDiagram(
    source, diagramSource, filePath, expectedVersion, mermaid, links, specLinks, warnings
  ) {
    if (filePath !== this.state.activeWorkflowPath) return;
    const diagram = this.services.byId("workflow-diagram");
    const rendered = await this.renderDiagramSvg(mermaid, diagramSource, source, filePath);
    if (!this.isCurrentDiagram(filePath, expectedVersion) ||
        filePath !== this.state.activeWorkflowPath) return;
    diagram.innerHTML = rendered.svg;
    rendered.bindFunctions?.(diagram);
    const svg = diagram.querySelector("svg");
    this.normalizeWorkflowSvg(svg);
    const nodes = [...diagram.querySelectorAll("g.node")];
    const graph = parseWorkflowGraph(source);
    this.applyWorkflowCamera(svg);
    this.applyWorkflowPositions(filePath, svg, nodes);
    const nodeIds = this.renderWorkflowNodes(nodes, links, specLinks, warnings);
    if (nodes.some((node) => this.workflowPositions.has(this.getNodeId(node)))) {
      this.updateWorkflowEdgeGeometry(graph, svg, nodes);
    }
    this.validateLinkedWorkflowNodes(source, filePath, nodeIds, links, specLinks);
    this.bindRenderedGraphInteractions(graph, nodes);
    this.updateSpecLinkSelection();
  }

  /** Renders the diagram svg from the current editor data. */
  async renderDiagramSvg(mermaid, diagramSource, source, filePath) {
    try {
      return await mermaid.render(`specux-workflow-${++this.diagramId}`, diagramSource);
    } catch (error) {
      throw withWorkflowErrorLocation(filePath, source, error);
    }
  }

  /** Renders the workflow nodes from the current editor data. */
  renderWorkflowNodes(nodes, links, specLinks, warnings) {
    const nodeIds = new Set();
    for (const node of nodes) {
      const id = this.getNodeId(node);
      nodeIds.add(id);
      this.renderWorkflowNode(
        node,
        id,
        links.get(id),
        warnings.get(id),
        specLinks.get(id) || []
      );
    }
    return nodeIds;
  }

  /** Renders the workflow node from the current editor data. */
  renderWorkflowNode(node, id, link, warning, linkedSpecs) {
    const selected = id === this.state.selectedWorkflowNodeId;
    node.classList.toggle("selected", selected);
    if (selected) this.setNodeSelectionHighlight(node, true);
    this.configureLinkedWorkflowNode(node, id, link, warning, linkedSpecs);
    if (linkedSpecs.length) this.addSpecLinkControl(node, linkedSpecs);
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    if (parseWorkflowGraph(source).editable) {
      this.bindWorkflowNodeMove(node, id, link, warning);
    }
    this.bindWorkflowTargetDrop(node, id);
  }

  /** Draws selection controls for the selected node outside Mermaid's group. */
  updateWorkflowSelectionOverlay(editable = this.isGraphEditingEnabled()) {
    const diagram = this.services.byId("workflow-diagram");
    if (!diagram?.querySelectorAll) return;
    diagram.querySelectorAll(".workflow-node-selection-overlay")
      .forEach((overlay) => overlay.remove?.());
    if (!this.state.selectedWorkflowNodeId) return;
    const selectedNode = [...diagram.querySelectorAll("g.node")]
      .find((node) => this.getNodeId(node) === this.state.selectedWorkflowNodeId);
    if (selectedNode) {
      this.renderWorkflowSelectionOverlay(selectedNode, editable);
    }
  }

  /** Applies transient node positions after Mermaid recalculates its layout. */
  applyWorkflowPositions(filePath, svg, nodes) {
    if (!svg || filePath !== this.state.activeWorkflowPath) return;
    for (const node of nodes) {
      const position = this.workflowPositions.get(this.getNodeId(node));
      if (!position) continue;
      const current = this.getNodeCenter(svg, node);
      if (!current) continue;
      this.setNodeCenter(node, current, position, node.getAttribute("transform"));
    }
  }

  /** Converts a pointer's screen coordinates to the current SVG viewBox coordinates. */
  getDiagramPoint(event) {
    const svg = this.services.byId("workflow-diagram")?.querySelector?.("svg");
    const screenMatrix = svg?.getScreenCTM?.();
    if (!svg || !screenMatrix) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(screenMatrix.inverse());
    return { x: local.x, y: local.y };
  }

  /** Returns a node's center in the SVG root's coordinate system. */
  getNodeCenter(svg, node) {
    const shape = node.querySelector(".basic") || node;
    const bounds = shape.getBBox();
    const rootMatrix = svg.getScreenCTM?.();
    const nodeMatrix = shape.getScreenCTM?.();
    if (!rootMatrix || !nodeMatrix) return null;
    const localToSvg = rootMatrix.inverse().multiply(nodeMatrix);
    const point = svg.createSVGPoint();
    point.x = bounds.x + bounds.width / 2;
    point.y = bounds.y + bounds.height / 2;
    const center = point.matrixTransform(localToSvg);
    return { x: center.x, y: center.y };
  }

  /** Sets a node's center by prepending a root-coordinate translation. */
  setNodeCenter(node, current, desired, baseTransform) {
    const transform = baseTransform || "";
    const x = desired.x - current.x;
    const y = desired.y - current.y;
    node.setAttribute("transform", `translate(${x} ${y}) ${transform}`.trim());
  }

  /** Initializes or reapplies the unbounded workflow canvas camera. */
  applyWorkflowCamera(svg) {
    const viewBox = svg?.viewBox?.baseVal;
    const diagram = this.services.byId("workflow-diagram");
    if (!svg || !viewBox || !diagram?.clientWidth || !diagram?.clientHeight) return;
    if (!this.workflowCamera) {
      const width = diagram.clientWidth;
      const height = diagram.clientHeight;
      const scale = Math.min(
        width / (viewBox.width * 1.1),
        height / (viewBox.height * 1.1)
      );
      const cameraWidth = width / scale;
      const cameraHeight = height / scale;
      this.workflowCamera = {
        x: viewBox.x + viewBox.width / 2 - cameraWidth / 2,
        y: viewBox.y + viewBox.height / 2 - cameraHeight / 2,
        width: cameraWidth,
        height: cameraHeight
      };
      this.workflowCameraZoom = 1;
    }
    this.setWorkflowCamera(svg, this.workflowCamera);
  }

  /** Removes Mermaid's intrinsic width cap so the SVG fills the diagram viewport. */
  normalizeWorkflowSvg(svg) {
    svg?.style?.removeProperty?.("max-width");
  }

  /** Applies a viewBox camera while keeping the canvas itself unbounded. */
  setWorkflowCamera(svg, camera) {
    this.workflowCamera = { ...camera };
    svg.setAttribute(
      "viewBox",
      `${camera.x} ${camera.y} ${camera.width} ${camera.height}`
    );
    const diagram = this.services.byId("workflow-diagram");
    const scale = (diagram.clientWidth || 1) / camera.width;
    diagram.style.setProperty("--workflow-grid-minor-size", `${20 * scale}px`);
    diagram.style.setProperty("--workflow-grid-major-size", `${100 * scale}px`);
    diagram.style.setProperty("--workflow-grid-pan-x", `${-camera.x * scale}px`);
    diagram.style.setProperty("--workflow-grid-pan-y", `${-camera.y * scale}px`);
    diagram.style.setProperty("--workflow-canvas-zoom", String(this.workflowCameraZoom));
    const zoomControl = this.services.byId("workflow-canvas-zoom-reset");
    if (zoomControl) zoomControl.textContent = `${Math.round(this.workflowCameraZoom * 100)}%`;
  }

  /** Zooms the workflow viewport around a diagram-space anchor. */
  scaleWorkflowCamera(factor, anchor) {
    const svg = this.services.byId("workflow-diagram")?.querySelector?.("svg");
    const camera = this.workflowCamera;
    if (!svg || !camera) return;
    const nextZoom = Math.max(0.1, Math.min(8, this.workflowCameraZoom / factor));
    const ratio = this.workflowCameraZoom / nextZoom;
    const point = anchor || {
      x: camera.x + camera.width / 2,
      y: camera.y + camera.height / 2
    };
    this.workflowCameraZoom = nextZoom;
    this.setWorkflowCamera(svg, {
      x: point.x - (point.x - camera.x) * ratio,
      y: point.y - (point.y - camera.y) * ratio,
      width: camera.width * ratio,
      height: camera.height * ratio
    });
  }

  /** Starts node placement or viewport panning from the workflow canvas. */
  startWorkflowCanvasGesture(event) {
    if (this.shouldStartWorkflowNodePlacement(event)) {
      this.startWorkflowNodePlacement(event);
      return;
    }
    if (!this.shouldStartWorkflowPan(event)) return;
    const svg = this.services.byId("workflow-diagram")?.querySelector?.("svg");
    const diagram = this.services.byId("workflow-diagram");
    if (!svg || !diagram) return;
    this.pointerGesture = {
      type: "pan",
      pointerId: event.pointerId,
      svg,
      diagram,
      startClient: { x: event.clientX, y: event.clientY },
      startCamera: { ...this.workflowCamera }
    };
    diagram.classList.add("is-panning");
    event.preventDefault();
    event.stopPropagation();
    diagram.setPointerCapture?.(event.pointerId);
  }

  /** Checks whether a pointer-down should place a node rather than pan. */
  shouldStartWorkflowNodePlacement(event) {
    return this.addNodePending && event.button === 0 && !this.workflowSpacePressed &&
      !event.target.closest?.(".workflow-connect-handle") &&
      !event.target.closest?.(
        "g.node, .flowchart-link, .workflow-edge-hit-target, .edgeLabel"
      );
  }

  /** Checks whether a pointer-down should pan the workflow canvas. */
  shouldStartWorkflowPan(event) {
    if (event.target.closest?.(".workflow-connect-handle")) return false;
    const isMiddleButton = event.button === 1;
    const isBackgroundDrag = event.button === 0 &&
      (this.workflowSpacePressed ||
        !event.target.closest?.(
          "g.node, .flowchart-link, .workflow-edge-hit-target, .edgeLabel"
        ));
    return Boolean(this.workflowCamera && (isMiddleButton || isBackgroundDrag));
  }

  /** Begins a click-or-drag gesture for placing a workflow node. */
  startWorkflowNodePlacement(event) {
    const diagram = this.services.byId("workflow-diagram");
    const svg = diagram?.querySelector?.("svg");
    const point = this.getDiagramPoint(event);
    if (!diagram || !svg || !point) return;
    const preview = this.createWorkflowNodePreview(svg, point);
    this.pointerGesture = {
      type: "add",
      pointerId: event.pointerId,
      svg,
      diagram,
      preview,
      point
    };
    event.preventDefault();
    event.stopPropagation();
    diagram.setPointerCapture?.(event.pointerId);
  }

  /** Creates a lightweight preview that follows an in-progress node placement. */
  createWorkflowNodePreview(svg, point) {
    const namespace = "http://www.w3.org/2000/svg";
    const group = svg.ownerDocument.createElementNS(namespace, "g");
    const shape = svg.ownerDocument.createElementNS(namespace, "rect");
    const label = svg.ownerDocument.createElementNS(namespace, "text");
    group.classList.add("workflow-add-node-preview");
    group.setAttribute("pointer-events", "none");
    group.setAttribute("transform", `translate(${point.x} ${point.y})`);
    shape.setAttribute("x", "-48");
    shape.setAttribute("y", "-14");
    shape.setAttribute("width", "96");
    shape.setAttribute("height", "28");
    shape.setAttribute("rx", "5");
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("dominant-baseline", "central");
    label.textContent = "New step";
    group.append(shape, label);
    svg.append(group);
    return group;
  }

  /** Tracks Space as a pan modifier while the workflow canvas is active. */
  handleWorkflowSpaceKey(event, pressed) {
    if (event.code !== "Space" || !this.state.viewingWorkflow) return;
    if (pressed &&
        event.target?.closest?.("button, input, select, textarea, [contenteditable=true]")) return;
    this.workflowSpacePressed = pressed;
    this.services.byId("workflow-diagram")?.classList?.toggle("pan-ready", pressed);
    if (pressed) event.preventDefault();
  }

  /** Deletes the selected graph item with Delete without stealing text-edit keys. */
  handleWorkflowKeyDown(event) {
    this.handleWorkflowSpaceKey(event, true);
    if (!this.shouldDeleteSelectedWorkflowItem(event)) return;
    event.preventDefault();
    if (this.state.selectedWorkflowNodeId) {
      this.deleteSelectedNode();
    } else {
      this.deleteSelectedEdge();
    }
  }

  /** Checks whether Delete should act on the workflow selection. */
  shouldDeleteSelectedWorkflowItem(event) {
    if (!this.isWorkflowDeleteShortcut(event)) return false;
    const diagram = this.services.byId("workflow-diagram");
    const activeElement = diagram?.ownerDocument?.activeElement;
    if (this.isWorkflowDeleteTargetInteractive(event, diagram, activeElement)) return false;
    if (this.state.selectedWorkflowNodeId) {
      return !this.isWorkflowStartNode(this.state.selectedWorkflowNodeId);
    }
    return Boolean(this.selectedWorkflowEdgeId);
  }

  /** Checks the key and workflow edit state before considering the target selection. */
  isWorkflowDeleteShortcut(event) {
    return event.key === "Delete" && this.state.viewingWorkflow &&
      !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey &&
      this.isGraphEditingEnabled();
  }

  /** Keeps Delete from consuming input, button, or dialog interactions. */
  isWorkflowDeleteTargetInteractive(event, diagram, activeElement) {
    return Boolean(
      diagram?.ownerDocument?.querySelector?.("dialog[open]") ||
      event.target?.closest?.("a, button, input, select, textarea, [contenteditable=true]") ||
      activeElement?.isContentEditable ||
      ["INPUT", "TEXTAREA"].includes(activeElement?.tagName)
    );
  }

  /** Zooms the workflow canvas around the pointer wheel location. */
  zoomWorkflowCanvas(event) {
    if (!this.state.viewingWorkflow || !this.workflowCamera || event.deltaY === 0) return;
    event.preventDefault();
    const anchor = this.getDiagramPoint(event);
    this.scaleWorkflowCamera(event.deltaY < 0 ? 1 / 1.1 : 1.1, anchor);
  }

  /** Scales the workflow camera from a toolbar control around its center. */
  zoomWorkflowCanvasBy(factor) {
    this.scaleWorkflowCamera(factor, null);
  }

  /** Restores the initial fit after a workflow canvas zoom or pan. */
  resetWorkflowCamera() {
    this.workflowCamera = null;
    this.workflowCameraZoom = 1;
    const svg = this.services.byId("workflow-diagram")?.querySelector?.("svg");
    if (!svg) return;
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    this.renderWorkflowDiagram(source, this.state.activeWorkflowPath, false);
  }

  /** Returns the node bounds in the SVG root coordinate system. */
  getNodeBoundsInSvg(svg, node) {
    const shape = node.querySelector(".basic") || node;
    const bounds = shape.getBBox();
    const rootMatrix = svg.getScreenCTM?.();
    const nodeMatrix = shape.getScreenCTM?.();
    if (!rootMatrix || !nodeMatrix) return null;
    const matrix = rootMatrix.inverse().multiply(nodeMatrix);
    const corners = [
      [bounds.x, bounds.y],
      [bounds.x + bounds.width, bounds.y],
      [bounds.x, bounds.y + bounds.height],
      [bounds.x + bounds.width, bounds.y + bounds.height]
    ].map(([x, y]) => {
      const point = svg.createSVGPoint();
      point.x = x;
      point.y = y;
      return point.matrixTransform(matrix);
    });
    const xs = corners.map((point) => point.x);
    const ys = corners.map((point) => point.y);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    return {
      center: { x: (left + right) / 2, y: (top + bottom) / 2 },
      left,
      right,
      top,
      bottom
    };
  }

  /** Recalculates edge routes from the current SVG node bounds. */
  updateWorkflowEdgeGeometry(graph, svg, nodes) {
    if (!svg || !graph.editable) return;
    const boundsById = new Map(nodes.map((node) =>
      [this.getNodeId(node), this.getNodeBoundsInSvg(svg, node)]
    ));
    const paths = [...svg.querySelectorAll(".flowchart-link")];
    const labels = [...svg.querySelectorAll(".edgeLabel")];
    const routes = routeWorkflowEdges(graph.edges, boundsById);
    graph.edges.forEach((edge, index) => {
      const path = paths[index];
      const route = routes[index];
      if (!path || !route) return;
      path.setAttribute("d", route.pathData);
      const hitTarget = path.parentNode?.querySelector?.(".workflow-edge-hit-target");
      hitTarget?.setAttribute("d", route.pathData);
      this.updateWorkflowEdgeLabelPosition(path, labels[index]);
    });
  }

  /** Positions an edge label at the midpoint of its current routed path. */
  updateWorkflowEdgeLabelPosition(path, label) {
    if (!label || !path.getTotalLength || !path.getPointAtLength) return;
    const point = path.getPointAtLength(path.getTotalLength() / 2);
    const pathMatrix = path.getScreenCTM?.();
    const labelMatrix = label.parentNode?.getScreenCTM?.();
    let position = point;
    if (pathMatrix && labelMatrix && path.ownerSVGElement?.createSVGPoint) {
      const svgPoint = path.ownerSVGElement.createSVGPoint();
      svgPoint.x = point.x;
      svgPoint.y = point.y;
      position = svgPoint.matrixTransform(labelMatrix.inverse().multiply(pathMatrix));
    }
    label.setAttribute("transform", `translate(${position.x}, ${position.y})`);
  }

  /** Starts moving a node body while preserving its Mermaid identity and links. */
  bindWorkflowNodeMove(node, nodeId, link, warning) {
    node.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !this.isGraphEditingEnabled() ||
          event.target.closest?.(".workflow-connect-handle, .workflow-spec-link")) return;
      const svg = node.ownerSVGElement;
      const point = this.getDiagramPoint(event);
      const center = svg && this.getNodeCenter(svg, node);
      if (!point || !center) return;
      this.pointerGesture = {
        type: "move",
        pointerId: event.pointerId,
        node,
        nodeId,
        svg,
        startPoint: point,
        startCenter: center,
        baseTransform: node.getAttribute("transform"),
        link,
        warning,
        moved: false
      };
      this.state.selectedWorkflowNodeId = nodeId;
      this.selectedWorkflowEdgeId = null;
      this.renderGraphControls();
      this.services.renderInspector?.();
      event.preventDefault();
      this.services.byId("workflow-diagram").setPointerCapture?.(event.pointerId);
    });
  }

  /** Adds selection-frame ports for creating directed workflow edges. */
  addWorkflowConnectHandles(node, nodeId, overlay, bounds) {
    const namespace = "http://www.w3.org/2000/svg";
    const padding = WORKFLOW_NODE_SELECTION_PADDING;
    const centerX = bounds.center.x;
    const centerY = bounds.center.y;
    const positions = [
      { direction: "nw", x: bounds.left - padding, y: bounds.top - padding },
      { direction: "n", x: centerX, y: bounds.top - padding },
      { direction: "ne", x: bounds.right + padding, y: bounds.top - padding },
      { direction: "e", x: bounds.right + padding, y: centerY },
      { direction: "se", x: bounds.right + padding, y: bounds.bottom + padding },
      { direction: "s", x: centerX, y: bounds.bottom + padding },
      { direction: "sw", x: bounds.left - padding, y: bounds.bottom + padding },
      { direction: "w", x: bounds.left - padding, y: centerY }
    ];
    const handles = node.ownerDocument.createElementNS(namespace, "g");
    handles.classList.add("workflow-connect-handles");
    positions.forEach(({ direction, x, y }) => {
      const handle = node.ownerDocument.createElementNS(namespace, "g");
      handle.classList.add("workflow-connect-handle");
      handle.setAttribute("transform", `translate(${x},${y})`);
      handle.setAttribute("data-direction", direction);
      handle.setAttribute("role", "button");
      handle.setAttribute("tabindex", "0");
      handle.setAttribute(
        "aria-label",
        `Drag to connect from workflow node ${nodeId} (${direction})`
      );
      const circle = node.ownerDocument.createElementNS(namespace, "circle");
      circle.setAttribute("r", "7");
      circle.setAttribute("pointer-events", "all");
      handle.append(circle);
      handle.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !this.isGraphEditingEnabled()) return;
        const point = this.getDiagramPoint(event);
        if (!point) return;
        this.pointerGesture = {
          type: "connect",
          pointerId: event.pointerId,
          sourceId: nodeId,
          sourceNode: node,
          svg: node.ownerSVGElement,
          startPoint: point,
          preview: this.createWorkflowEdgePreview(node.ownerSVGElement)
        };
        event.stopPropagation();
        event.preventDefault();
        this.services.byId("workflow-diagram").setPointerCapture?.(event.pointerId);
      });
      handle.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        this.state.selectedWorkflowNodeId = nodeId;
        this.selectedWorkflowEdgeId = null;
        this.renderGraphControls();
        this.services.renderInspector?.();
      });
      handles.append(handle);
    });
    overlay.append(handles);
  }

  /** Creates the temporary edge path shown during a connection gesture. */
  createWorkflowEdgePreview(svg) {
    const preview = svg.ownerDocument.createElementNS(
      "http://www.w3.org/2000/svg",
      "path"
    );
    preview.setAttribute("class", "workflow-edge-preview");
    preview.setAttribute("pointer-events", "none");
    svg.append(preview);
    return preview;
  }

  /** Updates a live move or connection gesture. */
  updateWorkflowPointerGesture(event) {
    const gesture = this.pointerGesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (gesture.type === "add") {
      this.updateWorkflowNodePlacement(event, gesture);
      return;
    }
    if (gesture.type === "pan") {
      this.updateWorkflowPanGesture(event, gesture);
      return;
    }
    if (gesture.type === "move") {
      this.updateWorkflowNodeMoveGesture(event, gesture);
      return;
    }
    this.updateWorkflowConnectionGesture(event, gesture);
  }

  /** Updates a node's transient position during a pointer drag. */
  updateWorkflowNodeMoveGesture(event, gesture) {
    const point = this.getDiagramPoint(event);
    if (!point) return;
    const dx = point.x - gesture.startPoint.x;
    const dy = point.y - gesture.startPoint.y;
    if (Math.hypot(dx, dy) < 2) return;
    const position = {
      x: gesture.startCenter.x + dx,
      y: gesture.startCenter.y + dy
    };
    this.workflowPositions.set(gesture.nodeId, position);
    this.setNodeCenter(
      gesture.node,
      gesture.startCenter,
      position,
      gesture.baseTransform
    );
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    this.updateWorkflowEdgeGeometry(
      parseWorkflowGraph(source),
      gesture.svg,
      [...gesture.svg.querySelectorAll("g.node")]
    );
    this.updateWorkflowSelectionOverlay();
    gesture.moved = true;
    event.preventDefault();
  }

  /** Updates the live edge preview and its hovered destination node. */
  updateWorkflowConnectionGesture(event, gesture) {
    const point = this.getDiagramPoint(event);
    if (!point) return;
    if (Math.hypot(point.x - gesture.startPoint.x, point.y - gesture.startPoint.y) < 2) return;
    gesture.moved = true;
    gesture.preview.setAttribute(
      "d",
      `M${gesture.startPoint.x},${gesture.startPoint.y}L${point.x},${point.y}`
    );
    const target = gesture.svg.ownerDocument.elementFromPoint?.(event.clientX, event.clientY)
      ?.closest?.("g.node");
    gesture.svg.querySelectorAll(".workflow-node-edge-drop-target")
      .forEach((node) => node.classList.remove("workflow-node-edge-drop-target"));
    if (target && this.getNodeId(target) !== gesture.sourceId) {
      target.classList.add("workflow-node-edge-drop-target");
    }
    event.preventDefault();
  }

  /** Moves the placement preview with its pointer. */
  updateWorkflowNodePlacement(event, gesture) {
    const point = this.getDiagramPoint(event);
    if (!point) return;
    gesture.point = point;
    gesture.preview.setAttribute("transform", `translate(${point.x} ${point.y})`);
    event.preventDefault();
  }

  /** Applies a viewport pan using screen-space movement over the unbounded canvas. */
  updateWorkflowPanGesture(event, gesture) {
    const dx = event.clientX - gesture.startClient.x;
    const dy = event.clientY - gesture.startClient.y;
    if (Math.hypot(dx, dy) > 2) gesture.moved = true;
    const width = gesture.diagram.clientWidth || 1;
    const height = gesture.diagram.clientHeight || 1;
    const camera = gesture.startCamera;
    this.setWorkflowCamera(gesture.svg, {
      ...camera,
      x: camera.x - dx * camera.width / width,
      y: camera.y - dy * camera.height / height
    });
    event.preventDefault();
  }

  /** Completes a pointer gesture and connects nodes when released on a valid target. */
  finishWorkflowPointerGesture(event) {
    const gesture = this.pointerGesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    this.pointerGesture = null;
    if (gesture.type === "add") {
      this.suppressNextDiagramClick(event);
      this.finishWorkflowNodePlacement(event, gesture);
      return;
    }
    if (gesture.type === "pan") {
      gesture.diagram.classList.remove("is-panning");
      if (gesture.moved) this.suppressNextDiagramClick(event);
      return;
    }
    if (gesture.type === "move") {
      this.suppressNextDiagramClick(event);
      this.selectNode(gesture.nodeId, gesture.link, gesture.warning);
      return;
    }
    this.suppressNextDiagramClick(event);
    gesture.preview.remove();
    gesture.svg.querySelectorAll(".workflow-node-edge-drop-target")
      .forEach((node) => node.classList.remove("workflow-node-edge-drop-target"));
    const target = gesture.svg.ownerDocument.elementFromPoint?.(event.clientX, event.clientY)
      ?.closest?.("g.node");
    if (gesture.moved && target && target !== gesture.sourceNode) {
      this.connectWorkflowNodes(gesture.sourceId, this.getNodeId(target));
    }
  }

  /** Commits a node placement only when released inside the diagram. */
  finishWorkflowNodePlacement(event, gesture) {
    gesture.preview.remove();
    const bounds = gesture.diagram.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) return;
    this.addWorkflowNodeAt(this.getDiagramPoint(event) || gesture.point);
  }

  /** Cancels a pointer gesture and restores a node if its drag was canceled. */
  cancelWorkflowPointerGesture() {
    const gesture = this.pointerGesture;
    if (!gesture) return;
    this.pointerGesture = null;
    if (gesture.type === "pan") {
      gesture.diagram.classList.remove("is-panning");
      this.setWorkflowCamera(gesture.svg, gesture.startCamera);
      return;
    }
    if (gesture.type === "add") {
      gesture.preview.remove();
      return;
    }
    if (gesture.type === "connect") {
      gesture.preview.remove();
      gesture.svg.querySelectorAll(".workflow-node-edge-drop-target")
        .forEach((node) => node.classList.remove("workflow-node-edge-drop-target"));
      return;
    }
    this.workflowPositions.set(gesture.nodeId, gesture.startCenter);
    this.setNodeCenter(
      gesture.node,
      gesture.startCenter,
      gesture.startCenter,
      gesture.baseTransform
    );
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    this.updateWorkflowEdgeGeometry(
      parseWorkflowGraph(source),
      gesture.svg,
      [...gesture.svg.querySelectorAll("g.node")]
    );
    this.updateWorkflowSelectionOverlay();
  }

  /** Handles incoming Screen-target drops on workflow nodes. */
  bindWorkflowTargetDrop(node, nodeId) {
    node.addEventListener("dragover", (event) => {
      const types = Array.from(event.dataTransfer?.types || []);
      if (!this.isGraphEditingEnabled() ||
          !types.includes(WORKFLOW_TARGET_DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "link";
      node.classList.add("workflow-node-drop-target");
    });
    node.addEventListener("dragleave", (event) => {
      if (!node.contains(event.relatedTarget)) {
        node.classList.remove("workflow-node-drop-target");
      }
    });
    node.addEventListener("drop", (event) => {
      const types = Array.from(event.dataTransfer?.types || []);
      if (!this.isGraphEditingEnabled()) return;
      if (types.includes(WORKFLOW_TARGET_DRAG_TYPE)) {
        event.preventDefault();
        event.stopPropagation();
        node.classList.remove("workflow-node-drop-target");
        this.dropWorkflowTarget(
          nodeId,
          event.dataTransfer.getData(WORKFLOW_TARGET_DRAG_TYPE)
        );
      }
    });
  }

  /** Binds selection and label editing to the Mermaid edges in source order. */
  bindRenderedGraphInteractions(graph, nodes) {
    if (!graph.editable) return;
    const diagram = this.services.byId("workflow-diagram");
    const edgePaths = [...diagram.querySelectorAll(".flowchart-link")];
    edgePaths.forEach((element, index) => {
      const edge = graph.edges[index];
      if (!edge) return;
      if (edge.id === this.selectedWorkflowEdgeId) {
        element.classList.add("workflow-edge-selected");
      }
      const hitTarget = this.createWorkflowEdgeHitTarget(element);
      for (const target of [element, hitTarget].filter(Boolean)) {
        target.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.selectWorkflowEdge(edge.id, element);
        });
        target.addEventListener("dblclick", (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.startInlineLabelEdit("edge", edge.id, element);
        });
      }
    });
    const edgeLabels = [...diagram.querySelectorAll(".edgeLabel")];
    edgeLabels.forEach((element, index) => {
      const edge = graph.edges[index];
      if (!edge) return;
      element.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.selectWorkflowEdge(edge.id, edgePaths[index] || element);
      });
      element.addEventListener("dblclick", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.startInlineLabelEdit("edge", edge.id, element);
      });
    });
  }

  /** Adds an invisible, wider stroke target behind one rendered edge. */
  createWorkflowEdgeHitTarget(edgePath) {
    const namespace = "http://www.w3.org/2000/svg";
    const target = edgePath.ownerDocument?.createElementNS?.(namespace, "path");
    if (!target || !edgePath.parentNode?.insertBefore) return null;
    target.setAttribute("class", "workflow-edge-hit-target");
    target.setAttribute("d", edgePath.getAttribute("d") || "");
    const transform = edgePath.getAttribute("transform");
    if (transform) target.setAttribute("transform", transform);
    target.setAttribute("fill", "none");
    target.setAttribute("stroke", "transparent");
    target.setAttribute("stroke-width", "12");
    target.setAttribute("vector-effect", "non-scaling-stroke");
    target.setAttribute("pointer-events", "stroke");
    target.setAttribute("aria-hidden", "true");
    edgePath.parentNode.insertBefore(target, edgePath);
    return target;
  }

  /** Opens a positioned, inline text editor for a node or edge label. */
  startInlineLabelEdit(type, id, anchor) {
    if (!this.isGraphEditingEnabled() || this.inlineLabelEditor) return;
    const source = this.state.workflowSources.get(this.state.activeWorkflowPath) || "";
    const graph = parseWorkflowGraph(source);
    const item = type === "node"
      ? graph.nodes.find((node) => node.id === id)
      : graph.edges.find((edge) => edge.id === id);
    if (!item) return;
    const diagram = this.services.byId("workflow-diagram");
    const bounds = (anchor || diagram).getBoundingClientRect();
    const diagramBounds = diagram.getBoundingClientRect();
    const input = diagram.ownerDocument.createElement("input");
    input.className = "workflow-inline-label-editor";
    input.type = "text";
    input.value = item.label;
    input.setAttribute("aria-label", `Edit workflow ${type} label`);
    input.style.left = `${bounds.left - diagramBounds.left + diagram.scrollLeft}px`;
    input.style.top = `${bounds.top - diagramBounds.top + diagram.scrollTop}px`;
    input.style.width = `${Math.max(80, bounds.width)}px`;
    diagram.append(input);
    this.inlineLabelEditor = { input, type, id, original: item.label };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.finishInlineLabelEdit(false);
      } else if (event.key === "Enter") {
        event.preventDefault();
        this.finishInlineLabelEdit(true);
      }
    });
    input.addEventListener("blur", () => this.finishInlineLabelEdit(true), { once: true });
    input.focus();
    input.select();
  }

  /** Commits or cancels an active workflow label editor. */
  finishInlineLabelEdit(commit) {
    const active = this.inlineLabelEditor;
    if (!active) return;
    this.inlineLabelEditor = null;
    const value = active.input.value.trim();
    active.input.remove();
    if (!commit || !value || value === active.original) return;
    if (active.type === "edge" && value.includes("|")) {
      this.showGraphWarning("Edge labels cannot contain the | character.");
      return;
    }
    if (active.type === "node") {
      return this.updateWorkflowNodeLabel(active.id, value);
    }
    const graph = parseWorkflowGraph(
      this.state.workflowSources.get(this.state.activeWorkflowPath) || ""
    );
    const item = graph.edges.find((edge) => edge.id === active.id);
    if (!item) return;
    item.label = value;
    this.applyGraphEdit(graph);
  }

  /** Updates the linked workflow node for the current editor state. */
  configureLinkedWorkflowNode(node, id, link, warning, linkedSpecs) {
    node.classList.add("workflow-linked-node");
    node.setAttribute("role", linkedSpecs.length ? "group" : "button");
    node.setAttribute("tabindex", "0");
    node.setAttribute(
      "aria-label",
      linkedSpecs.length
        ? `Workflow node ${id}. ${warning || (link
          ? this.getLinkLabel(link)
          : `Workflow node ${id} has no SpecUX placement link.`)}.`
        : warning || (link
          ? this.getLinkLabel(link)
          : `Workflow node ${id} has no SpecUX placement link.`)
    );
    node.addEventListener("click", (event) => {
      if (event.detail > 1) return;
      this.selectNode(id, link, warning);
    });
    node.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.isGraphEditingEnabled()) {
        this.startInlineLabelEdit("node", id, node.querySelector(".label") || node);
        return;
      }
      if (!this.state.viewingWorkflow || this.state.viewingSpec ||
          !this.services.openWorkflowNodeSpec) return;
      Promise.resolve(
        this.services.openWorkflowNodeSpec(this.state.activeWorkflowPath, id)
      ).catch((error) => {
        this.services.showEditorMessage(
          "Could not open Workflow node spec",
          error.message || String(error)
        );
      });
    });
    node.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      this.selectNode(id, link, warning);
    });
  }

  /** Validates the linked workflow nodes before it is applied or saved. */
  validateLinkedWorkflowNodes(source, filePath, nodeIds, links, specLinks) {
    const unlinkedSpecNodes = [];
    for (const nodeId of new Set([...links.keys(), ...specLinks.keys()])) {
      if (nodeIds.has(nodeId)) continue;
      if (links.has(nodeId)) {
        throw withWorkflowErrorLocation(
          filePath,
          source,
          new Error(`Workflow link refers to unknown Mermaid node "${nodeId}".`),
          nodeId
        );
      }
      unlinkedSpecNodes.push(nodeId);
    }
    this.specNodeWarnings = unlinkedSpecNodes.map((nodeId) =>
      `Behavior spec for missing Workflow node "${nodeId}" is preserved as unlinked documentation.`
    );
    this.renderWorkflowWarnings();
  }

  /** Clears the diagram validation error and resets its associated state. */
  clearDiagramValidationError(filePath) {
    this.state.invalidWorkflowFiles.delete(filePath);
    if (filePath !== this.state.activeWorkflowPath) return;
    const status = this.services.byId("workflow-status");
    status.textContent = "";
    status.classList.remove("error", "warning");
    this.renderGraphControls();
    this.services.renderInspector?.();
    this.startPendingNodeLabelEdit(filePath);
  }

  /** Opens the inline editor once a newly added node has rendered successfully. */
  startPendingNodeLabelEdit(filePath) {
    const nodeId = this.pendingNodeLabelEditId;
    if (!nodeId || filePath !== this.state.activeWorkflowPath) return;
    const diagram = this.services.byId("workflow-diagram");
    const node = [...diagram.querySelectorAll("g.node")]
      .find((candidate) => this.getNodeId(candidate) === nodeId);
    if (!node) return;
    this.pendingNodeLabelEditId = null;
    this.startInlineLabelEdit("node", nodeId, node.querySelector(".label") || node);
  }

  /** Returns the node id. */
  getNodeId(node) {
    const dataId = node.getAttribute("data-id");
    if (dataId) return dataId;
    const diagramPrefix = `specux-workflow-${this.diagramId}-flowchart-`;
    const id = node.id.startsWith(diagramPrefix)
      ? node.id.slice(diagramPrefix.length)
      : node.id.replace(/^flowchart-/, "");
    return id.replace(/-\d+$/, "");
  }

  /** Returns the link label. */
  getLinkLabel(link) {
    const placementIds = link.placementIds || [];
    const target = placementIds.length
      ? `${placementIds.length > 1 ? "Elements" : "Element"} ${placementIds.join(", ")} on Screen ${link.screenId}`
      : `Screen ${link.screenId}`;
    return link.stateId === "default"
      ? `Preview ${target} in Default state`
      : `Preview ${target} in state ${link.stateId}`;
  }

  /** Adds the spec link control for the current editor state. */
  addSpecLinkControl(node, linkedSpecs) {
    const bounds = node.getBBox();
    const svgNamespace = "http://www.w3.org/2000/svg";
    const control = node.ownerDocument.createElementNS(svgNamespace, "g");
    control.classList.add("workflow-spec-link");
    control.dataset.specNodeId = this.getNodeId(node);
    control.setAttribute(
      "transform",
      `translate(${bounds.x + bounds.width - 11},${bounds.y + 11})`
    );
    control.setAttribute("role", "button");
    control.setAttribute("tabindex", "0");
    control.setAttribute(
      "aria-label",
      `Open linked behavior specs for workflow node ${control.dataset.specNodeId}`
    );

    const hitArea = node.ownerDocument.createElementNS(svgNamespace, "circle");
    hitArea.setAttribute("cx", "0");
    hitArea.setAttribute("cy", "0");
    hitArea.setAttribute("r", "12");
    hitArea.setAttribute("fill", "transparent");
    hitArea.setAttribute("pointer-events", "all");
    const icon = node.ownerDocument.createElementNS(svgNamespace, "image");
    icon.setAttribute("href", "/icons/spec-icon.svg");
    icon.setAttribute("x", "-10");
    icon.setAttribute("y", "-10");
    icon.setAttribute("width", "20");
    icon.setAttribute("height", "20");
    icon.setAttribute("aria-hidden", "true");
    const title = node.ownerDocument.createElementNS(svgNamespace, "title");
    title.textContent = `Open linked behavior specs for ${control.dataset.specNodeId}`;
    control.append(hitArea, icon, title);

    /** Opens the spec in the editor. */
    const openSpec = (event) => {
      event.preventDefault();
      event.stopPropagation();
      Promise.resolve()
        .then(() => this.services.openWorkflowSpec(
          linkedSpecs,
          control.dataset.specNodeId
        ))
        .catch((error) => {
          const status = this.services.byId("workflow-status");
          status.textContent = error.message || String(error);
          status.classList.add("error");
        });
    };
    control.addEventListener("click", openSpec);
    control.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      openSpec(event);
    });
    node.append(control);
  }

  /** Updates the spec link positions to reflect the latest editor state. */
  updateSpecLinkPositions() {
    const controls = this.services.byId("workflow-diagram")
      .querySelectorAll(".workflow-spec-link");
    controls.forEach((control) => {
      const node = control.closest("g.node");
      if (!node) return;
      const bounds = node.getBBox();
      if (!bounds.width || !bounds.height) return;
      control.setAttribute(
        "transform",
        `translate(${bounds.x + bounds.width - 11},${bounds.y + 11})`
      );
    });
  }

  /** Updates the spec link selection to reflect the latest editor state. */
  updateSpecLinkSelection() {
    const active = this.activeSpecPreview;
    const controls = this.services.byId("workflow-diagram")
      .querySelectorAll?.(".workflow-spec-link") || [];
    controls.forEach((control) => {
      const selected = active?.nodeId === control.dataset.specNodeId;
      control.classList.toggle("selected", selected);
      control.setAttribute("aria-pressed", String(selected));
    });
  }

  /** Shows the spec preview for the current editor state. */
  showSpecPreview(linkedSpecs, nodeId = null) {
    const { services } = this;
    const main = services.byId("main");
    if (main.getAttribute?.("data-workflow-view") === "diagram") {
      this.setViewMode("split");
    }
    const navigation = linkedSpecs.flatMap((spec, fileIndex) =>
      spec.references.map((reference, referenceIndex) => ({
        fileIndex,
        referenceIndex,
        reference
      }))
    );
    this.activeSpecPreview = {
      nodeId,
      linkedSpecs,
      navigation,
      navigationIndex: 0
    };
    const panel = services.byId("workflow-editor-panel");
    const diagram = services.byId("workflow-diagram");
    const source = services.byId("workflow-source");
    this.nodeSpecPreviousPanel = {
      diagramHidden: diagram.hidden,
      sourceHidden: source.hidden
    };
    panel.hidden = false;
    panel.classList.add("workflow-node-spec-active");
    this.renderGraphControls();
    diagram.hidden = true;
    source.hidden = true;
    services.byId("workflow-node-spec-preview").hidden = false;
    services.byId("workflow-linked-back").textContent = "Back to Workflow";
    services.byId("workflow-linked-back").hidden = false;
    const fileSelect = services.byId("workflow-spec-file-select");
    const options = linkedSpecs.map((spec) => {
      const option = fileSelect.ownerDocument.createElement("option");
      option.value = spec.filePath;
      option.textContent = spec.filePath;
      return option;
    });
    fileSelect.replaceChildren(...options);
    this.updateSpecLinkSelection();
    this.renderSpecPreview();
  }

  /** Closes the linked node spec and restores its Workflow diagram. */
  closeWorkflowNodeSpecPreview() {
    const { services } = this;
    if (!this.activeSpecPreview) return false;
    this.activeSpecPreview = null;
    const panel = services.byId("workflow-editor-panel");
    panel.classList.remove("workflow-node-spec-active");
    this.renderGraphControls();
    const preview = services.byId("workflow-node-spec-preview");
    preview.hidden = true;
    preview.replaceChildren();
    const previousPanel = this.nodeSpecPreviousPanel;
    services.byId("workflow-diagram").hidden = previousPanel?.diagramHidden ?? false;
    services.byId("workflow-source").hidden = previousPanel?.sourceHidden ?? true;
    this.nodeSpecPreviousPanel = null;
    services.byId("workflow-linked-back").hidden = true;
    this.updateSpecSectionNavigation();
    return true;
  }

  /** Renders the spec preview from the current editor data. */
  renderSpecPreview() {
    const active = this.activeSpecPreview;
    if (!active) return;
    const { services } = this;
    const preview = services.byId("workflow-node-spec-preview");
    const document = preview.ownerDocument;
    const currentNavigation = active.navigation[active.navigationIndex];
    const linkedSpec = active.linkedSpecs[currentNavigation.fileIndex];
    const reference = currentNavigation.reference;
    const file = document.createElement("pre");
    file.className = "workflow-spec-file";
    const section = getMarkdownSectionRange(
      linkedSpec.source,
      reference.sectionLineIndex,
      reference.lineIndex
    );
    const lines = linkedSpec.source.split(/\r?\n/);
    lines.forEach((text, lineIndex) => {
      const line = document.createElement("span");
      line.className = "workflow-spec-line";
      line.dataset.lineIndex = String(lineIndex);
      if (lineIndex >= section.start && lineIndex <= section.end) {
        line.classList.add("workflow-spec-section-target");
      }
      const link = lineIndex === reference.lineIndex
        ? findMarkdownSpecLink(text, reference.columnIndex)
        : null;
      if (link) {
        const before = document.createElement("span");
        before.textContent = text.slice(0, link.index);
        line.append(before);
        const target = document.createElement("span");
        target.className = "workflow-spec-link-target";
        target.textContent = link[0];
        line.append(target);
        const after = document.createElement("span");
        after.textContent = text.slice(link.index + link[0].length);
        line.append(after);
      } else {
        line.textContent = text;
      }
      file.append(line);
    });

    preview.setAttribute(
      "aria-label",
      `Behavior spec preview: ${linkedSpec.filePath}`
    );
    preview.replaceChildren(file);
    preview.scrollTop = 0;
    services.byId("workflow-spec-file-select").value = linkedSpec.filePath;
    this.updateSpecSectionNavigation();

    const target = file.querySelector(
      `[data-line-index="${reference.sectionLineIndex}"]`
    );
    if (target) {
      const previewTop = preview.getBoundingClientRect().top;
      preview.scrollTop += target.getBoundingClientRect().top - previewTop;
    }
  }

  /** Moves the spec reference for the current editor state. */
  moveSpecReference(offset) {
    const active = this.activeSpecPreview;
    if (!active || active.navigation.length < 2) return;
    active.navigationIndex =
      (active.navigationIndex + offset + active.navigation.length) %
      active.navigation.length;
    this.renderSpecPreview();
  }

  /** Selects the spec file and updates the related editor state. */
  selectSpecFile(filePath) {
    const active = this.activeSpecPreview;
    if (!active) return;
    const navigationIndex = active.navigation.findIndex((entry) =>
      active.linkedSpecs[entry.fileIndex].filePath === filePath
    );
    if (navigationIndex < 0) return;
    active.navigationIndex = navigationIndex;
    this.renderSpecPreview();
  }

  /** Updates the spec section navigation to reflect the latest editor state. */
  updateSpecSectionNavigation() {
    const { services } = this;
    const active = this.activeSpecPreview;
    const count = active?.navigation.length || 0;
    const navigation = services.byId("workflow-spec-section-navigation");
    navigation.hidden = !active;
    services.byId("workflow-spec-section-position").textContent = active
      ? `${active.navigationIndex + 1} of ${count}`
      : "";
    services.byId("workflow-node-spec-preview").hidden = !active;
    services.byId("workflow-spec-file-select").hidden =
      !active || active.linkedSpecs.length < 2;
    services.byId("workflow-spec-section-previous").disabled =
      !active || count < 2;
    services.byId("workflow-spec-section-next").disabled =
      !active || count < 2;
  }

  /** Selects the node and updates the related editor state. */
  selectNode(nodeId, link, warning = null) {
    if (this.state.selectedWorkflowNodeId !== nodeId) {
      this.setWorkflowPlacementPicking(false, false);
    }
    this.services.byId("workflow-diagram")
      .querySelectorAll("g.node.selected")
      .forEach((node) => {
        node.classList.remove("selected");
        this.setNodeSelectionHighlight(node, false);
      });
    this.services.byId("workflow-diagram")
      .querySelectorAll(".workflow-edge-selected")
      .forEach((edge) => edge.classList.remove("workflow-edge-selected"));
    const selected = [...this.services.byId("workflow-diagram").querySelectorAll("g.node")]
      .find((node) => this.getNodeId(node) === nodeId);
    selected?.classList.add("selected");
    if (selected) this.setNodeSelectionHighlight(selected, true);
    this.state.selectedWorkflowNodeId = nodeId;
    this.selectedWorkflowEdgeId = null;
    this.updateWorkflowSelectionOverlay();
    this.renderGraphControls();
    this.services.renderInspector?.();
    const targetWarning = warning || this.linkWarnings.get(nodeId) ||
      (!link ? `Workflow node "${nodeId}" has no SpecUX placement link.` : null);
    if (targetWarning) {
      this.workflowTargetWarning = targetWarning;
      this.renderWorkflowWarnings();
      return Promise.resolve();
    }
    this.workflowTargetWarning = null;
    const selectionVersion = ++this.selectionVersion;
    const workflowScreenIndex = this.state.workflowScreenIndex;
    const workflowPath = this.state.activeWorkflowPath;
    this.selectionQueue = this.selectionQueue.then(async () => {
      if (selectionVersion !== this.selectionVersion) return;
      try {
        const result = await this.services.showWorkflowNode(
          link,
          workflowScreenIndex,
          workflowPath
        );
        this.workflowTargetWarning = result?.warning || null;
        this.renderWorkflowWarnings();
        if (result?.warning) return;
        this.activeSpecPreview = null;
        this.updateSpecLinkSelection();
        this.updateSpecSectionNavigation();
      } catch (error) {
        const status = this.services.byId("workflow-status");
        status.textContent = error.message || String(error);
        status.classList.add("error");
      }
    });
    return this.selectionQueue;
  }
}
