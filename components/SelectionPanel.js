// 다각형 안에 들어온 지점 목록
import { getUid } from 'ol/util';

export default function SelectionPanel({ selection, onSelect }) {
  if (!selection) return null;

  return (
    <section className="panel selection">
      <h2>
        영역 안 지점 <strong>{selection.total.toLocaleString()}</strong>개
      </h2>
      {selection.total === 0 && <p className="muted small">켜져 있는 레이어 중 영역 안에 있는 지점이 없습니다.</p>}

      {selection.groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <div key={group.id} className="group">
            <h3>
              <span className="dot" style={{ background: group.color }} />
              {group.title} <span className="count">{group.items.length}</span>
            </h3>
            <ul className="result-list">
              {group.items.map((feature) => (
                <li key={getUid(feature)}>
                  <button onClick={() => onSelect(feature, group.id)}>{feature.get('name') || '(이름 없음)'}</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </section>
  );
}
