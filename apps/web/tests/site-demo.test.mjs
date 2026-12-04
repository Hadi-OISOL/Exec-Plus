/* Use case: Protects the sample data and value formatting of the landing page's agent-window demo.
What it does: Checks that chart and KPI values format like the oisol.ai demo (unit, true minus sign, thousands separators, fixed decimals) and that every sample dataset has four KPI cards, two findings and four questions with evidence. */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/app/site/demo-data.ts", import.meta.url), "utf8");
const compiled = { exports: {} };
new Function("module", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(compiled, compiled.exports);
const { DATASETS, formatValue, formatKpi } = compiled.exports;

test("demo values format like the oisol.ai demo", () => {
  assert.equal(formatValue(1.42, { unit: "$", suffix: "M" }), "$1.42M");
  assert.equal(formatValue(-1.3, { suffix: "%" }), "−1.3%");
  assert.equal(formatValue(10670, {}), "10,670");
  assert.equal(formatKpi(4.82, "$", "M", 2), "$4.82M");
  assert.equal(formatKpi(48210, "", "", 0), "48,210");
  assert.equal(formatKpi(2.4, "", "%", 1), "2.4%");
});

test("every sample dataset is complete", () => {
  assert.equal(DATASETS.length, 3);
  for (const set of DATASETS) {
    assert.equal(set.kpis.length, 4, set.id);
    assert.equal(set.findings.length, 2, set.id);
    assert.equal(set.queries.length, 4, set.id);
    for (const query of set.queries) assert.ok(query.ev.length > 0 && query.a && query.chart.data.length > 0, query.q);
  }
});
