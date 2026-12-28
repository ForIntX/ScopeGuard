import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_database_url_is_redacted_in_settings_representation():
    settings = Settings(
        _env_file=None, database_url="postgresql+psycopg://user:private-password@localhost/db"
    )
    assert "private-password" not in repr(settings)
    assert "private-password" not in settings.model_dump_json()


def test_invalid_database_url_does_not_expose_credentials():
    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, database_url="mysql://user:private-password@localhost/db")
    assert "postgresql+psycopg" in str(error.value)
    assert "private-password" not in str(error.value)
