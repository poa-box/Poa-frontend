import PageRecovery from '@/components/shared/PageRecovery';

function Custom404() {
  return <PageRecovery statusCode={404} />;
}

Custom404.seo = {
  title: 'Page not found | Poa',
  description: 'This page could not be found. Explore Poa and its documentation from the homepage.',
  path: '/404',
  noIndex: true,
};

export default Custom404;
