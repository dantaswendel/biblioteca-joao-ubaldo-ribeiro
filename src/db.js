'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR_ENV = (process.env.DATA_DIR ?? '').trim();
const DATA_DIR = DATA_DIR_ENV
  ? path.resolve(DATA_DIR_ENV)
  : path.join(__dirname, '..', 'data');
const CAPAS_DIR = path.join(DATA_DIR, 'capas');
const DB_PATH = path.join(DATA_DIR, 'biblioteca.db');
fs.mkdirSync(CAPAS_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);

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

  CREATE TABLE IF NOT EXISTS sessoes (
    token_hash TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    expira_em  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meta (
    chave TEXT PRIMARY KEY,
    valor TEXT
  );
`);

// Versão 1: editora; autor e ISBN passam a ser opcionais (ISBN continua único quando informado).
const SQL_LIVROS = (tabela) => `
  CREATE TABLE ${tabela} (
    id            INTEGER PRIMARY KEY,
    nome          TEXT NOT NULL,
    autor         TEXT,
    editora       TEXT,
    genero        TEXT NOT NULL,
    isbn          TEXT UNIQUE,
    capa          TEXT,
    criado_em     TEXT NOT NULL DEFAULT (datetime('now')),
    atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const SQL_INDICES = `
  CREATE INDEX IF NOT EXISTS idx_livros_nome    ON livros (nome COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS idx_livros_autor   ON livros (autor COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS idx_livros_genero  ON livros (genero COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS idx_livros_editora ON livros (editora COLLATE NOCASE);
`;

function migrar() {
  const versao = db.prepare('PRAGMA user_version').get().user_version;
  const existe = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'livros'").get();

  if (!existe) {
    db.exec(SQL_LIVROS('livros'));
    db.exec(SQL_INDICES);
    db.exec('PRAGMA user_version = 1');
    return;
  }
  if (versao >= 1) {
    db.exec(SQL_INDICES);
    return;
  }

  // Banco da versão anterior: faz backup e recria a tabela com o novo formato.
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const backup = `${DB_PATH}.backup-antes-editora`;
  if (!fs.existsSync(backup)) fs.copyFileSync(DB_PATH, backup);

  db.exec('BEGIN');
  try {
    db.exec(SQL_LIVROS('livros_novo'));
    db.exec(`
      INSERT INTO livros_novo (id, nome, autor, editora, genero, isbn, capa, criado_em, atualizado_em)
      SELECT id, nome, autor, NULL, genero, isbn, capa, criado_em, atualizado_em FROM livros;
      DROP TABLE livros;
      ALTER TABLE livros_novo RENAME TO livros;
    `);
    db.exec(SQL_INDICES);
    db.exec('PRAGMA user_version = 1');
    db.exec('COMMIT');
    console.log(`Banco atualizado para a nova versão (backup em ${backup}).`);
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

migrar();

module.exports = { db, DATA_DIR, CAPAS_DIR };
