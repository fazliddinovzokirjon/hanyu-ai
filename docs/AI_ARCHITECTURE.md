# HanYu AI — AI & Speech Architecture

## 1. Goals

* A tutor that speaks **Uzbek**, teaches **Mandarin**, and adapts to the learner's level.
* Business logic never depends on a specific vendor.
* Every AI answer used by the UI is **structured, validated JSON** — never free text parsed with regex.
* Keys, quotas and costs controlled server-side.

## 2. Layering

```
Controller (/api/v1/ai/*)
   │  DTO validation, auth, rate limit
   ▼
AITutorService ─┬─ AIConversationService  (history, rolling summary, persistence)
AILessonService │  PromptTemplateService  (versioned templates, learner context injection)
AIFeedbackService ─ AIProgressAnalyzer     (mistake extraction → user_mistakes)
   │
   ▼
AIProvider (interface)                       ← the only vendor boundary
   ├─ AnthropicProvider   (official Anthropic Java SDK, structured outputs)
   ├─ OpenAICompatibleProvider (optional, later)
   └─ FakeAIProvider      (deterministic; tests & local dev without keys)
```

```java
public interface AIProvider {
    String id();
    <T> AIResult<T> complete(AIRequest request, Class<T> responseType); // structured output
    boolean isAvailable();
}

public record AIRequest(String systemPrompt, List<AIMessage> messages,
                        JsonSchema outputSchema, int maxTokens, Duration timeout,
                        String purpose /* tutor|lesson|feedback|scenario */) {}

public record AIResult<T>(T value, String model, int inputTokens, int outputTokens,
                          Duration latency) {}
```

Provider is selected via `hanyu.ai.provider=anthropic|fake`. If the key is missing the app
starts with `fake` and the UI shows *“AI ustoz hozircha sozlanmagan”* — it never pretends.

## 3. Default model configuration

| Purpose | Default | Config key |
|---|---|---|
| Tutor chat, scenarios, feedback | `claude-opus-5-5` | `hanyu.ai.model` |
| Low-stakes tasks (titles, summaries) | same model at low effort, or a configured cheaper model | `hanyu.ai.light-model` |

Implementation notes for the Anthropic provider (Phase 6):

* Use the official Java SDK (`com.anthropic:anthropic-java`); no hand-rolled HTTP.
* Structured outputs via `output_config.format` (JSON schema) — no assistant prefill.
* Adaptive thinking is the default on current models; tune `output_config.effort`
  (e.g. `low` for chat turns, `medium` for evaluations).
* Handle `stop_reason == "refusal"` and `max_tokens` before reading content.
* Use prompt caching for the stable system prompt + learner profile prefix.

## 4. Structured response contracts

### Tutor reply

```json
{
  "reply_uz": "Juda yaxshi! Endi oʻzingizni tanishtiring.",
  "chinese": "很好！",
  "pinyin": "Hěn hǎo!",
  "uzbekTranslation": "Juda yaxshi!",
  "explanation": "很 (hěn) — 'juda', 好 (hǎo) — 'yaxshi'.",
  "corrections": [
    { "original": "我是叫Ali", "corrected": "我叫Ali", "pinyin": "Wǒ jiào Ali",
      "explanation_uz": "叫 bilan 是 birga ishlatilmaydi.", "category": "WORD_ORDER" }
  ],
  "examples": [ { "chinese": "我叫…", "pinyin": "Wǒ jiào…", "uzbek": "Mening ismim…" } ],
  "suggestedExercise": { "type": "REPLY", "prompt_uz": "Ismingizni ayting: 我叫…" },
  "newVocabulary": [ { "hanzi": "叫", "pinyin": "jiào", "uzbek": "atamoq, chaqirmoq" } ],
  "confidence": "high"
}
```

### Scenario turn

```json
{ "npc_line": { "chinese": "…", "pinyin": "…", "uzbek": "…" },
  "corrections": [], "hint_uz": "…", "objective_progress": 0.4, "finished": false }
```

### Scenario evaluation

```json
{ "score": 78, "strengths_uz": ["…"], "improve_uz": ["…"], "phrases_to_review": [ … ] }
```

Validation pipeline: JSON schema → Bean Validation on the DTO → **Pinyin sanity check**
(every `pinyin` field parsed by our syllable table; tone marks consistent with `chinese`
length) → if invalid, one repair retry, then a safe fallback message.

## 5. Prompting strategy (PromptTemplateService)

Templates are versioned files (`prompts/tutor.v1.md`) with placeholders:

* `{learner.level}`, `{learner.stage}`, `{known_words}` (top-N recently learned),
  `{recurring_mistakes}`, `{lesson_focus}`.
* Rules: respond in Uzbek (Latin); Chinese always with Pinyin + Uzbek translation;
  ≤ 3 new words per reply at Stage 1–2; prefer vocabulary the learner already knows;
  correct gently, one key point per turn; say when unsure.
* Scenario templates define persona (taxi driver, doctor…), objective, allowed vocabulary
  ceiling, and when to end.

## 6. Memory

* Last *N* messages verbatim + a rolling `conversations.summary` regenerated every ~10 turns.
* Learner model built from DB, not from the LLM: level, SRS stats, `user_mistakes` top 5.
* `AIProgressAnalyzer` stores corrections from structured replies into `user_mistakes`
  (category + example), which drive recommendations (Phase 9).

## 7. Guardrails & operations

| Concern | Mechanism |
|---|---|
| Key management | env var only (`ANTHROPIC_API_KEY`), never sent to client, never logged |
| Rate limiting | Bucket4j: e.g. 20 AI requests / 10 min / user |
| Quotas & cost | `ai_usage` per user/day; hard daily token cap; cost computed from configured per-MTok prices |
| Timeouts | per-request timeout (30 s chat), SDK retries for transient errors |
| Input validation | max message length 1 000 chars, conversation length cap |
| Output validation | schema + pinyin checks above |
| Monitoring | log model, tokens, latency, refusal/stop reason per call (no message content in logs) |
| Privacy | users can delete conversations; content not used for anything but their tutoring |

## 8. Speech architecture

```java
interface TextToSpeechProvider  { AudioClip synthesize(String text, Voice voice, double rate); }
interface SpeechToTextProvider  { Transcript transcribe(AudioInput audio, String languageTag); }
interface PronunciationEvaluationProvider { Optional<PronunciationReport> evaluate(AudioInput audio, String referenceText); }
```

| Capability | Phase 1–5 | Later (configurable) |
|---|---|---|
| TTS | Browser `speechSynthesis` with a `zh-CN` voice (client-side fallback); pre-generated audio files for curated content | Cloud neural TTS (e.g. Azure / Google) via `TextToSpeechProvider`, cached by `audio_key` |
| STT | Browser Web Speech API where available (Chrome/Edge/Safari) | Server STT provider (Whisper-class or cloud) |
| Pronunciation scoring | **Not claimed.** Feedback = recognized text vs target: character-level diff, pinyin of what was recognized, tone mismatches inferred *only* from recognised characters, labelled as approximate | A provider that genuinely returns phoneme/tone scores (e.g. Azure Pronunciation Assessment) enabled by feature flag |

Graceful fallbacks: if no zh-CN voice exists on the device, the UI says so and offers
server audio; if STT is unavailable the speaking screen switches to "listen & repeat"
self-assessment mode.
