from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "AushadhiFlow AI"
    app_tagline: str = "Predict Shortages. Prevent Waste. Connect Healthcare."
    app_version: str = "0.1.0"
    environment: str = "development"
    database_url: str = "sqlite:///./aushadhiflow.db"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    auto_seed_demo: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [
            origin.strip().strip('"').strip("'").rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip().strip('"').strip("'").rstrip("/")
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
