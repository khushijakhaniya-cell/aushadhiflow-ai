"""
Unit and API integration tests for Phase 7 Smart Medicine Redistribution.

Run from backend directory:
    python -m unittest tests/test_redistribution.py -v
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
from models.inventory import Inventory  # noqa: E402
from models.medicine import Medicine  # noqa: E402
from services.redistribution_service import RedistributionService  # noqa: E402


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


class RedistributionMatchingTests(unittest.TestCase):
    """Tests donor surplus, minimum stock preservation, FEFO selection, and expired exclusion."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "red_unit.db"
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

    def test_matching_preserves_donor_minimum_and_excludes_expired_batches(self) -> None:
        ref_date = date(2026, 12, 9)

        with self.Session() as db:
            receiver = HealthcareFacility(
                facility_name="Receiver Clinic",
                facility_type="Community Clinic",
                location="Satara",
                contact_info="recv@test.org",
            )
            donor_expired_only = HealthcareFacility(
                facility_name="Donor Expired Only",
                facility_type="Regional Depot",
                location="Thane",
                contact_info="exp@test.org",
            )
            donor_valid = HealthcareFacility(
                facility_name="Donor Valid Depot",
                facility_type="Regional Depot",
                location="Mumbai",
                contact_info="valid@test.org",
            )
            db.add_all([receiver, donor_expired_only, donor_valid])
            db.flush()

            med_matched = Medicine(
                medicine_name="Amoxicillin 500mg",
                generic_name="Amoxicillin",
                category="Antibiotics",
                unit="strip",
                minimum_stock_level=100,
            )
            med_unmatched = Medicine(
                medicine_name="Rare Antitoxin",
                generic_name="Antitoxin",
                category="IV Fluids & Emergency",
                unit="vial",
                minimum_stock_level=50,
            )
            db.add_all([med_matched, med_unmatched])
            db.flush()

            # Receiver critical shortage (20 vs min 100 -> need 80)
            db.add(
                Inventory(
                    facility_id=receiver.facility_id,
                    medicine_id=med_matched.medicine_id,
                    available_quantity=20,
                    reserved_quantity=0,
                )
            )
            # Receiver critical shortage for unmatched medicine (5 vs min 50)
            db.add(
                Inventory(
                    facility_id=receiver.facility_id,
                    medicine_id=med_unmatched.medicine_id,
                    available_quantity=5,
                    reserved_quantity=0,
                )
            )
            # Donor 1 has high inventory, but its ONLY batch is expired -> MUST BE EXCLUDED
            db.add(
                Inventory(
                    facility_id=donor_expired_only.facility_id,
                    medicine_id=med_matched.medicine_id,
                    available_quantity=300,
                    reserved_quantity=0,
                )
            )
            db.add(
                MedicineBatch(
                    facility_id=donor_expired_only.facility_id,
                    medicine_id=med_matched.medicine_id,
                    batch_number="OLD-EXP",
                    quantity=300,
                    manufacturing_date=ref_date - timedelta(days=400),
                    expiry_date=ref_date - timedelta(days=5),
                )
            )
            # Donor 2 has 160 available (min=100 -> safe surplus = 60), plus 2 batches (1 expired, 2 valid FEFO)
            db.add(
                Inventory(
                    facility_id=donor_valid.facility_id,
                    medicine_id=med_matched.medicine_id,
                    available_quantity=160,
                    reserved_quantity=0,
                )
            )
            db.add_all(
                [
                    MedicineBatch(
                        facility_id=donor_valid.facility_id,
                        medicine_id=med_matched.medicine_id,
                        batch_number="V-EXP",
                        quantity=50,
                        manufacturing_date=ref_date - timedelta(days=400),
                        expiry_date=ref_date - timedelta(days=2),
                    ),
                    MedicineBatch(
                        facility_id=donor_valid.facility_id,
                        medicine_id=med_matched.medicine_id,
                        batch_number="V-FEFO-1",
                        quantity=80,
                        manufacturing_date=ref_date - timedelta(days=200),
                        expiry_date=ref_date + timedelta(days=25),
                    ),
                    MedicineBatch(
                        facility_id=donor_valid.facility_id,
                        medicine_id=med_matched.medicine_id,
                        batch_number="V-FEFO-2",
                        quantity=80,
                        manufacturing_date=ref_date - timedelta(days=100),
                        expiry_date=ref_date + timedelta(days=120),
                    ),
                ]
            )
            db.commit()

            res = RedistributionService.get_recommendations(db=db, reference_date=ref_date)
            self.assertEqual(len(res.recommendations), 1)
            self.assertEqual(len(res.unmatched_shortages), 1)

            match = res.recommendations[0]
            self.assertEqual(match.donor_facility_id, donor_valid.facility_id)
            self.assertEqual(match.donor_available_surplus, 60)
            self.assertEqual(match.recommended_transfer_quantity, 60)
            self.assertEqual(match.donor_stock_after_transfer, 100)  # preserves min 100!
            self.assertEqual(match.receiver_stock_after_transfer, 80)
            self.assertEqual(match.fefo_batch_number, "V-FEFO-1")
            self.assertEqual(match.fefo_days_remaining, 25)

            unmatched = res.unmatched_shortages[0]
            self.assertFalse(unmatched.has_safe_match)
            self.assertEqual(unmatched.medicine_name, "Rare Antitoxin")


class RedistributionWorkflowApiTests(unittest.TestCase):
    """Tests /api/redistribution workflow, atomic stock movement, and duplicate guards."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "red_api.db"
        cls.base_url = "http://127.0.0.1:8014"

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
                "8014",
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
            raise RuntimeError(f"Redistribution test server failed to start: {stderr.decode()}")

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

    def test_proposal_workflow_atomic_update_and_duplicate_prevention(self) -> None:
        code, rec_res = http_json(f"{self.base_url}/api/redistribution/recommendations")
        self.assertEqual(code, 200)
        self.assertGreater(len(rec_res["recommendations"]), 0)

        code, summary = http_json(f"{self.base_url}/api/redistribution/summary")
        self.assertEqual(code, 200)
        self.assertEqual(summary["total_records"], 3)

        # Find a recommendation without an existing active transfer, or create two fresh test facilities
        code, donor = http_json(
            f"{self.base_url}/api/facilities",
            method="POST",
            payload={
                "facility_name": "Donor Workflow Depot",
                "facility_type": "Regional Depot",
                "location": "Pune",
                "contact_info": "donor@wf.org",
            },
        )
        self.assertEqual(code, 201)
        code, receiver = http_json(
            f"{self.base_url}/api/facilities",
            method="POST",
            payload={
                "facility_name": "Receiver Workflow PHC",
                "facility_type": "Primary Health Center",
                "location": "Satara",
                "contact_info": "recv@wf.org",
            },
        )
        self.assertEqual(code, 201)
        code, med = http_json(
            f"{self.base_url}/api/medicines",
            method="POST",
            payload={
                "medicine_name": "Workflow Med 100mg",
                "generic_name": "WorkflowGen",
                "category": "Antibiotics",
                "unit": "vial",
                "minimum_stock_level": 50,
            },
        )
        self.assertEqual(code, 201)

        # Donor has 150 (safe surplus = 100), Receiver has 10
        code, _ = http_json(
            f"{self.base_url}/api/inventory",
            method="POST",
            payload={
                "facility_id": donor["facility_id"],
                "medicine_id": med["medicine_id"],
                "available_quantity": 150,
                "reserved_quantity": 0,
            },
        )
        self.assertEqual(code, 201)
        code, _ = http_json(
            f"{self.base_url}/api/inventory",
            method="POST",
            payload={
                "facility_id": receiver["facility_id"],
                "medicine_id": med["medicine_id"],
                "available_quantity": 10,
                "reserved_quantity": 0,
            },
        )
        self.assertEqual(code, 201)

        # Attempting proposal > safe surplus (120 > 100) must be rejected with 400
        code, _ = http_json(
            f"{self.base_url}/api/redistribution/proposals",
            method="POST",
            payload={
                "source_facility_id": donor["facility_id"],
                "destination_facility_id": receiver["facility_id"],
                "medicine_id": med["medicine_id"],
                "transfer_quantity": 120,
            },
        )
        self.assertEqual(code, 400)

        # Valid proposal (40 units)
        code, prop = http_json(
            f"{self.base_url}/api/redistribution/proposals",
            method="POST",
            payload={
                "source_facility_id": donor["facility_id"],
                "destination_facility_id": receiver["facility_id"],
                "medicine_id": med["medicine_id"],
                "transfer_quantity": 40,
            },
        )
        self.assertEqual(code, 201)
        self.assertEqual(prop["transfer_status"], "proposed")
        red_id = prop["redistribution_id"]

        # Duplicate active proposal rejected (409)
        code, _ = http_json(
            f"{self.base_url}/api/redistribution/proposals",
            method="POST",
            payload={
                "source_facility_id": donor["facility_id"],
                "destination_facility_id": receiver["facility_id"],
                "medicine_id": med["medicine_id"],
                "transfer_quantity": 20,
            },
        )
        self.assertEqual(code, 409)

        # Approve -> inventory must NOT change yet
        code, approved = http_json(
            f"{self.base_url}/api/redistribution/{red_id}/status",
            method="PUT",
            payload={"transfer_status": "approved"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(approved["transfer_status"], "approved")
        _, d_check = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={donor['facility_id']}&medicine_id={med['medicine_id']}"
        )
        self.assertEqual(d_check["available_quantity"], 150)

        # In Transit -> inventory still unchanged
        code, in_transit = http_json(
            f"{self.base_url}/api/redistribution/{red_id}/status",
            method="PUT",
            payload={"transfer_status": "in_transit"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(in_transit["transfer_status"], "in_transit")

        # Complete -> atomic deduction & addition
        code, completed = http_json(
            f"{self.base_url}/api/redistribution/{red_id}/status",
            method="PUT",
            payload={"transfer_status": "completed"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(completed["transfer_status"], "completed")

        _, d_after = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={donor['facility_id']}&medicine_id={med['medicine_id']}"
        )
        _, r_after = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={receiver['facility_id']}&medicine_id={med['medicine_id']}"
        )
        self.assertEqual(d_after["available_quantity"], 110)
        self.assertEqual(r_after["available_quantity"], 50)

        # Duplicate completion prevented (400) and quantities unchanged
        code, _ = http_json(
            f"{self.base_url}/api/redistribution/{red_id}/status",
            method="PUT",
            payload={"transfer_status": "completed"},
        )
        self.assertEqual(code, 400)

        # Invalid transition from completed -> cancelled prevented (400)
        code, _ = http_json(
            f"{self.base_url}/api/redistribution/{red_id}/status",
            method="PUT",
            payload={"transfer_status": "cancelled"},
        )
        self.assertEqual(code, 400)

        _, d_repeat = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={donor['facility_id']}&medicine_id={med['medicine_id']}"
        )
        self.assertEqual(d_repeat["available_quantity"], 110)


if __name__ == "__main__":
    unittest.main()
