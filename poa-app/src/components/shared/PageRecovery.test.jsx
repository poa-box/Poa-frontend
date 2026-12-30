import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import PageRecovery from '@/components/shared/PageRecovery';

it('provides static routes out of a missing page without providers', () => {
  const html = renderToStaticMarkup(<PageRecovery statusCode={404} />);
  expect(html).toContain('<h1>Page not found</h1>');
  expect(html).toContain('Error 404');
  expect(html).toContain('href="/explore/"');
  expect(html).toContain('href="/"');
  expect(html).toContain('href="/docs/"');
  expect(html).not.toContain('href=""');
});

it.each([500, 503, undefined])('offers a same-page retry for status %s', statusCode => {
  const html = renderToStaticMarkup(<PageRecovery statusCode={statusCode} />);
  expect(html).toContain('<a href="">Try again</a>');
  if (statusCode) expect(html).toContain(`Error ${statusCode}`);
  else expect(html).not.toContain('Error ');
});
