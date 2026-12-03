// 지도를 만들 때 필요한 준비 작업 모음
// - 한국 좌표계(EPSG:5186, 5179)를 OpenLayers에 등록
// - 배경지도 선택 (VWorld 키가 있으면 VWorld, 없으면 OSM)
// - 지점/다각형 스타일

import proj4 from 'proj4';
import { register } from 'ol/proj/proj4';
import TileLayer from 'ol/layer/Tile';
import XYZ from 'ol/source/XYZ';
import OSM from 'ol/source/OSM';
import { Style, Circle as CircleStyle, Fill, Stroke } from 'ol/style';
import { CRS_DEFS } from './crs-defs.mjs';

// ---------------------------------------------------------------------------
// 좌표계 등록: proj4에 정의를 넣고, OpenLayers가 proj4를 쓰도록 연결
// 이후 transform(좌표, 'EPSG:3857', 'EPSG:5186') 같은 호출이 가능해진다
// ---------------------------------------------------------------------------
let registered = false;
export function registerKoreanProjections() {
  if (registered) return;
  Object.entries(CRS_DEFS).forEach(([code, def]) => proj4.defs(code, def));
  register(proj4);
  registered = true;
}

// ---------------------------------------------------------------------------
// 배경지도
// NEXT_PUBLIC_ 으로 시작하는 환경변수는 빌드할 때 코드에 들어간다
// ---------------------------------------------------------------------------
export const OSM_NAME = 'OpenStreetMap';
export const VWORLD_NAME = 'VWorld 기본지도';

export function createOsmSource() {
  return new OSM();
}

export function createBaseLayer() {
  const key = process.env.NEXT_PUBLIC_VWORLD_KEY;

  if (key) {
    // VWorld WMTS: 타일 주소가 {z}/{y}/{x} 순서인 점에 주의
    const source = new XYZ({
      url: `https://api.vworld.kr/req/wmts/1.0.0/${key}/Base/{z}/{y}/{x}.png`,
      attributions: '© VWorld (국토교통부)',
      maxZoom: 19,
    });
    return { layer: new TileLayer({ source }), name: VWORLD_NAME };
  }

  return { layer: new TileLayer({ source: createOsmSource() }), name: OSM_NAME };
}

// ---------------------------------------------------------------------------
// 스타일
// 같은 모양의 Style 객체를 매번 새로 만들지 않도록 색상별로 캐시해 둔다
// ---------------------------------------------------------------------------
const styleCache = {};

export function pointStyle(color, selected = false) {
  const key = `${color}-${selected}`;
  if (!styleCache[key]) {
    styleCache[key] = new Style({
      image: new CircleStyle({
        radius: selected ? 7 : 4.5,
        fill: new Fill({ color }),
        stroke: new Stroke({ color: selected ? '#111827' : '#ffffff', width: selected ? 2 : 1.2 }),
      }),
      zIndex: selected ? 10 : 1,
    });
  }
  return styleCache[key];
}

export const polygonStyle = new Style({
  fill: new Fill({ color: 'rgba(234, 88, 12, 0.12)' }),
  stroke: new Stroke({ color: '#ea580c', width: 2 }),
});
