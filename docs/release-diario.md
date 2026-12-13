# Release diário do Nova (Mac e Windows)

> Este é o fluxo antigo, feito a partir do PC. A release agora sai pelo GitHub Actions, sem as ferramentas de câmera: ver `docs/atualizacao-automatica.md`.

Um script de `scripts/release/` roda uma vez por dia no PC do release, sem chamar modelo de IA. Se nada relevante mudou, termina sem fazer nada e tenta no dia seguinte.

## O que conta como mudança relevante

Qualquer arquivo de `app/` que entra no pacote. Não contam: o que fica fora de `app/` (como `docs/`, `scripts/` e as pesquisas), testes, arquivos de cena e `.md`. Sem release anterior, o primeiro build sai sempre.

## De onde vem a versão

Da tag do release no GitHub, sem commit na `main`. A versão nova é o maior número entre `app/package.json` e as tags `vX.Y.Z` já publicadas, mais um no último número. O build recebe essa versão por `--config.extraMetadata.version`, então o `package.json` da `main` nunca precisa ser editado pelo job.

## O que o job faz

1. Clona ou atualiza `~/.cache/nova-release/fonte` na `main` e instala as dependências do app.
2. Compara com o commit da tag do último release e decide.
3. Windows: copia os insumos de `~/.config/nova-release/insumos/windows` para `app/resources`, põe ao lado o Python embutido (`resources/python`) e o Chromium (`npm run browsers` em `app/browsers`), roda o electron-builder (NSIS, com `latest.yml`) e confere o pacote: se `python/python.exe` ou o `browsers/chromium-<revisão>/chrome-win64/chrome.exe` não estiver em `win-unpacked/resources`, o build falha e nada é publicado.
4. Mac: manda o build para o Mac de prova (ssh pela VPS, com `lockf /tmp/fm-mac.lock`), que põe o Python embutido em `resources/python-runtime-portable` antes do electron-builder e, depois dele, confere que o `run-python` do `.app` gerado importa `edge_tts` (senão o build falha e nada é publicado); traz o `.zip` e o `latest-mac.yml`, confere a soma e assina o `.zip` aqui no PC com `scripts/atualizacao/assinar.js`. A chave privada fica em `~/.config/nova-release/` e nunca sai do PC.
5. Cria o GitHub Release como rascunho, sobe os arquivos e só então o publica como o mais novo.

Cada execução grava um log em `~/.local/state/nova-release/logs/`. Qualquer falha termina o job com código diferente de zero e o log diz o motivo.

## Insumos

Ferramentas que não estão no git (ffmpeg, cloudflared, adb, scrcpy, ios-tools, `nova-cam-spoofer.apk`) entram no pacote a partir de uma pasta de insumos por sistema, fora do repositório.

- Windows: `node scripts/release/montar-insumos-windows.js <pasta-de-destino> [instalação]` monta a pasta a partir de uma instalação atual, sem os navegadores (o app usa o Chrome instalado).
- Mac: `scripts/release/montar-insumos-mac.sh` monta `~/nova-release/insumos/mac` no Mac de prova a partir do Homebrew (libimobiledevice e ffmpeg, com as bibliotecas copiadas e religadas) e dos downloads oficiais de yt-dlp e cloudflared. `conferir-insumos-mac.sh` lista o que falta.

- Python embutido do Windows: não é insumo, o job o monta sozinho. `scripts/release/python-embutido-windows.js` baixa o Python 3.12 "embeddable" oficial e o `get-pip.py`, liga o `site` no `._pth`, instala `app/requirements.txt` e confere que `edge_tts` importa. O resultado fica em `~/.cache/nova-release/python-embutido-windows-<impressão>` e só é refeito quando a versão do Python ou o `requirements.txt` mudam.
- Python embutido do Mac: também não é insumo. `scripts/release/python-embutido-mac.js`, chamado pelo `construir-mac.sh`, baixa o CPython 3.12 arm64 `install_only` do python-build-standalone (versão e lançamento fixos no script), recusa o arquivo se o SHA-256 não é o fixado, escreve o `run-python`, instala `app/requirements.txt` e confere que `edge_tts` importa. O resultado fica em `~/nova-release/python/python-embutido-mac-<impressão>` no Mac de prova e só é refeito quando o SHA-256 do Python ou o `requirements.txt` mudam. Trocar de versão é trocar a versão, o lançamento e o SHA-256 juntos no script.

Uma plataforma sem todos os insumos não vira o release mais novo: sai como rascunho `vX.Y.Z-rascunho-<plataforma>`, fora do feed do atualizador, e o log diz o que faltou. Assim um release nunca tira ferramenta de quem já a tem.

## Agendamento

`node scripts/release/registrar-tarefa.js [HH:MM]` registra a tarefa "Nova release diario" no Agendador de Tarefas, na sessão do usuário (padrão 06:30). A tarefa atualiza o clone, e só roda o job se ele já existir na `main`.

## Prova com o feed real

`scripts/prova/roteiros/release-diario/`:

- `feed-real-mac.js` instala a versão N baixada do release fora de `/Applications`, com pasta de dados temporária, e confere que ela acha, baixa e instala a N+1 (`--esperado=passa`) ou recusa um pacote assinado com outra chave (`--esperado=recusa`).
- `publicar-pacote-ruim.js` publica o pacote de prova com assinatura de outra chave, como pré-release.

Windows: a busca e o download pelo feed real foram provados com um pacote de prova de identidade própria; a instalação silenciosa não terminou sozinha (o instalador do `electron-updater` abre a própria janela e ficou parado), então a troca no Windows ainda não tem prova.
