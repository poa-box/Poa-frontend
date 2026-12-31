import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createParityHost } from '@/test/parityHost'
import { TeamStep } from '@/features/deployer/steps/TeamStep'
import { ACTION_TYPES, deployerReducer, initialState } from '@/features/deployer/context/deployerReducer'
import { getTemplateDefaults, TEMPLATE_LIST } from '@/features/deployer/templates/templateDefinitions'
import { mapCoreDeploymentParams } from '@/lib/deployment/coreDeployment'
import { TaskPermission as bits } from '@/util/permissions'
import { togglePermissionGroup } from '@/features/deployer/components/permissions/RolePermissions'
import { POWER_BUNDLES } from '@/features/deployer/utils/powerBundles'
import { changeTaskMask } from '@/features/deployer/components/permissions/TaskManagerPermsMatrix'

const data = vi.hoisted(() => ({
  founder: '0x1111111111111111111111111111111111111111',
  other: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  selects: [], checks: [], next: vi.fn(),
}))
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: data.founder }) }))
vi.mock('@/components/common', () => ({ UserSearchInput: props => { data.pick = props.onSelect; return null } }))
vi.mock('@/components/common/UserIdentity', () => ({ default: () => null }))
vi.mock('@/features/deployer/components/common', () => ({
  NavigationButtons: props => { data.continue = props.onNext; data.nextDisabled = props.nextDisabled; return null },
}))
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra()
  chakra.Select = function Select(props) { data.selects.push(props); return <select defaultValue={props.value}>{props.children}</select> }
  chakra.Checkbox = function Checkbox(props) { data.checks.push(props); return <span>{props.children}</span> }
  return chakra
})
vi.mock('@/features/deployer/context/DeployerContext', () => ({
  useDeployer: () => ({ state: data.state, actions: data.actions, selectors: { isAdvancedMode: () => data.advanced } }),
}))
// Exercise the live editor with one card expanded in server-rendered tests.
vi.mock('@/features/deployer/components/role/RoleEditor', async importOriginal => {
  const { RoleEditor } = await importOriginal()
  return { RoleEditor: props => <RoleEditor {...props} expanded={props.index === data.expanded} /> }
})

function render() {
  data.selects = []
  data.checks = []
  return renderToStaticMarkup(<TeamStep />)
}

beforeEach(() => {
  data.state = structuredClone(initialState)
  Object.assign(data.state.organization, { name: 'Together', description: 'Shared work', username: 'founder' })
  data.expanded = 0
  data.advanced = false
  const dispatch = (type, payload) => { data.state = deployerReducer(data.state, { type, payload }) }
  data.actions = {
    nextStep: data.next,
    removeRole: index => dispatch(ACTION_TYPES.REMOVE_ROLE, index),
    updateRole: (index, updates) => dispatch(ACTION_TYPES.UPDATE_ROLE, { index, updates }),
    setPermissionRoles: (permissionKey, roleIndices) => dispatch(ACTION_TYPES.SET_PERMISSION_ROLES, { permissionKey, roleIndices }),
    setTaskManagerPerm: (roleIndex, mask) => dispatch(ACTION_TYPES.SET_TASK_MANAGER_PERM, { roleIndex, mask }),
  }
})

describe('Team step', () => {
  it('keeps role names editable and exposes blank and duplicate feedback until corrected', async () => {
    const host = createParityHost()
    try {
      await host.render(<TeamStep />)
      const field = () => host.nodes().find(node => node.tagName === 'INPUT' && host.props(node).maxLength === 32)
      for (const [value, error] of [['  ', 'Role name is required'], ['  exECutive ', 'Role names must be unique']]) {
        await host.change(field(), value)
        await host.render(<TeamStep />)
        expect(data.state.roles[0].name).toBe(value)
        expect(data.nextDisabled).toBe(true)
        expect(host.props(field())['aria-invalid']).toBe(true)
        const errorId = host.props(field())['aria-describedby']
        expect(host.nodes().find(node => node.attributes.id === errorId)?.textContent).toBe(error)
        await host.click(host.button('Done editing'))
        expect(document.activeElement).toBe(field())
      }
      await host.change(field(), '  Show Host  ')
      await host.render(<TeamStep />)
      expect(data.nextDisabled).toBe(false)
      expect(host.props(field())['aria-describedby']).toBeUndefined()
      host.props(field()).onBlur({ target: { value: '  Show Host  ' } })
      expect(data.state.roles[0].name).toBe('Show Host')
    } finally {
      await host.unmount()
      vi.unstubAllGlobals()
    }
  })

  it('catches duplicate names before adding another role', async () => {
    const host = createParityHost()
    try {
      data.expanded = null
      await host.render(<TeamStep />)
      await host.click(host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.trim() === 'Add another role'))
      const input = host.nodes().find(node => node.tagName === 'INPUT' && host.props(node).placeholder === 'Volunteer')
      await host.change(input, '   mEMBER ')
      expect(host.container.textContent).toContain('Role names must be unique')
      expect(host.props(host.button('Add role')).disabled).toBe(true)
      await host.change(input, 'Volunteer')
      expect(host.props(host.button('Add role')).disabled).toBe(false)
    } finally {
      await host.unmount()
      vi.unstubAllGlobals()
    }
  })

  it.each([[undefined, 'abc', 'Shares'], [false, 'abc', 'Shares'], [true, '', 'Shares'],
    [true, undefined, 'Shares'], [true, 'MiXeD', 'MiXeD']])('uses reward preference %s with %s', (useTokenSymbol, tokenSymbol, expected) => {
    Object.assign(data.state.organization, { useTokenSymbol, tokenSymbol })
    const html = render()
    expect(html).toContain(`Request ${expected}`)
    expect(html).toContain(`Approve ${expected} requests`)
    expect(html).toContain('1 founding member · 2 roles')
    expect(html).toContain('Proposals</dt><dd>Vote and create')
    expect(html).toContain('Granted through governance')
  })

  it.each(TEMPLATE_LIST)('shows the $name role limits and permissions without opening anything', template => {
    data.expanded = null
    const defaults = getTemplateDefaults(template.id)
    data.state = deployerReducer(data.state, { type: ACTION_TYPES.APPLY_TEMPLATE, payload: defaults })
    const html = render()
    const cards = html.match(/<article\b[^]*?<\/article>/g)
    expect(cards).toHaveLength(defaults.roles.length)
    for (const [index, role] of defaults.roles.entries()) {
      const card = cards[index]
      expect(card).not.toContain('<details')
      expect(card).toContain(role.name)
      expect(card).toContain(role.maxMembers ? role.maxMembers.toLocaleString('en-US') : 'No member limit')
      expect(card.includes('You')).toBe(role.distribution.mintToDeployer)
      expect(card.includes('Request Shares')).toBe(defaults.permissions.tokenMemberRoles.includes(index))
      expect(card.includes('Approve requests')).toBe(defaults.permissions.tokenApproverRoles.includes(index))
      expect(card.includes('Tasks</dt><dd>Create')).toBe(defaults.permissions.taskCreatorRoles.includes(index))
      const row = title => card.split(title + '</dt><dd>')[1].split('</dd>')[0]
      expect(row('Polls')).toBe(defaults.permissions.ddCreatorRoles.includes(index) ? 'Vote and create' : 'Vote only')
      expect(row('Proposals')).toBe(defaults.permissions.hybridProposalCreatorRoles.includes(index) ? 'Vote and create' : 'Vote only')
      if (role.vouching.enabled) {
        expect(row('Joining')).toContain(`${role.vouching.quorum} vouch`)
        expect(row('Joining')).toContain(defaults.roles[role.vouching.voucherRoleIndex].name)
      }
      expect(card.includes('Take lessons')).toBe(defaults.permissions.educationMemberRoles.includes(index))
      expect(card.includes('Create lessons')).toBe(defaults.permissions.educationCreatorRoles.includes(index))
      expect(card.includes('Quick Join')).toBe(defaults.permissions.quickJoinRoles.includes(index))
      expect(row('Tasks').includes('Review')).toBe(Boolean(defaults.taskManagerPerms?.[index] & bits.REVIEW))
      expect(card.includes('Edit profile')).toBe(index === defaults.metadataAdminRoleIndex)
    }
  })

  it('keeps approval-only roles and the two kinds of votes distinct without an edit', () => {
    data.expanded = null
    Object.assign(data.state.organization, { useTokenSymbol: true, tokenSymbol: 'rAdIo' })
    Object.assign(data.state.permissions, {
      tokenMemberRoles: [], tokenApproverRoles: [0],
      hybridProposalCreatorRoles: [1], ddVotingRoles: [0], ddCreatorRoles: [],
    })
    data.state.roles[0].canVote = false
    const [first] = render().match(/<article\b[^]*?<\/article>/g)
    expect(first).toContain('Approve rAdIo requests')
    expect(first).not.toContain('Request rAdIo')
    expect(first).toContain('Proposals</dt><dd>Can’t vote or create')
    expect(first).toContain('Polls</dt><dd>Vote only')
  })

  it('shows the actual responsibilities, group membership, optional description and inactive tools', () => {
    data.expanded = null
    data.state.roles[0].description = 'Hosts our public events.'
    data.state.roles[0].maxMembers = 0
    data.state.roles[1].vouching = { enabled: true, quorum: 1, voucherRoleIndex: 0 }
    data.state.paymaster.operatorRoleIndex = 0
    data.state.groups = [{ name: 'Organizers', memberRoleIndices: [0] }]
    data.state.taskManagerPerms = { 0: bits.EDIT_FULL | bits.ASSIGN | bits.BUDGET | bits.SELF_REVIEW }
    const html = render()
    const [member, executive] = html.match(/<article\b[^]*?<\/article>/g)
    expect(html).toContain('To award Shares, set reward limits in Tools.')
    expect(html).toContain('Turn on learning in Tools for lesson permissions to apply.')
    for (const detail of ['Hosts our public events.', 'No member limit', 'Organizers', 'Manage fee sponsorship',
      'Vouch for</dt><dd>Executive', 'Edit all task details and rewards', 'Set project reward limits and budgets',
      'Approve their own work', 'Assign tasks and approve applications']) {
      expect(member).toContain(detail)
      expect(executive).not.toContain(detail)
    }
  })

  it('shows individual permissions in the regular editor and expands detailed task controls in Advanced', () => {
    const html = render()
    expect(html).toContain('Maximum members (0 means unlimited)')
    expect(html).toContain('Remove role')
    expect(html).toContain('Vote on proposals')
    expect(html).not.toContain('Individual permissions')
    expect(html).not.toMatch(/<details[^>]* open=""[^>]*><summary>Task permissions/)
    data.advanced = true
    expect(render()).toMatch(/<details[^>]* open=""[^>]*><summary>Task permissions/)
  })

  it('allows one remaining role, but protects vouch rules and groups that still need the removed role', async () => {
    const host = createParityHost()
    try {
      const remove = () => host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.trim() === 'Remove role')
      data.state.groups = [{ name: 'Coordinators', memberRoleIndices: [0] }]
      await host.render(<TeamStep />)
      await host.click(remove())
      expect(host.container.textContent).toContain('leaving Coordinators without any roles')
      expect(host.button('Yes, remove role')).toBeUndefined()
      data.state.groups[0].memberRoleIndices.push(1)
      data.state.roles[1].vouching = { enabled: true, quorum: 1, voucherRoleIndex: 0 }
      await host.render(<TeamStep />)
      expect(host.container.textContent).toContain('Choose another role to vouch')
      expect(host.button('Yes, remove role')).toBeUndefined()
      data.state.roles[1].vouching.enabled = false
      await host.render(<TeamStep />)
      await host.click(host.button('Yes, remove role'))
      await host.render(<TeamStep />)
      expect(data.state.roles).toHaveLength(1)
      expect(data.state.groups[0].memberRoleIndices).toEqual([0])
      expect(remove()).toBeUndefined()
    } finally {
      await host.unmount()
      vi.unstubAllGlobals()
    }
  })

  it('changes Quick Join only with the joining rule and preserves hidden settings', () => {
    const role = data.state.roles[0]
    Object.assign(role, { image: 'https://example.test/a', maxMembers: 13, canVote: false })
    role.vouching = { enabled: false, quorum: 2, voucherRoleIndex: 1 }
    data.state.permissions.quickJoinRoles = []
    data.state.taskManagerPerms = { 0: bits.BUDGET }
    render()
    data.pick({ address: data.other, username: 'Alice' })
    expect(data.state.permissions.quickJoinRoles).toEqual([])
    function choose(value) {
      render()
      data.selects[0].onChange({ target: { value } })
    }
    choose('governance')
    expect(data.state.permissions.quickJoinRoles).toEqual([])
    choose('open')
    expect(data.state.permissions.quickJoinRoles).toEqual([0])
    choose('vouching')
    expect(data.state.permissions.quickJoinRoles).toEqual([])
    data.expanded = null
    expect(render()).toContain('Member needs 2 vouches from Executive, with 1 member assigned')
    expect(render()).toContain('You, Alice')
    expect(render()).toContain('Proposals</dt><dd>Create only')
    expect(render()).toContain('Polls</dt><dd>Vote and create')
    expect(render()).not.toContain('Role description')
    data.continue()
    expect(data.next).toHaveBeenCalledOnce()
    expect(data.state.roles[0]).toMatchObject({ maxMembers: 13, image: role.image, canVote: false,
      vouching: { enabled: true, quorum: 2, voucherRoleIndex: 1 } })
    expect(data.state.taskManagerPerms).toEqual({ 0: bits.BUDGET })
    const params = mapCoreDeploymentParams(data.state, data.founder, { registryAddress: data.other })
    expect(params.roleAssignments.quickJoinRolesBitmap.toString()).toBe('0')
    expect(params.roles[0].open).toBe(false)
  })

  it('shows existing address assignments once and retains them when another member is added', () => {
    data.state.roles[0].distribution.additionalWearers = [data.founder, data.other]
    expect(render()).toContain('2 founding members · 2 roles')
    data.pick({ address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', username: 'Lee' })
    data.expanded = null
    expect(render()).toContain('3 founding members · 2 roles')
    expect(render()).toContain('You, 0xaaaa...aaaa, Lee')
  })

  it('completes and clears a partial permission group without changing joining, masks or other roles', () => {
    data.state.taskManagerPerms = { 0: bits.REVIEW }
    const before = structuredClone(data.state.permissions)
    togglePermissionGroup(data.state.permissions, 0, POWER_BUNDLES.admin, data.actions)
    for (const key of POWER_BUNDLES.admin.permissions) expect(data.state.permissions[key]).toEqual([0, 1])
    togglePermissionGroup(data.state.permissions, 0, POWER_BUNDLES.admin, data.actions)
    for (const key of Object.keys(before)) {
      expect(data.state.permissions[key]).toEqual(POWER_BUNDLES.admin.permissions.includes(key) ? [1] : before[key])
    }
    expect(data.state.taskManagerPerms).toEqual({ 0: bits.REVIEW })
  })

  it('keeps CREATE separate and includes task details in full editing', () => {
    data.advanced = true
    data.state.taskManagerPerms = { 0: bits.BUDGET }
    data.state.permissions.taskCreatorRoles = [1]
    render()
    expect(data.checks[0]).toMatchObject({ isChecked: false, isDisabled: true })
    data.checks[7].onChange({ target: { checked: true } })
    expect(data.state.taskManagerPerms[0]).toBe(bits.BUDGET | bits.EDIT_META | bits.EDIT_FULL)
    render()
    expect(data.checks[6]).toMatchObject({ isChecked: true, isDisabled: true })
    data.checks[7].onChange({ target: { checked: false } })
    expect(data.state.taskManagerPerms[0]).toBe(bits.BUDGET | bits.EDIT_META)
    expect(changeTaskMask(255, bits.EDIT_META, false)).toBe(62)
  })
})
