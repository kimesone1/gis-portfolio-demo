'use client';

// OpenLayers는 브라우저의 window, document를 바로 사용한다.
// 서버에서 미리 렌더링(SSR)하면 오류가 나므로, 지도 컴포넌트는 브라우저에서만 불러온다.
import dynamic from 'next/dynamic';

const MapView = dynamic(() => import('../components/MapView'), {
  ssr: false,
  loading: () => <div className="loading">지도를 불러오는 중…</div>,
});

export default function HomePage() {
  return <MapView />;
}
