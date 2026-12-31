import { getTemplateDefaults } from '@/features/deployer/templates/templateDefinitions';
/**
 * Community DAO Template
 *
 * "Community governance works best when close to the people affected.
 * Everyone deserves voice; engagement earns influence."
 */

export const communityDaoTemplate = {
  id: 'community-dao',
  name: 'Community Organization',
  tagline: 'Self-governance for communities that share a common purpose',
  icon: '🏘️',
  color: 'green',

  // Hero content for the invitation-style display
  heroTagline: [
    'Your community.',
    'Your decisions.',
    'Your future.',
  ],
  benefits: [
    {
      iconName: 'UsersThree',
      title: 'Decide Together',
      subtitle: 'Community governance',
      expandedContent: `Proposals, budgets, initiatives, rules—the community decides together. With 70% democracy weight, everyone has voice. 30% participation weight rewards engaged members who show up consistently.`,
    },
    {
      iconName: 'Kanban',
      title: 'Coordinate Work',
      subtitle: 'Projects & initiatives',
      expandedContent: `Coordinate community projects and initiatives. Assign tasks, track progress, recognize contributions. From neighborhood cleanups to global campaigns.`,
    },
    {
      iconName: 'Rocket',
      title: 'Grow Your Community',
      subtitle: 'Vouching & onboarding',
      expandedContent: `Existing members vouch for newcomers, ensuring community values spread. The onboarding process builds understanding while keeping doors open.`,
    },
    {
      iconName: 'Globe',
      title: 'Build Local Power',
      subtitle: 'Scale with structure',
      expandedContent: `Start local, grow global. Working groups and subcommittees let you scale governance while keeping decisions close to those affected.`,
    },
  ],
  socialProof: 'From neighborhood councils to global movements, communities thrive when they self-govern',

  // What you can DO with this - practical capabilities
  capabilities: {
    headline: 'Govern your community with tools that scale from local to global',
    features: [
      {
        name: 'Vote on Community Decisions',
        description: 'Proposals, budgets, initiatives, rules—the community decides together. Everyone has voice; engaged members have more influence.',
        icon: '🗳️',
      },
      {
        name: 'Coordinate Projects & Initiatives',
        description: 'Create working groups, assign tasks, track progress. Whether it\'s a neighborhood cleanup or a global campaign, everyone knows who\'s doing what.',
        icon: '📋',
      },
      {
        name: 'Track Engagement',
        description: 'Shares recognize those who show up consistently. Attending meetings, voting, volunteering—it all counts and it all matters.',
        icon: '⭐',
      },
      {
        name: 'Elect Stewards',
        description: 'Choose community leaders democratically. Clear terms, accountable to members, transparent elections.',
        icon: '🏆',
      },
      {
        name: 'Manage Treasury',
        description: 'Pool resources, fund initiatives, distribute grants. Every dollar traceable, every decision voted on.',
        icon: '💰',
      },
    ],
  },

  // Philosophy - The WHY behind this model
  philosophy: {
    essence: `Communities exist wherever people share something—a neighborhood, an
interest, a profession, a cause. When communities govern themselves, they make
better decisions because they understand local context and live with the results.
The challenge is making governance accessible enough that everyone can participate,
while still rewarding those who consistently show up.

**Hybrid voting with a 50/50 split** captures this balance perfectly: half your
voting power comes from membership (democracy), half from engagement (participation
shares). Everyone matters, but those who consistently show up have earned more
influence. It's the digital town hall that actually works.`,

    keyPrinciple: `Balance voice with presence. Everyone deserves the right to
participate, but those who consistently engage with governance have earned
additional influence. The 50/50 split between democracy and participation
reflects this balance.`,

    historicalContext: `From town halls to online forums, communities have always
found ways to make collective decisions. Blockchain adds transparency and programmable
rules to ancient practices of community governance. Successful organizations like GitcoinDAO
and Bankless prove that decentralized communities can coordinate at scale.`,

    whatHybridVotingMeans: `With a 50/50 hybrid in your community organization:
- 50% of voting power comes from membership (one person, one vote)
- 50% comes from shares (earned through engagement)

**Example:** Voting on a community grant program in a 100-member organization:
- Every member has at least 0.5% voting power just from membership
- A highly engaged member who attends meetings and contributes might have 2-3%
- A casual member who rarely participates might have 0.6%
- This rewards engagement while ensuring everyone's voice counts`,
  },

  // Discovery Questions - Adapt settings to context
  discoveryQuestions: [
    {
      id: 'community_type',
      question: 'What kind of community are you building?',
      options: [
        {
          value: 'geographic',
          label: 'Neighbors in the same area',
        },
        {
          value: 'interest',
          label: 'People with a shared interest or cause',
        },
        {
          value: 'professional',
          label: 'People in the same profession',
        },
      ],
    },
    {
      id: 'existing_structure',
      question: 'How does your community make decisions today?',
      options: [
        {
          value: 'none',
          label: 'We’re starting fresh',
        },
        {
          value: 'informal',
          label: 'We have informal leaders',
        },
        {
          value: 'formal',
          label: 'We have written rules or committees',
        },
      ],
    },
    {
      id: 'expected_participation',
      question: 'How engaged do you expect members to be?',
      options: [
        {
          value: 'high',
          label: 'Most members will take part regularly',
        },
        {
          value: 'moderate',
          label: 'A core group will take part regularly and others occasionally',
        },
        {
          value: 'low',
          label: 'Only a few members will take part regularly',
        },
      ],
    },
  ],

  // Variations - Different configs for different contexts
  variations: {
    default: {
      name: 'Balanced Community',
      settings: {
        democracyWeight: 50,
        participationWeight: 50,
        quorum: 30,
      },
      reasoning: 'Give everyone a voice in neighborhood decisions while recognizing the work members do together.',
    },
    'active-community': {
      name: 'Active Community',
      matchConditions: { expected_participation: 'high' },
      settings: {
        democracyWeight: 70,
        participationWeight: 30,
        quorum: 40,
      },
      reasoning: 'When many members take part, equal votes can carry most of the decision.',
    },
    'broad-community': {
      name: 'Broad Community',
      matchConditions: { expected_participation: 'low' },
      settings: {
        democracyWeight: 30,
        participationWeight: 70,
        quorum: 20,
      },
      reasoning: 'When a smaller group does much of the work, you can give their contributions more weight.',
    },
    'neighborhood': {
      name: 'Neighborhood Organization',
      matchConditions: { community_type: 'geographic' },
      settings: {
        democracyWeight: 60,
        participationWeight: 40,
        quorum: 25,
      },
      reasoning: 'Give neighbors an equal say on local issues, with extra weight for work they do together.',
    },
    'professional-community': {
      name: 'Professional Community',
      matchConditions: { community_type: 'professional' },
      settings: {
        democracyWeight: 40,
        participationWeight: 60,
        quorum: 25,
      },
      reasoning: 'Recognize members who contribute to the field while giving newcomers a say.',
    },
    'transitioning': {
      name: 'Transitioning Community',
      matchConditions: { existing_structure: 'formal' },
      settings: {
        democracyWeight: 50,
        participationWeight: 50,
        quorum: 35,
      },
      reasoning: 'As your group moves from existing rules, try giving equal votes and contributions the same weight.',
    },
  },

  // Growth Path - How governance evolves
  growthPath: {
    stages: [
      {
        name: 'Launching',
        timeframe: '0-6 months',
        description: 'Establishing democratic culture',
        recommendedSettings: {
          democracyWeight: 50,
          participationWeight: 50,
        },
        milestones: [
          'First community-wide vote completed',
          'Core contributors identified',
          'Governance process documented and shared',
        ],
        nextStageSignals: [
          'Consistent participation from core group',
          'Members understand how to propose and vote',
          'Community identity forming',
        ],
      },
      {
        name: 'Growing',
        timeframe: '6-18 months',
        description: 'Scaling participation',
        recommendedSettings: {
          democracyWeight: 50,
          participationWeight: 50,
        },
        milestones: [
          'Successfully onboarded new members',
          'Handled controversial decision well',
          'Working groups or committees functioning',
        ],
        nextStageSignals: [
          'Governance runs without constant founder attention',
          'New members stepping into leadership',
          'Clear community values and norms',
        ],
      },
      {
        name: 'Thriving',
        timeframe: '18+ months',
        description: 'Sustainable community governance',
        recommendedSettings: {
          democracyWeight: 50,
          participationWeight: 50,
        },
        milestones: [
          'Leadership transitions handled smoothly',
          'Community survives founding team changes',
          'Clear impact and value for members',
        ],
        nextStageSignals: [
          'May need to consider sub-communities or federation',
          'Could formalize legal structure if needed',
        ],
      },
    ],
    evolutionPrinciples: [
      {
        principle: 'Legitimacy through participation',
        explanation: `Decisions gain legitimacy when people participate in making
them. Design governance to maximize meaningful participation, not just votes.`,
      },
      {
        principle: 'Access before influence',
        explanation: `Everyone should be able to participate before worrying about
influence distribution. Remove barriers to entry first.`,
      },
      {
        principle: 'Local knowledge matters',
        explanation: `Communities succeed when governance incorporates local
knowledge—the lived experience of members. Create channels for this knowledge
to inform decisions.`,
      },
    ],
  },

  // Pitfalls - What can go wrong
  pitfalls: [
    {
      name: 'Voter Apathy',
      severity: 'high',
      description: `Low turnout undermines the legitimacy of decisions and
concentrates power in the hands of the few who vote.`,
      symptoms: [
        'Consistently low turnout on votes',
        'Same small group making most decisions',
        'Members feel governance doesn\'t affect them',
        'Declining engagement over time',
      ],
      prevention: `Make voting easy (mobile, async). Keep decisions focused and
meaningful. Celebrate participation. Use delegation so busy members can still
have voice.`,
      recovery: `Audit why people aren't participating. Reduce voting frequency—
fewer but more meaningful decisions. Consider delegation or representation.
Meet people where they are, not where you wish they were.`,
    },
    {
      name: 'NIMBY Capture',
      severity: 'high',
      description: `A vocal minority dominates governance, pushing the community
toward narrow interests at the expense of broader good.`,
      symptoms: [
        'Decisions favor a particular subgroup consistently',
        'Loud voices drowning out quieter members',
        'New members feel unwelcome or ignored',
        'Community purpose drifting toward minority interests',
      ],
      prevention: `Anonymous voting options. Clear community mission. Explicit
inclusion of diverse voices. Quorum requirements that prevent small group capture.`,
      recovery: `Return to mission: what is this community for? Create space for
unheard voices. Consider governance reforms to dilute concentrated influence.`,
    },
    {
      name: 'Delegate Disconnect',
      severity: 'medium',
      description: `Elected representatives stop representing. They become
detached from the community they're supposed to serve.`,
      symptoms: [
        'Delegates voting without consulting constituents',
        'Complaints that representatives don\'t understand members',
        'Delegate decisions contradicting community sentiment',
        'Low trust in representative system',
      ],
      prevention: `Regular delegate-member communication. Clear expectations for
representatives. Term limits. Easy recall mechanisms.`,
      recovery: `Strengthen accountability: require delegates to explain votes.
Consider more direct democracy if representation isn't working. Fresh elections
with new candidates.`,
    },
    {
      name: 'Governance Theater',
      severity: 'medium',
      description: `Voting happens but doesn't matter. Real decisions are made
elsewhere, and governance becomes performative.`,
      symptoms: [
        'Votes always go the way leadership wants',
        'Important decisions never come to vote',
        'Members feel their votes don\'t matter',
        'Decreasing seriousness about governance',
      ],
      prevention: `All significant decisions should go through governance.
Create clear scope for what requires community approval. Transparency about
all decision-making.`,
      recovery: `Acknowledge the problem. Commit to bringing real decisions to
the community. May need governance reform to give votes actual power.`,
    },
  ],

  // Education - Concepts and tooltips
  education: {
    concepts: {
      'hybrid-voting': {
        title: 'Balanced Community Voting',
        short: 'Equal membership rights plus earned influence from engagement',
        detailed: `The 50/50 hybrid means half your voting power comes from just
being a community member (everyone equal), and half from your
shares (earned through engagement). This balances the democratic ideal that
everyone matters with the practical reality that engaged members understand
issues more deeply.`,
        whenToUse: 'Start at 50/50. Shift toward democracy for high-engagement communities, toward participation for low-engagement.',
      },
      'participation-tokens': {
        title: 'Engagement Recognition',
        short: 'Shares that track your community engagement',
        detailed: `Shares recognize consistent community engagement:
voting, attending meetings, volunteering, contributing to initiatives. They're
not currency—they're a record of who shows up. Members who engage more have
earned more influence in community decisions.`,
        whenToUse: 'Define what counts as engagement for your community. Voting? Events? Volunteering? All of the above?',
      },
      'community-governance': {
        title: 'Community Governance',
        short: 'How communities make collective decisions',
        detailed: `Community governance is the process by which a community makes
decisions that affect everyone. Good governance is accessible, transparent, and
reflects the community's values. It should feel like an expression of community,
not a burden.`,
        whenToUse: 'Design governance to match your community\'s culture and participation patterns.',
      },
      'delegation': {
        title: 'Delegation',
        short: 'Letting someone vote on your behalf',
        detailed: `Delegation allows busy members to participate by choosing
someone they trust to vote for them. Good delegation systems let you delegate
to different people for different topics, and let you override your delegate
on specific votes.`,
        whenToUse: 'Enable delegation when many members can\'t participate directly in every vote.',
      },
      'quorum': {
        title: 'Quorum',
        short: 'Minimum participation for valid decisions',
        detailed: `Quorum prevents decisions from being made by tiny minorities.
But set it too high and nothing gets decided. The right quorum depends on your
community's actual participation patterns.`,
        whenToUse: 'Set quorum based on realistic participation, not ideal participation.',
      },
    },
    tooltips: {
      democracyWeight: 'How much voting power comes from equal membership (one person, one vote)',
      participationWeight: 'How much voting power comes from active engagement in the community',
      quorum: 'Percentage of support needed to pass a decision',
    },
    contextualHelp: {
      'low-quorum-warning': {
        trigger: { quorum: { lte: 15 } },
        title: 'Very Low Quorum',
        content: `Quorum below 15% means a small fraction of members can make
decisions. This might be necessary for low-engagement communities, but be
aware that decisions may not reflect broad community sentiment.`,
      },
      'high-participation-weight': {
        trigger: { participationWeight: { gte: 80 } },
        title: 'High Participation Weight',
        content: `With 80%+ participation weight, active members have much more
influence than occasional participants. This rewards engagement but may
discourage casual members from voting. Make sure paths to participation are
clear and accessible.`,
      },
    },
  },

  // Default configuration
  defaults: getTemplateDefaults('community-dao'),

  // UI guidance
  ui: {
    guidanceText: {
      default: 'Define roles for your community. Most communities have Members and elected Stewards who help coordinate.',
      small: 'Small communities can often operate with just Members—everyone participates equally.',
      large: 'Larger communities benefit from Stewards, working groups, or committees to help coordinate.',
      governance: 'Balance equal voice (democracy) with rewarding engagement (participation). 50/50 is a good starting point.',
      identity: 'Choose a name that reflects what brings your community together.',
    },
  },
};

export default communityDaoTemplate;
