import os
from contextlib import contextmanager
from urllib.parse import unquote, urlsplit

import pg8000.dbapi


@contextmanager
def connect():
    url = urlsplit(os.environ["DATABASE_URL"])
    if url.scheme not in ("postgres", "postgresql") or not url.hostname:
        raise ValueError("DATABASE_URL must be a PostgreSQL connection URL")
    connection = pg8000.dbapi.connect(
        host=url.hostname,
        port=url.port or 5432,
        database=unquote(url.path.lstrip("/")),
        user=unquote(url.username or ""),
        password=unquote(url.password or ""),
        timeout=5,
    )
    try:
        yield connection
        connection.commit()
    finally:
        connection.close()
