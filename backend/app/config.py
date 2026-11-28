import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env")


@dataclass(frozen=True)
class Settings:
    clickhouse_host: str
    clickhouse_port: int
    clickhouse_user: str
    clickhouse_password: str
    clickhouse_database: str
    cors_origins: list[str]


def get_settings() -> Settings:
    host = os.environ.get("CLICKHOUSE_HOST", "")
    if not host:
        raise RuntimeError("CLICKHOUSE_HOST is not set; copy .env.example to .env")
    return Settings(
        clickhouse_host=host,
        clickhouse_port=int(os.environ.get("CLICKHOUSE_PORT", "8443")),
        clickhouse_user=os.environ.get("CLICKHOUSE_USER", "default"),
        clickhouse_password=os.environ.get("CLICKHOUSE_PASSWORD", ""),
        clickhouse_database=os.environ.get("CLICKHOUSE_DATABASE", "site_visit"),
        cors_origins=os.environ.get(
            "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
        ).split(","),
    )
