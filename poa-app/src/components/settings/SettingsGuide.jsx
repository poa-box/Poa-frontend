import React from 'react';
import { FiArrowUpRight } from 'react-icons/fi';
import OrgLogo from '@/components/common/OrgLogo';
import { validOrganizationLink, validHourlyRate } from '@/components/settings/settingsValidation';
import { bannerStyle } from '@/util/colorContrast';
import { calculatePayout } from '@/util/taskUtils';
import styles from '@/components/settings/Settings.module.css';

function SettingsMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 114 70" fill="white" stroke="#18192b" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
      <path d="M40 74Q41 9 69 9Q96 9 98 74Z" />
      <g fill="#fada76">
        <path d="M43 26C44 10 57 4 69 4S94 12 95 26Z" />
        <path d="M65 16V4Q65 2 67 2H71Q73 2 73 4V16M40 25H98V30H40Z" />
      </g>
      <circle cx="57" cy="43" r="9" />
      <circle cx="80" cy="43" r="9" />
      <g fill="#18192b" stroke="none">
        <circle cx="55" cy="45" r="5.8" />
        <circle cx="78" cy="45" r="5.8" />
      </g>
      <path d="M65 53Q68 56 72 53" fill="none" />
      <g transform="rotate(-8 30 55)">
        <path d="M7 74V41Q7 37 11 37H41Q45 37 45 41V74Z" fill="#7be3c4" />
        <path d="M14 46H38M14 55H38M14 64H38" />
        <circle cx="22" cy="46" r="3.5" />
        <circle cx="32" cy="55" r="3.5" />
        <circle cx="20" cy="64" r="3.5" />
      </g>
      <path d="M44 56Q50 53 53 59T49 66Q43 67 41 62T44 56Z" />
    </svg>
  );
}

export function SettingsGuide({ title, children }) {
  return (
    <aside className={styles.guide} aria-label={title}>
      <div className={styles.guideTitle}>
        <h2>{title}</h2>
        <SettingsMark />
      </div>
      {children}
    </aside>
  );
}

export function IdentityPreview({ name, description, logo, color, links }) {
  const banner = bannerStyle(color);
  const validLinks = links.filter(validOrganizationLink);
  const hasDescription = description.trim() && !/^(No description provided|Organization description loading)/.test(description.trim());
  return (
    <SettingsGuide title="Public page preview">
      <div className={styles.preview} style={banner} data-light={banner.color === '#000'}>
        <div className={styles.identity}>
          <OrgLogo name={name} logoUrl={logo} className={styles.logo} />
          <h3>{name.trim() || 'Organization name'}</h3>
          <p>{hasDescription ? description.trim() : 'Get to know our members, see what we’re working on and find a way to take part.'}</p>
          {!!validLinks.length && (
            <div className={styles.previewLinks}>
              {validLinks.map((link, index) => (
                <a key={index} href={link.url} target="_blank" rel="noopener noreferrer">{link.name}<FiArrowUpRight aria-hidden /></a>
              ))}
            </div>
          )}
        </div>
      </div>
    </SettingsGuide>
  );
}

export function RewardsPreview({ hoursOnly, hourlyRate, tokenLabel }) {
  if (hoursOnly && !validHourlyRate(hourlyRate)) {
    return <SettingsGuide title="Reward examples"><p className={styles.help}>Enter an hourly rate to preview rewards.</p></SettingsGuide>;
  }
  const examples = hoursOnly
    ? [['1 hour', 'medium', 1], ['2 hours', 'medium', 2], ['3 hours', 'medium', 3]]
    : [['Easy', 'easy', 2], ['Medium', 'medium', 2], ['Hard', 'hard', 2], ['Very hard', 'veryHard', 2]];
  return (
    <SettingsGuide title="Reward examples">
      <p className={styles.help}>{hoursOnly ? 'Hours determine the reward at every difficulty.' : 'Compare tasks that each take two hours.'}</p>
      <dl className={styles.examples}>
        {examples.map(([label, difficulty, hours]) => (
          <div key={label}><dt>{label}</dt><dd>{calculatePayout(difficulty, hours, { hoursOnly, hourlyRate })} {tokenLabel}</dd></div>
        ))}
      </dl>
    </SettingsGuide>
  );
}
