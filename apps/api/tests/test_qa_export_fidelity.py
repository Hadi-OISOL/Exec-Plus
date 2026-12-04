"""Use case: Proves exported figures equal the figures the API shows, cell for cell.

What it does: Saves answers, dashboards, studies, forecasts and analyses over small fictional
files with negatives, zero, nulls, tiny and large decimals, downloads every format, compares
each exported cell with the API value and replays every receipt to reproduce the answer.
"""

import csv
import io
import json
from decimal import Decimal
from io import BytesIO
from typing import Any
from zipfile import ZipFile

import pytest
from openpyxl import load_workbook
from PIL import Image
from pypdf import PdfReader

from execplus.domain.answer_presentation import decimal_text
from execplus.domain.exports import exact_text
from test_conversational_explorer import ScriptedModel
from test_dataset_guidance import ask
from test_decision_analysis_integration import create as decision
from test_forecast_integration import create as forecast
from test_forecast_integration import daily
from test_scenarios_integration import create as scenario
from test_studies import prepare, run

EDGE = (
    b"city,amount,cost\n"
    b"Karachi,0.000000000000000000000000001,1\n"
    b"Lahore,-5.25,2\n"
    b"Quetta,0,3\n"
    b"Quetta,0,3\n"
    b"Multan,,4\n"
    b",7,5\n"
    b"Big,99999999999,6\n"
)
METADATA_SHEETS = {"Summary", "Methodology", "Evidence", "Read me"}
FORMATS = ["xlsx", "csv", "png", "pdf"]
Table = list[list[str | None]]


def tables(response, format: str) -> list[Table]:
    assert response.status_code == 200, response.text
    if format == "xlsx":
        workbook = load_workbook(BytesIO(response.content))
        return [
            [list(row) for row in sheet.values][1:]
            for sheet in workbook
            if sheet.title not in METADATA_SHEETS
        ]
    if format == "csv":
        with ZipFile(BytesIO(response.content)) as archive:
            names = sorted(
                (name for name in archive.namelist() if name.startswith("result-")),
                key=lambda name: int(name[7:-4]),
            )
            return [
                list(csv.reader(io.StringIO(archive.read(name).decode("utf-8-sig"))))[1:]
                for name in names
            ]
    evidence = json.loads(Image.open(BytesIO(response.content)).info["ExecPlus evidence"])
    return [
        [
            [None if cell["type"] == "null" else cell["value"] for cell in row]
            for row in table["rows"]
        ]
        for table in evidence["tables"]
    ]


def pdf_text(response) -> str:
    assert response.status_code == 200, response.text
    return "\n".join(page.extract_text() for page in PdfReader(BytesIO(response.content)).pages)


def shown(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, dict | list):
        return json.dumps(value, ensure_ascii=False, sort_keys=True)
    return str(value)


def _numeric(text: str) -> bool:
    try:
        float(text)
    except ValueError:
        return False
    return True


def same_cell(exported: str | None, api: Any) -> bool:
    expected = shown(api)
    if expected is None:
        return exported in (None, "")
    if isinstance(api, dict | list):
        return exported is not None and json.loads(exported) == api
    if exported == expected:
        return True
    guarded = expected[:1] in "=+-@" and not _numeric(expected)
    return guarded and exported == "'" + expected


def matches(expected: list[list[Any]], table: Table) -> bool:
    return len(expected) == len(table) and all(
        len(row) == len(cells) and all(same_cell(c, v) for c, v in zip(cells, row, strict=True))
        for row, cells in zip(expected, table, strict=True)
    )


def exported(expected: list[list[Any]], response, format: str) -> None:
    if format == "pdf":
        text = "".join(pdf_text(response).split())
        missing = [
            shown(cell)
            for row in expected
            for cell in row
            if cell is not None
            and not isinstance(cell, dict | list)
            and "".join(str(shown(cell)).split()) not in text
        ]
        assert not missing, missing
        return
    found = tables(response, format)
    assert any(matches(expected, table) for table in found), (expected, found)


def objects(rows: list[dict[str, Any]], fields: tuple[str, ...] = ()) -> list[list[Any]]:
    keys = fields or tuple(dict.fromkeys(key for row in rows for key in row))
    return [[row.get(key) for key in keys] for row in rows]


def replays(env, headers, wid, query_id, rows=None) -> None:
    response = env.client.post(f"/workspaces/{wid}/queries/{query_id}/replay", headers=headers)
    assert response.status_code == 200, response.text
    if rows is not None:
        assert response.json()["rows"] == rows


@pytest.mark.parametrize(
    ("value", "text"),
    [
        (Decimal("0E-12"), "0"),
        (Decimal("-0E-27"), "0"),
        (Decimal("1E-27"), "0.000000000000000000000000001"),
        (Decimal("-5.250000000000"), "-5.250000000000"),
        (Decimal("1E+3"), "1000"),
    ],
)
def test_export_cells_use_the_same_positional_text_as_the_api(value, text):
    assert exact_text(value) == decimal_text(value) == text


def thread(env):
    owner, _, wid, _did, _uid, root = prepare(env, EDGE)
    tid = env.client.post(root + "/threads", headers=owner).json()["id"]
    path = f"/workspaces/{wid}/threads/{tid}"
    env.runtime.intent_router.model = ScriptedModel(
        {
            "kind": "numerical",
            "plan": {"metric": "amount", "aggregation": "sum", "group_by": ["city"]},
        }
    )
    answer = ask(env, owner, path, "Total amount by city?")
    assert answer["answer"] is not None, answer
    return owner, wid, root, path, answer


@pytest.mark.parametrize("format", FORMATS)
def test_saved_answer_and_dashboard_exports_match_api_rows_and_replay(integration, format):
    env = integration
    owner, wid, _, path, answer = thread(env)
    rows = answer["answer"]["rows"]
    assert ["Quetta", "0"] in rows and ["Multan", None] in rows
    assert ["Karachi", "0.000000000000000000000000001"] in rows
    query_id = answer["answer"]["lineage"]["query_id"]
    replays(env, owner, wid, query_id, rows)
    url = path + f"/turns/{answer['turn']['id']}/export.{format}"
    exported(rows, env.client.get(url, headers=owner), format)
    board = env.client.post(
        f"/workspaces/{wid}/exports/dashboard",
        headers=owner,
        json={"query_ids": [query_id], "format": format, "name": "Edge view"},
    )
    exported(rows, board, format)


@pytest.mark.parametrize("format", FORMATS)
def test_study_and_board_exports_match_every_saved_result(integration, format):
    env = integration
    owner, _, wid, _, _, root = prepare(env, EDGE)
    method = {"kind": "metric", "column": "amount", "aggregation": "sum", "group_by": ["city"]}
    created = run(env, owner, root, method)
    assert created.status_code == 201, created.text
    saved = created.json()
    results = saved["results"]
    assert results and any(["Quetta", "0"] in item["rows"] for item in results)
    for query_id in saved["version"]["evidence"]["query_ids"]:
        replays(env, owner, wid, query_id)
    version = saved["version"]["id"]
    study = env.client.get(
        f"/workspaces/{wid}/study-versions/{version}/export.{format}", headers=owner
    )
    board_id = env.client.post(
        f"/workspaces/{wid}/study-boards",
        headers=owner,
        json={"name": "Edge board", "shared": False, "pins": [version]},
    ).json()["id"]
    board = env.client.get(
        f"/workspaces/{wid}/study-boards/{board_id}/export.{format}", headers=owner
    )
    for response in (study, board):
        for item in results:
            exported(item["rows"], response, format)


@pytest.mark.parametrize("format", FORMATS)
def test_forecast_export_matches_history_estimates_and_ranges(integration, format):
    env = integration
    owner, _, wid, did, _, root = prepare(env, daily())
    created = forecast(env, owner, root)
    assert created.status_code == 201, created.text
    saved = created.json()
    for query_id in saved["evidence"]["query_ids"]:
        replays(env, owner, wid, query_id)
    reopened = env.client.get(
        f"/workspaces/{wid}/datasets/{did}/forecasts/{saved['id']}", headers=owner
    )
    assert reopened.json()["result"] == saved["result"]
    response = env.client.get(
        f"/workspaces/{wid}/datasets/{did}/forecasts/{saved['id']}/export.{format}", headers=owner
    )
    result = saved["result"]
    exported(objects(result["history"], ("period", "actual")), response, format)
    exported(
        objects(result["predictions"], ("period", "estimate", "lower", "upper")), response, format
    )
    if format == "pdf":
        assert "not calibrated confidence intervals" in pdf_text(response)


@pytest.mark.parametrize("kind", ["scenario", "anomaly", "allocation"])
@pytest.mark.parametrize("format", FORMATS)
def test_analysis_exports_match_saved_tables(integration, kind, format):
    env = integration
    data = (
        b"city,amount,cost\nKarachi,10,0.05\nLahore,100,0.10\nQuetta,0,0.05\n"
        if kind == "allocation"
        else b"city,amount,cost\n" + b"Karachi,10,0.05\n" * 8 + b"Lahore,-100.5,0.10\n"
    )
    headers, _, wid, _, _, root = prepare(env, data)
    response = (
        scenario(env, headers, root)
        if kind == "scenario"
        else decision(env, headers, root, "anomalies" if kind == "anomaly" else "allocations")
    )
    assert response.status_code == 201, response.text
    saved = response.json()
    for query_id in saved["run"]["evidence"].get("query_ids", []):
        replays(env, headers, wid, query_id)
    result = saved["run"]["result"]
    url = root.split("/uploads/")[0] + f"/analyses/{saved['run']['id']}/export.{format}?kind={kind}"
    download = env.client.get(url, headers=headers)
    lists = [
        value
        for key, value in result.items()
        if isinstance(value, list) and value and all(isinstance(row, dict) for row in value)
    ]
    assert lists, result
    for rows in lists:
        if format != "pdf" or all(len(row) <= 8 for row in rows):
            exported(objects(rows), download, format)


def test_forecasts_and_decision_runs_repeat_exactly_on_the_same_data(integration):
    env = integration
    owner, _, _, _, _, root = prepare(env, daily())
    first, second = (forecast(env, owner, root, name=name) for name in ("One", "Two"))
    assert first.status_code == second.status_code == 201, first.text
    assert first.json()["result"] == second.json()["result"]
    for kind, data in (
        ("anomalies", b"city,amount,cost\n" + b"Karachi,10,0.05\n" * 8 + b"Lahore,-100.5,0.10\n"),
        ("allocations", b"city,amount,cost\nKarachi,10,0.05\nLahore,100,0.10\nQuetta,0,0.05\n"),
    ):
        headers, _, _, _, _, root = prepare(env, data)
        runs = [decision(env, headers, root, kind, name=name) for name in ("One", "Two")]
        assert all(run.status_code == 201 for run in runs), runs[0].text
        assert runs[0].json()["run"]["result"] == runs[1].json()["run"]["result"]
