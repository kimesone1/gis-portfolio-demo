// 한국에서 자주 쓰는 좌표계 정의 (proj4 문자열)
// 지도 앱(lib/map-setup.js)과 변환 스크립트(scripts/csv2geojson.mjs)가 같은 정의를 쓰도록 한 곳에 모아 둠

export const CRS_DEFS = {
  // GRS80 중부원점 (국토지리정보원 표준, 지자체 공간데이터에 많이 쓰임)
  'EPSG:5186':
    '+proj=tmerc +lat_0=38 +lon_0=127 +k=1 +x_0=200000 +y_0=600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',

  // UTM-K (네이버 지도, 도로명주소 좌표 등에서 쓰임)
  'EPSG:5179':
    '+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
};
