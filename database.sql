
-- =====================================================
-- SISTEMA DE GESTAO FINANCEIRA PESSOAL
-- Banco de dados: MySQL 8
-- =====================================================

CREATE DATABASE IF NOT EXISTS gestao_financeira_pessoal
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE gestao_financeira_pessoal;

-- =====================================================
-- 1. USUARIOS
-- =====================================================

CREATE TABLE usuarios (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    senha_hash VARCHAR(255) NOT NULL,
    data_cadastro DATETIME DEFAULT CURRENT_TIMESTAMP,
    status ENUM('ativo', 'inativo') DEFAULT 'ativo'
);

-- =====================================================
-- 2. CONTAS
-- =====================================================

CREATE TABLE contas (
    id_conta INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,

    nome VARCHAR(100) NOT NULL,

    tipo ENUM(
        'corrente',
        'poupanca',
        'dinheiro',
        'investimento',
        'outro'
    ) NOT NULL,

    instituicao VARCHAR(100),
    saldo_inicial DECIMAL(14,2) NOT NULL DEFAULT 0,

    -- Identificador da conta no Pluggy (quando importada). NULL para contas manuais.
    id_pluggy_conta CHAR(36) NULL,

    data_criacao DATETIME DEFAULT CURRENT_TIMESTAMP,

    status ENUM('ativa', 'inativa') DEFAULT 'ativa',

    UNIQUE (id_conta, id_usuario),
    UNIQUE KEY uq_contas_pluggy (id_usuario, id_pluggy_conta),

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CHECK (saldo_inicial >= 0)
);

-- =====================================================
-- 3. CATEGORIAS
-- =====================================================

CREATE TABLE categorias (
    id_categoria INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,

    nome VARCHAR(100) NOT NULL,

    tipo ENUM('receita', 'despesa') NOT NULL,

    descricao VARCHAR(255),

    padrao BOOLEAN DEFAULT FALSE,

    status BOOLEAN DEFAULT TRUE,

    UNIQUE (id_categoria, id_usuario),

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    UNIQUE (id_usuario, nome, tipo)
);

-- =====================================================
-- 4. FONTES DE RENDA
-- =====================================================

CREATE TABLE fontes_renda (
    id_fonte_renda INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,

    nome VARCHAR(100) NOT NULL,

    tipo ENUM(
        'salario',
        'freelance',
        'negocio',
        'aluguel',
        'rendimento',
        'outros'
    ) NOT NULL,

    descricao VARCHAR(255),

    status BOOLEAN DEFAULT TRUE,

    UNIQUE (id_fonte_renda, id_usuario),

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
);

-- =====================================================
-- 5. LANCAMENTOS
-- =====================================================

CREATE TABLE lancamentos (
    id_lancamento INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,
    id_conta INT NOT NULL,
    id_categoria INT NULL,
    id_fonte_renda INT NULL,

    tipo ENUM('receita', 'despesa') NOT NULL,

    descricao VARCHAR(255) NOT NULL,

    valor DECIMAL(14,2) NOT NULL,

    data_lancamento DATE NOT NULL,
    data_vencimento DATE NULL,
    data_pagamento DATE NULL,

    status ENUM(
        'pendente',
        'pago',
        'cancelado'
    ) DEFAULT 'pago',

    observacao TEXT,

    -- Identificador da transação no Pluggy (quando importada). NULL para lançamentos manuais.
    id_pluggy_transacao CHAR(36) NULL,

    data_registro DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    FOREIGN KEY (id_conta, id_usuario)
        REFERENCES contas(id_conta, id_usuario),

    UNIQUE KEY uq_lancamentos_pluggy (id_usuario, id_pluggy_transacao),

    FOREIGN KEY (id_categoria, id_usuario)
        REFERENCES categorias(id_categoria, id_usuario),

    FOREIGN KEY (id_fonte_renda, id_usuario)
        REFERENCES fontes_renda(id_fonte_renda, id_usuario),

    CHECK (valor > 0),

    INDEX idx_lancamentos_data (id_usuario, data_lancamento),
    INDEX idx_lancamentos_tipo (id_usuario, tipo, status)
);

-- =====================================================
-- 6. TRANSFERENCIAS
-- =====================================================

CREATE TABLE transferencias (
    id_transferencia INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    id_conta_origem INT NOT NULL,
    id_conta_destino INT NOT NULL,

    valor DECIMAL(14,2) NOT NULL,

    data_transferencia DATE NOT NULL,

    descricao VARCHAR(255),

    status ENUM('realizada', 'cancelada')
        DEFAULT 'realizada',

    data_registro DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    FOREIGN KEY (id_conta_origem, id_usuario)
        REFERENCES contas(id_conta, id_usuario),

    FOREIGN KEY (id_conta_destino, id_usuario)
        REFERENCES contas(id_conta, id_usuario),

    CHECK (valor > 0),

    CHECK (id_conta_origem <> id_conta_destino)
);

-- =====================================================
-- 7. CARTOES
-- =====================================================

CREATE TABLE cartoes (
    id_cartao INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    nome VARCHAR(100) NOT NULL,

    banco_emissor VARCHAR(100),

    bandeira VARCHAR(30),

    ultimos_quatro_digitos CHAR(4),

    limite DECIMAL(14,2) NOT NULL,

    dia_fechamento INT NOT NULL,
    dia_vencimento INT NOT NULL,

    -- Identificador da conta de cartão no Pluggy (quando importado).
    id_pluggy_conta CHAR(36) NULL,

    status ENUM('ativo', 'inativo') DEFAULT 'ativo',

    data_cadastro DATETIME DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (id_cartao, id_usuario),
    UNIQUE KEY uq_cartoes_pluggy (id_usuario, id_pluggy_conta),

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CHECK (limite >= 0),
    CHECK (dia_fechamento BETWEEN 1 AND 31),
    CHECK (dia_vencimento BETWEEN 1 AND 31)
);

-- =====================================================
-- 8. FATURAS
-- =====================================================

CREATE TABLE faturas (
    id_fatura INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,
    id_cartao INT NOT NULL,

    mes_referencia DATE NOT NULL,

    data_fechamento DATE NOT NULL,
    data_vencimento DATE NOT NULL,

    status ENUM(
        'aberta',
        'fechada',
        'paga',
        'cancelada'
    ) DEFAULT 'aberta',

    UNIQUE (id_fatura, id_usuario),
    UNIQUE (id_cartao, mes_referencia),

    FOREIGN KEY (id_cartao, id_usuario)
        REFERENCES cartoes(id_cartao, id_usuario)
);

-- =====================================================
-- 9. COMPRAS NO CARTAO
-- =====================================================

CREATE TABLE compras_cartao (
    id_compra INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,
    id_cartao INT NOT NULL,
    id_categoria INT NULL,

    descricao VARCHAR(255) NOT NULL,

    valor_total DECIMAL(14,2) NOT NULL,

    quantidade_parcelas INT NOT NULL DEFAULT 1,

    data_compra DATE NOT NULL,

    -- Identificador da transação no Pluggy (quando importada como compra).
    id_pluggy_transacao CHAR(36) NULL,

    data_registro DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_cartao, id_usuario)
        REFERENCES cartoes(id_cartao, id_usuario),

    FOREIGN KEY (id_categoria, id_usuario)
        REFERENCES categorias(id_categoria, id_usuario),

    UNIQUE (id_compra, id_usuario),
    UNIQUE KEY uq_compras_cartao_pluggy (id_usuario, id_pluggy_transacao),

    CHECK (valor_total > 0),
    CHECK (quantidade_parcelas > 0)
);

-- =====================================================
-- 10. PARCELAS DO CARTAO
-- =====================================================

CREATE TABLE parcelas_cartao (
    id_parcela INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    id_compra INT NOT NULL,
    id_fatura INT NOT NULL,

    numero_parcela INT NOT NULL,

    valor DECIMAL(14,2) NOT NULL,

    status ENUM('pendente', 'paga')
        DEFAULT 'pendente',

    UNIQUE (id_compra, numero_parcela),

    FOREIGN KEY (id_compra, id_usuario)
        REFERENCES compras_cartao(id_compra, id_usuario),

    FOREIGN KEY (id_fatura, id_usuario)
        REFERENCES faturas(id_fatura, id_usuario),

    CHECK (numero_parcela > 0),
    CHECK (valor > 0)
);

-- =====================================================
-- 11. PAGAMENTOS DAS FATURAS
-- =====================================================

CREATE TABLE pagamentos_fatura (
    id_pagamento INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    id_fatura INT NOT NULL,
    id_conta INT NOT NULL,

    valor_pago DECIMAL(14,2) NOT NULL,

    data_pagamento DATE NOT NULL,

    descricao VARCHAR(255),

    FOREIGN KEY (id_fatura, id_usuario)
        REFERENCES faturas(id_fatura, id_usuario),

    FOREIGN KEY (id_conta, id_usuario)
        REFERENCES contas(id_conta, id_usuario),

    CHECK (valor_pago > 0)
);

-- =====================================================
-- 12. INVESTIMENTOS
-- =====================================================

CREATE TABLE investimentos (
    id_investimento INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    nome VARCHAR(150) NOT NULL,

    tipo ENUM(
        'renda_fixa',
        'acao',
        'fii',
        'fundo',
        'tesouro_direto',
        'criptoativo',
        'outro'
    ) NOT NULL,

    instituicao VARCHAR(100),

    ticker VARCHAR(20),

    data_aplicacao DATE,

    descricao TEXT,

    modalidade_rendimento ENUM(
        'prefixado',
        'cdi',
        'selic',
        'ipca_mais',
        'poupanca',
        'outro'
    ) NULL,

    taxa_juros DECIMAL(12,6) NULL,

    periodicidade_taxa ENUM('mensal', 'anual') NULL,

    percentual_indice DECIMAL(12,6) NULL,

    taxa_referencia_anual DECIMAL(12,6) NULL,

    data_vencimento DATE NULL,

    status ENUM('ativo', 'encerrado')
        DEFAULT 'ativo',

    data_cadastro DATETIME DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (id_investimento, id_usuario),

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CHECK (taxa_juros IS NULL OR taxa_juros >= 0),
    CHECK (percentual_indice IS NULL OR percentual_indice >= 0),
    CHECK (taxa_referencia_anual IS NULL OR taxa_referencia_anual >= 0),
    CHECK (
        data_vencimento IS NULL
        OR data_aplicacao IS NULL
        OR data_vencimento >= data_aplicacao
    )
);

-- =====================================================
-- 13. MOVIMENTACOES DOS INVESTIMENTOS
-- =====================================================

CREATE TABLE movimentacoes_investimento (
    id_movimentacao INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,
    id_investimento INT NOT NULL,
    id_conta INT NULL,

    tipo ENUM(
        'aporte',
        'resgate',
        'rendimento',
        'taxa'
    ) NOT NULL,

    valor DECIMAL(14,2) NOT NULL,

    quantidade DECIMAL(18,8) NULL,

    preco_unitario DECIMAL(14,8) NULL,

    data_movimentacao DATE NOT NULL,

    descricao VARCHAR(255),

    data_registro DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_investimento, id_usuario)
        REFERENCES investimentos(id_investimento, id_usuario),

    FOREIGN KEY (id_conta, id_usuario)
        REFERENCES contas(id_conta, id_usuario),

    CHECK (valor > 0)
);

-- =====================================================
-- 14. TOKENS DE RECUPERACAO DE SENHA
-- =====================================================

CREATE TABLE tokens_recuperacao_senha (
    id_token INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    token_hash CHAR(64) NOT NULL UNIQUE,

    data_expiracao DATETIME NOT NULL,

    data_utilizacao DATETIME NULL,

    data_solicitacao DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    INDEX idx_tokens_usuario (id_usuario, data_utilizacao)
);

-- =====================================================
-- 15. ASSINATURAS RECORRENTES
-- =====================================================

CREATE TABLE assinaturas (
    id_assinatura INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    id_cartao INT NOT NULL,

    id_categoria INT NULL,

    nome VARCHAR(150) NOT NULL,

    descricao VARCHAR(255),

    valor DECIMAL(14,2) NOT NULL,

    periodicidade ENUM('mensal', 'anual') NOT NULL,

    data_primeira_cobranca DATE NOT NULL,

    proxima_cobranca DATE NOT NULL,

    dia_cobranca INT NOT NULL,

    status ENUM('ativa', 'pausada', 'cancelada') DEFAULT 'ativa',

    tentativas_falha INT NOT NULL DEFAULT 0,

    ultimo_erro VARCHAR(255) NULL,

    data_cadastro DATETIME DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (id_assinatura, id_usuario),

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    FOREIGN KEY (id_cartao, id_usuario)
        REFERENCES cartoes(id_cartao, id_usuario),

    FOREIGN KEY (id_categoria, id_usuario)
        REFERENCES categorias(id_categoria, id_usuario),

    CHECK (valor > 0),
    CHECK (dia_cobranca BETWEEN 1 AND 31),
    CHECK (tentativas_falha >= 0),

    INDEX idx_assinaturas_cobranca (id_usuario, status, proxima_cobranca)
);

-- =====================================================
-- 16. COBRANCAS DAS ASSINATURAS
-- =====================================================

CREATE TABLE cobrancas_assinaturas (
    id_cobranca INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    id_assinatura INT NOT NULL,

    id_compra INT NOT NULL,

    data_cobranca DATE NOT NULL,

    valor DECIMAL(14,2) NOT NULL,

    data_registro DATETIME DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (id_assinatura, id_usuario, data_cobranca),

    FOREIGN KEY (id_assinatura, id_usuario)
        REFERENCES assinaturas(id_assinatura, id_usuario),

    FOREIGN KEY (id_compra, id_usuario)
        REFERENCES compras_cartao(id_compra, id_usuario),

    CHECK (valor > 0),

    INDEX idx_cobrancas_assinatura (id_assinatura, id_usuario)
);

-- =====================================================
-- 17. METAS FINANCEIRAS
-- =====================================================

CREATE TABLE metas_financeiras (
    id_meta INT AUTO_INCREMENT PRIMARY KEY,

    id_usuario INT NOT NULL,

    nome VARCHAR(100) NOT NULL,

    descricao TEXT,

    valor_objetivo DECIMAL(14,2) NOT NULL,

    valor_atual DECIMAL(14,2) NOT NULL DEFAULT 0,

    data_inicio DATE NOT NULL,

    data_limite DATE NULL,

    status ENUM('em_andamento', 'concluida', 'cancelada')
        DEFAULT 'em_andamento',

    data_cadastro DATETIME DEFAULT CURRENT_TIMESTAMP,

    data_atualizacao DATETIME
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario),

    CHECK (valor_objetivo > 0),
    CHECK (valor_atual >= 0),
    CHECK (
        data_limite IS NULL
        OR data_limite >= data_inicio
    ),

    INDEX idx_metas_usuario (id_usuario, status)
);

-- =====================================================
-- 18. HISTORICO DE CONTRIBUICOES DAS METAS
-- =====================================================

CREATE TABLE historico_metas (
    id_historico INT AUTO_INCREMENT PRIMARY KEY,

    id_meta INT NOT NULL,

    valor_adicionado DECIMAL(14,2) NOT NULL,

    data_contribuicao DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_meta)
        REFERENCES metas_financeiras(id_meta)
        ON DELETE CASCADE,

    CHECK (valor_adicionado > 0),

    INDEX idx_historico_meta (id_meta, data_contribuicao)
);

-- =====================================================
-- 19. CONEXOES PLUGGY (metadados dos itens conectados)
-- =====================================================

CREATE TABLE pluggy_itens (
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

-- =====================================================
-- FIM DA CRIACAO DO BANCO
-- =====================================================
