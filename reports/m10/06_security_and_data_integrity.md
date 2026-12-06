# 06. Security and Data Integrity

## 1. Overview
Milestone 10 enforces data integrity and defensive boundaries across both client and server AI workflows.

## 2. Threat Analysis and Mitigations

### 2.1 Prompt Injection and DoS via `allowedCategories`
- **Threat:** Malicious users injecting prompt instructions, giant paragraphs, or thousand-element arrays into `allowedCategories` to exploit LLM context windows or inflate inference costs.
- **Mitigation:**
  - Maximum 15 categories.
  - Maximum 50 characters per category.
  - Required non-empty string type.
  - Strict deduplication (case-insensitive).
  - Validation executed before any database query or AI service invocation.

### 2.2 Date-Range Desynchronization & Leaks
- **Threat:** A user filters responses for Q1 2026, but AI insights summarize responses from all time or an arbitrary window, misleading administrators or exposing trends from out-of-scope periods.
- **Mitigation:**
  - `Responses.jsx` guarantees that `dateQs = buildDateQuery(appliedRange)` is appended to all AI endpoints (`summary`, `themes`, `categorize`).
  - Draft dates entered in datepicker inputs do not alter AI queries until the user explicitly clicks `Apply`.
  - Clearing the filter resets `appliedRange` and reverts all AI queries to empty date bounds.

### 2.3 Race Conditions and Out-of-Order Overwrite
- **Threat:** A user requests AI insights on Date Range A (slow network/inference), switches to Date Range B and requests insights (faster response), and then Range A's response arrives later, overwriting Range B's data with stale insights.
- **Mitigation:**
  - Sequence tracking via React refs (`summarySeqRef`, `themesSeqRef`, `categoriesSeqRef`).
  - Stale responses are discarded if their sequence number does not match `seqRef.current`.
  - AI insight states are cleared immediately when `handleApplyDateFilter` or `handleClearDateFilter` is called.

### 2.4 Date Injection & Overflow
- **Threat:** Submitting malformed dates (`2026-02-30`, `null`, invalid strings, reversed bounds) could bypass MongoDB index optimizations, trigger database exceptions, or return inconsistent ranges.
- **Mitigation:**
  - `server/src/utils/dateRange.js` strictly parses calendar dates using regex and UTC `Date` verification.
  - Half-open `$lt` upper boundary prevents date-overflow ambiguity.
  - Inverted ranges (`startDate > endDate`) return HTTP 400 fail-closed.
