'use strict';
const crypto = require('node:crypto');

const SENHA_MIN = 8;

function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(senha, sal, 64);
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}

function verificarSenha(senha, armazenado) {
  const [alg, salHex, hashHex] = String(armazenado).split('$');
  if (alg !== 'scrypt' || !salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const obtido = crypto.scryptSync(senha, Buffer.from(salHex, 'hex'), esperado.length);
  return crypto.timingSafeEqual(esperado, obtido);
}

// Hash descartável para igualar o tempo de resposta quando o e-mail não existe.
const HASH_FALSO = hashSenha(crypto.randomBytes(8).toString('hex'));

function novoToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function normalizarIsbn(valor) {
  return String(valor ?? '').replace(/[\s-]/g, '').toUpperCase();
}

function isbnValido(isbn) {
  if (/^\d{9}[\dX]$/.test(isbn)) {
    let soma = 0;
    for (let i = 0; i < 10; i++) {
      const v = isbn[i] === 'X' ? 10 : Number(isbn[i]);
      soma += v * (10 - i);
    }
    return soma % 11 === 0;
  }
  if (/^\d{13}$/.test(isbn)) {
    let soma = 0;
    for (let i = 0; i < 12; i++) soma += Number(isbn[i]) * (i % 2 ? 3 : 1);
    return (10 - (soma % 10)) % 10 === Number(isbn[12]);
  }
  return false;
}

module.exports = {
  SENHA_MIN, hashSenha, verificarSenha, HASH_FALSO,
  novoToken, hashToken, normalizarIsbn, isbnValido,
};
