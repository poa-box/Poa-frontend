import { ethers } from 'ethers';
import { describe, expect, it } from 'vitest';
import { ORG_DEPLOYER_SCHEMA } from '@/features/deployer/utils/orgDeployerBoundary';
import { simulateDeployCalldata } from '@/services/web3/domain/orgLaunchSimulation';

describe('launch checks', () => {
  const check = call => simulateDeployCalldata({
    provider: { call }, orgDeployerSchema: ORG_DEPLOYER_SCHEMA.ACCESS_V2,
    to: 'proxy', from: 'founder', calldata: '0x00', valueWei: ethers.constants.One,
  });
  it.each([
    ['0x6427d1a0', 'founding voters'],
    ['0x50b2c4e1', 'project limits'],
    ['0xdb2c54e6', 'reward exceeds its limit'],
  ])('explains both error shapes for %s', async (code, hint) => {
    await expect(check(async () => code)).rejects.toThrow(hint);
    await expect(check(async () => {
      throw Object.assign(new Error('Request failed'), { error: { data: { data: code } } });
    })).rejects.toThrow(hint);
  });
  it('sends the deposit in the preview call and keeps unverified diagnostics private', async () => {
    const untrusted = '0x08c379a0' + ethers.utils.defaultAbiCoder.encode(['string'], ['Untrusted response']).slice(2);
    let request;
    await expect(check(async tx => { request = tx; return untrusted; })).rejects.toThrow(
      'We couldn’t verify your setup. Check your connection and try again. Nothing was sent.'
    );
    expect(request).toEqual({ to: 'proxy', from: 'founder', data: '0x00', value: '0x01' });
  });
});
