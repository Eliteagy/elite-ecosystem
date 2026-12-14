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
