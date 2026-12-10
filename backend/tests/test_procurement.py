"""
Unit and API integration tests for Phase 8 Procurement Planning & AI Insights.

Run from backend directory:
    python -m unittest tests/test_procurement.py -v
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
from models.procurement import ProcurementRecord  # noqa: E402
from models.supplier import Supplier  # noqa: E402
from services.procurement_service import ProcurementService  # noqa: E402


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


class ProcurementCalculationTests(unittest.TestCase):
    """Tests reorder sizing, redistribution offsets, pending orders, and supplier matching."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "proc_unit.db"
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

    def test_redistribution_aware_and_pending_order_reorder_math(self) -> None:
        ref_date = date(2026, 12, 9)

        with self.Session() as db:
            receiver = HealthcareFacility(
                facility_name="Shortage Hospital",
                facility_type="Tertiary Hospital",
                location="Pune",
                contact_info="short@test.org",
            )
            donor = HealthcareFacility(
                facility_name="Surplus Depot",
                facility_type="Regional Depot",
                location="Mumbai",
                contact_info="surplus@test.org",
            )
            sup = Supplier(
                supplier_name="Verified Pharma",
                contact_info="sup@test.org",
                location="Thane",
            )
            db.add_all([receiver, donor, sup])
            db.flush()

            med = Medicine(
                medicine_name="Ceftriaxone 1g",
                generic_name="Ceftriaxone",
                category="Antibiotics",
                unit="vial",
                minimum_stock_level=100,
            )
            db.add(med)
            db.flush()

            # Receiver has 50 available; Donor has 160 (safe surplus = 60)
            db.add_all(
                [
                    Inventory(
                        facility_id=receiver.facility_id,
                        medicine_id=med.medicine_id,
                        available_quantity=50,
                        reserved_quantity=0,
                    ),
                    Inventory(
                        facility_id=donor.facility_id,
                        medicine_id=med.medicine_id,
                        available_quantity=160,
                        reserved_quantity=0,
                    ),
                ]
            )
            # 2 logs over 10 days (total=100 -> ADC=10/day).
            # 30-day target = max(100, 10*30) = 300; gross_shortfall = 300 - 50 = 250.
            db.add_all(
                [
                    StockConsumptionHistory(
                        facility_id=receiver.facility_id,
                        medicine_id=med.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date - timedelta(days=9),
                    ),
                    StockConsumptionHistory(
                        facility_id=receiver.facility_id,
                        medicine_id=med.medicine_id,
                        consumed_quantity=50,
                        consumption_date=ref_date,
                    ),
                ]
            )
            # Existing ordered incoming PO for 70 units -> pending_order_quantity = 70
            # Plus historical delivered PO from Verified Pharma -> supplier match!
            db.add_all(
                [
                    ProcurementRecord(
                        facility_id=receiver.facility_id,
                        medicine_id=med.medicine_id,
                        supplier_id=sup.supplier_id,
                        ordered_quantity=70,
                        order_status="ordered",
                        order_date=ref_date - timedelta(days=2),
                        expected_delivery_date=ref_date + timedelta(days=3),
                    ),
                    ProcurementRecord(
                        facility_id=receiver.facility_id,
                        medicine_id=med.medicine_id,
                        supplier_id=sup.supplier_id,
                        ordered_quantity=40,
                        order_status="delivered",
                        order_date=ref_date - timedelta(days=20),
                        expected_delivery_date=ref_date - timedelta(days=15),
                    ),
                ]
            )
            db.commit()

            res = ProcurementService.get_recommendations(
                db=db,
                facility_id=receiver.facility_id,
                coverage_days=30,
                reference_date=ref_date,
            )
            self.assertEqual(len(res.recommendations), 1)
            rec = res.recommendations[0]
            self.assertEqual(rec.target_stock_level, 300)
            self.assertEqual(rec.gross_shortfall_quantity, 250)
            self.assertEqual(rec.redistribution_offset_quantity, 60)
            self.assertEqual(rec.pending_order_quantity, 70)
            # Net = 250 - 60 - 70 = 120
            self.assertEqual(rec.recommended_reorder_quantity, 120)
            self.assertEqual(rec.priority, "Critical")  # DOR = 50 / 10 = 5.0 days!
            self.assertEqual(rec.matched_supplier_id, sup.supplier_id)
            self.assertFalse(rec.price_data_available)
            self.assertIsNone(rec.estimated_cost)


class ProcurementWorkflowApiTests(unittest.TestCase):
    """Tests /api/procurement recommendations, insights, partial/full receipts, and duplicate protection."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "proc_api.db"
        cls.base_url = "http://127.0.0.1:8016"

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
                "8016",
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
            raise RuntimeError(f"Procurement test server failed to start: {stderr.decode()}")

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

    def test_procurement_endpoints_workflow_and_partial_receipt(self) -> None:
        code, rec_res = http_json(f"{self.base_url}/api/procurement/recommendations")
        self.assertEqual(code, 200)
        self.assertGreater(len(rec_res["recommendations"]), 0)
        self.assertEqual(len(rec_res["suppliers"]), 4)
        self.assertFalse(rec_res["summary"]["price_data_available"])

        code, summary = http_json(f"{self.base_url}/api/procurement/summary")
        self.assertEqual(code, 200)
        self.assertEqual(summary["total_orders"], 4)

        code, insights = http_json(f"{self.base_url}/api/procurement/insights")
        self.assertEqual(code, 200)
        self.assertGreaterEqual(len(insights["insights"]), 4)
        self.assertIn("deterministic", insights["methodology_disclaimer"].lower())

        # Create clean test facility, medicine, and supplier
        code, fac = http_json(
            f"{self.base_url}/api/facilities",
            method="POST",
            payload={
                "facility_name": "Procurement Test Clinic",
                "facility_type": "Community Clinic",
                "location": "Pune",
                "contact_info": "proc@test.org",
            },
        )
        self.assertEqual(code, 201)
        code, med = http_json(
            f"{self.base_url}/api/medicines",
            method="POST",
            payload={
                "medicine_name": "Procurement Test Med",
                "generic_name": "ProcGen",
                "category": "Analgesics",
                "unit": "strip",
                "minimum_stock_level": 50,
            },
        )
        self.assertEqual(code, 201)
        code, sup = http_json(
            f"{self.base_url}/api/suppliers",
            method="POST",
            payload={
                "supplier_name": "Proc Test Supplier",
                "contact_info": "sup@proc.org",
                "location": "Mumbai",
            },
        )
        self.assertEqual(code, 201)

        today = date.today()
        # Create draft order for 100 units
        code, order = http_json(
            f"{self.base_url}/api/procurement/orders",
            method="POST",
            payload={
                "facility_id": fac["facility_id"],
                "medicine_id": med["medicine_id"],
                "supplier_id": sup["supplier_id"],
                "ordered_quantity": 100,
                "order_status": "draft",
                "order_date": today.isoformat(),
                "expected_delivery_date": (today + timedelta(days=5)).isoformat(),
            },
        )
        self.assertEqual(code, 201)
        po_id = order["procurement_id"]

        # Duplicate active order prevented (409)
        code, _ = http_json(
            f"{self.base_url}/api/procurement/orders",
            method="POST",
            payload={
                "facility_id": fac["facility_id"],
                "medicine_id": med["medicine_id"],
                "supplier_id": sup["supplier_id"],
                "ordered_quantity": 50,
                "order_status": "ordered",
                "expected_delivery_date": (today + timedelta(days=4)).isoformat(),
            },
        )
        self.assertEqual(code, 409)

        # Transition draft -> ordered (inventory still 0)
        code, ordered = http_json(
            f"{self.base_url}/api/procurement/{po_id}/status",
            method="PUT",
            payload={"order_status": "ordered"},
        )
        self.assertEqual(code, 200)
        _, inv_chk = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={fac['facility_id']}&medicine_id={med['medicine_id']}"
        )
        self.assertEqual(inv_chk["available_quantity"], 0)

        # Partially receive 40 units -> inventory becomes 40, remaining becomes 60
        code, part = http_json(
            f"{self.base_url}/api/procurement/{po_id}/status",
            method="PUT",
            payload={"order_status": "partially_received", "received_quantity": 40},
        )
        self.assertEqual(code, 200)
        self.assertEqual(part["received_quantity_total"], 40)
        self.assertEqual(part["remaining_quantity"], 60)

        _, inv_part = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={fac['facility_id']}&medicine_id={med['medicine_id']}"
        )
        self.assertEqual(inv_part["available_quantity"], 40)

        # Finalize as received -> credits ONLY remaining 60 units (total 100!)
        code, done = http_json(
            f"{self.base_url}/api/procurement/{po_id}/status",
            method="PUT",
            payload={"order_status": "received"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(done["received_quantity_total"], 100)
        self.assertEqual(done["remaining_quantity"], 0)

        _, inv_done = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={fac['facility_id']}&medicine_id={med['medicine_id']}"
        )
        self.assertEqual(inv_done["available_quantity"], 100)

        # Duplicate receipt / terminal transition prevented (400)
        code, _ = http_json(
            f"{self.base_url}/api/procurement/{po_id}/status",
            method="PUT",
            payload={"order_status": "received"},
        )
        self.assertEqual(code, 400)


if __name__ == "__main__":
    unittest.main()
