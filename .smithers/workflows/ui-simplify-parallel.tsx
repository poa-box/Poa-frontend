// smithers-source: custom
// smithers-metadata-version: 1
// smithers-display-name: Poa UI Simplification — Parallel Implementation
// smithers-description: Capture current before states, then implement four disjoint UI workstreams. The operator follows with test6-verify for the shared build, browser, and review gate.
// smithers-tags: poa, frontend, parallel, design
/** @jsxImportSource smithers-orchestrator */
import { createSmithers, Sequence, Parallel, Task } from "smithers-orchestrator";
import { z } from "zod/v4";
import { providers } from "../agents";
import { implementOutputSchema } from "../components/ValidationLoop";

export const laneIds = ["joining", "navigation", "tasks", "settings"] as const;
export const inputSchema = z.object({
  instructionsDir: z.string().default(".context/tmp/ui-simplify"),
});
const { Workflow, smithers } = createSmithers({ input: inputSchema, result: implementOutputSchema });
export default smithers((ctx) => {
  const dir = ctx.input.instructionsDir ?? ".context/tmp/ui-simplify";
  return (
    <Workflow name="ui-simplify-parallel">
      <Sequence>
        <Task id="ui:baseline" output={implementOutputSchema} agent={[providers.codex]} timeoutMs={2_700_000} heartbeatTimeoutMs={1_200_000}>
          {`Read AGENTS.md, ${dir}/brief.txt and ${dir}/baseline.txt. Perform the baseline capture only. No app edits. Your baseline.json is required before any implementation work starts.`}
        </Task>
        <Parallel maxConcurrency={4}>
          {laneIds.map(lane => (
            <Task key={lane} id={`ui:${lane}`} output={implementOutputSchema} agent={[providers.codex]} timeoutMs={5_400_000} heartbeatTimeoutMs={1_200_000}>
              {`Read AGENTS.md, ${dir}/brief.txt, ${dir}/baseline.json, and ${dir}/${lane}.txt. Implement only your disjoint workstream. Four workers share this checkout; do not edit other lanes' files. No dev server, browser, app build, git commit or new orchestration run. Use focused tests and write ${dir}/${lane}-handoff.json. The operator will run the shared test6-verify integration/build/browser/review gate after all four finish.`}
            </Task>
          ))}
        </Parallel>
      </Sequence>
    </Workflow>
  );
});
