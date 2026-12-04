"""Use case: Resolves application dependencies for HTTP handlers.

What it does: Reads startup-composed services without selecting providers inside routes.
"""

from collections.abc import Callable

from fastapi import Request

from execplus.application.services.health import HealthService
from execplus.domain.ingestion import IngestionError

FEATURE_LABELS = {"forecasting": "Forecasting", "decision_analysis": "Decision analysis"}


def get_health_service(request: Request) -> HealthService:
    service: HealthService = request.app.state.runtime.health
    return service


def feature(name: str) -> Callable[[Request], None]:
    def enabled(request: Request) -> None:
        if not request.app.state.features.get(name, True):
            raise IngestionError(
                "feature_disabled",
                f"{FEATURE_LABELS[name]} is switched off on this server.",
                404,
            )

    return enabled
