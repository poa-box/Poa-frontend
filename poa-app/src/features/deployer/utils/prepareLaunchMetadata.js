import { ethers } from 'ethers';
import { cidV0ToBytes32 } from '@poa-box/core/encoding/cid';
import { legacyRoot } from '@/lib/ipfs/integrity';
import { buildOrgMetadata, serializeOrgMetadata } from '@/features/deployer/utils/orgMetadata';

// Compute the same references as uploadVerified without publishing draft
// descriptions during a preview or a failed launch check.
export async function prepareLaunchMetadata(state) {
  const metadata = buildOrgMetadata(state);
  const pending = new Map();
  const digest = async text => {
    if (!pending.has(text)) pending.set(text, legacyRoot(new TextEncoder().encode(text)));
    return cidV0ToBytes32(await pending.get(text));
  };
  const describe = async row => ({
    ...row,
    metadataHash: row.description?.trim() ? await digest(JSON.stringify({ description: row.description }))
      : row.metadataHash || ethers.constants.HashZero,
  });
  const [metadataHash, roles, projects, tasks] = await Promise.all([
    digest(serializeOrgMetadata(metadata)),
    Promise.all(state.roles.map(async role => role.description?.trim() ? {
      ...role,
      metadataCID: await digest(JSON.stringify({ description: role.description, image: role.image || '' })),
    } : role)),
    Promise.all((state.bootstrap?.projects || []).map(describe)),
    Promise.all((state.bootstrap?.tasks || []).map(describe)),
  ]);
  async function publish(upload) {
    const queue = [...pending];
    async function worker() {
      while (queue.length) {
        const [content, expected] = queue.shift();
        const receipt = await upload(content);
        if (receipt?.path !== await expected) throw new Error('Mismatched description');
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
    } catch {
      queue.length = 0;
      throw new Error('We couldn’t save all the public descriptions. Check your connection and try again.');
    }
  }
  return { state: { ...state, roles, bootstrap: { projects, tasks } }, metadataHash, metadata, publish };
}
