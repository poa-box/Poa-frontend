import React from 'react';
import styles from './Tailoring.module.css';

export function GrowthPathVisualizer({ template }) {
  const stages = template.growthPath?.stages;
  if (!stages?.length) return null;

  return (
    <details className={styles.growth}>
      <summary>How might our group grow?</summary>
      <p>Use these milestones to decide when to revisit your rules. Nothing changes automatically.</p>
      {stages.map(stage => (
        <section key={stage.name}>
          <h2>{stage.name} · {stage.timeframe}</h2>
          <p>{stage.description}</p>
          <ul>{stage.milestones.map(item => <li key={item}>{item}</li>)}</ul>
          {stage.nextStageSignals?.length > 0 && (
            <details>
              <summary>Signs you’re ready to move on</summary>
              <ul>{stage.nextStageSignals.map(item => <li key={item}>{item}</li>)}</ul>
            </details>
          )}
        </section>
      ))}
    </details>
  );
}

export default GrowthPathVisualizer;
