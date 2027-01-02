// smithers-source: custom
// smithers-metadata-version: 1
// smithers-display-name: Community node verification
// smithers-description: Verify the standalone community CLI against an isolated Kubo and package it locally.
/** @jsxImportSource smithers-orchestrator */
import { createSmithers, Parallel, Sequence, Task } from "smithers-orchestrator";
import { z } from "zod/v4";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { copyFileSync, readdirSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
const input = z.object({ kubo: z.string().startsWith("/") });
const result = z.object({ summary: z.string() });
const { Workflow, smithers } = createSmithers({input, result});
const root = resolve(import.meta.dir, "../..");
const work = resolve(root, "scripts/poa-node");
const scratch = resolve(root, ".context/tmp");
export default smithers(ctx => {
  const run = (command: string, ...args: string[]) => {
    mkdirSync(scratch, {recursive:true});
    const summary = execFileSync("bash", [resolve(root, "scripts/with-node22.sh"),command,...args], {
      cwd: work, encoding:"utf8", timeout:120000,
      env: {...process.env, TMPDIR:scratch, POA_TEST_KUBO:ctx.input.kubo, npm_config_cache:resolve(scratch,"community/npm")}
    });
    return {summary:summary.trim().slice(-600)};
  };
  return <Workflow name="poa-community-check">
    <Sequence>
      <Task id="chains" output={result}>{() => run("node", "export-chains.mjs", "--check")}</Task>
      <Parallel>
        <Task id="logic" output={result}>{() => run("node","--test",...readdirSync(work).filter(p => p.endsWith(".test.mjs") && p !== "kubo.test.mjs"))}</Task>
        <Task id="smoke" output={result}>{() => run("node","--test","kubo.test.mjs")}</Task>
      </Parallel>
      <Task id="package" output={result}>{() => {
        const stage = mkdtempSync(resolve(scratch, "community-pkg-"));
        try {
          for (const file of readdirSync(work)) copyFileSync(resolve(work, file), resolve(stage, file));
          copyFileSync(resolve(root, "LICENSE"), resolve(stage, "LICENSE"));
          return run("npm", "pack", stage, "--silent", "--ignore-scripts", "--pack-destination", resolve(root, ".context"));
        } finally { rmSync(stage, {recursive:true, force:true}); }
      }}</Task>
    </Sequence>
  </Workflow>;
});
