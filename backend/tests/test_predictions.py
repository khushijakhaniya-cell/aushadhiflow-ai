"""
Unit and API integration tests for Phase 5 AI Stockout Prediction Engine.

Run from backend directory:
    python -m unittest tests/test_predictions.py -v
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
from models.consumption import StockConsumptionHistory  # noqa: E402
from models.facility import HealthcareFacility  # noqa: E402
from models.inventory import Inventory  # noqa: E402
from models.medicine import Medicine  # noqa: E402
from services.prediction_service import PredictionService  # noqa: E402


def http_json(url: str) -> Tuple[int, Any]:
    req = urllib.request.Request(url, headers={"Accept": "application/json"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        return exc.code, json.loads(raw) if raw else None


class PredictionCalculationTests(unittest.TestCase):
    """Tests deterministic ADC, DOR, stockout date, risk classification, and confidence rules."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "pred_unit.db"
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

    def test_risk_levels_consumption_trends_and_zero_history(self) -> None:
        ref_date = date(2026, 12, 9)

        with self.Session() as db:
            fac = HealthcareFacility(
                facility_name="Prediction Test Hospital",
                facility_type="Tertiary Hospital",
                location="Pune",
                contact_info="pred@test.org",
            )
            surplus_fac = HealthcareFacility(
                facility_name="Surplus Depot",
                facility_type="Regional Depot",
                location="Mumbai",
                contact_info="surplus@test.org",
            )
            db.add_all([fac, surplus_fac])
            db.flush()

            med_critical = Medicine(
                medicine_name="Med Critical",
                generic_name="CritGen",
                category="Antibiotics",
                unit="vial",
                minimum_stock_level=100,
            )
            med_high = Medicine(
                medicine_name="Med High",
                generic_name="HighGen",
                category="Cardiovascular",
                unit="strip",
                minimum_stock_level=100,
            )
            med_medium = Medicine(
                medicine_name="Med Medium",
                generic_name="MedGen",
                category="Analgesics",
                unit="strip",
                minimum_stock_level=100,
            )
            med_low = Medicine(
                medicine_name="Med Low",
                generic_name="LowGen",
                category="Analgesics",
                unit="strip",
                minimum_stock_level=100,
            )
            med_no_history = Medicine(
                medicine_name="Med Zero History",
                generic_name="ZeroGen",
                category="Vaccines & Cold Chain",
                unit="vial",
                minimum_stock_level=100,
            )
            med_zero_stock = Medicine(
                medicine_name="Med Zero Stock",
                generic_name="EmptyGen",
                category="IV Fluids & Emergency",
                unit="ampoule",
                minimum_stock_level=50,
            )
            db.add_all(
                [med_critical, med_high, med_medium, med_low, med_no_history, med_zero_stock]
            )
            db.flush()

            inv_crit = Inventory(
                facility_id=fac.facility_id,
                medicine_id=med_critical.medicine_id,
                available_quantity=60,
                reserved_quantity=5,
            )
            inv_high = Inventory(
                facility_id=fac.facility_id,
                medicine_id=med_high.medicine_id,
                available_quantity=120,
                reserved_quantity=0,
            )
            inv_med = Inventory(
                facility_id=fac.facility_id,
                medicine_id=med_medium.medicine_id,
                available_quantity=220,
                reserved_quantity=0,
            )
            inv_low = Inventory(
                facility_id=fac.facility_id,
                medicine_id=med_low.medicine_id,
                available_quantity=500,
                reserved_quantity=0,
            )
            inv_no_hist = Inventory(
                facility_id=fac.facility_id,
                medicine_id=med_no_history.medicine_id,
                available_quantity=150,
                reserved_quantity=0,
            )
            inv_zero = Inventory(
                facility_id=fac.facility_id,
                medicine_id=med_zero_stock.medicine_id,
                available_quantity=0,
                reserved_quantity=0,
            )
            inv_surplus = Inventory(
                facility_id=surplus_fac.facility_id,
                medicine_id=med_critical.medicine_id,
                available_quantity=250,
                reserved_quantity=0,
            )
            db.add_all(
                [inv_crit, inv_high, inv_med, inv_low, inv_no_hist, inv_zero, inv_surplus]
            )
            db.flush()

            # Critical: 4 logs over 10 days (earliest = ref_date - 9 days -> span = 10 days), total 120 -> ADC=12/day -> DOR=5.0d
            db.add_all(
                [
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_critical.medicine_id,
                        consumed_quantity=20,
                        consumption_date=ref_date - timedelta(days=9),
                    ),
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_critical.medicine_id,
                        consumed_quantity=25,
                        consumption_date=ref_date - timedelta(days=6),
                    ),
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_critical.medicine_id,
                        consumed_quantity=30,
                        consumption_date=ref_date - timedelta(days=3),
                    ),
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_critical.medicine_id,
                        consumed_quantity=45,
                        consumption_date=ref_date,
                    ),
                ]
            )

            # High: 2 logs over 10 days, total 100 -> ADC=10/day -> DOR=12.0d
            db.add_all(
                [
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_high.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date - timedelta(days=9),
                    ),
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_high.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date,
                    ),
                ]
            )

            # Medium: 2 logs over 10 days, total 100 -> ADC=10/day -> DOR=22.0d
            db.add_all(
                [
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_medium.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date - timedelta(days=9),
                    ),
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_medium.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date,
                    ),
                ]
            )

            # Low: 2 logs over 10 days, total 50 -> ADC=5/day -> DOR=100.0d
            db.add_all(
                [
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_low.medicine_id,
                        consumed_quantity=25,
                        consumption_date=ref_date - timedelta(days=9),
                    ),
                    StockConsumptionHistory(
                        facility_id=fac.facility_id,
                        medicine_id=med_low.medicine_id,
                        consumed_quantity=25,
                        consumption_date=ref_date,
                    ),
                ]
            )
            db.commit()

            result = PredictionService.get_stockout_predictions(
                db=db,
                facility_id=fac.facility_id,
                lookback_days=30,
                reference_date=ref_date,
            )
            by_name = {p.medicine_name: p for p in result.predictions}

            crit = by_name["Med Critical"]
            self.assertEqual(crit.risk_level, "Critical")
            self.assertEqual(crit.confidence_level, "High")
            self.assertEqual(crit.average_daily_consumption, 12.0)
            self.assertEqual(crit.estimated_days_remaining, 5.0)
            self.assertEqual(crit.expected_stockout_date, ref_date + timedelta(days=5))
            self.assertEqual(crit.consumption_trend, "rising")
            self.assertEqual(crit.surplus_facilities_count, 1)
            self.assertEqual(crit.surplus_units_available, 150)
            self.assertFalse(crit.is_simulated_data)

            high = by_name["Med High"]
            self.assertEqual(high.risk_level, "High")
            self.assertEqual(high.confidence_level, "Medium")
            self.assertEqual(high.estimated_days_remaining, 12.0)

            med = by_name["Med Medium"]
            self.assertEqual(med.risk_level, "Medium")
            self.assertEqual(med.estimated_days_remaining, 22.0)

            low = by_name["Med Low"]
            self.assertEqual(low.risk_level, "Low")
            self.assertEqual(low.estimated_days_remaining, 100.0)

            no_hist = by_name["Med Zero History"]
            self.assertEqual(no_hist.risk_level, "Low")
            self.assertEqual(no_hist.average_daily_consumption, 0.0)
            self.assertIsNone(no_hist.estimated_days_remaining)
            self.assertIsNone(no_hist.expected_stockout_date)
            self.assertEqual(no_hist.confidence_level, "Low")
            self.assertEqual(no_hist.data_sufficiency, "insufficient")

            zero_stk = by_name["Med Zero Stock"]
            self.assertEqual(zero_stk.risk_level, "Critical")
            self.assertEqual(zero_stk.estimated_days_remaining, 0.0)
            self.assertEqual(zero_stk.expected_stockout_date, ref_date)

            self.assertEqual(result.summary.total_analyzed, 6)
            self.assertEqual(result.summary.critical_count, 2)
            self.assertEqual(result.summary.high_count, 1)
            self.assertEqual(result.summary.medium_count, 1)
            self.assertEqual(result.summary.low_count, 2)
            self.assertEqual(result.summary.insufficient_data_count, 2)


class PredictionApiEndToEndTests(unittest.TestCase):
    """Tests /api/predictions endpoints against a seeded SQLite DB."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "pred_api.db"
        cls.base_url = "http://127.0.0.1:8012"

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
                "8012",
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
            raise RuntimeError(f"Prediction test server failed to start: {stderr.decode()}")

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

    def test_prediction_endpoints(self) -> None:
        code, summary = http_json(f"{self.base_url}/api/predictions/summary?lookback_days=30")
        self.assertEqual(code, 200)
        self.assertEqual(summary["total_analyzed"], 21)
        self.assertGreater(summary["simulated_records_count"], 0)
        self.assertIn("ADC", summary["methodology_note"])

        code, listing = http_json(f"{self.base_url}/api/predictions/stockout?lookback_days=30")
        self.assertEqual(code, 200)
        self.assertEqual(len(listing["predictions"]), 21)

        first_id = listing["predictions"][0]["inventory_id"]
        code, detail = http_json(f"{self.base_url}/api/predictions/stockout/{first_id}")
        self.assertEqual(code, 200)
        self.assertEqual(detail["inventory_id"], first_id)
        self.assertTrue(len(detail["why_at_risk"]) > 0)
        self.assertTrue(len(detail["recommended_action"]) > 0)

        # Risk filter
        code, crit_only = http_json(
            f"{self.base_url}/api/predictions/stockout?risk_level=Critical"
        )
        self.assertEqual(code, 200)
        for item in crit_only["predictions"]:
            self.assertEqual(item["risk_level"], "Critical")

        # Missing inventory record -> 404
        code, _ = http_json(f"{self.base_url}/api/predictions/stockout/999999")
        self.assertEqual(code, 404)


if __name__ == "__main__":
    unittest.main()
