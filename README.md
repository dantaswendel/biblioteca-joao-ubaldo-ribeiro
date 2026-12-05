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

Criar outros usuários (perfil `admin` cadastra livros, `leitor` só consulta):

```bash
npm run criar-usuario -- "Maria Silva" maria@exemplo.com 'senha-com-8+' leitor
```

## Variáveis de ambiente

| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | `3000` | Porta do servidor |
| `HOST` | `127.0.0.1` | Endereço de escuta |
| `DATA_DIR` | `./data` | Banco SQLite e capas enviadas |
| `COOKIE_SECURE` | desligado | Use `1` quando servir por HTTPS |
| `ADMIN_SENHA` | aleatória | Senha do admin inicial |

## Estrutura

- `src/server.js`: servidor HTTP, rotas da API, sessão, upload de capa
- `src/db.js`: banco SQLite (`node:sqlite`) e tabelas
- `src/seguranca.js`: hash de senha (scrypt), tokens, validação de ISBN
- `public/`: interface (HTML, CSS, JS puro e ilustrações SVG)
- `scripts/criar-usuario.js`: cria usuários pela linha de comando
