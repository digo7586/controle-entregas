-- Controle de Entregas — schema MySQL (Railway, banco separado).
-- Idempotente: pode rodar quantas vezes for preciso (o servidor roda na
-- inicialização). IDs de registros/abastecimentos são UUID em string,
-- gerados no cliente (compatíveis com o backup do app atual), por isso a
-- chave primária é composta (user_id, id): o mesmo id pode existir para
-- usuários diferentes sem colidir, e importar de novo substitui (upsert).

CREATE TABLE IF NOT EXISTS usuarios (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  google_sub  VARCHAR(255) NULL,
  email       VARCHAR(255) NOT NULL,
  nome        VARCHAR(255) NULL,
  foto_url    TEXT NULL,
  criado_em   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_email (email),
  UNIQUE KEY uq_usuarios_google_sub (google_sub)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registros (
  user_id        BIGINT UNSIGNED NOT NULL,
  id             VARCHAR(64) NOT NULL,
  data           DATE NOT NULL,
  plataforma     ENUM('imile', 'jt') NOT NULL,
  pacotes        INT UNSIGNED NOT NULL,              -- entregues
  pacotes_saidos INT UNSIGNED NULL,                  -- saíram (opcional)
  preco_pacote   DECIMAL(10, 4) NOT NULL,
  valor_pacotes  DECIMAL(12, 2) NOT NULL,
  bonus          TINYINT(1) NOT NULL DEFAULT 0,       -- bônus aplicado? (0/1, formato antigo)
  bonus_valor    DECIMAL(10, 2) NULL,                -- valor do bônus aplicado
  bruto          DECIMAL(12, 2) NOT NULL,
  km             DECIMAL(10, 2) NULL,
  combustivel    DECIMAL(10, 2) NULL,
  criado_em      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, id),
  KEY idx_registros_user_data (user_id, data),
  CONSTRAINT fk_registros_usuario FOREIGN KEY (user_id)
    REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS abastecimentos (
  user_id       BIGINT UNSIGNED NOT NULL,
  id            VARCHAR(64) NOT NULL,
  data          DATE NOT NULL,
  valor_total   DECIMAL(10, 2) NOT NULL,
  preco_litro   DECIMAL(10, 4) NOT NULL,
  litros        DECIMAL(10, 3) NOT NULL,
  odometro      DECIMAL(12, 2) NULL,
  km_desde_ultimo DECIMAL(10, 2) NULL,
  criado_em     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, id),
  KEY idx_abastecimentos_user_data (user_id, data),
  CONSTRAINT fk_abastecimentos_usuario FOREIGN KEY (user_id)
    REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS configuracoes (
  user_id          BIGINT UNSIGNED NOT NULL,
  tarifa_imile     DECIMAL(10, 4) NOT NULL DEFAULT 2.2000,
  tarifa_jt        DECIMAL(10, 4) NOT NULL DEFAULT 2.3000,
  bonus_valor      DECIMAL(10, 2) NOT NULL DEFAULT 10.00,
  bonus_min_saidos INT UNSIGNED NOT NULL DEFAULT 120,
  bonus_domingo    DECIMAL(10, 2) NOT NULL DEFAULT 50.00,
  atualizado_em    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_configuracoes_usuario FOREIGN KEY (user_id)
    REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pagamentos_marcados (
  user_id  BIGINT UNSIGNED NOT NULL,
  chave    VARCHAR(64) NOT NULL,  -- `${plataforma}:${inicioDoPeriodo}` (ex.: jt:2026-12-01)
  pago_em  DATETIME NOT NULL,
  PRIMARY KEY (user_id, chave),
  CONSTRAINT fk_pagamentos_usuario FOREIGN KEY (user_id)
    REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
