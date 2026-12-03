import 'ol/ol.css'; // OpenLayers 기본 컨트롤(줌 버튼, 출처 표시) 스타일
import './globals.css';

export const metadata = {
  title: '공공데이터 GIS 데모',
  description: 'Next.js + OpenLayers로 만든 공공데이터 지도 (레이어 토글, 좌표 변환, 영역 검색)',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
