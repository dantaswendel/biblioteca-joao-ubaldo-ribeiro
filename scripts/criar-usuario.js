'use strict';
// Uso: npm run criar-usuario -- "Nome" email@exemplo.com senha [admin|leitor]
const { db } = require('../src/db');
const { hashSenha, SENHA_MIN } = require('../src/seguranca');

const [nome, email, senha, perfil = 'leitor'] = process.argv.slice(2);

if (!nome || !email || !senha) {
  console.error('Uso: npm run criar-usuario -- "Nome" email@exemplo.com senha [admin|leitor]');
  process.exit(1);
}
if (!['admin', 'leitor'].includes(perfil)) {
  console.error('Perfil deve ser "admin" ou "leitor".');
  process.exit(1);
}
if (senha.length < SENHA_MIN) {
  console.error(`A senha deve ter ao menos ${SENHA_MIN} caracteres.`);
  process.exit(1);
}

try {
  db.prepare('INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)')
    .run(nome.trim(), email.trim().toLowerCase(), hashSenha(senha), perfil);
  console.log(`Usuário ${email} criado com perfil "${perfil}".`);
} catch (e) {
  console.error(/UNIQUE/.test(e.message) ? 'Já existe um usuário com esse e-mail.' : e.message);
  process.exit(1);
}
