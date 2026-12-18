export interface Migracao {
  versao: number
  nome: string
  sql: string
}

/** So se acrescenta. Nunca se edita nem se remove uma migracao ja publicada. */
export const MIGRACOES: Migracao[] = [
  {
    versao: 1,
    nome: 'base_v1',
    sql: `
CREATE TABLE IF NOT EXISTS espaco (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL UNIQUE,
  sigla TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT
);
CREATE TABLE IF NOT EXISTS marca (
  id INTEGER PRIMARY KEY,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  nome TEXT NOT NULL,
  lingua TEXT NOT NULL DEFAULT 'pt-PT',
  mercado TEXT,
  descricao TEXT NOT NULL DEFAULT '',
  nicho TEXT,
  oferta TEXT,
  tom TEXT,
  palavras_proibidas TEXT,
  cores TEXT,
  logo TEXT,
  fontes TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT,
  UNIQUE (espaco_id, nome)
);
CREATE TABLE IF NOT EXISTS prova (
  id INTEGER PRIMARY KEY,
  marca_id INTEGER NOT NULL REFERENCES marca(id),
  afirmacao TEXT NOT NULL,
  numero TEXT,
  fonte TEXT NOT NULL,
  data TEXT,
  cliente TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('verificada','pendente')),
  nota TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT,
  UNIQUE (marca_id, afirmacao)
);
CREATE TABLE IF NOT EXISTS referencia (
  id INTEGER PRIMARY KEY,
  marca_id INTEGER REFERENCES marca(id),
  plataforma TEXT NOT NULL,
  anunciante TEXT,
  formato TEXT,
  texto TEXT,
  media TEXT,
  fonte_url TEXT,
  primeiro_visto TEXT,
  ultimo_visto TEXT,
  dias_activo INTEGER,
  n_variantes INTEGER,
  alcance_ue INTEGER,
  etiquetas TEXT,
  score REAL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT
);
CREATE TABLE IF NOT EXISTS referencia_visto (
  id INTEGER PRIMARY KEY,
  referencia_id INTEGER NOT NULL REFERENCES referencia(id),
  data TEXT NOT NULL,
  activo INTEGER NOT NULL,
  UNIQUE (referencia_id, data)
);
CREATE TABLE IF NOT EXISTS briefing (
  id INTEGER PRIMARY KEY,
  marca_id INTEGER NOT NULL REFERENCES marca(id),
  funil TEXT,
  publico TEXT,
  consciencia TEXT,
  provas_ids TEXT,
  referencias_ids TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT
);
CREATE TABLE IF NOT EXISTS conceito (
  id INTEGER PRIMARY KEY,
  briefing_id INTEGER NOT NULL REFERENCES briefing(id),
  angulo TEXT NOT NULL,
  ideia_central TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT
);
CREATE TABLE IF NOT EXISTS variante (
  id INTEGER PRIMARY KEY,
  conceito_id INTEGER NOT NULL REFERENCES conceito(id),
  motor TEXT NOT NULL CHECK (motor IN ('claude','codex')),
  estado TEXT NOT NULL DEFAULT 'rascunho'
    CHECK (estado IN ('rascunho','aprovada','exportada','na_meta','arquivada','bloqueada')),
  slots TEXT,
  texto_principal TEXT,
  titulo TEXT,
  descricao TEXT,
  cta TEXT,
  formato TEXT,
  modelo_visual TEXT,
  etiquetas TEXT,
  nota_critico REAL,
  nota_codex REAL,
  veredicto_politicas TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS activo (
  id INTEGER PRIMARY KEY,
  variante_id INTEGER NOT NULL REFERENCES variante(id),
  ficheiro TEXT NOT NULL,
  tipo TEXT,
  largura INTEGER,
  altura INTEGER,
  hash TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT
);
CREATE TABLE IF NOT EXISTS coleccao (
  id INTEGER PRIMARY KEY,
  marca_id INTEGER NOT NULL REFERENCES marca(id),
  nome TEXT NOT NULL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado_em TEXT,
  UNIQUE (marca_id, nome)
);
CREATE TABLE IF NOT EXISTS variante_coleccao (
  variante_id INTEGER NOT NULL REFERENCES variante(id),
  coleccao_id INTEGER NOT NULL REFERENCES coleccao(id),
  PRIMARY KEY (variante_id, coleccao_id)
);
CREATE TABLE IF NOT EXISTS tarefa (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL DEFAULT 'fila' CHECK (estado IN ('fila','a_correr','feita','falhou')),
  tentativas INTEGER NOT NULL DEFAULT 0,
  resultado TEXT,
  erro TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  iniciado_em TEXT,
  terminado_em TEXT
);
CREATE INDEX IF NOT EXISTS ix_tarefa_estado ON tarefa(estado, id);
CREATE TABLE IF NOT EXISTS registo_motor (
  id INTEGER PRIMARY KEY,
  quando TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  motor TEXT NOT NULL CHECK (motor IN ('claude','codex')),
  papel TEXT NOT NULL,
  ms INTEGER NOT NULL,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_cache_create INTEGER NOT NULL DEFAULT 0,
  tokens_cache_read INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  tokens_total INTEGER NOT NULL DEFAULT 0,
  custo_usd REAL,
  ok INTEGER NOT NULL,
  erro TEXT,
  alarme_custo INTEGER NOT NULL DEFAULT 0
);
`,
  },
  {
    versao: 2,
    nome: 'scripts_v1',
    sql: `
CREATE TABLE IF NOT EXISTS scripts (
  id INTEGER PRIMARY KEY,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  titulo TEXT NOT NULL,
  formato TEXT NOT NULL DEFAULT 'video-split',
  estado TEXT NOT NULL DEFAULT 'draft' CHECK (estado IN ('draft','recorded','edited')),
  ganchos TEXT NOT NULL DEFAULT '[]',
  blocos TEXT NOT NULL DEFAULT '[]',
  video_path TEXT,
  notas TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (espaco_id, titulo)
);
`,
  },
  {
    versao: 3,
    nome: 'scripts_matriz_v1',
    sql: `
ALTER TABLE scripts ADD COLUMN prefixo TEXT NOT NULL DEFAULT '';
ALTER TABLE scripts ADD COLUMN corpos TEXT NOT NULL DEFAULT '[]';
ALTER TABLE scripts ADD COLUMN ctas TEXT NOT NULL DEFAULT '[]';
ALTER TABLE scripts ADD COLUMN variantes TEXT NOT NULL DEFAULT '[]';
ALTER TABLE scripts ADD COLUMN semente_v3 INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    versao: 4,
    nome: 'criativos_v1',
    sql: `
CREATE TABLE IF NOT EXISTS criativos (
  id INTEGER PRIMARY KEY,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  nicho TEXT NOT NULL,
  codigo TEXT NOT NULL,
  modelo TEXT NOT NULL,
  formato TEXT NOT NULL CHECK (formato IN ('feed','story')),
  campos TEXT NOT NULL DEFAULT '{}',
  estado TEXT NOT NULL DEFAULT 'draft' CHECK (estado IN ('draft','ready','live','paused')),
  png_path TEXT,
  notas TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (espaco_id, codigo)
);
`,
  },
  {
    versao: 5,
    nome: 'criativos_editado',
    sql: `ALTER TABLE criativos ADD COLUMN editado INTEGER NOT NULL DEFAULT 0;`,
  },
  {
    versao: 6,
    nome: 'validacao_v1',
    sql: `
ALTER TABLE criativos ADD COLUMN autor TEXT NOT NULL DEFAULT 'claude';
ALTER TABLE criativos ADD COLUMN pai_id INTEGER;
CREATE TABLE IF NOT EXISTS validacao (
  id INTEGER PRIMARY KEY,
  criativo_id INTEGER NOT NULL REFERENCES criativos(id),
  dimensao TEXT NOT NULL CHECK (dimensao IN ('i','e','c','d','x','r')),
  veredicto TEXT NOT NULL CHECK (veredicto IN ('ok','nao')),
  motivo TEXT,
  texto TEXT,
  origem TEXT NOT NULL CHECK (origem IN ('app','telegram')),
  em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_validacao_criativo ON validacao(criativo_id, dimensao, id);
CREATE TRIGGER IF NOT EXISTS validacao_sem_alterar BEFORE UPDATE ON validacao BEGIN SELECT RAISE(ABORT, 'validacao is append-only'); END;
CREATE TRIGGER IF NOT EXISTS validacao_sem_apagar BEFORE DELETE ON validacao BEGIN SELECT RAISE(ABORT, 'validacao is append-only'); END;
`,
  },
  {
    versao: 7,
    nome: 'create_v1',
    sql: `
CREATE TABLE IF NOT EXISTS criativo_versoes (
  id INTEGER PRIMARY KEY,
  criativo_id INTEGER NOT NULL REFERENCES criativos(id),
  modelo TEXT NOT NULL,
  formato TEXT NOT NULL,
  campos TEXT NOT NULL,
  rotulo TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_versoes_criativo ON criativo_versoes(criativo_id, id);
CREATE TABLE IF NOT EXISTS templates_meus (
  id INTEGER PRIMARY KEY,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  nome TEXT NOT NULL,
  modelo TEXT NOT NULL,
  formato TEXT NOT NULL,
  campos TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
UPDATE marca SET lingua = 'en' WHERE lingua <> 'en' AND espaco_id IN (SELECT id FROM espaco WHERE nome = 'Espaço Terceiro');
`,
  },
  {
    versao: 8,
    nome: 'copiloto_custos_v1',
    sql: `
ALTER TABLE registo_motor ADD COLUMN espaco_id INTEGER;
CREATE TABLE IF NOT EXISTS copiloto_msg (
  id INTEGER PRIMARY KEY,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  papel TEXT NOT NULL CHECK (papel IN ('user','assistant','card','confirm')),
  conteudo TEXT NOT NULL DEFAULT '',
  extra TEXT,
  custo_usd REAL,
  tokens INTEGER,
  criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_copiloto_msg_espaco ON copiloto_msg(espaco_id, id);
CREATE TABLE IF NOT EXISTS config_app (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
`,
  },
  {
    versao: 9,
    nome: 'ligacao_meta_v1',
    sql: `
CREATE TABLE IF NOT EXISTS ligacao_meta (
  espaco_id INTEGER PRIMARY KEY REFERENCES espaco(id),
  business_id TEXT,
  conta_id TEXT,
  pagina_id TEXT,
  instagram_id TEXT,
  pixel_id TEXT,
  token_cifrado BLOB,
  teste TEXT CHECK (teste IS NULL OR teste IN ('ligada','erro')),
  conta_nome TEXT,
  conta_estado TEXT,
  moeda TEXT,
  scopes TEXT NOT NULL DEFAULT '[]',
  erro TEXT,
  testada_em TEXT,
  ultima_leitura TEXT,
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS metricas_anuncio (
  id INTEGER PRIMARY KEY,
  lido_em TEXT NOT NULL,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  anuncio_id TEXT NOT NULL,
  anuncio_nome TEXT NOT NULL,
  codigo TEXT,
  gasto REAL NOT NULL,
  impressoes INTEGER NOT NULL,
  cliques INTEGER NOT NULL,
  ctr REAL,
  leads INTEGER NOT NULL,
  cpl REAL,
  moeda TEXT,
  janela_dias INTEGER NOT NULL DEFAULT 30
);
CREATE INDEX IF NOT EXISTS ix_metricas_espaco ON metricas_anuncio(espaco_id, lido_em);
CREATE TABLE IF NOT EXISTS registo_meta (
  id INTEGER PRIMARY KEY,
  quando TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  quem TEXT NOT NULL,
  espaco_id INTEGER,
  metodo TEXT NOT NULL,
  caminho TEXT NOT NULL,
  status INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  nota TEXT
);
CREATE TRIGGER IF NOT EXISTS metricas_sem_alterar BEFORE UPDATE ON metricas_anuncio BEGIN SELECT RAISE(ABORT, 'metricas_anuncio is append-only'); END;
CREATE TRIGGER IF NOT EXISTS metricas_sem_apagar BEFORE DELETE ON metricas_anuncio BEGIN SELECT RAISE(ABORT, 'metricas_anuncio is append-only'); END;
CREATE TRIGGER IF NOT EXISTS registo_meta_sem_alterar BEFORE UPDATE ON registo_meta BEGIN SELECT RAISE(ABORT, 'registo_meta is append-only'); END;
CREATE TRIGGER IF NOT EXISTS registo_meta_sem_apagar BEFORE DELETE ON registo_meta BEGIN SELECT RAISE(ABORT, 'registo_meta is append-only'); END;
`,
  },
  {
    versao: 10,
    nome: 'recomendacao_spy_v1',
    sql: `
CREATE TABLE IF NOT EXISTS recomendacao (
  id TEXT PRIMARY KEY,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  origem TEXT NOT NULL CHECK (origem IN ('meta','tiktok','link','ficheiro','telegram')),
  url TEXT NOT NULL DEFAULT '',
  anunciante TEXT NOT NULL DEFAULT '',
  inicio TEXT,
  dias INTEGER,
  tipo TEXT NOT NULL DEFAULT 'estatico' CHECK (tipo IN ('estatico','video','carrossel')),
  estilos TEXT NOT NULL DEFAULT '[]',
  nota TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'novo' CHECK (estado IN ('novo','a_analisar','virou_template','virou_guiao','em_teste')),
  ficheiros TEXT NOT NULL DEFAULT '[]',
  chave TEXT UNIQUE,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_recomendacao_espaco ON recomendacao(espaco_id, criado_em);
CREATE TABLE IF NOT EXISTS anunciante_seguido (
  id INTEGER PRIMARY KEY,
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  nome TEXT NOT NULL,
  url TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1,
  ultima_visita TEXT,
  ultimos_novos INTEGER,
  UNIQUE (espaco_id, nome)
);
`,
  },
  {
    versao: 11,
    nome: 'marca_ficha_v1',
    sql: `
ALTER TABLE marca ADD COLUMN ficha TEXT NOT NULL DEFAULT '{}';
ALTER TABLE marca ADD COLUMN ficha_semeada INTEGER NOT NULL DEFAULT 0;
`,
  },
  {
    // Cache da leitura completa da Meta (estrutura + insights por anuncio). Aditivo: nao toca em nenhuma tabela existente.
    // Cada leitura SUBSTITUI as linhas do espaco (snapshot); nao ha triggers append-only porque isto e cache, nao dados do utilizador.
    versao: 12,
    nome: 'meta_painel_v1',
    sql: `
CREATE TABLE IF NOT EXISTS meta_campanha (
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  lido_em TEXT NOT NULL,
  id TEXT NOT NULL,
  nome TEXT NOT NULL DEFAULT '',
  objetivo TEXT,
  estado TEXT,
  estado_efetivo TEXT,
  orcamento_diario INTEGER,
  orcamento_total INTEGER,
  inicio TEXT,
  fim TEXT,
  criada_em TEXT,
  PRIMARY KEY (espaco_id, id)
);
CREATE TABLE IF NOT EXISTS meta_conjunto (
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  lido_em TEXT NOT NULL,
  id TEXT NOT NULL,
  nome TEXT NOT NULL DEFAULT '',
  campanha_id TEXT,
  estado TEXT,
  estado_efetivo TEXT,
  meta_otimizacao TEXT,
  tipo_destino TEXT,
  orcamento_diario INTEGER,
  orcamento_total INTEGER,
  inicio TEXT,
  fim TEXT,
  PRIMARY KEY (espaco_id, id)
);
CREATE TABLE IF NOT EXISTS meta_anuncio (
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  lido_em TEXT NOT NULL,
  id TEXT NOT NULL,
  nome TEXT NOT NULL DEFAULT '',
  conjunto_id TEXT,
  campanha_id TEXT,
  estado TEXT,
  estado_efetivo TEXT,
  criada_em TEXT,
  criativo_id TEXT,
  criativo_titulo TEXT,
  criativo_texto TEXT,
  criativo_miniatura TEXT,
  criativo_tipo TEXT,
  criativo_cta TEXT,
  PRIMARY KEY (espaco_id, id)
);
CREATE TABLE IF NOT EXISTS meta_insight_total (
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  lido_em TEXT NOT NULL,
  anuncio_id TEXT NOT NULL,
  anuncio_nome TEXT NOT NULL DEFAULT '',
  conjunto_id TEXT,
  conjunto_nome TEXT,
  campanha_id TEXT,
  campanha_nome TEXT,
  gasto REAL NOT NULL DEFAULT 0,
  impressoes INTEGER NOT NULL DEFAULT 0,
  alcance INTEGER NOT NULL DEFAULT 0,
  frequencia REAL,
  cliques INTEGER NOT NULL DEFAULT 0,
  cliques_link INTEGER NOT NULL DEFAULT 0,
  ctr REAL,
  cpc REAL,
  cpm REAL,
  leads INTEGER NOT NULL DEFAULT 0,
  acoes TEXT NOT NULL DEFAULT '[]',
  custos_acao TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (espaco_id, anuncio_id)
);
CREATE TABLE IF NOT EXISTS meta_insight_dia (
  espaco_id INTEGER NOT NULL REFERENCES espaco(id),
  lido_em TEXT NOT NULL,
  dia TEXT NOT NULL,
  anuncio_id TEXT NOT NULL,
  anuncio_nome TEXT NOT NULL DEFAULT '',
  conjunto_id TEXT,
  conjunto_nome TEXT,
  campanha_id TEXT,
  campanha_nome TEXT,
  gasto REAL NOT NULL DEFAULT 0,
  impressoes INTEGER NOT NULL DEFAULT 0,
  alcance INTEGER NOT NULL DEFAULT 0,
  frequencia REAL,
  cliques INTEGER NOT NULL DEFAULT 0,
  cliques_link INTEGER NOT NULL DEFAULT 0,
  ctr REAL,
  cpc REAL,
  cpm REAL,
  leads INTEGER NOT NULL DEFAULT 0,
  acoes TEXT NOT NULL DEFAULT '[]',
  custos_acao TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (espaco_id, anuncio_id, dia)
);
CREATE INDEX IF NOT EXISTS ix_meta_insight_dia_espaco ON meta_insight_dia(espaco_id, dia);
`,
  },
  {
    // Veredicto do dono sobre cada vencedor da biblioteca. Aditivo: tabela nova, nao toca em nada existente.
    versao: 13,
    nome: 'vencedor_veredicto_v1',
    sql: `
CREATE TABLE IF NOT EXISTS vencedor_veredicto (
  pasta TEXT PRIMARY KEY,
  veredicto TEXT NOT NULL CHECK (veredicto IN ('sim','nao')),
  nota TEXT NOT NULL DEFAULT '',
  atualizado_em TEXT NOT NULL
);
`,
  },
  {
    // Elite Ecosystem, área Conteúdo: biblioteca de hooks, estruturas de anúncio, estratégias e carrosséis. Só tabelas novas.
    versao: 14,
    nome: 'conteudo_v1',
    sql: `
CREATE TABLE IF NOT EXISTS hook (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  texto TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('resultado','curiosidade','dor','prova','contraste','pergunta')),
  papel TEXT NOT NULL DEFAULT '',
  nicho TEXT NOT NULL DEFAULT '',
  perfil TEXT NOT NULL DEFAULT '',
  fonte TEXT NOT NULL DEFAULT '',
  funcionou INTEGER NOT NULL DEFAULT 0,
  nota TEXT NOT NULL DEFAULT '',
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_hook_texto ON hook(texto);
CREATE TABLE IF NOT EXISTS estrutura_anuncio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE,
  resumo TEXT NOT NULL DEFAULT '',
  formato TEXT NOT NULL DEFAULT '',
  passos TEXT NOT NULL DEFAULT '[]',
  fonte TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS estrategia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  modelo TEXT NOT NULL,
  cliente TEXT NOT NULL DEFAULT '',
  mantra TEXT NOT NULL DEFAULT '',
  interesses TEXT NOT NULL DEFAULT '[]',
  ao_vivo TEXT NOT NULL DEFAULT '[]',
  semana TEXT NOT NULL DEFAULT '[]',
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS carrossel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template TEXT NOT NULL,
  cliente TEXT NOT NULL DEFAULT '',
  tema TEXT NOT NULL DEFAULT '',
  handle TEXT NOT NULL DEFAULT '',
  slides TEXT NOT NULL DEFAULT '[]',
  exportado_em TEXT,
  pasta TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
`,
  },
  {
    // Elite Ecosystem: Pesquisa (chat) e Engenharia reversa (fila de análises). Só tabelas novas.
    versao: 15,
    nome: 'pesquisa_reverse_v1',
    sql: `
CREATE TABLE IF NOT EXISTS pesquisa_msg (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversa TEXT NOT NULL,
  papel TEXT NOT NULL CHECK (papel IN ('user','assistant')),
  texto TEXT NOT NULL,
  ferramentas TEXT NOT NULL DEFAULT '[]',
  fontes TEXT NOT NULL DEFAULT '[]',
  custo_usd REAL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_pesquisa_msg_conversa ON pesquisa_msg(conversa, id);
CREATE TABLE IF NOT EXISTS reverse_analise (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alvo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('video','site','app')),
  nome TEXT NOT NULL DEFAULT '',
  foco TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'fila' CHECK (estado IN ('fila','a-correr','pronto','erro')),
  passo TEXT NOT NULL DEFAULT '',
  relatorio TEXT NOT NULL DEFAULT '',
  pasta TEXT,
  erro TEXT,
  custo_usd REAL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  acabado_em TEXT
);
`,
  },
  {
    // Biblioteca da engenharia reversa: liga cada análise à pasta do vídeo (referencias-video) e marca as importadas.
    versao: 16,
    nome: 'reverse_biblioteca_v1',
    sql: `
ALTER TABLE reverse_analise ADD COLUMN pasta_video TEXT;
ALTER TABLE reverse_analise ADD COLUMN origem TEXT NOT NULL DEFAULT 'app';
CREATE UNIQUE INDEX IF NOT EXISTS ux_reverse_pasta_video ON reverse_analise(pasta_video) WHERE pasta_video IS NOT NULL;
`,
  },
  {
    // Engenharia reversa v2: tipos novos (anúncios de uma marca, funil, comparação), guardados importados com
    // ficha rápida (miniatura, duração, descrição) e sites vigiados. O SQLite não muda um CHECK: a tabela é
    // refeita e os dados copiados por inteiro.
    versao: 17,
    nome: 'reverse_v2',
    sql: `
CREATE TABLE reverse_analise_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alvo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('video','site','app','anuncios','funil','comparacao')),
  nome TEXT NOT NULL DEFAULT '',
  foco TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'fila' CHECK (estado IN ('fila','a-correr','pronto','erro')),
  passo TEXT NOT NULL DEFAULT '',
  relatorio TEXT NOT NULL DEFAULT '',
  pasta TEXT,
  erro TEXT,
  custo_usd REAL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  acabado_em TEXT,
  pasta_video TEXT,
  origem TEXT NOT NULL DEFAULT 'app',
  miniatura TEXT,
  duracao_seg INTEGER,
  descricao TEXT NOT NULL DEFAULT ''
);
INSERT INTO reverse_analise_v2 (id, alvo, tipo, nome, foco, estado, passo, relatorio, pasta, erro, custo_usd, criado_em, acabado_em, pasta_video, origem)
  SELECT id, alvo, tipo, nome, foco, estado, passo, relatorio, pasta, erro, custo_usd, criado_em, acabado_em, pasta_video, origem FROM reverse_analise;
DROP TABLE reverse_analise;
ALTER TABLE reverse_analise_v2 RENAME TO reverse_analise;
CREATE UNIQUE INDEX IF NOT EXISTS ux_reverse_pasta_video ON reverse_analise(pasta_video) WHERE pasta_video IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_reverse_guardado ON reverse_analise(alvo) WHERE origem = 'guardado';
CREATE TABLE IF NOT EXISTS vigia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL DEFAULT '',
  intervalo_dias INTEGER NOT NULL DEFAULT 7,
  ativo INTEGER NOT NULL DEFAULT 1,
  ultimo_em TEXT,
  ultimo_hash TEXT,
  ultima_mudanca_em TEXT,
  erro TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
`,
  },
  {
    // Agência → Verificar emails (Reacher): o último resultado de cada email. Só tabela nova.
    versao: 18,
    nome: 'email_check_v1',
    sql: `
CREATE TABLE IF NOT EXISTS email_check (
  email TEXT PRIMARY KEY,
  estado TEXT NOT NULL CHECK (estado IN ('safe','risky','invalid','unknown')),
  motivos TEXT NOT NULL DEFAULT '[]',
  verificado_em TEXT NOT NULL
);
`,
  },
  {
    // Conteúdo → Publicar: um vídeo, várias redes. Um estado por rede (fila, agendado, a enviar, publicado, erro). Só tabelas novas.
    versao: 19,
    nome: 'publicar_v1',
    sql: `
CREATE TABLE IF NOT EXISTS publicacao (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ficheiro TEXT NOT NULL,
  agendado_para TEXT,
  pedido TEXT NOT NULL DEFAULT '{}',
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS publicacao_rede (
  publicacao_id INTEGER NOT NULL REFERENCES publicacao(id) ON DELETE CASCADE,
  rede TEXT NOT NULL CHECK (rede IN ('youtube','tiktok','instagram','facebook','linkedin')),
  estado TEXT NOT NULL CHECK (estado IN ('fila','agendado','a_enviar','a_processar','publicado','erro')),
  progresso INTEGER NOT NULL DEFAULT 0,
  link TEXT,
  erro TEXT,
  PRIMARY KEY (publicacao_id, rede)
);
CREATE INDEX IF NOT EXISTS idx_publicacao_rede_estado ON publicacao_rede(estado);
`,
  },
  {
    // Engenharia reversa v3: tipos novos (perfil de concorrente, anúncios TikTok, landing → template, thumbnails do
    // YouTube, áudios em tendência) e contas a acompanhar (seguidores semana a semana). O CHECK do tipo muda: tabela refeita.
    versao: 20,
    nome: 'reverse_v3_contas',
    sql: `
CREATE TABLE reverse_analise_v3 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alvo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('video','site','app','anuncios','funil','comparacao','perfil','tiktokAds','landing','thumbnails','audios')),
  nome TEXT NOT NULL DEFAULT '',
  foco TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'fila' CHECK (estado IN ('fila','a-correr','pronto','erro')),
  passo TEXT NOT NULL DEFAULT '',
  relatorio TEXT NOT NULL DEFAULT '',
  pasta TEXT,
  erro TEXT,
  custo_usd REAL,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  acabado_em TEXT,
  pasta_video TEXT,
  origem TEXT NOT NULL DEFAULT 'app',
  miniatura TEXT,
  duracao_seg INTEGER,
  descricao TEXT NOT NULL DEFAULT ''
);
INSERT INTO reverse_analise_v3 SELECT id, alvo, tipo, nome, foco, estado, passo, relatorio, pasta, erro, custo_usd, criado_em, acabado_em, pasta_video, origem, miniatura, duracao_seg, descricao FROM reverse_analise;
DROP TABLE reverse_analise;
ALTER TABLE reverse_analise_v3 RENAME TO reverse_analise;
CREATE UNIQUE INDEX IF NOT EXISTS ux_reverse_pasta_video ON reverse_analise(pasta_video) WHERE pasta_video IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_reverse_guardado ON reverse_analise(alvo) WHERE origem = 'guardado';
CREATE TABLE IF NOT EXISTS conta_seguida (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL DEFAULT '',
  rede TEXT NOT NULL CHECK (rede IN ('youtube','instagram','tiktok')),
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS conta_medida (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conta_id INTEGER NOT NULL REFERENCES conta_seguida(id) ON DELETE CASCADE,
  medido_em TEXT NOT NULL DEFAULT (datetime('now')),
  seguidores INTEGER,
  posts INTEGER,
  views_media INTEGER,
  erro TEXT
);
CREATE INDEX IF NOT EXISTS idx_conta_medida ON conta_medida(conta_id, medido_em);
`,
  },
  {
    // Publicar v2: Pinterest e o estado 'na_rede' (enviado e agendado do lado da rede: YouTube, Facebook). O CHECK muda: tabela refeita.
    versao: 21,
    nome: 'publicar_v2_pinterest',
    sql: `
CREATE TABLE publicacao_rede_v2 (
  publicacao_id INTEGER NOT NULL REFERENCES publicacao(id) ON DELETE CASCADE,
  rede TEXT NOT NULL CHECK (rede IN ('youtube','tiktok','instagram','facebook','linkedin','pinterest')),
  estado TEXT NOT NULL CHECK (estado IN ('fila','agendado','na_rede','a_enviar','a_processar','publicado','erro')),
  progresso INTEGER NOT NULL DEFAULT 0,
  link TEXT,
  erro TEXT,
  PRIMARY KEY (publicacao_id, rede)
);
INSERT INTO publicacao_rede_v2 SELECT publicacao_id, rede, estado, progresso, link, erro FROM publicacao_rede;
DROP TABLE publicacao_rede;
ALTER TABLE publicacao_rede_v2 RENAME TO publicacao_rede;
CREATE INDEX IF NOT EXISTS idx_publicacao_rede_estado ON publicacao_rede(estado);
`,
  },
  {
    // Publicar: estado 'na_nuvem' (Instagram/LinkedIn entregues ao agendador na nuvem). O CHECK muda: tabela refeita.
    versao: 22,
    nome: 'publicar_na_nuvem',
    sql: `
CREATE TABLE publicacao_rede_v3 (
  publicacao_id INTEGER NOT NULL REFERENCES publicacao(id) ON DELETE CASCADE,
  rede TEXT NOT NULL CHECK (rede IN ('youtube','tiktok','instagram','facebook','linkedin','pinterest')),
  estado TEXT NOT NULL CHECK (estado IN ('fila','agendado','na_rede','na_nuvem','a_enviar','a_processar','publicado','erro')),
  progresso INTEGER NOT NULL DEFAULT 0,
  link TEXT,
  erro TEXT,
  PRIMARY KEY (publicacao_id, rede)
);
INSERT INTO publicacao_rede_v3 SELECT publicacao_id, rede, estado, progresso, link, erro FROM publicacao_rede;
DROP TABLE publicacao_rede;
ALTER TABLE publicacao_rede_v3 RENAME TO publicacao_rede;
CREATE INDEX IF NOT EXISTS idx_publicacao_rede_estado ON publicacao_rede(estado);
`,
  },
  {
    // Engenharia reversa → Estudo: ficha por vídeo (Gemini) e padrões, lições e regras (Claude).
    versao: 23,
    nome: 'estudo_videos',
    sql: `
CREATE TABLE IF NOT EXISTS estudo_video (
  analise_id INTEGER PRIMARY KEY REFERENCES reverse_analise(id) ON DELETE CASCADE,
  estado TEXT NOT NULL CHECK (estado IN ('fila','pronto','erro')),
  dados TEXT,
  tempos TEXT,
  duracao REAL,
  erro TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  acabado_em TEXT
);
CREATE INDEX IF NOT EXISTS idx_estudo_video_estado ON estudo_video(estado);
CREATE TABLE IF NOT EXISTS estudo_padrao (
  id INTEGER PRIMARY KEY,
  categoria TEXT NOT NULL CHECK (categoria IN ('ganchos','estrutura','ritmo','legendas','som','visual','cta')),
  titulo TEXT NOT NULL,
  como TEXT NOT NULL DEFAULT '',
  frequencia INTEGER NOT NULL DEFAULT 0,
  exemplos TEXT NOT NULL DEFAULT '[]',
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS estudo_licao (
  id INTEGER PRIMARY KEY,
  titulo TEXT NOT NULL,
  porque TEXT NOT NULL DEFAULT '',
  analise_id INTEGER,
  segundo REAL,
  aprendida INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS estudo_regra (
  id INTEGER PRIMARY KEY,
  texto TEXT NOT NULL,
  alvo TEXT NOT NULL CHECK (alvo IN ('guioes','storyboard','criativos')),
  ativa INTEGER NOT NULL DEFAULT 1,
  suporte INTEGER NOT NULL DEFAULT 0
);
`,
  },
  {
    // Publicar para clientes: lista própria de clientes; cada publicação sabe de que cliente é (0 = o Gui).
    versao: 24,
    nome: 'publicar_clientes',
    sql: `
CREATE TABLE IF NOT EXISTS pub_cliente (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  cor TEXT NOT NULL DEFAULT '#D3A874',
  criado_em TEXT NOT NULL DEFAULT (datetime('now')),
  arquivado INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE publicacao ADD COLUMN cliente_id INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_publicacao_cliente ON publicacao(cliente_id);
`,
  },
  {
    // Agência → Chamadas: Notas do Gemini de cada Meet, a análise da IA e o contacto do CRM.
    versao: 25,
    nome: 'chamadas',
    sql: `
CREATE TABLE IF NOT EXISTS chamada (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id TEXT NOT NULL UNIQUE,
  meet TEXT,
  inicio TEXT NOT NULL,
  titulo TEXT NOT NULL,
  duracao_min INTEGER,
  notas TEXT NOT NULL,
  analise TEXT,
  erro_analise TEXT,
  contacto TEXT,
  convidado TEXT,
  no_crm INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chamada_inicio ON chamada(inicio DESC);
`,
  },
  {
    // Agência → Reuniões: cada Meet com a gravação, a transcrição e as notas do Drive (só os ids e o texto).
    versao: 26,
    nome: 'reunioes',
    sql: `
CREATE TABLE IF NOT EXISTS reuniao (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chave TEXT NOT NULL UNIQUE,
  inicio TEXT NOT NULL,
  titulo TEXT,
  meet TEXT,
  duracao_min INTEGER,
  video_id TEXT,
  transcricao_id TEXT,
  transcricao TEXT,
  notas_id TEXT,
  analise TEXT,
  erro_analise TEXT,
  criado_em TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reuniao_inicio ON reuniao(inicio DESC);
CREATE INDEX IF NOT EXISTS idx_reuniao_notas ON reuniao(notas_id);
`,
  },
  {
    // Agência → Chamadas → Gravar chamada: gravada na própria app (pasta com o vídeo e as pistas de som).
    versao: 27,
    nome: 'chamadas_gravador',
    sql: `
ALTER TABLE chamada ADD COLUMN origem TEXT NOT NULL DEFAULT 'gemini';
ALTER TABLE chamada ADD COLUMN pasta TEXT;
ALTER TABLE chamada ADD COLUMN grav_estado TEXT;
ALTER TABLE chamada ADD COLUMN grav_progresso INTEGER;
ALTER TABLE chamada ADD COLUMN grav_erro TEXT;
ALTER TABLE chamada ADD COLUMN marcas TEXT;
ALTER TABLE chamada ADD COLUMN falas TEXT;
`,
  },
  {
    // Agência → Chamadas: estado do negócio de cada chamada (o Gui marca à mão).
    versao: 28,
    nome: 'chamadas_fecho',
    sql: `
ALTER TABLE chamada ADD COLUMN fecho TEXT NOT NULL DEFAULT 'por_fechar' CHECK (fecho IN ('fechado', 'nao_fechado', 'por_fechar'));
`,
  },
]
