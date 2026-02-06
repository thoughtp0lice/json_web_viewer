# LLM Results Web Viewer

A Next.js frontend application for browsing and viewing JSONL results from LLM inference experiments.

## Features

- **File Browser**: Filter files by category, prompt type, engine, model, system prompt, and prompt base
- **JSONL Viewer**: Display JSONL records with each field shown individually
- **Interactive Navigation**: Browse through multiple records in a file
- **Expandable Fields**: Nested objects and arrays can be expanded/collapsed
- **Code Display**: Long text fields and code are displayed in formatted code blocks

## Setup

1. Install dependencies:

```bash
npm install
```

2. Start the development server:

```bash
npm run dev
```

The frontend will be available at http://localhost:3000

## Backend Requirement

This frontend requires the Python backend server to be running. To start the backend:

```bash
# From the project root
source .venv/bin/activate
cd python/web_server
python -m uvicorn main:app --reload
```

The backend will run on http://localhost:8000

## Usage

1. Start both the backend (port 8000) and frontend (port 3000)
2. Use the left sidebar to filter files by various criteria
3. Click on a file to view its contents
4. Navigate through records using the Previous/Next buttons
5. Expand nested objects/arrays by clicking on them
6. View raw JSON using the "View Raw JSON" section at the bottom

## File Structure

- `app/page.tsx` - Main page component
- `app/layout.tsx` - Root layout
- `app/components/FileBrowser.tsx` - File browser with filters
- `app/components/JsonlViewer.tsx` - JSONL content viewer
- `app/globals.css` - Global styles

## API Endpoints Used

- `GET /api/filters` - Get available filter options
- `GET /api/files` - List files with optional filtering
- `GET /api/file/content` - Get content of a specific file
