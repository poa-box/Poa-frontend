import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import About from '@/components/marketing/about';

const directory = vi.hoisted(() => ({}));
vi.mock('@/context/profileHubContext', () => ({ useProfileHubContext: () => directory }));

it('offers the illustration and resources while the directory loads, then links the supported organization', () => {
  const first = renderToStaticMarkup(<About />);
  expect(first).toContain('href="#about-where"');
  expect(first).toContain('aria-pressed="false"');
  expect(first).toContain('id="hosting-plan"');
  expect(first).toContain('/docs/white-label-hosting');
  expect(first).toContain('github.com/poa-box/Poa-frontend');
  expect(first).toContain('discord.gg/9SD6u4QjTt');
  expect(first).not.toContain('/home?org=');
  directory.isLoading = false;
  directory.perpetualOrganizations = [{ id: 'Poa' }];
  expect(renderToStaticMarkup(<About />)).toContain('/home?org=Poa');
  expect(renderToStaticMarkup(<About />)).not.toContain('1 organization');
  directory.isComplete = true;
  expect(renderToStaticMarkup(<About />)).toContain('1 organization');
});
