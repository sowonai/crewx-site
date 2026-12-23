import React from 'react';
import Layout from '@theme/Layout';
import DeepLinkPage, {resolvePageMeta} from '@site/src/components/DeepLinkPage';

export default function OpenReceivedPageKo(): React.ReactElement {
  const meta = resolvePageMeta('ko', {kind: 'received'});
  return (
    <Layout noFooter title={meta.title} description={meta.description}>
      <DeepLinkPage locale="ko" variant={{kind: 'received'}} />
    </Layout>
  );
}
