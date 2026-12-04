"""Use case: Guards verified answers on small fictional edge-case files before release.

What it does: Uploads each file through the real API, runs deterministic governed plans
through the same service path chat uses, replays every receipt, and compares each verified
value with an independent reference computed here with the standard library only.
"""

import asyncio
import csv
import io
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_EVEN, ROUND_HALF_UP, Decimal, localcontext
from uuid import UUID

import pytest

from execplus.domain.answer_presentation import decimal_text, share_of_total
from execplus.domain.derived_measures import DERIVED_VERSION, combine
from execplus.domain.errors import (
    QueryDataError,
    UnsafeQueryError,
    UnsupportedQuestionError,
)
from execplus.domain.semantics import (
    RECORD_COUNT,
    AggregationKind,
    FilterOperator,
    MetricFilter,
    MetricRequest,
    RowExtremum,
    RowOrder,
    RowRequest,
)
from test_workspace_integration import dataset, identity, upload, workspace

SUM, AVG, COUNT, MIN, MAX = (
    AggregationKind.SUM,
    AggregationKind.AVG,
    AggregationKind.COUNT,
    AggregationKind.MIN,
    AggregationKind.MAX,
)
PLACEHOLDERS = {"n/a", "na", "n.a.", "null", "none", "nan", "#n/a", chr(0x2014), chr(0x2013)}
TWELVE = Decimal("1e-12")


class Session:
    def __init__(self, env):
        self.env = env
        self.headers, self.user = identity(env, "qa-correctness@example.test")
        self.wid = workspace(env, self.headers, seats=3)

    def load(self, content: bytes, name: str = "edge.csv", mime: str = "text/csv"):
        did = dataset(self.env, self.headers, self.wid)
        response = upload(self.env, self.headers, self.wid, did, content, name, mime)
        assert response.status_code == 201, response.text
        return UUID(did), UUID(response.json()["id"])

    def ask(self, source, request: MetricRequest):
        result, lineage = asyncio.run(
            self.env.runtime.analytics.run_query(self.user, UUID(self.wid), *source, request)
        )
        self.replayed(result, lineage)
        return result

    def records(self, source, request: RowRequest, limit: int = 100):
        result, lineage = asyncio.run(
            self.env.runtime.analytics.query_records(
                self.user, UUID(self.wid), *source, request, limit, "deterministic:qa"
            )
        )
        self.replayed(result, lineage)
        return result

    def replayed(self, result, lineage):
        again, _ = asyncio.run(
            self.env.runtime.analytics.replay(self.user, UUID(self.wid), lineage.query_id)
        )
        assert again.columns == result.columns
        assert again.rows == result.rows
        assert again.matched_records == result.matched_records
        wire = self.env.client.post(
            f"/workspaces/{self.wid}/queries/{lineage.query_id}/replay", headers=self.headers
        )
        assert wire.status_code == 200, wire.text
        assert wire.json()["rows"] == [[wire_text(value) for value in row] for row in result.rows]

    def value(self, source, request: MetricRequest):
        result = self.ask(source, request)
        assert len(result.rows) == 1
        return result.rows[0][-1]


def wire_text(value):
    if isinstance(value, Decimal):
        return decimal_text(value)
    if isinstance(value, bool) or value is None or isinstance(value, str):
        return value
    if isinstance(value, int):
        return str(value) if abs(value) > 2**53 - 1 else value
    if isinstance(value, date):
        return value.isoformat()
    raise AssertionError(f"Unexpected scalar {value!r}")


def table(content: bytes) -> tuple[list[str], list[list[str]]]:
    rows = list(csv.reader(io.StringIO(content.decode("utf-8-sig"))))
    return rows[0], rows[1:]


def cells(content: bytes, column: str) -> list[str]:
    headers, rows = table(content)
    index = headers.index(column)
    return [row[index] for row in rows]


def present(raw: str) -> Decimal | None:
    value = raw.strip()
    if not value or value.casefold() in PLACEHOLDERS:
        return None
    return Decimal(value)


def numbers(content: bytes, column: str) -> list[Decimal]:
    return [value for raw in cells(content, column) if (value := present(raw)) is not None]


def average(values: list[Decimal]) -> Decimal:
    with localcontext() as context:
        context.prec = 60
        exact = sum(values, Decimal(0)) / len(values)
        return exact.quantize(TWELVE, rounding=ROUND_HALF_EVEN)


def same(actual, expected) -> None:
    assert not isinstance(actual, float), actual
    assert actual == expected, (actual, expected)


NULLS = (
    b"item,amount,region\n"
    b"a,10,North\n"
    b"b,,North\n"
    b"c,N/A,South\n"
    b"d,n/a,\n"
    b"e,NULL,South\n"
    b"f,2.5,\n"
    b"g,   ,North\n"
    b"h,#N/A,South\n"
    b"i,-7.25,North\n"
)


def test_nulls_empty_cells_and_na_tokens_are_missing_not_zero(integration):
    qa = Session(integration)
    source = qa.load(NULLS)
    amounts = numbers(NULLS, "amount")
    same(qa.value(source, MetricRequest("amount", SUM)), sum(amounts, Decimal(0)))
    same(qa.value(source, MetricRequest("amount", AVG)), average(amounts))
    same(qa.value(source, MetricRequest("amount", COUNT)), len(amounts))
    same(qa.value(source, MetricRequest(RECORD_COUNT, COUNT)), len(cells(NULLS, "amount")))
    same(qa.value(source, MetricRequest("amount", MIN)), min(amounts))
    same(qa.value(source, MetricRequest("amount", MAX)), max(amounts))
    missing = MetricRequest(
        RECORD_COUNT, COUNT, filters=(MetricFilter("amount", FilterOperator.IS_MISSING, None),)
    )
    same(qa.value(source, missing), len(cells(NULLS, "amount")) - len(amounts))


def test_null_groups_are_kept_as_their_own_group(integration):
    qa = Session(integration)
    source = qa.load(NULLS)
    expected: dict[str | None, Decimal | None] = {}
    counts: dict[str | None, int] = defaultdict(int)
    for region, raw in zip(cells(NULLS, "region"), cells(NULLS, "amount"), strict=True):
        key = region.strip() or None
        counts[key] += 1
        value, previous = present(raw), expected.get(key)
        expected[key] = value if previous is None else previous + (value or 0)
    result = qa.ask(source, MetricRequest("amount", SUM, group_by=("region",)))
    assert {row[0]: row[1] for row in result.rows} == dict(expected)
    assert [row[0] for row in result.rows][-1] is None
    counted = qa.ask(source, MetricRequest(RECORD_COUNT, COUNT, group_by=("region",)))
    assert {row[0]: row[1] for row in counted.rows} == dict(counts)
    shares = share_of_total(qa_lineage(qa, source, ("region",)), counted.rows)
    total = sum(counts.values())
    assert shares == [
        {
            "label": "" if row[0] is None else row[0],
            "percent": str(
                (Decimal(counts[row[0]]) * 100 / total).quantize(Decimal("0.1"), ROUND_HALF_UP)
            ),
        }
        for row in counted.rows
    ]


def qa_lineage(qa: Session, source, group_by):
    _, lineage = asyncio.run(
        qa.env.runtime.analytics.run_query(
            qa.user, UUID(qa.wid), *source, MetricRequest(RECORD_COUNT, COUNT, group_by=group_by)
        )
    )
    return lineage


TEXT_NUMBERS = (
    b"label,padded,scientific,grouped,priced,accounting\n"
    b'a, 7 ,1e3,"1,234.50",$12,(45)\n'
    b'b,8,2.5E-1,"2,000",$3.10,10\n'
    b'c, -3,-1e2,"5",$0,(1.5)\n'
)


def test_text_typed_numbers_are_exact_or_refused_never_guessed(integration):
    qa = Session(integration)
    source = qa.load(TEXT_NUMBERS)
    same(qa.value(source, MetricRequest("padded", SUM)), sum(numbers(TEXT_NUMBERS, "padded")))
    same(
        qa.value(source, MetricRequest("scientific", SUM)),
        sum(numbers(TEXT_NUMBERS, "scientific")),
    )
    for column in ("grouped", "priced", "accounting"):
        with pytest.raises(UnsupportedQuestionError, match="not a supported metric"):
            qa.ask(source, MetricRequest(column, SUM))
        same(qa.value(source, MetricRequest(column, COUNT)), 3)


MIXED = b"item,amount\na,1\nb,2.50\nc,$3\nd,4\ne,5\n"


def test_mixed_types_in_one_measure_are_refused_with_the_row_named(integration):
    qa = Session(integration)
    source = qa.load(MIXED)
    with pytest.raises(QueryDataError, match='Column "amount", data row 3') as error:
        qa.ask(source, MetricRequest("amount", SUM))
    assert "$3" not in str(error.value)
    assert "rounded or skipped" in str(error.value)
    same(qa.value(source, MetricRequest(RECORD_COUNT, COUNT)), 5)


SEMICOLON = b"item;amount\na;1,5\nb;2,25\nc;10\n"


def test_decimal_comma_files_are_never_misread_as_thousands(integration):
    qa = Session(integration)
    source = qa.load(SEMICOLON)
    with pytest.raises(UnsupportedQuestionError, match="not a supported metric"):
        qa.ask(source, MetricRequest("amount", SUM))
    same(qa.value(source, MetricRequest(RECORD_COUNT, COUNT)), 3)


PRECISION = (
    b"item,big,tiny,third,whole\n"
    b"a,9223372036854775807,0.000000000001,1,9223372036854775807\n"
    b"b,9223372036854775807,0.000000000002,2,9223372036854775807\n"
    b"c,1,0.0000000000005,2,-1\n"
)


def test_very_large_and_very_small_values_keep_every_digit(integration):
    qa = Session(integration)
    source = qa.load(PRECISION)
    big = sum(numbers(PRECISION, "big"))
    result = qa.value(source, MetricRequest("big", SUM))
    same(result, big)
    assert wire_text(result) == str(big)
    same(qa.value(source, MetricRequest("tiny", SUM)), sum(numbers(PRECISION, "tiny")))
    same(qa.value(source, MetricRequest("third", AVG)), average(numbers(PRECISION, "third")))
    same(qa.value(source, MetricRequest("whole", AVG)), average(numbers(PRECISION, "whole")))
    tiny = qa.value(source, MetricRequest("tiny", AVG))
    same(tiny, average(numbers(PRECISION, "tiny")))


ROUNDING = b"item,value\na,0.5\nb,1.5\nc,2.5\nd,0.000000000001\ne,-0.0000000000005\n"


def test_average_rounding_rule_is_half_even_at_twelve_places(integration):
    qa = Session(integration)
    source = qa.load(ROUNDING)
    values = numbers(ROUNDING, "value")
    same(qa.value(source, MetricRequest("value", AVG)), average(values))
    same(qa.value(source, MetricRequest("value", SUM)), sum(values))


DATES = (
    b"order_date,amount\n"
    b"2024-02-28,1\n"
    b"2024-02-29,2\n"
    b"2024-03-01,4\n"
    b"2023-12-31,8\n"
    b"2024-01-01,16\n"
    b"2024-03-31,32\n"
    b"2024-04-01,64\n"
    b"2024-06-30,128\n"
    b"2024-07-01,256\n"
    b",512\n"
)


def bucket(day: date, period: str) -> date | str:
    if period == "day":
        return day
    if period == "week":
        return day - timedelta(days=day.weekday())
    if period == "month":
        return day.replace(day=1)
    if period == "quarter":
        return date(day.year, (day.month - 1) // 3 * 3 + 1, 1)
    if period == "year":
        return date(day.year, 1, 1)
    if period == "weekday":
        return f"{day.isoweekday()} {day.strftime('%A')}"
    return "weekend" if day.isoweekday() >= 6 else "weekday"


def expected_buckets(content: bytes, column: str, period: str, parse) -> dict:
    expected: dict = defaultdict(Decimal)
    for raw, amount in zip(cells(content, column), cells(content, "amount"), strict=True):
        key = bucket(parse(raw), period) if raw.strip() else None
        expected[key] += Decimal(amount)
    return dict(expected)


@pytest.mark.parametrize(
    "period", ["day", "week", "month", "quarter", "year", "weekday", "weekend"]
)
def test_date_buckets_match_the_calendar_including_leap_day(integration, period):
    qa = Session(integration)
    source = qa.load(DATES)
    result = qa.ask(source, MetricRequest("amount", SUM, group_by=("order_date",), period=period))
    assert {row[0]: row[1] for row in result.rows} == expected_buckets(
        DATES, "order_date", period, date.fromisoformat
    )


def utc_day(raw: str) -> date:
    moment = datetime.fromisoformat(raw.strip())
    if moment.tzinfo is not None:
        moment = moment.astimezone(timezone.utc)
    return moment.date()


ZONED = (
    b"created_at,amount\n"
    b"2024-03-31T23:30:00+05:00,1\n"
    b"2024-03-31T22:00:00-05:00,2\n"
    b"2024-02-29T00:15:00+00:00,4\n"
    b"2024-12-31T23:59:59Z,8\n"
)


@pytest.mark.parametrize("period", ["day", "month", "quarter", "year"])
def test_time_zone_date_times_bucket_by_their_utc_calendar_day(integration, period):
    qa = Session(integration)
    source = qa.load(ZONED)
    result = qa.ask(source, MetricRequest("amount", SUM, group_by=("created_at",), period=period))
    assert {row[0]: row[1] for row in result.rows} == expected_buckets(
        ZONED, "created_at", period, utc_day
    )


SPELLED = (
    b'posted_at,amount\n"Thu, 02 Apr 2026",1\n2 Apr 2026,2\n"April 30, 2026",4\n1 May 2026,8\n'
)
SPELLED_DAYS = {
    "Thu, 02 Apr 2026": date(2026, 4, 2),
    "2 Apr 2026": date(2026, 4, 2),
    "April 30, 2026": date(2026, 4, 30),
    "1 May 2026": date(2026, 5, 1),
}


@pytest.mark.parametrize("period", ["day", "month"])
def test_spelled_dates_bucket_like_iso_dates(integration, period):
    qa = Session(integration)
    source = qa.load(SPELLED)
    result = qa.ask(source, MetricRequest("amount", SUM, group_by=("posted_at",), period=period))
    assert {row[0]: row[1] for row in result.rows} == expected_buckets(
        SPELLED, "posted_at", period, SPELLED_DAYS.__getitem__
    )


AMBIGUOUS = b"order_date,amount\n02/04/2026,1\n03/04/2026,2\n13/04/2026,4\n"


def test_ambiguous_slash_dates_are_refused_not_guessed(integration):
    qa = Session(integration)
    source = qa.load(AMBIGUOUS)
    with pytest.raises(QueryDataError, match='Column "order_date", data row 1'):
        qa.ask(source, MetricRequest("amount", SUM, group_by=("order_date",), period="month"))
    same(qa.value(source, MetricRequest("amount", SUM)), Decimal(7))


DUPLICATES = b"item,amount\na,10\na,10\nb,5\na,10\n"


def test_duplicate_rows_are_counted_as_given(integration):
    qa = Session(integration)
    source = qa.load(DUPLICATES)
    same(qa.value(source, MetricRequest("amount", SUM)), sum(numbers(DUPLICATES, "amount")))
    same(qa.value(source, MetricRequest(RECORD_COUNT, COUNT)), 4)
    grouped = qa.ask(source, MetricRequest(RECORD_COUNT, COUNT, group_by=("item",)))
    assert dict(grouped.rows) == {"a": 3, "b": 1}


RANKED = b"region,amount\nNorth,30\nSouth,20\nEast,20\nWest,10\nCentral,\n"


def test_top_n_ties_at_the_cut_are_not_silently_dropped(integration):
    qa = Session(integration)
    source = qa.load(RANKED)
    result = qa.ask(
        source, MetricRequest("amount", SUM, group_by=("region",), order="desc", limit=2)
    )
    assert [row[0] for row in result.rows] == ["North", "East", "South"]
    unlimited = qa.ask(source, MetricRequest("amount", SUM, group_by=("region",), order="asc"))
    assert [row[0] for row in unlimited.rows] == ["West", "East", "South", "North", "Central"]
    holders = qa.records(source, RowRequest(extremum=RowExtremum("amount", "max")))
    assert holders.rows == (("North", Decimal(30)),) or holders.rows == (("North", 30),)
    top = qa.records(source, RowRequest(order_by=RowOrder("amount", "desc")), limit=3)
    assert [row[0] for row in top.rows] == ["North", "East", "South"]


TEXT_FILTERS = b"region,amount\n North ,1\nnorth,2\nNORTH,4\nSouth,8\n  ,16\n"


def test_text_filters_trim_cells_and_respect_case(integration):
    qa = Session(integration)
    source = qa.load(TEXT_FILTERS)
    exact = MetricFilter("region", FilterOperator.EQ, "North")
    same(qa.value(source, MetricRequest("amount", SUM, filters=(exact,))), Decimal(1))
    padded = MetricFilter("region", FilterOperator.EQ, " North ")
    same(qa.value(source, MetricRequest("amount", SUM, filters=(padded,))), Decimal(1))
    folded = MetricFilter("region", FilterOperator.IEQ, "north")
    same(qa.value(source, MetricRequest("amount", SUM, filters=(folded,))), Decimal(7))
    blank = MetricFilter("region", FilterOperator.IS_MISSING, None)
    same(qa.value(source, MetricRequest("amount", SUM, filters=(blank,))), Decimal(16))


def test_empty_results_are_empty_not_zero(integration):
    qa = Session(integration)
    source = qa.load(TEXT_FILTERS)
    none = MetricFilter("region", FilterOperator.EQ, "Nowhere")
    assert qa.value(source, MetricRequest("amount", SUM, filters=(none,))) is None
    same(qa.value(source, MetricRequest(RECORD_COUNT, COUNT, filters=(none,))), 0)
    assert (
        qa.ask(source, MetricRequest("amount", SUM, group_by=("region",), filters=(none,))).rows
        == ()
    )
    with pytest.raises(UnsupportedQuestionError, match="No matching numeric values"):
        asyncio.run(
            qa.env.runtime.analytics.answer_metric(
                qa.user, UUID(qa.wid), *source, MetricRequest("amount", SUM, filters=(none,))
            )
        )


ORDERS = b"sku,amount\nA1,100\nA1,50\nB2,200\nZ9,7\n"
PRODUCTS = b"sku,category,weight\nA1,Widgets,2\nB2,Gadgets,3\n"
PRODUCTS_DUPLICATE = b"sku,category\nA1,Widgets\nA1,Spares\nB2,Gadgets\n"


def join_path(qa: Session, left, right) -> UUID:
    created = qa.env.client.post(
        f"/workspaces/{qa.wid}/join-paths",
        headers=qa.headers,
        json={
            "left_dataset_id": str(left[0]),
            "left_column": "sku",
            "right_dataset_id": str(right[0]),
            "right_column": "sku",
        },
    )
    assert created.status_code == 201, created.text
    return UUID(created.json()["id"])


def join(qa: Session, path: UUID, left, right, request: MetricRequest):
    result, lineage = asyncio.run(
        qa.env.runtime.joins.run_join_query(qa.user, UUID(qa.wid), path, left[1], right[1], request)
    )
    qa.replayed(result, lineage)
    return result


def test_join_groups_by_matched_keys_and_refuses_fan_out(integration):
    qa = Session(integration)
    orders, products = qa.load(ORDERS), qa.load(PRODUCTS)
    path = join_path(qa, orders, products)
    category = dict(zip(cells(PRODUCTS, "sku"), cells(PRODUCTS, "category"), strict=True))
    expected: dict[str, Decimal] = defaultdict(Decimal)
    for sku, amount in zip(cells(ORDERS, "sku"), cells(ORDERS, "amount"), strict=True):
        if sku in category:
            expected[category[sku]] += Decimal(amount)
    by_category = MetricRequest("amount", SUM, group_by=("category",))
    result = join(qa, path, orders, products, by_category)
    assert {row[0]: row[1] for row in result.rows} == dict(expected)
    with pytest.raises(UnsafeQueryError, match="unique left keys"):
        join(qa, path, orders, products, MetricRequest("weight", SUM, group_by=("category",)))
    duplicated = qa.load(PRODUCTS_DUPLICATE)
    fan_out = join_path(qa, orders, duplicated)
    with pytest.raises(UnsafeQueryError, match="right join key must be unique"):
        join(qa, fan_out, orders, duplicated, by_category)


def test_ratio_and_percentage_use_exact_component_totals(integration):
    qa = Session(integration)
    source = qa.load(PRECISION)
    left = qa.ask(source, MetricRequest("third", SUM, group_by=("item",)))
    right = qa.ask(source, MetricRequest("tiny", SUM, group_by=("item",)))
    spec = {
        "version": DERIVED_VERSION,
        "operation": "ratio",
        "name": "third per tiny",
        "percent": True,
        "order": None,
        "left": "third",
        "right": "tiny",
        "unit": None,
    }
    combined = combine(spec, list(left.rows), list(right.rows), "item")
    thirds = dict(zip(cells(PRECISION, "item"), numbers(PRECISION, "third"), strict=True))
    tinies = dict(zip(cells(PRECISION, "item"), numbers(PRECISION, "tiny"), strict=True))
    for row in combined["rows"]:
        with localcontext() as context:
            context.prec = 60
            exact = thirds[row[0]] / tinies[row[0]] * 100
        assert Decimal(row[1]) == exact.quantize(Decimal("0.0001"), ROUND_HALF_EVEN)
