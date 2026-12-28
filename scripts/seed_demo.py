from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.session import build_engine
from app.services.seed import seed_demo_data


def main():
    engine = build_engine(Settings())
    try:
        with Session(engine) as session:
            result = seed_demo_data(session)
        print("Demo verileri oluşturuldu." if result["seeded"] else "Proje mevcut, işlem atlandı.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
