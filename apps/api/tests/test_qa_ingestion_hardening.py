"""Use case: Hardens core-format intake against odd files and proves the launch switches.

What it does: Feeds tiny generated CSV, Excel and database values through the real parsers
and asserts exact text or a clear refusal, never a crash, silent drop or rounding. It also
checks that the exotic-reader, forecasting and decision-analysis switches default on and
refuse cleanly when an operator turns them off.
"""

import os
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from uuid import UUID
from zipfile import ZipFile

import duckdb
import pandas as pd
import pyreadstat
import pytest
from openpyxl import Workbook

from execplus.config import Settings
from execplus.domain.connectors import write_rows_csv
from execplus.domain.errors import QueryDataError
from execplus.domain.ingestion import IngestionError
from execplus.domain.semantics import AggregationKind, MetricRequest
from execplus.domain.upload_sessions import require_reader_enabled
from execplus.infrastructure.columnar.converter import DuckDBColumnarConverter
from execplus.infrastructure.file_parser import MAX_COLUMNS, MAX_ROWS, StructuredFileParser
from execplus.main import create_app
from test_qa_verified_correctness import Session
from test_workspace_integration import dataset, identity, upload, workspace

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
EXTENSIONS = Path(
    os.environ.get(
        "EXECPLUS_DUCKDB_EXTENSION_DIRECTORY",
        Path(__file__).resolve().parents[3] / "data" / "duckdb-extensions",
    )
)
HAS_EXTENSIONS = all(
    any(EXTENSIONS.glob(f"v{duckdb.__version__}/*/{name}.duckdb_extension"))
    for name in ("excel", "sqlite_scanner")
)


def parse(data: bytes, name: str = "edge.csv", mime: str = "text/csv"):
    parser = StructuredFileParser()
    structure = parser.parse(BytesIO(data), name, mime)
    return structure, parser.read_table(BytesIO(data), structure.format)


def refused(data: bytes, name: str = "edge.csv", mime: str = "text/csv") -> IngestionError:
    with pytest.raises(IngestionError) as error:
        parse(data, name, mime)
    assert len(str(error.value)) > 20
    return error.value


def test_bom_crlf_and_quoted_newlines_keep_every_character():
    data = b'\xef\xbb\xbfamount,note\r\n0.000000000001,"two\r\nlines, one cell"\r\n-7," x "\r\n'
    structure, table = parse(data)
    assert (structure.row_count, structure.column_count) == (2, 2)
    assert table.headers == ("amount", "note")
    assert table.rows == (("0.000000000001", "two\r\nlines, one cell"), ("-7", " x "))


@pytest.mark.parametrize(
    ("data", "code"),
    [
        ("amount,city\n1,Karachi\n".encode("utf-16"), "unsupported_encoding"),
        ("amount,city\n1,Café\n".encode("cp1252"), "malformed_csv"),
        (b"amount,city\n1\n", "malformed_csv"),
        (b"amount,city\n1,a,extra\n", "malformed_csv"),
        (b"amount,city,\n1,a,\n", "invalid_header"),
        (b"Amount,amount \n1,2\n", "invalid_header"),
        (b"  ,city\n1,a\n", "invalid_header"),
        (b"amount,city\n", "empty_table"),
        (b"amount,city\n1,a\n,\n", "malformed_csv"),
    ],
)
def test_odd_csv_files_are_refused_with_a_clear_code(data, code):
    assert refused(data).code == code


def test_wide_and_long_csv_limits_are_exact_and_refuse_instead_of_truncating():
    header = ",".join(f"c{index}" for index in range(MAX_COLUMNS))
    structure, table = parse((header + "\n" + ",".join(["1"] * MAX_COLUMNS) + "\n").encode())
    assert structure.column_count == MAX_COLUMNS and len(table.rows[0]) == MAX_COLUMNS
    wider = header + ",extra\n" + ",".join(["1"] * (MAX_COLUMNS + 1)) + "\n"
    assert refused(wider.encode()).code == "unsupported_structure"
    rows = "".join(f"{index},x\n" for index in range(MAX_ROWS - 1))
    structure, table = parse(("id,label\n" + rows).encode())
    assert structure.row_count == MAX_ROWS - 1 and table.rows[-1] == (str(MAX_ROWS - 2), "x")
    assert refused(("id,label\n" + rows + "last,x\n").encode()).code == "unsupported_structure"


def workbook(build) -> bytes:
    book = Workbook()
    build(book.active)
    output = BytesIO()
    book.save(output)
    return output.getvalue()


def test_excel_dates_numbers_and_booleans_become_exact_text_without_guessing():
    def build(sheet):
        sheet.append(["day", "moment", "amount", "serial", "flag", "error"])
        sheet.append([date(2024, 2, 29), datetime(2024, 3, 31, 23, 30, 5), 0.1, 45000, True, 1])
        sheet.append([date(2024, 1, 1), datetime(2024, 1, 1), 12345678901, -2.5, False, 2])
        sheet["F3"] = "#DIV/0!"

    data = workbook(build)
    structure, table = parse(data, "edge.xlsx", XLSX)
    assert structure.row_count == 2
    assert table.rows == (
        ("2024-02-29", "2024-03-31T23:30:05", "0.1", "45000", "True", "1"),
        ("2024-01-01", "2024-01-01", "12345678901", "-2.5", "False", "#DIV/0!"),
    )


def test_empty_excel_sheet_is_refused_clearly():
    assert refused(workbook(lambda sheet: sheet.append(["a", "b"])), "e.xlsx", XLSX).code == (
        "empty_table"
    )


def test_excel_error_cells_in_a_measure_are_refused_at_query_time_with_the_row(integration):
    def build(sheet):
        sheet.append(["item", "amount"])
        for index in range(1, 5):
            sheet.append([f"i{index}", index])
        sheet["B4"] = "#DIV/0!"

    qa = Session(integration)
    source = qa.load(workbook(build), "errors.xlsx", XLSX)
    with pytest.raises(QueryDataError, match='Column "amount", data row 3'):
        qa.ask(source, MetricRequest("amount", AggregationKind.SUM))


def exported(values: tuple) -> list[str]:
    output = BytesIO()
    names = [f"c{index}" for index in range(len(values))]
    write_rows_csv(names, [values], output, max_rows=10, max_bytes=10**6)
    return output.getvalue().decode().splitlines()[1].split(",")


def test_database_values_map_to_plain_exact_text():
    values = (
        time(12, 30),
        timedelta(hours=1, minutes=5),
        UUID("12345678-1234-5678-1234-567812345678"),
        Decimal("1E-20"),
        Decimal("-0.50"),
        2**70,
        0.1,
        True,
        None,
        date(2024, 2, 29),
        datetime(2026, 1, 1, 5, 0, tzinfo=timezone.utc),
    )
    assert exported(values) == [
        "12:30:00",
        "1:05:00",
        "12345678-1234-5678-1234-567812345678",
        "0.00000000000000000001",
        "-0.50",
        "1180591620717411303424",
        "0.1",
        "true",
        "",
        "2024-02-29",
        "2026-01-01T05:00:00+00:00",
    ]


def test_binary_database_values_are_refused_not_dropped():
    with pytest.raises(IngestionError) as error:
        exported((b"\x00\x01",))
    assert error.value.code == "connector_binary_value"


@pytest.mark.parametrize(
    "name",
    [
        *("survey.sav", "survey.zsav", "panel.dta", "trial.sas7bdat", "trial.xpt", "feed.xml"),
        *("store.sqlite", "store.db", "survey.sav.gz", "sav", "dta"),
    ],
)
def test_exotic_reader_switch_refuses_only_when_off(name):
    require_reader_enabled(name, True)
    with pytest.raises(IngestionError) as error:
        require_reader_enabled(name, False)
    assert error.value.code == "format_disabled" and error.value.status == 415


@pytest.mark.parametrize("name", ["sales.csv", "book.xlsx", "data.json", "big.parquet", "csv"])
def test_core_formats_stay_available_when_exotic_readers_are_off(name):
    require_reader_enabled(name, False)


def test_launch_switches_default_on_and_reach_the_app_state():
    defaults = Settings(_env_file=None)
    assert defaults.exotic_readers_enabled
    assert defaults.forecasting_enabled and defaults.decision_analysis_enabled
    off = Settings(_env_file=None, forecasting_enabled=False, decision_analysis_enabled=False)
    assert create_app(off).state.features == {"forecasting": False, "decision_analysis": False}


@pytest.mark.skipif(not HAS_EXTENSIONS, reason="bundled DuckDB extensions are not installed")
def test_converter_refuses_an_archived_spss_file_only_when_switched_off(tmp_path):
    made = tmp_path / "made.sav"
    pyreadstat.write_sav(pd.DataFrame({"amount": [0.1, 2.5]}), str(made))
    archive = tmp_path / "survey.zip"
    with ZipFile(archive, "w") as packed:
        packed.write(made, "inner.sav")
    on = DuckDBColumnarConverter(extension_directory=EXTENSIONS, memory_limit_mb=512, threads=1)
    assert on.convert(archive, "survey.zip", tmp_path / "on").rows == 2
    off = DuckDBColumnarConverter(
        extension_directory=EXTENSIONS,
        memory_limit_mb=512,
        threads=1,
        exotic_readers_enabled=False,
    )
    with pytest.raises(IngestionError) as error:
        off.convert(archive, "survey.zip", tmp_path / "off")
    assert error.value.code == "format_disabled"


def test_switched_off_intake_and_modules_answer_clearly(integration):
    env = integration
    headers, _ = identity(env, "switches@example.test")
    wid = workspace(env, headers)
    did = dataset(env, headers, wid)
    env.runtime.service.exotic_readers_enabled = False
    spss = upload(env, headers, wid, did, b"$FL2fake", "survey.sav", "application/octet-stream")
    assert spss.status_code == 415 and spss.json()["error"]["code"] == "format_disabled"
    session = env.client.post(
        f"/workspaces/{wid}/upload-sessions",
        headers=headers,
        json={
            "filename": "survey.sav",
            "size_bytes": 10,
            "content_type": "application/octet-stream",
            "dataset_id": did,
        },
    )
    assert session.status_code == 415 and session.json()["error"]["code"] == "format_disabled"
    csv = upload(env, headers, wid, did, b"amount\n1\n", "ok.csv", "text/csv")
    assert csv.status_code == 201, csv.text
    root = f"/workspaces/{wid}/datasets/{did}/uploads/{csv.json()['id']}"
    env.client.app.state.features.update(forecasting=False, decision_analysis=False)
    for path in (root + "/forecasts/options", root + "/decision-analysis/options"):
        response = env.client.get(path, headers=headers)
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "feature_disabled"
    env.client.app.state.features.update(forecasting=True, decision_analysis=True)
    assert env.client.get(root + "/forecasts/options", headers=headers).status_code == 200
