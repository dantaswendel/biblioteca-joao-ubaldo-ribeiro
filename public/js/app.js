'use strict';

const app = document.getElementById('app');
const estado = { usuario: null };
const MAX_CAPA = 3 * 1024 * 1024;
const TIPOS_CAPA = ['image/jpeg', 'image/png', 'image/webp'];

// ---------- utilidades ----------
// Cria elementos sem innerHTML (texto sempre como texto).
function h(tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const f of filhos.flat(Infinity)) if (f != null && f !== false) el.append(f);
  return el;
}

class ErroApi extends Error {
  constructor(status, mensagem, campos) { super(mensagem); this.status = status; this.campos = campos || {}; }
}

async function api(caminho, { metodo = 'GET', json, corpo, tipo } = {}) {
  const headers = { 'X-Requested-With': 'fetch' };
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  else if (corpo !== undefined) { headers['Content-Type'] = tipo; body = corpo; }
  let resp;
  try {
    resp = await fetch(caminho, { method: metodo, headers, body, credentials: 'same-origin' });
  } catch {
    throw new ErroApi(0, 'Sem conexão com o servidor.');
  }
  const dados = await resp.json().catch(() => ({}));
  if (resp.status === 401 && caminho !== '/api/login') {
    estado.usuario = null;
    if (location.hash !== '#/login') location.hash = '#/login';
  }
  if (!resp.ok) throw new ErroApi(resp.status, dados.erro || 'Ocorreu um erro.', dados.campos);
  return dados;
}

const NAO_INFORMADO = () => h('span', { class: 'nao-informado' }, 'Não informado');
const ehAdmin = () => estado.usuario && estado.usuario.perfil === 'admin';
const irPara = (hash) => { location.hash = hash; };

function montar(...nos) {
  app.replaceChildren(...nos);
  window.scrollTo(0, 0);
}

// ---------- componentes ----------
function marca(alvo = '#/') {
  return h('a', { class: 'marca', href: alvo, 'aria-label': 'Biblioteca João Ubaldo Ribeiro, página inicial' },
    h('img', { src: '/img/logo.svg', alt: '', width: 44, height: 44 }),
    h('span', { class: 'marca-texto' }, 'Biblioteca João Ubaldo Ribeiro',
      h('small', {}, 'Baía de Todos os Santos')));
}

function layout(conteudo) {
  const sair = async () => {
    try { await api('/api/logout', { metodo: 'POST', json: {} }); } catch { /* segue para o login */ }
    estado.usuario = null;
    irPara('#/login');
  };
  return h('div', { class: 'pagina' },
    h('header', { class: 'cabecalho' },
      h('div', { class: 'cabecalho-interno' },
        marca(),
        h('nav', { class: 'nav', 'aria-label': 'Principal' },
          h('span', { class: 'nav-usuario' }, estado.usuario.nome),
          h('a', { class: 'btn btn-suave', href: '#/' }, 'Catálogo'),
          ehAdmin() && h('a', { class: 'btn btn-suave', href: '#/usuarios' }, 'Usuários'),
          ehAdmin() && h('a', { class: 'btn', href: '#/novo' }, 'Novo livro'),
          h('button', { class: 'btn btn-suave', type: 'button', onclick: sair }, 'Sair')))),
    h('main', { id: 'conteudo', tabindex: '-1' }, conteudo),
    h('footer', { class: 'rodape' }, 'Salvador, Bahia · Biblioteca João Ubaldo Ribeiro'));
}

function capaOuPadrao(livro) {
  return h('div', { class: 'cartao-capa' },
    livro.capa
      ? h('img', { src: livro.capa, alt: `Capa do livro ${livro.nome}`, loading: 'lazy' })
      : h('div', { class: 'sem-capa', role: 'img', 'aria-label': `Livro sem capa: ${livro.nome}` }, h('span', {}, livro.nome)));
}

function campoTexto({ id, rotulo, valor = '', tipo = 'text', erro, dica, lista, auto, maxlength, obrigatorio }) {
  return h('div', { class: `campo${erro ? ' campo-erro' : ''}` },
    h('label', { for: id }, rotulo),
    h('input', {
      id, name: id, type: tipo, value: valor, list: lista, autocomplete: auto,
      maxlength, required: obrigatorio, 'aria-invalid': erro ? 'true' : false,
      'aria-describedby': erro ? `${id}-erro` : false,
    }),
    erro && h('div', { class: 'msg-erro', id: `${id}-erro`, role: 'alert' }, erro),
    dica && !erro && h('div', { class: 'dica' }, dica));
}

// ---------- páginas ----------
function paginaLogin() {
  const caixaErro = h('div', { 'aria-live': 'polite' });
  const botao = h('button', { class: 'btn', type: 'submit' }, 'Entrar');
  const form = h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    caixaErro.replaceChildren();
    botao.disabled = true;
    try {
      estado.usuario = await api('/api/login', {
        metodo: 'POST',
        json: { email: form.email.value, senha: form.senha.value },
      });
      irPara('#/');
    } catch (err) {
      caixaErro.replaceChildren(h('div', { class: 'alerta alerta-erro', role: 'alert' }, err.message));
      form.senha.value = '';
      form.senha.focus();
    } finally {
      botao.disabled = false;
    }
  } },
    campoTexto({ id: 'email', rotulo: 'E-mail', tipo: 'email', auto: 'username', obrigatorio: true, maxlength: 200 }),
    campoTexto({ id: 'senha', rotulo: 'Senha', tipo: 'password', auto: 'current-password', obrigatorio: true, maxlength: 200 }),
    caixaErro,
    botao);

  montar(h('div', { class: 'login' },
    h('div', { class: 'login-arte', role: 'img', 'aria-label': 'Ilustração da Baía de Todos os Santos ao entardecer' }),
    h('main', { class: 'login-painel', id: 'conteudo' },
      h('div', { class: 'login-caixa' },
        marca('#/login'),
        h('h1', {}, 'Bem-vindo(a)'),
        h('p', { class: 'sub' }, 'Entre para consultar o acervo da biblioteca.'),
        form))));
  form.email.focus();
}

async function paginaCatalogo(params) {
  const q = params.get('q') || '';
  const genero = params.get('genero') || '';
  const pagina = Math.max(1, parseInt(params.get('pagina'), 10) || 1);

  const consulta = new URLSearchParams();
  if (q) consulta.set('q', q);
  if (genero) consulta.set('genero', genero);
  consulta.set('pagina', pagina);

  const [res, generos] = await Promise.all([api(`/api/livros?${consulta}`), api('/api/generos')]);

  const filtros = h('form', { class: 'filtros', role: 'search', onsubmit: (e) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (filtros.q.value.trim()) p.set('q', filtros.q.value.trim());
    if (filtros.genero.value) p.set('genero', filtros.genero.value);
    irPara(`#/?${p}`);
  } },
    h('div', {},
      h('label', { for: 'q' }, 'Buscar'),
      h('input', { id: 'q', name: 'q', type: 'search', value: q, placeholder: 'Nome, autor, editora, gênero ou ISBN', maxlength: 100 })),
    h('div', {},
      h('label', { for: 'genero' }, 'Gênero'),
      h('select', { id: 'genero', name: 'genero' },
        h('option', { value: '' }, 'Todos'),
        generos.map((g) => h('option', { value: g, selected: g.toLowerCase() === genero.toLowerCase() }, g)))),
    h('button', { class: 'btn', type: 'submit' }, 'Filtrar'));

  const link = (p) => {
    const x = new URLSearchParams();
    if (q) x.set('q', q);
    if (genero) x.set('genero', genero);
    x.set('pagina', p);
    return `#/?${x}`;
  };

  const lista = res.itens.length
    ? h('ul', { class: 'grade' }, res.itens.map((l) =>
      h('li', {}, h('a', { class: 'cartao', href: `#/livro/${l.id}` },
        capaOuPadrao(l),
        h('div', { class: 'cartao-titulo' }, l.nome),
        h('div', { class: 'cartao-autor' }, l.autor || 'Autor não informado'),
        l.editora && h('div', { class: 'cartao-editora' }, l.editora),
        h('span', { class: 'etiqueta' }, l.genero)))))
    : h('div', { class: 'vazio' },
      h('img', { src: '/img/logo.svg', alt: '' }),
      h('p', {}, q || genero ? 'Nenhum livro encontrado com esses filtros.' : 'Ainda não há livros cadastrados.'),
      ehAdmin() && !q && !genero && h('a', { class: 'btn', href: '#/novo' }, 'Cadastrar o primeiro livro'));

  const paginacao = res.paginas > 1 && h('nav', { class: 'paginacao', 'aria-label': 'Paginação' },
    pagina > 1 ? h('a', { class: 'btn btn-suave', href: link(pagina - 1) }, '← Anterior') : h('span', {}),
    h('span', {}, `Página ${res.pagina} de ${res.paginas}`),
    pagina < res.paginas ? h('a', { class: 'btn btn-suave', href: link(pagina + 1) }, 'Próxima →') : h('span', {}));

  montar(layout([
    h('div', { class: 'titulo-linha' },
      h('div', {}, h('h1', {}, 'Acervo'),
        h('p', {}, `${res.total} ${res.total === 1 ? 'livro' : 'livros'}`))),
    filtros, lista, paginacao]));
}

async function paginaDetalhe(id) {
  const livro = await api(`/api/livros/${id}`);
  const excluir = async () => {
    if (!confirm(`Excluir "${livro.nome}"? Esta ação não pode ser desfeita.`)) return;
    try { await api(`/api/livros/${id}`, { metodo: 'DELETE' }); irPara('#/'); }
    catch (e) { alert(e.message); }
  };
  document.title = `${livro.nome} · Biblioteca João Ubaldo Ribeiro`;
  montar(layout([
    h('a', { class: 'voltar', href: '#/' }, '← Voltar ao acervo'),
    h('article', { class: 'detalhe' },
      capaOuPadrao(livro),
      h('div', {},
        h('h1', {}, livro.nome),
        h('p', { class: 'autor' }, livro.autor || 'Autor não informado'),
        h('span', { class: 'etiqueta' }, livro.genero),
        h('dl', { class: 'ficha' },
          h('dt', {}, 'Nome'), h('dd', {}, livro.nome),
          h('dt', {}, 'Autor'), h('dd', {}, livro.autor || NAO_INFORMADO()),
          h('dt', {}, 'Editora'), h('dd', {}, livro.editora || NAO_INFORMADO()),
          h('dt', {}, 'Gênero'), h('dd', {}, livro.genero),
          h('dt', {}, 'ISBN'), h('dd', {}, livro.isbn || NAO_INFORMADO())),
        ehAdmin() && h('div', { class: 'acoes' },
          h('a', { class: 'btn', href: `#/editar/${id}` }, 'Editar'),
          h('button', { class: 'btn btn-perigo', type: 'button', onclick: excluir }, 'Excluir'))))]));
}

async function paginaFormulario(id) {
  if (!ehAdmin()) { irPara('#/'); return; }
  const livro = id ? await api(`/api/livros/${id}`) : { nome: '', autor: '', editora: '', genero: '', isbn: '', capa: null };
  for (const c of ['autor', 'editora', 'isbn']) livro[c] = livro[c] || '';
  const [generos, autores, editoras] = await Promise.all([api('/api/generos'), api('/api/autores'), api('/api/editoras')]);
  let erros = {};
  let erroGeral = '';
  let arquivo = null;
  let removerCapa = false;

  function desenhar() {
    const previa = h('div', { class: 'previa' },
      arquivo ? h('img', { src: URL.createObjectURL(arquivo), alt: 'Pré-visualização da capa' })
        : (!removerCapa && livro.capa) ? h('img', { src: livro.capa, alt: 'Capa atual' })
          : h('div', { class: 'sem-capa', role: 'img', 'aria-label': 'Sem capa' }, h('span', {}, 'Sem capa')));

    const entrada = h('input', { id: 'capa', type: 'file', accept: TIPOS_CAPA.join(','), onchange: (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (!TIPOS_CAPA.includes(f.type)) { erros.capa = 'Use uma imagem JPG, PNG ou WebP.'; arquivo = null; }
      else if (f.size > MAX_CAPA) { erros.capa = 'A imagem deve ter no máximo 3 MB.'; arquivo = null; }
      else { delete erros.capa; arquivo = f; removerCapa = false; }
      guardarCampos();
      desenhar();
    } });

    const botao = h('button', { class: 'btn', type: 'submit' }, id ? 'Salvar alterações' : 'Cadastrar livro');

    const form = h('form', { class: 'form-caixa', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      guardarCampos();
      erros = {};
      erroGeral = '';
      botao.disabled = true;
      try {
        const dados = { nome: livro.nome, autor: livro.autor, editora: livro.editora, genero: livro.genero, isbn: livro.isbn };
        const salvo = id
          ? await api(`/api/livros/${id}`, { metodo: 'PUT', json: dados })
          : await api('/api/livros', { metodo: 'POST', json: dados });
        try {
          if (arquivo) {
            await api(`/api/livros/${salvo.id}/capa`, { metodo: 'PUT', corpo: arquivo, tipo: arquivo.type });
          } else if (removerCapa && salvo.capa) {
            await api(`/api/livros/${salvo.id}/capa`, { metodo: 'DELETE' });
          }
        } catch (errCapa) {
          alert(`O livro foi salvo, mas a capa não: ${errCapa.message}`);
        }
        irPara(`#/livro/${salvo.id}`);
      } catch (err) {
        erros = err.campos || {};
        erroGeral = Object.keys(erros).length ? '' : err.message;
        desenhar();
        const primeiro = document.querySelector('.campo-erro input');
        if (primeiro) primeiro.focus();
      }
    } },
      erroGeral && h('div', { class: 'alerta alerta-erro', role: 'alert' }, erroGeral),
      h('div', { class: 'form-grade' },
        h('div', { class: 'form-campos' },
          campoTexto({ id: 'nome', rotulo: 'Nome do livro', valor: livro.nome, erro: erros.nome, maxlength: 300, obrigatorio: true }),
          campoTexto({ id: 'autor', rotulo: 'Autor (opcional)', valor: livro.autor, erro: erros.autor, maxlength: 200, lista: 'lista-autores' }),
          campoTexto({ id: 'editora', rotulo: 'Editora (opcional)', valor: livro.editora, erro: erros.editora, maxlength: 200, lista: 'lista-editoras' }),
          campoTexto({ id: 'genero', rotulo: 'Gênero', valor: livro.genero, erro: erros.genero, maxlength: 100, lista: 'lista-generos', obrigatorio: true }),
          campoTexto({ id: 'isbn', rotulo: 'ISBN (opcional)', valor: livro.isbn, erro: erros.isbn, maxlength: 20, dica: 'ISBN-10 ou ISBN-13, com ou sem hífens.' }),
          h('datalist', { id: 'lista-autores' }, autores.map((a) => h('option', { value: a }))),
          h('datalist', { id: 'lista-editoras' }, editoras.map((e) => h('option', { value: e }))),
          h('datalist', { id: 'lista-generos' }, generos.map((g) => h('option', { value: g })))),
        h('div', {},
          h('label', { for: 'capa' }, 'Capa'),
          previa,
          entrada,
          erros.capa && h('div', { class: 'msg-erro', role: 'alert' }, erros.capa),
          h('div', { class: 'dica' }, 'JPG, PNG ou WebP, até 3 MB.'),
          id && livro.capa && h('label', { class: 'checagem' },
            h('input', { type: 'checkbox', checked: removerCapa, onchange: (e) => {
              removerCapa = e.target.checked;
              if (removerCapa) arquivo = null;
              guardarCampos();
              desenhar();
            } }), 'Remover capa atual'))),
      h('div', { class: 'acoes' },
        botao,
        h('a', { class: 'btn btn-suave', href: id ? `#/livro/${id}` : '#/' }, 'Cancelar')));

    function guardarCampos() {
      const f = document.querySelector('form.form-caixa');
      if (!f) return;
      for (const c of ['nome', 'autor', 'editora', 'genero', 'isbn']) livro[c] = f.elements[c].value;
    }
    document.title = `${id ? 'Editar' : 'Novo'} livro · Biblioteca João Ubaldo Ribeiro`;
    montar(layout([
      h('a', { class: 'voltar', href: id ? `#/livro/${id}` : '#/' }, '← Voltar'),
      h('h1', {}, id ? 'Editar livro' : 'Novo livro'),
      form]));
  }

  desenhar();
  document.getElementById('nome').focus();
}

async function paginaUsuarios() {
  if (!ehAdmin()) { irPara('#/'); return; }
  const usuarios = await api('/api/usuarios');
  let erros = {};
  let mensagem = null;
  const valores = { nome: '', email: '', perfil: 'leitor' };

  const formatarData = (s) => {
    const d = new Date(`${String(s).replace(' ', 'T')}Z`);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR');
  };

  function desenhar() {
    const botao = h('button', { class: 'btn', type: 'submit' }, 'Criar usuário');
    const form = h('form', { class: 'form-caixa', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      valores.nome = form.elements.nome.value;
      valores.email = form.elements.email.value;
      valores.perfil = form.elements.perfil.value;
      erros = {};
      mensagem = null;
      botao.disabled = true;
      try {
        const novo = await api('/api/usuarios', {
          metodo: 'POST',
          json: { nome: valores.nome, email: valores.email, senha: form.elements.senha.value, perfil: valores.perfil },
        });
        usuarios.push(novo);
        usuarios.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        mensagem = { tipo: 'ok', texto: `Usuário ${novo.email} criado. Informe a senha a ele por um canal seguro.` };
        valores.nome = ''; valores.email = ''; valores.perfil = 'leitor';
      } catch (err) {
        erros = err.campos || {};
        if (!Object.keys(erros).length) mensagem = { tipo: 'erro', texto: err.message };
      }
      desenhar();
      const primeiro = document.querySelector('.campo-erro input, .campo-erro select');
      if (primeiro) primeiro.focus();
    } },
      h('h2', {}, 'Novo usuário'),
      campoTexto({ id: 'nome', rotulo: 'Nome', valor: valores.nome, erro: erros.nome, maxlength: 100, obrigatorio: true }),
      campoTexto({ id: 'email', rotulo: 'E-mail (usado no login)', tipo: 'email', valor: valores.email, erro: erros.email, maxlength: 200, auto: 'off', obrigatorio: true }),
      campoTexto({ id: 'senha', rotulo: 'Senha', tipo: 'password', erro: erros.senha, maxlength: 200, auto: 'new-password', dica: 'Pelo menos 8 caracteres.', obrigatorio: true }),
      h('div', { class: `campo${erros.perfil ? ' campo-erro' : ''}` },
        h('label', { for: 'perfil' }, 'Perfil'),
        h('select', { id: 'perfil', name: 'perfil' },
          h('option', { value: 'leitor', selected: valores.perfil === 'leitor' }, 'Leitor (só consulta o acervo)'),
          h('option', { value: 'admin', selected: valores.perfil === 'admin' }, 'Administrador (cadastra livros e usuários)')),
        erros.perfil && h('div', { class: 'msg-erro', role: 'alert' }, erros.perfil)),
      h('div', { class: 'acoes' }, botao));

    const remover = async (u) => {
      if (!confirm(`Remover o usuário ${u.email}? Ele não poderá mais entrar no sistema.`)) return;
      try {
        await api(`/api/usuarios/${u.id}`, { metodo: 'DELETE' });
        usuarios.splice(usuarios.indexOf(u), 1);
        mensagem = { tipo: 'ok', texto: `Usuário ${u.email} removido.` };
      } catch (err) {
        mensagem = { tipo: 'erro', texto: err.message };
      }
      desenhar();
    };

    const tabela = h('div', { class: 'form-caixa tabela-caixa' },
      h('h2', {}, `Usuários cadastrados (${usuarios.length})`),
      h('table', { class: 'tabela' },
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, 'Nome'), h('th', { scope: 'col' }, 'E-mail'),
          h('th', { scope: 'col' }, 'Perfil'), h('th', { scope: 'col' }, 'Criado em'),
          h('th', { scope: 'col' }, h('span', { class: 'somente-leitor-de-tela' }, 'Ações')))),
        h('tbody', {}, usuarios.map((u) => h('tr', {},
          h('td', { 'data-rotulo': 'Nome' }, u.nome),
          h('td', { 'data-rotulo': 'E-mail' }, u.email),
          h('td', { 'data-rotulo': 'Perfil' }, h('span', { class: 'etiqueta' }, u.perfil === 'admin' ? 'Administrador' : 'Leitor')),
          h('td', { 'data-rotulo': 'Criado em' }, formatarData(u.criado_em)),
          h('td', {}, u.id === estado.usuario.id
            ? h('span', { class: 'nao-informado' }, 'Você')
            : h('button', { class: 'btn btn-perigo', type: 'button', onclick: () => remover(u) }, 'Remover')))))));

    document.title = 'Usuários · Biblioteca João Ubaldo Ribeiro';
    montar(layout([
      h('a', { class: 'voltar', href: '#/' }, '← Voltar ao acervo'),
      h('h1', {}, 'Usuários'),
      mensagem && h('div', { class: `alerta alerta-${mensagem.tipo}`, role: mensagem.tipo === 'erro' ? 'alert' : 'status' }, mensagem.texto),
      h('div', { class: 'usuarios-grade' }, form, tabela)]));
  }

  desenhar();
}

// ---------- roteador ----------
async function rotear() {
  document.title = 'Biblioteca João Ubaldo Ribeiro';
  const [caminho, consulta = ''] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(consulta);

  try {
    if (!estado.usuario) {
      try { estado.usuario = await api('/api/me'); } catch { estado.usuario = null; }
    }
    if (caminho === '/login') {
      if (estado.usuario) return irPara('#/');
      return paginaLogin();
    }
    if (!estado.usuario) return irPara('#/login');

    let m;
    if (caminho === '/') return await paginaCatalogo(params);
    if (caminho === '/novo') return await paginaFormulario(null);
    if (caminho === '/usuarios') return await paginaUsuarios();
    if ((m = /^\/livro\/(\d+)$/.exec(caminho))) return await paginaDetalhe(m[1]);
    if ((m = /^\/editar\/(\d+)$/.exec(caminho))) return await paginaFormulario(m[1]);
    irPara('#/');
  } catch (err) {
    if (err.status === 401) return;
    const corpo = h('div', { class: 'vazio' },
      h('img', { src: '/img/logo.svg', alt: '' }),
      h('p', {}, err.status === 404 ? 'Livro não encontrado.' : err.message),
      h('a', { class: 'btn', href: '#/' }, 'Voltar ao acervo'));
    montar(estado.usuario ? layout(corpo) : corpo);
  }
}

window.addEventListener('hashchange', rotear);
rotear();
