-- Migration idempotente para bancos já existentes.
-- Adiciona o hash de deduplicação dos lançamentos importados de extratos
-- (OFX/CSV) e o índice único por usuário. Vários NULL são permitidos,
-- então lançamentos manuais continuam sem hash.
-- Execute com o banco da aplicação já selecionado (ex.: `mysql ... banco < arquivo`).

SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'lancamentos'
        AND column_name = 'hash_importacao'
    ) = 0,
    'ALTER TABLE lancamentos
       ADD COLUMN hash_importacao CHAR(64) NULL AFTER observacao;',
    "SELECT 'Coluna hash_importacao já existe em lancamentos.' AS aviso;"
  )
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'lancamentos'
        AND index_name = 'uq_lancamentos_hash_importacao'
    ) = 0,
    'ALTER TABLE lancamentos
       ADD UNIQUE INDEX uq_lancamentos_hash_importacao (id_usuario, hash_importacao);',
    "SELECT 'Índice único uq_lancamentos_hash_importacao já existe em lancamentos.' AS aviso;"
  )
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
