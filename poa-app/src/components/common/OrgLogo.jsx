import React, { useState } from 'react';
import { Image } from '@chakra-ui/react';
import useIpfsImage from '@/hooks/useIpfsImage';

// Decorative alongside the organization name. Reserve the same square while
// loading, on missing metadata and if the browser cannot decode an image.
export default function OrgLogo({ name, logoUrl, className }) {
  const url = useIpfsImage(logoUrl);
  const [failed, setFailed] = useState(null);
  const initial = Array.from(String(name || '').trim())[0]?.toUpperCase();
  return (
    <span className={className} aria-hidden="true"
      style={{ display: 'inline-grid', placeItems: 'center', flexShrink: 0, overflow: 'hidden', aspectRatio: '1' }}>
      {url && url !== failed ? (
        <Image src={url} alt="" w="100%" h="100%" objectFit="contain" onError={() => setFailed(url)} />
      ) : initial}
    </span>
  );
}
