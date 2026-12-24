from fastapi import FastAPI

app = FastAPI(title="NextCheck relay")


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}
