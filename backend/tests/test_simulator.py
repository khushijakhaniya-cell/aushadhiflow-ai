"""
Unit and API integration tests for Phase 9 Crisis Simulator & Analytics.

Run from backend directory:
    python -m unittest tests/test_simulator.py -v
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

from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database.connection import Base  # noqa: E402
from database.seed import seed_database  # noqa: E402
import models  # noqa: F401, E402
from models.batch import MedicineBatch  # noqa: E402
from models.consumption import StockConsumptionHistory  # noqa: E402
from models.facility import HealthcareFacility  # noqa: E402
from models.inventory import Inventory  # noqa: E402
from models.medicine import Medicine  # noqa: E402
from models.procurement import ProcurementRecord  # noqa: E402
from models.redistribution import RedistributionRecord  # noqa: E402
from schemas.simulator import CrisisSimulationRequest  # noqa: E402
from services.simulator_service import SimulatorService  # noqa: E402


def http_json(
    url: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
) -> Tuple[int, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        return exc.code, json.loads(raw) if raw else None


class CrisisSimulatorLogicTests(unittest.TestCase):
    """Tests simulation isolation, partial redistribution, fallback, and expired donor exclusion."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "sim_unit.db"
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

    def test_partial_redistribution_procurement_fallback_and_isolation(self) -> None:
        ref_date = date(2026, 12, 9)

        with self.Session() as db:
            target = HealthcareFacility(
                facility_name="Crisis Target Hospital",
                facility_type="Tertiary Hospital",
                location="Pune",
                contact_info="target@sim.org",
            )
            donor_expired = HealthcareFacility(
                facility_name="Expired Donor Depot",
                facility_type="Regional Depot",
                location="Thane",
                contact_info="exp@sim.org",
            )
            donor_valid = HealthcareFacility(
                facility_name="Valid Donor Depot",
                facility_type="Regional Depot",
                location="Mumbai",
                contact_info="valid@sim.org",
            )
            db.add_all([target, donor_expired, donor_valid])
            db.flush()

            med_partial = Medicine(
                medicine_name="Ceftriaxone 1g",
                generic_name="Ceftriaxone",
                category="Antibiotics",
                unit="vial",
                minimum_stock_level=100,
            )
            med_no_donor = Medicine(
                medicine_name="Rare Antivenom",
                generic_name="Antivenom",
                category="IV Fluids & Emergency",
                unit="vial",
                minimum_stock_level=40,
            )
            db.add_all([med_partial, med_no_donor])
            db.flush()

            # Target has 50 units; ADC=10/day -> +100% surge = 20/day -> 10 days = 200 demand -> shortage=150
            db.add_all(
                [
                    Inventory(
                        facility_id=target.facility_id,
                        medicine_id=med_partial.medicine_id,
                        available_quantity=50,
                        reserved_quantity=5,
                    ),
                    Inventory(
                        facility_id=target.facility_id,
                        medicine_id=med_no_donor.medicine_id,
                        available_quantity=10,
                        reserved_quantity=0,
                    ),
                    # Expired donor has 400 units, but ONLY expired batch -> MUST be excluded
                    Inventory(
                        facility_id=donor_expired.facility_id,
                        medicine_id=med_partial.medicine_id,
                        available_quantity=400,
                        reserved_quantity=0,
                    ),
                    # Valid donor has 170 units (min=100 -> safe surplus=70)
                    Inventory(
                        facility_id=donor_valid.facility_id,
                        medicine_id=med_partial.medicine_id,
                        available_quantity=170,
                        reserved_quantity=0,
                    ),
                ]
            )
            db.add_all(
                [
                    MedicineBatch(
                        facility_id=donor_expired.facility_id,
                        medicine_id=med_partial.medicine_id,
                        batch_number="SIM-EXP",
                        quantity=400,
                        manufacturing_date=ref_date - timedelta(days=365),
                        expiry_date=ref_date - timedelta(days=2),
                    ),
                    MedicineBatch(
                        facility_id=donor_valid.facility_id,
                        medicine_id=med_partial.medicine_id,
                        batch_number="SIM-VALID",
                        quantity=170,
                        manufacturing_date=ref_date - timedelta(days=100),
                        expiry_date=ref_date + timedelta(days=45),
                    ),
                ]
            )
            db.add_all(
                [
                    StockConsumptionHistory(
                        facility_id=target.facility_id,
                        medicine_id=med_partial.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date - timedelta(days=9),
                    ),
                    StockConsumptionHistory(
                        facility_id=target.facility_id,
                        medicine_id=med_partial.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date,
                    ),
                ]
            )
            db.commit()

            # Snapshot live DB counts & balances before simulation
            before_inv = {
                (i.facility_id, i.medicine_id): i.available_quantity
                for i in db.scalars(select(Inventory)).all()
            }
            before_red = len(db.scalars(select(RedistributionRecord)).all())
            before_proc = len(db.scalars(select(ProcurementRecord)).all())

            # 1. Partial redistribution + procurement fallback
            sim_partial = SimulatorService.run_simulation(
                db=db,
                payload=CrisisSimulationRequest(
                    scenario_id="disease_outbreak",
                    facility_id=target.facility_id,
                    medicine_id=med_partial.medicine_id,
                    demand_increase_pct=100.0,
                    crisis_duration_days=10,
                    supply_disruption="none",
                ),
                reference_date=ref_date,
            )
            self.assertTrue(sim_partial.is_simulated_outcome)
            self.assertFalse(sim_partial.database_mutated)
            self.assertEqual(sim_partial.impact.initial_total_stock, 50)
            self.assertEqual(sim_partial.impact.projected_total_demand, 200)
            self.assertEqual(sim_partial.impact.projected_shortage_without_intervention, 150)
            self.assertEqual(sim_partial.impact.recommended_redistribution_units, 70)
            self.assertEqual(sim_partial.impact.remaining_shortage_after_redistribution, 80)
            self.assertEqual(sim_partial.impact.additional_procurement_required, 80)
            self.assertEqual(len(sim_partial.donor_matches), 1)
            self.assertEqual(sim_partial.donor_matches[0].donor_facility_id, donor_valid.facility_id)
            self.assertEqual(sim_partial.donor_matches[0].donor_stock_after_transfer, 100)

            # 2. No safe donor scenario
            sim_no_donor = SimulatorService.run_simulation(
                db=db,
                payload=CrisisSimulationRequest(
                    scenario_id="emergency_shortage",
                    facility_id=target.facility_id,
                    medicine_id=med_no_donor.medicine_id,
                    demand_increase_pct=150.0,
                    crisis_duration_days=10,
                    supply_disruption="supplier_halt",
                ),
                reference_date=ref_date,
            )
            self.assertEqual(sim_no_donor.impact.recommended_redistribution_units, 0)
            self.assertEqual(len(sim_no_donor.donor_matches), 0)
            self.assertGreater(sim_no_donor.impact.additional_procurement_required, 0)

            # Verify live DB records are 100% untouched
            after_inv = {
                (i.facility_id, i.medicine_id): i.available_quantity
                for i in db.scalars(select(Inventory)).all()
            }
            self.assertEqual(before_inv, after_inv)
            self.assertEqual(before_red, len(db.scalars(select(RedistributionRecord)).all()))
            self.assertEqual(before_proc, len(db.scalars(select(ProcurementRecord)).all()))


class SimulatorAndAnalyticsApiTests(unittest.TestCase):
    """Tests /api/simulator/* and /api/analytics/overview endpoints against seeded SQLite DB."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "sim_api.db"
        cls.base_url = "http://127.0.0.1:8017"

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
                "8017",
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
            raise RuntimeError(f"Simulator test server failed to start: {stderr.decode()}")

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

    def test_simulator_and_analytics_endpoints(self) -> None:
        code, health = http_json(f"{self.base_url}/api/simulator/health")
        self.assertEqual(code, 200)
        self.assertEqual(health["isolation_mode"], "read_only_in_memory")

        code, scenarios = http_json(f"{self.base_url}/api/simulator/scenarios")
        self.assertEqual(code, 200)
        self.assertEqual(len(scenarios), 4)

        # Network-wide simulation on medicine 1
        code, sim = http_json(
            f"{self.base_url}/api/simulator/run",
            method="POST",
            payload={
                "scenario_id": "disease_outbreak",
                "medicine_id": 1,
                "demand_increase_pct": 120,
                "crisis_duration_days": 14,
                "supply_disruption": "none",
            },
        )
        self.assertEqual(code, 200)
        self.assertTrue(sim["is_simulated_outcome"])
        self.assertFalse(sim["database_mutated"])
        self.assertEqual(len(sim["workflow_steps"]), 6)
        self.assertGreater(len(sim["projection_timeline"]), 0)

        # Analytics overview
        code, analytics = http_json(f"{self.base_url}/api/analytics/overview")
        self.assertEqual(code, 200)
        self.assertGreater(len(analytics["inventory_health_by_category"]), 0)
        self.assertGreater(len(analytics["facility_comparisons"]), 0)
        self.assertEqual(len(analytics["stockout_risk_distribution"]), 4)


if __name__ == "__main__":
    unittest.main()
