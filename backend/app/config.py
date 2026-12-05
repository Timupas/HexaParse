from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    bot_token: str = ""
    mini_app_url: str = "https://example.com"
    frontend_origins: str = "http://localhost:5173"
    dev_mock_auth: bool = False
    enable_test_promo: bool = False
    test_promo_code: str = "HEXATEST"
    use_mock_feed: bool = True
    market_api_url: str = ""
    market_api_token: str = ""
    parser_interval_seconds: int = 5
    telegram_init_data_max_age_seconds: int = 86400

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.frontend_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
