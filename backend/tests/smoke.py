"""Run from backend after building frontend. Requires ports 8193 and 3137."""
import json
import os
import secrets
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx
from sqlalchemy import text

from app.database import engine
from app.modules.profit import Evaluation, calculate

frontend = Path(__file__).resolve().parents[2] / "frontend"
dealer = uuid4()
roles = {"viewer":uuid4(),"buyer":uuid4()}
for role, uid in roles.items():
    os.environ["SMOKE_"+role.upper()] = str(uid)
os.environ["SMOKE_DEALER"] = str(dealer)
env = dict(os.environ, ENVIRONMENT="local", LOCAL_DEMO_TOKEN=secrets.token_urlsafe(32),
           DAILY_AI_CALLS="0", DAILY_MARKET_CHECKS="0")
processes = []
with engine().begin() as db:
    for role, uid in roles.items():
        db.execute(text("INSERT INTO dealerships VALUES (:d,:name)"), {"d":uid,"name":"Fixture "+role})
        db.execute(text("INSERT INTO memberships VALUES (:d,'local:demo',:role)"), {"d":uid,"role":role})
        unit = Evaluation(vin="1HGCM82633A004352", title="clean", purchase=300000,
                          resale=500000, repairs=50000, other=0, target_profit=50000,
                          auction_fees=0, selling=0, transport=0, description="Staff fixture")
        db.execute(text("""
            WITH vehicle AS (
              INSERT INTO vehicles(dealer_id,vin) VALUES(:d,:vin) RETURNING id
            ), saved AS (
              INSERT INTO evaluations(dealer_id,vehicle_id,actor,inputs,result)
              SELECT :d,id,'test',CAST(:inputs AS jsonb),CAST(:result AS jsonb) FROM vehicle
              RETURNING vehicle_id,id
            )
            INSERT INTO inventory(dealer_id,vehicle_id,evaluation_id)
            SELECT :d,vehicle_id,id FROM saved
        """),dict(d=uid,vin=unit.vin,inputs=unit.model_dump_json(),result=json.dumps(calculate(unit))))
    db.execute(text("INSERT INTO dealerships VALUES (:d,'Browser fixture')"), {"d":dealer})
    db.execute(text("INSERT INTO memberships VALUES (:d,'local:demo','owner')"), {"d":dealer})
    db.execute(text("INSERT INTO memberships VALUES (:d,'fixture:staff','viewer')"), {"d":dealer})
try:
    services = [
        (8193, [sys.executable, "-m", "uvicorn", "app.main:app","--port","8193","--log-level","warning"], None),
        (3137, ["node", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3137"], frontend),
    ]
    if env.get("SMOKE_REVERSE"):
        services[0] = (8193, [sys.executable, "tests/fixture_server.py"], None)
    env["SMOKE_API"] = "http://127.0.0.1:8193"
    if env.get("SMOKE_URL") == "http://127.0.0.1:3000":
        services = services[:1]
    for port, cmd, cwd in services:
        p = subprocess.Popen(cmd, cwd=cwd, env=env)
        processes.append(p)
        for _ in range(50):
            time.sleep(.15)
            assert p.poll() is None
            try:
                if httpx.get(f"http://127.0.0.1:{port}").is_success:
                    break
            except httpx.ConnectError:
                continue
        else:
            raise RuntimeError("Local service not ready")
    subprocess.run(["node", "smoke.mjs"], cwd=frontend, env=env, check=True)
finally:
    for p in processes:
        p.terminate()
        p.wait(timeout=10)
    with engine().begin() as db:
        created = db.scalars(text("SELECT id FROM dealerships WHERE name=:name"), {"name":"Browser "+str(dealer)}).all()
        for fixture in [dealer,*roles.values(),*created]:
            for table in ("invitations", "activity", "customers", "evaluations", "vehicles", "memberships", "dealerships"):
                key = "id" if table == "dealerships" else "dealer_id"
                db.execute(text(f"DELETE FROM {table} WHERE {key}=:d"), {"d":fixture})
