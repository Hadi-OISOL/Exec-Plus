/* Use case: The plans section of the public website.
What it does: Shows the Free, Pro and Team plans from the shared plan catalog side by side, each with its placeholder price, headline, allowances and a sign-up action, with Pro highlighted, followed by the Enterprise line. */

import Link from "next/link";
import styles from "./pricing.module.css";
import { Icon } from "./icons";
import { PLANS } from "./plans";

const shown = PLANS.filter(plan => plan.priceUsdMonth !== null);
const enterprise = PLANS.find(plan => plan.priceUsdMonth === null);

export function Pricing() {
  return <>
    <ul className={styles.plans}>
      {shown.map(plan => {
        const featured = plan.key === "starter";
        return <li key={plan.key} className={`${styles.plan} ${featured ? styles.featured : ""}`} aria-label={`${plan.name} plan`}>
          <h3>{plan.name}</h3>
          <p className={styles.headline}>{plan.headline}</p>
          <p className={styles.price}><strong>${plan.priceUsdMonth}</strong><span>{plan.priceUsdMonth === 0 ? "forever" : "a month, placeholder"}</span></p>
          <Link href="/signup" className={`btn ${featured ? "btn-primary" : "btn-outline"} ${styles.action}`}>{plan.priceUsdMonth === 0 ? "Create a free account" : "Start free, upgrade later"}</Link>
          <ul className={styles.limits}>{Object.values(plan.limits).map(limit => <li key={limit}><Icon name="check" size={16} />{limit}</li>)}</ul>
        </li>;
      })}
    </ul>
    {enterprise ? <p className={styles.enterprise}><strong>{enterprise.name}.</strong> {enterprise.headline} Create an account and write to us from your workspace. <Link href="/signup">Sign up</Link></p> : null}
  </>;
}
