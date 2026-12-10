# app/ — código do sistema Nova AI

Código-fonte do app **Nova AI** (Electron 34, versão 1.1.15), comum a Mac e Windows.
É o port para macOS do app Windows original, mantendo os ramos de Windows.

- **Base:** o app instalado no Mac (`Nova AI Mac.app`), comparado em 15/11/2026 arquivo por arquivo com o pacote `Nova-AI-Mac-AppleSilicon-2026-11-10.dmg`.
- **`dist/`** = bundle compilado da interface (não há fonte React neste repositório)
- **`electron/`** = processo principal e serviços (iPhone/GPS/idioma/proxy/câmera)
- **`public/`, `audio/`, `youtube_auto/`, `physical_mobile/`** = assets e módulos auxiliares
- **`scripts/`** = utilitários de build/instalação (ver abaixo)

## Requisitos

| O quê | Versão | Observação |
|---|---|---|
| Node.js | **22 LTS** | Testado com 22.23. Com Node 26 o `postinstall` do Electron termina sem erro mas não extrai o binário (`node_modules/electron/path.txt` não existe) |
| Python | 3.11 ou mais novo, como `python3` | Exigido pelo `preinstall` do `youtube-dl-exec`. Sem ele: `YOUTUBE_DL_SKIP_PYTHON_CHECK=1 npm install` |

## Rodar

```bash
npm install
npm start
```

- O `postinstall` roda o `install-app-deps` do electron-builder
  e instala o `ssh2` de `electron/services/iphone-setup/` (usado pela conexão do iPhone).
- npm 11 ou mais novo bloqueia scripts de instalação de dependências. Os que o app precisa estão
  liberados em `allowScripts` no `package.json`; o `puppeteer` fica de fora de propósito (baixaria
  um Chrome que o app não usa). No npm 10, se quiser evitar esse download: `PUPPETEER_SKIP_DOWNLOAD=1 npm install`.
- O app abre direto, sem a tela **Controle de Acesso**; a chave de API do Gemini se informa em Configurações. Os dados do usuário
  ficam em `~/Library/Application Support/nova_dsktp/` (Mac) ou `%APPDATA%\nova_dsktp\` (Windows). Os vídeos feitos por IA
  ficam na pasta `exports/` dela, fora do app instalado, e sobrevivem à atualização; o que estiver na pasta antiga
  `youtube_auto/exports/` do app vai para lá na primeira listagem ou geração. Se o arquivo não pode ser movido (outro disco,
  pasta travada ou só de leitura), ele é copiado, a cópia é conferida pelo tamanho e só então o original sai; se o
  original não puder ser apagado, ele fica onde está.
- Teste rápido sem abrir janela e sem tocar nos seus dados:
  `NOVA_SMOKE_TEST=1 NOVA_SMOKE_DIR=/tmp/nova-smoke npm start` grava `screen.png` e `result.json` em
  `NOVA_SMOKE_DIR` e sai com código 0.
- O app grava segredos do usuário dentro de `app/` quando roda com `npm start`: `config_bak_C.dat` (ação de
  exportar a configuração, na pasta atual), `youtube_auto/.env` (chave Gemini) e `youtube_auto/client_secret.json`
  (OAuth do Google), `data/`, entre outros. Eles estão no `.gitignore` **e** fora do instalador: `build.files`
  exclui, em qualquer pasta, `.env*`, `config_bak_C.dat`, `secret_key.json`, `*_key.json`, `remote_tokens.json`,
  `id_iphone*`, `known_hosts`, `iphone-hosts.json`, `*.db*`, `*.sqlite*`, `*.log`, `*.antes-proxy-*`, e, na raiz,
  `data/`, `Nova_Vault/`, `youtube_auto/client_secret.json`, `youtube_auto/token*.json` e `youtube_auto/exports/`.
  **Nunca** remova essas exclusões: o electron-builder não lê o `.gitignore`. Antes de publicar um instalador,
  confira com `find <app empacotado> -name '.env*' -o -name '*client_secret*' -o -name 'config_bak_C.dat'`.

## Gerar instalador

| Comando | Resultado | Rodar em |
|---|---|---|
| `npm run dist:mac` | `release/Nova-AI-Mac-AppleSilicon-1.1.15.dmg` (Apple Silicon, assinatura ad hoc) | macOS |
| `npm run dist:win` | `release/Nova AI-Setup-1.1.15.exe` (NSIS, x64) | **Windows** |

Usam `electron-builder` (configuração no campo `build` do `package.json`). `asar` fica desligado porque
o app executa Python, ffmpeg e outros arquivos de dentro da própria pasta. O `.dmg` identifica-se como
`local.nova.ai.mac` / "Nova AI Mac", o mesmo do app instalado, para o macOS manter as permissões já concedidas.

- Só entra no instalador o que estiver nas pastas `resources/` e `browsers/` (ambas fora do git) mais `public/`. Sem elas o instalador sai pequeno (~350 MB no Mac) e o app depende do que houver no sistema.
- O instalador do Windows não pode ser gerado no Mac: os módulos nativos precisam ser compilados no próprio Windows.
- Primeira abertura no Mac (app sem notarização Apple): botão direito > Abrir, ou
  `xattr -dr com.apple.quarantine "/Applications/Nova AI Mac.app"`.
- No Windows o SmartScreen avisa porque o instalador não é assinado.

Passo a passo completo do Windows: [`../docs/windows.md`](../docs/windows.md).

## Atualização do app

No Windows, o `electron-updater` instala a versão nova como sempre. No Mac, sem certificado Apple, ele não consegue
instalar; por isso o Mac usa um atualizador próprio (`electron/services/atualizador-mac*.js`). Ele acha a versão pelo
mesmo feed (`latest-mac.yml` e o `.zip`), baixa, confere a assinatura do pacote com a chave pública que vai dentro do
app, extrai ao lado do app instalado e, ao pedir "instalar", um script, entregue ao launchd para não morrer junto com o app, espera o Nova fechar, troca o `.app`, tira a
quarentena e reabre. Se qualquer passo falhar, o app antigo fica como estava e a janela mostra a mensagem em português.
A decisão está em `docs/adr/0102-no-mac-o-app-se-atualiza-por-um-atualizador-proprio-com-assinatura-nossa.md`.

Para publicar uma versão no Mac, quem faz o release:

1. Uma vez só: `node scripts/atualizacao/gerar-chave.js <pasta fora do repositório>` guarda a chave privada na pasta e
   grava a pública em `electron/services/atualizacao-chave-publica.js` (o texto da chave num módulo, porque o repositório barra arquivo `.pem`), que entra no repositório e no app. A privada
   nunca entra no repositório. Sem a chave pública no app, o Mac recusa baixar a atualização.
2. A cada versão: gere o `.zip` do Mac (`electron-builder --mac zip`), assine com
   `node scripts/atualizacao/assinar.js <pacote.zip> <versão> <chave-privada.pem>` e publique o `<pacote>.zip.sig` na
   mesma pasta do `.zip` e do `latest-mac.yml`.

## O que o app precisa em runtime e fica fora do git

Onde o código procura, em produção, é `process.resourcesPath` (= `Contents/Resources` no Mac, `resources\` no
Windows); no modo `npm start` é `app/resources/` (e `app/browsers/` para navegadores).

| Item | Onde o app procura | Destino | Como obter |
|---|---|---|---|
| `ffmpeg` | `resources/bin/` (Mac: também Homebrew) | **fora do git** (binário) | Mac: `brew install ffmpeg`. Windows: `ffmpeg.exe` de gyan.dev (build "essentials") |
| `yt-dlp` | `resources/bin/` ou `node_modules/youtube-dl-exec/bin/` | **fora** (o `npm install` já baixa o de `node_modules`) | github.com/yt-dlp/yt-dlp/releases |
| `adb`, `scrcpy`, `scrcpy-server` | `resources/bin/`, `resources/platform-tools/`, `resources/scrcpy/` | **fora** | Mac: o app baixa sozinho (ADB do Google com SHA-1 do manifesto oficial; scrcpy v5.0.1 com SHA-256 fixo) para `~/Library/Application Support/nova_dsktp/physical_mobile/`; ou `brew install android-platform-tools scrcpy`. Windows: platform-tools do Google + scrcpy (github.com/Genymobile/scrcpy/releases) |
| Chromium embutido | `browsers/chromium-<rev>/` (Mac em dev: `app/browsers/`; empacotado: `Resources/browsers/`) | **script**: `npm run browsers` | Baixa o Chromium do Playwright (~370 MB) para `app/browsers/`. Sem isso o app usa Chrome/Firefox instalados ou o cache do Playwright |
| Navegadores da Fazenda (`vivaldi`, `brave`, `firefox`, `chrome`) | `browsers/<nome>/` ou instalação do sistema | **fora** (1 GB cada) | Instale o navegador normalmente; o app também procura nos locais padrão do sistema |
| Python e pacotes | Mac: `resources/python-runtime-portable/run-python`, `resources/python-env/bin/python3`, senão `python3` do sistema. Windows: `resources\python\python.exe` (opcional, ver `docs/windows.md`), senão `python` do PATH | Pacote: **script** do release (`scripts/release/python-embutido-mac.js` no Mac, `scripts/release/python-embutido-windows.js` no Windows). Desenvolvimento: `pip install -r requirements.txt` | Python 3.11+. O pacote do Mac precisa do Python embutido: sem ele a prévia de voz (`edge_tts`) depende de um `python3` do sistema com os módulos, que o Mac do usuário não tem. O release do Mac embute o Python 3.12 arm64 do python-build-standalone em `python-runtime-portable/`. Para desenvolver basta o `python3` do sistema |
| Ferramentas do iPhone (`iproxy`, `idevice_id`, `ideviceinfo`, `ideviceinstaller`; no Windows também o `idevicesetlocation`, do GPS) | `<Resources>/ios-tools/bin/` (o código não procura no Homebrew nem no `PATH`) | **fora** | Mac: copie `Contents/Resources/ios-tools/` do app instalado para `app/resources/ios-tools/` antes de `npm run dist:mac`. Windows: no shell MSYS2 UCRT64 rode `distribuicao/empacotar-ferramentas-windows.sh` (gera `app\resources\ios-tools\bin\*.exe` + DLLs) antes de `npm run dist:win`; o driver USB não vai junto: instale o Apple Devices ou o iTunes no PC. Com `npm start` o `<Resources>` é o do Electron, então o iPhone por USB não acha as ferramentas (use o app instalado para isso). Receita do Mac: `distribuicao/empacotar-ferramentas.py` |
| `nova-cam-spoofer.apk` | `resources/nova-cam-spoofer.apk` | **fora** (binário sem fonte neste repo) | Copie do app instalado ou do pacote `.dmg`/`.exe` |
| `.deb` do iPhone (`camera.deb`, novamodel, novalanguage) | `electron/services/iphone-setup/` | **fora** (`*.deb` no `.gitignore`) | Gere com Theos a partir de `iphone/` ou copie do app instalado |
| Modelos de rosto, áudios, ícones | `public/`, `audio/` | **dentro** do git (pequenos, sem segredo) | — |
| Chaves de IA e sessões | pasta de dados do usuário | **fora** | Cada pessoa configura as suas dentro do app |

Nada de chave, token, senha, perfil de navegador, `.deb` ou binário de terceiros deve entrar no git.

## Arquivos que ficaram de fora do snapshot
- `node_modules/` (instale com `npm install`; o `package-lock.json` fixa as versões) e
  `electron/services/iphone-setup/node_modules/`.
- Arquivos `.bak*` (backups de edição), bancos `.db` e os `.deb` de `electron/services/iphone-setup/`.
- Os `.wav` entraram: são parte do que o sistema produz. Os `.mp4` de exportação de `youtube_auto/exports/` saíram do
  git na #543 (o histórico os guarda) e a pasta está no `app/.gitignore`.
