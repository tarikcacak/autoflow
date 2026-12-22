"""The FastAPI app. It listens on 127.0.0.1 only (spec concern 3)."""

import sys
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.engine import Engine
from starlette.exceptions import HTTPException as StarletteHTTPException

from app import config, migrate
from app.db import make_engine
from app.errors import Invalid, NotFound
from app.i18n import DEFAULT_LANGUAGE, LanguageMiddleware, current_language, t
from app.routes import (
    cars,
    costs,
    customers,
    dashboard,
    documents,
    leads,
    pipeline,
    sales,
    settings,
    shipments,
    suppliers,
)
from app.stages import RuleError


def _error(status: int, code: str, message: str, fields: dict | None = None) -> JSONResponse:
    body: dict = {"code": code, "message": message}
    if fields:
        body["fields"] = fields
    return JSONResponse({"error": body}, status_code=status)


def _hostname(value: str) -> str | None:
    """The host name in a Host header ("127.0.0.1:8000") or an Origin ("http://localhost:5173")."""
    if not value or value == "null":
        return None
    try:
        return urlsplit(value if "//" in value else f"//{value}").hostname
    except ValueError:
        return None


MISSING_ERROR = "missing"


def _field_message(err: dict) -> str:
    if current_language() == DEFAULT_LANGUAGE:
        return err["msg"]
    if err["type"] == MISSING_ERROR:
        return t("This field is required.")
    return t("Check this value.")


def _field_name(loc) -> str:
    parts = [str(p) for p in loc if p not in ("body", "query", "path")]
    return ".".join(parts) or "body"


ROUTERS = (
    dashboard,
    cars,
    pipeline,
    costs,
    sales,
    documents,
    suppliers,
    customers,
    leads,
    shipments,
    settings,
)
SAFE_METHODS = ("GET", "HEAD", "OPTIONS")


def _open_engine(base: Path, seed_if_new: bool) -> Engine:
    db_file = config.db_path(base)
    is_new = not db_file.exists()
    engine = make_engine(db_file)
    migrate.upgrade(engine)
    if is_new and seed_if_new:
        from app.seed import seed_sample

        with engine.begin() as conn:
            seed_sample(conn, datetime.now())
    return engine


def _is_cross_site(request: Request, allowed: set[str]) -> bool:
    origin = request.headers.get("origin")
    cross_site = request.headers.get("sec-fetch-site") == "cross-site"
    return cross_site or (origin is not None and _hostname(origin) not in allowed)


def _add_same_machine_guard(app: FastAPI) -> None:
    allowed = config.allowed_hosts()

    @app.middleware("http")
    async def _same_machine_only(request: Request, call_next):
        # Binding to 127.0.0.1 doesn't stop the browser: any website the user has open can send it requests.
        # 1. Answer only requests addressed to an allowed host name. This stops DNS rebinding, where another
        #    site's name is pointed at 127.0.0.1 so it can read the answers.
        host = _hostname(request.headers.get("host", ""))
        if host not in allowed:
            return _error(
                400, "bad_host", t("AutoFlow only answers requests addressed to this machine.")
            )
        # 2. A change must come from a page on an allowed host, not from a form or upload on another site.
        if request.method not in SAFE_METHODS and _is_cross_site(request, allowed):
            return _error(403, "cross_site", t("Changes can only be made from AutoFlow itself."))
        return await call_next(request)


def _add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(RuleError)
    async def _rule(_: Request, e: RuleError):
        return _error(409, e.code, e.message)

    @app.exception_handler(Invalid)
    async def _invalid(_: Request, e: Invalid):
        return _error(422, "invalid", e.message, e.fields)

    @app.exception_handler(NotFound)
    async def _not_found(_: Request, e: NotFound):
        return _error(404, "not_found", e.message)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, e: RequestValidationError):
        fields = {_field_name(err["loc"]): _field_message(err) for err in e.errors()}
        return _error(422, "invalid", t("Check the highlighted fields."), fields)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, e: StarletteHTTPException):
        return _error(e.status_code, "http", _http_message(e.status_code))


HTTP_NOT_FOUND_MESSAGE = "This address was not found."
HTTP_NOT_ALLOWED_MESSAGE = "This action is not allowed at this address."
HTTP_OTHER_MESSAGE = "The request could not be handled (status {status})."
HTTP_MESSAGES = {404: HTTP_NOT_FOUND_MESSAGE, 405: HTTP_NOT_ALLOWED_MESSAGE}


def _http_message(status: int) -> str:
    if status in HTTP_MESSAGES:
        return t(HTTP_MESSAGES[status])
    return t(HTTP_OTHER_MESSAGE, status=status)


def _add_routes(app: FastAPI) -> None:
    @app.get("/api/health")
    def health():
        return {"ok": True, "app": "AutoFlow"}

    for module in ROUTERS:
        app.include_router(module.router, prefix="/api")


def _add_frontend(app: FastAPI) -> None:
    # Serve the built frontend when it exists (npm run build), so one server is enough for daily use.
    dist = config.ROOT / "frontend" / "dist"
    if not dist.exists():
        return

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            return _error(404, "not_found", t("No such API endpoint."))
        target = (dist / path).resolve()
        if path and target.is_file() and dist.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(dist / "index.html")


def create_app(
    data_dir: Path | None = None,
    clock: Callable[[], datetime] | None = None,
    seed_if_new: bool = True,
) -> FastAPI:
    base = Path(data_dir) if data_dir else config.data_dir()
    app = FastAPI(title="AutoFlow", docs_url="/api/docs", openapi_url="/api/openapi.json")
    app.state.engine = _open_engine(base, seed_if_new)
    app.state.clock = clock or datetime.now
    app.state.uploads = config.uploads_dir(base)
    app.state.data_dir = base
    _add_same_machine_guard(app)
    _add_error_handlers(app)
    _add_routes(app)
    _add_frontend(app)
    app.add_middleware(LanguageMiddleware)
    return app


def run() -> None:
    import uvicorn

    reload = "--reload" in sys.argv
    uvicorn.run(
        "app.main:create_app",
        factory=True,
        host=config.HOST,
        port=config.PORT,
        reload=reload,
        reload_dirs=[str(Path(__file__).parent)] if reload else None,
    )


if __name__ == "__main__":
    run()
