CREATE TABLE IF NOT EXISTS tarefa (
  id TEXT PRIMARY KEY, video_id TEXT NOT NULL, rede TEXT NOT NULL, quando TEXT NOT NULL,
  passo TEXT NOT NULL DEFAULT 'inicio', estado TEXT NOT NULL DEFAULT 'agendado',
  texto TEXT NOT NULL, opcoes TEXT NOT NULL, conta_cifrada TEXT NOT NULL, dados TEXT NOT NULL DEFAULT '{}',
  link TEXT, erro TEXT, tentativas INTEGER NOT NULL DEFAULT 0, bloqueio INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS tarefa_quando ON tarefa (estado, quando);
