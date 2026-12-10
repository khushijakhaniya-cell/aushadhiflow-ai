"""
Idempotent SIMULATED demo dataset seeder for AushadhiFlow AI.

NOTICE: All records created by this script are SIMULATED demonstration data for
development and hackathon showcase purposes. They do NOT represent real hospital,
patient, supplier, or clinical inventory records.

Usage:
    python -m database.seed
"""

from datetime import date, timedelta
from typing import Dict, Tuple
from sqlalchemy import select
from sqlalchemy.orm import Session

from database.connection import SessionLocal, init_db
from models.batch import MedicineBatch
from models.consumption import StockConsumptionHistory
from models.facility import HealthcareFacility
from models.inventory import Inventory
from models.medicine import Medicine
from models.procurement import ProcurementRecord
from models.redistribution import RedistributionRecord
from models.supplier import Supplier
from models.system import PlatformMetadata

SIMULATED_FACILITIES = [
    {
        "facility_name": "District Civil Hospital, Pune (Demo)",
        "facility_type": "Tertiary Hospital",
        "location": "Pune Central, MH",
        "contact_info": "pharmacy-pune@demo.aushadhiflow.org | +91-20-5550-0101",
    },
    {
        "facility_name": "Metro Care Clinic, Thane (Demo)",
        "facility_type": "Community Clinic",
        "location": "Thane West, MH",
        "contact_info": "store-thane@demo.aushadhiflow.org | +91-22-5550-0102",
    },
    {
        "facility_name": "Regional Cold-Chain Depot (Demo)",
        "facility_type": "Regional Depot",
        "location": "Navi Mumbai, MH",
        "contact_info": "depot-nm@demo.aushadhiflow.org | +91-22-5550-0103",
    },
    {
        "facility_name": "PHC Satara North (Demo)",
        "facility_type": "Primary Health Center",
        "location": "Satara District, MH",
        "contact_info": "phc-satara@demo.aushadhiflow.org | +91-2162-550-104",
    },
    {
        "facility_name": "St. Jude Community Care (Demo)",
        "facility_type": "Community Clinic",
        "location": "Nashik Road, MH",
        "contact_info": "care-nashik@demo.aushadhiflow.org | +91-253-5550-105",
    },
    {
        "facility_name": "Rural Health Block B (Demo)",
        "facility_type": "Primary Health Center",
        "location": "Wardha Block, MH",
        "contact_info": "blockb-wardha@demo.aushadhiflow.org | +91-7152-550-106",
    },
]

SIMULATED_MEDICINES = [
    ("Ceftriaxone 1g IV", "Ceftriaxone Sodium", "Antibiotics", "vial", 180),
    ("Azithromycin 500mg", "Azithromycin", "Antibiotics", "strip", 150),
    ("Amoxicillin 500mg", "Amoxicillin Trihydrate", "Antibiotics", "strip", 200),
    ("Insulin Glargine 100 IU/mL", "Insulin Glargine", "Insulin & Diabetes", "pen", 90),
    ("Metformin 500mg", "Metformin Hydrochloride", "Insulin & Diabetes", "strip", 250),
    ("Amlodipine 5mg", "Amlodipine Besylate", "Cardiovascular", "strip", 220),
    ("Atorvastatin 20mg", "Atorvastatin Calcium", "Cardiovascular", "strip", 180),
    ("Clopidogrel 75mg", "Clopidogrel Bisulfate", "Cardiovascular", "strip", 120),
    ("BCG Freeze-Dried Vaccine", "Bacillus Calmette-Guerin", "Vaccines & Cold Chain", "vial", 80),
    ("Hepatitis B Vaccine", "Recombinant HBsAg", "Vaccines & Cold Chain", "vial", 100),
    ("Paracetamol 500mg", "Acetaminophen", "Analgesics", "strip", 350),
    ("Ibuprofen 400mg", "Ibuprofen", "Analgesics", "strip", 240),
    ("Ringer Lactate 500mL", "Compound Sodium Lactate", "IV Fluids & Emergency", "bottle", 200),
    ("Normal Saline 0.9% 500mL", "Sodium Chloride", "IV Fluids & Emergency", "bottle", 260),
    ("Epinephrine 1mg/mL", "Adrenaline Bitartrate", "IV Fluids & Emergency", "ampoule", 75),
    ("ORS & Pediatric Zinc Co-Pack", "Oral Rehydration Salts + Zinc", "IV Fluids & Emergency", "kit", 160),
]

SIMULATED_SUPPLIERS = [
    {
        "supplier_name": "MedBridge Pharma Distributors (Demo)",
        "contact_info": "orders@medbridge-demo.example | +91-22-5550-8801",
        "location": "Mumbai, MH",
    },
    {
        "supplier_name": "Sahyadri Cold-Chain Logistics (Demo)",
        "contact_info": "coldchain@sahyadri-demo.example | +91-20-5550-8802",
        "location": "Pune, MH",
    },
    {
        "supplier_name": "Arogya Generics Wholesale (Demo)",
        "contact_info": "supply@arogya-demo.example | +91-712-5550-8803",
        "location": "Nagpur, MH",
    },
    {
        "supplier_name": "Deccan Essential Meds Co. (Demo)",
        "contact_info": "dispatch@deccanmeds-demo.example | +91-253-5550-8804",
        "location": "Nashik, MH",
    },
]


def seed_database(db: Session) -> Dict[str, int]:
    """
    Seed SIMULATED healthcare supply-chain records idempotently.

    Returns a summary dictionary of inserted counts per entity.
    """
    today = date.today()
    counts: Dict[str, int] = {
        "facilities": 0,
        "medicines": 0,
        "suppliers": 0,
        "inventory": 0,
        "batches": 0,
        "procurement": 0,
        "consumption": 0,
        "redistribution": 0,
    }

    # Mark database metadata as simulated demo data
    meta = db.scalar(
        select(PlatformMetadata).where(PlatformMetadata.key == "demo_dataset_mode")
    )
    if meta is None:
        db.add(PlatformMetadata(key="demo_dataset_mode", value="SIMULATED_DEMO_DATA"))
    else:
        meta.value = "SIMULATED_DEMO_DATA"

    # 1. Facilities
    facility_map: Dict[str, HealthcareFacility] = {}
    for item in SIMULATED_FACILITIES:
        existing = db.scalar(
            select(HealthcareFacility).where(
                HealthcareFacility.facility_name == item["facility_name"],
                HealthcareFacility.location == item["location"],
            )
        )
        if existing is None:
            existing = HealthcareFacility(**item)
            db.add(existing)
            db.flush()
            counts["facilities"] += 1
        facility_map[item["facility_name"]] = existing

    # 2. Medicines
    medicine_map: Dict[str, Medicine] = {}
    for name, generic, category, unit, min_stock in SIMULATED_MEDICINES:
        existing = db.scalar(
            select(Medicine).where(
                Medicine.medicine_name == name,
                Medicine.generic_name == generic,
                Medicine.unit == unit,
            )
        )
        if existing is None:
            existing = Medicine(
                medicine_name=name,
                generic_name=generic,
                category=category,
                unit=unit,
                minimum_stock_level=min_stock,
            )
            db.add(existing)
            db.flush()
            counts["medicines"] += 1
        medicine_map[name] = existing

    # 3. Suppliers
    supplier_map: Dict[str, Supplier] = {}
    for sup in SIMULATED_SUPPLIERS:
        existing = db.scalar(
            select(Supplier).where(Supplier.supplier_name == sup["supplier_name"])
        )
        if existing is None:
            existing = Supplier(**sup)
            db.add(existing)
            db.flush()
            counts["suppliers"] += 1
        supplier_map[sup["supplier_name"]] = existing

    f_pune = facility_map["District Civil Hospital, Pune (Demo)"]
    f_thane = facility_map["Metro Care Clinic, Thane (Demo)"]
    f_depot = facility_map["Regional Cold-Chain Depot (Demo)"]
    f_satara = facility_map["PHC Satara North (Demo)"]
    f_nashik = facility_map["St. Jude Community Care (Demo)"]
    f_wardha = facility_map["Rural Health Block B (Demo)"]

    # 4. Inventory records (facility, medicine, available_qty, reserved_qty)
    inventory_specs: list[Tuple[HealthcareFacility, Medicine, int, int]] = [
        (f_pune, medicine_map["Ceftriaxone 1g IV"], 140, 20),  # Low stock (< 180)
        (f_pune, medicine_map["Ringer Lactate 500mL"], 310, 30),
        (f_pune, medicine_map["Insulin Glargine 100 IU/mL"], 65, 10),  # Low stock (< 90)
        (f_pune, medicine_map["Epinephrine 1mg/mL"], 95, 15),
        (f_pune, medicine_map["Paracetamol 500mg"], 520, 40),
        (f_thane, medicine_map["Azithromycin 500mg"], 420, 0),  # Surplus for redistribution
        (f_thane, medicine_map["Amlodipine 5mg"], 340, 20),
        (f_thane, medicine_map["Metformin 500mg"], 410, 25),
        (f_depot, medicine_map["Ceftriaxone 1g IV"], 920, 60),  # Surplus
        (f_depot, medicine_map["Insulin Glargine 100 IU/mL"], 480, 40),
        (f_depot, medicine_map["BCG Freeze-Dried Vaccine"], 310, 20),
        (f_depot, medicine_map["Hepatitis B Vaccine"], 360, 25),
        (f_depot, medicine_map["Amoxicillin 500mg"], 780, 50),
        (f_depot, medicine_map["Normal Saline 0.9% 500mL"], 840, 40),
        (f_satara, medicine_map["Amoxicillin 500mg"], 95, 10),  # Low stock (< 200)
        (f_satara, medicine_map["ORS & Pediatric Zinc Co-Pack"], 70, 15),  # Low stock (< 160)
        (f_satara, medicine_map["Paracetamol 500mg"], 190, 10),  # Low stock (< 350)
        (f_nashik, medicine_map["Atorvastatin 20mg"], 230, 15),
        (f_nashik, medicine_map["Clopidogrel 75mg"], 160, 10),
        (f_wardha, medicine_map["ORS & Pediatric Zinc Co-Pack"], 85, 10),  # Low stock (< 160)
        (f_wardha, medicine_map["Ibuprofen 400mg"], 280, 20),
    ]

    for fac, med, avail, reserved in inventory_specs:
        existing = db.scalar(
            select(Inventory).where(
                Inventory.facility_id == fac.facility_id,
                Inventory.medicine_id == med.medicine_id,
            )
        )
        if existing is None:
            db.add(
                Inventory(
                    facility_id=fac.facility_id,
                    medicine_id=med.medicine_id,
                    available_quantity=avail,
                    reserved_quantity=reserved,
                )
            )
            counts["inventory"] += 1

    # 5. Medicine Batches (varied manufacturing & expiry dates)
    batch_specs = [
        (f_thane, medicine_map["Azithromycin 500mg"], "AZ-409-DEMO", 420, -340, 19),
        (f_depot, medicine_map["Insulin Glargine 100 IU/mL"], "IG-882-DEMO", 180, -310, 46),
        (f_pune, medicine_map["Ceftriaxone 1g IV"], "CF-118-DEMO", 140, -180, 85),
        (f_depot, medicine_map["Ceftriaxone 1g IV"], "CF-220-DEMO", 780, -60, 240),
        (f_depot, medicine_map["BCG Freeze-Dried Vaccine"], "BCG-305-DEMO", 310, -90, 150),
        (f_satara, medicine_map["Paracetamol 500mg"], "PCM-701-DEMO", 190, -380, -5),  # Expired demo batch
        (f_nashik, medicine_map["Atorvastatin 20mg"], "ATV-512-DEMO", 230, -120, 210),
        (f_wardha, medicine_map["ORS & Pediatric Zinc Co-Pack"], "ORS-614-DEMO", 85, -150, 35),
    ]

    for fac, med, batch_num, qty, mfg_offset, exp_offset in batch_specs:
        existing = db.scalar(
            select(MedicineBatch).where(
                MedicineBatch.facility_id == fac.facility_id,
                MedicineBatch.medicine_id == med.medicine_id,
                MedicineBatch.batch_number == batch_num,
            )
        )
        if existing is None:
            db.add(
                MedicineBatch(
                    facility_id=fac.facility_id,
                    medicine_id=med.medicine_id,
                    batch_number=batch_num,
                    quantity=qty,
                    manufacturing_date=today + timedelta(days=mfg_offset),
                    expiry_date=today + timedelta(days=exp_offset),
                )
            )
            counts["batches"] += 1

    # 6. Suppliers -> Procurement Records
    s_medbridge = supplier_map["MedBridge Pharma Distributors (Demo)"]
    s_sahyadri = supplier_map["Sahyadri Cold-Chain Logistics (Demo)"]
    s_arogya = supplier_map["Arogya Generics Wholesale (Demo)"]
    s_deccan = supplier_map["Deccan Essential Meds Co. (Demo)"]

    procurement_specs = [
        (f_pune, medicine_map["Ceftriaxone 1g IV"], s_medbridge, 400, "approved", -3, 4),
        (f_pune, medicine_map["Ringer Lactate 500mL"], s_arogya, 1500, "pending", -1, 6),
        (f_depot, medicine_map["Insulin Glargine 100 IU/mL"], s_sahyadri, 300, "in_transit", -5, 2),
        (f_satara, medicine_map["ORS & Pediatric Zinc Co-Pack"], s_deccan, 250, "delivered", -12, -4),
    ]

    for fac, med, sup, qty, order_status, order_offset, eta_offset in procurement_specs:
        order_dt = today + timedelta(days=order_offset)
        eta_dt = today + timedelta(days=eta_offset)
        existing = db.scalar(
            select(ProcurementRecord).where(
                ProcurementRecord.facility_id == fac.facility_id,
                ProcurementRecord.medicine_id == med.medicine_id,
                ProcurementRecord.supplier_id == sup.supplier_id,
                ProcurementRecord.order_date == order_dt,
            )
        )
        if existing is None:
            db.add(
                ProcurementRecord(
                    facility_id=fac.facility_id,
                    medicine_id=med.medicine_id,
                    supplier_id=sup.supplier_id,
                    ordered_quantity=qty,
                    order_status=order_status,
                    order_date=order_dt,
                    expected_delivery_date=eta_dt,
                )
            )
            counts["procurement"] += 1

    # 7. Stock Consumption History
    consumption_specs = [
        (f_pune, medicine_map["Ceftriaxone 1g IV"], 42, -5),
        (f_pune, medicine_map["Ceftriaxone 1g IV"], 38, -2),
        (f_pune, medicine_map["Insulin Glargine 100 IU/mL"], 18, -3),
        (f_satara, medicine_map["ORS & Pediatric Zinc Co-Pack"], 35, -4),
        (f_wardha, medicine_map["ORS & Pediatric Zinc Co-Pack"], 48, -1),
        (f_thane, medicine_map["Amlodipine 5mg"], 55, -2),
        (f_nashik, medicine_map["Atorvastatin 20mg"], 29, -3),
        (f_depot, medicine_map["Normal Saline 0.9% 500mL"], 110, -1),
    ]

    for fac, med, qty, day_offset in consumption_specs:
        c_date = today + timedelta(days=day_offset)
        existing = db.scalar(
            select(StockConsumptionHistory).where(
                StockConsumptionHistory.facility_id == fac.facility_id,
                StockConsumptionHistory.medicine_id == med.medicine_id,
                StockConsumptionHistory.consumption_date == c_date,
                StockConsumptionHistory.consumed_quantity == qty,
            )
        )
        if existing is None:
            db.add(
                StockConsumptionHistory(
                    facility_id=fac.facility_id,
                    medicine_id=med.medicine_id,
                    consumed_quantity=qty,
                    consumption_date=c_date,
                )
            )
            counts["consumption"] += 1

    # 8. Redistribution Records
    redistribution_specs = [
        (f_depot, f_pune, medicine_map["Ceftriaxone 1g IV"], 160, "pending"),
        (f_thane, f_satara, medicine_map["Azithromycin 500mg"], 120, "in_transit"),
        (f_depot, f_nashik, medicine_map["Amoxicillin 500mg"], 320, "completed"),
    ]

    for src, dst, med, qty, t_status in redistribution_specs:
        existing = db.scalar(
            select(RedistributionRecord).where(
                RedistributionRecord.source_facility_id == src.facility_id,
                RedistributionRecord.destination_facility_id == dst.facility_id,
                RedistributionRecord.medicine_id == med.medicine_id,
                RedistributionRecord.transfer_quantity == qty,
            )
        )
        if existing is None:
            db.add(
                RedistributionRecord(
                    source_facility_id=src.facility_id,
                    destination_facility_id=dst.facility_id,
                    medicine_id=med.medicine_id,
                    transfer_quantity=qty,
                    transfer_status=t_status,
                )
            )
            counts["redistribution"] += 1

    db.commit()
    return counts


def seed_demo_if_empty(db: Session, enabled: bool = True) -> bool:
    """Seed simulated demo data once when enabled and HealthcareFacility is empty."""
    if not enabled:
        return False

    has_facility = db.scalar(select(HealthcareFacility.facility_id).limit(1))
    if has_facility is not None:
        return False

    seed_database(db)
    return True


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        inserted = seed_database(db)
        print("AushadhiFlow AI — SIMULATED demo data seeding complete.")
        print("Inserted new records:", inserted)
    finally:
        db.close()


if __name__ == "__main__":
    main()
