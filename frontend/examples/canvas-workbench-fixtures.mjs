export const screenCanvasFixtures = {
  "card-layout": {
    name: "Card layout",
    canvas: { width: 1200, height: 800 },
    screen: {
      id: "workbench",
      data: {
        name: "Card layout",
        layers: [
          { id: "foreground", name: "Foreground" },
          { id: "background", name: "Background" }
        ],
        materials: [
          {
            id: "heading",
            src: "materials/heading.stml",
            layer: "foreground",
            position: { x: 90, y: 70 },
            size: { width: 360, height: 70 }
          },
          {
            id: "card",
            src: "materials/card.stml",
            layer: "background",
            position: { x: 120, y: 190 },
            size: { width: 390, height: 250 }
          },
          {
            id: "actions",
            type: "group",
            layer: "foreground",
            position: { x: 560, y: 220 },
            size: { width: 325, height: 52 },
            children: [
              {
                id: "save",
                src: "materials/button.stml",
                position: { x: 0, y: 0 },
                size: { width: 150, height: 52 }
              },
              {
                id: "cancel",
                src: "materials/button.stml",
                position: { x: 175, y: 0 },
                size: { width: 150, height: 52 },
                attributes: { text: "Cancel" }
              }
            ]
          }
        ]
      }
    },
    materials: {
      "materials/label.stml": {
        id: "label",
        name: "Label",
        type: "label",
        attributes: { text: { type: "string", default: "New label", overridable: true } },
        html: '<div class="workbench-label">${attributes.text}</div>'
      },
      "materials/heading.stml": {
        id: "heading",
        name: "Heading",
        type: "label",
        attributes: { text: { type: "string", default: "Canvas workbench" } },
        html: '<h1 class="workbench-heading">${attributes.text}</h1>'
      },
      "materials/card.stml": {
        id: "card",
        name: "Card",
        type: "container",
        attributes: {
          title: { type: "string", default: "Independent canvas" },
          body: { type: "string", default: "Drag, resize, and rotate this Material." }
        },
        html: '<article class="workbench-card"><strong>${attributes.title}</strong><p>${attributes.body}</p></article>'
      },
      "materials/button.stml": {
        id: "button",
        name: "Button",
        type: "button",
        attributes: { text: { type: "string", default: "Save", overridable: true } },
        html: '<button class="workbench-button" type="button">${attributes.text}</button>'
      }
    }
  },
  "save-cancel-group": {
    name: "Save/Cancel group",
    canvas: { width: 1200, height: 800 },
    screen: {
      id: "workbench",
      data: {
        name: "Save/Cancel group",
        layers: [{ id: "foreground", name: "Foreground" }],
        materials: [
          {
            id: "actions",
            type: "group",
            layer: "foreground",
            position: { x: 420, y: 360 },
            size: { width: 360, height: 52 },
            children: [
              {
                id: "save",
                src: "materials/button.stml",
                position: { x: 0, y: 0 },
                size: { width: 150, height: 52 }
              },
              {
                id: "cancel",
                src: "materials/button.stml",
                position: { x: 210, y: 0 },
                size: { width: 150, height: 52 },
                attributes: { text: "Cancel" }
              }
            ]
          }
        ]
      }
    },
    materials: {
      "materials/button.stml": {
        id: "button",
        name: "Button",
        type: "button",
        attributes: { text: { type: "string", default: "Save", overridable: true } },
        html: '<button class="workbench-button" type="button">${attributes.text}</button>'
      }
    }
  },
  "empty-screen": {
    name: "Empty Screen",
    canvas: { width: 960, height: 640 },
    screen: {
      id: "empty",
      data: {
        name: "Empty Screen",
        layers: [{ id: "base", name: "Base" }],
        materials: []
      }
    },
    materials: {
      "materials/label.stml": {
        id: "label",
        name: "Label",
        type: "label",
        attributes: { text: { type: "string", default: "New label", overridable: true } },
        html: '<div class="workbench-label">${attributes.text}</div>'
      }
    }
  },
  "demo-material": {
    name: "Demo Material",
    canvas: { width: 960, height: 640 },
    screen: {
      id: "material-demo",
      data: {
        name: "Demo Material",
        layers: [{ id: "base", name: "Base" }],
        materials: [
          {
            id: "demo-material",
            src: "materials/demo-material.stml",
            layer: "base",
            position: { x: 0, y: 0 },
            size: { width: 400, height: 220 }
          }
        ]
      }
    },
    materials: {
      "materials/demo-material.stml": {
        id: "demo-material",
        name: "Demo Material",
        type: "container",
        attributes: {
          title: { type: "string", default: "Demo Material" },
          body: { type: "string", default: "A single Material fixture." }
        },
        html: '<article class="workbench-card"><strong>${attributes.title}</strong><p>${attributes.body}</p></article>'
      }
    }
  }
};

export const workflowCanvasFixtures = {
  "linear-flow": {
    name: "Linear flow",
    source: [
      "flowchart LR",
      '  start(("Start")):::workflowRoot',
      '  details["Enter details"]',
      '  review["Review"]',
      '  done["Complete"]',
      "  start --> details",
      "  details --> review",
      "  review --> done",
      '  click details href "specux://screen/workbench/screen.yml"',
      "  %% Intentional invalid target demonstrates the node error badge.",
      '  click review href "specux://screen/workbench/screen.yml?state=not-a-state&extra=value"',
      "  classDef workflowRoot stroke-width:2.5px;"
    ].join("\n"),
    nodeDiagnostics: {
      review: {
        warnings: [
          "Review has no linked behavior spec.",
          "Review has no valid SpecUX placement target."
        ]
      }
    }
  },
  "branching-flow": {
    name: "Branching flow",
    source: [
      "flowchart LR",
      '  start(("Start")):::workflowRoot',
      '  check["Check request"]',
      '  accept["Approve"]',
      '  revise["Request changes"]',
      '  finish["Finish"]',
      "  start --> check",
      "  check -->|Ready| accept",
      "  check -->|Needs work| revise",
      "  revise --> check",
      "  accept --> finish",
      "  classDef workflowRoot stroke-width:2.5px;"
    ].join("\n")
  }
};

export const canvasWorkbenchPresets = {
  screen: {
    name: "Screen (demo screen)",
    canvas: "screen",
    fixture: "card-layout",
    viewMode: "screen",
    tools: {
      blurUnselectedPlacements: false
    }
  },
  material: {
    name: "Material (demo material)",
    canvas: "screen",
    fixture: "demo-material",
    viewMode: "material",
    tools: {
      move: false,
      rotate: false,
      scaleType: "positive",
      blurUnselectedPlacements: false
    }
  },
  workflow: {
    name: "Workflow (demo screen, Workflow mode)",
    canvas: "screen",
    fixture: "card-layout",
    viewMode: "workflow",
    tools: {
      selectionPadding: 6,
      move: false,
      rotate: false,
      scaleType: null,
      blurUnselectedPlacements: true
    }
  }
};
