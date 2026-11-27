const assert = require("node:assert/strict");
const test = require("node:test");

test("renders Theme reusable Material previews through ScreenCanvasRenderer", async () => {
  const { WorkspaceViewRenderer } = await import(
    "../frontend/browser/WorkspaceViewRenderer.mjs"
  );
  const preview = {
    children: [],
    classList: { add() {} },
    setAttribute(name, value) { this[name] = value; },
    replaceChildren() { this.children = []; },
    append(child) { this.children.push(child); }
  };
  const stage = { setAttribute(name, value) { this[name] = value; } };
  const services = {
    byId(id) {
      return id === "screen-preview" ? preview : stage;
    },
    element(tagName, className) {
      return { tagName, className, style: {} };
    },
    setPreviewMessage() {
      assert.fail("A valid Material preview should not report an error.");
    }
  };
  const renderer = new WorkspaceViewRenderer({ state: {}, services });
  const material = {
    id: "badge",
    file: "materials/badge.stml",
    data: { name: "Badge" }
  };
  let rendered;
  renderer.screenCanvasRenderer.renderMaterialPreview = (candidate, content) => {
    rendered = { candidate, content };
  };

  renderer.renderThemeMaterialPreview(material);

  assert.equal(preview.className, "screen-preview theme-material-preview");
  assert.equal(preview["aria-label"], "Badge Material preview");
  assert.equal(preview.title, "");
  assert.equal(preview.children.length, 1);
  assert.equal(preview.children[0].className, "form-content");
  assert.deepEqual(rendered, {
    candidate: material,
    content: preview.children[0]
  });
  assert.equal(stage["aria-label"], "Material canvas with positioned placement");
});
