import { parseDecimalAmountToRaw } from '@poa-box/core/amounts';
export { rewardLabel as moduleRewardLabel } from '@/lib/tasks/rewardLabel';

/** The content hash identifies the quiz metadata. Only the optional link is a reading resource. */
export function moduleResourceHref(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export function moduleRewardRaw(payout) {
  if (typeof payout === 'number' && (!Number.isFinite(payout) || Math.abs(payout) > Number.MAX_SAFE_INTEGER)) {
    throw new Error('Enter the reward as an exact decimal amount.');
  }
  let raw;
  try { raw = parseDecimalAmountToRaw(String(payout), 18); }
  catch { throw new Error('Enter a positive reward with no more than 18 decimal places.'); }
  if (raw === '0') throw new Error('Enter a positive reward.');
  return raw;
}

export function hasValidModuleReward(payout) {
  try { moduleRewardRaw(payout); return true; } catch { return false; }
}

/** The input remains decimal text until the service's canonical builder scales it once. */
export function prepareModuleForm({ title, description, link, question, answers, correctAnswerIndex, payout }) {
  moduleRewardRaw(payout);
  return { name: title.trim(), description: description.trim(), link: link.trim(), quiz: [question.trim()],
    answers: [answers.map(answer => answer.trim())], correctAnswers: [correctAnswerIndex], payout };
}
