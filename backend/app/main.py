"""The FastAPI app: sign-in and host checks, the API, and the built frontend."""

import sys
from pathlib import Path
from urllib.parse import urlsplit

from anyio import Semaphore
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from app import config, migrate
from app.auth import (
    InvalidToken,
    SignInUnavailable,
    SupabaseTokenChecker,
    TokenChecker,
    bearer_token,
)
from app.clock import Clock, company_now
from app.config import Settings, SettingsError, load_settings
from app.db import MAX_CONNECTIONS, make_postgres_engine
from app.errors import Invalid, NotFound
from app.i18n import DEFAULT_LANGUAGE, LanguageMiddleware, current_language, t
from app.openrouter import ChatModel, ModelNotSetUp, ModelUnavailable, chat_model
from app.routes import (
    cars,
    copilot,
    costs,
    customers,
    dashboard,
    documents,
    leads,
    me,
    pipeline,
    sales,
    search,
    settings,
    shipments,
    suppliers,
)
from app.stages import RuleError
from app.storage import FileStore, FileStoreError, supabase_file_store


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
    me,
    search,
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
    copilot,
)
SAFE_METHODS = ("GET", "HEAD", "OPTIONS")
API_PREFIX = "/api"
SETTINGS_PATH = "/config.json"
UNIQUENESS_ERRORS = ("23505", "SQLITE_CONSTRAINT_UNIQUE")


def _prepare_database(engine: Engine, clock: Clock, seed_if_new: bool) -> None:
    from app.seed import seed_sample

    with engine.begin() as conn:
        is_new = migrate.upgrade_within(conn)
        if is_new and seed_if_new:
            seed_sample(conn, clock())


def _is_cross_site(request: Request, allowed: frozenset[str]) -> bool:
    origin = request.headers.get("origin")
    cross_site = request.headers.get("sec-fetch-site") == "cross-site"
    return cross_site or (origin is not None and _hostname(origin) not in allowed)


def _add_host_guard(app: FastAPI, allowed: frozenset[str]) -> None:
    @app.middleware("http")
    async def _own_hosts_only(request: Request, call_next):
        # Binding to 127.0.0.1 doesn't stop the browser: any website the user has open can send it requests.
        # 1. Answer only requests addressed to an allowed host name. This stops DNS rebinding, where another
        #    site's name is pointed at 127.0.0.1 so it can read the answers.
        host = _hostname(request.headers.get("host", ""))
        if host not in allowed:
            return _error(
                400, "bad_host", t("AutoFlow only answers requests sent to its own address.")
            )
        # 2. A change must come from a page on an allowed host, not from a form or upload on another site.
        if request.method not in SAFE_METHODS and _is_cross_site(request, allowed):
            return _error(403, "cross_site", t("Changes can only be made from AutoFlow itself."))
        return await call_next(request)


def _is_api_path(path: str) -> bool:
    return path == API_PREFIX or path.startswith(f"{API_PREFIX}/")


def _add_sign_in_check(app: FastAPI, check_token: TokenChecker) -> None:
    @app.middleware("http")
    async def _signed_in_only(request: Request, call_next):
        if not _is_api_path(request.scope["path"]):
            return await call_next(request)
        try:
            token = bearer_token(request.headers.get("authorization"))
            request.state.identity = await run_in_threadpool(check_token, token)
        except InvalidToken:
            return _error(401, "not_signed_in", t("Sign in to continue."))
        except SignInUnavailable:
            message = t("Your sign-in can't be checked right now. Try again in a moment.")
            return _error(503, "sign_in_unavailable", message)
        return await call_next(request)


def _is_uniqueness_clash(error: IntegrityError) -> bool:
    code = getattr(error.orig, "sqlstate", None) or getattr(error.orig, "sqlite_errorname", None)
    return code in UNIQUENESS_ERRORS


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

    @app.exception_handler(FileStoreError)
    async def _files_unavailable(_: Request, _e: FileStoreError):
        message = t("The file storage can't be reached. Try again in a moment.")
        return _error(503, "files_unavailable", message)

    @app.exception_handler(ModelUnavailable)
    async def _copilot_unavailable(_: Request, _e: ModelUnavailable):
        message = t("The copilot can't be reached. Try again in a moment.")
        return _error(503, "copilot_unavailable", message)

    @app.exception_handler(ModelNotSetUp)
    async def _copilot_not_set_up(_: Request, _e: ModelNotSetUp):
        message = t("The copilot isn't set up. Ask the person who manages AutoFlow.")
        return _error(503, "copilot_not_set_up", message)

    @app.exception_handler(IntegrityError)
    async def _clash(_: Request, e: IntegrityError):
        if not _is_uniqueness_clash(e):
            raise e
        message = t("Someone else just saved the same thing. Reload the page and try again.")
        return _error(409, "clash", message)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, e: RequestValidationError):
        fields = {_field_name(err["loc"]): _field_message(err) for err in e.errors()}
        return _error(422, "invalid", t("Check the highlighted fields."), fields)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, e: StarletteHTTPException):
        return _error(e.status_code, "http", str(e.detail))


def _add_browser_settings(app: FastAPI, settings: Settings) -> None:
    @app.get(SETTINGS_PATH, include_in_schema=False)
    def browser_settings():
        return {
            "supabase_url": settings.supabase_url,
            "supabase_publishable_key": settings.supabase_publishable_key,
        }


def _add_routes(app: FastAPI) -> None:
    @app.get("/api/health")
    def health():
        return {"ok": True, "app": "AutoFlow"}

    for module in ROUTERS:
        app.include_router(module.router, prefix=API_PREFIX)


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


def _add_state(
    app: FastAPI, engine: Engine, file_store: FileStore, model: ChatModel, clock: Clock
) -> None:
    app.state.engine = engine
    app.state.database_slots = Semaphore(MAX_CONNECTIONS)
    app.state.file_store = file_store
    app.state.chat_model = model
    app.state.clock = clock


def create_app(
    settings: Settings | None = None,
    engine: Engine | None = None,
    file_store: FileStore | None = None,
    token_checker: TokenChecker | None = None,
    model: ChatModel | None = None,
    clock: Clock = company_now,
    seed_if_new: bool = True,
) -> FastAPI:
    settings = settings or load_settings()
    engine = engine or make_postgres_engine(settings.database_url)
    app = FastAPI(
        title="AutoFlow",
        docs_url=f"{API_PREFIX}/docs",
        openapi_url=f"{API_PREFIX}/openapi.json",
        redoc_url=None,
        swagger_ui_oauth2_redirect_url=None,
    )
    file_store = file_store or supabase_file_store(settings)
    _add_state(app, engine, file_store, model or chat_model(settings), clock)
    _prepare_database(engine, clock, seed_if_new)
    _add_sign_in_check(app, token_checker or SupabaseTokenChecker(settings.supabase_url))
    _add_host_guard(app, settings.allowed_hosts)
    _add_error_handlers(app)
    _add_browser_settings(app, settings)
    _add_routes(app)
    _add_frontend(app)
    app.add_middleware(LanguageMiddleware)
    return app


def run() -> None:
    import uvicorn

    try:
        settings = load_settings()
    except SettingsError as error:
        sys.exit(str(error))
    reload = "--reload" in sys.argv
    uvicorn.run(
        "app.main:create_app",
        factory=True,
        host=settings.host,
        port=settings.port,
        reload=reload,
        reload_dirs=[str(Path(__file__).parent)] if reload else None,
    )


if __name__ == "__main__":
    run()
