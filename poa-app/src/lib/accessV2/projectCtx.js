import { projectContext } from '@poa-box/core/tx/authority';
import { parseProjectId } from '@/services/web3/utils/encoding';
import { GLOBAL_CTX } from '@/lib/accessV2/permKeys';

export function projectCtx(projectId) {
  if (projectId === null || projectId === undefined) return GLOBAL_CTX;
  const s = String(projectId).trim();
  if (s === '') return GLOBAL_CTX;
  // Composite subgraph id. Narrowly detected so the plain forms below keep their exact behaviour:
  // parseProjectId's last resort is to KECCAK an unrecognised string, which would turn a short hex
  // id like '0xabc' into an unrelated ctx.
  const raw = /^0x[0-9a-fA-F]{40}-/.test(s) ? parseProjectId(s) : s;
  let pid;
  try {
    pid = BigInt(raw);
  } catch {
    throw new Error(`accessV2: "${projectId}" is not a project id`);
  }
  return projectContext(pid.toString());
}
