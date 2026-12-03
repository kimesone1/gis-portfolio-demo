// 지점 클릭 시 보여주는 팝업: 좌표 2종(EPSG:4326, EPSG:5186) + 원본 속성
export default function FeaturePopup({ popup, onClose }) {
  const { name, layerTitle, color, props, wgs84, tm } = popup;

  // name은 제목으로 이미 보여주므로 표에서는 뺀다
  const rows = Object.entries(props).filter(([key]) => key !== 'name');

  return (
    <div className="popup">
      <button className="popup-close" onClick={onClose} aria-label="닫기">
        ×
      </button>
      <p className="popup-layer">
        <span className="dot" style={{ background: color }} />
        {layerTitle}
      </p>
      <h3 className="popup-title">{name}</h3>

      <dl className="coords">
        <dt>EPSG:4326</dt>
        <dd>
          {wgs84.lat.toFixed(6)}, {wgs84.lon.toFixed(6)} <span className="unit">(위도, 경도)</span>
        </dd>
        <dt>EPSG:5186</dt>
        <dd>
          {tm.x.toFixed(2)}, {tm.y.toFixed(2)} <span className="unit">(X, Y m)</span>
        </dd>
      </dl>

      <table className="popup-table">
        <tbody>
          {rows.map(([key, value]) => (
            <tr key={key}>
              <th>{key}</th>
              <td>{String(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
