import { getTemplateDefaults } from '@/features/deployer/templates/templateDefinitions';
/**
 * Custom Template
 *
 * "Sometimes you need to build something new.
 * But with great power comes great responsibility."
 */

export const customTemplate = {
  id: 'custom',
  name: 'Custom',
  tagline: 'Design your own governance from scratch',
  icon: '🔧',
  color: 'gray',

  // Hero content for the invitation-style display
  heroTagline: [
    'Your rules.',
    'Your way.',
    'Built from scratch.',
  ],
  benefits: [
    {
      iconName: 'UsersThree',
      title: 'Decide Together',
      subtitle: 'Your voting rules',
      expandedContent: `Set your own democracy/participation balance. Pure democracy? Full meritocracy? Anything in between. Start with 50/50 if unsure—you can always adjust based on experience.`,
    },
    {
      iconName: 'Kanban',
      title: 'Coordinate Work',
      subtitle: 'Projects & tasks',
      expandedContent: `Create projects, assign tasks, track completion. Whatever your organization does, coordinate it transparently. Define what "engagement" means for your context.`,
    },
    {
      iconName: 'Sliders',
      title: 'Total Flexibility',
      subtitle: 'Every setting configurable',
      expandedContent: `Roles, permissions, vouching rules, quorum—all configurable. Build exactly the governance structure your organization needs. Add complexity only when you need it.`,
    },
    {
      iconName: 'Lightbulb',
      title: 'Your Rules',
      subtitle: 'Built from scratch',
      expandedContent: `Sometimes your organization doesn't fit neatly into existing templates. Custom governance lets you build exactly what you need—but with great power comes great responsibility.`,
    },
  ],
  socialProof: 'For organizations that know exactly what they need',

  // What you can DO with this - practical capabilities
  capabilities: {
    headline: 'Build exactly the governance your organization needs',
    features: [
      {
        name: 'Vote Your Way',
        description: 'Set your own democracy/participation balance. Pure democracy? Full meritocracy? Anything in between. You decide what fits.',
        icon: '🗳️',
      },
      {
        name: 'Define Custom Roles',
        description: 'Create the exact role structure you need. Hierarchies, permissions, vouching rules—all configurable.',
        icon: '👥',
      },
      {
        name: 'Track What Matters',
        description: 'Shares can track whatever contributions you value. Define what "engagement" means for your context.',
        icon: '📊',
      },
      {
        name: 'Manage Tasks & Projects',
        description: 'Create projects, assign tasks, track completion. Whatever your organization does, coordinate it transparently.',
        icon: '✅',
      },
      {
        name: 'Enable What You Need',
        description: 'Education hub? Elections? Revenue sharing? Enable the features that matter, skip what doesn\'t.',
        icon: '⚙️',
      },
    ],
  },

  // Philosophy - The WHY behind this model
  philosophy: {
    essence: `Sometimes your organization doesn't fit neatly into existing templates.
Custom governance lets you build exactly what you need. But custom comes with
responsibility: you're making design decisions that will affect how your
community functions for years to come.

**Hybrid voting is the foundation:** you set the balance between democracy (equal voice)
and participation (earned influence). This slider is the most important decision in
custom governance—it determines whether your org leans democratic, meritocratic, or
balanced.`,

    keyPrinciple: `Before going custom, ask: is this truly unique, or am I
reinventing the wheel? Most governance problems have been solved before.
Custom governance should build on proven patterns, not ignore them.`,

    historicalContext: `The history of governance is full of well-intentioned
experiments that failed. Novel designs often look great on paper but struggle
in practice. The most successful custom governance starts with existing
patterns and adapts them thoughtfully.`,

    whatHybridVotingMeans: `Hybrid voting combines two sources of voting power:
- **Democracy weight:** Equal voice for every member (one person, one vote portion)
- **Participation weight:** Influence earned through engagement (contribution-based portion)

**How to set your balance:**
- 100/0 = Pure democracy. Everyone equal regardless of engagement.
- 80/20 = Mostly democratic. Engagement matters a little.
- 50/50 = Balanced. Equal voice and earned influence both matter.
- 30/70 = Meritocratic. Those who contribute most guide decisions.
- 0/100 = Pure meritocracy. Influence only through contribution.

Start with 50/50 if unsure. You can always adjust based on experience.`,
  },

  // Self-Assessment Questions - Before proceeding
  selfAssessment: [
    {
      id: 'why_custom',
      question: 'Why start with your own rules?',
      options: [
        {
          value: 'unique',
          label: 'Our group needs its own rules',
          feedback: 'List the decisions your group needs to make together.',
          riskLevel: 'low',
        },
        {
          value: 'control',
          label: 'I want to choose every setting',
          feedback: 'You can also edit any of the other templates.',
          riskLevel: 'medium',
        },
        {
          value: 'learning',
          label: 'I want to learn by trying different rules',
          feedback: 'Try comparing two voting rules before launch.',
          riskLevel: 'medium',
        },
        {
          value: 'unsure',
          label: 'I’m still exploring',
          feedback: 'You can explore another template before you decide.',
          riskLevel: 'high',
        },
      ],
    },
    {
      id: 'experience_level',
      question: 'Have you helped set up a group before?',
      options: [
        {
          value: 'expert',
          label: 'I’ve helped lead several groups',
          feedback: 'Which rules have worked well for your other groups?',
          riskLevel: 'low',
        },
        {
          value: 'moderate',
          label: 'I’ve taken part in group decisions',
          feedback: 'Start with a decision you remember making together.',
          riskLevel: 'medium',
        },
        {
          value: 'beginner',
          label: 'This is my first time setting up a group',
          feedback: 'Start with who can join and how each member can vote.',
          riskLevel: 'high',
        },
      ],
    },
    {
      id: 'studied_similar',
      question: 'Have you studied similar organizations?',
      options: [
        {
          value: 'yes_deeply',
          label: 'I’ve looked closely at several groups',
          feedback: 'Pick one rule you’d like to borrow.',
          riskLevel: 'low',
        },
        {
          value: 'somewhat',
          label: 'I know a little about similar groups',
          feedback: 'Consider asking a similar group how it welcomes new members.',
          riskLevel: 'medium',
        },
        {
          value: 'no',
          label: 'I’m starting fresh',
          feedback: 'Walk through your first decision with a teammate.',
          riskLevel: 'high',
        },
      ],
    },
  ],

  // Discovery Questions - Help guide custom setup
  discoveryQuestions: [
    {
      id: 'governance_style',
      question: 'What\'s your preferred decision-making style?',
      options: [
        {
          value: 'democratic',
          label: 'Each member has an equal say',
          feedback: 'Give equal votes all the weight in your voting rules.',
        },
        {
          value: 'meritocratic',
          label: 'Contributions carry more weight',
          feedback: 'Decide which kinds of work earn rewards and how they affect voting.',
        },
        {
          value: 'balanced',
          label: 'Equal votes and contributions count equally',
          feedback: 'Try an even split between equal votes and rewards for work.',
        },
        {
          value: 'hierarchical',
          label: 'Leaders decide with input from members',
          feedback: 'Choose who can propose changes and who can vote. Use polls to hear from others.',
        },
      ],
    },
    {
      id: 'decision_frequency',
      question: 'How often will your organization make collective decisions?',
      options: [
        {
          value: 'frequent',
          label: 'Several times a week',
          feedback: 'Decide which routine choices a project team can make together.',
        },
        {
          value: 'moderate',
          label: 'A few times a month',
          feedback: 'Agree on a regular time to read and discuss proposals.',
        },
        {
          value: 'rare',
          label: 'Only for major decisions',
          feedback: 'List the decisions that need a vote from the whole group.',
        },
      ],
    },
    {
      id: 'member_commitment',
      question: 'What level of commitment do you expect from members?',
      options: [
        {
          value: 'high',
          label: 'Regular involvement',
          feedback: 'Consider how many members can reliably vote on each proposal.',
        },
        {
          value: 'medium',
          label: 'Occasional help alongside other commitments',
          feedback: 'Choose a minimum voter count that works during busy weeks.',
        },
        {
          value: 'low',
          label: 'Casual participation',
          feedback: 'Plan how to reach members who check in less often.',
        },
      ],
    },
  ],

  // Pitfalls - What can go wrong with custom governance
  pitfalls: [
    {
      name: 'Complexity Trap',
      severity: 'high',
      description: `Over-engineering governance makes it unusable. Every feature
adds cognitive load. Simple governance that people use beats complex governance
that nobody understands.`,
      symptoms: [
        'Members don\'t understand how decisions work',
        'Documentation required to do basic things',
        'Processes abandoned in favor of informal decisions',
        'Governance becomes burden rather than empowerment',
      ],
      prevention: `Start simple. Add complexity only when you have a specific
problem that requires it. Every feature should earn its place.`,
      recovery: `Audit what's actually being used. Remove everything that isn't.
Simplify ruthlessly. It's easier to add features than remove them.`,
    },
    {
      name: 'Untested Assumptions',
      severity: 'high',
      description: `Novel governance designs often fail in practice because they're
based on how people should behave, not how they actually do.`,
      symptoms: [
        'Participation lower than expected',
        'People gaming the system in unexpected ways',
        'Outcomes not matching intentions',
        'Frustration with "why isn\'t this working?"',
      ],
      prevention: `Test assumptions before committing. Start with a pilot group.
Be ready to iterate quickly. Build in feedback mechanisms.`,
      recovery: `Accept that the design needs revision. Gather data on what's
actually happening. Adapt based on reality, not ideals.`,
    },
    {
      name: 'Reinventing the Wheel',
      severity: 'medium',
      description: `Custom governance that recreates solved problems, just worse.
Original isn't always better.`,
      symptoms: [
        'Struggling with problems other orgs solved long ago',
        'Missing obvious features that templates include',
        'Spending time on governance infrastructure instead of mission',
      ],
      prevention: `Study existing patterns. Use templates as starting points.
Only go custom where you have specific needs templates don't meet.`,
      recovery: `Be humble. Look at what works elsewhere. Consider migrating
to a template and customizing from there.`,
    },
    {
      name: 'Specification Creep',
      severity: 'medium',
      description: `Spending so much time designing governance that you never
actually start governing. Analysis paralysis disguised as thoroughness.`,
      symptoms: [
        'Months of discussion before first vote',
        'Endless debates about theoretical scenarios',
        'Perfect becoming enemy of good',
        'Organization exists on paper but not in practice',
      ],
      prevention: `Time-box governance design. Launch with minimum viable
governance and iterate. Real experience beats theoretical planning.`,
      recovery: `Stop planning. Launch now. Fix problems as they emerge.
You'll learn more from two weeks of operation than two months of planning.`,
    },
  ],

  // Education - Concepts for custom governance
  education: {
    concepts: {
      'hybrid-voting': {
        title: 'Understanding Hybrid Voting',
        short: 'The balance between equal voice and earned influence',
        detailed: `Hybrid voting is your most important design decision. The
democracy/participation slider determines your organization's character:
- High democracy (80%+): Everyone nearly equal, accessible, inclusive
- Balanced (40-60%): Both membership and engagement matter
- High participation (70%+): Meritocratic, rewards active contributors

There's no "right" answer—only what fits your organization's values and goals.`,
        whenToUse: 'Start at 50/50 if unsure. Adjust based on your values and observed behavior.',
      },
      'participation-tokens': {
        title: 'Custom Engagement Tracking',
        short: 'Define what "engagement" means for your organization',
        detailed: `Shares track engagement—but you decide what counts.
For some orgs, it's completing tasks. For others, it's voting or meeting
attendance. For decentralized organizations, it might be on-chain activity. Define clearly what earns
shares in your context, and communicate it to members.`,
        whenToUse: 'Be explicit about what earns shares. Ambiguity creates frustration and gaming.',
      },
      'governance-design': {
        title: 'Governance Design',
        short: 'The art and science of structuring collective decision-making',
        detailed: `Good governance design balances multiple tensions: efficiency
vs. participation, simplicity vs. flexibility, individual vs. collective.
There are no perfect answers—only tradeoffs suited to your context.`,
        whenToUse: 'Take governance design seriously, but don\'t let it become an end in itself.',
      },
      'minimum-viable-governance': {
        title: 'Minimum Viable Governance',
        short: 'Start with the simplest governance that could work',
        detailed: `Like minimum viable product, minimum viable governance gets
you started with just enough structure. You can always add complexity later.
Starting complex is much harder to fix than starting simple.`,
        whenToUse: 'Always start simpler than you think you need. Add complexity only when you have specific problems.',
      },
      'iteration': {
        title: 'Governance Iteration',
        short: 'Evolving governance based on experience',
        detailed: `The best governance evolves through use. Build in mechanisms
for review and change. Expect to iterate. First-time-right is unrealistic.`,
        whenToUse: 'Plan for change from day one. Schedule governance reviews. Make amendment processes clear.',
      },
    },
    tooltips: {
      democracyWeight: 'How much voting power comes from equal membership (one person, one vote)',
      participationWeight: 'How much voting power is earned through active engagement',
      quorum: 'Percentage of support needed to pass a decision',
    },
    contextualHelp: {
      'high-risk-warning': {
        trigger: { selfAssessment: { riskLevel: 'high' } },
        title: 'Consider Starting with a Template',
        content: `Based on your self-assessment, custom governance may be more
challenging than expected. Consider starting with a template and customizing
it—this gives you a proven foundation to build on.`,
      },
    },
  },

  // Default configuration - minimal starting point
  defaults: getTemplateDefaults('custom'),

  // UI guidance
  ui: {
    guidanceText: {
      default: 'You\'re building custom governance. Start simple and add complexity only when needed.',
      governance: 'Think carefully about your voting setup. This is the foundation of your governance.',
      identity: 'Choose a name that reflects your organization\'s unique purpose.',
    },
    warnings: {
      beforeStart: `Custom governance gives you full control, but also full
responsibility. Before proceeding, we recommend:
1. Studying at least 3 similar organizations
2. Starting with minimum viable governance
3. Planning for iteration—your first design won't be perfect`,
    },
  },
};

export default customTemplate;
