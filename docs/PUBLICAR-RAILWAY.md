# Publicar a Biblioteca no Railway com domínio próprio

Custo estimado: domínio `.com.br` a R$ 40/ano no Registro.br e plano Hobby do Railway a
US$ 5/mês (com US$ 5 de uso incluídos). Confira os preços nos sites antes de contratar.

O exemplo usa o domínio `bibliotecajoaoubaldo.com.br`; troque pelo que você registrar.

---

## Parte 1: registrar o domínio (Registro.br)

1. Acesse [registro.br](https://registro.br) e pesquise o nome desejado.
2. Se estiver disponível, clique em **Registrar** e crie sua conta com CPF.
   O `.com.br` pode ser registrado por pessoa física; outras categorias, como `.org.br`, pedem CNPJ.
3. Pague a taxa anual e aguarde a confirmação do registro por e-mail.
4. Na página do domínio, deixe a opção de DNS em **"Utilizar os servidores DNS do Registro.br"**
   (é o padrão). Você vai voltar aqui na Parte 4.

## Parte 2: criar a conta no Railway

1. Acesse [railway.com](https://railway.com) e entre com **Login with GitHub**, usando a conta
   `dantaswendel`.
2. Assine o plano **Hobby** (US$ 5/mês) nas configurações de cobrança da conta e cadastre um
   cartão aceito para compras internacionais.

## Parte 3: publicar o site

1. No Railway, clique em **New Project → Deploy from GitHub repo**.
   Autorize o aplicativo do Railway no GitHub e escolha o repositório
   `biblioteca-joao-ubaldo-ribeiro`.
2. **Crie o volume (disco persistente).** No projeto, use **+ New → Volume** (ou clique com o
   botão direito na área do projeto), ligue o volume ao serviço do site e use o caminho de
   montagem (*mount path*) **`/data`**.
   Sem o volume, os livros e as capas somem a cada atualização.
3. **Configure as variáveis.** No serviço, abra a aba **Variables** e adicione:

   | Variável | Valor |
   |---|---|
   | `HOST` | `0.0.0.0` |
   | `DATA_DIR` | `/data` |
   | `COOKIE_SECURE` | `1` |
   | `CLIENT_IP_HEADER` | `x-real-ip` |
   | `ADMIN_SENHA` | uma senha forte, com pelo menos 12 caracteres |

   Não crie a variável `PORT`: o Railway define sozinho.
   A `ADMIN_SENHA` só é usada na **primeira** inicialização, quando o banco ainda não tem
   usuários. Mudar o valor depois não troca a senha.
4. Aplique as mudanças (o Railway mostra um botão **Deploy** quando há alterações pendentes)
   e aguarde a publicação terminar.
5. Abra os **Logs** do serviço e confira as linhas:
   ```
   Acervo inicial importado: 168 livros adicionados, 0 já existiam.
   Biblioteca João Ubaldo Ribeiro em http://0.0.0.0:...
   ```
6. Em **Settings → Networking**, clique em **Generate Domain**. O Railway cria um endereço
   como `xxxx.up.railway.app`. Abra-o e entre com `admin@biblioteca.local` e a senha de
   `ADMIN_SENHA`.
7. **Teste se os dados ficam salvos:** cadastre um livro de teste com capa, clique em
   **Redeploy** no serviço e, quando terminar, confira se o livro e a capa continuam lá.
   Depois, exclua o livro de teste.

## Parte 4: ligar o domínio ao site

O Railway não tem IP fixo, então o domínio aponta para ele por **CNAME**, e cada domínio
precisa também de um registro **TXT** de verificação. O DNS do Registro.br aceita CNAME
apenas em subdomínios (como `www`), não no domínio "puro". Escolha uma opção:

### Opção A: só `www.bibliotecajoaoubaldo.com.br` (mais simples)

1. No Railway, em **Settings → Networking → Custom Domain**, adicione
   `www.bibliotecajoaoubaldo.com.br`. O Railway mostra um registro **CNAME** e um **TXT**.
2. No Registro.br, abra o domínio, vá em **DNS → Editar zona** e crie as duas entradas
   exatamente como o Railway mostrou, por exemplo:

   | Tipo | Nome | Valor |
   |---|---|---|
   | CNAME | `www` | `xxxx.up.railway.app` |
   | TXT | `_railway-verify.www` | `railway-verify=...` (o valor do Railway) |

3. Salve e aguarde. A verificação pode levar de alguns minutos a algumas horas. Quando o
   Railway mostrar o domínio como ativo, o HTTPS é configurado sozinho.

Limitação: quem digitar só `bibliotecajoaoubaldo.com.br`, sem `www`, não chega ao site.

### Opção B: com e sem `www` (usando Cloudflare, gratuito)

1. Crie uma conta em [cloudflare.com](https://www.cloudflare.com), adicione o domínio no plano
   gratuito e anote os dois **servidores de nomes** que a Cloudflare indicar.
2. No Registro.br, altere os servidores DNS do domínio para os da Cloudflare.
   A troca pode levar algumas horas.
3. No Railway, adicione dois domínios personalizados: `bibliotecajoaoubaldo.com.br` e
   `www.bibliotecajoaoubaldo.com.br`.
4. Na Cloudflare, em **DNS**, crie para cada um o **CNAME** e o **TXT** que o Railway mostrar.
   Deixe os registros CNAME como **"DNS only"** (nuvem cinza), não "Proxied".
5. Aguarde a verificação no Railway.

## Parte 5: atualizações

Depois de publicado, cada merge na branch `main` do GitHub faz o Railway publicar a nova
versão sozinho. Os livros e as capas ficam no volume `/data` e não são apagados.
Mudanças no banco de dados são aplicadas automaticamente ao iniciar, com cópia de segurança
na mesma pasta.

## Problemas comuns

| Sintoma | O que verificar |
|---|---|
| "Application failed to respond" | A variável `HOST` precisa ser `0.0.0.0`. |
| Livros somem depois de atualizar | O volume precisa estar ligado ao serviço com o caminho `/data`, e `DATA_DIR` precisa ser `/data`. |
| Login não funciona no domínio próprio | Confira `COOKIE_SECURE=1` e se o endereço abre com `https://`. |
| Domínio parado em "verificando" | Os registros CNAME **e** TXT precisam existir, com nomes e valores idênticos aos do Railway. |
| Esqueceu a senha do admin | Crie a variável `ADMIN_REDEFINIR_SENHA` com uma senha nova (8+ caracteres) e publique de novo. Entre com `admin@biblioteca.local` e essa senha e depois **apague a variável**. Mudar `ADMIN_SENHA` não altera um usuário já criado. |
