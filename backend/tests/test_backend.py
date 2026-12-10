"""
Comprehensive backend database, business logic, seeding, and API CRUD tests.

Run from backend directory:
    python -m unittest tests/test_backend.py -v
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

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database.connection import Base  # noqa: E402
from database.seed import seed_database  # noqa: E402
import models  # noqa: F401, E402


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


class DatabaseSchemaAndSeedTests(unittest.TestCase):
    """Tests SQLAlchemy tables, constraints, SQLite FKs, and idempotent seeding."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "unit_schema.db"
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

    def test_all_tables_and_constraints_exist(self) -> None:
        inspector = inspect(self.engine)
        tables = set(inspector.get_table_names())
        expected = {
            "platform_metadata",
            "healthcare_facilities",
            "medicines",
            "inventory",
            "medicine_batches",
            "suppliers",
            "procurement_records",
            "stock_consumption_history",
            "redistribution_records",
        }
        self.assertTrue(expected.issubset(tables))

    def test_foreign_keys_and_non_negative_constraints_enforced(self) -> None:
        with self.Session() as db:
            with self.assertRaises(IntegrityError):
                db.execute(
                    text(
                        "INSERT INTO inventory (facility_id, medicine_id, available_quantity, reserved_quantity, last_updated) "
                        "VALUES (9999, 9999, 10, 0, CURRENT_TIMESTAMP)"
                    )
                )
                db.commit()
            db.rollback()

            db.execute(
                text(
                    "INSERT INTO healthcare_facilities (facility_name, facility_type, location, contact_info) "
                    "VALUES ('Constraint Hospital', 'Hospital', 'Pune', 'test@demo.org')"
                )
            )
            db.execute(
                text(
                    "INSERT INTO medicines (medicine_name, generic_name, category, unit, minimum_stock_level) "
                    "VALUES ('TestMed', 'TestGen', 'Antibiotics', 'strip', 10)"
                )
            )
            db.commit()

            with self.assertRaises(IntegrityError):
                db.execute(
                    text(
                        "INSERT INTO inventory (facility_id, medicine_id, available_quantity, reserved_quantity, last_updated) "
                        "VALUES (1, 1, -5, 0, CURRENT_TIMESTAMP)"
                    )
                )
                db.commit()
            db.rollback()

    def test_seed_database_is_idempotent(self) -> None:
        with self.Session() as db:
            first_counts = seed_database(db)
            self.assertGreaterEqual(first_counts["facilities"], 5)
            self.assertGreaterEqual(first_counts["medicines"], 15)
            self.assertGreater(first_counts["inventory"], 0)
            self.assertGreater(first_counts["batches"], 0)
            self.assertGreater(first_counts["suppliers"], 0)
            self.assertGreater(first_counts["procurement"], 0)
            self.assertGreater(first_counts["consumption"], 0)
            self.assertGreater(first_counts["redistribution"], 0)

            second_counts = seed_database(db)
            for key, count in second_counts.items():
                self.assertEqual(count, 0, f"Expected 0 duplicate inserts for {key}")


class FastApiEndToEndTests(unittest.TestCase):
    """Spins up FastAPI against an isolated SQLite DB and verifies all CRUD & business rules."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "api_e2e.db"
        cls.base_url = "http://127.0.0.1:8011"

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
                "8011",
            ],
            cwd=str(BACKEND_DIR),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

        ready = False
        for _ in range(30):
            try:
                status_code, _ = http_json(f"{cls.base_url}/api/health")
                if status_code == 200:
                    ready = True
                    break
            except Exception:
                time.sleep(0.3)

        if not ready:
            cls.proc.kill()
            _, stderr = cls.proc.communicate(timeout=3)
            raise RuntimeError(f"Test FastAPI server failed to start: {stderr.decode()}")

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

    def test_full_crud_and_business_logic_flow(self) -> None:
        # 1. Create two facilities
        code, src_fac = http_json(
            f"{self.base_url}/api/facilities",
            method="POST",
            payload={
                "facility_name": "Central Depot Test",
                "facility_type": "Regional Depot",
                "location": "Mumbai",
                "contact_info": "depot@test.org",
            },
        )
        self.assertEqual(code, 201)
        src_id = src_fac["facility_id"]

        code, dst_fac = http_json(
            f"{self.base_url}/api/facilities",
            method="POST",
            payload={
                "facility_name": "Clinic South Test",
                "facility_type": "Community Clinic",
                "location": "Pune",
                "contact_info": "clinic@test.org",
            },
        )
        self.assertEqual(code, 201)
        dst_id = dst_fac["facility_id"]

        # Duplicate facility rejected
        code, _ = http_json(
            f"{self.base_url}/api/facilities",
            method="POST",
            payload={
                "facility_name": "Central Depot Test",
                "facility_type": "Regional Depot",
                "location": "Mumbai",
                "contact_info": "depot@test.org",
            },
        )
        self.assertEqual(code, 409)

        # 2. Create medicine + supplier
        code, med = http_json(
            f"{self.base_url}/api/medicines",
            method="POST",
            payload={
                "medicine_name": "Amoxicillin 500mg Test",
                "generic_name": "Amoxicillin",
                "category": "Antibiotics",
                "unit": "strip",
                "minimum_stock_level": 40,
            },
        )
        self.assertEqual(code, 201)
        med_id = med["medicine_id"]

        code, sup = http_json(
            f"{self.base_url}/api/suppliers",
            method="POST",
            payload={
                "supplier_name": "Test Pharma Supply",
                "contact_info": "orders@testpharma.org",
                "location": "Thane",
            },
        )
        self.assertEqual(code, 201)
        sup_id = sup["supplier_id"]

        # 3. Inventory CRUD + negative validation + FK check
        code, _ = http_json(
            f"{self.base_url}/api/inventory",
            method="POST",
            payload={
                "facility_id": src_id,
                "medicine_id": med_id,
                "available_quantity": -10,
                "reserved_quantity": 0,
            },
        )
        self.assertEqual(code, 422)

        code, _ = http_json(
            f"{self.base_url}/api/inventory",
            method="POST",
            payload={
                "facility_id": 99999,
                "medicine_id": med_id,
                "available_quantity": 20,
                "reserved_quantity": 0,
            },
        )
        self.assertEqual(code, 404)

        code, inv = http_json(
            f"{self.base_url}/api/inventory",
            method="POST",
            payload={
                "facility_id": src_id,
                "medicine_id": med_id,
                "available_quantity": 100,
                "reserved_quantity": 10,
            },
        )
        self.assertEqual(code, 201)
        inv_id = inv["inventory_id"]

        # Duplicate inventory rejected
        code, _ = http_json(
            f"{self.base_url}/api/inventory",
            method="POST",
            payload={
                "facility_id": src_id,
                "medicine_id": med_id,
                "available_quantity": 50,
                "reserved_quantity": 0,
            },
        )
        self.assertEqual(code, 409)

        # Check availability & facility summary
        code, check = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={src_id}&medicine_id={med_id}"
        )
        self.assertEqual(code, 200)
        self.assertTrue(check["exists"])
        self.assertEqual(check["available_quantity"], 100)

        code, summary = http_json(f"{self.base_url}/api/facilities/{src_id}/stock-summary")
        self.assertEqual(code, 200)
        self.assertEqual(summary["total_stock_quantity"], 110)

        # 4. Medicine Batch CRUD + invalid dates + expiry-info
        today = date.today()
        code, _ = http_json(
            f"{self.base_url}/api/batches",
            method="POST",
            payload={
                "facility_id": src_id,
                "medicine_id": med_id,
                "batch_number": "BAD-DATE-1",
                "quantity": 20,
                "manufacturing_date": today.isoformat(),
                "expiry_date": (today - timedelta(days=1)).isoformat(),
            },
        )
        self.assertEqual(code, 422)

        code, batch = http_json(
            f"{self.base_url}/api/batches",
            method="POST",
            payload={
                "facility_id": src_id,
                "medicine_id": med_id,
                "batch_number": "TEST-BATCH-01",
                "quantity": 100,
                "manufacturing_date": (today - timedelta(days=90)).isoformat(),
                "expiry_date": (today + timedelta(days=20)).isoformat(),
            },
        )
        self.assertEqual(code, 201)
        batch_id = batch["batch_id"]

        code, expiry_list = http_json(
            f"{self.base_url}/api/batches/expiry-info?within_days=30&facility_id={src_id}"
        )
        self.assertEqual(code, 200)
        self.assertEqual(len(expiry_list), 1)
        self.assertEqual(expiry_list[0]["expiry_status"], "critical")

        # 5. Consumption deducts inventory and rejects over-consumption
        code, _ = http_json(
            f"{self.base_url}/api/consumption",
            method="POST",
            payload={
                "facility_id": src_id,
                "medicine_id": med_id,
                "consumed_quantity": 500,
                "consumption_date": today.isoformat(),
            },
        )
        self.assertEqual(code, 400)

        code, cons = http_json(
            f"{self.base_url}/api/consumption",
            method="POST",
            payload={
                "facility_id": src_id,
                "medicine_id": med_id,
                "consumed_quantity": 25,
                "consumption_date": today.isoformat(),
            },
        )
        self.assertEqual(code, 201)
        cons_id = cons["consumption_id"]

        _, updated_inv = http_json(f"{self.base_url}/api/inventory/{inv_id}")
        self.assertEqual(updated_inv["available_quantity"], 75)

        # 6. Redistribution rejects self-transfer and over-transfer; completion moves stock
        code, _ = http_json(
            f"{self.base_url}/api/redistribution",
            method="POST",
            payload={
                "source_facility_id": src_id,
                "destination_facility_id": src_id,
                "medicine_id": med_id,
                "transfer_quantity": 10,
                "transfer_status": "pending",
            },
        )
        self.assertEqual(code, 422)

        code, _ = http_json(
            f"{self.base_url}/api/redistribution",
            method="POST",
            payload={
                "source_facility_id": src_id,
                "destination_facility_id": dst_id,
                "medicine_id": med_id,
                "transfer_quantity": 200,
                "transfer_status": "pending",
            },
        )
        self.assertEqual(code, 400)

        code, red = http_json(
            f"{self.base_url}/api/redistribution",
            method="POST",
            payload={
                "source_facility_id": src_id,
                "destination_facility_id": dst_id,
                "medicine_id": med_id,
                "transfer_quantity": 30,
                "transfer_status": "pending",
            },
        )
        self.assertEqual(code, 201)
        red_id = red["redistribution_id"]

        code, red_done = http_json(
            f"{self.base_url}/api/redistribution/{red_id}",
            method="PUT",
            payload={"transfer_status": "completed"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(red_done["transfer_status"], "completed")

        _, src_check = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={src_id}&medicine_id={med_id}"
        )
        _, dst_check = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={dst_id}&medicine_id={med_id}"
        )
        self.assertEqual(src_check["available_quantity"], 45)
        self.assertEqual(dst_check["available_quantity"], 30)

        # 7. Procurement delivery credits destination inventory
        code, proc = http_json(
            f"{self.base_url}/api/procurement",
            method="POST",
            payload={
                "facility_id": dst_id,
                "medicine_id": med_id,
                "supplier_id": sup_id,
                "ordered_quantity": 50,
                "order_status": "pending",
                "order_date": today.isoformat(),
                "expected_delivery_date": (today + timedelta(days=3)).isoformat(),
            },
        )
        self.assertEqual(code, 201)
        proc_id = proc["procurement_id"]

        code, proc_deliv = http_json(
            f"{self.base_url}/api/procurement/{proc_id}",
            method="PUT",
            payload={"order_status": "delivered"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(proc_deliv["order_status"], "delivered")

        _, dst_after_proc = http_json(
            f"{self.base_url}/api/inventory/check?facility_id={dst_id}&medicine_id={med_id}"
        )
        self.assertEqual(dst_after_proc["available_quantity"], 80)

        # 8. Delete operations & update checks
        code, _ = http_json(f"{self.base_url}/api/batches/{batch_id}", method="DELETE")
        self.assertEqual(code, 204)
        code, _ = http_json(f"{self.base_url}/api/consumption/{cons_id}", method="DELETE")
        self.assertEqual(code, 204)
        code, _ = http_json(f"{self.base_url}/api/redistribution/{red_id}", method="DELETE")
        self.assertEqual(code, 204)
        code, _ = http_json(f"{self.base_url}/api/procurement/{proc_id}", method="DELETE")
        self.assertEqual(code, 204)
        code, _ = http_json(f"{self.base_url}/api/suppliers/{sup_id}", method="DELETE")
        self.assertEqual(code, 204)
        code, _ = http_json(f"{self.base_url}/api/facilities/{dst_id}", method="DELETE")
        self.assertEqual(code, 204)
        code, _ = http_json(f"{self.base_url}/api/facilities/{src_id}", method="DELETE")
        self.assertEqual(code, 204)
        code, _ = http_json(f"{self.base_url}/api/medicines/{med_id}", method="DELETE")
        self.assertEqual(code, 204)


if __name__ == "__main__":
    unittest.main()
