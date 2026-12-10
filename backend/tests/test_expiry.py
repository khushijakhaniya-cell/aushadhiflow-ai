"""
Unit and API integration tests for Phase 6 Expiry Intelligence & FEFO Engine.

Run from backend directory:
    python -m unittest tests/test_expiry.py -v
"""

import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Tuple

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database.connection import Base  # noqa: E402
from database.seed import seed_database  # noqa: E402
import models  # noqa: F401, E402
from models.batch import MedicineBatch  # noqa: E402
from models.facility import HealthcareFacility  # noqa: E402
from models.medicine import Medicine  # noqa: E402
from services.expiry_service import ExpiryService  # noqa: E402


def http_json(url: str) -> Tuple[int, Any]:
    req = urllib.request.Request(url, headers={"Accept": "application/json"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        return exc.code, json.loads(raw) if raw else None


class ExpiryLogicAndFefoTests(unittest.TestCase):
    """Tests boundary dates (7, 30, 60, 90), missing expiry dates, zero qty, and FEFO rules."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "expiry_unit.db"
        self.engine = create_engine(
            f"sqlite:///{self.db_path}",
            connect_args={"check_same_thread": False},
        )

        @event.listens_for(self.engine, "connect")
        def _fk_pragma(dbapi_conn, _rec):
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()

        Base.metadata.create_all(bind=self.engine)
        self.Session = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)

    def tearDown(self) -> None:
        self.engine.dispose()
        self.tmp_dir.cleanup()

    def test_boundary_classifications_and_missing_expiry(self) -> None:
        ref_date = date(2026, 12, 9)

        self.assertEqual(ExpiryService.classify_expiry(None, ref_date), (None, "Unknown"))
        self.assertEqual(
            ExpiryService.classify_expiry(ref_date - timedelta(days=1), ref_date),
            (-1, "Expired"),
        )
        self.assertEqual(ExpiryService.classify_expiry(ref_date, ref_date), (0, "Critical"))
        self.assertEqual(
            ExpiryService.classify_expiry(ref_date + timedelta(days=7), ref_date),
            (7, "Critical"),
        )
        self.assertEqual(
            ExpiryService.classify_expiry(ref_date + timedelta(days=30), ref_date),
            (30, "Critical"),
        )
        self.assertEqual(
            ExpiryService.classify_expiry(ref_date + timedelta(days=31), ref_date),
            (31, "Warning"),
        )
        self.assertEqual(
            ExpiryService.classify_expiry(ref_date + timedelta(days=60), ref_date),
            (60, "Warning"),
        )
        self.assertEqual(
            ExpiryService.classify_expiry(ref_date + timedelta(days=61), ref_date),
            (61, "Safe"),
        )
        self.assertEqual(
            ExpiryService.classify_expiry(ref_date + timedelta(days=90), ref_date),
            (90, "Safe"),
        )

    def test_fefo_ordering_zero_quantity_and_expired_exclusion(self) -> None:
        ref_date = date(2026, 12, 9)

        with self.Session() as db:
            fac = HealthcareFacility(
                facility_name="Expiry Unit Hospital",
                facility_type="Tertiary Hospital",
                location="Pune",
                contact_info="exp@test.org",
            )
            med = Medicine(
                medicine_name="Cefuroxime 500mg",
                generic_name="Cefuroxime",
                category="Antibiotics",
                unit="strip",
                minimum_stock_level=50,
            )
            db.add_all([fac, med])
            db.flush()

            # Expired batch (-3 days) -> must NEVER be recommended for FEFO usable stock
            b_expired = MedicineBatch(
                facility_id=fac.facility_id,
                medicine_id=med.medicine_id,
                batch_number="EXP-001",
                quantity=80,
                manufacturing_date=ref_date - timedelta(days=365),
                expiry_date=ref_date - timedelta(days=3),
            )
            # Zero quantity batch (expiring in 5 days) -> excluded from usable FEFO
            b_zero = MedicineBatch(
                facility_id=fac.facility_id,
                medicine_id=med.medicine_id,
                batch_number="ZERO-002",
                quantity=0,
                manufacturing_date=ref_date - timedelta(days=180),
                expiry_date=ref_date + timedelta(days=5),
            )
            # Valid earliest usable batch (7 days) -> MUST be FEFO Priority #1
            b_7d = MedicineBatch(
                facility_id=fac.facility_id,
                medicine_id=med.medicine_id,
                batch_number="FEFO-1ST-7D",
                quantity=40,
                manufacturing_date=ref_date - timedelta(days=180),
                expiry_date=ref_date + timedelta(days=7),
            )
            # Valid 30 days
            b_30d = MedicineBatch(
                facility_id=fac.facility_id,
                medicine_id=med.medicine_id,
                batch_number="FEFO-2ND-30D",
                quantity=60,
                manufacturing_date=ref_date - timedelta(days=120),
                expiry_date=ref_date + timedelta(days=30),
            )
            # Valid 60 days
            b_60d = MedicineBatch(
                facility_id=fac.facility_id,
                medicine_id=med.medicine_id,
                batch_number="FEFO-3RD-60D",
                quantity=90,
                manufacturing_date=ref_date - timedelta(days=90),
                expiry_date=ref_date + timedelta(days=60),
            )
            # Valid 90 days
            b_90d = MedicineBatch(
                facility_id=fac.facility_id,
                medicine_id=med.medicine_id,
                batch_number="FEFO-4TH-90D",
                quantity=110,
                manufacturing_date=ref_date - timedelta(days=60),
                expiry_date=ref_date + timedelta(days=90),
            )
            # Valid 120 days
            b_120d = MedicineBatch(
                facility_id=fac.facility_id,
                medicine_id=med.medicine_id,
                batch_number="FEFO-5TH-120D",
                quantity=150,
                manufacturing_date=ref_date - timedelta(days=30),
                expiry_date=ref_date + timedelta(days=120),
            )

            db.add_all([b_expired, b_zero, b_7d, b_30d, b_60d, b_90d, b_120d])
            db.commit()

            summary = ExpiryService.get_expiry_summary(db=db, reference_date=ref_date)
            self.assertEqual(summary.total_batches, 7)
            self.assertEqual(summary.expired_count, 1)
            self.assertEqual(summary.expired_units, 80)
            self.assertEqual(summary.zero_quantity_count, 1)
            self.assertEqual(summary.expiring_7_days_count, 2)  # b_zero (0 qty) + b_7d (40 qty)
            self.assertEqual(summary.expiring_7_days_units, 40)
            self.assertEqual(summary.expiring_30_days_count, 3)  # b_zero, b_7d, b_30d
            self.assertEqual(summary.expiring_30_days_units, 100)
            self.assertEqual(summary.expiring_60_days_count, 4)
            self.assertEqual(summary.expiring_60_days_units, 190)
            self.assertEqual(summary.expiring_90_days_count, 5)
            self.assertEqual(summary.expiring_90_days_units, 300)
            self.assertFalse(summary.reliable_cost_data_available)
            self.assertIsNone(summary.estimated_value_at_risk)

            fefo = ExpiryService.get_fefo_recommendations(db=db, reference_date=ref_date)
            self.assertEqual(fefo.total_usable_groups, 1)
            self.assertEqual(fefo.total_excluded_expired_count, 1)
            self.assertEqual(fefo.excluded_expired_batches[0].batch_number, "EXP-001")

            rec = fefo.recommendations[0]
            self.assertEqual(rec.priority_batch.batch_number, "FEFO-1ST-7D")
            self.assertEqual(rec.priority_batch.fefo_rank, 1)
            self.assertEqual(
                [b.batch_number for b in rec.subsequent_batches],
                ["FEFO-2ND-30D", "FEFO-3RD-60D", "FEFO-4TH-90D", "FEFO-5TH-120D"],
            )
            self.assertEqual(rec.expired_batches_excluded_count, 1)
            self.assertEqual(rec.total_usable_units, 450)


class ExpiryApiEndToEndTests(unittest.TestCase):
    """Tests /api/expiry endpoints against a seeded SQLite DB."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "expiry_api.db"
        cls.base_url = "http://127.0.0.1:8013"

        engine = create_engine(
            f"sqlite:///{cls.db_path}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=engine)
        Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        with Session() as db:
            seed_database(db)
        engine.dispose()

        env = os.environ.copy()
        env["DATABASE_URL"] = f"sqlite:///{cls.db_path}"

        cls.proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "main:app",
                "--host",
                "127.0.0.1",
                "--port",
                "8013",
            ],
            cwd=str(BACKEND_DIR),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

        ready = False
        for _ in range(30):
            try:
                code, _ = http_json(f"{cls.base_url}/api/health")
                if code == 200:
                    ready = True
                    break
            except Exception:
                time.sleep(0.3)

        if not ready:
            cls.proc.kill()
            _, stderr = cls.proc.communicate(timeout=3)
            raise RuntimeError(f"Expiry test server failed to start: {stderr.decode()}")

    @classmethod
    def tearDownClass(cls) -> None:
        if cls.proc.poll() is None:
            cls.proc.kill()
            cls.proc.wait(timeout=5)
        if cls.proc.stdout:
            cls.proc.stdout.close()
        if cls.proc.stderr:
            cls.proc.stderr.close()
        time.sleep(0.2)
        cls.tmp_dir.cleanup()

    def test_expiry_endpoints(self) -> None:
        code, summary = http_json(f"{self.base_url}/api/expiry/summary")
        self.assertEqual(code, 200)
        self.assertEqual(summary["total_batches"], 8)
        self.assertEqual(summary["expired_count"], 1)
        self.assertEqual(len(summary["timeline_distribution"]), 6)

        code, listing = http_json(f"{self.base_url}/api/expiry/batches")
        self.assertEqual(code, 200)
        self.assertEqual(len(listing["batches"]), 8)

        first_id = listing["batches"][0]["batch_id"]
        code, detail = http_json(f"{self.base_url}/api/expiry/batches/{first_id}")
        self.assertEqual(code, 200)
        self.assertEqual(detail["batch_id"], first_id)

        # Missing batch -> 404
        code, _ = http_json(f"{self.base_url}/api/expiry/batches/999999")
        self.assertEqual(code, 404)

        # Filter by status
        code, expired_only = http_json(
            f"{self.base_url}/api/expiry/batches?expiry_status=Expired"
        )
        self.assertEqual(code, 200)
        self.assertEqual(len(expired_only["batches"]), 1)

        # FEFO recommendations exclude expired batch
        code, fefo = http_json(f"{self.base_url}/api/expiry/fefo-recommendations")
        self.assertEqual(code, 200)
        self.assertEqual(fefo["total_excluded_expired_count"], 1)
        for rec in fefo["recommendations"]:
            self.assertGreaterEqual(rec["priority_batch"]["days_remaining"], 0)
            self.assertGreater(rec["priority_batch"]["quantity"], 0)


if __name__ == "__main__":
    unittest.main()
