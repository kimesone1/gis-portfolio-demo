// 공간 계산 함수 모음
// - 다각형 안에 들어온 지점 찾기 (point-in-polygon)
// - 모든 데이터가 보이도록 지도 범위 맞추기

import GeoJSON from 'ol/format/GeoJSON';
import { toLonLat } from 'ol/proj';
import { createEmpty, extend, isEmpty } from 'ol/extent';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';

const geojsonFormat = new GeoJSON();

/**
 * 다각형 안에 있는 지점을 레이어별로 찾는다.
 *
 * 1단계: 다각형을 감싸는 사각형(extent) 안의 지점만 빠르게 추림 (OpenLayers 공간 인덱스 사용)
 * 2단계: 추린 지점만 turf로 "정말 다각형 안인지" 정밀 판정
 *
 * @param {Array<{id, title, color, layer}>} dataLayers  화면에 켜져 있는 데이터 레이어
 * @param {import('ol/geom/Polygon').default} polygon      사용자가 그린 다각형 (EPSG:3857)
 */
export function findPointsInPolygon(dataLayers, polygon) {
  // turf는 경위도(EPSG:4326) GeoJSON을 받으므로 변환해서 넘긴다
  const polygon4326 = geojsonFormat.writeGeometryObject(polygon, {
    featureProjection: 'EPSG:3857',
    dataProjection: 'EPSG:4326',
  });

  const groups = [];
  for (const { id, title, color, layer } of dataLayers) {
    const items = [];
    layer.getSource().forEachFeatureInExtent(polygon.getExtent(), (feature) => {
      const lonLat = toLonLat(feature.getGeometry().getCoordinates());
      if (booleanPointInPolygon(lonLat, polygon4326)) {
        items.push(feature);
      }
    });
    // 이름순 정렬해서 목록을 읽기 쉽게
    items.sort((a, b) => String(a.get('name') ?? '').localeCompare(String(b.get('name') ?? ''), 'ko'));
    groups.push({ id, title, color, items });
  }
  return groups;
}

/**
 * 모든 레이어의 지점이 한 화면에 들어오도록 줌을 맞춘다.
 *
 * 지도 영역의 크기(px)를 알아야 "어느 줌이면 다 들어가는지" 계산할 수 있다.
 * 페이지가 막 그려진 직후에는 크기가 0일 수 있어서,
 * 크기가 잡힐 때까지(change:size 이벤트) 기다렸다가 맞춘다.
 */
export function fitToLayers(map, layers) {
  const extent = createEmpty();
  layers.forEach((layer) => {
    const source = layer.getSource();
    if (source.getFeatures().length > 0) extend(extent, source.getExtent());
  });
  if (isEmpty(extent)) return;

  const doFit = () => {
    map.updateSize(); // 현재 div 크기를 다시 읽음
    const size = map.getSize();
    if (!size || size[0] === 0 || size[1] === 0) {
      map.once('change:size', doFit); // 아직 크기가 없으면 잡힐 때 다시 시도
      return;
    }
    map.getView().fit(extent, { size, padding: [48, 48, 48, 48], maxZoom: 16 });
  };
  doFit();
}
