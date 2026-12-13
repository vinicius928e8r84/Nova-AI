# Atualização automática do Encenario (GitHub Actions)

A cada merge na `main` que muda `app/`, o fluxo `.github/workflows/release.yml` monta o pacote, constrói o instalador do Windows e o pacote do Mac, assina os dois com a chave do Encenario e publica um release novo. Os apps instalados acham o release sozinhos.

## O que o fluxo faz

1. **pacote** (Linux): descobre a versão (a maior entre `app/package.json` e as tags `vX.Y.Z`, mais um), copia `app/` para uma pasta de trabalho e tira tudo o que está em `scripts/release/ferramentas-de-camera.json`. Corta o que chamava as ferramentas e confere o pacote (ver "Sem ferramentas de câmera") e só então o guarda.
2. **windows** e **mac**: constroem a partir do pacote conferido. O ffmpeg vem com SHA-256 fixado; o Python embutido e o Chromium (Windows) vêm dos scripts de `scripts/release/`. Depois de construir, conferem de novo o que foi parar dentro do instalador.
3. **publicar**: roda no Environment `release`, só na `main`. Confere que a chave privada do Environment é a par da chave pública que está no app, assina o `.exe` e o `.zip`, confere os manifestos, as somas e as assinaturas e só então cria o release. Se qualquer passo falha, nada é publicado.

Em PR que mexe no fluxo ou em `scripts/release/` só os três primeiros trabalhos rodam (sem Environment, sem chave, sem publicar).

## O manifesto e a conferência no app

- O manifesto é o `latest.yml` (Windows) e o `latest-mac.yml` (Mac) do release: o app os lê pelo feed do GitHub que já usava.
- Ao lado de cada instalador vai o `.sig`: uma assinatura Ed25519 da versão, do SHA-512 e do tamanho do arquivo. O app calcula o SHA-512 do que baixou e confere com a chave pública que vem dentro dele. O `sha512` do manifesto não vale como prova.
- Mac: `atualizador-mac.js`. Windows: `atualizador-windows.js`, que roda a conferência padrão do `electron-updater` e depois a nossa. Sem `.sig`, sem chave no app ou assinatura que não confere, o arquivo é apagado e o app segue como estava.

## Sem ferramentas de câmera

Nenhuma release leva a câmera falsa, a ponte de câmera, o CAM LIVE, o spoof, o frida, o magisk, o apk do spoofer, o `idevicesetlocation`, o `geo-proxy`, o GPS do celular nem o fuso do aparelho. Em dúvida, o arquivo entra na lista e fica de fora.

- A montagem trabalha numa cópia de `app/` (o código das ferramentas em `app/` não é editado) e faz três coisas: apaga os arquivos de `ferramentas-de-camera.json`; corta, por âncora, de dentro dos arquivos que ficam tudo o que chamava as ferramentas (`scripts/release/cortes-da-release.json`: `main.js`, `main.janela.js`, `main.midia.js`, `preload.js`, `main.encerramento.js`, `tool-paths.js`, o `index.html`, o disfarce de dispositivos de mídia e a geolocalização do navegador); e corta do bundle da interface as telas, rotas, menus, textos e chamadas dessas ferramentas (`interface/sem-ferramentas-de-camera/cortes_da_release.py`, no mesmo mecanismo da [0105](adr/0105-o-nova-nao-tem-mais-baixador-estudio-de-fotos-gravacao-de-tela-nem-sinais.md)). Não sobra módulo "inerte" com o nome das ferramentas.
- Se uma âncora não casar, ou se sobrar um `require` para um arquivo que saiu, a montagem falha e não deixa pasta pela metade: a release não sai.
- `package.json` do pacote perde `node-media-server` e `@capacitor/android` (e o lock é refeito), a descrição e os avisos do macOS deixam de falar em câmera do iPhone e câmera virtual.
- `scripts/release/conferir-pacote.js` barra o fluxo se um arquivo, um nome ou um texto de `ferramentas-de-camera.json` (`textosQueNaoPodemEstarNoPacote`) aparecer no pacote — inclusive dentro de um `app.asar` — se uma dependência proibida entrar, se o processo principal registrar um canal dessas ferramentas, se o app chamar um canal que ninguém registra ou se a tela mostrar uma delas ou der erro. O teste `scripts/release/test/pacote-sem-camera.test.js` prova que a barreira funciona, inclusive com o pacote sabotado e com a âncora quebrada.

Limite: a versão de desenvolvimento não muda; só a release é cortada. Como o bundle não tem fonte, a tabela de cortes casa com o bundle de hoje: quando o bundle mudar e uma âncora não casar, a montagem para e alguém refaz a tabela. O que a release corta além dos arquivos: o disfarce de câmera/microfone do navegador da fazenda (`farm-disfarce.js`/`farm-perfil.js`) e a geolocalização do navegador (`browser-set-geolocation`, `setGeolocation`, a geolocalização do lançamento da fazenda). O resto do disfarce da fazenda (canvas, WebGL, plataforma) continua.

## Passo a passo do dono: a chave nova

A chave antiga foi feita no PC que ficou comprometido e **não serve**: o fluxo recusa assinar enquanto a chave pública do app for ela. Quem gera, guarda e cola a chave é o dono, na máquina dele. O chief e os agentes não tocam na chave.

**Antes (chief):** criar o Environment. No repositório: Settings → Environments → New environment → nome `release` → Deployment branches and tags → Selected branches and tags → Add deployment branch or tag rule → `main`. Sem regras de aprovação.

**Dono, na máquina dele (não no PC antigo):** precisa de Git e Node 24.

1. `git clone https://github.com/vinicius928e8r84/Nova-AI.git` e `cd Nova-AI`.
2. `git checkout -b chave-nova-de-atualizacao`.
3. Apagar a chave pública antiga, porque o gerador se recusa a sobrescrever: `rm app/electron/services/atualizacao-chave-publica.js` (no Windows, no PowerShell: `Remove-Item app\electron\services\atualizacao-chave-publica.js`).
4. Gerar o par, com a pasta da chave privada **fora** do repositório: `node scripts/atualizacao/gerar-chave.js ~/chave-do-encenario` (no Windows: `node scripts/atualizacao/gerar-chave.js $HOME\chave-do-encenario`). O comando cria `atualizacao-chave-privada.pem` nessa pasta e reescreve `app/electron/services/atualizacao-chave-publica.js` com a chave pública nova.
5. Abrir o `atualizacao-chave-privada.pem` num editor de texto e copiar **tudo**, da primeira linha (a que começa com cinco hifens e `BEGIN PRIVATE KEY`) até a última (cinco hifens e `END PRIVATE KEY`), inclusive as duas.
6. No GitHub: repositório → Settings → Environments → `release` → Environment secrets → Add environment secret. Nome: `CHAVE_PRIVADA_DE_ATUALIZACAO`. Valor: o que foi copiado. Add secret. Não pôr a chave em Repository secrets nem em Variables: só o Environment `release` a lê, e só a `main` entra nele.
7. Guardar o `.pem` num lugar seguro do dono (gerenciador de senhas ou cofre) e apagá-lo da pasta de trabalho depois. Nunca mandar por e-mail, chat, issue ou commit. Se for perdido, gera-se outra chave pelo mesmo caminho.
8. Subir só a chave pública: `git add app/electron/services/atualizacao-chave-publica.js`, `git commit -m "Chave pública nova do atualizador"`, `git push -u origin chave-nova-de-atualizacao` e abrir a PR (mexe em arquivo de atualização: ALTA, com revisão independente). O `git status` não pode mostrar nenhum `.pem`.
9. Com a PR mesclada, o fluxo roda sozinho. Conferir em Actions → Release: os quatro trabalhos verdes. No release novo têm de estar `Encenario-Setup-<v>.exe`, `.exe.sig`, `.exe.blockmap`, `latest.yml`, `Encenario-AppleSilicon-<v>.zip`, `.zip.sig` e `latest-mac.yml`.

Se o trabalho **publicar** falha com "não é a par da chave pública": a chave colada não é a que gerou a pública do app (refazer 3 a 6, nessa ordem). Se falha com "chave recusada": a chave pública do app ainda é a antiga (a PR do passo 8 não foi mesclada).

## O que isto não resolve sozinho

- Os apps instalados hoje no Mac carregam a chave pública antiga: eles recusam o que a chave nova assina. Quem tem o Mac instalado precisa instalar uma vez, à mão, a primeira versão com a chave nova. O Windows instalado hoje não confere assinatura nenhuma (só o `electron-updater` padrão), então atualiza para a primeira versão nova e passa a conferir com a chave nova.
- A tarefa agendada "Nova release diario" do PC antigo continua existindo. Enquanto ela rodar, ela publica releases do PC, com a chave antiga e **com** as ferramentas de câmera. Desligá-la é um passo do dono, depois da primeira release do Actions: `schtasks /Delete /TN "Nova release diario" /F` no PC antigo; no PowerShell, `Unregister-ScheduledTask -TaskName 'Nova release diario' -Confirm:$false`. O `docs/release-diario.md` descreve o fluxo antigo.
- Se a chave vazar: gerar outra pelos passos acima (a recusada nova entra em `scripts/release/chaves-recusadas.json`) e instalar à mão a versão seguinte.

## Para desligar

Settings → Actions → Workflows → Release → Disable workflow. Nada mais usa a chave.
