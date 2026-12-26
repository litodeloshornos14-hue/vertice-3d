# Security Spec — Asfalto Rojo Global Leaderboard

## 1. Data Invariants
- Every record in `/leaderboard/{playerId}` belongs exclusively to `playerId == request.auth.uid` with `email_verified == true`.
- No PII (`email`, `phone`, `address`) is stored in `/leaderboard/{playerId}` — only an arcade `pilot` callsign (`1..18` chars) and gameplay telemetry.
- `uid` and `createdAt` are immutable after creation; `createdAt` / `updatedAt` must equal `request.time`.
- `bestScore`, `totalKills`, and `wins` are monotonically non-decreasing (`incoming >= existing`) and capped (`bestScore <= 99,999,999`).
- List queries are bounded (`request.query.limit <= 20`) and evaluate `resource.data.bestScore >= 0`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `create` on `/leaderboard/attacker`.
2. Unverified token (`email_verified: false`) writing `/leaderboard/{uid}`.
3. Identity spoofing: `request.auth.uid == "userA"` writing `/leaderboard/userB`.
4. Mismatched `uid` field inside payload (`uid: "userB"` under `/leaderboard/userA`).
5. Shadow/ghost field injection (`isAdmin: true`) on `create` or `update`.
6. Oversized `pilot` string (`length > 18`) or empty `pilot` (`""`).
7. Invalid enum (`mode: "hacked"` / `vehicleId: "tank"`).
8. Negative or absurd score (`bestScore: -50` or `bestScore: 999999999999`).
9. Floating-point `totalKills` or `wins` (`1.5`) instead of `int`.
10. Client-forged `createdAt` / `updatedAt` != `request.time`.
11. Attempting to mutate immutable `uid` or `createdAt` on `update`.
12. Attempting to decrement `bestScore` or `totalKills`, or unbounded `list` (`limit > 20`).
