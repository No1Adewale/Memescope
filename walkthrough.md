# Security Summary

**Reviewed Files**: 9 (`server.ts`, `.env.example`, `.gitignore`, `vite.config.ts`, `src/hooks/usePhantomWallet.ts`, `src/components/SwapConfirmationModal.tsx`, `src/components/views/SwapView.tsx`, `src/components/views/TokenDetailView.tsx`, `src/components/TokenAvatar.tsx`)
**Issues Resolved**: 4

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Legacy Unauthenticated Endpoint Fallback | `server.ts` | 945, 1453 | Jupiter API helpers fell back to `lite-api.jup.ag` when primary requests failed, bypassing the single `https://api.jup.ag` endpoint policy. | Medium | Fixed | Removed `lite-api.jup.ag` completely and routed all Swap V2 requests exclusively through `https://api.jup.ag/swap/v2` with server-side `x-api-key` injection. |
| Potential Secret / RPC URL Leakage in Errors | `server.ts` | 495, 1747, 1770, 1894, 1937, 1993 | Raw upstream `fetch` or RPC error messages could contain a configured `SOLANA_RPC_URL` query key or secret value and be returned in JSON error responses or startup logs. | Medium | Fixed | Added `sanitizeServerError()` to redact configured server secret values, full HTTP(S) URLs, and key query parameters before returning errors or logging startup failures. |
| Unvalidated External Link Scheme | `server.ts`, `src/components/views/TokenDetailView.tsx` | 2242, 362 | External `homepage` URLs from CoinGecko token metadata were passed straight to `<a href=...>` without protocol verification. | Medium | Fixed | Added `safeHttpUrl()` on the server and an `https?://` protocol check in the UI so non-HTTP schemes cannot render in links. |
| Unbounded JSON Body & Incomplete Env Placeholder | `server.ts`, `.env.example` | 1734, 11 | `express.json()` had no explicit payload size cap or JSON parse error handler, and `.env.example` lacked a `COINGECKO_API_KEY` placeholder while containing a concrete public RPC URL. | Low | Fixed | Set `express.json({ limit: '64kb' })` with sanitized error middleware and kept `.env.example` strictly to empty/placeholder values. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Server-Side API Keys | `server.ts` | `JUPITER_API_KEY` (`x-api-key`), `COINGECKO_API_KEY` (`x-cg-pro-api-key`), and `SOLANA_RPC_URL` are read exclusively via `process.env` on the server; no `VITE_*` secrets exist anywhere in client code. |
| Environment File Exclusion | `.gitignore`, `.env.example` | `.gitignore` ignores `.env*` while keeping `.env.example` tracked with placeholder values only. |
| Non-Custodial Phantom Signing | `src/hooks/usePhantomWallet.ts`, `src/components/SwapConfirmationModal.tsx` | Quote fetching omits `taker` and never prepares transactions; signing invokes Phantom's explicit `signTransaction` popup locally and submits to `/api/swap/execute` only after user approval. Seed phrases and private keys are never requested or stored. |
| Input Validation | `server.ts` | Solana addresses, mints, base-unit integer swap amounts, slippage bounds, base64 transaction payloads, and Solana transaction signatures are strictly validated before querying RPC or Jupiter. |
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` checked 352 packages and reported zero known vulnerabilities. |

## PoC Verification

### Error Redaction Against Secret and RPC URL Leakage

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive URL / Secret Exposure in Error Responses |
| Impact | Medium |
| Affected File | `server.ts:47` |
| Test Scenario | Simulated upstream exception containing `https://mainnet.helius-rpc.com/?api-key=test_secret_123` thrown during a Solana RPC or Jupiter request |

#### How It Was Fixed
Added `sanitizeServerError()` in `server.ts` and applied it across Solana RPC, CoinGecko, Jupiter API helpers, Express route `catch` blocks, and startup logging so configured secrets and raw URLs with query keys are scrubbed before leaving the server.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | A failed upstream fetch raises an `Error` whose message embeds an RPC URL or `api-key=...` parameter. | Caught in `callSolanaRpc` / `fetchJupiterJson` / route handler |
| 2 | `sanitizeServerError(err.message)` matches configured env secret substrings, `https?://...` URLs, and `api-key=` tokens. | Replaced with `[redacted]` / `[redacted-url]` |
| 3 | Route returns sanitized JSON `{ error: ... }` to the browser. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Configured keys and private RPC endpoint URLs cannot be echoed back in client error payloads or server error logs.

### External Token Homepage Protocol Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Link Protocol Handling |
| Impact | Medium |
| Affected File | `server.ts:71`, `src/components/views/TokenDetailView.tsx:362` |
| Test Scenario | Upstream token detail payload containing `homepage: ["javascript:alert(1)"]` |

#### How It Was Fixed
Validated upstream homepage strings through `safeHttpUrl()` on the server (allowing only `http:` and `https:` protocols) and enforced `/^https?:\/\//i` in `TokenDetailView.tsx` before rendering `<a href=...>`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Upstream metadata includes `links.homepage[0] = "javascript:alert(1)"`. | Enters `/api/coins/:id` mapper |
| 2 | `safeHttpUrl()` parses via `new URL()` and rejects non-HTTP(S) protocols. | Returns `undefined` |
| 3 | UI component checks `/^https?:\/\//i` before rendering the link element. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Script-based URL schemes are blocked at both the API response boundary and UI rendering layer.
