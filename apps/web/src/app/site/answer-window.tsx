/* Use case: The product window at the top of the public site and beside the account forms.
What it does: Shows one real answer from the 100-row sample farm file (question, highlighted figure, bar chart, and the trace from dataset to query to rows) and plays its assembly once, or shows the final state when reduced motion is requested. */

import styles from "./answer-window.module.css";

const rainfall = [["West", "1,744.51", 1744.51], ["North", "1,599.96", 1599.96], ["South", "1,567.74", 1567.74], ["Central", "1,562.96", 1562.96], ["East", "1,310.04", 1310.04]] as const;
const trace = [["Dataset", "farm_field_survey.csv, version 1"], ["Query", "AVG(Rainfall_mm) by Region"], ["Rows read", "100 of 100"]] as const;

export function barShare(value: number, top: number): string {
  return `${Math.max(0, Math.min(100, (value / top) * 100)).toFixed(1)}%`;
}

export function AnswerWindow({ compact = false }: { compact?: boolean }) {
  return <figure className={`${styles.window} ${compact ? styles.compact : ""}`} aria-label="Example answer from Osalytix">
    <div className={styles.chrome} aria-hidden="true"><span /><span /><span /><p>farm_field_survey.csv</p></div>
    <div className={styles.body}>
      <p className={styles.question}><span className="srOnly">Question: </span>Which region had the most rainfall on average?</p>
      <div className={styles.answer}>
        <p className={styles.lead}>West had the highest average rainfall:</p>
        <p className={styles.figure}><mark>1,744.51</mark><span> mm</span></p>
        <table className={styles.bars}>
          <caption className="srOnly">Average rainfall by region, millimetres</caption>
          <tbody>
            {rainfall.map(([region, label, value], index) => (
              <tr key={region} className={index === 0 ? styles.top : undefined} style={{ "--share": barShare(value, rainfall[0][2]), "--i": index } as React.CSSProperties}>
                <th scope="row">{region}</th>
                <td><span className={styles.bar} aria-hidden="true" /><span className={styles.value}>{label}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!compact && <ol className={styles.trace} aria-label="How this number was computed">
        {trace.map(([label, value]) => <li key={label}><span>{label}</span><strong>{value}</strong></li>)}
        <li className={styles.verified}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg><strong>Verified, replayable</strong></li>
      </ol>}
    </div>
  </figure>;
}
