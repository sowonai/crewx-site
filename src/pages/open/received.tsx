import React from 'react';
import Layout from '@theme/Layout';
import DeepLinkPage, {resolvePageMeta} from '@site/src/components/DeepLinkPage';

export default function OpenReceivedPage(): React.ReactElement {
  const meta = resolvePageMeta('en', {kind: 'received'});
  return (
    <Layout noFooter title={meta.title} description={meta.description}>
      <DeepLinkPage locale="en" variant={{kind: 'received'}} />
    </Layout>
  );
}
