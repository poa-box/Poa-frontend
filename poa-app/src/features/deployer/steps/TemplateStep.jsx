import React, { useState } from 'react';
import { useDeployer } from '@/features/deployer/context/DeployerContext';
import { getRichTemplateById, findBestVariation } from '@/features/deployer/templates';
import { DiscoveryQuestions } from '@/features/deployer/components/governance/DiscoveryQuestions';
import { RecommendationView, TeamSummary, VotingSummary } from '@/features/deployer/components/governance/RecommendationView';

import { GrowthPathVisualizer } from '@/features/deployer/components/governance/GrowthPathVisualizer';
import styles from '@/features/deployer/components/governance/Tailoring.module.css';

const principles = {
  'worker-coop': 'Workers and stewards have an equal vote. Stewards help review work and welcome other stewards.',
  'creative-collective': 'Artists and curators share the same say in decisions and can review each other’s work.',
  'student-org': 'Executives welcome new members and organize tasks. Both roles can vote and take part in learning.',
  'community-dao': 'Neighbors and delegates can both propose changes. Delegates can also review the work members do together.',
  'open-source': 'Maintainers organize tasks and contributors help shape the project. Members gain voting power as they earn rewards.',
  custom: 'Start with open membership and equal votes. Members decide together who can take on the admin role.',
};

export function TemplateDetailPanel({ template, onBack, onContinue }) {
  const { state } = useDeployer();
  const resume = state.ui.templateApplied && state.ui.selectedTemplate === template.id;
  return (
    <div className={styles.root + ' ' + styles.modal}>
      <p className={styles.label}>Template defaults</p>
      <h2>{template.name}</h2>
      <p className={styles.subhead}>{principles[template.id]}</p>
      <div className={styles.actions}>
        <button type="button" onClick={onBack}>Back to templates</button>
        <button type="button" onClick={onContinue}>{resume ? 'Resume setup' : 'Use this template'}</button>
      </div>
      <VotingSummary voting={template.defaults.voting} organization={state.organization} />
      <TeamSummary config={template.defaults} />
      <GrowthPathVisualizer template={template} />
    </div>
  );
}

export function TemplateStep({ onBack, onFinish }) {
  const { state, actions } = useDeployer();
  const [showRecommendation, setShowRecommendation] = useState(false);
  const template = getRichTemplateById(state.ui.selectedTemplate);
  const existingDraft = state.ui.templateApplied ? state : null;

  if (!template) return null;
  const { variation, variationKey } = findBestVariation(template, state.templateJourney.discoveryAnswers);

  function finish(applySuggestion) {
    if (!existingDraft) actions.applyTemplate(template.id);
    if (applySuggestion) actions.applyVariation(variation, template);
    onFinish();
  }

  if (showRecommendation && variation) {
    return (
      <RecommendationView
        template={template}
        existingDraft={existingDraft}
        organization={state.organization}
        variationKey={variationKey}
        onConfirm={() => finish(true)}
        onBack={() => setShowRecommendation(false)}
      />
    );
  }

  return (
    <DiscoveryQuestions
      template={template}
      onBack={onBack}
      onSkip={() => finish(false)}
      onSeeRecommendation={() => {
        if (!variation) return finish(false);
        actions.setMatchedVariation(variationKey);
        setShowRecommendation(true);
      }}
    />
  );
}

export default TemplateStep;
