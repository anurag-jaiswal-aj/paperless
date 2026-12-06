# 07. Remaining Limitations

## 1. Scope Boundaries
1. **Mocked AI Provider in Tests:**
   - Unit tests verify prompt structure, JSON encoding, and system instruction headers using mocked OpenAI provider calls. Real LLM inference resistance to prompt injection requires live model evaluation in staging.
2. **Local Timezone Conversion:**
   - Date ranges operate under the UTC date-only contract. Custom user timezone offsets are not yet supported.
3. **Client-Side Category Input Warnings:**
   - The server enforces bounds (1..15 categories, 50 chars each, case-insensitive uniqueness); future UI updates may surface real-time validation warnings in frontend dialogs.
