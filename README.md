# PR review desk
Needs Python 3.10+, Node 20.19+ / 22.12+ / 24+.

## Run
    cd backend
    python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    uvicorn main:app --port 8000

    cd frontend        # second terminal
    npm install && npm start      # open http://localhost:4200

## Setup
1. GitHub: create a fine-grained token with read-only "Pull requests" and "Contents" access.
2. In Settings, paste it and pick a provider:
   - Claude: claude-sonnet-5-6 plus an Anthropic API key
   - OpenAI: a chat model name from your account plus an API key
   - Ollama: run `ollama pull <model>`, then enter that model name

## Notes
- Secrets are stored in plain text in backend/settings.json. Keep it private; local use only (no login).
- Claude and OpenAI receive your PR diffs. Use Ollama if code must stay local.
- Up to 60,000 diff characters are reviewed. RAG is keyword (BM25) search over the current PR's diff, not the whole repo.
- Reviews are cached per commit, so a new push shows as unreviewed.
- Not included: webhooks / background auto-review, GitHub App login, GitLab or Azure DevOps, posting comments to PRs.
