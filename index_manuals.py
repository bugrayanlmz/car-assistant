import json
import os
import warnings
from pathlib import Path

from dotenv import load_dotenv
from langchain_community.document_loaders import PyPDFLoader
from langchain_pinecone import PineconeEmbeddings, PineconeVectorStore
from langchain_text_splitters import RecursiveCharacterTextSplitter

load_dotenv()
warnings.filterwarnings("ignore")

BASE_DIR        = Path(__file__).resolve().parent
DATA_DIR        = BASE_DIR / "manuals"
VEHICLES_FILE   = BASE_DIR / "vehicles.json"
EMBEDDING_MODEL = "multilingual-e5-large"


def _registered_vehicle_ids() -> set[str]:
    try:
        with open(VEHICLES_FILE, "r", encoding="utf-8") as f:
            return {v["id"] for v in json.load(f)}
    except Exception as e:
        print(f"Warning: could not read {VEHICLES_FILE.name}: {e}")
        return set()


def _clear_namespace(store: PineconeVectorStore, namespace: str):
    """Removes the vehicle's old vectors so re-indexing does not create duplicates."""
    try:
        store.delete(delete_all=True, namespace=namespace)
    except Exception as e:
        # A namespace that was never written to does not exist yet: nothing to clear.
        if "404" in str(e) or "not found" in str(e).lower():
            return
        raise


def create_index():
    print(f"Scanning manual directory: {DATA_DIR}")
    if not DATA_DIR.is_dir():
        print(f"Error: Directory {DATA_DIR} not found.")
        return

    index_name = os.getenv("PINECONE_INDEX_NAME")
    api_key = os.getenv("PINECONE_API_KEY")
    if not index_name or not api_key:
        print("Error: PINECONE_INDEX_NAME and PINECONE_API_KEY must be set in .env")
        return

    pdfs = sorted(p for p in DATA_DIR.iterdir() if p.suffix.lower() == ".pdf")
    if not pdfs:
        print("No PDFs found in the directory.")
        return

    print("Loading embedding model...")
    embedding_model = PineconeEmbeddings(model=EMBEDDING_MODEL, pinecone_api_key=api_key)

    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=1000,
        chunk_overlap=200,
        separators=["\n\n", "\n", ".", " ", ""],
    )

    registered = _registered_vehicle_ids()

    for pdf_path in pdfs:
        vehicle_id = pdf_path.stem
        if vehicle_id not in registered:
            print(f"Warning: '{vehicle_id}' is not listed in {VEHICLES_FILE.name}; "
                  "it will be indexed but will not appear in the app until you add it.")

        print(f"[START] Reading and splitting {pdf_path.name}...")
        pages = PyPDFLoader(str(pdf_path)).load()
        chunks = text_splitter.split_documents(pages)

        store = PineconeVectorStore(
            index_name=index_name,
            embedding=embedding_model,
            namespace=vehicle_id,
            pinecone_api_key=api_key,
        )

        print(f"[CLEARING] Removing old vectors in namespace '{vehicle_id}'...")
        _clear_namespace(store, vehicle_id)

        print(f"[INDEXING] Writing {pdf_path.name} ({len(chunks)} chunks) to database...")
        ids = [f"{vehicle_id}-{i}" for i in range(len(chunks))]
        store.add_documents(chunks, ids=ids)
        print(f"[COMPLETED] {vehicle_id} is ready!\n")

    print("ALL TASKS FINISHED. Your databases are ready.")


if __name__ == "__main__":
    create_index()
