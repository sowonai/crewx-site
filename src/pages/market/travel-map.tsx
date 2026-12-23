import React from 'react';
import Layout from '@theme/Layout';
import DeepLinkPage, {resolvePageMeta} from '@site/src/components/DeepLinkPage';

export default function MarketTravelMapPage(): React.ReactElement {
  const meta = resolvePageMeta('en', {kind: 'market-item', slug: 'travel-map'});
  return (
    <Layout noFooter title={meta.title} description={meta.description}>
      <DeepLinkPage locale="en" variant={{kind: 'market-item', slug: 'travel-map'}} />
    </Layout>
  );
}
