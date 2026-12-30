import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import AvatarUpload from '@/components/account/AvatarUpload';

const fixture = vi.hoisted(() => ({ add: vi.fn(), toast: vi.fn(), onUpload: vi.fn() }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra(fixture.toast));
vi.mock('@chakra-ui/icons', () => ({ EditIcon: () => null, CloseIcon: () => null }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({ addToIpfs: fixture.add }) }));
vi.mock('@/hooks/useIpfsImage', () => ({ default: () => null }));
vi.mock('react-easy-crop', () => ({ default: ({ onCropComplete }) => (
  <button onClick={() => onCropComplete(null, { x: 0, y: 0, width: 64, height: 64 })}>Finish crop</button>
) }));

let host;
beforeEach(async () => {
  vi.clearAllMocks();
  host = createParityHost();
  const create = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(tag => tag === 'canvas'
    ? { getContext: () => ({ drawImage: vi.fn() }), toBlob: callback => callback(new Blob(['photo'])) }
    : create(tag));
  vi.stubGlobal('Image', class { set src(value) { if (value) this.onload(); } });
  vi.stubGlobal('FileReader', class { readAsDataURL() { this.result = 'data:image/png;base64,YQ=='; this.onload(); } });
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
  await host.render(<AvatarUpload onUpload={fixture.onUpload} />);
  const input = host.nodes().find(node => node.tagName === 'INPUT');
  await act(async () => host.props(input).onChange({ target: { files: [{ type: 'image/png', size: 100 }] } }));
});
afterEach(async () => {
  await host.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('requires a crop and keeps it available to retry after an upload failure', async () => {
  expect(host.button('Use photo').disabled).toBe(true);
  await host.click(host.button('Finish crop'));
  fixture.add.mockRejectedValueOnce(new Error('Raw upload error'));
  await host.click(host.button('Use photo'));
  expect(fixture.toast).toHaveBeenCalledWith(expect.objectContaining({ status: 'error', description: 'Try again or choose another image.' }));
  expect(fixture.onUpload).not.toHaveBeenCalled();
  fixture.add.mockResolvedValueOnce({ path: 'photo' });
  await host.click(host.button('Use photo'));
  expect(fixture.onUpload).toHaveBeenCalledExactlyOnceWith('photo', 'blob:preview');
  expect(host.button('Use photo')).toBeUndefined();
});

it('discards uploads finishing after an account switch', async () => {
  const pending = Promise.withResolvers();
  fixture.add.mockReturnValueOnce(pending.promise);
  await host.click(host.button('Finish crop'));
  await act(async () => { host.props(host.button('Use photo')).onClick(); });
  expect(fixture.add).toHaveBeenCalledOnce();
  await host.render(null);
  await act(async () => { pending.resolve({ path: 'old-photo' }); });
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(fixture.onUpload).not.toHaveBeenCalled();
  expect(fixture.toast).not.toHaveBeenCalled();
});
