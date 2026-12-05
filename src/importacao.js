'use strict';
const path = require('node:path');
const { normalizarIsbn, isbnValido } = require('./seguranca');

const ARQUIVO = path.join(__dirname, '..', 'dados', 'acervo-inicial.json');
const CHAVE_META = 'acervo_inicial_importado';

const limpo = (v) => {
  const t = String(v ?? '').trim().replace(/\s+/g, ' ');
  return t || null;
};

// Importa o acervo de dados/acervo-inicial.json sem duplicar livros já cadastrados.
// Um livro é considerado repetido se tiver o mesmo ISBN, ou o mesmo nome e gênero
// de um livro existente (assim, editar autor/editora depois não gera duplicatas).
function importarAcervo(db) {
  const dados = require(ARQUIVO);
  const porIsbn = db.prepare('SELECT 1 FROM livros WHERE isbn = ?');
  const porDados = db.prepare('SELECT 1 FROM livros WHERE nome = ? COLLATE NOCASE AND genero = ? COLLATE NOCASE');
  const inserir = db.prepare('INSERT INTO livros (nome, autor, editora, genero, isbn) VALUES (?, ?, ?, ?, ?)');

  const r = { inseridos: 0, ignorados: 0, isbnDescartado: [] };
  db.exec('BEGIN');
  try {
    for (const [genero, livros] of Object.entries(dados)) {
      if (genero.startsWith('_')) continue;
      for (const [nomeBruto, editoraBruta, autorBruto, isbns = []] of livros) {
        const nome = limpo(nomeBruto);
        const editora = limpo(editoraBruta);
        const autor = limpo(autorBruto);
        if (!nome) continue;
        const isbn = isbns.map(normalizarIsbn).find(isbnValido) || null;
        if (isbns.length && !isbn) r.isbnDescartado.push(`${nome} (${isbns.join(' / ')})`);

        const repetido = (isbn && porIsbn.get(isbn)) || porDados.get(nome, genero);
        if (repetido) { r.ignorados++; continue; }
        inserir.run(nome, autor, editora, genero, isbn);
        r.inseridos++;
      }
    }
    db.prepare('INSERT OR REPLACE INTO meta (chave, valor) VALUES (?, ?)').run(CHAVE_META, new Date().toISOString());
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return r;
}

function acervoJaImportado(db) {
  return !!db.prepare('SELECT 1 FROM meta WHERE chave = ?').get(CHAVE_META);
}

module.exports = { importarAcervo, acervoJaImportado };
