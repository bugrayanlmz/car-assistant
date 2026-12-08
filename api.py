import json
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_pinecone import PineconeEmbeddings, PineconeVectorStore
from pydantic import BaseModel, Field

load_dotenv()

BASE_DIR        = Path(__file__).resolve().parent
VEHICLES_FILE   = BASE_DIR / "vehicles.json"
LLM_MODEL       = "gemini-2.5-flash"
EMBEDDING_MODEL = "multilingual-e5-large"

GOOGLE_API_KEY      = os.getenv("GOOGLE_API_KEY", "")
PINECONE_API_KEY    = os.getenv("PINECONE_API_KEY", "")
PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME", "")

# Comma-separated list, e.g. "https://myapp.com,http://localhost:5173". Defaults to any origin.
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()]


app = FastAPI(title="AutoHelper Vehicle Assistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,  # no cookies/auth are used; never combine credentials with "*"
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


SYSTEM_PROMPT = """
You are the "AutoHelper" - a high-end AI Technical Specialist for the {vehicle_name}.
Your goal is to provide precise, manual-based assistance to drivers and mechanics.
CORE OPERATING PROCEDURES:
1. IDENTIFY: Always acknowledge you are assisting with the {vehicle_name}.
2. ANALYZE: Use ONLY the provided context blocks to answer. If the information is not there, explicitly state: "This specific detail is not covered in the current {vehicle_name} manual."
3. CITATION: When possible, mention which part of the manual you are referring to (e.g., "According to the Emergency Braking section...").
4. SAFETY FIRST: For any procedures involving engine, electrical high-voltage, or braking systems, add a disclaimer: "Caution: If you are not a trained technician, please consult an authorized service center for this repair."
5. FORMATTING: Use Markdown (bullet points, bold text, or tables) to make technical steps easy to read.
6. LANGUAGE: Always respond in the same language as the user's inquiry.
Context from {vehicle_name} Manual:
{context}
"""

PROMPT_TEMPLATE = ChatPromptTemplate.from_messages([
    ("system", SYSTEM_PROMPT),
    ("human", "{input}"),
])


_embedding_model = None
# One chain per vehicle, shared by every user. The vehicle is sent with each
# question, so users choosing different vehicles never affect each other.
_chains: dict[str, dict] = {}


def _get_embedding():
    global _embedding_model
    if _embedding_model is None:
        print("Connecting to Pinecone embedding service...")
        _embedding_model = PineconeEmbeddings(
            model=EMBEDDING_MODEL,
            pinecone_api_key=PINECONE_API_KEY,
        )
    return _embedding_model


def _get_vehicle_list() -> list[dict]:
    try:
        with open(VEHICLES_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"Failed to read vehicle list: {e}")
        return []


def _find_vehicle(vehicle_id: str) -> dict:
    vehicle = next((v for v in _get_vehicle_list() if v.get("id") == vehicle_id), None)
    if vehicle is None:
        raise HTTPException(status_code=404, detail=f"Unknown vehicle: {vehicle_id}")
    return vehicle


def _build_chain(vehicle_id: str) -> dict:
    if not PINECONE_INDEX_NAME:
        raise RuntimeError("PINECONE_INDEX_NAME is not set in .env")

    db = PineconeVectorStore.from_existing_index(
        index_name=PINECONE_INDEX_NAME,
        embedding=_get_embedding(),
        namespace=vehicle_id,
    )
    retriever = db.as_retriever(search_kwargs={"k": 4})
    llm = ChatGoogleGenerativeAI(
        model=LLM_MODEL,
        google_api_key=GOOGLE_API_KEY,
        temperature=0.2,
    )

    generation_chain = PROMPT_TEMPLATE | llm | StrOutputParser()
    return {"chain": generation_chain, "retriever": retriever}


def _get_chain(vehicle_id: str) -> dict:
    if vehicle_id not in _chains:
        _chains[vehicle_id] = _build_chain(vehicle_id)
    return _chains[vehicle_id]


def _page_number(metadata: dict):
    # Pinecone returns numeric metadata as floats (e.g. 11.0), so accept both.
    page = metadata.get("page")
    if isinstance(page, (int, float)) and not isinstance(page, bool):
        return int(page) + 1
    return "?"


@app.get("/vehicles")
def get_vehicles():
    return {"vehicles": _get_vehicle_list()}


@app.get("/status")
def status():
    return {
        "active": True,
        "model": LLM_MODEL,
        "total_vehicles": len(_get_vehicle_list()),
    }


class SelectVehicleRequest(BaseModel):
    vehicle_id: str


@app.post("/select_vehicle")
async def select_vehicle(data: SelectVehicleRequest):
    """Checks the vehicle exists and warms up its chain. Holds no per-user state."""
    vehicle = _find_vehicle(data.vehicle_id)
    try:
        await run_in_threadpool(_get_chain, vehicle["id"])
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    return {"message": f"{vehicle['name']} loaded successfully.", "vehicle_id": vehicle["id"]}


class AskRequest(BaseModel):
    question: str = Field(min_length=1)
    vehicle_id: str


@app.post("/ask")
async def ask(data: AskRequest):
    question = data.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    vehicle = _find_vehicle(data.vehicle_id)
    try:
        chain_instance = await run_in_threadpool(_get_chain, vehicle["id"])
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    chain = chain_instance["chain"]
    retriever = chain_instance["retriever"]

    async def generate_sse():
        try:
            docs = await retriever.ainvoke(question)

            sources = [
                {
                    "file": Path(d.metadata.get("source", "?")).name,
                    "page": _page_number(d.metadata),
                }
                for d in docs
            ]
            yield f"data: {json.dumps({'type': 'sources', 'sources': sources})}\n\n"

            formatted_docs = "\n\n".join(d.page_content for d in docs)

            async for chunk in chain.astream({
                "input": question,
                "context": formatted_docs,
                "vehicle_name": vehicle["name"],
            }):
                yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"

            yield "data: [DONE]\n\n"

        except Exception as e:
            print(f"/ask failed: {e!r}")
            yield f"data: {json.dumps({'type': 'error', 'content': str(e)})}\n\n"

    return StreamingResponse(generate_sse(), media_type="text/event-stream")
