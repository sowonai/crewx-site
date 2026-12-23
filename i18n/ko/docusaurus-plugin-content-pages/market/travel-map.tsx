import React from 'react';
import Layout from '@theme/Layout';
import DeepLinkPage, {resolvePageMeta} from '@site/src/components/DeepLinkPage';

export default function MarketTravelMapPageKo(): React.ReactElement {
  const meta = resolvePageMeta('ko', {kind: 'market-item', slug: 'travel-map'});
  return (
    <Layout noFooter title={meta.title} description={meta.description}>
      <DeepLinkPage locale="ko" variant={{kind: 'market-item', slug: 'travel-map'}} />
    </Layout>
  );
}
