-- Migration idempotente para bancos já existentes.
-- Adiciona os vínculos com IDs do Pluggy para importação sem duplicar
-- contas, cartões, lançamentos e compras em sincronizações repetidas.

USE gestao_financeira_pessoal;

-- contas.id_pluggy_conta
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'contas'
        AND column_name = 'id_pluggy_conta'
    ) = 0,
    'ALTER TABLE contas
       ADD COLUMN id_pluggy_conta CHAR(36) NULL AFTER saldo_inicial',
    "SELECT 'Coluna contas.id_pluggy_conta já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- contas: índice único por usuário
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'contas'
        AND index_name = 'uq_contas_pluggy'
    ) = 0,
    'ALTER TABLE contas
       ADD UNIQUE KEY uq_contas_pluggy (id_usuario, id_pluggy_conta)',
    "SELECT 'Índice uq_contas_pluggy já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- lancamentos.id_pluggy_transacao
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'lancamentos'
        AND column_name = 'id_pluggy_transacao'
    ) = 0,
    'ALTER TABLE lancamentos
       ADD COLUMN id_pluggy_transacao CHAR(36) NULL AFTER observacao',
    "SELECT 'Coluna lancamentos.id_pluggy_transacao já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- lancamentos: índice único por usuário
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'lancamentos'
        AND index_name = 'uq_lancamentos_pluggy'
    ) = 0,
    'ALTER TABLE lancamentos
       ADD UNIQUE KEY uq_lancamentos_pluggy (id_usuario, id_pluggy_transacao)',
    "SELECT 'Índice uq_lancamentos_pluggy já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- cartoes.id_pluggy_conta
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'cartoes'
        AND column_name = 'id_pluggy_conta'
    ) = 0,
    'ALTER TABLE cartoes
       ADD COLUMN id_pluggy_conta CHAR(36) NULL AFTER dia_vencimento',
    "SELECT 'Coluna cartoes.id_pluggy_conta já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- cartoes: índice único por usuário
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'cartoes'
        AND index_name = 'uq_cartoes_pluggy'
    ) = 0,
    'ALTER TABLE cartoes
       ADD UNIQUE KEY uq_cartoes_pluggy (id_usuario, id_pluggy_conta)',
    "SELECT 'Índice uq_cartoes_pluggy já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- compras_cartao.id_pluggy_transacao
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'compras_cartao'
        AND column_name = 'id_pluggy_transacao'
    ) = 0,
    'ALTER TABLE compras_cartao
       ADD COLUMN id_pluggy_transacao CHAR(36) NULL AFTER data_compra',
    "SELECT 'Coluna compras_cartao.id_pluggy_transacao já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- compras_cartao: índice único por usuário
SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'compras_cartao'
        AND index_name = 'uq_compras_cartao_pluggy'
    ) = 0,
    'ALTER TABLE compras_cartao
       ADD UNIQUE KEY uq_compras_cartao_pluggy (id_usuario, id_pluggy_transacao)',
    "SELECT 'Índice uq_compras_cartao_pluggy já existe.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
