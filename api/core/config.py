# api/core/config.py
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Database
    database_url: str = "sqlite:///./wasl.db"

    # Auth
    secret_key: str = "wasl-secret-key-change-in-production"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 24 * 60

    # Simulation
    docker_image: str = "wasl-sim"
    simulation_timeout_seconds: int = 60
    max_file_size: int = 10 * 1024 * 1024
    tmp_export_dir: str = "tmp"

    # Animation
    new_animation: bool = False


settings = Settings()
