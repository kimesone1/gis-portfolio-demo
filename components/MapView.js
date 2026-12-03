'use client';

// 지도 화면 전체를 담당하는 컴포넌트
// - OpenLayers Map 객체는 useRef에 보관 (렌더링과 무관한 "인스턴스"이기 때문)
// - 화면에 그려야 하는 값(레이어 목록, 팝업 내용, 검색 결과)만 useState로 관리

import { useEffect, useRef, useState } from 'react';
import Map from 'ol/Map';
import View from 'ol/View';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import GeoJSON from 'ol/format/GeoJSON';
import Overlay from 'ol/Overlay';
import Draw from 'ol/interaction/Draw';
import DoubleClickZoom from 'ol/interaction/DoubleClickZoom';
import { fromLonLat, toLonLat, transform } from 'ol/proj';

import {
  registerKoreanProjections,
  createBaseLayer,
  createOsmSource,
  pointStyle,
  polygonStyle,
  OSM_NAME,
  VWORLD_NAME,
} from '../lib/map-setup';
import { findPointsInPolygon, fitToLayers } from '../lib/spatial';
import LayerPanel from './LayerPanel';
import SelectionPanel from './SelectionPanel';
import FeaturePopup from './FeaturePopup';

export default function MapView() {
  const mapDivRef = useRef(null); // 지도가 그려질 div
  const popupRef = useRef(null); // 팝업 div (OpenLayers Overlay가 위치를 잡아줌)
  const mapRef = useRef(null); // ol/Map 인스턴스
  const overlayRef = useRef(null);
  const drawSourceRef = useRef(null); // 사용자가 그린 다각형을 담는 소스
  const drawRef = useRef(null); // 그리기 중인 Draw 인터랙션
  const dataLayersRef = useRef({}); // { 레이어id: { id, title, color, layer } }
  const polygonRef = useRef(null); // 마지막으로 그린 다각형

  const [layers, setLayers] = useState([]); // 패널에 보여줄 레이어 정보
  const [basemap, setBasemap] = useState('');
  const [popup, setPopup] = useState(null);
  const [drawing, setDrawing] = useState(false);
  const [selection, setSelection] = useState(null); // 다각형 검색 결과
  const [error, setError] = useState('');

  // -------------------------------------------------------------------------
  // 1. 지도 생성 (처음 한 번)
  // -------------------------------------------------------------------------
  useEffect(() => {
    registerKoreanProjections();

    // 배경지도
    const base = createBaseLayer();
    setBasemap(base.name);
    if (base.name === VWORLD_NAME) {
      // 키가 틀렸거나 도메인이 등록되지 않으면 타일이 계속 실패한다 → OSM으로 전환
      let failCount = 0;
      base.layer.getSource().on('tileloaderror', () => {
        failCount += 1;
        if (failCount === 3) {
          base.layer.setSource(createOsmSource());
          setBasemap(`${OSM_NAME} (VWorld 타일 오류로 전환)`);
        }
      });
    }

    // 다각형 그리기용 레이어
    const drawSource = new VectorSource();
    drawSourceRef.current = drawSource;
    const drawLayer = new VectorLayer({ source: drawSource, style: polygonStyle, zIndex: 5 });

    // 팝업
    const overlay = new Overlay({
      element: popupRef.current,
      positioning: 'bottom-center',
      offset: [0, -14],
      autoPan: { animation: { duration: 250 } },
    });
    overlayRef.current = overlay;

    const map = new Map({
      target: mapDivRef.current,
      layers: [base.layer, drawLayer],
      overlays: [overlay],
      view: new View({ center: fromLonLat([127.33, 36.4]), zoom: 10 }),
    });
    mapRef.current = map;

    // 지점 클릭 → 팝업
    map.on('singleclick', (evt) => {
      if (drawRef.current) return; // 다각형을 그리는 중에는 팝업을 띄우지 않음
      const hit = map.forEachFeatureAtPixel(evt.pixel, (feature, layer) => ({ feature, layer }), {
        layerFilter: (layer) => layer.get('dataLayerId') !== undefined,
        hitTolerance: 4,
      });
      if (hit) showPopup(hit.feature, hit.layer.get('dataLayerId'));
      else closePopup();
    });

    // 지점 위에 마우스를 올리면 손가락 모양 커서
    map.on('pointermove', (evt) => {
      if (evt.dragging) return;
      const hasFeature = map.hasFeatureAtPixel(evt.pixel, {
        layerFilter: (layer) => layer.get('dataLayerId') !== undefined,
        hitTolerance: 4,
      });
      map.getTargetElement().style.cursor = hasFeature && !drawRef.current ? 'pointer' : '';
    });

    // 데이터 레이어 불러오기
    let cancelled = false; // 개발 모드에서 effect가 두 번 실행될 때 이전 요청 결과를 버리기 위함
    loadDataLayers()
      .then((loaded) => {
        if (cancelled) return;
        loaded.forEach((info) => map.addLayer(info.layer));
        dataLayersRef.current = Object.fromEntries(loaded.map((info) => [info.id, info]));
        setLayers(loaded.map(({ id, title, color, count, visible }) => ({ id, title, color, count, visible })));
        fitToLayers(map, loaded.map((info) => info.layer)); // 첫 화면: 전체 데이터가 보이게
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
      map.setTarget(undefined);
    };
  }, []);

  // -------------------------------------------------------------------------
  // 2. 팝업
  // -------------------------------------------------------------------------
  function showPopup(feature, layerId) {
    const coord = feature.getGeometry().getCoordinates(); // 지도 좌표 (EPSG:3857)
    const [lon, lat] = toLonLat(coord);
    const [x, y] = transform(coord, 'EPSG:3857', 'EPSG:5186');

    // 화면에 보여줄 속성: geometry와 내부용(_로 시작) 값은 제외
    const props = { ...feature.getProperties() };
    delete props.geometry;
    Object.keys(props).forEach((k) => k.startsWith('_') && delete props[k]);

    setPopup({
      name: props.name || '(이름 없음)',
      layerTitle: dataLayersRef.current[layerId]?.title,
      color: dataLayersRef.current[layerId]?.color,
      props,
      wgs84: { lon, lat },
      tm: { x, y },
    });
    overlayRef.current.setPosition(coord);
  }

  function closePopup() {
    overlayRef.current?.setPosition(undefined);
    setPopup(null);
  }

  // -------------------------------------------------------------------------
  // 3. 레이어 켜기/끄기
  // -------------------------------------------------------------------------
  function toggleLayer(id) {
    const info = dataLayersRef.current[id];
    const nextVisible = !info.layer.getVisible();
    info.layer.setVisible(nextVisible);
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: nextVisible } : l)));
    if (!nextVisible) closePopup();
    // 이미 그린 다각형이 있으면 켜진 레이어 기준으로 다시 계산
    if (polygonRef.current) runSelection(polygonRef.current);
  }

  // -------------------------------------------------------------------------
  // 4. 다각형 그리기 + 영역 검색
  // -------------------------------------------------------------------------
  // 더블클릭 확대 기능. 다각형을 끝내는 더블클릭에 지도가 확대되지 않도록 그리는 동안 끈다
  function setDoubleClickZoom(active) {
    mapRef.current?.getInteractions().forEach((interaction) => {
      if (interaction instanceof DoubleClickZoom) interaction.setActive(active);
    });
  }

  function startDrawing() {
    const map = mapRef.current;
    closePopup();
    setDoubleClickZoom(false);
    const draw = new Draw({ source: drawSourceRef.current, type: 'Polygon', style: polygonStyle });

    draw.on('drawstart', () => {
      drawSourceRef.current.clear(); // 이전 다각형 지우기
      clearSelectedMarks();
    });
    draw.on('drawend', (evt) => {
      const polygon = evt.feature.getGeometry();
      polygonRef.current = polygon;
      runSelection(polygon);
      stopDrawing();
    });

    map.addInteraction(draw);
    drawRef.current = draw;
    setDrawing(true);
  }

  function stopDrawing() {
    if (drawRef.current) {
      mapRef.current.removeInteraction(drawRef.current);
      drawRef.current = null;
    }
    setDrawing(false);
    // 브라우저의 dblclick 이벤트는 그리기가 끝난 "뒤"에 도착하므로 잠시 후에 다시 켠다
    setTimeout(() => setDoubleClickZoom(true), 300);
  }

  function runSelection(polygon) {
    const visibleLayers = Object.values(dataLayersRef.current).filter((info) => info.layer.getVisible());
    const groups = findPointsInPolygon(visibleLayers, polygon);

    // 선택된 지점은 크게 표시
    clearSelectedMarks();
    groups.forEach((g) => g.items.forEach((f) => f.set('_selected', true)));

    const total = groups.reduce((sum, g) => sum + g.items.length, 0);
    setSelection({ total, groups });
  }

  function clearSelectedMarks() {
    Object.values(dataLayersRef.current).forEach(({ layer }) =>
      layer.getSource().forEachFeature((f) => f.get('_selected') && f.set('_selected', false)),
    );
  }

  function clearPolygon() {
    stopDrawing();
    drawSourceRef.current.clear();
    polygonRef.current = null;
    clearSelectedMarks();
    setSelection(null);
  }

  // 결과 목록에서 항목을 누르면 그 지점으로 이동 + 팝업
  function focusFeature(feature, layerId) {
    const view = mapRef.current.getView();
    view.animate({ center: feature.getGeometry().getCoordinates(), zoom: Math.max(view.getZoom(), 15), duration: 300 });
    showPopup(feature, layerId);
  }

  function fitAll() {
    const visible = Object.values(dataLayersRef.current)
      .map((info) => info.layer)
      .filter((layer) => layer.getVisible());
    fitToLayers(mapRef.current, visible);
  }

  // -------------------------------------------------------------------------
  // 5. 화면
  // -------------------------------------------------------------------------
  return (
    <div className="app">
      <aside className="sidebar">
        <header className="sidebar-header">
          <h1>공공데이터 GIS 데모</h1>
          <p className="muted">Next.js · OpenLayers · proj4 · Turf</p>
          <p className="basemap">배경지도: {basemap}</p>
        </header>

        {error && <p className="error">데이터를 불러오지 못했습니다: {error}</p>}

        <LayerPanel layers={layers} onToggle={toggleLayer} />

        <section className="panel">
          <h2>영역 검색</h2>
          <p className="muted small">지도를 클릭해 꼭짓점을 찍고, 마지막 점을 더블클릭하면 완성됩니다.</p>
          <div className="buttons">
            {drawing ? (
              <button onClick={stopDrawing}>그리기 취소</button>
            ) : (
              <button className="primary" onClick={startDrawing}>
                다각형 그리기
              </button>
            )}
            <button onClick={clearPolygon} disabled={!selection && !drawing}>
              지우기
            </button>
            <button onClick={fitAll}>전체 보기</button>
          </div>
        </section>

        <SelectionPanel selection={selection} onSelect={focusFeature} />
      </aside>

      <main className="map-wrap">
        <div ref={mapDivRef} className="map" />
        <div ref={popupRef} className="popup-anchor">
          {popup && <FeaturePopup popup={popup} onClose={closePopup} />}
        </div>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// public/data/index.json 에 등록된 레이어를 모두 불러와 VectorLayer로 만든다
// ---------------------------------------------------------------------------
async function loadDataLayers() {
  const res = await fetch('/data/index.json');
  if (!res.ok) throw new Error('index.json을 찾을 수 없습니다.');
  const { layers } = await res.json();

  const format = new GeoJSON();
  return Promise.all(
    layers.map(async (cfg) => {
      const r = await fetch(`/data/${cfg.file}`);
      if (!r.ok) throw new Error(`${cfg.file}을 찾을 수 없습니다.`);
      // GeoJSON은 경위도(EPSG:4326), 지도는 EPSG:3857 → 읽으면서 변환
      const features = format.readFeatures(await r.json(), { featureProjection: 'EPSG:3857' });

      const layer = new VectorLayer({
        source: new VectorSource({ features }),
        style: (feature) => pointStyle(cfg.color, feature.get('_selected')),
        visible: cfg.visible !== false,
        zIndex: 10,
      });
      layer.set('dataLayerId', cfg.id); // 클릭했을 때 어느 레이어인지 구분하는 표시

      return {
        id: cfg.id,
        title: cfg.title,
        color: cfg.color,
        count: features.length,
        visible: cfg.visible !== false,
        layer,
      };
    }),
  );
}
