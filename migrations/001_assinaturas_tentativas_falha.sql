-- Migration idempotente para bancos já existentes.
-- Adiciona controle de tentativas/erro ao processador de assinaturas.
-- Execute com o banco da aplicação já selecionado (ex.: `mysql ... banco < arquivo`).

SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'assinaturas'
        AND column_name = 'tentativas_falha'
    ) = 0,
    'ALTER TABLE assinaturas
       ADD COLUMN tentativas_falha INT NOT NULL DEFAULT 0 AFTER status,
       ADD COLUMN ultimo_erro VARCHAR(255) NULL AFTER tentativas_falha;',
    "SELECT 'Colunas de controle de falha já existem em assinaturas.' AS aviso;"
  )
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
