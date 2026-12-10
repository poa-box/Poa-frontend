// Match stable IDs first: project names are not unique identifiers.
export function creationProject(projects = [], projectId, projectName) {
  if (projectId) return projects.find(project => project.id === projectId) || null;
  const matches = projects.filter(project => project.name === projectName || project.title === projectName);
  return matches.length === 1 ? matches[0] : null;
}

export function creationOptions(projects = [], decide) {
  let hasUnknown = false;
  const eligible = projects.filter(project => {
    const { state } = decide(null, project).create;
    if (state === 'unknown') hasUnknown = true;
    return state === 'allowed';
  });
  return { eligible, hasUnknown };
}
