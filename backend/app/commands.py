from sqlalchemy.exc import DBAPIError


def plain_reason(error: Exception) -> str:
    """What went wrong, without the SQL statement and the record values SQLAlchemy adds."""
    if isinstance(error, DBAPIError) and error.orig is not None:
        return str(error.orig).strip()
    return str(error)
