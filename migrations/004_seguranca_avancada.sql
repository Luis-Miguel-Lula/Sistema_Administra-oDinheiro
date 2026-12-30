-- Migration idempotente para bancos existentes.
-- Adiciona verificacao de e-mail, 2FA (TOTP), rate limit persistente e
-- marca contas existentes como verificadas para nao bloquear usuarios atuais.

SET @sql = (
  SELECT IF(
    (
      SELECT COUNT(*)
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'usuarios'
        AND column_name = 'email_verificado_em'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN email_verificado_em DATETIME NULL AFTER termos_versao;',
    "SELECT 'Coluna email_verificado_em ja existe em usuarios.' AS aviso;"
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
        AND column_name = 'totp_segredo'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN totp_segredo VARCHAR(512) NULL AFTER email_verificado_em;',
    "SELECT 'Coluna totp_segredo ja existe em usuarios.' AS aviso;"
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
        AND column_name = 'totp_ativo'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN totp_ativo TINYINT(1) NOT NULL DEFAULT 0 AFTER totp_segredo;',
    "SELECT 'Coluna totp_ativo ja existe em usuarios.' AS aviso;"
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
        AND column_name = 'totp_codigos_recuperacao'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN totp_codigos_recuperacao TEXT NULL AFTER totp_ativo;',
    "SELECT 'Coluna totp_codigos_recuperacao ja existe em usuarios.' AS aviso;"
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
        AND column_name = 'totp_ultimo_passo'
    ) = 0,
    'ALTER TABLE usuarios ADD COLUMN totp_ultimo_passo BIGINT NULL AFTER totp_codigos_recuperacao;',
    "SELECT 'Coluna totp_ultimo_passo ja existe em usuarios.' AS aviso;"
  )
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Contas existentes sao consideradas verificadas (foram criadas antes da
-- verificacao obrigatoria). Novos cadastros ficam com a coluna NULL ate
-- confirmarem o link enviado por e-mail.
UPDATE usuarios
SET email_verificado_em = COALESCE(data_cadastro, NOW())
WHERE email_verificado_em IS NULL;

CREATE TABLE IF NOT EXISTS tokens_verificacao_email (
  id_token INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  data_expiracao DATETIME NOT NULL,
  data_utilizacao DATETIME NULL,
  data_solicitacao DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
  INDEX idx_tokens_email_usuario (id_usuario, data_utilizacao)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  chave_hash CHAR(64) PRIMARY KEY,
  contador INT NOT NULL DEFAULT 1,
  reset_em DATETIME(3) NOT NULL,
  atualizado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_rate_limits_reset (reset_em)
);
