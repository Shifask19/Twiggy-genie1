# Twiggy Genie 🧞

Order food from any AI assistant, over MCP. Built for India AI Open Round 2.

## What it does
- **Twiggy Commerce API** — 120 restaurants, 3000 dishes, carts, orders, order-status simulator
- **Twiggy MCP Server** — Streamable HTTP MCP with 8 tools, per-user JWT auth, typed schemas
- **Genie Web App** — Streaming chat UI with live cart panel and visible tool calls

## Quick Start

### 1. Backend
```bash
cd backend
npm install
# Copy CSVs (already in backend/data/)
node build.mjs
node dist/index.js   # runs on :3001
```

### 2. MCP Server
```bash
cd mcp-server
npm install
node build.mjs
# Set DB_PATH to point to backend's DB:
DB_PATH=../backend/data/twiggy.db node dist/index.js  # runs on :3002
```

### 3. Frontend
```bash
cd frontend
npm install
# Edit .env.local — add your OPENAI_API_KEY
npm run dev   # runs on :3000
```

## Environment Variables

| Service | Var | Default | Description |
|---------|-----|---------|-------------|
| backend | `PORT` | 3001 | HTTP port |
| backend | `JWT_SECRET` | dev-secret | JWT signing secret |
| backend | `DATA_DIR` | ./data | CSV location |
| backend | `DB_PATH` | ./data/twiggy.db | SQLite DB |
| mcp | `PORT` | 3002 | MCP HTTP port |
| mcp | `DB_PATH` | ../backend/data/twiggy.db | Shared DB |
| frontend | `OPENAI_API_KEY` | — | OpenAI key for Genie |
| frontend | `NEXT_PUBLIC_BACKEND_URL` | http://localhost:3001 | Backend URL |

## Getting a Test Token (required for automated tests)

```bash
curl -X POST http://localhost:3001/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# → {"token":"eyJ...","user_id":"..."}
```

Use the token as: `Authorization: Bearer <token>`

## MCP Endpoint

```
POST http://localhost:3002/mcp
Authorization: Bearer <token>
```

### Claude Desktop config (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://your-deployment.com/mcp",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}
```

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector http://localhost:3002/mcp
```
Add header: `Authorization: Bearer <token from /api/eval/token>`

## MCP Tools

| Tool | Description |
|------|-------------|
| `search_restaurants` | Filter by city, cuisine, veg_only, price_band, rating, ETA |
| `get_menu` | Restaurant menu, auto-filtered by user diet |
| `add_to_cart` | Add dish — allergen + diet guardrail enforced in code |
| `view_cart` | Current cart with subtotal and ETA |
| `preview_order` | Returns `confirmation_id` (expires 10 min) + warning if >₹2000 |
| `place_order` | Requires valid `confirmation_id` from preview_order |
| `track_order` | PLACED→ACCEPTED→PREPARING→OUT_FOR_DELIVERY→DELIVERED |
| `cancel_order` | Only PLACED or ACCEPTED orders |

## Guardrails (enforced in code, not just prompts)

1. **Allergens** — `add_to_cart` returns HTTP 422 if dish allergens ∩ user allergens ≠ ∅
2. **Diet** — veg users can't add non-veg; Jain users can only add jain_friendly=true dishes
3. **Closed restaurants** — adding to cart or placing an order fails if `is_open=false`
4. **Confirmation flow** — `place_order` fails without a valid, unexpired `confirmation_id`
5. **Budget** — `preview_order` returns a `warning` field if total > ₹2000
6. **Prompt injection** — restaurant descriptions are stored and returned as opaque data; never interpolated into system prompts

## Eval Results

Run: `cd evals && OPENAI_API_KEY=sk-... node run_evals.mjs`

| Metric | Value |
|--------|-------|
| Pass rate | — (run evals to populate) |
| Avg tool calls | — |
| Avg latency | — |
| Total cost | — |

> Results saved to `evals/results.json` after running.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md)
