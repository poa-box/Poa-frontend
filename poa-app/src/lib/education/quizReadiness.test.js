import { expect, it } from 'vitest';
import { quizReadiness } from '@/lib/education/quizReadiness';
const ready = { question: 'Why?', answers: [{ index: 0, answer: 'Together' }, { index: 1, answer: 'Alone' }] };
it('prioritizes completed state over content failures/loading and never offers another claim', () => {
  expect(quizReadiness({ contentUnavailable: true }, true, 'failed')).toBe('completed');
  expect(quizReadiness({ contentLoading: true }, true)).toBe('completed');
});
it('distinguishes loading from failure and rejects missing/incomplete quiz data', () => {
  expect(quizReadiness({ contentLoading: true }, false)).toBe('loading');
  expect(quizReadiness(ready, false, 'service failed')).toBe('ready');
  for (const lesson of [{}, { ...ready, question: '' }, { ...ready, answers: [] }, { ...ready, answers: [null, ready.answers[1]] }, { ...ready, answers: [{ index: 0, answer: '' }] }]) expect(quizReadiness(lesson, false)).toBe('unavailable');
  expect(quizReadiness(ready, false)).toBe('ready');
});
