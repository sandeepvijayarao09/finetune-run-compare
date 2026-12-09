import { useMemo } from "react";
import { wordDiff, type ExampleDiff } from "../../../../packages/core/src/index.ts";
import { fmt, signed } from "./Tables.tsx";

export function ExampleList({
  examples,
  selectedId,
  onSelect,
  primaryMetric,
}: {
  examples: ExampleDiff[];
  selectedId?: string;
  onSelect: (id: string) => void;
  primaryMetric: string;
}) {
  return (
    <ul className="exlist" data-testid="example-list">
      {examples.map((e) => (
        <li key={e.example_id}>
          <button
            className={"exrow " + e.status + (e.example_id === selectedId ? " active" : "")}
            onClick={() => onSelect(e.example_id)}
          >
            <span className={"dot " + e.status} aria-label={e.status} />
            <span className="exid">{e.example_id}</span>
            <span className="excat">{e.category}</span>
            <span className="num">{signed(e.deltas[primaryMetric] ?? NaN, 2)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function DiffText({ a, b, side }: { a: string; b: string; side: "a" | "b" }) {
  const ops = useMemo(() => wordDiff(a, b), [a, b]);
  return (
    <pre className="difftext">
      {ops.map((o, i) =>
        o.op === "eq" ? (
          <span key={i}>{o.text}</span>
        ) : o.op === "del" && side === "a" ? (
          <del key={i}>{o.text}</del>
        ) : o.op === "ins" && side === "b" ? (
          <ins key={i}>{o.text}</ins>
        ) : null,
      )}
    </pre>
  );
}

export function ExampleDetail({ e, runA, runB }: { e: ExampleDiff; runA: string; runB: string }) {
  const metrics = Object.keys(e.deltas);
  return (
    <div className="detail" data-testid="example-detail">
      <div className="detailhead">
        <h3>
          {e.example_id} <span className={"tag " + e.status}>{e.status}</span>
        </h3>
        <span className="muted">{e.category}</span>
      </div>
      {e.input && (
        <details open>
          <summary>input</summary>
          <pre className="plain">{e.input}</pre>
        </details>
      )}
      {e.reference && (
        <details>
          <summary>reference</summary>
          <pre className="plain">{e.reference}</pre>
        </details>
      )}
      <div className="sidebyside">
        <div>
          <div className="colhead">{runA}</div>
          <DiffText a={e.outputA} b={e.outputB} side="a" />
        </div>
        <div>
          <div className="colhead">{runB}</div>
          <DiffText a={e.outputA} b={e.outputB} side="b" />
        </div>
      </div>
      {!e.outputChanged && <p className="muted">Outputs are identical.</p>}
      <table className="tbl small">
        <thead>
          <tr>
            <th>metric</th>
            <th className="num">{runA}</th>
            <th className="num">{runB}</th>
            <th className="num">delta</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => (
            <tr key={m}>
              <td>{m}</td>
              <td className="num">{fmt(e.metricsA[m])}</td>
              <td className="num">{fmt(e.metricsB[m])}</td>
              <td className="num">{signed(e.deltas[m])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
