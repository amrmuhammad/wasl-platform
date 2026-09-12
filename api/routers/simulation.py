# api/routers/simulation.py
from fastapi import APIRouter
from fastapi.responses import JSONResponse

from schemas import SimulateRequest
from services.simulation_service import simulation_service

router = APIRouter(prefix="/api", tags=["simulation"])


@router.post("/simulate")
async def simulate(request: SimulateRequest):
    result = simulation_service.run(request)
    return JSONResponse(result)
