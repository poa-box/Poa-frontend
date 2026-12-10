// Library refresh failures do not invalidate retained quiz material.
// Only the individual module determines whether its quiz can be opened.
export function quizReadiness(module, isCompleted) {
  if (isCompleted) return 'completed';
  if (module.isIndexing) return 'indexing';
  if (module.contentUnavailable) return 'unavailable';
  if (module.contentLoading) return 'loading';
  if (typeof module.question !== 'string' || !module.question.trim() ||
    !Array.isArray(module.answers) || module.answers.length < 2 ||
    module.answers.some((answer, index) => !answer || answer.index !== index || typeof answer.answer !== 'string' || !answer.answer.trim())) return 'unavailable';
  return 'ready';
}
