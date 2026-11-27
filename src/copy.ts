export function databaseRequired(): string {
  return [
    "This needs a database on your deployment. Nothing is stored yet, so there is no card and no report of live messages.",
    "Set CORPO_DATABASE_URL to a Postgres connection string. A free one: create a project at https://neon.tech and copy the connection string. Tables are created on first use.",
    "CORPO_RETENTION=full keeps the message. scores keeps the score, the tactics, and short spans, not the text. none stores nothing, and a card still cannot be built.",
    "Until that URL is set, check still scores one sentence, and reactions still fire.",
  ].join("\n");
}

export function retentionBlocksHistory(): string {
  return "CORPO_RETENTION is none, so messages are scored and then dropped. Set it to full or scores, with CORPO_DATABASE_URL, before a card or a report can be built. Neon (https://neon.tech) has a free Postgres.";
}
