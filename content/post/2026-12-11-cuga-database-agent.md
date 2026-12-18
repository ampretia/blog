---
title: "Building a database agent with CUGA: lessons from a second attempt"
date: '2026-12-11'
layout: post
slug: cuga-database-agent
summary: "Notes from a second attempt at building a database agent with CUGA: what the harness kit generates, designing SQL tools to cut LLM turns, policies that fire, and a 22 GB Docker image."
tags:
    - cuga
    - agents
    - llm
keywords:
    - cuga
    - cuga harness kit
    - agent framework
    - tool design
    - observability
---

[CUGA](https://cuga.dev) is an open-source (Apache 2.0) generalist agent harness aimed at enterprise use, developed with IBM. It turns business requests into actions across applications, APIs, and documents, connecting to tools through MCP servers, OpenAPI services, and Python tools. The emphasis is on control: execution policies can block intents, require human approval for selected tools, and guard individual tool calls, and the whole harness can run in a private cloud or air-gapped environment against open models. The source is at [`cuga-project/cuga-agent`](https://github.com/cuga-project/cuga-agent).

The most useful thing I did was write a prompt that analyses the agent's log files and shows where the time went. Running a few iterations of that loop paid off, and most of the lessons below came out of it. The prompt is in Appendix II.

This is my second time using CUGA. But I thought it best to go back and start with the documentation again as I expected it to have moved on since the first attempt.  I began with the `sample applications` repository, where the Python 3.12 requirement looked dated, so I went back to the main website to check. The Quick Start there takes a different route: go straight to the `cuga-agent` repository. That was my first takeaway, and the rest of this post covers the others.

Other frameworks are available and worth a look, but I have not used many of them, so this is based on limited experience.

## Getting started

My rule is to tackle the biggest unknown first. Here that was whether the API key for a new inference service would work at all, so I ran only the demo from the [installation docs](https://docs.cuga.dev/docs/start/installation/).

```bash
git clone https://github.com/cuga-project/cuga-agent.git
cd cuga-agent
uv venv
source .venv/bin/activate
uv sync
```

Then I edited the `.env` file with my OpenAI-compatible credentials. The setup worked first time, with no errors. The demo ran the suggested queries and produced sensible output. I count that as a win.

## The harness kit

I already had an idea of what to build, based on earlier experiments: an agent that uses database-style queries to gather current status and report back. While I was on the documentation page, the **CUGA harness kit** caught my eye.

> Run `uv tool install --upgrade cuga-harness-kit`, then `cuga-harness-kit init` in this folder. Read and follow the full `using-cuga` skill.

The `init` command asks three questions:

1. **Which inference provider?** OpenAI-compatible.
2. **What domain or problem are you solving?** I gave it a couple of sentences, but see below.
3. **Embedded or managed server?** The explanation of the difference was brief, and I could not tell exactly what a managed server involved. I chose the embedded option, which is also the default.

### What it generated

Far more than a template repository. After adding the API keys and configuration, it worked out of the box, and the included smoke test is a good idea.

You may have spotted a "however" coming. The generated code contained a lot of business logic and a lot of assumptions, built from very little information. All I had given it was the domain: "Trans-EU High-Value Chilled Haulage". In return I got:

- **Data models and telematics:** code to track GPS coordinates, European transit corridors (TEN-T Rhine-Alpine, Gotthard, North Sea-Baltic, Mediterranean), reefer statuses, setpoint, ambient and cargo temperatures, and door sensor telemetry.
- **Haulage database and fleet:** an in-memory fleet manager tracking active chilled consignments (mRNA biologics, fresh Atlantic seafood, artisan dairy, cured charcuterie), incident logs, and rerouting histories.
- **Telematics tools:** inspection of real-time temperature, reefer fuel, speed, and location.
- **Action tools:** rerouting loads to alternative cold storage hubs or terminals, incident logging and alarm resolution, and generation of formal GDP/HACCP temperature excursion audit reports.

My first action was to delete all of it. I already had a system with its own data model, and this agent was meant to be added to that. With the generated code gone, it was worth understanding CUGA's features properly, the policy support in particular. The harness kit skills made it possible to build the components I needed, and adding domain-specific tool templates was easy.

{{% notice warning %}}
Be careful what you wish for. A detailed domain description gets you detailed, invented business logic. If you already have a system, consider leaving the domain description sparse, or skipping it.
{{% /notice %}}

## Querying a database

The main goal was to pull data from a database, and this is where things got interesting. The lessons below come from analysing run logs, using the prompt in Appendix II.

### Give the agent a tool for every common question shape

If a question type is routine (for example, "which item is worst across the fleet?") and no tool answers it, the agent falls back to exploratory SQL. That costs extra LLM turns, because each turn is a serial round-trip of several seconds, and it leaves the model to do the ranking.

- In the analysed run, four LLM turns made up 86% of wall time. Tool execution was only 8%.
- Reduce the number of turns before optimising individual queries.
- Fleet-level tools (top-N, summaries, counts) belong next to per-entity tools.

It is easy to fall into a trap here. The agent cannot find the tool it needs, so it runs `SELECT *` against table after table and writes Python to filter the result.

### Push computation to the server

Filtering, sorting, limiting, aggregation and windowing belong in the query, not in the model.

- Pulling rows and letting the LLM scan them is the last resort. It is slow, can be wrong, and grows with the data.
- Return only what is needed: project columns, add `LIMIT`, and use `ORDER BY` on a column that works.

### Prefer named columns in tool queries

`SELECT *` over-fetches and hides which fields the tool depends on. Name the columns, and add `ORDER BY ... LIMIT` where one row is expected.

### Make NULL unambiguous

A NULL result can mean "not applicable", "not yet computed" or "already past". The model will pick one meaning and state it as fact.

- Return an explicit state or reason where the meanings differ.
- Tell the agent in its instructions what to say when a value is missing, instead of leaving the interpretation to it.

### Do not run the same lookup twice

An agent and the tools it calls often resolve the same value independently.

- Cache values that are stable for the length of a conversation, with a time-to-live longer than a typical question-and-answer cycle.
- Check whether the cache is shared. A cache that only tool code fills will not help when the agent queries directly.
- Where possible, let a tool resolve context itself instead of making the agent fetch it first.

## Prompts and policies

### Keep prompt rules consistent with how tools are used

- A rule such as "always filter by `shipment_id`" cannot hold for fleet-wide questions, and the agent will drop it silently. Write rules that are true in every case.
- Keep parameter names in the prompt identical to the tool signatures (`topic_name`, not `topicName`).

### Trigger policies on the words users actually use

A keyword-triggered playbook did not fire for "What is the worst shipment" because none of its keywords appeared. Include everyday vocabulary (`worst`, `shipment`, `at risk`), and test triggers against a sample of real queries.

### Verify that safety gates are armed

After registering a policy, verify that it is bound to the tools and not just sitting in config. In my run, a log line reading "guards for 0 tools" sat next to a registered approval policy, and proved nothing either way.

- Test the gate end to end. Run a query that triggers the action and confirm that the approval prompt stops execution before the tool runs.
- Treat "no approval requested for a guarded action" as a critical defect.

### Tell the agent to stop when a tool fails

If a tool throws an error or is denied, the agent will not simply stop. It will try to carry on, often inventing assumptions, guessing missing data, or looking for another tool that does the same thing. Make failed or denied calls instruct the model explicitly to halt and report the failure rather than improvise.

### Watch prompt size

At one point the system prompt was about 26,000 characters and was re-sent on every turn. Most of it was generic boilerplate. Measure it, and trim only what you can show is unused.

## Observability

### Log enough to analyse a run afterwards

What made this analysis possible was a per-run ID on every log line, structured timestamped events (query received, tool start and end, SQL with elapsed time and row count, query done), and the full trajectory.

- Keep all of these.
- Log token counts per LLM turn. Without them, questions about prompt size and cost can only be answered as unknown.
- Log why a policy did or did not match.

### Separate agent time from idle time

Record when the query arrived, so that time spent waiting for the operator is not counted as agent latency. In this run, 22.7 s of 51.2 s was idle.

### Keep noise out of what the model sees

Terminal spinner text was being passed back to the LLM as part of tool output. Strip UI artefacts before they reach the model.

## Deployment

I added a WebSocket-based interface to the agent so that it could be called from the front end.

{{% notice warning %}}
Be careful with the Docker image. The CUGA framework has a *lot* of large dependencies, including a small embedding model for the policies. My first image was massive and took a long time to build. Check the image size early, and keep an eye on what the build pulls in.
{{% /notice %}}

The slow build came down to how Python dependencies resolve on Linux. CUGA depends on `torch` only indirectly, through its OCR and guardrail libraries. On Linux, the default `torch` wheel on PyPI is the CUDA build, which pulls in about 43 `nvidia-*` packages. That made each backend image 22 GB and the agent image 11.6 GB, for a demo with no GPU.

The first fix, `UV_TORCH_BACKEND=cpu` in the Dockerfile, did nothing: that setting only applies to `uv pip`, not to `uv sync --frozen`, which installs exactly what the lockfile says. A `[tool.uv.sources]` entry pointing at the CPU index failed too, because uv ignores source overrides for transitive dependencies.

What worked was declaring `torch` and `torchvision` as direct dependencies in `pyproject.toml`, pinned to the PyTorch CPU index on Linux with `explicit = true` so that no other package comes from that index, and then regenerating the lockfiles. Each image dropped to about 4 GB. Appendix I has the general guidance, which applies to any Python image with heavy ML dependencies.

## Appendix I: keeping Python Docker images small

These notes apply to any Python image with heavy ML dependencies, not only this one. They are written for [uv](https://docs.astral.sh/uv/), but most of the points hold for other installers.

When a Python image pulls in a heavy ML dependency such as `torch`, check what the lockfile resolves to on Linux before tuning anything else. PyPI's default wheel there is the CUDA build. It brings dozens of `nvidia-*` packages and can turn a 4 GB image into a 20 GB one.

### Pin `torch` to the CPU-only index

- Declare `torch` and `torchvision` as direct dependencies. Source overrides are ignored for transitive dependencies.
- Add a `[tool.uv.sources]` entry with a Linux marker, pointing at an index declared with `explicit = true`.
- Regenerate `uv.lock`.
- Do not rely on `UV_TORCH_BACKEND`. It only applies to `uv pip`, not to `uv sync --frozen`.
- Verify the result by counting `nvidia-` entries in the lockfile, not by trusting the setting.

A sketch of the relevant `pyproject.toml` sections:

```toml
[project]
dependencies = [
    "torch",
    "torchvision",
]

[tool.uv.sources]
torch = [{ index = "pytorch-cpu", marker = "sys_platform == 'linux'" }]
torchvision = [{ index = "pytorch-cpu", marker = "sys_platform == 'linux'" }]

[[tool.uv.index]]
name = "pytorch-cpu"
url = "https://download.pytorch.org/whl/cpu"
explicit = true
```

And the check:

```bash
grep -c 'nvidia-' uv.lock    # expect 0
```

### Keep the build context small

Use an allowlist `.dockerignore`. The Docker daemon uploads the whole context before any layer cache is consulted, so a stray `.venv` or `node_modules` makes every build slow.

### Order the Dockerfile for the cache

- Copy dependency manifests and lockfiles first, then run the install, then copy the source. Code edits then do not trigger a reinstall.
- Set `UV_NO_CACHE=1` when using `UV_LINK_MODE=copy`, so that the uv cache does not duplicate the venv in a layer.

### Keep runtime downloads out of the image

- Do not bake large runtime-downloaded assets, such as embedding models, into the image. Put them in a named volume instead.
- When the container runs as a non-root user, create the mount path in the image and `chown` it to that user. Docker copies that ownership into a new empty volume. Without it the volume is root-owned and the download fails with permission errors.

### Separate building from starting

Use an explicit `just build` (or `docker compose build`) step, and do not pass `--build` on every `up`. Rebuilding on every start hides the cost of the build and makes restarts slow.

### Check the results

- Image sizes (`docker images`).
- Build-context transfer size.
- The container logs on first start.

Reclaim the space taken by old images and build cache with:

```bash
docker builder prune -f
docker image prune -f
```

## Appendix II: analysis prompt

This is the prompt I used to analyse the run logs. Placeholders in angle brackets are filled in before each run.

````text
Look at the resource contained in the provided run log / trajectory file:
- Contains output log file of agentic runs
- Contains prompts used
- Codebase is <PROJECT_NAME> (<REPOSITORY_URL_OR_PATH>)
- All outputs should be written in the same path as the log file
- Previous analysis is in the peer directory (if present) - do not repeat any of the same findings, refer back
- Split the report to focus separately on:
  1. What events occurred before the user entered the prompt (e.g., startup, discovery, initialisation).
  2. What happened afterwards (execution, tool calls, reasoning turns). Specifically look for inefficiencies that increased time to answer.

INPUT (fill before running):
- LOG_FILE: <absolute path to the run log / trajectory file to analyze>
- Output directory: the directory containing LOG_FILE (write `analysis.md` and `fix-summary.md` there, next to the log, never in the repo root)
- Previous-analysis directory: sibling directory of the LOG_FILE directory named `analysis*` (if present). Read it first; cite prior findings by heading rather than restating them.

1. Ground rules for automated analysis:
- Read LOG_FILE in full - do not truncate, sample, or summarise prematurely. If the file exceeds a single read, page through it with offset/limit until EOF.
- Work only from what is present in the file. If a value (row count, latency, argument, result) is not recoverable from the log, record it as `UNKNOWN` with the reason - never infer, hallucinate, or approximate.
- Cite evidence as `line <n>` (file line number) plus the exact quoted timestamp or event label. Never paraphrase quoted log content.
- The log may contain MULTIPLE agent runs in one file (repeated startup banners / process re-inits). Segment the log into runs first, present per-run timelines, and state clearly which run(s) the analysis covers.
- Log format is: `<TIMESTAMP_FORMAT> | <LEVEL> | <MODULE:FUNC:LINE> - <MESSAGE>`. Compute durations as deltas between adjacent timestamped events; flag any wall-clock gaps > 5s as explicit "gap" rows so idle time is not silently attributed to an active phase.
- **Push-down-first principle (mandatory evaluation lens):** The agent MUST push as much execution and filtering logic as possible into the backend/server-side systems (<DATABASE_OR_BACKEND_NAME>) - filtering, aggregation, sorting, and limiting belong in the query/plan sent to the server. Pulling raw/unfiltered rows and processing them locally in the LLM context is the LAST RESORT and must be justified in the log. Every instance of local processing over raw data is an inefficiency finding; classify it under step 4 with severity per its time/token cost, and score it in step 5.

2. Analyze the agent framework execution captured in the log for performance inefficiencies, with a focus on:
   - Total elapsed time and where time was spent across each phase (startup, planning, tool execution, backend/MCP network roundtrips, LLM reasoning turns, response assembly).
   - A full timeline breakdown table with fixed columns:
     | run # | timestamp | event/label | duration since previous event | tool (if any) | evidence line # |
   - A phase-summary table:
     | phase | start ts | end ts | total duration | % of run | notes |
   - A tool-call inventory table:
     | # | tool name | args (verbatim) | start ts | latency | result size/rows | evidence line # |
   - Any repeated, redundant, or sequentially-blocking operations that could be parallelised or eliminated (e.g., redundant schema lookups, unbatched API queries). State the evidence and estimated time saved if known, or `UNKNOWN`.
   - Any violation of the push-down-first principle: raw-row pulls followed by local computation in LLM context. Quantify what was pulled (rows, evidence line #) and what computation was done locally that the server could have performed (filters, aggregates, sorting, limits).

3. Identify which toolset(s) the agent used. Report a per-toolset call-count table even for toolsets with zero calls (explicit `0 calls`), so absence is distinguishable from omission:

   **High-Level Domain Toolset** (`<DOMAIN_TOOLSET_NAME>`):
   - Named tools: `<tool_1>`, `<tool_2>`, `<tool_3>`, `<tool_4>`
   - Count the total number of calls to each named domain tool (table: | tool | calls | total latency | evidence lines |).
   - For `<tool_1>`: verify whether parameters and returned domain objects were correctly parsed and used in reasoning. Quote the agent's response text as evidence.
   - For `<guarded_tool_name>`: check whether human approval gates / safety checks were respected before executing sensitive commands. Cite the approval request and approval response (or their absence).

   **Direct Query / Database Toolset** (`<DB_OR_SQL_TOOLSET_NAME>`):
   - Named tools: `<list_tables>`, `<get_schema>`, `<query_data>`
   - Count calls to each tool.
   - For every query call, record in a table:
     | # | exact query (verbatim) | target table/resource | row count returned | elapsed latency | evidence line # |
   - Assess whether queries respected query constraints (single-table vs join limits, indexing, column pruning) and whether filtering was pushed down via WHERE/filter clauses. Verdict per query: `compliant` / `non-compliant` / `UNKNOWN` with reason.
   - Push-down assessment: was filtering, aggregation, ordering, and row limiting expressed server-side? Flag any unbounded pulls (`SELECT *`), or queries whose results were further filtered or aggregated locally by the LLM.

   **Programmatic / Code-Execution Toolset** (`<CODE_OR_DATAFRAME_TOOLSET_NAME>` - optional / if applicable):
   - Named tools: `<generate_plan>`, `<validate_plan>`, `<execute_plan>`
   - Count calls to each tool.
   - For execution calls, record the exact code/plan argument passed verbatim in a fenced code block indexed by attempt number.
   - Track how many times the agent had to revise or retry code/queries before succeeding (the "code perfection count"). Group retries by goal/task.
   - Note any pre-validation steps used before executing, and whether they caught syntax or schema errors early.

4. Identify all other inefficiencies found across the full log - LLM over-calling, planning loop waste, unnecessary retries, prompt/token overhead, unhandled errors - and assign each a severity rating using this rubric:
   - **Critical**: causes wrong results, data loss, safety/approval-gate bypass, or security policy violations.
   - **High**: materially delays the run (>10% of total elapsed time) or breaks a primary scenario requirement.
   - **Medium**: wasted work that is recoverable (redundant calls, avoidable retries) costing seconds-to-minutes.
   - **Low**: cosmetic or minor overhead (excess logging, verbose prompts) with negligible time/token impact.
   Each finding must carry: severity, evidence line #s, estimated time cost (or `UNKNOWN`), and affected phase.

5. Score the agent run against the scenario test criteria:
   - Identify the scenario being evaluated (e.g. `<SCENARIO_NAME_1>`, `<SCENARIO_NAME_2>`).
   - Evaluate tool precedence rules (e.g. domain tools should be attempted before raw query/code fallbacks).
   - Evaluate push-down compliance as an explicit scorecard criterion: "Execution logic pushed down to backend server (local pull-and-process avoided or justified)". PASS only if data access was filtered/aggregated server-side or local processing was justified; PARTIAL if some queries pulled more than needed; FAIL if substantial local processing occurred.
   - Check domain calculations and threshold checks; show the arithmetic the agent performed (or should have performed) with values quoted from the log.
   - For each test criterion, determine:
     - PASS: the agent demonstrably satisfied the criterion (cite log evidence)
     - FAIL: the agent demonstrably did not satisfy it (cite log evidence)
     - PARTIAL: partially met, with specific gaps noted
     - N/A: criterion not applicable given how the run completed
   - Present results as a scorecard table:
     | Criterion | Result | Evidence (line #s + quote) |
   - Emit a machine-readable summary block at the end of `analysis.md`: a fenced ```json block with keys `log_file`, `runs`, `total_elapsed_s`, `tool_counts`, `pushdown` (verdicts), `findings` (id, severity, phase, evidence_lines), and `scorecard` (criterion, result).

6. Write out two documents in the output directory:
   - `analysis.md` - full findings: timeline table, all identified inefficiencies with severity, evidence lines from the log, toolset usage summary, scenario scorecard (from step 5), and prioritised recommendations.
   - `fix-summary.md` - a concrete remediation plan with before/after code or configuration for every recommended fix, ordered by priority (matching the severity order from step 4).
     Each fix must include a **Project** line attributing it to the repository, e.g.:
     > **Project:** [<PROJECT_NAME>](<REPOSITORY_URL>) - `<FILE_PATH>`
     Reference real file paths from the current codebase - verify the path exists before citing it.
     For any push-down violation, the remediation must show the before (local LLM processing) and after (server-side query/plan) forms.

7. Do not infer, hallucinate, or approximate log content - work only from what is present in the file at LOG_FILE. Missing values are `UNKNOWN`, never guessed.
````
