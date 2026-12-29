-- Migration idempotente para bancos já existentes.
-- Adiciona o registro de aceite dos Termos de Uso / Política de Privacidade
-- e a versão de sessão usada para revogar tokens no logout.

SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'usuarios'
        AND column_name = 'termos_aceitos_em'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN termos_aceitos_em DATETIME NULL AFTER status;',
    "SELECT 'Coluna termos_aceitos_em já existe em usuarios.' AS aviso;"
  )
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'usuarios'
        AND column_name = 'termos_versao'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN termos_versao VARCHAR(20) NULL AFTER termos_aceitos_em;',
    "SELECT 'Coluna termos_versao já existe em usuarios.' AS aviso;"
  )
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'usuarios'
        AND column_name = 'sessao_versao'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN sessao_versao INT NOT NULL DEFAULT 0 AFTER termos_versao;',
    "SELECT 'Coluna sessao_versao já existe em usuarios.' AS aviso;"
  )
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
