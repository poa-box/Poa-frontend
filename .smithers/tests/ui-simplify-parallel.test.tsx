import { describe, expect, test } from "bun:test";
import { renderWorkflow, renderPrompt } from "smithers-orchestrator/testing";
import workflow, { laneIds } from "../workflows/ui-simplify-parallel";
import { implementOutputSchema } from "../components/ValidationLoop";

const render = (input = {}) => renderWorkflow(workflow, { input, runId: "ui-simplify-test" });
describe("ui-simplify-parallel real workflow", () => {
  test("renders baseline followed by all four disjoint workers", async () => {
    const frame = await render();
    expect(frame.tasks.map(t => t.nodeId)).toEqual(["ui:baseline", ...laneIds.map(id => `ui:${id}`)]);
    const xml = frame.toXml();
    expect(xml.indexOf('ui:baseline')).toBeLessThan(xml.indexOf('ui:joining'));
    expect(xml).toContain("parallel");
    for (const task of frame.tasks) {
      expect(task.outputSchema).toBeDefined();
      expect(task.outputSchema?.safeParse({ summary: "done", filesChanged: [], allTestsPassing: true }).success).toBe(true);
      expect(task.outputSchema?.safeParse({ summary: 42 }).success).toBe(false);
    }
    expect(implementOutputSchema.safeParse({ summary: "ok" }).success).toBe(true);
  });
  test("preserves baseline and ownership barriers with custom inputs", async () => {
    const frame = await render({ instructionsDir: ".context/custom-review" });
    const baseline = renderPrompt(frame.tasks[0].prompt);
    expect(baseline).toContain("No app edits");
    expect(baseline).toContain(".context/custom-review/baseline.txt");
    for (const task of frame.tasks.slice(1)) {
      const lane = task.nodeId.replace("ui:", "");
      const prompt = renderPrompt(task.prompt);
      expect(prompt).toContain(`.context/custom-review/${lane}.txt`);
      expect(prompt).toContain(".context/custom-review/baseline.json");
      expect(prompt).toContain("No dev server, browser, app build");
      expect(prompt).toContain("test6-verify");
    }
  });
});
