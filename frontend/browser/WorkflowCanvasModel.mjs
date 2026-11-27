import {
  parseWorkflowGraph,
  serializeWorkflowGraph,
  syncWorkflowRootClass
} from "./WorkflowGraphModel.mjs";
import { routeWorkflowEdges } from "./WorkflowEdgeRouter.mjs";

/** Owns Mermaid graph state, transient node positions, and edge-route calculation. */
export class WorkflowCanvasModel {
  /** Initializes the model from Mermaid source and an optional position map. */
  constructor(source, positions = new Map()) {
    this.positions = positions;
    this.routes = [];
    this.setSource(source);
  }

  /** Replaces Mermaid source and drops positions for nodes no longer in the graph. */
  setSource(source) {
    if (typeof source !== "string") {
      throw new TypeError("Workflow canvas source must be a string.");
    }
    this.source = source;
    this.graph = parseWorkflowGraph(source);
    this.routes = [];
    this.prunePositions();
    return this.graph;
  }

  /** Commits an edited graph and returns its Mermaid source representation. */
  setGraph(graph) {
    if (!graph?.editable) {
      throw new Error("This workflow cannot be edited in the graph view.");
    }
    syncWorkflowRootClass(graph);
    this.graph = graph;
    this.source = serializeWorkflowGraph(graph);
    this.routes = [];
    this.prunePositions();
    return this.source;
  }

  /** Stores a finite transient center for a workflow node. */
  setNodePosition(nodeId, position) {
    if (!nodeId || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) {
      throw new TypeError("Workflow node positions must have finite x and y coordinates.");
    }
    this.positions.set(nodeId, { x: position.x, y: position.y });
  }

  /** Returns a node's current transient center, if it has been positioned. */
  getNodePosition(nodeId) {
    return this.positions.get(nodeId) || null;
  }

  /** Removes one transient node center. */
  removeNodePosition(nodeId) {
    return this.positions.delete(nodeId);
  }

  /** Clears transient node centers without changing Mermaid source. */
  clearPositions() {
    this.positions.clear();
  }

  /** Routes current graph edges from supplied SVG-coordinate node bounds. */
  routeEdges(boundsById) {
    if (!this.graph.editable) return [];
    this.routes = routeWorkflowEdges(this.graph.edges, boundsById, this.routes);
    return this.routes;
  }

  /** Removes transient positions for nodes absent from the editable graph. */
  prunePositions() {
    if (!this.graph.editable) return;
    const nodeIds = new Set(this.graph.nodes.map(({ id }) => id));
    for (const nodeId of this.positions.keys()) {
      if (!nodeIds.has(nodeId)) this.positions.delete(nodeId);
    }
  }
}
