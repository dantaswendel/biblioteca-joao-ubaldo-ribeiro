'use strict';
// Uso: npm run importar-acervo
// Adiciona os livros de dados/acervo-inicial.json. Livros já cadastrados não são duplicados.
const { db } = require('../src/db');
const { importarAcervo } = require('../src/importacao');

const r = importarAcervo(db);
console.log(`Livros adicionados: ${r.inseridos}. Já existentes (ignorados): ${r.ignorados}.`);
if (r.isbnDescartado.length) {
  console.log('ISBNs inválidos, livros cadastrados sem ISBN:');
  for (const l of r.isbnDescartado) console.log(`  - ${l}`);
}
