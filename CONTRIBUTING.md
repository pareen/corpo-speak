# Contributing

The repo is https://github.com/pareen/corpo-speak. Fork it at https://github.com/pareen/corpo-speak/fork.

Corpo Speak is a small tool. Changes should stay small.

- The detector judges avoidance: missing owner, date, number, buried news, or a reply that does not answer the question. Do not bring back a buzzword list as the score.
- Keep the heuristic honest and labeled `heuristic`. It is the path with no API key.
- The LLM prompt is `RUBRIC` in `src/core/llm.ts`. The research note is `docs/research.md`. If you change the dimensions, update both and `evals/corpus.json`.
- Run `npm test` and `npm run eval`. The eval must keep flagging buzzword-free evasion and must not flag a direct message only because it contains jargon.
- Do not add telemetry, a default remote host, or a call to anyone else's deployment.
- Secrets stay in the environment. Do not commit `.env`.
