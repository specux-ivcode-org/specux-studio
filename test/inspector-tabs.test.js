const assert = require("node:assert/strict");
const test = require("node:test");

function createInspectorElement(tagName, className = "", textContent = "") {
  const attributes = new Map();
  const listeners = new Map();
  return {
    tagName,
    className,
    textContent,
    children: [],
    attributes,
    listeners,
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { attributes.set(name, value); },
    addEventListener(type, listener) { listeners.set(type, listener); }
  };
}

/** Screen Details exposes two tabs and combines all contextual content in Properties. */
test("combines Screen State and spec/workflow details in the Properties tab", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");

  function element(tagName, className = "", textContent = "") {
    const attributes = new Map();
    const listeners = new Map();
    return {
      tagName,
      className,
      textContent,
      children: [],
      attributes,
      listeners,
      dataset: {},
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      setAttribute(name, value) { attributes.set(name, value); },
      addEventListener(type, listener) { listeners.set(type, listener); },
      focus() { this.focused = true; }
    };
  }

  const screen = { name: "Home" };
  const panel = element("div", "inspector-content");
  panel.parentElement = {
    scrollTop: 0,
    classList: { toggle() {} }
  };
  panel.querySelector = (selector) => {
    const match = selector.match(/data-inspector-tab="([^"]+)"/);
    if (!match) return null;
    return panel.children[0].children.find((tab) =>
      tab.dataset.inspectorTab === match[1]
    );
  };

  let renderer;
  const services = {
    element,
    byId: () => panel,
    renderInspector() {
      panel.replaceChildren();
      renderer.renderScreenEditorDetails(panel, screen, null, null, false);
    }
  };
  renderer = new InspectorRenderer({
    state: {
      screens: [{ file: "screens/home/screen.yml" }],
      activeScreenIndex: 0,
      activeInstancePath: []
    },
    services
  });
  renderer.renderScreenProperties = (target) =>
    target.append(element("section", "screen-properties"));
  renderer.renderInstanceDetails = (target) =>
    target.append(element("section", "instance-properties"));
  renderer.renderScreenStatesDetails = (target) =>
    target.append(element("section", "screen-states"));
  renderer.renderSpecsWorkflowsDetails = (target) =>
    target.append(element("section", "screen-specs-workflows"));
  renderer.renderLayersDetails = (target) =>
    target.append(element("section", "screen-layers"));

  renderer.screenDetailsTab = "specs-workflows";
  renderer.renderScreenEditorDetails(panel, screen, null, null, false);
  let [tabList, content] = panel.children;
  assert.deepEqual(tabList.children.map((tab) => tab.textContent), [
    "Properties",
    "Layers"
  ]);
  assert.equal(tabList.attributes.get("role"), "tablist");
  assert.equal(content.attributes.get("aria-labelledby"), "screen-details-tab-properties");
  assert.deepEqual(content.children.map((section) => section.className), [
    "screen-properties",
    "screen-specs-workflows",
    "screen-states"
  ]);

  tabList.children[1].listeners.get("click")();
  [tabList, content] = panel.children;
  assert.equal(tabList.children[1].attributes.get("aria-selected"), "true");
  assert.deepEqual(content.children.map((section) => section.className), ["screen-layers"]);

  let prevented = false;
  tabList.children[1].listeners.get("keydown")({
    key: "ArrowRight",
    preventDefault() { prevented = true; }
  });
  [tabList, content] = panel.children;
  assert.equal(prevented, true);
  assert.equal(tabList.children[0].focused, true);
  assert.equal(tabList.children[0].attributes.get("aria-selected"), "true");
  assert.equal(content.attributes.get("aria-labelledby"), "screen-details-tab-properties");
  assert.deepEqual(content.children.map((section) => section.className), [
    "screen-properties",
    "screen-specs-workflows",
    "screen-states"
  ]);

  const instance = { id: "add-item" };
  let screenStateDetailsRendered = false;
  renderer.renderScreenProperties = () => assert.fail("Screen properties rendered for a placement");
  renderer.renderInstanceDetails = (target, selectedInstance) => {
    assert.equal(selectedInstance, instance);
    target.append(element("section", "instance-properties"));
  };
  renderer.renderSpecsWorkflowsDetails = (target, _screen, selectedInstance) => {
    assert.fail(`Screen spec/workflow details rendered for placement ${selectedInstance?.id}`);
  };
  renderer.renderScreenStatesDetails = () => { screenStateDetailsRendered = true; };
  panel.replaceChildren();
  renderer.renderScreenEditorDetails(panel, screen, instance, null, false);
  [, content] = panel.children;
  assert.deepEqual(content.children.map((section) => section.className), ["instance-properties"]);
  assert.equal(screenStateDetailsRendered, false);
});

test("placement details place the placement spec action below placement metadata", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");

  function element(tagName, className = "", textContent = "") {
    return {
      tagName,
      className,
      textContent,
      children: [],
      attributes: new Map(),
      append(...children) { this.children.push(...children); },
      setAttribute(name, value) { this.attributes.set(name, value); },
      addEventListener() {},
      classList: { toggle() {} }
    };
  }

  const renderer = new InspectorRenderer({
    state: {
      screens: [{ id: "home", file: "screens/home/screen.yml" }],
      activeScreenIndex: 0,
      activeInstancePath: ["add-item"],
      workflowSources: new Map()
    },
    services: {
      element,
      createSpecForInstance: async () => {},
      showFatalError() {}
    }
  });
  const panel = element("div");
  renderer.renderMaterialPlacementHeader(
    panel,
    { id: "add-item" },
    {
      id: "button",
      data: { name: "Button", type: "button" },
      file: "materials/button.stml"
    }
  );

  assert.deepEqual(panel.children.map((child) => child.className), [
    "section-title",
    "placement-properties-table",
    "section-title",
    "spec-action-button"
  ]);
  assert.equal(panel.children[0].textContent, "Material placement");
  assert.equal(panel.children[2].textContent, "Placement spec");
  assert.equal(panel.children[3].textContent, "Open or create placement spec");
});

test("renders placement metadata as label/value rows in a table", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");

  function element(tagName, className = "", textContent = "") {
    return {
      tagName,
      className,
      textContent,
      children: [],
      attributes: new Map(),
      append(...children) { this.children.push(...children); },
      setAttribute(name, value) { this.attributes.set(name, value); },
      addEventListener() {}
    };
  }

  const renderer = new InspectorRenderer({
    state: {},
    services: { element }
  });
  const panel = element("div");
  renderer.renderMaterialPlacementHeader(
    panel,
    { id: "welcome-banner" },
    {
      id: "welcome-material",
      data: { name: "Welcome banner", type: "html" },
      file: "materials/welcome.stml"
    }
  );

  const table = panel.children.find((child) =>
    child.className === "placement-properties-table"
  );
  const rows = table.children[0].children;
  assert.equal(table.tagName, "table");
  assert.equal(table.attributes.get("aria-label"), "Placement properties");
  assert.deepEqual(rows.slice(0, 3).map((row) =>
    row.children.map((cell) => cell.textContent)
  ), [
    ["Placement ID", "welcome-banner"],
    ["Material", "Welcome banner"],
    ["Type", "html"]
  ]);
  const [fileLabel, fileCell] = rows[3].children;
  assert.equal(fileLabel.textContent, "File");
  assert.equal(fileCell.children[0].children[0].textContent, "materials/welcome.stml");
  assert.equal(fileCell.children[0].children[1].textContent, "Edit");
  assert.equal(
    fileCell.children[0].children[1].attributes.get("aria-label"),
    "Edit shared Material"
  );
  assert.equal(panel.children.filter((child) =>
    child.className.includes("placement-properties-edit-button")
  ).length, 0);
  assert.equal(rows[0].children[0].attributes.get("scope"), "row");
});

test("renders Placement Transformation before Instance Variables", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const renderOrder = [];
  const renderer = new InspectorRenderer({
    state: {
      screens: [{ data: {}, file: "screens/home/screen.yml" }],
      activeScreenIndex: 0,
      activeInstancePath: ["add-item"],
      materialFiles: new Map()
    },
    services: {
      getActivePreviewStateId: () => "default"
    }
  });
  renderer.renderMaterialPlacementHeader = () => renderOrder.push("Material placement");
  renderer.renderMaterialPlacementTransform = () => renderOrder.push("Placement Transformation");
  renderer.renderInstanceVariables = () => renderOrder.push("Instance Variables");
  renderer.renderRemovePlacementButton = () => renderOrder.push("Remove placement");

  renderer.renderMaterialPlacementDetails(
    {},
    { id: "add-item" },
    { data: { attributes: {} } }
  );

  assert.deepEqual(renderOrder, [
    "Material placement",
    "Placement Transformation",
    "Instance Variables",
    "Remove placement"
  ]);
});

test("pairs placement transform axes and leaves rotation last", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");

  function element(tagName, className = "", textContent = "") {
    return {
      tagName,
      className,
      textContent,
      children: [],
      append(...children) { this.children.push(...children); }
    };
  }

  const renderer = new InspectorRenderer({
    state: {},
    services: {
      element,
      appendEditableField(parent, label) {
        parent.append(element("div", "editor-field", label));
      }
    }
  });
  const panel = element("div");
  renderer.renderEditablePlacementTransform(
    panel,
    {
      position: { x: 10, y: 20 },
      size: { width: 120, height: 48 },
      scale: { x: 1.5, y: 2 },
      rotation: 30
    },
    {}
  );

  assert.deepEqual(panel.children.slice(0, 3).map((row) =>
    row.children.map((field) => field.textContent)
  ), [
    ["Position X", "Position Y"],
    ["Width", "Height"],
    ["Transform scale X", "Transform scale Y"]
  ]);
  assert.equal(panel.children[3].className, "editor-field");
  assert.equal(panel.children[3].textContent, "Rotation");
});

test("renders inspector content without a generic Details heading", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    parentElement: { classList: { toggle() {} } },
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
    querySelector() { return null; }
  };
  const renderer = new InspectorRenderer({
    state: {
      viewingProject: true,
      viewingTheme: false,
      viewingSpec: false,
      viewingMaterialFile: false,
      viewingWorkflow: false
    },
    services: {
      byId: () => panel,
      element: (tagName, className) => ({ tagName, className })
    }
  });
  renderer.renderProjectDetails = (target) =>
    target.append({ tagName: "section", className: "project-details" });

  renderer.render();

  assert.deepEqual(panel.children, [{ tagName: "section", className: "project-details" }]);
});

test("shows general workflow Details when no node is selected", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    parentElement: { classList: { toggle() {} } },
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
    querySelector() { return null; }
  };
  const renderer = new InspectorRenderer({
    state: {
      viewingProject: false,
      viewingTheme: false,
      viewingSpec: false,
      viewingMaterialFile: false,
      viewingWorkflow: true,
      selectedWorkflowNodeId: null,
      screens: [{ data: { materials: [] } }],
      activeScreenIndex: 0,
      activeInstancePath: [],
      materialFiles: new Map()
    },
    services: {
      byId: () => panel,
      getActivePreviewStateId: () => "default"
    }
  });
  renderer.renderScreenEditorDetails = (target) =>
    target.append({ className: "screen-details" });
  renderer.renderSelectedWorkflowNodeDetails = (target) =>
    target.append({ className: "workflow-node-details" });
  renderer.renderWorkflowDetails = (target) =>
    target.append({ className: "workflow-details" });

  renderer.keepScreenDetails = true;
  renderer.render();
  assert.deepEqual(panel.children, [{ className: "workflow-details" }]);

  renderer.keepScreenDetails = false;
  renderer.render();
  assert.deepEqual(panel.children, [{ className: "workflow-details" }]);
});

test("renders and updates the workflow header description in general Details", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    append(...children) { this.children.push(...children); }
  };
  const workflowPath = "screens/home/workflows/main.mmd";
  const fields = new Map();
  const updates = [];
  const renderer = new InspectorRenderer({
    state: {
      activeWorkflowPath: workflowPath,
      workflowSources: new Map([[workflowPath, [
        "---",
        "Current workflow description",
        "Keep this guidance line.",
        "---",
        "flowchart LR"
      ].join("\n")]])
    },
    services: {
      element: createInspectorElement,
      appendEditableField: (parent, label, value, onChange, options) => {
        fields.set(label, { value, onChange, options });
      },
      canEditWorkflowDescription: () => true,
      updateWorkflowDescription: (value) => updates.push(value)
    }
  });

  renderer.renderWorkflowDetails(panel);

  assert.equal(
    fields.get("Description").value,
    "Current workflow description\nKeep this guidance line."
  );
  assert.equal(fields.get("Description").options.id, "workflow-description");
  assert.equal(fields.get("Description").options.multiline, true);
  assert.equal(fields.get("Description").options.disabled, false);
  assert.ok(panel.children.some((child) =>
    child.className === "detail-value" && child.textContent === workflowPath
  ));
  fields.get("Description").onChange("Revised workflow description");
  assert.deepEqual(updates, ["Revised workflow description"]);
});

test("shows the selected workflow node identity and linked target in Details", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    append(...children) { this.children.push(...children); }
  };
  const workflowPath = "screens/home/workflows/main.mmd";
  const source = [
    "flowchart LR",
    '  addItem["Add item"]',
    '  click addItem href "specux://screen/home/screen.yml?placement=activity-card&state=add-item-open"'
  ].join("\n");
  const renderer = new InspectorRenderer({
    state: {
      activeWorkflowPath: workflowPath,
      selectedWorkflowNodeId: "addItem",
      workflowSources: new Map([[workflowPath, source]]),
      screens: [{ id: "home", data: { name: "Home" } }],
      activeScreenIndex: 0,
      activeInstancePath: []
    },
    services: { element: createInspectorElement }
  });

  renderer.renderSelectedWorkflowNodeDetails(panel);

  assert.deepEqual(panel.children
    .filter((child) => child.className.includes("workflow-node-section-title"))
    .map((child) => child.textContent), [
    "Node properties",
    "Node Link",
    "Edges"
  ]);
  const details = [];
  for (let index = 0; index < panel.children.length - 1; index += 1) {
    const label = panel.children[index];
    if (label.className !== "detail-label") continue;
    details.push([label.textContent, panel.children[index + 1].textContent]);
  }
  assert.deepEqual(details.slice(0, 6), [
    ["Node ID", "addItem"],
    ["Name", "Add item"],
    ["Shape", "Rectangle"],
    ["Click Link", "specux://screen/home/screen.yml?placement=activity-card&state=add-item-open"],
    ["Screen", "Home (home)"],
    ["Screen State", "add-item-open"]
  ]);
  assert.equal(panel.children.some((child) =>
    child.className === "workflow-edge-empty" &&
    child.textContent === "No incoming or outgoing edges"
  ), true);
  const placementDetails = panel.children.find((child) =>
    child.className === "detail-value workflow-placement-value"
  );
  assert.equal(placementDetails.children[0].children[0].textContent, "Placements");
  assert.equal(
    placementDetails.children[1].children[0].children[0].textContent,
    "activity-card"
  );
  assert.equal(placementDetails.children[1].children[0].children[1].disabled, true);
});

test("renders removable placement badges and toggles linked-preview picking", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = createInspectorElement("div", "inspector-content");
  const workflowPath = "screens/home/workflows/main.mmd";
  const source = [
    "flowchart LR",
    '  addItem["Add item"]',
    '  click addItem href "specux://screen/home/screen.yml?placement=card&placement=actions.save"'
  ].join("\n");
  const removed = [];
  let picking = false;
  let toggles = 0;
  const renderer = new InspectorRenderer({
    state: {
      activeWorkflowPath: workflowPath,
      selectedWorkflowNodeId: "addItem",
      workflowSources: new Map([[workflowPath, source]]),
      screens: [{ id: "home", data: { name: "Home" } }],
      activeScreenIndex: 0,
      activeInstancePath: []
    },
    services: {
      element: createInspectorElement,
      appendEditableField() {},
      canRenderWorkflowNodeProperties: () => true,
      isWorkflowGraphEditingEnabled: () => true,
      isWorkflowStartNode: () => false,
      getScreenPreviewStates: () => [{ id: "default", name: "Default" }],
      isWorkflowPlacementPicking: () => picking,
      toggleWorkflowPlacementPicking: () => {
        picking = !picking;
        toggles += 1;
      },
      removeWorkflowPlacementTarget: (placementId) => removed.push(placementId)
    }
  });

  renderer.renderSelectedWorkflowNodeDetails(panel);
  let placementDetails = panel.children.find((child) =>
    child.className === "detail-value workflow-placement-value"
  );
  const badges = placementDetails.children[1].children;
  assert.deepEqual(badges.map((badge) => badge.children[0].textContent), [
    "card",
    "actions.save"
  ]);
  badges[0].children[1].listeners.get("click")();
  assert.deepEqual(removed, ["card"]);

  placementDetails.children[0].children[1].listeners.get("click")();
  assert.equal(toggles, 1);
  assert.equal(picking, true);

  panel.children = [];
  renderer.renderSelectedWorkflowNodeDetails(panel);
  placementDetails = panel.children.find((child) =>
    child.className === "detail-value workflow-placement-value"
  );
  assert.equal(placementDetails.children[0].children[1].textContent, "Done");
  assert.equal(placementDetails.children[0].children[1].attributes.get("aria-pressed"), "true");
  assert.ok(placementDetails.children.some((child) =>
    child.className === "workflow-placement-picker-hint"
  ));
});

test("renders workflow node Click Link as a read-only detail", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    append(...children) { this.children.push(...children); }
  };
  const workflowPath = "screens/home/workflows/main.mmd";
  const source = [
    "flowchart LR",
    '  addItem["Add item"]',
    '  click addItem href "specux://screen/home/screen.yml?placement=activity-card&state=editing"'
  ].join("\n");
  const fields = new Map();
  const updates = [];
  let graphEditingEnabled = true;
  let isStartNode = false;
  const renderer = new InspectorRenderer({
    state: {
      activeWorkflowPath: workflowPath,
      selectedWorkflowNodeId: "addItem",
      workflowSources: new Map([[workflowPath, source]]),
      screens: [
        { id: "home", data: { id: "home", name: "Home" } },
        { id: "settings", data: { id: "settings", name: "Settings" } }
      ],
      activeScreenIndex: 0,
      activeInstancePath: []
    },
    services: {
      element: createInspectorElement,
      appendEditableField: (parent, label, value, onChange, options) => {
        fields.set(label, { value, onChange, options });
      },
      getScreenPreviewStates: () => [
        { id: "default", name: "Default" },
        { id: "editing", name: "Editing" }
      ],
      canRenderWorkflowNodeProperties: () => true,
      isWorkflowGraphEditingEnabled: () => graphEditingEnabled,
      isWorkflowStartNode: () => isStartNode,
      updateWorkflowNodeLabel: (value) => updates.push(["label", value]),
      updateWorkflowNodeShape: (value) => updates.push(["shape", value]),
      updateWorkflowNodeScreen: (value) => updates.push(["screen", value]),
      updateWorkflowNodeState: (value) => updates.push(["state", value])
    }
  });

  renderer.renderSelectedWorkflowNodeDetails(panel);

  assert.equal(fields.get("Name").value, "Add item");
  assert.equal(fields.get("Shape").value, "rectangle");
  assert.deepEqual(fields.get("Shape").options.selectOptions, [
    { value: "rectangle", label: "Rectangle" },
    { value: "stadium", label: "Stadium" },
    { value: "double-circle", label: "Double circle" }
  ]);
  assert.equal(fields.has("Click Link"), false);
  const detailPairs = [];
  for (let index = 0; index < panel.children.length - 1; index += 1) {
    if (panel.children[index].className === "detail-label") {
      detailPairs.push([
        panel.children[index].textContent,
        panel.children[index + 1].textContent
      ]);
    }
  }
  assert.ok(detailPairs.some(([label, value]) =>
    label === "Click Link" &&
    value === "specux://screen/home/screen.yml?placement=activity-card&state=editing"
  ));
  assert.equal(fields.get("Screen").value, "home");
  assert.deepEqual(fields.get("Screen").options.selectOptions, [
    { value: "home", label: "Home (home)" },
    { value: "settings", label: "Settings (settings)" }
  ]);
  assert.equal(fields.get("Screen State").value, "editing");
  assert.deepEqual(fields.get("Screen State").options.selectOptions, [
    { value: "default", label: "Default" },
    { value: "editing", label: "Editing (editing)" }
  ]);
  fields.get("Name").onChange("Updated name");
  fields.get("Shape").onChange("stadium");
  fields.get("Screen").onChange("settings");
  fields.get("Screen State").onChange("default");
  assert.deepEqual(updates, [
    ["label", "Updated name"],
    ["shape", "stadium"],
    ["screen", "settings"],
    ["state", "default"]
  ]);
  assert.ok(detailPairs.some(([label, value]) =>
    label === "Node ID" && value === "addItem"
  ));
  assert.equal(detailPairs.some(([label]) => label === "Screen name"), false);
  assert.equal(detailPairs.some(([label]) => label === "State description"), false);

  graphEditingEnabled = false;
  panel.children = [];
  fields.clear();
  renderer.renderSelectedWorkflowNodeDetails(panel);
  assert.ok(fields.has("Name"));
  assert.ok(fields.has("Shape"));
  assert.equal(fields.has("Click Link"), false);
  assert.ok(fields.has("Screen"));
  assert.ok(fields.has("Screen State"));
  assert.equal(fields.get("Name").options.disabled, true);
  assert.equal(fields.get("Shape").options.disabled, true);
  assert.equal(fields.get("Screen").options.disabled, true);
  assert.equal(fields.get("Screen State").options.disabled, true);

  isStartNode = true;
  graphEditingEnabled = true;
  panel.children = [];
  fields.clear();
  renderer.renderSelectedWorkflowNodeDetails(panel);
  assert.equal(fields.has("Screen"), false);
  assert.equal(fields.has("Screen State"), true);
  assert.ok(panel.children.some((child) =>
    child.className === "readonly-label" &&
    child.textContent.includes("owning Screen")
  ));
});

test("shows selected workflow edge details and edits its label", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    parentElement: { scrollTop: 0, classList: { toggle() {} } },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    querySelector() { return null; }
  };
  const workflowPath = "screens/home/workflows/main.mmd";
  const source = [
    "flowchart LR",
    '  first["First step"]',
    '  second["Second step"]',
    "  first -->|Continue| second"
  ].join("\n");
  const fields = new Map();
  const updates = [];
  const renderer = new InspectorRenderer({
    state: {
      activeWorkflowPath: workflowPath,
      selectedWorkflowNodeId: "first",
      selectedWorkflowEdgeId: "edge-1",
      workflowSources: new Map([[workflowPath, source]]),
      viewingWorkflow: true
    },
    services: {
      byId: () => panel,
      element: (tagName, className, textContent) => ({
        tagName,
        className,
        textContent
      }),
      appendEditableField: (parent, label, value, onChange, options) => {
        fields.set(label, { value, onChange, options });
      },
      isWorkflowGraphEditingEnabled: () => true,
      updateWorkflowEdgeLabel: (edgeId, label) => updates.push([edgeId, label]),
      updateWorkflowEdgeType: (edgeId, type) => updates.push([edgeId, type])
    }
  });

  renderer.render();

  assert.equal(fields.get("Type").value, "arrow");
  assert.equal(fields.get("Type").options.id, "workflow-edge-type");
  assert.deepEqual(fields.get("Type").options.selectOptions, [
    { value: "arrow", label: "Solid arrow" },
    { value: "dotted-arrow", label: "Dotted/dashed arrow" },
    { value: "thick-arrow", label: "Thick arrow" }
  ]);
  assert.equal(fields.get("Label").value, "Continue");
  assert.equal(fields.get("Label").options.id, "workflow-edge-label");
  fields.get("Type").onChange("dotted-arrow");
  fields.get("Label").onChange("Complete");
  assert.deepEqual(updates, [
    ["edge-1", "dotted-arrow"],
    ["edge-1", "Complete"]
  ]);
  const detailPairs = [];
  for (let index = 0; index < panel.children.length - 1; index += 1) {
    if (panel.children[index].className === "detail-label") {
      detailPairs.push([
        panel.children[index].textContent,
        panel.children[index + 1].textContent
      ]);
    }
  }
  assert.deepEqual(detailPairs, [["From", "First step"], ["To", "Second step"]]);
  assert.equal(panel.children[0].textContent, "Selected workflow edge");
});

test("lists connected edges without expanding attached Screen and placement properties", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    parentElement: { scrollTop: 0, classList: { toggle() {} } },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    querySelector() { return null; }
  };
  const workflowPath = "screens/home/workflows/main.mmd";
  const screen = {
    id: "home",
    name: "Home",
    description: "Account overview",
    "preview-states": [{ id: "default", name: "Default" }, {
      id: "add-item-open",
      name: "Add item dialog open",
      description: "The add-item dialog is visible."
    }]
  };
  const source = [
    "flowchart LR",
    '  home["Home"]',
    '  addItem["Add item"]',
    '  activity["Recent activity"]',
    '  done["Done"]',
    "  home -->|Open add item| addItem",
    "  addItem -->|Show activity| activity",
    "  addItem --> done",
    '  click addItem href "specux://screen/home/screen.yml?placement=activity-card&state=add-item-open"'
  ].join("\n");
  const placement = {
    id: "activity-card",
    src: "materials/activity-card.stml",
    position: { x: 24, y: 48 },
    size: { width: 300, height: 120 },
    rotation: 2,
    attributes: { status: "recent" }
  };
  screen.materials = [placement];
  const renderer = new InspectorRenderer({
    state: {
      viewingWorkflow: true,
      viewingProject: false,
      viewingTheme: false,
      viewingSpec: false,
      viewingMaterialFile: false,
      activeWorkflowPath: workflowPath,
      selectedWorkflowNodeId: "addItem",
      workflowSources: new Map([[workflowPath, source]]),
      screens: [{ id: "home", file: "screens/home/screen.yml", data: screen }],
      activeScreenIndex: 0,
      activeInstancePath: [],
      materialFiles: new Map([["materials/activity-card.stml", {
        data: { name: "Activity card", type: "html" },
        file: "materials/activity-card.stml"
      }]])
    },
    services: {
      byId: () => panel,
      element: (tagName, className, textContent) => ({
        tagName,
        className,
        textContent,
        children: [],
        attributes: {},
        append(...children) { this.children.push(...children); },
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener() {}
      }),
      getScreenPreviewStates: (value) => value["preview-states"],
      resolvePlacementForState: (value) => value,
      getElementLabel: () => "Activity card"
    }
  });
  renderer.keepScreenDetails = true;

  renderer.render();

  const details = [];
  for (let index = 0; index < panel.children.length - 1; index += 1) {
    if (panel.children[index].className === "detail-label") {
      details.push([
        panel.children[index].textContent,
        panel.children[index + 1].textContent
      ]);
    }
  }
  assert.ok(details.some(([label, value]) =>
    label === "Node ID" && value === "addItem"
  ));
  assert.equal(details.some(([label]) => label === "Screen name"), false);
  assert.equal(details.some(([label]) => label === "Screen ID"), false);
  assert.equal(details.some(([label]) => label === "Description"), false);
  assert.equal(details.some(([label]) => label === "State description"), false);
  assert.equal(details.some(([label]) => label === "Material"), false);
  assert.equal(details.some(([label]) => label === "Position"), false);
  assert.equal(details.some(([label]) => label === "Size"), false);
  assert.equal(details.some(([label]) => label === "status"), false);
  assert.deepEqual(panel.children
    .filter((child) => child.className.includes("workflow-node-section-title"))
    .map((child) => child.textContent), [
    "Node properties",
    "Node Link",
    "Edges"
  ]);
  const outgoingIndex = panel.children.findIndex((child) =>
    child.className === "screen-property-box workflow-edge-box" &&
    child.children[0].children[0].textContent === "Outgoing edges"
  );
  const incomingIndex = panel.children.findIndex((child) =>
    child.className === "screen-property-box workflow-edge-box" &&
    child.children[0].children[0].textContent === "Incoming edges"
  );
  assert.ok(outgoingIndex >= 0);
  assert.ok(incomingIndex > outgoingIndex);
  const outgoingList = panel.children[outgoingIndex].children[1];
  const incomingList = panel.children[incomingIndex].children[1];
  assert.equal(outgoingList.getAttribute?.("role") || outgoingList.attributes.role, "list");
  assert.equal(incomingList.getAttribute?.("role") || incomingList.attributes.role, "list");
  assert.deepEqual(outgoingList.children.map((row) => row.children.map((cell) =>
    cell.textContent
  )), [
    ["Show activity", "Recent activity"],
    ["Unlabeled edge", "Done"]
  ]);
  assert.deepEqual(incomingList.children.map((row) => row.children.map((cell) =>
    cell.textContent
  )), [
    ["Home", "Open add item"]
  ]);
  assert.ok(outgoingList.children.every((row) =>
    row.tagName === "div" && row.attributes.role === "listitem"
  ));
  assert.ok(incomingList.children.every((row) =>
    row.tagName === "div" && row.attributes.role === "listitem"
  ));
});

test("shows an unlinked selected workflow node and its missing target", async () => {
  const { InspectorRenderer } = await import("../frontend/browser/InspectorRenderer.mjs");
  const panel = {
    children: [],
    append(...children) { this.children.push(...children); }
  };
  const workflowPath = "screens/home/workflows/main.mmd";
  const renderer = new InspectorRenderer({
    state: {
      activeWorkflowPath: workflowPath,
      selectedWorkflowNodeId: "draft",
      workflowSources: new Map([[workflowPath, 'flowchart TD\n  draft["Draft step"]']]),
      screens: [{ id: "home", data: { name: "Home" } }],
      activeScreenIndex: 0,
      activeInstancePath: []
    },
    services: { element: createInspectorElement }
  });

  renderer.renderSelectedWorkflowNodeDetails(panel);

  const details = [];
  for (let index = 0; index < panel.children.length - 1; index += 1) {
    const label = panel.children[index];
    if (label.className !== "detail-label") continue;
    details.push([label.textContent, panel.children[index + 1].textContent]);
  }
  assert.deepEqual(details.slice(0, 4), [
    ["Node ID", "draft"],
    ["Name", "Draft step"],
    ["Shape", "Rectangle"],
    ["Click Link", "No Click Link"]
  ]);
  assert.ok(details.some(([label, value]) =>
    label === "Target" && value === "No Screen target"
  ));
});
