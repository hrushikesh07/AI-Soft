import json, math, re
from collections import Counter
import httpx

async def ask(cfg, system, user):
    p, model, key = cfg["provider"], cfg["model"], cfg.get("api_key", "")
    msg = [{"role": "user", "content": user}]
    full = [{"role": "system", "content": system}] + msg
    headers = {}
    if p == "claude":
        url = "https://api.anthropic.com/v1/messages"
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
        body = {"model": model, "max_tokens": 8000, "system": system, "messages": msg}
    elif p == "openai":
        url = "https://api.openai.com/v1/chat/completions"
        headers = {"Authorization": f"Bearer {key}"}
        body = {"model": model, "messages": full}
    else:
        url = cfg.get("ollama_url", "http://localhost:11434") + "/api/chat"
        body = {"model": model, "messages": full, "stream": False, "options": {"num_ctx": 32768}}
    async with httpx.AsyncClient(timeout=600) as c:
        r = await c.post(url, headers=headers, json=body)
    r.raise_for_status()
    d = r.json()
    if p == "claude":
        return "".join(b.get("text", "") for b in d["content"])
    if p == "openai":
        return d["choices"][0]["message"]["content"]
    return d["message"]["content"]

def words(t):
    return re.findall(r"[a-z0-9]{2,}", t.lower())

def retrieve(files, query, k=8):
    """Small BM25 retriever over PR diff chunks (the RAG step)."""
    chunks = []
    for f in files:
        patch = f.get("patch", "")
        for i in range(0, max(len(patch), 1), 1500):
            chunks.append(f"File: {f['filename']}\n{patch[i:i+1800]}")
    if not chunks:
        return ""
    docs = [Counter(words(c)) for c in chunks]
    avg = sum(sum(d.values()) for d in docs) / len(docs) or 1
    def score(d):
        s = 0
        for w in set(words(query)):
            n = sum(w in x for x in docs)
            if d[w]:
                idf = math.log(1 + (len(docs) - n + .5) / (n + .5))
                s += idf * d[w] * 2.2 / (d[w] + 1.2 * (.25 + .75 * sum(d.values()) / avg))
        return s
    best = sorted(range(len(chunks)), key=lambda i: -score(docs[i]))[:k]
    return "\n---\n".join(chunks[i] for i in best)
