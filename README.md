# AutoHelper Car Assistant

A web application for asking questions about vehicle manuals. It retrieves relevant PDF passages from Pinecone and uses Gemini to generate streamed answers with source filenames and page references.

## Tech Stack

React 19, Vite, and React Markdown on the frontend; Python, FastAPI, LangChain, Gemini, and Pinecone on the backend.

## Setup

Requires Python, Node.js 22.12 or later, a Gemini API key, and a Pinecone account with an index compatible with `multilingual-e5-large` embeddings.

```bash
git clone https://github.com/bugrayanlmz/car-assistant.git
cd car-assistant
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

The activation command above is for macOS/Linux. Create a root `.env` file:

```env
GOOGLE_API_KEY=your-google-api-key
PINECONE_API_KEY=your-pinecone-api-key
PINECONE_INDEX_NAME=your-index-name
# Optional: comma-separated origins allowed to call the API (defaults to any origin)
ALLOWED_ORIGINS=http://localhost:5173
```

## Prepare Manuals

Place PDFs in `manuals/` and register vehicles in [vehicles.json](vehicles.json). Each vehicle ID must match its PDF filename without the extension, such as `BMW_M3_2025.pdf`. Manuals are not included.

[index_manuals.py](index_manuals.py) splits PDFs and uploads embeddings to a Pinecone namespace per vehicle. Re-running it is safe: each vehicle's namespace is cleared before its manual is written again, so vectors are not duplicated. It warns about PDFs that have no entry in `vehicles.json`:

```bash
python index_manuals.py
```

## Run Locally

From the repository root, start the API:

```bash
uvicorn api:app --reload --port 8000
```

In a second terminal, from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite, select an indexed vehicle, and ask a question. The frontend defaults to `http://localhost:8000`; set `VITE_API_BASE_URL` in `frontend/.env` to use another API address.

Run `npm run build` inside `frontend/` to generate `frontend/dist/`. Each question carries its vehicle ID, so several users can work with different vehicles at the same time.

## Deployment

The `Procfile` starts only the API. Build the frontend separately with `VITE_API_BASE_URL` pointing at the deployed API, host `frontend/dist/` on a static host, and set `ALLOWED_ORIGINS` on the API to that host's address.
