/* Use case: Makes the path from an uploaded file to a verified answer visible.
What it does: Provides accessible navigation icons, a live schema diagram and bounded record tables. */

import { useEffect, useState } from "react";
import type { ApiRequest } from "./profile-panel";

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    memory: "M10 3a2 2 0 0 1 4 0v2h4a1 1 0 0 1 1 1v4h-2a2 2 0 0 0 0 4h2v4a1 1 0 0 1-1 1h-4v-2a2 2 0 0 0-4 0v2H6a1 1 0 0 1-1-1v-4h2a2 2 0 0 0 0-4H5V6a1 1 0 0 1 1-1h4Z",
    patterns: "M5 6a2 2 0 1 0 0 .1 M17 4a2 2 0 1 0 0 .1 M19 17a2 2 0 1 0 0 .1 M7 18a2 2 0 1 0 0 .1 M7 6l8-2 M18 6l1 9 M17 18H9 M6 8l1 8 M7 7l10 9",
    search: "M20 20l-4.2-4.2 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
    studies: "M12 3 2 8l10 5 10-5-10-5Z M2 13l10 5 10-5",
    refresh: "M20 7v5h-5 M4 17v-5h5 M5.5 8.5A7.5 7.5 0 0 1 18 7l2 3 M4 14l2 3a7.5 7.5 0 0 0 12.5-1.5",
    overview: "M5 3h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M15 3h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M5 13h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Z M15 13h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Z",
    data: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M3 9h18 M9 9v11",
    prepare: "M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M1 14h6 M9 8h6 M17 16h6",
    documents: "M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4Z M20 4h-6a3 3 0 0 0-3 3 M20 4v14h-7",
    saved: "M7 3h10a1 1 0 0 1 1 1v17l-6-4-6 4V4a1 1 0 0 1 1-1Z",
    forecasts: "M3 3v18h18 M7 15l4-5 3 3 6-7 M16 6h4v4",
    decisions: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z M12 11.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1Z",
    audit: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 7v5l3 2",
    support: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M5.6 5.6l3.6 3.6 M14.8 14.8l3.6 3.6 M18.4 5.6l-3.6 3.6 M9.2 14.8l-3.6 3.6",
    admin: "M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z M9 12l2 2 4-4",
    usage: "M3 20h4v-5H3Z M10 20h4V10h-4Z M17 20h4V4h-4Z",
    team: "M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.5a3.5 3.5 0 0 1 0 7 M21.5 20a6.5 6.5 0 0 0-4-6",
    chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z M9 11h.01 M12 11h.01 M15 11h.01",
    upload: "M12 15V3 M7 8l5-5 5 5 M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
    arrow: "M5 12h14 M13 6l6 6-6 6",
    check: "M5 12.5l4.5 4.5L19 7.5",
    more: "M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z M19 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z",
    sparkle: "M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2Z",
    sidebar: "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z M9 4v16",
    plus: "M12 5v14 M5 12h14",
    close: "M6 6l12 12 M18 6L6 18",
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? paths.overview} />
    </svg>
  );
}

type Column = { name: string; type: string; role: string };
export type Cell = string | number | boolean | null;
export type Records = {
  columns: string[];
  rows: Cell[][];
  records_analyzed: number;
  matched_records?: number | null;
};

export function RecordTable({
  data,
  countLabel = "source records",
}: {
  data: Records;
  countLabel?: string;
}) {
  const [page, setPage] = useState(0);
  const start = page * 10;
  const visible = data.rows.slice(start, start + 10);
  return (
    <div className="recordResult">
      <div
        className="tableScroll"
        tabIndex={0}
        role="region"
        aria-label="Result records"
      >
        <table>
          <thead>
            <tr>
              {data.columns.map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => (
              <tr key={start + i}>
                {row.map((value, j) => (
                  <td key={j}>{String(value ?? "—")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data.rows.length && (
        <p className="emptyResult">
          No matching records. Try a different filter.
        </p>
      )}
      <div className="recordPagination">
        <span>
          {data.rows.length
            ? `${start + 1}–${Math.min(start + 10, data.rows.length)}`
            : "0"}{" "}
          of {data.rows.length.toLocaleString()} returned ·{" "}
          {(data.matched_records ?? data.records_analyzed).toLocaleString()}{" "}
          {data.matched_records === undefined || data.matched_records === null
            ? countLabel
            : "matching"}
        </span>
        {data.rows.length > 10 && (
          <div>
            <button
              type="button"
              aria-label="Previous records"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              ←
            </button>
            <button
              type="button"
              aria-label="Next records"
              disabled={start + 10 >= data.rows.length}
              onClick={() => setPage(page + 1)}
            >
              →
            </button>
          </div>
        )}
      </div>
      {data.matched_records !== undefined &&
        data.matched_records !== null &&
        data.matched_records > data.rows.length && (
          <p className="resultLimit">
            This result is limited to the first{" "}
            {data.rows.length.toLocaleString()} records. Add a narrower filter
            to explore the remaining matches.
          </p>
        )}
    </div>
  );
}

export function DatasetMap({
  root,
  filename,
  request,
  onQuestion,
}: {
  root: string;
  filename: string;
  request: ApiRequest;
  onQuestion: (question: string) => void;
}) {
  const [columns, setColumns] = useState<Column[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request<{ columns: Column[] }>(`${root}/schema`)
      .then((result) => {
        if (active) setColumns(result.columns);
      })
      .catch(() => {
        if (active)
          setError(
            "The column map could not be loaded. Reopen the dataset to retry.",
          );
      });
    return () => {
      active = false;
    };
  }, [root, request]);
  return (
    <section className="datasetJourney" aria-label="Data journey">
      <div className="journeyTitle">
        <span className="eyebrow">FROM FILE TO ANSWER</span>
        <span className="verifiedBadge">
          <Icon name="check" size={14} />{" "}
          {error
            ? "Needs attention"
            : columns.length
              ? "Structure ready"
              : "Reading structure"}
        </span>
      </div>
      <ol className="journeySteps">
        <li>
          <span className="journeyIcon">
            <Icon name="upload" />
          </span>
          <div>
            <strong>File retained</strong>
            <small>{filename}</small>
          </div>
        </li>
        <li>
          <span className="journeyIcon">
            <Icon name="data" />
          </span>
          <div>
            <strong>Profile & map</strong>
            <small>
              {columns.length
                ? `${columns.length} columns recognized`
                : "Loading columns…"}
            </small>
          </div>
        </li>
        <li>
          <span className="journeyIcon">
            <Icon name="overview" />
          </span>
          <div>
            <strong>Explore insights</strong>
            <small>Calculated from your data</small>
          </div>
        </li>
        <li>
          <span className="journeyIcon">
            <Icon name="chat" />
          </span>
          <div>
            <strong>Ask a question</strong>
            <small>Inspect the answer & source</small>
          </div>
        </li>
      </ol>
      {error && <p role="alert">{error}</p>}
      <details className="columnMap">
        <summary>
          Explore your column map{" "}
          <span>
            {columns.filter((c) => c.role === "metric").length} metrics ·{" "}
            {columns.filter((c) => c.role === "dimension").length} categories
          </span>
        </summary>
        <div className="mapBranches">
          {["metric", "dimension"].map((role) => (
            <div key={role} className="mapBranch">
              <h3>{role === "metric" ? "Measure" : "Explore by"}</h3>
              <div>
                {columns
                  .filter((column) => column.role === role)
                  .map((column) => (
                    <button
                      type="button"
                      key={column.name}
                      onClick={() =>
                        onQuestion(
                          role === "metric"
                            ? `What is the total ${column.name}?`
                            : `Show records with ${column.name}`,
                        )
                      }
                    >
                      <span>{column.name}</span>
                      <small>{column.type}</small>
                      <Icon name="arrow" size={14} />
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
