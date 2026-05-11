import os
from datetime import date, datetime

import boto3
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from prometheus_client import Counter, Histogram, generate_latest, CONTENT_TYPE_LATEST
from fastapi.responses import Response

app = FastAPI(title="service-a")

REQUEST_COUNT = Counter("service_a_requests_total", "Total requests", ["endpoint"])
REQUEST_LATENCY = Histogram("service_a_request_latency_seconds", "Request latency", ["endpoint"])

sqs = boto3.client("sqs", region_name=os.getenv("AWS_REGION", "us-east-1"))
QUEUE_URL = os.environ["SQS_QUEUE_URL"]


class DOBPayload(BaseModel):
    dob: str


def calculate_age(dob: str) -> int:
    try:
      birth = datetime.strptime(dob, "%Y-%m-%d").date()
    except Exception as exc:
      raise HTTPException(status_code=400, detail="dob must be YYYY-MM-DD") from exc
    today = date.today()
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))


@app.post("/dob")
def submit_dob(payload: DOBPayload):
    REQUEST_COUNT.labels(endpoint="/dob").inc()
    with REQUEST_LATENCY.labels(endpoint="/dob").time():
        age = calculate_age(payload.dob)
        sqs.send_message(QueueUrl=QUEUE_URL, MessageBody=f"{{\"dob\":\"{payload.dob}\",\"age\":{age}}}")
        return {"age": age}


@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.get("/metrics")
def metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
