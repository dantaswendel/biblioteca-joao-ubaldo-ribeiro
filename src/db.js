'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const CAPAS_DIR = path.join(DATA_DIR, 'capas');
fs.mkdirSync(CAPAS_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'biblioteca.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS usuarios (
    id         INTEGER PRIMARY KEY,
    nome       TEXT NOT NULL,
    email      TEXT NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    perfil     TEXT NOT NULL CHECK (perfil IN ('admin', 'leitor')),
    criado_em  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS livros (
    id            INTEGER PRIMARY KEY,
    nome          TEXT NOT NULL,
    autor         TEXT NOT NULL,
    genero        TEXT NOT NULL,
    isbn          TEXT NOT NULL UNIQUE,
    capa          TEXT,
    criado_em     TEXT NOT NULL DEFAULT (datetime('now')),
    atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_livros_nome   ON livros (nome COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS idx_livros_autor  ON livros (autor COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS idx_livros_genero ON livros (genero COLLATE NOCASE);

  CREATE TABLE IF NOT EXISTS sessoes (
    token_hash TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    expira_em  INTEGER NOT NULL
  );
`);

module.exports = { db, DATA_DIR, CAPAS_DIR };
