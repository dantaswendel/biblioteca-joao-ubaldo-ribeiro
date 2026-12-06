'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, CAPAS_DIR } = require('./db');
const seg = require('./seguranca');
const { importarAcervo, acervoJaImportado } = require('./importacao');

// Lê variáveis de ambiente sem espaços ou tabulações acidentais (comuns ao copiar e colar).
const env = (nome) => (process.env[nome] ?? '').trim();

const PORT = Number(env('PORT')) || 3000;
const HOST = env('HOST') || '127.0.0.1';
const COOKIE_SEGURO = env('COOKIE_SECURE') === '1';
const EMAIL_ADMIN_INICIAL = 'admin@biblioteca.local';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SESSAO_MS = 8 * 60 * 60 * 1000;
const COOKIE = 'bjur_sid';
const MAX_JSON = 16 * 1024;
const MAX_CAPA = 3 * 1024 * 1024;
const POR_PAGINA = 24;
// Atrás de um proxy confiável (ex.: Railway), indica o cabeçalho com o IP real do visitante.
// Deixe vazio quando o servidor recebe conexões direto (ex.: no seu computador).
const CABECALHO_IP = env('CLIENT_IP_HEADER').toLowerCase();

function ipCliente(req) {
  if (CABECALHO_IP) {
    const v = req.headers[CABECALHO_IP];
    if (typeof v === 'string' && v.trim()) return v.split(',')[0].trim();
  }
  return req.socket.remoteAddress;
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

// ---------- utilidades ----------
class HttpErro extends Error {
  constructor(status, mensagem, campos) {
    super(mensagem);
    this.status = status;
    this.campos = campos;
  }
}

function enviarJson(res, status, corpo) {
  const dados = JSON.stringify(corpo);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(dados),
    'Cache-Control': 'no-store',
  });
  res.end(dados);
}

function lerCorpo(req, limite) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > limite) {
        reject(new HttpErro(413, 'Conteúdo grande demais.'));
        req.destroy();
        return;
      }
      partes.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

async function lerJson(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) {
    throw new HttpErro(415, 'Envie os dados em JSON.');
  }
  const bruto = await lerCorpo(req, MAX_JSON);
  try {
    const obj = JSON.parse(bruto.toString('utf8'));
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) throw new Error();
    return obj;
  } catch {
    throw new HttpErro(400, 'JSON inválido.');
  }
}

function lerCookies(req) {
  const out = {};
  for (const par of (req.headers.cookie || '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0) out[par.slice(0, i).trim()] = decodeURIComponent(par.slice(i + 1).trim());
  }
  return out;
}

function definirCookie(res, valor, maxAgeSeg) {
  const attrs = [`${COOKIE}=${valor}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeg}`];
  if (COOKIE_SEGURO) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function cabecalhosSeguranca(res) {
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
    "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

// ---------- sessão ----------
function sessaoAtual(req) {
  const token = lerCookies(req)[COOKIE];
  if (!token) return null;
  const linha = db.prepare(`
    SELECT u.id, u.nome, u.email, u.perfil, s.expira_em
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token_hash = ?`).get(seg.hashToken(token));
  if (!linha) return null;
  if (linha.expira_em < Date.now()) {
    db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(seg.hashToken(token));
    return null;
  }
  return { id: linha.id, nome: linha.nome, email: linha.email, perfil: linha.perfil, token };
}

function exigirLogin(ctx) {
  if (!ctx.usuario) throw new HttpErro(401, 'Faça login para continuar.');
  return ctx.usuario;
}

function exigirAdmin(ctx) {
  const u = exigirLogin(ctx);
  if (u.perfil !== 'admin') throw new HttpErro(403, 'Apenas administradores podem fazer isso.');
  return u;
}

// Proteção contra CSRF: cabeçalho personalizado + checagem de Origin.
function verificarOrigem(req) {
  if (req.headers['x-requested-with'] !== 'fetch') {
    throw new HttpErro(403, 'Requisição não autorizada.');
  }
  const origem = req.headers.origin;
  if (origem) {
    let host;
    try { host = new URL(origem).host; } catch { host = null; }
    const permitidos = [req.headers.host];
    if (CABECALHO_IP && typeof req.headers['x-forwarded-host'] === 'string') {
      permitidos.push(req.headers['x-forwarded-host'].split(',')[0].trim());
    }
    if (!host || !permitidos.includes(host)) throw new HttpErro(403, 'Origem não autorizada.');
  }
}

// Limitação de tentativas de login (em memória).
const tentativas = new Map();
function limitarLogin(chave) {
  const agora = Date.now();
  const reg = tentativas.get(chave);
  if (!reg || reg.expira < agora) return;
  if (reg.n >= 8) throw new HttpErro(429, 'Muitas tentativas. Aguarde alguns minutos.');
}
function registrarFalha(chave) {
  const agora = Date.now();
  const reg = tentativas.get(chave);
  if (!reg || reg.expira < agora) tentativas.set(chave, { n: 1, expira: agora + 15 * 60 * 1000 });
  else reg.n++;
}
setInterval(() => {
  const agora = Date.now();
  for (const [k, v] of tentativas) if (v.expira < agora) tentativas.delete(k);
  db.prepare('DELETE FROM sessoes WHERE expira_em < ?').run(agora);
}, 10 * 60 * 1000).unref();

// ---------- validação de livros ----------
// Nome e gênero são obrigatórios; autor, editora e ISBN são opcionais.
function validarLivro(corpo, idAtual = null) {
  const erros = {};
  const texto = (campo, rotulo, max, obrigatorio) => {
    const v = typeof corpo[campo] === 'string' ? corpo[campo].trim().replace(/\s+/g, ' ') : '';
    if (!v && obrigatorio) erros[campo] = `${rotulo} é obrigatório.`;
    else if (v.length > max) erros[campo] = `${rotulo} deve ter no máximo ${max} caracteres.`;
    return v || null;
  };
  const nome = texto('nome', 'O nome', 300, true);
  const autor = texto('autor', 'O autor', 200, false);
  const editora = texto('editora', 'A editora', 200, false);
  const genero = texto('genero', 'O gênero', 100, true);
  const isbn = seg.normalizarIsbn(corpo.isbn) || null;
  if (isbn) {
    if (!seg.isbnValido(isbn)) erros.isbn = 'ISBN inválido (use 10 ou 13 dígitos válidos) ou deixe em branco.';
    else {
      const outro = db.prepare('SELECT id FROM livros WHERE isbn = ? AND id IS NOT ?').get(isbn, idAtual);
      if (outro) erros.isbn = 'Já existe um livro com este ISBN.';
    }
  }
  if (Object.keys(erros).length) throw new HttpErro(422, 'Verifique os campos informados.', erros);
  return { nome, autor, editora, genero, isbn };
}

function escaparLike(s) {
  return s.replace(/[\\%_]/g, (c) => '\\' + c);
}

function paraApi(l) {
  return { ...l, capa: l.capa ? `/capas/${l.capa}` : null };
}

function detectarImagem(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 12 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';
  return null;
}

function apagarArquivoCapa(nome) {
  if (!nome || !/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(nome)) return;
  fs.rm(path.join(CAPAS_DIR, nome), { force: true }, () => {});
}

// ---------- rotas da API ----------
const rotas = [];
const rota = (metodo, padrao, fn) => rotas.push({ metodo, re: new RegExp(`^${padrao}$`), fn });

rota('POST', '/api/login', async (ctx) => {
  const { email, senha } = await lerJson(ctx.req);
  const emailNorm = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const chave = `${ipCliente(ctx.req)}|${emailNorm}`;
  limitarLogin(chave);
  const usuario = typeof senha === 'string' && emailNorm && senha.length <= 200
    ? db.prepare('SELECT * FROM usuarios WHERE email = ?').get(emailNorm)
    : null;
  const ok = seg.verificarSenha(typeof senha === 'string' ? senha : '', usuario ? usuario.senha_hash : seg.HASH_FALSO);
  if (!usuario || !ok) {
    registrarFalha(chave);
    throw new HttpErro(401, 'E-mail ou senha incorretos.');
  }
  tentativas.delete(chave);
  const token = seg.novoToken();
  db.prepare('INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)')
    .run(seg.hashToken(token), usuario.id, Date.now() + SESSAO_MS);
  definirCookie(ctx.res, token, SESSAO_MS / 1000);
  enviarJson(ctx.res, 200, { id: usuario.id, nome: usuario.nome, email: usuario.email, perfil: usuario.perfil });
});

rota('POST', '/api/logout', async (ctx) => {
  if (ctx.usuario) db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(seg.hashToken(ctx.usuario.token));
  definirCookie(ctx.res, '', 0);
  enviarJson(ctx.res, 200, { ok: true });
});

rota('GET', '/api/me', async (ctx) => {
  const u = exigirLogin(ctx);
  enviarJson(ctx.res, 200, { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil });
});

// ---------- usuários (somente administradores) ----------
const PERFIS = ['admin', 'leitor'];

rota('GET', '/api/usuarios', async (ctx) => {
  exigirAdmin(ctx);
  enviarJson(ctx.res, 200, db.prepare(
    'SELECT id, nome, email, perfil, criado_em FROM usuarios ORDER BY nome COLLATE NOCASE'
  ).all());
});

rota('POST', '/api/usuarios', async (ctx) => {
  exigirAdmin(ctx);
  const corpo = await lerJson(ctx.req);
  const erros = {};
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim().replace(/\s+/g, ' ') : '';
  const email = typeof corpo.email === 'string' ? corpo.email.trim().toLowerCase() : '';
  const senha = typeof corpo.senha === 'string' ? corpo.senha : '';
  const perfil = corpo.perfil;

  if (!nome) erros.nome = 'O nome é obrigatório.';
  else if (nome.length > 100) erros.nome = 'O nome deve ter no máximo 100 caracteres.';
  if (!email) erros.email = 'O e-mail é obrigatório.';
  else if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.email = 'E-mail inválido.';
  else if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) erros.email = 'Já existe um usuário com este e-mail.';
  if (senha.length < seg.SENHA_MIN) erros.senha = `A senha deve ter ao menos ${seg.SENHA_MIN} caracteres.`;
  else if (senha.length > 200) erros.senha = 'A senha deve ter no máximo 200 caracteres.';
  if (!PERFIS.includes(perfil)) erros.perfil = 'Escolha um perfil válido.';
  if (Object.keys(erros).length) throw new HttpErro(422, 'Verifique os campos informados.', erros);

  const r = db.prepare('INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)')
    .run(nome, email, seg.hashSenha(senha), perfil);
  enviarJson(ctx.res, 201, db.prepare('SELECT id, nome, email, perfil, criado_em FROM usuarios WHERE id = ?').get(r.lastInsertRowid));
});

rota('DELETE', '/api/usuarios/(\\d+)', async (ctx, id) => {
  const atual = exigirAdmin(ctx);
  const alvo = db.prepare('SELECT id, perfil FROM usuarios WHERE id = ?').get(Number(id));
  if (!alvo) throw new HttpErro(404, 'Usuário não encontrado.');
  if (alvo.id === atual.id) throw new HttpErro(409, 'Você não pode remover o próprio usuário.');
  if (alvo.perfil === 'admin') {
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE perfil = 'admin'").get();
    if (n <= 1) throw new HttpErro(409, 'O sistema precisa de pelo menos um administrador.');
  }
  db.prepare('DELETE FROM usuarios WHERE id = ?').run(alvo.id);
  enviarJson(ctx.res, 200, { ok: true });
});

rota('GET', '/api/livros', async (ctx) => {
  exigirLogin(ctx);
  const p = ctx.url.searchParams;
  const q = (p.get('q') || '').trim().slice(0, 100);
  const genero = (p.get('genero') || '').trim().slice(0, 100);
  const autor = (p.get('autor') || '').trim().slice(0, 200);
  const pagina = Math.max(1, parseInt(p.get('pagina'), 10) || 1);

  const onde = [];
  const args = [];
  if (q) {
    const like = `%${escaparLike(q)}%`;
    const isbnLike = `%${escaparLike(seg.normalizarIsbn(q))}%`;
    onde.push(`(nome LIKE ? ESCAPE '\\' OR autor LIKE ? ESCAPE '\\' OR editora LIKE ? ESCAPE '\\' OR genero LIKE ? ESCAPE '\\' OR isbn LIKE ? ESCAPE '\\')`);
    args.push(like, like, like, like, isbnLike);
  }
  if (genero) { onde.push('genero = ? COLLATE NOCASE'); args.push(genero); }
  if (autor) { onde.push('autor = ? COLLATE NOCASE'); args.push(autor); }
  const filtro = onde.length ? `WHERE ${onde.join(' AND ')}` : '';

  const total = db.prepare(`SELECT COUNT(*) AS n FROM livros ${filtro}`).get(...args).n;
  const itens = db.prepare(
    `SELECT * FROM livros ${filtro} ORDER BY nome COLLATE NOCASE LIMIT ? OFFSET ?`
  ).all(...args, POR_PAGINA, (pagina - 1) * POR_PAGINA);

  enviarJson(ctx.res, 200, {
    itens: itens.map(paraApi), total, pagina, por_pagina: POR_PAGINA,
    paginas: Math.max(1, Math.ceil(total / POR_PAGINA)),
  });
});

rota('GET', '/api/generos', async (ctx) => {
  exigirLogin(ctx);
  enviarJson(ctx.res, 200, db.prepare('SELECT DISTINCT genero AS v FROM livros ORDER BY genero COLLATE NOCASE').all().map((r) => r.v));
});

rota('GET', '/api/autores', async (ctx) => {
  exigirLogin(ctx);
  enviarJson(ctx.res, 200, db.prepare('SELECT DISTINCT autor AS v FROM livros WHERE autor IS NOT NULL ORDER BY autor COLLATE NOCASE').all().map((r) => r.v));
});

rota('GET', '/api/editoras', async (ctx) => {
  exigirLogin(ctx);
  enviarJson(ctx.res, 200, db.prepare('SELECT DISTINCT editora AS v FROM livros WHERE editora IS NOT NULL ORDER BY editora COLLATE NOCASE').all().map((r) => r.v));
});

function buscarLivro(id) {
  const livro = db.prepare('SELECT * FROM livros WHERE id = ?').get(Number(id));
  if (!livro) throw new HttpErro(404, 'Livro não encontrado.');
  return livro;
}

rota('GET', '/api/livros/(\\d+)', async (ctx, id) => {
  exigirLogin(ctx);
  enviarJson(ctx.res, 200, paraApi(buscarLivro(id)));
});

rota('POST', '/api/livros', async (ctx) => {
  exigirAdmin(ctx);
  const d = validarLivro(await lerJson(ctx.req));
  const r = db.prepare('INSERT INTO livros (nome, autor, editora, genero, isbn) VALUES (?, ?, ?, ?, ?)')
    .run(d.nome, d.autor, d.editora, d.genero, d.isbn);
  enviarJson(ctx.res, 201, paraApi(buscarLivro(r.lastInsertRowid)));
});

rota('PUT', '/api/livros/(\\d+)', async (ctx, id) => {
  exigirAdmin(ctx);
  buscarLivro(id);
  const d = validarLivro(await lerJson(ctx.req), Number(id));
  db.prepare(`UPDATE livros SET nome = ?, autor = ?, editora = ?, genero = ?, isbn = ?, atualizado_em = datetime('now') WHERE id = ?`)
    .run(d.nome, d.autor, d.editora, d.genero, d.isbn, Number(id));
  enviarJson(ctx.res, 200, paraApi(buscarLivro(id)));
});

rota('DELETE', '/api/livros/(\\d+)', async (ctx, id) => {
  exigirAdmin(ctx);
  const livro = buscarLivro(id);
  db.prepare('DELETE FROM livros WHERE id = ?').run(livro.id);
  apagarArquivoCapa(livro.capa);
  enviarJson(ctx.res, 200, { ok: true });
});

rota('PUT', '/api/livros/(\\d+)/capa', async (ctx, id) => {
  exigirAdmin(ctx);
  const livro = buscarLivro(id);
  const buf = await lerCorpo(ctx.req, MAX_CAPA);
  const ext = detectarImagem(buf);
  if (!ext) throw new HttpErro(415, 'A capa deve ser uma imagem JPG, PNG ou WebP.');
  const arquivo = `${crypto.randomBytes(16).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(CAPAS_DIR, arquivo), buf, { flag: 'wx' });
  db.prepare(`UPDATE livros SET capa = ?, atualizado_em = datetime('now') WHERE id = ?`).run(arquivo, livro.id);
  apagarArquivoCapa(livro.capa);
  enviarJson(ctx.res, 200, paraApi(buscarLivro(id)));
});

rota('DELETE', '/api/livros/(\\d+)/capa', async (ctx, id) => {
  exigirAdmin(ctx);
  const livro = buscarLivro(id);
  db.prepare(`UPDATE livros SET capa = NULL, atualizado_em = datetime('now') WHERE id = ?`).run(livro.id);
  apagarArquivoCapa(livro.capa);
  enviarJson(ctx.res, 200, paraApi(buscarLivro(id)));
});

// ---------- arquivos estáticos e capas ----------
function enviarArquivo(res, caminho, cache) {
  fs.stat(caminho, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Não encontrado');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(caminho).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': cache,
    });
    fs.createReadStream(caminho).pipe(res);
  });
}

function servirEstatico(ctx) {
  const { res, url } = ctx;
  const rel = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const caminho = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!caminho.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); return res.end();
  }
  enviarArquivo(res, caminho, 'no-cache');
}

function servirCapa(ctx, arquivo) {
  exigirLogin(ctx);
  if (!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(arquivo)) throw new HttpErro(404, 'Capa não encontrada.');
  enviarArquivo(ctx.res, path.join(CAPAS_DIR, arquivo), 'private, max-age=86400');
}

// ---------- servidor ----------
const servidor = http.createServer(async (req, res) => {
  cabecalhosSeguranca(res);
  const ctx = { req, res, url: new URL(req.url, 'http://localhost'), usuario: null };
  try {
    ctx.usuario = sessaoAtual(req);
    const { pathname } = ctx.url;

    if (pathname.startsWith('/api/')) {
      if (req.method !== 'GET') verificarOrigem(req);
      for (const r of rotas) {
        if (r.metodo !== req.method) continue;
        const m = r.re.exec(pathname);
        if (m) return await r.fn(ctx, ...m.slice(1));
      }
      throw new HttpErro(404, 'Rota não encontrada.');
    }

    const capa = /^\/capas\/([^/]+)$/.exec(pathname);
    if (capa && req.method === 'GET') return servirCapa(ctx, capa[1]);

    if (req.method === 'GET' || req.method === 'HEAD') return servirEstatico(ctx);
    throw new HttpErro(405, 'Método não permitido.');
  } catch (e) {
    if (res.headersSent) return res.end();
    if (e instanceof HttpErro) return enviarJson(res, e.status, { erro: e.message, campos: e.campos });
    console.error(e);
    enviarJson(res, 500, { erro: 'Erro interno do servidor.' });
  }
});

// Cria um administrador inicial se o banco estiver vazio.
function garantirAdminInicial() {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get();
  if (n > 0) return;
  const senha = env('ADMIN_SENHA') || crypto.randomBytes(9).toString('base64url');
  db.prepare('INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?, ?, ?, ?)')
    .run('Administrador', EMAIL_ADMIN_INICIAL, seg.hashSenha(senha), 'admin');
  console.log('\n  Usuário inicial criado (troque a senha ou crie outro admin):');
  console.log(`    e-mail: ${EMAIL_ADMIN_INICIAL}`);
  console.log(`    senha:  ${env('ADMIN_SENHA') ? '(definida em ADMIN_SENHA)' : senha}\n`);
}

// Recuperação de acesso: com ADMIN_REDEFINIR_SENHA definida, a senha do admin inicial
// passa a ser esse valor ao iniciar (o usuário é recriado como admin se não existir).
// Depois de entrar, remova a variável.
function redefinirSenhaAdmin() {
  const senha = env('ADMIN_REDEFINIR_SENHA');
  if (!senha) return;
  if (senha.length < seg.SENHA_MIN || senha.length > 200) {
    console.error(`ADMIN_REDEFINIR_SENHA ignorada: a senha deve ter de ${seg.SENHA_MIN} a 200 caracteres.`);
    return;
  }
  const hash = seg.hashSenha(senha);
  const existente = db.prepare('SELECT id FROM usuarios WHERE email = ?').get(EMAIL_ADMIN_INICIAL);
  if (existente) {
    db.prepare("UPDATE usuarios SET senha_hash = ?, perfil = 'admin' WHERE id = ?").run(hash, existente.id);
    db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(existente.id);
  } else {
    db.prepare("INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES (?, ?, ?, 'admin')")
      .run('Administrador', EMAIL_ADMIN_INICIAL, hash);
  }
  console.log(`Senha de ${EMAIL_ADMIN_INICIAL} redefinida por ADMIN_REDEFINIR_SENHA. Remova a variável depois de entrar.`);
}

// Na primeira execução desta versão, carrega o acervo da planilha (sem duplicar livros).
function garantirAcervoInicial() {
  if (acervoJaImportado(db)) return;
  const r = importarAcervo(db);
  console.log(`Acervo inicial importado: ${r.inseridos} livros adicionados, ${r.ignorados} já existiam.`);
}

garantirAdminInicial();
redefinirSenhaAdmin();
garantirAcervoInicial();
servidor.listen(PORT, HOST, () => {
  console.log(`Biblioteca João Ubaldo Ribeiro em http://${HOST}:${PORT}`);
});
