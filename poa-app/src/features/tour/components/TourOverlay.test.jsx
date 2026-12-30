import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import TourOverlay from '@/features/tour/components/TourOverlay';
import { TOUR_STEPS } from '@/features/tour/tourSteps';

const state = vi.hoisted(() => ({}));
vi.mock('@/hooks/useShareLink', () => ({ useShareLink: () => '' }));
vi.mock('@/features/tour/TourContext', () => ({ useTour: () => ({
  isActive: true, currentStep: 0, currentStepDef: TOUR_STEPS[0], totalSteps: TOUR_STEPS.length,
}) }));
vi.mock('@/features/tour/hooks/useSpotlightTarget', () => ({
  default: () => ({ targetRect: { top: 0, left: 0, bottom: 60, right: 320, width: 320, height: 60 } }),
}));
vi.mock('@/features/tour/hooks/useTargetElevation', () => ({ default: () => {} }));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra();
  chakra.useBreakpointValue = () => state.mobile;
  chakra.useClipboard = () => ({});
  return chakra;
});

afterEach(() => vi.unstubAllGlobals());

it.each([390, 1280])('positions the tour around a visible navigation target at %ipx', width => {
  state.mobile = width < 768;
  vi.stubGlobal('window', { innerWidth: width, innerHeight: 800 });
  const html = renderToStaticMarkup(<TourOverlay />);
  expect(html).toContain('Navigation');
  expect(html).toContain('Switch between tasks');
  expect(html).toContain('Next');
});
