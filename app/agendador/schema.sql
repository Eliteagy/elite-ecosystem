CREATE TABLE IF NOT EXISTS tarefa (
  id TEXT PRIMARY KEY, video_id TEXT NOT NULL, rede TEXT NOT NULL, quando TEXT NOT NULL,
  passo TEXT NOT NULL DEFAULT 'inicio', estado TEXT NOT NULL DEFAULT 'agendado',
  texto TEXT NOT NULL, opcoes TEXT NOT NULL, conta_cifrada TEXT NOT NULL, dados TEXT NOT NULL DEFAULT '{}',
  link TEXT, erro TEXT, tentativas INTEGER NOT NULL DEFAULT 0, bloqueio INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS tarefa_quando ON tarefa (estado, quando);
-- Link de ligação dos clientes (convites.ts)
CREATE TABLE IF NOT EXISTS app_rede (grupo TEXT PRIMARY KEY, cred_cifrada TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS convite (id TEXT PRIMARY KEY, cliente INTEGER NOT NULL, nome TEXT NOT NULL, redes TEXT NOT NULL, chave_publica TEXT NOT NULL, expira TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_remoto (state TEXT PRIMARY KEY, convite_id TEXT NOT NULL, grupo TEXT NOT NULL, verifier TEXT NOT NULL, expira TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ligacao (id INTEGER PRIMARY KEY AUTOINCREMENT, convite_id TEXT NOT NULL, cliente INTEGER NOT NULL, carga TEXT NOT NULL, criado_em TEXT NOT NULL DEFAULT (datetime('now')));
-- Automações Instagram (src/ig/motor.ts, SCHEMA_IG)
CREATE TABLE IF NOT EXISTS ig_conta (id TEXT PRIMARY KEY, nome TEXT NOT NULL, cliente TEXT NOT NULL DEFAULT '', token_cifrado TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'ok', erro TEXT, atualizado_em TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS ig_regra (id TEXT PRIMARY KEY, conta TEXT NOT NULL, dados TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 1, atualizado_em TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS ig_disparo (
  id TEXT PRIMARY KEY, regra TEXT NOT NULL, conta TEXT NOT NULL, media TEXT NOT NULL, comentario TEXT NOT NULL UNIQUE,
  pessoa TEXT NOT NULL, nome TEXT NOT NULL DEFAULT '', texto TEXT NOT NULL DEFAULT '', igsid TEXT,
  estado TEXT NOT NULL, passo INTEGER NOT NULL DEFAULT 0, email TEXT, erro TEXT, tentativas INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL, enviado_em TEXT, atualizado_em TEXT NOT NULL,
  UNIQUE (regra, media, pessoa)
);
CREATE INDEX IF NOT EXISTS ig_disparo_estado ON ig_disparo (estado, criado_em);
CREATE INDEX IF NOT EXISTS ig_disparo_igsid ON ig_disparo (conta, igsid, estado);
