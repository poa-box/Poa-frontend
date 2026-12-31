import React, { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createParityHost } from '@/test/parityHost'
import { ACTION_TYPES, STEPS, deployerReducer, initialState } from '@/features/deployer/context/deployerReducer'
import { TestContext } from '@/features/deployer/context/DeployerContext'
import IdentityStep from '@/features/deployer/steps/IdentityStep'

const upload = vi.hoisted(() => ({ addToIpfs: vi.fn(), onDrop: null }))
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => upload }))
vi.mock('react-dropzone', () => ({
  useDropzone: ({ onDrop }) => {
    upload.onDrop = onDrop
    return { getRootProps: props => props, getInputProps: () => ({}), isDragActive: false }
  },
}))
vi.mock('@chakra-ui/react', async () => (await import('@/test/mockChakra')).mockChakra())

vi.mock('@/features/deployer/context/DeployerContext', async () => {
  const { createContext, useContext } = await import('react')
  const TestContext = createContext(null)
  return { TestContext, UI_MODES: { ADVANCED: 'advanced' }, useDeployer: () => useContext(TestContext) }
})

let host
const current = vi.fn()
const context = () => current.mock.lastCall[0]
function CurrentStep() {
  const [state, dispatch] = React.useReducer(deployerReducer, { ...initialState, currentStep: STEPS.IDENTITY })
  const value = {
    STEPS, state, actions: {
      nextStep: () => dispatch({ type: ACTION_TYPES.NEXT_STEP }),
      goToStep: payload => dispatch({ type: ACTION_TYPES.SET_STEP, payload }),
      setUIMode: payload => dispatch({ type: ACTION_TYPES.SET_UI_MODE, payload }),
      updateOrganization: payload => dispatch({ type: ACTION_TYPES.UPDATE_ORGANIZATION, payload }),
      setLogoURL: payload => dispatch({ type: ACTION_TYPES.SET_LOGO_URL, payload }),
    },
  }
  React.useEffect(() => { current(value) })
  return <TestContext.Provider value={value}>{state.currentStep === STEPS.IDENTITY ? <IdentityStep /> : null}</TestContext.Provider>
}
const input = name => host.nodes().find(node => host.props(node)?.name === name)
const change = (name, value) => host.change(input(name), value)
const toggle = (name, checked) => act(() => host.props(input(name)).onChange({ target: { checked } }))
const click = label => host.click(host.button(label))
const profile = () => context().state.organization

beforeEach(() => {
  host = createParityHost()
  vi.stubGlobal('requestAnimationFrame', vi.fn())
  host.render(<CurrentStep />)
  change('name', ' Prairie Radio ')
  change('description', 'We broadcast music across campus.')
})

afterEach(() => {
  host.unmount()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('validates before Roles, keeps names tidy and does not publish a draft', () => {
  expect(host.container.textContent).toContain('Prairie Radio')
  expect(host.container.textContent).toContain('We broadcast music across campus.')
  expect(host.button('Review setup')).toBeUndefined()
  expect(host.button('Customize rules')).toBeUndefined()
  expect(host.container.textContent).toContain('Reward nameShares')
  expect(input('autoUpgrade')).toBeDefined()
  change('description', '  abc     ')
  click('Continue to roles')
  expect(host.container.textContent).toContain('at least 10 characters')
  expect(context().state.currentStep).toBe(STEPS.IDENTITY)
  change('description', 'We broadcast music across campus.')
  click('Continue to roles')
  expect(context().state.currentStep).toBe(STEPS.TEAM)
  expect(profile().name).toBe('Prairie Radio')
  expect(upload.addToIpfs).not.toHaveBeenCalled()
})

it('preserves typed symbol case, explicit opt-in, and upgrade choices without advanced mode', () => {
  change('tokenSymbol', 'MiXeD')
  expect(host.container.textContent).toContain('Members will see Shares.')
  toggle('useTokenSymbol', true)
  expect(host.container.textContent).toContain('Members will see MiXeD.')
  toggle('autoUpgrade', false)
  click('Continue to roles')
  expect(context().state.currentStep).toBe(STEPS.TEAM)
  expect(profile()).toMatchObject({ useTokenSymbol: true, tokenSymbol: 'MiXeD', autoUpgrade: false })
  expect(upload.addToIpfs).not.toHaveBeenCalled()
})

it('requires a valid short name in bytes and falls back to Shares when deleted', () => {
  change('tokenSymbol', 'é'.repeat(9))
  toggle('useTokenSymbol', true)
  click('Continue to roles')
  expect(host.container.textContent).toContain('16 bytes')
  change('tokenSymbol', ' ')
  expect(host.container.textContent).toContain('Members will see Shares.')
  click('Continue to roles')
  expect(profile()).toMatchObject({ tokenSymbol: '', useTokenSymbol: false })
})

it('can keep a long org name when a compatible reward name is provided', () => {
  change('name', 'A'.repeat(59))
  click('Continue to roles')
  expect(host.container.textContent).toContain('58 characters')
  change('tokenName', 'Radio Hours')
  click('Continue to roles')
  expect(context().state.currentStep).toBe(STEPS.TEAM)
})

it('rejects unsafe links and normalizes pasted website addresses before leaving Details', () => {
  click('Add link')
  change('links.0.name', ' Website ')
  change('links.0.url', 'javascript:void(0)')
  click('Continue to roles')
  expect(host.container.textContent).toContain('Enter a web address')
  expect(context().state.currentStep).toBe(STEPS.IDENTITY)
  change('links.0.url', 'example.org/station')
  click('Add link') // Leaving an optional row blank should not block review.
  click('Continue to roles')
  expect(profile().links).toEqual([{ name: 'Website', url: 'https://example.org/station' }])
})

it('keeps review edits in place when a link is only partially filled in', () => {
  click('Continue to roles')
  act(() => context().actions.goToStep(STEPS.LAUNCH))
  act(() => context().actions.goToStep(STEPS.IDENTITY))
  click('Add link')
  change('links.0.name', 'Listen live')
  click('Return to review')
  expect(context().state.currentStep).toBe(STEPS.IDENTITY)
  expect(host.container.textContent).toContain('Enter a web address')
  change('links.0.url', 'https://example.org/stream')
  click('Return to review')
  expect(context().state.currentStep).toBe(STEPS.LAUNCH)
  expect(profile().links).toEqual([{ name: 'Listen live', url: 'https://example.org/stream' }])
})

it('uploads only a selected, valid logo and never the rest of the profile', async () => {
  await act(async () => upload.onDrop([], [{}]))
  expect(host.container.textContent).toContain('Choose one PNG')
  const oversized = { type: 'image/png', size: 3 * 1024 * 1024 }
  await act(async () => upload.onDrop([oversized], []))
  expect(upload.addToIpfs).not.toHaveBeenCalled()
  const logo = new File(['image bytes'], 'radio.png', { type: 'image/png' })
  upload.addToIpfs.mockResolvedValue({ path: 'radio' })
  await act(async () => upload.onDrop([logo], []))
  expect(profile().logoURL).toBe('radio')
  expect(upload.addToIpfs).toHaveBeenCalledWith(logo)
  click('Remove logo')
  expect(profile().logoURL).toBe('')
  click('Continue to roles')
  expect(upload.addToIpfs).toHaveBeenCalledTimes(1)
})
