import {
  PiCompass,
  PiHouse,
  PiChartBar,
  PiKanban,
  PiArticle,
  PiScales,
  PiGavel,
  PiPencilLine,
  PiBank,
  PiGraduationCap,
  PiTreeStructure,
  PiFolderPlus,
  PiCheckSquare,
  PiClipboardText,
  PiSignIn,
  PiCheckCircle,
} from 'react-icons/pi';

export const TOUR_STEPS = [
  // --- Dashboard ---
  {
    id: 'nav',
    page: '/dashboard',
    title: 'Navigation',
    description: 'Switch between tasks, voting and other sections of your organization.',
    icon: PiCompass,
    action: null,
    target: '[data-tour="nav-links"]',
    placement: 'bottom',
    forceInteraction: false,
  },
  {
    id: 'org-info',
    page: '/dashboard',
    title: 'Your organization',
    description: 'Open the organization name to see the public introduction. You can copy an invitation link under Roles & membership.',
    icon: PiHouse,
    action: null,
    target: '[data-tour="org-info"]',
    placement: 'right',
    forceInteraction: false,
  },
  {
    id: 'org-stats',
    page: '/dashboard',
    title: 'At a glance',
    description: 'Check membership, rewards earned and the number of active and completed tasks.',
    icon: PiChartBar,
    action: null,
    target: '[data-tour="org-stats"]',
    placement: 'left',
    forceInteraction: false,
  },

  // --- Tasks ---
  {
    id: 'tasks',
    page: '/tasks',
    title: 'Task board',
    description: 'Tasks move from open to in progress, then to review and completion.',
    icon: PiKanban,
    action: null,
    target: '[data-tour="task-board"]',
    placement: 'bottom',
    forceInteraction: false,
  },
  {
    id: 'task-card',
    page: '/tasks',
    title: 'Choosing a task',
    description: 'Check the time estimate, difficulty and reward before you take on a task.',
    icon: PiKanban,
    action: null,
    // Match either a real card (orgs with projects) or the demo card (fresh orgs)
    target: '[data-tour="task-card"], [data-tour="example-task-card"]',
    placement: 'left',
    forceInteraction: false,
  },
  {
    id: 'task-detail',
    page: '/tasks',
    title: 'Task details',
    description: 'Open a task to read the requirements, claim it or submit your work for review.',
    icon: PiArticle,
    action: null,
    target: '[data-tour="example-task-modal"]',
    placement: 'left',
    forceInteraction: false,
    skip: (ctx) => ctx.hasProjects,
  },

  // --- Org Structure (before project creation so admins understand role hats) ---
  {
    id: 'org-structure',
    page: '/team',
    title: 'Roles and permissions',
    description: 'See who holds each role and what they can do.',
    icon: PiTreeStructure,
    action: null,
    target: '[data-tour="org-roles"]',
    placement: 'bottom',
    forceInteraction: false,
  },

  // --- Setup actions ---
  // create-project shows for any exec; the title/copy stays neutral so admins
  // re-running the tour aren't told to set up their "first" project.
  {
    id: 'create-project',
    page: '/tasks',
    title: 'Create a project',
    description: 'Projects group related tasks. Review the suggested name and description before creating yours.',
    icon: PiFolderPlus,
    action: 'create-project',
    ctaText: 'Click "Create Project"',
    target: '[data-tour="create-project-btn"]',
    mobileTarget: '[data-tour="create-project-mobile-btn"]',
    placement: 'right',
    forceInteraction: true,
    skip: (ctx) => !ctx.canCreateProject,
  },
  // create-task requires a project to exist (otherwise the add-task-btn isn't
  // mounted). With current-step pinning in TourContext, the user lands here
  // either by successfully creating a project (auto-advance) or by being in
  // the tour with prior projects.
  {
    id: 'create-task',
    page: '/tasks',
    title: 'Add a task',
    description: 'Describe the work and set its difficulty so members can decide whether to claim it.',
    icon: PiCheckSquare,
    action: 'create-task',
    ctaText: 'Click the + button',
    target: '[data-tour="add-task-btn"]',
    placement: 'bottom',
    forceInteraction: true,
    skip: (ctx) => !ctx.canCreateTaskAnywhere || !ctx.hasProjects,
  },

  // --- Voting ---
  {
    id: 'voting-overview',
    page: '/voting',
    title: 'Voting',
    description: 'Polls ask for opinions. Binding votes can change the organization or authorize spending.',
    icon: PiScales,
    action: null,
    target: '[data-tour="voting-header"]',
    placement: 'right',
    forceInteraction: false,
  },
  {
    id: 'voting-hybrid-detail',
    page: '/voting',
    title: 'How your vote counts',
    description: 'Check how this organization weighs votes. Each decision shows who can vote.',
    icon: PiScales,
    action: null,
    target: '[data-tour="voting-hybrid-detail"]',
    placement: 'bottom',
    forceInteraction: false,
  },
  {
    id: 'voting-panel',
    page: '/voting',
    title: 'Open decisions',
    description: 'Open a vote to check the choices, deadline and eligibility. The archive holds past results.',
    icon: PiGavel,
    action: null,
    target: '[data-tour="voting-panel"]',
    placement: 'right',
    forceInteraction: false,
  },
  {
    id: 'create-vote-preview',
    page: '/voting',
    title: 'Creating a vote',
    description: 'Choose the decision you want the group to make, then review the proposed changes.',
    icon: PiPencilLine,
    action: null,
    target: null,
    placement: 'bottom-fixed',
    forceInteraction: false,
    noOverlay: true, // Don't darken the page — the Create Vote modal should stay visible
    skip: (ctx) => !ctx.isAuthenticated || !ctx.canCreateProposal,
  },

  // --- Treasury (conditional) ---
  {
    id: 'treasury',
    page: '/treasury',
    title: 'Treasury',
    description: 'Check what the organization holds, what members can claim and how money has been shared.',
    icon: PiBank,
    action: null,
    target: null,
    placement: 'bottom-fixed',
    forceInteraction: false,
    noOverlay: true, // Don't darken — let user see the full treasury page
    skip: (ctx) => ctx.hideTreasury,
  },

  // --- Education Hub (conditional) ---
  {
    id: 'education-hub',
    page: '/learn',
    title: 'Learn & Earn',
    description: 'Choose a module to see the reading material, quiz and reward.',
    icon: PiGraduationCap,
    action: null,
    target: '[data-tour="education-hub-content"]',
    placement: 'bottom',
    forceInteraction: false,
    skip: (ctx) => !ctx.educationHubEnabled,
  },

  // --- Ending: Member with existing projects ---
  {
    id: 'claim-task-prompt',
    page: '/tasks',
    title: 'Find your first task',
    description: 'Choose an open task and check what it requires before claiming it.',
    icon: PiClipboardText,
    action: null,
    target: null,
    placement: 'center',
    forceInteraction: false,
    skip: (ctx) => !ctx.isAuthenticated || !ctx.hasMemberRole || !ctx.hasProjects,
  },

  // --- Ending: Non-authenticated visitor ---
  {
    id: 'join-prompt',
    page: '/join',
    title: 'Join this organization',
    description: 'Sign in to check which roles are available and what you need to join.',
    icon: PiSignIn,
    action: null,
    target: '[data-tour="join-content"]',
    placement: 'right',
    forceInteraction: false,
    skip: (ctx) => ctx.isAuthenticated,
  },

  // --- Completion (only for admins who created project/task) ---
  {
    id: 'complete',
    page: null,
    title: 'Invite others',
    description: 'Share the invitation link with people you’d like to work with.',
    icon: PiCheckCircle,
    action: null,
    target: null,
    placement: 'center',
    forceInteraction: false,
    // Skip when member (got claim-task-prompt) or visitor (got join-prompt)
    skip: (ctx) => (ctx.isAuthenticated && ctx.hasMemberRole && ctx.hasProjects) || !ctx.isAuthenticated,
  },
];
