// 레이어 목록 (체크박스로 켜기/끄기)
export default function LayerPanel({ layers, onToggle }) {
  return (
    <section className="panel">
      <h2>레이어</h2>
      {layers.length === 0 && <p className="muted small">불러오는 중…</p>}
      <ul className="layer-list">
        {layers.map((layer) => (
          <li key={layer.id}>
            <label>
              <input type="checkbox" checked={layer.visible} onChange={() => onToggle(layer.id)} />
              <span className="dot" style={{ background: layer.color }} />
              <span className="layer-title">{layer.title}</span>
              <span className="count">{layer.count.toLocaleString()}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
