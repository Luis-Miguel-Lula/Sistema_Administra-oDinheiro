-- Migration idempotente para bancos já existentes.
-- Cria a tabela de conexões Pluggy (metadados dos itens conectados).

USE gestao_financeira_pessoal;

CREATE TABLE IF NOT EXISTS pluggy_itens (
    id_pluggy_item INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    item_id CHAR(36) NOT NULL,

    connector_id INT NULL,
    connector_nome VARCHAR(150) NULL,

    status VARCHAR(40) NULL,
    execution_status VARCHAR(60) NULL,

    data_conexao DATETIME DEFAULT CURRENT_TIMESTAMP,

    data_atualizacao DATETIME
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_pluggy_itens_item (item_id),

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE,

    INDEX idx_pluggy_itens_usuario (id_usuario, data_conexao)
);
