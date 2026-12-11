---
name: hermes-cron-administration
description: "Use when changing Hermes cron job models or schedules."
version: 1.0.0
metadata:
  hermes:
    tags: [hermes, cron, scheduling, model, deepseek, config]
---

# Hermes Cron Administration

Class-level workflow for managing Hermes scheduled jobs: changing job models, rescheduling, auditing, and mass-migrating cron tasks (e.g. to off-peak/valley pricing hours). The user runs ~12 recurring jobs (quant pipeline, ETF monitoring, WeChat delivery) and treats cron as critical infrastructure.

## Trigger

- User asks to switch model for cron jobs (e.g. "默认模型切换为X，cron任务同步切换")
- User asks to move scheduled tasks to off-peak hours (DeepSeek valley pricing)
- Audit of cron jobs: check models, schedules, error states, dependency order
- Creating/editing any Hermes scheduled job

## Core Facts

1. **Cron jobs store per-job model/provider and can be pinned.** When the global `model.default` changes and a job is NOT pinned (no explicit model/provider on the job), the scheduler SKIPS the run to prevent unintended spend. Error signature:
   `RuntimeError: Skipped to prevent unintended spend: global inference config drifted since this job was created (model 'X' -> 'Y'), and this job is unpinned. No inference call was made.`
   Fix: explicitly pin the job model with `hermes cron edit JOB_ID --model <model> --provider <provider>`.

2. **The cronjob tool `update` action has NO model/provider parameters.** Job model changes must go through the CLI: `hermes cron edit JOB_ID --model X --provider Y` (supports `--schedule`, `--prompt`, `--name`, `--deliver`, etc.).

3. **DeepSeek peak/valley pricing (updated 2026-08): peak = Beijing 9:00-12:00 AND 14:00-18:00; all other hours are off-peak (half price).** User convention: ALL cron tasks run off-peak, and the preferred slot is now **18:10-19:00** (evening — data already settled, machine awake, no sleep risk). Long/expensive jobs (model retraining) go early in the window; WeChat-delivered reports go ~18:15-18:30. Note: an earlier convention (00:30-08:30 valley window) was superseded when DeepSeek changed its pricing — do not assume the old valley hours still apply; re-confirm the current peak/off-peak split if the user says pricing changed.

4. **Changing the main model should also sync `delegation.model`** in config.yaml — subagents silently keep the old model otherwise. Also update memory entries about model routing to match actual config.

5. **`no_agent` script jobs have `model: null`** — nothing to pin; only their schedule changes.

## Procedure: mass model switch + reschedule

1. `hermes config set model.default <new>` then `hermes config set delegation.model <new>` + `delegation.provider`.
2. `cronjob action=list` to get full inventory: model, provider, schedule, next_run_at, last_status, last_error.
3. Design the new schedule keeping **dependency order**: data update → signals → paper trading → reports → sync/backup. Space jobs ≥10 min apart to avoid lock/CPU contention.
4. Apply edits **serially** (jobs.json lock contention — don't parallelize `hermes cron edit`): chain with `&&`.
5. `cronjob action=list` again to verify every job's model/provider/schedule.
6. Check scheduler health: `hermes cron status` (Gateway must be running; check ticker heartbeat).
7. Check for non-Hermes schedulers: `crontab -l`, `/etc/cron.d/`.
8. Update memory: model routing + valley-hour convention + any sync times.

## Pitfalls

- **Stale `last_status: error` is normal after a fix.** Drift-blocked jobs show error history; verify with the next scheduled run, don't re-pin blindly.
- **Don't trust `last_delivery_error` for scheduling decisions** — WeChat iLink rate limiting is a known platform limit; morning delivery slots are less congested.
- **Prompt text may still mention the old time** ("18:30 盘后汇总") after reschedule — cosmetic only, scripts read latest data; not worth an edit unless the user asks.
- **System crontab is often empty** on this WSL setup — all user jobs live in Hermes `~/.hermes/cron/jobs.json`. Editing that file directly is risky; use `hermes cron edit`.
- **WSL sleep risk (historical):** the earlier 02:00-04:00 valley schedule required the machine/Gateway to stay awake overnight. The current 18:10-19:00 slot removes this risk entirely. If the user ever asks to move jobs back to pre-dawn hours, re-confirm the machine stays on.

## Reference

- `references/valley-hour-schedule.md` — example dependency-ordered valley schedule for the quant pipeline.
