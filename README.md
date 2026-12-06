# Biblioteca João Ubaldo Ribeiro

Sistema web de catálogo de livros com login, busca, filtro por gênero e capas.
Não tem dependências externas: usa apenas o Node.js 22.13 ou superior.

## Como rodar

```bash
npm start
# abre em http://127.0.0.1:3000
```

Na primeira execução, o sistema cria o usuário `admin@biblioteca.local` e mostra a senha
gerada no terminal. Para escolher a senha, defina `ADMIN_SENHA` antes de iniciar.

Administradores criam e removem usuários pelo próprio site, no menu **Usuários**
(perfil `admin` cadastra livros e usuários, `leitor` só consulta).
Também é possível criar pela linha de comando:

```bash
npm run criar-usuario -- "Maria Silva" maria@exemplo.com 'senha-com-8+' leitor
```

## Livros e acervo inicial

Cada livro tem **Nome** e **Gênero** (obrigatórios), **Autor**, **Editora** e **ISBN**
(opcionais; o ISBN é validado e não pode se repetir) e uma imagem de capa.

O acervo da planilha da biblioteca (168 livros: Crônica, Conto, Cordel, Infantil e Romance)
fica em `dados/acervo-inicial.json` e é carregado automaticamente na primeira vez que o
servidor inicia. Para carregar de novo sem duplicar livros já cadastrados:

```bash
npm run importar-acervo
```

Bancos criados na versão anterior são atualizados sozinhos ao iniciar; uma cópia de
segurança é salva em `data/biblioteca.db.backup-antes-editora`.

## Variáveis de ambiente

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3000` | Porta do servidor |
| `HOST` | `127.0.0.1` | Endereço de escuta |
| `DATA_DIR` | `./data` | Banco SQLite e capas enviadas |
| `COOKIE_SECURE` | desligado | Use `1` quando servir por HTTPS |
| `ADMIN_SENHA` | aleatória | Senha do admin inicial |
| `ADMIN_REDEFINIR_SENHA` | vazio | Se definida, redefine a senha de `admin@biblioteca.local` ao iniciar. Remova depois de entrar |
| `CLIENT_IP_HEADER` | vazio | Cabeçalho com o IP real do visitante atrás de proxy (no Railway: `x-real-ip`) |

## Publicar na internet

Veja o passo a passo em [`docs/PUBLICAR-RAILWAY.md`](docs/PUBLICAR-RAILWAY.md).

## Estrutura

- `src/server.js`: servidor HTTP, rotas da API, sessão, upload de capa
- `src/db.js`: banco SQLite (`node:sqlite`) e tabelas
- `src/seguranca.js`: hash de senha (scrypt), tokens, validação de ISBN
- `src/importacao.js` e `dados/acervo-inicial.json`: acervo inicial da planilha
- `public/`: interface (HTML, CSS, JS puro e ilustrações SVG)
- `scripts/criar-usuario.js`: cria usuários pela linha de comando
