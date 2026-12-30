import PageRecovery from '@/components/shared/PageRecovery';

function Error({ statusCode }) {
  return <PageRecovery statusCode={statusCode} />;
}

Error.seo = {
  title: 'Page unavailable | Poa',
  description: 'This page could not be loaded. Please try again.',
  path: '/500',
  noIndex: true,
};

Error.getInitialProps = ({ res, err }) => {
  const statusCode = res ? res.statusCode : err ? err.statusCode : 404;
  return { statusCode };
};

export default Error;
