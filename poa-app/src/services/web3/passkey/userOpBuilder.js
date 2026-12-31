/**
 * userOpBuilder.js
 * Construct, pack, and hash ERC-4337 v0.7 UserOperations.
 *
 * Uses viem for encoding and the Pimlico bundler client (from permissionless)
 * for gas estimation and submission.
 */

import { hashUserOperationV07 } from '@poa-box/core/accounts/userop-v07';
import { SubjectType, encodeAutomaticPaymasterData } from '@/services/web3/passkey/paymasterData';
import { entryPoint07Abi } from 'viem/account-abstraction';
import { ENTRY_POINT_ADDRESS, GAS_BUFFER_PERCENT, MAX_USEROP_GAS } from '@/config/passkey';
import { extractRevertDataFromText, decodeRevertData } from '@/lib/errors/contractErrors';
import { budgetRejection, checkSponsorship, isPaymasterRejection } from '@/services/web3/passkey/sponsorshipBudget';

// PaymasterHub v23 enforces these bounds even when the bundler omits its postOp estimate.
const MIN_POST_OP_GAS = 80_000n;
const DEFAULT_POST_OP_GAS = 100_000n;
const MAX_POST_OP_GAS = 150_000n;
// PaymasterHub v24 automatic operations use a fixed envelope. The public
// bundler's estimator substitutes larger limits which the policy rejects.
export const AUTOMATIC_MAX_FEE = 1_600_000_000n;
export const SIGNUP_GAS = 2_500_000n;
const automaticLimits = {
  [SubjectType.ONBOARDING]: { callGasLimit: 300_000n, preVerificationGas: 100_000n },
  [SubjectType.ORG_DEPLOY]: { callGasLimit: 12_000_000n, preVerificationGas: 250_000n },
};

async function standardFees(bundlerClient, automatic, requireEstimate = false) {
  let quote;
  try {
    quote = (await bundlerClient.getUserOperationGasPrice())?.standard;
  } catch {
    // Only the general builder supports a fallback price.
  }
  const { maxFeePerGas, maxPriorityFeePerGas } = quote ?? {};
  if ((automatic || requireEstimate) && (
    typeof maxFeePerGas !== 'bigint' || maxFeePerGas <= 0n || maxFeePerGas >= 2n ** 128n || (automatic && maxFeePerGas > AUTOMATIC_MAX_FEE)
    || typeof maxPriorityFeePerGas !== 'bigint' || maxPriorityFeePerGas < 0n
    || maxPriorityFeePerGas > maxFeePerGas
  )) {
    throw new Error(automatic ? 'We can’t cover account creation right now. Please try again later.' : 'Could not check the setup fee. Please try again later.');
  }
  return {
    maxFeePerGas: maxFeePerGas ?? 500_000_000n,
    maxPriorityFeePerGas: maxPriorityFeePerGas ?? 100_000_000n,
  };
}

// Check before the credential ceremony, then fetch a fresh quote when building.
export const checkRegistrationFees = bundlerClient => standardFees(bundlerClient, true);

async function baseOperation({
  sender, callData, publicClient, bundlerClient, initCode, authorization, dummySignatureLength, gasOverrides,
}, automatic = false) {
  const [nonce, fees] = await Promise.all([
    publicClient.readContract({
      address: ENTRY_POINT_ADDRESS,
      abi: entryPoint07Abi,
      functionName: 'getNonce',
      args: [sender, 0n],
    }),
    standardFees(bundlerClient, automatic, gasOverrides?.requireEstimate),
  ]);
  // v0.7 separates the 20-byte factory address from its calldata.
  const hasFactory = initCode && initCode.length > 2;
  return {
    sender,
    nonce,
    factory: hasFactory ? initCode.slice(0, 42) : undefined,
    factoryData: hasFactory ? '0x' + initCode.slice(42) : undefined,
    callData,
    callGasLimit: 500_000n,
    verificationGasLimit: 1_500_000n,
    preVerificationGas: 100_000n,
    ...fees,
    ...(authorization ? { authorization } : {}),
    signature: dummySignatureLength ? '0x' + 'ff'.repeat(dummySignatureLength) : DUMMY_SIGNATURE,
  };
}

function sponsorshipFields(paymaster, paymasterData) {
  return {
    paymaster,
    paymasterVerificationGasLimit: 200_000n,
    paymasterPostOpGasLimit: DEFAULT_POST_OP_GAS,
    paymasterData,
  };
}

async function automaticOperation({ sender, callData, initCode, paymasterAddress, paymasterData, publicClient, bundlerClient }, subject) {
  const day = Number.parseInt(paymasterData?.slice(-8), 16);
  if (!paymasterAddress || !day || paymasterData !== encodeAutomaticPaymasterData(subject, day)) {
    throw new Error('Account setup is incomplete. Please try again.');
  }
  const fields = await baseOperation({ sender, callData, initCode, publicClient, bundlerClient }, true);
  return {
    ...fields,
    ...sponsorshipFields(paymasterAddress, paymasterData),
    ...automaticLimits[subject],
    paymasterVerificationGasLimit: 500_000n,
  };
}

export async function buildSolidarityRegistrationOp(params) {
  const { initCode } = params;
  if (!initCode || initCode === '0x') {
    throw new Error('This account already exists. Your passkey is saved, but we can only cover setup for a new account.');
  }
  if (!/^0x[0-9a-f]{304}$/i.test(initCode)) throw new Error('Account setup is incomplete. Please try again.');
  const op = await automaticOperation(params, SubjectType.ONBOARDING);
  if (op.nonce !== 0n) throw new Error('We can only cover setup for a new account.');
  return op;
}

export async function buildSponsoredOrgDeploymentOp(params) {
  if (params.initCode !== '0x' || params.authorization) throw new Error('Setup requires a registered passkey account.');
  return automaticOperation(params, SubjectType.ORG_DEPLOY);
}

/**
 * Build a complete UserOp ready for signing.
 *
 * @param {Object} params
 * @param {string} params.sender - Smart account address
 * @param {string} params.callData - Encoded call data (already wrapped in execute/executeBatch)
 * @param {Object} params.bundlerClient - Pimlico bundler client (from createPimlicoClient)
 * @param {Object} params.publicClient - viem public client for chain reads
 * @param {string} [params.initCode='0x'] - Factory address + init calldata for account deployment
 * @param {string} params.paymasterAddress - PaymasterHub address
 * @param {string} params.paymasterData - Encoded paymaster-specific data (after address)
 * @param {Object} [params.authorization] - EIP-7702 authorization for delegated EOAs
 * @param {number} [params.dummySignatureLength] - Estimation signature length in bytes
 * @param {Object} [params.gasOverrides] - Optional gas override params (see estimateGas)
 * @returns {Object} UserOperation object ready for signing
 */
export async function buildUserOp(params) {
  const { paymasterAddress, paymasterData, gasOverrides } = params;
  const userOp = await baseOperation(params);
  if (paymasterAddress) Object.assign(userOp, sponsorshipFields(paymasterAddress, paymasterData));
  try {
    await estimateGas(userOp, params.bundlerClient, gasOverrides);
  } catch (error) {
    // A launch can independently simulate the exact call on Gnosis. This
    // requires a verified network price and must never switch the payer.
    if (!paymasterAddress && gasOverrides?.requireEstimate && gasOverrides.estimateSelfFunded) {
      return gasOverrides.estimateSelfFunded(userOp, error);
    }
    throw error;
  }
  return userOp;
}

/**
 * Build a UserOp with paymaster fallback.
 * Fetches nonce + gas prices once, then tries gas estimation with paymaster.
 * If the paymaster rejects, strips paymaster fields and re-estimates (only the
 * estimation call is repeated, not the nonce/gas price fetches).
 *
 * @param {Object} params
 * @param {string} params.sender - Smart account address
 * @param {string} params.callData - Encoded call data
 * @param {Object} params.bundlerClient - Pimlico bundler client
 * @param {Object} params.publicClient - viem public client
 * @param {string} [params.initCode='0x'] - initCode for account deployment
 * @param {string} [params.paymasterAddress] - PaymasterHub address (optional)
 * @param {string} [params.paymasterData] - Paymaster-specific data (optional, single entry)
 * @param {string[]} [params.paymasterDataEntries] - Array of paymaster data to try (tries each before self-pay)
 * @param {Object} [params.authorization] - EIP-7702 authorization for delegated EOAs
 * @param {number} [params.dummySignatureLength] - Estimation signature length in bytes
 * @param {Object} [params.gasOverrides] - Optional gas override params (see estimateGas)
 * @returns {Object} UserOperation ready for signing
 */
export async function buildUserOpWithFallback(params) {
  const { bundlerClient, publicClient, paymasterAddress, paymasterData, paymasterDataEntries, gasOverrides } = params;
  const baseFields = await baseOperation(params);

  // Normalize: support both single paymasterData and paymasterDataEntries array
  const dataEntries = paymasterDataEntries || (paymasterData ? [paymasterData] : []);

  // Last paymaster rejection — kept so the tx managers can say WHY sponsorship
  // fell through (e.g. PaymasterHub RuleDenied: the selector isn't on the org's
  // sponsored list) instead of reporting the self-funded AA21 as plain
  // "your account has no funds".
  let lastPaymasterRejection = null;

  // Try each sponsorship entry before falling back to self-payment.
  if (paymasterAddress && dataEntries.length > 0) {
    for (let i = 0; i < dataEntries.length; i++) {
      const userOp = {
        ...baseFields,
        ...sponsorshipFields(paymasterAddress, dataEntries[i]),
      };

      try {
        await estimateGas(userOp, bundlerClient, gasOverrides);
      } catch (e) {
        if (isPaymasterRejection(e)) {
          lastPaymasterRejection = e;
          console.warn(`Paymaster rejected entry ${i + 1}/${dataEntries.length}, trying next.`);
          continue;
        }
        throw e;
      }

      // The estimate passed with the BUNDLER's gas limits; the hub re-checks its per-subject
      // budget at submission against the FINAL ones (`requiredPrefund`). Ask it now, before a
      // biometric prompt and a doomed submission — and move on to the next entry (or to
      // self-funded) when this subject's remaining allowance cannot cover the reservation.
      const verdict = await checkSponsorship({ publicClient, paymasterAddress, userOp }).catch(() => {
        console.warn('[UserOp] Sponsorship budget pre-flight unavailable, trusting the estimate.');
        return { checked: false, fits: true };
      });
      if (verdict.checked && !verdict.fits) {
        lastPaymasterRejection = budgetRejection(verdict);
        console.warn(`Paymaster budget for entry ${i + 1}/${dataEntries.length} cannot cover this op, trying next.`);
        continue;
      }
      console.log(`UserOp built with gas sponsorship (entry ${i + 1}/${dataEntries.length})`);
      return userOp;
    }
    console.warn('All paymaster entries rejected, falling back to self-funded');
  }

  // Self-funded (no paymaster fields)
  const userOp = { ...baseFields };
  console.log('Building self-funded UserOp (account pays gas)');
  try {
    await estimateGas(userOp, bundlerClient, gasOverrides);
  } catch (e) {
    // Thread the sponsorship-denial context through errors too (e.g. the AA21
    // prefund fast-fail below) so the managers can compose an accurate message.
    if (lastPaymasterRejection && !e.paymasterRejection) {
      Object.defineProperty(e, 'paymasterRejection', { value: lastPaymasterRejection, enumerable: false });
    }
    throw e;
  }
  if (lastPaymasterRejection) {
    // WHY sponsorship fell through — read by the tx managers for error copy.
    // Non-enumerable so `{ ...userOp }` spreads (sendUserOperation) and
    // getUserOpHash never see it.
    Object.defineProperty(userOp, 'paymasterRejection', { value: lastPaymasterRejection, enumerable: false });
  }
  return userOp;
}

/**
 * Run bundler gas estimation on a UserOp and apply results.
 * Mutates the userOp in place.
 *
 * @param {Object} userOp - UserOp to estimate gas for (mutated in place)
 * @param {Object} bundlerClient - Pimlico bundler client
 * @param {Object} [gasOverrides] - Optional gas overrides
 * @param {bigint} [gasOverrides.callGasLimit] - Absolute callGasLimit override (skips bundler estimate scaling)
 * @param {bigint} [gasOverrides.callGasLimitMultiplier] - Multiplier applied to bundler's callGasLimit
 *   estimate INSTEAD of the default 10% buffer. Pass as BigInt (e.g. 3n for 3x).
 *   Useful for ops like `announceWinner` where the bundler can't simulate recursive
 *   sub-calls (Hats protocol tree-walk through beacon-proxy chains) and undercounts.
 * @param {bigint} [gasOverrides.callGasLimitFloor] - MINIMUM callGasLimit, applied AFTER the
 *   override/multiplier/buffer. Unlike `callGasLimit` this composes rather than replaces, so a
 *   caller that knows an absolute floor (the size of a governance batch) does not have to throw
 *   away a multiplier that exists for an orthogonal reason (the Hats tree-walk undercount).
 *   `announceWinner` needs BOTH: see lib/accessV2/gasFloors.
 */
async function estimateGas(userOp, bundlerClient, gasOverrides = {}) {
  const {
    callGasLimit: callGasLimitOverride,
    callGasLimitMultiplier,
    callGasLimitFloor,
  } = gasOverrides;

  // Validate overrides eagerly so misuse surfaces at the caller, not deep in the bundler.
  // 0 / 0n are treated as invalid (not "no override") — these would cause immediate OOG.
  if (callGasLimitOverride !== undefined && callGasLimitOverride !== null) {
    if (BigInt(callGasLimitOverride) <= 0n) {
      throw new Error(`callGasLimit override must be positive, got ${callGasLimitOverride}`);
    }
  }
  if (callGasLimitMultiplier !== undefined && callGasLimitMultiplier !== null) {
    if (BigInt(callGasLimitMultiplier) <= 0n) {
      throw new Error(`callGasLimitMultiplier must be positive, got ${callGasLimitMultiplier}`);
    }
  }
  if (callGasLimitFloor !== undefined && callGasLimitFloor !== null) {
    if (BigInt(callGasLimitFloor) <= 0n) {
      throw new Error(`callGasLimitFloor must be positive, got ${callGasLimitFloor}`);
    }
  }

  try {
    const gasEstimate = await bundlerClient.estimateUserOperationGas({
      ...userOp,
      entryPointAddress: ENTRY_POINT_ADDRESS,
    });

    if (gasOverrides.requireEstimate && [gasEstimate.callGasLimit, gasEstimate.preVerificationGas, gasEstimate.verificationGasLimit]
      .some(limit => typeof limit !== 'bigint' || limit <= 0n)) throw new Error('Invalid setup fee estimate.');

    if (userOp.paymaster && gasEstimate.paymasterPostOpGasLimit != null) {
      // Only trim the optional buffer. An estimate above the ceiling needs a
      // different payment path, since clipping the required gas could break settlement.
      const required = gasEstimate.paymasterPostOpGasLimit;
      if (typeof required !== 'bigint' || required < 0n || required > MAX_POST_OP_GAS) {
        throw Object.assign(new Error('Paymaster validation requires a supported postOp gas estimate.'), {
          code: 'SPONSOR_POST_OP_LIMIT',
          userMessage: 'We can’t cover this action right now. Please try again later.',
        });
      }
      const buffered = applyBuffer(required);
      userOp.paymasterPostOpGasLimit = buffered < MIN_POST_OP_GAS ? MIN_POST_OP_GAS
        : buffered > MAX_POST_OP_GAS ? MAX_POST_OP_GAS : buffered;
    }

    let overrideApplied = false;
    if (callGasLimitOverride !== undefined && callGasLimitOverride !== null) {
      // Absolute override — use exactly this value, ignore bundler estimate
      userOp.callGasLimit = BigInt(callGasLimitOverride);
      overrideApplied = true;
      console.log(`[UserOp] callGasLimit override: ${userOp.callGasLimit} (bundler estimated ${gasEstimate.callGasLimit})`);
    } else if (callGasLimitMultiplier !== undefined && callGasLimitMultiplier !== null) {
      // Multiplier — scale bundler estimate by this integer factor (e.g. 3n for 3x)
      userOp.callGasLimit = BigInt(gasEstimate.callGasLimit) * BigInt(callGasLimitMultiplier);
      overrideApplied = true;
      console.log(`[UserOp] callGasLimit ${callGasLimitMultiplier}x multiplier: ${userOp.callGasLimit} (bundler estimated ${gasEstimate.callGasLimit})`);
    } else {
      userOp.callGasLimit = applyBuffer(gasEstimate.callGasLimit);
    }

    // FLOOR, applied last so it composes with whichever branch ran above. This is the channel for
    // "the caller knows the real cost and the bundler structurally cannot" — announceWinner runs
    // the winning batch inside a try/catch, so the bundler traces only the caught-failure path.
    if (callGasLimitFloor !== undefined && callGasLimitFloor !== null) {
      const floor = BigInt(callGasLimitFloor);
      if (floor > userOp.callGasLimit) {
        console.log(`[UserOp] callGasLimit floor: ${floor} (was ${userOp.callGasLimit})`);
        userOp.callGasLimit = floor;
        // The floor is an explicit caller instruction, exactly like an override — do not let the
        // MAX_USEROP_GAS trim below silently undo it.
        overrideApplied = true;
      }
    }
    userOp.preVerificationGas = applyBuffer(gasEstimate.preVerificationGas);

    // P-256 signature verification costs ~300-400k gas on-chain (Solidity fallback)
    // or ~3k with the RIP-7212 precompile. The bundler's gas estimation uses a dummy
    // signature that quick-fails, causing it to underestimate the real verification cost.
    // Enforce a minimum to prevent AA23 (validateUserOp OOG) errors.
    // When initCode is present (cross-chain account creation), account deployment +
    // P-256 verification needs more gas than subsequent calls.
    const hasInitCode = userOp.factory && userOp.factoryData;
    const has7702Auth = !!userOp.authorization;
    // ECDSA verification (~3k gas) is much cheaper than P-256 (~300-400k).
    // 7702 delegated EOAs use ECDSA, so they need far less verification gas.
    const MIN_VERIFICATION_GAS = has7702Auth ? 100_000n : (hasInitCode ? 1_000_000n : 500_000n);
    const estimatedVerification = applyBuffer(gasEstimate.verificationGasLimit);
    userOp.verificationGasLimit = estimatedVerification < MIN_VERIFICATION_GAS
      ? MIN_VERIFICATION_GAS
      : estimatedVerification;

    if (userOp.paymaster && gasEstimate.paymasterVerificationGasLimit) {
      userOp.paymasterVerificationGasLimit = applyBuffer(gasEstimate.paymasterVerificationGasLimit);
    }
    // Ensure total gas stays under bundler's per-UserOp limit.
    // If the total exceeds MAX_USEROP_GAS, reduce callGasLimit since the
    // bundler's execution trace gives accurate estimates and it needs less
    // buffer than verification gas (which is underestimated due to dummy sig).
    const totalGas = userOp.callGasLimit + userOp.verificationGasLimit
      + userOp.preVerificationGas
      + (userOp.paymasterVerificationGasLimit || 0n)
      + (userOp.paymasterPostOpGasLimit || 0n);

    if (totalGas > MAX_USEROP_GAS) {
      const excess = totalGas - MAX_USEROP_GAS;
      const reduced = userOp.callGasLimit - excess;
      if (gasOverrides.requireEstimate && reduced < gasEstimate.callGasLimit) {
        const error = new Error('This setup is too large. Try a smaller organization configuration.');
        error.isGasOverrideError = true;
        throw error;
      }
      if (overrideApplied) {
        // An explicit caller override/multiplier pushed us over the cap.
        // The caller asked for this much gas specifically — don't silently
        // reduce it. Fail loudly so the caller can pick a smaller value or
        // split the op into multiple transactions.
        // Use a tagged error so the catch below re-throws rather than swallowing.
        const err = new Error(
          `callGasLimit override/multiplier would exceed MAX_USEROP_GAS. ` +
          `Requested total ${totalGas}, max ${MAX_USEROP_GAS} (over by ${excess}). ` +
          `Reduce callGasLimit or multiplier and retry.`
        );
        err.isGasOverrideError = true;
        throw err;
      }
      console.warn(
        `[UserOp] Total gas ${totalGas} exceeds max ${MAX_USEROP_GAS}. ` +
        `Reducing callGasLimit from ${userOp.callGasLimit} to ${reduced}`
      );
      userOp.callGasLimit = reduced;
    }
  } catch (e) {
    // Re-throw gas-override errors — caller asked for specific gas and we
    // can't honor it, so they need to see this instead of a silent fallback.
    if (e.isGasOverrideError) {
      throw e;
    }
    // Re-throw paymaster rejections so callers can fall back to self-funded.
    // AA31=validation failed, AA32=deposit too low, AA33=validatePaymasterUserOp reverted
    const msg = e.message || e.shortMessage || e.details || '';
    if (isPaymasterRejection(e)) {
      throw e;
    }

    // Re-throw prefund failures: AA21 during self-funded estimation is
    // deterministic (the account simply can't pay), so "generous defaults"
    // would only sign + submit a doomed op — a pointless biometric prompt
    // before the same rejection. Paymaster attempts never produce AA21
    // (their deposit failures are AA31), so this can't break the fallback loop.
    if (msg.includes('AA21') || msg.includes("didn't pay prefund")) {
      throw e;
    }

    // A genuine, DECODABLE contract revert means this UserOp will fail on-chain.
    // Don't paper over it with generous defaults and submit a doomed op (which
    // wastes the user's time and, on the self-funded path, can't even pay gas) —
    // re-throw with the revert bytes so the manager surfaces the real reason
    // immediately. Bundler under-simulation / OOG noise (e.g. recursive Hats
    // tree-walks in announceWinner) does NOT decode to a known revert, so it
    // still falls through to the generous-defaults path below.
    const revertText = [msg, e.shortMessage, e.details, e.cause?.shortMessage, e.cause?.details, e.cause?.message]
      .filter(Boolean)
      .join('\n');
    for (const hex of extractRevertDataFromText(revertText)) {
      const decoded = decodeRevertData(hex);
      if (decoded) {
        const revertErr = new Error(`Contract call would revert: ${decoded.reason || decoded.name || hex}`);
        revertErr.isContractRevert = true;
        revertErr.revertData = hex;
        revertErr.cause = e;
        throw revertErr;
      }
    }

    if (gasOverrides.requireEstimate) throw new Error('Could not check the setup fee. Please try again later.', { cause: e });
    console.warn('Gas estimation failed, using generous defaults.');
  }
}

/**
 * Compute the UserOp hash per EIP-4337 v0.7 (PackedUserOperation) spec.
 *
 * hash = keccak256(abi.encode(
 *   keccak256(pack(userOp)),  // without signature
 *   entryPoint,
 *   chainId
 * ))
 *
 * For v0.7 PackedUserOperation:
 *   pack = abi.encode(sender, nonce, hashInitCode, hashCallData,
 *          accountGasLimits, preVerificationGas, gasFees, hashPaymasterAndData)
 */
export function getUserOpHash(userOp, entryPoint, chainId) {
  return hashUserOperationV07(userOp, entryPoint, chainId);
}

/**
 * Apply gas buffer percentage to an estimate.
 */
function applyBuffer(value) {
  return (BigInt(value) * (100n + GAS_BUFFER_PERCENT)) / 100n;
}

/**
 * Dummy signature for gas estimation.
 * Must be approximately the same length as a real passkey signature
 * so gas estimation accounts for signature verification cost.
 * A real signature is ~640 bytes (ABI-encoded credentialId + WebAuthnAuth).
 */
const DUMMY_SIGNATURE = '0x' + 'ff'.repeat(640);
