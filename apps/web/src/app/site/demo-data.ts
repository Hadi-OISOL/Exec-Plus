/* Use case: The made-up sample datasets shown in the landing page's agent-window demo, copied from oisol.ai/osalytix.
What it does: Lists three sample datasets (retail, SaaS, marketing) with their KPI cards, two findings each, four example questions with answers, evidence lines and chart data, and formats chart values; nothing here comes from a customer or the product's engine. */

export type Chart =
  | { type: "hbar"; unit?: string; suffix?: string; data: [string, number][] }
  | { type: "col"; unit?: string; suffix?: string; data: [string, number][] }
  | { type: "line"; unit?: string; suffix?: string; labels: string[]; data: number[] };
export type Kpi = [label: string, value: number, prefix: string, suffix: string, delta: string, direction: "up" | "down"];
export type Query = { q: string; a: string; chart: Chart; ev: string[] };
export type Dataset = { id: string; name: string; file: string; rows: string; kpis: Kpi[]; findings: { title: string; text: string; chart: Chart }[]; queries: Query[]; quality: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const DATASETS: Dataset[] = [
  {
    id: "retail", name: "Retail sales", file: "sales_2026.csv", rows: "48,210 rows · 14 columns",
    kpis: [["Revenue", 4.82, "$", "M", "+12% vs 2025", "up"], ["Orders", 48210, "", "", "+7% vs 2025", "up"], ["Average order", 100, "$", "", "+5% vs 2025", "up"], ["Return rate", 3.4, "", "%", "+0.6 pts", "down"]],
    findings: [
      { title: "Revenue by region", text: "North brings in the most revenue, 20% more than West.", chart: { type: "hbar", unit: "$", suffix: "M", data: [["North", 1.42], ["West", 1.18], ["South", 0.96], ["East", 0.79], ["Central", 0.47]] } },
      { title: "Monthly revenue", text: "Steady growth with a clear peak in November.", chart: { type: "line", unit: "$", suffix: "K", labels: MONTHS, data: [312, 298, 335, 351, 362, 380, 371, 389, 402, 418, 548, 455] } },
    ],
    queries: [
      { q: "Which region has the highest order value?", a: "North. Its average order is $118, 18% above West at $100.",
        chart: { type: "hbar", unit: "$", data: [["North", 118], ["West", 100], ["South", 96], ["East", 91], ["Central", 84]] },
        ev: ["Average of order_value by region, 48,210 orders", "Checked with the median: North is still highest", "Difference holds in 11 of 12 months"] },
      { q: "How did revenue trend this year?", a: "Up 12% on last year. November was the peak, 31% above October.",
        chart: { type: "line", unit: "$", suffix: "K", labels: MONTHS, data: [312, 298, 335, 351, 362, 380, 371, 389, 402, 418, 548, 455] },
        ev: ["Sum of revenue by month", "November peak lines up with the holiday campaign", "No missing months"] },
      { q: "Which products drive returns?", a: "Footwear. Its return rate is 7.9%, more than twice the store average of 3.4%.",
        chart: { type: "hbar", suffix: "%", data: [["Footwear", 7.9], ["Apparel", 5.2], ["Electronics", 2.1], ["Home", 1.4], ["Beauty", 0.9]] },
        ev: ["Returned orders ÷ all orders, by category", "Footwear is highest in every region", "1,642 returned orders analysed"] },
      { q: "What if we raise prices by 5%?", a: "Revenue would rise about 3.1% if order volume falls by less than 2%.",
        chart: { type: "col", suffix: "%", data: [["Volume −0%", 5], ["−1%", 4], ["−2%", 3.1], ["−4%", 0.8], ["−6%", -1.3]] },
        ev: ["What-if scenario on 2026 prices and volumes", "Shows revenue change at different drops in volume", "An estimate, not a forecast"] },
    ],
    quality: "0 empty cells · 2 repeated rows removed",
  },
  {
    id: "saas", name: "SaaS subscriptions", file: "subscriptions.csv", rows: "6,940 rows · 18 columns",
    kpis: [["Monthly recurring revenue", 612, "$", "K", "+4.1% vs last month", "up"], ["Active customers", 6940, "", "", "+180 this month", "up"], ["Monthly churn", 2.8, "", "%", "−0.3 pts", "up"], ["Net revenue retention", 108, "", "%", "+2 pts", "up"]],
    findings: [
      { title: "Churn by plan", text: "Starter customers leave four times as often as Pro customers.", chart: { type: "hbar", suffix: "%", data: [["Starter", 5.6], ["Growth", 2.4], ["Pro", 1.3], ["Enterprise", 0.6]] } },
      { title: "Monthly recurring revenue", text: "Growth every month this year, fastest since June.", chart: { type: "line", unit: "$", suffix: "K", labels: MONTHS, data: [468, 476, 487, 494, 503, 512, 527, 541, 556, 571, 590, 612] } },
    ],
    queries: [
      { q: "Which plan churns the most?", a: "Starter. 5.6% of Starter customers cancel each month, against 1.3% on Pro.",
        chart: { type: "hbar", suffix: "%", data: [["Starter", 5.6], ["Growth", 2.4], ["Pro", 1.3], ["Enterprise", 0.6]] },
        ev: ["Cancellations ÷ customers at start of month", "Average of the last 6 months", "Same order in every quarter"] },
      { q: "Where does expansion revenue come from?", a: "Mostly mid-size companies: they added $41K of the $68K upgrade revenue this quarter.",
        chart: { type: "col", unit: "$", suffix: "K", data: [["Small", 9], ["Mid-size", 41], ["Large", 14], ["Enterprise", 4]] },
        ev: ["Upgrades and add-ons in Q3, by company size", "Excludes new customers", "Matches billing totals"] },
      { q: "Which customers are at risk?", a: "212 accounts used the product less for three weeks in a row. 61% of them are on Starter.",
        chart: { type: "hbar", data: [["Starter", 129], ["Growth", 54], ["Pro", 22], ["Enterprise", 7]] },
        ev: ["Weekly active users falling 3 weeks running", "Accounts like these churned 4× more last year", "List ready to export for the success team"] },
      { q: "How is recurring revenue trending?", a: "Up 31% since January, growing about 2.5% a month.",
        chart: { type: "line", unit: "$", suffix: "K", labels: MONTHS, data: [468, 476, 487, 494, 503, 512, 527, 541, 556, 571, 590, 612] },
        ev: ["MRR at the end of each month", "Annual plans spread over 12 months", "No gaps in the data"] },
    ],
    quality: "14 empty cells in industry · 0 repeated rows",
  },
  {
    id: "marketing", name: "Marketing campaigns", file: "campaigns_q3.csv", rows: "1,284 rows · 11 columns",
    kpis: [["Spend", 386, "$", "K", "+9% vs Q2", "down"], ["Leads", 9420, "", "", "+22% vs Q2", "up"], ["Cost per lead", 41, "$", "", "−11% vs Q2", "up"], ["Return on ad spend", 3.6, "", "×", "+0.4 vs Q2", "up"]],
    findings: [
      { title: "Cost per lead by channel", text: "Email is the cheapest channel by far; events are the most expensive.", chart: { type: "hbar", unit: "$", data: [["Events", 96], ["LinkedIn", 58], ["Social", 46], ["Search", 34], ["Email", 12]] } },
      { title: "Leads per week", text: "A jump in week 8 when the webinar series started.", chart: { type: "line", labels: ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8", "W9", "W10", "W11", "W12"], data: [610, 640, 620, 690, 700, 720, 710, 930, 880, 860, 900, 940] } },
    ],
    queries: [
      { q: "Which channel has the lowest cost per lead?", a: "Email, at $12 a lead. Search is next at $34.",
        chart: { type: "hbar", unit: "$", data: [["Email", 12], ["Search", 34], ["Social", 46], ["LinkedIn", 58], ["Events", 96]] },
        ev: ["Spend ÷ leads, by channel, Q3", "Leads counted once, at first touch", "Email cost includes the tool subscription"] },
      { q: "Which campaign returned the most?", a: "The \"Data Day\" webinar: $5.10 back for every $1 spent.",
        chart: { type: "col", suffix: "×", data: [["Data Day", 5.1], ["Spring promo", 3.9], ["Retarget", 3.2], ["Brand video", 1.4]] },
        ev: ["Attributed revenue ÷ spend, by campaign", "Revenue from deals closed within 90 days", "4 campaigns with spend over $20K"] },
      { q: "Is anything wrong with this data?", a: "Two things: 14 rows have no source tag, and 2 rows are exact repeats.",
        chart: { type: "hbar", data: [["Missing source", 14], ["Repeated rows", 2], ["Constant columns", 0]] },
        ev: ["Checked all 1,284 rows and 11 columns", "Repeated rows left out of every answer above", "Missing tags shown as \"Unknown\""] },
      { q: "Should we move budget from events to email?", a: "Moving $20K would bring about 1,250 more leads, if email keeps its current cost per lead.",
        chart: { type: "col", data: [["Today", 9420], ["Move $10K", 10045], ["Move $20K", 10670]] },
        ev: ["What-if on Q3 cost per lead", "Assumes email performance stays the same at higher spend", "An estimate, not a forecast"] },
    ],
    quality: "14 missing source tags · 2 repeated rows",
  },
];

export function formatValue(value: number, chart: { unit?: string; suffix?: string }): string {
  return `${value < 0 ? "−" : ""}${chart.unit ?? ""}${Math.abs(value).toLocaleString("en-US")}${chart.suffix ?? ""}`;
}

export function formatKpi(value: number, prefix: string, suffix: string, decimals: number): string {
  return `${prefix}${value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`;
}
